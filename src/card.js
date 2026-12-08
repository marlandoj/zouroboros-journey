// card.js — the 1080x1920 share card, drawn from the journey with canvas 2D.
// drawCard() takes any 2D-context-like object so the tests can run it against
// a recording stub and assert exactly which strings reach the canvas, and
// where: every drawn string is returned with its measured bounds so the tests
// (and the headless browser check) can prove nothing is clipped or overlapping.
//
// Layout is measured, never assumed: every string is fitted to its column with
// ctx.measureText (shrink, wrap, split long words, ellipsize as a last resort),
// the ring motif owns the top-right corner and no text enters its box, and the
// vertical budget is laid out bottom-up from the footer so the rows always
// end above the archetype block whatever the chapter count.

export const CARD_W = 1080;
export const CARD_H = 1920;
export const MAX_ROWS = 6;
export const MAX_CARD_LINES = 5;

export const PALETTE = Object.freeze({
  ink: '#0a0d16',
  ink2: '#121a2b',
  paper: '#f4efe3',
  dim: 'rgba(244,239,227,0.62)',
  acid: '#d9ff47',
  ember: '#ff6a45',
  tide: '#4fd1c5',
});

const FONT_SANS = '"Avenir Next", "Segoe UI", system-ui, -apple-system, Helvetica, Arial, sans-serif';
const FONT_MONO = '"SF Mono", "JetBrains Mono", Menlo, Consolas, "Liberation Mono", monospace';
const ELLIPSIS = '…';

/** Break text into lines that fit maxWidth using ctx.measureText. Words wider than maxWidth are split by character. */
export function wrapText(ctx, text, maxWidth) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  const push = (w) => {
    const probe = line ? `${line} ${w}` : w;
    if (ctx.measureText(probe).width <= maxWidth || !line) line = probe;
    else { lines.push(line); line = w; }
  };
  for (const w of words) {
    if (ctx.measureText(w).width <= maxWidth) { push(w); continue; }
    // A single word wider than the column: break it by character so nothing is ever clipped.
    let chunk = '';
    for (const ch of w) {
      if (ctx.measureText(chunk + ch).width <= maxWidth || !chunk) chunk += ch;
      else { push(chunk); chunk = ch; }
    }
    if (chunk) push(chunk);
  }
  if (line) lines.push(line);
  return lines;
}

/** Fit a single line into maxWidth by shrinking the font size down to minPx. Returns the px used. */
function fitFont(ctx, text, weight, startPx, minPx, family, maxWidth) {
  let px = startPx;
  while (px > minPx) {
    ctx.font = `${weight} ${px}px ${family}`;
    if (ctx.measureText(text).width <= maxWidth) return px;
    px -= 2;
  }
  ctx.font = `${weight} ${minPx}px ${family}`;
  return minPx;
}

/** Shorten text with an ellipsis until it measures within maxWidth (at the current font). */
function ellipsize(ctx, text, maxWidth) {
  let s = String(text);
  if (ctx.measureText(s).width <= maxWidth) return { text: s, clipped: false };
  while (s.length > 1 && ctx.measureText(s.trimEnd() + ELLIPSIS).width > maxWidth) s = s.slice(0, -1);
  return { text: s.trimEnd() + ELLIPSIS, clipped: true };
}

/**
 * Fit text into at most maxLines lines of maxWidth: shrink from startPx until
 * it wraps within the budget; at minPx keep the first maxLines lines and
 * ellipsize the last one. Returns { px, lines, clipped }.
 */
function fitLines(ctx, text, { weight, family, startPx, minPx, maxWidth, maxLines }) {
  let px = startPx;
  for (;;) {
    ctx.font = `${weight} ${px}px ${family}`;
    const lines = wrapText(ctx, text, maxWidth);
    if (lines.length <= maxLines) return { px, lines, clipped: false };
    if (px <= minPx) {
      const kept = lines.slice(0, maxLines);
      const rest = lines.slice(maxLines - 1).join(' ');
      kept[maxLines - 1] = ellipsize(ctx, rest, maxWidth).text;
      return { px, lines: kept, clipped: true };
    }
    px = Math.max(minPx, px - 2);
  }
}

/** Font px parsed back out of ctx.font. */
const fontPx = (ctx) => Number((/(\d+(?:\.\d+)?)px/.exec(ctx.font) || [0, 16])[1]);

/**
 * Draw the card. `journey` is a normalized journey. Returns a layout summary:
 * what was drawn, where (measured text boxes), the ring box, and anything
 * that had to be ellipsized.
 */
export function drawCard(ctx, journey, { width = CARD_W, height = CARD_H } = {}) {
  const drawn = [];
  const boxes = [];
  const clipped = [];
  const M = 84; // margin
  const contentW = width - M * 2;

  /** Draw a string and record its measured box (ascent/descent from the browser when available). */
  const text = (s, x, y, kind) => {
    ctx.fillText(s, x, y);
    drawn.push(s);
    const m = ctx.measureText(s);
    const px = fontPx(ctx);
    const ascent = Number.isFinite(m.actualBoundingBoxAscent) ? m.actualBoundingBoxAscent : px * 0.78;
    const descent = Number.isFinite(m.actualBoundingBoxDescent) ? m.actualBoundingBoxDescent : px * 0.24;
    const w = m.width;
    const x0 = ctx.textAlign === 'right' ? x - w : ctx.textAlign === 'center' ? x - w / 2 : x;
    boxes.push({ text: s, kind, x0, y0: y - ascent, x1: x0 + w, y1: y + descent, baseline: y, px });
  };

  // Ground: deep ink with a slow diagonal lift.
  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, PALETTE.ink);
  bg.addColorStop(1, PALETTE.ink2);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Motif: a dashed ring that never closes on itself, the system looping through hosts.
  // It owns the top-right corner; its box is returned so tests can prove no text enters it.
  const ringR = 176, ringLine = 22;
  const ringCx = width - M - ringR, ringCy = 300;
  const ring = { x0: ringCx - ringR - ringLine / 2, y0: ringCy - ringR - ringLine / 2, x1: ringCx + ringR + ringLine / 2, y1: ringCy + ringR + ringLine / 2 };
  ctx.save();
  ctx.translate(ringCx, ringCy);
  ctx.rotate(-0.6);
  ctx.lineWidth = ringLine;
  ctx.setLineDash([46, 26]);
  ctx.strokeStyle = PALETTE.acid;
  ctx.globalAlpha = 0.9;
  ctx.beginPath();
  ctx.arc(0, 0, ringR, 0.35, Math.PI * 2 - 0.2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = PALETTE.ember;
  ctx.beginPath();
  ctx.arc(0, 0, ringR, Math.PI * 2 - 0.2, Math.PI * 2 + 0.3);
  ctx.stroke();
  ctx.restore();
  ctx.globalAlpha = 1;

  // Top band, left of the ring.
  const topW = ring.x0 - 28 - M;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.dim;
  fitFont(ctx, `${journey.meta.year} WRAPPED`, 600, 34, 24, FONT_MONO, topW);
  text(ellipsize(ctx, `${journey.meta.year} WRAPPED`, topW).text, M, 150, 'eyebrow');
  ctx.fillStyle = PALETTE.paper;
  const subject = journey.meta.subject.toUpperCase();
  fitFont(ctx, subject, 800, 56, 30, FONT_SANS, topW);
  const subj = ellipsize(ctx, subject, topW);
  if (subj.clipped) clipped.push({ kind: 'subject', text: subject });
  text(subj.text, M, 226, 'subject');

  // Ledger rule below the ring.
  const ruleY = ring.y1 + 42;
  ctx.strokeStyle = PALETTE.dim;
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 10]);
  ctx.beginPath(); ctx.moveTo(M, ruleY); ctx.lineTo(width - M, ruleY); ctx.stroke();
  ctx.setLineDash([]);

  // ---- Bottom-up budget: footer, card lines, archetype name, eyebrow; the rows take what is left.
  const titleY = height - 56;
  const footerY = titleY - 40;
  const footerRuleY = footerY - 44;

  const cardLines = journey.archetype.card.lines.slice(0, MAX_CARD_LINES);
  const clLead = 52;
  const clLastY = footerRuleY - 40;
  const clFirstY = clLastY - Math.max(cardLines.length - 1, 0) * clLead;

  const name = fitLines(ctx, journey.archetype.name, { weight: 900, family: FONT_SANS, startPx: 76, minPx: 44, maxWidth: contentW, maxLines: 3 });
  if (name.clipped) clipped.push({ kind: 'archetype', text: journey.archetype.name });
  const nameLead = Math.round(name.px * 1.1);
  const nameLastY = (cardLines.length ? clFirstY : clLastY + clLead) - 64;
  const nameFirstY = nameLastY - (name.lines.length - 1) * nameLead;
  const eyebrowY = nameFirstY - Math.round(name.px * 0.78) - 34;

  // ---- Headline figures: one row per chapter (first MAX_ROWS), the display string exactly as given.
  const rows = journey.chapters.slice(0, MAX_ROWS);
  const rowTop = ruleY + 50;
  const rowsBottom = eyebrowY - 72;
  const rowGap = Math.floor((rowsBottom - rowTop) / Math.max(rows.length, 1));
  const numStart = Math.min(104, Math.floor(rowGap * 0.8));
  // Measure every number first so the label column starts clear of the widest one.
  const nums = rows.map((ch) => {
    const px = fitFont(ctx, ch.headline.display, 900, numStart, 40, FONT_SANS, 440);
    return { px, width: ctx.measureText(ch.headline.display).width };
  });
  const labelX = M + Math.ceil(Math.max(0, ...nums.map((n) => n.width))) + 40;
  const labelW = width - M - labelX;
  rows.forEach((ch, i) => {
    const mid = rowTop + i * rowGap + rowGap / 2;
    const { px } = nums[i];
    ctx.textAlign = 'left';
    ctx.fillStyle = i % 2 === 0 ? PALETTE.acid : PALETTE.tide;
    ctx.font = `900 ${px}px ${FONT_SANS}`;
    text(ch.headline.display, M, Math.round(mid + px * 0.72 / 2), 'number');

    const label = ch.headline.label.toUpperCase();
    const fit = fitLines(ctx, label, { weight: 600, family: FONT_MONO, startPx: 28, minPx: 18, maxWidth: labelW, maxLines: 2 });
    if (fit.clipped) clipped.push({ kind: 'label', text: label });
    const lead = Math.round(fit.px * 1.3);
    const first = mid - ((fit.lines.length - 1) * lead) / 2 + (fit.px * 0.72) / 2;
    ctx.fillStyle = PALETTE.paper;
    fit.lines.forEach((ln, j) => text(ln, labelX, Math.round(first + j * lead), 'label'));
  });

  // ---- Archetype block
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.dim;
  ctx.font = `600 28px ${FONT_MONO}`;
  text('ARCHETYPE', M, eyebrowY, 'eyebrow');
  ctx.fillStyle = PALETTE.ember;
  ctx.font = `900 ${name.px}px ${FONT_SANS}`;
  name.lines.forEach((ln, j) => text(ln, M, nameFirstY + j * nameLead, 'archetype'));

  // ---- Card lines, as shipped in the data (first MAX_CARD_LINES).
  cardLines.forEach((ln, j) => {
    const y = clFirstY + j * clLead;
    ctx.fillStyle = PALETTE.acid;
    ctx.fillRect(M, y - 22, 12, 12);
    ctx.fillStyle = PALETTE.paper;
    fitFont(ctx, ln, 500, 34, 24, FONT_SANS, contentW - 32);
    const fit = ellipsize(ctx, ln, contentW - 32);
    if (fit.clipped) clipped.push({ kind: 'cardLine', text: ln });
    text(fit.text, M + 32, y, 'cardLine');
  });

  // ---- Footer: a rule, the tagline, the title. Each fitted to the content width on its own line.
  ctx.strokeStyle = PALETTE.dim;
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 10]);
  ctx.beginPath(); ctx.moveTo(M, footerRuleY); ctx.lineTo(width - M, footerRuleY); ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = PALETTE.dim;
  ctx.textAlign = 'left';
  const tagline = 'Every figure from primary records. Receipts, not claims.';
  fitFont(ctx, tagline, 500, 24, 16, FONT_MONO, contentW);
  text(ellipsize(ctx, tagline, contentW).text, M, footerY, 'footer');
  fitFont(ctx, journey.meta.title, 500, 24, 16, FONT_MONO, contentW);
  const title = ellipsize(ctx, journey.meta.title, contentW);
  if (title.clipped) clipped.push({ kind: 'title', text: journey.meta.title });
  text(title.text, M, titleY, 'footer');

  return { width, height, drawn, boxes, ring, clipped, chapters: rows.length, cardLines: cardLines.length, footerY, labelX };
}

/** Render into a real canvas element (browser). Returns the canvas and the layout. */
export function renderCard(canvas, journey) {
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext('2d');
  const layout = drawCard(ctx, journey);
  return { canvas, layout };
}

/** Safe filename for the download. */
export function cardFilename(journey) {
  const slug = `${journey.meta.subject}-${journey.meta.year}-wrapped`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${slug || 'journey-wrapped'}.png`;
}
