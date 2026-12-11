/**
 * Realistic multi-facility industrial & healthcare datasets with intentional
 * messy-data anomalies (duplicates, unit mismatches, missing months, outliers,
 * typos) plus 15-minute interval meter profiles and production/weather data.
 */

// Deterministic pseudo-random helper so sample data is reproducible
function seededRandom(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const MONTHS_24 = [
  '2025-01', '2025-02', '2025-03', '2025-04', '2025-05', '2025-06',
  '2025-07', '2025-08', '2025-09', '2025-10', '2025-11', '2025-12',
  '2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06',
  '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'
];

// Typical NC Piedmont monthly HDD & CDD (base 65°F)
const NC_HDD = [760, 610, 410, 155, 25, 0, 0, 0, 12, 165, 430, 690];
const NC_CDD = [0, 0, 12, 48, 175, 340, 445, 415, 240, 45, 5, 0];

function buildManufacturingDataset() {
  const rand = seededRandom(4207);
  const facilities = [
    {
      name: 'Raleigh Life Sciences Plant',
      location: 'Raleigh, NC',
      egrid: 'SRVC',
      sqft: 185000,
      elecBase: 410000,
      gasBase: 14500,
      waterBase: 620,
      prodBase: 1420,
      prodUnit: 'MT produced',
      elecRate: 0.094,
      gasRate: 0.92,
      demandRate: 18.5
    },
    {
      name: 'Durham Specialty Materials',
      location: 'Durham, NC',
      egrid: 'SRVC',
      sqft: 128000,
      elecBase: 285000,
      gasBase: 19200,
      waterBase: 410,
      prodBase: 980,
      prodUnit: 'MT produced',
      elecRate: 0.091,
      gasRate: 0.89,
      demandRate: 17.8
    },
    {
      name: 'Charlotte Cold-Chain & Packaging',
      location: 'Charlotte, NC',
      egrid: 'SRVC',
      sqft: 96000,
      elecBase: 225000,
      gasBase: 5400,
      waterBase: 195,
      prodBase: 760,
      prodUnit: 'MT produced',
      elecRate: 0.088,
      gasRate: 0.95,
      demandRate: 16.9
    }
  ];

  const rows = [];
  const production = [];
  let idCounter = 1;

  MONTHS_24.forEach((period, mIdx) => {
    const calMonth = mIdx % 12;
    const hdd = Math.round(NC_HDD[calMonth] * (0.94 + rand() * 0.12));
    const cdd = Math.round(NC_CDD[calMonth] * (0.94 + rand() * 0.12));
    const yearGrowth = mIdx >= 12 ? 1.04 : 1.0;

    facilities.forEach((fac, fIdx) => {
      // Production output (varied across months for clean EnPI regression)
      const prodSeasonal = 1 + 0.14 * Math.sin((calMonth - 1) * Math.PI / 6);
      const prodUnits = Math.round(fac.prodBase * prodSeasonal * yearGrowth * (0.94 + rand() * 0.12));

      // Subtle efficiency drift in Raleigh during H2 2026 (creates real CUSUM finding!)
      const drift = (fIdx === 0 && mIdx >= 18) ? 1.07 : 1.0;

      // Electricity (kWh) = positive baseload + strong production component + moderate CDD cooling load
      const elecKwh = Math.round(
        (fac.elecBase * 0.42 + prodUnits * (fac.elecBase * 0.52 / fac.prodBase) + cdd * (fac.sqft * 0.00055)) *
        drift * (0.98 + rand() * 0.04)
      );
      const peakKw = Math.round((elecKwh / (730 * (0.61 + rand() * 0.06))));
      const elecCost = Math.round((elecKwh * fac.elecRate + peakKw * fac.demandRate) * 100) / 100;

      // Natural Gas (therms) = process heat + HDD space heating
      const gasTherms = Math.round(
        (fac.gasBase * 0.55 + prodUnits * (fac.gasBase * 0.25 / fac.prodBase) + hdd * (fac.sqft * 0.000095)) *
        (0.95 + rand() * 0.10)
      );
      const gasCost = Math.round(gasTherms * fac.gasRate * 100) / 100;

      // Propane (gal) - forklifts & supplemental
      const propaneGal = Math.round((280 + fIdx * 90) * (0.85 + rand() * 0.3));
      const propaneCost = Math.round(propaneGal * 2.45 * 100) / 100;

      // Diesel (gal) - backup generators & site yard trucks
      const dieselGal = Math.round((190 + (calMonth === 0 || calMonth === 7 ? 140 : 0)) * (0.85 + rand() * 0.3));
      const dieselCost = Math.round(dieselGal * 3.68 * 100) / 100;

      // Water & Sewer (kgal)
      const waterKgal = Math.round(fac.waterBase * (0.88 + 0.12 * (prodUnits / fac.prodBase)) * (0.94 + rand() * 0.12));
      const waterCost = Math.round(waterKgal * 11.4 * 100) / 100;

      // Waste (short tons)
      const wasteLandfill = Math.round((14 + fIdx * 4) * (prodUnits / fac.prodBase) * (0.9 + rand() * 0.2) * 10) / 10;
      const wasteRecycled = Math.round((22 + fIdx * 5) * (prodUnits / fac.prodBase) * (0.9 + rand() * 0.2) * 10) / 10;

      production.push({
        period,
        facility: fac.name,
        production_units: prodUnits,
        unit: fac.prodUnit,
        hdd,
        cdd
      });

      // --- Inject realistic messy data anomalies ---
      // 1. Typo in facility name on Raleigh 2026-04 electricity
      let elecFacName = fac.name;
      if (fIdx === 0 && period === '2026-04') elecFacName = 'Raliegh Life Sciences Plant ';

      // 2. Mixed unit MWh instead of kWh on Durham 2026-06 electricity
      let elecVal = elecKwh;
      let elecUnit = 'kWh';
      if (fIdx === 1 && period === '2026-06') {
        elecVal = Math.round((elecKwh / 1000) * 100) / 100;
        elecUnit = 'MWh';
      }

      // 3. Statistical outlier (catch-up estimated bill) on Charlotte 2026-09 electricity
      if (fIdx === 2 && period === '2026-09') {
        elecVal = Math.round(elecKwh * 2.18);
      }

      rows.push({
        id: `REC-${String(idCounter++).padStart(4, '0')}`,
        period,
        facility: elecFacName,
        egrid_subregion: fac.egrid,
        utility_type: 'electricity',
        quantity: elecVal,
        unit: elecUnit,
        cost_usd: elecCost,
        peak_kw: peakKw,
        source_file: `DukeEnergy_${fac.location.split(',')[0]}_${period.slice(0, 4)}.csv`
      });

      // 4. Duplicate bill row on Raleigh 2026-08 electricity
      if (fIdx === 0 && period === '2026-08') {
        rows.push({
          id: `REC-${String(idCounter++).padStart(4, '0')}`,
          period,
          facility: fac.name,
          egrid_subregion: fac.egrid,
          utility_type: 'electricity',
          quantity: elecVal,
          unit: elecUnit,
          cost_usd: elecCost,
          peak_kw: peakKw,
          source_file: `DukeEnergy_Raleigh_2026_revised.csv`
        });
      }

      // 5. Missing Natural Gas month (billing gap) on Durham 2026-10
      if (!(fIdx === 1 && period === '2026-10')) {
        // 6. Mixed unit CCF instead of therms on Raleigh 2026-02 natural gas
        let gasVal = gasTherms;
        let gasUnit = 'therms';
        if (fIdx === 0 && period === '2026-02') {
          gasVal = Math.round(gasTherms / 1.037);
          gasUnit = 'CCF';
        }
        rows.push({
          id: `REC-${String(idCounter++).padStart(4, '0')}`,
          period,
          facility: fac.name,
          egrid_subregion: fac.egrid,
          utility_type: 'natural_gas',
          quantity: gasVal,
          unit: gasUnit,
          cost_usd: gasCost,
          peak_kw: null,
          source_file: `DominionGas_${fac.location.split(',')[0]}_${period.slice(0, 4)}.xlsx`
        });
      }

      rows.push({
        id: `REC-${String(idCounter++).padStart(4, '0')}`,
        period,
        facility: fac.name,
        egrid_subregion: fac.egrid,
        utility_type: 'propane',
        quantity: propaneGal,
        unit: 'gal',
        cost_usd: propaneCost,
        peak_kw: null,
        source_file: `FleetFuel_Log_${period.slice(0, 4)}.csv`
      });

      rows.push({
        id: `REC-${String(idCounter++).padStart(4, '0')}`,
        period,
        facility: fac.name,
        egrid_subregion: fac.egrid,
        utility_type: 'diesel',
        quantity: dieselGal,
        unit: 'gal',
        cost_usd: dieselCost,
        peak_kw: null,
        source_file: `FleetFuel_Log_${period.slice(0, 4)}.csv`
      });

      // 7. Negative meter typo on Raleigh 2026-05 water
      let waterVal = waterKgal;
      if (fIdx === 0 && period === '2026-05') waterVal = -waterKgal;

      rows.push({
        id: `REC-${String(idCounter++).padStart(4, '0')}`,
        period,
        facility: fac.name,
        egrid_subregion: fac.egrid,
        utility_type: 'water_sewer',
        quantity: waterVal,
        unit: 'kgal',
        cost_usd: waterCost,
        peak_kw: null,
        source_file: `MunicipalWater_${period.slice(0, 4)}.csv`
      });

      rows.push({
        id: `REC-${String(idCounter++).padStart(4, '0')}`,
        period,
        facility: fac.name,
        egrid_subregion: fac.egrid,
        utility_type: 'waste_landfill',
        quantity: wasteLandfill,
        unit: 'short_tons',
        cost_usd: Math.round(wasteLandfill * 88 * 100) / 100,
        peak_kw: null,
        source_file: `WasteHauler_Manifest_${period.slice(0, 4)}.csv`
      });

      rows.push({
        id: `REC-${String(idCounter++).padStart(4, '0')}`,
        period,
        facility: fac.name,
        egrid_subregion: fac.egrid,
        utility_type: 'waste_recycled',
        quantity: wasteRecycled,
        unit: 'short_tons',
        cost_usd: Math.round(wasteRecycled * 34 * 100) / 100,
        peak_kw: null,
        source_file: `WasteHauler_Manifest_${period.slice(0, 4)}.csv`
      });

      // Periodic refrigerant recharge events (HVAC & cold-chain chillers)
      if ((fIdx === 2 && (period === '2025-07' || period === '2026-06' || period === '2026-11')) ||
          (fIdx === 0 && (period === '2025-08' || period === '2026-07'))) {
        const isColdChain = fIdx === 2;
        rows.push({
          id: `REC-${String(idCounter++).padStart(4, '0')}`,
          period,
          facility: fac.name,
          egrid_subregion: fac.egrid,
          utility_type: isColdChain ? 'refrigerant_r410a' : 'refrigerant_r134a',
          quantity: isColdChain ? 42 : 28,
          unit: 'lbs',
          cost_usd: isColdChain ? 1680 : 1120,
          peak_kw: null,
          source_file: `HVAC_Service_Tickets_${period.slice(0, 4)}.pdf`
        });
      }
    });
  });

  // 15-Minute Interval Meter Data (7 representative days = 672 intervals for Raleigh Plant)
  const intervalData = buildIntervalData(720, 1290, 485, 881);

  const defaultProjects = [
    {
      id: 'ECM-01',
      title: 'Compressed Air Ultrasonic Leak Repair & 10 psi Setpoint Reduction',
      facility: 'Raleigh Life Sciences Plant',
      system: 'Compressed Air',
      category: 'Electricity',
      capex: 24500,
      annualKwhSaved: 318000,
      annualThermsSaved: 0,
      annualPeakKwReduced: 42,
      annualRefrigLbsSaved: 0,
      utilityRate: 0.094,
      demandRate: 18.5,
      status: 'Recommended',
      notes: 'Night/weekend interval baseload is 485 kW (38% of peak); ultrasonic survey targets 18% compressed air leak rate.'
    },
    {
      id: 'ECM-02',
      title: '15-Minute Peak Demand Shaving via Chiller Staging & Load Shifting',
      facility: 'Raleigh Life Sciences Plant',
      system: 'Electrical / HVAC',
      category: 'Demand Charge',
      capex: 38000,
      annualKwhSaved: 74000,
      annualThermsSaved: 0,
      annualPeakKwReduced: 165,
      annualRefrigLbsSaved: 0,
      utilityRate: 0.094,
      demandRate: 18.5,
      status: 'Recommended',
      notes: '15-min interval profile shows sharp 1:30–3:45 PM coincident spikes from batch autoclaves + chiller pull-down.'
    },
    {
      id: 'ECM-03',
      title: 'Boiler Stack Economizer & O2 Trim Combustion Controls',
      facility: 'Durham Specialty Materials',
      system: 'Steam / Boiler',
      category: 'Natural Gas',
      capex: 68000,
      annualKwhSaved: 0,
      annualThermsSaved: 26400,
      annualPeakKwReduced: 0,
      annualRefrigLbsSaved: 0,
      utilityRate: 0.89,
      demandRate: 0,
      status: 'In Evaluation',
      notes: 'Recovers waste flue heat to preheat boiler feedwater; reduces natural gas use by ~11% on Boiler #1 & #2.'
    },
    {
      id: 'ECM-04',
      title: 'Chilled Water Pump & Cooling Tower Fan VFD Retrofit',
      facility: 'Charlotte Cold-Chain & Packaging',
      system: 'Chilled Water / HVAC',
      category: 'Electricity',
      capex: 52000,
      annualKwhSaved: 242000,
      annualThermsSaved: 0,
      annualPeakKwReduced: 34,
      annualRefrigLbsSaved: 0,
      utilityRate: 0.088,
      demandRate: 16.9,
      status: 'Recommended',
      notes: 'Constant-speed secondary pumps operate 24/7; cubic affinity law yields high part-load savings.'
    },
    {
      id: 'ECM-05',
      title: 'Cold-Chain R-410A Continuous Leak Detection & Seal Overhaul',
      facility: 'Charlotte Cold-Chain & Packaging',
      system: 'Refrigeration',
      category: 'Fugitive Emissions',
      capex: 19500,
      annualKwhSaved: 18000,
      annualThermsSaved: 0,
      annualPeakKwReduced: 0,
      annualRefrigLbsSaved: 68,
      utilityRate: 0.088,
      demandRate: 0,
      status: 'Priority (Carbon)',
      notes: 'Eliminates recurring ~68 lbs/yr R-410A recharges (~64 tCO2e/yr) and improves evaporator COP.'
    }
  ];

  return {
    id: 'manufacturing',
    orgName: 'Piedmont BioMaterials & Ingredients',
    industry: 'Life Sciences & Specialty Materials Manufacturing',
    reportingBoundary: 'Operational Control (3 NC Facilities)',
    baseYear: '2025',
    reportingYear: '2026',
    egridDefault: 'SRVC',
    facilities: facilities.map(f => f.name),
    facilityMeta: Object.fromEntries(facilities.map(f => [f.name, f])),
    rawRows: rows,
    production,
    intervalData,
    projects: defaultProjects
  };
}

function buildHealthcareDataset() {
  const rand = seededRandom(9912);
  const facilities = [
    {
      name: 'Triangle Regional Medical Center',
      location: 'Raleigh, NC',
      egrid: 'SRVC',
      sqft: 420000,
      elecBase: 920000,
      gasBase: 28500,
      waterBase: 1450,
      prodBase: 6800,
      prodUnit: 'Patient-Days',
      elecRate: 0.089,
      gasRate: 0.87,
      demandRate: 19.2
    },
    {
      name: 'Wake Outpatient Surgery & Diagnostics',
      location: 'Cary, NC',
      egrid: 'SRVC',
      sqft: 115000,
      elecBase: 265000,
      gasBase: 7200,
      waterBase: 310,
      prodBase: 2450,
      prodUnit: 'Patient-Days',
      elecRate: 0.095,
      gasRate: 0.93,
      demandRate: 17.5
    }
  ];

  const rows = [];
  const production = [];
  let idCounter = 1;

  MONTHS_24.forEach((period, mIdx) => {
    const calMonth = mIdx % 12;
    const hdd = Math.round(NC_HDD[calMonth] * (0.95 + rand() * 0.1));
    const cdd = Math.round(NC_CDD[calMonth] * (0.95 + rand() * 0.1));

    facilities.forEach((fac, fIdx) => {
      const prodUnits = Math.round(fac.prodBase * (0.94 + rand() * 0.12));
      const elecKwh = Math.round((fac.elecBase * 0.65 + cdd * fac.sqft * 0.0012 + prodUnits * 25) * (0.97 + rand() * 0.06));
      const peakKw = Math.round(elecKwh / (730 * 0.68));
      const elecCost = Math.round((elecKwh * fac.elecRate + peakKw * fac.demandRate) * 100) / 100;
      const gasTherms = Math.round((fac.gasBase * 0.5 + hdd * fac.sqft * 0.000085) * (0.95 + rand() * 0.1));
      const gasCost = Math.round(gasTherms * fac.gasRate * 100) / 100;
      const waterKgal = Math.round(fac.waterBase * (0.93 + rand() * 0.14));

      production.push({
        period,
        facility: fac.name,
        production_units: prodUnits,
        unit: fac.prodUnit,
        hdd,
        cdd
      });

      let elecVal = elecKwh;
      let elecUnit = 'kWh';
      if (fIdx === 0 && period === '2026-05') {
        elecVal = Math.round(elecKwh / 1000 * 10) / 10;
        elecUnit = 'MWh';
      }

      rows.push({
        id: `HC-${String(idCounter++).padStart(4, '0')}`,
        period,
        facility: fac.name,
        egrid_subregion: fac.egrid,
        utility_type: 'electricity',
        quantity: elecVal,
        unit: elecUnit,
        cost_usd: elecCost,
        peak_kw: peakKw,
        source_file: `Hospital_Elec_${period.slice(0, 4)}.csv`
      });

      if (!(fIdx === 1 && period === '2026-09')) {
        rows.push({
          id: `HC-${String(idCounter++).padStart(4, '0')}`,
          period,
          facility: fac.name,
          egrid_subregion: fac.egrid,
          utility_type: 'natural_gas',
          quantity: gasTherms,
          unit: 'therms',
          cost_usd: gasCost,
          peak_kw: null,
          source_file: `Hospital_Gas_${period.slice(0, 4)}.xlsx`
        });
      }

      rows.push({
        id: `HC-${String(idCounter++).padStart(4, '0')}`,
        period,
        facility: fac.name,
        egrid_subregion: fac.egrid,
        utility_type: 'diesel',
        quantity: Math.round(420 * (0.85 + rand() * 0.3)),
        unit: 'gal',
        cost_usd: Math.round(420 * 3.72),
        peak_kw: null,
        source_file: `EmergencyGen_Testing_${period.slice(0, 4)}.csv`
      });

      rows.push({
        id: `HC-${String(idCounter++).padStart(4, '0')}`,
        period,
        facility: fac.name,
        egrid_subregion: fac.egrid,
        utility_type: 'water_sewer',
        quantity: waterKgal,
        unit: 'kgal',
        cost_usd: Math.round(waterKgal * 12.1 * 100) / 100,
        peak_kw: null,
        source_file: `Hospital_Water_${period.slice(0, 4)}.csv`
      });

      rows.push({
        id: `HC-${String(idCounter++).padStart(4, '0')}`,
        period,
        facility: fac.name,
        egrid_subregion: fac.egrid,
        utility_type: 'waste_landfill',
        quantity: Math.round((38 - fIdx * 24) * (0.9 + rand() * 0.2) * 10) / 10,
        unit: 'short_tons',
        cost_usd: Math.round((38 - fIdx * 24) * 115),
        peak_kw: null,
        source_file: `MedicalWaste_Log_${period.slice(0, 4)}.csv`
      });

      rows.push({
        id: `HC-${String(idCounter++).padStart(4, '0')}`,
        period,
        facility: fac.name,
        egrid_subregion: fac.egrid,
        utility_type: 'waste_recycled',
        quantity: Math.round((19 - fIdx * 11) * (0.9 + rand() * 0.2) * 10) / 10,
        unit: 'short_tons',
        cost_usd: Math.round((19 - fIdx * 11) * 40),
        peak_kw: null,
        source_file: `MedicalWaste_Log_${period.slice(0, 4)}.csv`
      });
    });
  });

  const intervalData = buildIntervalData(1150, 2140, 1120, 505);

  return {
    id: 'healthcare',
    orgName: 'Mid-Atlantic Healthcare Network',
    industry: 'Healthcare & Clinical Systems',
    reportingBoundary: 'Operational Control (2 Clinical Campuses)',
    baseYear: '2025',
    reportingYear: '2026',
    egridDefault: 'SRVC',
    facilities: facilities.map(f => f.name),
    facilityMeta: Object.fromEntries(facilities.map(f => [f.name, f])),
    rawRows: rows,
    production,
    intervalData,
    projects: [
      {
        id: 'ECM-H1',
        title: 'Operating Room HVAC Unoccupied Setback & Airflow Optimization',
        facility: 'Triangle Regional Medical Center',
        system: 'HVAC / Air Handling',
        category: 'Electricity',
        capex: 85000,
        annualKwhSaved: 590000,
        annualThermsSaved: 14500,
        annualPeakKwReduced: 68,
        annualRefrigLbsSaved: 0,
        utilityRate: 0.089,
        demandRate: 19.2,
        status: 'Recommended',
        notes: 'Reduces ACH from 20 to 6 during unoccupied night hours while maintaining positive pressure differential.'
      },
      {
        id: 'ECM-H2',
        title: 'Central Chiller Plant Magnetic-Bearing Retrofit & Condenser Reset',
        facility: 'Triangle Regional Medical Center',
        system: 'Chilled Water',
        category: 'Electricity',
        capex: 145000,
        annualKwhSaved: 710000,
        annualThermsSaved: 0,
        annualPeakKwReduced: 140,
        annualRefrigLbsSaved: 0,
        utilityRate: 0.089,
        demandRate: 19.2,
        status: 'In Evaluation',
        notes: 'Improves part-load kW/ton from 0.78 to 0.54 across shoulder seasons.'
      }
    ]
  };
}

function buildIntervalData(avgKw, peakTargetKw, baseKw, seed) {
  const rand = seededRandom(seed);
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const points = [];
  days.forEach((day, dIdx) => {
    const isWeekend = dIdx >= 5;
    for (let q = 0; q < 96; q++) {
      const hour = Math.floor(q / 4);
      const min = (q % 4) * 15;
      const label = `${day} ${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
      let kw;
      if (isWeekend) {
        kw = baseKw + Math.sin(hour / 24 * Math.PI) * 75 + (rand() - 0.5) * 28;
      } else {
        const rampUp = hour >= 6 && hour <= 17 ? 1 : 0.12;
        const middayPeak = (hour >= 13 && hour <= 15) ? 1.18 : 1.0;
        const spike = (dIdx === 2 && hour === 14 && min === 15) ? 1.14 : 1.0;
        kw = (baseKw + (peakTargetKw - baseKw) * 0.72 * rampUp * middayPeak * spike) + (rand() - 0.5) * 45;
      }
      points.push({
        day,
        isWeekend,
        hour,
        label,
        kw: Math.round(Math.max(baseKw * 0.85, kw))
      });
    }
  });
  return points;
}

export function getSampleDatasets() {
  return {
    manufacturing: buildManufacturingDataset(),
    healthcare: buildHealthcareDataset()
  };
}

export function generateSampleMessyCSV(dataset) {
  const headers = ['id', 'period', 'facility', 'egrid_subregion', 'utility_type', 'quantity', 'unit', 'cost_usd', 'peak_kw', 'source_file'];
  const lines = [headers.join(',')];
  dataset.rawRows.slice(0, 120).forEach(r => {
    lines.push(headers.map(h => {
      const v = r[h] ?? '';
      return String(v).includes(',') ? `"${v}"` : v;
    }).join(','));
  });
  return lines.join('\n');
}
