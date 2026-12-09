# GeoPulse: Hyper-Local Retail Mobility Analytics
## Role: Geospatial BI & Analytics (Member 3)
- **Data Warehouse:** Snowflake
- **Data Modeling:** dbt
- **Geospatial Visualization:** Kepler.gl / React (`geopulse-ui`)
### Week 1 Progress
- [x] Day 1: Set up `geopulse_dbt` project structure and configuration.
- [x] Day 2: Configure Snowflake source definitions (`sources.yml`).
- [x] Day 3: Build staging SQL models (`stg_gps_pings.sql` & `stg_stores.sql`) with geospatial point conversion.
- [x] Day 4: Build core geospatial mart models (`fct_store_footfall.sql` & `fct_cannibalization_metrics.sql`).
- [x] Day 5: Add dbt schema documentation and automated data quality tests (`stg_schema.yml` & `marts_schema.yml`).
### Week 2 Progress
- [x] Day 1: Refine staging models (`stg_gps_pings` & `stg_stores`) and validate coordinate/timestamp standardization.
- [x] Day 2: Implement 500m Haversine spatial join and hourly footfall aggregations in `fct_store_footfall.sql`.
- [x] Day 3: Add time-of-day segmentation (`Morning`, `Afternoon`, `Evening`, `Night`) and store traffic metrics (`unique_visitors`, `total_pings`, `avg_distance_meters`).
- [x] Day 4: Execute `dbt build` and verify all 15 schema and data quality tests (`PASS=15, WARN=0, ERROR=0`).
- [x] Day 5: Export footfall mart (`viz/fct_store_footfall.csv` — 803 rows), generate Kepler.gl heatmap & temporal views (`viz/kepler_footfall_heatmap.png`, `viz/kepler_time_view.png`, `viz/kepler_footfall_config.json`), and document insights (`viz/review_notes.md`).
### Week 3 Progress
- [x] Day 1: Build intermediate device-store sessionization model (`int_device_store_visits.sql`) aggregating raw spatial pings into discrete hourly visits (`20,581` visits across `9,837` unique devices).
- [x] Day 2: Implement store cannibalization mart (`fct_store_cannibalization.sql`) with pairwise visitor overlap, directional shift rates, and Haversine distances (`20` store pairs), verify schema tests (`PASS=7, WARN=0, ERROR=0`), and export snapshot (`viz/fct_store_cannibalization.csv`).
- [x] Day 3: Set up React + Kepler.gl geospatial frontend application (`geopulse-ui`) with base map container.
- [x] Day 4: Load footfall and cannibalization snapshots with store filters, coordinate tooltips, and data preview in React UI (`geopulse-ui`, pivoted from Kepler.gl alpha/2.5.5 compatibility issues).
- [x] Day 5: Finalize Week 3 visualization configuration, export map assets, and document Week 3 insights.
### Week 4 Progress
- [x] Day 1: Build H3 spatial indexing mart (`fct_store_h3_grid.sql`) using Snowflake `H3_LATLNG_TO_CELL_STRING` (`1,353` resolution-9 hexagonal cells) and verify schema tests (`PASS=9, WARN=0, ERROR=0`).
- [x] Day 2: Configure 3D H3 Hexagon Grid layer in `geopulse-ui` (`elevation = unique_visitors`, color scale = footfall density) to render 3D extruded towers.
- [ ] Day 3: Add 3D Cannibalization Arc layer (`Store A -> Store B` cross-store traffic flow) with high-cannibalization (`>25%`) highlights and "New Store Impact" overlap filters.
- [ ] Day 4: Configure 24-hour animated playback timeline slider (`hour_of_day`), Morning Commute (`7-10 AM`) vs. Evening Rush (`5-8 PM`) presets, and live KPI cards.
- [ ] Day 5: Complete end-to-end dbt & UI audit, export final 3D config (`viz/kepler_3d_final_config.json`), and finalize `FINAL_REVIEW.md` demo pack.
