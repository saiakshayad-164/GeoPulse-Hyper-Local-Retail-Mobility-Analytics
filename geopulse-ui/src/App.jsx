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

  const [activeTab, setActiveTab] = useState('cannibalization');
  const [selectedStore, setSelectedStore] = useState('ALL');
  const [selectedPeriod, setSelectedPeriod] = useState('ALL');

  // Day 2: 3D H3 Hexagon Layer State
  const [enable3d, setEnable3d] = useState(true);
  const [elevationScale, setElevationScale] = useState(1.2);
  const [pitchAngle, setPitchAngle] = useState(48);
  const [yawAngle, setYawAngle] = useState(-22);
  const [colorMetric, setColorMetric] = useState('total_pings');

  // Day 3: 3D Cannibalization Arc Layer & Store Scenario Simulator State
  const [highOverlapOnly, setHighOverlapOnly] = useState(false);
  const [newStoreImpactMode, setNewStoreImpactMode] = useState(false);
  const [impactTargetStore, setImpactTargetStore] = useState('ALL');
  const [arcHeightScale, setArcHeightScale] = useState(1.2);
  const [trafficShiftMultiplier, setTrafficShiftMultiplier] = useState(1.0);

  const [hoveredCell, setHoveredCell] = useState(null);
  const [hoveredArc, setHoveredArc] = useState(null);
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
        setHoveredArc(null);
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
        /^(store_name|store_id|source_store_name|primary_store_name)$/i.test(f.trim())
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

  // Distinct target stores for "New Store Impact" scenario dropdown
  const targetStoreOptions = useMemo(() => {
    const set = new Set();
    for (const r of cannibalization.rows) {
      const tName = String(r.target_store_name ?? r.TARGET_STORE_NAME ?? '').trim();
      if (tName) set.add(tName);
    }
    return Array.from(set).sort();
  }, [cannibalization.rows]);

  // Identify proposed / newest stores automatically (stores containing "Proposed" or highest net inflow)
  const proposedStoreNames = useMemo(() => {
    const explicit = targetStoreOptions.filter((name) => /proposed|new/i.test(name));
    if (explicit.length > 0) return new Set(explicit);
    // Fallback: top target store receiving the highest directional visitor shift
    const inflow = new Map();
    for (const r of cannibalization.rows) {
      const tName = String(r.target_store_name ?? r.TARGET_STORE_NAME ?? '').trim();
      const shift = Number(r.subsequent_shift_devices ?? r.SUBSEQUENT_SHIFT_DEVICES ?? 0) || 0;
      if (tName) inflow.set(tName, (inflow.get(tName) || 0) + shift);
    }
    const sorted = Array.from(inflow.entries()).sort((a, b) => b[1] - a[1]);
    return new Set(sorted.slice(0, 1).map(([name]) => name));
  }, [cannibalization.rows, targetStoreOptions]);

  const filteredRows = useMemo(() => {
    return currentData.rows.filter((r) => {
      if (activeTab === 'cannibalization') {
        const srcName = String(r.source_store_name ?? r.SOURCE_STORE_NAME ?? '').trim();
        const tgtName = String(r.target_store_name ?? r.TARGET_STORE_NAME ?? '').trim();
        const rawRate = Number(r.cannibalization_rate_pct ?? r.CANNIBALIZATION_RATE_PCT ?? 0) || 0;
        const simRate = rawRate * trafficShiftMultiplier;

        if (selectedStore !== 'ALL' && srcName !== selectedStore && tgtName !== selectedStore) {
          return false;
        }
        if (highOverlapOnly && simRate <= 25) {
          return false;
        }
        if (newStoreImpactMode) {
          if (impactTargetStore !== 'ALL') {
            if (tgtName !== impactTargetStore) return false;
          } else if (proposedStoreNames.size > 0 && !proposedStoreNames.has(tgtName)) {
            return false;
          }
        }
        return true;
      }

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
  }, [
    currentData.rows,
    activeTab,
    storeCol,
    selectedStore,
    periodCol,
    selectedPeriod,
    highOverlapOnly,
    newStoreImpactMode,
    impactTargetStore,
    proposedStoreNames,
    trafficShiftMultiplier,
  ]);

  // Day 2: H3 Hex Aggregation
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

  // Day 3: 3D Origin-Destination Cannibalization Arc Projection (Store A -> Store B)
  const projectedArcData = useMemo(() => {
    if (activeTab !== 'cannibalization' || cannibalization.rows.length === 0) {
      return { nodes: [], arcs: [] };
    }

    const nodeMap = new Map();
    const rawPairs = [];

    for (const r of cannibalization.rows) {
      const sLat = Number(r.source_lat ?? r.SOURCE_LAT);
      const sLon = Number(r.source_lon ?? r.SOURCE_LON);
      const tLat = Number(r.target_lat ?? r.TARGET_LAT);
      const tLon = Number(r.target_lon ?? r.TARGET_LON);
      if (
        !Number.isFinite(sLat) ||
        !Number.isFinite(sLon) ||
        !Number.isFinite(tLat) ||
        !Number.isFinite(tLon)
      ) {
        continue;
      }

      const srcId = String(r.source_store_id ?? r.SOURCE_STORE_ID ?? '');
      const srcName = String(r.source_store_name ?? r.SOURCE_STORE_NAME ?? srcId);
      const tgtId = String(r.target_store_id ?? r.TARGET_STORE_ID ?? '');
      const tgtName = String(r.target_store_name ?? r.TARGET_STORE_NAME ?? tgtId);
      const visitors = Number(r.source_total_visitors ?? r.SOURCE_TOTAL_VISITORS ?? 0) || 0;

      if (!nodeMap.has(srcName)) {
        nodeMap.set(srcName, { id: srcId, name: srcName, lat: sLat, lon: sLon, visitors });
      }
      if (!nodeMap.has(tgtName)) {
        nodeMap.set(tgtName, { id: tgtId, name: tgtName, lat: tLat, lon: tLon, visitors: 0 });
      }
      rawPairs.push(r);
    }

    if (nodeMap.size === 0) return { nodes: [], arcs: [] };

    let minLat = Infinity,
      maxLat = -Infinity,
      minLon = Infinity,
      maxLon = -Infinity;

    for (const n of nodeMap.values()) {
      if (n.lat < minLat) minLat = n.lat;
      if (n.lat > maxLat) maxLat = n.lat;
      if (n.lon < minLon) minLon = n.lon;
      if (n.lon > maxLon) maxLon = n.lon;
    }

    const midLat = (minLat + maxLat) / 2;
    const midLon = (minLon + maxLon) / 2;
    const spanLat = Math.max(maxLat - minLat, 0.008);
    const spanLon = Math.max(maxLon - minLon, 0.008);

    const yawRad = (yawAngle * Math.PI) / 180;
    const pitchRad = (pitchAngle * Math.PI) / 180;
    const cosY = Math.cos(yawRad);
    const sinY = Math.sin(yawRad);
    const tiltFactor = enable3d ? Math.cos(pitchRad) : 1;

    const projectCoord = (lat, lon) => {
      const nx = ((lon - midLon) / (spanLon / 2)) * 230;
      const ny = -((lat - midLat) / (spanLat / 2)) * 170;
      const rx = nx * cosY - ny * sinY;
      const ry = nx * sinY + ny * cosY;
      return { sx: 340 + rx, sy: 255 + ry * tiltFactor };
    };

    const nodes = Array.from(nodeMap.values()).map((n) => ({
      ...n,
      ...projectCoord(n.lat, n.lon),
      isProposed: proposedStoreNames.has(n.name),
    }));

    const visibleIds = new Set(
      filteredRows.map((r) => String(r.cannibalization_pair_id ?? r.CANNIBALIZATION_PAIR_ID ?? ''))
    );

    const arcs = rawPairs
      .map((r, idx) => {
        const pairId = String(r.cannibalization_pair_id ?? r.CANNIBALIZATION_PAIR_ID ?? idx);
        const srcName = String(r.source_store_name ?? r.SOURCE_STORE_NAME ?? '');
        const tgtName = String(r.target_store_name ?? r.TARGET_STORE_NAME ?? '');
        const sLat = Number(r.source_lat ?? r.SOURCE_LAT);
        const sLon = Number(r.source_lon ?? r.SOURCE_LON);
        const tLat = Number(r.target_lat ?? r.TARGET_LAT);
        const tLon = Number(r.target_lon ?? r.TARGET_LON);

        const baseRate = Number(r.cannibalization_rate_pct ?? r.CANNIBALIZATION_RATE_PCT ?? 0) || 0;
        const rate = +(baseRate * trafficShiftMultiplier).toFixed(2);
        const shiftPct =
          +((Number(r.directional_shift_pct ?? r.DIRECTIONAL_SHIFT_PCT ?? 0) || 0) *
            trafficShiftMultiplier).toFixed(2);
        const sharedDevices = Math.round(
          (Number(r.shared_unique_devices ?? r.SHARED_UNIQUE_DEVICES ?? 0) || 0) *
            trafficShiftMultiplier
        );
        const shiftDevices = Math.round(
          (Number(r.subsequent_shift_devices ?? r.SUBSEQUENT_SHIFT_DEVICES ?? 0) || 0) *
            trafficShiftMultiplier
        );
        const distMeters = Number(r.inter_store_distance_meters ?? r.INTER_STORE_DISTANCE_METERS ?? 0) || 0;

        const p1 = projectCoord(sLat, sLon);
        const p2 = projectCoord(tLat, tLon);
        const chord = Math.hypot(p2.sx - p1.sx, p2.sy - p1.sy);

        // 3D parabolic apex height proportional to cannibalization rate & pitch
        const apexLift = enable3d
          ? (32 + rate * 2.1 + chord * 0.14) * arcHeightScale * Math.sin(pitchRad)
          : 12;

        const ctrlX = (p1.sx + p2.sx) / 2;
        const ctrlY = (p1.sy + p2.sy) / 2 - apexLift;

        // Point on quadratic Bezier at t=0.72 for directional arrowhead
        const t = 0.72;
        const arrowX = (1 - t) * (1 - t) * p1.sx + 2 * (1 - t) * t * ctrlX + t * t * p2.sx;
        const arrowY = (1 - t) * (1 - t) * p1.sy + 2 * (1 - t) * t * ctrlY + t * t * p2.sy;
        const dx = 2 * (1 - t) * (ctrlX - p1.sx) + 2 * t * (p2.sx - ctrlX);
        const dy = 2 * (1 - t) * (ctrlY - p1.sy) + 2 * t * (p2.sy - ctrlY);
        const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;

        const isHighOverlap = rate > 25;
        const isActive = visibleIds.has(pairId);

        return {
          pairId,
          srcName,
          tgtName,
          rate,
          shiftPct,
          sharedDevices,
          shiftDevices,
          distMeters,
          p1,
          p2,
          ctrlX,
          ctrlY,
          arrowX,
          arrowY,
          angleDeg,
          isHighOverlap,
          isActive,
        };
      })
      .sort((a, b) => Number(a.isActive) - Number(b.isActive) || a.rate - b.rate);

    return { nodes, arcs };
  }, [
    activeTab,
    cannibalization.rows,
    filteredRows,
    enable3d,
    pitchAngle,
    yawAngle,
    arcHeightScale,
    trafficShiftMultiplier,
    proposedStoreNames,
  ]);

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
      /^source_total_visitors$/i,
      /visitor/i,
    ]);
    const pings = sumColumn(filteredRows, currentData.fields, [
      /^total_pings$/i,
      /^shared_unique_devices$/i,
      /ping/i,
    ]);
    const dist = sumColumn(filteredRows, currentData.fields, [
      /^avg_distance_meters$/i,
      /^inter_store_distance_meters$/i,
      /distance/i,
    ]);
    const overlap = sumColumn(filteredRows, currentData.fields, [
      /^cannibalization_rate_pct$/i,
      /overlap/i,
      /cannibal/i,
    ]);
    const highRiskPairs = filteredRows.filter(
      (r) =>
        (Number(r.cannibalization_rate_pct ?? r.CANNIBALIZATION_RATE_PCT ?? 0) || 0) *
          trafficShiftMultiplier >
        25
    ).length;
    return { visitors, pings, dist, overlap, highRiskPairs };
  }, [filteredRows, currentData.fields, trafficShiftMultiplier]);

  const handleTabChange = (tab) => {
    setActiveTab(tab);
    setSelectedStore('ALL');
    setSelectedPeriod('ALL');
    setHoveredCell(null);
    setHoveredArc(null);
    setHoveredPt(null);
  };

  const handleExportKeplerConfig = () => {
    const keplerConfig =
      activeTab === 'cannibalization'
        ? {
            version: 'v1',
            config: {
              visState: {
                layers: [
                  {
                    id: 'store_cannibalization_3d_arc',
                    type: 'arc',
                    config: {
                      dataId: 'fct_store_cannibalization',
                      label: 'Store A -> Store B 3D Cannibalization Arcs',
                      columns: {
                        lat0: 'source_lat',
                        lng0: 'source_lon',
                        lat1: 'target_lat',
                        lng1: 'target_lon',
                      },
                      isVisible: true,
                      visConfig: {
                        opacity: 0.9,
                        thickness: 3.5,
                        colorRange: {
                          name: 'Cannibalization Risk',
                          type: 'sequential',
                          colors: ['#38bdf8', '#a855f7', '#fbbf24', '#ef4444'],
                        },
                        sizeRange: [1, 10],
                        targetColor: [239, 68, 68],
                      },
                    },
                    visualChannels: {
                      colorField: { name: 'cannibalization_rate_pct', type: 'real' },
                      colorScale: 'quantile',
                      sizeField: { name: 'shared_unique_devices', type: 'integer' },
                      sizeScale: 'linear',
                    },
                  },
                ],
                filters: [
                  {
                    id: 'high_cannibalization_filter',
                    dataId: ['fct_store_cannibalization'],
                    name: ['cannibalization_rate_pct'],
                    type: 'range',
                    value: highOverlapOnly ? [25, 100] : [0, 100],
                  },
                ],
              },
              mapState: {
                pitch: pitchAngle,
                bearing: yawAngle,
                dragRotate: true,
              },
            },
          }
        : {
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
                        coverage: 0.92,
                        enable3d: enable3d,
                        elevationScale: elevationScale,
                      },
                    },
                    visualChannels: {
                      colorField: { name: colorMetric, type: 'integer' },
                      sizeField: { name: 'unique_visitors', type: 'integer' },
                    },
                  },
                ],
              },
              mapState: { pitch: pitchAngle, bearing: yawAngle, dragRotate: true },
            },
          };

    const blob = new Blob([JSON.stringify(keplerConfig, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download =
      activeTab === 'cannibalization'
        ? 'kepler_cannibalization_arc_config.json'
        : 'kepler_h3_3d_config.json';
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
            GeoPulse Hyper — 3D Spatial Mobility & Cannibalization Simulator
          </h1>
          <div style={{ fontSize: '12px', color: '#94a3b8', marginTop: '2px' }}>
            {hasData ? (
              <>
                Active Dataset: <strong style={{ color: '#38bdf8' }}>{currentData.fileName}</strong>
                {activeTab === 'cannibalization' && (
                  <span style={{ marginLeft: '10px', color: '#f472b6' }}>
                    • 3D Origin-Destination Flow ({filteredRows.length} active store pairs)
                  </span>
                )}
                {activeTab === 'h3' && (
                  <span style={{ marginLeft: '10px', color: '#34d399' }}>
                    • H3 Resolution-9 ({projectedHexTowers.length} unique hex cells)
                  </span>
                )}
              </>
            ) : (
              'Load fct_store_cannibalization.csv, fct_store_h3_grid.csv, or footfall snapshots'
            )}
          </div>
        </div>

        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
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
            3D Cannibalization Arcs ({cannibalization.rows.length})
          </button>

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
            <h2 style={{ margin: '0 0 8px', fontSize: '20px' }}>Load Snowflake Mart CSV</h2>
            <p style={{ margin: '0 0 22px', fontSize: '13px', color: '#94a3b8', lineHeight: 1.5 }}>
              Upload <code>fct_store_cannibalization.csv</code>, <code>fct_store_h3_grid.csv</code>,
              or <code>fct_store_footfall.csv</code> to render 3D arcs & H3 towers.
            </p>
            <label
              style={{
                display: 'inline-block',
                padding: '10px 20px',
                borderRadius: '8px',
                background: '#7c3aed',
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
                {activeTab === 'h3'
                  ? 'ACTIVE H3 HEX CELLS'
                  : activeTab === 'cannibalization'
                  ? 'ACTIVE STORE PAIRS'
                  : 'LOADED ROWS'}
              </div>
              <div style={{ fontSize: '20px', fontWeight: 700, marginTop: '4px' }}>
                {(activeTab === 'h3'
                  ? projectedHexTowers.length
                  : filteredRows.length
                ).toLocaleString()}
              </div>
            </div>

            {activeTab === 'cannibalization' && (
              <div style={{ background: '#1e293b', border: '1px solid #ef4444', borderRadius: '8px', padding: '12px 14px' }}>
                <div style={{ fontSize: '11px', color: '#fca5a5' }}>HIGH OVERLAP PAIRS (&gt;25%)</div>
                <div style={{ fontSize: '20px', fontWeight: 700, color: '#ef4444', marginTop: '4px' }}>
                  {kpis.highRiskPairs}
                </div>
              </div>
            )}

            {kpis.overlap && (
              <div style={{ background: '#1e293b', border: '1px solid #334155', borderRadius: '8px', padding: '12px 14px' }}>
                <div style={{ fontSize: '11px', color: '#94a3b8' }}>AVG CANNIBALIZATION %</div>
                <div style={{ fontSize: '20px', fontWeight: 700, color: '#f472b6', marginTop: '4px' }}>
                  {(kpis.overlap.avg * (activeTab === 'cannibalization' ? trafficShiftMultiplier : 1)).toFixed(2)}%
                </div>
              </div>
            )}

            {kpis.pings && (
              <div style={{ background: '#1e293b', border: '1px solid #334155', borderRadius: '8px', padding: '12px 14px' }}>
                <div style={{ fontSize: '11px', color: '#94a3b8' }}>
                  {activeTab === 'cannibalization' ? 'SHARED UNIQUE DEVICES' : 'TOTAL GPS PINGS'}
                </div>
                <div style={{ fontSize: '20px', fontWeight: 700, color: '#34d399', marginTop: '4px' }}>
                  {Math.round(
                    kpis.pings.sum * (activeTab === 'cannibalization' ? trafficShiftMultiplier : 1)
                  ).toLocaleString()}
                </div>
              </div>
            )}

            {kpis.dist && (
              <div style={{ background: '#1e293b', border: '1px solid #334155', borderRadius: '8px', padding: '12px 14px' }}>
                <div style={{ fontSize: '11px', color: '#94a3b8' }}>
                  {activeTab === 'cannibalization' ? 'AVG INTER-STORE DIST (M)' : 'AVG CATCHMENT DIST (M)'}
                </div>
                <div style={{ fontSize: '20px', fontWeight: 700, color: '#fbbf24', marginTop: '4px' }}>
                  {kpis.dist.avg.toFixed(1)}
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
              {activeTab === 'cannibalization' ? (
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
                        3D Cannibalization Arc Layer &amp; Store Scenario Simulator
                      </span>
                      <div style={{ fontSize: '11px', color: '#94a3b8' }}>
                        Store A (<code>source</code>) → Store B (<code>target</code>) cross-store visitor flow
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
                      <button
                        onClick={() => setHighOverlapOnly((v) => !v)}
                        style={{
                          padding: '5px 10px',
                          borderRadius: '6px',
                          border: '1px solid #ef4444',
                          background: highOverlapOnly ? '#dc2626' : '#0f172a',
                          color: '#fff',
                          fontSize: '11px',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        {highOverlapOnly ? '★ High Overlap (>25%) ON' : 'Filter High Overlap (>25%)'}
                      </button>

                      <button
                        onClick={() => setNewStoreImpactMode((v) => !v)}
                        style={{
                          padding: '5px 10px',
                          borderRadius: '6px',
                          border: '1px solid #a855f7',
                          background: newStoreImpactMode ? '#7c3aed' : '#0f172a',
                          color: '#fff',
                          fontSize: '11px',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        {newStoreImpactMode ? '★ New Store Impact ON' : 'New Store Impact Filter'}
                      </button>

                      <button
                        onClick={handleExportKeplerConfig}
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
                        Export Kepler Arc JSON
                      </button>
                    </div>
                  </div>

                  {/* Scenario Simulator & 3D Camera Controls */}
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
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
                      Target / Proposed Store
                      <select
                        value={impactTargetStore}
                        onChange={(e) => {
                          setImpactTargetStore(e.target.value);
                          if (e.target.value !== 'ALL') setNewStoreImpactMode(true);
                        }}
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
                        <option value="ALL">
                          {newStoreImpactMode
                            ? `Proposed Stores (${Array.from(proposedStoreNames).join(', ') || 'Auto'})`
                            : 'All Target Stores'}
                        </option>
                        {targetStoreOptions.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label>
                      Scenario Shift Multiplier: <strong>{trafficShiftMultiplier.toFixed(2)}x</strong>
                      <input
                        type="range"
                        min="0.5"
                        max="1.8"
                        step="0.05"
                        value={trafficShiftMultiplier}
                        onChange={(e) => setTrafficShiftMultiplier(Number(e.target.value))}
                        style={{ width: '100%' }}
                      />
                    </label>

                    <label>
                      3D Arc Altitude: <strong>{arcHeightScale.toFixed(1)}x</strong>
                      <input
                        type="range"
                        min="0.5"
                        max="2.2"
                        step="0.1"
                        value={arcHeightScale}
                        onChange={(e) => setArcHeightScale(Number(e.target.value))}
                        style={{ width: '100%' }}
                      />
                    </label>

                    <label>
                      3D Pitch / Bearing:{' '}
                      <strong>
                        {pitchAngle}° / {yawAngle}°
                      </strong>
                      <div style={{ display: 'flex', gap: '4px' }}>
                        <input
                          type="range"
                          min="15"
                          max="68"
                          step="1"
                          value={pitchAngle}
                          onChange={(e) => setPitchAngle(Number(e.target.value))}
                          style={{ width: '50%' }}
                        />
                        <input
                          type="range"
                          min="-90"
                          max="90"
                          step="2"
                          value={yawAngle}
                          onChange={(e) => setYawAngle(Number(e.target.value))}
                          style={{ width: '50%' }}
                        />
                      </div>
                    </label>
                  </div>

                  {/* 3D Origin-Destination Arc Viewport */}
                  <div style={{ position: 'relative' }}>
                    {projectedArcData.arcs.length > 0 ? (
                      <svg
                        viewBox="0 0 680 430"
                        style={{
                          width: '100%',
                          height: '380px',
                          background: 'radial-gradient(circle at 50% 48%, #161632 0%, #070b16 100%)',
                          borderRadius: '8px',
                          border: '1px solid #334155',
                        }}
                      >
                        {/* Perspective grid */}
                        <g stroke="#1e293b" strokeWidth="1" opacity="0.65">
                          <line x1="70" y1="255" x2="610" y2="255" />
                          <line x1="340" y1="70" x2="340" y2="405" />
                          <ellipse cx="340" cy="255" rx="245" ry="130" fill="none" />
                          <ellipse cx="340" cy="255" rx="150" ry="78" fill="none" />
                        </g>

                        {/* 3D Parabolic Bezier Arcs */}
                        {projectedArcData.arcs.map((arc) => {
                          const isHovered = hoveredArc?.pairId === arc.pairId;
                          const strokeColor = !arc.isActive
                            ? '#334155'
                            : arc.isHighOverlap
                            ? '#ef4444'
                            : '#38bdf8';
                          const strokeWidth = isHovered
                            ? 4.5
                            : arc.isHighOverlap
                            ? Math.max(2.6, Math.min(5, arc.rate / 10))
                            : 1.6;
                          const opacity = !arc.isActive ? 0.16 : isHovered ? 1 : 0.85;

                          return (
                            <g
                              key={arc.pairId}
                              style={{ cursor: 'pointer' }}
                              onMouseEnter={() => setHoveredArc(arc)}
                              onMouseLeave={() => setHoveredArc(null)}
                            >
                              {/* Ground shadow line */}
                              {arc.isActive && (
                                <line
                                  x1={arc.p1.sx}
                                  y1={arc.p1.sy}
                                  x2={arc.p2.sx}
                                  y2={arc.p2.sy}
                                  stroke={strokeColor}
                                  strokeWidth="1"
                                  strokeDasharray="3 3"
                                  opacity="0.25"
                                />
                              )}

                              {/* Elevated 3D Bezier Arc */}
                              <path
                                d={`M ${arc.p1.sx} ${arc.p1.sy} Q ${arc.ctrlX} ${arc.ctrlY} ${arc.p2.sx} ${arc.p2.sy}`}
                                fill="none"
                                stroke={isHovered ? '#fbbf24' : strokeColor}
                                strokeWidth={strokeWidth}
                                strokeLinecap="round"
                                opacity={opacity}
                              />

                              {/* Directional Arrowhead along Arc */}
                              {arc.isActive && (
                                <polygon
                                  points="-5,-3.5 5,0 -5,3.5"
                                  fill={isHovered ? '#fbbf24' : arc.isHighOverlap ? '#fca5a5' : '#7dd3fc'}
                                  transform={`translate(${arc.arrowX}, ${arc.arrowY}) rotate(${arc.angleDeg})`}
                                />
                              )}
                            </g>
                          );
                        })}

                        {/* Store Origin & Target Nodes */}
                        {projectedArcData.nodes.map((node) => (
                          <g key={node.name}>
                            {node.isProposed && (
                              <circle
                                cx={node.sx}
                                cy={node.sy}
                                r="14"
                                fill="none"
                                stroke="#f43f5e"
                                strokeWidth="1.5"
                                strokeDasharray="3 2"
                              />
                            )}
                            <circle
                              cx={node.sx}
                              cy={node.sy}
                              r={node.isProposed ? 7 : 5.5}
                              fill={node.isProposed ? '#ef4444' : '#38bdf8'}
                              stroke="#0f172a"
                              strokeWidth="1.5"
                            />
                            <text
                              x={node.sx}
                              y={node.sy + 15}
                              textAnchor="middle"
                              fill={node.isProposed ? '#fca5a5' : '#e2e8f0'}
                              fontSize="10"
                              fontWeight={node.isProposed ? '700' : '600'}
                            >
                              {node.name}
                            </text>
                          </g>
                        ))}
                      </svg>
                    ) : (
                      <div
                        style={{
                          height: '380px',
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
                        Upload real <code>fct_store_cannibalization.csv</code> (with{' '}
                        <code>source_lat, source_lon, target_lat, target_lon</code>) to render 3D arcs.
                      </div>
                    )}

                    {/* Hover Tooltip for 3D Arc */}
                    {hoveredArc && (
                      <div
                        style={{
                          position: 'absolute',
                          top: '12px',
                          left: '12px',
                          background: 'rgba(15, 23, 42, 0.95)',
                          border: `1px solid ${hoveredArc.isHighOverlap ? '#ef4444' : '#38bdf8'}`,
                          borderRadius: '8px',
                          padding: '10px 12px',
                          fontSize: '12px',
                          pointerEvents: 'none',
                          boxShadow: '0 8px 20px rgba(0,0,0,0.45)',
                        }}
                      >
                        <div
                          style={{
                            fontWeight: 700,
                            color: hoveredArc.isHighOverlap ? '#f87171' : '#38bdf8',
                            marginBottom: '4px',
                          }}
                        >
                          {hoveredArc.srcName} → {hoveredArc.tgtName}
                        </div>
                        <div>
                          Cannibalization Overlap:{' '}
                          <strong style={{ color: hoveredArc.isHighOverlap ? '#ef4444' : '#34d399' }}>
                            {hoveredArc.rate}% {hoveredArc.isHighOverlap ? '(HIGH >25%)' : ''}
                          </strong>
                        </div>
                        <div>
                          Directional Visitor Shift: <strong>{hoveredArc.shiftPct}%</strong> (
                          {hoveredArc.shiftDevices} devices)
                        </div>
                        <div>
                          Shared Devices: <strong>{hoveredArc.sharedDevices}</strong> • Distance:{' '}
                          <strong>{Math.round(hoveredArc.distMeters)}m</strong>
                        </div>
                      </div>
                    )}

                    {/* Arc Legend */}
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
                        gap: '10px',
                      }}
                    >
                      <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                        <span style={{ width: 14, height: 3, background: '#ef4444' }} />
                        High Overlap (&gt;25%)
                      </span>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                        <span style={{ width: 14, height: 2, background: '#38bdf8' }} />
                        Standard (&le;25%)
                      </span>
                    </div>
                  </div>
                </>
              ) : activeTab === 'h3' ? (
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
                        onClick={handleExportKeplerConfig}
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
                            fill="#38bdf8"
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