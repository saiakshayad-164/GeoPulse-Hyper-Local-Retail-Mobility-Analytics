{{ config(materialized='table') }}

with visits as (
    select
        device_id,
        store_id,
        store_name,
        store_lat,
        store_lon,
        min(first_ping_at) as first_store_visit_at,
        max(last_ping_at) as last_store_visit_at,
        count(*) as hourly_visits
    from {{ ref('int_device_store_visits') }}
    group by
        device_id,
        store_id,
        store_name,
        store_lat,
        store_lon
),

store_totals as (
    select
        store_id,
        store_name,
        store_lat,
        store_lon,
        count(distinct device_id) as total_unique_visitors
    from visits
    group by
        store_id,
        store_name,
        store_lat,
        store_lon
),

store_pairs as (
    select
        a.store_id as source_store_id,
        a.store_name as source_store_name,
        a.store_lat as source_lat,
        a.store_lon as source_lon,
        b.store_id as target_store_id,
        b.store_name as target_store_name,
        b.store_lat as target_lat,
        b.store_lon as target_lon,
        count(distinct a.device_id) as shared_unique_devices,
        count(distinct case when b.first_store_visit_at > a.first_store_visit_at then a.device_id end) as subsequent_shift_devices
    from visits a
    inner join visits b
        on a.device_id = b.device_id
        and a.store_id <> b.store_id
    group by
        a.store_id,
        a.store_name,
        a.store_lat,
        a.store_lon,
        b.store_id,
        b.store_name,
        b.store_lat,
        b.store_lon
),

final as (
    select
        md5(concat(sp.source_store_id, '-', sp.target_store_id)) as cannibalization_pair_id,
        sp.source_store_id,
        sp.source_store_name,
        sp.source_lat,
        sp.source_lon,
        st.total_unique_visitors as source_total_visitors,
        sp.target_store_id,
        sp.target_store_name,
        sp.target_lat,
        sp.target_lon,
        sp.shared_unique_devices,
        sp.subsequent_shift_devices,
        round((sp.shared_unique_devices * 100.0) / nullif(st.total_unique_visitors, 0), 2) as cannibalization_rate_pct,
        round((sp.subsequent_shift_devices * 100.0) / nullif(st.total_unique_visitors, 0), 2) as directional_shift_pct,
        round(
            6371000 * 2 * asin(sqrt(
                power(sin(radians((sp.target_lat - sp.source_lat) / 2)), 2) +
                cos(radians(sp.source_lat)) * cos(radians(sp.target_lat)) *
                power(sin(radians((sp.target_lon - sp.source_lon) / 2)), 2)
            )), 2
        ) as inter_store_distance_meters
    from store_pairs sp
    inner join store_totals st
        on sp.source_store_id = st.store_id
)

select * from final
order by cannibalization_rate_pct desc