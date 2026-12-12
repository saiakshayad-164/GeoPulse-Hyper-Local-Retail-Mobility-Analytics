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

function formatHourLabel(h) {
  const hr = Number(h);
  if (!Number.isFinite(hr)) return 'All Hours';
  const suffix = hr >= 12 ? 'PM' : 'AM';
  const h12 = hr % 12 === 0 ? 12 : hr % 12;
  return `${String(hr).padStart(2, '0')}:00 (${h12} ${suffix})`;
}

export default function App() {
  const [h3Grid, setH3Grid] = useState({ fileName: '', fields: [], rows: [] });
  const [footfall, setFootfall] = useState({ fileName: '', fields: [], rows: [] });
  const [cannibalization, setCannibalization] = useState({ fileName: '', fields: [], rows: [] });
  const [activeTab, setActiveTab] = useState('footfall');
  const [selectedStore, setSelectedStore] = useState('ALL');
  const [selectedPeriod, setSelectedPeriod] = useState('ALL');
  const [enable3d, setEnable3d] = useState(true);
  const [elevationScale, setElevationScale] = useState(1.2);
  const [pitchAngle, setPitchAngle] = useState(48);
  const [yawAngle, setYawAngle] = useState(-22);
  const [colorMetric, setColorMetric] = useState('total_pings');
  const [highOverlapOnly, setHighOverlapOnly] = useState(false);
  const [newStoreImpactMode, setNewStoreImpactMode] = useState(false);
  const [impactTargetStore, setImpactTargetStore] = useState('ALL');
  const [arcHeightScale, setArcHeightScale] = useState(1.2);
  const [trafficShiftMultiplier, setTrafficShiftMultiplier] = useState(1.0);
  const [timeMode, setTimeMode] = useState('ALL');
  const [activeHour, setActiveHour] = useState(8);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackSpeedMs, setPlaybackSpeedMs] = useState(900);
  const [hoveredCell, setHoveredCell] = useState(null);
  const [hoveredArc, setHoveredArc] = useState(null);
  const [hoveredStoreNode, setHoveredStoreNode] = useState(null);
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

  useEffect(() => {
    if (!isPlaying) return;
    if (activeTab === 'cannibalization') {
      setIsPlaying(false);
      return;
    }
    const timer = setInterval(() => {
      setTimeMode('SINGLE_HOUR');
      setActiveHour((prev) => (prev + 1) % 24);
    }, playbackSpeedMs);
    return () => clearInterval(timer);
  }, [isPlaying, playbackSpeedMs, activeTab]);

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
        setHoveredStoreNode(null);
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

  const hourCol = useMemo(
    () => currentData.fields.find((f) => /^(hour_of_day|visit_hour)$/i.test(f.trim())),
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

  const hourlyProfile = useMemo(() => {
    const buckets = Array.from({ length: 24 }, (_, hr) => ({
      hour: hr,
      visitors: 0,
      pings: 0,
    }));
    if (!hourCol || activeTab === 'cannibalization') return buckets;
    for (const r of currentData.rows) {
      if (
        storeCol &&
        selectedStore !== 'ALL' &&
        String(r[storeCol] ?? '').trim() !== selectedStore
      ) {
        continue;
      }
      const hr = Number(r[hourCol]);
      if (Number.isInteger(hr) && hr >= 0 && hr < 24) {
        buckets[hr].visitors += Number(r.unique_visitors ?? r.UNIQUE_VISITORS ?? 0) || 0;
        buckets[hr].pings += Number(r.total_pings ?? r.TOTAL_PINGS ?? 0) || 0;
      }
    }
    return buckets;
  }, [currentData.rows, hourCol, activeTab, storeCol, selectedStore]);

  const targetStoreOptions = useMemo(() => {
    const set = new Set();
    for (const r of cannibalization.rows) {
      const tName = String(r.target_store_name ?? r.TARGET_STORE_NAME ?? '').trim();
      if (tName) set.add(tName);
    }
    return Array.from(set).sort();
  }, [cannibalization.rows]);

  const proposedStoreNames = useMemo(() => {
    const explicit = targetStoreOptions.filter((name) => /proposed|new/i.test(name));
    if (explicit.length > 0) return new Set(explicit);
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
      let hourMatch = true;
      if (hourCol && timeMode !== 'ALL') {
        const hr = Number(r[hourCol]);
        if (!Number.isFinite(hr)) {
          hourMatch = false;
        } else if (timeMode === 'MORNING') {
          hourMatch = hr >= 7 && hr <= 10;
        } else if (timeMode === 'EVENING') {
          hourMatch = hr >= 17 && hr <= 20;
        } else if (timeMode === 'SINGLE_HOUR') {
          hourMatch = hr === activeHour;
        }
      }
      return storeMatch && periodMatch && hourMatch;
    });
  }, [
    currentData.rows,
    activeTab,
    storeCol,
    selectedStore,
    periodCol,
    selectedPeriod,
    hourCol,
    timeMode,
    activeHour,
    highOverlapOnly,
    newStoreImpactMode,
    impactTargetStore,
    proposedStoreNames,
    trafficShiftMultiplier,
  ]);

  const storeFootfallBubbles = useMemo(() => {
    if (activeTab !== 'footfall' || filteredRows.length === 0) return [];
    const byStore = new Map();
    for (const r of filteredRows) {
      const id = String(r.store_id ?? r.STORE_ID ?? '');
      const name = String(r.store_name ?? r.STORE_NAME ?? id);
      const lat = Number(r.store_lat ?? r.STORE_LAT);
      const lon = Number(r.store_lon ?? r.STORE_LON);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      const visitors = Number(r.unique_visitors ?? r.UNIQUE_VISITORS ?? 0) || 0;
      const pings = Number(r.total_pings ?? r.TOTAL_PINGS ?? 0) || 0;
      const dist = Number(r.avg_distance_meters ?? r.AVG_DISTANCE_METERS ?? 0) || 0;
      if (!byStore.has(name)) {
        byStore.set(name, { id, name, lat, lon, visitors, pings, distSum: dist, count: 1 });
      } else {
        const cur = byStore.get(name);
        cur.visitors += visitors;
        cur.pings += pings;
        cur.distSum += dist;
        cur.count += 1;
      }
    }
    const list = Array.from(byStore.values()).map((s) => ({
      ...s,
      avgDist: s.distSum / s.count,
    }));
    let minLat = Infinity,
      maxLat = -Infinity,
      minLon = Infinity,
      maxLon = -Infinity,
      maxVis = 1;
    for (const s of list) {
      if (s.lat < minLat) minLat = s.lat;
      if (s.lat > maxLat) maxLat = s.lat;
      if (s.lon < minLon) minLon = s.lon;
      if (s.lon > maxLon) maxLon = s.lon;
      if (s.visitors > maxVis) maxVis = s.visitors;
    }
    const spanLat = Math.max(maxLat - minLat, 0.01);
    const spanLon = Math.max(maxLon - minLon, 0.01);
    return list.map((s) => ({
      ...s,
      sx: 110 + ((s.lon - minLon) / spanLon) * 460,
      sy: 330 - ((s.lat - minLat) / spanLat) * 230,
      radius: 14 + (s.visitors / maxVis) * 32,
      ratio: s.visitors / maxVis,
    }));
  }, [activeTab, filteredRows]);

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
        const apexLift = enable3d
          ? (32 + rate * 2.1 + chord * 0.14) * arcHeightScale * Math.sin(pitchRad)
          : 12;
        const ctrlX = (p1.sx + p2.sx) / 2;
        const ctrlY = (p1.sy + p2.sy) / 2 - apexLift;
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
    let topStore = null;
    if (activeTab !== 'cannibalization' && filteredRows.length > 0) {
      const counts = new Map();
      for (const r of filteredRows) {
        const s = String(r.store_name ?? r.STORE_NAME ?? '').trim();
        const v = Number(r.unique_visitors ?? r.UNIQUE_VISITORS ?? 0) || 0;
        if (s) counts.set(s, (counts.get(s) || 0) + v);
      }
      const sorted = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
      if (sorted[0]) {
        topStore = {
          name: sorted[0][0].replace(/^GeoPulse Coffee - /i, ''),
          visitors: sorted[0][1],
        };
      }
    }
    return { visitors, pings, dist, overlap, highRiskPairs, topStore };
  }, [filteredRows, currentData.fields, trafficShiftMultiplier, activeTab]);

  const handleTabChange = (tab) => {
    setActiveTab(tab);
    setIsPlaying(false);
    setSelectedStore('ALL');
    setSelectedPeriod('ALL');
    setHoveredCell(null);
    setHoveredArc(null);
    setHoveredStoreNode(null);
  };

  const applyPreset = (mode, hr = activeHour) => {
    setIsPlaying(false);
    setSelectedPeriod('ALL');
    setTimeMode(mode);
    if (mode === 'SINGLE_HOUR') setActiveHour(hr);
  };

  const handleExportKeplerConfig = () => {
    const hourRange =
      timeMode === 'MORNING'
        ? [7, 10]
        : timeMode === 'EVENING'
        ? [17, 20]
        : timeMode === 'SINGLE_HOUR'
        ? [activeHour, activeHour]
        : [0, 23];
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
                        targetColor: [225, 29, 72],
                      },
                    },
                    visualChannels: {
                      colorField: { name: 'cannibalization_rate_pct', type: 'real' },
                      sizeField: { name: 'shared_unique_devices', type: 'integer' },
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
              mapState: { pitch: pitchAngle, bearing: yawAngle, dragRotate: true },
            },
          }
        : {
            version: 'v1',
            config: {
              visState: {
                layers: [
                  {
                    id: activeTab === 'h3' ? 'h3_store_footfall_3d' : 'store_footfall_pulse',
                    type: activeTab === 'h3' ? 'hexagonId' : 'point',
                    config: {
                      dataId: activeTab === 'h3' ? 'fct_store_h3_grid' : 'fct_store_footfall',
                      label:
                        activeTab === 'h3'
                          ? '3D H3 Store Catchment Footfall (Res 9)'
                          : '24-Hour Animated Store Footfall',
                      columns:
                        activeTab === 'h3'
                          ? { hex_id: 'h3_index' }
                          : { lat: 'store_lat', lng: 'store_lon' },
                      isVisible: true,
                      visConfig: {
                        opacity: 0.85,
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
                filters: [
                  {
                    id: 'timeline_hour_of_day_filter',
                    dataId: [activeTab === 'h3' ? 'fct_store_h3_grid' : 'fct_store_footfall'],
                    name: ['hour_of_day'],
                    type: 'range',
                    value: hourRange,
                    enlarged: true,
                    animationWindow: 'incremental',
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
        : 'kepler_24h_timeline_config.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const maxHourlyVisitors = useMemo(
    () => Math.max(1, ...hourlyProfile.map((b) => b.visitors)),
    [hourlyProfile]
  );

  const activeWindowLabel =
    timeMode === 'MORNING'
      ? 'Morning Commute (07:00 - 10:59 AM)'
      : timeMode === 'EVENING'
      ? 'Evening Rush (17:00 - 20:59 / 5-8 PM)'
      : timeMode === 'SINGLE_HOUR'
      ? formatHourLabel(activeHour)
      : 'Full 24-Hour Cycle (00:00 - 23:00)';

  const cardStyle = {
    background: '#ffffff',
    border: '1px solid #e2e8f0',
    borderRadius: '12px',
    boxShadow: '0 1px 2px rgba(15, 23, 42, 0.04)',
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        background: '#f8fafc',
        color: '#0f172a',
        fontFamily: 'system-ui, -apple-system, sans-serif',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <header
        style={{
          padding: '14px 24px',
          background: '#ffffff',
          borderBottom: '1px solid #e2e8f0',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '12px',
        }}
      >
        <div>
          <h1 style={{ margin: 0, fontSize: '18px', fontWeight: 700, color: '#0f172a' }}>
            GeoPulse Hyper - 24-Hour Spatial Mobility &amp; Cannibalization Explorer
          </h1>
          <div style={{ fontSize: '12px', color: '#64748b', marginTop: '2px' }}>
            {hasData ? (
              <>
                Active Dataset:{' '}
                <strong style={{ color: '#2563eb' }}>{currentData.fileName}</strong>
                {activeTab !== 'cannibalization' && (
                  <span style={{ marginLeft: '10px', color: '#b45309' }}>
                    - Window: <strong>{activeWindowLabel}</strong>
                  </span>
                )}
                {activeTab === 'cannibalization' && (
                  <span style={{ marginLeft: '10px', color: '#7c3aed' }}>
                    - 3D Origin-Destination Flow ({filteredRows.length} active store pairs)
                  </span>
                )}
              </>
            ) : (
              'Load fct_store_footfall.csv, fct_store_h3_grid.csv, or cannibalization snapshots'
            )}
          </div>
        </div>

        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
          <label
            style={{
              padding: '7px 11px',
              borderRadius: '8px',
              border: '1px solid #bfdbfe',
              background: '#eff6ff',
              color: '#1d4ed8',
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
              borderRadius: '8px',
              border: '1px solid #a7f3d0',
              background: '#ecfdf5',
              color: '#047857',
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
              borderRadius: '8px',
              border: '1px solid #ddd6fe',
              background: '#f5f3ff',
              color: '#6d28d9',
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

          <div
            style={{
              display: 'flex',
              background: '#f1f5f9',
              borderRadius: '8px',
              padding: '3px',
              border: '1px solid #e2e8f0',
            }}
          >
            {[
              { id: 'footfall', label: `24h Footfall Timeline (${footfall.rows.length})` },
              { id: 'h3', label: `3D H3 Grid (${h3Grid.rows.length})` },
              { id: 'cannibalization', label: `3D Cannibalization Arcs (${cannibalization.rows.length})` },
            ].map((t) => {
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => handleTabChange(t.id)}
                  style={{
                    padding: '5px 10px',
                    borderRadius: '6px',
                    border: 'none',
                    cursor: 'pointer',
                    fontSize: '12px',
                    fontWeight: 600,
                    background: active ? '#0f172a' : 'transparent',
                    color: active ? '#ffffff' : '#475569',
                  }}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {errorMsg && (
        <div
          style={{
            margin: '12px 24px 0',
            padding: '10px 14px',
            borderRadius: '8px',
            background: '#fef2f2',
            border: '1px solid #fecaca',
            color: '#b91c1c',
            fontSize: '13px',
          }}
        >
          {errorMsg}
        </div>
      )}

      {/* Filter & Controls Bar */}
      <div
        style={{
          margin: '14px 24px 0',
          padding: '12px 16px',
          ...cardStyle,
          display: 'flex',
          gap: '12px',
          alignItems: 'center',
          flexWrap: 'wrap',
        }}
      >
        {storeOptions.length > 0 && (
          <label style={{ fontSize: '12px', color: '#475569', display: 'flex', gap: '6px', alignItems: 'center' }}>
            Store:
            <select
              value={selectedStore}
              onChange={(e) => setSelectedStore(e.target.value)}
              style={{
                background: '#ffffff',
                color: '#0f172a',
                border: '1px solid #cbd5e1',
                borderRadius: '6px',
                padding: '5px 8px',
                fontSize: '12px',
              }}
            >
              <option value="ALL">All Stores ({storeOptions.length})</option>
              {storeOptions.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </label>
        )}

        {activeTab !== 'cannibalization' && periodCol && (
          <label style={{ fontSize: '12px', color: '#475569', display: 'flex', gap: '6px', alignItems: 'center' }}>
            Period:
            <select
              value={selectedPeriod}
              onChange={(e) => {
                setSelectedPeriod(e.target.value);
                setTimeMode('ALL');
                setIsPlaying(false);
              }}
              style={{
                background: '#ffffff',
                color: '#0f172a',
                border: '1px solid #cbd5e1',
                borderRadius: '6px',
                padding: '5px 8px',
                fontSize: '12px',
              }}
            >
              <option value="ALL">All Periods</option>
              <option value="Morning">Morning</option>
              <option value="Afternoon">Afternoon</option>
              <option value="Evening">Evening</option>
              <option value="Night">Night</option>
            </select>
          </label>
        )}

        {activeTab !== 'cannibalization' && (
          <>
            <label style={{ fontSize: '12px', color: '#475569', display: 'flex', gap: '5px', alignItems: 'center' }}>
              <input
                type="checkbox"
                checked={enable3d}
                onChange={(e) => setEnable3d(e.target.checked)}
              />
              3D Extrusion
            </label>
            <label style={{ fontSize: '12px', color: '#475569', display: 'flex', gap: '6px', alignItems: 'center' }}>
              Height: <strong>{elevationScale.toFixed(1)}x</strong>
              <input
                type="range"
                min="0.4"
                max="2.5"
                step="0.1"
                value={elevationScale}
                onChange={(e) => setElevationScale(Number(e.target.value))}
              />
            </label>
            <label style={{ fontSize: '12px', color: '#475569', display: 'flex', gap: '6px', alignItems: 'center' }}>
              Color By:
              <select
                value={colorMetric}
                onChange={(e) => setColorMetric(e.target.value)}
                style={{
                  background: '#ffffff',
                  color: '#0f172a',
                  border: '1px solid #cbd5e1',
                  borderRadius: '6px',
                  padding: '4px 8px',
                  fontSize: '12px',
                }}
              >
                <option value="total_pings">Total Pings</option>
                <option value="unique_visitors">Unique Visitors</option>
              </select>
            </label>
          </>
        )}

        {activeTab === 'cannibalization' && (
          <>
            <label style={{ fontSize: '12px', color: '#be123c', fontWeight: 600, display: 'flex', gap: '5px', alignItems: 'center' }}>
              <input
                type="checkbox"
                checked={highOverlapOnly}
                onChange={(e) => setHighOverlapOnly(e.target.checked)}
              />
              High Overlap (&gt;25%)
            </label>
            <label style={{ fontSize: '12px', color: '#6d28d9', fontWeight: 600, display: 'flex', gap: '5px', alignItems: 'center' }}>
              <input
                type="checkbox"
                checked={newStoreImpactMode}
                onChange={(e) => setNewStoreImpactMode(e.target.checked)}
              />
              New Store Impact Mode
            </label>
            {newStoreImpactMode && targetStoreOptions.length > 0 && (
              <select
                value={impactTargetStore}
                onChange={(e) => setImpactTargetStore(e.target.value)}
                style={{
                  background: '#ffffff',
                  color: '#0f172a',
                  border: '1px solid #cbd5e1',
                  borderRadius: '6px',
                  padding: '4px 8px',
                  fontSize: '12px',
                }}
              >
                <option value="ALL">Proposed / Top Target</option>
                {targetStoreOptions.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            )}
            <label style={{ fontSize: '12px', color: '#475569', display: 'flex', gap: '6px', alignItems: 'center' }}>
              Arc Height: <strong>{arcHeightScale.toFixed(1)}x</strong>
              <input
                type="range"
                min="0.5"
                max="2.5"
                step="0.1"
                value={arcHeightScale}
                onChange={(e) => setArcHeightScale(Number(e.target.value))}
              />
            </label>
            <label style={{ fontSize: '12px', color: '#475569', display: 'flex', gap: '6px', alignItems: 'center' }}>
              Traffic Shift: <strong>{trafficShiftMultiplier.toFixed(1)}x</strong>
              <input
                type="range"
                min="0.5"
                max="2.0"
                step="0.1"
                value={trafficShiftMultiplier}
                onChange={(e) => setTrafficShiftMultiplier(Number(e.target.value))}
              />
            </label>
          </>
        )}

        <label style={{ fontSize: '12px', color: '#475569', display: 'flex', gap: '6px', alignItems: 'center' }}>
          Pitch: <strong>{pitchAngle}°</strong>
          <input
            type="range"
            min="15"
            max="75"
            value={pitchAngle}
            onChange={(e) => setPitchAngle(Number(e.target.value))}
          />
        </label>
        <label style={{ fontSize: '12px', color: '#475569', display: 'flex', gap: '6px', alignItems: 'center' }}>
          Yaw: <strong>{yawAngle}°</strong>
          <input
            type="range"
            min="-60"
            max="60"
            value={yawAngle}
            onChange={(e) => setYawAngle(Number(e.target.value))}
          />
        </label>

        {hasData && (
          <button
            type="button"
            onClick={handleExportKeplerConfig}
            style={{
              marginLeft: 'auto',
              padding: '6px 12px',
              borderRadius: '8px',
              border: '1px solid #cbd5e1',
              background: '#f8fafc',
              color: '#0f172a',
              fontSize: '12px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Export Kepler Timeline JSON
          </button>
        )}
      </div>

      {/* 24-Hour Animated Timeline Scrubber */}
      {activeTab !== 'cannibalization' && (
        <div
          style={{
            margin: '12px 24px 0',
            padding: '12px 16px',
            ...cardStyle,
          }}
        >
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', marginBottom: '10px' }}>
            <button
              type="button"
              onClick={() => setIsPlaying((p) => !p)}
              style={{
                padding: '6px 12px',
                borderRadius: '8px',
                border: 'none',
                background: isPlaying ? '#d97706' : '#16a34a',
                color: '#ffffff',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {isPlaying ? 'Pause' : 'Play 24h Timeline'}
            </button>

            <select
              value={playbackSpeedMs}
              onChange={(e) => setPlaybackSpeedMs(Number(e.target.value))}
              style={{
                background: '#ffffff',
                color: '#0f172a',
                border: '1px solid #cbd5e1',
                borderRadius: '6px',
                padding: '5px 8px',
                fontSize: '12px',
              }}
            >
              <option value={1200}>Speed: 0.75x</option>
              <option value={900}>Speed: 1x</option>
              <option value={450}>Speed: 2x</option>
              <option value={220}>Speed: 4x</option>
            </select>

            <span style={{ fontSize: '12px', fontWeight: 700, color: '#2563eb' }}>
              {activeWindowLabel}
            </span>

            <div style={{ marginLeft: 'auto', display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => applyPreset('ALL')}
                style={{
                  padding: '4px 10px',
                  borderRadius: '6px',
                  border: '1px solid #cbd5e1',
                  background: timeMode === 'ALL' ? '#0f172a' : '#f8fafc',
                  color: timeMode === 'ALL' ? '#ffffff' : '#334155',
                  fontSize: '11px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Full 24h
              </button>
              <button
                type="button"
                onClick={() => applyPreset('MORNING')}
                style={{
                  padding: '4px 10px',
                  borderRadius: '6px',
                  border: '1px solid #fcd34d',
                  background: timeMode === 'MORNING' ? '#d97706' : '#fffbeb',
                  color: timeMode === 'MORNING' ? '#ffffff' : '#92400e',
                  fontSize: '11px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Morning Commute (7-10 AM)
              </button>
              <button
                type="button"
                onClick={() => applyPreset('EVENING')}
                style={{
                  padding: '4px 10px',
                  borderRadius: '6px',
                  border: '1px solid #c4b5fd',
                  background: timeMode === 'EVENING' ? '#7c3aed' : '#f5f3ff',
                  color: timeMode === 'EVENING' ? '#ffffff' : '#5b21b6',
                  fontSize: '11px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Evening Rush (5-8 PM)
              </button>
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(24, minmax(0, 1fr))',
              gap: '4px',
              alignItems: 'end',
              height: '44px',
              marginBottom: '6px',
            }}
          >
            {hourlyProfile.map((b) => {
              const pct = Math.max(10, Math.round((b.visitors / maxHourlyVisitors) * 100));
              const isSelected = timeMode === 'SINGLE_HOUR' && activeHour === b.hour;
              const isMorning = b.hour >= 7 && b.hour <= 10;
              const isEvening = b.hour >= 17 && b.hour <= 20;
              const barColor = isSelected
                ? '#2563eb'
                : isMorning
                ? '#f59e0b'
                : isEvening
                ? '#8b5cf6'
                : '#93c5fd';
              return (
                <button
                  key={b.hour}
                  type="button"
                  title={`${formatHourLabel(b.hour)}: ${b.visitors.toLocaleString()} visitors`}
                  onClick={() => applyPreset('SINGLE_HOUR', b.hour)}
                  style={{
                    height: `${pct}%`,
                    width: '100%',
                    border: 'none',
                    borderRadius: '4px 4px 0 0',
                    background: barColor,
                    cursor: 'pointer',
                    padding: 0,
                  }}
                />
              );
            })}
          </div>

          <input
            type="range"
            min="0"
            max="23"
            value={activeHour}
            onChange={(e) => applyPreset('SINGLE_HOUR', Number(e.target.value))}
            style={{ width: '100%', cursor: 'pointer', accentColor: '#2563eb' }}
          />

          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: '#64748b', marginTop: '2px' }}>
            <span>00:00</span>
            <span>04:00</span>
            <span style={{ color: '#b45309', fontWeight: 600 }}>08:00 (Morning Peak)</span>
            <span>12:00</span>
            <span>16:00</span>
            <span style={{ color: '#6d28d9', fontWeight: 600 }}>19:00 (Evening Rush)</span>
            <span>23:00</span>
          </div>
        </div>
      )}

      {/* KPI Summary Cards */}
      <div
        style={{
          margin: '12px 24px 0',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
          gap: '12px',
        }}
      >
        <div style={{ ...cardStyle, padding: '12px 14px' }}>
          <div style={{ fontSize: '11px', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
            {activeTab === 'cannibalization' ? 'Active Store Pairs' : 'Active Hour-Store Slices'}
          </div>
          <div style={{ fontSize: '22px', fontWeight: 700, marginTop: '4px', color: '#0f172a' }}>
            {filteredRows.length.toLocaleString()}
          </div>
        </div>

        {kpis.visitors && (
          <div style={{ ...cardStyle, padding: '12px 14px' }}>
            <div style={{ fontSize: '11px', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
              Unique Visitors
            </div>
            <div style={{ fontSize: '22px', fontWeight: 700, color: '#2563eb', marginTop: '4px' }}>
              {Math.round(kpis.visitors.sum).toLocaleString()}
            </div>
          </div>
        )}

        {kpis.pings && (
          <div style={{ ...cardStyle, padding: '12px 14px' }}>
            <div style={{ fontSize: '11px', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
              {activeTab === 'cannibalization' ? 'Shared Devices' : 'Total GPS Pings'}
            </div>
            <div style={{ fontSize: '22px', fontWeight: 700, color: '#059669', marginTop: '4px' }}>
              {Math.round(kpis.pings.sum).toLocaleString()}
            </div>
          </div>
        )}

        {kpis.dist && (
          <div style={{ ...cardStyle, padding: '12px 14px' }}>
            <div style={{ fontSize: '11px', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
              {activeTab === 'cannibalization' ? 'Avg Inter-Store Dist (M)' : 'Avg Catchment Dist (M)'}
            </div>
            <div style={{ fontSize: '22px', fontWeight: 700, color: '#d97706', marginTop: '4px' }}>
              {kpis.dist.avg.toFixed(1)}
            </div>
          </div>
        )}

        {activeTab === 'cannibalization' && kpis.overlap && (
          <div style={{ ...cardStyle, padding: '12px 14px' }}>
            <div style={{ fontSize: '11px', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
              Avg Cannibalization Rate
            </div>
            <div style={{ fontSize: '22px', fontWeight: 700, color: '#e11d48', marginTop: '4px' }}>
              {(kpis.overlap.avg * trafficShiftMultiplier).toFixed(1)}%
            </div>
          </div>
        )}

        {activeTab === 'cannibalization' && (
          <div style={{ ...cardStyle, padding: '12px 14px' }}>
            <div style={{ fontSize: '11px', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
              High Overlap Pairs (&gt;25%)
            </div>
            <div style={{ fontSize: '22px', fontWeight: 700, color: '#7c3aed', marginTop: '4px' }}>
              {kpis.highRiskPairs}
            </div>
          </div>
        )}

        {kpis.topStore && (
          <div style={{ ...cardStyle, padding: '12px 14px', borderColor: '#a7f3d0' }}>
            <div style={{ fontSize: '11px', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
              Top Performing Store
            </div>
            <div style={{ fontSize: '14px', fontWeight: 700, color: '#0f172a', marginTop: '4px' }}>
              {kpis.topStore.name}
            </div>
            <div style={{ fontSize: '13px', color: '#047857', fontWeight: 600 }}>
              ({kpis.topStore.visitors.toLocaleString()})
            </div>
          </div>
        )}
      </div>

      {/* Main Spatial Canvas + Data Preview */}
      <div
        style={{
          margin: '14px 24px 24px',
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1.35fr) minmax(0, 1fr)',
          gap: '16px',
          alignItems: 'start',
        }}
      >
        <div style={{ ...cardStyle, padding: '16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', flexWrap: 'wrap', gap: '8px' }}>
            <div>
              <h2 style={{ margin: 0, fontSize: '15px', fontWeight: 700, color: '#0f172a' }}>
                {activeTab === 'cannibalization'
                  ? '3D Store-to-Store Cannibalization Arcs'
                  : activeTab === 'h3'
                  ? '3D H3 Hexagon Catchment Grid (Resolution 9)'
                  : `Live Store Footfall Pulse Map (${activeWindowLabel})`}
              </h2>
              <div style={{ fontSize: '12px', color: '#64748b', marginTop: '2px' }}>
                {activeTab === 'cannibalization'
                  ? 'Arc height & thickness scale with cannibalization rate and shared devices; hover any arc for details.'
                  : activeTab === 'h3'
                  ? 'Extruded 3D H3 tower height reflects unique visitors; hover any hexagon for exact metrics.'
                  : (
                    <>
                      Circle radius &amp; glow scale with hourly{' '}
                      <code style={{ background: '#f1f5f9', color: '#0f172a', padding: '1px 6px', borderRadius: '4px' }}>
                        unique_visitors
                      </code>
                      ; hover a store marker for details.
                    </>
                  )}
              </div>
            </div>
          </div>

          {!hasData ? (
            <div
              style={{
                height: '340px',
                borderRadius: '10px',
                border: '1px dashed #cbd5e1',
                background: '#f8fafc',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#64748b',
                fontSize: '13px',
                padding: '20px',
                textAlign: 'center',
              }}
            >
              Upload a CSV file using the buttons in the top header to render the spatial view.
            </div>
          ) : activeTab === 'footfall' ? (
            <div style={{ position: 'relative' }}>
              <svg
                viewBox="0 0 680 420"
                style={{
                  width: '100%',
                  height: '350px',
                  background: '#f8fafc',
                  borderRadius: '10px',
                  border: '1px solid #e2e8f0',
                  display: 'block',
                }}
              >
                {storeFootfallBubbles.map((st) => {
                  const isHovered = hoveredStoreNode?.name === st.name;
                  return (
                    <g
                      key={st.name}
                      onMouseEnter={() => setHoveredStoreNode(st)}
                      onMouseLeave={() => setHoveredStoreNode(null)}
                      style={{ cursor: 'pointer' }}
                    >
                      <circle
                        cx={st.sx}
                        cy={st.sy}
                        r={st.radius}
                        fill="rgba(37, 99, 235, 0.16)"
                        stroke={isHovered ? '#0f172a' : '#2563eb'}
                        strokeWidth={isHovered ? 2.5 : 1.5}
                      />
                      <circle cx={st.sx} cy={st.sy} r={5} fill="#2563eb" />
                      <text
                        x={st.sx}
                        y={st.sy - st.radius - 6}
                        textAnchor="middle"
                        fontSize="11"
                        fontWeight="600"
                        fill="#1e293b"
                      >
                        {st.name.replace(/^GeoPulse Coffee - /i, '')}
                      </text>
                    </g>
                  );
                })}
              </svg>
              {hoveredStoreNode && (
                <div
                  style={{
                    marginTop: '8px',
                    padding: '8px 12px',
                    borderRadius: '8px',
                    background: '#f8fafc',
                    border: '1px solid #cbd5e1',
                    fontSize: '12px',
                    color: '#0f172a',
                  }}
                >
                  <strong>{hoveredStoreNode.name}</strong> — Visitors:{' '}
                  <strong>{hoveredStoreNode.visitors.toLocaleString()}</strong> | Pings:{' '}
                  <strong>{hoveredStoreNode.pings.toLocaleString()}</strong> | Avg Dist:{' '}
                  <strong>{hoveredStoreNode.avgDist.toFixed(1)}m</strong>
                </div>
              )}
            </div>
          ) : activeTab === 'h3' ? (
            <div style={{ position: 'relative' }}>
              <svg
                viewBox="0 0 680 420"
                style={{
                  width: '100%',
                  height: '350px',
                  background: '#f8fafc',
                  borderRadius: '10px',
                  border: '1px solid #e2e8f0',
                  display: 'block',
                }}
              >
                {projectedHexTowers.map((t) => {
                  const basePts = hexPoints(t.sx, t.sy, t.hexRx, t.hexRy);
                  const topPts = hexPoints(t.sx, t.sy - t.towerHeight, t.hexRx, t.hexRy);
                  const toStr = (pts) => pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
                  const isHovered = hoveredCell?.h3_index === t.h3_index;
                  return (
                    <g
                      key={t.h3_index}
                      onMouseEnter={() => setHoveredCell(t)}
                      onMouseLeave={() => setHoveredCell(null)}
                      style={{ cursor: 'pointer' }}
                    >
                      <polygon
                        points={toStr(basePts)}
                        fill={t.colors.left}
                        opacity={0.75}
                        stroke={isHovered ? '#0f172a' : 'rgba(15,23,42,0.2)'}
                        strokeWidth={isHovered ? 1.5 : 0.6}
                      />
                      {t.towerHeight > 0 && (
                        <>
                          <polygon
                            points={`${basePts[0][0]},${basePts[0][1]} ${basePts[1][0]},${basePts[1][1]} ${topPts[1][0]},${topPts[1][1]} ${topPts[0][0]},${topPts[0][1]}`}
                            fill={t.colors.right}
                            opacity={0.9}
                          />
                          <polygon
                            points={`${basePts[1][0]},${basePts[1][1]} ${basePts[2][0]},${basePts[2][1]} ${topPts[2][0]},${topPts[2][1]} ${topPts[1][0]},${topPts[1][1]}`}
                            fill={t.colors.left}
                            opacity={0.92}
                          />
                          <polygon
                            points={toStr(topPts)}
                            fill={t.colors.top}
                            stroke={isHovered ? '#0f172a' : 'rgba(255,255,255,0.6)'}
                            strokeWidth={isHovered ? 1.5 : 0.7}
                          />
                        </>
                      )}
                    </g>
                  );
                })}
              </svg>
              {hoveredCell && (
                <div
                  style={{
                    marginTop: '8px',
                    padding: '8px 12px',
                    borderRadius: '8px',
                    background: '#f8fafc',
                    border: '1px solid #cbd5e1',
                    fontSize: '12px',
                    color: '#0f172a',
                  }}
                >
                  H3: <code>{hoveredCell.h3_index}</code> — Visitors:{' '}
                  <strong>{hoveredCell.unique_visitors.toLocaleString()}</strong> | Pings:{' '}
                  <strong>{hoveredCell.total_pings.toLocaleString()}</strong>
                </div>
              )}
            </div>
          ) : (
            <div style={{ position: 'relative' }}>
              <svg
                viewBox="0 0 680 420"
                style={{
                  width: '100%',
                  height: '350px',
                  background: '#f8fafc',
                  borderRadius: '10px',
                  border: '1px solid #e2e8f0',
                  display: 'block',
                }}
              >
                {projectedArcData.arcs.map((arc) => {
                  const strokeColor = arc.isHighOverlap ? '#e11d48' : '#2563eb';
                  const width = Math.max(1.5, Math.min(6, 1.5 + arc.rate / 12));
                  const isHovered = hoveredArc?.pairId === arc.pairId;
                  return (
                    <g
                      key={arc.pairId}
                      opacity={arc.isActive ? 0.95 : 0.15}
                      onMouseEnter={() => setHoveredArc(arc)}
                      onMouseLeave={() => setHoveredArc(null)}
                      style={{ cursor: 'pointer' }}
                    >
                      <path
                        d={`M ${arc.p1.sx} ${arc.p1.sy} Q ${arc.ctrlX} ${arc.ctrlY} ${arc.p2.sx} ${arc.p2.sy}`}
                        fill="none"
                        stroke={isHovered ? '#0f172a' : strokeColor}
                        strokeWidth={isHovered ? width + 1.5 : width}
                      />
                      <polygon
                        points="-4,-3 5,0 -4,3"
                        fill={strokeColor}
                        transform={`translate(${arc.arrowX}, ${arc.arrowY}) rotate(${arc.angleDeg})`}
                      />
                    </g>
                  );
                })}
                {projectedArcData.nodes.map((n) => (
                  <g key={n.name}>
                    <circle
                      cx={n.sx}
                      cy={n.sy}
                      r={n.isProposed ? 8 : 6}
                      fill={n.isProposed ? '#7c3aed' : '#0f172a'}
                      stroke="#ffffff"
                      strokeWidth="2"
                    />
                    <text
                      x={n.sx}
                      y={n.sy + 17}
                      textAnchor="middle"
                      fontSize="10"
                      fontWeight="600"
                      fill="#1e293b"
                    >
                      {n.name.replace(/^GeoPulse Coffee - /i, '')}
                    </text>
                  </g>
                ))}
              </svg>
              {hoveredArc && (
                <div
                  style={{
                    marginTop: '8px',
                    padding: '8px 12px',
                    borderRadius: '8px',
                    background: '#f8fafc',
                    border: '1px solid #cbd5e1',
                    fontSize: '12px',
                    color: '#0f172a',
                  }}
                >
                  <strong>{hoveredArc.srcName}</strong> → <strong>{hoveredArc.tgtName}</strong> | Overlap:{' '}
                  <strong style={{ color: '#e11d48' }}>{hoveredArc.rate}%</strong> | Shared Devices:{' '}
                  <strong>{hoveredArc.sharedDevices.toLocaleString()}</strong> | Dist:{' '}
                  <strong>{Math.round(hoveredArc.distMeters)}m</strong>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Data Preview Table */}
        <div style={{ ...cardStyle, padding: '16px' }}>
          <h2 style={{ margin: '0 0 10px', fontSize: '15px', fontWeight: 700, color: '#0f172a' }}>
            Data Preview (showing up to 50 of {filteredRows.length.toLocaleString()} rows)
          </h2>

          {!hasData ? (
            <div style={{ fontSize: '13px', color: '#64748b', padding: '24px 0' }}>
              No rows loaded yet.
            </div>
          ) : (
            <div
              style={{
                maxHeight: '350px',
                overflow: 'auto',
                borderRadius: '8px',
                border: '1px solid #e2e8f0',
              }}
            >
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px', textAlign: 'left' }}>
                <thead style={{ position: 'sticky', top: 0, background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                  <tr>
                    {currentData.fields.slice(0, 6).map((f) => (
                      <th key={f} style={{ padding: '8px 10px', color: '#334155', fontWeight: 700, whiteSpace: 'nowrap' }}>
                        {f}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filteredRows.slice(0, 50).map((row, idx) => (
                    <tr key={idx} style={{ borderBottom: '1px solid #f1f5f9', background: '#ffffff' }}>
                      {currentData.fields.slice(0, 6).map((f) => (
                        <td
                          key={f}
                          style={{
                            padding: '7px 10px',
                            color: '#1e293b',
                            maxWidth: '170px',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {String(row[f] ?? '')}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}