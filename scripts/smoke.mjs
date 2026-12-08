#!/usr/bin/env node
// smoke.mjs — dist integrity, then (when a headless Chromium is on this
// machine) a real browser run: serve dist/, load ?selftest=1, walk every
// screen, render the card, and read the JSON report the page writes.
// Browser missing -> that part is skipped with a notice, never a failure.

import { promises as fs, existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(root, 'dist');
const fail = (msg) => { console.error(`SMOKE FAIL: ${msg}`); process.exit(1); };
const ok = (msg) => console.log(`  ok  ${msg}`);

// ---- 1. dist integrity
const required = ['index.html', 'app.js', 'styles.css', 'journey.js', 'loader.js', 'motion.js', 'card.js', 'sample-data.js', 'sample/journey.json'];
for (const f of required) if (!existsSync(path.join(DIST, f))) fail(`dist/${f} missing`);
ok(`dist has all ${required.length} required files`);

const sampleRaw = await fs.readFile(path.join(root, 'journey.json'), 'utf8');
if ((await fs.readFile(path.join(DIST, 'sample', 'journey.json'), 'utf8')) !== sampleRaw) fail('dist/sample/journey.json differs from journey.json');
const sampleMod = (await import(path.join(DIST, 'sample-data.js'))).default;
if (JSON.stringify(sampleMod) !== JSON.stringify(JSON.parse(sampleRaw))) fail('dist/sample-data.js differs from journey.json');
ok('bundled sample equals journey.json');

const html = await fs.readFile(path.join(DIST, 'index.html'), 'utf8');
if (/(src|href)="(https?:)?\/\//.test(html)) fail('index.html references an external resource');
ok('index.html has no external references');

const pkg = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8'));
if ('scripts' in pkg) fail('package.json must not carry a scripts block');
if (pkg.dependencies || pkg.devDependencies) fail('package.json must have no dependencies');
ok('package.json: no scripts, no dependencies');

// ---- 2. headless browser run
const browser = findBrowser();
if (!browser) {
  console.log('  skip headless browser run (no chrome-headless-shell / chromium found)');
  console.log('smoke: OK');
  process.exit(0);
}

const server = await serve(DIST);
try {
  const base = `http://127.0.0.1:${server.port}/index.html`;
  const normal = await selftest(browser, `${base}?selftest=1`, 30000);
  assertReport(normal, { reduced: false });
  ok(`browser: ${normal.screens.length} screens, headlines ${JSON.stringify(normal.headlines)}, card ${normal.card.width}x${normal.card.height} PNG ${normal.card.pngBytes} bytes`);
  const reduced = await selftest(browser, `${base}?selftest=1&reduced=1`, 15000);
  assertReport(reduced, { reduced: true });
  ok('browser (reduced motion): values land final, same card');
} finally {
  server.close();
}
console.log('smoke: OK');

// ---------------------------------------------------------------- helpers

function assertReport(r, { reduced }) {
  if (!r.ok) fail(`selftest reported errors: ${r.errors.join(' | ')}`);
  const expected = JSON.parse(sampleRaw);
  if (r.screens.length !== expected.chapters.length + 1) fail(`expected ${expected.chapters.length + 1} story screens, got ${r.screens.length}`);
  for (const ch of expected.chapters) {
    if (r.headlines[ch.id] !== ch.headline.display) fail(`headline for ${ch.id} rendered "${r.headlines[ch.id]}", data says "${ch.headline.display}"`);
  }
  if (r.archetype !== expected.archetype.name) fail(`archetype rendered "${r.archetype}"`);
  if (r.card.width !== 1080 || r.card.height !== 1920) fail(`card is ${r.card.width}x${r.card.height}`);
  if (r.card.pngBytes < 10000) fail(`card PNG suspiciously small: ${r.card.pngBytes} bytes`);
  if (r.reduced !== reduced) fail(`reduced flag ${r.reduced}, expected ${reduced}`);
  if (r.screens.some((s) => s.reveals < 2)) fail('a screen has fewer than two reveal items');
}

function findBrowser() {
  if (process.env.CHROME_BIN && existsSync(process.env.CHROME_BIN)) return process.env.CHROME_BIN;
  const pw = path.join(os.homedir(), '.cache', 'ms-playwright');
  if (existsSync(pw)) {
    const dirs = readdirSync(pw).filter((d) => d.startsWith('chromium_headless_shell') || d.startsWith('chromium-')).sort().reverse();
    for (const d of dirs) {
      for (const cand of ['chrome-headless-shell-linux64/chrome-headless-shell', 'chrome-linux/headless_shell', 'chrome-linux/chrome']) {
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

function serve(dir) {
  const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json' };
  return new Promise((resolve) => {
    const srv = http.createServer(async (req, res) => {
      let p;
      try { p = path.resolve(dir, '.' + new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400); return res.end(); }
      const rel = path.relative(dir, p);
      if (rel.startsWith('..') || path.isAbsolute(rel)) { res.writeHead(403); return res.end(); }
      try {
        const body = await fs.readFile(p);
        res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
        res.end(body);
      } catch { res.writeHead(404); res.end(); }
    });
    srv.listen(0, '127.0.0.1', () => resolve({ port: srv.address().port, close: () => srv.close() }));
  });
}

function selftest(bin, url, budgetMs) {
  return new Promise((resolve, reject) => {
    const args = ['--headless', '--disable-gpu', '--no-sandbox', '--hide-scrollbars', '--window-size=430,860', `--virtual-time-budget=${budgetMs}`, '--dump-dom', url];
    const child = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error('browser timed out')); }, 120000);
    child.on('close', () => {
      clearTimeout(timer);
      const m = /<pre id="selftest-result"[^>]*>([\s\S]*?)<\/pre>/.exec(out);
      if (!m || !m[1].trim()) return reject(new Error(`no selftest report in DOM. stderr: ${err.slice(-600)}`));
      const json = m[1].replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
      try { resolve(JSON.parse(json)); } catch (e) { reject(new Error(`unparseable selftest report: ${e.message}: ${json.slice(0, 300)}`)); }
    });
  });
}
