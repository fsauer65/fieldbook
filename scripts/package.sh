#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
build="${BUILD_DIR:-.build}"
dest="${1:-dist/Fieldbook.app}"
if test -e "$dest"; then echo 'Specify a new .app path. Existing copy preserved.'; exit 1; fi
test -x runtime/roads/router
test -f runtime/overview.sqlite || test -f "$(dirname "$dest")/Archives/Maps/ready"
test -f runtime/models/qwen3-4b.gguf
test -x runtime/bin/llama-mtmd-cli
test -x runtime/bin/whisper-cli
test -x runtime/bin/whisper-map
test -f runtime/models/ggml-base.bin
for size in 2 4; do
 test -f "runtime/models/Qwen3VL-${size}B-Instruct-Q4_K_M.gguf"
 test -f "runtime/models/mmproj-Qwen3VL-${size}B-Instruct-F16.gguf"
done
test -f "$build/Qwen-LICENSE"
cp -cR "$build/electron/Electron.app" "$dest"
contents="$dest/Contents"
app="$contents/Resources/app"
core="$app/core"
mkdir -p "$core/runtime" "$app/licenses"
for key in CFBundleName CFBundleDisplayName; do plutil -replace "$key" -string Fieldbook "$contents/Info.plist"; done
plutil -replace CFBundleIdentifier -string org.fieldbook.offline.pilot "$contents/Info.plist"
for plist in "$contents"/Info.plist "$contents"/Frameworks/*.app/Contents/Info.plist; do
 plutil -replace NSCameraUseContinuityCameraDeviceType -bool true "$plist"
done
plutil -replace NSCameraUsageDescription -string "Scan supply barcodes and photograph product labels offline." "$contents/Info.plist"
plutil -replace NSMicrophoneUsageDescription -string "Fieldbook uses the microphone for offline dictation, Hey Map voice commands and live Morse decoding." "$contents/Info.plist"
plutil -replace LSMinimumSystemVersion -string 15.0 "$contents/Info.plist"
mkdir -p "$core/scripts"
cp scripts/download.sh scripts/install-ifixit.sh "$core/scripts/"
cp scripts/{overture.py,overture-download.py,update-overture.py,unify-places.py,food-wheels.json,update-food.py,food-images.py,food-catalog.py,open-food-facts.py,importers.py,elevation.py,elevation_sources.py,elevation-areas.json} "$core/scripts/"
cp OpenFoodFacts-NOTICE.txt "$core/"
cp scripts/outdoor-guides.json "$core/scripts/"
cp scripts/{install-ifixit,serial-port,thumbnail,document-text,outdoors,wildlife_ranges,outdoor_release,reference_records,release-search,vectors,read_ahead,regions,guard,build_pressure,businesses,business_vectors,update_business,place-vectors,us-places,us-stores,update-data,dailymed,naip-bulk}.py "$core/scripts/"
bash scripts/package-business.sh "$core" "$build/modules"
cp desktop.cjs food-catalog.cjs speech.cjs dictation.cjs notebook.cjs vault.cjs personal.cjs personal-preload.cjs "$app/"
echo '{"name":"fieldbook","productName":"Fieldbook","version":"0.2.0","main":"desktop.cjs"}' > "$app/package.json"
mkdir -p "$core/docs"
cp -R docs/screenshots "$core/docs/"
cp USER_GUIDE.md "$core/"
cp -cR *.js activate.cjs speech.cjs piper-worker.py factbook.py book_vectors.py book_html.py nearby.py summarize.py medications.py rerank.py zim.py texts.py embedding.py semantic.py clustered.py acceleration.py package.json public library LICENSE "$core/"
cp -cR runtime/{rerank,embed,embedders,reader,bulk,models,bin,.dylibs,library,magnet} "$core/runtime/"
# Older development builds indexed the smoke-test encyclopedia as plain text.
if ! test -L "$core/runtime/library"; then rm -f "$core"/runtime/library/wikipedia_en_100_*.zim.sqlite; fi
archives="$(dirname "$dest")/Archives"
mkdir -p "$archives/NAIP" "$archives/sky"
for catalog in BrandedFoods OpenFoodFacts FoodImages; do
 if test -f ".build/supplies/$catalog.sqlite"; then
  cp ".build/supplies/$catalog.sqlite" "$archives/"
 fi
done
if test -f .build/supplies/OpenFoodFacts.sqlite || test -f .build/supplies/FoodImages.sqlite; then
 cp OpenFoodFacts-NOTICE.txt "$archives/"
fi
cp sky/catalog.json "$archives/sky/catalog.json"
test -f "$core/naip.js"
if test -f "$archives/Maps/ready"; then
 mkdir -p "$core/runtime/roads"
 cp runtime/roads/router "$core/runtime/roads/"
else
 cp -cR runtime/{region.json,addresses.sqlite,roads,elevation,map.sqlite,overview.sqlite} "$core/runtime/"
fi
data=$(mktemp -d "$archives/.release.XXXXXX")
bash scripts/split-data.sh "$core" "$data/Data"
if [[ "${FIELD_GPU:-auto}" != 0 && -d runtime/metal ]]; then cp -cR runtime/metal "$core/runtime/"; fi
cp -c "$build/node-v24.24.0-darwin-arm64/bin/node" "$core/node"
cp "$build/node-v24.24.0-darwin-arm64/LICENSE" "$app/licenses/node.txt"
cp "$build"/electron/LICENSE* "$build"/Qwen-LICENSE "$build"/nav/pyvalhalla*/licenses/COPYING "$app/licenses/"
cp NOTICE.md "$app/licenses/"
python3 scripts/fetch-portable.py --piper mac-arm64
python3 scripts/package-piper.py "$core" mac-arm64 --sources "$app/licenses/Piper source"
reader="$core/runtime/reader/bin"
cp "$reader/python3" "$reader/python-import"
codesign --force -s - "$reader/python-import"
"$reader/python-import" -IB "$core/piper-worker.py" --check
for part in "$dest"/Contents/Frameworks/*.framework "$dest"/Contents/Frameworks/*.app "$dest"; do
 codesign --force --sign - --timestamp=none "$part"
done
codesign --verify --deep --strict "$dest"
echo "Local ad hoc build: $dest"
if test -e "$archives/Data"; then mv "$archives/Data" "$data/previous"; fi
if ! mv "$data/Data" "$archives/Data"; then
 if test -e "$data/previous"; then mv "$data/previous" "$archives/Data"; fi
 exit 1
fi
