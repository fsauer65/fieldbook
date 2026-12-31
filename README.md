# Fieldbook

**An offline library, AI assistant and US atlas on one USB drive.** Plug a prepared drive into a compatible computer to look up a repair, find supplies or plan a trip. No internet connection or cell service is required.

Fieldbook is designed for days in the backcountry, extended power outages and even a total infrastructure collapse. As long as you can power your computer, you can use the information and maps you saved ahead of time.

## Get started

**Have a ready-to-use drive?** Plug it in and open **Fieldbook.app** on Mac or **Start Fieldbook.cmd** on Windows. On Linux, run `sh "Start Fieldbook.sh"` from the drive folder. [Try your first question](USER_GUIDE.md#get-started) or open **Help** in the app.

**Have just the apps?** Open **Prepare Fieldbook** on the USB and choose **L** to [build the library and maps on that drive](USER_GUIDE.md#set-up-a-runtime-only-drive).

## Build a universal USB drive

Prepare one drive on **macOS, Windows or Linux**. Every drive includes apps for all three systems on x64 and ARM64, with one shared offline library. See [supported systems and limitations](docs/portable-preview.md).

Start with Git, Python 3.9 or newer, curl, a reliable internet connection and an empty **exFAT** drive. We recommend a 1 TB or larger external SSD. Allow about 10 GB on the computer for the runtime cache, hundreds of GB on the drive and several days for a nationwide build.

```sh
git clone https://github.com/fsauer65/fieldbook.git
cd fieldbook
python3 init.py
```

On Windows, run `py -3 init.py` for the last step. Setup downloads and verifies the [universal runtime](https://github.com/fsauer65/fieldbook/releases) automatically.

Choose **B** for the full build, enter the drive path and type **BUILD**. Setup downloads the models, maps and collections and builds the offline indexes. **S** is an optional test with miniature data. Skip it for a full drive.

**Build status** — Small test builds passed on all six platforms. The full nationwide build remains experimental and has not been verified end to end with this installer.

- **[Build Guide](BUILD.md)** — Find your drive path, resume an interrupted build and check the finished USB.
- **[User Guide](USER_GUIDE.md)** — Already have a Fieldbook drive? Follow the illustrated walkthrough from first launch to planning a route. You can also open **Help** in the app while offline.

## What’s inside

- **[Outdoor maps](USER_GUIDE.md#outdoor-maps)** — Explore wildlife ranges, look up fishing and hunting opportunities by refuge, check public land ownership and find weather radio frequencies offline.
- **[Reference library](USER_GUIDE.md#library)** — Browse English Wikipedia, WikiMed, DailyMed, Appropedia, energypedia, optional illustrated iFixit guides and practical advice on outdoor skills, gardening, home repairs, vehicles and amateur radio.
- **[World Factbook](USER_GUIDE.md#world-factbook)** — Explore an interactive map, compare countries side by side and see how population, health and other measures have changed over time.
- **[Project Gutenberg](USER_GUIDE.md#project-gutenberg)** — Search the offline catalog by title, author or topic. Choose which books to download for offline reading.
- **[Inventory](USER_GUIDE.md#inventory)** — Scan packages offline, track servings and water, and move supplies between locations. Compare plans for staying home and leaving by car.
- **[Shopping lists](USER_GUIDE.md#build-a-shopping-list)** — Turn nutrition gaps into package counts, screen ingredients, swap foods and plan a trip to favorite stores. Print a checklist or save a formatted note in Personal.
- **[Tools](USER_GUIDE.md#tools)** — Translate speech, text or photos, play and decode Morse code, or convert measurements.
- **[Photos and dictation](USER_GUIDE.md#dictate-a-question)** — Speak a question or ask about a photo. Check recognized text and save the result to a note.
- **[Offline AI](USER_GUIDE.md#ask)** — Ask questions in your own words and check the answers against the original passages. The AI runs on your computer.
- **[US routes and nearby places](USER_GUIDE.md#navigation)** — Plan driving, walking and cycling trips across all 50 states and DC. Show gas stations, restaurants and other places on the map, add stops and let Fieldbook look for easier parking entrances and exits.
- **[Maps and aerial imagery](USER_GUIDE.md#map-layers)** — Explore elevation and nationwide satellite imagery at 10-meter resolution where available. Download detailed aerial photos of selected areas in the lower 48 states before a trip.
- **[Listen to library text](USER_GUIDE.md#listen-to-library-text)** — Hear a passage, article, PDF page or selected text offline in your saved voice, including English without translation.
- **[GPS and compass](USER_GUIDE.md#gps-and-compass)** — Plug in a USB GPS receiver and Fieldbook connects automatically for turn-by-turn guidance in your chosen language. Follow lane arrows in Drive, see mapped crossings in Walk or use compass bearings beyond the road.
- **[Sky](USER_GUIDE.md#sky)** — See the stars for your location and time, check sunrise, sunset and lunar phase, or find north with Polaris. Switch to red light to preserve night vision.
- **[Personal fieldbook](USER_GUIDE.md#personal)** — Create a private wiki, attach photos and documents, and summarize files with the offline AI. Use folders to organize notes and add password protection to selected pages, files or folders. Personal starts unencrypted.

## What you need

Open the [launcher for your system](BUILD.md#install-and-verify) from the drive. You’ll need internet access to update collections or download extra books and imagery. Once saved, they travel with the drive.

Choose system voices or download [voice packs for the bundled Piper engine](USER_GUIDE.md#speech-and-optional-piper-voices) in **Settings → Speech**. Navigation and Translate use the same voice for each language.

For live navigation, connect the [Adafruit USB GPS receiver](USER_GUIDE.md#live-gps-and-voice) where it can receive satellite signals. You can browse maps and plan routes without a receiver.

## GPS cases

Choose a Bambu Studio project to match your filament.

[Bambu PETG HF](hardware/Fieldbook-Cases-Bambu-PETG-HF.3mf) · [QIDI PETG-GF](hardware/Fieldbook-Cases-QIDI-PETG-GF.3mf) · [3D-Fuel Pro PCTG](hardware/Fieldbook-Cases-3D-Fuel-Pro-PCTG.3mf)

Open the file as a project. Choose plate 1 for the **Duo**, which stores your USB drive, or plate 2 for the **round GPS case**. Take the drive out of the Duo to use it. Click a picture for assembly instructions.

| [Plate 1 · Duo](hardware/GPS4279-Duo/README.md) | [Plate 2 · Round GPS](hardware/GPS4279/README.md) |
|:---:|:---:|
| [![Duo with the center latch engaged and USB-C connected](hardware/GPS4279-Duo/DuoPushCable.png)](hardware/GPS4279-Duo/README.md) | [![Round case with the receiver connected](hardware/GPS4279/RoundCable.png)](hardware/GPS4279/README.md) |

### Optional AirTag in the Duo

**[How to get your optional AirTag started](hardware/GPS4279-Duo/README.md#how-to-get-your-optional-airtag-started)** explains how to activate and pair the preinstalled AirTag (2nd generation) without opening the case.

An AirTag clips into the base beside the GPS receiver. If your Duo already has the center release button, you can reuse both covers and [install the AirTag](hardware/GPS4279-Duo/README.md#optional-airtag) after reprinting just the base.

| AirTag installed | Empty cradle and acoustic grille |
|:---:|:---:|
| [![AirTag beside the GPS receiver with the GPS lid removed](hardware/GPS4279-Duo/DuoPushReceiver.png)](hardware/GPS4279-Duo/DuoPushReceiver.png) | [![Overhead view of the Duo with the 19-hole acoustic grille inside the empty AirTag cradle](hardware/GPS4279-Duo/DuoPushBase.png)](hardware/GPS4279-Duo/DuoPushBase.png) |

[Data sources and licenses](NOTICE.md) · [Project license](LICENSE)

## Before pushing

Run the complete Node test suite before every push. Install the Git hook once per checkout with `install -m 755 scripts/pre-push "$(git rev-parse --git-path hooks)/pre-push"`. If you already have a pre-push hook, call `bash scripts/pre-push` from it and propagate failures.

The hook runs the entire Node suite and blocks pushes if tests fail or the runner errors. It reports skipped tests and their reasons without blocking. Give each conditional skip a reason, for example `{skip: !available && "Missing offline map"}`. To require zero skips manually, use `bash scripts/test-suite.sh node --require-all`. Run `bash scripts/pre-push` to check manually. Use Node 24 and connect the offline data drive. On macOS the hook can use the latest desktop preview for missing runtime components and maps. It respects `FIELD_ARCHIVES` and removes any temporary runtime links on exit.
