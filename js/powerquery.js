import { EGRID_SUBREGIONS, EMISSION_FACTORS, FACTOR_METADATA } from './factors.js';

/**
 * Generates 5 dynamically parameterized, syntactically valid Excel Power Query (M)
 * scripts tailored to the active dataset, plus step-by-step plain-English explanations.
 */
export function generatePowerQuerySuite(dataset, options = {}) {
  const egridCode = options.egridOverride || dataset.egridDefault || 'SRVC';
  const egrid = EGRID_SUBREGIONS[egridCode] || EGRID_SUBREGIONS.SRVC;
  const recPct = Number(options.recPct || 0);
  const orgSlug = dataset.orgName.replace(/[^A-Za-z0-9]+/g, '_');
  const firstFac = dataset.facilities[0] || 'Raleigh Life Sciences Plant';
  const colMap = options.columnMapping || null;

  // Build optional Table.RenameColumns snippet if user uploaded custom column headers
  const renamePairs = colMap
    ? Object.entries(colMap)
        .filter(([canonical, raw]) => raw && raw !== canonical)
        .map(([canonical, raw]) => `            {"${raw}", "${canonical}"}`)
    : [];
  const renameBlock = renamePairs.length
    ? `\n    // 5b. Standardize uploaded client column headers to canonical schema\n    StandardizedHeaders = Table.RenameColumns(\n        ExpandedData,\n        {\n${renamePairs.join(',\n')}\n        },\n        MissingField.Ignore\n    ),\n`
    : '';
  const typeSourceStep = renamePairs.length ? 'StandardizedHeaders' : 'ExpandedData';

  const q1 = {
    id: '01_Ingest_And_Combine_Folder',
    filename: '01_Ingest_And_Combine_Folder.pq',
    shortTitle: '01. Folder Ingestion',
    description: `Connects to a local/SharePoint folder of monthly utility CSV bills for ${dataset.orgName}, filters hidden files, promotes headers${renamePairs.length ? ', renames your uploaded columns automatically,' : ''} and preserves SourceFileName for audit traceability.`,
    code: `// Query Name: 01_Ingest_And_Combine_Folder
// Client: ${dataset.orgName}
// Purpose: Auto-ingest and stack all monthly utility CSVs from a client folder
let
    // 1. Point to your local or OneDrive/SharePoint synced client data folder
    FolderPath = "C:\\SustainabilityData\\${orgSlug}\\RawBills\\",
    Source = Folder.Files(FolderPath),

    // 2. Keep only visible .csv files (ignore temp ~$ files or subfolders)
    FilteredCSV = Table.SelectRows(
        Source,
        each Text.Lower([Extension]) = ".csv" and not Text.StartsWith([Name], "~$")
    ),

    // 3. Parse each CSV binary while keeping the original filename for the audit trail
    ParsedTables = Table.AddColumn(
        FilteredCSV,
        "ParsedData",
        each Table.PromoteHeaders(
            Csv.Document([Content], [Delimiter=",", Encoding=65001, QuoteStyle=QuoteStyle.Csv]),
            [PromoteAllScalars=true]
        )
    ),

    // 4. Keep only SourceFile and ParsedData columns before expanding
    SelectedCols = Table.SelectColumns(ParsedTables, {"Name", "ParsedData"}),
    RenamedSource = Table.RenameColumns(SelectedCols, {{"Name", "source_file"}}),

    // 5. Dynamically expand all columns from the stacked files
    ColumnNames = Table.ColumnNames(RenamedSource{0}[ParsedData]),
    ExpandedData = Table.ExpandTableColumn(RenamedSource, "ParsedData", ColumnNames),${renameBlock}
    // 6. Enforce core data types safely
    TypedTable = Table.TransformColumnTypes(
        ${typeSourceStep},
        {
            {"period", type text},
            {"facility", type text},
            {"utility_type", type text},
            {"quantity", type number},
            {"unit", type text},
            {"cost_usd", Currency.Type}
        }
    )
in
    TypedTable`,
    steps: [
      { step: 'Source', fn: 'Folder.Files()', meaning: 'Lists every file inside the client utility bills folder (no manual copy-pasting each month).', excelUI: 'Data → Get Data → From File → From Folder' },
      { step: 'FilteredCSV', fn: 'Table.SelectRows()', meaning: 'Excludes temporary Excel lock files (~$) and non-CSV documents.', excelUI: 'Click Extension column dropdown → Text Filters → Equals ".csv"' },
      { step: 'ParsedTables', fn: 'Csv.Document() + Table.PromoteHeaders()', meaning: 'Reads each CSV file into a nested table and promotes Row 1 to column headers.', excelUI: 'Add Column → Custom Column' },
      { step: 'ExpandedData', fn: 'Table.ExpandTableColumn()', meaning: 'Stacks all monthly/facility files into one master table while preserving source_file.', excelUI: 'Click double-arrow expand icon on ParsedData column' },
      { step: 'TypedTable', fn: 'Table.TransformColumnTypes()', meaning: 'Sets numeric, currency, and text types so downstream math never breaks.', excelUI: 'Home → Data Type dropdown on each column' }
    ]
  };

  const q2 = {
    id: '02_Clean_And_Reconcile_Data',
    filename: '02_Clean_And_Reconcile_Data.pq',
    shortTitle: '02. Clean & Reconcile',
    description: 'Standardizes facility typos/whitespace, fixes negative meter errors, converts mixed units (MWh→kWh, CCF→therms, gal→kgal), and removes duplicate utility bills.',
    code: `// Query Name: 02_Clean_And_Reconcile_Data
// References: 01_Ingest_And_Combine_Folder
// Purpose: Reconcile messy client bills into canonical units with audit flags
let
    Source = #"01_Ingest_And_Combine_Folder",

    // 1. Trim whitespace & fix known facility name typos
    TrimmedText = Table.TransformColumns(
        Source,
        {
            {"facility", Text.Trim, type text},
            {"utility_type", each Text.Lower(Text.Trim(_)), type text},
            {"unit", each Text.Lower(Text.Trim(_)), type text}
        }
    ),
    FixedFacilityNames = Table.ReplaceValue(
        TrimmedText,
        "Raliegh Life Sciences Plant",
        "${firstFac}",
        Replacer.ReplaceText,
        {"facility"}
    ),

    // 2. Flag & correct negative meter sign errors
    AddedQualityFlag = Table.AddColumn(
        FixedFacilityNames,
        "data_quality_flag",
        each if [quantity] < 0 then "Corrected Negative Reading"
             else if ([utility_type] = "electricity" and [unit] = "mwh")
                  or ([utility_type] = "natural_gas" and [unit] = "ccf")
             then "Unit Converted"
             else "Verified",
        type text
    ),
    AbsQuantity = Table.TransformColumns(
        AddedQualityFlag,
        {{"quantity", Number.Abs, type number}}
    ),

    // 3. Convert mixed units into canonical engineering units
    NormalizedQuantity = Table.AddColumn(
        AbsQuantity,
        "canonical_quantity",
        each if [utility_type] = "electricity" and [unit] = "mwh" then [quantity] * 1000
             else if [utility_type] = "natural_gas" and [unit] = "ccf" then [quantity] * 1.037
             else if [utility_type] = "natural_gas" and [unit] = "mcf" then [quantity] * 10.37
             else if [utility_type] = "water_sewer" and [unit] = "gal" then [quantity] / 1000
             else [quantity],
        type number
    ),
    CanonicalUnit = Table.AddColumn(
        NormalizedQuantity,
        "canonical_unit",
        each if [utility_type] = "electricity" then "kWh"
             else if [utility_type] = "natural_gas" then "therms"
             else if [utility_type] = "water_sewer" then "kgal"
             else if [utility_type] = "propane" or [utility_type] = "diesel" then "gal"
             else [unit],
        type text
    ),

    // 4. Deduplicate identical bills (same period, facility, utility, quantity)
    Deduplicated = Table.Distinct(
        CanonicalUnit,
        {"period", "facility", "utility_type", "canonical_quantity"}
    )
in
    Deduplicated`,
    steps: [
      { step: 'TrimmedText', fn: 'Text.Trim() + Text.Lower()', meaning: 'Strips trailing spaces and normalizes casing so joins and PivotTables never split categories.', excelUI: 'Transform → Format → Trim / Lowercase' },
      { step: 'FixedFacilityNames', fn: 'Table.ReplaceValue()', meaning: 'Corrects recurring vendor billing typos into canonical master site names.', excelUI: 'Transform → Replace Values' },
      { step: 'AddedQualityFlag', fn: 'Table.AddColumn()', meaning: 'Tags every modified row ("Unit Converted", "Corrected Negative Reading") for third-party audit trails.', excelUI: 'Add Column → Conditional Column' },
      { step: 'NormalizedQuantity', fn: 'Table.AddColumn()', meaning: 'Converts MWh→kWh (×1000), CCF→therms (×1.037), and gal→kgal (÷1000) automatically.', excelUI: 'Add Column → Custom Column' },
      { step: 'Deduplicated', fn: 'Table.Distinct()', meaning: 'Prevents double-counting when clients resend revised billing files.', excelUI: 'Select key columns → Home → Remove Rows → Remove Duplicates' }
    ]
  };

  const q3 = {
    id: '03_EPA_Emission_Factors_Table',
    filename: '03_EPA_Emission_Factors_Table.pq',
    shortTitle: '03. EPA Factor Lookup',
    description: `Self-contained EPA GHG Hub 2024 & eGRID2022 (${egrid.code}) emission factor lookup table directly in Power Query—no fragile VLOOKUP sheets.`,
    code: `// Query Name: 03_EPA_Emission_Factors_Table
// Source: ${FACTOR_METADATA.version}
// Active eGRID Subregion: ${egrid.code} — ${egrid.name}
let
    Source = #table(
        type table [
            utility_type = text,
            scope = text,
            category = text,
            canonical_unit = text,
            kg_co2e_per_unit = number,
            mmbtu_per_unit = number,
            factor_source = text
        ],
        {
            {"electricity",       "Scope 2", "Purchased Electricity",        "kWh",        ${egrid.kgCO2ePerKWh}, 0.003412, "EPA eGRID2022 (${egrid.code})"},
            {"natural_gas",       "Scope 1", "Stationary Combustion",        "therms",     ${EMISSION_FACTORS.natural_gas.kgCO2ePerUnit}, 0.100000, "EPA GHG Hub 2024"},
            {"propane",           "Scope 1", "Stationary/Mobile Combustion", "gal",        ${EMISSION_FACTORS.propane.kgCO2ePerUnit}, 0.091500, "EPA GHG Hub 2024"},
            {"diesel",            "Scope 1", "Mobile / Backup Generation",   "gal",        ${EMISSION_FACTORS.diesel.kgCO2ePerUnit}, 0.138000, "EPA GHG Hub 2024"},
            {"refrigerant_r410a", "Scope 1", "Fugitive Emissions",           "lbs",        ${EMISSION_FACTORS.refrigerant_r410a.kgCO2ePerUnit}, 0.000000, "EPA / IPCC GWP (2,088)"},
            {"refrigerant_r134a", "Scope 1", "Fugitive Emissions",           "lbs",        ${EMISSION_FACTORS.refrigerant_r134a.kgCO2ePerUnit}, 0.000000, "IPCC AR6 GWP (1,530)"},
            {"water_sewer",       "Scope 3", "Water & Wastewater Treatment", "kgal",       ${EMISSION_FACTORS.water_sewer.kgCO2ePerUnit}, 0.000000, "EPA / DEFRA Water"},
            {"waste_landfill",    "Scope 3", "Waste Generated in Ops",       "short_tons", ${EMISSION_FACTORS.waste_landfill.kgCO2ePerUnit}, 0.000000, "EPA WARM v16 Landfill"},
            {"waste_recycled",    "Scope 3", "Waste Generated in Ops",       "short_tons", ${EMISSION_FACTORS.waste_recycled.kgCO2ePerUnit}, 0.000000, "EPA GHG Hub Recycled"}
        }
    )
in
    Source`,
    steps: [
      { step: 'Source', fn: '#table()', meaning: 'Creates an embedded, version-controlled reference table of EPA GHG Hub & eGRID factors right inside the workbook.', excelUI: 'Home → Enter Data (or Blank Query)' },
      { step: 'Typed Schema', fn: 'type table [...]', meaning: 'Explicitly defines column types so merges with utility data never fail due to text/number mismatches.', excelUI: 'Automatic in M #table() declaration' }
    ]
  };

  const q4 = {
    id: '04_Calculate_GHG_Inventory',
    filename: '04_Calculate_GHG_Inventory.pq',
    shortTitle: '04. GHG Inventory Calc',
    description: `Joins reconciled utility data with EPA factors via Table.NestedJoin to calculate Scope 1, Scope 2 (Location & Market with ${recPct}% RECs), Scope 3 tCO2e, and MMBtu.`,
    code: `// Query Name: 04_Calculate_GHG_Inventory
// References: 02_Clean_And_Reconcile_Data, 03_EPA_Emission_Factors_Table
// Output: Load to Excel Table / Data Model for Executive Dashboards
let
    UtilityData = #"02_Clean_And_Reconcile_Data",
    FactorTable = #"03_EPA_Emission_Factors_Table",
    REC_Share = ${(recPct / 100).toFixed(2)}, // ${recPct}% Renewable Electricity Certificates

    // 1. Left-outer join utility ledger to EPA emission factors on utility_type
    MergedFactors = Table.NestedJoin(
        UtilityData,
        {"utility_type"},
        FactorTable,
        {"utility_type"},
        "EPA",
        JoinKind.LeftOuter
    ),
    ExpandedFactors = Table.ExpandTableColumn(
        MergedFactors,
        "EPA",
        {"scope", "category", "kg_co2e_per_unit", "mmbtu_per_unit", "factor_source"}
    ),

    // 2. Calculate Location-Based Emissions (metric tons CO2e)
    AddedLocationTCO2e = Table.AddColumn(
        ExpandedFactors,
        "tco2e_location",
        each Number.Round(([canonical_quantity] * [kg_co2e_per_unit]) / 1000, 4),
        type number
    ),

    // 3. Calculate Market-Based Emissions (applies REC % to Scope 2 electricity)
    AddedMarketTCO2e = Table.AddColumn(
        AddedLocationTCO2e,
        "tco2e_market",
        each if [utility_type] = "electricity"
             then Number.Round([tco2e_location] * (1 - REC_Share), 4)
             else [tco2e_location],
        type number
    ),

    // 4. Calculate Site Energy in MMBtu (for ISO 50001 & Energy Intensity)
    AddedMMBtu = Table.AddColumn(
        AddedMarketTCO2e,
        "energy_mmbtu",
        each Number.Round([canonical_quantity] * [mmbtu_per_unit], 2),
        type number
    ),

    // 5. Extract Reporting Year for PivotTable slicing
    AddedYear = Table.AddColumn(
        AddedMMBtu,
        "reporting_year",
        each Text.Start([period], 4),
        type text
    )
in
    AddedYear`,
    steps: [
      { step: 'MergedFactors', fn: 'Table.NestedJoin()', meaning: 'Replaces slow Excel VLOOKUP/XLOOKUP formulas with a fast relational Left Outer Join.', excelUI: 'Home → Combine → Merge Queries' },
      { step: 'ExpandedFactors', fn: 'Table.ExpandTableColumn()', meaning: 'Pulls Scope, Category, kg CO2e/unit, MMBtu/unit, and Factor Source into each transaction row.', excelUI: 'Click expand icon on merged EPA column' },
      { step: 'AddedLocationTCO2e', fn: 'Table.AddColumn()', meaning: 'Computes metric tons CO2e = (Canonical Quantity × Emission Factor) ÷ 1,000.', excelUI: 'Add Column → Custom Column' },
      { step: 'AddedMarketTCO2e', fn: 'Table.AddColumn()', meaning: 'Supports GHG Protocol dual reporting by applying renewable electricity (REC) share to Scope 2.', excelUI: 'Add Column → Custom Column' },
      { step: 'AddedMMBtu', fn: 'Table.AddColumn()', meaning: 'Normalizes electricity and fuels into common thermal energy units (MMBtu) for ISO 50001.', excelUI: 'Add Column → Custom Column' }
    ]
  };

  const q5 = {
    id: '05_ISO50001_Monthly_EnPI',
    filename: '05_ISO50001_Monthly_EnPI.pq',
    shortTitle: '05. ISO 50001 EnPI Rollup',
    description: 'Groups monthly GHG & energy by Facility and Period, ready to join with Production Output for ISO 50001 EnPI intensity and regression dashboards.',
    code: `// Query Name: 05_ISO50001_Monthly_EnPI
// References: 04_Calculate_GHG_Inventory
// Output: Facility × Month summary table for PivotCharts & Baseline Regression
let
    Source = #"04_Calculate_GHG_Inventory",

    // 1. Group by reporting_year, period, and facility
    MonthlySummary = Table.Group(
        Source,
        {"reporting_year", "period", "facility"},
        {
            {"Total_tCO2e_Location", each List.Sum([tco2e_location]), type number},
            {"Total_tCO2e_Market",   each List.Sum([tco2e_market]),   type number},
            {"Scope1_tCO2e",         each List.Sum(Table.SelectRows(_, each [scope] = "Scope 1")[tco2e_location]), type number},
            {"Scope2_tCO2e",         each List.Sum(Table.SelectRows(_, each [scope] = "Scope 2")[tco2e_location]), type number},
            {"Scope3_tCO2e",         each List.Sum(Table.SelectRows(_, each [scope] = "Scope 3")[tco2e_location]), type number},
            {"Total_Energy_MMBtu",   each List.Sum([energy_mmbtu]),   type number},
            {"Total_Utility_Cost",   each List.Sum([cost_usd]),       Currency.Type},
            {"Reconciled_Row_Count", each Table.RowCount(_),          Int64.Type}
        }
    ),

    // 2. Replace null scope sums with 0 for clean Excel charting
    ReplacedNulls = Table.ReplaceValue(
        MonthlySummary,
        null,
        0,
        Replacer.ReplaceValue,
        {"Scope1_tCO2e", "Scope2_tCO2e", "Scope3_tCO2e"}
    ),

    // 3. Sort chronologically by Facility and Period
    SortedOutput = Table.Sort(
        ReplacedNulls,
        {{"facility", Order.Ascending}, {"period", Order.Ascending}}
    )
in
    SortedOutput`,
    steps: [
      { step: 'MonthlySummary', fn: 'Table.Group()', meaning: 'Aggregates raw utility lines into clean Facility × Month KPIs (Scope 1/2/3, MMBtu, Spend).', excelUI: 'Transform → Group By (Advanced)' },
      { step: 'ReplacedNulls', fn: 'Table.ReplaceValue()', meaning: 'Converts empty scope sums to 0 so Excel charts and YoY formulas never show #VALUE!.', excelUI: 'Transform → Replace Values (null → 0)' },
      { step: 'SortedOutput', fn: 'Table.Sort()', meaning: 'Orders chronologically for time-series trendlines and ISO 50001 CUSUM tracking.', excelUI: 'Click Period column dropdown → Sort Ascending' }
    ]
  };

  return [q1, q2, q3, q4, q5];
}
