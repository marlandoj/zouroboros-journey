import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deriveArchetype, normalizeJourney, hostCount, ARCHETYPE, FALLBACK_ARCHETYPE } from '../src/journey.js';
import { sample } from './helpers.mjs';

test('rule fires on the sample: 3 hosts >= 3 -> THE SYSTEM THAT OUTLIVED ITS HOST', () => {
  const a = deriveArchetype(sample());
  assert.equal(a.qualifies, true);
  assert.equal(a.hosts, 3);
  assert.equal(a.threshold, 3);
  assert.equal(a.name, 'THE SYSTEM THAT OUTLIVED ITS HOST');
  assert.equal(a.evidence, '3 hosts ≥ 3');
});

test('negative case: a 2-host variant does not earn the archetype', () => {
  const j = sample();
  const hosts = j.chapters.find((c) => c.id === 'hosts');
  hosts.headline.value = 2;
  hosts.headline.display = '2';
  const a = deriveArchetype(j);
  assert.equal(a.qualifies, false);
  assert.equal(a.hosts, 2);
  assert.notEqual(a.name, ARCHETYPE.name);
  assert.equal(a.name, FALLBACK_ARCHETYPE.name);
  assert.equal(a.evidence, '2 hosts < 3');
});

test('threshold is inclusive: exactly 3 qualifies, 4 qualifies, 0 and 1 do not', () => {
  const at = (n) => {
    const j = sample();
    const h = j.chapters.find((c) => c.id === 'hosts');
    h.headline.value = n; h.headline.display = String(n);
    return deriveArchetype(j).qualifies;
  };
  assert.equal(at(3), true);
  assert.equal(at(4), true);
  assert.equal(at(1), false);
  assert.equal(at(0), false);
});

test('a journey with no hosts chapter cannot qualify and says so', () => {
  const j = sample();
  j.chapters = j.chapters.filter((c) => c.id !== 'hosts');
  assert.ok(Number.isNaN(hostCount(j)));
  const a = deriveArchetype(j);
  assert.equal(a.qualifies, false);
  assert.equal(a.evidence, 'no hosts chapter in this journey');
});

test('F4: a 2-host journey that still claims the archetype is awarded the rule result; the claim is noted as supplied-by-data', () => {
  const j = sample();
  const hosts = j.chapters.find((c) => c.id === 'hosts');
  hosts.headline.value = 2; hosts.headline.display = '2';
  const n = normalizeJourney(j);
  assert.equal(n.archetype.name, FALLBACK_ARCHETYPE.name, 'the award is the derived name');
  assert.equal(n.archetype.given, ARCHETYPE.name, 'the supplied name is kept for the note');
  assert.equal(n.archetype.matchesRule, false);
  assert.equal(n.archetype.derived.name, FALLBACK_ARCHETYPE.name);
  assert.equal(n.archetype.rule, FALLBACK_ARCHETYPE.rule, 'the rule text shown is the one that produced the award');
  assert.ok(n.warnings.some((w) => /does not match the rule result/.test(w) && /awarding the rule result/.test(w)));
});

test('F4: a supplied name that disagrees in the other direction (3 hosts, claims the fallback) is overruled the same way', () => {
  const j = sample();
  j.archetype.name = 'THE SYSTEM THAT KEPT ITS HOST';
  const n = normalizeJourney(j);
  assert.equal(n.archetype.name, ARCHETYPE.name);
  assert.equal(n.archetype.given, 'THE SYSTEM THAT KEPT ITS HOST');
  assert.equal(n.archetype.matchesRule, false);
});

test('F4: a supplied name that matches the rule (case-insensitively) is accepted with no note', () => {
  const j = sample();
  j.archetype.name = ' the system that outlived its host ';
  const n = normalizeJourney(j);
  assert.equal(n.archetype.name, ARCHETYPE.name);
  assert.equal(n.archetype.matchesRule, true);
  assert.equal(n.archetype.rule, j.archetype.rule);
  assert.ok(!n.warnings.some((w) => /does not match/.test(w)));
});

test('F4: the card draws the derived name, not the supplied one', async () => {
  const { drawCard } = await import('../src/card.js');
  const { stubContext } = await import('./helpers.mjs');
  const j = sample();
  const hosts = j.chapters.find((c) => c.id === 'hosts');
  hosts.headline.value = 2; hosts.headline.display = '2';
  const { drawn } = drawCard(stubContext(), normalizeJourney(j));
  const all = drawn.join(' ');
  assert.ok(all.includes('KEPT ITS HOST'), 'derived name on the card');
  assert.ok(!all.includes('OUTLIVED ITS HOST'), 'supplied name is not on the card');
});

test('the rule text shipped in the data is the rule the code applies', () => {
  const j = sample();
  assert.equal(j.archetype.rule, ARCHETYPE.rule);
  assert.match(ARCHETYPE.rule, /3 or more hosts/);
});
