import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateJourney, normalizeJourney, parseDisplay, formatDisplay } from '../src/journey.js';
import { sample, clone } from './helpers.mjs';

test('journey.json passes schema validation', () => {
  const v = validateJourney(sample());
  assert.deepEqual(v, { ok: true });
});

test('journey.json normalizes with zero warnings (the sample is complete)', () => {
  const j = normalizeJourney(sample());
  assert.deepEqual(j.warnings, []);
  assert.equal(j.chapters.length, 5);
  assert.deepEqual(j.chapters.map((c) => c.id), ['hosts', 'factory', 'games', 'estate', 'proof']);
});

test('rejects non-object roots', () => {
  for (const bad of [null, 42, 'x', [], true]) {
    const v = validateJourney(bad);
    assert.equal(v.ok, false);
    assert.match(v.errors[0], /JSON object/);
  }
});

test('rejects a missing or malformed meta block', () => {
  const j = sample();
  delete j.meta;
  assert.match(validateJourney(j).errors.join('\n'), /meta must be an object/);
  const k = sample();
  k.meta.year = '2026';
  assert.match(validateJourney(k).errors.join('\n'), /meta\.year must be an integer/);
  const m = sample();
  m.meta.subject = '  ';
  assert.match(validateJourney(m).errors.join('\n'), /meta\.subject/);
});

test('rejects empty or non-array chapters', () => {
  const j = sample();
  j.chapters = [];
  assert.match(validateJourney(j).errors.join('\n'), /at least one chapter/);
  j.chapters = {};
  assert.match(validateJourney(j).errors.join('\n'), /chapters must be an array/);
});

test('rejects duplicate chapter ids', () => {
  const j = sample();
  j.chapters[1].id = 'hosts';
  assert.match(validateJourney(j).errors.join('\n'), /duplicated/);
});

test('rejects a headline whose display disagrees with its value', () => {
  const j = sample();
  j.chapters[1].headline.display = '1,476';
  const v = validateJourney(j);
  assert.equal(v.ok, false);
  assert.match(v.errors[0], /does not equal headline\.value 1475/);
});

test('rejects non-numeric headline values and bad lines', () => {
  const j = sample();
  j.chapters[0].headline.value = '3';
  assert.match(validateJourney(j).errors.join('\n'), /headline\.value must be a finite number/);
  const k = sample();
  k.chapters[0].lines = ['ok', 7];
  assert.match(validateJourney(k).errors.join('\n'), /lines must be an array of strings/);
});

test('rejects malformed archetype blocks but tolerates absence', () => {
  const j = sample();
  j.archetype = 'nope';
  assert.match(validateJourney(j).errors.join('\n'), /archetype must be an object/);
  const k = sample();
  delete k.archetype;
  assert.equal(validateJourney(k).ok, true);
});

test('normalizeJourney throws a JourneyError listing every problem', () => {
  const j = clone(sample());
  j.meta.year = 'x';
  j.chapters[0].id = '';
  assert.throws(() => normalizeJourney(j), (err) => err.name === 'JourneyError' && err.errors.length === 2);
});

test('display parsing and formatting round-trip the dataset figures', () => {
  assert.equal(parseDisplay('1,475'), 1475);
  assert.equal(parseDisplay('3'), 3);
  assert.ok(Number.isNaN(parseDisplay('1,475 builds')));
  assert.equal(formatDisplay(1475), '1,475');
  assert.equal(formatDisplay(1680), '1,680');
  assert.equal(formatDisplay(46), '46');
});
