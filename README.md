# GeoPulse – Hyper-Local Retail Mobility Analytics

**A Geospatial Data Engineering & Retail Analytics Project**

## Project Overview

GeoPulse is a collaborative data engineering and geospatial analytics project focused on analyzing hyper-local mobility patterns and retail store locations using synthetic GPS data.

The project aims to understand movement patterns, estimate hourly footfall around retail locations, and identify potential traffic overlap between existing and proposed stores to support data-driven retail location planning.

**Project Location:** Agra, Uttar Pradesh, India  
**Domain:** Retail Strategy & Geospatial Analytics  
**GPS Dataset:** 100,000 Synthetic Records  
**Store Locations:** 5 Demo Locations

---

## Project Objectives

- Generate and manage synthetic GPS mobility data.
- Store geographical data using Snowflake.
- Perform spatial data processing and analysis.
- Calculate hourly footfall around retail locations.
- Analyze potential traffic overlap between stores.
- Build interactive geospatial visualizations.
- Support data-driven retail location planning.

---

## Team Structure & Responsibilities

The project is divided into three major responsibilities.

### Member 1 – GPS Data Generation & Snowflake

**Responsibilities:**
- Generate synthetic GPS mobility data.
- Prepare store master dataset.
- Configure Snowflake database and tables.
- Load GPS and store data into Snowflake.
- Implement GEOGRAPHY data types.
- Perform data quality checks and validation.

**Technologies:** Python, CSV, Snowflake, SQL

### Member 2 – Geospatial Data Processing

**Responsibilities:**
- Process GPS datasets using PySpark.
- Perform geospatial operations using Apache Sedona.
- Conduct spatial joins between GPS points and store catchment areas.
- Calculate hourly and store-level footfall.
- Analyze geographical mobility patterns and potential traffic overlap.

**Technologies:** Python, PySpark, Apache Sedona

### Member 3 – Data Transformation & Visualization

**Responsibilities:**
- Transform and organize datasets using dbt.
- Develop analytical data models.
- Prepare structured datasets for visualization.
- Create interactive geospatial maps using Kepler.gl.
- Visualize GPS activity, store locations, footfall, and catchment areas.

**Technologies:** dbt, SQL, Kepler.gl

---

## Project Workflow

The project follows a collaborative three-stage workflow:

**Stage 1 – Data Generation & Storage**
- Generate synthetic GPS data.
- Prepare store master information.
- Load and validate datasets in Snowflake.

**Stage 2 – Geospatial Processing**
- Process GPS data using PySpark.
- Apply spatial operations using Apache Sedona.
- Calculate footfall and potential store-level traffic overlap.

**Stage 3 – Data Transformation & Visualization**
- Transform datasets using dbt.
- Prepare analytical models.
- Visualize mobility patterns and retail catchment areas using Kepler.gl.

---

## Dataset Information

The project uses synthetic GPS mobility data generated for Agra, Uttar Pradesh.

### GPS Mobility Dataset

**File:** `agra_gps_pings_100k.csv`

| Column | Description |
|---|---|
| DeviceID | Simulated device identifier |
| Latitude | GPS latitude coordinate |
| Longitude | GPS longitude coordinate |
| Timestamp | GPS event timestamp |

- Total GPS Records: 100,000
- Unique Simulated Devices: 11,996
- Data Period: 7 November 2026 – 13 November 2026

### Store Master Dataset

**File:** `agra_store_master.csv`

| Column | Description |
|---|---|
| STORE_ID | Unique store identifier |
| STORE_NAME | Store name |
| LATITUDE | Store latitude |
| LONGITUDE | Store longitude |
| AREA | Store area |
| STORE_TYPE | Existing or Proposed |

- Total Demo Stores: 5

**Note:** All GPS records and device identifiers are synthetic. No real customer tracking data is used.

---

## Technology Stack

| Technology | Purpose |
|---|---|
| Python | Synthetic data generation |
| CSV | Dataset storage |
| Snowflake | Cloud data warehouse |
| SQL | Data management and validation |
| GEOGRAPHY | Spatial data representation |
| PySpark | Distributed data processing |
| Apache Sedona | Geospatial analytics |
| dbt | Data transformation |
| Kepler.gl | Interactive geospatial visualization |

---

## Snowflake Database Structure

**Database:** `GEOPULSE_DB`  
**Verified Schema:** `PUBLIC`

**Staging Tables:**
- `GPS_PINGS_STG`
- `STORE_MASTER_STG`

**Final Tables:**
- `GPS_PINGS`
- `STORE_MASTER`

The final tables contain GEOGRAPHY columns to represent GPS and store locations as spatial points.

---

## Repository Structure

```text
GeoPulse-Hyper-Local-Retail-Mobility-Analytics/
│
├── Data/
│   ├── agra_gps_pings_100k.csv
│   └── agra_store_master.csv
│
├── week1/
│   └── README
│
├── week 2/
│   ├── SQL/
│   └── README.md
│
├── README.md
└── .gitignore
```

Additional scripts, processed datasets, analytical models, and visualization deliverables will be added as the project progresses.

---

## Expected Project Outcomes

- Validated and structured GPS mobility datasets.
- Geospatially processed location information.
- Hourly footfall estimates around retail stores.
- Interactive maps of store locations and mobility patterns.
- Identification of potential traffic overlap.
- Insights to support retail site selection and planning.

**Analytical Limitation:** Potential geographical traffic overlap does not necessarily prove sales cannibalization. Actual sales or transaction data would be needed to establish its impact.

---

## Project Conclusion

GeoPulse combines data engineering, geospatial processing, and data visualization to understand retail mobility patterns.

Through collaboration across GPS data generation, spatial processing, and analytical visualization, the project aims to demonstrate how geospatial data can support informed retail location planning and decision-making.

**Project:** GeoPulse – Hyper-Local Retail Mobility Analytics  
**Study Area:** Agra, Uttar Pradesh, India  
**Project Type:** Collaborative Data Engineering & Analytics
