-- Week 1: Store Master Dataset Exploration

-- Total stores
SELECT COUNT(*) AS TOTAL_STORES
FROM STORE_MASTER_STG;

-- Store information by area
SELECT
    AREA,
    COUNT(*) AS STORE_COUNT
FROM STORE_MASTER_STG
GROUP BY AREA
ORDER BY AREA;

-- Store type distribution
SELECT
    STORE_TYPE,
    COUNT(*) AS TOTAL_STORES
FROM STORE_MASTER_STG
GROUP BY STORE_TYPE;

-- Display store details
SELECT *
FROM STORE_MASTER_STG;
