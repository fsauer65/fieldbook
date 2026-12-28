# Fieldbook build guide

For the cross-platform exFAT preview, follow [Portable preview](docs/portable-preview.md). The instructions below describe the original Mac data build.

[Fieldbook overview](README.md) · [User guide](USER_GUIDE.md) · [Data and software credits](NOTICE.md)

Use this guide to turn a source checkout into a portable copy of Fieldbook. The repository contains the application and build tools. The build downloads the models, reference collections and map inputs, then builds local indexes.

1. [Check requirements and budget](#requirements-and-time)
2. [Choose map coverage](#map-coverage)
3. [Build a smoke test or a full copy](#run-the-build)
4. [Install and verify the result](#install-and-verify)
5. [Resume, refresh or clean up](#maintenance)

For the implementation details, see [maps and routing](#maps-and-routing), [addresses](#us-addresses-and-places), [imagery](#imagery), [medication data](#medication-data) and [retrieval](#retrieval-and-indexing). For optimization and benchmarks, see [GPU indexing](#guarded-indexing-and-optional-gpu-acceleration), [clustering](#clustered-retrieval-and-metal-inference) and [batch comparisons](#comparing-wikipedia-gpu-batches).

## Requirements and time

Use macOS 15 or later in native arm64 mode. Use a local APFS volume with case-preserving filenames. The build uses standard macOS command-line tools including Bash, curl, ditto, rsync, codesign and shasum. Git is needed to clone the source. Python 3.12, Node 24, Electron, llama.cpp and the other build dependencies are installed inside the checkout. Internet access is required for preparation.

### Storage

Use a fast **1 TB APFS drive** for a full build. Back up the drive before formatting. A finished copy fits on a 512 GB drive. Peak build space was not measured because downloads, temporary routing files and final output coexist for only part of the run.

Budget **about 271 GB** for a fresh nationwide installation with no user data. This includes a projected 3 GB for nearby place search. The baseline uses the measured size of Fieldbook.app and the standard Archives contents, excluding build files. It includes about 127 GB for illustrated English Wikipedia, 56 GB for maps and routing, and 41 GB for nationwide 10 m satellite imagery. Sizes are decimal GB and vary by release.

The full build checks for at least 280 GiB (301 GB) of free space plus existing `dist/Archives` combined, with at least 10 GiB free. These are startup checks only. Vector indexing reserves 8 GiB of free space. For faster routing, allow roughly 180 GiB free on the Mac’s internal SSD. Staging requires the larger of 112 GiB or ten times the road extract size, plus 64 GiB of headroom. Otherwise routing uses the build volume.

### Estimated nationwide build time

**Allow 3–4 days.** We estimate **53–83 hours** of processing and downloads if the later optimizations run from the start. The original build included tuning, restarts and overlapping jobs. We have yet to time a clean run end to end.

The estimates assume an eight-core M2 with 8 GB of memory, internal SSD staging, a fast USB drive, sustained downloads around 150 Mbps or better and Metal indexing with batches of 16. The table adds the major phases in sequence and accounts for parallel work within each phase.

| Phase | Hours | What the estimate includes |
| --- | ---: | --- |
| Setup and models | 1–2 | Install tools and download local AI models |
| Maps, routing and terrain | 18–26 | Download road data, build state indexes and generate the nationwide routing graph with stage-specific thread counts |
| Addresses and places | 2–4 | Download, reconcile and index records |
| Library | 4–7 | Download Wikipedia and other archives, extract text from scans and process medical references |
| Wikipedia search | 9–14 | Encode 7.04 million summaries at an assumed sustained 140–220 per second |
| Other search indexes | 5–8 | Encode remaining collections and cluster vectors |
| Nationwide satellite imagery | 10–16 | Download and convert 1,386 cells with adaptive parallelism |
| Final checks and packaging | 1–2 | Test, package, validate datasets and clean up |
| Nearby place indexes | 3–4 | Encode business, town and landmark names with geographic lookup cells |
| **Total** | **53–83** | **Excludes Apple notarization and interruptions** |

The final 784 satellite cells took about 5 hours 49 minutes, or 135 cells per hour. At that pace the whole layer would take just over 10 hours. The upper estimate allows for slower cells and retries. Five recorded routing passes after parsing took about 13.6 hours before the final tuning. The map budget also covers parsing and state processing. CPU-only indexing, slower mirrors or routing directly on USB can extend the schedule.

Progress and errors appear in Terminal. Leave the Mac powered and awake. Run the same command in the same checkout to resume. Run a single build at a time. Use a clean checkout to change the map selection or switch between smoke and full builds.

## Map coverage

Start in a new checkout. Run subsequent commands from the repository root unless instructed otherwise.

```sh
git clone https://github.com/fsauer65/fieldbook.git
cd fieldbook
```

Edit `fieldbook.json` before starting either build. Keep the default for nationwide coverage or list the states for a regional build. This example selects Oregon and Washington.

```json
{"detailedMaps":["OR","WA"]}
```

The default `{"detailedMaps":["US"]}` targets all 50 states and DC. Nationwide routing still needs end-to-end validation. The builder uses the full US extract to create one Valhalla graph for driving, walking and cycling. Interstates, US routes and local roads use the same graph. Road access, paths and names depend on OpenStreetMap coverage. There is no road connection through Canada in a US-only extract. For a regional build use unique two-letter state abbreviations or DC. The smoke build uses Rhode Island in place of the nationwide default.

With `["US"]`, the nationwide map builder starts some smaller maps early so they can be viewed while larger ones build. This scheduling preference applies only to maps. Census downloads and range indexing follow the standard state order by default. An explicit list like `["OR","WA"]` limits regional maps and routing to those states and puts their counties and address ranges first, in the listed order. The full address build still covers all 50 states and DC. Concurrent jobs can finish out of order.

## Run the build

Choose one destination. The USB script keeps separate smoke and full staging directories. When building in the checkout, use separate clean checkouts for the two modes.

### Smoke test

The smoke test uses the same application and models, two manual collections, the 100-article English Wikipedia sample and a 128-entry indexing cap per source. The nationwide default uses Rhode Island for this test. Explicit regional selections build completely. For a small regional test use `{"detailedMaps":["RI"]}`. The smoke build uses a 20 GiB preflight threshold instead of 280 GiB.

On a mounted USB drive, substitute the actual volume path.

```sh
bash scripts/build-on-volume.sh "/Volumes/Fieldbook" --smoke
```

In a separate local checkout, run the following instead.

```sh
bash build.sh --smoke
```

### Full build on USB

Replace `/Volumes/Fieldbook` with the mounted APFS volume. The script stages the source, temporary files, caches, runtime and output on that drive. It leaves an existing installation at the root untouched.

```sh
bash scripts/build-on-volume.sh "/Volumes/Fieldbook"
```

### Full build in the checkout

```sh
bash build.sh
```

To match the timing estimates, prefix either full build command with `FIELD_METAL=1 FIELD_GPU_BATCH=16`. The commands above use CPU indexing by default. See [guarded indexing](#guarded-indexing-and-optional-gpu-acceleration) before tuning. To retain the full build workspace for development or another build, set `FIELD_KEEP_BUILD_CACHE=1` before starting.

### What the script does

1. Verifies the pinned runtime and model downloads. Build caches live in .build and runtime. Geofabrik extracts are current at first download. Dated Kiwix files may eventually be retired. This is a repeatable process, not a byte-identical snapshot of the internet.
2. Builds the Valhalla graph, SQLite spatial and address indexes, map overview and Terrarium elevation layers. Driving, walking, cycling and straight compass legs are available. These maps cannot establish current access, road conditions or safe cross-country travel.
3. Downloads the English Wikipedia Maxi and medicine archives, medical, water, knot, food and disaster manuals, DIY, gardening, radio, mechanics and outdoors Stack Exchange, plus Appropedia and energypedia. The PDF collection is pinned by URL and SHA-256 in scripts/manuals.json. Use a clean build folder when migrating from the old ZIMgit collections. iFixit is an optional download in Settings. The installer resumes incomplete downloads, builds search vectors and groups them for quick lookup. Large downloads use .part files and SHA-256 verification. The build excludes proprietary Prepper Disk material, and supplemental video collections. The builder imports the Project Gutenberg CSV and RDF file listings into Archives/Gutenberg.sqlite for offline title and author search. Individual HTML or plain-text editions are saved in Archives/Books only on request. The build runs book_vectors.py against summaries and tables of contents only. It saves BookVectors.sqlite every 128 books, reuses unchanged entries and excludes full book text. To resume, rerun the library build with the same Archives directory. See [NOTICE.md](NOTICE.md).
4. Extracts manual PDFs, applies macOS Vision OCR where needed, and creates FTS5 indexes. Some scans remain unreadable. The build records extraction gaps. Wikipedia stays compressed. For Wikipedia the builder embeds the title and the first usable paragraph, up to 520 characters. Redirects, metadata, short entries without a usable paragraph and non-HTML content are skipped. Other practical HTML archives use individual text blocks, subject to extraction limits. Media binaries are not embedded.
5. Writes BGE-small-en-v1.5 embeddings in resumable batches. Each collection gets int8 vectors, packed sign bits and integer source references. An atomic state.json records the model, source identity and committed cursor. Source IDs are checked against ZIM UUIDs or SQLite digests. If a source changes, move its old vector directory aside before rebuilding it. An interrupted PDF extraction is retried at collection granularity.
6. Runs tests and packages the application. The app includes the importers needed for Settings updates. Keep the repository for rebuilding the full collection. Rebuilding stages the prior app in .build and moves it to a timestamped backup in dist during final cleanup. Copy only completed outputs.

## Install and verify

Wait for the final completion message. A full build still has work to do after the app appears, including imagery conversion and validation.

| Destination | Output directory |
| --- | --- |
| USB full | `/Volumes/Fieldbook/.FieldbookBuild/full/dist` |
| USB smoke | `/Volumes/Fieldbook/.FieldbookBuild/smoke/dist` |
| Checkout | `dist` |

Use **⌘⇧G** in Finder to open hidden directories. Copy **Fieldbook.app** and **Archives** from the same output directory to the root of the target APFS drive. Test a new copy before replacing a working one. Eject, reconnect and [test it offline](USER_GUIDE.md#get-started) on each target Mac. The app is ad hoc signed and has not been notarized. Leave macOS security checks enabled.

Keep `Fieldbook.app` and `Archives` together. The build signs the app bundle, which includes the runtime, interface and licenses. `Archives/Data` holds the model weights, tokenizer files, magnetic coefficients, guides, indexed manuals and any regional map pack. `Archives/Maps` holds nationwide map data. Other archives, indexes, updates and zones are siblings under `Archives`. Back up the entire folder. The app signature does not verify external data. Use trusted data sources and preserve the checksums. New data can be installed without signing the app again.

Launch Fieldbook.app directly. Start.command in the source checkout also opens the built app. No server installation, package manager or cloud account is needed on the destination. The desktop window uses an ephemeral loopback service. Saved places are stored unencrypted in `Archives/SavedPlaces.sqlite` on the drive. Named trips and activity use `Archives/Trips.sqlite` and `Archives/Activity.sqlite`. Appearance, units and the last selected receiver are under `Archives/Settings`. Do not bundle or clean these as generated data. Personal drafts use `.wiki/session.json` inside the active Personal folder, including the encrypted volume when enabled. The Mac-specific launch agent and its signed-app registration stay with the host.

### Validation commands

The JavaScript suite uses a temporary folder on the Mac and removes it on exit. Its encryption test creates a disposable disk image there. To check a complete nationwide release and fail on any skipped test, run `bash scripts/test-suite.sh "$node" --require-all` with the packaged runtime and `FIELD_ARCHIVES` set as below. Smaller builds can skip tests for data they do not include.

For these optional developer checks, set `FIELD_KEEP_BUILD_CACHE=1` before building so the tools remain available. Run these checks from the build directory containing `build.sh`. For USB builds that is the hidden `.FieldbookBuild/full` or `.FieldbookBuild/smoke` directory on the drive.

```sh
export FIELD_ARCHIVES="$PWD/dist/Archives"
node=.build/node-v24.24.0-darwin-arm64/bin/node
bash scripts/test-suite.sh "$node"
runtime/reader/bin/python3 -IB tests/vector_test.py
"$node" scripts/evaluate.js
dist/Fieldbook.app/Contents/MacOS/Electron --fieldbook-check
```

The evaluator times retrieval without generation and checks seven known references. These are tuning cases, not a representative accuracy benchmark. Results vary with archive contents. The optional developer browser scripts require Playwright and Chrome. The browser examples require matching map coverage. After a full build, run `"$node" scripts/check-addresses.mjs dist/Fieldbook.app` to check local address searches across all 50 states and DC. The normal build has no browser-test dependency.

To verify the real hardware, test each drive independently without network access. Check that a cited PDF page opens, an article can be searched, a route fits the selected area, and the GPS receiver reports a fresh fix before positioning. The GPS simulation only exercises parsing. Keep independent maps and a physical compass.

## Maintenance

### Resume a build

Rerun the original command with the same checkout, configuration and drive mounted. Use the same staging paths. For a stalled map stage, check [routing recovery](#routing-workers-and-recovery). For an imagery interruption, see [nationwide satellite imagery](#nationwide-satellite-imagery).

### Refresh a prepared drive

From the prepared development checkout, use the following commands for a drive named Fieldbook. Keep the drive mounted. The search job uses the existing reader and model files. It validates each index and swaps it into place on APFS. The previous version stays in the staging folder. The second command waits for full nationwide routing, imagery and search, checks the app, addresses, routing, medications, data integrity and index lookups, and lists removable inputs. Add `--apply` to remove cached map extracts and NASA source images independently after their respective checks pass. A failed check still produces a nonzero exit code. Both commands can be rerun after interruption.

```sh
bash scripts/resume-search.sh /Volumes/Fieldbook/Archives /Volumes/Fieldbook/.FieldbookBuild/search-release
.build/python/bin/python3 -B scripts/finish-volume.py /Volumes/Fieldbook --wait
```

### Local settings and recovery

The optional startup helper uses `~/Library/LaunchAgents/org.fieldbook.usb-launch.plist` and `~/Library/Application Support/Fieldbook/Startup/mount.zsh`. After replacing or re-signing the app, [enroll it again](USER_GUIDE.md#open-automatically-on-this-mac). Saved places are in `Archives/SavedPlaces.sqlite` on the drive.

Retailer and place updates live in `Archives/Updates`. The original US archive and its checksums stay intact. Preserve the updates folder when copying an installation. For backup details, see [Backups and privacy](USER_GUIDE.md#backups-and-privacy).

### Cache cleanup

Full builds clean up automatically after **all checks pass**. The finished app and archives stay together in `dist`. On USB this is `.FieldbookBuild/full/dist`. The script removes the current build’s `.build` directory (including downloads, tools, temporary files and checkpoints) and generated runtime files. The USB wrapper also removes unchanged staged source copies. Existing installations, personal files, saved imagery, app backups and other build workspaces stay in place.

If a build stops or validation fails, rerun the same command to resume. Active builder locks and output links outside `dist` prevent final cleanup. Smoke builds retain their workspace. To keep tools and cached inputs after a successful full build, prefix the build command with `FIELD_KEEP_BUILD_CACHE=1`. Otherwise future builds will need to download the tools and inputs again.

The standalone `scripts/cleanup.py` preview and `scripts/finish-volume.py --apply` maintenance command cover selected map and imagery inputs only. They do not remove an installed drive’s entire workspace.

## Maps and routing

### Scheduling

The nationwide build schedules two ready tasks by default. The resume script accepts `--workers 1`, `2` or `3` to set the shared task limit. Each state extract feeds independent map and address jobs. Map data feeds the preview and metadata, and addresses feed aliases. Each state publishes after both branches and database checks succeed. The US routing graph uses its own extract and can run alongside state work. Once all states are ready, the national overview and terrain preparation can overlap routing. A failed job blocks its dependents. The pack publishes only after all jobs and route checks succeed.

On macOS each new state processing job pauses its process group on memory pressure and waits for about 30 seconds of normal readings before continuing. Elevation tiles use regional bounds estimated from populated places, so remote edges can be incomplete.

While the nationwide pack builds, Fieldbook checks for completed state maps on pan or zoom every few seconds and uses them for display. The regional routing graph and address indexes stay active until the nationwide pack passes validation, is published and Fieldbook restarts. The build checks database integrity, checks a cross-country drive with an intermediate stop and tests walking and cycling before publishing `Archives/Maps`. Restart Fieldbook after publication.

For an existing stick and bootstrapped checkout use `bash scripts/resume-us-maps.sh /Volumes/Fieldbook` to build or resume the US pack. Keep the USB connected. The routing graph may exceed the memory available on a small Mac. A failed build leaves the previous maps usable.

### Map processing and temporary storage

State map, address and overview builders read ahead while processing the current batch. Nationwide jobs default to two geometry or overview workers per state. Regional jobs can use up to six. The scheduler samples CPU activity and adjusts the number of batches in flight toward 80–90% system CPU use when load and memory permit. Serial SQLite writes, slow inputs and the memory safeguards can keep utilization lower. Set `FIELD_MAP_WORKERS=1` to disable multiprocessing.

When the destination is on another volume, the builder can stage these SQLite files and temporary sorts under `/private/tmp` on the Mac. It requires 64 GiB free beyond the scratch estimate, otherwise it builds on the destination. Set `FIELD_MAP_SCRATCH=0` to skip Mac staging. A staged copy is flushed, compared by SHA-256 and checked by SQLite before publication. Scratch files are removed on normal completion or a handled error. A forced shutdown may leave temporary files. Downloaded imagery stays on the build drive. A guarded routing build uses `roads.guarded` and does not reuse intermediate files from older unguarded runs.

### Routing workers and recovery

macOS schedules nationwide routing and Sentinel at normal priority. CPU load and warning memory pressure do not throttle the workers. Only a confirmed system-wide critical memory reading triggers a stop. With both jobs running on the same drive, the imagery supervisor releases its worker group first because it only needs to repeat unfinished rows. If routing runs alone, it can release the active Valhalla worker. The supervisor waits for pressure to clear before retrying. A crash or reboot still requires relaunching the build.

Fresh nationwide builds targeting an external drive automatically use the Mac’s internal APFS SSD when available. The free space requirement is 64 GiB plus the larger of 112 GiB or ten times the size of the US road extract. This estimate covers the local input copy, graph, temporary files and snapshot changes. Smaller drives fall back to the build volume. Set `FIELD_MAP_SCRATCH=0` to keep a fresh build on the target.

Existing USB checkpoints stay on the USB. For an SSD build, resume on the same Mac with the same drive path and source file. Progress stays under `~/Library/Application Support/Fieldbook/RoutingBuilds` until the graph passes route checks, gets copied in resumable groups of 128 files with SHA-256 verification and passes the checks on the destination. If free SSD space falls below 64 GiB at a stage boundary, free space and rerun. The published maps remain on the target drive.

Valhalla uses two-thirds of the detected CPU cores rounded to the nearest whole thread, with a minimum of one and a maximum of six. Nationwide builds cap the final passes (restrictions, elevation, validation and cleanup) at four threads to reduce lock contention. An eight-core M2 uses five threads through shortcut construction and four for the final passes. Stages share mutable data and run in order. The builder takes an APFS clone before each stage and records success only after the worker exits successfully. Keep the drive mounted and retain both the active directory and its temporary backup for recovery.

During local tile construction the builder checks finished tiles against the original manifest, including graph ID, Valhalla version and declared byte length. Recovery reuses those tiles from the same interrupted stage. Valhalla repeats shared preparation and receives a reduced manifest for the remaining tiles. The builder restores the full manifest before continuing. This depends on the [Valhalla 3.9.3 header layout](https://github.com/valhalla/valhalla/blob/3.9.3/valhalla/baldr/graphtileheader.h). Later passes that modify existing tiles restart from their stage snapshots. The complete graph must pass validation before publication.

Use `bash scripts/resume-us-maps.sh /Volumes/Fieldbook --wait` to queue a retry behind a running map build. It waits for the entire build lock, skips completed state indexes and exits if the nationwide pack was published in the meantime. Keep the drive mounted while the command runs.

### Routing benchmark

From the repository root on a bootstrapped Mac, run the following with the same build directory used during preparation. It generates a synthetic grid in temporary storage and compares stage times and output tile sizes. The fixture fits in memory and cannot predict nationwide USB throughput.

```sh
b=${BUILD_DIR:-.build}
PYTHONPATH="$b/nav:$b/modules" "$b/python/bin/python3" -B scripts/benchmark-routing.py
```

## US addresses and places

### Nearby place search

Full builds run `scripts/place-vectors.py` after the library vectors. The reference drive contains 5.74 million place records including overlapping sources. At 500–700 records per second, encoding takes roughly 2.3–3.2 hours before overhead. It reads USDA SNAP retailers, GeoNames towns and landmarks, and the nationwide map’s OpenStreetMap landmarks. Fresh map imports retain selected feature tags. The supplementary business catalog also works with older state maps. Residential addresses use indexed spelling and prefix searches.

The builder commits every 2,048 records to per-source SQLite files under `Archives/PlaceSearch`. Each row stores a geographic cell and a 384-byte BGE vector. A matching source resumes from the last committed row. After bootstrap, run `runtime/reader/bin/python3 -IB scripts/place-vectors.py "$FIELD_ARCHIVES" --with-businesses` from the prepared checkout to resume independently. Use the same Metal settings as the main build. Stop the worker before ejecting. Settings updates regenerate the matching national place or retailer index before publishing the new data. Wait for indexing to finish before updating either source.

Nearby search checks the local area first, then compares the query with place names and available categories. Partial coverage means one or more relevant indexes are missing, changed or still being built. Tags and names are clues only. A listed facility may no longer provide the service.


### Business catalogs and targeted refresh

The full build runs `scripts/businesses.py` against the same Geofabrik state extracts used for maps. Each state writes an independent SQLite catalog under `Archives/Businesses`. Named or branded OpenStreetMap nodes and ways retain their feature IDs, addresses, categories, contact fields, hours, services and accessibility where tagged. Relations are outside this importer’s coverage. The app can read completed catalogs while other states are still building. Older place indexes can match a unique listing by exact name and coordinates. Enriched indexes use the feature ID.

To backfill a nationwide installation from a prepared checkout, export `FIELD_ARCHIVES` as the absolute path to the drive’s Archives directory. Use a separate scratch directory for these downloads. Stop any other catalog importer before starting the first command.

```bash
export PYTHONPATH="$PWD/.build/modules"
.build/python/bin/python3 -B scripts/businesses.py "$FIELD_ARCHIVES" .build/business-inputs --discard-downloads
FIELD_METAL=1 FIELD_GPU_BATCH=16 runtime/reader/bin/python3 -B scripts/queue-business.py "$FIELD_ARCHIVES"
```

The queue waits for all national and state place indexes and all catalogs before taking the encoder lock. The refresh copies unaffected vectors, updates category and service text and adds newly found businesses. Intermediate state databases end in `.enriching`. Each publishes by rename after row counts, vector widths and SQLite integrity checks pass. Rerun the commands after an interruption. Completed matching catalogs and refreshed states are skipped. This is a backfill, not live tracking of changes in OpenStreetMap. The original state maps and routing graph stay intact.

### Settings updates for businesses and landmarks

Packaging includes the pinned pyosmium module and license from the build environment. The signed reader runs `scripts/update_business.py` with no external Python setup. Settings downloads a complete Geofabrik extract per selected state and checks its checksum. The incremental part is vector generation. Matching OSM node and way IDs reuse embeddings if the model input is unchanged. Older map landmarks without IDs can match by exact name and location. A first refresh may encode more records as landmark categories are added. Removed features disappear from the refreshed OpenStreetMap results in Find nearby. GeoNames, SNAP, route address lookup and road tiles are independent.

Each state combines its listings and vectors in `Archives/Updates/business-XX.sqlite`. The original snapshot remains on the drive. Reserve at least 10 GiB free before each state, plus room for accumulated updates. The process checks coverage, vector widths and SQLite integrity before replacing the live file by rename. The job file `Updates/business-job.json` lists unfinished states. Restarting resumes partial downloads and committed vector batches in `Updates/.business-work`. A state interrupted while parsing must be parsed again. Nationwide estimates use completed states and vary with extract size.

### Address sources

The full build includes a nationwide offline geocoder regardless of detailed map selection. The smoke test uses only its regional OpenStreetMap index. Address matching supports spelled-out directions, common suffixes, ordinal street numbers and one-character spelling errors. See [address search and routing](USER_GUIDE.md#routes) for a worked example.

The full build writes state databases under `Archives/US` and a `coverage.json` inventory. It streams the US DOT National Address Database text file from its compressed ZIP. Only numbered street addresses with usable coordinates and postal information are indexed. Address points can be on parcels or buildings rather than a public entrance. Census street ranges interpolate by distance along the street using side-specific number ranges and parity. An estimate does not establish that a house exists. Every state and DC use the same national sources.

In `Archives/US/coverage.json`, each entry under `states` reports Census `ranges` and DOT `points`. A zero point count means that Census estimates may be the only national street address matches there. Search groups matching points within 100 m and flags more distant matches for review. Units, fractional or hyphenated house numbers and unmapped roads may be missing. Businesses include selected OpenStreetMap features and SNAP retailers. Listings do not establish availability or opening hours.

Run `bash scripts/nationwide.sh` after bootstrap for an address-only build. It downloads up to four county archives at a time, caches them, uses a pinned 7-Zip decoder and processes the databases in sequence. Rebuild in a clean cache and output directory for a new data release. Copy the finished US directory alongside Vectors, under Archives. A future DOT release may require updating the dataset file identifier, byte count and expected table schema together. See [NOTICE.md](NOTICE.md) for sources.

## Imagery

### Nationwide satellite imagery

Full builds create the NASA overview first and run `scripts/sentinel.py` after app packaging. Smoke builds skip satellite downloads. The selected road map states do not limit nationwide imagery. The builder intersects 2024 Census state boundaries for all 50 states and DC with the ESA one-degree grid. The December 2026 inventory found 1,386 available cells and ten gaps in the northwestern Hawaiian Islands. This selection includes some neighboring land and ocean. Clouds, missing pixels and seasonal artifacts are possible.

Budget **about 650 GB of internet transfer** for the ESA layer. The finished layer occupied about **41 GB** on the reference drive, already included in the 268 GB estimate. At 100 Mbps, the transfer alone takes at least 14.4 hours. The script checks the four-level SQLite pyramid and publishes it under `Archives/Sentinel`. Pan or toggle Satellite to pick up newly published cells.

Sentinel runs up to six downloads and two conversions concurrently, with eight inputs in flight. Partial downloads resume by byte offset. Each converter commits one pyramid row at a time to a temporary SQLite database. After a restart it skips complete rows and checks all 765 tiles before publishing each cell.

Set `FIELDBOOK_SENTINEL_SCRATCH` to a dedicated local SSD directory to stage new source TIFFs while keeping published tiles on the USB. Existing USB transfers take priority. Use the same directory on restart to resume partial transfers. The converter removes each source after publication. A separate `--prefetch` helper is for an already running older sequential build only. It stages up to four upcoming inputs and does not replace active transfers.

To resume a standard checkout build after interruption, run the following from the checkout with the build Python installed.

```sh
.build/python/bin/python3 -u -B scripts/sentinel.py .build/sentinel dist/Archives
```

For a separately installed USB copy use the same cache and archive paths on each run. For example, with a prepared build Python and a drive named Fieldbook, run

```sh
.build/python/bin/python3 -u -B scripts/sentinel.py /Volumes/Fieldbook/.FieldbookBuild/sentinel /Volumes/Fieldbook/Archives --reserve 240
```

Keep the drive mounted. The builder waits during critical memory pressure. It exits when available space drops below the reserve (80 GiB by default). Rerun after freeing space. Published cells are skipped. The cache contains the source inventory in `manifest.json`. After completion, `Archives/Sentinel/coverage.json` lists cells missing at source.

### NAIP storage and recovery

[Select an area in Routes](USER_GUIDE.md#save-aerial-imagery). The downloader stores photos under `Archives/NAIP`.

The app checks estimated storage against available space with a 10 GiB reserve. Larger selections are processed in blocks of up to 128 × 128 cells. For 16 or more missing cells, Fieldbook finds recent NAIP scenes, downloads up to two GeoTIFFs concurrently while converting one at a time, and converts them on the Mac. A failed transfer reduces concurrency to one until three transfers succeed.

The original scenes are temporary. Fieldbook saves unfinished color and infrared tiles with source identifiers in `Archives/NAIP/.partials` on the drive. After a restart it skips a source only when every missing tile it overlaps already has a valid checkpoint for that source. Interrupted downloads and changed or damaged checkpoints may require another transfer.

Fieldbook keeps imagery beyond all four sides and corners of the selection from each downloaded bulk photo. The saved view expands to fit it. Transparent PNG tiles preserve partially covered edges, including infrared when available. Allow additional disk space for this imagery. Extra coverage never triggers additional downloads.

The map percentage counts complete tiles inside the original selection only. Transfers can be tens of GB for a metro area. The app checks for 10 GiB free before processing. Network usage can greatly exceed the estimated final JPEG size. Fieldbook combines adjoining scene fragments before saving a complete cell. USGS handles smaller requests and remaining gaps with adaptive retries. Each cell is 0.01 degrees square at 1,536 pixels per side. Native detail and capture dates vary.

### Measuring imagery performance

Expand **Bulk download performance** in Routes during an active job. Session metrics reset on the next job or relaunch. Transfer durations include successful retries. Read and warp times include GeoTIFF decoding. Assembly includes seam processing, JPEG compression and file writes. Overlapping memory waits are counted once, even if another lane continues downloading. RSS is the resident memory of the entire worker, sampled every 20 ms during conversion. Short peaks can be missed.

On a prepared Apple silicon build checkout, use a local 60 cm, four-band RGB + near-infrared NAIP GeoTIFF and the MLX build dependencies from `scripts/install-metal.sh`. Run each command from the repository root.

```sh
runtime/reader/bin/python3 -IB scripts/benchmark-naip.py /path/to/scene.tif --rounds 12
runtime/reader/bin/python3 -IB scripts/benchmark-naip.py /path/to/scene.tif --rounds 12 --backend cpu
runtime/reader/bin/python3 -IB scripts/benchmark-naip.py /path/to/scene.tif --rounds 12 --backend metal
```

The paired run alternates order after warm-up. Compare the separate runs for per-process peak RSS. Both load MLX. Output is JSON Lines with timings in milliseconds and per-band mean absolute, 99th percentile and maximum pixel differences before JPEG compression. The experimental path projects a sparse mesh on CPU, then resamples on Metal. It only tests interior tiles without gaps. Production uses GDAL on CPU for all tiles, including seams and no-data masks.

For a read-only sample of a running app, pass its localhost port to `runtime/reader/bin/python3 -IB scripts/naip-monitor.py PORT --seconds 360`. The output includes process categories, PIDs, resident memory and CPU snapshots. Keep this diagnostic output local. The source file lifetime includes queueing and processing. File growth samples can miss bytes between polls. macOS pressure reflects the entire system. Neither a high RSS nor the displayed wait text alone identifies the cause.

## Medication data

The full build includes WikiMed and downloads the US National Library of Medicine DailyMed human prescription and OTC bulk label release. These are product labels submitted to FDA. Inclusion does not imply FDA approval. The importer verifies each release file against the published checksum, preserves the original SPL XML compressed in SQLite and discards the ZIP after a successful import. The reader displays text and tables and retains the original XML. See [medication lookup](USER_GUIDE.md#medications) for the user workflow.

Search uses name and ingredient lookup with sparse TF-IDF cosine vectors for label profiles (names, forms and indication excerpts) and WikiMed article leads. These CPU-built files are separate from the general BGE embeddings. The results group labels by ingredient. Ask AI favors a matching WikiMed overview for general questions and can retrieve a product section for a specific label question.

The MSF field guides are external links. The build does not bundle those PDFs. Personal files stay outside the shared AI index.

Settings checks the complete DailyMed release manifest and replaces the database atomically after rebuilding and verifying search vectors. An unchanged release with an older index is upgraded locally. To upgrade an installed snapshot offline, run `runtime/reader/bin/python3 -IB scripts/dailymed.py /path/to/Archives --reindex-local` from a prepared checkout. Allow twice the installed database size in free space.

A changed release requires roughly 50 GB of network transfer and at least 16 GiB of free space. Keep the drive connected. Failed refreshes leave the installed copy intact. Completed release parts are reused when retrying the same release. `runtime/reader/bin/python3 -IB scripts/dailymed.py /path/to/Archives` runs just that refresh after bootstrap.

## Retrieval and indexing

Search combines SQLite FTS5 and Kiwix full-text indexes with semantic retrieval. Small collections use cosine similarity. For larger ones, sign-bit distance selects up to 2,048 candidates per source before cosine reranking. Reciprocal rank fusion, exact phrase and whole-token matches, source preferences and duplicate suppression determine the displayed excerpts. The local Qwen model receives up to three excerpts. Product-label filtering can reduce that number. Keyword retrieval remains available without a matching vector index. Check citations and publication dates. AI answers and OCR can be wrong.

### Section-based search

The build runs `scripts/sections.py` on the indexed PDF manuals. It reconstructs the flow of text across printed pages, identifies headings, and stores reading sections in `Archives/Sections`. Headings are inferred from text layout and capitalization. Legacy scans with flattened OCR are less reliable. The section index records page boundaries. Long sections have overlapping search windows to fit the embedding model. For a section match, the reader opens the reconstructed text. Use **Original PDF** to check the page layout. New builds embed the section windows. Older vectors are mapped to overlapping text in the new section index while the original files stay intact.

For multi-part questions Fieldbook embeds the original question and up to two focused queries. Search combines those ranks with full-text matches, prefers nearby concepts and tries to include evidence for different parts. It reranks at most 16 passages. Ask AI shows the first three matching passages before additional results. Retrieval can still miss relevant sections or retrieve historical material. Check the section and the original source before relying on a summary.

### Offline neural reranker

The build downloads the pinned MiniLM-L-2-v2 MS MARCO cross-encoder, about 15 MiB including its tokenizer. After keyword and semantic retrieval, the app takes up to 16 deduplicated passages, scores each question and title/passage pair with the local model and blends the neural ranking with the original retrieval order. Evidence selection, duplicate filtering and named-product matches also affect which results appear. Up to eight passages are displayed. A high rank does not establish accuracy. Scoring uses batches of four and a 256-token limit per pair.

The worker starts on demand, stays warm for 60 seconds after a call and runs without network access. A missing, busy, failed or timed-out worker leaves the original hybrid ordering intact. Search and Ask reuse a recent result for the same question. Nothing is trained or indexed at query time.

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

### Compare Ask AI retrieval

Run `FIELD_ARCHIVES=/Volumes/Fieldbook/Archives node scripts/benchmark-library.js` from the prepared project root. The benchmark alternates the original hybrid search and hybrid search with Library title matches. Both use the same available reranker. It clears the app result cache between queries and reports elapsed milliseconds, source titles, and ranks for 12 fixed cases. Check the engine field for fallback runs. Title matches measure whether a chosen source surfaced, not the correctness of generated answers. The benchmark excludes generation time.

## Guarded indexing and optional GPU acceleration

PDF extraction, vector indexing and the encoder benchmark share a per-user lock on macOS. During vector indexing and clustering, the supervisor checks system memory pressure every half second. Critical pressure or a failed reading stops the worker. The supervisor keeps the lock, checks every five seconds and resumes from the last checkpoint after 30 healthy seconds. PDF extraction and benchmarks use stricter limits and may require a manual retry.

Archive indexing reads one batch ahead. The writer flushes vector files before publishing checkpoints at document boundaries after 128 vectors or 10,000 entries. CPU indexing uses up to six threads and batches of eight.

For the optimized build use `FIELD_METAL=1 FIELD_GPU_BATCH=16 bash build.sh` or apply the same variables to the USB command. Metal requires compatible MLX wheels and uses the BGE weights with float16 operations. Enabling Metal alone defaults to batches of two. Long inputs are split into smaller batches. CPU and GPU vectors can differ slightly.

After setup, run the following commands individually. The comparison has a 45-second timeout and writes only to temporary storage. The last command resumes real indexing, so use it only when ready. Avoid competing workloads.

```sh
bash scripts/install-metal.sh
runtime/reader/bin/python3 -IB scripts/bench-encoder.py dist/Archives/wikipedia_en_all*.zim --pipeline
runtime/reader/bin/python3 -IB scripts/vectors.py dist/Archives --only wikipedia_en_all --metal --gpu-mib 256
```

For this benchmark, the first 2,500 archive entries are processed in both orders by adding `--gpu-first` on a second run. This is a short performance and vector agreement check, not a test of sustained indexing, answer quality or end-to-end retrieval accuracy.

## Clustered retrieval and Metal inference

Clustering checkpoints every 65,536 assignments and resumes after memory pressure clears. The build creates a separate atomic `clusters` file after indexing collections of at least 100,000 vectors. Each record adds a 48-byte signature and a four-byte row number. The original vector files stay intact. Training uses deterministic spherical k-means on a sample, up to 4,096 centroids and bounded streaming partitions. Allow roughly 1 GB of additional working space for nine million rows.

The reader probes at least 48 nearby clusters, shortlists by Hamming distance and rescores up to 2,048 original INT8 rows by cosine similarity. The reader falls back to the existing flat path when the file is absent, stale or truncated. Rebuild after appending data with `runtime/reader/bin/python3 -IB clustered.py dist/Archives` from the repository root. The app never trains clusters.

`FIELD_IVF=0` selects the original lookup. `FIELD_PROBES=64` overrides the cluster count searched per query. `FIELD_GPU=auto` keeps short-lived cosine scoring on CPU and tries Metal for the persistent MiniLM reranker on an idle compatible Mac. `FIELD_GPU=all` also requests Metal cosine scoring. `search` or `rerank` selects only that stage, and `0` selects CPU. Embedding the question, centroid selection, binary comparisons and keyword search use CPU. Building with `FIELD_GPU=0` omits the runtime MLX package. The GPU ranker uses FP16 weights exported from the existing quantized ONNX model and may reorder close results. A busy indexing lock, unavailable Metal or a failed GPU call falls back to CPU. These defaults are heuristics pending hardware measurements.

From the repository root after a build, compare the same sample against exhaustive quantized cosine search. The default prefix is 132,895 committed rows. The optional disaster set expects the August 2026 English archive and all 16 references in the selected prefix.

```bash
root=dist/Archives
wiki=("$root"/wikipedia_en_all*.zim)
folder="$root/Vectors/${wiki[0]##*/}"
runtime/reader/bin/python3 -IB scripts/compare-search.py "$folder" "${wiki[0]}"
runtime/reader/bin/python3 -IB scripts/compare-search.py "$folder" "${wiki[0]}" --gpu --disasters
```

The comparison measures vector lookup and reranking separately, excluding query encoding and article fetch. GPU runs require the indexer lock and fail on a fallback. Metal reranking uses the same eight CPU IVF candidates to isolate inference differences. A value of -1 for agreement means no cross-device comparison. For standalone Wikipedia jobs, `bash scripts/finish-search.sh` waits for the final checkpoint, runs both guarded comparisons and then builds the clustered indexes. Keep that process alive. The normal build already includes clustering.

## Comparing Wikipedia GPU batches

Run `runtime/reader/bin/python3 -IB scripts/bench-batches.py dist/Archives/wikipedia_en_all*.zim` after indexing. The benchmark requires the exclusive indexing lock and stops after 180 seconds. It measures three warm passes at each of 2, 4 and 8 with a 256 MiB MLX budget. The short set exercises full batches. The mixed set includes long passages, which still split down to individual inputs above 128 tokens. Timing covers tokenization and encoding, excluding ZIM reads and disk writes. Cosine and nearest-neighbor agreement use batch 2 as reference. The Metal vector builder accepts `--gpu-batch 2` (default), `4`, `8` or `16`. Larger batches may increase memory pressure. Existing jobs keep their launch settings.

## Developer ID release for macOS

Install the Xcode Command Line Tools. Check that xcrun finds both notarytool and stapler.
Create a [Developer ID Application certificate](https://developer.apple.com/help/account/certificates/create-developer-id-certificates/) through Apple Developer using a signing request from Keychain Access, then install the certificate on the same Mac. You can also use Xcode.
Run `xcrun notarytool store-credentials Fieldbook` interactively once.
Keep credentials in Keychain. Run `bash scripts/release-mac.sh check` to
check the certificate and Apple service access online.

Use a trusted, fresh output from scripts/package.sh. The following command
sends the copied application to Apple for notarization. The sibling Archives
and personal files stay local. Use a new destination for each run.

```sh
bash scripts/release-mac.sh release dist/Fieldbook.app dist/signed-001
```

Only distribute Fieldbook-mac-arm64.zip after the command succeeds.
The intermediate submission.zip lacks the stapled ticket. For a USB release,
place the verified Fieldbook.app beside the matching Archives directory.
Before publishing, test first launch from the USB on a second supported Mac
with networking disabled, including AI, routing and opening library files.
Re-run signing and notarization whenever the app bundle changes.

## World Factbook

The library build and the Settings updater both run `runtime/reader/bin/python3 -IB factbook.py "$FIELD_ARCHIVES"` from the core directory with FIELD_ARCHIVES exported. The reader and BGE model must already be installed. This step needs network access. It downloads the factbook.json master snapshot, Natural Earth 1:50m country geometry and seven World Development Indicators for the last 21 completed calendar years. The map joins Factbook FIPS codes to Natural Earth identifiers, then uses ISO codes for World Bank observations. Unmatched areas remain unlinked.

The updater checks coverage, series identifiers and database integrity, then atomically replaces Archives/Factbook.sqlite. A lock serializes Factbook builds. Existing vectors are reused for unchanged text and model versions. Eight narrative fields are eligible for semantic search. Numeric lookups use stored observations. Rankings use the latest year with at least 65% coverage among reporting profiles when possible. Comparisons prefer a common reporting year per indicator. Source dates are independent of the local installation date. A refresh cannot guarantee more recent country narratives.

### Offline practical reference collection

The Army Publishing Directorate edition of ATP 3-50.21 is pinned by SHA-256 in scripts/manuals.json. Review the cover, publication date, page count and text extraction before changing editions. The date repair in scripts/index.py applies only to the verified 2018 file.

The full build runs scripts/reference.py before the vector pass, using the build Python environment. It caches public English MedlinePlus topic and genetics XML, test articles and recipe text, plus selected agency pages and six Gutenberg HTML archives. The build uses two download workers for the MedlinePlus pages. It reuses files in .build/reference when resumed. Use a clean build tree for new editions. Original books live in Archives/Books, text indexes in Archives/Reference, printable sheets in Archives/Quick Guides and verified PDF titles and URLs in scripts/manuals.json. The package step exports dist/Phone Library after moving the PDF indexes into place. Copy that folder alongside the app and Archives.

The vector builder indexes Reference, Indexed and the PDF sections. Historical texts remain searchable but are excluded from generated answers. The simple print sheets and book text are available separately from the original editions. Keep NOTICE.md and the accompanying source notices with the build.

### Outdoor maps

The full library build runs `scripts/outdoors.py CACHE ARCHIVES/Outdoors`, then builds and validates guide vectors separately. Use an empty cache and destination for a new snapshot. The first release uses about 163 MiB before vectors. Allow at least 1 GiB of free working space on both the Mac and target drive. The build uses public USGS ScienceBase range shapefiles, PAD-US 4.1, FWS refuge categories, CC0 GBIF samples and NOAA Weather Radio station records. Agency service versions and species are configured in the outdoor scripts. The USGS ranges are a historical edition. A newer edition requires reviewing the projection, coverage and species codes.

Settings stages a fresh copy in Archives/Updates. `scripts/outdoor_release.py` checks the maps, waits for the shared indexing worker and validates each guide index before switching the active edition with a single file rename. Relaunch to open the new edition. Older generations are retained so existing sessions can finish reading them. The original PDF and personal files are separate. The checklists in `scripts/outdoor-guides.json` are bundled with the application.
