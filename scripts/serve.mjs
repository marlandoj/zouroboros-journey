#!/usr/bin/env node
// serve.mjs — a tiny static server for dist/ (development only; dist/ is plain
// static files and can be hosted anywhere).
//   node scripts/serve.mjs [port]      (port 0 picks a free one)
// Binds 127.0.0.1 only and serves nothing outside dist/.
import http from 'node:http';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const HOST = '127.0.0.1';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const port = Number(process.argv[2] ?? process.env.PORT ?? 4173);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };

/** Resolve a request path inside the served root, or null when it would escape it. */
export function resolveInside(rootDir, pathname) {
  let decoded;
  try { decoded = decodeURIComponent(pathname); } catch { return null; }
  if (decoded.includes('\0')) return null;
  const p = path.resolve(rootDir, '.' + path.posix.normalize('/' + decoded));
  const rel = path.relative(rootDir, p);
  if (rel.startsWith('..') || path.isAbsolute(rel)) return null;
  return p;
}

const server = http.createServer(async (req, res) => {
  try {
    let pathname;
    try { pathname = new URL(req.url, 'http://x').pathname; } catch { res.writeHead(400); return res.end('bad request'); }
    let p = resolveInside(root, pathname);
    if (!p) { res.writeHead(403); return res.end('forbidden'); }
    let st = await fs.lstat(p).catch(() => null);
    if (st && st.isSymbolicLink()) { res.writeHead(403); return res.end('forbidden'); } // no symlink hops out of dist/
    if (st && st.isDirectory()) { p = path.join(p, 'index.html'); st = await fs.lstat(p).catch(() => null); }
    if (!st || !st.isFile()) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(await fs.readFile(p));
  } catch (err) {
    res.writeHead(500); res.end(String(err && err.message || err));
  }
});

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  server.listen(port, HOST, () => {
    const a = server.address();
    console.log(`serving dist/ at http://${a.address}:${a.port}/ (local only)`);
  });
}
