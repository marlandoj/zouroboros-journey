import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TIMING, easeOutQuart, countValueAt, countUp, prefersReducedMotion, revealDuration, settle, decimalsOf } from '../src/motion.js';
import { formatDisplay } from '../src/journey.js';
import { read } from './helpers.mjs';

test('quartic ease-out: 0 -> 0, 1 -> 1, monotonic, fast early', () => {
  assert.equal(easeOutQuart(0), 0);
  assert.equal(easeOutQuart(1), 1);
  assert.equal(easeOutQuart(-1), 0);
  assert.equal(easeOutQuart(2), 1);
  let prev = 0;
  for (let i = 1; i <= 100; i++) { const v = easeOutQuart(i / 100); assert.ok(v >= prev); prev = v; }
  assert.ok(easeOutQuart(0.5) > 0.9, 'more than 90% of the way at half time');
});

test('count values stay integers for integer targets and land exactly on the target', () => {
  assert.equal(countValueAt(1475, 0), 0);
  assert.equal(countValueAt(1475, 1), 1475);
  assert.equal(countValueAt(46, 1), 46);
  for (let i = 0; i <= 20; i++) assert.ok(Number.isInteger(countValueAt(1475, i / 20)));
  assert.ok(countValueAt(1475, 0.5) > 1300 && countValueAt(1475, 0.5) < 1475);
});

test('reduced motion: countUp writes the final formatted value immediately', async () => {
  const el = { textContent: '' };
  const out = await countUp(el, 1475, { format: formatDisplay, reduced: true });
  assert.equal(out, '1,475');
  assert.equal(el.textContent, '1,475');
});

test('animated countUp climbs through intermediate values and ends exactly on the formatted target', async () => {
  const el = { textContent: '' };
  const seen = [];
  const proxy = new Proxy(el, { set(t, k, v) { if (k === 'textContent') seen.push(v); t[k] = v; return true; } });
  const out = await countUp(proxy, 1475, { format: formatDisplay, reduced: false, duration: 200 });
  assert.equal(out, '1,475');
  assert.equal(el.textContent, '1,475');
  assert.ok(seen.length >= 3, `expected several frames, saw ${seen.length}`);
  const nums = seen.map((s) => Number(s.replace(/,/g, '')));
  for (let i = 1; i < nums.length; i++) assert.ok(nums[i] >= nums[i - 1], 'never counts backwards');
  assert.ok(nums.some((n) => n > 0 && n < 1475), 'shows at least one in-between value');
  await settle();
});

// ---- F3: fractional headline values are never rounded to an integer, during or after the count-up.

test('F3: formatDisplay keeps every fractional digit (2.5 -> "2.5", 2.345 -> "2.345") and groups the integer part', () => {
  assert.equal(formatDisplay(2.5), '2.5');
  assert.equal(formatDisplay(0.75), '0.75');
  assert.equal(formatDisplay(2.345), '2.345');
  assert.equal(formatDisplay(1234.5), '1,234.5');
  assert.equal(formatDisplay(-3.25), '-3.25');
  assert.equal(formatDisplay(1475), '1,475');
  assert.equal(formatDisplay(1234567), '1,234,567');
  assert.equal(formatDisplay(NaN), '');
});

test('F3: countValueAt counts a fractional target in its own precision and lands on the target itself', () => {
  assert.equal(countValueAt(2.5, 1), 2.5);
  assert.equal(countValueAt(2.345, 1), 2.345);
  assert.equal(countValueAt(1234.5, 1), 1234.5);
  assert.equal(decimalsOf(2.5), 1);
  assert.equal(decimalsOf(2.345), 3);
  assert.equal(decimalsOf(1475), 0);
  for (let i = 0; i <= 20; i++) {
    const v = countValueAt(2.5, i / 20);
    assert.ok(v >= 0 && v <= 2.5, `frame ${i} in range: ${v}`);
    assert.equal(decimalsOf(v) <= 1, true, `frame ${i} shows at most one decimal: ${v}`);
  }
  assert.ok(countValueAt(2.5, 0.3) > 0 && countValueAt(2.5, 0.3) < 2.5, 'an in-between frame is fractional, not snapped');
});

test('F3: countUp on 2.5 rests at exactly "2.5" (plain and with the dataset formatter), never "2" or "3"', async () => {
  for (const format of [formatDisplay, String]) {
    const el = { textContent: '' };
    const seen = [];
    const proxy = new Proxy(el, { set(t, k, v) { if (k === 'textContent') seen.push(v); t[k] = v; return true; } });
    const out = await countUp(proxy, 2.5, { format, reduced: false, duration: 160 });
    assert.equal(out, '2.5');
    assert.equal(el.textContent, '2.5');
    assert.equal(seen[seen.length - 1], '2.5', 'the last frame written is the exact value');
    for (const s of seen) assert.ok(Number(s) <= 2.5, `frame ${s} never overshoots`);
    assert.ok(!seen.includes('3'), 'never rounds up to 3');
    await settle();
  }
  const el = { textContent: '' };
  assert.equal(await countUp(el, 2.5, { format: formatDisplay, reduced: true }), '2.5');
  assert.equal(el.textContent, '2.5');
});

test('F3: a loaded journey with a fractional value and no display string shows "2.5" exactly', async () => {
  const { normalizeJourney } = await import('../src/journey.js');
  const j = normalizeJourney({ meta: { subject: 'Frac', year: 2026 }, chapters: [{ id: 'avg', title: 'Avg', headline: { value: 2.5, label: 'AVERAGE' } }] });
  assert.equal(j.chapters[0].headline.display, '2.5');
  assert.equal(j.archetype.card.lines[0], '2.5 average');
  const k = normalizeJourney({ meta: { subject: 'Frac', year: 2026 }, chapters: [{ id: 'avg', title: 'Avg', headline: { value: 2.5, display: '2.50', label: 'AVERAGE' } }] });
  assert.equal(k.chapters[0].headline.display, '2.50', 'a dataset display string is kept verbatim');
});

test('prefersReducedMotion reads matchMedia and is safe without a window', () => {
  assert.equal(prefersReducedMotion(null), false);
  assert.equal(prefersReducedMotion({ matchMedia: () => ({ matches: true }) }), true);
  assert.equal(prefersReducedMotion({ matchMedia: () => ({ matches: false }) }), false);
});

test('reveal duration grows with the stagger', () => {
  assert.equal(revealDuration(0), 0);
  assert.equal(revealDuration(1), TIMING.reveal);
  assert.equal(revealDuration(4), TIMING.reveal + 3 * TIMING.stagger);
});

test('CSS motion tokens equal the JS TIMING constants', () => {
  const css = read('src/styles.css');
  const token = (name) => Number(/--t-([a-z]+):\s*(\d+)ms/.exec(css.match(new RegExp(`--t-${name}:\\s*\\d+ms`))[0])[2]);
  assert.equal(token('countup'), TIMING.countUp);
  assert.equal(token('reveal'), TIMING.reveal);
  assert.equal(token('stagger'), TIMING.stagger);
  assert.equal(token('transition'), TIMING.transition);
  assert.equal(token('press'), TIMING.press);
});

test('CSS honours prefers-reduced-motion: animations and transitions off, reveals visible', () => {
  const css = read('src/styles.css');
  const block = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
  assert.ok(block.length > 0, 'reduced-motion block present');
  assert.match(block, /animation:\s*none\s*!important/);
  assert.match(block, /transition:\s*none\s*!important/);
  assert.match(block, /\[data-reveal\]\s*\{\s*opacity:\s*1;\s*transform:\s*none;/);
});

test('every @keyframes animates only transform and opacity (compositor-friendly, reduced-motion safe)', () => {
  const css = read('src/styles.css');
  const frames = css.match(/@keyframes\s+[\w-]+\s*\{[^}]*\}(\s*\})?/g) || [];
  assert.ok(frames.length >= 5);
  for (const f of frames) {
    const props = [...f.matchAll(/([a-z-]+)\s*:/g)].map((m) => m[1]).filter((p) => !['from', 'to'].includes(p));
    for (const p of props) assert.ok(['transform', 'opacity'].includes(p), `${p} in ${f.split('{')[0].trim()}`);
  }
});
