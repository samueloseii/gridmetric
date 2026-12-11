import { EMISSION_FACTORS, EGRID_SUBREGIONS, getUnitConversionFactor, resolveGridRegion } from './factors.js';

/**
 * Core GHG Inventory, Facility Scorecard, ISO 50001 EnPI Regression / CUSUM,
 * 15-Minute Interval Demand Profiler, and ECM Financial / Carbon Calculator.
 */

export function calculateGHGInventory(rows, productionRows, options = {}) {
  const {
    facilityFilter = 'ALL',
    yearFilter = 'ALL',
    egridOverride = 'SRVC',
    recPct = 0,
    method = 'location' // 'location' | 'market'
  } = options;

  const filtered = rows.filter(r => {
    if (facilityFilter !== 'ALL' && r.facility !== facilityFilter) return false;
    if (yearFilter !== 'ALL' && !String(r.period || '').startsWith(yearFilter)) return false;
    return true;
  });

  const prodFiltered = productionRows.filter(p => {
    if (facilityFilter !== 'ALL' && p.facility !== facilityFilter) return false;
    if (yearFilter !== 'ALL' && !String(p.period || '').startsWith(yearFilter)) return false;
    return true;
  });

  const egridInfo = EGRID_SUBREGIONS[egridOverride] || EGRID_SUBREGIONS.SRVC;

  let scope1 = 0;
  let scope2Location = 0;
  let scope2Market = 0;
  let scope3 = 0;
  let totalCostUsd = 0;
  let totalMmbtu = 0;
  let totalElecKwh = 0;
  let totalGasTherms = 0;
  let totalWaterKgal = 0;
  let wasteLandfillTons = 0;
  let wasteRecycledTons = 0;
  let missingRowsCount = 0;
  let unmappedRowsCount = 0;

  const byCategory = {};
  const byMonth = {};
  const byYear = {};
  const byFacility = {};
  const detailLines = {};

  filtered.forEach(row => {
    if (row.quantity === null || row.quantity === undefined || row.quantity === '' || Number.isNaN(Number(row.quantity))) {
      missingRowsCount++;
      return;
    }
    const uType = row.utility_type;
    const ef = EMISSION_FACTORS[uType];
    if (!ef) {
      unmappedRowsCount++;
      return;
    }

    // Ensure canonical quantity even if an issue is not yet resolved
    const conv = getUnitConversionFactor(uType, row.unit);
    const qty = Math.max(0, Number(row.quantity) * (conv.known ? conv.factor : 1));
    const cost = Number(row.cost_usd || 0);
    const mmbtu = qty * (ef.mmbtuPerUnit || 0);

    let tco2eLoc = 0;
    let tco2eMkt = 0;
    let appliedFactor = ef.kgCO2ePerUnit;
    let factorSource = ef.source;

    if (uType === 'electricity') {
      const resolvedCode = resolveGridRegion(row.egrid_subregion, egridInfo.code);
      const rowEgrid = EGRID_SUBREGIONS[resolvedCode] || egridInfo;
      appliedFactor = rowEgrid.kgCO2ePerKWh;
      factorSource = `${rowEgrid.source || 'EPA eGRID2023 Rev. 2'} (${rowEgrid.code})`;
      tco2eLoc = (qty * appliedFactor) / 1000;
      tco2eMkt = tco2eLoc * (1 - recPct / 100);
      totalElecKwh += qty;
    } else {
      tco2eLoc = (qty * appliedFactor) / 1000;
      tco2eMkt = tco2eLoc;
    }

    if (uType === 'natural_gas') totalGasTherms += qty;
    if (uType === 'water_sewer') totalWaterKgal += qty;
    if (uType === 'waste_landfill') wasteLandfillTons += qty;
    if (uType === 'waste_recycled') wasteRecycledTons += qty;

    const activeEmissions = method === 'market' ? tco2eMkt : tco2eLoc;

    if (ef.scope === 'Scope 1') scope1 += tco2eLoc;
    else if (ef.scope === 'Scope 2') {
      scope2Location += tco2eLoc;
      scope2Market += tco2eMkt;
    } else if (ef.scope === 'Scope 3') scope3 += tco2eLoc;

    totalCostUsd += cost;
    totalMmbtu += mmbtu;

    // Category aggregation
    const catKey = `${ef.scope} — ${ef.label}`;
    if (!byCategory[catKey]) {
      byCategory[catKey] = { key: catKey, scope: ef.scope, label: ef.label, tco2e: 0, cost: 0 };
    }
    byCategory[catKey].tco2e += activeEmissions;
    byCategory[catKey].cost += cost;

    // Detailed ledger aggregation by utility_type
    if (!detailLines[uType]) {
      detailLines[uType] = {
        utility_type: uType,
        label: ef.label,
        scope: ef.scope,
        category: ef.category,
        unit: ef.canonicalUnit,
        quantity: 0,
        cost: 0,
        mmbtu: 0,
        factor: appliedFactor,
        factorSource,
        tco2eLocation: 0,
        tco2eMarket: 0
      };
    }
    detailLines[uType].quantity += qty;
    detailLines[uType].cost += cost;
    detailLines[uType].mmbtu += mmbtu;
    detailLines[uType].tco2eLocation += tco2eLoc;
    detailLines[uType].tco2eMarket += tco2eMkt;

    // Monthly & Yearly aggregation
    const p = row.period || 'Unknown';
    const yr = String(p).slice(0, 4);
    if (/^\d{4}$/.test(yr)) {
      byYear[yr] = (byYear[yr] || 0) + activeEmissions;
    }
    if (!byMonth[p]) {
      byMonth[p] = { period: p, scope1: 0, scope2: 0, scope3: 0, total: 0, cost: 0, elecKwh: 0, gasTherms: 0 };
    }
    if (ef.scope === 'Scope 1') byMonth[p].scope1 += tco2eLoc;
    if (ef.scope === 'Scope 2') byMonth[p].scope2 += activeEmissions;
    if (ef.scope === 'Scope 3') byMonth[p].scope3 += tco2eLoc;
    byMonth[p].total += activeEmissions;
    byMonth[p].cost += cost;
    if (uType === 'electricity') byMonth[p].elecKwh += qty;
    if (uType === 'natural_gas') byMonth[p].gasTherms += qty;

    // Facility aggregation
    const f = row.facility || 'Unknown';
    if (!byFacility[f]) {
      byFacility[f] = {
        facility: f,
        scope1: 0,
        scope2: 0,
        scope3: 0,
        total: 0,
        cost: 0,
        mmbtu: 0,
        elecKwh: 0,
        gasTherms: 0,
        waterKgal: 0,
        wasteLandfill: 0,
        wasteRecycled: 0,
        production: 0,
        prodUnit: ''
      };
    }
    if (ef.scope === 'Scope 1') byFacility[f].scope1 += tco2eLoc;
    if (ef.scope === 'Scope 2') byFacility[f].scope2 += activeEmissions;
    if (ef.scope === 'Scope 3') byFacility[f].scope3 += tco2eLoc;
    byFacility[f].total += activeEmissions;
    byFacility[f].cost += cost;
    byFacility[f].mmbtu += mmbtu;
    if (uType === 'electricity') byFacility[f].elecKwh += qty;
    if (uType === 'natural_gas') byFacility[f].gasTherms += qty;
    if (uType === 'water_sewer') byFacility[f].waterKgal += qty;
    if (uType === 'waste_landfill') byFacility[f].wasteLandfill += qty;
    if (uType === 'waste_recycled') byFacility[f].wasteRecycled += qty;
  });

  // Attach production totals to facilities
  let totalProduction = 0;
  let prodUnit = 'units';
  prodFiltered.forEach(pr => {
    totalProduction += Number(pr.production_units || 0);
    prodUnit = pr.unit || prodUnit;
    if (byFacility[pr.facility]) {
      byFacility[pr.facility].production += Number(pr.production_units || 0);
      byFacility[pr.facility].prodUnit = pr.unit || prodUnit;
    }
  });

  const activeScope2 = method === 'market' ? scope2Market : scope2Location;
  const totalTco2eLocation = scope1 + scope2Location + scope3;
  const totalTco2eMarket = scope1 + scope2Market + scope3;
  const totalTco2e = method === 'market' ? totalTco2eMarket : totalTco2eLocation;

  const totalWaste = wasteLandfillTons + wasteRecycledTons;
  const wasteDiversionPct = totalWaste > 0 ? (wasteRecycledTons / totalWaste) * 100 : 0;

  // Automatic Base-Year vs Reporting-Year YoY change when 2+ years exist
  const yearsSorted = Object.keys(byYear).sort();
  let yoy = null;
  if (yearsSorted.length >= 2) {
    const baseYear = yearsSorted[0];
    const latestYear = yearsSorted[yearsSorted.length - 1];
    const baseTco2e = byYear[baseYear];
    const latestTco2e = byYear[latestYear];
    const changePct = baseTco2e > 0 ? ((latestTco2e - baseTco2e) / baseTco2e) * 100 : 0;
    yoy = { baseYear, latestYear, baseTco2e, latestTco2e, changePct };
  }

  return {
    scope1,
    scope2: activeScope2,
    scope2Location,
    scope2Market,
    scope3,
    totalTco2e,
    totalTco2eLocation,
    totalTco2eMarket,
    missingRowsCount,
    unmappedRowsCount,
    yoy,
    totalCostUsd,
    totalMmbtu,
    totalElecKwh,
    totalGasTherms,
    totalWaterKgal,
    wasteLandfillTons,
    wasteRecycledTons,
    wasteDiversionPct,
    totalProduction,
    prodUnit,
    carbonIntensity: totalProduction > 0 ? (totalTco2e * 1000) / totalProduction : 0, // kgCO2e / unit
    energyIntensity: totalProduction > 0 ? totalElecKwh / totalProduction : 0, // kWh / unit
    egridInfo,
    recPct,
    method,
    categories: Object.values(byCategory).sort((a, b) => b.tco2e - a.tco2e),
    monthly: Object.values(byMonth).sort((a, b) => a.period.localeCompare(b.period)),
    facilities: Object.values(byFacility).sort((a, b) => b.total - a.total),
    detailLines: Object.values(detailLines).sort((a, b) => a.scope.localeCompare(b.scope) || b.tco2eLocation - a.tco2eLocation)
  };
}

/**
 * ISO 50001 EnPI Ordinary Least Squares (OLS) Linear Regression + CUSUM drift
 * Models Monthly Electricity (kWh) as a function of Production Output.
 */
export function calculateEnPIRegression(rows, productionRows, facilityFilter = 'ALL') {
  // Aggregate monthly electricity & production across selected facility(ies)
  const elecByPeriod = {};
  rows.forEach(r => {
    if (r.utility_type !== 'electricity') return;
    if (facilityFilter !== 'ALL' && r.facility !== facilityFilter) return;
    const conv = getUnitConversionFactor('electricity', r.unit);
    const kwh = Math.max(0, Number(r.quantity) * (conv.known ? conv.factor : 1));
    elecByPeriod[r.period] = (elecByPeriod[r.period] || 0) + kwh;
  });

  const prodByPeriod = {};
  let prodUnit = 'units';
  productionRows.forEach(p => {
    if (facilityFilter !== 'ALL' && p.facility !== facilityFilter) return;
    prodByPeriod[p.period] = (prodByPeriod[p.period] || 0) + Number(p.production_units || 0);
    prodUnit = p.unit || prodUnit;
  });

  const periods = Object.keys(elecByPeriod).filter(p => prodByPeriod[p] > 0).sort();
  if (periods.length < 3) {
    return { valid: false, points: [], cusum: [], r2: 0, slope: 0, intercept: 0, prodUnit };
  }

  // Fit baseline on first 12 months (or all if <= 12) so H2 drift shows up clearly in CUSUM
  const baselineSlice = periods.slice(0, Math.min(12, periods.length));
  const xs = baselineSlice.map(p => prodByPeriod[p]);
  const ys = baselineSlice.map(p => elecByPeriod[p]);

  const n = xs.length;
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;

  let num = 0, den = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i] - meanX) * (ys[i] - meanY);
    den += (xs[i] - meanX) * (xs[i] - meanX);
  }
  const slope = den !== 0 ? num / den : 0;
  const intercept = meanY - slope * meanX;

  // Compute R^2 across baseline
  let ssRes = 0, ssTot = 0;
  for (let i = 0; i < n; i++) {
    const pred = intercept + slope * xs[i];
    ssRes += Math.pow(ys[i] - pred, 2);
    ssTot += Math.pow(ys[i] - meanY, 2);
  }
  const r2 = ssTot > 0 ? Math.max(0, 1 - ssRes / ssTot) : 0;

  let runningCusum = 0;
  const points = [];
  const cusum = [];
  periods.forEach(p => {
    const x = prodByPeriod[p];
    const actual = elecByPeriod[p];
    const expected = intercept + slope * x;
    const diff = actual - expected;
    runningCusum += diff;
    points.push({ period: p, x, actual: Math.round(actual), expected: Math.round(expected), diff: Math.round(diff) });
    cusum.push({ period: p, value: Math.round(runningCusum), monthlyDiff: Math.round(diff) });
  });

  const finalCusum = cusum[cusum.length - 1]?.value || 0;

  return {
    valid: true,
    slope,
    intercept,
    r2,
    prodUnit,
    points,
    cusum,
    finalCusum,
    driftDetected: finalCusum > meanY * 0.15
  };
}

/**
 * 15-Minute Interval Demand & Load Factor Profiler
 */
export function analyzeIntervalProfile(intervalData, demandRate = 18.5) {
  if (!intervalData || !intervalData.length) {
    return { peakKw: 0, avgKw: 0, baseloadKw: 0, loadFactorPct: 0, baseloadPct: 0, estAnnualDemandCost: 0 };
  }
  const kws = intervalData.map(p => p.kw);
  const peakKw = Math.max(...kws);
  const avgKw = kws.reduce((a, b) => a + b, 0) / kws.length;
  const weekendPts = intervalData.filter(p => p.isWeekend || p.hour < 5 || p.hour >= 22);
  const baseloadKw = weekendPts.length
    ? weekendPts.reduce((a, p) => a + p.kw, 0) / weekendPts.length
    : Math.min(...kws);
  const loadFactorPct = peakKw > 0 ? (avgKw / peakKw) * 100 : 0;
  const baseloadPct = peakKw > 0 ? (baseloadKw / peakKw) * 100 : 0;
  const estAnnualDemandCost = peakKw * demandRate * 12;

  return {
    peakKw: Math.round(peakKw),
    avgKw: Math.round(avgKw),
    baseloadKw: Math.round(baseloadKw),
    loadFactorPct,
    baseloadPct,
    estAnnualDemandCost
  };
}

/**
 * Evaluate Engineering Savings Projects (ECMs):
 * Simple Payback, 10-yr NPV (8% discount), Annual Carbon Reduction, Abatement Cost.
 */
export function evaluateProjects(projects, egridCode = 'SRVC') {
  const egridFactor = (EGRID_SUBREGIONS[egridCode] || EGRID_SUBREGIONS.SRVC).kgCO2ePerKWh;
  const gasFactor = EMISSION_FACTORS.natural_gas.kgCO2ePerUnit;
  const r410aFactor = EMISSION_FACTORS.refrigerant_r410a.kgCO2ePerUnit;
  const discountRate = 0.08;
  const years = 10;
  const pvFactor = (1 - Math.pow(1 + discountRate, -years)) / discountRate; // ~6.7101

  const evaluated = projects.map(p => {
    const elecRate = Number(p.utilityRate || 0.092);
    const gasRate = p.category === 'Natural Gas' ? Number(p.utilityRate || 0.90) : 0.90;
    const demandRate = Number(p.demandRate || 18.0);

    const annualElecSavingsUsd = Number(p.annualKwhSaved || 0) * (p.category === 'Natural Gas' ? 0.092 : elecRate);
    const annualGasSavingsUsd = Number(p.annualThermsSaved || 0) * gasRate;
    const annualDemandSavingsUsd = Number(p.annualPeakKwReduced || 0) * demandRate * 12;
    const annualRefrigSavingsUsd = Number(p.annualRefrigLbsSaved || 0) * 40; // ~$40/lb service+recharge

    const annualSavingsUsd = annualElecSavingsUsd + annualGasSavingsUsd + annualDemandSavingsUsd + annualRefrigSavingsUsd;

    const annualCarbonTco2e =
      (Number(p.annualKwhSaved || 0) * egridFactor +
       Number(p.annualThermsSaved || 0) * gasFactor +
       Number(p.annualRefrigLbsSaved || 0) * r410aFactor) / 1000;

    const capex = Number(p.capex || 0);
    const paybackYears = annualSavingsUsd > 0 ? capex / annualSavingsUsd : Infinity;
    const npv10yr = annualSavingsUsd * pvFactor - capex;
    const roiPct = capex > 0 ? (annualSavingsUsd / capex) * 100 : 0;
    // Lifetime abatement cost ($ / tCO2e): negative = net financial savings per ton abated
    const abatementCost = annualCarbonTco2e > 0 ? (capex - annualSavingsUsd * years) / (annualCarbonTco2e * years) : 0;

    return {
      ...p,
      annualSavingsUsd,
      annualCarbonTco2e,
      paybackYears,
      npv10yr,
      roiPct,
      abatementCost
    };
  });

  const totals = {
    totalCapex: evaluated.reduce((s, p) => s + Number(p.capex || 0), 0),
    totalAnnualSavingsUsd: evaluated.reduce((s, p) => s + p.annualSavingsUsd, 0),
    totalAnnualCarbonTco2e: evaluated.reduce((s, p) => s + p.annualCarbonTco2e, 0),
    totalNpv10yr: evaluated.reduce((s, p) => s + p.npv10yr, 0),
    portfolioPayback: 0
  };
  totals.portfolioPayback = totals.totalAnnualSavingsUsd > 0
    ? totals.totalCapex / totals.totalAnnualSavingsUsd
    : 0;

  return { projects: evaluated, totals };
}
