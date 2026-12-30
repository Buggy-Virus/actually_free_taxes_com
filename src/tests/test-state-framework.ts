/**
 * State framework (WP-S0) checks that are not tax cases: year selection, one path per state, credit ordering, panels,
 * and the residency periods and income split of WP-M1.
 * Tax results of each state are cases in coverage/cases/states/XX.json.
 */
import assert from 'assert';
import { calculateTaxes, getStateTaxRule, reciprocalListOf, stateNameOf, STATE_TAX_RULES, SUPPORTED_TAX_YEARS } from '../tax-engine.js';
import { STATE_MODULES } from '../state-rules/index.js';
import { azForm309 } from '../state-rules/az.js';
import { buildModuleStateCalcBlocks, finalizeModuleReturn, runModuleReturn } from '../state-rules/engine.js';
import { incomeSplitWithStateLossRules } from '../state-rules/income-with-state-loss-rules.js';
import { collectStateDocuments, legacyOtherStateCredit } from '../state-rules/common.js';
import { allocateIncome, partYearInfo, residencyPlan, formRatio, monthsOfResidence } from '../state-rules/residency.js';
import { getStateCatalogEntry, getStateCatalogForSection, savedPanelFallbackEntry, STATE_PANEL_CATALOG } from '../state-panel-catalog.js';
import { localPanelsFor } from '../local-rules/index.js';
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
  // The shared '*' panels are not offered for a migrated state: only its module's panels, then its local modules' (WP-L1).
  for (const sec of ['other-income', 'adjustments', 'credits', 'itemized'] as const) {
    const offered = getStateCatalogForSection(code, sec).map(e => e.key);
    assert.deepStrictEqual(offered, m.panels.concat(localPanelsFor(code)).filter(p => p.section === sec).map(p => p.key));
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

// WP-M1. Residency periods.
// (a) One period covering the whole year is a full-year resident return, identical to the return with no periods.
const fyBase = makeState({ year: 2025, residentState: 'GA', w2s: [{ box1: 70000, states: [{ state: 'GA', stateWages: 70000, stateTaxWithheld: 2500 }] }] });
const fyPeriod = makeState({ ...fyBase, residencyPeriods: [{ id: 1, state: 'GA', from: '2025-01-01', to: '2025-12-31' }] });
const fyA = calculateTaxes(fyBase).stateReturnsCalc;
const fyB = calculateTaxes(fyPeriod).stateReturnsCalc;
assert.deepStrictEqual(fyB.map(r => [r.state, r.residentStatus, r.stateTaxLiability, r.netOutcome]), fyA.map(r => [r.state, r.residentStatus, r.stateTaxLiability, r.netOutcome]));
// A single full-year period in another state than residentState wins (the periods are the newer input).
assert.strictEqual(calculateTaxes(makeState({ ...fyBase, residencyPeriods: [{ id: 1, state: 'NC', from: '2025-01-01', to: '2025-12-31' }] })).stateReturnsCalc[0].state, 'NC');
console.log('✓ One full-year period is the same full-year resident return');

// (b) A move from Georgia to Massachusetts (neither has a part-year method yet; New Jersey, the first example, has one
// since WP-M1): two part-year returns that say so, never a full-year resident return, and nothing counted in the totals.
const mover = makeState({
  year: 2025, residentState: 'NJ',
  residencyPeriods: [{ id: 1, state: 'GA', from: '2025-01-01', to: '2025-06-30' }, { id: 2, state: 'NJ', locality: 'Newark', from: '2025-07-01', to: '2025-12-31' }],
  w2s: [{ box1: 80000, states: [{ state: 'GA', stateWages: 40000, stateTaxWithheld: 1500 }, { state: 'NJ', stateWages: 40000, stateTaxWithheld: 900 }] }],
});
const moverCalc = calculateTaxes(makeState({
  year: 2025, residentState: 'MA',
  residencyPeriods: [{ id: 1, state: 'GA', from: '2025-01-01', to: '2025-06-30' }, { id: 2, state: 'MA', locality: 'Boston', from: '2025-07-01', to: '2025-12-31' }],
  w2s: [{ box1: 80000, states: [{ state: 'GA', stateWages: 40000, stateTaxWithheld: 1500 }, { state: 'MA', stateWages: 40000, stateTaxWithheld: 900 }] }],
}));
// Only Massachusetts: it is the one state sure to have no part-year method while the other modules gain theirs.
for (const code of ['MA']) {
  const r = moverCalc.stateReturnsCalc.find(x => x.state === code)!;
  assert.strictEqual(r.residentStatus, 'part_year', `${code} is part-year`);
  assert.strictEqual(r.partYearNotFigured, true, `${code} part-year is not figured yet`);
  assert.strictEqual(r.supported, false);
  assert.strictEqual(r.stateTaxLiability, 0);
  assert.strictEqual(r.stateWithholding, 0);
  assert.ok((r.unsupportedReason || '').includes('part-year'), r.unsupportedReason);
  const line = moverCalc.unifiedSummaryCalc.lines.find(l => l.jurisdiction.startsWith(r.stateName))!;
  assert.strictEqual(line.badge, 'Part-year return not figured yet');
  assert.ok(line.jurisdiction.includes('Part-year resident'));
}
assert.strictEqual(moverCalc.stateReturnsCalc.length, 2, 'no nonresident return for a part-year state');
console.log('✓ A part-year resident of a state without a part-year method gets a "not figured" return');

// (c) The split of income: W-2 state lines go to the state; the rest by days; assignment rows override.
const moverFed = calculateTaxes({ ...mover, otherIncome: { ...mover.otherIncome, interest: 3650 } });
const moverIn = { ...mover, otherIncome: { ...mover.otherIncome, interest: 3650 } };
const plan = residencyPlan(moverIn, 'NJ');
assert.strictEqual(plan.partYear, true);
assert.deepStrictEqual(plan.partYearStates, ['GA', 'NJ']);
assert.strictEqual(plan.residentState, 'NJ');
const items = allocateIncome(moverIn, moverFed, plan);
const ga = partYearInfo('GA', plan, items, moverFed, 2025);
assert.strictEqual(ga.residentDays, 181);
assert.strictEqual(ga.lines['1z'].state, 40000, 'W-2 GA state line');
assert.strictEqual(ga.lines['2b'].state, 1810, 'interest by days: 3,650 x 181 / 365');
assert.strictEqual(ga.lines['2b'].basis, 'items');
const withRow = { ...moverIn, incomeAssignments: [{ id: 1, item: 'interest', periodId: 2 }] };
const gaRow = partYearInfo('GA', residencyPlan(withRow, 'NJ'), allocateIncome(withRow, moverFed, residencyPlan(withRow, 'NJ')), moverFed, 2025);
assert.strictEqual(gaRow.lines['2b'].state, 0, 'interest assigned to the NJ period');
const njRow = partYearInfo('NJ', residencyPlan(withRow, 'NJ'), allocateIncome(withRow, moverFed, residencyPlan(withRow, 'NJ')), moverFed, 2025);
assert.strictEqual(njRow.lines['2b'].state, 3650);
// An amount sourced to Georgia while living in New Jersey counts in Georgia's column as sourced, not resident.
const sourced = { ...moverIn, incomeAssignments: [{ id: 1, item: 'interest', periodId: 2, state: 'GA', amount: 1000 }, { id: 2, item: 'interest', periodId: 2 }] };
const gaSrc = partYearInfo('GA', residencyPlan(sourced, 'NJ'), allocateIncome(sourced, moverFed, residencyPlan(sourced, 'NJ')), moverFed, 2025);
assert.strictEqual(gaSrc.lines['2b'].sourced, 1000);
assert.strictEqual(gaSrc.lines['2b'].resident, 0);
assert.strictEqual(formRatio(1, 3, 3), 0.333);
assert.strictEqual(formRatio(5, 4, 4), 1);
console.log('✓ Income is split by W-2 state lines, by days, and by the user\'s assignments');

// (d) A state with no income tax in a move gets its usual "no tax" return, marked part-year.
const fromTexas = calculateTaxes(makeState({ ...mover, residencyPeriods: [{ id: 1, state: 'TX', from: '2025-01-01', to: '2025-03-31' }, { id: 2, state: 'NJ', from: '2025-04-01', to: '2025-12-31' }] }));
const tx = fromTexas.stateReturnsCalc.find(r => r.state === 'TX')!;
assert.strictEqual(tx.residentStatus, 'part_year');
assert.strictEqual(tx.hasIncomeTax, false);
console.log('✓ A no-income-tax state in a move is a part-year "no tax" return');

// (e) Months of residence by each form's rule. July 1 - December 31, 2025 is six months under every rule; January 17 -
// December 31 has 15 days of January (counted only by "15 days or more"); Alabama rounds 184/365 x 12 = 6.05.
const jul = [{ startDay: 182, endDay: 365 }];
const jan17 = [{ startDay: 17, endDay: 365 }];
assert.strictEqual(monthsOfResidence(jul, 2025, 'at_least_15_days'), 6);
assert.strictEqual(monthsOfResidence(jul, 2025, 'more_than_15_days'), 6);
assert.strictEqual(monthsOfResidence(jul, 2025, 'rounded_share'), 6);
assert.strictEqual(monthsOfResidence(jan17, 2025, 'at_least_15_days'), 12);
assert.strictEqual(monthsOfResidence(jan17, 2025, 'more_than_15_days'), 11);
assert.strictEqual(monthsOfResidence([{ startDay: 1, endDay: 15 }], 2025, 'rounded_share'), 0);
console.log('✓ Months of residence follow the form\'s rule');

// (f) Washington's part-year return never uses the days split, so the note about items split by days is left off; a
// state that uses it keeps the note.
const waMover = makeState({
  year: 2025, residentState: 'TX', w2s: [{ box1: 40000, states: [{ state: 'TX', stateWages: 40000 }] }], otherIncome: { ...makeState({}).otherIncome, interest: 3650 },
  residencyPeriods: [{ id: 1, state: 'WA', from: '2025-01-01', to: '2025-06-30' }, { id: 2, state: 'TX', from: '2025-07-01', to: '2025-12-31' }],
});
const waPy = calculateTaxes(waMover).stateReturnsCalc.find(r => r.state === 'WA')!;
assert.strictEqual(waPy.residentStatus, 'part_year');
assert.ok(!(waPy.notes || []).some(n => n.includes('split by days of residence')), 'no days-split note on the Washington return');
const njPy = calculateTaxes({ ...waMover, residencyPeriods: [{ id: 1, state: 'NJ', from: '2025-01-01', to: '2025-06-30' }, { id: 2, state: 'TX', from: '2025-07-01', to: '2025-12-31' }] }).stateReturnsCalc.find(r => r.state === 'NJ')!;
assert.ok((njPy.notes || []).some(n => n.includes('split by days of residence')), 'the days-split note stays on a state that uses the split');
console.log('✓ A module can leave off the days-split note (Washington)');

// (g) WP-M2, Arizona Form 309 Part II: the instructions' two worked examples (2024 and 2025 instructions, same figures).
// Mr. and Mrs. F (State XY): 730 x 16,000 / 58,000 (.2759) = 201; 486 x 16,000 / 16,000 = 486; credit 201.
const xy = azForm309({ line7: 730, line8: 16000, line9: 58000, line12: 486, line13: 16000, line14: 16000 });
assert.deepStrictEqual([xy['10-x10000'], xy['11'], xy['15-x10000'], xy['16'], xy['17']], [2759, 201, 10000, 486, 201]);
// Mr. and Mrs. R (State Z): 2,086 x 47,000 / 87,000 (.5402) = 1,127; 2,154 x 47,000 / 68,875 (.6824) = 1,470; credit 1,127.
const z = azForm309({ line7: 2086, line8: 47000, line9: 87000, line12: 2154, line13: 47000, line14: 68875 });
assert.deepStrictEqual([z['10-x10000'], z['11'], z['15-x10000'], z['16'], z['17']], [5402, 1127, 6824, 1470, 1127]);
console.log('✓ Arizona Form 309 matches the instructions\' worked examples');

// A test-only state 'ZZ' for checks (h) and (j): a module with no nonresident hook and no credit hook, so the engine
// falls back to the old nonresident approximation and the generic credit formula. It is reciprocal with Illinois. It is
// registered only while those checks run (withTestState) and taken out afterwards, so no real state has to stay without
// its hooks for these checks to keep their meaning.
const ZZ_TEST_STATE: StateModule<{ sources: string[]; rate: number }> = {
  code: 'ZZ',
  name: 'Testland',
  forms: { resident: 'Form ZZ-1', nonresident: 'Form ZZ-1NR' },
  years: { 2025: { sources: [], rate: 0.04 } },
  computeResident(ctx, rules) {
    const agi = Math.round(Number(ctx.federal.agiCalc.result) || 0);
    const tax = Math.round(agi * rules.rate);
    const osc = legacyOtherStateCredit(ctx, tax, agi);
    return {
      filingStatus: 'a', filingStatusLabel: 'Single', startingPoint: { label: 'Federal adjusted gross income', amount: agi },
      stateIncome: agi, deductions: 0, exemptions: 0, taxableIncome: agi, taxBeforeCredits: tax,
      credits: osc.total > 0 ? [{ id: 'other_states', label: 'Credit for tax paid to other states', amount: osc.total, refundable: false }] : [],
      otherTaxes: [], payments: [], lines: { '1': agi, '2': tax }, steps: [], notes: [], creditedStates: osc.credited,
    };
  },
  legacyNonresidentTax: (sourced, _status, rules) => ({ taxable: Math.max(0, sourced), tax: Math.max(0, sourced) * rules.rate, deduction: 0 }),
  reciprocalWith: ['IL'],
  panels: [],
};
function withTestState<T>(run: () => T): T {
  assert.ok(!STATE_MODULES.ZZ, 'ZZ is a test-only state code');
  STATE_MODULES.ZZ = ZZ_TEST_STATE;
  try { return run(); } finally { delete STATE_MODULES.ZZ; }
}
assert.ok(!ZZ_TEST_STATE.nonresident && !ZZ_TEST_STATE.computeNonresident && !ZZ_TEST_STATE.otherStateCredit, 'the test state has no hooks');

// (h) WP-M2, reciprocity covers wages only. An Illinois resident with wages in the test state alone gets the reciprocity
// return; with a 1099-NEC tagged to the test state as well, the test state (no nonresident hook) taxes that income on its
// approximate nonresident return, and says the return is an approximation.
const ilZz = (extra: boolean) => withTestState(() => calculateTaxes(makeState({
  year: 2025, residentState: 'IL', w2s: [{ box1: 50000, states: [{ state: 'ZZ', stateWages: 50000 }] }],
  otherIncome: { ...makeState({}).otherIncome, sources: extra ? [{ id: 1, type: '1099-NEC', payer: 'N', amount: 20000, state: 'ZZ' }] : [] },
})).stateReturnsCalc.find(r => r.state === 'ZZ')!);
assert.strictEqual(ilZz(false).reciprocityExemption, true);
const zzNec = ilZz(true);
assert.strictEqual(zzNec.reciprocityExemption, false, 'nonemployee compensation is not covered by reciprocity');
assert.strictEqual(zzNec.nonresidentApproximation, true);
assert.ok(zzNec.stateTaxLiability > 0 && (zzNec.notes || []).some(n => n.includes('is an approximation')));
assert.ok(!STATE_MODULES.ZZ, 'the test state is taken out after the check');
console.log('✓ Reciprocity covers wages only; a state without the nonresident hook says its return is an approximation');

// (i) WP-M2, reverse credit: a California resident with Arizona wages. Arizona (nonresidentCreditFor CA) credits the
// California tax on Form 140NR and is marked, so California gives no Schedule S credit for it.
const caAz = calculateTaxes(makeState({
  year: 2025, residentState: 'CA',
  w2s: [{ box1: 80000, states: [{ state: 'CA', stateWages: 80000 }] }, { box1: 40000, states: [{ state: 'AZ', stateWages: 40000 }] }],
})).stateReturnsCalc;
const azNr = caAz.find(r => r.state === 'AZ')!;
const caRes = caAz.find(r => r.state === 'CA')!;
assert.strictEqual(azNr.reverseCreditFor, 'CA');
assert.ok((azNr.creditedStates || []).some(c => c.fromState === 'CA' && c.creditAllowed > 0));
assert.ok(!(caRes.creditedStates || []).some(c => c.fromState === 'AZ'), 'no California credit for Arizona tax');
console.log('✓ A reverse credit is taken on the nonresident return and not again at home');

// (j) WP-M2, Pennsylvania rent, which reciprocity does not cover. New Jersey (its own Schedule NJ-COJ) credits the
// Pennsylvania tax on the rent and gives no approximation note; a resident state without its own credit schedule (the
// test state 'ZZ' above) keeps the generic formula and says so.
const njPa = calculateTaxes(makeState({
  year: 2025, residentState: 'NJ', w2s: [{ box1: 50000, states: [{ state: 'PA', stateWages: 50000 }] }],
  otherIncome: { ...makeState({}).otherIncome, scheduleERental: { grossRents: 18000, expenses: 5000, depreciation: 3000, propertyState: 'PA' } },
})).stateReturnsCalc;
const paNrRent = njPa.find(r => r.state === 'PA')!;
assert.strictEqual(paNrRent.residentStatus, 'non_resident');
assert.strictEqual(paNrRent.lines?.['1a'], 0, 'wages exempt under the agreement');
assert.strictEqual(paNrRent.lines?.['6'], 10000, 'the rent stays taxed');
const njRes = njPa.find(r => r.state === 'NJ')!;
assert.strictEqual(njRes.lines?.['COJ-PA-1'], 10000, 'Schedule NJ-COJ line 1: the rent, not the exempt wages');
assert.ok((njRes.lines?.['44'] ?? 0) > 0 && (njRes.creditedStates || []).some(c => c.fromState === 'PA' && c.creditAllowed > 0));
assert.ok(!(njRes.notes || []).some(n => n.includes('is an approximation')), 'New Jersey figures its own credit');
const zzPa = withTestState(() => calculateTaxes(makeState({
  year: 2025, residentState: 'ZZ', w2s: [{ box1: 50000, states: [{ state: 'PA', stateWages: 50000 }] }],
  otherIncome: { ...makeState({}).otherIncome, scheduleERental: { grossRents: 18000, expenses: 5000, depreciation: 3000, propertyState: 'PA' } },
})).stateReturnsCalc);
assert.ok((zzPa.find(r => r.state === 'ZZ')!.notes || []).some(n => n.includes('credit for tax paid to other states (PA) is an approximation')));
console.log('✓ New Jersey figures Schedule NJ-COJ; a resident state without its own credit schedule says the credit is the generic formula');

// (k) The federal excess business loss adjustment (Schedule 1 line 8p): a state that differs from the federal limit says so
// on its return, a state that follows it says nothing, and a state without a limit has no part of it, even when assigned.
const returnWithBusinessLoss = (taxYearOfReturn: 2024 | 2025 | 2026, homeStateCode: string, otherReturnInputs: object = {}) => calculateTaxes(makeState({
  year: taxYearOfReturn, residentState: homeStateCode, w2s: [{ box1: 600000, states: [{ state: homeStateCode, stateWages: 600000 }] }],
  otherIncome: { ...makeState({}).otherIncome, scheduleCBusinesses: [{ id: 1, name: 'Shop', expenses: { supplies: 500000 } }] }, ...otherReturnInputs,
}));
const businessLossNotesOf = (taxYearOfReturn: 2024 | 2025 | 2026, homeStateCode: string) => (returnWithBusinessLoss(taxYearOfReturn, homeStateCode).stateReturnsCalc.find(r => r.state === homeStateCode)!.notes || []).filter(n => /business loss/.test(n));
for (const [stateWithOwnForm, ownFormName] of [['KY', '461-K'], ['MI', 'MI-461']]) assert.strictEqual(businessLossNotesOf(2025, stateWithOwnForm).filter(n => n.includes(ownFormName)).length, 1, `${stateWithOwnForm}: one note naming its own form`);
assert.strictEqual(businessLossNotesOf(2026, 'SC').length, 1, 'South Carolina 2026 is not figured, and says so');
assert.strictEqual(businessLossNotesOf(2025, 'SC').length, 0);
assert.strictEqual(businessLossNotesOf(2025, 'NY').length, 0, 'a state that follows the federal limit has no note');
const moverWithLoss = { residencyPeriods: [{ id: 1, state: 'NY', from: '2025-01-01', to: '2025-06-30' }, { id: 2, state: 'AL', from: '2025-07-01', to: '2025-12-31' }], incomeAssignments: [{ id: 1, item: 'excessBusinessLoss', periodId: 2 }] };
const moverLossReturn = returnWithBusinessLoss(2025, 'AL', moverWithLoss);
const moverLossInput = makeState({ year: 2025, residentState: 'AL', ...moverWithLoss });
const moverLossPlan = residencyPlan(moverLossInput, 'AL');
const moverLossContext = { code: 'AL', year: 2025, residency: 'part_year', federal: moverLossReturn, treatmentOfFederalLossAmounts: STATE_MODULES.AL.treatmentOfFederalLossAmounts } as unknown as StateContext;
const partOfAdjustment = (homeStateCode: string) => incomeSplitWithStateLossRules(partYearInfo(homeStateCode, moverLossPlan, allocateIncome(moverLossInput, moverLossReturn, moverLossPlan), moverLossReturn, 2025), moverLossContext).lines['s1-8p'];
assert.strictEqual(partOfAdjustment('AL').federal, 187000);
assert.strictEqual(partOfAdjustment('AL').state, 0, 'Alabama has no limit, so no part of the adjustment');
console.log('✓ The federal excess business loss: states without a limit leave it out, and states whose own limit is not figured say so');

// (l) The federal net operating loss deduction (Schedule 1 line 8a): every module with an income tax states what the state
// does with it, and its income does as stated. The amounts on each state's lines are cases in coverage/cases/states/.
const returnWithEarlierLoss = (taxYearOfReturn: 2024 | 2025 | 2026, homeStateCode: string, lossDeductionAmount: number) => calculateTaxes(makeState({
  year: taxYearOfReturn, residentState: homeStateCode, w2s: [{ box1: 100000, states: [{ state: homeStateCode, stateWages: 100000 }] }],
  otherIncome: { ...makeState({}).otherIncome, otherIncomeItems: lossDeductionAmount ? [{ id: 1, line: '8a', amount: lossDeductionAmount }] : [] },
})).stateReturnsCalc.find(r => r.state === homeStateCode)!;
for (const [moduleStateCode, moduleOfState] of Object.entries(STATE_MODULES)) {
  if (moduleOfState.noWageTax) continue;
  const treatmentOfLosses = moduleOfState.treatmentOfFederalLossAmounts;
  assert.ok(treatmentOfLosses?.netOperatingLoss, `${moduleStateCode}: the module must state what it does with the federal net operating loss deduction`);
  // A state without the yearly limit deducted the whole loss in its own year, so what the federal return carries over is not deducted again.
  if (treatmentOfLosses!.excessBusinessLoss?.kind === 'left_out') assert.strictEqual(treatmentOfLosses!.netOperatingLoss.kind, 'left_out', `${moduleStateCode}: a loss over the yearly limit would count twice`);
  for (const taxYearOfReturn of SUPPORTED_TAX_YEARS as (2024 | 2025 | 2026)[]) {
    const returnWithDeduction = returnWithEarlierLoss(taxYearOfReturn, moduleStateCode, 10000);
    const incomeLoweredBy = returnWithEarlierLoss(taxYearOfReturn, moduleStateCode, 0).stateTaxableIncome - returnWithDeduction.stateTaxableIncome;
    // Not exactly 10,000: Alabama and Missouri deduct the federal tax, and Maine's and South Carolina's deductions fall with
    // income. Leaving the loss out twice, or adding it back twice, would be 20,000 or -10,000.
    if (treatmentOfLosses!.netOperatingLoss.kind === 'left_out') {
      assert.ok(incomeLoweredBy <= 0 && incomeLoweredBy > -2500, `${moduleStateCode} ${taxYearOfReturn}: the deduction is left out, but lowers taxable income by ${incomeLoweredBy}`);
      assert.strictEqual((returnWithDeduction.notes || []).filter(n => n.includes('is not part of your income on this return')).length, 1, `${moduleStateCode} ${taxYearOfReturn}: one note says the deduction is left out`);
    } else assert.ok(incomeLoweredBy > 9000 && incomeLoweredBy < 12000, `${moduleStateCode} ${taxYearOfReturn}: the deduction is kept, but lowers taxable income by ${incomeLoweredBy}`);
  }
}

// (m) The same for a person who moved and for the credit for another state's tax. The loss is from 2021, which matters to Iowa only.
const otherIncomeWithLossOf2021 = { ...makeState({}).otherIncome, netOperatingLosses: [{ id: 1, lossYear: 2021, amount: 10000 }] };
const wagesOfTwoStates = (firstStateCode: string, secondStateCode: string) => [firstStateCode, secondStateCode].map((stateOfWages, positionInList) => ({ id: positionInList + 1, box1: 60000, states: [{ state: stateOfWages, stateWages: 60000 }] }));
const HIGHEST_STATE_RATE = 0.14;
for (const [moduleStateCode, moduleOfState] of Object.entries(STATE_MODULES)) {
  if (moduleOfState.noWageTax) continue;
  const treatmentOfDeduction = moduleOfState.treatmentOfFederalLossAmounts!.netOperatingLoss;
  const isLeftOut = treatmentOfDeduction.kind === 'left_out' || moduleStateCode === 'IA';
  const returnOfMover = (isLossOnReturn: boolean) => calculateTaxes(makeState({
    year: 2025, residentState: moduleStateCode, w2s: wagesOfTwoStates('TX', moduleStateCode),
    residencyPeriods: [{ id: 1, state: 'TX', from: '2025-01-01', to: '2025-06-30' }, { id: 2, state: moduleStateCode, from: '2025-07-01', to: '2025-12-31' }],
    ...(isLossOnReturn ? { otherIncome: otherIncomeWithLossOf2021, incomeAssignments: [{ id: 1, item: 'netOperatingLoss', periodId: 2 }] } : {}),
  })).stateReturnsCalc.find(r => r.state === moduleStateCode)!;
  const moverTaxLoweredBy = returnOfMover(false).stateTaxLiability - returnOfMover(true).stateTaxLiability;
  // Wisconsin's Form 1NPR keeps the deduction in the federal column (line 15), which changes its ratio a little.
  if (isLeftOut) assert.ok(Math.abs(moverTaxLoweredBy) < 100, `${moduleStateCode}: the deduction is left out, but changes the tax of a person who moved by ${moverTaxLoweredBy}`);
  else assert.ok(moverTaxLoweredBy > 30 && moverTaxLoweredBy < 10000 * HIGHEST_STATE_RATE, `${moduleStateCode}: the deduction is kept, but lowers the tax of a person who moved by ${moverTaxLoweredBy}`);
  // The other state leaves the loss out as well, so its own tax is the same with and without it.
  const stateOfOtherWages = moduleStateCode === 'NC' ? 'GA' : 'NC';
  const returnWithCredit = (isLossOnReturn: boolean) => calculateTaxes(makeState({
    year: 2025, residentState: moduleStateCode, w2s: wagesOfTwoStates(moduleStateCode, stateOfOtherWages),
    ...(isLossOnReturn ? { otherIncome: otherIncomeWithLossOf2021, incomeAssignments: [{ id: 1, item: 'netOperatingLoss', state: stateOfOtherWages }] } : {}),
  })).stateReturnsCalc.find(r => r.state === moduleStateCode)!;
  const creditLoweredBy = Number(returnWithCredit(false).creditForOtherStates) - Number(returnWithCredit(true).creditForOtherStates);
  if (isLeftOut) assert.ok(Math.abs(creditLoweredBy) < 30, `${moduleStateCode}: the deduction is left out, but changes the credit for another state's tax by ${creditLoweredBy}`);
  else assert.ok(creditLoweredBy > -0.01, `${moduleStateCode}: a loss raises the credit for another state's tax by ${-creditLoweredBy}`);
}
console.log('✓ The federal net operating loss deduction: the return of a person who moved and the credit for another state follow the statement too');

// (noteOnReturn) The notes on a return with the deduction say one thing: none asks for a state loss that is entered already, and none
// contradicts the return.
const lossNotesOfReturn = (inputOfReturn: Parameters<typeof makeState>[0]) => (calculateTaxes(makeState({ year: 2025, ...inputOfReturn })).stateReturnsCalc.find(r => r.state === inputOfReturn!.statePanels?.[0]?.state || r.state === inputOfReturn!.residentState)!.notes || []).filter(noteOnReturn => /net operating loss|Earned Income Worksheet|California loss/i.test(noteOnReturn));
const panelOfState = (codeOfState: string, keyOfPanel: string, rowTypedByFiler: Record<string, unknown>) => [{ id: 1, state: codeOfState, section: 'adjustments' as const, itemKey: keyOfPanel, amount: 0, rows: [{ id: 1, ...rowTypedByFiler }] }];
const otherIncomeWithTypedDeduction = { ...makeState({}).otherIncome, otherIncomeItems: [{ id: 1, line: '8a' as const, amount: 10000 }] };
const wagesOfOneState = (codeOfState: string, amountOfWages: number) => [{ box1: amountOfWages, states: [{ state: codeOfState, stateWages: amountOfWages }] }];
const OWN_LOSS_ENTERED: [string, string, Record<string, unknown>][] = [
  ['AL', 'al-credits', { taxFromFormNol85a: 0 }], ['AR', 'ar-oi', { line: '13', amount: 3000 }], ['CA', 'ca-other-adjustments', { californiaNetOperatingLossDeduction: 3000 }],
  ['GA', 'ga-nol', { from2018: 3000 }], ['IA', 'ia-schedule-1', { line: '17', amount: 3000 }], ['ID', 'id-39r', { line: 'B1', amount: 3000 }], ['IN', 'in-schedule-lines', { line: 'S2-9', amount: 3000 }],
  ['KY', 'ky-schedule-m', { line: '16', amount: 3000 }], ['MI', 'mi-schedule-1', { line: '30', amount: 3000 }], ['MS', 'ms-schedule-n', { kind: 'subtract', amount: 3000 }],
  ['NC', 'nc-schedule-s', { line: '39', amount: 3000 }], ['NE', 'ne-schedule-i', { line: 'nebraskaNol', amount: 3000 }], ['NM', 'nm-schedules', { line: 'ADJ8', amount: 3000 }],
  ['NE', 'ne-net-operating-losses', { lossYear: 2022, knownStateLoss: 3000 }], ['NM', 'nm-net-operating-losses', { lossYear: 2022, knownStateLoss: 3000 }],
  ['OK', 'ok-schedules', { line: 'A9', amount: 3000 }], ['WI', 'wi-schedule-sb', { line: '23', amount: 3000 }],
];
for (const [codeOfState, keyOfPanel, rowTypedByFiler] of OWN_LOSS_ENTERED) {
  const sentenceAskingForLoss = STATE_MODULES[codeOfState].treatmentOfFederalLossAmounts!.netOperatingLoss.ownLossOfState!.sentenceAskingForLoss;
  assert.ok(/enter|add "/.test(sentenceAskingForLoss), `${codeOfState}: the sentence says what to do`);
  const asksForLoss = (noteOnReturn: string) => noteOnReturn.includes(sentenceAskingForLoss);
  assert.ok(lossNotesOfReturn({ residentState: codeOfState, w2s: wagesOfOneState(codeOfState, 100000), otherIncome: otherIncomeWithTypedDeduction }).some(asksForLoss), `${codeOfState}: the return asks for the state's own loss`);
  assert.ok(!lossNotesOfReturn({ residentState: codeOfState, w2s: wagesOfOneState(codeOfState, 100000), otherIncome: otherIncomeWithTypedDeduction, statePanels: panelOfState(codeOfState, keyOfPanel, rowTypedByFiler) }).some(asksForLoss), `${codeOfState}: the return still asks for the state's own loss after it is entered`);
}
const statesWithOwnLoss = Object.entries(STATE_MODULES).filter(([, moduleOfState]) => moduleOfState.treatmentOfFederalLossAmounts?.netOperatingLoss.ownLossOfState).map(([codeOfState]) => codeOfState);
assert.deepStrictEqual(statesWithOwnLoss.sort(), Array.from(new Set(OWN_LOSS_ENTERED.map(([codeOfState]) => codeOfState))).sort(), 'every state with a loss of its own is checked here');
for (const amountTypedOnLine of [4000, 12000]) {
  const notesOnTypedAddBack = lossNotesOfReturn({ residentState: 'NE', w2s: wagesOfOneState('NE', 100000), otherIncome: otherIncomeWithTypedDeduction, statePanels: panelOfState('NE', 'ne-schedule-i', { line: 'federalNol', amount: amountTypedOnLine }) });
  assert.strictEqual(notesOnTypedAddBack.length, 1, 'Nebraska: one note on a typed add-back that is not the deduction');
  assert.ok(!notesOnTypedAddBack[0].includes('is not part of your income') && notesOnTypedAddBack[0].includes(`$${amountTypedOnLine.toLocaleString('en-US')} you typed`), 'Nebraska: the note names the typed amount');
}
const notesOverOneMillion = lossNotesOfReturn({ residentState: 'CA', w2s: wagesOfOneState('CA', 100000), otherIncome: { ...otherIncomeWithTypedDeduction, sources: [{ id: 5, type: '1099-NEC', payer: 'Client', amount: 1500000 }] } });
assert.strictEqual(notesOverOneMillion.length, 1, 'California over $1,000,000: one note on the loss');
assert.ok(notesOverOneMillion[0].includes('do not enter a California loss') && !/enter that loss/.test(notesOverOneMillion[0]), 'California over $1,000,000: the note does not ask for a loss that is suspended');
const dependentsWithOneChild = { childrenCount: 0, list: [{ id: 1, name: 'Child', dateOfBirth: '2016-01-01', relationship: 'son_daughter', monthsLivedWithYou: 12, idType: 'ssn' }] } as NonNullable<Parameters<typeof makeState>[0]>['dependents'];
const nebraskaNonresidentReturn = calculateTaxes(makeState({ year: 2025, filingStatus: 'head_of_household', residentState: 'TX', w2s: wagesOfOneState('NE', 30000), dependents: dependentsWithOneChild, otherIncome: otherIncomeWithTypedDeduction })).stateReturnsCalc.find(r => r.state === 'NE')!;
assert.ok(!(nebraskaNonresidentReturn.notes || []).some(noteOnReturn => noteOnReturn.includes('Earned Income Worksheet')), 'Nebraska nonresident: no note about a credit that a nonresident never gets');
console.log('✓ Notes on a net operating loss: one for each return, asking for the state loss only until it is entered');

// (o) Amounts with a formula of their own show it, in general form and with the filer's numbers.
const formulaLinesOfReturn = (inputOfReturn: Parameters<typeof makeState>[0], stateOfReturn: string) => buildModuleStateCalcBlocks(calculateTaxes(makeState({ year: 2025, ...inputOfReturn })).stateReturnsCalc.find(r => r.state === stateOfReturn)!)
  .flatMap(blockOfReturn => blockOfReturn.lines).map(lineOfBlock => [lineOfBlock.generalTokens, lineOfBlock.pluggedTokens].map(tokensOfFormula => tokensOfFormula.map(t => (t.type === 'text' ? t.text : t.valueFormatted)).join('')));
const isFormulaShown = (formulaLinesToSearch: string[][], partOfGeneralFormula: string, partWithNumbers: string) => formulaLinesToSearch.some(([generalFormula, formulaWithNumbers]) => generalFormula.includes(partOfGeneralFormula) && formulaWithNumbers.includes(partWithNumbers));
const formulasOfNebraskaReturn = formulaLinesOfReturn({ filingStatus: 'head_of_household', residentState: 'NE', w2s: wagesOfOneState('NE', 40000), dependents: dependentsWithOneChild, otherIncome: { ...otherIncomeWithTypedDeduction, otherIncomeItems: [{ id: 1, line: '8a', amount: 5000 }] } }, 'NE');
assert.ok(isFormulaShown(formulasOfNebraskaReturn, 'Earned income + Federal net operating loss deduction', '$40,000.00 + $5,000.00 = $45,000.00'), 'Nebraska: the worksheet sum');
assert.ok(isFormulaShown(formulasOfNebraskaReturn, 'Limit for your children and filing status − Earned Income Worksheet line 3', '$50,434.00 − $45,000.00 = $5,434.00'), 'Nebraska: the comparison with the limit');
const formulasOfColoradoReturn = formulaLinesOfReturn({ residentState: 'CO', w2s: wagesOfOneState('CO', 100000), otherIncome: otherIncomeWithTypedDeduction, statePanels: panelOfState('CO', 'co-options', { netOperatingLossNotFromColorado: 4000 }) }, 'CO');
assert.ok(isFormulaShown(formulasOfColoradoReturn, 'max($0, (federal taxable income + loss not allowed)) − max($0, federal taxable income)', '= $4,000.00'), `Colorado: the add-back: ${JSON.stringify(formulasOfColoradoReturn)}`);
const formulasOfOhioReturn = formulaLinesOfReturn({ residentState: 'OH', w2s: wagesOfOneState('OH', 100000), otherIncome: otherIncomeWithTypedDeduction, statePanels: panelOfState('OH', 'oh-deductions', { line: '27', amount: 5000 }) }, 'OH');
assert.ok(isFormulaShown(formulasOfOhioReturn, 'Amount you entered − Not allowed in a year with a federal loss or loss carryforward', '$5,000.00 − $5,000.00 = $0.00'), 'Ohio: the cancelled deduction');
console.log('✓ Formulas of the Nebraska worksheet, the Colorado add-back and the cancelled Ohio deduction are on the screen');

console.log('✓ The federal net operating loss deduction: every income tax module states its treatment, and its income follows it in every year');

console.log('\nState framework checks passed.');
