#!/bin/bash
# Keep the checkout small. Stage a clean source copy next to caches on an APFS volume.
set -euo pipefail
cd "$(dirname "$0")/.."
volume=${1:?Usage: bash scripts/build-on-volume.sh /Volumes/Fieldbook [--smoke]}
test -d "$volume" || { echo 'Mount the build drive first.'; exit 1; }
volume="$(cd "$volume" && pwd -P)"
case "$volume" in /Volumes/*) ;; *) echo 'Choose a mounted volume.'; exit 1;; esac
mode=${2:-full}
case "$mode" in full) kind=full;; --smoke) kind=smoke;; *) exit 2;; esac
work="$volume/.FieldbookBuild/$kind"
mkdir -p "$work"
# Include only the repository inputs. Never copy local runtime symlinks or Git metadata.
for entry in *.js *.py *.cjs *.json *.md LICENSE Start.command build.sh library public scripts tests sky; do
 if test -e "$entry"; then rsync -a --exclude __pycache__ --exclude '*.pyc' --exclude .DS_Store "$entry" "$work/"; fi
done
cd "$work"
mkdir -p .build/temp
export TMPDIR="$PWD/.build/temp"
export PIP_CACHE_DIR="$PWD/.build/pip-cache"
bash build.sh "$mode"
echo "Completed build at $work/dist"
