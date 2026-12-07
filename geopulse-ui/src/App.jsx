import React, { useState, useMemo } from 'react';
import Papa from 'papaparse';

function parseCsvText(csvText) {
  const cleaned = csvText.replace(/^\uFEFF/, '').trim();
  if (!cleaned) {
    throw new Error('Selected CSV file is empty.');
  }

  const parsed = Papa.parse(cleaned, {
    header: true,
    dynamicTyping: true,
    skipEmptyLines: true,
  });

  const fields = (parsed?.meta?.fields || []).filter((f) => f && f.trim() !== '');
  const rows = (parsed?.data || []).filter((row) =>
    Object.values(row).some((v) => v !== null && v !== undefined && String(v).trim() !== '')
  );

  if (fields.length === 0 || rows.length === 0) {
    throw new Error('Could not find valid headers or data rows in the CSV file.');
  }

  return { fields, rows };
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
  const [footfall, setFootfall] = useState({ fileName: '', fields: [], rows: [] });
  const [cannibalization, setCannibalization] = useState({ fileName: '', fields: [], rows: [] });
  const [activeTab, setActiveTab] = useState('footfall');
  const [selectedStore, setSelectedStore] = useState('ALL');
  const [hoveredPt, setHoveredPt] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');

  const handleFileUpload = (event, targetDataset) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setErrorMsg('');
    const reader = new FileReader();

    reader.onload = (e) => {
      try {
        const text = String(e.target?.result || '');
        const { fields, rows } = parseCsvText(text);

        if (targetDataset === 'footfall') {
          setFootfall({ fileName: file.name, fields, rows });
          setActiveTab('footfall');
        } else {
          setCannibalization({ fileName: file.name, fields, rows });
          setActiveTab('cannibalization');
        }

        setSelectedStore('ALL');
        setHoveredPt(null);
      } catch (err) {
        setErrorMsg(`${file.name}: ${err?.message || 'Failed to parse CSV file.'}`);
      } finally {
        event.target.value = '';
      }
    };

    reader.onerror = () => {
      setErrorMsg(`Unable to read file "${file.name}". Please try again.`);
      event.target.value = '';
    };

    reader.readAsText(file);
  };

  const currentData = activeTab === 'footfall' ? footfall : cannibalization;
  const hasData = currentData.rows.length > 0;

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
    const overlap = sumColumn(filteredRows, currentData.fields, [
      /overlap/i,
      /cannibal/i,
      /share/i,
    ]);
    return { visitors, pings, dist, overlap };
  }, [filteredRows, currentData.fields]);

  const cannibalizationSummary = useMemo(() => {
    const rows = cannibalization.rows;
    const fields = cannibalization.fields;
    const titledCount = rows.filter((r) => String(r.TITLE || r.title || '').trim()).length;
    const storePairs = new Set(
      rows
        .map((r) => r.store_id || r.primary_store_id || r.store_name)
        .filter(Boolean)
    ).size;
    return {
      columnCount: fields.length,
      titledCount,
      storePairs,
    };
  }, [cannibalization]);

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
            {hasData ? (
              <>
                Loaded File: <strong style={{ color: '#38bdf8' }}>{currentData.fileName}</strong>
              </>
            ) : (
              'Select CSV snapshot files to visualize footfall & cannibalization data'
            )}
          </div>
        </div>

        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
          <label
            style={{
              padding: '8px 12px',
              borderRadius: '6px',
              border: '1px solid #0284c7',
              background: '#0c4a6e',
              color: '#e0f2fe',
              fontSize: '12px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            + Upload Footfall CSV
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => handleFileUpload(e, 'footfall')}
              style={{ display: 'none' }}
            />
          </label>

          <label
            style={{
              padding: '8px 12px',
              borderRadius: '6px',
              border: '1px solid #7c3aed',
              background: '#3b0764',
              color: '#f3e8ff',
              fontSize: '12px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            + Upload Cannibalization CSV
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => handleFileUpload(e, 'cannibalization')}
              style={{ display: 'none' }}
            />
          </label>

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
              fontSize: '12px',
            }}
          >
            Footfall ({footfall.rows.length})
          </button>

          <button
            onClick={() => handleTabChange('cannibalization')}
            style={{
              padding: '8px 14px',
              borderRadius: '6px',
              border: '1px solid #475569',
              cursor: 'pointer',
              background: activeTab === 'cannibalization' ? '#7c3aed' : '#0f172a',
              color: '#fff',
              fontWeight: 600,
              fontSize: '12px',
            }}
          >
            Cannibalization ({cannibalization.rows.length})
          </button>
        </div>
      </header>

      {errorMsg && (
        <div
          style={{
            margin: '14px 24px 0',
            padding: '12px 16px',
            background: '#450a0a',
            border: '1px solid #ef4444',
            borderRadius: '8px',
            color: '#fecaca',
            fontSize: '13px',
          }}
        >
          {errorMsg}
        </div>
      )}

      {!hasData ? (
        <div
          style={{
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '24px',
          }}
        >
          <div
            style={{
              maxWidth: '520px',
              width: '100%',
              background: '#1e293b',
              border: '2px dashed #475569',
              borderRadius: '14px',
              padding: '36px 28px',
              textAlign: 'center',
            }}
          >
            <h2 style={{ margin: '0 0 8px', fontSize: '20px' }}>
              No {activeTab === 'footfall' ? 'Footfall' : 'Cannibalization'} CSV Loaded Yet
            </h2>
            <p style={{ margin: '0 0 22px', fontSize: '13px', color: '#94a3b8', lineHeight: 1.5 }}>
              Select your Snowflake snapshot CSV file (
              <code>
                {activeTab === 'footfall'
                  ? 'fct_store_footfall.csv'
                  : 'fct_store_cannibalization.csv'}
              </code>
              ) from your computer to render KPIs, spatial points, and data preview.
            </p>

            <label
              style={{
                display: 'inline-block',
                padding: '10px 20px',
                borderRadius: '8px',
                background: activeTab === 'footfall' ? '#0284c7' : '#7c3aed',
                color: '#ffffff',
                fontWeight: 600,
                fontSize: '14px',
                cursor: 'pointer',
              }}
            >
              Choose {activeTab === 'footfall' ? 'fct_store_footfall.csv' : 'fct_store_cannibalization.csv'}
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => handleFileUpload(e, activeTab)}
                style={{ display: 'none' }}
              />
            </label>
          </div>
        </div>
      ) : (
        <>
          <div
            style={{
              padding: '14px 24px 0',
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
              gap: '12px',
            }}
          >
            <div style={{ background: '#1e293b', border: '1px solid #334155', borderRadius: '8px', padding: '12px 14px' }}>
              <div style={{ fontSize: '11px', color: '#94a3b8' }}>LOADED ROWS</div>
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

            {kpis.overlap && (
              <div style={{ background: '#1e293b', border: '1px solid #334155', borderRadius: '8px', padding: '12px 14px' }}>
                <div style={{ fontSize: '11px', color: '#94a3b8' }}>AVG OVERLAP / CANNIBALIZATION</div>
                <div style={{ fontSize: '20px', fontWeight: 700, color: '#f472b6', marginTop: '4px' }}>
                  {kpis.overlap.avg.toFixed(2)}
                </div>
              </div>
            )}

            {activeTab === 'cannibalization' && (
              <>
                <div style={{ background: '#1e293b', border: '1px solid #334155', borderRadius: '8px', padding: '12px 14px' }}>
                  <div style={{ fontSize: '11px', color: '#94a3b8' }}>SCHEMA COLUMNS</div>
                  <div style={{ fontSize: '20px', fontWeight: 700, color: '#38bdf8', marginTop: '4px' }}>
                    {cannibalizationSummary.columnCount}
                  </div>
                </div>

                <div style={{ background: '#1e293b', border: '1px solid #334155', borderRadius: '8px', padding: '12px 14px' }}>
                  <div style={{ fontSize: '11px', color: '#94a3b8' }}>
                    {cannibalizationSummary.storePairs > 0 ? 'TRACKED STORE PAIRS' : 'ASSIGNED ROLES / TITLES'}
                  </div>
                  <div style={{ fontSize: '20px', fontWeight: 700, color: '#a78bfa', marginTop: '4px' }}>
                    {cannibalizationSummary.storePairs > 0
                      ? cannibalizationSummary.storePairs
                      : cannibalizationSummary.titledCount}
                  </div>
                </div>
              </>
            )}
          </div>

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
                        fill={activeTab === 'footfall' ? '#38bdf8' : '#a855f7'}
                        fillOpacity="0.75"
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
                  No latitude/longitude columns in this CSV — KPI summary & table preview are active.
                </div>
              )}

              <div style={{ marginTop: '14px', fontSize: '12px', color: '#cbd5e1' }}>
                <strong>Columns ({currentData.fields.length}):</strong>{' '}
                {currentData.fields.join(', ')}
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
        </>
      )}
    </div>
  );
}