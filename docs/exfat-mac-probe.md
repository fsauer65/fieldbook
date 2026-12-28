# Direct Fieldbook launch on exFAT

On an M2 running macOS 26.5.1, the existing Apple silicon Fieldbook app
ran from an exFAT RAM volume after repackaging. No image mounts, installation
or local extraction are needed by the app. Both the executable and Launch
Services passed Fieldbook's hidden route check before and after remounting.
The 1.5 GiB RAM volume served only as disposable filesystem test hardware.

## Reproduce

Use a trusted local development app and the [Intel routing probe](intel-valhalla-probe.md)
builder and Python environment with osmium. Choose a new staging directory.
This is an ad hoc signing experiment. Never use this to re-sign a distribution build.

```sh
stage=$(mktemp -d)
python3 scripts/prepare-exfat-mac.py /Volumes/Fieldbook/Fieldbook.app "$stage/Fieldbook.app"
python3 tests/exfat_mac_fixture.py "$stage" /Volumes/Fieldbook/Archives/Maps/roads/config.json \
  .build/intel-valhalla-probe/standalone/valhalla_build_tiles
```

Copy both Fieldbook.app and Archives as ordinary files to the root of an
empty test exFAT volume. Do not overwrite a real Archives folder. Use a
copy method that omits extended attributes and Finder metadata. The first
copy with metadata exhausted the RAM volume. The app alone occupied about
1.3 GiB with 32 KiB clusters. All 6,655 files matched the staging copy
byte for byte with zero symbolic links and zero AppleDouble files in the app.

```sh
app=/Volumes/FBEXPROBE/Fieldbook.app
profile=$(mktemp -d)
codesign --verify --deep --strict "$app"
"$app/Contents/MacOS/Electron" --fieldbook-check --user-data-dir="$profile"
open -n -W --stdout "$profile/result.txt" --stderr "$profile/error.txt" \
  "$app" --args --fieldbook-check --user-data-dir="$profile"
cat "$profile/result.txt"
```

Both checks should print a distance of 1.18 km or its equivalent in miles. Inspect the output since
open alone cannot report test success. The sample includes display data
as well as routing tiles. Without display data a map error can overwrite
the route result. The built-in check accepts either unit and skips saved activity.
This sample runs in search-only
mode, without AI weights. Python/SQLite and llama-cli --version also ran.
One launch logged Electron task policy warnings but completed successfully.

## Packaging findings

The test script puts each framework's Current contents at its root,
materializes the remaining file aliases, then signs helpers and libraries
before frameworks, helper apps and the outer app. Signing only the outer
layers failed strict verification for app_shim_loader. The script writes
a fresh copy and leaves the existing release pipeline unchanged.

Check physical USB insertion and startup enrollment separately. A RAM
volume has no USB bus identity. Also test actual Windows preparation,
Intel Electron, Developer ID signing, notarization and Gatekeeper before
claiming distributed builds work on unfamiliar Macs. Do not infer that
exFAT supports hard links for Personal saves from these launch tests.
