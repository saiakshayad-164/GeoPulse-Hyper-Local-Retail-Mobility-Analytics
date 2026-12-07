# Week 2 Day 5 - Kepler.gl Footfall Visualization & Review Notes

## 1. Dataset & Configuration
- **Source Model:** `GEOPULSE_DB.PUBLIC.FCT_STORE_FOOTFALL` (803 exported rows)
- **Heatmap Layer:** Plotted using `store_lat` and `store_lon`, weighted by `unique_visitors` within the 500m catchment radius.
- **Time-Based View:** Configured temporal filter on `hour` to observe visitor shifts across Morning, Afternoon, Evening, and Night windows.

## 2. Key Observations
- **Peak Footfall Windows:** Afternoon (12:00-17:00) and Evening (18:00-22:00) show higher `unique_visitors` and `total_pings` compared to early morning and night hours.
- **Store Catchment Distribution:** Existing stores in dense commercial areas show sustained footfall, while proposed locations capture distinct regional traffic.
- **Data Quality Validation:** All 15 dbt schema and data quality tests passed (`PASS=15, WARN=0, ERROR=0`) prior to export.

## 3. Artifacts Included
- `viz/fct_store_footfall.csv`
- `viz/kepler_footfall_heatmap.png`
- `viz/kepler_time_view.png`
- `viz/kepler_footfall_config.json`
# Week 3 Visualization & UI Review Notes — GeoPulse Hyper

## 1. Architecture & Framework Pivot
- **Initial Evaluation:** Tested `@kepler.gl/components` (`3.3.0-alpha.34`) and legacy `kepler.gl@2.5.5` with React 18, `styled-components`, and Vite 8.
- **Findings:** Pre-release alpha state dispatch and legacy CommonJS/global dependencies caused blank screens and bundle errors under Vite 8.
- **Resolution:** Built a deterministic React + Vite dashboard (`geopulse-ui`) using native `FileReader` and `papaparse` with manual CSV file pickers (`+ Upload Footfall CSV` and `+ Upload Cannibalization CSV`).

## 2. Dataset & KPI Validation
- **`fct_store_footfall.csv` (803 rows):**
  - Validated `store_id`, `store_name`, `store_lat`, `store_lon`, `hour`, `unique_visitors`, `total_pings`, and `avg_distance_meters`.
  - Confirmed store-level filtering, KPI aggregation cards, and interactive SVG spatial scatter plotting.
- **`fct_store_cannibalization.csv` (20 rows):**
  - Validated manual CSV upload, KPI summary panel (`Loaded Rows`, `Schema Columns`, `Assigned Roles / Titles`, and auto-detected overlap metrics), and graceful fallback when coordinate columns are absent.

## 3. End-to-End Verification
- Confirmed `npm run build` completes cleanly (`dist/` built in ~458ms with zero errors).
- Verified both upload flows, tab switching, and preview tables work without runtime exceptions.