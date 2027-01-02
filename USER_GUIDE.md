# Fieldbook User Guide

[Get started](#get-started) · [Ask](#ask) · [Library](#library) · [World Factbook](#world-factbook) · [Project Gutenberg](#project-gutenberg) · [Personal](#personal) · [Inventory](#inventory) · [Shopping list](#build-a-shopping-list) · [Navigation](#navigation) · [Find nearby](#find-a-place-nearby) · [Map layers](#map-layers) · [Voice commands](#navigation-voice-commands) · [GPS and compass](#gps-and-compass) · [Sky](#sky) · [Tools](#tools) · [Switch computers](#continue-on-another-computer) · [Settings](#settings) · [Backups and privacy](#backups-and-privacy)

## Get started

If you received a ready-to-use Fieldbook drive, the library and maps are already on it. You can start offline.

1. Plug in the drive and open it.
2. On **Mac**, open **Fieldbook.app**. On **Windows**, double-click **Start Fieldbook.cmd**. On **Linux**, open a terminal in the drive folder and run `sh "Start Fieldbook.sh"`.
3. On first launch, read the [Safety notice](#safety-notice). If you agree, check the box and select **Accept and continue**. Otherwise close Fieldbook.
4. Open **Ask**, type “What is a bowline knot?” and click **Ask AI**. Click a title below the answer to read the original passage.

**Only have the app, without the library or maps?** [Set up a runtime-only drive](#set-up-a-runtime-only-drive) first.

When you’re done, save your work, quit Fieldbook and eject the drive before unplugging it. If you’re using a browser on Linux, press **Ctrl+C** in the terminal first.

Fieldbook saves the notice version and acceptance time locally for this computer account, outside the USB drive. A different account or a revised notice requires fresh acceptance. If the computer cannot save the record, acceptance lasts only until the app exits.

### Safety notice

**Navigation.** Fieldbook uses third-party maps and location data. Maps and directions can be wrong, incomplete or outdated. Offline routes may miss closures and hazards. Live positioning needs a GPS signal. Follow signs and actual conditions over directions. Stop safely before using the screen.

**Land access.** Boundaries are approximate. A route or overlay does not grant permission to enter or hunt. Verify access, permits and restrictions with the landowner or managing agency.

**AI and identification.** Answers, translations and photo identifications can be wrong. Never rely on an identification to eat a plant or mushroom or approach an animal.

**Health and first aid.** References cannot replace professional medical advice. Seek qualified care and contact emergency services in an emergency.

**Water.** Treatment instructions cannot guarantee safe drinking water. Check local advisories and use a verified safe source.

**Supplies.** Stock duration, nutrition and expiration estimates can be wrong. Check actual quantities, labels, allergens and condition before use.

**Emergency planning.** Fieldbook cannot guarantee safety or survival or replace emergency services. Carry backup maps and supplies and plan another way to call for help.

**Liability.** To the extent permitted by law, Fieldbook disclaims liability for harm or loss caused by inaccurate data, directions or other guidance. You retain all rights that cannot legally be waived.

### Before a trip

Turn off Wi-Fi and try the things you’ll need on each computer you plan to use. Open a book in **Library** and [plan a route](#navigation) near your destination. For live positioning and spoken directions, plug in a [USB GPS receiver](#live-gps-and-voice).

You can use anything saved on the drive offline. Connect to the internet for updates, aerial photos or guides hosted on a publisher’s website. Save what you need before leaving home.

Open **Help** to search this guide offline. If Fieldbook won’t open, check [computer requirements](#computer-requirements).

## Ask

Type a question, a place or a few words. The camera adds a photo and the microphone dictates text. **Ask AI** and **Search Library** become available when the box contains text. A suggested question below the box is a shortcut.

![Ask with the camera and microphone next to an empty question field](docs/screenshots/ask.png)

| Choose | What you’ll see |
| --- | --- |
| **Ask AI** | An answer from library passages, a route, a [supply estimate](#ask-about-stock) or a [unit conversion](#unit-converter), depending on the question. |
| **Search Library** | The matching passages so you can compare sources yourself. |
| **Find on map** | Nearby places that match your search, or a route if you enter directions. |

![Ask AI answering a question about a bowline, with matching passages underneath](docs/screenshots/answer.png)

### Dictate a question

In the desktop app, click the microphone beside the question box and allow microphone access when prompted. Speak, then click the microphone again to finish. Recording stops after 60 seconds. **Cancel** or **Escape** discards it. Switching tabs also cancels dictation.

Whisper automatically detects the spoken language, transcribes speech offline and appends it to any text in the box. Check names and numbers before asking or searching. Fieldbook keeps the recording in memory during transcription. The resulting text follows the same session and history rules as a typed question.

### Ask about a photo

1. Choose the camera icon in Ask, drop a photo onto Ask or paste one. Use a JPEG, PNG or WebP up to 32 MB. Crop a close-up if the label is small.
2. Choose **Analyze** for automatic recognition. You can also type a question or choose **Identify**, **Read text** or **Troubleshoot**. Use **Cancel** to stop. Ask a follow-up while the photo is open.
3. Check any extracted text against the photo. Correct mistakes and choose **Use text** to fill the library search box. Shorten the terms if needed, then choose **Search Library**. When a matching illustrated article is available, compare the photos side by side. Open a title to check the source.

![Offline identification of a snack package with an editable transcription and Save to Personal](docs/screenshots/photo-result.png)

**Identify** requests the Detailed model for a likely name, visible clues and a detail to check next. Fieldbook can fall back to Fast if the larger model is unavailable. **Save to Personal** suggests a page name from the identification. Review it and choose whether to include the image, analysis, recognized text and available library links. For quantities, expiration dates and nutrition, [add the item to Inventory](#add-an-item) separately.

Recognition can invent details, including model numbers. Never use a photo identification to decide whether a plant is edible, an animal is safe to touch or equipment is safe to operate.

**Remove photo** clears the session. Fieldbook keeps photo questions and answers out of Ask history. Analysis uses temporary files on this computer. Opening articles still uses normal reading history. Choose **Save to Personal** to keep selected items in a new or existing page. The original photo may contain location metadata. To extract text from an existing image attachment, choose **Read text (OCR)** beside it in Personal.

For Ask, **Settings → Vision** lets you switch between Automatic, Fast and Detailed. If vision is missing, check that the drive has the matching app and model files. Text search remains available.

### Why did this result come first?

Fieldbook looks for both the words you typed and passages about the same idea. A matching title, an exact phrase or several important words close together can move a result higher. If you ask about two things, Fieldbook tries to find passages for both.

**A close match can still be the wrong answer.** In the example above, compare the first passage with **Bowline knot**. A passage about the water bowline might also appear when you want the standard knot. The order tells you how well a passage seems to match your question. It doesn’t tell you how current or reliable the advice is.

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

If several places match, pick the one you mean. Nearby distances are measured in a straight line. Once you select a destination, **Navigation** calculates the distance along the route.

For a more complex trip, try “I’m heading to Denver from Home and want to stop at Work first.” If the offline AI suggests stops, check their order and click **Plan route**. You can always [enter the trip yourself](#plan-a-trip-by-street-address) in **Navigation**.

## Library

**Mark up a manual.** Choose **Open PDF & annotate** or click a contents entry. Add a note, highlight text or draw. Click outside a text box to finish editing. Wait for **Saved on drive** before closing the window or ejecting the drive. Reopen the same manual on another computer to see your notes. **View unmarked original** opens the untouched source. Changes in that separate viewer are not saved automatically.

Anyone with the USB can read annotated copies in **Archives → PDF Annotations**. Each copy uses space for the whole PDF. If an update replaces a manual with a different edition, your old annotated PDF stays in that folder. Marks do not move to different pages automatically.

For the **US Army Survival Manual**, open **Outdoor skills** and select **Survival**, or search for **ATP 3-50.21**. Choose **Open PDF & annotate** for the full 2018 edition with diagrams. The same PDF is in **Phone Library → Outdoor skills**. Check current medical and safety guidance before relying on older advice.

Under **Health & first aid**, choose **Health topics**, **Medical tests** or **Genetics**, or search for a condition. The summaries come from MedlinePlus. For emergency supplies, search **Food & water** for “rotating pantry”, “three-month pantry” or “emergency water supply”. Choose **Recipes** to browse meal ideas. The **Phone Library** folder on the drive includes printable quick guides and original PDFs.

Six historical books come saved for offline reading. Look in **Outdoor skills** for knots and camping, **Shelter & repairs** for workshop skills and shelters, or **Food & water** for gardening. Choose **Open original HTML edition** for the book with its available illustrations. These historical books can appear in search results. Fieldbook excludes their passages when drafting AI answers. Use current guidance for health and safety.

Search **Food & water** for ceramic water filters, **Shelter & repairs** for solar panels or **Emergency planning** for backup power. Choose a suggested topic to start a search. The library also includes federal guides to home canning, emergency preparedness, drinking water, disaster health and rope work. The 1942 shop manual is a historical reference.

For illustrated repair instructions, open **Settings → Data updates** and choose **Download iFixit** while online. Keep Fieldbook open and the drive connected while it prepares search. If interrupted, return here to resume. **Downloaded** means the guides are already on this drive. Reopen Fieldbook after installation, then search **Shelter & repairs**.

Choose a category to browse or search within it. Click **All categories** to go back. Use **Search the library** to look across collections.

![Field library with nine categories including Outdoor skills and General reference](docs/screenshots/library.png)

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

![A saved Saturday hike page with headings, a list and a link to the Packing list page](docs/screenshots/personal.png)

### Format a note

Choose **New page** or **Edit**. The **WYSIWYG** tab lets you select text and format it with the toolbar. Use **¶** for a regular paragraph, **H1–H3** for headings, and the list, quotation, bold, italic and code buttons for other styles. Use **Source** to edit Markdown directly. Both tabs work on the same draft. **Markdown help** shows examples inside the editor.

![Editing Saturday hike with the WYSIWYG toolbar, Source tab and Markdown help](docs/screenshots/note-editor.png)

Choose **Markdown help** for examples you can use in Source. Both tabs edit the same draft. Save before switching pages.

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

Choose **Archive** to hide a page. Open **Archived** to restore it.

### Read text from an image attachment

Choose **Attach file** in the editor. Beside an attached image, choose **Read text (OCR)**. You can also do this on a saved page. Compare the transcription with the original, correct any mistakes and choose **Add to page draft**. The text is appended to the page. Choose **Save page** to keep the changes. The original stays attached. Recognition runs offline.

For identification or questions about a photo, use the camera icon in Ask. Choose **Save to Personal** to keep the result.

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

## Inventory

Use **Inventory** to see what you have, where it is and how long it will last. Start with **+ Add item** or **Scan barcode**. Scroll down to **Stock** to change quantities. Choose **Edit plan** to change the goals above the table.

To restock, [build a shopping list](#build-a-shopping-list), [choose stores and plan a route](#choose-stores-and-plan-a-shopping-route), or [print or save your list](#print-or-save-a-shopping-list).

Inventory is stored with Personal on the drive. **Inventory is unprotected** and shared across folders, even when you have a protected note open.

![Household plan with drinking water, food, fuel and four daily nutrition targets](docs/screenshots/inventory.png)

### Add an item

1. Choose **+ Add item**. Leave **Track by** on **Packages** for bags, cans and boxes. Choose **Amount on hand** for loose supplies or tanks.
2. Enter a product name, category and quantity. For three boxes of oats with 30 servings each, enter **3** packages and **30** servings per package. Enter nutrition for one serving.
3. Choose or type a location under **Stored in**. Add the expiration date if known. Use separate entries, called lots, for different locations or dates.
4. Choose **Add to inventory**. Check the row in **Stock** and the totals for your plan.

![Supply form for three packages of rolled oats, with nutrition per serving and a pantry location](docs/screenshots/item.png)

### Estimate a food review date

In **Add supply** or **Edit supply**, enter any printed **Package date**. Open **Suggest a date from storage guidelines**. Check the suggested food and condition, or choose one yourself. Select how the food has been stored. A location name alone cannot tell Fieldbook the storage temperature.

Enter the actual date the food was packed, purchased, opened, cooked or frozen, as requested. Choose **Use estimate** to accept the earlier end of the displayed range. Leave it blank if the food, date or storage history is uncertain. For canned goods this assumes intact, unopened commercial cans and the original pack date. Freezer estimates concern quality. Follow the package instructions.

A review date is a reminder, not a guarantee of safety. The printed date stays separate. Stock sorting, reminders, Ask and plan totals use the earlier date. To change an estimate, reopen the item and select **Use estimate** again or **Remove estimate**.

![Canned green beans with a printed package date and an earlier suggested review date based on the pack date](docs/screenshots/food-review.png)

Open the source PDFs directly in the storage panel or search **Library → Food & water** for **Food Safety**. The FDA guides cover safe handling, cooking temperatures, refrigeration, freezing and food waste. USDA’s **Kitchen Companion** covers pantry storage, including canned foods on PDF page 16.

### Scan a barcode or photograph a label

- **Scan barcode** opens the camera. Allow access, choose the camera and hold the package steady. On compatible Macs, an iPhone set up for Continuity Camera can appear in this list. **Capture label** takes a still image.
- **From photo** uses a picture you already have. A clear, straight-on view of the barcode or packaging works best. The photo is temporary.
- **+ Add item** also accepts a typed or scanned barcode. Keep leading zeros. Press Enter or choose **Look up**. The camera recognizes UPC-A, EAN-8 and EAN-13. You can type a GTIN-14.

Fieldbook checks your existing lots, USDA FoodData Central and then the worldwide Open Food Facts catalog. Lookups run offline. If a product is missing, enter it manually. Photos and English label readings depend on the optional **FoodImages.sqlite** archive. A missing picture does not prevent you from saving the item.

![A barcode match showing the package photo, product name and servings per package](docs/screenshots/inventory-add.png)

**Check the outer package.** The catalog may describe one stick even when a bag contains 28. If one stick is one serving, use **1** package and **28** servings per package. Check drained weights, multipacks and regional differences.

For missing nutrition, choose **Nutrition Facts photo** or **Scan Nutrition Facts**. Capture the per-serving column. Check the OCR suggestions before saving. A compatible label can fill gaps in the catalog. Your entries take priority, including zero. Empty fields use matching catalog values where available.

Product data and package photos shown here come from [Open Food Facts contributors](https://world.openfoodfacts.org/) under ODbL 1.0 for the database and [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) for the photos.

### Track servings, cases and bottles

![Stock table with 95 bottles across four cases, a partly used bag, location filters and row actions](docs/screenshots/stock.png)

The upper **−** and **+** change whole packages. Use the lower counter for individual servings or bottles. You can also type a number directly. When you finish a package, the package count drops automatically.

- **Food** — Eat two sticks from a bag of 28 and set **Servings left** to 26. Adding a full bag brings the total to 54. Serving estimates display at most one decimal place. The underlying calculation retains the full amount.
- **Bottled water** — Choose **+ Bottled water** under Drinking water. Enter **24** bottles per case, **4** cases and the volume of **one** bottle. The lower counter starts at 96. Use one bottle and it reads 95. For single bottles, leave bottles per case at 1.

![Four cases of 24 half-liter bottles stored in the pantry](docs/screenshots/bottles.png)

### Track tanks and water bladders

Choose **+ Add water**. Enter the number of containers, capacity of each and total volume stored. Two 100 US gal bladders have 200 US gal of capacity. If only one is full, enter 100 as the total. Use **Fill all** or **Empty all** for the entire lot. Leave capacity blank for a single source of unknown size.

In the table, adding a container adds its full volume. Removing one subtracts up to its capacity and asks for confirmation if stored water will decrease. Use the lower volume counter to record a withdrawal or refill while keeping the containers.

Only **Drinking water** counts toward drinking days. Direct entries start as **Untreated or unknown**, which counts toward neither goal. Choose **Utility water** for a separate hygiene allowance. Record filters as Equipment. Do not classify pool water as drinking water based on a filter’s pore size. See [CDC emergency water sources](https://www.cdc.gov/water-emergency/about/how-to-find-clean-water-in-an-emergency.html).

### Create a household or travel plan

1. Choose **+ New plan** to compare another scenario, or **Edit plan** to change the selected one. Name the plan and set the number of people and days.
2. Set daily drinking water, optional hygiene water and nutrition per person. Change **Water unit** to display converted amounts. Fuel use is a daily total for the household. Zero turns off a target.
3. Under **Storage locations**, keep **All locations, including new ones** or choose **Selected locations only**. For example, select Pantry and Bathroom for Bug In and only Car for Bug Out. You can name a new location before moving anything there.
4. Choose **Save plan**. Use the **Plan** menu to switch. Deleting a plan leaves the supplies in inventory.

![New Bug Out plan for two people and three days with only Car selected](docs/screenshots/plan.png)

**Plans share one inventory.** A location in two plans counts in both. For independent totals, give the plans different locations. Moving a case to Car reduces the pantry total and increases the car total.

### Understand coverage and shortages

The **Food** card uses the shortest coverage among enabled calorie, protein, carbohydrate and fat targets. If protein covers eight days and fat covers two, food coverage is at most two days. All enabled targets must reach the goal. Servings are useful for counting portions but vary in size.

Check **Nutrition** for missing amounts. Incomplete labels can understate coverage. Past expiration dates are excluded. An item that expires during the plan may still be counted today, so review upcoming dates.

New plans use ½ US gallon per person per day for drinking, an editable [FEMA starting estimate](https://www.fema.gov/pdf/library/f%26web.pdf#page=9) for a normally active person. Heat and exertion can increase needs. Earlier plans keep their previous rate for review. The optional hygiene target uses only utility water. Allow extra potable water for cooking and brushing teeth. Changing units converts existing quantities. The [CDC water guide](https://www.cdc.gov/water-emergency/about/how-to-create-and-store-an-emergency-water-supply.html) recommends extra supplies for heat and special needs. Editable [FDA label references](https://www.fda.gov/food/nutrition-facts-label/daily-value-nutrition-and-supplement-facts-labels) use 2,000 kcal, 50 g protein, 275 g carbohydrate and 78 g fat. Individual needs vary.

### Filter stock and move supplies

Search by the start of a product word or part of a barcode. Select a category or click several location buttons to see their combined stock. Choose **All in plan** or **All locations** to reset the locations. **Clear filters** also clears the category and search. Fieldbook remembers location selections for each plan during the session.

Filters only change the table. To change coverage, select the locations, choose **Use for** followed by the plan name and confirm. **Show stock outside this plan** lets you see other supplies without adding them to the totals.

1. Drag a row onto a location button. Other known destinations appear during the drag. You can also choose **Move** (opposing arrows) and type a new location.
2. If there are several packages, cases or water containers, enter how many to transfer. Review the destination and which plans will count it.
3. Choose **Move stock** or **Cancel**. Moving one full case of 24 from 95 bottles leaves 71 at the source. Open packages stay behind until the whole lot moves. Counted water containers move fullest first. Other bulk supplies move as a whole.

![Moving one of four cases from Pantry to Car with three cases staying behind](docs/screenshots/move.png)

Click **Item**, **Category**, **Location** or **Expiration / review** to sort. Undated items stay last when sorting by date. Expand **Details** for label information, use the pencil to edit or choose the trash can to remove a lot after confirmation.

### Ask about stock

Choose **Ask about stock** or open **Ask** and try “How long will our water last for 4 people?”, “How much protein do we have?”, “Show my inventory” or “What is expiring next?” Fieldbook calculates the answer from the selected plan. Trying a different household size in Ask leaves the saved plan unchanged.

### Build a shopping list

In **Inventory**, select a plan and look below **Nutrition**. **Shopping list** appears when the plan has a shortfall. If the totals look low, check the plan’s locations and fill in missing nutrition labels before shopping. Filtering the stock table only changes which rows you see.

Fieldbook subtracts usable stock at the plan’s locations and suggests whole packages of varied foods that keep well unopened. It uses the offline USDA catalog and tries Open Food Facts if the USDA catalog yields no usable pantry products. Suggestions cover a selection of pantry foods. A barcode can work in Inventory even if the product never appears in suggestions.

- **Need** shows what the household still needs before shopping. **Buy** on each nutrition card shows what the entire list would add.
- **Buy** in the table is the number of packages. Each row’s calories, protein, carbs and fat include all those packages. For example, the first row below calls for one 794 g bag of rice.
- **Still short** shows the gap after shopping. Check all four cards. A list can cover calories and still fall short on fat.
- **Pantry life** estimates unopened storage time by food type using Nebraska Extension’s **Home Food Storage**. **Check label** means no range was assigned. Check the package date and storage conditions when you [add the item](#estimate-a-food-review-date).

![Household shopping list with package counts, pantry life and the projected contribution to each nutrition goal](docs/screenshots/shopping-list.png)

### Filter shopping suggestions by diet and allergies

Select one or more food groups to limit the suggestions. **All foods** clears the group selection. Choose **Vegetarian** to screen out meat, fish and shellfish, or **Vegan** to also exclude dairy, eggs, honey and other recognized animal ingredients. **No pork** works independently. Enter other words separated by commas in **Exclude words**.

Open **Allergies & intolerances** to select multiple exclusions. Fish and shellfish are separate, as are peanuts and tree nuts. Shellfish includes crustaceans and mollusks. **Gluten** screens for wheat, barley, rye and related grains. **Wheat** alone leaves other grains eligible. These choices apply to shopping suggestions, replacements and **Fill gaps**. They stay selected until you close the app. They do not change which existing supplies count toward the plan.

**Gluten** includes plain staples such as white rice, canned tuna, beans and olive oil. **Plain staple** means there is no explicit gluten-free claim in the product name. Select **Require explicit gluten-free claim** to omit those staples.

With a diet, **No pork** or an allergy selected, open **Ingredients** below a product name to review the catalog entry. Allergy filters exclude products without ingredient text by default. Older catalogs may have no ingredient lists. If you enable **Include products with missing ingredients**, those products are marked and screened using the available information only. This override resets when you close the shopping list. Catalog entries can be incomplete or outdated. Always check the actual package, including warnings about cross-contact.

![Vegan shopping suggestions with gluten, peanuts and shellfish excluded](docs/screenshots/shopping-diet.png)

### Replace foods and fill gaps

Change **Buy** to adjust a quantity. Enter zero to keep the row available but skip the purchase. **Remove** drops the row and keeps that variety out of automatic suggestions.

To trade the rice for black beans and sweet corn, try this example.

1. Choose **Replace** beside the rice. Search for **black beans** and enter **2** in the desired row.
2. Search for **sweet corn** in the same window and enter **3**. The two selections stay above the results. Choose **×** beside a selection to undo it.
3. Check the projected totals. In this example, protein and fat are covered, but calories and carbs still fall short. Adjust the counts or choose **Replace item** to accept the swap. **Cancel** keeps the rice.

![Replacing one bag of rice with two packages of black beans and three of sweet corn, with the remaining nutrition gaps shown](docs/screenshots/shopping-replace.png)

**Add foods** opens the same search without removing a row. Use **Add to list** to confirm. The picker shows nutrients per package, while the main table shows totals for the selected quantities.

**Fill gaps** searches eligible products and can increase automatic quantities. It keeps manual quantities and skips varieties you removed or replaced. If a gap remains, read the message beside the buttons. Try **All foods**, check your store radius or use **Add foods** to select a suitable product. Changing filters rebuilds the list and keeps manual choices that still qualify. **Start over** discards edits and restores eligible varieties under the current filters.

### Print or save a shopping list

Choose **Print** to print the current list directly from Inventory. Check off each purchase on paper. Store sections group recognized brands. **Any store** collects unassigned foods when the list also has store sections. Look for other supplies and any remaining shortfalls below the food items.

![Printed shopping checklist with package sizes, boxes to tick, and separate Any store and Albertsons sections](docs/screenshots/shopping-print.png)

Choose **Save to Personal** to review a formatted copy. Scroll inside the preview to see the rest of the list. Check the destination folder and its protection status before saving.

- For a separate note, leave **Destination** on **New page**, enter a unique title and choose **Create page**.
- To add the list to a trip plan, select the existing page and choose **Append to page**. The list goes below the existing text.

![Save to Personal preview showing the Any store heading and a bulleted list for a new page named Weekend supplies](docs/screenshots/shopping-save.png)

The note is an editable snapshot. Use [WYSIWYG or Source](#format-a-note) to change it. Later edits to the shopping list and the note stay separate. Printing or saving leaves stock unchanged. After shopping, [scan the packages](#scan-a-barcode-or-photograph-a-label) or enter them manually.

### Choose stores and plan a shopping route

Open **Shopping list → Store preferences**. Choose **GPS** or **Map center**. For a different starting point, center the map in Navigation before opening the list. Choose **5**, **10**, **15** or **25** miles or enter any positive distance, including decimals. The radius is measured in a straight line.

- **Skip known store brands** is the default. **All brands** allows suggestions even if the chain is far away.
- **Any nearby chain** includes recognized house brands with a branch in range. **Nearby favorites** limits those brands to checked chains in range. Checking a chain switches to **Nearby favorites**. To use all nearby chains again, change **Include** after making your selections. Favorites are saved with household inventory. Products without a recognized chain remain eligible.
- Store names, brand ownership and reported purchases are clues. The offline US retailer directory only covers some chains and locations. Check the branch address and availability before leaving. For a barcoded food, you can record **Purchased at** when editing the item.

Choose a specific address under a chain to make it a favorite and use that branch by default. **Fastest trip in range** clears the branch preference. Fieldbook ranks reachable branches by estimated travel time. If a preferred branch falls outside your radius, the nearest listed branch in range is used until your preferred branch is back in range.

Choose **Save preferences** to rebuild the shopping list. In this example the preferred Costco on Beardsley Road is 15.5 miles from the map center. The 20-mile radius includes it.

![Store preferences with a 20-mile radius and a specific Costco branch selected](docs/screenshots/shopping-preferences.png)

Choose **Plan shopping route**. Each matched chain is included once. Choose another branch from the address menu for a single trip. The visit order updates automatically and your saved preference stays the same. Assign unassigned purchases to a stop, add optional stores and choose whether to return to the start. Fuel stops are separate. Change store preferences if a required chain is outside the search.

![Shopping route from the map center to Albertsons and Costco, with two unassigned purchases at Albertsons and a return to the start](docs/screenshots/shopping-trip.png)

The suggested visit order uses straight-line distances. Choose **Open in Navigation** to calculate driving directions on the offline road map. Drag stops in Navigation to change their order. For trips over ten points, choose **Open part 1**, then return to Inventory for each subsequent part. Return to Inventory to resume the list during the same session. [Save a copy in Personal](#print-or-save-a-shopping-list) before closing the list if you want to keep it.

For a single stop, use **Find grocery store** or **Find gas station** below Nutrition when the corresponding shortage appears. These search offline listings. Call ahead if you need to confirm stock.

## Navigation

**Check your route.** Third-party maps and directions can be wrong or outdated. Follow posted signs, closures and local conditions. Verify land access and carry a backup map. See the [Safety notice](#safety-notice).

![A round trip in Navigation with named stops at Costco and Albertsons and a return to the map center](docs/screenshots/shopping-drive.png)

### Coordinates and map pins

Before planning a route, click the map to drop the start and destination pins. Once you have a route, clicking empty map space leaves your stops alone. Drag to pan, even if you start on the blue line. Hold **Space** while dragging to pan from a numbered pin. Scroll or pinch to zoom.

Select the expand icon for a full-screen map. Click the **N** compass to switch between **North up** and **Direction up** at the same zoom. Open **Places** at the lower left to find businesses along the route. Press **Esc** or select the shrink icon to return.

Numbered pins show stop names when there is room. Dropping or moving a pin near a clearly identifiable business or landmark adds its offline name without changing the coordinates. Ambiguous locations keep their coordinates.

Paste a coordinate pair into **From**, **To** or **Add a stop** and press Return. These formats also work when entering a destination.

- Decimal degrees such as `33.5, -112.083333`, degrees and decimal minutes such as `33° 30′ N, 112° 5′ W`, or degrees, minutes and seconds such as `33° 30′ 0″ N, 112° 5′ 0″ W`.
- UTM such as `12 N 399371.82 3707244.33`. Use zone, hemisphere (N or S), easting and northing in meters. The S in a UTM hemisphere means south, while the S in the following grid examples is a latitude band.
- MGRS such as `12SUC9937107244` or USNG such as `12S UC 99371 07244`. Include the zone, band and square letters. Equal-length easting and northing groups specify the grid square. Fieldbook uses its center. A shorter reference covers a larger area.

Choose **Morse** beside a route pin to append its coordinates to a [Morse message](#morse-code). Check the location before playing it.

Navigation uses WGS 84. Grid conversions cover 80°S to 84°N. Outside that range use angular coordinates. Verify the map datum and precision before sharing a location.

### Correct a local map

Zoom to street level in **Navigation** and right-click a road or intersection. On a Mac you can also Control-click. The editor works in full screen. Dragging still pans. With GPS connected, wait for two seconds of stationary readings. Moving closes the editor without saving. Losing GPS while moving keeps edits locked until a stop is confirmed. You can also edit offline without a receiver.

- **Crosswalks** can be added from **Map changes → Add crosswalk**. Click one curb, then the opposite curb. Check the striped line between A and B and select **Save crosswalk**. You can also right-click the first curb and choose **Add crosswalk**. To remove a local crossing, right-click the line, select **Remove crosswalk**, and confirm the highlighted endpoints. Local crossings appear at street level in Walk mode. They can help choose between existing walking routes, but drawing a line cannot create a missing connection in the offline routing network.
- **Stop signs & traffic lights** lists each approach by road and direction of travel. A car coming from the east is westbound. Choose **Stop sign** or **Traffic light** for that approach. Leave other approaches at **Map default** or use **All stop** or **All lights**. Select **Save**. During driving guidance, only controls that apply to your approach are shown.
- **Street name** lets you select a block by the direction it extends from the intersection. Enter the missing or corrected name. Choose **This block only** or **Connected street**. The latter follows connected sections with the same original name and replaces individual block edits. For unnamed roads it follows clear continuations. Newly planned directions use corrected names. The address search index stays unchanged.
- To undo an edit, right-click again. Set an approach back to **Map default** and save, or select **Remove correction** to restore the map defaults for the intersection or selected street scope.

![Example only. The local map editor shows a stop sign selected for westbound traffic and the map defaults for both other approaches.](docs/screenshots/map-corrections.png)

Edits stay in local settings, separate from downloaded maps. They do not change OpenStreetMap or the route chosen by the router. Check corrections after roads or junctions change.

### Report a map change

When navigation has ended and you have pending corrections, **Navigation → Map changes** shows the locations and changes saved on this device. You can review them offline. Repeated edits to the same place update its pending report. Restoring the original removes that correction from the list.

To share a change, stop moving and connect to the internet. Expand a correction, review the coordinates and edit the note to describe what you observed. Confirm you verified it firsthand, then choose **Submit public note**. Fieldbook sends that location and note text to OpenStreetMap anonymously. The report is public. Leave out private details.

A successful submission shows a note number and removes the pending report. The correction stays on your device. A mapper can review the note before changing OpenStreetMap. Fieldbook never submits automatically. If delivery is uncertain, check the location on OpenStreetMap for an existing note before trying again.

### Outdoor maps

The nearest NOAA transmitter appears beside **Opacity**. Fieldbook uses a live GPS fix when available and otherwise measures from the map center. The closest transmitter may not have the clearest signal.

In **Navigation**, turn **Public land** or **Wildlife** on in the Layers bar. Open or close **Map legend** to check the colors. Hover over a shaded area or marker for details. Turn on **Wildlife** to see **Wildlife options**, where you can choose a species or activity. Turn it off to hide the panel. Public land works independently.

Select the gear at the top right of the route planner to open **Settings → Navigation**. For driving, select **Avoid 4WD roads** to skip roads marked 4WD in the directions. This also discourages unpaved roads and tracks. Some rough roads have no warning in the offline data. If Fieldbook cannot find another route, try a different access point.

- **Wildlife** — Choose a species such as mule deer. **US overview** zooms out. Pink shows the historical USGS range in the lower 48 from the 2001 edition, with seasons combined. Switch to **Observations** for more recent records.
- **Hunting** and **Fishing** — Search for **Kofa** or a state abbreviation such as **AZ**. Choose a result to center the map. Purple dots represent whole refuges, so the entrance or boat ramp may be miles away. For a state list, search **Arizona** in **Library → Outdoor skills**.
- **Fishing** and **Foraging** — Choose a fish or plant to see amber squares. Each square spans half a degree and contains at least one sampled observation. Blank areas can also contain the species. Use the scientific name to look it up in Wikipedia. Never use a map or AI response to decide whether something is safe to eat.
- **Weather radio** — Search by county or transmitter. Tune a separate NOAA weather radio to the listed frequency. Reception and outages are unknown offline. The state lists are also under **Library → Emergency planning**.

To see where a species’ range ends, select **USGS range**, choose **US overview** and turn on **Satellite**. The pink boundary below shows the historical range of mule deer. It can help you choose a region to explore. It cannot tell you whether animals are there today.

![Wildlife options and the pink mule deer range boundary across the western United States over satellite imagery](docs/screenshots/wildlife.png)

#### Find public land in a wildlife range

Try “Nearby place to hunt white tail deer” on the Ask page. Choose **Ask AI** to read a summary and reference passages, or **Find on map** to explore nearby areas. You can also enter the question in **Navigation → Find nearby**. Fieldbook checks for land reported open that overlaps the historical white-tailed deer range. It searches within about 50 miles (80 km) of your GPS position, route start or map center. Select a result to find the closest reachable road crossing from your starting point. Fieldbook sets **To** to that estimated crossing and plans the route. In Drive, Walk and Bike modes, estimated times to mapped road crossings appear first. Results without driving estimates show straight-line distance to the overlap. Check current access and hunting rules separately.

#### Get directions to public land

Turn on **Public land** and zoom in until the boundaries appear. Open **Map legend** to see who manages the land. Green marks federal land, blue marks state land and purple marks local or territorial land.

Hold the pointer over a parcel. The cyan shading and dashed outline show which area you selected. The pop-up lists its name, owner and reported access. In this example, Kofa National Wildlife Refuge is marked **Restricted**.

![Kofa National Wildlife Refuge highlighted in cyan with a dashed boundary, a restricted access notice and two directions options](docs/screenshots/public-land.png)

- **Closest entry** uses your starting point or GPS location. Fieldbook compares estimated travel times for your selected mode to nearby road crossings and tries the fastest first. Moving the pointer within the same parcel won’t change the search.
- **At hover point** uses the spot under your pointer. If it’s off-road, the route may end up to 1.9 miles (3 km) away. Choose **Show gap** to see the distance left to the pin.

A mapped crossing may have a locked gate or no legal entrance. Boundaries are approximate, cover records of at least 1,000 acres and may omit private parcels. Check access, permits, closures and local rules with the managing agency before you go.

Use **Settings → Data updates → Update outdoors** online to refresh maps, station and refuge directories, and their search index. Keep the drive connected. After success, quit and reopen Fieldbook. A refresh gets the configured sources again. Historical maps retain their original dates, and the short Fieldbook checklists change with app releases.

### Find a place nearby

**Try finding camping supplies before you leave town.** You can do this without GPS or an internet connection.

1. Open **Navigation** and select your starting address in **From**.
2. Expand **Find nearby**, type “camping supplies” and choose **Route start**. Click **Find**.
3. Match the letters in the list to the pins on the map. Choose a store to set it as **To**. Check the street address and pin, then click **Plan route**.

![Find nearby results for camping supplies around downtown Phoenix, with store addresses and matching lettered pins on the map](docs/screenshots/find-nearby.png)

To search around your current GPS position, choose **GPS or route start**. To look ahead, zoom in on the next town, choose **Map center** and click **Find** again. You can also start on **Ask** by typing “nearest place to buy camping supplies” and clicking **Find on map**.

Fieldbook searches within a straight-line radius of about 25 miles (40 km) and ranks reachable matches by estimated travel time. Drive, Walk and Bike each use their own routes and times. Results show estimated time and route distance. Estimates use the offline road map without live traffic. “Near” means the street is a landmark, not a confirmed address. Open **Place details** in the stop list for available hours, contact information, services and accessibility. Offline listings can be incomplete or outdated. They can’t confirm current hours, stock or emergency services.


### Plan a trip by street address

1. Open **Navigation** and choose **Drive**, **Walk** or **Bike**. If you can’t see the address boxes, use the button beside **Plan a route** to show the left panel and scroll to the top.
2. Start typing the house number and street in **From**. Add a city and state or ZIP code to narrow the suggestions. Choose a match. Repeat in **To**. For a short drive in Flagstaff, Arizona, try **300 W Aspen Ave 86001** and **1 E Route 66 86001**.
3. Check both numbered pins. Click **Plan route** to see the distance, estimated time and directions. Click any direction to zoom in on that turn.

![Planned drive between 300 W Aspen Ave and 1 E Route 66 with both saved street addresses and numbered pins](docs/screenshots/address-route.png)

**Can’t find an address?** Try a street number and ZIP code, a landmark or two streets that cross. A ZIP code alone shows roughly the center of the area. Check that the pin is near the entrance you want. If the route stops short, look closely at the last stretch.

Fieldbook may find an address even when the drive lacks roads for part of the trip. Offline maps can’t tell you about current closures. Check access before leaving and carry a paper map and compass.

### Route preferences

- In **Drive**, choose **Balanced**, **Least highways** or **Most highways**. These preferences can change the distance and travel time. A highway may still be necessary. **Avoid 4WD roads** works with all three.
- In **Walk**, choose **Standard** or **Least elevation gain**. Fieldbook compares the total uphill climb of available paths between each pair of stops. A flatter walk can be longer. Elevation is a coarse estimate, so short climbs may be missed. If terrain data is missing or there is only one route, Fieldbook keeps the standard walk and shows a message.
- For a bike ride, choose **Direct**, **Quiet** or **Shortest**. **Quiet** favors quieter roads and bike paths, which may add distance.

Changing a preference recalculates the displayed route. Saved trips remember your choices.

![A San Francisco walk with Least elevation gain selected and an estimated 230 feet of climbing](docs/screenshots/walk-gain.png)

### Add stops, save and print

![Dragging the route toward a new stop in Flagstaff. Dashed lines connect the proposed stop to the original endpoints.](docs/screenshots/route-drag.png)

- **Add a stop on a specific leg.** Press and hold the blue line between the two stops for about half a second. When **Release to add a stop** appears, drag to the new location. The dashed lines preview the change. Release to recalculate or press **Esc** to cancel the edit.
- **Remove a stop.** Click **×** beside a **Via** stop to recalculate without it.
- Drag a numbered map pin to move the start, destination or any stop. Release to recalculate a planned route at the current zoom. Press **Escape** to cancel. Moving a GPS start or a named place turns it into a fixed coordinate for this trip. Hold **Space** while dragging to pan from a pin.
- To add a stop, fill in **From** and **To**, then click **Add stop**. Search or click **Choose on map**. Add up to eight stops. Use **Earlier** and **Later** to change their order.
- Drag the three-line handle on the right of a location. The blue line shows where it will go. Drag **From** below **To** to swap a two-stop route, or move any intermediate stop. Fieldbook recalculates a planned route automatically.
- For an unnamed address, Fieldbook uses the house number and street in the route planner, on the map and in spoken directions. Search results still show the city and state.
- To name a stop or destination, click its bookmark, enter a name such as **Emissions station** and choose **Use for this trip**. To undo it, clear the name and choose **Restore original name**. After you start driving, replan to hear the new name.
- To reuse the name on future trips, click the bookmark beside the location. Check the location and coordinates in the dialog, enter a name and click **Save place**. Under **Saved places**, choose **From**, **To** or **Via** to reuse it on any compatible computer with this drive.
- Choose **Save trip**, give it a name, then choose **Open trip** on any compatible computer to load its stops and blocked areas. **Import JSON** opens older trip files. **Export JSON** makes a separate copy. Saved danger zones depend on which drive you’re using.
- Choose **Print** or press **Command–P**. You’ll get an overview, close-up street maps at both ends and step-by-step directions.
- To start another trip, scroll to the top of the left panel and click **Clear**.

### Avoid a blocked road or area

Open **Danger zones**. Choose **Block road** and click the obstruction on the map. Check that the suggested route goes around it.

![Danger zones expanded beside the Aspen Avenue route with the satellite layer enabled](docs/screenshots/address-zones.png)

For a larger area, choose a shape and click **Block area**. Drag a **Rectangle**, draw **Freehand**, or choose **Polygon**, click each corner and select **Finish**. To move the map while drawing, hold the space bar and drag.

Check the red outline. Click **Save zone** and give it a name. A checked zone applies to future driving, walking and biking routes on this drive. Uncheck it to allow travel through the area again. Changes stop guidance and clear directions, so click **Plan route** again.

If Fieldbook won’t accept a shape, try a smaller area or fewer corners. You can use up to ten areas at once, including ones you haven’t saved.

**Plan a route in full screen**

In the regular routing view, open **Saved places** and check **Show in full screen** for up to two destinations. Uncheck one to make room for another.

In full screen, tap the route arrow beside the ETA. The arrow is available even before you plan a route. The panel opens in **Drive** each time. To change modes, tap **Walk**, **Bike** or **Compass** before choosing a destination. Tap a saved place to start a trip from your GPS location. If Fieldbook is waiting for GPS, leave the panel open. The trip starts automatically when the signal returns. Close the panel to cancel the request.

Tap the keyboard to enter **From**, **To** and optional **Via** stops, then tap **Plan route**. Leave **From** blank to use GPS. When the route is ready, the panel closes and guidance starts in full screen.

The ETA panel stays visible in both map views. Tap the red **End route** button with the crossed-out arrow to stop guidance and clear the route and stops without leaving the map. An ended route won’t resume when you reopen Fieldbook. In full screen, the route arrow returns so you can plan another trip. The gas and ATM buttons are dimmed until you can add a stop.

During live driving guidance, tap the **⛽ gas pump** beside the ETA to add a station as your next stop. This works offline even with Places turned off. Fieldbook looks up to 10 miles ahead or as far as your next stop, within half a mile of the route. It checks driving distance and detour for up to three candidates and keeps your remaining stops in order. If none qualifies, your route stays unchanged. The full-screen button is at the bottom right. The offline map cannot confirm fuel availability or opening hours.

During driving guidance, tap **🏧** beside the ETA or say **“Hey Map, add an ATM”** to route to a nearby ATM ahead and keep the remaining stops. You can also say “Hey Map, I need money” or “Hey Map, I need cash”. If Fieldbook confuses “cash” with “gas”, try “money”. The offline map cannot verify hours, access or cash availability.

The **ATMs & banks** layer and nearby ATM search include banks and credit unions. 🏧 means **ATM confirmed**. Fieldbook counts explicit ATM listings and drive-through branches as confirmed. The details show when this is inferred from a branch drive-through, which can be a teller lane. 🏦 means **ATM unconfirmed**. You can choose those branches manually. Automatic ATM stops use only confirmed results. Locations marked as having no ATM are excluded.

## Map layers

### Navigation voice commands

In **Settings → Navigation**, choose a wake phrase such as “Computer” and select **Save**. The drive remembers your phrase. **Use default** restores “Hey Map”. Tap the microphone in the ETA panel and allow microphone access, even without a planned route. Blue means listening is on. Listening works while Navigation is visible, including full screen. It pauses when you leave Navigation. Tap the microphone again or say “Hey Map, stop listening” to switch off. While listening, Fieldbook keeps Whisper loaded and checks short, overlapping audio segments locally. No pause is required after the wake phrase. Loud music or other voices can interfere with recognition. Audio stays in memory. Commands are in English regardless of the directions language.

Use your chosen phrase in place of “Hey Map” in these examples. Say “Hey Map, show restaurants” in one phrase or say “Hey Map” and wait for the pulsing microphone before continuing. It stays visible for five seconds while waiting for a command and flashes briefly after a combined phrase.

“Take me to” and “navigate to” use your selected travel mode. You can also say “walk to”, “bike to” or “drive to” to specify a mode.

With the offline embedding model installed, Fieldbook can also recognize other ways of asking for these actions. Try “Hey Map, where can I get a latte?” for Cafés or “Hey Map, follow my location” to recenter. Say one command at a time. If the match is unclear or the model is unavailable, try the wording in the table.

“Hey Map, I’m almost out of gas” shows gas station markers and keeps your route. To add a stop during driving guidance, say “Hey Map, I need gas.”

| Say after “Hey Map” | What happens |
| --- | --- |
| “Show restaurants” or “Hide restaurants” | Toggle a Places category. Try “Show ATMs” or “Show gas stations” too. |
| “Take me to the nearest Starbucks” | Start guidance to the matching business with the shortest estimated travel time from GPS. Fieldbook searches offline within 40 km (25 miles). If several branches match, say “nearest” or “closest” to choose one. |
| “Take me to the nearest hospital” or “Take me to the nearest emergency room” | Search mapped facilities. The second request requires an explicit emergency department or emergency service listing. The map may route to the campus and cannot verify the entrance or current availability. |
| “Go home” or “Take me home” | Route to your saved **Home** in the selected mode. “Drive home”, “walk home” and “bike home” select the mode explicitly. |
| “Navigate to Work” | Start guidance from your GPS position to a uniquely named saved place. End any existing route first. |
| “Clear places” | Hide all selected categories. |
| “Show photos” or “Hide photos” | Toggle the saved NAIP aerial imagery. |
| “Turn on elevation” or “Turn off satellite” | Toggle a map layer. Near infrared, public land and wildlife also work. |
| “Zoom in” or “Zoom out” | Change the map scale. |
| “Recenter the map” | Resume GPS following and automatic zoom if enabled. |
| “North up” or “Direction up” | Change the map orientation. |
| “Show speedometer” or “Hide speedometer” | Toggle the speed dial in full screen. |
| “I need gas” | During driving guidance, add a nearby gas station as your next stop. |
| “I need money”, “Add an ATM” or “I need cash” | During driving guidance, add a nearby ATM as your next stop. |
| “Stop listening” | Switch off the microphone. Tap it to listen again. |

### Show places on the map

In **Navigation → Layers → Places**, select one or more categories, such as gas stations, restaurants, groceries and **ATMs & banks**. Say “Hey Map, show ATMs” or “Hey Map, hide ATMs” with voice commands enabled. Zoom in to a neighborhood to see individual markers. Pan to explore another area. Select **Places** again to collapse the choices while keeping markers visible. **Clear all** turns them off. In full screen, use the round **Places** pin above the ETA. The red badge counts selected categories. Full screen shows larger place icons and names where space allows. Tap an icon for details. When stopped, tap a name in full screen or choose **Rename** in the details card to correct that location on this device. **Restore original** removes the correction. Tap a large tile to add that category or tap a checked tile to hide it. The picker closes after each tap and keeps your other selections. **Clear all** hides the markers and **Cancel** keeps your current selection.

![Gas stations and restaurants along Bell Road with both categories enabled in Places](docs/screenshots/map-places.png)

Hover over a marker for its name or select it to see the available address. Choose **Set destination** or, with a route already set, **Add stop** to insert it before the destination. Plan the updated route. Fieldbook combines matching OpenStreetMap and Overture listings in search results and on the map. The original records stay in the offline databases. A store and its pharmacy can appear separately, so you can still search for the pharmacy. Some locations may be missing, and a marker does not confirm current hours or availability.

In **Navigation**, drag the map to move around. Scroll or pinch to zoom. Click **Fit** to bring the trip back into view. Choose **Hide controls** for a larger map.

The offline map shows larger roads with wider strokes. Zoom in to see buildings, parking aisles, one-way arrows, rail crossings, bridges and dashed tunnels. Brown dashes indicate unpaved surfaces. Red dashes mark roads tagged private or restricted, including motor vehicle restrictions. Check posted signs for the rules that apply. The **Base map legend** below the map shows these markings during planning and live guidance. It hides in full screen. Select the heading to collapse or expand it. Coverage depends on local OpenStreetMap data and the map pack version.

When guidance is off, zoom in and hover over a building to see mapped addresses inside its outline. Click or tap the building to choose an address and set the start or destination. With both endpoints set, **Add stop** inserts a waypoint. If no address matches, the selected map coordinates are used.

In **Places**, select **Water sources**, **Emergency services**, **Road obstacles** or **Trails and shelters**. Select a marker to inspect it or route to it. A mapped spring, well or reservoir does not establish potability. A mapped gate or shelter does not guarantee access. Check current conditions locally.

Use **Layers** to add imagery or terrain over the roads. Move **Opacity** toward zero to reveal the base map.

| Layer | What it shows |
| --- | --- |
| **Satellite** | A broad view from 2004 and more detailed pictures from 2021 where available. Check the label to see which view you’re looking at. |
| **Elevation** | Shaded terrain and approximate contours in feet or meters, according to your unit setting. The legend shows the interval, elevation range and estimated height at the center. Every fifth line is bold. New maps use USGS terrain with roughly 10 m sample spacing at close zoom. Wider views use averaged heights. Peak markers come from separate map records and may differ from the terrain. |
| **Aerial photos** | Detailed USDA NAIP aerial photos you’ve saved on this drive. The date you saved a photo can be years after it was taken. |
| **Near infrared** | Brighter areas reflect more light that’s invisible to the eye. This view can’t show heat or provide night vision. Turn it off to return to color. |

Map data © OpenStreetMap contributors, ODbL, via Geofabrik. See [map and photo credits](NOTICE.md).

### Save aerial imagery

While online, find the area in **Navigation** and expand **Save high-resolution aerial imagery**. Photos are available for parts of the lower 48 states.

![Aerial imagery controls above the route between the two street addresses](docs/screenshots/address-aerial.png)

1. Finish or cancel any danger zone you’re drawing. Choose **Select area** and drag a rectangle.
2. Check the estimated space. If it’s too much, select a smaller area. Name the area and click **Download**. The photo provider receives the location you selected. The name stays on your drive.
3. Leave Fieldbook open. Blue squares show what’s still waiting. Photos appear as they’re saved. A large area can take hours and use tens of gigabytes.
4. Once it finishes, turn off Wi-Fi, click the saved name and turn on **Aerial photos** to check your photos.

An unfinished download can resume when you reopen Fieldbook. **Stop** keeps it paused. Choose **Restore unfinished area → Download** to continue. If progress stops, open **Recent download errors**.

**Back up your photos before choosing Start over.** It sets aside photos and unfinished downloads in the selected area, including photos shared with other saved areas.

## GPS and compass

### Live GPS and voice

Use a compatible USB GPS receiver such as the [Adafruit #4279](https://www.adafruit.com/product/4279). You’ll need room to plug in both the drive and the receiver. Use a cable that carries data as well as power.

1. Plug in the receiver before or after opening Fieldbook. You can leave Settings closed. It checks the saved port first. If that port is missing, or this is your first connection, Fieldbook checks a single available USB serial port. It tries common speeds and remembers the port and speed on the drive once it receives GPS data, even before a satellite fix.
2. If several ports are available or the receiver does not connect, open **Settings → Navigation → GPS receiver → Troubleshooting**. Choose the **USB serial port** that appears when you plug in the receiver, set **Baud rate** (usually **9600**) and click **Connect**. **Disconnect** forgets the receiver and pauses automatic connection across restarts until you click **Connect**.
3. Wait outside with a clear view of the sky. Look for a blue marker in **Navigation**. It becomes an arrow when Fieldbook has a direction of travel. Leave **From** blank to start at your current position. Choose a destination and click **Plan route**.
4. Before leaving, plan a short route from your location with Wi-Fi off and listen for the first instruction. Check your computer’s volume if you hear nothing.
5. Guidance starts automatically when a driving, cycling or walking route and a fresh GPS fix are available. You can plan with a fixed start first and connect GPS later. The map shows estimated arrival in your device time zone, time remaining and distance to the end of the mapped route. These update with GPS progress. Estimates use planned travel times without live traffic or scheduled breaks. They disappear when the fix goes stale or you leave the route. During driving guidance, a speed limit sign appears at the top right when the current route segment has a mapped limit. It follows your distance units. Limits may be missing or outdated and may omit temporary or conditional restrictions. Follow roadside signs. Keep Fieldbook open and the computer awake. Use the computer’s volume or mute keys for sound. Clearing the route or reaching the destination ends guidance.

Click the **N** compass on the map to switch between **North up** (default) to keep north at the top and **Direction up** to keep the road ahead at the top during guidance. Fieldbook smooths out minor bends. The compass also works in full screen. Its red tip points north.

Without a route, the map follows your GPS position. Pan to browse freely. Tap Recenter or say “Hey Map, follow my location” to resume following.

During guidance the map moves under the GPS arrow near the bottom center. The zoom and **Fit** buttons hide. Driving guidance starts at street level. **Settings → Navigation → Automatic zoom** is on by default. It zooms out gradually at higher speeds and back in before a turn. Turn it off to keep a steady zoom while driving. Scroll or pinch to set your own zoom. To resume following after panning or restore automatic zoom after zooming manually, tap the blue arrow below the full-screen button at the bottom right of the map or say “Hey Map, recenter the map” with voice commands on.

### Read the guidance display

![Full-screen guidance with lane arrows, the compass below the turn panel, layer and stop buttons above the arrival estimate and a speed limit sign at top right](docs/screenshots/gps-guidance.png)

In this example, the white arrows show the two lanes you can use for the right turn. The shaded arrows show the other lanes. The **1,000 ft** is the distance to the right turn. The smaller **Then** row tells you to expect a left turn **1.24 mi after that**.

For a U-turn, look for the curved arrow in the recommended lane. The smaller **Then** row also uses a U-turn arrow when the following maneuver reverses direction.

![A white U-turn arrow in the recommended lane and three shaded straight arrows on the approach to West Deer Valley Road](docs/screenshots/uturn.png)

In **Walk** mode, Fieldbook can suggest a sidewalk at the start or when two turns go the same way. The suggestion helps you line up for the next turn and avoid extra crossings. It does not confirm a sidewalk exists or tell you to cross.

Zoom to street level in **Walk** mode to see striped crossings drawn across the road. Stripes mark mapped pedestrian crossings, including those without confirmed pavement markings. A small striped badge marks a pedestrian signal or call button when only its location is known. Older offline maps may lack these tags. Coverage varies. Standard walks favor sidewalks and footpaths. When a similar route uses a mapped crossing and reduces walking on the roadway, Fieldbook can choose it. Least climb still prioritizes elevation gain.

At street-level zoom, look for red **STOP** signs and traffic lights along your driving or cycling route. On a driving or cycling route, a stop sign marks the approach in your direction of travel. Walk mode and map browsing show nearby controls for all approaches. Compass mode hides them. Nearby signal heads within 30 meters share a symbol. All three colors appear together because the map does not know the current signal phase.

The turn banner and spoken directions can say “At the next stop sign, turn left onto Pine Street” or “At the next light, turn right.” If there’s another stop sign before your turn, you may hear “At the second stop sign.” The banner still shows the distance. When the approach is unclear, Fieldbook uses distance alone. Offline maps can miss signs and signals. Always follow posted controls.

In **Settings → Navigation**, **Prefer easier parking entrances and exits** is on by default for driving. The first route appears while Fieldbook checks parking in the background. If you start driving before those checks finish, Fieldbook keeps the active route. Opening Navigation starts the offline engine so later trips and detours can reuse map data in memory.

For a left entrance without a mapped dedicated turn lane, Fieldbook looks for a nearby right entrance or a left entrance with a dedicated lane. When leaving a lot, Fieldbook prefers a right turn or a left at a mapped traffic light. If leaving a stop would require a nearby U-turn, Fieldbook also checks other mapped exits. For a business pin on a divided road, it can use a matching storefront and parking aisle when the name and street address agree. It keeps the original route if no suitable alternative is found. Uncheck the option in **Settings → Navigation** to use the usual approach.

Guidance announces the place name when available, including intermediate shopping stops. For a short approach, the stop announcement can follow the preceding turn in the same prompt. When a driving route enters a mapped parking lot, guidance treats the entrance as the arrival point. At an intermediate stop, the next leg remains available when you leave. For a roadside stop, listen for the side of the street and remaining distance. Fieldbook leaves out the side when it cannot determine it. A store pin on the street may have no mapped parking entrance.

On long stretches, guidance announces the next maneuver at 2 miles and 1 mile, or 2 km and 1 km, on local roads as well as highways. It skips milestones you’ve already passed and avoids repeating a rounded opening instruction. Driving guidance then gives a closer reminder, usually at about 1,000 feet or 300 meters. For mapped ramps or speeds of about 45 mph (72 km/h) or faster, the reminder moves out to half a mile or 500 meters. At lower speeds, you may also hear reminders at 500 and 200 feet (150 and 50 meters in metric). Fieldbook skips an extra reminder unless it expects at least seven seconds before the final cue. A short approach can use one of these distances as its first reminder. On highway ramps you’ll hear a short cue such as “Take the ramp on the right now” just before the split. The full exit details stay on screen. Closely spaced maneuvers can share one instruction. The first instruction plays even while parked. Fieldbook uses GPS speed or estimates speed from progress along the route. It holds reminders when the receiver reports a standstill and skips them if fewer than five seconds remain before the turn cue. For turns a few seconds apart, the router can give both instructions together. When offline map data identifies recommended lanes, the guidance panel shows lane arrows from left to right and highlights the recommended lanes. For two close turns, Fieldbook can suggest one of several equally recommended turn lanes based on the direction of the second turn. This is an estimate when the map lacks lane connections. Listen for lane advice on approach and at motorway splits. Repeated identical lane reminders are suppressed. Always follow posted signs and lane markings. The final driving cue comes earlier at higher speeds. Fieldbook uses the last five seconds of approach speed so slowing down doesn’t delay the instruction. It aims to give about 3½ seconds of notice at your approach speed for street turns, increasing to 4 seconds on sustained faster approaches to left and right turns. For ramp splits it aims for 2 seconds. Fieldbook allows for GPS updates and speech startup and limits the cue to roughly 400 feet (120 meters) ahead. Stopping clears the speed history. At low speeds, a street turn still gets about 50 feet (15 meters) of notice. Actual timing varies with GPS accuracy and playback delay. Fieldbook repeats the maneuver without a distance, for example “Now, turn left onto Pine Street.”

During guidance, the desktop app keeps the display awake in both map views. Normal display sleep resumes when you minimize the app, end the route or arrive at the final destination. Browser mode requests the same behavior when the browser supports it.

With guidance active, completed sections turn gray and the remaining route stays blue. After a shopping stop, wake the laptop and wait for a fresh GPS fix. Guidance resumes automatically when it can match your location to the current leg. If you quit during an unfinished trip, Fieldbook restores the start as a fixed GPS pin so the route can load before the receiver reconnects. After you reach the final destination, the route stays on screen for review until you quit. It won’t reopen or start guidance next time. Named trips and saved places are unchanged.

### Directions language and units

![Navigation settings with language, units, automatic zoom, road preferences and voice commands](docs/screenshots/settings-navigation.png)

Choose **Settings → Speech → Speech and navigation language** for both written and spoken directions. Choose miles and feet or kilometers and meters separately under **Settings → Navigation → Units of measurement**. Switching languages keeps your units. The offline router provides English (the default), German, Spanish, French, Italian, Dutch and Portuguese directly. Fieldbook remembers the language on this drive. Switching languages recalculates an open road or trail route.

The other 44 languages are marked **AI**. Once a route is planned, Fieldbook translates the full list offline in the background. The counter shows how many turns are ready. Guidance does not wait for translation. Upcoming turns get priority, and any cue that isn’t ready plays in English. The English text stays alongside each translation so you can check it against the map. AI can misinterpret turns or road signs. Replanning clears the old translations.

The **Language and voice** button in Navigation opens the same Speech settings. One voice reads the whole instruction, including the street name. Fieldbook expands numbered street names for speech and keeps the original spelling on the map. If the computer lacks that voice, you can still follow the written directions.

If the location is more than ten seconds old, wait for a fresh reading before planning. Spoken instructions pause if the receiver goes five seconds without a new position.

### Speech and optional Piper voices

In **Settings → Speech**, choose the language you want to customize. Your choice applies to both spoken directions and **Tools → Translate → Listen** whenever they speak that language. Changing the language updates navigation immediately. Browsing voices leaves the saved voice unchanged. The translation target stays independent. Each language has its own saved choice on the drive. If a translated direction falls back to English, Fieldbook uses your English voice.

**System** uses voices installed on the computer. Under **All accents**, choose **Automatic** for the default or pick a specific voice. On macOS, Fieldbook hides novelty voices and prefers Premium, then Enhanced, then standard voices. Restart Fieldbook after adding a system voice.

**Piper** is bundled with Fieldbook on macOS, Windows and Linux. Its speech engine and audio tools run from the drive. Download a voice pack once while online and use it offline on the other computers you use with that drive.

1. Select a supported language in **Settings → Speech** and choose **Piper** as the speech engine.
2. Choose **Accent** and **Voice pack**. Cori is one named voice. In a pack like VCTK, **Speaker** identifies a particular voice within that pack. For Irish English try VCTK speaker 97. For Indian English try VCTK speaker 87. Both use the same pack.
3. Check the size and select **Download pack**. Fieldbook downloads the model and its configuration from Hugging Face, verifies them, and saves them in `Archives/Voices/Piper`. You can cancel a download. Downloading leaves your saved voice unchanged. Packs travel with the drive and work without an internet connection.
4. Browsing installed voices plays short samples. Select **Use this voice** to save the choice shown under **Preview only**. Use **Preview voice** to repeat it. You can preview voices between navigation prompts. The next prompt interrupts the sample. Stop live guidance to play a translation. Test the voices offline before you travel.

### Listen to library text

Choose **▶ Listen** on a search passage, AI answer, article, or book. Highlight text first to hear only that selection. **Listen from here** starts at the matching passage in a document. In the PDF viewer, **Listen to page** reads the current page or selection. Scans without a text layer need an extracted text version.

English passages use your saved English voice regardless of the navigation language. Translated answers use their own language. Reading stays offline and stops when you leave the text, press **Stop**, or a navigation prompt interrupts.

Whisper listens for map commands independently of Piper. Fieldbook starts loading the selected Piper voice when you plan a route. During quiet GPS updates it prepares the next turn in memory. Only the current instruction can play, and GPS determines when it is due. Guidance skips a stalled Piper prompt if playback has not started within three seconds. GPS reception, computer load and audio devices can still affect timing.

If your selected voice is unavailable, Fieldbook keeps your choice and reports the problem. Follow the written directions until you restore that voice or explicitly choose another one. **System → Automatic** lets Fieldbook pick an available system voice. Voice changes affect speech output only. Dictation and wake phrases use separate microphone settings.

### If you miss a turn

Fieldbook waits for 10 seconds of off-route GPS fixes before recalculating offline from your latest position. Returning to the route during that time cancels the recalculation. If you leave the new route, the same 10-second check starts again. The new blue route visits the remaining stops in order and keeps your original destination, travel preferences and exclusions. Directions and arrival estimates update automatically. If no new route is available, Fieldbook keeps the previous route and retries after 30 seconds if you remain off course. Stop somewhere safe to review the map.

### Compass legs

Choose **Compass** to see the straight-line distance and direction between two known places. Enter your start and destination, clear any roads or areas blocked for this trip, and turn off saved danger zones. Remember to turn them back on before planning another road trip.

Use **magnetic north** with a regular compass. If your compass already corrects for the difference between magnetic and true north, use **true north**. Straight lines can cross rivers, cliffs or private land. Check the terrain first. Compass routes have no spoken turns.

## Sky

Open **Sky**, type an address or town, click **Find** and choose a match. To try the example below, enter **801 SW 10th Ave 97205**. With a connected receiver, choose **Use GPS** for your current location.

![Sky address search showing 801 Southwest 10th Avenue in Portland](docs/screenshots/sky-find.png)

### Sunrise, sunset and Moon phase

**Sun & Moon** shows rise and set times for the selected date and location, with daylight remaining from the selected time until the end of that day. The Moon’s phase and illuminated percentage also follow the selected time. If the Moon doesn’t rise or set on the selected date, **Tomorrow** shows the time on the following day. **No event** means the Moon skips that event on both days, or the Sun skips it on the selected date. Choose UTC or the device’s time zone. Times assume a level horizon.

![Sun and Moon times, daylight remaining and lunar illumination for Portland alongside the horizon chart](docs/screenshots/almanac.png)

### Find north using Polaris

Choose **Horizon**. Under **Find an object**, select **Polaris** and click **Center object**. Follow the dashed line down to the direction along the bottom. Polaris is close to true north. In this Portland example, it’s about 46° above the horizon.

![Horizon chart centered on Polaris with a dashed line to north](docs/screenshots/sky-address.png)

- **Horizon** shows the direction to face along the bottom and how high to look along the side. Drag or use the arrow keys to look around. Click a named star to see its direction and height.
- **Overhead** shows the whole sky. The center is directly above you. The horizon is the outer edge. Point the top of the chart toward true north. East appears on the left.
- **Now** follows the clock. Change the date or step forward or back an hour to preview the sky at another time. Click **Now** to return to live viewing.
- **Local time** follows your computer’s time zone, even for a distant address. **UTC** uses the same clock worldwide.
- **Red light** dims the whole Sky page. You can also show or hide names and constellation lines.

Check the location and time if the sky looks wrong. Hills, clouds and daylight can hide objects. The chart helps you find directions from a known place. It can’t tell you where you are from a star sighting.

## Tools

Choose **Tools** to translate a message, send or receive Morse code, or convert measurements. Choose **All tools** to return. In Ask, you can also type “Open Morse code” or “Open Translate”.

![Tools home with Translate, Morse code and Unit converter](docs/screenshots/tools.png)

### Translate offline

Choose **Tools → Translate**. Type, paste, dictate or use **Read photo**. Check the detected language and any recognized text, select a target, then click **Translate**. Choose the source manually for short phrases or when detection is uncertain. Each passage can contain up to 1,200 characters.

![English to Spanish translation of a question about a campground, with Dictate, Read photo, Listen and Reply](docs/screenshots/translate.png)

**Dictate** uses the microphone. Stop recording and correct the text before translating. **Listen** uses the target language’s voice from **Settings → Speech**. Choose a system voice or download a Piper pack and test it offline before leaving home. **Reply** clears the text and reverses the languages for the next speaker. The swap button puts the translation back in the input. **Use in Ask** copies a short translation to the question box without submitting it. **Save to Personal** lets you choose a page for both versions.

Ask detects the language of longer questions automatically. For short questions choose **Settings → Ask language**. Library searches use an English translation when available. Ask AI translates the answer back and keeps the English version available. Original sources stay in their original language. Use **Translate** beside a result or **Translate selection** while reading a library passage.

Translation is approximate. Check technical terms, names and numbers against the source. Basic translation uses the existing Qwen model. The [optional TranslateGemma model](docs/translation.md) improves translation and adds about 2.49 GB.

### Morse code

1. Select **Encode** and type a message. The dots and dashes appear below. In **Decode**, enter dots and dashes with spaces between letters and a slash between words.
2. Choose **Playback (WPM)** and press **Play** to hear the beeps. **Repeat until stopped** loops the message. Press **Stop** to finish.
3. To share a position, use **Insert live GPS** or **Insert map center** in Encode mode. Check the coordinates shown first. The map center may be far from your actual location. A position stays fixed during repeats.

![Morse encoder with MEET AT CAMP 6, coordinate controls, receive speed and playback options](docs/screenshots/morse.png)

### Listen to Morse

Select **Listen to Morse** and grant microphone access. Fieldbook switches to Decode and appends letters as it hears a steady tone. Clear the message first to start fresh. **Stop listening** or leave the tool to release the microphone. The recording is not saved.

![Decoding the same Morse message with the microphone and receive speed controls available](docs/screenshots/decode.png)

**Receive speed** is independent of playback. **Auto** estimates 5–30 words per minute from the opening tones and gaps. Early letters may change. If a short message looks garbled, stop and select the sender’s speed to reinterpret the last timing pattern before editing or recording again. Use a single clear tone around 300–1,200 Hz. Speech, competing tones and uneven spacing can cause errors.

### Unit converter

Choose a measurement, enter an amount and set **From** and **To**. The result updates immediately. Choose **Swap units** to reverse the direction. Available measurements include length, volume, mass, temperature, area, speed, pressure and energy.

![Converting 17 US gallons to liters in the Unit converter](docs/screenshots/units.png)

In Ask, try “Convert 17 gallons to liters”. Fieldbook runs the conversion locally without loading a language model. Choose **Open unit converter** to change the numbers. Specify Imperial gallons when needed. Plain gallons mean US gallons.

## Continue on another computer

Quit Fieldbook and eject the drive before moving it. Open Fieldbook on the next computer to pick up your last tab, reading position, map view, unfinished route or Sky chart. Recheck conditions. Guidance resumes automatically once the route is ready and Fieldbook has a fresh GPS fix. The last known GPS position is a reference only. Wait for a live fix before navigating.

Open **Ask → History** to revisit questions, AI answers, searches and articles. **Settings → Clear history & session** removes this activity and the current session. Named trips, bookmarks, Personal drafts and preferences remain. Drafts stay inside Personal. Unlock it to continue editing if you use password protection.

**Privacy** — Anyone with the drive can read activity, saved places, trips, and the last known GPS position outside Personal. Keep the drive and its backups private.

## Settings

Your appearance and unit preferences travel with the drive. Under **Appearance**, choose **Auto** to follow your computer’s light or dark setting. Choose **Light** or **Dark** to keep one appearance all day. Under **Navigation**, choose miles and feet or kilometers and meters for maps, spoken directions and printouts.

![Settings for Ask language, photo analysis and appearance](docs/screenshots/settings.png)

### Upgrade elevation on an existing drive

New full builds include nationwide USGS elevation. On an existing drive, open **Settings → Data updates → High-resolution US elevation**. Select a state, the District of Columbia, or **Nationwide**. Review the estimated transfer and free space before choosing **Download and build**. You can also choose an area when selecting elevation under optional Fieldbook updates. Checking for updates alone never starts a download.

Fieldbook downloads source files in batches and builds the map on your computer. You can add states one at a time. Neighboring states share some source files, so later downloads may be smaller than the estimates. Fieldbook keeps the original terrain outside downloaded coverage. Choosing **Nationwide** later reuses installed states and retires the original terrain after verification.

A first nationwide installation transfers about **490 GB** and needs **40 GiB free** on the drive. Use an unmetered connection and keep the computer awake and connected to power. Choose **Pause build** to stop. Select the same area and choose **Resume build** to continue. If you queued this with an app update, it starts after the new runtime passes validation. Reopen Fieldbook to see newly installed terrain immediately.

### Update Fieldbook

Drives prepared with an updater-enabled release have **Settings → Fieldbook updates**. Earlier drives need a fresh preparation on an empty drive. Back up personal files before replacing a drive.

Fieldbook checks GitHub and supported data providers in the background once a day while open. Offline use continues normally. Choose **Weekly**, **Every startup** or **Manual only** to change the schedule. **Check now** runs a check immediately.

**Stable** offers newer stable releases. **Preview** also offers newer previews, even when you have a stable version installed. The initial choice matches the installed release. Fieldbook keeps your selection on the drive. Changing channels never downgrades the app.

1. Select **Review update** in the banner. Keep all installed platforms, choose **This computer only**, or select a combination. The computer preparing the update must stay selected. macOS includes both Intel and Apple silicon. The download and space estimates adjust to your choices and include the shared tools. Review the required data changes too. Some changes can rebuild an index locally. Others require additional downloads.
2. The number on **Settings** counts available optional updates. Check the ones you want. These start unchecked and can be downloaded even when Fieldbook itself is current. A source with no quick version check can still be refreshed under **Data updates**.
3. Select **Download and prepare**. Keep the drive connected. If interrupted, check again and retry to reuse verified archives and resume partial downloads. The working runtime stays in place if preparation fails.
4. Choose **Restart now** or **Later**. Later applies the update at the next launch. Keep the drive connected through startup. Selected optional downloads can run after the runtime starts.

Fieldbook asks for confirmation before dropping installed platforms. Finish the restart on a selected computer. After the new version opens and validates the installation and required data, Fieldbook removes the backup, including unchecked runtimes. If startup fails, reopen Fieldbook to restore the previous runtime and data. If the launcher itself is unavailable after a power loss, see the recovery instructions in the [portable setup guide](docs/portable-preview.md).

To restore another platform, open **Settings → Fieldbook updates → Check now** from a supported computer. Select the additional platform or **All platforms**. For the same release, Fieldbook reuses installed runtimes and downloads the added platforms and shared tools. If a newer version is offered, select the complete set you want for that update.

On macOS, check your automatic startup preference after changing versions. On Ubuntu, repeat desktop setup if the installed app reports a different kit.

### Update offline data

Connect to the internet and open **Settings → Data updates**. Choose one update and keep the drive connected until it finishes. Check the date shown afterward.

| Button | What it updates |
| --- | --- |
| **Update businesses** | Businesses and landmarks in **Find nearby**, including available addresses, services and hours. Choose one state, DC or the whole country. |
| **Update Overture** | Refresh US business listings and address points for Navigation, Places, Find nearby and matching retailer branches. Allow 24 GiB free. |
| **Update USDA foods** | Check the newest USDA branded food release for barcodes, nutrients, ingredients and brand owners. Allow 3 GiB free. |
| **Update Open Food Facts** | Refresh the worldwide fallback catalog, including ingredient and store information where available. Allow 8 GiB free. |
| **Update product photos** | Check for new product photos and label readings. Unchanged images are reused. |
| **Update retailers** | Names and addresses of stores that accept SNAP. Check hours and availability separately. |
| **Update places** | Towns, landmarks and ZIP codes. Street addresses and roads stay the same. |
| **Check WikiMed** | The medical encyclopedia. Allow about 6 GB of free space. |
| **Check DailyMed** | US medicine labels. An update can download about 50 GB. Allow about 18 GB of free space. |
| **Browse books** | Browse the book catalog and save selected books. |
| **Download iFixit** | Install the optional illustrated guide collection. |
| **Update outdoors** | Refresh wildlife, fishing and other outdoor information. |
| **Update Factbook** | Refresh country profiles, maps and statistics. |

![Settings showing separate updates for Overture places and addresses, USDA branded foods, the worldwide Open Food Facts catalog, product photos and store locations](docs/screenshots/settings-food.png)

### Refresh Inventory catalogs and product photos

For missing barcodes, try **Update USDA foods**, then **Update Open Food Facts**. **Update retailers** refreshes store locations. You can update either product catalog without downloading photos. Fieldbook checks the new database before replacing the existing one. Reopen the shopping list to use updated suggestions. Look up a barcode again to see the new product details. Existing stock and plans stay as you entered them.

For missing pictures, choose **Update product photos** separately. The first installation can take hours. Allow about 80 GB for the archive plus 25 GiB of working space. Subsequent updates check the worldwide photo list and reuse matching pictures. Follow progress under the button and keep the drive connected. After an interruption, choose the same button again to resume. Some products have no photo or label data.

### Update the nationwide directory

Choose **Update Overture** to check the latest release for all 50 states and DC. If the installed release is current, Fieldbook skips the large download. Otherwise it downloads places and addresses and combines them with local OpenStreetMap businesses and USDA retailers. Each area becomes available after verification. Keep the drive connected. If interrupted, choose **Update Overture** again to reuse completed downloads and areas.

Coverage varies. Fieldbook also searches its existing address sources. Updating the directory leaves your corrections, favorite branches and road maps in place.

### Refresh local business listings

**Example — refresh Arizona before a trip.** Under **Businesses & landmarks**, select **AZ**, then click **Update businesses**. Fieldbook downloads the state’s OpenStreetMap data and updates its search automatically. Keep at least 10 GiB free. Nationwide updates download every state and DC, one at a time, so allow more time and space.

You can keep searching while the update runs. Each area switches to its new listings after they pass checks. Search again to see changes. If you quit, Fieldbook resumes on this computer. On another computer or if the previous computer is unknown, Fieldbook asks before continuing. After a connection failure, reconnect and choose **Resume update**. Progress and a time estimate appear as work completes.

Updating a business address doesn’t change the street address directory, roads or routing. These buttons also leave general Wikipedia articles unchanged.

### Open automatically on this computer

Keep **Fieldbook.app** on the drive beside **Archives**, outside any other folder. Under **Settings → Startup**, turn on **Open Fieldbook when this USB connects**. If the drive is already connected when you sign in, Fieldbook opens then too.

You can choose one drive per user account. Choosing another replaces the previous one. After an update passes its startup checks, Fieldbook refreshes automatic startup for this drive on the computer that completed the update. On other computers, or after a manual app replacement, turn this option on again. Turn it off to go back to opening Fieldbook yourself.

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
| Fieldbook, books, maps, updates, aerial photos, saved places and danger zones | **Fieldbook.app**, **Runtime**, **Start Fieldbook.cmd**, **Start Fieldbook.sh**, **Prepare Fieldbook**, **Fieldbook.sha256.json**, **Fieldbook.release.json** if present, **Archives** and **Phone Library** if present. |
| Notes, attachments, inventory and plans | **Personal.sqlite** after quitting Fieldbook. |
| Trips, preferences and history | Included in **Archives**. Copy any separately exported files too. |

Eject the original drive, turn off Wi-Fi and open the backup by itself. Check that you can read a book, open a note, check your stock and plan a route. Before sharing a drive, remember that saved places, photos and danger zones can reveal locations.

## Set up a runtime-only drive

The runtime includes the apps for Mac, Windows and Linux. If your drive came with just the runtime, you’ll need to download the library and maps once before using Fieldbook offline.

Allow several days on a reliable internet connection for the full US collection. Use a fast **1 TB or larger** exFAT drive and keep the computer awake and plugged in.

1. Open **Prepare Fieldbook** on the USB drive. On Mac, open **Prepare.command**. On Windows, open **Prepare.cmd**. On Linux, open a terminal in that folder and run `sh Prepare.sh`.
2. Choose **L** for **Build library on this drive**. Check the drive shown and type **BUILD** to confirm. Leave the apps where they are.
3. Keep the drive connected and the setup window open. When you see **Data published**, [open Fieldbook](#get-started).

**Interrupted download?** Run the same setup again, choose **L** for **Resume library on this drive** and type **BUILD**. Setup keeps completed stages. Leave the hidden `.fieldbook-init` folder in place.

If you only see options for a separate drive, check whether your drive already has a library. Older installers need an updated runtime to build on the same drive. The [Build Guide](BUILD.md) also covers preparing a separate USB.

## Computer requirements

- **Mac** — Apple silicon requires macOS 15 or later. Intel requires macOS 13.5 or later. If macOS blocks the app, leave its security checks on and ask whoever prepared the drive for help.
- **Windows** — Use Windows 10 or 11 on x64, or Windows 11 on Arm. The launcher selects the app automatically. The Windows app is unsigned. Only run a copy you trust.
- **Linux** — The launcher supports x64 and ARM64. The drive must allow execution. If the desktop app can’t start, the launcher may open Fieldbook in your browser. Personal and Inventory require the desktop app. For optional Ubuntu 24.04 setup, see **Prepare Fieldbook → Ubuntu.txt**. Repeat the setup when the kit changes.

Keep **Archives** and **Runtime** beside the app. If you move Fieldbook to another drive, [copy the complete kit](#make-a-backup).
