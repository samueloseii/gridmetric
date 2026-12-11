import { normalizeUtilityType, getUnitConversionFactor, EMISSION_FACTORS } from './factors.js';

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
  let issueIdx = 1;
  const nextId = () => `DQ-${String(issueIdx++).padStart(3, '0')}`;

  // Build canonical facility set from dataset or frequency majority
  const knownFacilities = canonicalFacilities.length
    ? canonicalFacilities
    : [...new Set(rawRows.map(r => String(r.facility || '').trim()).filter(Boolean))];

  // 1. Facility Name Typos / Whitespace
  rawRows.forEach(row => {
    const rawName = String(row.facility || '');
    if (!knownFacilities.includes(rawName) && rawName.trim()) {
      let best = null;
      let bestDist = Infinity;
      knownFacilities.forEach(kf => {
        const d = levenshtein(rawName, kf);
        if (d < bestDist) { bestDist = d; best = kf; }
      });
      if (best && bestDist <= 3) {
        issues.push({
          id: nextId(),
          type: 'FACILITY_TYPO',
          severity: 'Medium',
          rowId: row.id,
          period: row.period,
          facility: rawName,
          utility_type: row.utility_type,
          source_file: row.source_file,
          description: `Facility name "${rawName}" does not match master site "${best}".`,
          proposedFix: `Standardize facility to "${best}"`,
          fixPayload: { targetFacility: best },
          resolved: false,
          resolutionNote: ''
        });
      }
    }
  });

  // 2. Unit Mismatches
  rawRows.forEach(row => {
    const uType = normalizeUtilityType(row.utility_type);
    const conv = getUnitConversionFactor(uType, row.unit);
    if (conv.known && conv.needsConversion) {
      const convertedQty = Math.round(Number(row.quantity) * conv.factor * 100) / 100;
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
  });

  // 3. Negative Values
  rawRows.forEach(row => {
    if (Number(row.quantity) < 0) {
      const absVal = Math.abs(Number(row.quantity));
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
  });

  // 4. Duplicate Bill Rows
  const seenKeys = new Map();
  rawRows.forEach(row => {
    const key = `${row.period}|${String(row.facility).trim()}|${normalizeUtilityType(row.utility_type)}|${Math.round(Number(row.quantity))}`;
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
  });

  // 5. Missing Billing Periods for core utilities (electricity, natural_gas, water_sewer)
  const allPeriods = [...new Set(rawRows.map(r => r.period).filter(Boolean))].sort();
  const coreUtilities = ['electricity', 'natural_gas', 'water_sewer'];
  knownFacilities.forEach(fac => {
    coreUtilities.forEach(uType => {
      const facRows = rawRows.filter(
        r => levenshtein(String(r.facility || ''), fac) <= 3 && normalizeUtilityType(r.utility_type) === uType
      );
      if (facRows.length < 3) return;
      const presentPeriods = new Set(facRows.map(r => r.period));
      allPeriods.forEach((p, idx) => {
        if (!presentPeriods.has(p)) {
          // Impute from neighboring months
          const prev = facRows.find(r => r.period === allPeriods[idx - 1]);
          const next = facRows.find(r => r.period === allPeriods[idx + 1]);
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
        }
      });
    });
  });

  // 6. Statistical Outliers (Z-score > 2.5 within facility + utility)
  knownFacilities.forEach(fac => {
    coreUtilities.forEach(uType => {
      const group = rawRows
        .filter(r => levenshtein(String(r.facility || ''), fac) <= 3 && normalizeUtilityType(r.utility_type) === uType)
        .map(r => {
          const conv = getUnitConversionFactor(uType, r.unit);
          return { row: r, val: Math.abs(Number(r.quantity)) * conv.factor };
        });
      if (group.length < 6) return;
      const mean = group.reduce((s, g) => s + g.val, 0) / group.length;
      const variance = group.reduce((s, g) => s + Math.pow(g.val - mean, 2), 0) / group.length;
      const std = Math.sqrt(variance);
      if (std === 0) return;

      group.forEach(({ row, val }) => {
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

/**
 * Parse uploaded CSV or Excel (.xlsx/.xls) file using SheetJS into normalized rows.
 */
export async function parseUploadedFile(file) {
  const buf = await file.arrayBuffer();
  const wb = window.XLSX.read(buf, { type: 'array' });
  const firstSheet = wb.Sheets[wb.SheetNames[0]];
  const jsonRows = window.XLSX.utils.sheet_to_json(firstSheet, { defval: '' });

  const pick = (obj, candidates) => {
    const keys = Object.keys(obj);
    for (const c of candidates) {
      const match = keys.find(k => k.toLowerCase().trim().replace(/[\s-]+/g, '_') === c);
      if (match !== undefined && obj[match] !== '') return obj[match];
    }
    return '';
  };

  return jsonRows
    .map((r, idx) => {
      const periodRaw = String(pick(r, ['period', 'month', 'billing_month', 'date', 'billing_period'])).trim();
      const period = periodRaw.length >= 7 ? periodRaw.slice(0, 7) : periodRaw || '2026-01';
      const facility = String(pick(r, ['facility', 'site', 'plant', 'location', 'building']) || 'Uploaded Facility');
      const utility_type = normalizeUtilityType(pick(r, ['utility_type', 'utility', 'stream', 'fuel', 'energy_type', 'category']) || 'electricity');
      const quantity = Number(pick(r, ['quantity', 'usage', 'consumption', 'amount', 'value']) || 0);
      const unit = String(pick(r, ['unit', 'uom', 'units']) || EMISSION_FACTORS[utility_type]?.canonicalUnit || 'kWh');
      const cost_usd = Number(pick(r, ['cost_usd', 'cost', 'spend', 'total_cost', 'bill_usd']) || 0);
      const peak_kw_raw = pick(r, ['peak_kw', 'demand_kw', 'max_kw']);
      const egrid_subregion = String(pick(r, ['egrid_subregion', 'egrid', 'grid_region']) || 'SRVC').toUpperCase();

      return {
        id: `UPL-${Date.now().toString(36).slice(-4).toUpperCase()}-${String(idx + 1).padStart(3, '0')}`,
        period,
        facility,
        egrid_subregion,
        utility_type,
        quantity,
        unit,
        cost_usd,
        peak_kw: peak_kw_raw !== '' ? Number(peak_kw_raw) : null,
        source_file: file.name
      };
    })
    .filter(r => !Number.isNaN(r.quantity));
}
