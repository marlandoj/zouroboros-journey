// app.js — screens, navigation and the browser glue.
// Screens: 0 = loader, 1..N = chapters in journey order, N+1 = archetype + card.

import { loadJourneyText, loadJourneyObject } from './loader.js';
import { formatDisplay } from './journey.js';
import { TIMING, countUp, stageReveal, settle, revealDuration, prefersReducedMotion } from './motion.js';
import { renderCard, cardFilename, CARD_W, CARD_H } from './card.js';
import sample from './sample-data.js';

const params = new URLSearchParams(location.search);
const FORCE_REDUCED = params.get('reduced') === '1';
const SELFTEST = params.get('selftest') === '1';
const reduced = () => FORCE_REDUCED || prefersReducedMotion();

const ACCENTS = ['var(--acid)', 'var(--tide)', 'var(--violet)', 'var(--gold)', 'var(--ember)'];

const $ = (id) => document.getElementById(id);
const stage = $('stage');
const chrome = $('chrome');
const progress = $('progress');
const navbar = $('navbar');
const tapZones = $('tap-zones');
const btnPrev = $('btn-prev');
const btnNext = $('btn-next');

const state = { journey: null, index: 0, busy: false, current: null, cardCanvas: null, cardReady: Promise.resolve(null) };

/** DOM helper: el('li', {class:'x'}, 'text', childNode) — text always via textContent. */
function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'dataset') Object.assign(node.dataset, v);
    else if (k === 'style') node.style.cssText = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return node;
}

// ---------------------------------------------------------------- screens

function screenCount() { return state.journey ? state.journey.chapters.length + 2 : 1; }

function buildLoader() {
  const status = el('div', { class: 'status', role: 'status' });
  const fileInput = el('input', { type: 'file', accept: '.json,application/json', id: 'file-input', 'aria-label': 'Choose a journey JSON file' });
  fileInput.addEventListener('change', () => { if (fileInput.files[0]) readFile(fileInput.files[0], status); fileInput.value = ''; });

  const drop = el('label', { class: 'dropzone', for: 'file-input', tabindex: '0' },
    el('strong', {}, 'Drop a journey JSON here'),
    el('p', {}, 'or click to choose a file'),
    fileInput,
  );
  for (const ev of ['dragenter', 'dragover']) drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('is-over'); });
  for (const ev of ['dragleave', 'drop']) drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('is-over'); });
  drop.addEventListener('drop', (e) => { const f = e.dataTransfer?.files?.[0]; if (f) readFile(f, status); else showStatus(status, 'error', 'Nothing droppable there. Drop a .json file.'); });
  drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); } });

  const textarea = el('textarea', { placeholder: '{ "meta": { "subject": "…", "year": 2026 }, "chapters": [ … ] }', 'aria-label': 'Paste journey JSON' });
  const pasteBtn = el('button', { class: 'btn', type: 'button', onclick: () => applyResult(loadJourneyText(textarea.value, { source: 'pasted text' }), status) }, 'Load pasted JSON');
  const paste = el('details', { class: 'paste' }, el('summary', {}, 'Or paste JSON instead'), textarea, el('div', {}, pasteBtn));

  const sampleBtn = el('button', { class: 'btn btn-primary', type: 'button', id: 'btn-sample', onclick: () => applyResult(loadJourneyObject(sample, { source: 'bundled sample' }), status) },
    'Run the 2026 Zouroboros sample →');

  const inner = el('div', { class: 'screen-inner' },
    el('div', { class: 'ring', 'aria-hidden': 'true', 'data-reveal': '' }),
    el('p', { class: 'eyebrow', 'data-reveal': '' }, el('b', {}, 'Wrapped'), ' · a year, told from its own records'),
    el('h1', { class: 'title', 'data-reveal': '' }, '2026 Wrapped — ', el('em', {}, 'The Zouroboros Journey')),
    el('p', { class: 'lede', 'data-reveal': '' }, 'Seven screens, one archetype, one share card. Run the verified 2026 Zouroboros record, or load any journey JSON in the same schema to see your own year.'),
    el('div', { 'data-reveal': '' }, drop),
    el('div', { class: 'btn-row', 'data-reveal': '' }, sampleBtn),
    el('div', { 'data-reveal': '' }, paste),
    status,
    el('p', { class: 'privacy', 'data-reveal': '' }, 'Your file never leaves the browser. No network, no upload, no tracking.'),
  );
  return el('section', { class: 'screen loader', 'data-screen': '0', 'aria-label': 'Load a journey' }, inner);
}

function buildChapter(ch, i, total) {
  const accent = ACCENTS[i % ACCENTS.length];
  const num = el('p', { class: 'headline', 'data-reveal': '', 'data-count': '' }, reduced() ? ch.headline.display : '0');
  const inner = el('div', { class: 'screen-inner' },
    el('p', { class: 'eyebrow', 'data-reveal': '' }, el('b', {}, `Chapter ${String(i + 1).padStart(2, '0')}`), ` / ${String(total).padStart(2, '0')} · ${ch.title}`),
    num,
    el('p', { class: 'headline-label', 'data-reveal': '' }, ch.headline.label),
    el('ul', { class: 'lines' }, ch.lines.map((ln) => el('li', { 'data-reveal': '' }, ln))),
  );
  const sec = el('section', { class: 'screen chapter', 'data-screen': String(i + 1), 'data-chapter': ch.id, style: `--accent:${accent}`, 'aria-label': `Chapter ${i + 1}: ${ch.title}` }, inner);
  sec._countEl = num;
  sec._chapter = ch;
  return sec;
}

function buildArchetype(j) {
  const a = j.archetype;
  const canvas = el('canvas', { width: CARD_W, height: CARD_H, 'aria-label': 'Share card preview' });
  const download = el('button', { class: 'btn btn-primary', type: 'button', id: 'btn-download', onclick: () => downloadCard(canvas, j) }, 'Download share card (PNG)');
  const restart = el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => resetToLoader() }, 'Load another journey');
  const evidence = el('p', { class: `evidence ${a.derived.qualifies ? '' : 'is-no'}`, 'data-reveal': '' },
    a.derived.qualifies ? `RULE FIRED · ${a.derived.evidence}` : `RULE NOT MET · ${a.derived.evidence}`);
  const inner = el('div', { class: 'screen-inner' },
    el('p', { class: 'eyebrow', 'data-reveal': '' }, el('b', {}, 'Archetype'), ` · ${j.meta.subject}, ${j.meta.year}`),
    el('h2', { class: 'headline', 'data-reveal': '' }, a.name),
    el('p', { class: 'rule', 'data-reveal': '' }, el('b', {}, 'The rule: '), a.rule),
    evidence,
    // The award is always the rule's result; a supplied name that disagrees is noted, not shown as the award.
    a.matchesRule ? null : el('p', { class: 'rule supplied', 'data-reveal': '', id: 'supplied-name' },
      el('b', {}, 'Supplied by data: '), `"${a.given}". The rule does not award it; the award above and on the card is the rule's result.`),
    el('div', { class: 'card-wrap' },
      canvas,
      el('div', { class: 'card-side', 'data-reveal': '' },
        el('p', {}, `1080 × 1920 PNG, drawn in your browser from the data: ${a.card.lines.join(' · ')}.`),
        download,
        restart,
      ),
    ),
  );
  const sec = el('section', { class: 'screen archetype', 'data-screen': String(j.chapters.length + 1), 'aria-label': 'Your archetype and share card' }, inner);
  sec._canvas = canvas;
  return sec;
}

function buildScreen(index) {
  if (index === 0 || !state.journey) return buildLoader();
  const j = state.journey;
  if (index <= j.chapters.length) return buildChapter(j.chapters[index - 1], index - 1, j.chapters.length);
  return buildArchetype(j);
}

// ---------------------------------------------------------------- loading

function showStatus(node, kind, message, details = []) {
  node.className = `status is-${kind}`;
  node.replaceChildren(message, details.length ? el('ul', {}, details.slice(0, 6).map((d) => el('li', {}, d))) : null);
}

function readFile(file, status) {
  if (file.size > 2 * 1024 * 1024) return showStatus(status, 'error', 'That file is too large to be a journey JSON.');
  const reader = new FileReader();
  reader.onerror = () => showStatus(status, 'error', 'Could not read that file.');
  reader.onload = () => applyResult(loadJourneyText(String(reader.result), { source: 'file' }), status);
  reader.readAsText(file);
}

function applyResult(result, status) {
  if (!result.ok) {
    showStatus(status, 'error', result.message, result.errors);
    return false;
  }
  state.journey = result.journey;
  document.title = result.journey.meta.title;
  if (result.warnings.length) {
    showStatus(status, 'warn', `Loaded with ${result.warnings.length} gap${result.warnings.length === 1 ? '' : 's'} filled:`, result.warnings);
    untilIdle().then(() => wait(SELFTEST ? 0 : 900)).then(() => go(1, 1));
  } else {
    showStatus(status, 'ok', `Loaded ${result.journey.meta.title}.`);
    untilIdle().then(() => go(1, 1));
  }
  return true;
}

/**
 * Back to S0 with nothing carried over: no journey, no chapter count, no
 * progress, no card. Waits for a running transition so the reset can never be
 * dropped by go()'s busy guard and leave the story on screen with no journey.
 */
async function resetToLoader() {
  if (state.resetting) return;
  state.resetting = true;
  try {
    while (state.busy) await wait(30);
    state.journey = null;
    state.cardCanvas = null;
    state.cardReady = Promise.resolve(null);
    document.title = DEFAULT_TITLE;
    await go(0, -1);
  } finally {
    state.resetting = false;
  }
}
const DEFAULT_TITLE = '2026 Wrapped — The Zouroboros Journey';

// ---------------------------------------------------------------- navigation

function renderProgress() {
  const total = screenCount();
  const n = state.journey ? total - 1 : 0; // chapters + archetype
  progress.replaceChildren(...Array.from({ length: n }, (_, i) => {
    const li = el('li');
    const step = i + 1;
    if (step < state.index) li.classList.add('done');
    if (step === state.index) li.classList.add('active');
    return li;
  }));
  const onStory = state.index > 0;
  const last = state.index >= total - 1;
  chrome.hidden = !onStory;
  navbar.hidden = !onStory;
  // Tap zones are a chapter affordance. The archetype screen has its own controls
  // (download, load another) and a scrollable body; nothing may sit on top of them.
  tapZones.hidden = !onStory || last;
  btnPrev.textContent = state.index <= 1 ? '← Start' : '← Back';
  btnNext.textContent = last ? 'Load another' : 'Next →';
}

async function go(index, dir) {
  const total = screenCount();
  if (index < 0 || index >= total || state.busy) return;
  state.busy = true;
  stage.setAttribute('aria-busy', 'true'); // the live region is changing; also the headless tests' idle signal
  const prev = state.current;
  const next = buildScreen(index);
  state.index = index;
  const isReduced = reduced();
  if (!isReduced) {
    next.classList.add(dir >= 0 ? 'enter-fwd' : 'enter-back');
    // Listen before anything is awaited: the entry animation ends long before the count-up does.
    next.addEventListener('animationend', (e) => { if (e.target === next) next.classList.remove('enter-fwd', 'enter-back'); });
  }
  stage.append(next);
  state.current = next;
  renderProgress();
  if (prev) {
    if (isReduced) prev.remove();
    else {
      prev.classList.add(dir >= 0 ? 'leave-fwd' : 'leave-back');
      setTimeout(() => prev.remove(), TIMING.transition + 40);
    }
  }
  // Reveal content after the screen has entered (or immediately under reduced motion).
  const revealDelay = isReduced ? 0 : Math.round(TIMING.transition * 0.45);
  await wait(revealDelay);
  const revealCount = stageReveal(next, { reduced: isReduced });
  if (next._countEl) {
    const ch = next._chapter;
    await countUp(next._countEl, ch.headline.value, { format: formatDisplay, reduced: isReduced });
    next._countEl.textContent = ch.headline.display; // exactly as shipped
  }
  if (next._canvas) {
    // Paint the 1080x1920 card after the reveals have landed so the heavy draw never janks the motion.
    state.cardCanvas = next._canvas;
    const canvas = next._canvas;
    const journey = state.journey;
    state.cardReady = wait(isReduced ? 0 : revealDuration(revealCount)).then(() => {
      canvas.classList.add('is-drawn');
      return renderCard(canvas, journey);
    });
  }
  state.busy = false;
  stage.setAttribute('aria-busy', 'false');
}

function forward() {
  if (!state.journey) return;
  if (state.index >= screenCount() - 1) resetToLoader();
  else go(state.index + 1, 1);
}
function back() {
  if (state.index <= 0) return;
  go(state.index - 1, -1);
}

btnNext.addEventListener('click', forward);
btnPrev.addEventListener('click', back);
$('btn-home').addEventListener('click', resetToLoader);
$('tap-right').addEventListener('click', forward);
$('tap-left').addEventListener('click', back);
document.addEventListener('keydown', (e) => {
  if (e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
  if (e.key === 'ArrowRight') { e.preventDefault(); forward(); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); back(); }
  else if (e.key === 'Home' && state.index > 0) { e.preventDefault(); resetToLoader(); }
});

// ---------------------------------------------------------------- share card

async function downloadCard(canvas, journey) {
  await state.cardReady;
  const name = cardFilename(journey);
  const save = (href) => {
    const a = el('a', { href, download: name });
    document.body.append(a); a.click(); a.remove();
  };
  if (canvas.toBlob) {
    canvas.toBlob((blob) => {
      if (!blob) return save(canvas.toDataURL('image/png'));
      const url = URL.createObjectURL(blob);
      save(url);
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    }, 'image/png');
  } else save(canvas.toDataURL('image/png'));
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- boot

go(0, 1);

if (SELFTEST) runSelftest();
else if (params.has('jump')) jumpTo(Number(params.get('jump')));

/** Dev hook: ?jump=N loads the bundled sample and opens screen N directly (used for screenshots). */
async function jumpTo(n) {
  const res = loadJourneyObject(sample, { source: 'bundled sample' });
  if (!res.ok || !Number.isInteger(n) || n < 1) return;
  await untilIdle();
  state.journey = res.journey;
  document.title = res.journey.meta.title;
  go(Math.min(n, screenCount() - 1), 1);
}

/** Headless selftest: loads the sample, walks every screen, renders the card, reports JSON. */
async function runSelftest() {
  const out = $('selftest-result');
  const report = { ok: false, screens: [], headlines: {}, card: null, errors: [] };
  try {
    const status = document.querySelector('.status');
    const res = loadJourneyObject(sample, { source: 'bundled sample' });
    if (!res.ok) throw new Error(`sample rejected: ${res.message}`);
    await untilIdle();
    applyResult(res, status);
    report.warnings = res.warnings;
    const total = screenCount();
    while (state.index === 0) await wait(30); // applyResult moves to chapter 1 once idle
    while (state.index < total - 1) {
      await untilIdle();
      report.screens.push({ index: state.index, chapter: state.current?.dataset.chapter || null, reveals: state.current.querySelectorAll('[data-reveal]').length });
      if (state.current._countEl) report.headlines[state.current.dataset.chapter] = state.current._countEl.textContent;
      go(state.index + 1, 1);
    }
    await untilIdle();
    await settle();
    report.screens.push({ index: state.index, chapter: 'archetype', reveals: state.current.querySelectorAll('[data-reveal]').length });
    report.archetype = state.current.querySelector('.headline').textContent;
    await state.cardReady;
    const c = state.cardCanvas;
    const dataUrl = c.toDataURL('image/png');
    report.card = { width: c.width, height: c.height, pngBytes: Math.floor((dataUrl.length - 'data:image/png;base64,'.length) * 3 / 4) };
    report.navKeys = { right: typeof forward === 'function', left: typeof back === 'function' };
    report.reduced = reduced();
    report.ok = true;
  } catch (err) {
    report.errors.push(String(err && err.stack || err));
  }
  out.textContent = JSON.stringify(report);
  out.hidden = false;
  document.title = report.ok ? 'SELFTEST OK' : 'SELFTEST FAIL';
}
async function untilIdle() {
  while (state.busy) await wait(30);
  await settle();
}
