#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
mkdir -p runtime/bin runtime/models runtime/embed
fetch(){
  if [ -f "$2" ] && echo "$3  $2" | shasum -a 256 -c -; then return; fi
  curl --retry 2 -fsSL "$1" -o "$2.part"
  echo "$3  $2.part" | shasum -a 256 -c -
  mv "$2.part" "$2"
}
fetch https://github.com/ggml-org/llama.cpp/releases/download/b13669/llama-b13669-bin-macos-arm64.tar.gz runtime/engine.tgz 613e33002d09828d809f2db18f82eee6cf37d27b1d091875e4f71864a83e9645
tar xzf runtime/engine.tgz -C runtime/bin --strip-components 1
fetch https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/9217f5db79a29953eb74d5343926648285ec7e67/qwen2.5-0.5b-instruct-q4_k_m.gguf runtime/models/qwen-0.5b.gguf 74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db
fetch https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/91cad51170dc346986eccefdc2dd33a9da36ead9/qwen2.5-1.5b-instruct-q4_k_m.gguf runtime/models/qwen-1.5b.gguf 6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e
fetch https://huggingface.co/unsloth/Qwen3-4B-Instruct-2507-GGUF/resolve/a06e946bb6b655725eafa393f4a9745d460374c9/Qwen3-4B-Instruct-2507-Q4_K_M.gguf runtime/models/qwen3-4b.gguf 3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597
while read -r url name checksum; do
  fetch "$url" "runtime/$name" "$checksum"
done < <(python3 -c 'import json
for name,row in json.load(open("scripts/models.json")).items():
    if "Qwen3VL-" in name or name=="models/ggml-base.bin": print(row["url"],name,row["sha256"])')

python3 scripts/build-whisper.py mac-arm64
cp .build/whisper/mac-arm64/whisper-{cli,map,LICENSE} runtime/bin/

base=https://huggingface.co/Xenova/bge-small-en-v1.5/resolve/ea104dacec62c0de699686887e3f920caeb4f3e3
fetch "$base/tokenizer.json" runtime/embed/tokenizer.json d241a60d5e8f04cc1b2b3e9ef7a4921b27bf526d9f6050ab90f9267a1f9e5c66
fetch "$base/onnx/model_quantized.onnx" runtime/embed/model_quantized.onnx 6c9c6101a956d62dfb5e7190c538226c0c5bb9cb27b651234b6df063ee7dbfe4
mkdir -p runtime/rerank
rank=https://huggingface.co/Xenova/ms-marco-MiniLM-L-2-v2/resolve/b84c4fa7efd7b4801931e75773c940f002a494f5
fetch "$rank/tokenizer.json" runtime/rerank/tokenizer.json d241a60d5e8f04cc1b2b3e9ef7a4921b27bf526d9f6050ab90f9267a1f9e5c66
fetch "$rank/onnx/model_quantized.onnx" runtime/rerank/model_quantized.onnx 3263a5312f162a4b8f5578d47a57de6461cd3ad24dbc1bdee8884d3ac6b871e8
