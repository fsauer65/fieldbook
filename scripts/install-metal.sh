#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
# Pinned MLX for runtime and optional indexing. ONNX is only used at build time.
.build/python/bin/python3 -m pip install --only-binary=:all: --target .build/metal mlx==0.33.0 onnx==1.18.0
