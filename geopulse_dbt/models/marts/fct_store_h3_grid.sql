{{
    config(
        materialized='table'
    )
}}

with matched_pings as (
    select
        m.device_id,
        m.store_id,
        m.match_timestamp,
        m.distance_meters,
        p.latitude,
        p.longitude
    from {{ ref('stg_spatial_matches') }} m
    inner join {{ ref('stg_gps_pings') }} p
        on m.device_id = p.device_id
        and m.match_timestamp = p.ping_timestamp
    where m.inside_catchment = true
),

stores as (
    select
        store_id,
        store_name,
        area,
        store_type
    from {{ ref('stg_stores') }}
),

h3_mapped as (
    select
        h3_latlng_to_cell_string(mp.latitude, mp.longitude, 9) as h3_index,
        mp.store_id,
        s.store_name,
        s.area,
        s.store_type,
        extract(hour from mp.match_timestamp) as hour_of_day,
        case
            when extract(hour from mp.match_timestamp) between 6 and 11 then 'Morning'
            when extract(hour from mp.match_timestamp) between 12 and 16 then 'Afternoon'
            when extract(hour from mp.match_timestamp) between 17 and 21 then 'Evening'
            else 'Night'
        end as time_period_label,
        mp.device_id,
        mp.latitude,
        mp.longitude,
        mp.distance_meters
    from matched_pings mp
    inner join stores s
        on mp.store_id = s.store_id
)

select
    md5(concat(h3_index, '|', store_id, '|', cast(hour_of_day as varchar))) as h3_grid_id,
    h3_index,
    store_id,
    store_name,
    area,
    store_type,
    hour_of_day,
    time_period_label,
    round(avg(latitude), 6) as hex_lat,
    round(avg(longitude), 6) as hex_lon,
    count(distinct device_id) as unique_visitors,
    count(*) as total_pings,
    round(avg(distance_meters), 2) as avg_distance_meters
from h3_mapped
group by
    h3_index,
    store_id,
    store_name,
    area,
    store_type,
    hour_of_day,
    time_period_label