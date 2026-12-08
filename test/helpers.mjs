import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const read = (rel) => readFileSync(path.join(ROOT, rel), 'utf8');
export const sampleText = () => read('journey.json');
export const sample = () => JSON.parse(sampleText());
export const clone = (v) => JSON.parse(JSON.stringify(v));

/** The headline figures as verified in DATA.md. The tests pin the dataset to these. */
export const VERIFIED = Object.freeze({
  hosts: 3,
  factory: 1475,
  games: 4,
  estate: 46,
  proof: 1,
  factoryCardsRun: 1680,
  year: 2026,
});

/**
 * A recording 2D-context stub for card tests. Glyph widths are per-family
 * estimates on the wide side (DejaVu Sans Bold caps run ~0.72em, mono 0.6em)
 * so a layout that passes here is not relying on a narrow font.
 */
export function stubContext({ glyph } = {}) {
  const calls = [];
  const noop = (name) => (...args) => { calls.push([name, ...args]); };
  const ctx = {
    calls,
    font: '',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    globalAlpha: 1,
    textAlign: 'left',
    textBaseline: 'alphabetic',
    measureText(text) {
      const px = Number((/(\d+(?:\.\d+)?)px/.exec(this.font) || [0, 16])[1]);
      const weight = Number((/^(\d{3})\s/.exec(this.font) || [0, 400])[1]);
      const em = glyph ?? (/mono/i.test(this.font) ? 0.6 : weight >= 700 ? 0.7 : 0.58);
      return { width: String(text).length * px * em, actualBoundingBoxAscent: px * 0.76, actualBoundingBoxDescent: px * 0.22 };
    },
    createLinearGradient: () => ({ addColorStop() {} }),
  };
  for (const m of ['fillRect', 'beginPath', 'arc', 'stroke', 'moveTo', 'lineTo', 'save', 'restore', 'translate', 'rotate', 'setLineDash']) ctx[m] = noop(m);
  // fillText also records the font, alignment and line width in force at the time, so tests can
  // rebuild every string's box without trusting anything drawCard reports about itself.
  ctx.fillText = (s, x, y) => { calls.push(['fillText', s, x, y, { font: ctx.font, textAlign: ctx.textAlign }]); };
  ctx.arc = (...args) => { calls.push(['arc', ...args, { lineWidth: ctx.lineWidth }]); };
  return ctx;
}

/** Boxes of every string a stub recorded, measured with the font that drew it. Independent of drawCard's own report. */
export function textBoxesFromCalls(ctx) {
  return ctx.calls.filter((c) => c[0] === 'fillText').map(([, s, x, y, { font, textAlign }]) => {
    const saved = ctx.font;
    ctx.font = font;
    const m = ctx.measureText(s);
    ctx.font = saved;
    const x0 = textAlign === 'right' ? x - m.width : textAlign === 'center' ? x - m.width / 2 : x;
    return { text: s, x0, y0: y - m.actualBoundingBoxAscent, x1: x0 + m.width, y1: y + m.actualBoundingBoxDescent, baseline: y };
  });
}

/** Bounding box of the ring motif from the recorded translate + arc calls (stroke width included). */
export function ringBoxFromCalls(ctx) {
  let tx = 0, ty = 0, box = null;
  for (const c of ctx.calls) {
    if (c[0] === 'translate') { tx = c[1]; ty = c[2]; }
    if (c[0] === 'restore') { tx = 0; ty = 0; }
    if (c[0] === 'arc' && !box) {
      const [, cx, cy, r] = c;
      const half = (c[c.length - 1].lineWidth || 0) / 2;
      box = { x0: tx + cx - r - half, y0: ty + cy - r - half, x1: tx + cx + r + half, y1: ty + cy + r + half };
    }
  }
  return box;
}

export const boxesIntersect = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
