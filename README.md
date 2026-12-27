# Fieldbook

**No internet connection required.** Fieldbook puts a reference library, an AI assistant and a nationwide US atlas on one USB drive. Whether you’re heading into the backcountry, riding out a power outage or facing a total infrastructure collapse, a powered, compatible Mac and a prepared Fieldbook drive let you look up repair instructions, ask questions and plan routes even when internet and cell service are down.

For live navigation, plug in the [Adafruit USB GPS receiver](#live-gps-and-voice). As long as it can pick up GPS satellite signals, Fieldbook can show your position on the map and give you spoken turn-by-turn directions without a phone or network connection.

[Get started](#get-started) · [Ask](#ask) · [Library](#library) · [Personal](#personal) · [Routes](#routes) · [Find nearby](#find-a-place-nearby) · [Map layers](#map-layers) · [Navigation](#navigation) · [Sky](#sky) · [Settings](#settings) · [Backups and privacy](#backups-and-privacy)

## What’s inside Fieldbook

- **A library for the field and the workshop.** Browse English Wikipedia, follow illustrated iFixit repair guides, or look up practical advice on gardening, outdoor skills, home repairs, vehicle maintenance and amateur radio. Find health articles in WikiMed and medication labels in DailyMed.
- **[World Factbook](#world-factbook).** Explore an offline world map, compare countries and follow trends in population, health and access to electricity.
- **An AI assistant that works offline.** Ask a question in your own words. Fieldbook searches for both keywords and related ideas, then gives you a short answer with the original passages so you can check it yourself. Everything runs on your Mac.
- **Nationwide route planning.** [Ask for directions in your own words](#ask-for-directions) or enter a start and destination in **Routes**. Find addresses and plan driving, walking and cycling trips across all 50 states and DC. Add stops, draw areas to avoid and print maps with turn-by-turn directions. Connect a USB GPS receiver to see your position and hear each turn.
- **[Find nearby](#find-a-place-nearby).** Search offline for what you need, even if you don’t know the business name. Look for camping supplies near your starting point or a grocery store in the next town, then choose a result for directions.
- **A closer look at the terrain.** Explore elevation and nationwide satellite imagery with 10-meter detail where available. Before a trip, draw a box around a town or trail to download high-resolution aerial photos for offline use. Coverage varies across the lower 48 states. Switch to near infrared for another view of vegetation.
- **Compass navigation.** Plot a course beyond the road with distances and compass bearings between waypoints.
- **Sky — your offline star chart.** Choose a location or use GPS to see what’s overhead. Pan across the horizon, find north with Polaris or preview tonight’s sky before sunset. Switch to red light to help preserve your night vision.
- **Your own private fieldbook.** Link notes into a personal wiki, attach photos and documents, search your files and let the offline AI summarize a PDF. Protect your pages and attachments with optional password encryption.

## Get started

You’ll need a USB drive with Fieldbook on it and a Mac with an Apple M-series chip running macOS 15 or later. To check, open **Apple menu → About This Mac** and look for **Chip** and **macOS**. Starting with an empty drive? See [How to prepare a Fieldbook drive](BUILD.md).

**How much space do I need?** A fresh Fieldbook with the full U.S. maps, satellite coverage, library and offline AI takes about **271 GB** before you add your own files. A 512 GB drive can hold a finished copy. If you’re preparing the drive yourself, we recommend a fast **1 TB drive** for the extra space needed during setup.

1. Plug in the drive. In **Finder**, click its name under **Locations**.
2. Double-click **Fieldbook**. It may appear as **Fieldbook.app**. Leave the **Archives** folder beside it. That’s where your books and maps are.
3. Open **Ask**, type “What is a bowline knot?” and click **Ask AI**. Click a title below the answer to read the original passage.

**Before you leave home**, turn off Wi-Fi and try the things you’ll need on your trip. Open a book in **Library** and [plan a route](#routes) near your destination. You can also try **Settings → Navigation tests → Load example**. Test each Mac you plan to use. If macOS blocks the app, leave its security checks on and ask whoever prepared the drive for help.

You can plan trips without GPS. To see your position on the map or hear spoken directions, connect a [USB GPS receiver](#live-gps-and-voice).

**When do I need the internet?** You can use what’s already on the drive offline. Connect to get updates, download aerial photos or save files from websites. Some guides open on the publisher’s website. Save what you need before leaving home.

**Before unplugging the drive**, save your notes, [lock Personal](#backups-and-privacy) if you use a password, and quit Fieldbook. In Finder, click the eject symbol beside the drive. Wait for its name to disappear.

Open **Help** in Fieldbook to read this walkthrough offline. Search for a topic such as “voice guidance” or “aerial imagery”, or open **Contents** to jump to a section.

## Ask

Type a question, a place or a few words, then choose what you want to do.

| Choose | What you’ll see |
| --- | --- |
| **Ask AI** | An answer based on up to three library passages, or help planning a route if you ask for directions. |
| **Search Library** | The matching passages so you can compare sources yourself. |
| **Find on map** | Nearby places that match your search, or a route if you enter directions. |

![Ask AI answering a question about a bowline, with matching passages underneath](docs/screenshots/answer.png)

### Why did this result come first?

Fieldbook looks for both the words you typed and passages about the same idea. A matching title, an exact phrase or several important words close together can move a result higher. If you ask about two things, Fieldbook tries to find passages for both.

**A close match can still be the wrong answer.** In the example above, **Water bowline** appears first. If you want the standard knot, open **Bowline knot** and compare the instructions. The order tells you how well a passage seems to match your question. It doesn’t tell you how current or reliable the advice is.

- **Check an answer.** Click a title to read the surrounding text. For a scanned manual, choose **Original PDF** to check numbers, diagrams and the wording on the printed page.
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

Keep notes and files together on your drive. For example, you can make a page for a hike, link it to a packing list and attach a trail guide. Use **Search** in **Personal** to find your own pages and files. They stay out of **Ask** and **Library**.

![Saturday hike page linking to a packing list with a text attachment and Summarize button](docs/screenshots/personal.png)

### Make a linked notebook

1. Click **New page**, name it **Saturday hike** and write a note. Press **Command–S** to save.
2. Type `[[Packing list]]` in the note and save again. If the link has a dashed underline, click it to create that page.
3. Open **Packing list**. Under **Linked from**, click **Saturday hike** to return to the first note. Links still work if you rename a page.

Choose **Archive** to hide a page. Open **Archived** to restore it.

### Add a file to a page

- Click **Import files** to copy files from your Mac. If a name is already in use, **Keep Both** preserves both copies. **Replace** overwrites the copy on the drive.
- To save a file from a website, click **From URL** and paste a direct link to the file. Use a public link starting with `https://`. Files can be up to about 2 GB.
- **Already on the drive?** Open the page, click **Edit → Attach file** and choose the file. Save the page to keep the link.

Removing an attachment from a page leaves the file on the drive. Moving or renaming it in Finder can break the link.

### Find and summarize files

Search by filename or by words inside a document. Try fewer words if you get no results. For scans, locked documents and very large files, try the filename first. Fieldbook may only search the beginning of a long document.

Click an attachment’s name to preview it. **Show media** lets you view pictures or play supported audio and video on the page.

1. To summarize a document, save the page and click **Summarize → Create summary** beside the attachment. For a long PDF, try a few pages at a time.
2. Read the preview. It can take several minutes. Check names, amounts and dates against the original.
3. Choose **Add to page draft**, then save the page. If you replace the file later, create a new summary.

Summaries work best with English text. If you can’t select words in a scanned PDF, Fieldbook may be unable to summarize it.

[Protect your notes and attachments with a password](#backups-and-privacy).

## Routes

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
- Click the bookmark beside any location, just left of its drag handle. Check the location and coordinates in the dialog, enter a name and click **Save place**. Under **Saved places**, choose **From**, **To** or **Via** to reuse it on any compatible Mac with this drive.
- Choose **Save trip**, give it a name, then choose **Open trip** on any compatible Mac to load its stops and blocked areas. **Import JSON** opens older trip files. **Export JSON** makes a separate copy. Saved danger zones depend on which drive you’re using.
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
2. **Baud rate** is the receiver’s connection speed. Leave it at **9600** unless your receiver’s instructions say otherwise. Click **Connect**. Fieldbook remembers the port and speed on the drive until you click **Disconnect**. If the port has a different name on another Mac, select it again.
3. Wait outside with a clear view of the sky. Look for a blue dot in **Routes**. Leave **From** blank to start at your current position. Choose a destination and click **Plan route**.
4. Before leaving, try **Settings → Navigation tests → Test voice** with Wi-Fi off. Check your Mac’s volume if you hear nothing.
5. Return to **Routes** and click **Start guidance**. Keep Fieldbook open and the Mac awake. Use **Mute** to silence the voice, **Repeat** to hear the last instruction again and **Stop** to end guidance.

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
- **Mac time** follows your Mac’s time zone, even for a distant address. **UTC** uses the same clock worldwide.
- **Red light** dims the whole Sky page. You can also show or hide names and constellation lines.

Check the location and time if the sky looks wrong. Hills, clouds and daylight can hide objects. The chart helps you find directions from a known place. It can’t tell you where you are from a star sighting.

## Continue on another Mac

Quit Fieldbook and eject the drive before moving it. Open Fieldbook on the next Mac to pick up your last tab, reading position, map view, unfinished route or Sky chart. Recheck conditions and start voice guidance again yourself. The last known GPS position is a reference only. Wait for a live fix before navigating.

Open **Ask → History** to revisit questions, AI answers, searches and articles. **Settings → Clear history & session** removes this activity and the current session. Named trips, bookmarks, Personal drafts and preferences remain. Drafts stay inside Personal. Unlock it to continue editing if you use password protection.

**Privacy:** Anyone with the drive can read activity, saved places, trips, and the last known GPS position outside Personal. Keep the drive and its backups private.

## Settings

Your appearance and unit preferences travel with the drive. Under **Appearance**, choose **Auto** to follow your Mac’s light or dark setting. Choose **Light** or **Dark** to keep one appearance all day. Under **Navigation**, choose miles and feet or kilometers and meters for maps, spoken directions and printouts.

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

You can keep searching while the update runs. Each area switches to its new listings after they pass checks. Search again to see changes. If you quit, Fieldbook resumes the unfinished update when you reopen it. After a connection failure, reconnect and choose **Resume update**. Progress and a time estimate appear as work completes.

Updating a business address doesn’t change the street address directory, roads or routing. These buttons also leave general Wikipedia articles unchanged.

### Open automatically on this Mac

Keep **Fieldbook.app** on the drive beside **Archives**, outside any other folder. Under **Settings → Startup**, turn on **Open Fieldbook when this USB connects**. If the drive is already connected when you sign in, Fieldbook opens then too.

You can choose one drive per Mac account. Choosing another replaces the previous one. If you replace the app, turn this option on again. Turn it off to go back to opening Fieldbook yourself.

## Backups and privacy

### Protect your notes and files

1. Make a backup first. Close any personal files you have open.
2. Choose **Personal → Password protection**. Pick a unique password of at least 12 characters and keep it somewhere safe, separate from the drive. **Fieldbook can’t recover a forgotten password.**
3. Leave the drive connected while Fieldbook protects your files. When you’re done using them, choose **Lock Personal**. Switching tabs leaves the files open to other apps. If locking fails, close any open files and try again.

The password protects only **Personal**. Original files on your Mac, earlier copies, previews, trips, saved places, photos and danger zones may still be readable. Keep backups private.

### Make a backup

Lock **Personal**, quit Fieldbook and copy these items to a separate drive. Copy whole folders so you don’t miss hidden notes or unfinished downloads.

| What to keep | What to copy |
| --- | --- |
| Fieldbook, books, maps, updates, aerial photos, saved places and danger zones | **Fieldbook.app** and the entire **Archives** folder. Keep them side by side. |
| Notes and attachments | The entire **Personal Documents** folder. If you use password protection, copy **Fieldbook Personal.sparsebundle** while Personal is locked. |
| Trips, preferences and history | Included in **Archives**. Copy any separately exported files too. |

Eject the original drive, turn off Wi-Fi and open the backup by itself. Check that you can read a book, open a note and plan a route. Before sharing a drive, remember that saved places, photos and danger zones can reveal locations.

## GPS cases

If you have a 3D printer, open the [Fieldbook case designs](hardware/Fieldbook-Cases.3mf) in Bambu Studio. Choose plate 1 for the **Duo**, which stores your USB drive, or plate 2 for the **round GPS case**. Take the drive out of the Duo to use it. Click a picture for assembly instructions.

| [Plate 1 · Duo](hardware/GPS4279-Duo/README.md) | [Plate 2 · Round GPS](hardware/GPS4279/README.md) |
|:---:|:---:|
| [![Duo with the center latch engaged and USB-C connected](hardware/GPS4279-Duo/DuoPushCable.png)](hardware/GPS4279-Duo/README.md) | [![Round case with the receiver connected](hardware/GPS4279/RoundCable.png)](hardware/GPS4279/README.md) |

### Optional AirTag in the Duo

An AirTag clips into the base beside the GPS receiver. If your Duo already has the center release button, you can reuse both covers and [install the AirTag](hardware/GPS4279-Duo/README.md#optional-airtag) after reprinting just the base.

| AirTag installed | Empty cradle and acoustic grille |
|:---:|:---:|
| [![AirTag beside the GPS receiver with the GPS lid removed](hardware/GPS4279-Duo/DuoPushReceiver.png)](hardware/GPS4279-Duo/DuoPushReceiver.png) | [![Overhead view of the Duo with the 19-hole acoustic grille inside the empty AirTag cradle](hardware/GPS4279-Duo/DuoPushBase.png)](hardware/GPS4279-Duo/DuoPushBase.png) |

[Data sources and licenses](NOTICE.md) · [Project license](LICENSE)
