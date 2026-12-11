/**
 * Dual-Mode AI Sustainability & Power Query Analyst.
 * - Instant Built-In Analyst: runs locally in the browser on the exact active/uploaded dataset (zero API key required).
 * - Optional Live LLM Mode: connects directly from the user's browser to OpenAI or Anthropic using their own API key (stored only in localStorage).
 */

const fmt = (n, d = 1) => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const fmtUsd = n => {
  const v = Math.round(Number(n || 0));
  return v < 0 ? '-$' + Math.abs(v).toLocaleString('en-US') : '$' + v.toLocaleString('en-US');
};

export function generateAutomatedInsights(ctx) {
  const { dataset, ghg, dq, regression, intervalStats, ecm } = ctx;
  const insights = [];

  // 1. Primary Emissions Driver
  const topCat = ghg.categories[0];
  const topFac = ghg.facilities[0];
  if (topCat) {
    const share = ghg.totalTco2e > 0 ? (topCat.tco2e / ghg.totalTco2e * 100) : 0;
    insights.push({
      tag: 'Carbon Driver',
      severity: 'info',
      title: `${topCat.label} drives ${fmt(share, 1)}% of total footprint`,
      body: `${topCat.label} (${topCat.scope}) accounts for ${fmt(topCat.tco2e, 1)} tCO₂e out of ${fmt(ghg.totalTco2e, 1)} tCO₂e total.${topFac ? ` ${topFac.facility} is the highest-emitting site at ${fmt(topFac.total, 1)} tCO₂e (${fmtUsd(topFac.cost)} utility spend).` : ''}`
    });
  }

  // 2. Data Quality / Audit Risk
  if (dq.openCount > 0) {
    const types = [...new Set(ctx.issues.filter(i => !i.resolved).map(i => i.type))].join(', ');
    insights.push({
      tag: 'Audit Risk',
      severity: 'warn',
      title: `${dq.openCount} unresolved anomalies lower Audit Readiness to ${dq.score}%`,
      body: `Detected ${types}. Resolving these in Step 2 prevents double-counting and unit distortion before exporting client deliverables.`
    });
  } else {
    insights.push({
      tag: 'Assurance Ready',
      severity: 'good',
      title: '100% Data Quality Score — Ready for Client Delivery',
      body: `All ${dq.totalIssues} detected anomalies have been reconciled and logged in the immutable Audit Trail with EPA GHG Hub 2024 & eGRID2022 citations.`
    });
  }

  // 3. Engineering / ISO 50001 / Savings Opportunity
  const bestEcm = [...ecm.projects].sort((a, b) => a.paybackYears - b.paybackYears)[0];
  if (bestEcm && Number.isFinite(bestEcm.paybackYears)) {
    insights.push({
      tag: 'Quick Win ECM',
      severity: 'good',
      title: `Fastest Payback: ${bestEcm.title} (${fmt(bestEcm.paybackYears, 2)} yrs)`,
      body: `Saves ${fmtUsd(bestEcm.annualSavingsUsd)}/yr and abates ${fmt(bestEcm.annualCarbonTco2e, 1)} tCO₂e/yr for ${fmtUsd(bestEcm.capex)} CapEx. Total portfolio NPV is ${fmtUsd(ecm.totals.totalNpv10yr)}.`
    });
  }

  // 4. Regression / Drift or Dual Reporting
  if (regression.valid && regression.driftDetected) {
    insights.push({
      tag: 'ISO 50001 Drift',
      severity: 'warn',
      title: `CUSUM detects +${fmt(regression.finalCusum, 0)} kWh above baseline`,
      body: `Energy-vs-production baseline (R² = ${regression.r2.toFixed(2)}) shows upward drift. Interval off-hours baseload is ${fmt(intervalStats.baseloadKw, 0)} kW (${fmt(intervalStats.baseloadPct, 0)}% of peak)—prioritize compressed air leak & night-setback checks.`
    });
  } else {
    insights.push({
      tag: 'Scope 2 Strategy',
      severity: 'info',
      title: `Market-Based Scope 2 Opportunity (${ghg.egridInfo.code})`,
      body: `Grid electricity emits ${fmt(ghg.scope2Location, 1)} tCO₂e under EPA eGRID ${ghg.egridInfo.code} (${ghg.egridInfo.kgCO2ePerKWh} kg CO₂e/kWh). Procuring 50% RECs would immediately cut market-based emissions by ${fmt(ghg.scope2Location * 0.5, 1)} tCO₂e.`
    });
  }

  return insights;
}

function buildCompactContextForLLM(ctx) {
  const { dataset, ghg, dq, regression, intervalStats, ecm, columnMapping } = ctx;
  return JSON.stringify({
    organization: dataset.orgName,
    uploadedColumnMapping: columnMapping || 'Standard Schema',
    rowCount: ctx.cleanedRows.length,
    auditReadinessPct: dq.score,
    openIssues: ctx.issues.filter(i => !i.resolved).map(i => ({ type: i.type, period: i.period, facility: i.facility, desc: i.description })),
    ghgTotals_tCO2e: {
      scope1: Number(ghg.scope1.toFixed(1)),
      scope2_location: Number(ghg.scope2Location.toFixed(1)),
      scope2_market: Number(ghg.scope2Market.toFixed(1)),
      scope3: Number(ghg.scope3.toFixed(1)),
      total: Number(ghg.totalTco2e.toFixed(1)),
      egrid: ghg.egridInfo.code,
      recPct: ghg.recPct
    },
    totalUtilitySpendUSD: Math.round(ghg.totalCostUsd),
    facilities: ghg.facilities.map(f => ({
      name: f.facility,
      tco2e: Number(f.total.toFixed(1)),
      spendUSD: Math.round(f.cost),
      elecKwh: Math.round(f.elecKwh),
      gasTherms: Math.round(f.gasTherms)
    })),
    iso50001Regression: regression.valid ? { r2: Number(regression.r2.toFixed(3)), finalCusumKwh: regression.finalCusum, driftDetected: regression.driftDetected } : null,
    intervalDemand: { peakKw: intervalStats.peakKw, baseloadKw: intervalStats.baseloadKw, loadFactorPct: Number(intervalStats.loadFactorPct.toFixed(1)) },
    ecmPortfolio: {
      count: ecm.projects.length,
      totalCapex: ecm.totals.totalCapex,
      annualSavingsUSD: Math.round(ecm.totals.totalAnnualSavingsUsd),
      annualCarbonTco2e: Number(ecm.totals.totalAnnualCarbonTco2e.toFixed(1)),
      paybackYears: Number(ecm.totals.portfolioPayback.toFixed(2))
    }
  });
}

function deterministicAnswer(prompt, ctx) {
  const q = prompt.toLowerCase();
  const { dataset, ghg, dq, regression, intervalStats, ecm, columnMapping } = ctx;
  const colPeriod = columnMapping?.period || 'period';
  const colFac = columnMapping?.facility || 'facility';
  const colQty = columnMapping?.quantity || 'quantity';
  const colUnit = columnMapping?.unit || 'unit';

  // Power Query M code requests
  if (q.includes('power query') || q.includes('m code') || q.includes('formula') || q.includes('excel') || q.includes('split') || q.includes('date') || q.includes('duplicate') || q.includes('unit')) {
    if (q.includes('date') || q.includes('month') || q.includes('period')) {
      return `Here is a Power Query (M) snippet to normalize your \`${colPeriod}\` column into a clean \`YYYY-MM\` billing period:\n\n` +
        `\`\`\`powerquery\nAddedPeriod = Table.AddColumn(\n    PreviousStep,\n    "BillingMonth",\n    each Date.ToText(Date.From([${colPeriod}]), "yyyy-MM"),\n    type text\n)\n\`\`\`\n\n` +
        `In Excel: **Add Column → Custom Column** and paste the \`each ...\` expression. For full folder ingestion + EPA factor joins, open **Step 2: Clean & Power Query**.`;
    }
    if (q.includes('duplicate')) {
      return `To remove duplicate utility bills in Power Query without losing valid months, deduplicate on the composite key (\`${colPeriod}\`, \`${colFac}\`, \`utility_type\`, \`${colQty}\`):\n\n` +
        `\`\`\`powerquery\nDeduplicated = Table.Distinct(\n    PreviousStep,\n    {"${colPeriod}", "${colFac}", "utility_type", "${colQty}"}\n)\n\`\`\`\n\n` +
        `In Excel: hold **Ctrl**, click those 4 columns, then **Home → Remove Rows → Remove Duplicates**.`;
    }
    return `Here is a Power Query (M) unit-normalization step tailored to your active columns (\`${colQty}\`, \`${colUnit}\`):\n\n` +
      `\`\`\`powerquery\nNormalizedQty = Table.AddColumn(\n    PreviousStep,\n    "Canonical_Qty",\n    each if Text.Lower([${colUnit}]) = "mwh" then [${colQty}] * 1000\n         else if Text.Lower([${colUnit}]) = "ccf" then [${colQty}] * 1.037\n         else if Text.Lower([${colUnit}]) = "gal" and Text.Contains(Text.Lower([utility_type]), "water") then [${colQty}] / 1000\n         else Number.Abs([${colQty}]),\n    type number\n)\n\`\`\`\n\n` +
      `Tip: You can download all 5 linked Power Query M scripts for this dataset in **Step 2 → Power Query (M) Studio**.`;
  }

  // Client meeting / Executive summary requests
  if (q.includes('summary') || q.includes('client') || q.includes('meeting') || q.includes('executive') || q.includes('brief')) {
    const topCat = ghg.categories[0];
    const topFac = ghg.facilities[0];
    return `**Client Executive Brief — ${dataset.orgName}**\n` +
      `• **Total Footprint:** ${fmt(ghg.totalTco2e, 1)} tCO₂e (${ghg.method === 'market' ? 'Market-Based' : 'Location-Based'}) across ${ghg.facilities.length} facility(ies), with ${fmtUsd(ghg.totalCostUsd)} in total utility spend.\n` +
      `• **Primary Driver:** ${topCat ? `${topCat.label} (${fmt(topCat.tco2e, 1)} tCO₂e)` : 'Electricity & Natural Gas'}${topFac ? `, led by ${topFac.facility} (${fmt(topFac.total, 1)} tCO₂e)` : ''}.\n` +
      `• **Data Integrity:** Audit Readiness Score is **${dq.score}%** (${dq.resolvedCount}/${dq.totalIssues} anomalies reconciled).\n` +
      `• **Recommended Action:** Executing the ${ecm.projects.length} modeled ECMs saves **${fmtUsd(ecm.totals.totalAnnualSavingsUsd)}/yr** (${fmt(ecm.totals.portfolioPayback, 2)}-yr blended payback) and cuts **${fmt(ecm.totals.totalAnnualCarbonTco2e, 1)} tCO₂e/yr**.`;
  }

  // Data quality / messy data requests
  if (q.includes('messy') || q.includes('issue') || q.includes('anomal') || q.includes('error') || q.includes('clean') || q.includes('missing')) {
    const open = ctx.issues.filter(i => !i.resolved);
    if (!open.length) {
      return `Your dataset is currently **100% reconciled** (0 open anomalies; ${dq.resolvedCount} resolved and logged to the Audit Trail). You can export the clean 8-sheet Excel workbook right now.`;
    }
    return `Found **${open.length} open data quality anomalies** (Audit Readiness: ${dq.score}%):\n` +
      open.slice(0, 6).map(i => `• **${i.id} (${i.type}):** ${i.period} — ${i.facility}: ${i.description} → *Fix: ${i.proposedFix}*`).join('\n') +
      `\n\nGo to **Step 2: Clean & Power Query** and click **Auto-Resolve All Issues** to apply these fixes and log them to the Audit Trail.`;
  }

  // Savings / Cost / Engineering / ISO 50001
  if (q.includes('saving') || q.includes('cost') || q.includes('ecm') || q.includes('project') || q.includes('iso') || q.includes('peak') || q.includes('demand')) {
    const top3 = [...ecm.projects].sort((a, b) => b.annualSavingsUsd - a.annualSavingsUsd).slice(0, 3);
    return `**Top Engineering Savings Opportunities (${fmtUsd(ecm.totals.totalAnnualSavingsUsd)}/yr total):**\n` +
      top3.map((p, idx) => `${idx + 1}. **${p.title}** (${p.facility}) — Saves **${fmtUsd(p.annualSavingsUsd)}/yr** & ${fmt(p.annualCarbonTco2e, 1)} tCO₂e/yr | CapEx ${fmtUsd(p.capex)} | Payback **${fmt(p.paybackYears, 2)} yrs**`).join('\n') +
      `\n\n**ISO 50001 / Interval Context:** Peak 15-min demand is **${fmt(intervalStats.peakKw, 0)} kW** with **${fmt(intervalStats.baseloadPct, 0)}%** off-hours baseload.${regression.valid ? ` EnPI regression R² = ${regression.r2.toFixed(3)}.` : ''}`;
  }

  // Default comprehensive GHG breakdown answer
  return `**Active Dataset Snapshot — ${dataset.orgName}**\n` +
    `• **Scope 1 (Direct):** ${fmt(ghg.scope1, 1)} tCO₂e\n` +
    `• **Scope 2 (Electricity, ${ghg.egridInfo.code}):** ${fmt(ghg.scope2Location, 1)} tCO₂e Location-Based / ${fmt(ghg.scope2Market, 1)} tCO₂e Market-Based (${ghg.recPct}% RECs)\n` +
    `• **Scope 3 (Water & Waste):** ${fmt(ghg.scope3, 1)} tCO₂e (Waste diversion: ${fmt(ghg.wasteDiversionPct, 1)}%)\n` +
    `• **Total Spend:** ${fmtUsd(ghg.totalCostUsd)} | **Audit Score:** ${dq.score}%\n\n` +
    `Try asking: *"Summarize for a client meeting"*, *"What's messy in my data?"*, *"Top 3 cost savings"*, or *"Write a Power Query formula to fix dates"*. (Or add an OpenAI/Anthropic API key above for live LLM mode.)`;
}

export async function askAIAnalyst(prompt, ctx, apiConfig = {}) {
  const { provider = 'builtin', apiKey = '' } = apiConfig;
  const trimmedKey = String(apiKey || '').trim();

  if (provider === 'openai' && trimmedKey) {
    const systemMsg = `You are a senior Energy & Sustainability Engineer (GHG Protocol, ISO 50001, ISO 14001, Excel Power Query M). Answer concisely using the exact JSON data provided. When asked for Power Query M, write valid copy-pasteable M code.\n\nACTIVE DATASET:\n${buildCompactContextForLLM(ctx)}`;
    const resp = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${trimmedKey}`
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        messages: [
          { role: 'system', content: systemMsg },
          { role: 'user', content: prompt }
        ],
        temperature: 0.3
      })
    });
    if (!resp.ok) {
      const errText = await resp.text();
      throw new Error(`OpenAI API error (${resp.status}): ${errText.slice(0, 140)}`);
    }
    const data = await resp.json();
    return { mode: 'OpenAI (gpt-4o-mini)', text: data.choices?.[0]?.message?.content || 'No response returned.' };
  }

  if (provider === 'anthropic' && trimmedKey) {
    const systemMsg = `You are a senior Energy & Sustainability Engineer (GHG Protocol, ISO 50001, ISO 14001, Excel Power Query M). Answer concisely using the exact JSON data provided.\n\nACTIVE DATASET:\n${buildCompactContextForLLM(ctx)}`;
    const resp = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': trimmedKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true'
      },
      body: JSON.stringify({
        model: 'claude-3-5-sonnet-latest',
        max_tokens: 900,
        system: systemMsg,
        messages: [{ role: 'user', content: prompt }]
      })
    });
    if (!resp.ok) {
      const errText = await resp.text();
      throw new Error(`Anthropic API error (${resp.status}): ${errText.slice(0, 140)}`);
    }
    const data = await resp.json();
    return { mode: 'Anthropic (Claude)', text: data.content?.[0]?.text || 'No response returned.' };
  }

  return { mode: 'Built-In Analyst', text: deterministicAnswer(prompt, ctx) };
}
