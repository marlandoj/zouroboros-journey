import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { read, ROOT, sample } from './helpers.mjs';

test('package.json carries no scripts block and no dependencies', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal('scripts' in pkg, false, 'package.json must not define scripts');
  for (const k of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) assert.equal(k in pkg, false, `${k} must be absent`);
  assert.equal(pkg.type, 'module');
});

test('no node_modules in the tree', () => {
  assert.equal(existsSync(path.join(ROOT, 'node_modules')), false);
});

test('index.html loads only local scripts and styles', () => {
  const html = read('src/index.html');
  const refs = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
  for (const r of refs) assert.ok(!/^(https?:)?\/\//.test(r), `external reference ${r}`);
  assert.ok(refs.includes('app.js') && refs.includes('styles.css'));
});

test('README states the data source, the loading instructions and the archetype rule', () => {
  const md = read('README.md');
  assert.match(md, /DATA\.md/);
  assert.match(md, /journey\.json/);
  assert.match(md, /load(ing)? your own/i);
  assert.match(md, /3 or more hosts/);
  assert.match(md, /THE SYSTEM THAT OUTLIVED ITS HOST/);
});

test('dist, when present, ships the sample byte-for-byte', async () => {
  const distSample = path.join(ROOT, 'dist', 'sample', 'journey.json');
  if (!existsSync(distSample)) return; // verify.sh builds before the dist check
  assert.equal(read('dist/sample/journey.json'), read('journey.json'));
  const mod = await import(path.join(ROOT, 'dist', 'sample-data.js'));
  assert.deepEqual(mod.default, sample());
});
