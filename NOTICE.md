# Fieldbook — Data Sources and Licenses

Fieldbook’s source code is available under the MIT License. The software and data listed below have their own terms. This build is intended for personal use. Keep the collected manuals private until redistribution rights have been verified for each collection.

OpenStreetMap contributors, ODbL 1.0. https://www.openstreetmap.org/copyright
The US offline directory uses [Overture Maps Foundation](https://docs.overturemaps.org/attribution/) Places and Addresses, filtered and indexed locally. Places include contributions from Foursquare (Apache 2.0), AllThePlaces (CC0) and other providers (CDLA Permissive 2.0). US address data includes the US Department of Transportation National Address Database. See [Places sources](https://docs.overturemaps.org/guides/places/) and [address attribution](https://docs.overturemaps.org/attribution/).
Nationwide and regional extracts from Geofabrik. https://download.geofabrik.de/north-america/us.html
Elevation pyramid derived from [USGS 3D Elevation Program](https://www.usgs.gov/3d-elevation-program/about-3dep-products-services) 1/3 arc-second DEMs. Tile selection uses US Census Bureau 2024 cartographic state boundaries. Fieldbook resamples elevations, rounds them to whole meters and averages available cells for overview levels.

Older maps use Mapzen Terrain Tiles via AWS Open Data, Terrarium zoom 9. https://github.com/tilezen/joerd/blob/master/docs/attribution.md
NOAA WMM2025 implemented by geomagnetism 0.2.0 (Apache 2.0). Computed bearings are estimates.
Wikipedia contributors, Kiwix archives `wikipedia_en_all_maxi_2026-08.zim` and `wikipedia_en_medicine_maxi_2026-10.zim` for full builds and `wikipedia_en_100_full_2026-11.zim` for smoke builds. CC BY-SA 4.0 https://creativecommons.org/licenses/by-sa/4.0/ . Each article includes its original Wikipedia address for attribution and revision history.
PDF guides from USDA (Complete Guide to Home Canning, guides 1–7), EPA (Emergency Disinfection of Drinking Water), CDC (disaster health and wound care), FEMA (Are You Ready?) and the War Department (Shop Work, TM 11-453, 1942). See scripts/manuals.json for source URLs and checksums. Original credits and third-party notices remain in the PDFs. GPS.gov and National Weather Service excerpts include original source links.
[Qwen3-VL-2B-Instruct](https://huggingface.co/Qwen/Qwen3-VL-2B-Instruct-GGUF) and [Qwen3-VL-4B-Instruct](https://huggingface.co/Qwen/Qwen3-VL-4B-Instruct-GGUF) with their matching vision projectors are distributed under Apache 2.0. See the Qwen license in the application bundle.

Runtime licenses accompany this local build. llama.cpp (MIT), Qwen2.5 and Qwen3 Instruct quantizations (Apache 2.0), Node.js, Electron / Chromium, Valhalla (MIT). See README and preparation scripts for sources.

## Optional speech output

Fieldbook runs [Piper TTS 1.9.3](https://pypi.org/project/piper-tts/1.9.3/) (GPL-3.0-or-later) in a separate process with its bundled Python interpreter. The runtime includes [miniaudio](https://github.com/irmen/pyminiaudio), CFFI, pycparser and pathvalidate. Their package metadata and licenses accompany the modules in `core/runtime/piper`.

The portable kit includes the Piper source distribution and the matching [eSpeak NG source](https://github.com/espeak-ng/espeak-ng/tree/724808c5a83f9ef95fdd0db886ba7ba537ff224a) in `Prepare Fieldbook/Piper source`. The standalone Mac build stores them in `Contents/Resources/app/licenses/Piper source`. Piper's CMakeLists.txt contains the upstream eSpeak NG build and patch instructions. Fieldbook uses the unmodified release wheels pinned in scripts/portable-inputs.json. Voice models download separately.

The local catalog uses the [Piper voice index and file metadata](https://huggingface.co/rhasspy/piper-voices/tree/8d2c956a41f53fda9e69322732b123196795ab29) and [VCTK speaker information](https://gist.github.com/proger/566d0303f41967235dfa0cee03ce0eb5). Accent labels describe the source recordings. Check the MODEL_CARD in each model directory for individual terms before sharing downloaded voices.

## Offline dictation

[whisper.cpp v1.9.6](https://github.com/ggml-org/whisper.cpp/tree/v1.9.6) and [OpenAI Whisper](https://github.com/openai/whisper) use the MIT License. Fieldbook uses the [multilingual base model converted for whisper.cpp](https://huggingface.co/ggerganov/whisper.cpp). The license texts accompany the executable in `runtime/bin/whisper-LICENSE`.

## Offline library and search

Map extracts are selected in fieldbook.json. Data credits and terms apply to every region. Additional Kiwix sources include Wikipedia Medicine, Stack Exchange (see original authors and applicable CC BY-SA revision), [Appropedia](https://www.appropedia.org/) and [energypedia](https://energypedia.info/) via Kiwix. See article histories and media credits for authors and licensing. Optional [iFixit](https://www.ifixit.com/Info/Licensing) guides are for noncommercial use under the applicable iFixit terms. Archive texts and indexes are for local use. Review each source's redistribution terms before sharing data.

English retrieval uses Xenova/bge-small-en-v1.5, quantized ONNX export of BAAI/bge-small-en-v1.5 (MIT), model revision ea104dacec62c0de699686887e3f920caeb4f3e3. See https://huggingface.co/BAAI/bge-small-en-v1.5 and https://huggingface.co/Xenova/bge-small-en-v1.5 .
The standalone reader includes CPython, python-libzim and libzim (GPL-3.0-or-later), ONNX Runtime, NumPy and tokenizers. See their packaged licenses and metadata. Project code and third-party components have distinct licenses. The build is intended for personal use. Distribution of a packaged binary requires separate compliance checks.

Optional ranking stage uses the quantized Xenova/ms-marco-MiniLM-L-2-v2 ONNX model and tokenizer, revision b84c4fa7efd7b4801931e75773c940f002a494f5. See https://huggingface.co/Xenova/ms-marco-MiniLM-L-2-v2 and https://huggingface.co/cross-encoder/ms-marco-MiniLM-L-2-v2 for model details and terms.

MLX and MLX Metal 0.33.0 are included in GPU-enabled builds. Their license texts are in core/runtime/metal/MLX-LICENSE and MLX-METAL-LICENSE.

## US address lookup

- US Census Bureau, 2025 TIGER/Line address range features, https://www2.census.gov/geo/tiger/TIGER2025/ADDRFEAT/ . Locations interpolated along street centerlines are estimates.
- US Department of Transportation, National Address Database release 24, September 2026, https://data.transportation.gov/dataset/National-Address-Database-NAD-Text-File/fc2s-wawr . Coverage and point placement vary by contributing agency.
- GeoNames US postal codes and geographical names, https://www.geonames.org/ and https://download.geonames.org/export/ . Data adapted for offline searches under CC BY 4.0, https://creativecommons.org/licenses/by/4.0/ . Postal centers are approximate.
- USDA SNAP Retailer Location Data, https://www.arcgis.com/home/item.html?id=8b260f9a10b0459aa441ad8588c2251c . A snapshot of listed food retailers, not real-time business information.

## Drug labels

- DailyMed, US National Library of Medicine, https://dailymed.nlm.nih.gov/dailymed/spl-resources-all-drug-labels.cfm . Offline human prescription and OTC SPL label text. Product labeling belongs to its respective submitters. See https://dailymed.nlm.nih.gov/dailymed/about-dailymed.cfm .

## Satellite imagery

ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium. Sentinel-2 RGBNIR annual median, v200, under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [Dataset](https://registry.opendata.aws/esa-worldcover-vito-composites/). Fieldbook selects RGB, applies a display curve and encodes reduced-resolution and native-resolution tiles. US coverage selection uses US Census Bureau 2024 cartographic boundary files. Overview imagery from NASA Earth Observatory, Blue Marble Next Generation, July 2004, with topography and bathymetry.

USGS, USDA, The National Map: Orthoimagery. User-selected NAIP aerial imagery is exported from https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer using a geographic grid and JPEG compression. Acquisition years, native resolution and coverage vary by area.


### Offline sky chart

Astronomy Engine 2.1.19 by Don Cross (MIT, license in public/astronomy.js). Star positions, names and constellation line data adapted from d3-celestial 0.7.35 by Olaf Frohn (https://github.com/ofrohn/d3-celestial). Coordinates and magnitudes use the Hipparcos identifiers.

Copyright (c) 2015, Olaf Frohn
All rights reserved.

Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution.

3. Neither the name of the copyright holder nor the names of its contributors may be used to endorse or promote products derived from this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

## Project Gutenberg

[Catalog metadata](https://www.gutenberg.org/ebooks/offline_catalogs.html) and individually selected HTML or plain-text books from [Project Gutenberg](https://www.gutenberg.org/). The reader preserves the notice and license supplied with each book. See [Project Gutenberg terms](https://www.gutenberg.org/policy/license.html).

## World Factbook

Inspired by [OpenFactBook](https://openfactbook.org/about/). Fieldbook builds its own offline edition from these sources.

- [factbook.json](https://github.com/factbook/factbook.json), derived from CIA World Factbook country profiles, [CC0](https://github.com/factbook/factbook.json/blob/master/LICENSE.md). Text is reformatted and selected country labels are modernized.
- [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/), public domain, 1:50m administrative country boundaries, reprojected for display. Boundaries and names are illustrative and do not imply endorsement.
- World Bank, World Development Indicators, [data terms and attribution](https://datacatalog.worldbank.org/public-licenses), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Fieldbook selects, rounds, charts and ranks observations from [population](https://data.worldbank.org/indicator/SP.POP.TOTL), [GDP](https://data.worldbank.org/indicator/NY.GDP.MKTP.CD), [life expectancy](https://data.worldbank.org/indicator/SP.DYN.LE00.IN), [electricity access](https://data.worldbank.org/indicator/EG.ELC.ACCS.ZS), [renewable internal freshwater](https://data.worldbank.org/indicator/ER.H2O.INTR.K3), [food imports](https://data.worldbank.org/indicator/TM.VAL.FOOD.ZS.UN) and [net energy imports](https://data.worldbank.org/indicator/EG.IMP.CONS.ZS). The World Bank does not endorse Fieldbook.

## Practical references

- Headquarters, Department of the Army, [Survival, ATP 3-50.21](https://armypubs.army.mil/epubs/DR_pubs/DR_a/pdf/web/ARN12086_ATP%203-50x21%20FINAL%20WEB%202.pdf), 18 September 2018. Approved for public release, distribution unlimited. The original PDF is intact. Fieldbook normalizes dates and bullets in searchable text and omits the signature and PIN sheets from the index. No Army endorsement is implied.

- Source: MedlinePlus, National Library of Medicine. [Reuse terms](https://medlineplus.gov/about/using/usingcontent/). English health topic and genetics summaries, medical test information and healthy recipe text. Individual records include source URLs. Licensed encyclopedia, stock photos and third-party drug monographs are excluded.
- CDC and NIOSH materials are available free on the agency website. Inclusion does not imply endorsement by CDC, ATSDR, HHS or the U.S. Government. See [agency terms](https://www.cdc.gov/other/agencymaterials.html), scripts/manuals.json and individual guides. Consult the original PDFs for layout, warnings and figures. The PDFs also include FDA food safety guidance and the USDA Forest Service trail notebook.
- [National Park Service, Ten Essentials](https://www.nps.gov/articles/10essentials.htm), system developed by The Mountaineers. The pantry and garden worksheets are original Fieldbook material. See scripts/pantry.json for sources including the Church of Jesus Christ of Latter-day Saints, Utah State University Extension and Lovina Eicher. No affiliation or endorsement is implied.
- [Project Gutenberg](https://www.gutenberg.org/policy/license.html) editions 7123, 13510, 28255, 32950, 39791 and 70874 retain their own notices. This personal build does not establish commercial distribution rights. Review the license, trademark conditions and local laws before redistribution.

### Offline PDF reader

[Mozilla PDF.js 5.4.624](https://github.com/mozilla/pdf.js/releases/tag/v5.4.624) is included under the Apache License 2.0 in public/pdfjs. Fieldbook modifies the viewer HTML to load local autosave controls. The license and bundled font and component notices accompany the viewer.

### Outdoor maps and regional guides

- [USGS GAP species range maps, CONUS 2001](https://doi.org/10.5066/F7Q81B3R). Fieldbook converts the NAD83 Albers coordinates and simplifies outlines at regional scale. Source item identifiers are recorded with each species. Seasonal polygons are shown together.
- [USGS PAD-US 4.1 fee managers](https://www.arcgis.com/home/item.html?id=a516f406610b42d8a755c25665324201). Generalized federal, state, local and territorial ownership records of at least 1,000 acres. [Data limitations and use](https://www.usgs.gov/programs/gap-analysis-project/science/pad-us-data-overview) apply. No warranty of completeness, access or suitability.
- [US Fish and Wildlife Service hunting and fishing opportunities](https://www.arcgis.com/home/item.html?id=065d1db901644430a6dedc4cdf644b62). Derived station listings and approximate centers. Source agencies do not endorse this product or warrant these data. Consult current agency rules and maps.
- [NOAA Weather Radio](https://www.weather.gov/nwr/coverage/stations). National Weather Service coverage listings, without live service status.
- [GBIF](https://www.gbif.org/) occurrence samples from records marked [CC0](https://creativecommons.org/publicdomain/zero/1.0/). Each species in the offline index lists its taxon key and contributing dataset UUIDs. See https://www.gbif.org/dataset/ followed by the UUID. Half-degree cells represent sampled records and cannot be interpreted as abundance, complete distribution or food safety.

### Offline translation

The browser language detector in public/vendor/tinyld.js is the normal browser build of [tinyld 1.3.4](https://www.npmjs.com/package/tinyld/v/1.3.4), distributed under the MIT license included in that file. Optional [TranslateGemma weights](https://huggingface.co/google/translategemma-4b-it) are subject to [Google’s Gemma Terms of Use](https://ai.google.dev/gemma/terms).

### Personal Markdown editor

Fieldbook bundles ProseMirror and the Markdown libraries it uses for offline editing. See [the editor dependency notices](public/vendor/prosemirror-LICENSE.txt) for the component licenses.

Coordinate conversion uses Chris Veness’s geodesy 2.4.0 (MIT), bundled in public/vendor/geodesy with angle conversions inlined to avoid changing Number.prototype and northing checks expanded for zone edges at 80°S and 84°N. MGRS uses the supplied latitude for band selection and the band midpoint for row disambiguation. https://github.com/chrisveness/geodesy

### Supply inventory

Barcode decoding uses @zxing/library 0.21.3 (ZXing JS contributors), Apache License 2.0. The bundled browser distribution and license are in public/vendor/zxing.js and public/vendor/zxing-LICENSE.txt.

Optional product catalog derived from USDA FoodData Central, Global Branded Food Products Database, October 2026 release. https://fdc.nal.usda.gov/download-datasets/

The optional OpenFoodFacts.sqlite index is derived from [Open Food Facts](https://world.openfoodfacts.org/data), © Open Food Facts contributors. The index is available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/) and its individual contents under the [Database Contents License 1.0](https://opendatacommons.org/licenses/dbcl/1-0/). See OpenFoodFacts-NOTICE.txt. The optional FoodImages.sqlite contains selected OCR-derived fields and 400 px JPEG front photos from the [Open Food Facts AWS collection](https://registry.opendata.aws/openfoodfacts-images/). Photos © Open Food Facts contributors, [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). Packaging artwork and trademarks may have separate rights.
