import { EGRID_SUBREGIONS, EMISSION_FACTORS, FACTOR_METADATA } from './factors.js';
import { getSampleDatasets, generateSampleMessyCSV } from './sample-data.js';
import {
  detectDataQualityIssues,
  buildReconciledRows,
  computeDataQualityScore,
  createAuditEntry,
  parseUploadedFile
} from './reconcile.js';
import {
  calculateGHGInventory,
  calculateEnPIRegression,
  analyzeIntervalProfile,
  evaluateProjects
} from './analytics.js';
import { generatePowerQuerySuite } from './powerquery.js';
import { renderFrameworkReport, exportExcelWorkbook, downloadTextFile } from './reports.js';

const VIEW_TITLES = {
  overview: 'Executive Overview',
  reconcile: 'Data Ingestion & Reconciliation',
  ghg: 'GHG Emissions Calculator',
  engineering: 'Engineering Analysis & Savings',
  powerquery: 'Power Query (M) Studio',
  reports: 'Reports & Audit Trail'
};

const datasets = getSampleDatasets();

const state = {
  activeView: 'overview',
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

function loadDataset(key) {
  const src = datasets[key];
  state.datasetKey = key;
  state.dataset = src;
  state.rawRows = src.rawRows.map(r => ({ ...r }));
  state.projects = src.projects.map(p => ({ ...p }));
  state.egridOverride = src.egridDefault || 'SRVC';
  state.facilityFilter = 'ALL';
  state.recPct = 0;
  state.ghgMethod = 'location';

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
    recPct: state.recPct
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

function renderAll() {
  const ctx = computeContext();

  // Update sidebar badge
  const badge = document.getElementById('nav-issue-badge');
  badge.textContent = ctx.dq.openCount;
  badge.className = 'nav-badge ' + (ctx.dq.openCount > 0 ? 'warn' : 'clean');

  renderOverview(ctx);
  renderReconcile(ctx);
  renderGHGView(ctx);
  renderEngineering(ctx);
  renderPowerQuery(ctx);
  renderReports(ctx);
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

  // Issues Queue Table
  if (!issues.length) {
    document.getElementById('reconcile-issues-table').innerHTML =
      '<p style="color:#059669;font-weight:600;margin:4px 0;">No data quality anomalies detected in the active dataset.</p>';
  } else {
    document.getElementById('reconcile-issues-table').innerHTML = `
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
          ${issues.map(i => `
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

  // Sidebar navigation
  document.querySelectorAll('.nav-item').forEach(btn => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.view;
      state.activeView = target;
      document.querySelectorAll('.nav-item').forEach(b => b.classList.toggle('active', b === btn));
      document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === `view-${target}`));
      document.getElementById('view-title').textContent = VIEW_TITLES[target] || 'GridMetric';
      renderAll();
    });
  });

  // Topbar filters
  document.getElementById('dataset-select').addEventListener('change', e => {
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

  // File Upload & Drag-and-Drop
  const dropzone = document.getElementById('file-dropzone');
  const fileInput = document.getElementById('file-input');

  document.getElementById('btn-browse-files').addEventListener('click', () => fileInput.click());

  const handleFiles = async fileList => {
    let added = 0;
    for (const file of fileList) {
      try {
        const parsed = await parseUploadedFile(file);
        if (parsed.length) {
          state.rawRows.push(...parsed);
          added += parsed.length;
          state.auditLog.push(createAuditEntry('File Ingested', 'Ingestion', `Imported ${parsed.length} rows from "${file.name}".`));
        }
      } catch (err) {
        showToast(`Could not parse ${file.name}: ${err.message}`);
      }
    }
    if (added > 0) {
      const facs = [...new Set([...state.dataset.facilities, ...state.rawRows.map(r => r.facility)])];
      state.issues = detectDataQualityIssues(state.rawRows, state.dataset.facilities);
      showToast(`Imported ${added} records — quality scan refreshed.`);
      renderAll();
    }
  };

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

  document.getElementById('btn-download-sample-csv').addEventListener('click', () => {
    const csv = generateSampleMessyCSV(state.dataset);
    downloadTextFile(`Sample_Messy_Utility_Bills_${state.datasetKey}.csv`, csv, 'text/csv;charset=utf-8');
    showToast('Downloaded sample messy utility CSV.');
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
    loadDataset(state.datasetKey);
    showToast('Reset dataset to raw un-reconciled state.');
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
    state.auditLog.push(createAuditEntry('Excel Workbook Exported', 'Deliverable', 'Generated 8-sheet audit-ready .xlsx workbook including Power Query M scripts.'));
    showToast('Exported 8-sheet Excel workbook (.xlsx).');
    renderReports(computeContext());
  };

  document.getElementById('quick-export-xlsx').addEventListener('click', runExcelExport);
  document.getElementById('btn-export-xlsx-reports').addEventListener('click', runExcelExport);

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

// Boot
wireEvents();
loadDataset('manufacturing');
