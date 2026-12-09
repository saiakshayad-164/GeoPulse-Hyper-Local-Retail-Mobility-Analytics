# GeoPulse – Hyper-Local Retail Mobility Analytics

**Project Domain:** Retail Strategy & Geospatial Analytics  
**Study Area:** Agra, Uttar Pradesh, India  
**Project Status:** Completed  
**My Role:** Member 1 – Data Engineering

---

## 1. Project Overview

GeoPulse is a geospatial analytics project designed to understand simulated customer movement patterns and store-location relationships in Agra.

The project uses GPS mobility data and geographical analytics to identify high-footfall areas, understand potential store catchment overlaps, and support better retail location decisions.

The project demonstrates how data engineering, spatial processing, data transformation, and interactive visualization can work together in a retail analytics pipeline.

## 2. Project Objectives

- Generate and analyze synthetic GPS mobility data.
- Prepare geographical information for existing and proposed demo stores.
- Store and manage datasets using Snowflake.
- Analyze device movement across multiple store locations.
- Identify potential customer traffic overlap between stores.
- Support geographical visualization and retail location analysis.

## 3. My Role – Member 1: Data Engineering

My primary responsibility was preparing the source datasets and managing the Snowflake data environment.

### Week 1 – Data Generation and Snowflake Setup

- Generated approximately 100,000 synthetic GPS records.
- Prepared approximately 11,996 unique simulated DeviceIDs.
- Covered seven days of simulated mobility data (7–13 November 2026).
- Included different areas of Agra.
- Prepared a Store Master dataset containing five demo stores.
- Created the Snowflake database `GEOPULSE_DB`.

### Week 2 – Data Loading and Preparation

- Created staging tables for GPS and Store Master datasets.
- Loaded the prepared CSV datasets into Snowflake.
- Created final GPS and Store Master tables.
- Used Snowflake's `ST_MAKEPOINT()` function to convert coordinates into geographical points.
- Used `ST_ASWKT()` to inspect geographical locations.
- Performed data quality and validation checks.

### Week 3 – Data Support and Analysis Readiness

- Maintained structured GPS and Store Master source data.
- Supported data readiness for unique device tracking and potential store catchment overlap analysis.
- Provided Snowflake source table information for downstream processing.
- Supported the data requirements of the analytics and visualization workflow.

### Week 4 – Data Quality and Pipeline Readiness

- Focused on source-data consistency and geographical data quality.
- Checked GPS coordinates, device IDs, and timestamps.
- Supported the team's daily processing and visualization workflow by maintaining structured source data.
- Prepared the data foundation for downstream analytics.

## 4. Dataset Information

### GPS Dataset

| Attribute | Details |
|---|---|
| Dataset | GPS Pings |
| Total Records | 100,000 |
| Unique Devices | Approximately 11,996 |
| Date Range | 7–13 November 2026 |
| Location | Agra, India |
| Format | CSV |

**Main Columns:**
- `DEVICEID`
- `LATITUDE`
- `LONGITUDE`
- `EVENT_TIMESTAMP`

### Store Master Dataset

| Attribute | Details |
|---|---|
| Total Demo Stores | 5 |
| Location | Agra, India |
| Format | CSV |

**Main Columns:**
- `STORE_ID`
- `STORE_NAME`
- `LATITUDE`
- `LONGITUDE`
- `AREA`
- `STORE_TYPE`

## 5. Snowflake Database Structure

**Database:** `GEOPULSE_DB`  
**Schema:** `PUBLIC`

| Table Name | Purpose |
|---|---|
| `GPS_PINGS_STG` | GPS staging data |
| `STORE_MASTER_STG` | Store Master staging data |
| `GPS_PINGS` | Final GPS dataset with GEOGRAPHY column |
| `STORE_MASTER` | Final store dataset with GEOGRAPHY column |

### Geospatial Conversion

Snowflake's `ST_MAKEPOINT()` function was used to create geographical points from longitude and latitude.

```sql
ST_MAKEPOINT(LONGITUDE, LATITUDE)
```

The `LOCATION` column stores geographical information for spatial analysis.

## 6. Data Validation Results

The following results were reported after the Snowflake validation checks:

| Validation | Result |
|---|---:|
| GPS Records | 100,000 |
| Demo Stores | 5 |
| Missing Values | 0 |
| Duplicate GPS Records | 0 |
| Invalid Coordinates | 0 |
| Invalid Timestamps | 0 |

These checks helped ensure that the source datasets were ready for further processing.

## 7. Team Responsibilities

The project was divided among three members:

**Member 1 – Data Engineering**
- Synthetic GPS data generation.
- Store Master preparation.
- Snowflake database and table setup.
- Data loading and validation.

**Member 2 – Spatial Processing**
- PySpark processing.
- Apache Sedona integration.
- Geospatial operations and spatial analysis.

**Member 3 – Transformation and Visualization**
- dbt transformations.
- Cannibalization analysis logic.
- React and Kepler.gl integration.
- Geospatial visualization and foot-traffic exploration.

## 8. Technology Stack

- **Snowflake:** Cloud data warehouse and GEOGRAPHY data storage.
- **SQL:** Data loading, querying, and validation.
- **Python:** Synthetic dataset generation.
- **PySpark:** Distributed data processing.
- **Apache Sedona:** Geospatial processing.
- **dbt:** Data transformation.
- **Apache Airflow:** Workflow orchestration.
- **React:** Frontend integration.
- **Kepler.gl:** Geospatial visualization and mobility exploration.

## 9. Project Limitations

- GPS records are synthetic and do not represent real customer tracking.
- The five demo stores are fictional project locations.
- Traffic overlap indicates potential catchment overlap, not confirmed sales cannibalization.
- Actual business decisions would require real-world footfall and sales data.

## 10. Final Outcome

GeoPulse demonstrates an end-to-end approach to hyper-local retail mobility analytics using simulated GPS data, cloud data storage, geospatial processing, data transformations, and interactive visualization.

As Member 1, I contributed to building the data foundation by generating datasets, preparing store information, managing Snowflake tables, converting geographical coordinates, and validating the source data.

The project provided practical experience in data engineering, SQL, Snowflake, and collaborative analytics development.

---

**Project:** GeoPulse – Hyper-Local Retail Mobility Analytics  
**Contribution:** Member 1 – Data Engineering  
**Study Area:** Agra, Uttar Pradesh, India

**Project Status: Completed**
