# Week 4 – Data Quality and Pipeline Readiness

## Project: GeoPulse – Hyper-Local Retail Mobility Analytics

### Objective
To ensure that GPS and Store Master data remain structured, consistent, and ready for the project's automated processing and visualization workflow.

### My Role
**Member 1 – Data Engineering**

### Work and Responsibilities
- Maintained the Snowflake source data structure.
- Focused on GPS record quality and geographical coordinate consistency.
- Checked the availability of device IDs and event timestamps.
- Supported source-data readiness for daily processing workflows.
- Provided structured GPS and store information for downstream PySpark, dbt, and visualization tasks.

### Snowflake Database Details

- Database: `GEOPULSE_DB`
- Schema: `PUBLIC`
- GPS Table: `GPS_PINGS`
- Store Table: `STORE_MASTER`

### Data Quality Reference
Previously reported validation results:

- GPS records: 100,000
- Demo stores: 5
- Missing values: 0
- Duplicate GPS records: 0
- Invalid coordinates: 0
- Invalid timestamps: 0

### Team Handoff
The structured datasets provide the source-data foundation for the team's Airflow orchestration, PySpark processing, dbt transformations, and Kepler.gl visualization.

### Conclusion
Week 4 focused on data quality, consistency, and readiness of the Snowflake datasets for the complete GeoPulse pipeline.
