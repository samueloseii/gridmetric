/**
 * EPA GHG Emission Factors Hub (2024/2025), EPA eGRID 2022/2023 Subregions,
 * IPCC AR6 Global Warming Potentials (100-yr), and Unit Conversion Tables.
 * All emission factors normalized to kg CO2e per canonical unit.
 */

export const FACTOR_METADATA = {
  version: 'US EPA 2025 / eGRID2023 Rev. 2 / UK DESNZ / EEA / ECCC / IPCC AR5-AR6',
  lastUpdated: '2025-06-12',
  sources: [
    'US EPA Center for Corporate Climate Leadership — GHG Emission Factors Hub (Jan 15, 2025)',
    'US EPA eGRID2023 Summary Tables Revision 2 (released June 12, 2025)',
    'UK DESNZ / DEFRA GHG Conversion Factors, EEA EU-27, ECCC Canada & IEA National Grid Factors',
    'IPCC AR5 (CH4=28, N2O=265) / AR6 (CH4=29.8, N2O=273) 100-Year GWP Values',
    'US EPA USEEIO v2.0 (Spend-Based Scope 3 Screening) & WARM v16 (Waste)'
  ]
};

// Electricity Grid Factors (kg CO2e / kWh, location-based): US EPA eGRID2023 Rev. 2 + International National Grids
export const EGRID_SUBREGIONS = {
  // United States — EPA eGRID2023 Rev. 2
  SRVC: { code: 'SRVC', name: 'US — SERC Virginia/Carolina (NC, SC, VA)', kgCO2ePerKWh: 0.2784, lbCO2ePerMWh: 613.8, source: 'EPA eGRID2023 Rev. 2' },
  RFCW: { code: 'RFCW', name: 'US — RFC West (OH, IN, MI, PA, WV)', kgCO2ePerKWh: 0.4368, lbCO2ePerMWh: 963.0, source: 'EPA eGRID2023 Rev. 2' },
  RFCE: { code: 'RFCE', name: 'US — RFC East (PA, NJ, MD, DE, DC)', kgCO2ePerKWh: 0.2951, lbCO2ePerMWh: 650.6, source: 'EPA eGRID2023 Rev. 2' },
  ERCT: { code: 'ERCT', name: 'US — ERCOT All (TX)', kgCO2ePerKWh: 0.3547, lbCO2ePerMWh: 782.0, source: 'EPA eGRID2023 Rev. 2' },
  CAMX: { code: 'CAMX', name: 'US — WECC California (CA)', kgCO2ePerKWh: 0.1950447, lbCO2ePerMWh: 430.0, source: 'EPA eGRID2023 Rev. 2' },
  NEWE: { code: 'NEWE', name: 'US — NPCC New England (MA, CT, NH, VT, ME, RI)', kgCO2ePerKWh: 0.2418, lbCO2ePerMWh: 533.1, source: 'EPA eGRID2023 Rev. 2' },
  NYUP: { code: 'NYUP', name: 'US — NPCC Upstate NY', kgCO2ePerKWh: 0.1246, lbCO2ePerMWh: 274.7, source: 'EPA eGRID2023 Rev. 2' },
  NYCW: { code: 'NYCW', name: 'US — NPCC NYC/Westchester', kgCO2ePerKWh: 0.3712, lbCO2ePerMWh: 818.4, source: 'EPA eGRID2023 Rev. 2' },
  SRSO: { code: 'SRSO', name: 'US — SERC South (GA, AL, MS)', kgCO2ePerKWh: 0.3915, lbCO2ePerMWh: 863.1, source: 'EPA eGRID2023 Rev. 2' },
  MROW: { code: 'MROW', name: 'US — MRO West (MN, IA, ND, SD, NE)', kgCO2ePerKWh: 0.4491, lbCO2ePerMWh: 990.1, source: 'EPA eGRID2023 Rev. 2' },
  NWPP: { code: 'NWPP', name: 'US — WECC Northwest (WA, OR, ID, UT)', kgCO2ePerKWh: 0.2735, lbCO2ePerMWh: 603.0, source: 'EPA eGRID2023 Rev. 2' },
  USAVG: { code: 'USAVG', name: 'US — National Average', kgCO2ePerKWh: 0.3563, lbCO2ePerMWh: 785.5, source: 'EPA eGRID2023 Rev. 2' },
  // International National Grids
  UK: { code: 'UK', name: 'United Kingdom — National Grid', kgCO2ePerKWh: 0.2070, lbCO2ePerMWh: 456.4, source: 'UK DESNZ GHG Conversion Factors' },
  EU27: { code: 'EU27', name: 'European Union (EU-27 Average)', kgCO2ePerKWh: 0.2420, lbCO2ePerMWh: 533.5, source: 'European Environment Agency (EEA)' },
  DE: { code: 'DE', name: 'Germany — National Grid', kgCO2ePerKWh: 0.3800, lbCO2ePerMWh: 837.8, source: 'UBA Germany / EEA' },
  FR: { code: 'FR', name: 'France — National Grid', kgCO2ePerKWh: 0.0560, lbCO2ePerMWh: 123.5, source: 'ADEME Base Empreinte' },
  CA: { code: 'CA', name: 'Canada — National Grid Average', kgCO2ePerKWh: 0.1100, lbCO2ePerMWh: 242.5, source: 'ECCC Canada NIR' },
  AU: { code: 'AU', name: 'Australia — National Grid Average', kgCO2ePerKWh: 0.6500, lbCO2ePerMWh: 1433.0, source: 'DCCEEW NGA Factors' },
  JP: { code: 'JP', name: 'Japan — National Grid Average', kgCO2ePerKWh: 0.4340, lbCO2ePerMWh: 956.8, source: 'Japan MOE' },
  IN: { code: 'IN', name: 'India — National Grid Average', kgCO2ePerKWh: 0.7160, lbCO2ePerMWh: 1578.5, source: 'CEA India CO2 Baseline' },
  CN: { code: 'CN', name: 'China — National Grid Average', kgCO2ePerKWh: 0.5703, lbCO2ePerMWh: 1257.3, source: 'MEE China National Grid' },
  SG: { code: 'SG', name: 'Singapore — National Grid', kgCO2ePerKWh: 0.4120, lbCO2ePerMWh: 908.3, source: 'EMA Singapore' },
  GLOBAL: { code: 'GLOBAL', name: 'Global Grid Average (Fallback)', kgCO2ePerKWh: 0.4360, lbCO2ePerMWh: 961.2, source: 'IEA Global Electricity Factors' }
};

export function resolveGridRegion(rawCode, fallback = 'USAVG') {
  const s = String(rawCode || '').toUpperCase().trim();
  if (!s) return fallback;
  if (EGRID_SUBREGIONS[s]) return s;
  const aliases = {
    'UNITED KINGDOM': 'UK', 'GBR': 'UK', 'GB': 'UK', 'BRITAIN': 'UK', 'ENGLAND': 'UK', 'LONDON': 'UK',
    'EUROPE': 'EU27', 'EU': 'EU27', 'GERMANY': 'DE', 'DEU': 'DE', 'FRANCE': 'FR', 'FRA': 'FR',
    'CANADA': 'CA', 'CAN': 'CA', 'AUSTRALIA': 'AU', 'AUS': 'AU', 'JAPAN': 'JP', 'JPN': 'JP',
    'INDIA': 'IN', 'IND': 'IN', 'CHINA': 'CN', 'CHN': 'CN', 'SINGAPORE': 'SG', 'SGP': 'SG',
    'USA': 'USAVG', 'US': 'USAVG', 'UNITED STATES': 'USAVG', 'CALIFORNIA': 'CAMX', 'TEXAS': 'ERCT'
  };
  return aliases[s] || fallback;
}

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
    kgCO2ePerUnit: 5.31145, // EPA 2025 Hub: (53.06 + 0.001*28 + 0.0001*265) * 0.1 MMBtu/therm
    mmbtuPerUnit: 0.1,
    source: 'EPA GHG Hub 2025 (Stationary Combustion, AR5)'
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
    kgCO2ePerUnit: 21.3,
    mmbtuPerUnit: 0,
    source: 'EPA GHG Hub 2025 (Recycled Mixed Materials)'
  },
  gasoline: {
    label: 'Motor Gasoline',
    scope: 'Scope 1',
    category: 'Mobile Combustion',
    canonicalUnit: 'gal',
    kgCO2ePerUnit: 8.78,
    mmbtuPerUnit: 0.125,
    source: 'EPA GHG Hub 2025 (Motor Gasoline)'
  },
  freight_truck: {
    label: 'Upstream Freight (Truck)',
    scope: 'Scope 3',
    category: 'Scope 3 Cat 4 — Upstream Transportation',
    canonicalUnit: 'ton_miles',
    kgCO2ePerUnit: 0.168,
    mmbtuPerUnit: 0,
    source: 'EPA GHG Hub 2025 (Medium/Heavy-Duty Truck)'
  },
  air_travel: {
    label: 'Business Air Travel',
    scope: 'Scope 3',
    category: 'Scope 3 Cat 6 — Business Travel',
    canonicalUnit: 'passenger_miles',
    kgCO2ePerUnit: 0.163,
    mmbtuPerUnit: 0,
    source: 'EPA GHG Hub 2025 (Air Travel)'
  },
  purchased_steam: {
    label: 'Purchased Steam / District Heat',
    scope: 'Scope 2',
    category: 'Purchased Steam & Heating',
    canonicalUnit: 'mmbtu',
    kgCO2ePerUnit: 66.33,
    mmbtuPerUnit: 1,
    source: 'EPA GHG Hub 2025 (Steam and Heat)'
  },
  district_cooling: {
    label: 'Purchased District Cooling',
    scope: 'Scope 2',
    category: 'Purchased Cooling',
    canonicalUnit: 'mmbtu',
    kgCO2ePerUnit: 29.8,
    mmbtuPerUnit: 1,
    source: 'EPA / ASHRAE District Cooling Average'
  },
  fuel_oil: {
    label: 'Fuel Oil / Heating Oil (#2)',
    scope: 'Scope 1',
    category: 'Stationary Combustion',
    canonicalUnit: 'gal',
    kgCO2ePerUnit: 10.21,
    mmbtuPerUnit: 0.138,
    source: 'EPA GHG Hub 2025 (Distillate Fuel Oil No. 2)'
  },
  jet_fuel: {
    label: 'Jet Fuel (Corporate Aviation)',
    scope: 'Scope 1',
    category: 'Mobile Combustion',
    canonicalUnit: 'gal',
    kgCO2ePerUnit: 9.75,
    mmbtuPerUnit: 0.135,
    source: 'EPA GHG Hub 2025 (Kerosene-Type Jet Fuel)'
  },
  refrigerant_r404a: {
    label: 'Refrigerant (R-404A)',
    scope: 'Scope 1',
    category: 'Fugitive Emissions',
    canonicalUnit: 'lbs',
    kgCO2ePerUnit: 1788.1, // GWP 3943 * 0.453592 kg/lb
    mmbtuPerUnit: 0,
    source: 'IPCC AR5/EPA GWP (R-404A = 3,943)'
  },
  refrigerant_r32: {
    label: 'Refrigerant (R-32)',
    scope: 'Scope 1',
    category: 'Fugitive Emissions',
    canonicalUnit: 'lbs',
    kgCO2ePerUnit: 307.1, // GWP 677 * 0.453592 kg/lb
    mmbtuPerUnit: 0,
    source: 'IPCC AR5/EPA GWP (R-32 = 677)'
  },
  purchased_goods_usd: {
    label: 'Purchased Goods & Services (Spend)',
    scope: 'Scope 3',
    category: 'Scope 3 Cat 1 — Purchased Goods & Services',
    canonicalUnit: 'usd',
    kgCO2ePerUnit: 0.25, // Screening-level EEIO average (0.25 kg CO2e / USD)
    mmbtuPerUnit: 0,
    source: 'US EPA USEEIO v2.0 (Screening Average)'
  },
  capital_goods_usd: {
    label: 'Capital Goods (Spend)',
    scope: 'Scope 3',
    category: 'Scope 3 Cat 2 — Capital Goods',
    canonicalUnit: 'usd',
    kgCO2ePerUnit: 0.29,
    mmbtuPerUnit: 0,
    source: 'US EPA USEEIO v2.0 (Capital Equipment Screening)'
  },
  rail_freight: {
    label: 'Upstream Freight (Rail)',
    scope: 'Scope 3',
    category: 'Scope 3 Cat 4 — Upstream Transportation',
    canonicalUnit: 'ton_miles',
    kgCO2ePerUnit: 0.022,
    mmbtuPerUnit: 0,
    source: 'EPA GHG Hub 2025 (Rail Freight)'
  },
  sea_freight: {
    label: 'Upstream Freight (Ocean/Sea)',
    scope: 'Scope 3',
    category: 'Scope 3 Cat 4 — Upstream Transportation',
    canonicalUnit: 'ton_miles',
    kgCO2ePerUnit: 0.019,
    mmbtuPerUnit: 0,
    source: 'EPA GHG Hub 2025 (Waterborne Craft)'
  },
  waste_composted: {
    label: 'Waste — Composted / Organics',
    scope: 'Scope 3',
    category: 'Scope 3 Cat 5 — Waste Generated in Operations',
    canonicalUnit: 'short_tons',
    kgCO2ePerUnit: 118.0,
    mmbtuPerUnit: 0,
    source: 'EPA GHG Hub 2025 (Composted Mixed Organics)'
  },
  hotel_stays: {
    label: 'Business Hotel Stays',
    scope: 'Scope 3',
    category: 'Scope 3 Cat 6 — Business Travel',
    canonicalUnit: 'nights',
    kgCO2ePerUnit: 29.5,
    mmbtuPerUnit: 0,
    source: 'Cornell Hotel Sustainability Benchmarking / DEFRA'
  },
  employee_commuting: {
    label: 'Employee Commuting (Passenger Car)',
    scope: 'Scope 3',
    category: 'Scope 3 Cat 7 — Employee Commuting',
    canonicalUnit: 'passenger_miles',
    kgCO2ePerUnit: 0.306,
    mmbtuPerUnit: 0,
    source: 'EPA GHG Hub 2025 (Passenger Car Commuting)'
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
      gj: 9.47817,
      mj: 0.009478,
      m3: 0.3662,
      nm3: 0.3662,
      sm3: 0.3662,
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
      m3: 0.264172,
      kl: 0.264172,
      l: 0.000264172,
      liters: 0.000264172
    }
  },
  waste_landfill: {
    canonical: 'short_tons',
    map: {
      short_tons: 1,
      tons: 1,
      ton: 1,
      metric_tons: 1.10231,
      tonnes: 1.10231,
      tonne: 1.10231,
      t: 1.10231,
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
      tonnes: 1.10231,
      tonne: 1.10231,
      t: 1.10231,
      mt: 1.10231,
      lbs: 0.0005,
      kg: 0.00110231
    }
  },
  waste_composted: {
    canonical: 'short_tons',
    map: { short_tons: 1, tons: 1, ton: 1, metric_tons: 1.10231, tonnes: 1.10231, t: 1.10231, mt: 1.10231, lbs: 0.0005, kg: 0.00110231 }
  },
  gasoline: {
    canonical: 'gal',
    map: { gal: 1, gallon: 1, gallons: 1, liters: 0.264172, l: 0.264172 }
  },
  fuel_oil: {
    canonical: 'gal',
    map: { gal: 1, gallon: 1, gallons: 1, liters: 0.264172, l: 0.264172 }
  },
  jet_fuel: {
    canonical: 'gal',
    map: { gal: 1, gallon: 1, gallons: 1, liters: 0.264172, l: 0.264172 }
  },
  purchased_steam: {
    canonical: 'mmbtu',
    map: { mmbtu: 1, gj: 0.947817, kwh: 0.003412, mwh: 3.412, therms: 0.1, mlb: 1.194 }
  },
  district_cooling: {
    canonical: 'mmbtu',
    map: { mmbtu: 1, gj: 0.947817, kwh: 0.003412, mwh: 3.412, ton_hours: 0.012 }
  },
  refrigerant_r404a: {
    canonical: 'lbs',
    map: { lbs: 1, lb: 1, pounds: 1, kg: 2.20462, oz: 0.0625 }
  },
  refrigerant_r32: {
    canonical: 'lbs',
    map: { lbs: 1, lb: 1, pounds: 1, kg: 2.20462, oz: 0.0625 }
  },
  purchased_goods_usd: {
    canonical: 'usd',
    map: { usd: 1, '$': 1, eur: 1.08, gbp: 1.27, cad: 0.73 }
  },
  capital_goods_usd: {
    canonical: 'usd',
    map: { usd: 1, '$': 1, eur: 1.08, gbp: 1.27, cad: 0.73 }
  },
  freight_truck: {
    canonical: 'ton_miles',
    map: { ton_miles: 1, ton_mile: 1, 'ton-miles': 1, 'ton-mile': 1, tonne_km: 0.684945, tkm: 0.684945 }
  },
  rail_freight: {
    canonical: 'ton_miles',
    map: { ton_miles: 1, ton_mile: 1, tonne_km: 0.684945, tkm: 0.684945 }
  },
  sea_freight: {
    canonical: 'ton_miles',
    map: { ton_miles: 1, ton_mile: 1, tonne_km: 0.684945, tkm: 0.684945 }
  },
  air_travel: {
    canonical: 'passenger_miles',
    map: { passenger_miles: 1, passenger_mile: 1, miles: 1, mi: 1, km: 0.621371, pkm: 0.621371 }
  },
  hotel_stays: {
    canonical: 'nights',
    map: { nights: 1, night: 1, room_nights: 1 }
  },
  employee_commuting: {
    canonical: 'passenger_miles',
    map: { passenger_miles: 1, miles: 1, mi: 1, km: 0.621371, pkm: 0.621371 }
  }
};

export function normalizeUtilityType(raw) {
  const s = String(raw || '').toLowerCase().trim().replace(/[\s-]+/g, '_');
  if (s.includes('elec') || s === 'power' || s === 'grid') return 'electricity';
  if (s.includes('steam') || s.includes('district_heat')) return 'purchased_steam';
  if (s.includes('cooling') || s.includes('chilled_water')) return 'district_cooling';
  if (s.includes('gasoline') || s.includes('petrol')) return 'gasoline';
  if (s.includes('jet') || s.includes('aviation')) return 'jet_fuel';
  if (s.includes('heating_oil') || s.includes('fuel_oil')) return 'fuel_oil';
  if (s.includes('gas') || s === 'ng' || s === 'nat_gas') return 'natural_gas';
  if (s.includes('prop') || s === 'lpg') return 'propane';
  if (s.includes('dies')) return 'diesel';
  if (s.includes('404')) return 'refrigerant_r404a';
  if (s.includes('r32') || s.includes('r_32')) return 'refrigerant_r32';
  if (s.includes('410')) return 'refrigerant_r410a';
  if (s.includes('134')) return 'refrigerant_r134a';
  if (s.includes('refrig')) return 'refrigerant_r410a';
  if (s.includes('water') || s.includes('sewer')) return 'water_sewer';
  if (s.includes('compost') || s.includes('organic')) return 'waste_composted';
  if (s.includes('recycl')) return 'waste_recycled';
  if (s.includes('purchased_good') || s.includes('procurement') || s.includes('supply_chain') || s.includes('cat_1')) return 'purchased_goods_usd';
  if (s.includes('capital_good') || s.includes('capex') || s.includes('cat_2')) return 'capital_goods_usd';
  if (s.includes('rail_freight') || (s.includes('rail') && s.includes('freight'))) return 'rail_freight';
  if (s.includes('sea') || s.includes('ocean') || s.includes('marine') || s.includes('vessel')) return 'sea_freight';
  if (s.includes('freight') || s.includes('truck') || s.includes('shipping') || s.includes('logistics')) return 'freight_truck';
  if (s.includes('hotel') || s.includes('lodging')) return 'hotel_stays';
  if (s.includes('commut')) return 'employee_commuting';
  if (s.includes('air') || s.includes('flight') || s.includes('travel')) return 'air_travel';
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
