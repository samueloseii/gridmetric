# GridMetric — Industrial Energy, Sustainability & Power Query Platform

**GridMetric** is a browser-based energy engineering, GHG accounting, and Excel Power Query (M) automation tool built for complex industrial manufacturing and healthcare facilities. It turns messy, incomplete utility and environmental records into audit-ready sustainability reports, ISO 50001 baselines, engineering savings business cases, and ready-to-run Excel Power Query connectors.

**Live App:** https://samueloseii.github.io/gridmetric/

---

## 4-Step Guided Workflow

1. **Upload & Clean Data:** Drop any client `.csv` or `.xlsx` utility spreadsheet into the interactive **Column Mapper** (auto-matches custom headers like `Bill_Date`, `Site_Name`, `Usage`, `UOM`, `Charges`) and replace the workspace with your own client data—or explore the built-in manufacturing and healthcare datasets.
2. **AI Analyst & Calculators:** Review automated data-driven insights and chat with the **AI Sustainability & Power Query Copilot** (runs instantly in-browser with zero setup, with optional OpenAI or Anthropic API key support for live LLM analysis) alongside interactive Scope 1/2/3 GHG and ISO 50001 calculators.
3. **Power Query (M) Studio:** Copy or download 5 dynamically generated Excel Power Query (M) scripts tailored to your uploaded column names and eGRID subregion, with a step-by-step plain-English & Excel ribbon guide.
4. **Reports & Download:** Export print-ready multi-framework PDF reports (GHG Protocol, ISO 50001, ISO 14001, Executive Savings), a clean 8-sheet `.xlsx` Excel workbook to continue working in Excel, `.pq` M scripts, and a JSON audit package.

---

## Core Capabilities

### 1. Messy Data Ingestion & Reconciliation
- Drag-and-drop **CSV and Excel (`.xlsx`)** upload for electricity, natural gas, propane, diesel, water/sewer, fugitive refrigerants (R-410A, R-134a), waste streams, and production logs.
- Automated 6-rule pre-audit quality engine:
  - Duplicate utility bill detection
  - Mixed unit normalization (`MWh → kWh`, `CCF / MCF → therms`, `gal → kgal`, `kg → lbs`)
  - Missing billing period gap detection & adjacent-month imputation
  - Negative meter reading correction
  - Facility name typo & whitespace standardization
  - Statistical outlier detection (`|z| > 2.5σ`)
- Every resolution writes a timestamped entry to an **immutable Audit Trail**.

### 2. GHG Protocol Inventory Calculator (Scope 1, 2 & 3)
- Embedded **US EPA GHG Emission Factors Hub (2024)**, **EPA eGRID2022** subregions (`SRVC`, `RFCW`, `ERCT`, `CAMX`, `NEWE`, etc.), **EPA WARM v16**, and **IPCC AR6 GWP** values.
- Full **Scope 2 Dual Reporting** (Location-Based via eGRID subregion + Market-Based with interactive REC / renewable electricity % slider).

### 3. Engineering Analysis & Energy Savings (ISO 50001 / EnPI)
- **Energy Baseline & OLS Regression:** Models monthly electricity consumption against production output (`kWh = a + b × Production`) with $R^2$ fit.
- **CUSUM Performance Drift Tracking:** Cumulative sum of `(Actual − Expected Baseline)` to detect operational drift.
- **15-Minute Interval Demand Profiler:** Evaluates peak demand (kW), load factor (%), and off-hours/weekend baseload ratios to uncover compressed air leaks and demand-charge shaving opportunities.
- **ECM Project Portfolio:** Models CapEx, annual cost savings, simple payback, 10-year NPV (8% discount rate), annual carbon reduction (`tCO₂e/yr`), and carbon abatement cost (`$/tCO₂e`), with interactive project creation.

### 4. Excel Power Query (M) Connector & Learning Studio
- Dynamically generates **5 production-ready Power Query (M) scripts** tailored to the active dataset and eGRID subregion:
  1. `01_Ingest_And_Combine_Folder.pq` — Automated folder ingestion preserving source filenames
  2. `02_Clean_And_Reconcile_Data.pq` — Unit normalization, typo cleanup, and deduplication
  3. `03_EPA_Emission_Factors_Table.pq` — Self-contained EPA/eGRID lookup table in M
  4. `04_Calculate_GHG_Inventory.pq` — Relational `Table.NestedJoin` for Scope 1/2/3 & MMBtu
  5. `05_ISO50001_Monthly_EnPI.pq` — Facility × Month rollup ready for Excel PivotTables
- Includes a step-by-step plain-English translation mapping every M function to its Excel ribbon action.

### 5. Multi-Framework Sustainability Reports & Exports
- Instant switching between 4 audit-ready reports:
  - **GHG Protocol Corporate Standard Inventory Report**
  - **ISO 50001:2018 Energy Management (EnPI & Baseline) Report**
  - **ISO 14001:2015 Environmental Performance (Water, Waste & Refrigerants) Report**
  - **Executive Cost & Carbon Savings Business Case**
- Exports:
  - **Print-ready PDF** report
  - **8-Sheet Excel Workbook (`.xlsx`)** containing executive summary, reconciled ledger, data quality log, GHG inventory, facility scorecard, ECM projects, Power Query M code, and audit trail
  - **`.pq` Power Query M bundle**
  - **JSON Assurance & Audit Package**

---

## Running Locally

No build step is required. Serve the repository root with any static HTTP server:

```bash
python3 -m http.server 8080
```

Then open `http://localhost:8080` in your browser.
