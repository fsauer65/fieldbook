# Offline developer sample

Project code MIT. This local test build is for personal use. It has no redistribution clearance for the collected manuals. Keep the data private pending a collection-by-collection rights review.

OpenStreetMap contributors, ODbL 1.0. https://www.openstreetmap.org/copyright
Regional data from Geofabrik, Arizona, Utah and New Mexico. https://download.geofabrik.de/north-america/us.html
Mapzen Terrain Tiles via AWS Open Data, Terrarium zoom 9. https://github.com/tilezen/joerd/blob/master/docs/attribution.md
NOAA WMM2025 implemented by geomagnetism 0.2.0 (Apache 2.0). Computed bearings are estimates.
Wikipedia contributors, excerpts converted to plain text from Kiwix wikipedia_en_100_full_2026-11. CC BY-SA 4.0 https://creativecommons.org/licenses/by-sa/4.0/ . Each article includes its original Wikipedia address for attribution and revision history.
Kiwix zimgit-knots_en_2024-08 and zimgit-water_en_2024-08. See original PDFs for authors and terms. GPS.gov and National Weather Service excerpts include original source links.
Runtime licenses accompany this local build. llama.cpp (MIT), Qwen2.5 and Qwen3 Instruct quantizations (Apache 2.0), Node.js, Electron / Chromium, Valhalla (MIT). See README and preparation scripts for sources.

Hybrid build additions

Map extracts are selected in fieldbook.json. Data credits and terms apply to every region. Additional Kiwix sources include Wikipedia Medicine, Stack Exchange (see original authors and applicable CC BY-SA revision), iFixit and ZIMgit food, medicine and post-disaster archives. Archive texts and indexes are for local use. Review each source's redistribution terms before sharing data.

English retrieval uses Xenova/bge-small-en-v1.5, quantized ONNX export of BAAI/bge-small-en-v1.5 (MIT), model revision ea104dacec62c0de699686887e3f920caeb4f3e3. See https://huggingface.co/BAAI/bge-small-en-v1.5 and https://huggingface.co/Xenova/bge-small-en-v1.5 .
The standalone reader includes CPython, python-libzim and libzim (GPL-3.0-or-later), ONNX Runtime, NumPy and tokenizers. See their packaged licenses and metadata. Project code and third-party components have distinct licenses. The build is intended for personal use. Distribution of a packaged binary requires separate compliance checks.

Optional ranking stage uses the quantized Xenova/ms-marco-MiniLM-L-2-v2 ONNX model and tokenizer, revision b84c4fa7efd7b4801931e75773c940f002a494f5. See https://huggingface.co/Xenova/ms-marco-MiniLM-L-2-v2 and https://huggingface.co/cross-encoder/ms-marco-MiniLM-L-2-v2 for model details and terms.
