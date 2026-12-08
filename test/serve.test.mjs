// F5 hygiene: scripts/serve.mjs binds 127.0.0.1 only and refuses paths outside dist/.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { read, ROOT } from './helpers.mjs';
import { resolveInside, HOST } from '../scripts/serve.mjs';

const DIST = path.join(ROOT, 'dist');

test('serve.mjs listens on 127.0.0.1 and nothing else', () => {
  assert.equal(HOST, '127.0.0.1');
  const src = read('scripts/serve.mjs');
  assert.match(src, /listen\(port, HOST/);
  assert.ok(!/0\.0\.0\.0|'::'/.test(src), 'no wildcard bind anywhere in the file');
});

test('resolveInside keeps every request inside the served root', () => {
  const root = '/srv/site/dist';
  assert.equal(resolveInside(root, '/index.html'), path.join(root, 'index.html'));
  assert.equal(resolveInside(root, '/'), root);
  assert.equal(resolveInside(root, '/sample/journey.json'), path.join(root, 'sample', 'journey.json'));
  for (const bad of ['/../package.json', '/%2e%2e/package.json', '/..%2fpackage.json', '/a/../../package.json', '/%2e%2e%2f%2e%2e%2fetc%2fpasswd', '/index.html%00.png', '/%zz']) {
    const r = resolveInside(root, bad);
    // Either refused outright, or clamped to a path that is still inside the root (where it 404s).
    assert.ok(r === null || r.startsWith(root + path.sep) || r === root, `${bad} -> ${r}`);
  }
  assert.equal(resolveInside(root, '/index.html%00.png'), null, 'NUL bytes are refused');
  assert.equal(resolveInside(root, '/%zz'), null, 'undecodable escapes are refused');
  // A sibling directory sharing the root's prefix is never reachable: the request is clamped inside the root.
  const sibling = resolveInside(root, '/../dist-old/x');
  assert.ok(sibling === null || sibling.startsWith(root + path.sep), `sibling escape -> ${sibling}`);
  assert.ok(!String(sibling).startsWith('/srv/site/dist-old'));
});

test('a running serve.mjs answers 200 inside dist/ and 403/404 for traversal, bound to 127.0.0.1', { skip: !existsSync(path.join(DIST, 'index.html')) && 'dist/ not built' }, async () => {
  const child = spawn(process.execPath, [path.join(ROOT, 'scripts', 'serve.mjs'), '0'], { stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    const url = await new Promise((resolve, reject) => {
      let out = '';
      const t = setTimeout(() => reject(new Error(`serve.mjs did not start: ${out}`)), 8000);
      child.stdout.on('data', (d) => { out += d; const m = /http:\/\/([\d.]+):(\d+)\//.exec(out); if (m) { clearTimeout(t); resolve({ host: m[1], port: Number(m[2]) }); } });
      child.on('exit', (code) => reject(new Error(`serve.mjs exited ${code}: ${out}`)));
    });
    assert.equal(url.host, '127.0.0.1');
    const get = (p) => new Promise((resolve, reject) => {
      http.get({ host: '127.0.0.1', port: url.port, path: p }, (res) => {
        let body = '';
        res.on('data', (d) => { body += d; });
        res.on('end', () => resolve({ status: res.statusCode, body }));
      }).on('error', reject);
    });
    const ok = await get('/index.html');
    assert.equal(ok.status, 200);
    assert.match(ok.body, /<!doctype html>/i);
    assert.equal((await get('/')).status, 200);
    const pkg = read('package.json');
    for (const p of ['/../package.json', '/%2e%2e/package.json', '/..%2fpackage.json', '/sample/../../package.json', '/%2e%2e%2fpackage.json']) {
      const r = await get(p);
      assert.ok(r.status === 403 || r.status === 404, `${p} -> ${r.status}`);
      assert.notEqual(r.body, pkg, `${p} must not leak package.json`);
    }
    assert.equal((await get('/nope.html')).status, 404);
  } finally {
    child.kill('SIGTERM');
    await new Promise((r) => child.on('exit', r));
  }
});
