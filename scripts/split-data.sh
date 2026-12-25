#!/bin/bash
# Only operate on a new unsigned staging copy. The original app stays intact.
set -euo pipefail
core=${1:?staging app core required}
dest=${2:?new Data directory required}
test ! -e "$dest" || { echo "Data exists at $dest"; exit 1; }
mkdir -p "$dest"
for item in models embed rerank library; do mv "$core/runtime/$item" "$dest/"; done
mv "$core/library" "$dest/guides"
mv "$core/runtime/magnet/data" "$dest/magnetic"
# Load only JSON, never executable code, from the sibling data directory.
sed -i '' -E "s@require\('\\./data/([^']+)'\\)@JSON.parse(require('node:fs').readFileSync(require('node:path').join(process.env.FIELD_ARCHIVES,'Data','magnetic','\\1'),'utf8'))@g" "$core/runtime/magnet/index.js"
grep -q 'magnetic' "$core/runtime/magnet/index.js"
if test -f "$core/runtime/region.json"; then
 for item in region.json addresses.sqlite map.sqlite overview.sqlite elevation; do mv "$core/runtime/$item" "$dest/"; done
 mkdir "$dest/roads"
 for item in config.json tiles sources.json; do mv "$core/runtime/roads/$item" "$dest/roads/"; done
fi
