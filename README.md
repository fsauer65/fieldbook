# Fieldbook

Fieldbook is an offline reference library and route planner for **Apple silicon Macs**. You can carry the app and its data on a USB drive and open them on a compatible Mac. The Mac runs the software and AI. The drive does not boot a computer, and the app does not run on Intel Macs, iPhones, Windows or Linux.

**Using a prepared drive** requires no separate installation of Python, Node.js or an AI server. The app is ad hoc signed and has not been notarized. macOS security checks or drive permissions can prevent it from opening. Test it offline on each Mac you plan to use.

**Building from source** requires internet access, time and substantial disk space. Cloning this repository gives you the code and build scripts. The build downloads the models, library and maps separately. See [Build process and estimated completion times](#build-process-and-estimated-completion-times).

## Required hardware

| Item | What to use |
| --- | --- |
| Mac | Apple silicon. The app declares macOS 15 as its minimum. Compatibility across all macOS 15 and later releases has not been verified. The Mac provides the display, keyboard and local AI processing. |
| Storage | For a full build, plan on a **1 TB APFS USB drive**. Final and peak storage needs have not been verified on a complete nationwide build. Prefer fast sustained writes. Back up existing files before formatting. |
| Live navigation | [Adafruit Ultimate GPS GNSS with USB, product 4279](https://www.adafruit.com/product/4279), a compatible USB data cable and enough ports or a hub to connect both devices. [Round GPS case with carry loop](hardware/GPS4279/README.md) or [Fieldbook Duo with sliding USB storage](hardware/GPS4279-Duo/README.md). |

The GPS receiver is required only for live positioning and spoken turn guidance. You can browse, ask questions and plan routes on a compatible Mac without a GPS receiver. For navigation without satellites, carry a physical compass and a paper map.

Open the [two-plate GPS case project](hardware/Fieldbook-Cases.3mf) in Bambu Studio. Choose plate 1 for Duo with the revised USB slider or plate 2 for the round GPS case. Each uses eight M2 × 6 mm Phillips pan-head thread-forming screws for plastic, four for the receiver and four for the lid.

| [Plate 1 · Duo](hardware/GPS4279-Duo/README.md) | [Plate 2 · Round GPS](hardware/GPS4279/README.md) |
|:---:|:---:|
| [![Duo with the receiver connected and USB storage closed](hardware/GPS4279-Duo/DuoCable.png)](hardware/GPS4279-Duo/README.md) | [![Round case with the receiver connected](hardware/GPS4279/RoundCable.png)](hardware/GPS4279/README.md) |

## Features and how to use them

Open `Fieldbook.app` from the USB drive. Keep the adjacent `Archives` folder in place. Once the required data is present, reading, local AI and route planning work with Wi-Fi off. Updates and new imagery downloads require internet access. An unfinished aerial download can reconnect automatically on launch.

- **Browse and search.** Open **Library** to browse categories or search titles and archives. In **General reference**, search by article title or choose a topic shortcut. Exact Wikipedia titles appear first. In **Ask**, enter a question and choose **Search Library** to see matching passages without generating an answer. A full build includes English Wikipedia, WikiMed, DailyMed labels and practical guides.
- **Read archived web pages.** Wikipedia, WikiMed, iFixit and Stack Exchange use their original archived HTML, stylesheets and images. Open an article from Library or an Ask citation. Follow underlined links offline, use Contents to jump to a section, and use Back or Forward to retrace your reading. Library or Return to Ask restores the original results. If a linked topic is missing from WikiMed, Fieldbook looks for it in the installed English Wikipedia. The source and archive month appear above the title. Archive scripts and external requests are blocked. Interactive features that depend on scripts and missing media may be unavailable.
- **Ask AI.** In **Ask**, enter a question and choose **Ask AI**. Fieldbook asks a local Qwen model to answer from up to three retrieved excerpts. The passages below the draft are search results, not citations for individual claims. Open the sources to verify the answer. The model can miss evidence, add unsupported details or stop mid-sentence.
- **Choose a theme.** Settings → Appearance defaults to Auto and follows macOS. Choose Light or Dark to override it for Fieldbook on this Mac.
- **Orient yourself with the sky.** Open **Sky** and leave the location blank for a live USB GPS fix, or select an offline address, town or decimal latitude and longitude. Select **Red light** beside the Sky heading to dim the entire page, including the navigation bar. Other tabs keep their usual theme. The visible chart updates every second using the Mac clock. Changing the date or stepping by an hour freezes the preview. Choose Mac time or UTC, adjust the date, step by an hour or select **Now** to resume live time. Click a named star or choose an object to see its true bearing and altitude. The default Horizon chart pans through 360° of true bearings and up to 90° elevation. Drag, scroll or use the arrow keys. Select **Center object** to return to the chosen target. The optional Overhead chart places east on the left. Constellation lines, names and red light are optional. The chart includes 5,044 catalog stars, the Sun, Moon and five planets. It assumes an unobstructed horizon, standard refraction and fixed J2000 star positions. Use it for orientation and cross-check with landmarks. It cannot derive your position from sights. The build copies the bundled star catalog to `Archives/sky/catalog.json`.
- **Plan a route.** In **Routes**, enter addresses, places or coordinates in **From** and **To**. Select a suggested match for each address. Choose **Drive**, **Bike** or **Walk**. Use **Add stop** for intermediate stops, then select **Plan route**. Road and trail routing requires a built routing graph covering the trip. **Settings** includes an example trip.

Routes default to miles and feet. Choose **Settings → Navigation → Units of measurement** to switch to kilometers and meters on this Mac.

After planning a route, choose **Print** or press **⌘P** in Routes. The printout fits the whole route, shows street maps at both ends and lists the directions. The printed maps use offline roads independently of the current zoom and imagery downloads.
- **Avoid hazards.** Use **Block road** for a single obstruction or draw and name a danger zone on the map. Enable saved zones individually and replan to apply them. Offline maps cannot report current closures.
- **Hear directions.** Connect the receiver, open **Settings → GPS receiver**, choose the matching serial port and baud rate (the app defaults to **9600**), then select **Connect**. Wait for a fresh fix under open sky. This Mac remembers the port until you click **Disconnect** in GPS settings. Routes shows a blue dot while the fix is fresh. Leave From blank to start there, plan the route and select **Start guidance**. Use the voice test in Settings to check audio.
- **Navigate without GPS.** Enter a known starting point and waypoints, clear exclusions and choose **Compass**. Review distances and true or magnetic bearings. Straight lines can cross impassable terrain.
- **Refresh data.** When online, open **Settings** to check for supported data updates. Keep the drive connected until the update finishes.

### Map controls and offline layers

In **Routes**, resize the window to expand the map. Use **Hide controls** to give the map the full width and **Show controls** to restore the route panel. Drag to pan. Scroll or pinch on the trackpad to zoom around the pointer. Use **+**, **−** and **Fit** on the map, or focus the canvas and use arrow keys and +/−. While drawing a danger zone, right-drag, Shift-drag or hold Space and drag to move the view. Polygon clicks add corners. Dragging between corners moves the view. Zoom between strokes, since an active freehand or rectangle stroke locks the view.

Use the **Satellite** and **Elevation** checkboxes independently. Both start off. **Opacity** fades the background layers while roads, your route and zones stay visible.

- **Satellite** switches automatically from the [NASA Blue Marble July 2004 overview](https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/base-topography-bathymetry/) to the [ESA WorldCover Sentinel-2 2021 median composite](https://registry.opendata.aws/esa-worldcover-vito-composites/) at widths of 1.6 degrees or less. Zoom to 0.1 degrees or narrower for native 10 m source detail. Read the layer label to check coverage. Gaps and unpublished cells show the coarser NASA layer. Both sources are historical. See [imagery credits and modifications](NOTICE.md).
- **Elevation** shades the existing Mapzen Terrarium elevation samples and reports approximate center height and visible sampled range in meters. Zoom in for this layer. Missing coverage remains transparent. Colors indicate terrain height and shading, not geological composition.

### Save high-resolution NAIP imagery for offline use

Selection happens in the desktop app. The build packages the downloader and prepares `Archives/NAIP`. It does not preselect locations. With internet access, go to **Routes → Save high-resolution aerial imagery**.

1. Zoom in, choose **Select area** and drag a blue rectangle. Right-drag to pan. Finish or cancel any danger zone drawing first.
2. Review the tile count and estimated USB space, enter a name and choose **Download**. Leave Fieldbook open. The app sends coordinates to [Microsoft Planetary Computer](https://planetarycomputer.microsoft.com/dataset/naip) for bulk imagery and to [USGS](https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer) for small requests and gaps. Area names remain local.
3. Click the saved name and enable **NAIP** to view the photos offline. Pending cells appear in blue. The date beside the name is the save date.

**Near infrared (experimental)** shows grayscale reflectance for new bulk imagery whose source metadata identifies a separate NIR band. Brighter areas reflect more near-infrared light. This is captured sunlight, so the layer cannot measure heat or provide night vision. Older photos and USGS fallback tiles may have no infrared data. The layer uses separate JPEGs and previews under `Archives/NAIP/NIR`. Turn it off to return to color. To discard just this experiment, quit Fieldbook and remove that NIR folder.

The app checks estimated storage against available space with a 10 GiB reserve. Larger selections are processed in blocks of up to 128 × 128 cells. For 16 or more missing cells, Fieldbook finds recent NAIP scenes, downloads up to two GeoTIFFs concurrently while converting one at a time, and converts them on the Mac. A failed transfer reduces concurrency to one until three transfers succeed. The original scenes are temporary. Fieldbook saves unfinished color and infrared tiles with source identifiers in `Archives/NAIP/.partials` on the drive. After a restart it skips a source only when every missing tile it overlaps already has a valid checkpoint for that source. Interrupted downloads and changed or damaged checkpoints may require another transfer. Fieldbook keeps imagery beyond all four sides and corners of the selection from each downloaded bulk photo. The saved view expands to fit it. Transparent PNG tiles preserve partially covered edges, including infrared when available. Allow additional disk space for this imagery. Extra coverage never triggers additional downloads. The map percentage counts complete tiles inside the original selection only. Transfers can be tens of GB for a metro area. The app checks for 10 GiB free before processing. Network usage can greatly exceed the estimated final JPEG size. Fieldbook combines adjoining scene fragments before saving a complete cell. USGS handles smaller requests and remaining gaps with adaptive retries. Each cell is 0.01 degrees square at 1,536 pixels per side. Native detail and capture dates vary.

#### Measuring imagery performance

Expand **Bulk download performance** in Routes during an active job. Session metrics reset on the next job or relaunch. Transfer durations include successful retries. Read and warp times include GeoTIFF decoding. Assembly includes seam processing, JPEG compression and file writes. Overlapping memory waits are counted once, even if another lane continues downloading. RSS is the resident memory of the entire worker, sampled every 20 ms during conversion. Short peaks can be missed.

On a prepared Apple silicon build checkout, use a local 60 cm, four-band RGB + near-infrared NAIP GeoTIFF and the MLX build dependencies from `scripts/install-metal.sh`. Run each command from the repository root.

```sh
runtime/reader/bin/python3 -IB scripts/benchmark-naip.py /path/to/scene.tif --rounds 12
runtime/reader/bin/python3 -IB scripts/benchmark-naip.py /path/to/scene.tif --rounds 12 --backend cpu
runtime/reader/bin/python3 -IB scripts/benchmark-naip.py /path/to/scene.tif --rounds 12 --backend metal
```

The paired run alternates order after warm-up. Compare the separate runs for per-process peak RSS. Both load MLX. Output is JSON Lines with timings in milliseconds and per-band mean absolute, 99th percentile and maximum pixel differences before JPEG compression. The experimental path projects a sparse mesh on CPU, then resamples on Metal. It only tests interior tiles without gaps. Production uses GDAL on CPU for all tiles, including seams and no-data masks.

For a read-only sample of a running app, pass its localhost port to `runtime/reader/bin/python3 -IB scripts/naip-monitor.py PORT --seconds 360`. The output includes process categories, PIDs, resident memory and CPU snapshots. Keep this diagnostic output local. The source file lifetime includes queueing and processing. File growth samples can miss bytes between polls. macOS pressure reflects the entire system. Neither a high RSS nor the displayed wait text alone identifies the cause.


The app resumes incomplete jobs when reopened, which can contact both services. **Stop** persists across restarts. Choose **Restore unfinished area** and **Download** to continue. **Start over** moves existing photos and partial checkpoints fully inside the selected bounds to a hidden `.previous-…` folder under `Archives/NAIP` before downloading again. This also affects overlapping saved areas. Back up the entire folder, including `areas.json`. Photos and names can reveal sensitive locations.

### Nationwide 10 m imagery build

Full builds create the NASA overview first and run `scripts/sentinel.py` after app packaging. Smoke builds skip satellite downloads. The selected road map states do not limit nationwide imagery. The builder intersects 2024 Census state boundaries for all 50 states and DC with the ESA one-degree grid. The December 2026 inventory found 1,386 available cells and ten gaps in the northwestern Hawaiian Islands. This selection includes some neighboring land and ocean. Clouds, missing pixels and seasonal artifacts are possible.

Budget **650 GB of internet transfer** and provisionally **30–80 GB of USB storage** for the ESA layer. At the 6 MiB/s cap, transfer alone takes at least 29 hours. Allow multiple days including processing, retries and pauses. The script converts one source at a time with one processing thread, checks the four-level SQLite pyramid, publishes it under `Archives/Sentinel`, then removes the temporary GeoTIFF. Pan or toggle Satellite to pick up newly published cells. No app restart is required.

To resume a standard checkout build after interruption, run the following from the checkout with the build Python installed.

```sh
.build/python/bin/python3 -u -B scripts/sentinel.py .build/sentinel dist/Archives
```

For a separately installed USB copy use the same cache and archive paths on each run. For example, with a prepared build Python and a drive named Fieldbook, run

```sh
.build/python/bin/python3 -u -B scripts/sentinel.py /Volumes/Fieldbook/.FieldbookBuild/sentinel /Volumes/Fieldbook/Archives --reserve 240
```

Keep the drive mounted. The builder waits during elevated system load or memory pressure. It exits when available space drops below the reserve (80 GiB by default). Rerun after freeing space. Published cells are skipped. The cache contains the source inventory in `manifest.json`. After completion, `Archives/Sentinel/coverage.json` lists cells missing at source.

### Personal wiki and documents

Open **Personal → New page**. Give the page a name, write a note and save with **⌘S**. Use `# Heading` for a heading and `[[Page name]]` for a link. A dashed link creates a page when clicked. Renamed pages retain their previous names as aliases. **Linked from** shows incoming links. Archive a page to hide it from the active list and restore it from **Archived**. Pages are stored in the hidden `Personal Documents/.wiki` folder. Include this folder in backups.

In the editor, choose **Attach file** to reuse a document. **Import files** copies local files, and **From URL** downloads a direct public HTTPS file up to 2 GiB when connected. These actions in the editor attach the new files to the draft. Save the page to keep the links. Downloading contacts the provider. Streaming sites and login pages are unsupported. Unknown online formats are saved with a .bin suffix. Use **Show media** for common images, audio or video up to 32 MiB, or use Quick Look. Detaching a file leaves its copy on the drive. Moving or renaming a file in Finder breaks its attachment link.

In the desktop app, open **Personal → Import files** and select one or more records. Fieldbook copies them into `Personal Documents` alongside `Fieldbook.app` on the drive. If a name already exists, choose **Skip**, **Keep Both** or **Replace**. Replacement overwrites the drive copy. Use **Finder** to organize subfolders, rename or remove files. Reopen Personal to refresh after Finder changes.

Search checks filenames and subfolder names, then reads document text as needed. All search terms must match. Click an attachment name to open macOS Quick Look. Supported text formats include searchable PDFs, DOCX, RTF, UTF-8 text, Markdown, CSV, TSV, JSON, vCards and ICS calendars. Image-only scans, locked, oversized or unreadable documents remain searchable by name. Extraction skips inputs above 64 MiB and limits extracted text to 4 MiB. There is no OCR or persistent search index for this folder.

**Optional password protection.** Without protection, anyone with access to the drive can read Personal. Back up the folder, close files, and choose **Personal → Password protection**. Use a unique passphrase of at least 12 characters. Fieldbook creates an AES-256 encrypted APFS disk image named `Fieldbook Personal.sparsebundle` beside the app. It copies the entire folder, including hidden wiki pages and attachments, reopens the image and verifies file contents before removing the original folder. Keep the USB connected throughout setup. Links and special files can prevent migration. Normal deletion cannot guarantee erasure of earlier copies on flash storage.

**Locking and backups.** Keep the password separately. There is no recovery service. Personal stays mounted while unlocked, including when you switch tabs. Other apps on the Mac can then access it. Use **Lock Personal** before ejecting the USB. A normal quit also attempts to eject the image. If ejection fails, close files and try again. A crash may leave the volume mounted. Check Disk Utility before leaving the Mac. When locked, back up the entire sparse bundle. Exclude it from shared copies. This protection covers Personal only. Originals on the Mac, backups, Quick Look caches and other Fieldbook data are outside it.

**Optional offline summaries.** On a saved page, select **Summarize → Create summary** next to a searchable PDF, DOCX, RTF, Markdown or text attachment. For long PDFs, enter the first and last page numbers before generating the preview. Local Qwen 2.5 1.5B writes a paragraph from the extracted text. For longer documents it reads each section in order and combines the resulting drafts into a single paragraph. The final multi-section pass uses Qwen3 4B when installed and includes the opening and closing text. Multi-section overviews omit currency figures from condensed notes to reduce misattribution. This can take several minutes and may omit or misstate details. Review the draft against the source, choose **Add to page draft**, then save. The summary is a snapshot and does not update when a file changes. Very short documents, scans and locked PDFs may lack usable text. Extraction and timeout limits still apply. Choose a smaller PDF page range if needed. The feature is tuned for English. No attachment goes into the shared AI index or online.

## Build process and estimated completion times

**Plan for several days for a first nationwide build.** These are planning estimates from a partial M2 build. A clean nationwide run has yet to be timed end to end. The standard script runs map and library stages sequentially.

| Stage | Time to budget | Basis |
| --- | --- | --- |
| Download the national road extract | About 40 minutes | Observed for roughly 12 GB. State extracts and library downloads are additional. |
| Build state indexes, routing and terrain | Roughly 18–30 hours | Extrapolated from the first states. National routing and validation are the largest unknowns. |
| Download illustrated Wikipedia | About 3 hours at 100 Mbps | Ideal transfer time for 119 GiB. Allow extra time for mirrors and other collections. |
| Embed Wikipedia summaries | Roughly 15–20 hours with tuned M2 GPU settings | Extrapolated from archive scanning at batch size 16. The default CPU build can take days. |
| Nationwide Sentinel-2 imagery | Multiple days | About 650 GB transferred and converted incrementally after packaging. |
| Other indexes, clustering, tests and packaging | Allow additional hours | Depends on drive speed, memory pressure and collection sizes. |

### Build directly on the USB stick

With Git installed and internet access available, replace `/Volumes/Fieldbook` below with the mounted drive path. Keep the Mac awake and powered throughout the build.

```sh
git clone https://github.com/fsauer65/fieldbook.git
cd fieldbook
bash scripts/build-on-volume.sh "/Volumes/Fieldbook"
```

Edit `fieldbook.json` before the last command for regional coverage. For optional GPU indexing on a compatible Mac, prefix the last command with `FIELD_METAL=1`. This uses conservative defaults. See [guarded indexing](#guarded-indexing-and-optional-gpu-acceleration) before tuning.

Watch Terminal for progress. After success, open the drive in Finder, press **Command-Shift-G** and enter `/Volumes/Fieldbook/.FieldbookBuild/full/dist`. For a new stick, move **Fieldbook.app** and **Archives** together to the drive root. The script leaves an existing installation untouched. Test offline before replacing a working copy.

### Build in the checkout instead

Use macOS 15 or later in native arm64 mode. Use a local APFS volume with case-preserving filenames. The build uses standard macOS command-line tools including Bash, curl, ditto, rsync, codesign and shasum. Git is needed to clone the source. Python 3.12, Node 24, Electron, llama.cpp and the other build dependencies are installed inside the checkout. Internet access is required for preparation.

```sh
git clone https://github.com/fsauer65/fieldbook.git
cd fieldbook
bash build.sh
```

Before running the last command, optionally edit the **only configuration setting** in `fieldbook.json`. For example, to build the detailed maps for Oregon and Washington use

```json
{"detailedMaps":["OR","WA"]}
```

The default `{"detailedMaps":["US"]}` targets all 50 states and DC. Nationwide routing still needs end-to-end validation. The builder uses the full US extract to create one Valhalla graph for driving, walking and cycling. Interstates, US routes and local roads use the same graph. Road access, paths and names depend on OpenStreetMap coverage. There is no road connection through Canada in a US-only extract. For a regional build use unique two-letter state abbreviations or DC. The smoke build uses Rhode Island in place of the nationwide default.

With `["US"]`, the nationwide map builder starts some smaller maps early so they can be viewed while larger ones build. This scheduling preference applies only to maps. Census downloads and range indexing follow the standard state order by default. An explicit list like `["OR","WA"]` limits regional maps and routing to those states and puts their counties and address ranges first, in the listed order. The full address build still covers all 50 states and DC. Concurrent jobs can finish out of order.

The nationwide build schedules two ready tasks by default. The resume script accepts `--workers 1`, `2` or `3` to set the shared task limit. Each state extract feeds independent map and address jobs. Map data feeds the preview and metadata, and addresses feed aliases. Each state publishes after both branches and database checks succeed. The US routing graph uses its own extract and can run alongside state work. Once all states are ready, the national overview and terrain preparation can overlap routing. A failed job blocks its dependents. The pack publishes only after all jobs and route checks succeed. On macOS each new state processing job pauses its process group on memory pressure and waits for about 30 seconds of normal readings before continuing. Elevation tiles use regional bounds estimated from populated places, so remote edges can be incomplete. While the nationwide pack builds, Fieldbook checks for completed state maps on pan or zoom every few seconds and uses them for display. The regional routing graph and address indexes stay active until the nationwide pack passes validation, is published and Fieldbook restarts. The build checks database integrity, checks a cross-country drive with an intermediate stop and tests walking and cycling before publishing `Archives/Maps`. Restart Fieldbook after publication. For an existing stick and bootstrapped checkout use `bash scripts/resume-us-maps.sh /Volumes/Fieldbook` to build or resume the US pack. Keep the USB connected. The routing graph may exceed the memory available on a small Mac. A failed build leaves the previous maps usable.

**Map processing and temporary storage.** State map, address and overview builders read ahead while processing the current batch. Nationwide jobs default to two geometry or overview workers per state. Regional jobs can use up to six. The scheduler samples CPU activity and adjusts the number of batches in flight toward 80–90% system CPU use when load and memory permit. Serial SQLite writes, slow inputs and the memory safeguards can keep utilization lower. Set `FIELD_MAP_WORKERS=1` to disable multiprocessing.

When the destination is on another volume, the builder can stage these SQLite files and temporary sorts under `/private/tmp` on the Mac. It requires 64 GiB free beyond the scratch estimate, otherwise it builds on the destination. Set `FIELD_MAP_SCRATCH=0` to skip Mac staging. A staged copy is flushed, compared by SHA-256 and checked by SQLite before publication. Scratch files are removed on normal completion or a handled error. A forced shutdown may leave temporary files. Routing checkpoints and downloaded imagery stay on the build drive. A guarded routing build uses `roads.guarded` and does not reuse intermediate files from older unguarded runs.

**Satellite pipeline.** Sentinel starts with two downloads and one converter. Every 30 seconds of normal memory pressure and load below 5.5, it steps up to four downloads and two converters, then six and two. At 5.5 it scales back to two and one. At load 6 or elevated memory pressure it pauses new work and converters wait between rows. Active transfers can finish. The next available tile goes straight to a free converter, with eight source files at most in flight. Set `FIELDBOOK_SENTINEL_SCRATCH` to a dedicated local SSD directory to stage new source TIFFs while keeping published tiles on the USB. Existing USB transfers take priority. Use the same directory on restart to resume partial transfers. The converter removes each source after publication. A separate `--prefetch` helper is for an already running older sequential build only. It stages up to four upcoming inputs and does not replace active transfers.

**Updating a prepared USB.** From the prepared development checkout, use the following commands for a drive named Fieldbook. Keep the drive mounted. The search job uses the existing reader and model files. It validates each index and swaps it into place on APFS. The previous version stays in the staging folder. The second command waits for full nationwide routing, imagery and search, checks the app, addresses, routing, medications, data integrity and index lookups, and lists removable inputs. Add `--apply` to remove only the validated build's cached map extracts and NASA source images. Both commands can be rerun after interruption.

```sh
bash scripts/resume-search.sh /Volumes/Fieldbook/Archives /Volumes/Fieldbook/.FieldbookBuild/search-release
.build/python/bin/python3 -B scripts/finish-volume.py /Volumes/Fieldbook --wait
```

**Nationwide routing parallelism.** On macOS each stage selects a Valhalla `-j` setting from current CPU use, load and core count. The builder prefers four threads when resources allow. The initial ways pass uses 4, 3 or 1. [Valhalla's road parser](https://github.com/valhalla/valhalla/blob/3.9.3/src/mjolnir/pbfgraphparser.cc#L4854-L4905) gives both 1 and 2 a single Lua transform worker. With 3 it can use two and with 4 it can use three. The setting controls specific worker pools. Reader and decompression threads may also be active. Relations, nodes and edge preparation scale back to at most two threads when load reaches 4.5 or estimated CPU use reaches 45%. These passes use [parallel sorting](https://github.com/valhalla/valhalla/blob/3.9.3/valhalla/midgard/sequence.h#L302-L345) with chunks of up to 512 MiB each. Valhalla decides how much of each pass can run concurrently. Stages run in order because they modify shared files. The [Valhalla 3.9.3 build sequence](https://github.com/valhalla/valhalla/blob/3.9.3/src/mjolnir/util.cc#L670-L855) and [OSM parser](https://github.com/valhalla/valhalla/blob/3.9.3/src/mjolnir/pbfgraphparser.cc#L4976-L5110) show how these passes share intermediate data. After critical memory pressure, the retry uses at most half the previous setting, rounded down with a minimum of one. Checkpoint timings include waits and retries within the current run.

**Routing benchmark.** From the repository root on a bootstrapped Mac, run the following with the same build directory used during preparation. It generates a synthetic grid in temporary storage and compares stage times and output tile sizes. The fixture fits in memory and cannot predict nationwide USB throughput.

```sh
b=${BUILD_DIR:-.build}
PYTHONPATH="$b/nav:$b/modules" "$b/python/bin/python3" -B scripts/benchmark-routing.py
```

**Nationwide routing recovery.** On macOS, the routing builder pauses Valhalla in place when memory pressure rises. After 30 seconds of normal pressure and a one-minute load average of 6 or less it continues. Warning-level pressure pauses the same worker indefinitely, preserving its in-memory state. A new warning or excessive load resets the recovery timer. Critical pressure still releases the worker and restores the APFS snapshot taken before the active stage. After recovery that stage starts over. There is no retry limit for pressure. The builder checkpoints ways, relations and area ways, nodes, constructed edges and tiles separately. Before the first checkpoint (`.done-parseways`), a critical stop, reboot or disconnect can require parsing from the beginning. A retry log names the target checkpoint separately from completed stages. A memory-monitor timeout pauses work until healthy readings return. Low disk space, other failed resource checks or a Valhalla error stop the routing attempt. The existing maps remain active until validation and publication succeed.

Use `bash scripts/resume-us-maps.sh /Volumes/Fieldbook --wait` to queue a retry behind a running map build. It waits for the entire build lock, skips completed state indexes and exits if the nationwide pack was published in the meantime. Keep the drive mounted while the command runs.

**App and data layout.** Keep `Fieldbook.app` and `Archives` together. The build signs the app bundle, which includes the runtime, interface and licenses. `Archives/Data` holds the model weights, tokenizer files, magnetic coefficients, guides, indexed manuals and any regional map pack. `Archives/Maps` holds nationwide map data. Other archives, indexes, updates and zones are siblings under `Archives`. Back up the entire folder. The app signature does not verify external data. Use trusted data sources and preserve the checksums. New data can be installed without signing the app again.

**Storage and time.** The full build starts only if free space plus the size of `dist/Archives` totals at least 280 GiB and at least 10 GiB is free. Passing this check does not guarantee enough room to finish. Temporary files, downloads, the routing graph and the output can coexist during the build. The vector builder stops at an 8 GiB free-space reserve. The illustrated English Wikipedia archive alone is about 119 GiB. Generating summaries and vectors for millions of entries on a laptop can take days. Progress and errors appear in Terminal. Leave the Mac powered and awake. Run the same command in the same checkout to resume. Run a single build at a time. Use a clean checkout to change the map selection or switch between smoke and full builds.

After a full build succeeds, Fieldbook rechecks the app signature and any nationwide routing graph. It verifies output files, Sentinel coverage and Wikipedia index completion before removing cached NASA JPEGs and nationwide Geofabrik extracts. Rebuilding those maps from scratch requires downloading the inputs again. Set `FIELD_KEEP_BUILD_CACHE=1` before running the build to keep them. Smoke builds skip cleanup. From the completed build checkout, `.build/python/bin/python3 -B scripts/cleanup.py` previews eligible files. Active builder locks or incomplete outputs stop cleanup. Archives, personal documents, saved imagery, partial downloads, address caches and app backups are retained.

For a smaller end-to-end check, use **a separate checkout** and run `bash build.sh --smoke`. This uses the same application and models, two manual collections, the 100-article English Wikipedia sample and a 128-entry indexing cap per source. The nationwide default uses Rhode Island for this test. Explicit regional selections build completely. For a small regional test use `{"detailedMaps":["RI"]}`. The smoke build uses a 20 GiB preflight threshold instead of 280 GiB.

## US addresses and places

A full build includes a US-wide offline geocoder independent of the detailed-map selection. The smoke build uses the regional OpenStreetMap index alone. In Routes, enter a house number, street and ZIP or a city and state. Commas are optional. ZIP alone returns an approximate postal center. Spelled-out directions, common suffixes, ordinal street numbers and one-character spelling errors are supported. Review similar spellings, estimated locations and the selected pin before travel. Coordinates outside detailed routing coverage are still searchable.

The full build writes state databases under `Archives/US` and a `coverage.json` inventory. It streams the US DOT National Address Database text file from its compressed ZIP. Only numbered street addresses with usable coordinates and postal information are indexed. Address points can be on parcels or buildings rather than a public entrance. Census street ranges interpolate by distance along the street using side-specific number ranges and parity. An estimate does not establish that a house exists. Every state and DC use the same national sources. In `Archives/US/coverage.json`, each entry under `states` reports Census `ranges` and DOT `points`. A zero point count means that Census estimates may be the only national street address matches there. Search groups matching points within 100 m and flags more distant matches for review. Units, fractional or hyphenated house numbers and unmapped roads may be missing. Businesses include selected OpenStreetMap features and SNAP retailers. Listings do not establish availability or opening hours.

Run `bash scripts/nationwide.sh` after bootstrap for an address-only build. It downloads up to four county archives at a time, caches them, uses a pinned 7-Zip decoder and processes the databases in sequence. Rebuild in a clean cache and output directory for a new data release. Copy the finished US directory alongside Vectors, under Archives. A future DOT release may require updating the dataset file identifier, byte count and expected table schema together. See [NOTICE.md](NOTICE.md) for sources.

## Output

Copy **both** `dist/Fieldbook.app` and `dist/Archives/` to the same directory on an APFS drive. The archive directory contains large ZIM files and the Vectors directory. Keep the two together. Eject, reconnect and test each copy offline before relying on it. The application is ad hoc signed and has not been notarized. Launch on a new Mac is subject to macOS security checks. Do not disable Gatekeeper.

Launch Fieldbook.app directly. Start.command in the source checkout also opens the built app. No server installation, package manager or cloud account is needed on the destination. The desktop window uses an ephemeral loopback service. Saved places are stored unencrypted in the current Mac user's Library/Application Support/Fieldbook/locations.sqlite. Export trips to move them between machines.

## What the script does

1. Verifies the pinned runtime and model downloads. Build caches live in .build and runtime. Geofabrik extracts are current at first download. Dated Kiwix files may eventually be retired. This is a repeatable process, not a byte-identical snapshot of the internet.
2. Builds the Valhalla graph, SQLite spatial and address indexes, map overview and Terrarium elevation layers. Driving, walking, cycling and straight compass legs are available. These maps cannot establish current access, road conditions or safe cross-country travel.
3. Downloads the English Wikipedia Maxi and medicine archives, medical, water, knot, food and disaster manuals, DIY, gardening, radio, mechanics and outdoors Stack Exchange, plus iFixit. Large downloads use .part files and SHA-256 verification. The build excludes proprietary Prepper Disk material, Gutenberg and supplemental video collections. See NOTICE.md.
4. Extracts manual PDFs, applies macOS Vision OCR where needed, and creates FTS5 indexes. Some scans remain unreadable. The build records extraction gaps. Wikipedia stays compressed. For Wikipedia the builder embeds the title and the first usable paragraph, up to 520 characters. Redirects, metadata, short entries without a usable paragraph and non-HTML content are skipped. Other practical HTML archives use individual text blocks, subject to extraction limits. Media binaries are not embedded.
5. Writes BGE-small-en-v1.5 embeddings in resumable batches. Each collection gets int8 vectors, packed sign bits and integer source references. An atomic state.json records the model, source identity and committed cursor. Source IDs are checked against ZIM UUIDs or SQLite digests. If a source changes, move its old vector directory aside before rebuilding it. An interrupted PDF extraction is retried at collection granularity.
6. Runs tests and packages the application. The app includes the importers needed for Settings updates. Keep the repository for rebuilding the full collection. Rebuilding preserves the prior app in .build. Copy only completed outputs.

## Retrieval and testing

Search combines SQLite FTS5 and Kiwix full-text indexes with semantic retrieval. Small collections use cosine similarity. For larger ones, sign-bit distance selects up to 2,048 candidates per source before cosine reranking. Reciprocal rank fusion, exact phrase and whole-token matches, source preferences and duplicate suppression determine the displayed excerpts. The local Qwen model receives up to three excerpts. Product-label filtering can reduce that number. Keyword retrieval remains available without a matching vector index. Check citations and publication dates. AI answers and OCR can be wrong.

After a build, run from the repository root

```sh
export FIELD_ARCHIVES="$PWD/dist/Archives"
node=.build/node-v24.24.0-darwin-arm64/bin/node
"$node" --test tests/*.test.js
runtime/reader/bin/python3 -IB tests/vector_test.py
"$node" scripts/evaluate.js
dist/Fieldbook.app/Contents/MacOS/Electron --fieldbook-check
```

The evaluator times retrieval without generation and checks seven known references. These are tuning cases, not a representative accuracy benchmark. Results vary with archive contents. The optional developer browser scripts require Playwright and Chrome. The browser examples require matching map coverage. After a full build, run `node scripts/check-addresses.mjs dist/Fieldbook.app` to check local address searches across all 50 states and DC. The normal build has no browser-test dependency.

To verify the real hardware, test each drive independently without network access. Check that a cited PDF page opens, an article can be searched, a route fits the selected area, and the GPS receiver reports a fresh fix before positioning. The GPS simulation only exercises parsing. Keep independent maps and a physical compass.

## Offline neural reranker

The build downloads the pinned MiniLM-L-2-v2 MS MARCO cross-encoder, about 15 MiB including its tokenizer. After keyword and semantic retrieval, the app takes up to 16 deduplicated passages, scores each question and title/passage pair with the local model and blends the neural ranking with the original retrieval order. Evidence selection, duplicate filtering and named-product matches also affect which results appear. Up to eight passages are displayed. A high rank does not establish accuracy. Scoring uses batches of four and a 256-token limit per pair. The worker starts on demand, stays warm for 60 seconds after a call and runs without network access. A missing, busy, failed or timed-out worker leaves the original hybrid ordering intact. Search and Ask reuse a recent result for the same question. Nothing is trained or indexed at query time.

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

PDF extraction, vector indexing and the encoder benchmark share a per-user lock on macOS. A separate supervisor checks memory pressure, one-minute system load and worker RSS every half second. It refuses to start if macOS pressure is outside normal or load exceeds 6, and stops a worker above 640 MiB RSS. An active worker can tolerate a warning for less than three continuous seconds. Critical or unknown pressure, elevated load, excessive RSS and failed monitoring stop it on the next sample. During memory pressure or elevated load the vector supervisor waits indefinitely with the worker stopped and the lock held. It checks every five seconds and automatically resumes from the latest checkpoint after 30 consecutive healthy seconds, with no retry limit. RSS violations and unavailable monitoring stop the run. Restarting discards any uncommitted file tails. PDF processing and benchmarks require a manual retry. These checks reduce risk but cannot prevent a sudden system-wide stall. They do not cover map construction, downloads or unrelated apps.

Wikipedia indexing reads at most one extra batch ahead of encoding. Only the writer publishes checkpoints, after flushing the corresponding vector files. The CPU indexer uses two inference threads, batches of eight and checkpoints every 128 vectors or 10,000 entries. On a compatible Apple silicon Mac, use `FIELD_METAL=1 bash build.sh` for optional acceleration of Wikipedia and reference collections. It requires compatible binary MLX wheels (tested on macOS 26, M2). It uses the existing BGE weights with float16 Metal operations, by default up to two summaries per batch and a single summary above 128 tokens. CPU remains the default. Runtime acceleration ships MLX separately from the build-only ONNX tools. CPU and GPU vectors are close but not identical. The MLX allocator budget defaults to 256 MiB with an 8 MiB cache. This is a guideline plus a peak check after each batch, not a hard system memory cap.

After setup, run the following commands individually. The comparison has a 45-second timeout and writes only to temporary storage. The last command resumes real indexing, so use it only when ready. Avoid competing workloads.

```sh
bash scripts/install-metal.sh
runtime/reader/bin/python3 -IB scripts/bench-encoder.py dist/Archives/wikipedia_en_all*.zim --pipeline
runtime/reader/bin/python3 -IB scripts/vectors.py dist/Archives --only wikipedia_en_all --metal --gpu-mib 256
```

For this benchmark, the first 2,500 archive entries are processed in both orders by adding `--gpu-first` on a second run. This is a short performance and vector agreement check, not a test of sustained indexing, answer quality or end-to-end retrieval accuracy.

## Clustered retrieval and Metal inference

Clustering checkpoints every 65,536 assignments and resumes after memory pressure clears. The build creates a separate atomic `clusters` file after indexing collections of at least 100,000 vectors. Each record adds a 48-byte signature and a four-byte row number. The original vector files stay intact. Training uses deterministic spherical k-means on a sample, up to 4,096 centroids and bounded streaming partitions. Allow roughly 1 GB of additional working space for nine million rows. The reader probes at least 48 nearby clusters, shortlists by Hamming distance and rescores up to 2,048 original INT8 rows by cosine similarity. The reader falls back to the existing flat path when the file is absent, stale or truncated. Rebuild after appending data with `runtime/reader/bin/python3 -IB clustered.py dist/Archives` from the repository root. The app never trains clusters.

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

## Offline voice guidance on Mac

In Settings under GPS receiver, select the USB serial receiver and its baud rate, connect and wait for a valid position. In Routes, leave From blank to use the current fix or choose a starting point manually. Plan a driving, cycling or walking route. Test voice uses the Mac’s current system voice. Verify that it works with networking disabled before leaving. Choose Start guidance to follow the calculated route. Mute leaves the visual cue active. Repeat reads the current cue and Stop ends guidance. Route edits cancel guidance. Keep Fieldbook running and the Mac awake.

The local service checks position every half second. It projects fixes onto the route geometry and uses distance along the route for advance and near-turn prompts. It pauses when fixes are missing or five seconds old. Off-route detection is approximate, especially on parallel roads, switchbacks and crossings. It does not automatically recalculate. Stop safely and plan again from your current position if needed. Arrival refers to the mapped end of the route, which may be offset from the requested address. Compass legs and the GPS sentence simulator do not drive spoken turns.

## Settings and optional updates

Open Settings to download current USDA SNAP retailers or GeoNames US places and postal codes. Each button refreshes the selected dataset. Keep the drive connected until the update finishes. The app uses the bundled importer and macOS curl. A temporary directory on the drive holds the new download until integrity and coverage checks pass. The app then replaces that dataset in `Archives/Updates` and reloads search. The original US archive and checksums remain unchanged. Copy Updates along with the other archives to keep a backup current. Dates reflect when local files were written. Settings can also refresh WikiMed and DailyMed and rebuild their search data. Updating the base maps, OpenStreetMap businesses, street addresses, routing graph or general English Wikipedia archive requires the build tools.

Settings also contains the example route, GPS parser simulation and voice test. In Routes, set both endpoints and use **Add stop** repeatedly or select **Add stop → Choose on map** for up to eight intermediate stops. Reorder stops with Earlier and Later. Select Block road to request a point exclusion. For Block area, choose Rectangle and drag, Freehand and trace, or Polygon and click each corner followed by Finish. Inspect the red outline after simplification. Up to ten areas may have a combined perimeter of 10 km and 100 vertices including closing points. Fieldbook checks the returned route geometry against every area. Point exclusions are best effort. Compass legs do not support exclusions. Saved trips include blocked areas and ordered stops.

### Reusable danger zones

Draw a blocked area in Routes, choose **Save zone**, enter a unique name and save. The zone moves from the trip to **Danger zones** and starts enabled. Each checkbox persists on the drive. Locate, rename or delete a zone from the same panel. Changing exclusions clears directions and stops active guidance so you can plan again. The routing limits apply to active zones and unsaved areas together. Disabled zones stay in the library.

The unencrypted file `Archives/DangerZones.sqlite` travels with the drive. Quit Fieldbook before copying it to a backup. Exported trips contain only their own unsaved areas. Opening a trip applies that drive’s current enabled zones. Anyone with access to the drive can read saved names and coordinates.

### Optional startup on macOS

In Settings → Startup, turn on **Open Fieldbook when this USB connects**. This registers one drive per Mac login using a user LaunchAgent. The helper listens for mounted volumes and checks the external USB volume UUID and the enrolled app signature before requesting launch. Signature verification reads the app and can take several seconds. Fieldbook also opens at login if already connected. Quitting while connected leaves it closed until the next mount or login.

Keep Fieldbook.app at the volume root. After replacing or re-signing the app, turn the option back on to enroll the new signature. Enabling another stick replaces the previous enrollment. Turn the option off to unload the agent and remove the local helper, its attachment marker and the registration, located at `~/Library/LaunchAgents/org.fieldbook.usb-launch.plist` and `~/Library/Application Support/Fieldbook/Startup/mount.zsh`. macOS background item and removable volume access settings still apply.

### Staging build files on the USB drive

Run `bash scripts/build-on-volume.sh /Volumes/Fieldbook` to use a mounted APFS volume for the source staging area, temporary files, downloads, runtime and output. Add `--smoke` for an isolated small build. The results are in `.FieldbookBuild/full/dist` or `.FieldbookBuild/smoke/dist`. An installed application at the root of the volume is left alone. The original checkout and any machine-specific settings remain on the Mac. The full build can require hundreds of GiB. The build drive must stay connected. Keep a second verified copy before relying on a single drive.

### Medications & pharmacology

The full build includes WikiMed and downloads the US National Library of Medicine DailyMed human prescription and OTC bulk label release. These are product labels submitted to FDA. Inclusion does not imply FDA approval. The importer verifies each release file against the published checksum, preserves the original SPL XML compressed in SQLite and discards the ZIP after a successful import. The offline reader renders text and tables, without package images or figures. Download the original XML from the product reader. Review the product, labeler, strength, formulation, dates and full labeling. Offline copies cannot report live recalls. Always check current labeling before making medical decisions.

Search uses name and ingredient lookup with sparse TF-IDF cosine vectors for label profiles (names, forms and indication excerpts) and WikiMed article leads. These CPU-built files are separate from the general BGE embeddings. Library → Medications & pharmacology groups matching labels by ingredient. Expand Product labels to choose a specific formulation and manufacturer. Section shortcuts follow the available label text, including narratives stored in section titles. Missing sections do not establish safety. Ask AI favors a matching WikiMed overview for general questions. A specific label question may surface one matching product section. Verify the exact product. Fieldbook cannot check an entire medication list or determine personal dosing.

The MSF field guides panel opens the publisher’s Essential Drugs and Clinical Guidelines PDFs online in your browser. No guide is bundled or downloaded during the build. If you have a permitted local copy, import it into Personal Documents for offline keyword search. Personal files are excluded from AI answers.

Settings checks the complete DailyMed release manifest and replaces the database atomically after rebuilding and verifying search vectors. An unchanged release with an older index is upgraded locally. To upgrade an installed snapshot offline, run `runtime/reader/bin/python3 -IB scripts/dailymed.py /path/to/Archives --reindex-local` from a prepared checkout. Allow twice the installed database size in free space. A changed release requires roughly 50 GB of network transfer and at least 16 GiB of free space. Keep the drive connected. Failed refreshes leave the installed copy intact. Completed release parts are reused when retrying the same release. `runtime/reader/bin/python3 -IB scripts/dailymed.py /path/to/Archives` runs just that refresh after bootstrap.

### Section-based search

The build runs `scripts/sections.py` on the indexed PDF manuals. It reconstructs the flow of text across printed pages, identifies headings, and stores reading sections in `Archives/Sections`. Headings are inferred from text layout and capitalization. Legacy scans with flattened OCR are less reliable. The section index records page boundaries. Long sections have overlapping search windows to fit the embedding model. For a section match, the reader opens the reconstructed text. Use **Original PDF** to check the page layout. New builds embed the section windows. Older vectors are mapped to overlapping text in the new section index while the original files stay intact.

For multi-part questions Fieldbook embeds the original question and up to two focused queries. Search combines those ranks with full-text matches, prefers nearby concepts and tries to include evidence for different parts. It reranks at most 16 passages. Ask AI shows the first three matching passages before additional results. Open More search results for additional matches. Retrieval can still miss relevant sections or retrieve historical material. Check the section and the original source before relying on a summary.

### Compare Ask AI retrieval

Run `FIELD_ARCHIVES=/Volumes/Fieldbook/Archives node scripts/benchmark-library.js` from the prepared project root. The benchmark alternates the original hybrid search and hybrid search with Library title matches. Both use the same available reranker. It clears the app result cache between queries and reports elapsed milliseconds, source titles, and ranks for 12 fixed cases. Check the engine field for fallback runs. Title matches measure whether a chosen source surfaced, not the correctness of generated answers. The benchmark excludes generation time.
