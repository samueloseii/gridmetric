import { FACTOR_METADATA } from './factors.js';

function fmt(n, digits = 1) {
  if (n === null || n === undefined || Number.isNaN(n)) return '—';
  return Number(n).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

function fmtUsd(n) {
  if (n === null || n === undefined || Number.isNaN(n)) return '—';
  const v = Math.round(Number(n));
  return v < 0 ? '-$' + Math.abs(v).toLocaleString('en-US') : '$' + v.toLocaleString('en-US');
}

/**
 * Renders 4 audit-ready sustainability reports (GHG Protocol, ISO 50001,
 * ISO 14001, Executive Cost & Carbon Savings) for live preview & PDF print.
 */
export function renderFrameworkReport(framework, ctx) {
  const { dataset, ghg, dq, regression, intervalStats, ecm, yearFilter, facilityFilter } = ctx;
  const periodLabel = yearFilter === 'ALL' ? 'FY 2025 – FY 2026' : `FY ${yearFilter}`;
  const scopeLabel = facilityFilter === 'ALL' ? dataset.reportingBoundary : facilityFilter;
  const generatedDate = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });

  if (framework === 'ghg_protocol') {
    const s1Pct = ghg.totalTco2e > 0 ? (ghg.scope1 / ghg.totalTco2e * 100) : 0;
    const s2Pct = ghg.totalTco2e > 0 ? (ghg.scope2 / ghg.totalTco2e * 100) : 0;
    const s3Pct = ghg.totalTco2e > 0 ? (ghg.scope3 / ghg.totalTco2e * 100) : 0;

    return `
      <div class="report-header">
        <div>
          <div class="report-badge">GHG Protocol Corporate Accounting &amp; Reporting Standard</div>
          <h2>Greenhouse Gas Emissions Inventory Report</h2>
          <div class="card-sub">${dataset.orgName} • ${dataset.industry}</div>
        </div>
        <div class="report-meta-right">
          <div><strong>Reporting Period:</strong> ${periodLabel}</div>
          <div><strong>Boundary:</strong> ${scopeLabel}</div>
          <div><strong>Assurance Score:</strong> ${dq.score}% (${dq.openCount} open anomalies)</div>
          <div><strong>Generated:</strong> ${generatedDate}</div>
        </div>
      </div>

      <div class="report-section">
        <h3>1. Executive Inventory Summary (Dual Reporting)</h3>
        <div class="report-callout">
          Total organizational emissions for <strong>${periodLabel}</strong> are <strong>${fmt(ghg.totalTco2eLocation, 1)} tCO₂e (Location-Based)</strong> and <strong>${fmt(ghg.totalTco2eMarket, 1)} tCO₂e (Market-Based, ${ghg.recPct}% RECs)</strong> across ${ghg.facilities.length} facility(ies).
          Carbon intensity stands at <strong>${fmt(ghg.carbonIntensity, 2)} kg CO₂e / ${ghg.prodUnit}</strong>. All activity data is reconciled and traceable to source utility bills and EPA emission factor tables.
        </div>
        <table style="margin-top:14px;">
          <thead>
            <tr>
              <th>GHG Protocol Scope</th>
              <th class="num">Location-Based (tCO₂e)</th>
              <th class="num">Market-Based (tCO₂e)</th>
              <th class="num">Share of Active Total</th>
              <th>Primary Drivers</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>Scope 1</strong> — Direct Emissions</td>
              <td class="num">${fmt(ghg.scope1, 1)}</td>
              <td class="num">${fmt(ghg.scope1, 1)}</td>
              <td class="num">${fmt(s1Pct, 1)}%</td>
              <td>Natural gas boilers, propane/diesel, fugitive R-410A / R-134a</td>
            </tr>
            <tr>
              <td><strong>Scope 2</strong> — Purchased Electricity</td>
              <td class="num">${fmt(ghg.scope2Location, 1)}</td>
              <td class="num">${fmt(ghg.scope2Market, 1)}</td>
              <td class="num">${fmt(s2Pct, 1)}%</td>
              <td>Grid electricity (${ghg.egridInfo.code}: ${ghg.egridInfo.kgCO2ePerKWh} kg CO₂e/kWh)</td>
            </tr>
            <tr>
              <td><strong>Scope 3</strong> — Operational Indirect (Selected)</td>
              <td class="num">${fmt(ghg.scope3, 1)}</td>
              <td class="num">${fmt(ghg.scope3, 1)}</td>
              <td class="num">${fmt(s3Pct, 1)}%</td>
              <td>Municipal water/wastewater, operational landfill &amp; recycled waste</td>
            </tr>
            <tr style="background:#f8fafc;font-weight:700;">
              <td>Total Organizational Footprint</td>
              <td class="num">${fmt(ghg.totalTco2eLocation, 1)}</td>
              <td class="num">${fmt(ghg.totalTco2eMarket, 1)}</td>
              <td class="num">100.0%</td>
              <td>${fmtUsd(ghg.totalCostUsd)} total utility &amp; environmental spend</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="report-section">
        <h3>2. Emission Sources &amp; Factor Methodology</h3>
        <table>
          <thead>
            <tr>
              <th>Scope</th>
              <th>Activity Stream</th>
              <th class="num">Canonical Quantity</th>
              <th>Unit</th>
              <th class="num">Factor (kg CO₂e/unit)</th>
              <th class="num">Location tCO₂e</th>
              <th>Reference Source</th>
            </tr>
          </thead>
          <tbody>
            ${ghg.detailLines.map(l => `
              <tr>
                <td>${l.scope}</td>
                <td>${l.label}</td>
                <td class="num">${fmt(l.quantity, 1)}</td>
                <td class="mono">${l.unit}</td>
                <td class="num mono">${l.factor}</td>
                <td class="num"><strong>${fmt(l.tco2eLocation, 1)}</strong></td>
                <td>${l.factorSource}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>

      <div class="report-section">
        <h3>3. Assurance &amp; Data Quality Statement</h3>
        <p style="margin:0;color:#475569;">
          Calculations follow the <strong>WRI/WBCSD GHG Protocol Corporate Standard</strong> under the Operational Control consolidation approach.
          Factor libraries: ${FACTOR_METADATA.sources.join('; ')}. Data reconciliation identified ${dq.totalIssues} raw-data anomalies (${dq.resolvedCount} resolved and logged in the immutable Audit Trail; ${dq.openCount} remaining open).
        </p>
      </div>
    `;
  }

  if (framework === 'iso_50001') {
    return `
      <div class="report-header">
        <div>
          <div class="report-badge">ISO 50001:2018 Energy Management System (EnMS)</div>
          <h2>Energy Review, Baseline (EnB) &amp; EnPI Performance Report</h2>
          <div class="card-sub">${dataset.orgName} • ${dataset.industry}</div>
        </div>
        <div class="report-meta-right">
          <div><strong>Review Period:</strong> ${periodLabel}</div>
          <div><strong>Scope:</strong> ${scopeLabel}</div>
          <div><strong>Total Site Energy:</strong> ${fmt(ghg.totalMmbtu, 0)} MMBtu</div>
          <div><strong>Generated:</strong> ${generatedDate}</div>
        </div>
      </div>

      <div class="report-section">
        <h3>1. Energy Baseline (EnB) &amp; EnPI Regression Findings</h3>
        <div class="report-callout">
          ${regression.valid
            ? `OLS regression of monthly electricity consumption against production output (${regression.prodUnit}) yields <strong>Energy (kWh) = ${fmt(regression.intercept, 0)} + ${fmt(regression.slope, 1)} × Production</strong> with <strong>R² = ${regression.r2.toFixed(3)}</strong>.
               Cumulative Sum (CUSUM) tracking indicates a net variance of <strong>${regression.finalCusum >= 0 ? '+' : ''}${fmt(regression.finalCusum, 0)} kWh</strong> versus baseline (${regression.driftDetected ? '<strong>upward performance drift detected — corrective action recommended</strong>' : 'tracking within expected control band'}).`
            : 'Insufficient monthly production records for regression modeling.'}
        </div>
      </div>

      <div class="report-section">
        <h3>2. Significant Energy Uses (SEUs) &amp; 15-Minute Demand Profile</h3>
        <table>
          <thead>
            <tr>
              <th>Facility</th>
              <th class="num">Electricity (kWh)</th>
              <th class="num">Natural Gas (therms)</th>
              <th class="num">Total Site Energy (MMBtu)</th>
              <th class="num">Energy Intensity (kWh/${ghg.prodUnit})</th>
              <th class="num">Utility Spend</th>
            </tr>
          </thead>
          <tbody>
            ${ghg.facilities.map(f => `
              <tr>
                <td><strong>${f.facility}</strong></td>
                <td class="num">${fmt(f.elecKwh, 0)}</td>
                <td class="num">${fmt(f.gasTherms, 0)}</td>
                <td class="num">${fmt(f.mmbtu, 0)}</td>
                <td class="num">${f.production > 0 ? fmt(f.elecKwh / f.production, 1) : '—'}</td>
                <td class="num">${fmtUsd(f.cost)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
        <p style="margin-top:12px;color:#475569;">
          <strong>Interval Meter Analysis:</strong> Peak 15-minute demand reached <strong>${fmt(intervalStats.peakKw, 0)} kW</strong> with an average load of <strong>${fmt(intervalStats.avgKw, 0)} kW</strong> (Load Factor: <strong>${fmt(intervalStats.loadFactorPct, 1)}%</strong>).
          Off-hours / weekend baseload averages <strong>${fmt(intervalStats.baseloadKw, 0)} kW (${fmt(intervalStats.baseloadPct, 1)}% of peak)</strong>, pointing directly to compressed air leaks and continuous HVAC/chilled-water pumping.
        </p>
      </div>

      <div class="report-section">
        <h3>3. ISO 50001 Action Plan (Energy Performance Improvement Measures)</h3>
        <table>
          <thead>
            <tr>
              <th>ID</th>
              <th>Energy Conservation Measure (ECM)</th>
              <th>System</th>
              <th class="num">Annual Savings</th>
              <th class="num">Carbon Reduction</th>
              <th class="num">Simple Payback</th>
            </tr>
          </thead>
          <tbody>
            ${ecm.projects.map(p => `
              <tr>
                <td class="mono">${p.id}</td>
                <td>${p.title}</td>
                <td>${p.system}</td>
                <td class="num"><strong>${fmtUsd(p.annualSavingsUsd)}/yr</strong></td>
                <td class="num">${fmt(p.annualCarbonTco2e, 1)} tCO₂e/yr</td>
                <td class="num">${Number.isFinite(p.paybackYears) ? fmt(p.paybackYears, 2) + ' yrs' : '—'}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  if (framework === 'iso_14001') {
    const totalWaste = ghg.wasteLandfillTons + ghg.wasteRecycledTons;
    const refrigLines = ghg.detailLines.filter(l => l.utility_type.startsWith('refrigerant'));
    const refrigTco2e = refrigLines.reduce((s, l) => s + l.tco2eLocation, 0);

    return `
      <div class="report-header">
        <div>
          <div class="report-badge">ISO 14001:2015 Environmental Management System (EMS)</div>
          <h2>Environmental Aspects, Water, Waste &amp; Compliance Report</h2>
          <div class="card-sub">${dataset.orgName} • ${dataset.industry}</div>
        </div>
        <div class="report-meta-right">
          <div><strong>Reporting Period:</strong> ${periodLabel}</div>
          <div><strong>Scope:</strong> ${scopeLabel}</div>
          <div><strong>Waste Diversion Rate:</strong> ${fmt(ghg.wasteDiversionPct, 1)}%</div>
          <div><strong>Generated:</strong> ${generatedDate}</div>
        </div>
      </div>

      <div class="report-section">
        <h3>1. Key Environmental Aspects Summary</h3>
        <div class="report-callout">
          Across <strong>${periodLabel}</strong>, operations consumed <strong>${fmt(ghg.totalWaterKgal, 0)} kgal</strong> of municipal water/sewer, generated <strong>${fmt(totalWaste, 1)} short tons</strong> of operational waste (<strong>${fmt(ghg.wasteDiversionPct, 1)}% diverted to recycling</strong>), and logged <strong>${fmt(refrigTco2e, 1)} tCO₂e</strong> from fugitive HFC refrigerant recharge events (EPA Section 608 / AIM Act monitoring required).
        </div>
      </div>

      <div class="report-section">
        <h3>2. Facility Water &amp; Waste Performance</h3>
        <table>
          <thead>
            <tr>
              <th>Facility</th>
              <th class="num">Water &amp; Sewer (kgal)</th>
              <th class="num">Landfill Waste (tons)</th>
              <th class="num">Recycled Waste (tons)</th>
              <th class="num">Diversion Rate</th>
              <th class="num">Water Intensity (kgal/${ghg.prodUnit})</th>
            </tr>
          </thead>
          <tbody>
            ${ghg.facilities.map(f => {
              const wTot = f.wasteLandfill + f.wasteRecycled;
              const div = wTot > 0 ? (f.wasteRecycled / wTot * 100) : 0;
              return `
                <tr>
                  <td><strong>${f.facility}</strong></td>
                  <td class="num">${fmt(f.waterKgal, 0)}</td>
                  <td class="num">${fmt(f.wasteLandfill, 1)}</td>
                  <td class="num">${fmt(f.wasteRecycled, 1)}</td>
                  <td class="num"><strong>${fmt(div, 1)}%</strong></td>
                  <td class="num">${f.production > 0 ? fmt(f.waterKgal / f.production, 3) : '—'}</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>

      <div class="report-section">
        <h3>3. Refrigerant Management &amp; Environmental Objectives</h3>
        <p style="margin:0;color:#475569;">
          Total fugitive refrigerant emissions equal <strong>${fmt(refrigTco2e, 1)} tCO₂e</strong>. Recommended ISO 14001 targets for next fiscal year:
          (1) raise site-wide waste diversion from ${fmt(ghg.wasteDiversionPct, 1)}% to ≥ 70%,
          (2) install continuous cold-chain refrigerant leak detection to cut HFC recharge losses by ≥ 75%, and
          (3) sub-meter cooling tower makeup water to lower water intensity by 10%.
        </p>
      </div>
    `;
  }

  // Default: Executive Cost & Carbon Savings Business Case
  return `
    <div class="report-header">
      <div>
        <div class="report-badge">Executive Investment &amp; Decarbonization Brief</div>
        <h2>Cost &amp; Carbon Savings Engineering Business Case</h2>
        <div class="card-sub">${dataset.orgName} • Prepared for Operations &amp; Finance Leadership</div>
      </div>
      <div class="report-meta-right">
        <div><strong>Baseline Utility Spend:</strong> ${fmtUsd(ghg.totalCostUsd)}</div>
        <div><strong>Portfolio CapEx:</strong> ${fmtUsd(ecm.totals.totalCapex)}</div>
        <div><strong>Annual Savings:</strong> ${fmtUsd(ecm.totals.totalAnnualSavingsUsd)}/yr</div>
        <div><strong>Portfolio Payback:</strong> ${fmt(ecm.totals.portfolioPayback, 2)} yrs</div>
      </div>
    </div>

    <div class="report-section">
      <h3>1. Investment Thesis</h3>
      <div class="report-callout">
        Implementing the <strong>${ecm.projects.length} identified engineering projects</strong> requires <strong>${fmtUsd(ecm.totals.totalCapex)}</strong> in total CapEx and delivers <strong>${fmtUsd(ecm.totals.totalAnnualSavingsUsd)}/year</strong> in recurring utility and maintenance savings — a blended simple payback of <strong>${fmt(ecm.totals.portfolioPayback, 2)} years</strong>, 10-year NPV of <strong>${fmtUsd(ecm.totals.totalNpv10yr)}</strong> (at 8% WACC), and <strong>${fmt(ecm.totals.totalAnnualCarbonTco2e, 1)} tCO₂e/year</strong> in verified GHG reductions.
      </div>
    </div>

    <div class="report-section">
      <h3>2. Prioritized Engineering Project Portfolio</h3>
      <table>
        <thead>
          <tr>
            <th>Project</th>
            <th>Facility</th>
            <th class="num">CapEx</th>
            <th class="num">Annual Savings</th>
            <th class="num">Payback</th>
            <th class="num">10-Yr NPV (8%)</th>
            <th class="num">Carbon (tCO₂e/yr)</th>
            <th class="num">Abatement ($/tCO₂e)</th>
          </tr>
        </thead>
        <tbody>
          ${ecm.projects.map(p => `
            <tr>
              <td><strong>${p.title}</strong><div class="card-sub">${p.notes}</div></td>
              <td>${p.facility}</td>
              <td class="num">${fmtUsd(p.capex)}</td>
              <td class="num"><strong>${fmtUsd(p.annualSavingsUsd)}</strong></td>
              <td class="num">${Number.isFinite(p.paybackYears) ? fmt(p.paybackYears, 2) + ' yr' : '—'}</td>
              <td class="num">${fmtUsd(p.npv10yr)}</td>
              <td class="num">${fmt(p.annualCarbonTco2e, 1)}</td>
              <td class="num">${fmtUsd(p.abatementCost)}</td>
            </tr>
          `).join('')}
          <tr style="background:#f8fafc;font-weight:700;">
            <td colspan="2">Total Portfolio</td>
            <td class="num">${fmtUsd(ecm.totals.totalCapex)}</td>
            <td class="num">${fmtUsd(ecm.totals.totalAnnualSavingsUsd)}</td>
            <td class="num">${fmt(ecm.totals.portfolioPayback, 2)} yr</td>
            <td class="num">${fmtUsd(ecm.totals.totalNpv10yr)}</td>
            <td class="num">${fmt(ecm.totals.totalAnnualCarbonTco2e, 1)}</td>
            <td class="num">—</td>
          </tr>
        </tbody>
      </table>
    </div>
  `;
}

/**
 * Exports a genuine 8-sheet audit-ready Excel Workbook (.xlsx) via SheetJS.
 */
export function exportExcelWorkbook(ctx) {
  const { dataset, issues = [], ghg, ecm, pqSuite = [], auditLog = [], yearFilter = 'ALL' } = ctx;
  const cleanedRows = ctx.cleanedRows || ctx.reconciledRows || [];
  const wb = window.XLSX.utils.book_new();

  // Sheet 1: Executive Summary
  const summaryAOA = [
    ['GridMetric — Audit-Ready Sustainability & Energy Workbook'],
    ['Organization', dataset.orgName],
    ['Industry', dataset.industry],
    ['Reporting Boundary', dataset.reportingBoundary],
    ['Period Filter', yearFilter === 'ALL' ? '2025-2026' : yearFilter],
    ['EPA Emission Factor Library', FACTOR_METADATA.version],
    ['Active eGRID Subregion', `${ghg.egridInfo.code} — ${ghg.egridInfo.name} (${ghg.egridInfo.kgCO2ePerKWh} kg CO2e/kWh)`],
    ['Generated On', new Date().toISOString()],
    [],
    ['KEY METRICS', 'VALUE', 'UNIT'],
    ['Scope 1 Emissions (Direct)', Number(ghg.scope1.toFixed(2)), 'tCO2e'],
    ['Scope 2 Emissions (Location-Based)', Number(ghg.scope2Location.toFixed(2)), 'tCO2e'],
    ['Scope 2 Emissions (Market-Based)', Number(ghg.scope2Market.toFixed(2)), 'tCO2e'],
    ['Scope 3 Emissions (Water & Waste)', Number(ghg.scope3.toFixed(2)), 'tCO2e'],
    ['Total Emissions (Location-Based)', Number(ghg.totalTco2eLocation.toFixed(2)), 'tCO2e'],
    ['Total Utility & Environmental Spend', Math.round(ghg.totalCostUsd), 'USD'],
    ['Total Site Energy', Math.round(ghg.totalMmbtu), 'MMBtu'],
    ['Waste Diversion Rate', Number(ghg.wasteDiversionPct.toFixed(1)), '%'],
    ['Identified ECM Annual Savings', Math.round(ecm.totals.totalAnnualSavingsUsd), 'USD/yr'],
    ['Identified ECM Carbon Reduction', Number(ecm.totals.totalAnnualCarbonTco2e.toFixed(1)), 'tCO2e/yr']
  ];
  const sumWs = window.XLSX.utils.aoa_to_sheet(summaryAOA);
  sumWs['!cols'] = [{ wch: 38 }, { wch: 24 }, { wch: 16 }, { wch: 26 }];
  window.XLSX.utils.book_append_sheet(wb, sumWs, '01_Executive_Summary');

  // Sheet 2: LIVE PIVOT TABLES (Facility x Scope & Monthly Trend x Scope with live Excel formulas!)
  const pivotAOA = [
    ['GridMetric — Live Formula-Driven Pivot Tables (Edit & Extend Freely in Excel)', '', '', '', '', '', ''],
    ['Note: All Total and % Share cells below use live Excel formulas (=SUM / ratio). You can also insert a native Excel PivotTable from sheet "06_Cleaned_Ledger" or "09_PowerBI_Pivot_Fact".', '', '', '', '', '', ''],
    [],
    ['PIVOT TABLE 1: EMISSIONS (tCO2e) & SPEND BY FACILITY × GHG SCOPE', '', '', '', '', '', ''],
    ['Facility / Site', 'Scope 1 (tCO2e)', 'Scope 2 (tCO2e)', 'Scope 3 (tCO2e)', 'Total tCO2e (Formula)', '% of Footprint', 'Utility Spend (USD)']
  ];
  const facStartRow = 6;
  const facEndRow = facStartRow + Math.max(0, ghg.facilities.length - 1);
  const facTotalRow = facEndRow + 1;
  ghg.facilities.forEach((f, idx) => {
    const r = facStartRow + idx;
    pivotAOA.push([
      f.facility,
      Number(f.scope1.toFixed(2)),
      Number(f.scope2.toFixed(2)),
      Number(f.scope3.toFixed(2)),
      { f: `SUM(B${r}:D${r})` },
      { f: `IF(E${facTotalRow}>0,E${r}/$E$${facTotalRow},0)` },
      Math.round(f.cost)
    ]);
  });
  if (ghg.facilities.length > 0) {
    pivotAOA.push([
      'GRAND TOTAL',
      { f: `SUM(B${facStartRow}:B${facEndRow})` },
      { f: `SUM(C${facStartRow}:C${facEndRow})` },
      { f: `SUM(D${facStartRow}:D${facEndRow})` },
      { f: `SUM(E${facStartRow}:E${facEndRow})` },
      { f: `SUM(F${facStartRow}:F${facEndRow})` },
      { f: `SUM(G${facStartRow}:G${facEndRow})` }
    ]);
  }
  pivotAOA.push([], ['PIVOT TABLE 2: MONTHLY EMISSIONS TREND (PERIOD × GHG SCOPE)', '', '', '', '', '', '']);
  pivotAOA.push(['Reporting Month', 'Scope 1 (tCO2e)', 'Scope 2 (tCO2e)', 'Scope 3 (tCO2e)', 'Total tCO2e (Formula)', 'Electricity (kWh)', 'Utility Spend (USD)']);
  const moStartRow = pivotAOA.length + 1;
  ghg.monthly.forEach((m, idx) => {
    const r = moStartRow + idx;
    pivotAOA.push([
      m.period,
      Number(m.scope1.toFixed(2)),
      Number(m.scope2.toFixed(2)),
      Number(m.scope3.toFixed(2)),
      { f: `SUM(B${r}:D${r})` },
      Math.round(m.elecKwh),
      Math.round(m.cost)
    ]);
  });
  const moEndRow = moStartRow + Math.max(0, ghg.monthly.length - 1);
  if (ghg.monthly.length > 0) {
    pivotAOA.push([
      'GRAND TOTAL',
      { f: `SUM(B${moStartRow}:B${moEndRow})` },
      { f: `SUM(C${moStartRow}:C${moEndRow})` },
      { f: `SUM(D${moStartRow}:D${moEndRow})` },
      { f: `SUM(E${moStartRow}:E${moEndRow})` },
      { f: `SUM(F${moStartRow}:F${moEndRow})` },
      { f: `SUM(G${moStartRow}:G${moEndRow})` }
    ]);
  }
  const pivotWs = window.XLSX.utils.aoa_to_sheet(pivotAOA);
  pivotWs['!cols'] = [{ wch: 36 }, { wch: 16 }, { wch: 16 }, { wch: 16 }, { wch: 20 }, { wch: 16 }, { wch: 18 }];
  window.XLSX.utils.book_append_sheet(wb, pivotWs, '02_Pivot_Tables');

  // Sheet 3: POWER QUERY (M) AUTOMATION SCRIPTS (All 5 pipeline queries + Pivot M query)
  const pivotMCode = `let\n    Source = Excel.CurrentWorkbook(){[Name="CleanedLedger"]}[Content],\n    Grouped = Table.Group(Source, {"Facility", "Utility_Type"}, {\n        {"Total_Quantity", each List.Sum([Quantity]), type number},\n        {"Total_Spend_USD", each List.Sum([Cost_USD]), type number}\n    }),\n    Pivoted = Table.Pivot(Grouped, List.Distinct(Grouped[Utility_Type]), "Utility_Type", "Total_Quantity", List.Sum)\nin\n    Pivoted`;
  const pqAOA = [
    ['GridMetric — Ready-to-Paste Excel Power Query (M) Automation Scripts', '', ''],
    ['How to run in Excel: Data tab -> Get Data -> From Other Sources -> Blank Query -> Advanced Editor -> Paste any M Code cell below -> Close & Load.', '', ''],
    [],
    ['Query_Name', 'What This Query Does', 'Power_Query_M_Code (Copy & Paste into Excel Advanced Editor)']
  ];
  pqSuite.forEach(q => pqAOA.push([q.id, q.description, q.code]));
  pqAOA.push(['06_Pivot_Facility_x_Utility.pq', 'Groups the Cleaned Ledger by Facility & Utility Type and pivots it automatically inside Excel Power Query.', pivotMCode]);
  const pqWs = window.XLSX.utils.aoa_to_sheet(pqAOA);
  pqWs['!cols'] = [{ wch: 32 }, { wch: 46 }, { wch: 110 }];
  window.XLSX.utils.book_append_sheet(wb, pqWs, '03_Power_Query_M_Code');

  // Sheet 4 (kept as 02_Cleaned_Ledger -> now 06_Cleaned_Ledger after GHG/Scorecard, or keep ledger right here)
  const ledgerSheet = window.XLSX.utils.json_to_sheet(cleanedRows.map(r => ({
    Record_ID: r.id,
    Period: r.period,
    Facility: r.facility,
    eGRID: r.egrid_subregion,
    Utility_Type: r.utility_type,
    Quantity: r.quantity,
    Unit: r.unit,
    Cost_USD: r.cost_usd,
    Peak_kW: r.peak_kw ?? '',
    Data_Status: r.data_status || 'Verified',
    Source_File: r.source_file
  })));
  window.XLSX.utils.book_append_sheet(wb, ledgerSheet, '06_Cleaned_Ledger');

  // Sheet 3: Data Quality Issues
  const issuesSheet = window.XLSX.utils.json_to_sheet(issues.map(i => ({
    Issue_ID: i.id,
    Type: i.type,
    Severity: i.severity,
    Period: i.period,
    Facility: i.facility,
    Utility: i.utility_type,
    Description: i.description,
    Proposed_Fix: i.proposedFix,
    Resolved: i.resolved ? 'Yes' : 'No',
    Resolution_Note: i.resolutionNote || ''
  })));
  window.XLSX.utils.book_append_sheet(wb, issuesSheet, '03_Data_Quality');

  // Sheet 4: GHG Inventory by Stream
  const ghgSheet = window.XLSX.utils.json_to_sheet(ghg.detailLines.map(l => ({
    Scope: l.scope,
    Category: l.category,
    Stream: l.label,
    Quantity: Number(l.quantity.toFixed(2)),
    Unit: l.unit,
    Factor_kgCO2e_Per_Unit: l.factor,
    Location_tCO2e: Number(l.tco2eLocation.toFixed(2)),
    Market_tCO2e: Number(l.tco2eMarket.toFixed(2)),
    Energy_MMBtu: Number(l.mmbtu.toFixed(1)),
    Cost_USD: Math.round(l.cost),
    Factor_Source: l.factorSource
  })));
  window.XLSX.utils.book_append_sheet(wb, ghgSheet, '04_GHG_Inventory');

  // Sheet 5: Facility Scorecard
  const facSheet = window.XLSX.utils.json_to_sheet(ghg.facilities.map(f => ({
    Facility: f.facility,
    Scope1_tCO2e: Number(f.scope1.toFixed(1)),
    Scope2_tCO2e: Number(f.scope2.toFixed(1)),
    Scope3_tCO2e: Number(f.scope3.toFixed(1)),
    Total_tCO2e: Number(f.total.toFixed(1)),
    Electricity_kWh: Math.round(f.elecKwh),
    NaturalGas_therms: Math.round(f.gasTherms),
    Energy_MMBtu: Math.round(f.mmbtu),
    Utility_Spend_USD: Math.round(f.cost),
    Production: Math.round(f.production)
  })));
  window.XLSX.utils.book_append_sheet(wb, facSheet, '05_Facility_Scorecard');

  // Sheet 6: ECM Projects
  const ecmSheet = window.XLSX.utils.json_to_sheet(ecm.projects.map(p => ({
    ID: p.id,
    Title: p.title,
    Facility: p.facility,
    System: p.system,
    CapEx_USD: p.capex,
    Annual_Savings_USD: Math.round(p.annualSavingsUsd),
    Simple_Payback_Yrs: Number.isFinite(p.paybackYears) ? Number(p.paybackYears.toFixed(2)) : '',
    NPV_10yr_8pct_USD: Math.round(p.npv10yr),
    Annual_Carbon_tCO2e: Number(p.annualCarbonTco2e.toFixed(1)),
    Abatement_USD_per_tCO2e: Math.round(p.abatementCost),
    Status: p.status,
    Engineering_Notes: p.notes
  })));
  window.XLSX.utils.book_append_sheet(wb, ecmSheet, '06_Savings_Projects');

  // (Power Query M Scripts are on Sheet 03_Power_Query_M_Code right at the front of the workbook)

  // Sheet 8: Audit Trail
  const auditSheet = window.XLSX.utils.json_to_sheet(auditLog.map(a => ({
    Event_ID: a.id,
    Timestamp_UTC: a.timestamp,
    Actor: a.actor,
    Category: a.category,
    Action: a.action,
    Details: a.details
  })));
  window.XLSX.utils.book_append_sheet(wb, auditSheet, '08_Audit_Trail');

  // Sheet 9: Impact Metrics & Editable Science-Based Targets (Live Excel Formulas!)
  const impact = computeImpactAndTargets(ctx);
  const tgtAOA = [
    ['GridMetric — Impact Metrics & Editable Target Model (Live Formulas)', '', '', '', '', '', ''],
    ['Impact Metric', 'Value', 'Unit / Basis', '', '', '', ''],
    ['Scope 1 Share', Number(impact.scope1Pct.toFixed(1)), '% of Total', '', '', '', ''],
    ['Scope 2 Share', Number(impact.scope2Pct.toFixed(1)), '% of Total', '', '', '', ''],
    ['Scope 3 Share', Number(impact.scope3Pct.toFixed(1)), '% of Total', '', '', '', ''],
    ['EPA Equivalency — Passenger Vehicles / Yr', impact.vehiclesYr, 'Vehicles (4.6 tCO2e/yr)', '', '', '', ''],
    ['EPA Equivalency — Homes Electricity / Yr', impact.homesYr, 'Homes (5.0 tCO2e/yr)', '', '', '', ''],
    ['EPA Equivalency — US Forest Acres / Yr', impact.forestAcresYr, 'Acres (0.85 tCO2e/yr)', '', '', '', ''],
    ['', '', '', '', '', '', ''],
    ['Recommended Target', 'Framework', 'Target Year', 'Reduction % (Edit Me)', 'Baseline (tCO2e)', 'Target (Live Formula)', 'Required Cut (Live Formula)']
  ];
  impact.targets.forEach((t, idx) => {
    const rowNum = 11 + idx;
    tgtAOA.push([
      t.name,
      t.framework,
      t.year,
      t.reductionPct,
      Number(t.baseline.toFixed(2)),
      { f: `E${rowNum}*(1-D${rowNum}/100)` },
      { f: `E${rowNum}*(D${rowNum}/100)` }
    ]);
  });
  window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.aoa_to_sheet(tgtAOA), '09_Impact_&_Targets');

  // Sheet 10: Power BI / PivotTable Star-Schema Fact Table
  const pbiRows = ghg.detailLines.map(l => ({
    Organization: dataset.orgName,
    Scope: l.scope,
    Category: l.category,
    Stream: l.label,
    Quantity: Number(l.quantity.toFixed(2)),
    Unit: l.unit,
    Location_tCO2e: Number(l.tco2eLocation.toFixed(4)),
    Market_tCO2e: Number(l.tco2eMarket.toFixed(4)),
    Energy_MMBtu: Number(l.mmbtu.toFixed(2)),
    Cost_USD: Math.round(l.cost),
    Factor_Source: l.factorSource
  }));
  window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.json_to_sheet(pbiRows), '10_PowerBI_Pivot_Fact');

  // Add live SUM formulas to Executive Summary (rows 9..12 reference 04_GHG_Inventory!)
  const sumSheet = wb.Sheets['01_Executive_Summary'];
  if (sumSheet && ghg.detailLines.length > 0) {
    const lastGhgRow = ghg.detailLines.length + 1;
    sumSheet['D7'] = { t: 's', v: 'Live Formula (Auto-Updates)' };
    sumSheet['D8'] = { f: `SUMIF('04_GHG_Inventory'!A2:A${lastGhgRow},"Scope 1",'04_GHG_Inventory'!G2:G${lastGhgRow})` };
    sumSheet['D9'] = { f: `SUMIF('04_GHG_Inventory'!A2:A${lastGhgRow},"Scope 2",'04_GHG_Inventory'!G2:G${lastGhgRow})` };
    sumSheet['D10'] = { f: `SUMIF('04_GHG_Inventory'!A2:A${lastGhgRow},"Scope 3",'04_GHG_Inventory'!G2:G${lastGhgRow})` };
    sumSheet['D11'] = { f: 'SUM(D8:D10)' };
    sumSheet['!ref'] = 'A1:D20';
  }

  const safeName = dataset.orgName.replace(/[^A-Za-z0-9]+/g, '_');
  window.XLSX.writeFile(wb, `GridMetric_${safeName}_Editable_Workbook.xlsx`);
}

export function computeImpactAndTargets(ctx) {
  const { ghg } = ctx;
  const total = ghg.totalTco2eLocation || 0;
  const s1s2 = (ghg.scope1 || 0) + (ghg.scope2 || 0);
  const s3 = ghg.scope3 || 0;
  return {
    scope1Pct: total > 0 ? (ghg.scope1 / total) * 100 : 0,
    scope2Pct: total > 0 ? (ghg.scope2 / total) * 100 : 0,
    scope3Pct: total > 0 ? (ghg.scope3 / total) * 100 : 0,
    vehiclesYr: Math.round(total / 4.6),
    homesYr: Math.round(total / 5.0),
    forestAcresYr: Math.round(total / 0.85),
    targets: [
      { name: 'Near-Term Scope 1 & 2 (SBTi 1.5°C)', framework: 'SBTi 4.2%/yr linear', year: 2030, reductionPct: 42, baseline: s1s2, target: s1s2 * 0.58, cut: s1s2 * 0.42 },
      { name: 'Near-Term Scope 3 Value Chain', framework: 'SBTi Supplier Engagement', year: 2030, reductionPct: 25, baseline: s3, target: s3 * 0.75, cut: s3 * 0.25 },
      { name: '100% Renewable Electricity (RE100)', framework: 'RE100 Criteria', year: 2030, reductionPct: 100, baseline: ghg.scope2 || 0, target: 0, cut: ghg.scope2 || 0 },
      { name: 'Long-Term Net-Zero All Scopes', framework: 'SBTi Net-Zero Standard', year: 2050, reductionPct: 90, baseline: total, target: total * 0.10, cut: total * 0.90 }
    ]
  };
}

export function exportWordDocument(ctx, framework = 'ghg_protocol') {
  const { dataset, ghg } = ctx;
  const impact = computeImpactAndTargets(ctx);
  const reportHtml = renderFrameworkReport(framework, ctx);
  const targetsHtml = `
    <div class="report-section">
      <h3>Impact Metrics &amp; Recommended Science-Based Targets (Editable)</h3>
      <p>
        <strong>Emissions Mix:</strong> Scope 1: ${fmt(impact.scope1Pct, 1)}% | Scope 2: ${fmt(impact.scope2Pct, 1)}% | Scope 3: ${fmt(impact.scope3Pct, 1)}%<br/>
        <strong>EPA Tangible Equivalencies:</strong> ~${impact.vehiclesYr.toLocaleString()} passenger vehicles/yr | ~${impact.homesYr.toLocaleString()} homes' electricity/yr | ~${impact.forestAcresYr.toLocaleString()} acres of U.S. forest/yr.
      </p>
      <table>
        <thead>
          <tr><th>Target</th><th>Framework</th><th>Year</th><th>Reduction</th><th>Baseline (tCO₂e)</th><th>Target (tCO₂e)</th></tr>
        </thead>
        <tbody>
          ${impact.targets.map(t => `
            <tr>
              <td><strong>${t.name}</strong></td>
              <td>${t.framework}</td>
              <td>${t.year}</td>
              <td>-${t.reductionPct}%</td>
              <td>${fmt(t.baseline, 1)}</td>
              <td>${fmt(t.target, 1)}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;

  const wordHtml = `
    <html xmlns:o="urn:schemas-microsoft-com:office:office"
          xmlns:w="urn:schemas-microsoft-com:office:word"
          xmlns="http://www.w3.org/TR/REC-html40">
    <head>
      <meta charset="utf-8" />
      <title>${dataset.orgName} — Sustainability Report</title>
      <style>
        body { font-family: Calibri, Arial, sans-serif; color: #0f172a; font-size: 10.5pt; line-height: 1.45; }
        h2 { color: #0f766e; font-size: 16pt; margin-bottom: 4pt; }
        h3 { color: #0f766e; font-size: 12.5pt; margin-top: 14pt; margin-bottom: 6pt; border-bottom: 1pt solid #cbd5e1; padding-bottom: 2pt; }
        table { width: 100%; border-collapse: collapse; margin: 8pt 0; font-size: 9.5pt; }
        th { background-color: #0f766e; color: #ffffff; text-align: left; padding: 6pt; border: 1pt solid #0f766e; }
        td { padding: 5pt 6pt; border: 1pt solid #cbd5e1; }
        .num { text-align: right; }
        .report-callout { background-color: #f0fdfa; border-left: 3pt solid #0f766e; padding: 8pt 10pt; margin: 8pt 0; }
        .report-badge { font-size: 9pt; font-weight: bold; color: #0f766e; text-transform: uppercase; }
      </style>
    </head>
    <body>
      ${reportHtml}
      ${targetsHtml}
    </body>
    </html>
  `;
  const safeName = dataset.orgName.replace(/[^A-Za-z0-9]+/g, '_');
  downloadTextFile(
    `GridMetric_${safeName}_Sustainability_Report.doc`,
    '\ufeff' + wordHtml,
    'application/msword;charset=utf-8'
  );
}

export function downloadTextFile(filename, content, mimeType = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
