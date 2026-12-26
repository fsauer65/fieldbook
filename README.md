# Fieldbook

## User guide

### Executive overview

Fieldbook puts a reference library, a private notebook and US maps on a USB drive. Open it on an **Apple silicon Mac** to look up a repair, read a manual, plan a trip or follow directions without internet access. The Mac runs the app and its AI models. A GPS receiver is optional for planning and required for live positioning and spoken turns.

| Where to go | What you can do |
| --- | --- |
| [Ask](#ask) | Search the installed collection for passages or get a short AI draft and check its sources. |
| [Library](#library) | Browse field guides, PDFs, Wikipedia, iFixit and Stack Exchange. Look up [medications](#medications) in WikiMed and DailyMed. |
| [Personal](#personal) | Link notes, import and search files, preview media, summarize attachments and protect the collection with a password. |
| [Routes](#routes) | Find addresses, plan drives, walks and bike rides, add stops, avoid hazards, save places and trips, and print directions. |
| [Map layers](#map-layers) | Inspect terrain and satellite imagery. Save detailed aerial photos for offline use and explore near infrared where available. |
| [Navigation](#navigation) | Follow a route with USB GPS and voice prompts, or use compass bearings from a known starting point. |
| [Sky](#sky) | Find stars, planets, the Sun and Moon for a place and time. Orient the chart, preview another hour or switch to red light. |
| [Settings](#settings) | Choose a theme and units, manage USB startup, test GPS and voice, and update selected datasets. |

[Get started](#get-started) · [Back up your drive](#backups-and-privacy) · [GPS cases](#gps-cases) · [Build guide](BUILD.md)

### Get started

Use an Apple silicon Mac running macOS 15 or later. Fieldbook runs from a prepared drive without a separate runtime, AI server or cloud account. The drive holds the app and data. Start the Mac normally. If you only have the source code, follow the [build guide](BUILD.md) to prepare a drive.

1. Connect the drive. Open **Fieldbook.app** in Finder and leave **Archives** beside it. The app is signed locally and has not been notarized. Test it on each Mac you plan to use. Leave macOS security checks enabled.
2. Turn Wi-Fi off. In **Library → General reference**, search for **Compass** and open the article. In **Ask**, try **What is a bowline knot?**
3. Open **Settings → Navigation tests → Load example**. Check that the map and directions appear. Try a route in the area you plan to visit, too.
4. If you have a receiver, [check your position and voice prompts](#live-gps-and-voice) before leaving. Keep a paper map and compass available.

**What needs a connection?** Reading, search, local AI, installed maps and GPS work offline. Updates, new aerial photos, URL imports and online field guides use the internet. An unfinished aerial download can reconnect at launch. Use **Stop** to keep it paused.

The screenshots below show a prepared drive. Your available books, map coverage and search results depend on its contents.

### Ask

Enter a question in **Ask**. Use **Search Library** when you want to compare passages yourself. Use **Ask AI** for a draft based on up to three passages. You can start reading the results while the model works.

![Ask AI answering a question about a bowline, with matching passages underneath](docs/screenshots/answer.png)

In this example, the first match is **Water bowline**. Open **Bowline knot** as well to check which knot the answer describes. The list shows related passages. It does not tie every statement to a source.

- Select a result title to read it in context. For scanned manuals, choose **Original PDF** to check the printed page against the extracted text.
- Expand **More search results** to see additional matches. If results drift off topic, try a short phrase or split the question into two searches.
- Check the edition and date. A local model can omit qualifications, invent details or stop mid-answer.

### Library

Choose a category to narrow your search, or use **Search the library** to search across collections. **All categories** returns to the shelf.

![Field library with seven categories including Outdoor skills and General reference](docs/screenshots/library.png)

For a known article, open **General reference** and type its title. Exact Wikipedia titles appear first. For browsing, try a topic such as **Astronomy** or **Geography**.

![The offline Compass article with navigation arrows, archive month and Contents menu](docs/screenshots/reader.png)

In the reader, use **Contents** to jump to a heading. Follow an underlined link, then use the arrows to retrace your steps. **Library** or **Return to Ask** brings back the results you started from. The source and archive month appear above the article. The screenshot shows [Compass on English Wikipedia](https://en.wikipedia.org/wiki/Compass).

Archived pages can include pictures and tables. External requests and page scripts are blocked, so some media and interactive features are unavailable. If a WikiMed link is missing, Fieldbook also checks the installed English Wikipedia.

#### Medications

Open **Library → Medications & pharmacology**. Search for an ingredient or product, such as **ibuprofen**. Choose **WikiMed** for an overview or expand **Product labels** to compare DailyMed entries. Select the exact labeler, strength and formulation, then use **Jump to section**.

![An ibuprofen search with a WikiMed overview and a collapsed list of product labels](docs/screenshots/medications.png)

Check the label date and full text. Inclusion in DailyMed does not establish FDA approval. The offline reader displays text and tables and offers the original XML. Images, figures and recent changes may be missing. Fieldbook cannot check current recalls, review a complete medication list or determine personal doses. Verify current labeling before making decisions.

**MSF field guides** opens the publisher’s PDFs online. For offline access, import a permitted copy into **Personal**.

### Personal

Use **Personal** for your own notes and files. They stay separate from the shared library and Ask results.

![Saturday hike page linking to a packing list with a text attachment and Summarize button](docs/screenshots/personal.png)

#### Make a linked notebook

1. Select **New page**, name it **Saturday hike**, and write a note. Start a heading with `# ` and type `[[Packing list]]` to link another page.
2. Press **⌘S**. Select a dashed link to create the missing page. **Linked from** shows which pages refer to the current one. Renaming a page keeps the old name as an alias.
3. Choose **Edit → Attach file** to reuse a document. **Import files** copies a file from the Mac. **From URL** downloads a direct public HTTPS file up to 2 GiB. Save the page to keep the attachment links.
4. Use **Archive** to hide an old page. Restore it from **Archived**. Detaching a file leaves its copy on the drive.

#### Find and summarize files

- **Import files** in the sidebar copies files into **Personal Documents** beside the app. For duplicate names, choose **Skip**, **Keep Both** or **Replace**. Replace overwrites the drive copy. Renaming or moving an attached file in Finder breaks its link.
- **Search** matches all your terms against names, folders and readable text. Searchable PDFs, DOCX, RTF, plain text, Markdown, CSV, TSV, JSON, vCards and calendars are supported. Scans without text, locked files and files over 64 MiB remain searchable by name. Text extraction stops at 4 MiB. Personal does not run optical character recognition on scans.
- Choose an attachment name for **Quick Look** or **Show media** for supported images, audio and video up to 32 MiB.
- On a saved page, choose **Summarize → Create summary** for a PDF, DOCX, RTF, Markdown or text attachment. Try a short page range for long PDFs. Compare the local draft with the original, especially names and figures. Choose **Add to page draft**, then save. A summary stays as written if the file changes. Long documents can take several minutes. The summarizer works best in English and may omit currency figures when combining sections.

See [Backups and privacy](#backups-and-privacy) before enabling password protection.

### Routes

#### Plan a trip by street address

Try this short drive if your maps cover the example area. Otherwise substitute two nearby addresses, including their ZIP codes.

1. Open **Routes** and choose **Drive**. Enter `300 W Aspen Ave 86001` in **From** and select the matching suggestion.
2. Enter `1 E Route 66 86001` in **To**. Choose the match and check the two numbered pins.
3. Select **Plan route**. Check the distance and time, then select a direction to zoom to that turn. If the route ends short of the destination, inspect the last stretch before setting out.

![Planned drive between 300 W Aspen Ave and 1 E Route 66 with both saved street addresses and numbered pins](docs/screenshots/address-route.png)

The screenshot uses saved street names to keep the fields short. To do the same, expand **Saved places**, enter a name such as `300 W Aspen Ave`, and choose **Save** beside the matching stop. Next time, use **From**, **To** or **Via** beside that name.

**If an address is missing**, try a street number and ZIP, a city and state, a nearby intersection or a landmark. A ZIP alone marks an approximate postal center. An estimated street location is calculated along a road. Even a recorded address point may be on a building rather than its entrance. Check warnings about similar spellings or conflicting locations.

An address may be searchable beyond your installed road network. Driving, cycling and walking need connected map coverage for the whole trip. Offline maps cannot confirm current access or closures.

#### Add stops, save and print

- **Walk** uses walking routes. For **Bike**, choose **Direct**, **Quiet** or **Shortest**. Quiet favors quieter roads and bike paths and can add distance.
- Set both endpoints, then choose **Add stop**. Search for a stop or select **Choose on map**. Add up to eight intermediate stops and reorder them with **Earlier** and **Later**.
- **Save trip** exports a JSON file. **Open trip** restores the stops and trip-specific exclusions. Saved danger zones come from the drive you are using.
- Choose **Print** or press **⌘P** in Routes. The printout includes the whole route, street maps at both ends and the directions. It uses offline roads independently of screen zoom and downloaded photos.

#### Avoid a blocked road or area

Expand **Danger zones**. For a single obstruction, choose **Block road** and mark it on the map. Check the proposed detour because point exclusions are best effort.

![Danger zones expanded beside the Aspen Avenue route with the satellite layer enabled](docs/screenshots/address-zones.png)

For a larger closure, choose a shape and **Block area**. Drag a **Rectangle**, trace **Freehand**, or click the corners of a **Polygon** and choose **Finish**. Check the red outline. To pan while drawing, right-drag, Shift-drag or hold Space and drag.

Select **Save zone** and give it a unique name to reuse it. Checked zones apply to every road route on this drive. You can locate, rename, disable or delete them. Changes stop guidance and clear directions, so choose **Plan route** again. Active zones and unsaved areas share a limit of ten areas, 10 km of perimeter and 100 vertices including closing points.

### Map layers

Drag to pan, scroll or pinch to zoom, and choose **Fit** to bring the trip back into view. Use **Hide controls** to expand the map. With the map focused, the arrow keys and **+** and **−** work too.

| Layer | How to read it |
| --- | --- |
| **Satellite** | Zoom from the NASA overview into available Sentinel-2 imagery. Read the layer label to see which source is visible. Gaps fall back to the overview. The NASA overview dates to 2004 and the Sentinel-2 composite to 2021. |
| **Elevation** | Zoom in to see terrain shading, approximate center height and the visible sampled range in meters. Missing coverage is transparent. |
| **NAIP** | Show aerial photos you saved on this drive. The save date can be much later than the capture date. A bulk download may include additional coverage outside your rectangle. |
| **Near infrared** | Where available, brighter areas reflect more near-infrared sunlight. This experimental layer cannot show heat or provide night vision. Turn it off to return to color. |

Use **Opacity** to fade the background while keeping roads, routes and zones visible. Map data © OpenStreetMap contributors, ODbL, via Geofabrik. See [imagery and map credits](NOTICE.md).

#### Save aerial imagery

While online, find the area in **Routes** and expand **Save high-resolution aerial imagery**. Coverage varies across the contiguous US.

![Aerial imagery controls above the route between the two street addresses](docs/screenshots/address-aerial.png)

1. Finish or cancel any zone drawing. Zoom in, choose **Select area** and drag a rectangle. Drawing stays local.
2. Check the tile count and storage estimate. Name the area and choose **Download**. The request sends the selected bounds to Microsoft Planetary Computer or USGS. Names stay local. Transfers may use tens of gigabytes and exceed the final saved size. Fieldbook reserves 10 GiB of free space.
3. Leave Fieldbook open. Blue cells are pending. For a stalled job, expand **Recent download errors** or **Bulk download performance**. When complete, select the saved name and enable **NAIP** to check it offline.

**Stop** keeps a download paused across launches. Choose **Restore unfinished area → Download** to resume. **Start over** moves existing photos and partial downloads within the selection aside, including coverage shared with other saved areas. Back up the imagery first.

### Navigation

#### Live GPS and voice

1. Connect a USB GPS receiver that sends NMEA RMC or GGA sentences. Open **Settings → GPS receiver**, select its serial port and baud rate (default **9600**) and choose **Connect**. This Mac remembers the port until you choose **Disconnect**.
2. Wait under open sky for a fresh fix. In **Routes**, look for the blue dot. Leave **From** blank to use a position no older than ten seconds. Select a destination and plan a driving, walking or cycling route.
3. In **Settings → Navigation tests**, choose **Test voice** with Wi-Fi off. **Simulate GPS** checks the message parser without changing your position or starting guidance.
4. In **Routes**, choose **Start guidance**. Keep the Mac awake and Fieldbook open. **Mute** keeps visual cues, **Repeat** repeats the current cue, and **Stop** ends guidance.

Prompts pause if the position is missing or five seconds old. Edits cancel guidance. Fieldbook does not automatically reroute. If you leave the route, stop safely and plan again from your current location.

#### Compass legs

Choose **Compass** for direct distances and bearings between known points. Enter a starting address and destination, clear trip exclusions and turn off saved zones. Check true and magnetic bearings. If you override declination, enter west as negative and apply the correction only once. Straight lines can cross obstacles. Compass legs have no spoken turns.

### Sky

Open **Sky** and search for an address such as `801 SW 10th Ave 97205`. Choose **Find** and select the matching street address. For your current position, choose **Use GPS** with a connected receiver.

![Sky address search showing 801 Southwest 10th Avenue in Portland](docs/screenshots/sky-find.png)

Choose **Polaris** under **Find an object** and select **Center object**. The chart below shows the Portland example at 06:00 UTC on December 21, 2026. Follow the dashed line down to the bearing scale. Polaris is close to true north, about 46° above the horizon in this example.

![Horizon chart centered on Polaris with a dashed line to north](docs/screenshots/sky-address.png)

- **Horizon** shows the direction to face at the bottom center. Drag, scroll or use the arrows to look around. Select a named star for its true bearing and altitude.
- **Overhead** puts the horizon at the rim and the point directly above you in the center. Orient north toward true north. East appears on the left.
- Switch between **Mac time** and **UTC**. Mac time follows the computer’s time zone even for a distant address. Editing the date or stepping an hour freezes the preview. **Now** resumes the live clock.
- Toggle constellation lines, names or **Red light**. Red light dims the whole Sky tab without changing the other tabs.

The chart includes 5,044 stars, five planets, the Sun and Moon. Check the clock and location. Terrain, weather and daylight may obscure objects. The chart helps you orient yourself from a known location. It cannot determine your position from a sighting.

### Settings

Choose **Appearance → Auto** to follow macOS, or select **Light** or **Dark**. Under **Navigation**, switch between miles and feet or kilometers and meters. The choice applies to maps, directions, voice and printouts on this Mac.

![GPS receiver settings and the four data updates available on a prepared drive](docs/screenshots/settings.png)

#### Update offline data

Connect to the internet and choose one dataset under **Data updates**. Keep the drive connected until the update finishes. Check the local date afterward.

| Setting | What changes |
| --- | --- |
| **Update retailers** | USDA SNAP store names and addresses. Listings cannot confirm availability or opening hours. |
| **Update places** | GeoNames towns, landmarks and ZIP locations. Street addresses and road maps stay unchanged. |
| **Check WikiMed** | Medical encyclopedia and search index. Allow 5 GiB free. |
| **Check DailyMed** | US prescription and over-the-counter labels. A changed release can transfer about 50 GB and requires at least 16 GiB free. |

The general English Wikipedia archive, base maps, routing, street addresses and other map businesses come with the prepared drive.

#### Open automatically on this Mac

Keep **Fieldbook.app** at the root of the USB drive. In **Settings → Startup**, turn on **Open Fieldbook when this USB connects**. The helper recognizes one drive and app signature per Mac login. It also opens the app at login if the drive is connected.

Quitting leaves it closed until the next connection or login. Enrolling another drive replaces the previous one. After replacing the app, enable startup again. Turning the switch off removes the helper. macOS permissions for background items and removable drives still apply.

### Backups and privacy

| What to preserve | Where it lives |
| --- | --- |
| App, reference data, updates and maps | Keep **Fieldbook.app** and the entire **Archives** folder together. |
| Saved imagery and zones | **Archives/NAIP** and **Archives/DangerZones.sqlite** can reveal locations. Keep the entire imagery folder, including partial downloads. |
| Notes and attachments | **Personal Documents** includes a hidden **.wiki** folder. Copy the whole folder. If protected, back up the locked **Fieldbook Personal.sparsebundle** instead. |
| Saved places | Stored unencrypted on this Mac. Export trips to move routes to another machine. |

**Protect Personal.** Back up the folder, close its files and choose **Personal → Password protection**. Use a unique passphrase of at least 12 characters and store it separately. There is no recovery service. Keep the drive connected while Fieldbook copies and verifies the files in an encrypted disk image. Links and special files can prevent the transfer. Earlier copies on flash storage may remain recoverable.

**Lock before ejecting.** Switching tabs leaves Personal mounted and readable by other apps. Choose **Lock Personal**, quit Fieldbook and eject the drive in Finder. If locking fails, close open files and retry. After a crash, check Disk Utility for a mounted image. Protection covers Personal only. Original files, backups, Quick Look caches, trips, imagery and zones are outside it.

Keep a separate backup and test it by itself with Wi-Fi off. Exclude personal records and saved locations from shared copies.

### GPS cases

The [Adafruit USB GPS receiver #4279](https://www.adafruit.com/product/4279) connects through a USB data cable. You need connections for both the drive and the receiver. The Duo stores a disconnected drive. Remove it from the compartment to use it.

Open the [two-plate GPS case project](hardware/Fieldbook-Cases.3mf) in Bambu Studio. Choose plate 1 for Duo with the revised USB slider or plate 2 for the round GPS case. Each uses eight M2 × 6 mm Phillips pan-head thread-forming screws for plastic, four for the receiver and four for the lid.

| [Plate 1 · Duo](hardware/GPS4279-Duo/README.md) | [Plate 2 · Round GPS](hardware/GPS4279/README.md) |
|:---:|:---:|
| [![Duo with the receiver connected and USB storage closed](hardware/GPS4279-Duo/DuoCable.png)](hardware/GPS4279-Duo/README.md) | [![Round case with the receiver connected](hardware/GPS4279/RoundCable.png)](hardware/GPS4279/README.md) |

---

## Build guide

[Build Fieldbook from source](BUILD.md) to prepare a drive or refresh an installation. The guide covers hardware and storage estimates, regional coverage, smoke tests, full builds, verification, recovery and performance tuning.

[Data sources and licenses](NOTICE.md) · [Project license](LICENSE)
