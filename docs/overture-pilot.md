# Overture offline directory

## Nationwide builds and updates

New full installations include the directory. **Settings → Data updates → Update Overture** checks the current release and updates the nationwide directory independently of the OpenStreetMap business refresh. The updater uses the same pinned DuckDB reader as product photos. It stages completed source partitions under `Archives/Updates/overture` for retry and verifies each state before replacing `Archives/Overture/XX.sqlite`. Original OSM and USDA files remain available for future rebuilds. The baseline storage reductions below compare alternatives, not free space reclaimed from the drive.

The map uses neighboring state bounds for markers and building lookups. Explicit state searches select the corresponding index. The December 2026 release has no matching address points for Hawaii or New Hampshire. Both retain existing address search and receive Overture Places.

## Arizona pilot measurements

Fieldbook reads an optional `Archives/Overture/AZ.sqlite`. Build it on a laptop with Python, DuckDB 1.4.5, the matching httpfs extension and curl. No DuckDB installation is needed to use the resulting index. The builder uses the [December 2026 release](https://stac.overturemaps.org/2026-12-16.0/catalog.json). Check [attribution requirements](https://docs.overturemaps.org/attribution/) before distributing data.

```sh
python3 scripts/overture.py .build/overture
python3 scripts/overture.py .build/overture --counts
```

The first command builds `.build/overture/Overture/AZ.sqlite`. The second collects counts by state from the public Parquet files. Build files, cached CSVs and the Python environment stay on the laptop. Use a fresh workspace if changing the selection rules. These commands reproduce the original Arizona measurements.

## Incremental storage

| Component | Arizona indexed rows | Arizona bytes including indexes | US filter count | US projection, GB |
|---|---:|---:|---:|---:|
| Places | 232,499 | 60,121,088 | 11,671,927 | 3.02 |
| Addresses and street dictionary | 3,708,937 | 216,547,328 | 125,545,179 | 7.33 |

Arizona's complete file is 276,676,608 bytes including metadata. Measured with SQLite dbstat. Multiply each component's bytes per Arizona row by the corresponding national count. The estimate is 10.35 decimal GB (9.64 GiB) before variations in name lengths, street reuse and per-state overhead. Allow 12 GB for the additional installed index. Temporary space for downloads and upgrades is separate.

Places require a first US address with a state, open status and confidence of at least 0.8. The Arizona build also clips by bounding box and skips empty names. The national count groups by state without clipping mislocated points. Addresses require a US street and number. Counts include units and repeated locations. The pilot indexes street numbers, not apartment-level searches. The national count includes 50 states and DC for places and 48 states and DC for addresses. No address records matched for HI or NH. Counts are source records, not unique new locations.

## Checks

- The existing Arizona catalog has 68,705 business and landmark rows and the detailed map has 1,544,536 address rows. The sources differ in scope and overlap. Retain OpenStreetMap, TIGER and SNAP retailers during evaluation.
- Search for 501 W Deer Valley Rd in Phoenix. Overture Places finds ADEQ Vehicle Emissions Testing Station. The separate Overture address index missed this location. Existing mapped and estimated addresses remain selectable.
- Search for 2450 E Beardsley Rd. Keep the address separate from the Costco and other listings at that address.
- In the box from 112.10° W to 112.02° W and 33.64° N to 33.70° N, combined food, coffee, fuel and pharmacy markers increased from 73 to 221 after merging. Nearby same-name markers in the same category prefer the original map record. These are candidate listings, not verification that businesses are operating.
- Find nearby uses literal name and category matching for Overture alongside the existing semantic index. The storage projection excludes new embeddings, photos and full business profiles.

## Combined Arizona directory

After building the original pilot and the matching business and semantic indexes, run this on the build host.

```sh
python3 scripts/unify-places.py .build/overture/Overture/AZ.sqlite "$FIELD_ARCHIVES" .build/combined/Overture/AZ.sqlite
```

Use the combined file in the preview's `Archives/Overture/AZ.sqlite` slot. Keep the source snapshots for rebuilds. The standalone Arizona command is for measuring one snapshot.

The builder matched 232,499 Overture listings, 68,705 OpenStreetMap features and 4,700 Arizona SNAP retailer rows into 283,621 records. Of those, 838 link all three sources. It requires one candidate with a matching normalized name, within about 40 m or up to 250 m for a matching street address. Multiple tenants can occupy the same address. This is conservative matching and some duplicates remain.

The index retains Overture IDs, OSM IDs and details, and the original SNAP names and addresses for favorite branch keys. Inventory still requires a recognized SNAP chain. User corrections stay on the user's device. The build checks SQLite integrity and compares every street and address point with the input. Routing still uses the existing road graph.

| Files compared | Bytes |
|---|---:|
| Original Arizona Overture file | 276,676,608 |
| Arizona business details | 17,195,008 |
| Combined replacement | 271,278,080 |
| Potential reduction | 22,593,536 |

This saves 7.7% across the two files, or 29.2% of the directory portion when the unchanged street and address data are excluded. Compact identifiers, shared categories and short search keys contribute to the savings. Full text is checked after prefix lookup. National USDA files, semantic vectors, routing and map files remain in both configurations. The change still adds 254,083,072 bytes compared with keeping only the original business details without Overture. No production files have been removed.
