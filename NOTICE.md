# Fieldbook — Data Sources and Licenses

Fieldbook’s source code is available under the MIT License. The software and data listed below have their own terms. This build is intended for personal use. Keep the collected manuals private until redistribution rights have been verified for each collection.

OpenStreetMap contributors, ODbL 1.0. https://www.openstreetmap.org/copyright
Nationwide and regional extracts from Geofabrik. https://download.geofabrik.de/north-america/us.html
Mapzen Terrain Tiles via AWS Open Data, Terrarium zoom 9. https://github.com/tilezen/joerd/blob/master/docs/attribution.md
NOAA WMM2025 implemented by geomagnetism 0.2.0 (Apache 2.0). Computed bearings are estimates.
Wikipedia contributors, Kiwix archives `wikipedia_en_all_maxi_2026-08.zim` and `wikipedia_en_medicine_maxi_2026-10.zim` for full builds and `wikipedia_en_100_full_2026-11.zim` for smoke builds. CC BY-SA 4.0 https://creativecommons.org/licenses/by-sa/4.0/ . Each article includes its original Wikipedia address for attribution and revision history.
Kiwix zimgit-knots_en_2024-08 and zimgit-water_en_2024-08. See original PDFs for authors and terms. GPS.gov and National Weather Service excerpts include original source links.
Runtime licenses accompany this local build. llama.cpp (MIT), Qwen2.5 and Qwen3 Instruct quantizations (Apache 2.0), Node.js, Electron / Chromium, Valhalla (MIT). See README and preparation scripts for sources.

## Offline library and search

Map extracts are selected in fieldbook.json. Data credits and terms apply to every region. Additional Kiwix sources include Wikipedia Medicine, Stack Exchange (see original authors and applicable CC BY-SA revision), iFixit and ZIMgit food, medicine and post-disaster archives. Archive texts and indexes are for local use. Review each source's redistribution terms before sharing data.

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
