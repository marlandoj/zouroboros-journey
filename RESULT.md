# RESULT — t_7ba7ad80 · Yard #8 Journey fix round (share card render + real-tap download)

## summary
All six findings on the delivered t_9def0cce build are fixed, with every figure and all other behaviour kept identical. F1: the share card is laid out from measured text (fit, wrap, char-split long words, ellipsize only as a last resort) with the ring motif owning the top-right corner and a bottom-up vertical budget; every drawn string is returned with its bounds and a regression test asserts no clipping, no overlap and nothing inside the ring (it fails on the shipped layout with the exact defect: the first stat label inside the ring box). F2: the archetype screen is sized so Download sits in the first viewport at 420×860 (y 499..543) and 360×640 (y 380..443), the side tap zones are off on that screen so nothing covers its controls, and a headless test clicks Download by real viewport coordinates and asserts a `Browser.downloadWillBegin` event fires and the saved file is a 1080×1920 PNG. F3: `formatDisplay` keeps every fractional digit (2.5 → "2.5", 2.345 → "2.345", no more two-decimal rounding) and `countValueAt` counts a fractional target in its own precision and lands on the target itself. F4: the rule governs the award: `normalizeJourney` always sets `archetype.name` to the derived name, keeps the supplied one as `archetype.given`, and the screen notes it as "Supplied by data"; the card draws the derived name only. F5: `scripts/serve.mjs` binds 127.0.0.1 only, resolves every request inside dist/, refuses NUL bytes, bad escapes and symlink hops. F6: `resetToLoader` now clears the card state and waits for a running transition (previously a reset during a transition was dropped by the busy guard, leaving the story on screen with no journey); a browser test loads a second dataset after finishing the first and asserts S1 starts clean (progress 3 not 6, no done steps, no stale canvas, new title) and that 2.5 rests at "2.5" and a claimed archetype is overruled. Two incidental fixes surfaced by the browser test: the entry-animation class was never removed (listener attached after the awaits) and the stage now carries `aria-busy` during transitions. The old `--window-size` baseline captured before the fix reproduced the operator's numbers exactly (Download y=882..935 of 860, hit-test null); see evidence/before/.

Screenshot-verified (evidence/, captured by `node scripts/shots.mjs` from dist/ in headless Chromium, DejaVu fonts):
- evidence/s6-420x860.png — S6 at 420×860: name, rule, evidence, card thumbnail, Download and Load-another all inside the viewport; Download y=499..543, hit-test reaches btn-download.
- evidence/s6-360x640.png — S6 at 360×640: same, Download y=380..443, hit-test reaches btn-download.
- evidence/card-1080x1920.png — the card as the download saves it: five stat rows with labels in full and clear of the ring, archetype block, four card lines, footer on two separate lines.
- evidence/before/ — the same three captures of the shipped build for comparison (label inside the ring; Download at y=882 and y=951).

## files_changed
- src/card.js — measured, budgeted card layout; returns `boxes`, `ring`, `clipped`; wrapText splits over-long words
- src/app.js — tap zones off on the archetype screen; supplied-by-data note; clean, race-free resetToLoader; aria-busy on the stage; entry-animation class cleanup
- src/styles.css — compact archetype screen (thumbnail + controls grid, scaled name/rule, short-viewport rhythm)
- src/journey.js — formatDisplay exact for fractions; displayDecimals; archetype award = derived name, `given` kept, warning reworded
- src/motion.js — countValueAt precision-aware for fractional targets; decimalsOf
- scripts/serve.mjs — 127.0.0.1 only; resolveInside(); symlink/NUL/escape refusal; prints the bound address
- scripts/smoke.mjs — its throwaway server uses the same inside-root check
- scripts/shots.mjs — new: evidence screenshots (S6 at both sizes, card at 1080×1920)
- test/browser-helpers.mjs — new: zero-dependency CDP client over --remote-debugging-pipe (navigate, eval, real click/tap, download events, screenshots), static server, hit-test snippet
- test/browser.test.mjs — new: F2 real-coordinate download at 420×860 and 360×640, control hit-tests on every screen, F6/F3/F4 second-dataset flow, F1 text bounds with real fonts (skips without Chromium or dist/)
- test/card.test.mjs — F1 regression tests (bounds from recorded calls, wide-font and long-label fixtures)
- test/helpers.mjs — font-aware measuring stub that records font per fillText; textBoxesFromCalls, ringBoxFromCalls, boxesIntersect
- test/motion.test.mjs — F3 tests (formatDisplay exactness, countValueAt precision, countUp rests at "2.5", normalized display)
- test/archetype.test.mjs — F4: the mismatch test now asserts the derived award + supplied note (intended behaviour change), plus reverse mismatch, case-insensitive match, card shows derived name
- test/serve.test.mjs — new: F5 bind host, resolveInside traversal cases, live server 200/403/404
- README.md — navigation note (tap zones off on S6), archetype award wording, fractional display note, browser battery + shots.mjs in the commands
- dist/ — rebuilt from src/ (node scripts/build.mjs); package.json unchanged, still no "scripts" block
- evidence/ — screenshots listed above (not part of dist/)

## tests_run
- `bash verify.sh` → ALL CHECKS PASSED: 75 node tests pass (58 previous, one of them updated for F4's intended change, + 17 new: 3 card, 4 motion, 3 archetype, 3 serve, 4 browser), dist/ matches a fresh build, smoke OK (6 screens, headlines 3 / 1,475 / 4 / 46 / 1, card 1080×1920 PNG, reduced-motion pass).
- Regression check against the shipped layout: the new test/card.test.mjs + helpers run in an extraction of the seed fail 5 tests, e.g. `"HOSTS, ONE SYSTEM" (x 564..850, y 599..626) collides with the ring ({"x0":572.8,"y0":136,"x1":1068.8,"y1":632})`.
- Baseline reproduction before the fix (scripts/shots.mjs on the seed's dist): Download y=882..935 of 860 and y=951..1004 of 640, hit-test null → evidence/before/.
- `node scripts/shots.mjs evidence` after the fix: Download y=499..543 of 860 and y=380..443 of 640, hit-test → btn-download; screenshots inspected.

## lessons
- failed: a headless walk clicked Next as soon as the headline read its final digit, but small integer count-ups show the final digit ~600 ms before they finish and the app's busy guard dropped the click
  fix: the stage carries aria-busy="true"/"false" across go(); the browser test waits on that plus `.screen` count and finished animations before any real click
  verified: test/browser.test.mjs F2 @420x860 walks S1→S6 in normal motion and the download event fires; verify.sh green
  evidence: test/browser.test.mjs, src/app.js
  topic: headless chromium, CDP, count-up timing, real-coordinate clicks
- failed: the shipped card placed stat labels by fixed offsets, so with DejaVu (wide) fonts the first label sat inside the ring's box and wrapped lines past the second were dropped
  fix: measured layout (fitLines/wrapText with char-splitting, bottom-up vertical budget, label column after the widest number) and bounds returned for every string
  verified: new card tests fail on the seed with the ring collision and pass on the fix; the same invariants hold in Chromium with real fonts (test/browser.test.mjs F1); evidence/card-1080x1920.png inspected
  evidence: test/card.test.mjs, evidence/before/card-1080x1920.png
  topic: canvas share card, text bounds, font fallback
