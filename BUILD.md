# Build a universal Fieldbook USB

[Fieldbook overview](README.md) · [User guide](USER_GUIDE.md) · [Platform compatibility](docs/portable-preview.md) · [Data and software credits](NOTICE.md)

Already have the apps? [Open a prepared drive](USER_GUIDE.md#get-started) or [set up a runtime-only drive](USER_GUIDE.md#set-up-a-runtime-only-drive).

## Build on a drive that already has the apps

Open **Prepare Fieldbook** on the USB and launch **Prepare.command** (Mac), **Prepare.cmd** (Windows) or `sh Prepare.sh` (Linux). Choose **L** for **Build library on this drive**, check the destination and type **BUILD**. Setup verifies the existing runtime and downloads the library and maps alongside it. Allow several days online and use a fast exFAT drive of 1 TB or larger. Wait for **Data published** before opening Fieldbook.

If interrupted, run the same launcher, choose **L** again and confirm with **BUILD**. Keep the runtime and `.fieldbook-init` folder unchanged. Setup refuses to replace an existing library or personal files.

## Start from a checkout

Use **B** to build a full offline library on an empty exFAT drive. You can prepare it from macOS, Windows or Linux. The installer detects the host, downloads the prebuilt apps for all six system and processor combinations, then builds one shared collection. You do not need a compiler or a separate build for each computer.

**Build status** — The [published runtime tests](https://github.com/fsauer65/fieldbook/actions/runs/52237557613) used small datasets on all six platforms. The full nationwide build is experimental. Peak space, elapsed time and availability of every live data source remain unverified for a complete run.

## Requirements and time

| Resource | What to plan for |
| --- | --- |
| Computer | A supported Mac (Intel or Apple silicon), Windows PC or Linux computer on x64 or ARM64. Check the [compatibility table](docs/portable-preview.md#starting-from-a-fresh-clone) for OS versions and Linux dependencies. |
| Tools | Git, Python 3.9 or newer and curl. On Windows, use PowerShell and the Python launcher (`py -3`). |
| Computer storage | About 10 GB free for the downloaded archives and unpacked runtime in the checkout. |
| USB storage | An empty, formatted **exFAT** drive. A fast external SSD of **1 TB or larger** is recommended. The collections, downloads and temporary files can take hundreds of GB. Setup leaves the build cache on the drive. |
| Connection and time | Allow several days on a reliable, preferably unmetered connection. The nationwide satellite layer alone took about 650 GB of transfer in the original build. The USGS elevation pyramid adds roughly 490 GB of transfer for a nationwide build. Keep the computer awake and connected to power. |

Back up any files you want to keep before formatting a drive. Setup does not format or erase a drive. Use a separate destination from the checkout.

### Parallel USB builds

After checking dependencies and preparing the destination, setup starts the worldwide product photos, Sentinel imagery, maps and Kiwix archives first. The full Wikipedia archive goes first within Kiwix. Freed slots take the next ready tasks. Large index builders run one at a time. The installer records completed stages independently and waits for all required work before publishing.

The default is four concurrent stages. Use `python3 init.py build "/Volumes/FIELDBOOK" --jobs 2` for slower drives or `--jobs 1` to run stages sequentially. The `--jobs` limit applies to stages. Within the product photo stage, `init.py` uses 48 concurrent download workers for both fresh and resumed builds. Use the same destination with `--resume` to retry after a failure. You can change the job count on resume.

Allow roughly 75–85 GB for the photo archive plus about 10 GB of food source files and additional indexing space. Estimates vary with photo coverage. The build downloads a hash-verified DuckDB wheel for the bundled interpreter to read the photo metadata. This step requires no system installation.

### Photo recognition

Offline dictation adds the multilingual Whisper base model (148 MB) in `Archives/Data/models/ggml-base.bin`. Setup checks the model digest in `scripts/models.json`. The matching whisper.cpp executable ships with each desktop runtime.

The [vision models](docs/vision.md) add about 5.26 GB to a full build. Setup verifies the four files in `scripts/models.json` and places them in `Archives/Data/models`. Use a runtime built from this revision with the matching importer. A previously published runtime uses its own bundled code and manifest. Changing the checkout alone does not upgrade an existing drive.

## Run the build

### 1. Get Fieldbook

Open a terminal on the computer. Run the following commands from a folder where you want to keep the checkout.

```sh
git clone https://github.com/fsauer65/fieldbook.git
cd fieldbook
```

### 2. Start setup

| System | Command | Example destination |
| --- | --- | --- |
| macOS | `python3 init.py` | `/Volumes/FIELDBOOK` |
| Windows | `py -3 init.py` | `E:\` |
| Linux | `python3 init.py` | `/media/alex/FIELDBOOK` |

Use the actual mount path or drive letter shown in your file manager. Check the drive name and capacity before confirming.

On first use, setup fetches all six ZIPs from the [GitHub release](https://github.com/fsauer65/fieldbook/releases) pinned in [runtime-release.json](runtime-release.json). It checks the SHA-256 hashes and unpacks the runtime under `.build/releases`. There is no need to pick individual assets. The runtime includes the software and preparation tools. The next step downloads the content automatically.

### 3. Build the full library

1. Choose **B** when asked to build from sources.
2. Enter the path to the empty exFAT drive.
3. Type **BUILD** to confirm the large online build.
4. Leave the terminal open and the drive connected. Wait for **Data published** before opening Fieldbook, even if the launchers appear earlier.

The installer copies the apps and prepares data in `.fieldbook-init` on the drive. It downloads AI models and reference archives, builds maps and routing tiles, imports addresses, places and imagery, and creates search indexes. When the stages finish, it places **Archives** and **Phone Library** at the drive root. Personal starts empty.

**Optional sample** — Choose **S** only to test preparation on a separate empty destination. It builds a tiny road grid and example records. A sample cannot be upgraded in place with **B**. Skip this step for a full build.

## Install and verify

Open the launcher from the finished drive. Each system selects the appropriate processor version automatically.

| System | How to open Fieldbook |
| --- | --- |
| macOS | Open `Fieldbook.app`. |
| Windows | Run `Start Fieldbook.cmd`. The Windows app is unsigned. Windows on Arm uses x64 emulation for Python and routing. |
| Linux | Open a terminal at the drive root and run `sh "Start Fieldbook.sh"`. See [Linux setup](docs/portable-preview.md#linux-setup) for desktop dependencies. Personal requires the desktop app. |

Disconnect from the internet, open a Wikipedia article, search for a nearby address and plan a short route. For [live GPS navigation](USER_GUIDE.md#gps-and-compass), connect a compatible receiver. Quit Fieldbook and safely eject before moving the drive to another computer.

## Maintenance

### Resume a build

If the initial runtime download stops before the menu appears, run setup again. If a full data build stops, keep the same checkout, runtime version and destination. Leave the hidden `.fieldbook-init` folder intact. After the previous process exits, run the matching command from the checkout with your own drive path.

| System | Example resume command |
| --- | --- |
| macOS | `python3 init.py build "/Volumes/FIELDBOOK" --resume` |
| Windows | `py -3 init.py build E:\ --resume` |
| Linux | `python3 init.py build "/media/alex/FIELDBOOK" --resume` |

Setup skips completed stages and retries the unfinished stage. For a sample, replace `build` with `smoke`. If the destination already contains a completed library, use Fieldbook’s Settings to update collections.

### Check setup or copy an existing library

Run these commands from the checkout. On Windows substitute `py -3` for `python3`. Replace the path placeholders with the actual drive paths.

| Command | Purpose |
| --- | --- |
| `python3 init.py check` | Check the bundled tools and dependencies. |
| `python3 init.py plan` | List full build stages without downloading collections. |
| `python3 init.py copy "SOURCE" "DESTINATION" --dry-run` | Inspect a copy from an existing Fieldbook drive to an empty drive. |
| `python3 init.py copy "SOURCE" "DESTINATION"` | Copy the library and install the universal runtime. Personal stays on the source drive. |

For new Fieldbooks, use **Copy** with an empty destination. It leaves private developer backups, personal records, activity, settings, saved routes and places, PDF annotations, NAIP tiles, optional iFixit downloads and extra Gutenberg books behind. The six bundled books stay available. Check both shared library folders for files added manually. Whole-drive cloning bypasses these exclusions. See [copying an offline collection](docs/portable-preview.md#copy-an-existing-offline-collection).

For local runtime archives or developer packaging, see the [platform guide](docs/portable-preview.md). The [historical build notes](https://github.com/fsauer65/fieldbook/blob/c9d8c69ec3d1fda1c2d22b55adbc673befeae555/BUILD.md) preserve the original performance measurements and tuning experiments. Those commands predate the universal installer.

## Map coverage

The full build processes US road data, routing, places and address sources, a NASA overview and nationwide satellite imagery. Coverage varies by source. Detailed aerial imagery for selected areas can be [saved separately](USER_GUIDE.md#map-layers).

### Offline elevation

New builds use USGS 3DEP 1/3 arc-second terrain. The builder processes a few one-degree GeoTIFFs at a time and deletes the temporary copies after compression. The base grid has 8,192 columns and 10,240 rows per degree. Sample spacing varies with latitude and is about 10 m in the contiguous US. Six overview levels average groups of four by four cells, excluding missing values. Coverage follows the source inventory. Two Census boundary cells in Alaska currently lack matching files, at N65W169 and N62W141.

Existing drives can opt in through **Settings → Data updates → High-resolution US elevation**. Fieldbook uses the bundled importer to build the terrain on the user’s computer. Choose a state, DC or nationwide coverage. The importer checks the selected area’s working space and counts saved progress toward that amount. The nationwide option requires 40 GiB. State upgrades retain the original terrain for areas without downloaded coverage. A runtime update alone does not download terrain. To add it to an existing map pack from this checkout on macOS or Linux, use a Python environment with NumPy, Rasterio, pyshp and zstandard installed, plus curl. Use the actual Maps directory on your drive.

```sh
python3 scripts/elevation.py /Volumes/Fieldbook/Archives/Maps --work .build/terrain-build
```

Repeat the command after an interruption. Each source commits separately to `elevation/terrain.building`. The importer checks compressed tiles against their original whole-meter values, checks the SQLite file and counts all seven levels before renaming it to `terrain.sqlite`. The updated runtime prefers this file for the elevation layer and route profiles. This manual command preserves the older `.bin` tiles for older runtimes. The in-app nationwide upgrade passes `--upgrade` to remove them after successful publication.

Use `--upgrade --area AZ` for an individual state. State packs use `terrain-AZ.building` and `terrain-AZ.sqlite`, with separate checkpoints for each area. State and nationwide upgrades reuse complete USGS source cells in previously installed packs. Keep those files together even after upgrading to nationwide coverage. The area estimates in `scripts/elevation-areas.json` use the first-download sizes from the USGS inventory and Census state outlines. State storage budgets include 2 GiB for temporary files and 32 MiB per source file rounded up to whole GiB.

## US addresses and places

### Nearby place search

Full builds run `scripts/place-vectors.py` after the library vectors. The reference drive contains 5.74 million place records including overlapping sources. At 500–700 records per second, encoding takes roughly 2.3–3.2 hours before overhead. It reads USDA SNAP retailers, GeoNames towns and landmarks, and the nationwide map’s OpenStreetMap landmarks. Fresh map imports retain selected feature tags. The supplementary business catalog also works with older state maps. Residential addresses use indexed spelling and prefix searches.

### Address sources

The full build writes state databases under `Archives/US` and a `coverage.json` inventory. It streams the US DOT National Address Database text file from its compressed ZIP. Only numbered street addresses with usable coordinates and postal information are indexed. Address points can be on parcels or buildings rather than a public entrance. Census street ranges interpolate by distance along the street using side-specific number ranges and parity. An estimated address may have no building at that location. Every state and DC use the same national sources.

In `Archives/US/coverage.json`, each entry under `states` reports Census `ranges` and DOT `points`. A zero point count means that Census estimates may be the only national street address matches there. Search groups matching points within 100 m and flags more distant matches for review. Units, fractional or hyphenated house numbers and unmapped roads may be missing. Businesses include selected OpenStreetMap features and SNAP retailers. Listings do not establish availability or opening hours.

## Imagery

### Nationwide satellite imagery

The satellite builder processes one-degree cells covering the 50 states and DC. The original collection occupied about 41 GB after processing. Clouds, missing pixels and seasonal artifacts are possible.

## Medication data

The full build includes WikiMed and downloads the US National Library of Medicine DailyMed human prescription and OTC bulk label release. These are product labels submitted to FDA. Inclusion does not imply FDA approval. The importer verifies each release file against the published checksum, preserves the original SPL XML compressed in SQLite and discards the ZIP after a successful import. The reader displays text and tables and retains the original XML. See [medication lookup](USER_GUIDE.md#medications) for the user workflow.

Search uses name and ingredient lookup with sparse TF-IDF cosine vectors for label profiles (names, forms and indication excerpts) and WikiMed article leads. These CPU-built files are separate from the general BGE embeddings. The results group labels by ingredient. Ask AI favors a matching WikiMed overview for general questions and can retrieve a product section for a specific label question.

## Retrieval and indexing

Search combines SQLite FTS5 and Kiwix full-text indexes with semantic retrieval. Small collections use cosine similarity. For larger ones, sign-bit distance selects up to 2,048 candidates per source before cosine reranking. Reciprocal rank fusion, exact phrase and whole-token matches, source preferences and duplicate suppression determine the displayed excerpts. The local Qwen model receives up to three excerpts. Product-label filtering can reduce that number. Keyword retrieval remains available without a matching vector index. Check citations and publication dates. AI answers and OCR can be wrong.

### Section-based search

The build runs `scripts/sections.py` on the indexed PDF manuals. It reconstructs the flow of text across printed pages, identifies headings, and stores reading sections in `Archives/Sections`. Headings are inferred from text layout and capitalization. Legacy scans with flattened OCR are less reliable. The section index records page boundaries. Long sections have overlapping search windows to fit the embedding model. For a section match, the reader opens the reconstructed text. Use **Original PDF** to check the page layout. New builds embed the section windows. Older vectors are mapped to overlapping text in the new section index while the original files stay intact.

For multi-part questions Fieldbook embeds the original question and up to two focused queries. Search combines those ranks with full-text matches, prefers nearby concepts and tries to include evidence for different parts. It reranks at most 16 passages. Ask AI shows the first three matching passages before additional results. Retrieval can still miss relevant sections or retrieve historical material. Check the section and the original source before relying on a summary.

### Offline neural reranker

The build downloads the pinned MiniLM-L-2-v2 MS MARCO cross-encoder, about 15 MiB including its tokenizer. After keyword and semantic retrieval, the app takes up to 16 deduplicated passages, scores each question and title/passage pair with the local model and blends the neural ranking with the original retrieval order. Evidence selection, duplicate filtering and named-product matches also affect which results appear. Up to eight passages are displayed. A high rank does not establish accuracy. Scoring uses batches of four and a 256-token limit per pair.

The worker starts on demand, stays warm for 60 seconds after a call and runs without network access. A missing, busy, failed or timed-out worker leaves the original hybrid ordering intact. Search and Ask reuse a recent result for the same question. Nothing is trained or indexed at query time.

## World Factbook

The Factbook importer downloads the factbook.json master snapshot, Natural Earth 1:50m country geometry and seven World Development Indicators for the last 21 completed calendar years. The map joins Factbook FIPS codes to Natural Earth identifiers, then uses ISO codes for World Bank observations. Unmatched areas remain unlinked.

The updater checks coverage, series identifiers and database integrity, then atomically replaces Archives/Factbook.sqlite. A lock serializes Factbook builds. Existing vectors are reused for unchanged text and model versions. Eight narrative fields are eligible for semantic search. Numeric lookups use stored observations. Rankings use the latest year with at least 65% coverage among reporting profiles when possible. Comparisons prefer a common reporting year per indicator. Source dates are independent of the local installation date. A refresh cannot guarantee more recent country narratives.

### Optional offline grocery catalog

A full build with the current checkout’s `init.py` downloads the USDA archive and runs `scripts/food-catalog.py` automatically. The version 4 catalog includes brand ownership and ingredient text where USDA supplies them. Shopping suggestions use these fields to identify store brands and screen dietary exclusions.

**Copy** transfers the existing catalog unchanged. **Build from sources** on a packaged drive uses that kit’s importer. If an older kit produces a catalog without these fields, rebuild it with the current checkout. Updating the database on a drive leaves its bundled importer unchanged.

For a standalone rebuild, download the USDA FoodData Central [Branded CSV archive](https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_branded_food_csv_2026-10-29.zip) and run the following before packaging.

```sh
mkdir -p .build/supplies
python3 scripts/food-catalog.py FoodData_Central_branded_food_csv_2026-10-29.zip .build/supplies/BrandedFoods.sqlite
```

To verify the result, open the database in SQLite. `PRAGMA user_version;` should return `4` for this importer. Run `SELECT count(*), count(nullif(owner,'')), count(nullif(ingredients,'')) FROM products;` to check the total barcode count and coverage of each field.

The shared data location is `Archives/BrandedFoods.sqlite`. The catalog is optional and can be replaced while Fieldbook is closed. Personal supply records stay in Personal.sqlite.

### Worldwide barcode fallback

Build the independent Open Food Facts index from the [worldwide TSV export](https://world.openfoodfacts.org/data). The importer streams the gzip without extracting the full text.

```sh
mkdir -p .build/supplies
curl -fL https://static.openfoodfacts.org/data/en.openfoodfacts.org.products.csv.gz -o .build/supplies/off.tsv.gz
python3 scripts/open-food-facts.py .build/supplies/off.tsv.gz .build/supplies/OpenFoodFacts.sqlite
```

Package Archives/OpenFoodFacts.sqlite with OpenFoodFacts-NOTICE.txt alongside it. Fieldbook checks USDA first, so the two archives can be replaced independently when the app is closed. The index includes reported stores, ingredient text, allergen and trace warnings where available, and image availability flags. Only an explicit English field or language marker qualifies a list for English screening. When the TSV omits the language, Fieldbook keeps the original text and uses English taxonomy tags for exclusions. Products without a confirmed English list remain excluded by default when allergy filters are active. The photos live in a separate archive. No network or API keys are required at runtime.

### Offline inventory photos

Use the [Open Food Facts food.parquet export](https://huggingface.co/datasets/openfoodfacts/product-database) and [AWS image mirror](https://openfoodfacts.github.io/openfoodfacts-server/api/how-to-download-images/). This is a long network build with millions of requests. Only the SQLite result and OpenFoodFacts-NOTICE.txt go on the drive.

```sh
python3 -m venv .build/supplies/env
.build/supplies/env/bin/pip install duckdb pillow
.build/supplies/env/bin/python scripts/food-images.py .build/supplies/photos.csv .build/supplies/FoodImages.sqlite --source .build/supplies/food.parquet
```

The standalone photo importer defaults to 16 workers and accepts 1–64. Use `--workers 48` to match `init.py`. This setting is independent of the installer’s `--jobs` option. Reduce it if requests time out. Keep a single writer per database.

For an interrupted build, run the same command without the `--source` argument to reuse the CSV. The importer skips completed barcode and upload ID pairs. The mirror can lag the product metadata. Missing photos are allowed. It stores the original 400 px JPEG front photo and selected English OCR fields. Allow roughly 85 GB for the worldwide archive and at least 15 GiB of additional free space. When upgrading a previous archive the importer replaces small WebP images and reuses unchanged OCR results. Check coverage with `SELECT count(image),count(label) FROM thumbnails`. Finish the build before packaging or take a consistent SQLite backup.
