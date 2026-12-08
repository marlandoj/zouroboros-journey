# Build spec — 2026 Wrapped: The Zouroboros Journey (Hackyard Yard #8)

A Wrapped-format story site: at least 3 screens (we build 7), ending on
a shareable card. Runs on REAL data: the bundled sample is the verified
2026 Zouroboros record (journey.json, sources in DATA.md); a generic
loader accepts ANY journey JSON in the same schema, so any builder can
load their own year. State the data source and loading instructions in
the README.

## Screens
- S0 Load — drop a journey JSON (or paste), or run the bundled 2026
  Zouroboros sample. File never leaves the browser.
- S1..S5 — the five chapters in journey.json order (hosts, factory,
  games, estate, proof): big animated headline number, chapter lines.
- S6 Archetype — the archetype name (rule stated on screen and in
  README; deterministic from the data: hosts >= 3 -> this archetype),
  plus the share card.
- Share card — 1080x1920 PNG rendered from the data via canvas,
  download button.

## Engineering
- Static site, ZERO dependencies, vanilla JS/CSS, original poster
  design (no copied branding or layout from any company's Wrapped).
- Motion layer from the start: count-up headlines (quartic ease-out),
  staggered line reveals, directed transitions, press micro-interactions;
  full prefers-reduced-motion support (values land final, no animation).
- Navigation: tappable controls + ArrowRight/Left keyboard path.
- Tests (node, no deps): schema validation of journey.json; stats
  integrity (headline values match chapter data; archetype rule fires
  on the sample and fails on a 2-host variant); loader tests (valid
  file loads, malformed file rejected with a message, partial data
  degrades gracefully).
- package.json must carry NO "scripts" block.
- verify.sh at repo root: runs the tests and a dist build check,
  prints ALL CHECKS PASSED, exit 0 on success.
- Deliverables: full source + dist/ (the static site, ready to serve)
  + README.md (what it is, data source, how to load your own journey
  JSON, archetype rule).
