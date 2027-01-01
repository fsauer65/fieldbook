#!/bin/bash
# Verify locally by default. Only --draft contacts GitHub.
set -euo pipefail
cd "$(dirname "$0")/.."
release=${1:?Usage: bash scripts/publish-runtime.sh RELEASE_DIRECTORY [--draft]}
case ${2:-check} in
  check|--draft) ;;
  *) echo "Expected --draft or no second argument" >&2; exit 2 ;;
esac
tag=$(python3 - "$release" <<'PY'
from pathlib import Path
import json,sys
from scripts.runtime_release import PARTS, sha, validate_manifest
folder=Path(sys.argv[1])
candidate=json.loads((folder/'manifest.json').read_text())
pin_name='runtime-release.json' if '-' in candidate['tag'].removeprefix('runtime-v') else 'runtime-stable.json'
pin=Path(pin_name).read_bytes()
if (folder/'manifest.json').read_bytes()!=pin:
    raise SystemExit('The release manifest must match '+pin_name)
manifest=json.loads(pin)
validate_manifest(manifest)
if {f.name for f in folder.iterdir()}!=set(PARTS)|{'manifest.json'}:
    raise SystemExit('Use a directory with only the six ZIPs and manifest.json.')
for name,item in manifest['assets'].items():
    path=folder/name
    if path.is_symlink() or path.stat().st_size!=item['size'] or sha(path)!=item['sha256']:
        raise SystemExit(f'Invalid release archive {name}')
print(manifest['tag'])
PY
)
echo "Verified $tag"
if [[ ${2:-check} == --draft ]]; then
  pin=runtime-stable.json
  setup="init.py --stable"
  if [[ $tag == runtime-v*-* ]]; then pin=runtime-release.json; setup=init.py; fi
  git show "HEAD:$pin" | cmp - "$pin"
  gh release create "$tag" --repo fsauer65/fieldbook --target "$(git rev-parse HEAD)" \
    --title "Fieldbook $tag" --draft --notes "Universal runtime for macOS, Windows and Linux. Use $setup from this tag to prepare an exFAT drive. Collections are downloaded separately." \
    "$release"/manifest.json "$release"/*.zip
fi
