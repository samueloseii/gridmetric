import { normalizeUtilityType, getUnitConversionFactor, EMISSION_FACTORS, resolveGridRegion } from './factors.js';

function levenshtein(a, b) {
  const s = a.toLowerCase().trim();
  const t = b.toLowerCase().trim();
  const m = s.length, n = t.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = s[i - 1] === t[j - 1]
        ? dp[i - 1][j - 1]
        : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
    }
  }
  return dp[m][n];
}

export function createAuditEntry(action, category, details, actor = 'Engineer') {
  return {
    id: `AUD-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    timestamp: new Date().toISOString(),
    actor,
    category,
    action,
    details
  };
}

/**
 * Inspect raw utility/environmental rows and identify messy-data anomalies.
 */
export function detectDataQualityIssues(rawRows, canonicalFacilities = []) {
  const issues = [];
  const MAX_ISSUES = 1500;
  let issueIdx = 1;
  const nextId = () => `DQ-${String(issueIdx++).padStart(3, '0')}`;

  // Build canonical facility set from dataset or frequency majority
  const knownFacilities = canonicalFacilities.length
    ? canonicalFacilities
    : [...new Set(rawRows.map(r => String(r.facility || '').trim()).filter(Boolean))];
  const knownSet = new Set(knownFacilities);

  // 1. Facility Name Typos / Whitespace (cached per unique raw name -> O(unique * known))
  const typoCache = new Map();
  if (knownFacilities.length <= 200) {
    rawRows.forEach(row => {
      if (issues.length >= MAX_ISSUES) return;
      const rawName = String(row.facility || '');
      if (!knownSet.has(rawName) && rawName.trim()) {
        if (!typoCache.has(rawName)) {
          let best = null;
          let bestDist = Infinity;
          for (let k = 0; k < knownFacilities.length; k++) {
            const kf = knownFacilities[k];
            if (Math.abs(rawName.length - kf.length) > 3) continue;
            const d = levenshtein(rawName, kf);
            if (d < bestDist) { bestDist = d; best = kf; }
          }
          typoCache.set(rawName, best && bestDist <= 3 ? best : null);
        }
        const matched = typoCache.get(rawName);
        if (matched) {
          issues.push({
            id: nextId(),
            type: 'FACILITY_TYPO',
            severity: 'Medium',
            rowId: row.id,
            period: row.period,
            facility: rawName,
            utility_type: row.utility_type,
            source_file: row.source_file,
            description: `Facility name "${rawName}" does not match master site "${matched}".`,
            proposedFix: `Standardize facility to "${matched}"`,
            fixPayload: { targetFacility: matched },
            resolved: false,
            resolutionNote: ''
          });
        }
      }
    });
  }

  // 2. Unit Mismatches, 3. Negative Values, 4. Duplicate Bill Rows & O(N) grouping
  const seenKeys = new Map();
  const groupMap = new Map();
  const coreSet = new Set(['electricity', 'natural_gas', 'water_sewer']);

  for (let i = 0; i < rawRows.length; i++) {
    const row = rawRows[i];
    const uType = normalizeUtilityType(row.utility_type);
    const isMissingQty = row.quantity === null || row.quantity === undefined || row.quantity === '' || Number.isNaN(Number(row.quantity));
    const qtyNum = isMissingQty ? null : Number(row.quantity);

    if (issues.length < MAX_ISSUES && isMissingQty) {
      issues.push({
        id: nextId(),
        type: 'MISSING_VALUE',
        severity: 'High',
        rowId: row.id,
        period: row.period,
        facility: row.facility,
        utility_type: uType,
        source_file: row.source_file,
        description: `Missing or N/A quantity for ${row.facility} (${uType}, ${row.period}). Never treated as zero automatically.`,
        proposedFix: `Flag for data owner follow-up (or estimate using facility average)`,
        fixPayload: { missingValue: true },
        resolved: false,
        resolutionNote: ''
      });
      continue;
    }

    if (issues.length < MAX_ISSUES && !EMISSION_FACTORS[uType]) {
      issues.push({
        id: nextId(),
        type: 'UNMAPPED_FACTOR',
        severity: 'High',
        rowId: row.id,
        period: row.period,
        facility: row.facility,
        utility_type: uType,
        source_file: row.source_file,
        description: `No approved emission factor found for stream "${row.utility_type}" — 0 tCO₂e applied until mapped.`,
        proposedFix: `Review stream name or map to an approved EPA / DEFRA category`,
        fixPayload: { unmappedStream: row.utility_type },
        resolved: false,
        resolutionNote: ''
      });
    }

    if (coreSet.has(uType)) {
      const facKey = typoCache.get(String(row.facility || '')) || String(row.facility || '').trim();
      const gKey = `${facKey}||${uType}`;
      if (!groupMap.has(gKey)) groupMap.set(gKey, []);
      groupMap.get(gKey).push(row);
    }

    if (issues.length < MAX_ISSUES) {
      const conv = getUnitConversionFactor(uType, row.unit);
      if (conv.known && conv.needsConversion) {
        const convertedQty = Math.round(qtyNum * conv.factor * 100) / 100;
        issues.push({
          id: nextId(),
          type: 'UNIT_MISMATCH',
          severity: 'High',
          rowId: row.id,
          period: row.period,
          facility: row.facility,
          utility_type: uType,
          source_file: row.source_file,
          description: `Non-canonical unit "${row.unit}" (${row.quantity} ${row.unit}); expected "${conv.canonical}".`,
          proposedFix: `Convert ${row.quantity} ${row.unit} × ${conv.factor} → ${convertedQty.toLocaleString()} ${conv.canonical}`,
          fixPayload: { convertedQty, canonicalUnit: conv.canonical, factor: conv.factor },
          resolved: false,
          resolutionNote: ''
        });
      }
    }

    if (issues.length < MAX_ISSUES && qtyNum < 0) {
      const absVal = Math.abs(qtyNum);
      issues.push({
        id: nextId(),
        type: 'NEGATIVE_VALUE',
        severity: 'High',
        rowId: row.id,
        period: row.period,
        facility: row.facility,
        utility_type: row.utility_type,
        source_file: row.source_file,
        description: `Negative meter reading (${row.quantity} ${row.unit}) detected in utility bill.`,
        proposedFix: `Correct sign error to ${absVal.toLocaleString()} ${row.unit}`,
        fixPayload: { correctedQty: absVal },
        resolved: false,
        resolutionNote: ''
      });
    }

    if (issues.length < MAX_ISSUES) {
      const key = `${row.period}|${String(row.facility).trim()}|${uType}|${Math.round(qtyNum)}`;
      if (seenKeys.has(key)) {
        const orig = seenKeys.get(key);
        issues.push({
          id: nextId(),
          type: 'DUPLICATE_ROW',
          severity: 'High',
          rowId: row.id,
          period: row.period,
          facility: row.facility,
          utility_type: row.utility_type,
          source_file: row.source_file,
          description: `Duplicate record matches ${orig.id} (${orig.source_file}) for ${row.period}.`,
          proposedFix: `Remove duplicate row ${row.id} to prevent double-counting`,
          fixPayload: { removeRow: true, duplicateOf: orig.id },
          resolved: false,
          resolutionNote: ''
        });
      } else {
        seenKeys.set(key, row);
      }
    }
  }

  // 5. Missing Billing Periods (O(N) via pre-grouped Map)
  const allPeriods = [...new Set(rawRows.map(r => r.period).filter(Boolean))].sort();
  if (allPeriods.length <= 60) {
    groupMap.forEach((facRows, gKey) => {
      if (issues.length >= MAX_ISSUES || facRows.length < 3) return;
      const [fac, uType] = gKey.split('||');
      const byPeriod = new Map();
      facRows.forEach(r => byPeriod.set(r.period, r));
      allPeriods.forEach((p, idx) => {
        if (issues.length >= MAX_ISSUES || byPeriod.has(p)) return;
        const prev = byPeriod.get(allPeriods[idx - 1]);
        const next = byPeriod.get(allPeriods[idx + 1]);
        const neighbors = [prev, next].filter(Boolean);
        const avgQty = neighbors.length
          ? Math.round(neighbors.reduce((s, r) => s + Math.abs(Number(r.quantity)), 0) / neighbors.length)
          : Math.round(facRows.reduce((s, r) => s + Math.abs(Number(r.quantity)), 0) / facRows.length);
        const avgCost = neighbors.length
          ? Math.round(neighbors.reduce((s, r) => s + Number(r.cost_usd || 0), 0) / neighbors.length * 100) / 100
          : 0;
        const canonicalUnit = EMISSION_FACTORS[uType]?.canonicalUnit || facRows[0].unit;
        issues.push({
          id: nextId(),
          type: 'MISSING_PERIOD',
          severity: 'Medium',
          rowId: null,
          period: p,
          facility: fac,
          utility_type: uType,
          source_file: 'Gap Detection Engine',
          description: `Missing ${EMISSION_FACTORS[uType]?.label || uType} bill for ${fac} in ${p}.`,
          proposedFix: `Impute ${avgQty.toLocaleString()} ${canonicalUnit} (adjacent-month average, flagged as Estimated)`,
          fixPayload: {
            imputeRow: {
              id: `IMP-${p.replace('-', '')}-${uType.slice(0, 3).toUpperCase()}`,
              period: p,
              facility: fac,
              egrid_subregion: facRows[0].egrid_subregion || 'SRVC',
              utility_type: uType,
              quantity: avgQty,
              unit: canonicalUnit,
              cost_usd: avgCost,
              peak_kw: null,
              source_file: 'Imputed (Adjacent-Month Avg)',
              data_status: 'Estimated'
            }
          },
          resolved: false,
          resolutionNote: ''
        });
      });
    });
  }

  // 6. Statistical Outliers (O(N) via pre-grouped Map)
  groupMap.forEach((facRows, gKey) => {
    if (issues.length >= MAX_ISSUES || facRows.length < 6) return;
    const [fac, uType] = gKey.split('||');
    const group = facRows.map(r => {
      const conv = getUnitConversionFactor(uType, r.unit);
      return { row: r, val: Math.abs(Number(r.quantity)) * conv.factor };
    });
    const mean = group.reduce((s, g) => s + g.val, 0) / group.length;
    const variance = group.reduce((s, g) => s + Math.pow(g.val - mean, 2), 0) / group.length;
    const std = Math.sqrt(variance);
    if (std === 0) return;

    group.forEach(({ row, val }) => {
      if (issues.length >= MAX_ISSUES) return;
      const z = (val - mean) / std;
      if (z > 2.5) {
        const normalized = Math.round(mean);
        issues.push({
          id: nextId(),
          type: 'STATISTICAL_OUTLIER',
          severity: 'Medium',
          rowId: row.id,
          period: row.period,
          facility: row.facility,
          utility_type: uType,
          source_file: row.source_file,
          description: `Outlier spike (${val.toLocaleString()} vs mean ${Math.round(mean).toLocaleString()}, z = ${z.toFixed(1)}σ) — likely estimated catch-up bill.`,
          proposedFix: `Normalize outlier to facility mean (${normalized.toLocaleString()} ${EMISSION_FACTORS[uType]?.canonicalUnit || row.unit})`,
          fixPayload: { normalizedQty: normalized, zScore: z },
          resolved: false,
          resolutionNote: ''
        });
      }
    });
  });

  return issues;
}

/**
 * Apply all resolved issues to rawRows and return the clean working ledger.
 */
export function buildReconciledRows(rawRows, issues) {
  const removedIds = new Set();
  const rowPatches = new Map();
  const imputedRows = [];

  issues.filter(i => i.resolved && i.resolutionMode !== 'dismiss').forEach(issue => {
    if (issue.type === 'DUPLICATE_ROW' && issue.fixPayload.removeRow) {
      removedIds.add(issue.rowId);
    } else if (issue.type === 'FACILITY_TYPO') {
      const p = rowPatches.get(issue.rowId) || {};
      p.facility = issue.fixPayload.targetFacility;
      p.data_status = 'Reconciled';
      rowPatches.set(issue.rowId, p);
    } else if (issue.type === 'UNIT_MISMATCH') {
      const p = rowPatches.get(issue.rowId) || {};
      p.quantity = issue.fixPayload.convertedQty;
      p.unit = issue.fixPayload.canonicalUnit;
      p.data_status = 'Reconciled';
      rowPatches.set(issue.rowId, p);
    } else if (issue.type === 'NEGATIVE_VALUE') {
      const p = rowPatches.get(issue.rowId) || {};
      p.quantity = issue.fixPayload.correctedQty;
      p.data_status = 'Reconciled';
      rowPatches.set(issue.rowId, p);
    } else if (issue.type === 'STATISTICAL_OUTLIER') {
      const p = rowPatches.get(issue.rowId) || {};
      p.quantity = issue.fixPayload.normalizedQty;
      p.data_status = 'Normalized';
      rowPatches.set(issue.rowId, p);
    } else if (issue.type === 'MISSING_PERIOD' && issue.fixPayload.imputeRow) {
      imputedRows.push({ ...issue.fixPayload.imputeRow });
    } else if (issue.type === 'MISSING_VALUE') {
      const p = rowPatches.get(issue.rowId) || {};
      p.data_status = 'Missing (Reviewed)';
      rowPatches.set(issue.rowId, p);
    }
  });

  const cleaned = [];
  rawRows.forEach(r => {
    if (removedIds.has(r.id)) return;
    const patch = rowPatches.get(r.id);
    const merged = patch ? { ...r, ...patch } : { ...r, data_status: r.data_status || 'Verified' };
    merged.utility_type = normalizeUtilityType(merged.utility_type);
    cleaned.push(merged);
  });

  imputedRows.forEach(ir => cleaned.push(ir));
  cleaned.sort((a, b) => (a.period || '').localeCompare(b.period || '') || (a.facility || '').localeCompare(b.facility || ''));
  return cleaned;
}

export function computeDataQualityScore(rawCount, issues) {
  if (!rawCount) return { score: 100, openCount: 0, resolvedCount: 0, totalIssues: 0 };
  const openCount = issues.filter(i => !i.resolved).length;
  const resolvedCount = issues.filter(i => i.resolved).length;
  const highOpen = issues.filter(i => !i.resolved && i.severity === 'High').length;
  const medOpen = issues.filter(i => !i.resolved && i.severity === 'Medium').length;
  const penalty = highOpen * 6 + medOpen * 3.5;
  const score = Math.max(40, Math.min(100, Math.round(100 - penalty)));
  return { score, openCount, resolvedCount, totalIssues: issues.length };
}

const FIELD_ALIASES = {
  period: ['period', 'month', 'billing_month', 'date', 'billing_period', 'bill_date', 'service_date', 'year_month', 'invoice_date'],
  facility: ['facility', 'site', 'site_name', 'plant', 'location', 'building', 'campus', 'account_name', 'property'],
  utility_type: ['utility_type', 'utility', 'stream', 'fuel', 'fuel_type', 'energy_type', 'category', 'service_type', 'resource'],
  quantity: ['quantity', 'usage', 'consumption', 'amount', 'value', 'usage_amt', 'kwh', 'therms', 'volume', 'qty'],
  unit: ['unit', 'uom', 'units', 'unit_of_measure'],
  cost_usd: ['cost_usd', 'cost', 'spend', 'total_cost', 'total_bill', 'bill_cost', 'bill_usd', 'bill_total', 'charges', 'amount_usd', 'invoice_amount', 'total_spend'],
  peak_kw: ['peak_kw', 'demand_kw', 'max_kw', 'peak_demand', 'kw'],
  egrid_subregion: ['egrid_subregion', 'egrid', 'grid_region', 'subregion', 'region', 'country', 'grid', 'location_region']
};

export function autoSuggestMapping(headers) {
  const mapping = {};
  const normalized = headers.map(h => ({
    raw: h,
    norm: String(h).toLowerCase().trim().replace(/[\s\-\/\$]+/g, '_')
  }));

  Object.entries(FIELD_ALIASES).forEach(([field, aliases]) => {
    const exact = normalized.find(h => aliases.includes(h.norm));
    if (exact) {
      mapping[field] = exact.raw;
    } else {
      const partial = normalized.find(h => aliases.some(a => h.norm.includes(a)));
      mapping[field] = partial ? partial.raw : '';
    }
  });
  return mapping;
}

/**
 * Inspect an uploaded CSV or Excel file and return headers, preview rows,
 * full raw rows, and auto-suggested column mapping.
 */
export async function inspectUploadedFile(file, targetSheetName = null) {
  let jsonRows = [];
  let sheetNames = ['Sheet1'];
  let activeSheet = 'Sheet1';

  if (/\.json$/i.test(file.name)) {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const arr = Array.isArray(parsed)
      ? parsed
      : (Array.isArray(parsed?.data) ? parsed.data : (Array.isArray(parsed?.rows) ? parsed.rows : []));
    jsonRows = arr.filter(r => r && typeof r === 'object' && Object.values(r).some(v => String(v ?? '').trim() !== ''));
    sheetNames = ['JSON'];
    activeSheet = 'JSON';
  } else {
    const buf = await file.arrayBuffer();
    const wb = window.XLSX.read(buf, { type: 'array', cellDates: true });
    sheetNames = wb.SheetNames || ['Sheet1'];
    activeSheet = (targetSheetName && sheetNames.includes(targetSheetName)) ? targetSheetName : sheetNames[0];
    const sheet = wb.Sheets[activeSheet];
    const rawRows = window.XLSX.utils.sheet_to_json(sheet, { defval: '' });
    jsonRows = rawRows.filter(r => Object.values(r).some(v => String(v ?? '').trim() !== ''));
  }

  const headers = jsonRows.length ? Object.keys(jsonRows[0]).filter(h => !h.startsWith('__EMPTY')) : [];
  const suggestedMapping = autoSuggestMapping(headers);

  // Pre-clean diagnostic profile
  let blankCells = 0;
  jsonRows.forEach(r => headers.forEach(h => {
    const v = r[h];
    if (v === '' || v === null || v === undefined || String(v).trim().toLowerCase() === 'n/a') blankCells++;
  }));
  const wideHits = headers.filter(h => /elec|kwh|mwh|natural.?gas|therm|ccf|diesel|propane|gasoline|water|landfill|waste|recycl|freight|air.?travel/i.test(h)).length;
  const detectedLayout = (!suggestedMapping.utility_type || !suggestedMapping.quantity) && wideHits >= 2
    ? 'Wide-format (auto-unpivot supported)'
    : 'Standard utility ledger';

  return {
    file,
    fileName: file.name,
    fileSizeKb: Math.max(1, Math.round((file.size || 0) / 1024)),
    sheetName: activeSheet,
    sheetNames,
    headers,
    sampleRows: jsonRows.slice(0, 5),
    allRawRows: jsonRows,
    rawJsonRows: jsonRows,
    suggestedMapping,
    diagnostic: {
      rowCount: jsonRows.length,
      colCount: headers.length,
      blankCells,
      detectedLayout,
      matchedCols: Object.values(suggestedMapping).filter(Boolean).length
    }
  };
}

/**
 * Normalize raw uploaded JSON rows using a user-confirmed column mapping.
 * Also supports wide-format spreadsheets (separate Electricity/Gas/Water/Waste columns) automatically!
 */
export function applyColumnMapping(rawJsonRows, mapping, fileName = 'Uploaded_File.csv', defaultUtility = 'electricity', defaultUnit = 'kWh', defaultEgrid = 'SRVC') {
  const MONTH_MAP = {
    jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
    jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12'
  };

  const parsePeriod = val => {
    if (val instanceof Date && !Number.isNaN(val.getTime())) {
      return `${val.getFullYear()}-${String(val.getMonth() + 1).padStart(2, '0')}`;
    }
    if (typeof val === 'number' && val > 30000 && val < 65000) {
      const d = new Date(Math.round((val - 25569) * 86400 * 1000));
      return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    }
    const s = String(val || '').trim();
    if (!s) return '2026-01';
    const iso = s.match(/(\d{4})[-/](\d{1,2})/);
    if (iso) return `${iso[1]}-${iso[2].padStart(2, '0')}`;
    const mdy = s.match(/(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/);
    if (mdy) {
      const yr = mdy[3].length === 2 ? `20${mdy[3]}` : mdy[3];
      return `${yr}-${mdy[1].padStart(2, '0')}`;
    }
    const monYr = s.toLowerCase().match(/(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s\-_,]+(\d{2,4})/);
    if (monYr) {
      const yr = monYr[2].length === 2 ? `20${monYr[2]}` : monYr[2];
      return `${yr}-${MONTH_MAP[monYr[1]]}`;
    }
    const yrOnly = s.match(/^(\d{4})$/);
    if (yrOnly) return `${yrOnly[1]}-01`;
    return s.length >= 7 ? s.slice(0, 7) : '2026-01';
  };

  const parseNumOrNull = val => {
    if (val === '' || val === null || val === undefined) return null;
    if (typeof val === 'number') return Number.isNaN(val) ? null : val;
    const cleaned = String(val)
      .replace(/[$£€¥₹,%\s]/g, '')
      .replace(/^(USD|EUR|GBP|CAD|AUD)/i, '')
      .replace(/^\((.+)\)$/, '-$1');
    if (cleaned === '' || cleaned === '-' || cleaned.toLowerCase() === 'n/a' || cleaned.toLowerCase() === 'null') return null;
    const n = Number(cleaned);
    return Number.isNaN(n) ? null : n;
  };

  // Detect wide-format utility columns if user didn't map a single utility_type/quantity pair
  const headers = rawJsonRows.length ? Object.keys(rawJsonRows[0]) : [];
  const widePatterns = [
    { re: /elec|kwh|mwh/i, type: 'electricity', unit: 'kWh' },
    { re: /natural.?gas|gas.?therm|therm|ccf/i, type: 'natural_gas', unit: 'therms' },
    { re: /diesel/i, type: 'diesel', unit: 'gal' },
    { re: /propane|lpg/i, type: 'propane', unit: 'gal' },
    { re: /gasoline|petrol/i, type: 'gasoline', unit: 'gal' },
    { re: /water/i, type: 'water_sewer', unit: 'kgal' },
    { re: /landfill|trash|waste(?!.*recycl)/i, type: 'waste_landfill', unit: 'short_tons' },
    { re: /recycl/i, type: 'waste_recycled', unit: 'short_tons' },
    { re: /freight|truck|ton.?mile/i, type: 'freight_truck', unit: 'ton_miles' },
    { re: /air.?travel|flight|passenger.?mile/i, type: 'air_travel', unit: 'passenger_miles' }
  ];
  const wideCols = [];
  if (!mapping.utility_type) {
    headers.forEach(h => {
      if (h === mapping.period || h === mapping.facility || h === mapping.cost_usd || h === mapping.egrid_subregion) return;
      if (/cost|spend|usd|\$|price|bill/i.test(h)) return;
      const hit = widePatterns.find(p => p.re.test(h));
      if (hit) {
        const unitFromHeader = /\(mwh\)/i.test(h) ? 'MWh' : /\(ccf\)/i.test(h) ? 'CCF' : hit.unit;
        wideCols.push({ header: h, type: hit.type, unit: unitFromHeader });
      }
    });
  }

  if (wideCols.length >= 2) {
    const out = [];
    let seq = 1;
    rawJsonRows.forEach(r => {
      const period = mapping.period ? parsePeriod(r[mapping.period]) : '2026-01';
      const facility = mapping.facility ? String(r[mapping.facility] || 'Primary Facility').trim() : 'Primary Facility';
      const egrid_subregion = mapping.egrid_subregion && r[mapping.egrid_subregion]
        ? resolveGridRegion(r[mapping.egrid_subregion], defaultEgrid)
        : defaultEgrid;
      const totalRowCost = mapping.cost_usd ? (parseNumOrNull(r[mapping.cost_usd]) || 0) : 0;
      const nonEmptyCols = wideCols.filter(wc => parseNumOrNull(r[wc.header]) !== null);
      const splitCost = nonEmptyCols.length > 0 ? totalRowCost / nonEmptyCols.length : 0;

      wideCols.forEach(wc => {
        const q = parseNumOrNull(r[wc.header]);
        if (q === null) return;
        out.push({
          id: `UPL-${String(seq++).padStart(4, '0')}`,
          period,
          facility,
          egrid_subregion,
          utility_type: wc.type,
          quantity: q,
          unit: wc.unit,
          cost_usd: Math.round(splitCost * 100) / 100,
          peak_kw: null,
          source_file: fileName
        });
      });
    });
    return out;
  }

  return rawJsonRows
    .map((r, idx) => {
      const period = mapping.period ? parsePeriod(r[mapping.period]) : '2026-01';
      const facility = mapping.facility ? String(r[mapping.facility] || 'Primary Facility').trim() : 'Primary Facility';
      const utility_type = mapping.utility_type
        ? normalizeUtilityType(r[mapping.utility_type] || defaultUtility)
        : normalizeUtilityType(defaultUtility);
      const quantity = mapping.quantity ? parseNumOrNull(r[mapping.quantity]) : null;
      const unit = mapping.unit && r[mapping.unit] !== ''
        ? String(r[mapping.unit]).trim()
        : (EMISSION_FACTORS[utility_type]?.canonicalUnit || defaultUnit);
      const cost_usd = mapping.cost_usd ? (parseNumOrNull(r[mapping.cost_usd]) || 0) : 0;
      const peak_kw = mapping.peak_kw && r[mapping.peak_kw] !== '' ? parseNumOrNull(r[mapping.peak_kw]) : null;
      const egrid_subregion = mapping.egrid_subregion && r[mapping.egrid_subregion]
        ? resolveGridRegion(r[mapping.egrid_subregion], defaultEgrid)
        : defaultEgrid;

      return {
        id: `UPL-${String(idx + 1).padStart(4, '0')}`,
        period,
        facility,
        egrid_subregion,
        utility_type,
        quantity,
        unit,
        cost_usd,
        peak_kw,
        data_status: quantity === null ? 'Missing' : 'Verified',
        source_file: fileName
      };
    });
}

/**
 * Convenience single-step parser (auto-maps headers directly).
 */
export async function parseUploadedFile(file) {
  const inspected = await inspectUploadedFile(file);
  return applyColumnMapping(inspected.allRawRows, inspected.suggestedMapping, file.name);
}
