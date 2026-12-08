// browser-helpers.mjs — drive a real headless Chromium over the DevTools
// protocol with nothing but node built-ins (spawn + --remote-debugging-pipe).
// Used by test/browser.test.mjs (real-coordinate taps, download events,
// text-bounds in the browser) and by scripts/shots.mjs (screenshots).
// No browser on the machine -> findBrowser() returns null and callers skip.

import { spawn } from 'node:child_process';
import { promises as fs, existsSync, readdirSync } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DIST = path.join(ROOT, 'dist');

/** Same search order as scripts/smoke.mjs: CHROME_BIN, Playwright's cache, PATH. */
export function findBrowser() {
  if (process.env.CHROME_BIN && existsSync(process.env.CHROME_BIN)) return process.env.CHROME_BIN;
  const pw = path.join(os.homedir(), '.cache', 'ms-playwright');
  if (existsSync(pw)) {
    const dirs = readdirSync(pw).filter((d) => d.startsWith('chromium_headless_shell') || d.startsWith('chromium-')).sort().reverse();
    for (const d of dirs) {
      for (const cand of ['chrome-headless-shell-linux64/chrome-headless-shell', 'chrome-linux/headless_shell', 'chrome-linux64/chrome', 'chrome-linux/chrome']) {
        const p = path.join(pw, d, cand);
        if (existsSync(p)) return p;
      }
    }
  }
  for (const name of ['chromium', 'chromium-browser', 'google-chrome', 'chrome']) {
    for (const dir of (process.env.PATH || '').split(':')) {
      const p = path.join(dir, name);
      if (existsSync(p)) return p;
    }
  }
  return null;
}

/** Serve a directory on 127.0.0.1:<ephemeral>. Refuses anything outside the root. */
export function serveDir(dir) {
  const root = path.resolve(dir);
  const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png' };
  return new Promise((resolve) => {
    const srv = http.createServer(async (req, res) => {
      let p;
      try { p = path.resolve(root, '.' + new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400); return res.end(); }
      const rel = path.relative(root, p);
      if (rel.startsWith('..') || path.isAbsolute(rel)) { res.writeHead(403); return res.end(); }
      try {
        const body = await fs.readFile(p);
        res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream', 'cache-control': 'no-store' });
        res.end(body);
      } catch { res.writeHead(404); res.end(); }
    });
    srv.listen(0, '127.0.0.1', () => resolve({ port: srv.address().port, base: `http://127.0.0.1:${srv.address().port}`, close: () => new Promise((r) => srv.close(r)) }));
  });
}

/**
 * Launch Chromium and return a CDP client bound to one page.
 *   const b = await launch({ width: 420, height: 860 });
 *   await b.navigate(url); await b.eval('document.title'); await b.click(x, y); ...
 *   await b.close();
 */
export async function launch({ bin = findBrowser(), width = 420, height = 860, downloadDir = null } = {}) {
  if (!bin) throw new Error('no headless Chromium found');
  const args = [
    '--headless', '--disable-gpu', '--no-sandbox', '--hide-scrollbars', '--no-first-run', '--disable-extensions',
    '--remote-debugging-pipe', `--window-size=${width},${height}`, '--force-device-scale-factor=1', 'about:blank',
  ];
  const child = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (d) => { stderr += d; if (stderr.length > 20000) stderr = stderr.slice(-10000); });
  const pipeOut = child.stdio[3];
  const pipeIn = child.stdio[4];

  let nextId = 1;
  const waiting = new Map();
  const listeners = new Set();
  let buffer = '';
  pipeIn.setEncoding('utf8');
  pipeIn.on('data', (chunk) => {
    buffer += chunk;
    let idx;
    while ((idx = buffer.indexOf('\0')) >= 0) {
      const raw = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 1);
      let msg;
      try { msg = JSON.parse(raw); } catch { continue; }
      if (msg.id && waiting.has(msg.id)) {
        const { resolve, reject } = waiting.get(msg.id);
        waiting.delete(msg.id);
        if (msg.error) reject(new Error(`${msg.error.message}${msg.error.data ? `: ${msg.error.data}` : ''}`));
        else resolve(msg.result);
      } else if (msg.method) {
        for (const fn of listeners) fn(msg);
      }
    }
  });
  const exited = new Promise((resolve) => child.on('exit', resolve));
  child.on('exit', () => { for (const { reject } of waiting.values()) reject(new Error(`browser exited. stderr: ${stderr.slice(-800)}`)); waiting.clear(); });

  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = nextId++;
    waiting.set(id, { resolve, reject });
    const msg = { id, method, params };
    if (sessionId) msg.sessionId = sessionId;
    pipeOut.write(JSON.stringify(msg) + '\0');
  });
  const on = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
  const waitFor = (method, predicate = () => true, timeoutMs = 10000) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => { off(); reject(new Error(`timed out waiting for ${method}`)); }, timeoutMs);
    const off = on((msg) => { if (msg.method === method && predicate(msg.params)) { clearTimeout(timer); off(); resolve(msg.params); } });
  });

  // One page, attached flat so every command carries its sessionId.
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const page = (method, params) => send(method, params, sessionId);
  await page('Page.enable');
  await page('Runtime.enable');
  await page('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true });
  if (downloadDir) {
    await fs.mkdir(downloadDir, { recursive: true });
    await send('Browser.setDownloadBehavior', { behavior: 'allowAndName', downloadPath: downloadDir, eventsEnabled: true });
  }

  const b = {
    child, send, page, on, waitFor, sessionId, width, height,
    async setViewport(w, h) {
      b.width = w; b.height = h;
      await page('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: true });
    },
    async navigate(url) {
      const loaded = waitFor('Page.loadEventFired', () => true, 20000);
      await page('Page.navigate', { url });
      await loaded;
    },
    /** Evaluate an expression (awaits promises) and return its JSON value. */
    async eval(expression) {
      const r = await page('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(`page threw: ${r.exceptionDetails.exception?.description || r.exceptionDetails.text}`);
      return r.result.value;
    },
    /** Poll an expression until truthy (returns its value) or time out. */
    async waitUntil(expression, { timeoutMs = 20000, every = 50, label = expression } = {}) {
      const t0 = Date.now();
      for (;;) {
        const v = await b.eval(expression);
        if (v) return v;
        if (Date.now() - t0 > timeoutMs) throw new Error(`waitUntil timed out: ${label}`);
        await new Promise((r) => setTimeout(r, every));
      }
    },
    /** A real pointer click at viewport coordinates (press + release). */
    async click(x, y) {
      await page('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      await page('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
      await page('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 1, clickCount: 1 });
    },
    /** A real touch tap at viewport coordinates. */
    async tap(x, y) {
      await page('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await page('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    },
    async key(key, code = key) {
      const keys = { ArrowRight: 39, ArrowLeft: 37, Home: 36 };
      const base = { key, code, windowsVirtualKeyCode: keys[key] || 0, nativeVirtualKeyCode: keys[key] || 0 };
      await page('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base });
      await page('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
    },
    /** PNG screenshot of the viewport (or a clip), returned as a Buffer. */
    async screenshot(clip) {
      const r = await page('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) });
      return Buffer.from(r.data, 'base64');
    },
    async close() {
      try { await send('Browser.close'); } catch { /* already gone */ }
      const t = setTimeout(() => child.kill('SIGKILL'), 3000);
      await exited;
      clearTimeout(t);
    },
  };
  return b;
}

/** Read width/height from a PNG buffer's IHDR chunk, or null when it is not a PNG. */
export function pngSize(buf) {
  if (!buf || buf.length < 24 || buf.toString('latin1', 1, 4) !== 'PNG') return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

/** Interactive controls on the page and whether a real hit-test at their centre reaches them. */
export const HIT_TEST_SNIPPET = `(() => {
  const sel = 'button, a[href], input, textarea, summary, label[for], [tabindex]:not([tabindex="-1"])';
  const out = [];
  for (const el of document.querySelectorAll(sel)) {
    if (el.closest('[hidden]') || el.classList.contains('tap') || el.classList.contains('skip')) continue;
    if (typeof el.checkVisibility === 'function' && !el.checkVisibility()) continue; // e.g. inside a closed <details>
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const hit = document.elementFromPoint(cx, cy);
    out.push({
      id: el.id || null, tag: el.tagName, text: (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 40),
      top: r.top, bottom: r.bottom, left: r.left, right: r.right, cx, cy,
      inViewport: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth,
      reachable: !!hit && (hit === el || el.contains(hit) || hit.contains(el)),
      hitBy: hit ? (hit.id || hit.className || hit.tagName) : null,
    });
  }
  return out;
})()`;
