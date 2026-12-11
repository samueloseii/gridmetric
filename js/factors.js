/**
 * EPA GHG Emission Factors Hub (2024/2025), EPA eGRID 2022/2023 Subregions,
 * IPCC AR6 Global Warming Potentials (100-yr), and Unit Conversion Tables.
 * All emission factors normalized to kg CO2e per canonical unit.
 */

export const FACTOR_METADATA = {
  version: 'EPA GHG Hub 2024 / eGRID 2022 (Rev. 2024) / IPCC AR6',
  lastUpdated: '2025-01-15',
  sources: [
    'US EPA Center for Corporate Climate Leadership — GHG Emission Factors Hub (2024)',
    'US EPA Emissions & Generation Resource Integrated Database (eGRID2022, released 2024)',
    'IPCC Sixth Assessment Report (AR6) 100-Year GWP Values',
    'US EPA WARM v16 (Waste Reduction Model)'
  ]
};

// EPA eGRID Subregion Electricity Factors (kg CO2e / kWh, location-based)
export const EGRID_SUBREGIONS = {
  SRVC: { code: 'SRVC', name: 'SERC Virginia/Carolina (NC, SC, VA)', kgCO2ePerKWh: 0.2896, lbCO2ePerMWh: 638.5 },
  RFCW: { code: 'RFCW', name: 'RFC West (OH, IN, MI, PA, WV)', kgCO2ePerKWh: 0.4368, lbCO2ePerMWh: 963.0 },
  RFCE: { code: 'RFCE', name: 'RFC East (PA, NJ, MD, DE, DC)', kgCO2ePerKWh: 0.2951, lbCO2ePerMWh: 650.6 },
  ERCT: { code: 'ERCT', name: 'ERCOT All (TX)', kgCO2ePerKWh: 0.3712, lbCO2ePerMWh: 818.4 },
  CAMX: { code: 'CAMX', name: 'WECC California (CA)', kgCO2ePerKWh: 0.2254, lbCO2ePerMWh: 496.9 },
  NEWE: { code: 'NEWE', name: 'NPCC New England (MA, CT, NH, VT, ME, RI)', kgCO2ePerKWh: 0.2418, lbCO2ePerMWh: 533.1 },
  NYUP: { code: 'NYUP', name: 'NPCC Upstate NY', kgCO2ePerKWh: 0.1246, lbCO2ePerMWh: 274.7 },
  SRSO: { code: 'SRSO', name: 'SERC South (GA, AL, MS)', kgCO2ePerKWh: 0.3915, lbCO2ePerMWh: 863.1 },
  MROW: { code: 'MROW', name: 'MRO West (MN, IA, ND, SD, NE)', kgCO2ePerKWh: 0.4491, lbCO2ePerMWh: 990.1 },
  USAVG: { code: 'USAVG', name: 'U.S. National Average', kgCO2ePerKWh: 0.3694, lbCO2ePerMWh: 814.4 }
};

// Canonical emission factors per utility/stream type
export const EMISSION_FACTORS = {
  electricity: {
    label: 'Purchased Electricity',
    scope: 'Scope 2',
    category: 'Purchased Electricity',
    canonicalUnit: 'kWh',
    kgCO2ePerUnit: 0.2896, // overridden dynamically by facility eGRID subregion
    mmbtuPerUnit: 0.003412,
    source: 'EPA eGRID2022 (Location-Based)'
  },
  natural_gas: {
    label: 'Natural Gas',
    scope: 'Scope 1',
    category: 'Stationary Combustion',
    canonicalUnit: 'therms',
    kgCO2ePerUnit: 5.306, // 53.06 kg CO2e / MMBtu * 0.1 MMBtu/therm
    mmbtuPerUnit: 0.1,
    source: 'EPA GHG Hub 2024 (Stationary Combustion)'
  },
  propane: {
    label: 'Propane (LPG)',
    scope: 'Scope 1',
    category: 'Stationary / Mobile Combustion',
    canonicalUnit: 'gal',
    kgCO2ePerUnit: 5.75, // 5.72 CO2 + CH4/N2O
    mmbtuPerUnit: 0.0915,
    source: 'EPA GHG Hub 2024 (Stationary Combustion)'
  },
  diesel: {
    label: 'Diesel Fuel (#2)',
    scope: 'Scope 1',
    category: 'Mobile / Backup Generation',
    canonicalUnit: 'gal',
    kgCO2ePerUnit: 10.21,
    mmbtuPerUnit: 0.138,
    source: 'EPA GHG Hub 2024 (Distillate Fuel Oil No. 2)'
  },
  refrigerant_r410a: {
    label: 'Refrigerant (R-410A)',
    scope: 'Scope 1',
    category: 'Fugitive Emissions',
    canonicalUnit: 'lbs',
    kgCO2ePerUnit: 946.2, // GWP 2088 (AR4/EPA) / 2256 (AR6) -> 2088 * 0.453592 kg/lb = 947.1
    mmbtuPerUnit: 0,
    source: 'EPA GHG Hub / IPCC GWP (R-410A = 2,088)'
  },
  refrigerant_r134a: {
    label: 'Refrigerant (R-134a)',
    scope: 'Scope 1',
    category: 'Fugitive Emissions',
    canonicalUnit: 'lbs',
    kgCO2ePerUnit: 694.0, // AR6 GWP 1530 * 0.453592 kg/lb
    mmbtuPerUnit: 0,
    source: 'IPCC AR6 GWP (R-134a = 1,530)'
  },
  water_sewer: {
    label: 'Water & Sewer',
    scope: 'Scope 3',
    category: 'Water & Wastewater Treatment',
    canonicalUnit: 'kgal',
    kgCO2ePerUnit: 1.52, // ~0.40 kg CO2e / m3 * 3.7854 m3/kgal (supply + treatment)
    mmbtuPerUnit: 0,
    source: 'US EPA / DEFRA Water Supply & Treatment'
  },
  waste_landfill: {
    label: 'Waste — Landfill',
    scope: 'Scope 3',
    category: 'Waste Generated in Operations',
    canonicalUnit: 'short_tons',
    kgCO2ePerUnit: 520.0, // EPA WARM mixed MSW landfilled ~0.52 MTCO2e/short ton
    mmbtuPerUnit: 0,
    source: 'EPA GHG Hub 2024 / WARM v16 (Mixed MSW Landfill)'
  },
  waste_recycled: {
    label: 'Waste — Recycled',
    scope: 'Scope 3',
    category: 'Waste Generated in Operations',
    canonicalUnit: 'short_tons',
    kgCO2ePerUnit: 21.3, // transport & MRF processing emissions
    mmbtuPerUnit: 0,
    source: 'EPA GHG Hub 2024 (Recycled Mixed Materials)'
  }
};

// Unit conversion table to canonical units
export const UNIT_CONVERSIONS = {
  electricity: {
    canonical: 'kWh',
    map: {
      kwh: 1,
      'kw-h': 1,
      mwh: 1000,
      'mw-h': 1000,
      wh: 0.001,
      mmbtu: 293.071
    }
  },
  natural_gas: {
    canonical: 'therms',
    map: {
      therms: 1,
      therm: 1,
      thm: 1,
      ccf: 1.037,
      mcf: 10.37,
      mmbtu: 10,
      dt: 10,
      dth: 10,
      kwh: 0.03412
    }
  },
  propane: {
    canonical: 'gal',
    map: {
      gal: 1,
      gallon: 1,
      gallons: 1,
      l: 0.264172,
      liters: 0.264172,
      mmbtu: 10.929
    }
  },
  diesel: {
    canonical: 'gal',
    map: {
      gal: 1,
      gallon: 1,
      gallons: 1,
      l: 0.264172,
      liters: 0.264172
    }
  },
  refrigerant_r410a: {
    canonical: 'lbs',
    map: {
      lbs: 1,
      lb: 1,
      pounds: 1,
      kg: 2.20462,
      oz: 0.0625
    }
  },
  refrigerant_r134a: {
    canonical: 'lbs',
    map: {
      lbs: 1,
      lb: 1,
      pounds: 1,
      kg: 2.20462,
      oz: 0.0625
    }
  },
  water_sewer: {
    canonical: 'kgal',
    map: {
      kgal: 1,
      'k-gal': 1,
      gal: 0.001,
      gallons: 0.001,
      ccf: 0.748052,
      m3: 0.264172
    }
  },
  waste_landfill: {
    canonical: 'short_tons',
    map: {
      short_tons: 1,
      tons: 1,
      ton: 1,
      metric_tons: 1.10231,
      mt: 1.10231,
      lbs: 0.0005,
      kg: 0.00110231
    }
  },
  waste_recycled: {
    canonical: 'short_tons',
    map: {
      short_tons: 1,
      tons: 1,
      ton: 1,
      metric_tons: 1.10231,
      mt: 1.10231,
      lbs: 0.0005,
      kg: 0.00110231
    }
  }
};

export function normalizeUtilityType(raw) {
  const s = String(raw || '').toLowerCase().trim().replace(/[\s-]+/g, '_');
  if (s.includes('elec')) return 'electricity';
  if (s.includes('gas') || s === 'ng' || s === 'nat_gas') return 'natural_gas';
  if (s.includes('prop') || s === 'lpg') return 'propane';
  if (s.includes('dies') || s === 'fuel_oil') return 'diesel';
  if (s.includes('410')) return 'refrigerant_r410a';
  if (s.includes('134')) return 'refrigerant_r134a';
  if (s.includes('refrig')) return 'refrigerant_r410a';
  if (s.includes('water') || s.includes('sewer')) return 'water_sewer';
  if (s.includes('recycl')) return 'waste_recycled';
  if (s.includes('waste') || s.includes('landfill') || s.includes('msw')) return 'waste_landfill';
  return s;
}

export function getUnitConversionFactor(utilityType, rawUnit) {
  const spec = UNIT_CONVERSIONS[utilityType];
  if (!spec) return { factor: 1, canonical: rawUnit || '', needsConversion: false, known: false };
  const key = String(rawUnit || '').toLowerCase().trim().replace(/\s+/g, '_');
  if (key in spec.map) {
    const factor = spec.map[key];
    return {
      factor,
      canonical: spec.canonical,
      needsConversion: factor !== 1 || key !== spec.canonical.toLowerCase(),
      known: true
    };
  }
  return { factor: 1, canonical: spec.canonical, needsConversion: false, known: false };
}
