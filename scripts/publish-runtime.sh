#!/bin/bash
# Only the owner runs this from a clean, up-to-date main checkout on macOS.
set -euo pipefail
cd "$(dirname "$0")/.."
exec /usr/bin/python3 -B .github/release/local_release.py "$@"
