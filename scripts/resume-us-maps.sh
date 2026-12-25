#!/bin/bash
# Resume a prepared build with an existing application and library.
set -euo pipefail
cd "$(dirname "$0")/.."
volume=${1:?Usage: bash scripts/resume-us-maps.sh /Volumes/Fieldbook}
test -d "$volume/Archives" && test -d "$volume/Fieldbook.app" || exit 1
b=${BUILD_DIR:-.build}
export PYTHONPATH="$(cd "$b/nav" && pwd):$(cd "$b/modules" && pwd)"
test -x runtime/roads/router || "$b/python/bin/python3" -B scripts/roads.py --engine runtime
cache="$volume/.FieldbookBuild/us-maps"
mkdir -p "$cache"
exec /usr/bin/caffeinate -i /usr/sbin/taskpolicy -b "$b/python/bin/python3" -B scripts/us-maps.py "$cache" "$volume/Archives" "$b"/node-*/bin/node "${@:2}"
