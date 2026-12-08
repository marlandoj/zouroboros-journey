// browser.test.mjs — the fix-round checks that only a real browser can make:
//   F1  the share card's text bounds with the browser's real fonts (no clipping, no overlap, nothing in the ring)
//   F2  the archetype screen fits its controls at 420x860 and 360x640; Download is reached by a real
//       coordinate click and a download event fires; tap zones never cover an interactive control
//   F3  a pasted journey with a fractional value rests at "2.5" on screen
//   F4  a supplied archetype name the rule does not produce is overruled on screen and on the card
//   F6  loading a second dataset after finishing a first starts clean at S1 with no stale state
// Drives dist/ in headless Chromium over the DevTools protocol (test/browser-helpers.mjs, no deps).
// Skips cleanly when no browser is installed or dist/ is not built (verify.sh builds it first).

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs, existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launch, serveDir, findBrowser, pngSize, DIST, HIT_TEST_SNIPPET } from './browser-helpers.mjs';
import { sample } from './helpers.mjs';

const browser = findBrowser();
const skip = !browser ? 'no headless Chromium found' : !existsSync(path.join(DIST, 'index.html')) ? 'dist/ not built' : false;
const expected = sample();
const DISPLAYS = expected.chapters.map((c) => c.headline.display);

let server;
before(async () => { if (!skip) server = await serveDir(DIST); });
after(async () => { if (server) await server.close(); });

const url = (q = '') => `${server.base}/index.html${q}`;
const sel = (s) => JSON.stringify(s);

/** Bounding rect + centre of the first element matching `selector`, or null. */
async function rectOf(b, selector) {
  return b.eval(`(() => { const e = document.querySelector(${sel(selector)}); if (!e) return null; const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, cx: r.left + r.width / 2, cy: r.top + r.height / 2, w: r.width, h: r.height }; })()`);
}

/**
 * A real click at the centre of an element. By default the element must already sit inside the
 * initial viewport (the F2 contract for the archetype screen); `scroll: true` first scrolls it into
 * view the way a visitor would on the tall, scrollable loader screen.
 */
async function clickEl(b, selector, { scroll = false } = {}) {
  if (scroll) await b.eval(`(() => { document.querySelector(${sel(selector)})?.scrollIntoView({ block: 'center' }); return true; })()`);
  const r = await rectOf(b, selector);
  assert.ok(r, `${selector} is in the DOM`);
  assert.ok(r.top >= 0 && r.bottom <= b.height && r.left >= 0 && r.right <= b.width, `${selector} sits inside the ${b.width}x${b.height} viewport (y ${Math.round(r.top)}..${Math.round(r.bottom)})`);
  const hit = await b.eval(`(() => { const e = document.querySelector(${sel(selector)}); const h = document.elementFromPoint(${r.cx}, ${r.cy}); return h && (h === e || e.contains(h)) ? 'ok' : (h ? (h.id || h.className || h.tagName) : 'nothing'); })()`);
  assert.equal(hit, 'ok', `a hit-test at the centre of ${selector} reaches it (got ${hit})`);
  await b.click(r.cx, r.cy);
  return r;
}

/** Wait until no screen is mid-transition (enter/leave animations shift the layout while they run). */
const IDLE = `document.getElementById('stage').getAttribute('aria-busy') === 'false' && document.querySelectorAll('.screen').length === 1`;
const settled = (b) => b.waitUntil(`${IDLE} && !document.querySelector('.screen.enter-fwd, .screen.enter-back, .screen.leave-fwd, .screen.leave-back') && document.querySelector('.screen').getAnimations().every((a) => a.playState === 'finished')`, { label: 'screen transition settled' });

/** Every interactive control currently inside the viewport is reachable by a hit-test (nothing sits on top of it). */
async function assertControlsReachable(b, label) {
  await settled(b);
  const controls = await b.eval(HIT_TEST_SNIPPET);
  const visible = controls.filter((c) => c.inViewport && c.tag !== 'INPUT'); // the 1px file input is driven through its label
  assert.ok(visible.length > 0, `${label}: controls in the viewport`);
  for (const c of visible) assert.ok(c.reachable, `${label}: ${c.id || c.text} is covered by ${c.hitBy}`);
  return controls;
}

/** Walk S1..SN with real clicks on Next, waiting for each headline to rest on its display string. */
async function walkChapters(b) {
  for (let i = 1; i <= DISPLAYS.length; i++) {
    const want = DISPLAYS[i - 1];
    await b.waitUntil(`${IDLE} && document.querySelector('.screen[data-screen="${i}"] .headline')?.textContent === ${sel(want)}`, { label: `S${i} headline rests on ${want}` });
    await assertControlsReachable(b, `S${i}`);
    await clickEl(b, '#btn-next');
  }
  await b.waitUntil(`${IDLE} && !!document.querySelector('.screen.archetype canvas.is-drawn')`, { label: 'S6 with the card drawn' });
}

async function downloadFlow(b, dir, label) {
  await settled(b);
  const btn = await rectOf(b, '#btn-download');
  assert.ok(btn, 'Download button present');
  assert.ok(btn.top >= 0 && btn.bottom <= b.height, `${label}: Download button is inside the initial viewport (y ${Math.round(btn.top)}..${Math.round(btn.bottom)} of ${b.height})`);
  assert.equal(await b.eval('document.getElementById("tap-zones").hidden'), true, `${label}: tap zones are off on the archetype screen`);
  const controls = await assertControlsReachable(b, `${label} S6`);
  assert.ok(controls.find((c) => c.id === 'btn-download' && c.inViewport && c.reachable));

  const begin = b.waitFor('Browser.downloadWillBegin', () => true, 15000);
  await clickEl(b, '#btn-download');
  const ev = await begin;
  assert.equal(ev.suggestedFilename, 'zouroboros-2026-wrapped.png');
  const done = await b.waitFor('Browser.downloadProgress', (p) => p.guid === ev.guid && (p.state === 'completed' || p.state === 'canceled'), 15000);
  assert.equal(done.state, 'completed');
  const file = path.join(dir, ev.guid);
  const buf = await fs.readFile(file);
  assert.deepEqual(pngSize(buf), { width: 1080, height: 1920 }, 'the saved file is the 1080x1920 PNG');
  assert.ok(buf.length > 10000, `PNG is ${buf.length} bytes`);
}

test('F2 @420x860: a real tap on Download fires a download event; every control on every screen is reachable', { skip }, async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'journey-dl-'));
  const b = await launch({ bin: browser, width: 420, height: 860, downloadDir: dir });
  try {
    await b.navigate(url());
    await assertControlsReachable(b, 'S0');
    await clickEl(b, '#btn-sample', { scroll: true });
    await walkChapters(b);
    await downloadFlow(b, dir, '420x860');
  } finally {
    await b.close();
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('F2 @360x640: Download sits inside the initial viewport and a real tap downloads the PNG', { skip }, async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'journey-dl-'));
  const b = await launch({ bin: browser, width: 360, height: 640, downloadDir: dir });
  try {
    await b.navigate(url('?reduced=1'));
    await clickEl(b, '#btn-sample', { scroll: true });
    await walkChapters(b);
    await downloadFlow(b, dir, '360x640');
    // A touch tap (not just a mouse click) reaches the button too.
    const r = await rectOf(b, '#btn-download');
    const begin = b.waitFor('Browser.downloadWillBegin', () => true, 15000);
    await b.tap(r.cx, r.cy);
    assert.equal((await begin).suggestedFilename, 'zouroboros-2026-wrapped.png');
  } finally {
    await b.close();
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('F6/F3/F4: a second dataset after finishing the first starts clean at S1; 2.5 rests at "2.5"; the rule overrules a supplied name', { skip }, async () => {
  const b = await launch({ bin: browser, width: 420, height: 860 });
  try {
    await b.navigate(url('?reduced=1'));
    await clickEl(b, '#btn-sample', { scroll: true });
    await walkChapters(b);
    assert.equal(await b.eval(`document.querySelectorAll('#progress li').length`), DISPLAYS.length + 1);

    // Back to the loader through the real restart control: nothing carried over.
    await clickEl(b, '.archetype .btn-ghost');
    await b.waitUntil(`${IDLE} &&!!document.querySelector('.screen.loader')`, { label: 'loader back' });
    const clean = await b.eval(`({ progress: document.querySelectorAll('#progress li').length, chrome: document.getElementById('chrome').hidden, navbar: document.getElementById('navbar').hidden, taps: document.getElementById('tap-zones').hidden, canvases: document.querySelectorAll('canvas').length, title: document.title })`);
    assert.deepEqual(clean, { progress: 0, chrome: true, navbar: true, taps: true, canvases: 0, title: '2026 Wrapped — The Zouroboros Journey' });

    // Paste a second journey: 2 chapters, a fractional headline, 1 host, and a claimed name the rule does not produce.
    const second = {
      meta: { subject: 'Second Load', year: 2025 },
      chapters: [
        { id: 'hosts', title: 'Hosts', headline: { value: 1, label: 'HOST, ONE SYSTEM' }, lines: ['Stayed put.'] },
        { id: 'avg', title: 'Average', headline: { value: 2.5, label: 'AVERAGE SOMETHING' }, lines: ['Two and a half.'] },
      ],
      archetype: { name: 'THE SYSTEM THAT OUTLIVED ITS HOST' },
    };
    await clickEl(b, '.paste summary', { scroll: true });
    await b.eval(`(() => { const t = document.querySelector('.paste textarea'); t.value = ${sel(JSON.stringify(second))}; return true; })()`);
    await clickEl(b, '.paste button', { scroll: true });
    await b.waitUntil(`${IDLE} &&!!document.querySelector('.screen[data-screen="1"]')`, { label: 'second journey S1' });
    const s1 = await b.eval(`({ progress: document.querySelectorAll('#progress li').length, active: [...document.querySelectorAll('#progress li')].findIndex((li) => li.classList.contains('active')), done: document.querySelectorAll('#progress li.done').length, eyebrow: document.querySelector('.screen .eyebrow').textContent, headline: document.querySelector('.screen .headline').textContent, stale: document.querySelectorAll('.archetype, canvas').length, title: document.title })`);
    assert.equal(s1.progress, 3, 'progress shows the new chapter count (+ archetype), not the old 6');
    assert.equal(s1.active, 0);
    assert.equal(s1.done, 0, 'no stale progress');
    assert.match(s1.eyebrow, /Chapter 01 \/ 02/);
    assert.equal(s1.headline, '1');
    assert.equal(s1.stale, 0, 'no stale card');
    assert.equal(s1.title, '2025 Wrapped — Second Load');

    await clickEl(b, '#btn-next');
    await b.waitUntil(`${IDLE} &&document.querySelector('.screen[data-screen="2"] .headline')?.textContent === '2.5'`, { label: 'S2 rests at 2.5' });
    assert.equal(await b.eval(`document.querySelector('.screen[data-screen="2"] .headline').textContent`), '2.5', 'F3: the fractional value rests at exactly 2.5');

    await clickEl(b, '#btn-next');
    await b.waitUntil(`${IDLE} &&!!document.querySelector('.screen.archetype canvas.is-drawn')`, { label: 'second journey archetype' });
    const s3 = await b.eval(`({ name: document.querySelector('.archetype .headline').textContent, supplied: document.getElementById('supplied-name')?.textContent || null, evidence: document.querySelector('.evidence').textContent, progress: document.querySelectorAll('#progress li').length })`);
    assert.equal(s3.name, 'THE SYSTEM THAT KEPT ITS HOST', 'F4: the award is the rule result');
    assert.match(s3.supplied, /Supplied by data: "THE SYSTEM THAT OUTLIVED ITS HOST"/);
    assert.match(s3.evidence, /RULE NOT MET · 1 host < 3/);
    assert.equal(s3.progress, 3);
    const cardText = await b.eval(`import('/card.js').then(async (c) => { const j = (await import('/journey.js')).normalizeJourney(${JSON.stringify(second)}); const cv = document.createElement('canvas'); return c.renderCard(cv, j).layout.drawn.join(' | '); })`);
    assert.ok(cardText.includes('KEPT ITS HOST') && !cardText.includes('OUTLIVED ITS HOST'), 'F4: the card carries the derived name only');
    assert.ok(cardText.includes('2.5'), 'the card shows 2.5 verbatim');
    await downloadReady(b);

    // "Load another" from the navbar resets just as cleanly.
    await clickEl(b, '#btn-next');
    await b.waitUntil(`${IDLE} &&!!document.querySelector('.screen.loader') && document.querySelectorAll('#progress li').length === 0`, { label: 'loader clean again' });
  } finally {
    await b.close();
  }
});

async function downloadReady(b) {
  const r = await rectOf(b, '#btn-download');
  assert.ok(r && r.top >= 0 && r.bottom <= b.height, 'Download is inside the viewport for the second journey too');
}

test('F1 in the browser: the card measured with real fonts has no clipped label, no overlap and nothing inside the ring', { skip }, async () => {
  const b = await launch({ bin: browser, width: 420, height: 860 });
  try {
    await b.navigate(url());
    const fixtures = {
      sample: expected,
      long: {
        meta: { subject: 'A Subject Name Long Enough To Reach The Ring Motif', year: 2026, title: 'A title so long that it could never fit on one footer line of the share card at the usual size' },
        chapters: [
          { id: 'hosts', title: 'Hosts', headline: { value: 3, label: 'HOSTS, ONE SYSTEM, UNINTERRUPTED THROUGHOUT THE WHOLE YEAR' } },
          { id: 'x', title: 'X', headline: { value: 1234567, label: 'SUPERCALIFRAGILISTICEXPIALIDOCIOUSLYLONGSINGLEWORD' } },
          { id: 'y', title: 'Y', headline: { value: 2.5, label: 'AVERAGE SOMETHING PER SOMETHING ELSE' } },
          { id: 'z', title: 'Z', headline: { value: 46, label: 'TOOLS' } },
          { id: 'w', title: 'W', headline: { value: 1, label: 'HACKYARD CHAMPIONSHIP' } },
          { id: 'v', title: 'V', headline: { value: 99, label: 'ONE MORE ROW TO FILL THE BUDGET' } },
        ],
      },
    };
    for (const [name, fixture] of Object.entries(fixtures)) {
      const layout = await b.eval(`import('/card.js').then(async (c) => { const j = (await import('/journey.js')).normalizeJourney(${JSON.stringify(fixture)}); const cv = document.createElement('canvas'); const { layout } = c.renderCard(cv, j); return { boxes: layout.boxes, ring: layout.ring, clipped: layout.clipped, drawn: layout.drawn, displays: j.chapters.map((ch) => ch.headline.display) }; })`);
      const { boxes, ring } = layout;
      assert.ok(boxes.length > 10, `${name}: strings drawn`);
      for (const bx of boxes) {
        assert.ok(bx.x0 >= 0 && bx.x1 <= 1080 && bx.y0 >= 0 && bx.y1 <= 1920, `${name}: "${bx.text}" inside the card (x ${bx.x0.toFixed(0)}..${bx.x1.toFixed(0)}, y ${bx.y0.toFixed(0)}..${bx.y1.toFixed(0)})`);
        const inRing = bx.x0 < ring.x1 && ring.x0 < bx.x1 && bx.y0 < ring.y1 && ring.y0 < bx.y1;
        assert.ok(!inRing, `${name}: "${bx.text}" enters the ring`);
      }
      for (let i = 0; i < boxes.length; i++) for (let k = i + 1; k < boxes.length; k++) {
        const a = boxes[i], c = boxes[k];
        assert.ok(!(a.x0 < c.x1 && c.x0 < a.x1 && a.y0 < c.y1 && c.y0 < a.y1), `${name}: "${a.text}" overlaps "${c.text}"`);
      }
      assert.deepEqual(layout.clipped.filter((c) => c.kind === 'label'), [], `${name}: no label was ellipsized`);
      const drawn = layout.drawn.join('\n');
      fixture.chapters.slice(0, 6).forEach((ch, i) => {
        const label = ch.headline.label.toUpperCase();
        const lines = layout.boxes.filter((bx) => bx.kind === 'label').map((bx) => bx.text);
        const rebuilt = lines.join(' ').replace(/ /g, '');
        assert.ok(rebuilt.includes(label.replace(/ /g, '')), `${name}: label "${label}" drawn in full (saw ${lines.join(' / ')})`);
        assert.ok(drawn.includes(layout.displays[i]), `${name}: ${ch.id} display "${layout.displays[i]}" on the card`);
      });
    }
  } finally {
    await b.close();
  }
});
