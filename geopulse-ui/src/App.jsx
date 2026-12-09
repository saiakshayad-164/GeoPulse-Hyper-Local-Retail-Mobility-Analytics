import React, { useState, useMemo, useEffect } from 'react';
import Papa from 'papaparse';

function parseCsvText(csvText) {
  const cleaned = csvText.replace(/^\uFEFF/, '').trim();
  if (!cleaned) throw new Error('Selected CSV file is empty.');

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
  const latKey = fields.find((f) => /^(hex_lat|lat|latitude|store_lat)$/i.test(f.trim()));
  const lonKey = fields.find((f) => /^(hex_lon|lon|lng|longitude|store_lon|store_lng)$/i.test(f.trim()));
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

function getDensityColor(ratio) {
  const t = Math.max(0, Math.min(1, ratio));
  if (t < 0.25) return { top: '#38bdf8', left: '#0284c7', right: '#0369a1' };
  if (t < 0.5) return { top: '#34d399', left: '#059669', right: '#047857' };
  if (t < 0.75) return { top: '#fbbf24', left: '#d97706', right: '#b45309' };
  return { top: '#fb7185', left: '#e11d48', right: '#be123c' };
}

function hexPoints(cx, cy, rx, ry) {
  const pts = [];
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 3) * i;
    pts.push([cx + rx * Math.cos(angle), cy + ry * Math.sin(angle)]);
  }
  return pts;
}

export default function App() {
  const [h3Grid, setH3Grid] = useState({ fileName: '', fields: [], rows: [] });
  const [footfall, setFootfall] = useState({ fileName: '', fields: [], rows: [] });
  const [cannibalization, setCannibalization] = useState({ fileName: '', fields: [], rows: [] });

  const [activeTab, setActiveTab] = useState('h3');
  const [selectedStore, setSelectedStore] = useState('ALL');
  const [selectedPeriod, setSelectedPeriod] = useState('ALL');

  const [enable3d, setEnable3d] = useState(true);
  const [elevationScale, setElevationScale] = useState(1.2);
  const [pitchAngle, setPitchAngle] = useState(48);
  const [yawAngle, setYawAngle] = useState(-22);
  const [colorMetric, setColorMetric] = useState('total_pings');

  const [hoveredCell, setHoveredCell] = useState(null);
  const [hoveredPt, setHoveredPt] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    const autoLoad = async (url, fileName, setter) => {
      try {
        const res = await fetch(url);
        if (!res.ok) return;
        const text = await res.text();
        if (text.trim().startsWith('<!')) return;
        const { fields, rows } = parseCsvText(text);
        setter({ fileName, fields, rows });
      } catch {
        // Ignore if not present in /public
      }
    };
    autoLoad('/fct_store_h3_grid.csv', 'fct_store_h3_grid.csv', setH3Grid);
    autoLoad('/fct_store_footfall.csv', 'fct_store_footfall.csv', setFootfall);
    autoLoad('/fct_store_cannibalization.csv', 'fct_store_cannibalization.csv', setCannibalization);
  }, []);

  const handleFileUpload = (event, targetDataset) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setErrorMsg('');
    const reader = new FileReader();

    reader.onload = (e) => {
      try {
        const text = String(e.target?.result || '');
        const { fields, rows } = parseCsvText(text);

        if (targetDataset === 'h3') {
          setH3Grid({ fileName: file.name, fields, rows });
          setActiveTab('h3');
        } else if (targetDataset === 'footfall') {
          setFootfall({ fileName: file.name, fields, rows });
          setActiveTab('footfall');
        } else {
          setCannibalization({ fileName: file.name, fields, rows });
          setActiveTab('cannibalization');
        }

        setSelectedStore('ALL');
        setSelectedPeriod('ALL');
        setHoveredCell(null);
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

  const currentData =
    activeTab === 'h3' ? h3Grid : activeTab === 'footfall' ? footfall : cannibalization;
  const hasData = currentData.rows.length > 0;

  const storeCol = useMemo(
    () =>
      currentData.fields.find((f) =>
        /^(store_name|store_id|primary_store_name)$/i.test(f.trim())
      ),
    [currentData.fields]
  );

  const periodCol = useMemo(
    () => currentData.fields.find((f) => /^time_period_label$/i.test(f.trim())),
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
    return Array.from(set).sort();
  }, [currentData.rows, storeCol]);

  const filteredRows = useMemo(() => {
    return currentData.rows.filter((r) => {
      const storeMatch =
        !storeCol ||
        selectedStore === 'ALL' ||
        String(r[storeCol] ?? '').trim() === selectedStore;
      const periodMatch =
        !periodCol ||
        selectedPeriod === 'ALL' ||
        String(r[periodCol] ?? '').trim() === selectedPeriod;
      return storeMatch && periodMatch;
    });
  }, [currentData.rows, storeCol, selectedStore, periodCol, selectedPeriod]);

  const aggregatedHexCells = useMemo(() => {
    if (activeTab !== 'h3' || filteredRows.length === 0) return [];
    const byHex = new Map();

    for (const r of filteredRows) {
      const h3Index = String(r.h3_index || r.H3_INDEX || '').trim();
      const lat = Number(r.hex_lat ?? r.HEX_LAT ?? r.latitude);
      const lon = Number(r.hex_lon ?? r.HEX_LON ?? r.longitude);
      if (!h3Index || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;

      const visitors = Number(r.unique_visitors ?? r.UNIQUE_VISITORS ?? 0) || 0;
      const pings = Number(r.total_pings ?? r.TOTAL_PINGS ?? 0) || 0;
      const dist = Number(r.avg_distance_meters ?? r.AVG_DISTANCE_METERS ?? 0) || 0;
      const storeName = String(r.store_name ?? r.STORE_NAME ?? r.store_id ?? '');
      const area = String(r.area ?? r.AREA ?? '');

      if (!byHex.has(h3Index)) {
        byHex.set(h3Index, {
          h3_index: h3Index,
          latSum: lat,
          lonSum: lon,
          count: 1,
          unique_visitors: visitors,
          total_pings: pings,
          distSum: dist,
          store_name: storeName,
          area,
        });
      } else {
        const cur = byHex.get(h3Index);
        cur.latSum += lat;
        cur.lonSum += lon;
        cur.count += 1;
        cur.unique_visitors += visitors;
        cur.total_pings += pings;
        cur.distSum += dist;
      }
    }

    return Array.from(byHex.values()).map((c) => ({
      h3_index: c.h3_index,
      lat: c.latSum / c.count,
      lon: c.lonSum / c.count,
      unique_visitors: c.unique_visitors,
      total_pings: c.total_pings,
      avg_distance_meters: c.distSum / c.count,
      store_name: c.store_name,
      area: c.area,
    }));
  }, [activeTab, filteredRows]);

  const projectedHexTowers = useMemo(() => {
    if (aggregatedHexCells.length === 0) return [];

    let minLat = Infinity,
      maxLat = -Infinity,
      minLon = Infinity,
      maxLon = -Infinity,
      maxVisitors = 1,
      maxColorVal = 1;

    for (const c of aggregatedHexCells) {
      if (c.lat < minLat) minLat = c.lat;
      if (c.lat > maxLat) maxLat = c.lat;
      if (c.lon < minLon) minLon = c.lon;
      if (c.lon > maxLon) maxLon = c.lon;
      if (c.unique_visitors > maxVisitors) maxVisitors = c.unique_visitors;
      const cVal = colorMetric === 'unique_visitors' ? c.unique_visitors : c.total_pings;
      if (cVal > maxColorVal) maxColorVal = cVal;
    }

    const midLat = (minLat + maxLat) / 2;
    const midLon = (minLon + maxLon) / 2;
    const spanLat = Math.max(maxLat - minLat, 0.006);
    const spanLon = Math.max(maxLon - minLon, 0.006);

    const yawRad = (yawAngle * Math.PI) / 180;
    const pitchRad = (pitchAngle * Math.PI) / 180;
    const cosY = Math.cos(yawRad);
    const sinY = Math.sin(yawRad);
    const tiltFactor = enable3d ? Math.cos(pitchRad) : 1;

    const hexRx = 8.5;
    const hexRy = hexRx * tiltFactor;

    return aggregatedHexCells
      .map((cell) => {
        const nx = ((cell.lon - midLon) / (spanLon / 2)) * 220;
        const ny = -((cell.lat - midLat) / (spanLat / 2)) * 165;

        const rx = nx * cosY - ny * sinY;
        const ry = nx * sinY + ny * cosY;

        const sx = 340 + rx;
        const sy = 240 + ry * tiltFactor;

        const visitorRatio = cell.unique_visitors / maxVisitors;
        const densityVal =
          colorMetric === 'unique_visitors' ? cell.unique_visitors : cell.total_pings;
        const colorRatio = densityVal / maxColorVal;

        const towerHeight = enable3d
          ? Math.max(4, visitorRatio * 115 * elevationScale * Math.sin(pitchRad))
          : 0;

        return {
          ...cell,
          sx,
          sy,
          depth: ry,
          hexRx,
          hexRy,
          towerHeight,
          colors: getDensityColor(colorRatio),
        };
      })
      .sort((a, b) => a.depth - b.depth);
  }, [aggregatedHexCells, enable3d, elevationScale, pitchAngle, yawAngle, colorMetric]);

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

  const handleTabChange = (tab) => {
    setActiveTab(tab);
    setSelectedStore('ALL');
    setSelectedPeriod('ALL');
    setHoveredCell(null);
    setHoveredPt(null);
  };

  const handleExportKeplerH3Config = () => {
    const keplerConfig = {
      version: 'v1',
      config: {
        visState: {
          layers: [
            {
              id: 'h3_store_footfall_3d',
              type: 'hexagonId',
              config: {
                dataId: 'fct_store_h3_grid',
                label: '3D H3 Store Catchment Footfall (Res 9)',
                columns: { hex_id: 'h3_index' },
                isVisible: true,
                visConfig: {
                  opacity: 0.85,
                  colorRange: {
                    name: 'Uber Viz Sequential',
                    type: 'sequential',
                    colors: ['#38bdf8', '#34d399', '#fbbf24', '#fb7185'],
                  },
                  coverage: 0.92,
                  enable3d: enable3d,
                  elevationScale: elevationScale,
                  enableElevationZoomFactor: true,
                },
              },
              visualChannels: {
                colorField: { name: colorMetric, type: 'integer' },
                colorScale: 'quantile',
                sizeField: { name: 'unique_visitors', type: 'integer' },
                sizeScale: 'linear',
              },
            },
          ],
        },
        mapState: {
          pitch: pitchAngle,
          bearing: yawAngle,
          dragRotate: true,
        },
      },
    };

    const blob = new Blob([JSON.stringify(keplerConfig, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'kepler_h3_3d_config.json';
    a.click();
    URL.revokeObjectURL(url);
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
            GeoPulse Hyper — 3D H3 Spatial & Retail Mobility Dashboard
          </h1>
          <div style={{ fontSize: '12px', color: '#94a3b8', marginTop: '2px' }}>
            {hasData ? (
              <>
                Active Dataset: <strong style={{ color: '#38bdf8' }}>{currentData.fileName}</strong>
                {activeTab === 'h3' && (
                  <span style={{ marginLeft: '10px', color: '#34d399' }}>
                    • H3 Resolution-9 ({projectedHexTowers.length} unique hex cells)
                  </span>
                )}
              </>
            ) : (
              'Load fct_store_h3_grid.csv, footfall, or cannibalization snapshots'
            )}
          </div>
        </div>

        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
          <label
            style={{
              padding: '7px 11px',
              borderRadius: '6px',
              border: '1px solid #10b981',
              background: '#064e3b',
              color: '#d1fae5',
              fontSize: '12px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            + H3 Grid CSV
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => handleFileUpload(e, 'h3')}
              style={{ display: 'none' }}
            />
          </label>

          <label
            style={{
              padding: '7px 11px',
              borderRadius: '6px',
              border: '1px solid #0284c7',
              background: '#0c4a6e',
              color: '#e0f2fe',
              fontSize: '12px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            + Footfall CSV
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => handleFileUpload(e, 'footfall')}
              style={{ display: 'none' }}
            />
          </label>

          <label
            style={{
              padding: '7px 11px',
              borderRadius: '6px',
              border: '1px solid #7c3aed',
              background: '#3b0764',
              color: '#f3e8ff',
              fontSize: '12px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            + Cannibalization CSV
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

          {periodCol && (
            <select
              value={selectedPeriod}
              onChange={(e) => setSelectedPeriod(e.target.value)}
              style={{
                padding: '7px 10px',
                borderRadius: '6px',
                border: '1px solid #475569',
                background: '#0f172a',
                color: '#f8fafc',
                fontSize: '12px',
              }}
            >
              <option value="ALL">All Time Periods</option>
              <option value="Morning">Morning (06–11)</option>
              <option value="Afternoon">Afternoon (12–16)</option>
              <option value="Evening">Evening (17–21)</option>
              <option value="Night">Night (22–05)</option>
            </select>
          )}

          <button
            onClick={() => handleTabChange('h3')}
            style={{
              padding: '7px 13px',
              borderRadius: '6px',
              border: '1px solid #475569',
              cursor: 'pointer',
              background: activeTab === 'h3' ? '#059669' : '#0f172a',
              color: '#fff',
              fontWeight: 600,
              fontSize: '12px',
            }}
          >
            3D H3 Grid ({h3Grid.rows.length})
          </button>

          <button
            onClick={() => handleTabChange('footfall')}
            style={{
              padding: '7px 13px',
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
              padding: '7px 13px',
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
              Load{' '}
              {activeTab === 'h3'
                ? 'H3 Spatial Grid'
                : activeTab === 'footfall'
                ? 'Footfall'
                : 'Cannibalization'}{' '}
              CSV
            </h2>
            <p style={{ margin: '0 0 22px', fontSize: '13px', color: '#94a3b8', lineHeight: 1.5 }}>
              Select{' '}
              <code>
                {activeTab === 'h3'
                  ? 'fct_store_h3_grid.csv'
                  : activeTab === 'footfall'
                  ? 'fct_store_footfall.csv'
                  : 'fct_store_cannibalization.csv'}
              </code>{' '}
              to render 3D H3 hexagonal towers, KPIs, and spatial previews.
            </p>

            <label
              style={{
                display: 'inline-block',
                padding: '10px 20px',
                borderRadius: '8px',
                background:
                  activeTab === 'h3'
                    ? '#059669'
                    : activeTab === 'footfall'
                    ? '#0284c7'
                    : '#7c3aed',
                color: '#ffffff',
                fontWeight: 600,
                fontSize: '14px',
                cursor: 'pointer',
              }}
            >
              Choose CSV File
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
              gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
              gap: '12px',
            }}
          >
            <div style={{ background: '#1e293b', border: '1px solid #334155', borderRadius: '8px', padding: '12px 14px' }}>
              <div style={{ fontSize: '11px', color: '#94a3b8' }}>
                {activeTab === 'h3' ? 'ACTIVE H3 HEX CELLS' : 'LOADED ROWS'}
              </div>
              <div style={{ fontSize: '20px', fontWeight: 700, marginTop: '4px' }}>
                {(activeTab === 'h3'
                  ? projectedHexTowers.length
                  : filteredRows.length
                ).toLocaleString()}
              </div>
            </div>

            {kpis.visitors && (
              <div style={{ background: '#1e293b', border: '1px solid #334155', borderRadius: '8px', padding: '12px 14px' }}>
                <div style={{ fontSize: '11px', color: '#94a3b8' }}>UNIQUE VISITORS</div>
                <div style={{ fontSize: '20px', fontWeight: 700, color: '#38bdf8', marginTop: '4px' }}>
                  {Math.round(kpis.visitors.sum).toLocaleString()}
                </div>
              </div>
            )}

            {kpis.pings && (
              <div style={{ background: '#1e293b', border: '1px solid #334155', borderRadius: '8px', padding: '12px 14px' }}>
                <div style={{ fontSize: '11px', color: '#94a3b8' }}>TOTAL GPS PINGS</div>
                <div style={{ fontSize: '20px', fontWeight: 700, color: '#34d399', marginTop: '4px' }}>
                  {Math.round(kpis.pings.sum).toLocaleString()}
                </div>
              </div>
            )}

            {kpis.dist && (
              <div style={{ background: '#1e293b', border: '1px solid #334155', borderRadius: '8px', padding: '12px 14px' }}>
                <div style={{ fontSize: '11px', color: '#94a3b8' }}>AVG CATCHMENT DIST (M)</div>
                <div style={{ fontSize: '20px', fontWeight: 700, color: '#fbbf24', marginTop: '4px' }}>
                  {kpis.dist.avg.toFixed(1)}
                </div>
              </div>
            )}

            {kpis.overlap && (
              <div style={{ background: '#1e293b', border: '1px solid #334155', borderRadius: '8px', padding: '12px 14px' }}>
                <div style={{ fontSize: '11px', color: '#94a3b8' }}>AVG CANNIBALIZATION %</div>
                <div style={{ fontSize: '20px', fontWeight: 700, color: '#f472b6', marginTop: '4px' }}>
                  {kpis.overlap.avg.toFixed(2)}%
                </div>
              </div>
            )}
          </div>

          <main
            style={{
              padding: '16px 24px 24px',
              display: 'grid',
              gridTemplateColumns: 'minmax(380px, 1.35fr) minmax(320px, 1fr)',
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
              {activeTab === 'h3' ? (
                <>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: '8px',
                      marginBottom: '10px',
                    }}
                  >
                    <div>
                      <span style={{ fontWeight: 700, fontSize: '14px' }}>
                        3D H3 Hexagon Grid Layer (Resolution 9)
                      </span>
                      <div style={{ fontSize: '11px', color: '#94a3b8' }}>
                        Elevation = <code>unique_visitors</code> • Color Scale ={' '}
                        <code>{colorMetric}</code>
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                      <button
                        onClick={() => setEnable3d((v) => !v)}
                        style={{
                          padding: '5px 10px',
                          borderRadius: '6px',
                          border: '1px solid #10b981',
                          background: enable3d ? '#059669' : '#0f172a',
                          color: '#fff',
                          fontSize: '11px',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        enable3d: {enable3d ? 'true' : 'false'}
                      </button>

                      <button
                        onClick={handleExportKeplerH3Config}
                        style={{
                          padding: '5px 10px',
                          borderRadius: '6px',
                          border: '1px solid #475569',
                          background: '#0f172a',
                          color: '#38bdf8',
                          fontSize: '11px',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        Export Kepler 3D JSON
                      </button>
                    </div>
                  </div>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
                      gap: '10px',
                      background: '#0f172a',
                      padding: '10px 12px',
                      borderRadius: '8px',
                      marginBottom: '10px',
                      fontSize: '11px',
                      color: '#cbd5e1',
                    }}
                  >
                    <label>
                      Elevation Scale: <strong>{elevationScale.toFixed(1)}x</strong>
                      <input
                        type="range"
                        min="0.3"
                        max="2.5"
                        step="0.1"
                        value={elevationScale}
                        onChange={(e) => setElevationScale(Number(e.target.value))}
                        style={{ width: '100%' }}
                      />
                    </label>

                    <label>
                      3D Map Pitch: <strong>{pitchAngle}°</strong>
                      <input
                        type="range"
                        min="15"
                        max="68"
                        step="1"
                        value={pitchAngle}
                        onChange={(e) => setPitchAngle(Number(e.target.value))}
                        style={{ width: '100%' }}
                      />
                    </label>

                    <label>
                      Bearing / Rotate: <strong>{yawAngle}°</strong>
                      <input
                        type="range"
                        min="-90"
                        max="90"
                        step="2"
                        value={yawAngle}
                        onChange={(e) => setYawAngle(Number(e.target.value))}
                        style={{ width: '100%' }}
                      />
                    </label>

                    <label>
                      Color Density Field
                      <select
                        value={colorMetric}
                        onChange={(e) => setColorMetric(e.target.value)}
                        style={{
                          width: '100%',
                          marginTop: '3px',
                          padding: '3px 6px',
                          borderRadius: '4px',
                          background: '#1e293b',
                          color: '#f8fafc',
                          border: '1px solid #334155',
                          fontSize: '11px',
                        }}
                      >
                        <option value="total_pings">total_pings (Density)</option>
                        <option value="unique_visitors">unique_visitors</option>
                      </select>
                    </label>
                  </div>

                  <div style={{ position: 'relative' }}>
                    <svg
                      viewBox="0 0 680 430"
                      style={{
                        width: '100%',
                        height: '380px',
                        background: 'radial-gradient(circle at 50% 45%, #111c33 0%, #070d19 100%)',
                        borderRadius: '8px',
                        border: '1px solid #334155',
                      }}
                    >
                      <g stroke="#1e293b" strokeWidth="1" opacity="0.6">
                        <line x1="80" y1="240" x2="600" y2="240" />
                        <line x1="340" y1="60" x2="340" y2="395" />
                        <ellipse cx="340" cy="240" rx="235" ry="135" fill="none" />
                        <ellipse cx="340" cy="240" rx="145" ry="82" fill="none" />
                      </g>

                      {projectedHexTowers.map((t) => {
                        const basePts = hexPoints(t.sx, t.sy, t.hexRx, t.hexRy);
                        const topPts = hexPoints(
                          t.sx,
                          t.sy - t.towerHeight,
                          t.hexRx,
                          t.hexRy
                        );
                        const isHovered = hoveredCell?.h3_index === t.h3_index;

                        const sideQuads = [
                          [basePts[0], basePts[1], topPts[1], topPts[0], t.colors.right],
                          [basePts[1], basePts[2], topPts[2], topPts[1], t.colors.left],
                          [basePts[2], basePts[3], topPts[3], topPts[2], t.colors.right],
                        ];

                        return (
                          <g
                            key={t.h3_index}
                            style={{ cursor: 'pointer' }}
                            onMouseEnter={() => setHoveredCell(t)}
                            onMouseLeave={() => setHoveredCell(null)}
                          >
                            {enable3d &&
                              t.towerHeight > 1 &&
                              sideQuads.map(([b1, b2, t2, t1, fill], idx) => (
                                <polygon
                                  key={idx}
                                  points={`${b1[0]},${b1[1]} ${b2[0]},${b2[1]} ${t2[0]},${t2[1]} ${t1[0]},${t1[1]}`}
                                  fill={fill}
                                  fillOpacity={isHovered ? 1 : 0.88}
                                  stroke="#0f172a"
                                  strokeWidth="0.4"
                                />
                              ))}

                            <polygon
                              points={topPts.map((p) => `${p[0]},${p[1]}`).join(' ')}
                              fill={isHovered ? '#ffffff' : t.colors.top}
                              fillOpacity={isHovered ? 0.95 : 0.9}
                              stroke={isHovered ? '#38bdf8' : '#0f172a'}
                              strokeWidth={isHovered ? '1.4' : '0.6'}
                            />
                          </g>
                        );
                      })}
                    </svg>

                    {hoveredCell && (
                      <div
                        style={{
                          position: 'absolute',
                          top: '12px',
                          left: '12px',
                          background: 'rgba(15, 23, 42, 0.94)',
                          border: '1px solid #38bdf8',
                          borderRadius: '8px',
                          padding: '10px 12px',
                          fontSize: '12px',
                          pointerEvents: 'none',
                          boxShadow: '0 8px 20px rgba(0,0,0,0.45)',
                        }}
                      >
                        <div style={{ fontWeight: 700, color: '#38bdf8', marginBottom: '4px' }}>
                          H3 Cell: {hoveredCell.h3_index}
                        </div>
                        <div>
                          Store: <strong>{hoveredCell.store_name}</strong> ({hoveredCell.area})
                        </div>
                        <div>
                          Unique Visitors (Height):{' '}
                          <strong style={{ color: '#34d399' }}>
                            {hoveredCell.unique_visitors}
                          </strong>
                        </div>
                        <div>
                          Total Pings (Density):{' '}
                          <strong style={{ color: '#fbbf24' }}>{hoveredCell.total_pings}</strong>
                        </div>
                        <div style={{ fontSize: '11px', color: '#94a3b8', marginTop: '2px' }}>
                          Center: {hoveredCell.lat.toFixed(5)}, {hoveredCell.lon.toFixed(5)}
                        </div>
                      </div>
                    )}

                    <div
                      style={{
                        position: 'absolute',
                        bottom: '12px',
                        right: '12px',
                        background: 'rgba(15, 23, 42, 0.88)',
                        border: '1px solid #334155',
                        borderRadius: '6px',
                        padding: '6px 10px',
                        fontSize: '11px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                      }}
                    >
                      <span style={{ color: '#94a3b8' }}>Low Density</span>
                      <span style={{ width: 12, height: 10, background: '#38bdf8', borderRadius: 2 }} />
                      <span style={{ width: 12, height: 10, background: '#34d399', borderRadius: 2 }} />
                      <span style={{ width: 12, height: 10, background: '#fbbf24', borderRadius: 2 }} />
                      <span style={{ width: 12, height: 10, background: '#fb7185', borderRadius: 2 }} />
                      <span style={{ color: '#94a3b8' }}>Peak Footfall</span>
                    </div>
                  </div>
                </>
              ) : (
                <>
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
                        height: '320px',
                        background: '#0b1120',
                        borderRadius: '8px',
                        border: '1px solid #1e293b',
                      }}
                    >
                      {geoPoints.map((pt) => {
                        const cx =
                          24 +
                          ((pt.lon - bounds.minLon) / (bounds.maxLon - bounds.minLon)) * 352;
                        const cy =
                          256 -
                          ((pt.lat - bounds.minLat) / (bounds.maxLat - bounds.minLat)) * 232;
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
                        height: '320px',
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
                </>
              )}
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

              <div style={{ overflow: 'auto', maxHeight: '460px' }}>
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