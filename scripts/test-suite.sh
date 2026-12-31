#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
base=/tmp
if [[ $(uname) == Darwin ]]; then base=/private/tmp; fi
scratch=$(mktemp -d "$base/fieldbook-tests.XXXXXXXX")
trap 'rm -rf -- "$scratch"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
export TMPDIR="$scratch" TMP="$scratch" TEMP="$scratch" PYTHONDONTWRITEBYTECODE=1
if [[ ${2:-} == --require-all ]]; then
  "${1:-node}" --test --test-reporter=tap tests/*.test.js | tee "$scratch/results.tap"
  grep -qx '# skipped 0' "$scratch/results.tap" || {
    echo 'Expected the complete suite to run. Check skipped tests and dataset paths.' >&2
    exit 1
  }
elif [[ ${2:-} == --tap ]]; then
  "${1:-node}" --test --test-reporter=tap tests/*.test.js
else
  "${1:-node}" --test tests/*.test.js
fi
