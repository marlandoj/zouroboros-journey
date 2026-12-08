import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadJourneyText, loadJourneyObject, MAX_BYTES } from '../src/loader.js';
import { ARCHETYPE } from '../src/journey.js';
import { sample, sampleText } from './helpers.mjs';

test('a valid file loads and keeps every figure as shipped', () => {
  const r = loadJourneyText(sampleText(), { source: 'file' });
  assert.equal(r.ok, true);
  assert.equal(r.journey.meta.title, '2026 Wrapped — The Zouroboros Journey');
  assert.deepEqual(r.journey.chapters.map((c) => c.headline.display), ['3', '1,475', '4', '46', '1']);
  assert.deepEqual(r.warnings, []);
});

test('a BOM and surrounding whitespace are tolerated', () => {
  const r = loadJourneyText(`﻿\n  ${sampleText()}\n\n`);
  assert.equal(r.ok, true);
});

test('malformed JSON is rejected with a readable message', () => {
  const r = loadJourneyText('{ "meta": { "subject": "x", ', { source: 'file' });
  assert.equal(r.ok, false);
  assert.equal(r.message, 'That file is not valid JSON.');
  assert.ok(r.errors.length >= 1);
});

test('valid JSON that is not a journey is rejected with the schema errors', () => {
  const r = loadJourneyText(JSON.stringify({ hello: 'world' }), { source: 'pasted text' });
  assert.equal(r.ok, false);
  assert.equal(r.message, 'That pasted text is JSON, but not a journey.');
  assert.ok(r.errors.some((e) => /meta must be an object/.test(e)));
  assert.ok(r.errors.some((e) => /chapters must be an array/.test(e)));
});

test('empty, non-string and oversized inputs are rejected', () => {
  assert.equal(loadJourneyText('   ').ok, false);
  assert.equal(loadJourneyText('   ').message, 'The file is empty.');
  assert.equal(loadJourneyText(undefined).ok, false);
  const big = loadJourneyText('x'.repeat(MAX_BYTES + 1));
  assert.equal(big.ok, false);
  assert.match(big.message, /too large/);
});

test('partial data degrades gracefully: missing display, lines, title, archetype and card are filled with warnings', () => {
  const j = sample();
  delete j.meta.title;
  delete j.archetype;
  for (const c of j.chapters) { delete c.headline.display; }
  delete j.chapters[2].lines;
  const r = loadJourneyText(JSON.stringify(j));
  assert.equal(r.ok, true);
  const out = r.journey;
  assert.equal(out.meta.title, '2026 Wrapped — Zouroboros');
  assert.deepEqual(out.chapters.map((c) => c.headline.display), ['3', '1,475', '4', '46', '1'], 'displays rebuilt from values without rounding');
  assert.deepEqual(out.chapters[2].lines, []);
  assert.equal(out.archetype.name, ARCHETYPE.name, 'archetype derived from the hosts rule');
  assert.equal(out.archetype.card.lines.length, 5, 'card built from chapter headlines');
  assert.equal(out.archetype.card.lines[1], '1,475 builds through the gate');
  assert.ok(r.warnings.length >= 8, `expected several warnings, got ${r.warnings.length}`);
  assert.ok(r.warnings.some((w) => /meta\.title missing/.test(w)));
  assert.ok(r.warnings.some((w) => /archetype missing/.test(w)));
  assert.ok(r.warnings.some((w) => /games\) has no lines/.test(w)));
});

test('a minimal one-chapter journey without a hosts chapter still loads, with the fallback archetype', () => {
  const r = loadJourneyText(JSON.stringify({ meta: { subject: 'Someone', year: 2026 }, chapters: [{ id: 'runs', title: 'Runs', headline: { value: 12, label: 'RUNS' } }] }));
  assert.equal(r.ok, true);
  assert.equal(r.journey.chapters[0].headline.display, '12');
  assert.equal(r.journey.archetype.derived.qualifies, false);
  assert.deepEqual(r.journey.archetype.card.lines, ['12 runs']);
});

test('loadJourneyObject accepts the bundled sample object and rejects garbage', () => {
  assert.equal(loadJourneyObject(sample()).ok, true);
  const bad = loadJourneyObject(null);
  assert.equal(bad.ok, false);
  assert.equal(bad.message, 'The sample is not a journey.');
});
