#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
build="${BUILD_DIR:-.build}"
dest="${1:-dist/Fieldbook.app}"
if test -e "$dest"; then echo 'Specify a new .app path. Existing copy preserved.'; exit 1; fi
test -x runtime/roads/router
test -f runtime/overview.sqlite
test -f runtime/models/qwen3-4b.gguf
test -f "$build/Qwen-LICENSE"
cp -cR "$build/electron/Electron.app" "$dest"
contents="$dest/Contents"
app="$contents/Resources/app"
core="$app/core"
mkdir -p "$core/runtime" "$app/licenses"
for key in CFBundleName CFBundleDisplayName; do plutil -replace "$key" -string Fieldbook "$contents/Info.plist"; done
plutil -replace CFBundleIdentifier -string org.fieldbook.offline.pilot "$contents/Info.plist"
plutil -replace LSMinimumSystemVersion -string 15.0 "$contents/Info.plist"
cp desktop.cjs "$app/"
echo '{"name":"fieldbook","productName":"Fieldbook","version":"0.2.0","main":"desktop.cjs"}' > "$app/package.json"
cp -cR *.js rerank.py zim.py texts.py embedding.py semantic.py package.json public library LICENSE "$core/"
cp -cR runtime/{rerank,region.json,embed,embedders,reader,addresses.sqlite,models,bin,.dylibs,roads,library,magnet,elevation,map.sqlite,overview.sqlite} "$core/runtime/"
cp -c "$build/node-v24.24.0-darwin-arm64/bin/node" "$core/node"
cp "$build/node-v24.24.0-darwin-arm64/LICENSE" "$app/licenses/node.txt"
cp "$build"/electron/LICENSE* "$build"/Qwen-LICENSE "$build"/nav/pyvalhalla*/licenses/COPYING "$app/licenses/"
cp NOTICE.md "$app/licenses/"
codesign --force --sign - --timestamp=none "$dest"
codesign --verify --strict "$dest"
echo "Local ad hoc build: $dest"
