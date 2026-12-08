#!/usr/bin/env node
// shots.mjs — evidence screenshots from a real headless Chromium (dev tool,
// not part of verify.sh). Writes to evidence/ (or the directory given):
//   s6-360x640.png, s6-420x860.png   the archetype screen at the two phone sizes
//   card-1080x1920.png               the share card exactly as the PNG download renders it
//   node scripts/shots.mjs [outDir]
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { launch, serveDir, findBrowser, DIST, ROOT } from '../test/browser-helpers.mjs';

const out = path.resolve(process.argv[2] || path.join(ROOT, 'evidence'));
if (!findBrowser()) { console.error('no headless Chromium found'); process.exit(1); }
await fs.mkdir(out, { recursive: true });
const server = await serveDir(DIST);
try {
  for (const [w, h] of [[360, 640], [420, 860]]) {
    const b = await launch({ width: w, height: h });
    try {
      await b.navigate(`${server.base}/index.html?jump=6&reduced=1`);
      await b.waitUntil(`!!document.querySelector('.screen.archetype canvas.is-drawn')`, { label: 'card drawn' });
      await new Promise((r) => setTimeout(r, 300));
      const file = path.join(out, `s6-${w}x${h}.png`);
      await fs.writeFile(file, await b.screenshot());
      const dl = await b.eval(`(() => { const r = document.getElementById('btn-download').getBoundingClientRect(); return { top: r.top, bottom: r.bottom, viewport: innerHeight, hit: document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.id || null }; })()`);
      console.log(`${path.relative(ROOT, file)}  download button y=${Math.round(dl.top)}..${Math.round(dl.bottom)} of ${dl.viewport}, hit-test -> ${dl.hit}`);
    } finally { await b.close(); }
  }
  // The card at its native size: draw it in a 1080x1920 viewport and capture the canvas pixels.
  const b = await launch({ width: 1080, height: 1920 });
  try {
    await b.navigate(`${server.base}/index.html?jump=6&reduced=1`);
    await b.waitUntil(`!!document.querySelector('.screen.archetype canvas.is-drawn')`, { label: 'card drawn' });
    const dataUrl = await b.eval(`document.querySelector('.screen.archetype canvas').toDataURL('image/png')`);
    const file = path.join(out, 'card-1080x1920.png');
    await fs.writeFile(file, Buffer.from(dataUrl.split(',')[1], 'base64'));
    console.log(`${path.relative(ROOT, file)}  (canvas.toDataURL, the same pixels the download saves)`);
  } finally { await b.close(); }
} finally { await server.close(); }
