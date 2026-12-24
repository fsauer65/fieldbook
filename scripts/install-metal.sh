#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
# Optional build-time accelerator. Never bundled in the application.
.build/python/bin/python3 -m pip install --only-binary=:all: --target .build/metal mlx==0.33.0 onnx==1.18.0
