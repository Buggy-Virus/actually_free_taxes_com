/**
 * State framework (WP-S0) checks that are not tax cases: year selection, one path per state, credit ordering, panels.
 * Tax results of each state are cases in coverage/cases/states/XX.json.
 */
import assert from 'assert';
import { calculateTaxes, getStateTaxRule, SUPPORTED_TAX_YEARS } from '../tax-engine.js';
import { STATE_MODULES } from '../state-rules/index.js';
import { finalizeModuleReturn, runModuleReturn } from '../state-rules/engine.js';
import { collectStateDocuments } from '../state-rules/common.js';
import { getStateCatalogForSection } from '../state-panel-catalog.js';
import type { StateComputation, StateContext, StateModule } from '../state-rules/types.js';
import { makeState } from './helpers.js';

// 1. Every registered module: one path, years only from SUPPORTED_TAX_YEARS, panel keys unique and prefixed.
const panelKeys = new Set<string>();
for (const [code, m] of Object.entries(STATE_MODULES)) {
  assert.strictEqual(m.code, code);
  // A registered state may still have a block in the legacy STATE_TAX_RULES table and lines in the shared panel catalog:
  // they stay in place until every state batch has merged (see docs/state_module_guide.md). What must hold is that the
  // module wins, so the legacy rule and the legacy panels are never read for it.
  assert.strictEqual(getStateTaxRule(code).formResident, m.forms.resident, `${code}: the module must take precedence over the legacy table`);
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

console.log('\nState framework checks passed.');
