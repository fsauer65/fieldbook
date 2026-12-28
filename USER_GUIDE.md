# Fieldbook User Guide

[Get started](#get-started) · [Ask](#ask) · [Library](#library) · [World Factbook](#world-factbook) · [Project Gutenberg](#project-gutenberg) · [Personal](#personal) · [Routes](#routes) · [Find nearby](#find-a-place-nearby) · [Map layers](#map-layers) · [Navigation](#navigation) · [Sky](#sky) · [Switch Macs](#continue-on-another-mac) · [Settings](#settings) · [Backups and privacy](#backups-and-privacy)

## Get started

This portable preview targets Apple silicon Macs running macOS 15 or later, Intel Macs running macOS 13.5 or later, Windows 10/11 x64, and Windows 11 on Arm. Start Fieldbook.cmd selects the native Windows app automatically. On Arm, Python and Valhalla still run under x64 emulation. Use a separate exFAT drive for the preview.

**Linux preview** — From a terminal in the drive folder, run `sh "Start Fieldbook.sh"`. It chooses x64 or ARM64 automatically. The USB must allow execution. If the desktop sandbox or libraries are unavailable, the launcher can open the offline site in your browser. Personal requires the desktop app. On Ubuntu 24.04, see **Prepare Fieldbook → Ubuntu.txt** for optional one-time desktop installation. Repeat it when the kit changes. In browser mode, press Ctrl+C in that terminal before ejecting. Start manually each time on Linux.

**How much space do I need?** A fresh Fieldbook with the full U.S. maps, satellite coverage, library and offline AI takes about **276 GB** before you add your own files. A 512 GB drive can hold a finished copy. If you’re preparing the drive yourself, we recommend a fast **1 TB drive** for the extra space needed during setup.

1. Plug in the drive and open it in your file manager.
2. Open **Fieldbook.app** on either Mac architecture, **Start Fieldbook.cmd** on Windows, or **Start Fieldbook.sh** on Linux. The Windows preview is unsigned. Only use a trusted copy. Keep **Archives** and **Runtime** in place.
3. Open **Ask**, type “What is a bowline knot?” and click **Ask AI**. Click a title below the answer to read the original passage.

**Before you leave home**, turn off Wi-Fi and try the things you’ll need on your trip. Open a book in **Library** and [plan a route](#routes) near your destination. You can also try **Settings → Navigation tests → Load example**. Test each Mac you plan to use. If macOS blocks the app, leave its security checks on and ask whoever prepared the drive for help.

You can plan trips without GPS. To see your position on the map or hear spoken directions, connect a [USB GPS receiver](#live-gps-and-voice).

**When do I need the internet?** You can use what’s already on the drive offline. Connect to get updates, download aerial photos or save files from websites. Some guides open on the publisher’s website. Save what you need before leaving home.

**Before unplugging the drive**, save your notes, [lock any protected folder or item](#backups-and-privacy), and quit Fieldbook. In Finder, click the eject symbol beside the drive. Wait for its name to disappear.

Open **Help** in Fieldbook to read this walkthrough offline. Search for a topic such as “voice guidance” or “aerial imagery”, or open **Contents** to jump to a section.

## Ask

Type a question, a place or a few words, then choose what you want to do.

| Choose | What you’ll see |
| --- | --- |
| **Ask AI** | An answer based on up to three library passages, or help planning a route if you ask for directions. |
| **Search Library** | The matching passages so you can compare sources yourself. |
| **Find on map** | Nearby places that match your search, or a route if you enter directions. |

![Ask AI answering a question about a bowline, with matching passages underneath](docs/screenshots/answer.png)

### Dictate a question

In the desktop app, click the microphone beside the question box and allow microphone access when prompted. Speak, then click the microphone again to finish. Recording stops after 60 seconds. **Cancel** or **Escape** discards it. Switching tabs also cancels dictation.

Whisper transcribes speech offline and appends it to any text in the box. Check names and numbers before asking or searching. Fieldbook keeps the recording in memory during transcription. The resulting text follows the same session and history rules as a typed question.

### Field tools

Choose **Tools** to browse eight groups or type part of a tool name. Choose **All tools** to return. In Ask, try **Open stopwatch** or **Convert 17 gallons to liters**. Direct conversions run locally without AI. Unqualified gallons mean US gallons. Specify Imperial gallons when needed.

- **Navigation** converts coordinates and calculates initial true bearing, straight-line distance and pace. Separate latitude and longitude with a comma. **Use GPS** copies a live fix once.
- **Travel** estimates range, fuel needed, consumption and arrival time. **Use planned route** copies distance from Routes. Reapply after changing the route or units.
- **Outdoors** uses Sky calculations for sunrise, sunset and remaining daylight in your device time zone. Terrain and weather can change actual visibility. Elevation gain sums climbs between samples. Use your own elevations or a route with continuous terrain coverage.
- **Electrical** covers DC resistive loads, battery runtime and solar charging. Adjust the efficiency and peak sunlight assumptions for your equipment.
- **Construction** estimates area, volume, pitch and material quantities. Use matching units for measurements and coverage.
- **Communications** includes a US radio listening reference, NATO spelling and Morse. Choose Encode or Decode and press Play to hear the code at the selected words per minute. Use spaces between letters and / between words. Select **Repeat until stopped** for continuous playback. In Encode mode, insert live GPS coordinates or the center of the Routes map at the cursor. Check the preview first. The map center can be anywhere, including the default map view. Coordinates are a snapshot and stay fixed during repeats. In **Routes**, select **Morse** beside a pin to append its coordinates to the message and open the encoder.
- **Listen to Morse** switches to Decode and asks for microphone access. Leave **Receive speed** on **Auto** to estimate 5–30 WPM from the opening tones and gaps. Playback speed is independent. Fieldbook detects a single steady pitch around 300–1200 Hz. Early letters can change as timing settles. For short or ambiguous messages, select a receive speed after stopping to reinterpret the last capture before editing or listening again. Only tone durations and gaps are needed for this retry. It works offline without a speech model. Use a clear audio source and check the result, especially with irregular spacing, speech or competing tones. New listening sessions append to the decode field. Clear that field first for a fresh message. **Stop listening** or leave the tool to release the microphone. Fieldbook does not save the audio.
- **General** includes the unit converter, stopwatch and countdown timer. Timers run across tabs while Fieldbook stays open. The countdown shows an in-app alert.

### Translate offline

Choose **Tools → Translate**. Type, paste, dictate or use **Read photo**. Check the detected language and any recognized text, select a target, then click **Translate**. Choose the source manually for short phrases or when detection is uncertain. Each passage can contain up to 1,200 characters.

**Listen** uses an installed voice on this computer. **Reply** clears the text and reverses the languages for the next speaker. The swap button puts the translation back in the input. **Use in Ask** copies a short translation to the question box without submitting it. **Save to Personal** lets you choose a page for both versions.

Ask detects the language of longer questions automatically. For short questions choose **Settings → Ask language**. Library searches use an English translation when available. Ask AI translates the answer back and keeps the English version available. Original sources stay in their original language. Use **Translate** beside a result or **Translate selection** while reading a library passage.

Translation is approximate. Check technical terms, names and numbers against the source. Basic translation uses the existing Qwen model. The [optional TranslateGemma model](docs/translation.md) improves translation and adds about 2.49 GB.

### Ask about a photo

1. Choose the camera icon in Ask, drop a photo onto Ask or paste one. Use a JPEG, PNG or WebP up to 32 MB. Crop a close-up if the label is small.
2. Choose **Analyze** for automatic recognition. You can also type a question or choose **Identify**, **Read text** or **Troubleshoot**. Use **Cancel** to stop. Ask a follow-up while the photo is open.

   **Identify** asks the Detailed model for a likely name, visible clues and a detail to check next. If the larger model cannot run, Fieldbook can fall back to Fast.
3. Check any extracted text against the photo. Correct mistakes and choose **Use text** to fill the library search box. Shorten the terms if needed, then choose **Search Library**. When a matching illustrated article is available, compare the photos side by side. Open a title to check the source.

Recognition can invent details, including model numbers. Never use a photo identification to decide whether a plant is edible, an animal is safe to touch or equipment is safe to operate.

**Remove photo** clears the session. Fieldbook keeps photo questions and answers out of Ask history. Analysis uses temporary files on this computer. Opening articles still uses normal reading history. Choose **Save to Personal** to keep selected items in a new or existing page. The original photo may contain location metadata. To extract text from an existing image attachment, choose **Read text (OCR)** beside it in Personal.

For Ask, **Settings → Vision** lets you switch between Automatic, Fast and Detailed. If vision is missing, check that the drive has the matching app and model files. Text search remains available.

### Why did this result come first?

Fieldbook looks for both the words you typed and passages about the same idea. A matching title, an exact phrase or several important words close together can move a result higher. If you ask about two things, Fieldbook tries to find passages for both.

**A close match can still be the wrong answer.** In the example above, **Water bowline** appears first. If you want the standard knot, open **Bowline knot** and compare the instructions. The order tells you how well a passage seems to match your question. It doesn’t tell you how current or reliable the advice is.

- **Check an answer.** Click a title to read the surrounding text. For a scanned manual, choose **Open PDF** to check numbers, diagrams and the wording on the printed page.
- **Compare sources.** Expand **More search results**. The AI uses only a few short passages and can miss details or make mistakes.
- **Narrow the search.** Try “iPhone 13 battery replacement” instead of “replace phone battery.” If the answer covers only part of your question, ask each part separately.
- **If you see “Insufficient evidence,”** the passages didn’t give the AI enough to answer. Try **Search Library** or look in a specific category in **Library**.

### Ask for directions

On **Ask**, type where you want to go and click **Ask AI**. Try any of these examples with your own places.

- “How do I get from Scottsdale to Flagstaff?”
- “Drive from Phoenix to Denver via Albuquerque.”
- “Bike from Home to Work.”
- “Walking directions from Work to the nearest pharmacy.”
- “Find a gas station near me.”
- “Take me home.”

**Home** and **Work** are examples of [saved places](#add-stops-save-and-print). Use the names you chose when you bookmarked them. If you leave out the starting point, Fieldbook can use a live GPS fix. For directions without GPS, choose a saved starting point or type an address when prompted.

If several places match, pick the one you mean. Nearby distances are measured in a straight line. Once you select a destination, **Routes** calculates the distance along the route.

For a more complex trip, try “I’m heading to Denver from Home and want to stop at Work first.” If the offline AI suggests stops, check their order and click **Plan route**. You can always [enter the trip yourself](#plan-a-trip-by-street-address) in **Routes**.

## Library

**Mark up a manual.** Choose **Open PDF & annotate** or click a contents entry. Add a note, highlight text or draw. Click outside a text box to finish editing. Wait for **Saved on drive** before closing the window or ejecting the drive. Reopen the same manual on another computer to see your notes. **View unmarked original** opens the untouched source. Changes in that separate viewer are not saved automatically.

Anyone with the USB can read annotated copies in **Archives → PDF Annotations**. Each copy uses space for the whole PDF. If an update replaces a manual with a different edition, your old annotated PDF stays in that folder. Marks do not move to different pages automatically.

For the **US Army Survival Manual**, open **Outdoor skills** and select **Survival**, or search for **ATP 3-50.21**. Choose **Open PDF & annotate** for the full 2018 edition with diagrams. The same PDF is in **Phone Library → Outdoor skills**. Check current medical and safety guidance before relying on older advice.

Under **Health & first aid**, choose **Health topics**, **Medical tests** or **Genetics**, or search for a condition. The summaries come from MedlinePlus. For emergency supplies, search **Food & water** for “rotating pantry”, “three-month pantry” or “emergency water supply”. Choose **Recipes** to browse meal ideas. The **Phone Library** folder on the drive includes printable quick guides and original PDFs.

Six historical books come saved for offline reading. Look in **Outdoor skills** for knots and camping, **Shelter & repairs** for workshop skills and shelters, or **Food & water** for gardening. Choose **Open original HTML edition** for the book with its available illustrations. These historical books can appear in search results. Fieldbook excludes their passages when drafting AI answers. Use current guidance for health and safety.

Search **Food & water** for ceramic water filters, **Shelter & repairs** for solar panels or **Emergency planning** for backup power. Choose a suggested topic to start a search. The library also includes federal guides to home canning, emergency preparedness, drinking water, disaster health and rope work. The 1942 shop manual is a historical reference.

For illustrated repair instructions, open **Settings → Data updates** and choose **Download iFixit** while online. Keep Fieldbook open and the drive connected while it prepares search. If interrupted, return here to resume. **Downloaded** means the guides are already on this drive. Reopen Fieldbook after installation, then search **Shelter & repairs**.

Choose a category to browse or search within it. Click **All categories** to go back. Use **Search the library** to look across collections.

![Field library with seven categories including Outdoor skills and General reference](docs/screenshots/library.png)

To find a Wikipedia article, open **General reference** and type its title. Try **Compass**. If the exact title is available, it appears first.

![The offline Compass article with navigation arrows, archive month and Contents menu](docs/screenshots/reader.png)

- Choose **Contents** to jump to a section. Click an underlined word to follow a link.
- Use the back and forward arrows to revisit articles. Click **Library** or **Return to Ask** to get back to your results.
- Check the source and date above the article. Some pictures, links and videos may be missing from the offline copy.

### World Factbook

Open **Library → World Factbook** to explore countries and territories offline. Search by name, region or capital, or click a country on the map. Choosing **Italy** from the list zooms the map to Italy and opens its profile below. The list also works for small islands that are hard to spot on the map.

Pinch to zoom in or out. When zoomed in, swipe with two fingers or drag to move around. Choose **Fit** to see the whole world again.

![World Factbook zoomed in on Italy, highlighted in blue, with zoom and Fit controls](docs/screenshots/world-map.png)

Choose **Compare** and select two countries. For example, pick **United States** and **Canada**, then choose **Life expectancy at birth** above the chart to see how it changed over time. Open **Compare profile sections** to read about the same topic side by side.

![United States and Canada compared side by side, with a chart of life expectancy from 2005 to 2024](docs/screenshots/world-compare.png)

Choose **Rankings** to see how countries and territories compare on one measure. Check the year beside each figure. A dash means the data is missing.

Try asking “What natural hazards affect Costa Rica?”, “Compare Canada and the United States” or “Which countries have the largest freshwater resources?” Add “World Factbook” to search the country profiles by topic.

Use **Settings → Data updates → Update Factbook** when online. The saved profiles are background information. They don't provide live weather or emergency alerts.

### Project Gutenberg

Choose **Library → Project Gutenberg** to browse the offline catalog or search by title or author. You can also ask “Do you have Pride and Prejudice?” or “Show me books by Jane Austen.”

Choose **Browse by topic** to see categories and book counts. Pick a category to browse it or narrow it by title or author.

Try “Find books about sailing across the Pacific” in Ask, or type a topic in Project Gutenberg and choose **Search by topic**. Choose **Show summary** or **Show contents** to check a match before downloading. Many descriptions are automatically generated and can be inaccurate.

While online, choose **HTML with images** or **Plain text**, then select the download arrow. Fieldbook sends its book number to Project Gutenberg or its fallback mirror and saves the selected format on your drive. Only formats listed for that edition or already saved appear. Some downloads may be temporarily unavailable. Select **Saved → Read offline** to open a downloaded book. HTML preserves formatting and bundled illustrations where available. Use the trash icon to remove just the selected copy.

### Medications

Open **Library → Medications & pharmacology**. Search for a medicine by name or active ingredient, such as **ibuprofen**.

- Choose **WikiMed** for a general explanation.
- Expand **Product labels** for DailyMed instructions and warnings. Match the company, strength and type of medicine to your package. For example, tablets and liquid may have different instructions. Use **Jump to section** to find the part you need.

![An ibuprofen search with a WikiMed overview and a collapsed list of product labels](docs/screenshots/medications.png)

Read the full label and check the date. A DailyMed listing alone doesn’t mean the FDA has approved the product. Photos and recent changes may be missing. Fieldbook can’t check current recalls, review all your medicines together or tell you what dose to take.

Click **MSF field guides** to open the publisher’s website. To read a guide offline, save a copy you have permission to keep and import it into **Personal**.

## Personal

Keep notes and files together on your drive. For example, you can make a page for a hike, link it to a packing list and attach a trail guide. Use **Search** to find pages and files in the selected folder. They stay out of **Ask** and **Library**.

![Saturday hike page linking to a packing list with a text attachment and Summarize button](docs/screenshots/personal.png)

### Format a note

Choose **New page** or **Edit**. The **WYSIWYG** tab lets you select text and format it with the toolbar. Use **¶** for a regular paragraph, **H1–H3** for headings, and the list, quotation, bold, italic and code buttons for other styles. Use **Source** to edit Markdown directly. Both tabs work on the same draft. **Markdown help** shows examples inside the editor.

Drop an image file onto the spot where it belongs in **WYSIWYG** or **Source**. To paste an image or screenshot, put the cursor in the note and press **Command–V** or **Ctrl–V**. Fieldbook copies each image into the current Personal folder and embeds it in your draft. Save the page to keep the placement. As with other imports, canceling the draft leaves the copied files in **Files**. JPEG, PNG, GIF, WebP and AVIF images up to 32 MB each are supported.

For a file already in Personal, use **Attach file**, place the cursor in the text and choose **Embed** next to the image. You can place the same image more than once. In Source the reference looks like `![Trail](attachment:trail.jpg)`. The text inside the brackets describes the image. Use Embed to handle spaces and special characters in a filename.

Save the page and click an embedded image to use the zoom viewer. To remove one placement, select it in WYSIWYG and press Delete, or remove its Markdown in Source. The file stays attached. Removing the attachment itself makes all of its placements unavailable until you reattach the file. Remote images and HTML are disabled.

### Make a linked notebook

1. Click **New page**, name it **Saturday hike** and write a note. Press **Command–S** or **Ctrl–S** to save.
2. Type `[[Packing list]]` in the note and save again. If the link has a dashed underline, click it to create that page.
3. Open **Packing list**. Under **Linked from**, click **Saturday hike** to return to the first note. Links still work if you rename a page.

Choose **Link page** while editing to link across folders. Choose the destination folder and unlock it if prompted. For private destinations, enter a neutral label such as `Private record` before clicking the page. Anyone reading this note can see the label. Opening a locked destination asks for its password.

Use **＋ Folder** to organize notes. Drag a page from the sidebar onto another folder or choose **Move** on the page. Links follow the page in both directions. The text you already wrote in other notes stays visible, even if you protect the destination later. **Linked from** shows backlinks in the current folder.

Attached files move with a page. If a file belongs to several pages, detach it from the other pages first. Fieldbook stops the move if a name is already in use at the destination.

### Read text from an image attachment

Choose **Attach file** in the editor. Beside an attached image, choose **Read text (OCR)**. You can also do this on a saved page. Compare the transcription with the original, correct any mistakes and choose **Add to page draft**. The text is appended to the page. Choose **Save page** to keep the changes. The original stays attached. Recognition runs offline.

For identification or questions about a photo, use the camera icon in Ask. Choose **Save to Personal** to keep the result.

Choose **Archive** to hide a page. Open **Archived** to restore it.

### Add a file to a page

Photos saved from Ask keep their original filenames. Fieldbook uses Photo.jpg or the corresponding file type for unnamed images and adds a number to avoid duplicates.

Choose **Rename** beside an attachment or open it in **Files** and choose **Rename**. Edit the name and keep the file extension. Renaming takes effect immediately on every page sharing the file, including embedded images and your current draft. Canceling page edits does not undo a filename change.

Click an image attachment to enlarge it. Pinch or use the wheel to zoom around a detail and drag to pan. Double-click or double-tap to zoom in or return to fit. The **−**, **+**, **Fit** controls and the arrow keys also work.

Click a PDF attachment to open it in the same viewer as Library PDFs. You can zoom, search, highlight and draw. Annotations save with the attachment in Personal and share its password protection. Switching folders or locking closes the viewer. **Export unencrypted copy** under **Files** exports the original. For text attachments, drag the lower-right corner to resize the preview.

- Click **Import files** to copy files from your computer. If a name is already in use, **Keep Both** preserves both copies. **Replace** overwrites the copy on the drive.
- To save a file from a website, click **From URL** and paste a public HTTPS link. While editing a note, press Enter or choose **Download and attach**. The dialog shows progress until the download finishes. Choose **Save page** to keep the attachment on the page. Files can be up to about 2 GB. For HTML pages up to 8 MB, Fieldbook saves readable text and the source URL. Interactive content, images and formatting may be missing.
- **Already on the drive?** Open the page, click **Edit → Attach file** and choose the file. Save the page to keep the link.

Removing an attachment from a page leaves the file on the drive.

### Find and summarize files

Search by filename or by words inside a document. Try fewer words if you get no results. For scans, locked documents and very large files, try the filename first. Fieldbook may only search the beginning of a long document.

Click an attachment’s name to preview it. **Show media** lets you view pictures or play supported audio and video on the page.

1. To summarize a document, save the page and click **Summarize → Create summary** beside the attachment. For a long PDF, try a few pages at a time.
2. Read the preview. It can take several minutes. Check names, amounts and dates against the original.
3. Choose **Add to page draft**, then save the page. If you replace the file later, create a new summary.

Summaries work best with English text. If you can’t select words in a scanned PDF, Fieldbook may be unable to summarize it.

[Protect your notes and attachments with a password](#backups-and-privacy).

## Routes

### Coordinates and map pins

Paste a coordinate pair into **From**, **To** or **Add a stop** and press Return. The same formats work in **Tools → Coordinate converter**.

- Decimal degrees such as `33.5, -112.083333`, degrees and decimal minutes such as `33° 30′ N, 112° 5′ W`, or degrees, minutes and seconds such as `33° 30′ 0″ N, 112° 5′ 0″ W`.
- UTM such as `12 N 399371.82 3707244.33`. Use zone, hemisphere (N or S), easting and northing in meters. The S in a UTM hemisphere means south, while the S in the following grid examples is a latitude band.
- MGRS such as `12SUC9937107244` or USNG such as `12S UC 99371 07244`. Include the zone, band and square letters. Equal-length easting and northing groups specify the grid square. Fieldbook uses its center. A shorter reference covers a larger area.

The converter uses WGS 84. Grid conversions cover 80°S to 84°N. Outside that range use angular coordinates. Verify the map datum and precision before sharing a location.

Choose **Use map pin** to select a route point, **Use map center** for the center of the view, or **Use GPS** for a fresh fix. Copy any format separately. **Show on map** places a removable C marker without changing the route. **Route to** sets the destination and uses the current start or live GPS if available. **Save location** opens Saved places. **Send to Morse** appends the coordinates to the encoder draft.

### Outdoor maps

The nearest NOAA transmitter appears beside **Opacity**. Fieldbook uses a live GPS fix when available and otherwise measures from the map center. The closest transmitter may not have the clearest signal.

In **Routes**, turn **Public land** or **Wildlife** on in the Layers bar. Open or close **Map legend** to check the colors. Hover over a shaded area or marker for details. Turn on **Wildlife** to see **Wildlife options**, where you can choose a species or activity. Turn it off to hide the panel. Public land works independently.

When driving, select **Avoid 4WD roads** to skip roads marked 4WD in the directions. This also discourages unpaved roads and tracks. Some rough roads have no warning in the offline data. If Fieldbook cannot find another route, try a different access point.

- **Wildlife** — Choose a species such as mule deer. **US overview** zooms out. Pink shows the historical USGS range in the lower 48 from the 2001 edition, with seasons combined. Switch to **Observations** for more recent records.
- **Hunting** and **Fishing** — Search for **Kofa** or a state abbreviation such as **AZ**. Choose a result to center the map. Purple dots represent whole refuges, so the entrance or boat ramp may be miles away. For a state list, search **Arizona** in **Library → Outdoor skills**.
- **Fishing** and **Foraging** — Choose a fish or plant to see amber squares. Each square spans half a degree and contains at least one sampled observation. Blank areas can also contain the species. Use the scientific name to look it up in Wikipedia. Never use a map or AI response to decide whether something is safe to eat.
- **Weather radio** — Search by county or transmitter. Tune a separate NOAA weather radio to the listed frequency. Reception and outages are unknown offline. The state lists are also under **Library → Emergency planning**.

To see where a species’ range ends, select **USGS range**, choose **US overview** and turn on **Satellite**. The pink boundary below shows the historical range of mule deer. It can help you choose a region to explore. It cannot tell you whether animals are there today.

![Wildlife options and the pink mule deer range boundary across the western United States over satellite imagery](docs/screenshots/wildlife.png)

#### Find public land in a wildlife range

Try “Nearby place to hunt white tail deer” on the Ask page. Choose **Ask AI** to read a summary and reference passages, or **Find on map** to explore nearby areas. You can also enter the question in **Routes → Find nearby**. Fieldbook checks for land reported open that overlaps the historical white-tailed deer range. It searches within about 50 miles (80 km) of your GPS position, route start or map center. Select a result to find the closest reachable road crossing from your starting point. Fieldbook sets **To** to that estimated crossing and plans the route. Distances are measured in a straight line to the mapped overlap. Check current access and hunting rules separately.

#### Get directions to public land

Turn on **Public land** and zoom in until the boundaries appear. Open **Map legend** to see who manages the land. Green marks federal land, blue marks state land and purple marks local or territorial land.

Hold the pointer over a parcel. The cyan shading and dashed outline show which area you selected. The pop-up lists its name, owner and reported access. In this example, Kofa National Wildlife Refuge is marked **Restricted**.

![Kofa National Wildlife Refuge highlighted in cyan with a dashed boundary, a restricted access notice and two directions options](docs/screenshots/public-land.png)

- **Closest entry** uses your starting point or GPS location. Fieldbook checks nearby road crossings in order of straight-line distance from your start and tries to route to one. Moving the pointer within the same parcel won’t change the search.
- **At hover point** uses the spot under your pointer. If it’s off-road, the route may end up to 1.9 miles (3 km) away. Choose **Show gap** to see the distance left to the pin.

A mapped crossing may have a locked gate or no legal entrance. Boundaries are approximate, cover records of at least 1,000 acres and may omit private parcels. Check access, permits, closures and local rules with the managing agency before you go.

Use **Settings → Data updates → Update outdoors** online to refresh maps, station and refuge directories, and their search index. Keep the drive connected. After success, quit and reopen Fieldbook. A refresh gets the configured sources again. Historical maps retain their original dates, and the short Fieldbook checklists change with app releases.

### Find a place nearby

**Try finding camping supplies before you leave town.** You can do this without GPS or an internet connection.

1. Open **Routes** and select your starting address in **From**.
2. Expand **Find nearby**, type “camping supplies” and choose **Route start**. Click **Find**.
3. Match the letters in the list to the pins on the map. Choose a store to set it as **To**. Check the street address and pin, then click **Plan route**.

![Find nearby results for camping supplies around downtown Phoenix, with store addresses and matching lettered pins on the map](docs/screenshots/find-nearby.png)

To search around your current GPS position, choose **GPS or route start**. To look ahead, zoom in on the next town, choose **Map center** and click **Find** again. You can also start on **Ask** by typing “nearest place to buy camping supplies” and clicking **Find on map**.

Distances are straight lines within about 25 miles (40 km). The trip by road may be longer. “Near” means the street is a landmark, not a confirmed address. Open **Place details** in the stop list for available hours, contact information, services and accessibility. Offline listings can be incomplete or outdated. They can’t confirm current hours, stock or emergency services.


### Plan a trip by street address

1. Open **Routes** and choose **Drive**, **Walk** or **Bike**. If you can’t see the address boxes, use the button beside **Plan a route** to show the left panel and scroll to the top.
2. Start typing the house number and street in **From**. Add a city and state or ZIP code to narrow the suggestions. Choose a match. Repeat in **To**. For a short drive in Flagstaff, Arizona, try **300 W Aspen Ave 86001** and **1 E Route 66 86001**.
3. Check both numbered pins. Click **Plan route** to see the distance, estimated time and directions. Click any direction to zoom in on that turn.

![Planned drive between 300 W Aspen Ave and 1 E Route 66 with both saved street addresses and numbered pins](docs/screenshots/address-route.png)

**Can’t find an address?** Try a street number and ZIP code, a landmark or two streets that cross. A ZIP code alone shows roughly the center of the area. Check that the pin is near the entrance you want. If the route stops short, look closely at the last stretch.

Fieldbook may find an address even when the drive lacks roads for part of the trip. Offline maps can’t tell you about current closures. Check access before leaving and carry a paper map and compass.

### Add stops, save and print

- For a bike ride, choose **Direct**, **Quiet** or **Shortest**. **Quiet** favors quieter roads and bike paths, which may add distance.
- To add a stop, fill in **From** and **To**, then click **Add stop**. Search or click **Choose on map**. Add up to eight stops. Use **Earlier** and **Later** to change their order.
- Drag the three-line handle on the right of a location. The blue line shows where it will go. Drag **From** below **To** to swap a two-stop route, or move any intermediate stop. Fieldbook recalculates a planned route automatically.
- Click the bookmark beside any location, just left of its drag handle. Check the location and coordinates in the dialog, enter a name and click **Save place**. Under **Saved places**, choose **From**, **To** or **Via** to reuse it on any compatible computer with this drive.
- Choose **Save trip**, give it a name, then choose **Open trip** on any compatible computer to load its stops and blocked areas. **Import JSON** opens older trip files. **Export JSON** makes a separate copy. Saved danger zones depend on which drive you’re using.
- Choose **Print** or press **Command–P**. You’ll get an overview, close-up street maps at both ends and step-by-step directions.
- To start another trip, scroll to the top of the left panel and click **Clear**.

### Avoid a blocked road or area

Open **Danger zones**. Choose **Block road** and click the obstruction on the map. Check that the suggested route goes around it.

![Danger zones expanded beside the Aspen Avenue route with the satellite layer enabled](docs/screenshots/address-zones.png)

For a larger area, choose a shape and click **Block area**. Drag a **Rectangle**, draw **Freehand**, or choose **Polygon**, click each corner and select **Finish**. To move the map while drawing, hold the space bar and drag.

Check the red outline. Click **Save zone** and give it a name. A checked zone applies to future driving, walking and biking routes on this drive. Uncheck it to allow travel through the area again. Changes stop guidance and clear directions, so click **Plan route** again.

If Fieldbook won’t accept a shape, try a smaller area or fewer corners. You can use up to ten areas at once, including ones you haven’t saved.

## Map layers

In **Routes**, drag the map to move around. Scroll or pinch to zoom. Click **Fit** to bring the trip back into view. Choose **Hide controls** for a larger map.

Use **Layers** to choose what appears behind the roads. Move **Opacity** to fade the background if the roads are hard to see.

| Layer | What it shows |
| --- | --- |
| **Satellite** | A broad view from 2004 and more detailed pictures from 2021 where available. Check the label to see which view you’re looking at. |
| **Elevation** | Shading to show hills and valleys. Zoom in to see the approximate height at the center of the map. |
| **NAIP** | Detailed aerial photos you’ve saved on this drive. The date you saved a photo can be years after it was taken. |
| **Near infrared** | Brighter areas reflect more light that’s invisible to the eye. This view can’t show heat or provide night vision. Turn it off to return to color. |

Map data © OpenStreetMap contributors, ODbL, via Geofabrik. See [map and photo credits](NOTICE.md).

### Save aerial imagery

While online, find the area in **Routes** and expand **Save high-resolution aerial imagery**. Photos are available for parts of the lower 48 states.

![Aerial imagery controls above the route between the two street addresses](docs/screenshots/address-aerial.png)

1. Finish or cancel any danger zone you’re drawing. Choose **Select area** and drag a rectangle.
2. Check the estimated space. If it’s too much, select a smaller area. Name the area and click **Download**. The photo provider receives the location you selected. The name stays on your drive.
3. Leave Fieldbook open. Blue squares show what’s still waiting. Photos appear as they’re saved. A large area can take hours and use tens of gigabytes.
4. Once it finishes, turn off Wi-Fi, click the saved name and turn on **NAIP** to check your photos.

An unfinished download can resume when you reopen Fieldbook. **Stop** keeps it paused. Choose **Restore unfinished area → Download** to continue. If progress stops, open **Recent download errors**.

**Back up your photos before choosing Start over.** It sets aside photos and unfinished downloads in the selected area, including photos shared with other saved areas.

## Navigation

### Live GPS and voice

Use a compatible USB GPS receiver such as the [Adafruit #4279](https://www.adafruit.com/product/4279). You’ll need room to plug in both the drive and the receiver. Use a cable that carries data as well as power.

1. Plug in the receiver. In **Settings → GPS receiver**, choose it from **USB serial port**. If you’re unsure which entry to pick, look for the one that appears when you plug in the receiver.
2. **Baud rate** is the receiver’s connection speed. Leave it at **9600** unless your receiver’s instructions say otherwise. Click **Connect**. Fieldbook remembers the port and speed on the drive until you click **Disconnect**. If the port has a different name on another computer, select it again.
3. Wait outside with a clear view of the sky. Look for a blue dot in **Routes**. Leave **From** blank to start at your current position. Choose a destination and click **Plan route**.
4. Before leaving, try **Settings → Navigation tests → Test voice** with Wi-Fi off. Check your computer’s volume if you hear nothing.
5. Return to **Routes** and click **Start guidance**. The map shows estimated arrival in your device time zone, time remaining and distance to the end of the mapped route. These update with GPS progress, including when muted. Estimates use planned travel times without live traffic or scheduled breaks. They disappear when the fix goes stale or you leave the route. During driving guidance, a speed limit sign appears at the lower right when the current route segment has a mapped limit. It follows your distance units. Limits may be missing or outdated and may omit temporary or conditional restrictions. Follow roadside signs. Keep Fieldbook open and the computer awake. Use **Mute** to silence the voice, **Repeat** to hear the last instruction again and **Stop** to end guidance.

If the location is more than ten seconds old, wait for a fresh reading before planning. Spoken instructions pause if the receiver goes five seconds without a new position.

**If you miss a turn**, stop somewhere safe. Fieldbook won’t automatically change the route. Clear **From**, plan again from your current position and restart guidance. Editing a route stops spoken directions.

### Compass legs

Choose **Compass** to see the straight-line distance and direction between two known places. Enter your start and destination, clear any roads or areas blocked for this trip, and turn off saved danger zones. Remember to turn them back on before planning another road trip.

Use **magnetic north** with a regular compass. If your compass already corrects for the difference between magnetic and true north, use **true north**. Straight lines can cross rivers, cliffs or private land. Check the terrain first. Compass routes have no spoken turns.

## Sky

Open **Sky**, type an address or town, click **Find** and choose a match. To try the example below, enter **801 SW 10th Ave 97205**. With a connected receiver, choose **Use GPS** for your current location.

![Sky address search showing 801 Southwest 10th Avenue in Portland](docs/screenshots/sky-find.png)

### Find north using Polaris

Choose **Horizon**. Under **Find an object**, select **Polaris** and click **Center object**. Follow the dashed line down to the direction along the bottom. Polaris is close to true north. In this Portland example, it’s about 46° above the horizon.

![Horizon chart centered on Polaris with a dashed line to north](docs/screenshots/sky-address.png)

- **Horizon** shows the direction to face along the bottom and how high to look along the side. Drag or use the arrow keys to look around. Click a named star to see its direction and height.
- **Overhead** shows the whole sky. The center is directly above you. The horizon is the outer edge. Point the top of the chart toward true north. East appears on the left.
- **Now** follows the clock. Change the date or step forward or back an hour to preview the sky at another time. Click **Now** to return to live viewing.
- **Local time** follows your computer’s time zone, even for a distant address. **UTC** uses the same clock worldwide.
- **Red light** dims the whole Sky page. You can also show or hide names and constellation lines.

Check the location and time if the sky looks wrong. Hills, clouds and daylight can hide objects. The chart helps you find directions from a known place. It can’t tell you where you are from a star sighting.

## Continue on another computer

Quit Fieldbook and eject the drive before moving it. Open Fieldbook on the next computer to pick up your last tab, reading position, map view, unfinished route or Sky chart. Recheck conditions and start voice guidance again yourself. The last known GPS position is a reference only. Wait for a live fix before navigating.

Open **Ask → History** to revisit questions, AI answers, searches and articles. **Settings → Clear history & session** removes this activity and the current session. Named trips, bookmarks, Personal drafts and preferences remain. Drafts stay inside Personal. Unlock it to continue editing if you use password protection.

**Privacy:** Anyone with the drive can read activity, saved places, trips, and the last known GPS position outside Personal. Keep the drive and its backups private.

## Settings

Your appearance and unit preferences travel with the drive. Under **Appearance**, choose **Auto** to follow your computer’s light or dark setting. Choose **Light** or **Dark** to keep one appearance all day. Under **Navigation**, choose miles and feet or kilometers and meters for maps, spoken directions and printouts.

![GPS receiver settings and the four data updates available on a prepared drive](docs/screenshots/settings.png)

### Update offline data

Connect to the internet and open **Settings → Data updates**. Choose one update and keep the drive connected until it finishes. Check the date shown afterward.

| Button | What it updates |
| --- | --- |
| **Update businesses** | Businesses and landmarks in **Find nearby**, including available addresses, services and hours. Choose one state, DC or the whole country. |
| **Update retailers** | Names and addresses of stores that accept SNAP. Check hours and availability separately. |
| **Update places** | Towns, landmarks and ZIP codes. Street addresses and roads stay the same. |
| **Check WikiMed** | The medical encyclopedia. Allow about 6 GB of free space. |
| **Check DailyMed** | US medicine labels. An update can download about 50 GB. Allow about 18 GB of free space. |

**Example — refresh Arizona before a trip.** Under **Businesses & landmarks**, select **AZ**, then click **Update businesses**. Fieldbook downloads the state’s OpenStreetMap data and updates its search automatically. Keep at least 10 GiB free. Nationwide updates download every state and DC, one at a time, so allow more time and space.

You can keep searching while the update runs. Each area switches to its new listings after they pass checks. Search again to see changes. If you quit, Fieldbook resumes on this computer. On another computer or if the previous computer is unknown, Fieldbook asks before continuing. After a connection failure, reconnect and choose **Resume update**. Progress and a time estimate appear as work completes.

Updating a business address doesn’t change the street address directory, roads or routing. These buttons also leave general Wikipedia articles unchanged.

### Open automatically on this computer

Keep **Fieldbook.app** on the drive beside **Archives**, outside any other folder. Under **Settings → Startup**, turn on **Open Fieldbook when this USB connects**. If the drive is already connected when you sign in, Fieldbook opens then too.

You can choose one drive per user account. Choosing another replaces the previous one. If you replace the app, turn this option on again. Turn it off to go back to opening Fieldbook yourself.

## Backups and privacy

### Protect your notes and files

**My notes** and ordinary folders are unencrypted. Anyone with the drive can read them. For sensitive material, create a protected folder before adding content.

1. Check **Protect with a password** when creating a folder, or choose **Protect folder** in an existing folder. To protect a single page or file, open it and choose **Protect**. Pick a public label for its separate entry in the sidebar. Folder names and labels remain visible.
2. Set a unique password of at least 12 characters. **There is no password recovery.** An older encrypted notebook appears as **Original notebook** and uses its existing password.
3. Select **Lock** when finished. Opening another folder or quitting also locks the previous one. Switching tabs leaves it open.

Moving content into an ordinary folder or removing its password makes it readable on the drive. Backups, earlier copies, originals and exported files may remain readable. Choose **Export unencrypted copy** to save a readable file elsewhere.

### Make a backup

Lock any open protected item, quit Fieldbook and copy these items to a separate drive. Copy whole folders so you don’t miss hidden notes or unfinished downloads.

| What to keep | What to copy |
| --- | --- |
| Fieldbook, books, maps, updates, aerial photos, saved places and danger zones | Both apps, **Runtime**, **Start Fieldbook.cmd**, **Prepare Fieldbook**, **Archives** and **Phone Library** if present. |
| Notes and attachments | **Personal.sqlite** after quitting Fieldbook. |
| Trips, preferences and history | Included in **Archives**. Copy any separately exported files too. |

Eject the original drive, turn off Wi-Fi and open the backup by itself. Check that you can read a book, open a note and plan a route. Before sharing a drive, remember that saved places, photos and danger zones can reveal locations.
