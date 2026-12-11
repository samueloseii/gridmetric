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

const MAPPER_FIELDS = [
  { key: 'period', label: 'Billing Date / Month', required: true },
  { key: 'facility', label: 'Site / Facility Name', required: false },
  { key: 'utility_type', label: 'Utility Type (Elec, Gas, Water...)', required: false },
  { key: 'quantity', label: 'Usage / Quantity', required: true },
  { key: 'unit', label: 'Unit (kWh, therms, gal...)', required: false },
  { key: 'cost_usd', label: 'Bill Cost ($)', required: false },
  { key: 'peak_kw', label: 'Peak Demand (kW)', required: false },
  { key: 'egrid_subregion', label: 'Grid Region (eGRID)', required: false }
];

const datasets = getSampleDatasets();

const state = {
  step: 'upload',
  dataset: null,
  rawRows: [],
  issues: [],
  auditLog: [],
  facilityFilter: 'ALL',
  yearFilter: '2026',
  activeFramework: 'ghg_protocol',
  activePqIndex: 0,
  columnMapping: null,
  pendingUpload: null,
  aiProvider: localStorage.getItem('gm_ai_provider') || 'builtin',
  aiApiKey: localStorage.getItem('gm_ai_key') || '',
  chatHistory: [],
  charts: {}
};

function fmt(n, digits = 1) {
  if (n === null || n === undefined || Number.isNaN(n)) return '—';
  return Number(n).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

function fmtUsd(n) {
  if (n === null || n === undefined || Number.isNaN(n)) return '—';
  const v = Math.round(Number(n));
  return v < 0 ? '-$' + Math.abs(v).toLocaleString('en-US') : '$' + v.toLocaleString('en-US');
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function showToast(msg) {
  const container = document.getElementById('toast-container');
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  container.appendChild(el);
  setTimeout(() => el.remove(), 3400);
}

function getFacilityNames(ds) {
  return (ds?.facilities || []).map(f => (typeof f === 'string' ? f : f?.name)).filter(Boolean);
}

function loadSampleDataset(key, autoClean = true, goToResults = false) {
  const src = datasets[key] || datasets.manufacturing;
  state.dataset = JSON.parse(JSON.stringify(src));
  state.rawRows = state.dataset.rawRows.map(r => ({ ...r }));
  state.columnMapping = null;
  state.facilityFilter = 'ALL';
  state.yearFilter = '2026';
  state.chatHistory = [];
  state.auditLog = [
    createAuditEntry('DATASET_LOADED', 'Ingestion', `Loaded ${state.dataset.orgName} (${state.rawRows.length} rows)`)
  ];
  state.issues = detectDataQualityIssues(state.rawRows, getFacilityNames(state.dataset));

  if (autoClean) {
    state.issues.forEach(i => { i.resolved = true; i.resolutionNote = 'Auto-cleaned on load'; });
    if (state.issues.length > 0) {
      state.auditLog.unshift(createAuditEntry('AUTO_CLEAN', 'Reconciliation', `Auto-cleaned ${state.issues.length} messy rows`));
    }
  }

  populateFilterDropdowns();
  renderAll();
  if (goToResults) {
    setStep('results');
    showToast(`Loaded ${state.dataset.orgName} and auto-cleaned ${state.issues.length} issues`);
  }
}

function populateFilterDropdowns() {
  const facSel = document.getElementById('filter-facility');
  const facNames = Array.from(new Set(getFacilityNames(state.dataset)));
  facSel.innerHTML = `<option value="ALL">All Sites (${facNames.length})</option>` +
    facNames.map(n => `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join('');
  facSel.value = state.facilityFilter;

  const yearSel = document.getElementById('filter-year');
  const years = Array.from(new Set(
    state.rawRows
      .map(r => String(r.period || '').slice(0, 4))
      .filter(y => /^\d{4}$/.test(y))
  )).sort((a, b) => b.localeCompare(a));

  yearSel.innerHTML = `<option value="ALL">All Years</option>` +
    years.map(y => `<option value="${y}">${y}</option>`).join('');
  if (state.yearFilter !== 'ALL' && !years.includes(state.yearFilter)) {
    state.yearFilter = 'ALL';
  }
  yearSel.value = state.yearFilter;
}

function computeContext() {
  const reconciledRows = buildReconciledRows(state.rawRows, state.issues);
  const dq = computeDataQualityScore(state.rawRows.length, state.issues);
  const ghg = calculateGHGInventory(reconciledRows, state.dataset.productionRows || [], {
    facilityFilter: state.facilityFilter,
    yearFilter: state.yearFilter,
    scope2Method: 'location',
    recPct: 0
  });
  const regression = calculateEnPIRegression(reconciledRows, state.dataset.productionRows || [], state.facilityFilter);
  const intervalStats = analyzeIntervalProfile(state.dataset.intervalData || []);
  const primaryEgrid = state.rawRows.find(r => r.egrid_subregion)?.egrid_subregion || 'SRVC';
  const ecm = evaluateProjects(state.dataset.projects || [], primaryEgrid);
  const pqSuite = generatePowerQuerySuite(state.dataset, { columnMapping: state.columnMapping });

  return {
    dataset: state.dataset,
    rawRows: state.rawRows,
    reconciledRows,
    issues: state.issues,
    dq,
    ghg,
    regression,
    intervalStats,
    ecm,
    pqSuite,
    auditLog: state.auditLog,
    facilityFilter: state.facilityFilter,
    yearFilter: state.yearFilter,
    columnMapping: state.columnMapping
  };
}

function setStep(stepName) {
  state.step = stepName;
  document.querySelectorAll('.step-tab').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.step === stepName);
  });
  document.querySelectorAll('.step-view').forEach(sec => {
    sec.classList.toggle('active', sec.id === `step-${stepName}`);
  });
  window.scrollTo({ top: 0, behavior: 'smooth' });
  renderAll();
}

function renderAll() {
  const ctx = computeContext();
  if (state.step === 'results') {
    renderResultsStep(ctx);
  } else if (state.step === 'reports') {
    renderReportsStep(ctx);
  }
}

function renderResultsStep(ctx) {
  const { dataset, ghg, dq, ecm, issues } = ctx;
  document.getElementById('active-dataset-name').textContent = dataset.orgName;

  // Cleanup status pill
  const pill = document.getElementById('btn-toggle-cleanup');
  const resolvedCount = issues.filter(i => i.resolved).length;
  const openCount = issues.filter(i => !i.resolved).length;
  const statusText = document.getElementById('clean-status-text');
  if (openCount > 0) {
    pill.classList.add('warn');
    statusText.textContent = `${openCount} messy row${openCount === 1 ? '' : 's'} need attention`;
  } else if (resolvedCount > 0) {
    pill.classList.remove('warn');
    statusText.textContent = `${resolvedCount} messy row${resolvedCount === 1 ? '' : 's'} auto-cleaned`;
  } else {
    pill.classList.remove('warn');
    statusText.textContent = 'Data is clean (0 issues)';
  }

  // Cleanup drawer table
  const cleanupBody = document.getElementById('cleanup-table-body');
  if (issues.length === 0) {
    cleanupBody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:#64748b;">No data quality issues detected in this file.</td></tr>';
  } else {
    cleanupBody.innerHTML = issues.map(issue => `
      <tr>
        <td><strong>${escapeHtml(issue.type.replace(/_/g, ' '))}</strong></td>
        <td>${escapeHtml(issue.facility)} • ${escapeHtml(issue.period || 'Missing')}</td>
        <td>${escapeHtml(issue.description)}</td>
        <td>${escapeHtml(issue.proposedFix || 'Review row')}</td>
        <td>
          <span class="badge ${issue.resolved ? 'badge-ok' : 'badge-warn'}">
            ${issue.resolved ? 'Cleaned' : 'Open'}
          </span>
        </td>
      </tr>
    `).join('');
  }

  // 4 Simple KPI Cards
  const kpiGrid = document.getElementById('kpi-grid');
  kpiGrid.innerHTML = `
    <div class="kpi-card">
      <div class="kpi-label">Total Carbon Footprint</div>
      <div class="kpi-value">${fmt(ghg.totalTco2e, 1)} <span style="font-size:14px;font-weight:600;color:#64748b;">tCO₂e</span></div>
      <div class="kpi-sub">Scope 1: ${fmt(ghg.scope1, 0)} • Scope 2: ${fmt(ghg.scope2, 0)} • Scope 3: ${fmt(ghg.scope3, 0)}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Total Utility Spend</div>
      <div class="kpi-value">${fmtUsd(ghg.totalCostUsd)}</div>
      <div class="kpi-sub">${ghg.facilities.length} active site${ghg.facilities.length === 1 ? '' : 's'}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Identified Annual Savings</div>
      <div class="kpi-value">${fmtUsd(ecm.totals.totalAnnualSavingsUsd)}<span style="font-size:13px;font-weight:600;color:#64748b;">/yr</span></div>
      <div class="kpi-sub">${ecm.projects.length} savings opportunities • ${fmt(ecm.totals.totalAnnualCarbonTco2e, 0)} tCO₂e/yr</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Data Health Score</div>
      <div class="kpi-value">${dq.score}%</div>
      <div class="kpi-sub">${dq.openCount === 0 ? 'Audit-ready for client export' : `${dq.openCount} open issues remaining`}</div>
    </div>
  `;

  // AI Takeaways
  const insights = generateAutomatedInsights(ctx);
  document.getElementById('ai-insights-grid').innerHTML = insights.map(ins => `
    <div class="insight-card ${ins.severity}">
      <div class="insight-tag">${escapeHtml(ins.tag)}</div>
      <div class="insight-title">${escapeHtml(ins.title)}</div>
      <div class="insight-body">${escapeHtml(ins.body)}</div>
    </div>
  `).join('');

  // AI Chat feed
  renderChatFeed(ctx);

  // Charts
  renderCharts(ctx);

  // Facility Table
  const facBody = document.getElementById('facility-table-body');
  facBody.innerHTML = ghg.facilities.map(f => `
    <tr>
      <td><strong>${escapeHtml(f.facility)}</strong></td>
      <td>${escapeHtml(f.egrid || ghg.egridInfo?.code || 'SRVC')}</td>
      <td class="num">${fmt(f.scope1, 1)}</td>
      <td class="num">${fmt(f.scope2, 1)}</td>
      <td class="num"><strong>${fmt(f.total, 1)}</strong></td>
      <td class="num">${fmtUsd(f.cost)}</td>
    </tr>
  `).join('');

  // Impact Metrics & Recommended Science-Based Targets
  const impact = computeImpactAndTargets(ctx);
  const impGrid = document.getElementById('impact-metrics-grid');
  if (impGrid) {
    impGrid.innerHTML = `
      <div class="insight-card">
        <div class="insight-tag">Emissions Mix</div>
        <div class="insight-title">S1 ${fmt(impact.scope1Pct, 1)}% • S2 ${fmt(impact.scope2Pct, 1)}% • S3 ${fmt(impact.scope3Pct, 1)}%</div>
        <div class="insight-body">Share of total carbon footprint across GHG Protocol scopes.</div>
      </div>
      <div class="insight-card">
        <div class="insight-tag">EPA Equivalency</div>
        <div class="insight-title">${impact.vehiclesYr.toLocaleString()} Cars / Yr</div>
        <div class="insight-body">Equivalent gasoline passenger vehicles driven for 1 year (4.6 tCO₂e/yr).</div>
      </div>
      <div class="insight-card">
        <div class="insight-tag">EPA Equivalency</div>
        <div class="insight-title">${impact.homesYr.toLocaleString()} Homes / Yr</div>
        <div class="insight-body">Equivalent U.S. homes' annual electricity consumption (5.0 tCO₂e/yr).</div>
      </div>
      <div class="insight-card">
        <div class="insight-tag">Carbon Sequestration</div>
        <div class="insight-title">${impact.forestAcresYr.toLocaleString()} Forest Acres</div>
        <div class="insight-body">Acres of U.S. forests needed to sequester these emissions in 1 year.</div>
      </div>
    `;
  }
  const tgtBody = document.getElementById('targets-table-body');
  if (tgtBody) {
    tgtBody.innerHTML = impact.targets.map(t => `
      <tr>
        <td><strong>${escapeHtml(t.name)}</strong></td>
        <td>${escapeHtml(t.framework)}</td>
        <td>${t.year}</td>
        <td class="num"><strong>-${t.reductionPct}%</strong></td>
        <td class="num">${fmt(t.baseline, 1)}</td>
        <td class="num">${fmt(t.target, 1)}</td>
      </tr>
    `).join('');
  }
}

function renderChatFeed(ctx) {
  const feed = document.getElementById('ai-chat-feed');
  if (state.chatHistory.length === 0) {
    state.chatHistory.push({
      role: 'assistant',
      mode: state.aiProvider === 'builtin' ? 'Built-In AI' : state.aiProvider.toUpperCase(),
      text: `Ready to help with ${ctx.dataset.orgName}. Click a quick question above or type anything about your emissions, utility bills, or savings.`
    });
  }
  feed.innerHTML = state.chatHistory.map(m => `
    <div class="chat-msg ${m.role}">
      ${m.role === 'assistant' ? `<div class="chat-role">${escapeHtml(m.mode || 'AI Assistant')}</div>` : ''}
      <div>${escapeHtml(m.text)}</div>
    </div>
  `).join('');
  feed.scrollTop = feed.scrollHeight;
}

function renderCharts(ctx) {
  const { ghg } = ctx;

  // Monthly Emissions & Cost
  const trendCanvas = document.getElementById('chart-trend');
  if (state.charts.trend) state.charts.trend.destroy();
  state.charts.trend = new Chart(trendCanvas, {
    type: 'bar',
    data: {
      labels: ghg.monthly.map(m => m.period),
      datasets: [
        {
          label: 'Emissions (tCO₂e)',
          data: ghg.monthly.map(m => Number(m.total.toFixed(1))),
          backgroundColor: '#0f766e',
          borderRadius: 6,
          yAxisID: 'y'
        },
        {
          label: 'Utility Spend ($)',
          data: ghg.monthly.map(m => Math.round(m.cost)),
          type: 'line',
          borderColor: '#0f172a',
          backgroundColor: '#0f172a',
          tension: 0.3,
          yAxisID: 'y1'
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { position: 'bottom' } },
      scales: {
        y: { beginAtZero: true, title: { display: true, text: 'tCO₂e' } },
        y1: { beginAtZero: true, position: 'right', grid: { drawOnChartArea: false }, title: { display: true, text: 'USD ($)' } }
      }
    }
  });

  // Scope Breakdown Doughnut
  const breakdownCanvas = document.getElementById('chart-breakdown');
  if (state.charts.breakdown) state.charts.breakdown.destroy();
  state.charts.breakdown = new Chart(breakdownCanvas, {
    type: 'doughnut',
    data: {
      labels: ['Scope 1 (Direct Fuel & Refrigerants)', 'Scope 2 (Purchased Electricity)', 'Scope 3 (Waste & Water)'],
      datasets: [{
        data: [
          Number(ghg.scope1.toFixed(1)),
          Number(ghg.scope2.toFixed(1)),
          Number(ghg.scope3.toFixed(1))
        ],
        backgroundColor: ['#0f766e', '#0ea5e9', '#f59e0b'],
        borderWidth: 0
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '62%',
      plugins: { legend: { position: 'bottom' } }
    }
  });
}

function renderReportsStep(ctx) {
  document.getElementById('report-preview-body').innerHTML = renderFrameworkReport(state.activeFramework, ctx);

  // Optional PQ code preview (only visible if user clicks "View M code")
  const tabsEl = document.getElementById('pq-tabs');
  tabsEl.innerHTML = ctx.pqSuite.map((q, idx) => `
    <button class="pill ${idx === state.activePqIndex ? 'active' : ''}" data-pq-idx="${idx}" type="button">
      ${escapeHtml(q.name)}
    </button>
  `).join('');
  const activeQ = ctx.pqSuite[state.activePqIndex] || ctx.pqSuite[0];
  document.getElementById('pq-code-box').textContent = activeQ ? activeQ.code : '';
}

async function handleFileSelected(file) {
  if (!file) return;
  try {
    const inspected = await inspectUploadedFile(file);
    state.pendingUpload = inspected;
    document.getElementById('mapper-meta').textContent =
      `File: ${inspected.fileName} (${inspected.rawJsonRows.length} rows, ${inspected.headers.length} columns detected)`;
    document.getElementById('upload-project-name').value =
      inspected.fileName.replace(/\.(csv|xlsx|xls)$/i, '').replace(/[_-]+/g, ' ');

    const grid = document.getElementById('mapper-grid');
    grid.innerHTML = MAPPER_FIELDS.map(f => {
      const matched = inspected.suggestedMapping[f.key] || '';
      const opts = `<option value="">— Not in file (use default) —</option>` +
        inspected.headers.map(h =>
          `<option value="${escapeHtml(h)}" ${h === matched ? 'selected' : ''}>${escapeHtml(h)}</option>`
        ).join('');
      return `
        <div class="mapper-item">
          <div class="mapper-item-head">
            <span>${escapeHtml(f.label)}</span>
            <span class="${matched ? 'match-ok' : 'match-opt'}">${matched ? '✓ Auto-matched' : 'Optional'}</span>
          </div>
          <select class="select-sm" data-map-field="${f.key}">${opts}</select>
        </div>
      `;
    }).join('');

    const matchedCount = Object.values(inspected.suggestedMapping).filter(Boolean).length;
    document.getElementById('mapper-preview-note').textContent =
      `${matchedCount} of ${MAPPER_FIELDS.length} columns matched automatically`;

    document.getElementById('mapper-card').classList.remove('hidden');
    document.getElementById('mapper-card').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (err) {
    showToast(`Could not read file: ${err.message}`);
  }
}

function applyUploadAndAnalyze() {
  if (!state.pendingUpload) return;
  const mapping = {};
  document.querySelectorAll('[data-map-field]').forEach(sel => {
    mapping[sel.dataset.mapField] = sel.value;
  });

  const projectName = document.getElementById('upload-project-name').value.trim() || state.pendingUpload.fileName;
  const autoClean = document.getElementById('chk-autoclean').checked;

  const parsedRows = applyColumnMapping(
    state.pendingUpload.rawJsonRows,
    mapping,
    state.pendingUpload.fileName
  );

  if (parsedRows.length === 0) {
    showToast('No usable rows found — please check your column mapping.');
    return;
  }

  const facilityNames = Array.from(new Set(parsedRows.map(r => r.facility).filter(Boolean)));
  state.dataset = {
    id: 'custom_upload',
    orgName: projectName,
    industry: 'Uploaded Client Data',
    reportingBoundary: `${facilityNames.length} Uploaded Site${facilityNames.length === 1 ? '' : 's'}`,
    facilities: facilityNames,
    rawRows: parsedRows,
    productionRows: [],
    intervalData: [],
    projects: []
  };

  state.rawRows = parsedRows;
  state.columnMapping = mapping;
  state.facilityFilter = 'ALL';
  state.yearFilter = 'ALL';
  state.chatHistory = [];
  state.issues = detectDataQualityIssues(state.rawRows, facilityNames);

  if (autoClean && state.issues.length > 0) {
    state.issues.forEach(i => { i.resolved = true; i.resolutionNote = 'Auto-cleaned on upload'; });
  }

  state.auditLog = [
    createAuditEntry('FILE_UPLOADED', 'Ingestion', `Analyzed ${state.pendingUpload.fileName} (${parsedRows.length} rows)`)
  ];

  state.pendingUpload = null;
  document.getElementById('mapper-card').classList.add('hidden');
  document.getElementById('file-input').value = '';

  populateFilterDropdowns();
  setStep('results');
  showToast(`Analyzed ${parsedRows.length} rows from ${projectName}`);
}

async function handleChatPrompt(promptText) {
  const clean = String(promptText || '').trim();
  if (!clean) return;
  state.chatHistory.push({ role: 'user', text: clean });
  renderChatFeed(computeContext());

  const res = await askAIAnalyst(clean, computeContext(), {
    provider: state.aiProvider,
    apiKey: state.aiApiKey
  });
  state.chatHistory.push({ role: 'assistant', mode: res.mode, text: res.text });
  renderChatFeed(computeContext());
}

function wireEvents() {
  // Top step navigation
  document.getElementById('step-nav').addEventListener('click', e => {
    const btn = e.target.closest('.step-tab');
    if (btn) setStep(btn.dataset.step);
  });

  // Top Export Excel button
  document.getElementById('btn-top-excel').addEventListener('click', () => {
    exportExcelWorkbook(computeContext());
    showToast('Downloaded Excel workbook (.xlsx)');
  });

  // Upload dropzone & file picker
  const dropzone = document.getElementById('dropzone');
  const fileInput = document.getElementById('file-input');

  document.getElementById('btn-choose-file').addEventListener('click', e => {
    e.stopPropagation();
    fileInput.click();
  });
  dropzone.addEventListener('click', () => fileInput.click());
  dropzone.addEventListener('dragover', e => {
    e.preventDefault();
    dropzone.classList.add('dragover');
  });
  dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
  dropzone.addEventListener('drop', e => {
    e.preventDefault();
    dropzone.classList.remove('dragover');
    handleFileSelected(e.dataTransfer.files[0]);
  });
  fileInput.addEventListener('change', e => handleFileSelected(e.target.files[0]));

  // Sample buttons
  document.getElementById('btn-load-sample-mfg').addEventListener('click', () => loadSampleDataset('manufacturing', true, true));
  document.getElementById('btn-load-sample-hc').addEventListener('click', () => loadSampleDataset('healthcare', true, true));
  document.getElementById('btn-download-sample-csv').addEventListener('click', () => {
    const csv = generateSampleMessyCSV(datasets.manufacturing);
    downloadTextFile('GridMetric_Sample_Utility_Bills.csv', csv, 'text/csv;charset=utf-8');
    showToast('Downloaded sample CSV — drop it above to test!');
  });

  // Mapper buttons
  document.getElementById('btn-cancel-upload').addEventListener('click', () => {
    state.pendingUpload = null;
    document.getElementById('mapper-card').classList.add('hidden');
    fileInput.value = '';
  });
  document.getElementById('btn-analyze-upload').addEventListener('click', applyUploadAndAnalyze);

  // Results filters & cleanup drawer
  document.getElementById('filter-facility').addEventListener('change', e => {
    state.facilityFilter = e.target.value;
    renderAll();
  });
  document.getElementById('filter-year').addEventListener('change', e => {
    state.yearFilter = e.target.value;
    renderAll();
  });
  document.getElementById('btn-goto-reports').addEventListener('click', () => setStep('reports'));

  document.getElementById('btn-toggle-cleanup').addEventListener('click', () => {
    document.getElementById('cleanup-drawer').classList.toggle('hidden');
  });
  document.getElementById('btn-close-cleanup').addEventListener('click', () => {
    document.getElementById('cleanup-drawer').classList.add('hidden');
  });
  document.getElementById('btn-fix-all-issues').addEventListener('click', () => {
    state.issues.forEach(i => { i.resolved = true; i.resolutionNote = 'Resolved by user'; });
    renderAll();
    showToast('All data quality issues resolved');
  });

  // AI API toggle & chat
  const providerSel = document.getElementById('ai-provider-select');
  const keyInput = document.getElementById('ai-api-key-input');
  providerSel.value = state.aiProvider;
  keyInput.value = state.aiApiKey;

  document.getElementById('btn-toggle-api').addEventListener('click', () => {
    document.getElementById('api-config-bar').classList.toggle('hidden');
  });
  document.getElementById('btn-save-ai-key').addEventListener('click', () => {
    state.aiProvider = providerSel.value;
    state.aiApiKey = keyInput.value.trim();
    localStorage.setItem('gm_ai_provider', state.aiProvider);
    localStorage.setItem('gm_ai_key', state.aiApiKey);
    document.getElementById('api-config-bar').classList.add('hidden');
    showToast(`AI Engine set to ${state.aiProvider === 'builtin' ? 'Built-In AI' : state.aiProvider.toUpperCase()}`);
  });

  document.querySelectorAll('.chip').forEach(btn => {
    btn.addEventListener('click', () => handleChatPrompt(btn.dataset.prompt));
  });
  document.getElementById('ai-chat-form').addEventListener('submit', e => {
    e.preventDefault();
    const input = document.getElementById('ai-chat-input');
    const q = input.value;
    input.value = '';
    handleChatPrompt(q);
  });

  // Step 3 Exports & Report Preview
  document.getElementById('btn-export-word').addEventListener('click', () => {
    exportWordDocument(computeContext(), state.activeFramework);
    showToast('Downloaded editable Word sustainability report (.doc)');
  });
  document.getElementById('btn-export-xlsx').addEventListener('click', () => {
    exportExcelWorkbook(computeContext());
    showToast('Downloaded editable Excel & Power BI workbook (.xlsx)');
  });
  document.getElementById('btn-print-pdf').addEventListener('click', () => window.print());
  document.getElementById('btn-download-pq').addEventListener('click', () => {
    const ctx = computeContext();
    const bundle = ctx.pqSuite.map(q => `// === ${q.name} ===\n${q.code}`).join('\n\n');
    downloadTextFile('GridMetric_PowerQuery_Pack.pq', bundle, 'text/plain;charset=utf-8');
    showToast('Downloaded Excel Power Query (.pq) pack');
  });
  document.getElementById('btn-toggle-pq-preview').addEventListener('click', () => {
    document.getElementById('pq-preview-drawer').classList.toggle('hidden');
  });
  document.getElementById('btn-close-pq-preview').addEventListener('click', () => {
    document.getElementById('pq-preview-drawer').classList.add('hidden');
  });
  document.getElementById('pq-tabs').addEventListener('click', e => {
    const btn = e.target.closest('[data-pq-idx]');
    if (!btn) return;
    state.activePqIndex = Number(btn.dataset.pqIdx);
    renderReportsStep(computeContext());
  });
  document.getElementById('framework-pills').addEventListener('click', e => {
    const btn = e.target.closest('.pill');
    if (!btn) return;
    state.activeFramework = btn.dataset.fw;
    document.querySelectorAll('#framework-pills .pill').forEach(p => p.classList.toggle('active', p === btn));
    renderReportsStep(computeContext());
  });
}

wireEvents();
loadSampleDataset('manufacturing', true, false);
