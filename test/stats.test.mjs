// Stats integrity: the headline figures match the chapter copy, the card, the
// archetype rule and the verified sources in DATA.md. Nothing is invented,
// rounded or embellished between journey.json and the screen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeJourney, parseDisplay, ARCHETYPE } from '../src/journey.js';
import { sample, read, VERIFIED } from './helpers.mjs';

const j = normalizeJourney(sample());
const byId = Object.fromEntries(j.chapters.map((c) => [c.id, c]));

test('headline values are exactly the verified 2026 figures', () => {
  assert.equal(byId.hosts.headline.value, VERIFIED.hosts);
  assert.equal(byId.factory.headline.value, VERIFIED.factory);
  assert.equal(byId.games.headline.value, VERIFIED.games);
  assert.equal(byId.estate.headline.value, VERIFIED.estate);
  assert.equal(byId.proof.headline.value, VERIFIED.proof);
  assert.equal(j.meta.year, VERIFIED.year);
});

test('every headline display string equals its value, with en-US grouping and no rounding', () => {
  for (const c of j.chapters) {
    assert.equal(parseDisplay(c.headline.display), c.headline.value, c.id);
    assert.equal(c.headline.display, c.headline.value.toLocaleString('en-US'), c.id);
  }
});

test('hosts: the chapter copy names exactly as many hosts as the headline', () => {
  const hosts = ['Zo', 'Hermes', 'Muse'];
  const line = byId.hosts.lines[0];
  for (const h of hosts) assert.match(line, new RegExp(`\\b${h}\\b`));
  assert.equal(hosts.length, byId.hosts.headline.value);
  assert.match(byId.hosts.lines.join(' '), /October 12, 2026/);
});

test('factory: 1,475 verified of 1,680 run, both figures in the copy, ratio sane', () => {
  const copy = byId.factory.lines.join(' ');
  assert.match(copy, /1,680 factory cards/);
  assert.match(copy, /1,475 came back verified/);
  assert.ok(byId.factory.headline.value <= VERIFIED.factoryCardsRun);
  assert.equal(VERIFIED.factoryCardsRun - byId.factory.headline.value, 205, 'rejected/retried/on-board remainder per DATA.md: 192 failed + 13 partial');
});

test('games: the chapter copy names exactly as many titles as the headline', () => {
  const titles = ['Harbour Relay', 'Fuzzlies', 'Chicklings', 'Red Dust at Sol 500'];
  const copy = byId.games.lines.join(' ');
  for (const t of titles) assert.ok(copy.includes(t), t);
  assert.equal(titles.length, byId.games.headline.value);
});

test('estate: tool count and the dated events match DATA.md', () => {
  assert.equal(byId.estate.headline.value, 46);
  const copy = byId.estate.lines.join(' ');
  assert.match(copy, /October 21, 2026/);
  assert.match(copy, /Qdrant 1\.20\.3/);
});

test('proof: one championship, Top 3 and Show HN as recorded', () => {
  assert.equal(byId.proof.headline.value, 1);
  const copy = byId.proof.lines.join(' ');
  assert.match(copy, /Yard #6: Champion/);
  assert.match(copy, /Yard #7: Top 3/);
  assert.match(copy, /Show HN/);
});

test('share-card lines quote the headline displays verbatim, one per chapter', () => {
  const lines = j.archetype.card.lines;
  assert.equal(lines.length, 4);
  const expected = [
    `${byId.factory.headline.display} builds through the gate`,
    `${byId.hosts.headline.display} hosts, one system`,
    `${byId.games.headline.display} games in the studio`,
    `${byId.proof.headline.display} championship`,
  ];
  assert.deepEqual(lines, expected);
  // Each card line begins with a figure that is a headline display, never a new number.
  const displays = new Set(j.chapters.map((c) => c.headline.display));
  for (const ln of lines) {
    const lead = ln.split(' ')[0];
    assert.ok(displays.has(lead), `${lead} is not a headline display`);
  }
});

test('the archetype carried in the data is the one the rule produces, with the same rule text', () => {
  assert.equal(j.archetype.name, ARCHETYPE.name);
  assert.equal(j.archetype.rule, ARCHETYPE.rule);
  assert.equal(j.archetype.matchesRule, true);
  assert.equal(j.archetype.derived.qualifies, true);
});

test('every figure in journey.json is sourced in DATA.md', () => {
  const data = read('DATA.md');
  const figures = ['1,680', '1,475', '3 hosts', 'Zo, Hermes, Muse', '2026-10-12', '46 workshop MCP tools', '4 games', '2026-10-21', 'Qdrant 1.20.3', 'Champion 2026-11-08', 'Top 3 2026-11-22', 'Show HN'];
  for (const f of figures) assert.ok(data.includes(f), `DATA.md lacks "${f}"`);
});

test('no numeral in the chapter copy or card is outside the sourced set', () => {
  // Every number that appears in rendered text must trace to a verified source figure or date.
  const allowed = new Set(['3', '1,680', '1,475', '4', '46', '1', '12', '2026', '2', '21', '7', '1.20.3', '6', '500']);
  const text = [
    ...j.chapters.flatMap((c) => [c.headline.display, c.headline.label, ...c.lines]),
    j.archetype.name, j.archetype.rule, ...j.archetype.card.lines,
  ].join(' ');
  const nums = text.match(/\d[\d,.]*\d|\d/g) || [];
  for (const n of nums) assert.ok(allowed.has(n.replace(/[.,]$/, '')), `unsourced numeral "${n}"`);
});
