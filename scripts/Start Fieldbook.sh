#!/bin/sh
set -eu
cd "$(dirname "$0")"
case "$(uname -m)" in
  x86_64) arch=x64 ;;
  aarch64|arm64) arch=arm64 ;;
  *) echo "Fieldbook needs 64-bit Intel/AMD or ARM Linux." >&2; exit 1 ;;
esac
app="./Runtime/linux-$arch/Fieldbook"
if [ ! -f "$app" ]; then
  echo "Linux $arch is missing. On a supported computer, open Settings > Fieldbook updates > Check now to add it." >&2
  exit 1
fi
local_app=/opt/fieldbook/runtime
if [ -x "$local_app/Fieldbook" ] && [ -r "$local_app/kit.sha256" ] && [ -r Fieldbook.sha256.json ]; then
  kit=$(sha256sum < Fieldbook.sha256.json)
  if [ "${kit%% *}" = "$(cat "$local_app/kit.sha256")" ]; then
    export FIELDBOOK_DRIVE="$PWD"
    exec "$local_app/Fieldbook" "$@"
  fi
  echo "The installed Ubuntu app belongs to another kit. Repeat Ubuntu setup to update it." >&2
fi
if [ ! -x "$app" ]; then
  echo "Fieldbook cannot execute on this drive. Check the Linux runtime and USB mount permissions." >&2
  exit 1
fi
# A restricted desktop may prevent Chromium from creating its sandbox.
# Never run Electron without it. Keep diagnostics in desktop mode.
if [ "$#" = 0 ] && { ! unshare -Ur true 2>/dev/null || ldd "$app" 2>/dev/null | grep -q "not found"; }; then
  echo 'For native Ubuntu with Personal, see Prepare Fieldbook/Ubuntu.txt.' >&2
  echo "Desktop sandbox or libraries unavailable. Opening Fieldbook in your browser." >&2
  echo "Personal is unavailable in browser mode. Press Ctrl+C here before ejecting." >&2
  export FIELD_ARCHIVES="$PWD/Archives" PORT=0 LAUNCH_FIELD=1 FIELD_IVF=1 FIELD_PROBES=0 FIELD_RERANK=1
  cd "Runtime/linux-$arch/resources/app/core"
  exec ./node server.js
fi
exec "$app" "$@"
