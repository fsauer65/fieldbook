# Fieldbook

Fieldbook is an offline reference library and regional route planner for Apple silicon Macs. The build runs on the preparation Mac. The resulting application reads local archives, maps and precomputed indexes. It embeds the current query locally. It never downloads a model or builds a collection index.

## Build

Use macOS 15 or later in native arm64 mode. Use a local APFS volume with case-preserving filenames. The build uses standard macOS command-line tools including Bash, curl, ditto, rsync, codesign and shasum. Git is needed to clone the source. Python 3.12, Node 24, Electron, llama.cpp and the other build dependencies are installed inside the checkout. Internet access is required for preparation.

```sh
git clone https://github.com/fsauer65/offline_survival_ai.git
cd offline_survival_ai
bash build.sh
```

Before running the last command, optionally edit the **only configuration setting** in `fieldbook.json`. For example, to build the detailed maps for Oregon and Washington use

```json
{"detailedMaps":["OR","WA"]}
```

The default is Arizona, Utah and New Mexico. Use any nonempty list of unique US state postal codes or DC. The setting drives the Geofabrik downloads, graph routing, address and landmark lookup, road layers, initial map view, example trip and coarse elevation tiles. The rest of the library is the same for everyone. Only selected states have detailed routing. Routes across gaps in coverage can fail. The viewport and elevation bounds are estimated from populated places, so outlying islands and sparsely populated border areas may be omitted. Larger extracts can require substantially more memory, disk and time.

**Storage and time.** Allow at least 180 GiB for the default full build and more for large regions. This is a starting budget, not an upper bound. The initial check includes existing archives. The vector builder stops at an 8 GiB free-space reserve. The illustrated English Wikipedia archive alone is about 119 GiB. Generating summaries and vectors for millions of entries on a laptop can take days. Progress and errors appear in Terminal. Leave the Mac powered and awake. Run the same command in the same checkout to resume. Run a single build at a time. Use a clean checkout to change the map selection or switch between smoke and full builds.

For a smaller end-to-end check, use **a separate checkout** and run `bash build.sh --smoke`. This uses the same application and models, two manual collections, the 100-article English Wikipedia sample and a 128-entry indexing cap per source. The configured map set still builds completely. For a small test use `{"detailedMaps":["RI"]}`. The initial smoke budget is 20 GiB.

## Output

Copy **both** `dist/Fieldbook.app` and `dist/Archives/` to the same directory on an APFS drive. The archive directory contains large ZIM files and the Vectors directory. Keep the two together. Eject, reconnect and test each copy offline before relying on it. The application is ad hoc signed and has not been notarized. Launch on a new Mac is subject to macOS security checks. Do not disable Gatekeeper.

Launch Fieldbook.app directly. Start.command in the source checkout also opens the built app. No server installation, package manager or cloud account is needed on the destination. The desktop window uses an ephemeral loopback service. Saved places are stored unencrypted in the current Mac user's Library/Application Support/Fieldbook/locations.sqlite. Export trips to move them between machines.

## What the script does

1. Verifies the pinned runtime and model downloads. Build caches live in .build and runtime. Geofabrik extracts are current at first download. Dated Kiwix files may eventually be retired. This is a repeatable process, not a byte-identical snapshot of the internet.
2. Builds the Valhalla graph, SQLite spatial and address indexes, map overview and Terrarium elevation layers. Driving, walking, cycling and straight compass legs are available. These maps cannot establish current access, road conditions or safe cross-country travel.
3. Downloads the English Wikipedia Maxi and medicine archives, medical, water, knot, food and disaster manuals, DIY, gardening, radio, mechanics and outdoors Stack Exchange, plus iFixit. Large downloads use .part files and SHA-256 verification. The build excludes proprietary Prepper Disk material, Gutenberg and supplemental video collections. See NOTICE.md.
4. Extracts manual PDFs, applies macOS Vision OCR where needed, and creates FTS5 indexes. Some scans remain unreadable. The build records extraction gaps. Wikipedia stays compressed. For Wikipedia the builder embeds the title and the first usable paragraph, up to 520 characters. Redirects, metadata, short entries without a usable paragraph and non-HTML content are skipped. Other practical HTML archives use individual text blocks, subject to extraction limits. Media binaries are not embedded.
5. Writes BGE-small-en-v1.5 embeddings in resumable batches. Each collection gets int8 vectors, packed sign bits and integer source references. An atomic state.json records the model, source identity and committed cursor. Source IDs are checked against ZIM UUIDs or SQLite digests. If a source changes, move its old vector directory aside before rebuilding it. An interrupted PDF extraction is retried at collection granularity.
6. Runs tests and packages the application. The build scripts are excluded from the app. Rebuilding preserves the prior app in .build. Copy only completed outputs.

## Retrieval and testing

Search combines SQLite FTS5 and Kiwix full-text indexes with semantic retrieval. Small collections use cosine similarity. For larger ones, sign-bit distance selects up to 2,048 candidates per source before cosine reranking. Reciprocal rank fusion, exact phrase and whole-token matches, source preferences and duplicate suppression determine the displayed excerpts. The local Qwen model receives the first three. Keyword retrieval remains available without a matching vector index. Check citations and publication dates. AI answers and OCR can be wrong.

After a build, run from the repository root

```sh
export FIELD_ARCHIVES="$PWD/dist/Archives"
node=.build/node-v24.24.0-darwin-arm64/bin/node
"$node" --test tests/*.test.js
runtime/reader/bin/python3 -IB tests/vector_test.py
"$node" scripts/evaluate.js
dist/Fieldbook.app/Contents/MacOS/Electron --fieldbook-check
```

The evaluator times retrieval without generation and checks seven known references. These are tuning cases, not a representative accuracy benchmark. Results vary with archive contents. The optional developer browser scripts require Playwright and Chrome. The address examples in scripts/browser.cjs use Arizona. The normal build has no browser-test dependency.

To verify the real hardware, test each drive independently without network access. Check that a cited PDF page opens, an article can be searched, a route fits the selected area, and the GPS receiver reports a fresh fix before positioning. The GPS simulation only exercises parsing. Keep independent maps and a physical compass.

## Offline neural reranker

The release build includes the pinned MiniLM-L-2-v2 MS MARCO cross-encoder, about 15 MiB including its tokenizer. After keyword and semantic retrieval, the app takes up to 16 deduplicated passages, scores each question and title/passage pair with the local model and returns the eight highest. The first three supply the answering model. Scores determine order, not a probability of truth. Scoring uses batches of four and a 256-token limit per pair. The worker starts on demand, stays warm for 60 seconds after a call and runs without network access. A missing, busy, failed or timed-out worker leaves the original hybrid ordering intact. Search and Ask reuse a recent result for the same question. Nothing is trained or indexed at query time.

To bypass the model for an individual launch, quit the app and run

```sh
FIELD_RERANK=0 dist/Fieldbook.app/Contents/MacOS/Electron
```

For the paired evaluation, start at the checkout root after a full build. A smoke library omits many reference sources and is unsuitable for this comparison.

```sh
export FIELD_ARCHIVES="$PWD/dist/Archives"
node=.build/node-v24.24.0-darwin-arm64/bin/node
"$node" scripts/benchmark.js runtime/run1.json
"$node" scripts/benchmark.js runtime/run2.json
"$node" scripts/benchmark.js runtime/run3.json
"$node" scripts/report.js runtime/run{1,2,3}.json > runtime/benchmark.html
```

Each run snapshots the committed vector prefixes in a small runtime/benchmark-* directory linking to the original data. All methods use each question's same uncached shortlist. Keep the index unchanged across runs or use the first snapshot directory as FIELD_ARCHIVES for subsequent runs. The report checks for identical index metadata. The paired timing measures retrieval, model scoring and ordering, excluding answer generation and the UI. The 30 new reference questions and seven earlier examples are in scripts/ranking-cases.json. They test retrieval of known sources, sometimes requiring a page or matching text. They are not a comprehensive assessment of all relevant answers.

## Guarded indexing and optional GPU acceleration

PDF extraction, vector indexing and the encoder benchmark share a per-user lock on macOS. A separate supervisor checks memory pressure, one-minute system load and worker RSS every half second. It refuses to start if macOS pressure is outside normal or load exceeds 6, and stops a worker above 512 MiB RSS. Unavailable monitoring fails closed. The vector builder retries at most twice after a minute of consecutive healthy readings, with a five-minute wait limit per attempt. RSS violations and unavailable monitoring stop the run. Restarting discards any uncommitted file tails. PDF processing and benchmarks require a manual retry. These checks reduce risk but cannot prevent a sudden system-wide stall. They do not cover map construction, downloads or unrelated apps.

The CPU indexer uses two inference threads, batches of eight and checkpoints every 128 vectors or 10,000 entries. On a compatible Apple silicon Mac, use `FIELD_METAL=1 bash build.sh` for optional Wikipedia acceleration. It requires compatible binary MLX wheels (tested on macOS 26, M2). It uses the existing BGE weights with float16 Metal operations, up to two summaries per batch and a single summary above 128 tokens. CPU remains the default and handles the other collections. Build-time MLX is excluded from the app. CPU and GPU vectors are close but not identical. The MLX allocator budget defaults to 144 MiB with an 8 MiB cache. This is a guideline plus a peak check after each batch, not a hard system memory cap.

After setup, run the following commands individually. The comparison has a 45-second timeout and writes only to temporary storage. The last command resumes real indexing, so use it only when ready. Avoid competing workloads.

```sh
bash scripts/install-metal.sh
runtime/reader/bin/python3 -IB scripts/bench-encoder.py dist/Archives/wikipedia_en_all*.zim --pipeline
runtime/reader/bin/python3 -IB scripts/vectors.py dist/Archives --only wikipedia_en_all --metal --gpu-mib 144
```

For this benchmark, the first 2,500 archive entries are processed in both orders by adding `--gpu-first` on a second run. This is a short performance and vector agreement check, not a test of sustained indexing, answer quality or end-to-end retrieval accuracy.
