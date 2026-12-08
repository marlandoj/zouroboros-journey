# 2026 Wrapped — The Zouroboros Journey

A Wrapped-format story site for Hackyard Yard #8. Seven screens, one archetype,
one 1080×1920 share card. It runs on a **journey JSON**: the bundled sample is the
verified 2026 record of Zouroboros, and the same loader accepts any journey in
the same schema, so any builder can tell their own year with it.

Static site. Zero dependencies. Vanilla JS and CSS. Original poster design
(ink ground, acid and ember accents, a dashed ring that never quite closes).

## What you see

| Screen | Content |
| --- | --- |
| S0 Load | Drop or pick a journey JSON, paste one, or run the bundled 2026 Zouroboros sample. The file never leaves the browser. |
| S1 The Hosts | Animated headline **3**, HOSTS, ONE SYSTEM, and three chapter lines. |
| S2 The Factory | **1,475** BUILDS THROUGH THE GATE. |
| S3 The Games | **4** TITLES IN THE STUDIO. |
| S4 The Estate | **46** TOOLS IN THE WORKSHOP. |
| S5 The Proof | **1** HACKYARD CHAMPIONSHIP. |
| S6 Archetype | THE SYSTEM THAT OUTLIVED ITS HOST, the rule and the evidence, plus the share card with a PNG download. |

Navigation: the Next / Back buttons, tapping the right or left side of the
screen on the chapter screens, or the ArrowRight / ArrowLeft keys. Home
returns to the loader. The side tap zones are off on the archetype screen so
that nothing sits on top of its Download and Load-another controls; that
screen is sized to fit those controls in the first viewport at 360×640 and
420×860, and scrolls if a loaded journey still needs more room.

## Data source

Every figure on screen ships **exactly** as it appears in `journey.json`. Nothing
is invented, rounded or embellished in transit: the tests (`test/stats.test.mjs`)
pin the headline values, check each display string against its value, confirm
the chapter copy names as many hosts and games as the headlines say, and check
that the share-card lines quote the headline displays verbatim.

`journey.json` was verified against primary records on 2026-12-08. The source
of each figure is listed in [DATA.md](DATA.md):

- 1,680 factory cards run / 1,475 verified ok, counted live from the factory outbox.
- 3 hosts (Zo, Hermes, Muse); zouroboros.ai live 2026-10-12.
- 46 workshop MCP tools, live-verified count.
- 4 games: Harbour Relay, Fuzzlies, Chicklings, Red Dust at Sol 500.
- First tenant workshop live 2026-10-21; Qdrant 1.20.3 estate-wide on 2026-12-07.
- Hackyard Yard #6 Champion, Yard #7 Top 3; Show HN resubmission indexed and alive.

No personal data appears in the dataset. It is the public story of a public
project, told from its own records.

## The archetype rule

The archetype is deterministic from the data and the rule is printed on S6:

> **THE SYSTEM THAT OUTLIVED ITS HOST** is awarded when a single system has run
> under **3 or more hosts** in one year while keeping its memory, skills and
> factory intact.

In code (`src/journey.js`, `deriveArchetype`): find the chapter with id `hosts`;
if its headline value is ≥ 3 the rule fires. Otherwise the journey earns the
fallback archetype THE SYSTEM THAT KEPT ITS HOST. The sample has 3 hosts and
qualifies; the tests also run a 2-host variant and assert that it does not. The
rule governs the award: if a journey file claims an archetype the rule does not
produce, the screen and the share card show the rule's result as the award, the
supplied name is noted as "Supplied by data", and the loader reports a warning.

## Loading your own journey JSON

Open the site, then drop a `.json` file on the loader, click the drop zone to
pick one, or expand **Or paste JSON instead** and paste the text. Parsing and
rendering happen in your browser; nothing is uploaded. A malformed file is
rejected with the reason; a file that is valid JSON but not a journey lists
the schema errors; a journey with gaps loads with each gap filled and reported.

The schema:

```json
{
  "meta": { "subject": "Your project", "year": 2026, "title": "optional title" },
  "chapters": [
    {
      "id": "hosts",
      "title": "The Hosts",
      "headline": { "value": 3, "display": "3", "label": "HOSTS, ONE SYSTEM" },
      "lines": ["First line of the chapter.", "Second line."]
    }
  ],
  "archetype": {
    "name": "optional, derived from the rule when absent",
    "rule": "optional",
    "card": { "lines": ["optional share-card lines"] }
  }
}
```

Rules the loader enforces:

- `meta.subject` is a non-empty string and `meta.year` an integer.
- `chapters` has at least one entry; ids are unique strings; each `headline.value`
  is a finite number and `headline.label` a non-empty string.
- `headline.display`, when present, must equal `headline.value` once grouping
  commas are removed. When absent it is formatted from the value with en-US
  grouping and no rounding: 2.5 displays and counts up to exactly `2.5`, never
  an integer.
- `lines`, `meta.title`, `archetype` and `archetype.card.lines` are optional.
  Missing lines show the headline alone; a missing archetype is derived from the
  hosts rule; a missing card is built from the chapter headlines.
- Chapters appear in file order; the story adapts to any count, and the
  archetype rule looks for a chapter with id `hosts`.

The bundled sample is also served at `sample/journey.json` as a template.

## Motion

The motion layer lives in `src/motion.js` with mirrored CSS tokens at the top of
`src/styles.css` (a test asserts they match). Headlines count up with a quartic
ease-out, chapter lines reveal with a stagger, screens slide in the direction of
travel, and buttons compress on press. With `prefers-reduced-motion: reduce`
every value lands final with no animation; `?reduced=1` in the URL forces the
same path for testing.

## Running it

No install step. Node 20+ for the tooling; the site itself is plain static files.

```bash
node scripts/build.mjs          # assemble dist/ from src/ and journey.json
node scripts/serve.mjs 4173     # serve dist/ at http://127.0.0.1:4173/ (local only, nothing outside dist/)
node --test test/*.test.mjs     # unit tests + the headless browser battery (skipped if no Chromium is found)
node scripts/build.mjs --check  # dist/ must equal a fresh build
node scripts/smoke.mjs          # dist integrity + headless browser walk (skips the browser if none is found)
node scripts/shots.mjs          # evidence screenshots: S6 at 360x640 and 420x860, the card at 1080x1920
bash verify.sh                  # all of the above; prints ALL CHECKS PASSED
```

`dist/` is committed and ready to host on any static server. The app uses ES
module scripts, so serve it over http(s) rather than opening `index.html` from
`file://` in Chrome. `package.json` carries no `scripts` block by design.

The browser battery (`test/browser.test.mjs`) drives `dist/` in headless
Chromium over the DevTools protocol with no dependencies: it walks the story
with real clicks, taps Download by its viewport coordinates at 420×860 and
360×640 and asserts a download event fires and the saved file is the
1080×1920 PNG, hit-tests every visible control on every screen, loads a second
journey after the first to prove the state resets, and measures the share
card's text with the browser's real fonts (nothing clipped, nothing
overlapping, nothing inside the ring). `test/card.test.mjs` makes the same
text-bounds assertions against a recording canvas stub. It finds Chromium
through `CHROME_BIN`, Playwright's cache or `PATH`.

## Layout

```
journey.json        the verified 2026 Zouroboros dataset (sources in DATA.md)
src/                index.html, styles.css, app.js, journey.js, loader.js, motion.js, card.js
scripts/            build.mjs, serve.mjs, smoke.mjs, shots.mjs
test/               node --test suites (no dependencies), incl. the headless browser battery
dist/               the built static site
verify.sh           the single check entry point
```
