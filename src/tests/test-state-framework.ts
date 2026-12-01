/**
 * State framework (WP-S0) checks that are not tax cases: year selection, one path per state, credit ordering, panels.
 * Tax results of each state are cases in coverage/cases/states/XX.json.
 */
import assert from 'assert';
import { calculateTaxes, getStateTaxRule, reciprocalListOf, stateNameOf, STATE_TAX_RULES, SUPPORTED_TAX_YEARS } from '../tax-engine.js';
import { STATE_MODULES } from '../state-rules/index.js';
import { finalizeModuleReturn, runModuleReturn } from '../state-rules/engine.js';
import { collectStateDocuments } from '../state-rules/common.js';
import { getStateCatalogEntry, getStateCatalogForSection, savedPanelFallbackEntry, STATE_PANEL_CATALOG } from '../state-panel-catalog.js';
import type { StateComputation, StateContext, StateModule } from '../state-rules/types.js';
import { makeState } from './helpers.js';

// 1. Every registered module: one path, years only from SUPPORTED_TAX_YEARS, panel keys unique and prefixed.
const panelKeys = new Set<string>();
for (const [code, m] of Object.entries(STATE_MODULES)) {
  assert.strictEqual(m.code, code);
  // The legacy table and the shared panel catalog are only for the states without a module: a registered state must
  // have no block in STATE_TAX_RULES and no line in STATE_PANEL_CATALOG.
  assert.ok(!(code in STATE_TAX_RULES), `${code}: registered as a module but still has a block in the legacy STATE_TAX_RULES table`);
  for (const e of STATE_PANEL_CATALOG) {
    assert.ok(e.states === '*' || !e.states.includes(code), `${code}: registered as a module but the shared panel catalog still lists ${e.key} for it`);
  }
  assert.strictEqual(getStateTaxRule(code).formResident, m.forms.resident, `${code}: the label descriptor must come from the module`);
  assert.deepStrictEqual(reciprocalListOf(code), m.reciprocalWith);
  assert.strictEqual(stateNameOf(code), m.name);
  for (const y of Object.keys(m.years)) assert.ok((SUPPORTED_TAX_YEARS as number[]).includes(Number(y)), `${code}: year ${y} is not a supported tax year`);
  for (const p of m.panels) {
    assert.ok(p.key.startsWith(code.toLowerCase() + '-'), `${code}: panel key ${p.key} must start with "${code.toLowerCase()}-"`);
    assert.ok(!panelKeys.has(p.key), `panel key ${p.key} is used twice`);
    panelKeys.add(p.key);
  }
  // The shared '*' panels are not offered for a migrated state: only its module's panels.
  for (const sec of ['other-income', 'adjustments', 'credits', 'itemized'] as const) {
    const offered = getStateCatalogForSection(code, sec).map(e => e.key);
    assert.deepStrictEqual(offered, m.panels.filter(p => p.section === sec).map(p => p.key));
  }
}
console.log(`✓ State modules registered: ${Object.keys(STATE_MODULES).join(', ')} (one path each, panels unique)`);

// 2. A year the module does not have: "not supported", nothing figured, never another year's rules.
const pa = STATE_MODULES.PA as StateModule<any>;
const state2025 = makeState({ residentState: 'PA', w2s: [{ box1: 50000, states: [{ state: 'PA', stateWages: 50000, stateTaxWithheld: 1535 }] }] });
const fed = calculateTaxes(state2025);
const ctx = (year: number): StateContext => ({ code: 'PA', year: year as any, residency: 'resident', input: { ...state2025, year: year as any }, federal: fed, documents: collectStateDocuments(state2025, 'PA', 'PA'), panels: [], otherStateReturns: [] });
const unsupported = runModuleReturn(pa, ctx(2027));
assert.strictEqual(unsupported.supported, false);
assert.strictEqual(unsupported.stateTaxLiability, 0);
assert.strictEqual(unsupported.netOutcome, 0);
assert.ok((unsupported.unsupportedReason || '').includes('2027'));
assert.strictEqual(runModuleReturn(pa, ctx(2025)).supported, true);
console.log('✓ A year a module does not have gives an explicit "not supported" return');

// 3. Credit order: nonrefundable credits are limited to the tax in order; refundable credits and payments refund.
const comp: StateComputation = {
  filingStatus: 'S', filingStatusLabel: 'Single', startingPoint: { label: 'x', amount: 10000 }, stateIncome: 10000, deductions: 0, exemptions: 0,
  taxableIncome: 10000, taxBeforeCredits: 300,
  credits: [
    { id: 'a', label: 'A', amount: 200, refundable: false },
    { id: 'b', label: 'B', amount: 250, refundable: false },
    { id: 'c', label: 'C', amount: 400, refundable: true },
  ],
  otherTaxes: [{ line: '25', label: 'Use tax', amount: 20 }],
  payments: [{ id: 'withholding', label: 'W', amount: 50 }],
  lines: {}, steps: [], notes: [],
};
const fin = finalizeModuleReturn(pa, ctx(2025), comp);
assert.deepStrictEqual(fin.credits!.map(c => c.allowed), [200, 100, 400]);
assert.strictEqual(fin.totalTax, 20); // 300 - 300 + 20
assert.strictEqual(fin.totalPayments, 450);
assert.strictEqual(fin.refund, 430);
assert.strictEqual(fin.isRefund, true);
console.log('✓ Nonrefundable credits limited to tax in order; refundable credits produce a refund');

// 4. State withholding from every document that carries it (W-2 box 17, 1099s, W-2G); a 1099 with no state is the
// resident state's.
const docs = collectStateDocuments(makeState({
  residentState: 'PA',
  w2s: [{ box1: 1000, states: [{ state: 'PA', stateWages: 1000, stateTaxWithheld: 10 }, { state: 'NJ', stateWages: 500, stateTaxWithheld: 5 }] }],
  otherIncome: { interest: 0, sources: [
    { id: 7, type: '1099-R', payer: 'P', amount: 100, stateTaxWithheld: 3 },
    { id: 8, type: 'W-2G', payer: 'C', amount: 100, state: 'PA', stateTaxWithheld: 2 },
    { id: 9, type: '1099-NEC', payer: 'N', amount: 100, state: 'NJ', stateTaxWithheld: 4 }] },
}), 'PA', 'PA');
assert.strictEqual(docs.reduce((s, d) => s + d.stateTaxWithheld, 0), 15);
console.log('✓ State withholding collected from W-2s, 1099s and W-2Gs');

// 5. The three kinds of state after the legacy table was cut down to Massachusetts and the no-income-tax states.
const wagesIn = (resident: string, work: string, wages = 60000) => makeState({
  residentState: resident,
  w2s: [{ box1: wages, states: [{ state: work, stateWages: wages, stateTaxWithheld: 1000 }] }],
});
const returnFor = (s: ReturnType<typeof makeState>, code: string) => calculateTaxes(s).stateReturnsCalc.find(r => r.state === code)!;
const generalKeys = (sec: 'other-income' | 'adjustments' | 'credits' | 'itemized') =>
  STATE_PANEL_CATALOG.filter(e => e.states === '*' && e.section === sec).map(e => e.key);

// 5a. A registered state (Pennsylvania): module return as resident and as nonresident; reciprocity from the modules.
const paRes = returnFor(wagesIn('PA', 'PA'), 'PA');
assert.strictEqual(paRes.engine, 'module');
assert.strictEqual(paRes.hasIncomeTax, true);
assert.ok(paRes.stateTaxLiability > 0);
const paNr = returnFor(wagesIn('MA', 'PA'), 'PA');
assert.strictEqual(paNr.engine, 'module');
assert.strictEqual(paNr.residentStatus, 'non_resident');
const recip = STATE_MODULES.PA.reciprocalWith[0];
assert.ok(recip && STATE_MODULES[recip], 'PA must have a reciprocal state with a module');
const paRecip = returnFor(wagesIn(recip, 'PA'), 'PA');
assert.strictEqual(paRecip.reciprocityExemption, true);
assert.strictEqual(paRecip.stateTaxLiability, 0);

// 5b. Massachusetts: still the legacy table, as resident and as nonresident; its own panels plus the '*' panels.
assert.strictEqual(getStateTaxRule('MA'), STATE_TAX_RULES.MA);
assert.strictEqual(getStateTaxRule('MA').hasIncomeTax, true);
assert.strictEqual(stateNameOf('MA'), 'Massachusetts');
assert.deepStrictEqual(reciprocalListOf('MA'), []);
const maRes = returnFor(wagesIn('MA', 'MA'), 'MA');
assert.notStrictEqual(maRes.engine, 'module');
assert.strictEqual(maRes.formName, 'Form 1');
assert.ok(maRes.stateTaxLiability > 0);
const maNr = returnFor(wagesIn('PA', 'MA'), 'MA');
assert.strictEqual(maNr.formName, 'Form 1-NR/PY');
assert.ok(maNr.stateTaxLiability > 0);
assert.deepStrictEqual(getStateCatalogForSection('MA', 'adjustments').map(e => e.key),
  ['ma-rent-deduction', 'ma-commuter-deduction'].concat(generalKeys('adjustments')));
assert.deepStrictEqual(getStateCatalogForSection('MA', 'credits').map(e => e.key), ['ma-circuit-breaker'].concat(generalKeys('credits')));

// 5c. A state with no income tax (Texas, Nevada): no tax as resident or nonresident; only the '*' panels.
assert.strictEqual(getStateTaxRule('TX').hasIncomeTax, false);
const txRes = returnFor(wagesIn('TX', 'TX'), 'TX');
assert.strictEqual(txRes.hasIncomeTax, false);
assert.strictEqual(txRes.stateTaxLiability, 0);
const nvNr = returnFor(wagesIn('PA', 'NV'), 'NV');
assert.strictEqual(nvNr.hasIncomeTax, false);
assert.strictEqual(nvNr.stateTaxLiability, 0);
for (const sec of ['other-income', 'adjustments', 'credits', 'itemized'] as const) {
  assert.deepStrictEqual(getStateCatalogForSection('TX', sec).map(e => e.key), generalKeys(sec));
}

// 5d. A panel saved under a catalog key that is no longer offered still has something to show.
assert.strictEqual(getStateCatalogEntry('ny-529-deduction'), undefined);
const saved = savedPanelFallbackEntry('ny-529-deduction', 'ny', 'adjustments');
assert.deepStrictEqual(saved.states, ['NY']);
assert.ok(saved.title.includes('ny-529-deduction') && !saved.fields);
console.log('✓ Legacy table only for MA and the no-income-tax states; registered, MA and no-tax states all read correctly');

// 6. Washington: no tax on wages, an excise tax on long-term capital gains. The return figures the excise tax (and
// counts as a tax for the resident credit), but reads as a state without a wage tax.
assert.strictEqual(getStateTaxRule('WA').hasIncomeTax, false);
const waState = makeState({
  year: 2024, residentState: 'WA',
  w2s: [{ box1: 150000, states: [{ state: 'WA', stateWages: 150000, stateTaxWithheld: 0 }] }],
  otherIncome: { interest: 0, capitalGains: { shortTerm: 0, longTerm: 370000 } },
});
const waCalc = calculateTaxes(waState);
const waRes = waCalc.stateReturnsCalc.find(r => r.state === 'WA')!;
assert.strictEqual(waRes.hasIncomeTax, true);
assert.strictEqual(waRes.noWageTaxLabel, 'Capital gains excise tax');
assert.ok(waRes.stateTaxLiability > 0);
const waLine = waCalc.unifiedSummaryCalc.lines.find(l => l.jurisdiction.startsWith('Washington'))!;
assert.strictEqual(waLine.badge, '🌴 No wage tax • Capital gains excise tax');
assert.strictEqual(paRes.noWageTaxLabel, undefined);
console.log('✓ Washington reads as no wage tax plus the capital gains excise tax');

console.log('\nState framework checks passed.');
