import React, { useState, useEffect, useMemo } from 'react';
import Papa from 'papaparse';

function parseCsvFile(csvText) {
  const parsed = Papa.parse(csvText.trim(), {
    header: true,
    dynamicTyping: true,
    skipEmptyLines: true,
  });
  return {
    fields: parsed?.meta?.fields || [],
    rows: parsed?.data || [],
  };
}

function findLatLon(rows, fields) {
  const latKey = fields.find((f) => /^(lat|latitude|store_lat)$/i.test(f.trim()));
  const lonKey = fields.find((f) => /^(lon|lng|longitude|store_lon|store_lng)$/i.test(f.trim()));
  if (!latKey || !lonKey) return [];

  return rows
    .map((r, idx) => ({
      idx,
      lat: Number(r[latKey]),
      lon: Number(r[lonKey]),
      raw: r,
    }))
    .filter((pt) => Number.isFinite(pt.lat) && Number.isFinite(pt.lon));
}

function sumColumn(rows, fields, patterns) {
  const col = fields.find((f) => patterns.some((rx) => rx.test(f.trim())));
  if (!col) return null;
  let sum = 0;
  let count = 0;
  for (const r of rows) {
    const val = Number(r[col]);
    if (Number.isFinite(val)) {
      sum += val;
      count += 1;
    }
  }
  return count > 0 ? { col, sum, avg: sum / count } : null;
}

export default function App() {
  const [footfall, setFootfall] = useState({ fields: [], rows: [] });
  const [cannibalization, setCannibalization] = useState({ fields: [], rows: [] });
  const [activeTab, setActiveTab] = useState('footfall');
  const [selectedStore, setSelectedStore] = useState('ALL');
  const [hoveredPt, setHoveredPt] = useState(null);
  const [status, setStatus] = useState('Loading Snowflake snapshots...');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let cancelled = false;
    async function loadSnapshots() {
      try {
        setStatus('Fetching CSV datasets...');
        const [r1, r2] = await Promise.all([
          fetch('/data/fct_store_footfall.csv'),
          fetch('/data/fct_store_cannibalization.csv'),
        ]);

        if (!r1.ok && !r2.ok) {
          throw new Error('Could not fetch CSV files from /data/');
        }

        if (r1.ok) {
          const d1 = parseCsvFile(await r1.text());
          if (!cancelled) setFootfall(d1);
        }

        if (r2.ok) {
          const d2 = parseCsvFile(await r2.text());
          if (!cancelled) setCannibalization(d2);
        }

        if (!cancelled) {
          setStatus('Loaded');
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(err?.message || 'Failed to load CSV datasets');
          setStatus('Error');
        }
      }
    }

    loadSnapshots();
    return () => {
      cancelled = true;
    };
  }, []);

  const currentData = activeTab === 'footfall' ? footfall : cannibalization;

  const storeCol = useMemo(
    () =>
      currentData.fields.find((f) =>
        /^(store_name|store_id|primary_store_name)$/i.test(f.trim())
      ),
    [currentData.fields]
  );

  const storeOptions = useMemo(() => {
    if (!storeCol) return [];
    const set = new Set();
    for (const r of currentData.rows) {
      if (r[storeCol] !== null && r[storeCol] !== undefined && String(r[storeCol]).trim()) {
        set.add(String(r[storeCol]).trim());
      }
    }
    return Array.from(set);
  }, [currentData.rows, storeCol]);

  const filteredRows = useMemo(() => {
    if (!storeCol || selectedStore === 'ALL') return currentData.rows;
    return currentData.rows.filter(
      (r) => String(r[storeCol] ?? '').trim() === selectedStore
    );
  }, [currentData.rows, storeCol, selectedStore]);

  const geoPoints = useMemo(
    () => findLatLon(filteredRows, currentData.fields),
    [filteredRows, currentData.fields]
  );

  const bounds = useMemo(() => {
    if (geoPoints.length === 0) return null;
    let minLat = Infinity,
      maxLat = -Infinity,
      minLon = Infinity,
      maxLon = -Infinity;
    for (const p of geoPoints) {
      if (p.lat < minLat) minLat = p.lat;
      if (p.lat > maxLat) maxLat = p.lat;
      if (p.lon < minLon) minLon = p.lon;
      if (p.lon > maxLon) maxLon = p.lon;
    }
    if (minLat === maxLat) {
      minLat -= 0.01;
      maxLat += 0.01;
    }
    if (minLon === maxLon) {
      minLon -= 0.01;
      maxLon += 0.01;
    }
    return { minLat, maxLat, minLon, maxLon };
  }, [geoPoints]);

  const kpis = useMemo(() => {
    const visitors = sumColumn(filteredRows, currentData.fields, [
      /^unique_visitors$/i,
      /visitor/i,
    ]);
    const pings = sumColumn(filteredRows, currentData.fields, [
      /^total_pings$/i,
      /ping/i,
    ]);
    const dist = sumColumn(filteredRows, currentData.fields, [
      /^avg_distance_meters$/i,
      /distance/i,
    ]);
    return { visitors, pings, dist };
  }, [filteredRows, currentData.fields]);

  const handleTabChange = (tab) => {
    setActiveTab(tab);
    setSelectedStore('ALL');
    setHoveredPt(null);
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        background: '#0f172a',
        color: '#f8fafc',
        fontFamily: 'system-ui, -apple-system, sans-serif',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <header
        style={{
          padding: '14px 24px',
          background: '#1e293b',
          borderBottom: '1px solid #334155',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '12px',
        }}
      >
        <div>
          <h1 style={{ margin: 0, fontSize: '18px', fontWeight: 700 }}>
            GeoPulse Hyper — Store Mobility & Cannibalization
          </h1>
          <div style={{ fontSize: '12px', color: '#94a3b8', marginTop: '2px' }}>
            Status: <strong style={{ color: '#38bdf8' }}>{status}</strong>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
          {storeOptions.length > 0 && (
            <select
              value={selectedStore}
              onChange={(e) => setSelectedStore(e.target.value)}
              style={{
                padding: '7px 10px',
                borderRadius: '6px',
                border: '1px solid #475569',
                background: '#0f172a',
                color: '#f8fafc',
                fontSize: '12px',
              }}
            >
              <option value="ALL">All Stores ({storeOptions.length})</option>
              {storeOptions.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          )}

          <button
            onClick={() => handleTabChange('footfall')}
            style={{
              padding: '8px 14px',
              borderRadius: '6px',
              border: '1px solid #475569',
              cursor: 'pointer',
              background: activeTab === 'footfall' ? '#0284c7' : '#0f172a',
              color: '#fff',
              fontWeight: 600,
            }}
          >
            fct_store_footfall ({footfall.rows.length})
          </button>
          <button
            onClick={() => handleTabChange('cannibalization')}
            style={{
              padding: '8px 14px',
              borderRadius: '6px',
              border: '1px solid #475569',
              cursor: 'pointer',
              background: activeTab === 'cannibalization' ? '#0284c7' : '#0f172a',
              color: '#fff',
              fontWeight: 600,
            }}
          >
            fct_store_cannibalization ({cannibalization.rows.length})
          </button>
        </div>
      </header>

      <div
        style={{
          padding: '14px 24px 0',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
          gap: '12px',
        }}
      >
        <div style={{ background: '#1e293b', border: '1px solid #334155', borderRadius: '8px', padding: '12px 14px' }}>
          <div style={{ fontSize: '11px', color: '#94a3b8' }}>SNAPSHOT ROWS</div>
          <div style={{ fontSize: '20px', fontWeight: 700, marginTop: '4px' }}>
            {filteredRows.length.toLocaleString()}
          </div>
        </div>

        {kpis.visitors && (
          <div style={{ background: '#1e293b', border: '1px solid #334155', borderRadius: '8px', padding: '12px 14px' }}>
            <div style={{ fontSize: '11px', color: '#94a3b8' }}>TOTAL UNIQUE VISITORS</div>
            <div style={{ fontSize: '20px', fontWeight: 700, color: '#38bdf8', marginTop: '4px' }}>
              {Math.round(kpis.visitors.sum).toLocaleString()}
            </div>
          </div>
        )}

        {kpis.pings && (
          <div style={{ background: '#1e293b', border: '1px solid #334155', borderRadius: '8px', padding: '12px 14px' }}>
            <div style={{ fontSize: '11px', color: '#94a3b8' }}>TOTAL PINGS</div>
            <div style={{ fontSize: '20px', fontWeight: 700, color: '#34d399', marginTop: '4px' }}>
              {Math.round(kpis.pings.sum).toLocaleString()}
            </div>
          </div>
        )}

        {kpis.dist && (
          <div style={{ background: '#1e293b', border: '1px solid #334155', borderRadius: '8px', padding: '12px 14px' }}>
            <div style={{ fontSize: '11px', color: '#94a3b8' }}>AVG DISTANCE (M)</div>
            <div style={{ fontSize: '20px', fontWeight: 700, color: '#fbbf24', marginTop: '4px' }}>
              {kpis.dist.avg.toFixed(1)}
            </div>
          </div>
        )}
      </div>

      {errorMsg && (
        <div
          style={{
            margin: '14px 24px 0',
            padding: '12px 16px',
            background: '#450a0a',
            border: '1px solid #ef4444',
            borderRadius: '8px',
            color: '#fecaca',
          }}
        >
          {errorMsg}
        </div>
      )}

      <main
        style={{
          padding: '16px 24px 24px',
          display: 'grid',
          gridTemplateColumns: 'minmax(280px, 1fr) minmax(360px, 1.4fr)',
          gap: '20px',
          flex: 1,
        }}
      >
        <section
          style={{
            background: '#1e293b',
            border: '1px solid #334155',
            borderRadius: '10px',
            padding: '16px',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '10px' }}>
            <span style={{ fontWeight: 600 }}>
              Spatial Scatter Plot ({geoPoints.length} geo-located points)
            </span>
            {hoveredPt && (
              <span style={{ fontSize: '11px', color: '#38bdf8' }}>
                {hoveredPt.lat.toFixed(4)}, {hoveredPt.lon.toFixed(4)}
              </span>
            )}
          </div>

          {bounds ? (
            <svg
              viewBox="0 0 400 280"
              style={{
                width: '100%',
                height: '280px',
                background: '#0b1120',
                borderRadius: '8px',
                border: '1px solid #1e293b',
              }}
            >
              {geoPoints.map((pt) => {
                const cx =
                  24 +
                  ((pt.lon - bounds.minLon) / (bounds.maxLon - bounds.minLon)) *
                    352;
                const cy =
                  256 -
                  ((pt.lat - bounds.minLat) / (bounds.maxLat - bounds.minLat)) *
                    232;
                return (
                  <circle
                    key={pt.idx}
                    cx={cx}
                    cy={cy}
                    r="4"
                    fill="#38bdf8"
                    fillOpacity="0.7"
                    style={{ cursor: 'pointer' }}
                    onMouseEnter={() => setHoveredPt(pt)}
                    onMouseLeave={() => setHoveredPt(null)}
                  />
                );
              })}
            </svg>
          ) : (
            <div
              style={{
                height: '280px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: '#0b1120',
                borderRadius: '8px',
                color: '#94a3b8',
                fontSize: '13px',
                textAlign: 'center',
                padding: '16px',
              }}
            >
              No latitude/longitude columns in this snapshot — preview table & columns are shown on the right.
            </div>
          )}

          <div style={{ marginTop: '14px', fontSize: '12px', color: '#cbd5e1' }}>
            <strong>Columns ({currentData.fields.length}):</strong>{' '}
            {currentData.fields.join(', ') || 'None'}
          </div>
        </section>

        <section
          style={{
            background: '#1e293b',
            border: '1px solid #334155',
            borderRadius: '10px',
            padding: '16px',
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <div style={{ fontWeight: 600, marginBottom: '10px' }}>
            Data Preview (showing up to 50 of {filteredRows.length} rows)
          </div>

          <div style={{ overflow: 'auto', maxHeight: '420px' }}>
            <table
              style={{
                width: '100%',
                borderCollapse: 'collapse',
                fontSize: '12px',
              }}
            >
              <thead>
                <tr>
                  {currentData.fields.map((col) => (
                    <th
                      key={col}
                      style={{
                        textAlign: 'left',
                        padding: '8px 10px',
                        borderBottom: '1px solid #475569',
                        background: '#0f172a',
                        position: 'sticky',
                        top: 0,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredRows.slice(0, 50).map((row, rIdx) => (
                  <tr key={rIdx}>
                    {currentData.fields.map((col) => (
                      <td
                        key={col}
                        style={{
                          padding: '7px 10px',
                          borderBottom: '1px solid #334155',
                          color: '#e2e8f0',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {row[col] === null || row[col] === undefined
                          ? '—'
                          : String(row[col])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </div>
  );
}