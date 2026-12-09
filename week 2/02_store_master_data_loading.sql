-- Week 2: Store Master Loading Verification

SELECT COUNT(*) AS TOTAL_STORES
FROM STORE_MASTER_STG;

-- Display all store details
SELECT
    STORE_ID,
    STORE_NAME,
    LATITUDE,
    LONGITUDE,
    AREA,
    STORE_TYPE
FROM STORE_MASTER_STG;

-- Check stores by area
SELECT
    AREA,
    COUNT(*) AS STORE_COUNT
FROM STORE_MASTER_STG
GROUP BY AREA;
