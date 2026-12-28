# Fieldbook

**An offline library, AI assistant and US atlas on one USB drive.** Plug a prepared drive into a compatible computer to look up a repair, find supplies or plan a trip. No internet connection or cell service is required.

Fieldbook is designed for days in the backcountry, extended power outages and even a total infrastructure collapse. As long as you can power your computer, you can use the information and maps you saved ahead of time.

## Guides

- **[Universal USB preview](docs/portable-preview.md)** — Run `python3 init.py` from a checkout with a published runtime release, or provide the matching local archives. Every drive includes macOS, Windows and Linux.

- **[Build Guide](BUILD.md)** — Start with an empty drive. Check storage and time requirements, download the collections and prepare your USB drive.
- **[User Guide](USER_GUIDE.md)** — Already have a Fieldbook drive? Follow the illustrated walkthrough from first launch to planning a route. You can also open **Help** in the app while offline.

## What’s inside

- **[Outdoor maps](USER_GUIDE.md#outdoor-maps)** — Explore wildlife ranges, look up fishing and hunting opportunities by refuge, check public land ownership and find weather radio frequencies offline.
- **[Reference library](USER_GUIDE.md#library)** — Browse English Wikipedia, WikiMed, DailyMed, Appropedia, energypedia, optional illustrated iFixit guides and practical advice on outdoor skills, gardening, home repairs, vehicles and amateur radio.
- **[World Factbook](USER_GUIDE.md#world-factbook)** — Explore an interactive map, compare countries side by side and see how population, health and other measures have changed over time.
- **[Project Gutenberg](USER_GUIDE.md#project-gutenberg)** — Search the offline catalog by title, author or topic. Choose which books to download for offline reading.
- **[Offline AI](USER_GUIDE.md#ask)** — Ask questions in your own words and check the answers against the original passages. The AI runs on your computer.
- **[US routes and nearby places](USER_GUIDE.md#routes)** — Plan driving, walking and cycling trips across all 50 states and DC. Find businesses and landmarks, add stops, avoid blocked roads and print directions.
- **[Maps and aerial imagery](USER_GUIDE.md#map-layers)** — Explore elevation and nationwide satellite imagery at 10-meter resolution where available. Download detailed aerial photos of selected areas in the lower 48 states before a trip.
- **[GPS and compass](USER_GUIDE.md#navigation)** — Hear turn-by-turn directions with a USB GPS receiver, or follow compass bearings between waypoints beyond the road.
- **[Sky](USER_GUIDE.md#sky)** — See the stars for your location and time, find north with Polaris or preview tonight’s sky. Switch to red light to preserve night vision.
- **[Personal fieldbook](USER_GUIDE.md#personal)** — Create a private wiki, attach photos and documents, and summarize files with the offline AI. Personal encrypts your notes and attachments with a password.

## What you need

See [Portable preview](docs/portable-preview.md) for the Mac, Windows, and Linux test matrix and USB preparation steps. You’ll need internet access to build the drive, update its collections or download extra books and imagery. Once saved, they travel with the drive.

For live navigation, connect the [Adafruit USB GPS receiver](USER_GUIDE.md#live-gps-and-voice) where it can receive satellite signals. You can browse maps and plan routes without a receiver.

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
