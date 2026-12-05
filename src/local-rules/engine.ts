/**
 * Local framework (WP-L1): the shared part of every local return.
 *
 * - Runs every local module after all state returns, in registry order, each with the state return and the local
 *   returns figured before it.
 * - Picks the module's rules for the tax year; a year the module does not have gives a "not supported" return with
 *   nothing figured. A rate table that is not loaded gives a "not figured" return, never a guessed rate.
 * - Limits nonrefundable credits, in the order the module lists them, to the tax; refundable credits are allowed in
 *   full, and with payments they can produce a refund.
 * - For a tax filed on the state form, adds the form's combined bottom line (`combined`, display only).
 * - Builds the calculation block shown for each local return.
 */
import type { CalcBlockDefinition, CalcLineItem, CalcVariableBreakdown, LocalReturnCalculation, StateReturnCalculation, TaxAppState, TaxYear } from '../types.js';
import { inputNode, opNode, compileFormulaToLines } from '../formula-graph.js';
import { collectStateDocuments, r2 } from '../state-rules/common.js';
import type { ResidencyPlan } from '../state-rules/residency.js';
import type { FederalResult } from '../state-rules/types.js';
import { localitiesOf, localityPatternsOf, localModules, schoolDistrictsOf } from './index.js';
import { localResidence } from './residence.js';
import { isLocalTableLoaded } from './tables.js';
import type { LocalComputation, LocalContext, LocalModule } from './types.js';

export const money = (n: number): string => {
  const v = Math.round(n * 100) / 100;
  const s = Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 });
  return `${v < 0 ? '-' : ''}$${s}`;
};

/** What the engine hands the local framework once the state returns are figured. */
export interface LocalRunInput {
  input: TaxAppState;
  federal: FederalResult;
  year: TaxYear;
  plan: ResidencyPlan;
  residentState: string;
  stateReturns: StateReturnCalculation[];
}

/** A return with nothing figured (year not supported, residence not answered, table not loaded). */
function emptyReturn(m: LocalModule, reason: string, status: LocalReturnCalculation['residentStatus'], kind: string): LocalReturnCalculation {
  return {
    result: 0,
    id: m.id,
    regime: m.regime,
    state: m.state,
    name: m.name,
    locality: '',
    localityName: '',
    residentStatus: status,
    formName: m.form,
    filedWith: m.filedWith,
    supported: false,
    unsupportedReason: reason,
    base: { label: '', amount: 0 },
    taxBeforeCredits: 0,
    credits: [],
    nonrefundableCredits: 0,
    refundableCredits: 0,
    totalTax: 0,
    payments: [],
    totalPayments: 0,
    withholding: 0,
    refund: 0,
    amountOwed: 0,
    netOutcome: 0,
    isRefund: true,
    lines: {},
    steps: [],
    notes: [reason],
    sourceFields: [],
    generalFormula: `${m.form}: ${kind}`,
    pluggedFormula: reason,
  };
}

/** The return for a year the module has no rules for. */
export function unsupportedLocalYear(m: LocalModule, ctx: LocalContext): LocalReturnCalculation {
  const years = Object.keys(m.years).join(', ');
  const reason = `${m.name} rules for tax year ${ctx.year} are not in the app (supported: ${years || 'none'}). Nothing was figured for this tax.`;
  return emptyReturn(m, reason, 'resident', `not supported for ${ctx.year}`);
}

/** A return the module could not figure, with the reason; withholding it leaves out is named, not counted. */
export function notFiguredLocalReturn(m: LocalModule, ctx: LocalContext, why: string, withheld = 0, status: LocalReturnCalculation['residentStatus'] = 'resident'): LocalReturnCalculation {
  const reason = `${why}${withheld > 0 ? ` The ${money(withheld)} of local tax withheld for it is not counted in the totals either.` : ''}`;
  return emptyReturn(m, reason, status, 'not figured');
}

/** Turn a module's computation into the return: credit limits, totals, refund or amount owed. */
export function finalizeLocalReturn(m: LocalModule, comp: LocalComputation): LocalReturnCalculation {
  let remaining = r2(Math.max(0, comp.taxBeforeCredits));
  const credits = comp.credits.map(c => {
    const amount = r2(Math.max(0, c.amount));
    if (c.refundable) return { id: c.id, line: c.line, label: c.label, amount, allowed: amount, refundable: true };
    const allowed = r2(Math.min(amount, remaining));
    remaining = r2(remaining - allowed);
    return { id: c.id, line: c.line, label: c.label, amount, allowed, refundable: false };
  });
  const nonrefundable = r2(credits.filter(c => !c.refundable).reduce((s, c) => s + c.allowed, 0));
  const refundable = r2(credits.filter(c => c.refundable).reduce((s, c) => s + c.allowed, 0));
  const otherTaxes = r2(comp.otherTaxes.reduce((s, l) => s + l.amount, 0));
  const totalTax = r2(Math.max(0, comp.taxBeforeCredits) - nonrefundable + otherTaxes);
  const payments = comp.payments.filter(p => p.amount > 0).map(p => ({ id: p.id, line: p.line, label: p.label, amount: r2(p.amount), sourceIds: p.sourceIds }));
  const paid = r2(payments.reduce((s, p) => s + p.amount, 0));
  const withholding = r2(payments.filter(p => p.id === 'withholding').reduce((s, p) => s + p.amount, 0));
  const totalPayments = r2(paid + refundable);
  const net = r2(totalPayments - totalTax);
  const sourceIds = Array.from(new Set(comp.steps.reduce((acc, s) => acc.concat(s.sourceIds || []), [] as string[])
    .concat(payments.reduce((acc, p) => acc.concat(p.sourceIds || []), [] as string[]))));
  return {
    result: totalTax,
    id: m.id,
    regime: m.regime,
    state: m.state,
    name: m.name,
    locality: comp.locality,
    localityName: comp.localityName,
    residentStatus: comp.residentStatus,
    ...(comp.residencyLabel ? { residencyLabel: comp.residencyLabel } : {}),
    formName: comp.formName || m.form,
    filedWith: m.filedWith,
    supported: true,
    base: comp.base,
    taxBeforeCredits: r2(Math.max(0, comp.taxBeforeCredits)),
    credits,
    nonrefundableCredits: nonrefundable,
    refundableCredits: refundable,
    totalTax,
    payments,
    totalPayments,
    withholding,
    refund: net > 0 ? net : 0,
    amountOwed: net < 0 ? -net : 0,
    netOutcome: Math.abs(net),
    isRefund: net >= 0,
    lines: comp.lines,
    steps: comp.steps,
    notes: comp.notes,
    sourceFields: sourceIds,
    generalFormula: `${m.form}: tax − nonrefundable credits (limited to the tax) + other taxes; payments + refundable credits − total tax = refund or amount owed`,
    pluggedFormula: `Tax ${money(comp.taxBeforeCredits)} − credits ${money(nonrefundable)}${otherTaxes ? ` + ${money(otherTaxes)}` : ''} = ${money(totalTax)}; payments ${money(paid)}${refundable ? ` + refundable credits ${money(refundable)}` : ''} − ${money(totalTax)} = ${net >= 0 ? 'refund' : 'owed'} ${money(Math.abs(net))}`,
  };
}

/** Run one module: applies, year, tables, compute, finalize. Null when the regime does not apply. */
export function runLocalModule(m: LocalModule, ctx: LocalContext): LocalReturnCalculation | null {
  const applies = m.applies(ctx);
  if (applies === false) return null;
  if (applies !== true) return notFiguredLocalReturn(m, ctx, applies.notFigured, applies.withheld || 0, applies.residentStatus || 'resident');
  const rules = (m.years as Record<number, typeof m.years[TaxYear]>)[ctx.year];
  if (!rules) return unsupportedLocalYear(m, ctx);
  const missing = (m.tables || []).filter(id => !isLocalTableLoaded(id));
  if (missing.length) return notFiguredLocalReturn(m, ctx, `The ${m.name} rate table (${missing.join(', ')}) is not loaded yet, so nothing was figured for this tax. It loads on its own; figure the return again in a moment.`);
  const comp = m.compute(ctx, rules);
  if (rules.carriedFrom) {
    const note = `The ${ctx.year} ${m.form} instructions are not published yet; the ${rules.carriedFrom} rules are used for ${ctx.year}. Check the ${ctx.year} form before filing.`;
    if (!comp.notes.includes(note)) comp.notes = comp.notes.concat(note);
  }
  return finalizeLocalReturn(m, comp);
}

/** The context for one state's local modules. */
export function localContext(run: LocalRunInput, state: string, localReturns: LocalReturnCalculation[]): LocalContext {
  const code = state.toUpperCase();
  return {
    state: code,
    year: run.year,
    input: run.input,
    federal: run.federal,
    stateReturn: run.stateReturns.find(r => r.state === code),
    stateReturns: run.stateReturns,
    localReturns,
    residence: localResidence(run.input, run.plan, code, localitiesOf(code), localityPatternsOf(code), schoolDistrictsOf(code) || undefined),
    plan: run.plan,
    documents: collectStateDocuments(run.input, code, run.residentState),
    panels: (run.input.statePanels || []).filter(p => (p.state || '').toUpperCase() === code),
  };
}

/** Every local return, once each, in registry order; then the combined bottom line of taxes filed on a state form. */
export function runLocalReturns(run: LocalRunInput): LocalReturnCalculation[] {
  const out: LocalReturnCalculation[] = [];
  for (const m of localModules()) {
    const lr = runLocalModule(m, localContext(run, m.state, out.slice()));
    if (lr) out.push(lr);
  }
  addCombined(out, run.stateReturns);
  return out;
}

/**
 * For each state, the local returns filed on its form: the form's total tax, payments and refund or amount owed with
 * those local amounts in. Display only; the summary still counts each return once.
 */
function addCombined(local: LocalReturnCalculation[], states: StateReturnCalculation[]): void {
  const byState = new Map<string, LocalReturnCalculation[]>();
  local.filter(l => l.filedWith === 'state_return' && l.supported).forEach(l => byState.set(l.state, (byState.get(l.state) || []).concat(l)));
  byState.forEach((list, code) => {
    const sr = states.find(s => s.state === code && s.supported !== false && s.engine === 'module');
    if (!sr) return;
    const tax = r2((sr.totalTax ?? sr.stateTaxLiability) + list.reduce((s, l) => s + l.totalTax, 0));
    const paid = r2((sr.totalPayments ?? sr.stateWithholding) + list.reduce((s, l) => s + l.totalPayments, 0));
    const net = r2(paid - tax);
    const combined = {
      form: sr.formName,
      totalTax: tax,
      totalPayments: paid,
      refund: net > 0 ? net : 0,
      amountOwed: net < 0 ? -net : 0,
      note: `${sr.formName} adds ${list.map(l => l.name).join(' and ')} to the state tax: total tax ${money(tax)}, payments ${money(paid)}, ${net >= 0 ? 'refund' : 'amount owed'} ${money(Math.abs(net))}. The app shows the state and local parts as separate returns; together they are this one form.`,
    };
    list.forEach(l => { l.combined = combined; });
  });
}

/** Calculation block of a local return: its lines, then payments against the total tax. */
export function buildLocalCalcBlocks(lr: LocalReturnCalculation): CalcBlockDefinition[] {
  const key = lr.id.toLowerCase();
  const cardId = `calc-local-${key}-card`;
  const group = `state-group-${lr.state.toLowerCase()}`;
  const vars: Record<string, CalcVariableBreakdown> = {};
  if (!lr.supported) {
    const node = opNode(`line-local-${key}-unsupported`, 'Not figured', 'add', [
      inputNode(`lc-unsup-${key}`, group, lr.unsupportedReason || 'Not figured', 0),
    ], { value: 0, formLineLabel: lr.formName });
    return [{ id: cardId, stepLabel: `${lr.name} • Not figured`, title: lr.unsupportedReason || lr.formName, hasImpact: false, isOutput: true, lines: compileFormulaToLines(node, vars), variables: vars, sourceIds: [] }];
  }
  const lines: CalcLineItem[] = lr.steps.reduce((acc, s, i) => {
    const node = opNode(`line-local-${key}-${i}`, s.line ? `Line ${s.line}: ${s.label}` : s.label, 'add', [
      inputNode(`lc-${key}-${i}`, (s.sourceIds && s.sourceIds[0]) || group, s.label, s.amount),
    ], { value: s.amount, formLineLabel: s.line ? `${lr.formName} line ${s.line}` : null });
    return acc.concat(compileFormulaToLines(node, vars));
  }, [] as CalcLineItem[]);
  const outcome = opNode(`line-local-${key}-outcome`, lr.isRefund ? 'Refund' : 'Amount owed', 'sub', [
    inputNode(`lc-pay-${key}`, group, 'Payments and refundable credits', lr.totalPayments),
    inputNode(`lc-tax-${key}`, cardId, `Total ${lr.name}`, lr.totalTax),
  ], { value: lr.totalPayments - lr.totalTax, formLineLabel: lr.formName });
  return [{
    id: cardId,
    stepLabel: `${lr.name}${lr.localityName ? ` (${lr.localityName})` : ''} • Local return`,
    title: lr.formName,
    hasImpact: true,
    isOutput: true,
    lines: lines.concat(compileFormulaToLines(outcome, vars)),
    variables: vars,
    sourceIds: Array.from(new Set([group].concat(lr.sourceFields))),
  }];
}
