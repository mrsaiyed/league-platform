# The place tables

Two tables of the US Census Bureau's Gazetteer files, read only on the server by the place
finder (T-1092). Written by `scripts/fetch-place-tables.mjs`; do not edit by hand.

| File                  | From                                                                 | Kept as              | Rows  | Size   | SHA-256                                                            |
| --------------------- | -------------------------------------------------------------------- | -------------------- | ----- | ------ | ------------------------------------------------------------------ |
| `us-zip-centres.csv`  | 2026 Gazetteer, ZIP Code Tabulation Areas (`2026_Gaz_zcta_national`) | `zip,lat,lon`        | 33791 | 765 KB | `8ff0ea2bcc3e053b47cb54cf7d75228faee2707582eb83e8453770510321e2f0` |
| `us-town-centres.csv` | 2026 Gazetteer, Places (`2026_Gaz_place_national`)                   | `name,state,lat,lon` | 32363 | 959 KB | `7f1f3d456906a63de244153f3d1492d5134462dccba1bf15952242daa8dec081` |

- **Source:** https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2026_Gazetteer/
- **Edition:** 2026. **Fetched on:** 2026-12-16.
- **Licence:** a work of the US government, in the public domain (17 U.S.C. section 105).
- **Trimmed:** latitude and longitude to 4 decimals (about 11 metres); the kind of place the
  Census adds to a name ("city", "town", "CDP") is dropped; a name is kept as the Census writes
  it up to its first comma.
- **Pinned:** `packages/providers/src/travel/place-tables.test.ts` holds each file's SHA-256, so
  a changed file is a deliberate change.
