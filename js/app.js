import { EGRID_SUBREGIONS, EMISSION_FACTORS, FACTOR_METADATA, getUnitConversionFactor, resolveGridRegion } from './factors.js';
import { getSampleDatasets, generateSampleMessyCSV } from './sample-data.js';
import {
  detectDataQualityIssues,
  buildReconciledRows,
  computeDataQualityScore,
  createAuditEntry,
  inspectUploadedFile,
  applyColumnMapping
} from './reconcile.js';
import {
  calculateGHGInventory,
  calculateEnPIRegression,
  analyzeIntervalProfile,
  evaluateProjects
} from './analytics.js';
import { generatePowerQuerySuite } from './powerquery.js';
import { renderFrameworkReport, exportExcelWorkbook, exportWordDocument, computeImpactAndTargets, downloadTextFile } from './reports.js';
import { generateAutomatedInsights, askAIAnalyst } from './ai-analyst.js';

const VIEW_TITLES = {
  reconcile: 'Step 1 — Upload & Clean Data',
  ghg: 'Step 2 — Calculate GHG & Environmental KPIs',
  pivot: 'Step 3 — Pivot Table & Power Query',
  overview: 'Step 4 — Findings, Trends & Targets',
  reports: 'Step 5 — Export & Continue in Excel / Word',
  ai: 'Analyst Tool — AI Sustainability Copilot',
  powerquery: 'Analyst Tool — Full Power Query (M) Studio',
  engineering: 'Analyst Tool — Projects & EnPI Savings'
};

const SAVED_WS_KEY = 'gm_saved_workspaces_v1';
function getSavedWorkspaces() {
  try { return JSON.parse(localStorage.getItem(SAVED_WS_KEY) || '{}'); } catch { return {}; }
}
function refreshWorkspaceDropdown(activeValue = null) {
  const dsSel = document.getElementById('dataset-select');
  if (!dsSel) return;
  const saved = getSavedWorkspaces();
  const prev = activeValue ?? dsSel.value;
  let html = '<option value="blank">— Fresh Workspace (Start From Scratch) —</option>';
  if (state.datasetKey === 'custom_upload' && state.dataset?.orgName) {
    html += `<option value="custom_upload">Current Upload: ${escapeHtml(state.dataset.orgName)}</option>`;
  }
  Object.entries(saved).forEach(([id, ws]) => {
    html += `<option value="saved:${escapeHtml(id)}">Saved: ${escapeHtml(ws.orgName)} (${ws.rawRows?.length || 0} rows)</option>`;
  });
  dsSel.innerHTML = html;
  if ([...dsSel.options].some(o => o.value === prev)) dsSel.value = prev;
}

const datasets = getSampleDatasets();

const state = {
  activeView: 'reconcile',
  datasetKey: 'manufacturing',
  dataset: null,
  rawRows: [],
  issues: [],
  cleanedRows: [],
  projects: [],
  auditLog: [],
  facilityFilter: 'ALL',
  yearFilter: '2026',
  egridOverride: 'SRVC',
  recPct: 0,
  ghgMethod: 'location',
  activePqId: '01_Ingest_And_Combine_Folder',
  activeFramework: 'ghg_protocol',
  columnMapping: null,
  pendingUpload: null,
  aiProvider: localStorage.getItem('gm_ai_provider') || 'builtin',
  aiApiKey: localStorage.getItem('gm_ai_key') || '',
  chatHistory: [],
  charts: {}
};

// Formatters
const fmt = (n, d = 1) =>
  n === null || n === undefined || Number.isNaN(n)
    ? '—'
    : Number(n).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const fmtInt = n => fmt(n, 0);
const fmtUsd = n => {
  const v = Math.round(Number(n || 0));
  return v < 0 ? '-$' + Math.abs(v).toLocaleString('en-US') : '$' + v.toLocaleString('en-US');
};

function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => el.classList.add('hidden'), 3200);
}

function loadBlankWorkspace() {
  state.datasetKey = 'blank';
  state.dataset = {
    id: 'blank',
    orgName: 'New Workspace — Ready for Upload',
    industry: 'Upload your CSV, Excel, TSV, or JSON data to begin',
    reportingBoundary: 'No facilities uploaded yet',
    facilities: [],
    production: [],
    intervalData: [],
    projects: [],
    egridDefault: 'USAVG'
  };
  state.rawRows = [];
  state.issues = [];
  state.cleanedRows = [];
  state.projects = [];
  state.egridOverride = 'USAVG';
  state.facilityFilter = 'ALL';
  state.yearFilter = 'ALL';
  state.recPct = 0;
  state.ghgMethod = 'location';
  state.columnMapping = null;
  state.chatHistory = [];
  state.auditLog = [
    createAuditEntry('Fresh Workspace Initialized', 'System', 'Started clean workspace with 0 pre-loaded records. Ready for client data upload.', 'System')
  ];

  refreshWorkspaceDropdown('blank');

  document.getElementById('org-pill').textContent = state.dataset.orgName;
  const facSel = document.getElementById('facility-filter');
  facSel.innerHTML = '<option value="ALL">All Facilities (0)</option>';
  facSel.value = 'ALL';

  const yrSel = document.getElementById('year-filter');
  if (yrSel) {
    yrSel.innerHTML = '<option value="ALL" selected>All Years</option>';
    yrSel.value = 'ALL';
  }

  document.getElementById('modal-facility-select').innerHTML = '<option value="Main Site">Main Site</option>';
  document.getElementById('egrid-select').value = 'USAVG';
  document.getElementById('rec-pct-slider').value = '0';
  document.getElementById('rec-pct-label').textContent = '0%';
  document.getElementById('ghg-method-select').value = 'location';

  renderAll();
}

function loadDataset(key) {
  if (key === 'blank') {
    loadBlankWorkspace();
    return;
  }
  if (String(key).startsWith('saved:')) {
    const id = key.slice(6);
    const saved = getSavedWorkspaces()[id];
    if (!saved) return;
    state.datasetKey = key;
    state.dataset = saved.dataset;
    state.rawRows = (saved.rawRows || []).map(r => ({ ...r }));
    state.issues = (saved.issues || []).map(i => ({ ...i }));
    state.projects = (saved.projects || []).map(p => ({ ...p }));
    state.columnMapping = saved.columnMapping || null;
    state.egridOverride = saved.egridOverride || 'USAVG';
    state.facilityFilter = 'ALL';
    state.yearFilter = 'ALL';
    state.chatHistory = [];
    state.auditLog = [
      createAuditEntry('Saved Workspace Loaded', 'System', `Reopened saved workspace "${saved.orgName}" (${state.rawRows.length} rows).`, 'User')
    ];
    const uploadedYears = [...new Set(state.rawRows.map(r => String(r.period || '').slice(0, 4)).filter(y => /^\d{4}$/.test(y)))].sort();
    const yrSel = document.getElementById('year-filter');
    if (yrSel) {
      yrSel.innerHTML = `<option value="ALL" selected>All Years (${uploadedYears.join('–') || 'All'})</option>` +
        uploadedYears.map(y => `<option value="${y}">${y}</option>`).join('');
      yrSel.value = 'ALL';
    }
    const facs = state.dataset.facilities || [];
    const facSel = document.getElementById('facility-filter');
    facSel.innerHTML = `<option value="ALL">All Facilities (${facs.length})</option>` +
      facs.map(f => `<option value="${escapeHtml(f)}">${escapeHtml(f)}</option>`).join('');
    facSel.value = 'ALL';
    document.getElementById('org-pill').textContent = saved.orgName;
    refreshWorkspaceDropdown(key);
    renderAll();
    showToast(`Loaded saved workspace: ${saved.orgName}`);
    return;
  }
  const src = datasets[key];
  if (!src) return;
  state.datasetKey = key;
  state.dataset = src;
  state.rawRows = src.rawRows.map(r => ({ ...r }));
  state.projects = src.projects.map(p => ({ ...p }));
  state.egridOverride = src.egridDefault || 'SRVC';
  state.facilityFilter = 'ALL';
  state.yearFilter = '2026';
  state.recPct = 0;
  state.ghgMethod = 'location';

  const yrSel = document.getElementById('year-filter');
  if (yrSel) {
    yrSel.innerHTML = `<option value="ALL">All Years (2025–2026)</option><option value="2026" selected>2026 (Reporting Year)</option><option value="2025">2025 (Base Year)</option>`;
    yrSel.value = '2026';
  }

  state.issues = detectDataQualityIssues(state.rawRows, src.facilities);
  state.cleanedRows = buildReconciledRows(state.rawRows, state.issues);

  state.auditLog = [
    createAuditEntry(
      'Dataset Loaded',
      'Ingestion',
      `Loaded ${state.rawRows.length} utility & environmental records for ${src.orgName} (${src.facilities.length} facilities).`,
      'System'
    ),
    createAuditEntry(
      'Automated Data Quality Scan',
      'Reconciliation',
      `Detected ${state.issues.length} raw-data anomalies across duplicates, unit mismatches, billing gaps, negative readings, and outliers.`,
      'Quality Engine'
    ),
    createAuditEntry(
      'Emission Factors Bound',
      'Methodology',
      `Bound ${FACTOR_METADATA.version} with default eGRID subregion ${state.egridOverride}.`,
      'System'
    )
  ];

  // Sync topbar & modal selects
  document.getElementById('org-pill').textContent = src.orgName;
  const facSel = document.getElementById('facility-filter');
  facSel.innerHTML = `<option value="ALL">All Facilities (${src.facilities.length})</option>` +
    src.facilities.map(f => `<option value="${f}">${f}</option>`).join('');
  facSel.value = 'ALL';

  const modalFac = document.getElementById('modal-facility-select');
  modalFac.innerHTML = src.facilities.map(f => `<option value="${f}">${f}</option>`).join('');

  document.getElementById('egrid-select').value = state.egridOverride;
  document.getElementById('rec-pct-slider').value = '0';
  document.getElementById('rec-pct-label').textContent = '0%';
  document.getElementById('ghg-method-select').value = 'location';

  renderAll();
}

function computeContext() {
  state.cleanedRows = buildReconciledRows(state.rawRows, state.issues);
  const dq = computeDataQualityScore(state.rawRows.length, state.issues);
  const ghg = calculateGHGInventory(state.cleanedRows, state.dataset.production, {
    facilityFilter: state.facilityFilter,
    yearFilter: state.yearFilter,
    egridOverride: state.egridOverride,
    recPct: state.recPct,
    method: state.ghgMethod
  });
  const regression = calculateEnPIRegression(state.cleanedRows, state.dataset.production, state.facilityFilter);
  const intervalStats = analyzeIntervalProfile(state.dataset.intervalData, 18.5);
  const ecm = evaluateProjects(state.projects, state.egridOverride);
  const pqSuite = generatePowerQuerySuite(state.dataset, {
    egridOverride: state.egridOverride,
    recPct: state.recPct,
    columnMapping: state.columnMapping
  });

  return {
    dataset: state.dataset,
    cleanedRows: state.cleanedRows,
    issues: state.issues,
    dq,
    ghg,
    regression,
    intervalStats,
    ecm,
    pqSuite,
    columnMapping: state.columnMapping,
    auditLog: state.auditLog,
    yearFilter: state.yearFilter,
    facilityFilter: state.facilityFilter
  };
}

function renderChart(id, config) {
  const canvas = document.getElementById(id);
  if (!canvas || !window.Chart) return;
  if (state.charts[id]) {
    state.charts[id].destroy();
  }
  state.charts[id] = new window.Chart(canvas.getContext('2d'), config);
}

function renderActiveView(ctx) {
  switch (state.activeView) {
    case 'overview': renderOverview(ctx); break;
    case 'reconcile': renderReconcile(ctx); break;
    case 'ai': renderAIView(ctx); break;
    case 'ghg': renderGHGView(ctx); break;
    case 'pivot': renderPivotView(ctx); break;
    case 'engineering': renderEngineering(ctx); break;
    case 'powerquery': renderPowerQuery(ctx); break;
    case 'reports': renderReports(ctx); break;
    default: renderReconcile(ctx);
  }
}

function renderAll(forceRecompute = true) {
  const ctx = forceRecompute || !state._cachedCtx ? computeContext() : state._cachedCtx;
  state._cachedCtx = ctx;

  // Update sidebar badge & connected top pipeline progress
  const badge = document.getElementById('nav-issue-badge');
  badge.textContent = ctx.dq.openCount;
  badge.className = 'nav-badge ' + (ctx.dq.openCount > 0 ? 'warn' : 'clean');

  const hasData = (ctx.cleanedRows || []).length > 0;
  const meta1 = document.getElementById('step-meta-1');
  const meta2 = document.getElementById('step-meta-2');
  if (meta1) {
    meta1.textContent = hasData
      ? (ctx.dq.openCount === 0 ? `(${ctx.cleanedRows.length.toLocaleString()} clean)` : `(${ctx.dq.openCount} open)`)
      : '';
  }
  if (meta2) {
    meta2.textContent = hasData ? `(${fmt(ctx.ghg.totalTco2e, 0)} tCO₂e)` : '';
  }
  document.querySelectorAll('#stepper-bar .step-pill').forEach(pill => {
    const g = pill.dataset.goto;
    const isDone = hasData && (
      (g === 'reconcile' && ctx.dq.openCount === 0) ||
      (g === 'ghg' && ctx.ghg.totalTco2e >= 0)
    );
    pill.classList.toggle('done', isDone);
  });

  // Lazy-render ONLY the currently visible view for instant responsiveness on large datasets
  renderActiveView(ctx);
}

function buildPivotData(ctx) {
  const rowField = document.getElementById('pivot-row-field')?.value || 'facility';
  const colField = document.getElementById('pivot-col-field')?.value || 'scope';
  const valField = document.getElementById('pivot-val-field')?.value || 'tco2e';
  const aggField = document.getElementById('pivot-agg-field')?.value || 'sum';

  const rows = (ctx.cleanedRows || []).filter(r => {
    if (r.quantity === null || r.quantity === undefined || r.quantity === '' || Number.isNaN(Number(r.quantity))) return false;
    if (state.facilityFilter !== 'ALL' && r.facility !== state.facilityFilter) return false;
    if (state.yearFilter !== 'ALL' && !String(r.period || '').startsWith(state.yearFilter)) return false;
    return true;
  }).map(r => {
    const ef = EMISSION_FACTORS[r.utility_type];
    const resolvedReg = resolveGridRegion(r.egrid_subregion, state.egridOverride || 'USAVG');
    const rowEgrid = (EGRID_SUBREGIONS[resolvedReg] || EGRID_SUBREGIONS.USAVG).kgCO2ePerKWh;
    const conv = getUnitConversionFactor(r.utility_type, r.unit);
    const qty = Math.max(0, Number(r.quantity || 0) * (conv.known ? conv.factor : 1));
    const tco2e = r.utility_type === 'electricity'
      ? (qty * rowEgrid) / 1000
      : (ef ? (qty * ef.kgCO2ePerUnit) / 1000 : 0);
    const mmbtu = ef ? qty * (ef.mmbtuPerUnit || 0) : 0;
    return {
      facility: r.facility || 'Main Site',
      period: r.period || 'Unknown',
      year: String(r.period || '').slice(0, 4) || 'Unknown',
      utility_type: ef ? ef.label : (r.utility_type || 'Other'),
      scope: ef ? ef.scope : 'Scope 3',
      egrid_subregion: resolvedReg,
      source_file: r.source_file || 'Uploaded',
      tco2e,
      cost_usd: Number(r.cost_usd || 0),
      mmbtu,
      quantity: qty
    };
  });

  const rowKeys = [...new Set(rows.map(r => r[rowField]))].sort();
  const colKeys = colField === 'none' ? ['Total'] : [...new Set(rows.map(r => r[colField]))].sort();

  const buckets = {};
  rowKeys.forEach(rk => {
    buckets[rk] = {};
    colKeys.forEach(ck => { buckets[rk][ck] = []; });
  });

  rows.forEach(r => {
    const rk = r[rowField];
    const ck = colField === 'none' ? 'Total' : r[colField];
    buckets[rk][ck].push(r[valField]);
  });

  const agg = arr => {
    if (!arr.length) return 0;
    if (aggField === 'count') return arr.length;
    if (aggField === 'sum') return arr.reduce((a, b) => a + b, 0);
    if (aggField === 'avg') return arr.reduce((a, b) => a + b, 0) / arr.length;
    if (aggField === 'max') return Math.max(...arr);
    return 0;
  };

  const matrix = rowKeys.map(rk => {
    const allRowVals = [];
    const cells = {};
    colKeys.forEach(ck => {
      cells[ck] = agg(buckets[rk][ck]);
      allRowVals.push(...buckets[rk][ck]);
    });
    return { rowKey: rk, cells, rowTotal: agg(allRowVals) };
  });

  const colTotals = {};
  const grandVals = [];
  colKeys.forEach(ck => {
    const colVals = [];
    rowKeys.forEach(rk => { colVals.push(...buckets[rk][ck]); grandVals.push(...buckets[rk][ck]); });
    colTotals[ck] = agg(colVals);
  });
  const grandTotal = agg(grandVals);

  return { rowField, colField, valField, aggField, rowKeys, colKeys, matrix, colTotals, grandTotal, rowCount: rows.length };
}

function renderPivotView(ctx) {
  const container = document.getElementById('pivot-table-container');
  if (!container) return;

  const p = buildPivotData(ctx);
  const fmtVal = v => {
    if (p.aggField === 'count') return fmtInt(v);
    if (p.valField === 'cost_usd') return fmtUsd(v);
    if (p.valField === 'tco2e') return fmt(v, 2);
    return fmt(v, 1);
  };

  const pill = document.getElementById('pivot-grand-total-pill');
  if (pill) pill.textContent = p.rowCount ? `Grand Total: ${fmtVal(p.grandTotal)} (${p.rowCount} records)` : 'No data uploaded yet';

  if (!p.rowCount) {
    container.innerHTML = `<div style="padding:28px;text-align:center;color:#64748b;">Upload a CSV, Excel, TSV, or JSON file in <strong>Step 1 — Upload &amp; Clean Data</strong> to build instant interactive pivot tables here.</div>`;
  } else {
    container.innerHTML = `
      <table>
        <thead>
          <tr>
            <th>${escapeHtml(p.rowField.replace(/_/g, ' ').toUpperCase())}</th>
            ${p.colKeys.map(ck => `<th class="num">${escapeHtml(ck)}</th>`).join('')}
            ${p.colField !== 'none' ? '<th class="num">Row Total</th>' : ''}
          </tr>
        </thead>
        <tbody>
          ${p.matrix.map(row => `
            <tr>
              <td><strong>${escapeHtml(row.rowKey)}</strong></td>
              ${p.colKeys.map(ck => `<td class="num">${fmtVal(row.cells[ck])}</td>`).join('')}
              ${p.colField !== 'none' ? `<td class="num"><strong>${fmtVal(row.rowTotal)}</strong></td>` : ''}
            </tr>
          `).join('')}
        </tbody>
        <tfoot>
          <tr style="background:#f8fafc;font-weight:700;">
            <td>Grand Total</td>
            ${p.colKeys.map(ck => `<td class="num">${fmtVal(p.colTotals[ck])}</td>`).join('')}
            ${p.colField !== 'none' ? `<td class="num">${fmtVal(p.grandTotal)}</td>` : ''}
          </tr>
        </tfoot>
      </table>
    `;
  }

  // Live Power Query M formula for this exact Pivot Table
  const mCodeEl = document.getElementById('pivot-m-code');
  if (mCodeEl) {
    const pqAgg = { sum: 'List.Sum', avg: 'List.Average', count: 'List.Count', max: 'List.Max' }[p.aggField] || 'List.Sum';
    const colLabel = { facility: 'Facility', period: 'Period', year: 'Year', scope: 'Scope', utility_type: 'Utility_Type', egrid_subregion: 'eGRID', source_file: 'Source_File' };
    const valLabel = { tco2e: 'Emissions_tCO2e', cost_usd: 'Cost_USD', mmbtu: 'Energy_MMBtu', quantity: 'Quantity' }[p.valField] || 'Emissions_tCO2e';
    const rCol = colLabel[p.rowField] || 'Facility';
    const cCol = colLabel[p.colField] || 'Scope';
    const mScript = p.colField === 'none'
      ? `// Power Query (M) — Group & Summarize by ${rCol}\nlet\n    Source = #"04_GHG_Emissions_Inventory",\n    Grouped = Table.Group(\n        Source,\n        {"${rCol}"},\n        {{"${p.aggField.toUpperCase()}_${valLabel}", each ${pqAgg}([${valLabel}]), type number}}\n    ),\n    Sorted = Table.Sort(Grouped, {{"${rCol}", Order.Ascending}})\nin\n    Sorted`
      : `// Power Query (M) — Dynamic Pivot: Rows=${rCol}, Columns=${cCol}, Value=${valLabel}\nlet\n    Source = #"04_GHG_Emissions_Inventory",\n    Grouped = Table.Group(\n        Source,\n        {"${rCol}", "${cCol}"},\n        {{"Val", each ${pqAgg}([${valLabel}]), type number}}\n    ),\n    ColumnValues = List.Distinct(Grouped[${cCol}]),\n    Pivoted = Table.Pivot(Grouped, ColumnValues, "${cCol}", "Val", ${pqAgg})\nin\n    Pivoted`;
    mCodeEl.textContent = mScript;
  }
}

function renderAIView(ctx) {
  const insights = generateAutomatedInsights(ctx);
  const grid = document.getElementById('ai-insights-grid');
  if (grid) {
    grid.innerHTML = insights.map(ins => `
      <div class="insight-card ${ins.severity}">
        <span class="pill ${ins.severity === 'warn' ? 'pill-amber' : ins.severity === 'good' ? 'pill-emerald' : 'pill-blue'}">${ins.tag}</span>
        <h3>${ins.title}</h3>
        <p>${ins.body}</p>
      </div>
    `).join('');
  }

  const badge = document.getElementById('ai-mode-badge');
  if (badge) {
    badge.textContent = state.aiProvider === 'openai' && state.aiApiKey
      ? 'OpenAI Live Mode'
      : state.aiProvider === 'anthropic' && state.aiApiKey
        ? 'Anthropic Claude Live Mode'
        : 'Built-In Analyst Active';
  }

  const feed = document.getElementById('ai-chat-feed');
  if (feed) {
    if (!state.chatHistory.length) {
      feed.innerHTML = `
        <div class="chat-msg assistant">
          <div class="chat-msg-meta">AI Sustainability &amp; Power Query Copilot</div>
          Ready to analyze <strong>${ctx.dataset.orgName}</strong> (${ctx.cleanedRows.length} records, ${ctx.dq.openCount} open anomalies). Click a quick prompt above or ask me anything about your uploaded data, GHG calculations, client meeting takeaways, or Excel Power Query (M) formulas.
        </div>
      `;
    } else {
      feed.innerHTML = state.chatHistory.map(m => `
        <div class="chat-msg ${m.role}">
          ${m.role === 'assistant' ? `<div class="chat-msg-meta">${m.meta || 'AI Analyst'}</div>` : ''}
          ${escapeHtml(m.text)}
        </div>
      `).join('');
      feed.scrollTop = feed.scrollHeight;
    }
  }
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function navigateTo(target) {
  state.activeView = target;
  document.querySelectorAll('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.view === target));
  document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === `view-${target}`));
  document.querySelectorAll('#stepper-bar .step-pill').forEach(s => s.classList.toggle('active', s.dataset.goto === target));
  document.getElementById('view-title').textContent = VIEW_TITLES[target] || 'GridMetric';
  renderAll(false);
}

function renderOverview(ctx) {
  const { ghg, dq, ecm } = ctx;
  const kpiEl = document.getElementById('overview-kpis');
  kpiEl.innerHTML = `
    <div class="kpi-card">
      <div class="kpi-label">Total GHG Footprint</div>
      <div class="kpi-value">${fmt(ghg.totalTco2e, 1)} <span style="font-size:14px;font-weight:500;color:#64748b;">tCO₂e</span></div>
      <div class="kpi-meta"><span class="pill pill-emerald">${ghg.method === 'market' ? 'Market-Based' : 'Location-Based'}</span> ${fmt(ghg.carbonIntensity, 1)} kg/${ghg.prodUnit}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Total Utility &amp; Env. Spend</div>
      <div class="kpi-value">${fmtUsd(ghg.totalCostUsd)}</div>
      <div class="kpi-meta">${fmtInt(ghg.totalMmbtu)} MMBtu site energy • ${fmtInt(ghg.totalElecKwh)} kWh</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Audit Readiness Score</div>
      <div class="kpi-value">${dq.score}%</div>
      <div class="kpi-meta"><span class="pill ${dq.openCount ? 'pill-amber' : 'pill-emerald'}">${dq.openCount} open</span> ${dq.resolvedCount}/${dq.totalIssues} anomalies reconciled</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Identified Annual Savings</div>
      <div class="kpi-value">${fmtUsd(ecm.totals.totalAnnualSavingsUsd)}<span style="font-size:14px;font-weight:500;color:#64748b;">/yr</span></div>
      <div class="kpi-meta"><span class="pill pill-blue">${fmt(ecm.totals.portfolioPayback, 1)} yr payback</span> ${fmt(ecm.totals.totalAnnualCarbonTco2e, 0)} tCO₂e/yr abated</div>
    </div>
  `;

  document.getElementById('overview-total-pill').textContent = `Total: ${fmt(ghg.totalTco2e, 1)} tCO₂e`;

  // Synthesized Sustainability Analyst Findings Brief (connects Steps 1-3 directly into executive takeaways)
  const briefEl = document.getElementById('overview-findings-brief');
  if (briefEl) {
    const hasRows = (ctx.cleanedRows || []).length > 0;
    if (!hasRows) {
      briefEl.innerHTML = `<div class="insight-card info" style="grid-column:1/-1;"><div class="insight-title">No uploaded data yet</div><p>Start at <strong>Step 1 — Upload &amp; Clean Data</strong> to upload a CSV, Excel, TSV, or JSON file. Your automated analyst findings will appear here immediately.</p></div>`;
    } else {
      const topCat = ghg.categories[0];
      const topCatPct = ghg.totalTco2e > 0 && topCat ? (topCat.tco2e / ghg.totalTco2e * 100) : 0;
      const topFac = [...(ghg.facilities || [])].sort((a, b) => (b.total || 0) - (a.total || 0))[0];
      const topFacVal = topFac ? (topFac.total || 0) : 0;
      const topFacPct = ghg.totalTco2e > 0 && topFac ? (topFacVal / ghg.totalTco2e * 100) : 0;
      const recPotential = ghg.scope2Location || 0;
      const yoyNote = ghg.yoy
        ? ` YoY (${ghg.yoy.baseYear}→${ghg.yoy.latestYear}): <strong>${ghg.yoy.changePct >= 0 ? '+' : ''}${fmt(ghg.yoy.changePct, 1)}%</strong>.`
        : '';
      briefEl.innerHTML = `
        <div class="insight-card info">
          <div class="insight-title">1. Primary Emission Driver</div>
          <p><strong>${escapeHtml(topCat ? topCat.label : 'N/A')}</strong> (${escapeHtml(topCat ? topCat.scope : '')}) accounts for <strong>${fmt(topCatPct, 1)}%</strong> of your footprint (${fmt(topCat ? topCat.tco2e : 0, 1)} tCO₂e).${yoyNote}</p>
        </div>
        <div class="insight-card info">
          <div class="insight-title">2. Highest-Impact Facility</div>
          <p><strong>${escapeHtml(topFac ? topFac.facility : 'N/A')}</strong> drives <strong>${fmt(topFacPct, 1)}%</strong> of emissions (${fmt(topFacVal, 1)} tCO₂e) and <strong>${fmtUsd(topFac ? topFac.cost : 0)}</strong> in utility spend.</p>
        </div>
        <div class="insight-card ${(dq.openCount > 0 || ghg.missingRowsCount > 0 || ghg.unmappedRowsCount > 0) ? 'warn' : 'success'}">
          <div class="insight-title">3. Data Completeness &amp; Audit Readiness</div>
          <p>${(dq.openCount > 0 || ghg.missingRowsCount > 0 || ghg.unmappedRowsCount > 0)
            ? `<strong>${dq.openCount} open anomaly(s)</strong> (${ghg.missingRowsCount} missing value(s), ${ghg.unmappedRowsCount} unmapped stream(s)). Audit score: <strong>${dq.score}%</strong>.`
            : `<strong>100% reconciled</strong> (${ctx.cleanedRows.length.toLocaleString()} records verified, ${dq.resolvedCount} fixes logged to Audit Trail).`}</p>
        </div>
        <div class="insight-card success">
          <div class="insight-title">4. Scope 2 Dual-Reporting &amp; Action Priority</div>
          <p>${recPotential > 0
            ? `Scope 2 Location: <strong>${fmt(ghg.scope2Location, 1)} tCO₂e</strong> | Market: <strong>${fmt(ghg.scope2Market, 1)} tCO₂e</strong> (never summed). 100% RECs can abate up to <strong>${fmt(recPotential, 1)} tCO₂e</strong>.`
            : `Focus on direct fuel efficiency and Scope 3 supplier engagement; export your 10-sheet Excel workbook in Step 5 to continue custom modeling.`}</p>
        </div>
      `;
    }
  }

  // Scope Donut Chart
  renderChart('chart-scope-donut', {
    type: 'doughnut',
    data: {
      labels: ['Scope 1 (Direct)', 'Scope 2 (Electricity)', 'Scope 3 (Water & Waste)'],
      datasets: [{
        data: [
          Number(ghg.scope1.toFixed(1)),
          Number(ghg.scope2.toFixed(1)),
          Number(ghg.scope3.toFixed(1))
        ],
        backgroundColor: ['#0F1D36', '#2563EB', '#10B981'],
        borderWidth: 2,
        borderColor: '#FFFFFF'
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '66%',
      plugins: { legend: { display: false } }
    }
  });

  const tot = ghg.totalTco2e || 1;
  document.getElementById('overview-scope-table').innerHTML = `
    <table>
      <thead>
        <tr><th>Scope</th><th class="num">tCO₂e</th><th class="num">Share</th></tr>
      </thead>
      <tbody>
        <tr><td><span style="color:#0F1D36;font-weight:700;">■</span> Scope 1 — Direct</td><td class="num"><strong>${fmt(ghg.scope1, 1)}</strong></td><td class="num">${fmt(ghg.scope1 / tot * 100, 1)}%</td></tr>
        <tr><td><span style="color:#2563EB;font-weight:700;">■</span> Scope 2 — Electricity</td><td class="num"><strong>${fmt(ghg.scope2, 1)}</strong></td><td class="num">${fmt(ghg.scope2 / tot * 100, 1)}%</td></tr>
        <tr><td><span style="color:#10B981;font-weight:700;">■</span> Scope 3 — Ops Indirect</td><td class="num"><strong>${fmt(ghg.scope3, 1)}</strong></td><td class="num">${fmt(ghg.scope3 / tot * 100, 1)}%</td></tr>
      </tbody>
    </table>
  `;

  // Top Category Contributors
  const maxCat = ghg.categories[0]?.tco2e || 1;
  const scopeColors = { 'Scope 1': '#0F1D36', 'Scope 2': '#2563EB', 'Scope 3': '#10B981' };
  document.getElementById('overview-category-list').innerHTML = ghg.categories.slice(0, 6).map(c => `
    <div class="cat-row">
      <div class="cat-row-top">
        <span>${c.label} <span style="color:#94a3b8;font-size:11.5px;">(${c.scope})</span></span>
        <span class="mono"><strong>${fmt(c.tco2e, 1)}</strong> tCO₂e</span>
      </div>
      <div class="cat-bar-track">
        <div class="cat-bar-fill" style="width:${Math.max(3, (c.tco2e / maxCat) * 100)}%;background:${scopeColors[c.scope] || '#2563EB'};"></div>
      </div>
    </div>
  `).join('');

  // Monthly Trend Chart
  renderChart('chart-monthly-trend', {
    type: 'bar',
    data: {
      labels: ghg.monthly.map(m => m.period),
      datasets: [
        {
          type: 'bar',
          label: 'Scope 1 (tCO₂e)',
          data: ghg.monthly.map(m => Number(m.scope1.toFixed(1))),
          backgroundColor: '#0F1D36',
          stack: 'ghg'
        },
        {
          type: 'bar',
          label: 'Scope 2 (tCO₂e)',
          data: ghg.monthly.map(m => Number(m.scope2.toFixed(1))),
          backgroundColor: '#2563EB',
          stack: 'ghg'
        },
        {
          type: 'bar',
          label: 'Scope 3 (tCO₂e)',
          data: ghg.monthly.map(m => Number(m.scope3.toFixed(1))),
          backgroundColor: '#10B981',
          stack: 'ghg'
        },
        {
          type: 'line',
          label: 'Utility Spend ($)',
          data: ghg.monthly.map(m => Math.round(m.cost)),
          borderColor: '#D97706',
          backgroundColor: '#D97706',
          yAxisID: 'y1',
          tension: 0.3,
          pointRadius: 2.5
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      scales: {
        x: { stacked: true },
        y: { stacked: true, title: { display: true, text: 'tCO₂e' } },
        y1: { position: 'right', grid: { drawOnChartArea: false }, title: { display: true, text: 'USD ($)' } }
      }
    }
  });

  // Facility Scorecard Table
  document.getElementById('overview-facility-table').innerHTML = `
    <table>
      <thead>
        <tr>
          <th>Facility</th>
          <th class="num">Total tCO₂e</th>
          <th class="num">Energy (MMBtu)</th>
          <th class="num">Intensity (kg/${ghg.prodUnit})</th>
          <th class="num">Utility Spend</th>
        </tr>
      </thead>
      <tbody>
        ${ghg.facilities.map(f => `
          <tr>
            <td><strong>${f.facility}</strong></td>
            <td class="num">${fmt(f.total, 1)}</td>
            <td class="num">${fmtInt(f.mmbtu)}</td>
            <td class="num">${f.production > 0 ? fmt((f.total * 1000) / f.production, 1) : '—'}</td>
            <td class="num">${fmtUsd(f.cost)}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;

  // Impact Metrics & Recommended Science-Based Targets
  const impact = computeImpactAndTargets(ctx);
  const impGrid = document.getElementById('overview-impact-grid');
  if (impGrid) {
    impGrid.innerHTML = `
      <div class="insight-card info">
        <span class="pill pill-blue">Emissions Mix</span>
        <h3>S1 ${fmt(impact.scope1Pct, 1)}% • S2 ${fmt(impact.scope2Pct, 1)}% • S3 ${fmt(impact.scope3Pct, 1)}%</h3>
        <p>Share of total location-based carbon footprint across GHG Protocol scopes.</p>
      </div>
      <div class="insight-card good">
        <span class="pill pill-emerald">EPA Equivalency</span>
        <h3>${impact.vehiclesYr.toLocaleString()} Passenger Cars / Yr</h3>
        <p>Equivalent gasoline vehicles driven for 1 year (4.6 tCO₂e/vehicle/yr).</p>
      </div>
      <div class="insight-card good">
        <span class="pill pill-emerald">EPA Equivalency</span>
        <h3>${impact.homesYr.toLocaleString()} Homes' Electricity / Yr</h3>
        <p>Equivalent U.S. homes' annual electricity use (5.0 tCO₂e/home/yr).</p>
      </div>
      <div class="insight-card info">
        <span class="pill pill-blue">Sequestration</span>
        <h3>${impact.forestAcresYr.toLocaleString()} U.S. Forest Acres</h3>
        <p>Acres of U.S. forests required to sequester this footprint in 1 year.</p>
      </div>
    `;
  }
  const tgtWrap = document.getElementById('overview-targets-table');
  if (tgtWrap) {
    tgtWrap.innerHTML = `
      <table>
        <thead>
          <tr>
            <th>Recommended Target</th>
            <th>Framework</th>
            <th>Target Year</th>
            <th class="num">Reduction</th>
            <th class="num">Baseline (tCO₂e)</th>
            <th class="num">Target (tCO₂e)</th>
          </tr>
        </thead>
        <tbody>
          ${impact.targets.map(t => `
            <tr>
              <td><strong>${escapeHtml(t.name)}</strong></td>
              <td>${escapeHtml(t.framework)}</td>
              <td>${t.year}</td>
              <td class="num"><strong style="color:#059669;">-${t.reductionPct}%</strong></td>
              <td class="num">${fmt(t.baseline, 1)}</td>
              <td class="num">${fmt(t.target, 1)}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  }
}

function renderReconcile(ctx) {
  const { dq, issues, cleanedRows } = ctx;

  // Source files chips
  const files = [...new Set(state.rawRows.map(r => r.source_file).filter(Boolean))];
  document.getElementById('ingested-files-list').innerHTML =
    files.slice(0, 12).map(f => `<span class="file-chip">📄 ${f}</span>`).join('') +
    (files.length > 12 ? `<span class="file-chip">+${files.length - 12} more files</span>` : '');

  // DQ Summary
  const barColor = dq.score >= 95 ? '#10B981' : dq.score >= 80 ? '#F59E0B' : '#EF4444';
  document.getElementById('dq-summary-panel').innerHTML = `
    <div class="dq-meter">
      <div class="dq-score-big" style="color:${barColor};">${dq.score}%</div>
      <div class="dq-bar"><div style="width:${dq.score}%;background:${barColor};"></div></div>
      <div style="font-size:13px;color:#475569;">
        <strong>${dq.resolvedCount}</strong> of <strong>${dq.totalIssues}</strong> anomalies resolved.
        ${dq.openCount === 0
          ? '<span class="pill pill-emerald" style="margin-left:6px;">Audit-Ready</span>'
          : `<span class="pill pill-amber" style="margin-left:6px;">${dq.openCount} pending review</span>`}
      </div>
      <div style="font-size:12px;color:#64748b;">
        Active rules: Duplicate bills, mixed units (MWh/CCF/gal), negative readings, missing billing months, facility typos, and 2.5σ statistical outliers.
      </div>
    </div>
  `;

  // Issues Queue Table (cap DOM at first 100 rows for instant speed on huge datasets)
  if (!issues.length) {
    document.getElementById('reconcile-issues-table').innerHTML =
      '<p style="color:#059669;font-weight:600;margin:4px 0;">No data quality anomalies detected in the active dataset.</p>';
  } else {
    const visibleIssues = issues.slice(0, 100);
    const capNote = issues.length > 100
      ? `<p class="card-sub" style="margin-bottom:8px;">Showing first 100 of <strong>${issues.length.toLocaleString()}</strong> detected anomalies for speed — click <strong>Auto-Resolve All Issues</strong> to resolve all at once.</p>`
      : '';
    document.getElementById('reconcile-issues-table').innerHTML = capNote + `
      <table>
        <thead>
          <tr>
            <th>ID</th>
            <th>Type</th>
            <th>Severity</th>
            <th>Period / Site</th>
            <th>Finding &amp; Proposed Resolution</th>
            <th>Status</th>
            <th>Action</th>
          </tr>
        </thead>
        <tbody>
          ${visibleIssues.map(i => `
            <tr>
              <td class="mono">${i.id}</td>
              <td class="mono">${i.type}</td>
              <td><span class="pill ${i.severity === 'High' ? 'pill-red' : 'pill-amber'}">${i.severity}</span></td>
              <td><strong>${i.period}</strong><div class="card-sub">${i.facility}</div></td>
              <td>
                <div>${i.description}</div>
                <div class="card-sub" style="color:#059669;">→ ${i.proposedFix}</div>
              </td>
              <td>
                ${i.resolved
                  ? `<span class="pill pill-emerald">Resolved</span>`
                  : `<span class="pill pill-amber">Open</span>`}
              </td>
              <td>
                ${i.resolved
                  ? `<button class="btn btn-outline btn-sm" data-undo-issue="${i.id}">Undo</button>`
                  : `<div class="btn-row">
                       <button class="btn btn-emerald btn-sm" data-fix-issue="${i.id}">Apply Fix</button>
                       <button class="btn btn-outline btn-sm" data-dismiss-issue="${i.id}">Keep Raw</button>
                     </div>`}
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  }

  // Cleaned Ledger Preview
  document.getElementById('ledger-count-pill').textContent = `${cleanedRows.length} rows`;
  const previewRows = cleanedRows.slice(-80).reverse();
  document.getElementById('reconcile-ledger-table').innerHTML = `
    <table>
      <thead>
        <tr>
          <th>ID</th>
          <th>Period</th>
          <th>Facility</th>
          <th>Stream</th>
          <th class="num">Quantity</th>
          <th>Unit</th>
          <th class="num">Cost (USD)</th>
          <th>Status</th>
          <th>Source File</th>
        </tr>
      </thead>
      <tbody>
        ${previewRows.map(r => `
          <tr>
            <td class="mono">${r.id}</td>
            <td class="mono">${r.period}</td>
            <td>${r.facility}</td>
            <td>${EMISSION_FACTORS[r.utility_type]?.label || r.utility_type}</td>
            <td class="num mono">${fmt(r.quantity, 1)}</td>
            <td class="mono">${r.unit}</td>
            <td class="num">${fmtUsd(r.cost_usd)}</td>
            <td><span class="pill ${r.data_status === 'Verified' ? '' : 'pill-blue'}">${r.data_status || 'Verified'}</span></td>
            <td class="mono" style="color:#64748b;">${r.source_file}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;
}

function renderGHGView(ctx) {
  const { ghg } = ctx;

  document.getElementById('ghg-kpis').innerHTML = `
    <div class="kpi-card">
      <div class="kpi-label">Scope 1 (Direct)</div>
      <div class="kpi-value">${fmt(ghg.scope1, 1)} <span style="font-size:13px;color:#64748b;">tCO₂e</span></div>
      <div class="kpi-meta">Boilers, fleet fuels &amp; fugitive refrigerants</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Scope 2 (Location-Based)</div>
      <div class="kpi-value">${fmt(ghg.scope2Location, 1)} <span style="font-size:13px;color:#64748b;">tCO₂e</span></div>
      <div class="kpi-meta">eGRID ${ghg.egridInfo.code} (${ghg.egridInfo.kgCO2ePerKWh} kg/kWh)</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Scope 2 (Market-Based)</div>
      <div class="kpi-value">${fmt(ghg.scope2Market, 1)} <span style="font-size:13px;color:#64748b;">tCO₂e</span></div>
      <div class="kpi-meta">${ghg.recPct}% Renewable Electricity / RECs applied</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Scope 3 (Water &amp; Waste)</div>
      <div class="kpi-value">${fmt(ghg.scope3, 1)} <span style="font-size:13px;color:#64748b;">tCO₂e</span></div>
      <div class="kpi-meta">Waste diversion rate: ${fmt(ghg.wasteDiversionPct, 1)}%</div>
    </div>
  `;

  // Facility x Scope Stacked Bar
  renderChart('chart-facility-scope', {
    type: 'bar',
    data: {
      labels: ghg.facilities.map(f => f.facility),
      datasets: [
        { label: 'Scope 1', data: ghg.facilities.map(f => Number(f.scope1.toFixed(1))), backgroundColor: '#0F1D36' },
        { label: 'Scope 2', data: ghg.facilities.map(f => Number(f.scope2.toFixed(1))), backgroundColor: '#2563EB' },
        { label: 'Scope 3', data: ghg.facilities.map(f => Number(f.scope3.toFixed(1))), backgroundColor: '#10B981' }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: { x: { stacked: true }, y: { stacked: true, title: { display: true, text: 'tCO₂e' } } }
    }
  });

  // Location vs Market Dual Reporting Chart
  renderChart('chart-dual-reporting', {
    type: 'bar',
    data: {
      labels: ['Location-Based Total', 'Market-Based Total'],
      datasets: [
        { label: 'Scope 1', data: [Number(ghg.scope1.toFixed(1)), Number(ghg.scope1.toFixed(1))], backgroundColor: '#0F1D36' },
        { label: 'Scope 2', data: [Number(ghg.scope2Location.toFixed(1)), Number(ghg.scope2Market.toFixed(1))], backgroundColor: '#2563EB' },
        { label: 'Scope 3', data: [Number(ghg.scope3.toFixed(1)), Number(ghg.scope3.toFixed(1))], backgroundColor: '#10B981' }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: { x: { stacked: true }, y: { stacked: true, title: { display: true, text: 'tCO₂e' } } }
    }
  });

  // Detailed Factor Ledger
  document.getElementById('ghg-detail-table').innerHTML = `
    <table>
      <thead>
        <tr>
          <th>Scope</th>
          <th>Stream</th>
          <th class="num">Canonical Qty</th>
          <th>Unit</th>
          <th class="num">Factor (kg CO₂e/unit)</th>
          <th class="num">Location tCO₂e</th>
          <th class="num">Market tCO₂e</th>
          <th>EPA / IPCC Reference</th>
        </tr>
      </thead>
      <tbody>
        ${ghg.detailLines.map(l => `
          <tr>
            <td><span class="pill">${l.scope}</span></td>
            <td><strong>${l.label}</strong></td>
            <td class="num mono">${fmt(l.quantity, 1)}</td>
            <td class="mono">${l.unit}</td>
            <td class="num mono">${l.factor}</td>
            <td class="num"><strong>${fmt(l.tco2eLocation, 1)}</strong></td>
            <td class="num">${fmt(l.tco2eMarket, 1)}</td>
            <td style="color:#64748b;">${l.factorSource}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;
}

function renderEngineering(ctx) {
  const { regression, intervalStats, ecm } = ctx;

  document.getElementById('eng-kpis').innerHTML = `
    <div class="kpi-card">
      <div class="kpi-label">15-Min Peak Demand</div>
      <div class="kpi-value">${fmtInt(intervalStats.peakKw)} <span style="font-size:14px;color:#64748b;">kW</span></div>
      <div class="kpi-meta">Est. demand charges: ${fmtUsd(intervalStats.estAnnualDemandCost)}/yr</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Load Factor &amp; Baseload</div>
      <div class="kpi-value">${fmt(intervalStats.loadFactorPct, 1)}%</div>
      <div class="kpi-meta">Off-hours baseload: ${fmtInt(intervalStats.baseloadKw)} kW (${fmt(intervalStats.baseloadPct, 0)}% of peak)</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">ECM Portfolio 10-Yr NPV</div>
      <div class="kpi-value">${fmtUsd(ecm.totals.totalNpv10yr)}</div>
      <div class="kpi-meta">CapEx ${fmtUsd(ecm.totals.totalCapex)} • ${fmt(ecm.totals.portfolioPayback, 2)} yr payback</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Identified Carbon Abatement</div>
      <div class="kpi-value">${fmt(ecm.totals.totalAnnualCarbonTco2e, 1)} <span style="font-size:13px;color:#64748b;">tCO₂e/yr</span></div>
      <div class="kpi-meta">Across ${ecm.projects.length} engineering projects</div>
    </div>
  `;

  // Regression Scatter + Trendline
  if (regression.valid) {
    document.getElementById('regression-r2-pill').textContent = `R² = ${regression.r2.toFixed(3)}`;
    document.getElementById('regression-equation').innerHTML =
      `<strong>Baseline Model (FY 2025 EnB):</strong> kWh = ${fmtInt(regression.intercept)} (baseload) + ${fmt(regression.slope, 1)} × Production (${regression.prodUnit})`;
    document.getElementById('cusum-insight').innerHTML = regression.driftDetected
      ? `<strong>Drift Alert:</strong> Cumulative variance reached <strong>+${fmtInt(regression.finalCusum)} kWh</strong> above expected baseline — inspect compressed air &amp; chilled water baseload.`
      : `<strong>Performance On Track:</strong> Cumulative variance is <strong>${regression.finalCusum >= 0 ? '+' : ''}${fmtInt(regression.finalCusum)} kWh</strong> vs. regression baseline.`;

    const minX = Math.min(...regression.points.map(p => p.x));
    const maxX = Math.max(...regression.points.map(p => p.x));
    renderChart('chart-regression', {
      type: 'scatter',
      data: {
        datasets: [
          {
            label: 'Monthly Actual (kWh)',
            data: regression.points.map(p => ({ x: p.x, y: p.actual })),
            backgroundColor: '#2563EB',
            pointRadius: 5
          },
          {
            type: 'line',
            label: 'OLS Baseline Trendline',
            data: [
              { x: minX, y: Math.round(regression.intercept + regression.slope * minX) },
              { x: maxX, y: Math.round(regression.intercept + regression.slope * maxX) }
            ],
            borderColor: '#10B981',
            borderWidth: 2,
            pointRadius: 0,
            fill: false
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          x: { title: { display: true, text: `Monthly Production (${regression.prodUnit})` } },
          y: { title: { display: true, text: 'Electricity (kWh)' } }
        }
      }
    });

    // CUSUM Chart
    renderChart('chart-cusum', {
      type: 'line',
      data: {
        labels: regression.cusum.map(c => c.period),
        datasets: [{
          label: 'CUSUM (Actual − Baseline kWh)',
          data: regression.cusum.map(c => c.value),
          borderColor: regression.driftDetected ? '#DC2626' : '#059669',
          backgroundColor: regression.driftDetected ? 'rgba(220,38,38,0.08)' : 'rgba(5,150,105,0.08)',
          fill: true,
          tension: 0.25,
          pointRadius: 3
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          y: { title: { display: true, text: 'Cumulative kWh Variance' } }
        }
      }
    });
  }

  // 15-Minute Interval Demand Chart (downsample every 2nd point for crisp display = 336 pts)
  document.getElementById('interval-badges').innerHTML = `
    <span class="pill pill-red">Peak: ${fmtInt(intervalStats.peakKw)} kW</span>
    <span class="pill pill-amber">Off-Hours Baseload: ${fmtInt(intervalStats.baseloadKw)} kW</span>
    <span class="pill pill-blue">Load Factor: ${fmt(intervalStats.loadFactorPct, 1)}%</span>
  `;
  const sampled = state.dataset.intervalData.filter((_, idx) => idx % 2 === 0);
  renderChart('chart-interval', {
    type: 'line',
    data: {
      labels: sampled.map(p => p.label),
      datasets: [
        {
          label: '15-Min Demand (kW)',
          data: sampled.map(p => p.kw),
          borderColor: '#0F1D36',
          backgroundColor: 'rgba(37, 99, 235, 0.12)',
          borderWidth: 1.6,
          pointRadius: 0,
          fill: true
        },
        {
          label: 'Off-Hours Baseload Avg',
          data: sampled.map(() => intervalStats.baseloadKw),
          borderColor: '#D97706',
          borderDash: [6, 4],
          borderWidth: 1.5,
          pointRadius: 0,
          fill: false
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        x: { ticks: { maxTicksLimit: 14 } },
        y: { title: { display: true, text: 'Demand (kW)' } }
      }
    }
  });

  // ECM Projects Table
  document.getElementById('ecm-projects-table').innerHTML = `
    <table>
      <thead>
        <tr>
          <th>ID</th>
          <th>Engineering Conservation Measure (ECM)</th>
          <th>Facility / System</th>
          <th class="num">CapEx</th>
          <th class="num">Annual Savings</th>
          <th class="num">Payback</th>
          <th class="num">10-Yr NPV</th>
          <th class="num">Carbon (tCO₂e/yr)</th>
          <th class="num">Abatement</th>
        </tr>
      </thead>
      <tbody>
        ${ecm.projects.map(p => `
          <tr>
            <td class="mono">${p.id}</td>
            <td><strong>${p.title}</strong><div class="card-sub">${p.notes}</div></td>
            <td>${p.facility}<div class="card-sub">${p.system}</div></td>
            <td class="num">${fmtUsd(p.capex)}</td>
            <td class="num"><strong style="color:#059669;">${fmtUsd(p.annualSavingsUsd)}/yr</strong></td>
            <td class="num">${Number.isFinite(p.paybackYears) ? fmt(p.paybackYears, 2) + ' yr' : '—'}</td>
            <td class="num">${fmtUsd(p.npv10yr)}</td>
            <td class="num">${fmt(p.annualCarbonTco2e, 1)}</td>
            <td class="num mono">${fmtUsd(p.abatementCost)}/t</td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;
}

function renderPowerQuery(ctx) {
  const { pqSuite } = ctx;
  const active = pqSuite.find(q => q.id === state.activePqId) || pqSuite[0];
  state.activePqId = active.id;

  document.getElementById('pq-query-list').innerHTML = pqSuite.map(q => `
    <button class="pq-item ${q.id === active.id ? 'active' : ''}" data-pq-id="${q.id}">
      <div class="pq-item-title">${q.shortTitle}</div>
      <div class="pq-item-sub">${q.filename}</div>
    </button>
  `).join('');

  document.getElementById('pq-active-title').textContent = active.filename;
  document.getElementById('pq-active-desc').textContent = active.description;
  document.getElementById('pq-code-viewer').textContent = active.code;

  document.getElementById('pq-steps-table').innerHTML = `
    <table>
      <thead>
        <tr>
          <th>M Step Name</th>
          <th>Power Query Function</th>
          <th>What It Does (Engineering Purpose)</th>
          <th>Equivalent Excel Ribbon Action</th>
        </tr>
      </thead>
      <tbody>
        ${active.steps.map(s => `
          <tr>
            <td class="mono"><strong>${s.step}</strong></td>
            <td class="mono" style="color:#2563EB;">${s.fn}</td>
            <td>${s.meaning}</td>
            <td style="color:#64748b;">${s.excelUI}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;
}

function renderReports(ctx) {
  document.getElementById('report-preview-container').innerHTML =
    renderFrameworkReport(state.activeFramework, ctx);

  document.getElementById('audit-count-pill').textContent = `${state.auditLog.length} events`;
  document.getElementById('audit-trail-table').innerHTML = `
    <table>
      <thead>
        <tr>
          <th>Event ID</th>
          <th>Timestamp (UTC)</th>
          <th>Category</th>
          <th>Action</th>
          <th>Details</th>
          <th>Actor</th>
        </tr>
      </thead>
      <tbody>
        ${[...state.auditLog].reverse().map(a => `
          <tr>
            <td class="mono">${a.id}</td>
            <td class="mono" style="color:#64748b;">${a.timestamp.replace('T', ' ').slice(0, 19)}</td>
            <td><span class="pill">${a.category}</span></td>
            <td><strong>${a.action}</strong></td>
            <td>${a.details}</td>
            <td>${a.actor}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;
}

function wireEvents() {
  // Populate eGRID selector
  const egridSel = document.getElementById('egrid-select');
  egridSel.innerHTML = Object.values(EGRID_SUBREGIONS)
    .map(e => `<option value="${e.code}">${e.code} — ${e.name} (${e.kgCO2ePerKWh} kg/kWh)</option>`)
    .join('');

  // Sidebar navigation & 4-step stepper / goto buttons
  document.querySelectorAll('.nav-item').forEach(btn => {
    btn.addEventListener('click', () => navigateTo(btn.dataset.view));
  });
  document.addEventListener('click', e => {
    const gotoEl = e.target.closest('[data-goto]');
    if (gotoEl) navigateTo(gotoEl.dataset.goto);
  });

  // Topbar filters
  document.getElementById('dataset-select').addEventListener('change', e => {
    state.columnMapping = null;
    state.chatHistory = [];
    loadDataset(e.target.value);
    showToast(`Switched dataset to ${state.dataset.orgName}`);
  });

  document.getElementById('facility-filter').addEventListener('change', e => {
    state.facilityFilter = e.target.value;
    renderAll();
  });

  document.getElementById('year-filter').addEventListener('change', e => {
    state.yearFilter = e.target.value;
    renderAll();
  });

  // GHG Calculator controls
  document.getElementById('ghg-method-select').addEventListener('change', e => {
    state.ghgMethod = e.target.value;
    renderAll();
  });

  egridSel.addEventListener('change', e => {
    state.egridOverride = e.target.value;
    state.auditLog.push(createAuditEntry('eGRID Subregion Updated', 'Methodology', `Updated electricity grid factor to EPA eGRID ${e.target.value}.`));
    renderAll();
  });

  document.getElementById('rec-pct-slider').addEventListener('input', e => {
    state.recPct = Number(e.target.value);
    document.getElementById('rec-pct-label').textContent = `${state.recPct}%`;
    if (state.recPct > 0) {
      state.ghgMethod = 'market';
      document.getElementById('ghg-method-select').value = 'market';
    }
    renderAll();
  });

  // File Upload, Column Mapper & Drag-and-Drop
  const dropzone = document.getElementById('file-dropzone');
  const fileInput = document.getElementById('file-input');
  const mapperCard = document.getElementById('column-mapper-card');

  document.getElementById('btn-browse-files').addEventListener('click', e => {
    e.stopPropagation();
    fileInput.value = '';
    fileInput.click();
  });
  document.getElementById('btn-hero-upload').addEventListener('click', () => {
    fileInput.value = '';
    fileInput.click();
  });
  dropzone.addEventListener('click', e => {
    if (e.target.closest('button')) return;
    fileInput.value = '';
    fileInput.click();
  });

  const MAPPER_FIELDS = [
    { key: 'period', label: 'Billing Period / Date' },
    { key: 'facility', label: 'Facility / Site Name' },
    { key: 'utility_type', label: 'Utility / Fuel Stream' },
    { key: 'quantity', label: 'Usage / Quantity' },
    { key: 'unit', label: 'Unit (kWh, therms, gal...)' },
    { key: 'cost_usd', label: 'Cost (USD)' },
    { key: 'peak_kw', label: 'Peak Demand (kW, optional)' },
    { key: 'egrid_subregion', label: 'eGRID Region (optional)' }
  ];

    const openColumnMapper = inspected => {
    state.pendingUpload = inspected;
    document.getElementById('mapper-filename').textContent = `${inspected.fileName} (${inspected.allRawRows.length} rows, ${inspected.fileSizeKb || 1} KB)`;
    document.getElementById('upload-org-name').value = inspected.fileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');

    // Multi-sheet Excel selector
    const sheetWrap = document.getElementById('mapper-sheet-wrap');
    const sheetSel = document.getElementById('mapper-sheet-select');
    if (sheetWrap && sheetSel && inspected.sheetNames && inspected.sheetNames.length > 1) {
      sheetSel.innerHTML = inspected.sheetNames.map(s => `<option value="${escapeHtml(s)}" ${s === inspected.sheetName ? 'selected' : ''}>${escapeHtml(s)}</option>`).join('');
      sheetWrap.classList.remove('hidden');
    } else if (sheetWrap) {
      sheetWrap.classList.add('hidden');
    }

    // Pre-clean diagnostic summary
    const diagEl = document.getElementById('mapper-diagnostic');
    if (diagEl && inspected.diagnostic) {
      const d = inspected.diagnostic;
      diagEl.innerHTML = `<strong>Pre-Clean Inspection:</strong> ${d.rowCount.toLocaleString()} rows × ${d.colCount} columns • Layout: <strong>${escapeHtml(d.detectedLayout)}</strong> • Auto-matched ${d.matchedCols} key columns • ${d.blankCells} blank/N/A cells detected (nothing modified yet).`;
    }

    const optHtml = '<option value="">— Not in file (use default) —</option>' +
      inspected.headers.map(h => `<option value="${escapeHtml(h)}">${escapeHtml(h)}</option>`).join('');

    document.getElementById('mapper-fields-grid').innerHTML = MAPPER_FIELDS.map(f => `
      <label>
        <span>${f.label}</span>
        <select data-map-field="${f.key}">${optHtml}</select>
      </label>
    `).join('');

    MAPPER_FIELDS.forEach(f => {
      const sel = document.querySelector(`[data-map-field="${f.key}"]`);
      if (sel && inspected.suggestedMapping[f.key]) sel.value = inspected.suggestedMapping[f.key];
    });

    // Raw preview table
    const cols = inspected.headers.slice(0, 8);
    document.getElementById('mapper-preview-table').innerHTML = `
      <table>
        <thead><tr>${cols.map(c => `<th>${escapeHtml(c)}</th>`).join('')}</tr></thead>
        <tbody>
          ${inspected.sampleRows.map(r => `<tr>${cols.map(c => `<td class="mono">${escapeHtml(r[c])}</td>`).join('')}</tr>`).join('')}
        </tbody>
      </table>
    `;

    mapperCard.classList.remove('hidden');
    mapperCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleFiles = async fileList => {
    const firstFile = fileList[0];
    if (!firstFile) return;
    showToast(`Reading ${firstFile.name} (${Math.max(1, Math.round(firstFile.size / 1024)).toLocaleString()} KB)...`);
    await new Promise(r => setTimeout(r, 20));
    try {
      const inspected = await inspectUploadedFile(firstFile);
      if (!inspected.allRawRows.length) {
        showToast(`No data rows found in ${firstFile.name}.`);
        return;
      }
      openColumnMapper(inspected);
      showToast(`Loaded ${firstFile.name} (${inspected.allRawRows.length.toLocaleString()} rows) — review mapping and click Analyze.`);
    } catch (err) {
      showToast(`Could not parse ${firstFile.name}: ${err.message}`);
    }
  };

  document.getElementById('btn-cancel-mapping').addEventListener('click', () => {
    state.pendingUpload = null;
    mapperCard.classList.add('hidden');
  });

  document.getElementById('btn-apply-mapping').addEventListener('click', () => {
    if (!state.pendingUpload) return;
    const mapping = {};
    MAPPER_FIELDS.forEach(f => {
      const sel = document.querySelector(`[data-map-field="${f.key}"]`);
      mapping[f.key] = sel ? sel.value : '';
    });

    const mode = document.getElementById('upload-mode-select').value;
    const customOrg = document.getElementById('upload-org-name').value.trim() || state.pendingUpload.fileName;
    const parsedRows = applyColumnMapping(
      state.pendingUpload.allRawRows,
      mapping,
      state.pendingUpload.fileName,
      'electricity',
      'kWh',
      state.egridOverride
    );

    if (!parsedRows.length) {
      showToast('No usable rows parsed — check your column mapping or file format.');
      return;
    }

    if (mode === 'replace') {
      const uploadedFacilities = [...new Set(parsedRows.map(r => String(r.facility || '').trim()).filter(Boolean))];
      const uploadedYears = [...new Set(parsedRows.map(r => String(r.period || '').slice(0, 4)).filter(y => /^\d{4}$/.test(y)))].sort();
      const firstEgrid = parsedRows.find(r => r.egrid_subregion)?.egrid_subregion || state.egridOverride;
      state.datasetKey = 'custom_upload';
      state.egridOverride = firstEgrid;
      state.dataset = {
        ...state.dataset,
        id: 'custom_upload',
        orgName: customOrg,
        industry: 'Client Uploaded Utility & Sustainability Dataset',
        reportingBoundary: `Uploaded Scope (${uploadedFacilities.length} Facility/Site${uploadedFacilities.length === 1 ? '' : 's'})`,
        facilities: uploadedFacilities,
        production: [],
        intervalData: []
      };
      state.rawRows = parsedRows;
      state.projects = [];
      state.columnMapping = mapping;
      state.facilityFilter = 'ALL';
      state.yearFilter = 'ALL';

      refreshWorkspaceDropdown('custom_upload');

      const yrSel = document.getElementById('year-filter');
      yrSel.innerHTML = `<option value="ALL" selected>All Years (${uploadedYears.join('–') || 'Uploaded'})</option>` +
        uploadedYears.map(y => `<option value="${y}">${y}</option>`).join('');
      yrSel.value = 'ALL';

      document.getElementById('org-pill').textContent = customOrg;
      if (egridSel.querySelector(`option[value="${firstEgrid}"]`)) egridSel.value = firstEgrid;

      const facSel = document.getElementById('facility-filter');
      facSel.innerHTML = `<option value="ALL">All Facilities (${uploadedFacilities.length})</option>` +
        uploadedFacilities.map(f => `<option value="${escapeHtml(f)}">${escapeHtml(f)}</option>`).join('');
      facSel.value = 'ALL';

      const modalFac = document.getElementById('modal-facility-select');
      modalFac.innerHTML = uploadedFacilities.map(f => `<option value="${escapeHtml(f)}">${escapeHtml(f)}</option>`).join('');

      state.auditLog = [
        createAuditEntry('Client File Uploaded (Replace Mode)', 'Ingestion', `Loaded ${parsedRows.length} rows from "${state.pendingUpload.fileName}" with custom column mapping.`)
      ];
      state.chatHistory = [];
    } else {
      state.rawRows.push(...parsedRows);
      state.columnMapping = mapping;
      state.auditLog.push(createAuditEntry('Client File Appended', 'Ingestion', `Appended ${parsedRows.length} rows from "${state.pendingUpload.fileName}".`));
    }

    state.issues = detectDataQualityIssues(state.rawRows, state.dataset.facilities);
    state.pendingUpload = null;
    mapperCard.classList.add('hidden');
    fileInput.value = '';
    showToast(`Analyzed ${parsedRows.length} uploaded records — ${state.issues.length} anomalies flagged in Reconciliation Queue.`);
    renderAll();
  });

  const sheetSel = document.getElementById('mapper-sheet-select');
  if (sheetSel) {
    sheetSel.addEventListener('change', async e => {
      if (!state.pendingUpload?.file) return;
      try {
        const reInspected = await inspectUploadedFile(state.pendingUpload.file, e.target.value);
        openColumnMapper(reInspected);
      } catch (err) {
        showToast(`Could not switch sheet: ${err.message}`);
      }
    });
  }

  // AI Analyst Controls
  const providerSel = document.getElementById('ai-provider-select');
  const keyWrap = document.getElementById('ai-key-wrap');
  const keyInput = document.getElementById('ai-api-key');

  const syncAiControls = () => {
    providerSel.value = state.aiProvider;
    keyInput.value = state.aiApiKey;
    keyWrap.classList.toggle('hidden', state.aiProvider === 'builtin');
  };
  syncAiControls();

  providerSel.addEventListener('change', e => {
    state.aiProvider = e.target.value;
    localStorage.setItem('gm_ai_provider', state.aiProvider);
    syncAiControls();
    renderAIView(computeContext());
  });

  keyInput.addEventListener('input', e => {
    state.aiApiKey = e.target.value;
    localStorage.setItem('gm_ai_key', state.aiApiKey);
    renderAIView(computeContext());
  });

  const submitAiPrompt = async promptText => {
    const clean = String(promptText || '').trim();
    if (!clean) return;
    state.chatHistory.push({ role: 'user', text: clean });
    renderAIView(computeContext());

    const sendBtn = document.getElementById('ai-send-btn');
    sendBtn.disabled = true;
    sendBtn.textContent = 'Analyzing...';
    try {
      const res = await askAIAnalyst(clean, computeContext(), {
        provider: state.aiProvider,
        apiKey: state.aiApiKey
      });
      state.chatHistory.push({ role: 'assistant', meta: res.mode, text: res.text });
    } catch (err) {
      state.chatHistory.push({ role: 'assistant', meta: 'Error', text: `API call failed: ${err.message}. Falling back or check your API key.` });
    } finally {
      sendBtn.disabled = false;
      sendBtn.textContent = 'Ask AI';
      renderAIView(computeContext());
    }
  };

  document.getElementById('ai-chat-form').addEventListener('submit', e => {
    e.preventDefault();
    const inp = document.getElementById('ai-chat-input');
    const txt = inp.value;
    inp.value = '';
    submitAiPrompt(txt);
  });

  document.getElementById('ai-prompt-chips').addEventListener('click', e => {
    const btn = e.target.closest('.chip-btn');
    if (btn) submitAiPrompt(btn.dataset.prompt);
  });

  fileInput.addEventListener('change', e => {
    if (e.target.files?.length) handleFiles(e.target.files);
    fileInput.value = '';
  });

  dropzone.addEventListener('dragover', e => { e.preventDefault(); dropzone.classList.add('drag-over'); });
  dropzone.addEventListener('dragleave', () => dropzone.classList.remove('drag-over'));
  dropzone.addEventListener('drop', e => {
    e.preventDefault();
    dropzone.classList.remove('drag-over');
    if (e.dataTransfer.files?.length) handleFiles(e.dataTransfer.files);
  });

  document.getElementById('btn-download-sample-csv')?.addEventListener('click', () => {
    const csv = generateSampleMessyCSV(state.dataset);
    downloadTextFile(`Sample_Messy_Utility_Bills_${state.datasetKey}.csv`, csv, 'text/csv;charset=utf-8');
    showToast('Downloaded sample messy utility CSV.');
  });

  // Save Workspace locally in browser
  document.getElementById('btn-save-workspace')?.addEventListener('click', () => {
    if (!state.rawRows.length) {
      showToast('Upload data first before saving a workspace.');
      return;
    }
    const saved = getSavedWorkspaces();
    const id = `ws_${Date.now()}`;
    const orgName = state.dataset?.orgName || 'Client Workspace';
    saved[id] = {
      orgName,
      savedAt: new Date().toISOString(),
      dataset: state.dataset,
      rawRows: state.rawRows,
      issues: state.issues,
      projects: state.projects,
      columnMapping: state.columnMapping,
      egridOverride: state.egridOverride
    };
    try {
      localStorage.setItem(SAVED_WS_KEY, JSON.stringify(saved));
      state.datasetKey = `saved:${id}`;
      refreshWorkspaceDropdown(`saved:${id}`);
      showToast(`Saved "${orgName}" to this browser's workspaces.`);
    } catch (err) {
      showToast(`Could not save workspace (dataset may exceed browser storage): ${err.message}`);
    }
  });

  // Pivot Table Controls & Exports
  ['pivot-row-field', 'pivot-col-field', 'pivot-val-field', 'pivot-agg-field'].forEach(id => {
    document.getElementById(id)?.addEventListener('change', () => renderPivotView(computeContext()));
  });

  document.getElementById('btn-export-pivot-csv')?.addEventListener('click', () => {
    const p = buildPivotData(computeContext());
    if (!p.rowCount) { showToast('Upload data first to export a pivot table.'); return; }
    const hdr = [p.rowField, ...p.colKeys, ...(p.colField !== 'none' ? ['Row_Total'] : [])];
    const lines = [hdr.join(',')];
    p.matrix.forEach(r => {
      const vals = [JSON.stringify(r.rowKey), ...p.colKeys.map(ck => Number(r.cells[ck].toFixed(4))), ...(p.colField !== 'none' ? [Number(r.rowTotal.toFixed(4))] : [])];
      lines.push(vals.join(','));
    });
    downloadTextFile(`GridMetric_Pivot_${p.rowField}_by_${p.colField}.csv`, lines.join('\n'), 'text/csv;charset=utf-8');
    showToast('Downloaded Pivot Table (.csv).');
  });

  document.getElementById('btn-export-pivot-xlsx')?.addEventListener('click', () => {
    const p = buildPivotData(computeContext());
    if (!p.rowCount) { showToast('Upload data first to export a pivot table.'); return; }
    const aoa = [
      [p.rowField.toUpperCase(), ...p.colKeys, ...(p.colField !== 'none' ? ['Row Total'] : [])],
      ...p.matrix.map(r => [r.rowKey, ...p.colKeys.map(ck => Number(r.cells[ck].toFixed(4))), ...(p.colField !== 'none' ? [Number(r.rowTotal.toFixed(4))] : [])]),
      ['Grand Total', ...p.colKeys.map(ck => Number(p.colTotals[ck].toFixed(4))), ...(p.colField !== 'none' ? [Number(p.grandTotal.toFixed(4))] : [])]
    ];
    const wb = window.XLSX.utils.book_new();
    window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.aoa_to_sheet(aoa), 'Pivot_Summary');
    window.XLSX.writeFile(wb, `GridMetric_Pivot_${p.rowField}_by_${p.colField}.xlsx`);
    showToast('Downloaded Pivot Table (.xlsx).');
  });

  document.getElementById('btn-copy-pivot-m')?.addEventListener('click', async () => {
    const code = document.getElementById('pivot-m-code')?.textContent || '';
    try { await navigator.clipboard.writeText(code); showToast('Copied Pivot Power Query (M) formula.'); } catch { showToast('Select the code block to copy.'); }
  });

  // Reconciliation Actions (Event Delegation)
  document.getElementById('reconcile-issues-table').addEventListener('click', e => {
    const fixId = e.target.dataset.fixIssue;
    const dismissId = e.target.dataset.dismissIssue;
    const undoId = e.target.dataset.undoIssue;

    if (fixId) {
      const issue = state.issues.find(i => i.id === fixId);
      if (issue) {
        issue.resolved = true;
        issue.resolutionMode = 'apply';
        issue.resolutionNote = issue.proposedFix;
        state.auditLog.push(createAuditEntry(`Resolved ${issue.id}`, 'Reconciliation', `${issue.type} (${issue.period}, ${issue.facility}): ${issue.proposedFix}`));
        showToast(`Applied fix for ${issue.id}`);
        renderAll();
      }
    } else if (dismissId) {
      const issue = state.issues.find(i => i.id === dismissId);
      if (issue) {
        issue.resolved = true;
        issue.resolutionMode = 'dismiss';
        issue.resolutionNote = 'Retained raw value per engineering judgment';
        state.auditLog.push(createAuditEntry(`Dismissed ${issue.id}`, 'Reconciliation', `Retained raw record for ${issue.period}, ${issue.facility}.`));
        renderAll();
      }
    } else if (undoId) {
      const issue = state.issues.find(i => i.id === undoId);
      if (issue) {
        issue.resolved = false;
        issue.resolutionMode = '';
        issue.resolutionNote = '';
        state.auditLog.push(createAuditEntry(`Reopened ${issue.id}`, 'Reconciliation', `Reverted reconciliation on ${issue.period}, ${issue.facility}.`));
        renderAll();
      }
    }
  });

  document.getElementById('btn-fix-all-issues').addEventListener('click', () => {
    let count = 0;
    state.issues.forEach(i => {
      if (!i.resolved) {
        i.resolved = true;
        i.resolutionMode = 'apply';
        i.resolutionNote = i.proposedFix;
        count++;
      }
    });
    if (count > 0) {
      state.auditLog.push(createAuditEntry('Bulk Reconciliation', 'Reconciliation', `Auto-resolved ${count} open data quality anomalies with documented rules.`));
      showToast(`Auto-resolved ${count} anomalies — data is now 100% audit-ready.`);
      renderAll();
    }
  });

  document.getElementById('btn-reset-reconcile').addEventListener('click', () => {
    loadBlankWorkspace();
    showToast('Workspace cleared — ready for fresh data upload.');
  });

  // Power Query Studio interactions
  document.getElementById('pq-query-list').addEventListener('click', e => {
    const item = e.target.closest('.pq-item');
    if (!item) return;
    state.activePqId = item.dataset.pqId;
    renderPowerQuery(computeContext());
  });

  document.getElementById('btn-copy-pq').addEventListener('click', async () => {
    const code = document.getElementById('pq-code-viewer').textContent;
    try {
      await navigator.clipboard.writeText(code);
      showToast('Copied Power Query M code to clipboard.');
    } catch {
      showToast('Select the code block to copy.');
    }
  });

  document.getElementById('btn-download-pq').addEventListener('click', () => {
    const ctx = computeContext();
    const active = ctx.pqSuite.find(q => q.id === state.activePqId) || ctx.pqSuite[0];
    downloadTextFile(active.filename, active.code);
    showToast(`Downloaded ${active.filename}`);
  });

  document.getElementById('btn-download-all-pq').addEventListener('click', () => {
    const ctx = computeContext();
    const bundle = ctx.pqSuite.map(q =>
      `/* =========================================================================\n   FILE: ${q.filename}\n   ${q.description}\n   ========================================================================= */\n\n${q.code}`
    ).join('\n\n\n');
    downloadTextFile(`GridMetric_All_5_PowerQueries_${state.datasetKey}.pq`, bundle);
    showToast('Downloaded complete 5-query Power Query M bundle (.pq).');
  });

  // Report Framework Tabs & Exporters
  document.getElementById('framework-tabs').addEventListener('click', e => {
    const btn = e.target.closest('.tab-btn');
    if (!btn) return;
    state.activeFramework = btn.dataset.framework;
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b === btn));
    renderReports(computeContext());
  });

  const runExcelExport = () => {
    const ctx = computeContext();
    exportExcelWorkbook(ctx);
    state.auditLog.push(createAuditEntry('Excel & Power BI Workbook Exported', 'Deliverable', 'Generated 10-sheet editable .xlsx workbook with live formulas, Impact/Targets, Power BI fact table, and Power Query M scripts.'));
    showToast('Exported 10-sheet editable Excel & Power BI workbook (.xlsx).');
    renderReports(computeContext());
  };

  document.getElementById('quick-export-xlsx').addEventListener('click', runExcelExport);
  document.getElementById('btn-export-xlsx-reports').addEventListener('click', runExcelExport);
  document.getElementById('btn-hero-export-xlsx')?.addEventListener('click', runExcelExport);
  document.getElementById('btn-export-word-reports').addEventListener('click', () => {
    const ctx = computeContext();
    exportWordDocument(ctx, state.activeFramework);
    state.auditLog.push(createAuditEntry('Editable Word Report Exported', 'Deliverable', `Generated editable Word (.doc) sustainability report (${state.activeFramework}).`));
    showToast('Downloaded editable Word sustainability report (.doc).');
    renderReports(computeContext());
  });

  document.getElementById('btn-print-pdf').addEventListener('click', () => {
    window.print();
  });

  document.getElementById('btn-export-audit-json').addEventListener('click', () => {
    const ctx = computeContext();
    const payload = {
      exportedAt: new Date().toISOString(),
      organization: ctx.dataset.orgName,
      factorLibrary: FACTOR_METADATA,
      dataQuality: ctx.dq,
      ghgSummary: {
        scope1_tco2e: Number(ctx.ghg.scope1.toFixed(2)),
        scope2_location_tco2e: Number(ctx.ghg.scope2Location.toFixed(2)),
        scope2_market_tco2e: Number(ctx.ghg.scope2Market.toFixed(2)),
        scope3_tco2e: Number(ctx.ghg.scope3.toFixed(2)),
        egridSubregion: ctx.ghg.egridInfo
      },
      auditTrail: ctx.auditLog
    };
    downloadTextFile(`GridMetric_Audit_Package_${state.datasetKey}.json`, JSON.stringify(payload, null, 2), 'application/json');
    showToast('Exported JSON assurance & audit package.');
  });

  // Add Project Modal
  const modal = document.getElementById('project-modal');
  const closeModal = () => modal.classList.add('hidden');
  document.getElementById('btn-open-project-modal').addEventListener('click', () => modal.classList.remove('hidden'));
  document.getElementById('btn-close-project-modal').addEventListener('click', closeModal);
  document.getElementById('btn-cancel-project-modal').addEventListener('click', closeModal);

  document.getElementById('project-form').addEventListener('submit', e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const newProj = {
      id: `ECM-${String(state.projects.length + 1).padStart(2, '0')}`,
      title: String(fd.get('title') || '').trim(),
      facility: String(fd.get('facility') || state.dataset.facilities[0]),
      system: String(fd.get('system') || 'HVAC'),
      category: Number(fd.get('annualThermsSaved')) > 0 ? 'Natural Gas' : 'Electricity',
      capex: Number(fd.get('capex') || 0),
      annualKwhSaved: Number(fd.get('annualKwhSaved') || 0),
      annualThermsSaved: Number(fd.get('annualThermsSaved') || 0),
      annualPeakKwReduced: Number(fd.get('annualPeakKwReduced') || 0),
      annualRefrigLbsSaved: 0,
      utilityRate: 0.092,
      demandRate: 18.0,
      status: 'Recommended',
      notes: String(fd.get('notes') || 'Added via engineering evaluation.')
    };
    state.projects.push(newProj);
    state.auditLog.push(createAuditEntry('ECM Project Added', 'Engineering', `Added ${newProj.id}: ${newProj.title} (CapEx ${fmtUsd(newProj.capex)}).`));
    e.target.reset();
    closeModal();
    showToast(`Added ${newProj.id} to engineering savings portfolio.`);
    renderAll();
  });
}

// Boot clean from scratch (zero pre-loaded data)
wireEvents();
loadBlankWorkspace();
