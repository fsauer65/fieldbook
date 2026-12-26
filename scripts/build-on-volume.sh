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
source_root="$(pwd -P)"
for path in "$volume/.FieldbookBuild" "$work" "$work/.build"; do
 if test -L "$path"; then echo "Refusing linked staging directory: $path"; exit 1; fi
done
mkdir -p "$work"
if test "$source_root" = "$work"; then echo 'Run from the original checkout.'; exit 1; fi
staged=()
# Include only the repository inputs. Never copy local runtime symlinks or Git metadata.
for entry in *.js *.py *.cjs *.json *.md LICENSE Start.command build.sh library public scripts tests sky; do
 if test -e "$entry"; then staged+=("$entry"); rsync -a --exclude __pycache__ --exclude '*.pyc' --exclude .DS_Store "$entry" "$work/"; fi
done
cd "$work"
mkdir -p .build/temp
export TMPDIR="$PWD/.build/temp"
export PIP_CACHE_DIR="$PWD/.build/pip-cache"
bash build.sh "$mode"
if test "$mode" = full && test "${FIELD_KEEP_BUILD_CACHE:-0}" != 1; then
 # Remove only unchanged copies of the source inputs. Never sweep the volume.
 for entry in "${staged[@]}"; do
  while IFS= read -r -d '' file; do
   if cmp -s "$file" "$source_root/$file"; then rm -- "$file"; fi
  done < <(find "$entry" -type f -print0)
  if test -d "$entry"; then find "$entry" -depth -type d -empty -delete; fi
 done
fi
echo "Completed build at $work/dist"
