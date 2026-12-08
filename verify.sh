#!/usr/bin/env bash
# verify.sh — the one check entry point for "2026 Wrapped: The Zouroboros Journey".
#   bash verify.sh
# Runs the node tests, confirms dist/ is a fresh build of src/ + journey.json,
# then smoke-tests dist/ (headless Chromium when available). No network, no
# npm install, no dependencies. Prints ALL CHECKS PASSED and exits 0 on success.
set -euo pipefail
cd "$(dirname "$0")"

step() { printf '\n==> %s\n' "$1"; }

step "node version (20+ required)"
node --version
case "$(node --version)" in
  v[0-9].*|v1[0-9].*) echo "FAIL: Node 20+ required"; exit 1 ;;
esac

step "package.json: no scripts block, no dependencies"
node -e '
  const p = JSON.parse(require("fs").readFileSync("package.json", "utf8"));
  if ("scripts" in p) { console.error("FAIL: package.json has a scripts block"); process.exit(1); }
  for (const k of ["dependencies","devDependencies","peerDependencies","optionalDependencies"]) if (k in p) { console.error("FAIL: " + k); process.exit(1); }
  console.log("ok");
'

step "unit tests: schema, stats integrity, archetype rule (+ negative case), loader accept/reject/degrade, motion, card, package"
node --test test/*.test.mjs

step "dist check: dist/ must equal a fresh build of src/ + journey.json"
node scripts/build.mjs --check

step "smoke: dist integrity + headless browser walk of every screen and the share card"
node scripts/smoke.mjs

printf '\nALL CHECKS PASSED\n'
