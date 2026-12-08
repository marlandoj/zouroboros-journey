import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drawCard, wrapText, cardFilename, CARD_W, CARD_H } from '../src/card.js';
import { normalizeJourney } from '../src/journey.js';
import { sample, stubContext, textBoxesFromCalls, ringBoxFromCalls, boxesIntersect } from './helpers.mjs';

const j = normalizeJourney(sample());

/** The F1 invariants, computed from the recorded canvas calls alone (never from drawCard's own report). */
function assertCardBounds(ctx, journey, { width = 1080, height = 1920 } = {}) {
  const boxes = textBoxesFromCalls(ctx);
  const ring = ringBoxFromCalls(ctx);
  assert.ok(boxes.length > 0, 'something was drawn');
  assert.ok(ring, 'the ring motif was drawn');
  for (const b of boxes) {
    assert.ok(b.x0 >= 0 && b.x1 <= width, `"${b.text}" runs past the card edge: x ${b.x0.toFixed(0)}..${b.x1.toFixed(0)}`);
    assert.ok(b.y0 >= 0 && b.y1 <= height, `"${b.text}" runs past the card edge: y ${b.y0.toFixed(0)}..${b.y1.toFixed(0)}`);
    assert.ok(!boxesIntersect(b, ring), `"${b.text}" (x ${b.x0.toFixed(0)}..${b.x1.toFixed(0)}, y ${b.y0.toFixed(0)}..${b.y1.toFixed(0)}) collides with the ring (${JSON.stringify(ring)})`);
  }
  for (let a = 0; a < boxes.length; a++) {
    for (let b = a + 1; b < boxes.length; b++) {
      assert.ok(!boxesIntersect(boxes[a], boxes[b]), `"${boxes[a].text}" overlaps "${boxes[b].text}"`);
    }
  }
  // Every stat label renders in full: its drawn lines join back to the label text.
  const drawn = boxes.map((b) => b.text);
  for (const ch of journey.chapters.slice(0, 6)) {
    const label = ch.headline.label.toUpperCase();
    const joined = joinLabel(drawn, label);
    assert.equal(joined, label, `label "${label}" was not drawn in full (saw: ${joined})`);
  }
  return { boxes, ring };
}

/** Find the consecutive drawn strings that rebuild `label` (wrapped lines are drawn back to back; a word split by character joins without a space). */
function joinLabel(drawn, label) {
  for (let i = 0; i < drawn.length; i++) {
    let acc = '';
    for (let k = i; k < drawn.length; k++) {
      const spaced = acc ? `${acc} ${drawn[k]}` : drawn[k];
      const glued = acc + drawn[k];
      acc = label.startsWith(spaced) ? spaced : glued;
      if (acc === label) return acc;
      if (!label.startsWith(acc)) break;
    }
  }
  return null;
}

test('card is 1080x1920 and paints the full ground first', () => {
  const ctx = stubContext();
  const layout = drawCard(ctx, j);
  assert.equal(layout.width, 1080);
  assert.equal(layout.height, 1920);
  assert.equal(CARD_W, 1080);
  assert.equal(CARD_H, 1920);
  const firstRect = ctx.calls.find((c) => c[0] === 'fillRect');
  assert.deepEqual(firstRect, ['fillRect', 0, 0, 1080, 1920]);
});

test('card text carries every headline display and card line verbatim, plus the archetype', () => {
  const ctx = stubContext();
  const { drawn } = drawCard(ctx, j);
  for (const c of j.chapters) assert.ok(drawn.includes(c.headline.display), c.headline.display);
  for (const ln of j.archetype.card.lines) assert.ok(drawn.includes(ln), ln);
  assert.ok(drawn.includes('THE SYSTEM THAT OUTLIVED ITS HOST') || drawn.join(' ').includes('OUTLIVED ITS HOST'));
  assert.ok(drawn.includes('2026 WRAPPED'));
  assert.ok(drawn.includes('ZOUROBOROS'));
  assert.ok(drawn.includes(j.meta.title));
});

test('card never draws a number that is not in the data', () => {
  const ctx = stubContext();
  const { drawn } = drawCard(ctx, j);
  const source = JSON.stringify(sample());
  const nums = drawn.join(' ').match(/\d[\d,.]*\d|\d/g) || [];
  assert.ok(nums.length > 0);
  for (const n of nums) assert.ok(source.includes(n), `card number "${n}" is not in journey.json`);
});

test('labels are drawn upper-case and in chapter order', () => {
  const ctx = stubContext();
  const { drawn } = drawCard(ctx, j);
  const labelIdx = j.chapters.map((c) => drawn.findIndex((s) => s === c.headline.label.toUpperCase() || c.headline.label.toUpperCase().startsWith(s)));
  for (const i of labelIdx) assert.ok(i >= 0);
  for (let i = 1; i < labelIdx.length; i++) assert.ok(labelIdx[i] > labelIdx[i - 1]);
});

test('every text baseline sits inside the canvas and body text stays clear of the footer', () => {
  const ctx = stubContext();
  const { footerY } = drawCard(ctx, j);
  const texts = ctx.calls.filter((c) => c[0] === 'fillText').map(([, s, x, y]) => ({ s, x, y }));
  for (const t of texts) {
    assert.ok(t.y > 0 && t.y < 1920, `${t.s} at y=${t.y}`);
    assert.ok(t.x >= 0 && t.x <= 1080, `${t.s} at x=${t.x}`);
  }
  const body = texts.filter((t) => t.y < footerY);
  const footer = texts.filter((t) => t.y >= footerY);
  assert.equal(footer.length, 2, 'exactly the two footer strings sit on or below the footer line');
  assert.ok(Math.max(...body.map((t) => t.y)) <= footerY - 60, 'body text leaves room above the footer');
  // Baselines in the left column never overlap: consecutive ones are at least 24px apart.
  const leftCol = body.filter((t) => t.x < 200).map((t) => t.y).sort((a, b) => a - b);
  for (let i = 1; i < leftCol.length; i++) assert.ok(leftCol[i] - leftCol[i - 1] >= 24, `left-column baselines ${leftCol[i - 1]} and ${leftCol[i]} collide`);
});

test('a journey with many chapters and long card lines still fits (rows and lines are capped and compacted)', () => {
  const big = normalizeJourney({
    meta: { subject: 'Big', year: 2026 },
    chapters: Array.from({ length: 9 }, (_, i) => ({ id: `c${i}`, title: `C${i}`, headline: { value: i * 1000, label: `LABEL NUMBER ${i} THAT IS QUITE LONG INDEED` } })),
    archetype: { name: 'A VERY LONG ARCHETYPE NAME THAT WRAPS ONTO SEVERAL LINES FOR SURE', card: { lines: Array.from({ length: 8 }, (_, i) => `line ${i}`) } },
  });
  const ctx = stubContext();
  const { chapters, cardLines, footerY } = drawCard(ctx, big);
  assert.equal(chapters, 6);
  assert.equal(cardLines, 5);
  const ys = ctx.calls.filter((c) => c[0] === 'fillText' && c[3] < footerY).map((c) => c[3]);
  assert.ok(Math.max(...ys) <= footerY - 60);
  assertCardBounds(ctx, big);
});

// ---- F1 regression: text bounds for every drawn string (fails on the shipped layout, where the first
// stat label sat inside the ring's box and wrapped lines past the second were dropped).

test('F1: every drawn string sits fully inside the card, none overlaps another, none enters the ring', () => {
  const ctx = stubContext();
  const layout = drawCard(ctx, j);
  const { boxes, ring } = assertCardBounds(ctx, j);
  assert.deepEqual(layout.clipped, [], 'nothing on the sample card had to be ellipsized');
  // drawCard's own report (what the browser test reads) agrees with the recorded calls.
  assert.equal(layout.boxes.length, boxes.length);
  for (let i = 0; i < boxes.length; i++) {
    assert.equal(layout.boxes[i].text, boxes[i].text);
    assert.ok(Math.abs(layout.boxes[i].x0 - boxes[i].x0) < 0.01 && Math.abs(layout.boxes[i].y1 - boxes[i].y1) < 0.01, `box ${i} differs from the report`);
  }
  assert.deepEqual(layout.ring, ring);
  // The ring owns the top-right corner; the stat column starts below it.
  const labels = layout.boxes.filter((b) => b.kind === 'label');
  assert.equal(labels.length, j.chapters.length, 'each sample label fits on one line');
  assert.ok(Math.min(...labels.map((b) => b.y0)) > ring.y1, 'labels start below the ring');
});

test('F1: the layout holds under a wide fallback font (0.78em glyphs) — labels wrap or shrink, never clip', () => {
  const ctx = stubContext({ glyph: 0.78 });
  const layout = drawCard(ctx, j);
  assertCardBounds(ctx, j);
  assert.deepEqual(layout.clipped.filter((c) => c.kind === 'label'), []);
});

test('F1: long labels, a long subject and a long title wrap or shrink inside their columns; a label never ellipsizes', () => {
  const long = normalizeJourney({
    meta: { subject: 'A Subject Name Long Enough To Reach The Ring Motif', year: 2026, title: 'A title so long that it could never fit on one footer line of the share card at the usual size' },
    chapters: [
      { id: 'hosts', title: 'Hosts', headline: { value: 3, label: 'HOSTS, ONE SYSTEM, UNINTERRUPTED THROUGHOUT THE WHOLE YEAR' } },
      { id: 'x', title: 'X', headline: { value: 1234567, label: 'SUPERCALIFRAGILISTICEXPIALIDOCIOUSLYLONGSINGLEWORD' } },
      { id: 'y', title: 'Y', headline: { value: 2.5, label: 'AVERAGE SOMETHING PER SOMETHING ELSE' } },
    ],
  });
  const ctx = stubContext();
  const layout = drawCard(ctx, long);
  assertCardBounds(ctx, long);
  assert.deepEqual(layout.clipped.filter((c) => c.kind === 'label'), [], 'labels are never ellipsized');
  assert.ok(layout.boxes.filter((b) => b.kind === 'label').length > 3, 'long labels wrapped onto extra lines');
  assert.ok(layout.boxes.find((b) => b.text === '2.5'), 'a fractional headline is drawn exactly as displayed');
  const footer = layout.boxes.filter((b) => b.kind === 'footer');
  assert.equal(footer.length, 2);
  assert.ok(!boxesIntersect(footer[0], footer[1]), 'the two footer lines never overlap');
});

test('wrapText breaks on measured width and never drops words', () => {
  const ctx = stubContext();
  ctx.font = '600 30px x';
  const text = 'the quick brown fox jumps over the lazy dog';
  const lines = wrapText(ctx, text, 200);
  assert.ok(lines.length > 1);
  assert.equal(lines.join(' '), text);
  assert.deepEqual(wrapText(ctx, 'single', 10000), ['single']);
  // A single word wider than the column is split by character rather than drawn past the edge.
  const split = wrapText(ctx, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 100);
  assert.ok(split.length > 1);
  assert.equal(split.join(''), 'ABCDEFGHIJKLMNOPQRSTUVWXYZ');
  for (const ln of split) assert.ok(ctx.measureText(ln).width <= 100);
});

test('download filename is a safe slug', () => {
  assert.equal(cardFilename(j), 'zouroboros-2026-wrapped.png');
  assert.equal(cardFilename({ meta: { subject: 'A / B & C', year: 2027 } }), 'a-b-c-2027-wrapped.png');
});
