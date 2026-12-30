/**
 * State framework (WP-S0): the shared part of every module return.
 *
 * - Picks the module's rules for the tax year. A year the module does not have gives a "not supported" return with
 *   nothing figured; another year's rules are never used.
 * - Limits nonrefundable credits, in the order the module lists them, to the tax left; refundable credits are allowed
 *   in full, and with payments they can produce a refund.
 * - Builds the StateReturnCalculation the summary and the UI read, and the calculation blocks shown for the state.
 */
import type { CalcBlockDefinition, CalcLineItem, CalcVariableBreakdown, FilingStatus, StateLineFormula, StateReturnCalculation } from '../types.js';
import type { FormulaNode } from '../formula-graph.js';
import { constNode, inputNode, opNode, compileFormulaToLines } from '../formula-graph.js';
import { r2, stateWithholding } from './common.js';
import { excessBusinessLossNote } from './excess-business-loss.js';
import { incomeSplitWithStateLossRules } from './income-with-state-loss-rules.js';
import { netOperatingLossNote } from './net-operating-loss.js';
import type { StateComputation, StateContext, StateModule, StateYearRulesBase } from './types.js';

const money = (n: number): string => {
  const v = Math.round(n * 100) / 100;
  const s = Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 });
  return `${v < 0 ? '-' : ''}$${s}`;
};

/** The return's residency status. */
function residentStatusOf(ctx: StateContext): StateReturnCalculation['residentStatus'] {
  return ctx.residency === 'resident' ? 'resident' : ctx.residency === 'part_year' ? 'part_year' : 'non_resident';
}

/** The form the return is on: resident, nonresident, or the module's part-year form (its nonresident form without one). */
function formOf(module: StateModule, ctx: StateContext): string {
  if (ctx.residency === 'resident') return module.forms.resident;
  if (ctx.residency === 'part_year') return module.partYear?.form || module.forms.nonresident;
  return module.nonresident?.form || module.forms.nonresident;
}

/**
 * WP-M1: the return of a part-year resident of a state that has no part-year method yet (no `partYear` on its module,
 * or no module). Nothing is figured and the return says so; it is never figured as a full-year resident return.
 * Withholding on the state's documents is named in the reason but not counted, so the totals stay consistent.
 */
export function partYearNotFiguredReturn(code: string, name: string, form: string, ctx: Pick<StateContext, 'year' | 'partYear'>, withheld: number): StateReturnCalculation {
  const when = ctx.partYear?.label ? ` (resident ${ctx.partYear.label})` : '';
  const reason = `${name} part-year resident returns${when} are not figured by the app yet, so no ${name} tax was figured for ${ctx.year}. Do not file a full-year resident return; use ${form}.${withheld > 0 ? ` Your ${code} withholding of ${money(withheld)} is not counted in the totals either.` : ''}`;
  return {
    result: 0,
    state: code,
    stateName: name,
    residentStatus: 'part_year',
    ...(ctx.partYear ? { residencyLabel: ctx.partYear.label } : {}),
    formName: form,
    hasIncomeTax: true,
    stateWages: 0,
    stateStandardDeduction: 0,
    stateTaxableIncome: 0,
    stateTaxBeforeCredit: 0,
    creditForOtherStates: 0,
    creditedStates: [],
    reciprocityExemption: false,
    stateTaxLiability: 0,
    localTaxLiability: 0,
    stateWithholding: 0,
    localTaxWithheld: 0,
    netOutcome: 0,
    isRefund: true,
    engine: 'module',
    supported: false,
    partYearNotFigured: true,
    unsupportedReason: reason,
    notes: [reason, ...(ctx.partYear?.notes || [])],
    sourceFields: [],
    generalFormula: `${form}: part-year return not figured`,
    pluggedFormula: reason,
  };
}

/** The rules for the context's year, or null when the module has none for that year. */
export function rulesForYear<R extends StateYearRulesBase>(module: StateModule<R>, year: number): R | null {
  return (module.years as Record<number, R | undefined>)[year] || null;
}

/** The return for a year the module has no rules for. Nothing is figured, and the reason says so. */
export function unsupportedYearReturn(module: StateModule, ctx: StateContext): StateReturnCalculation {
  const years = Object.keys(module.years).join(', ');
  const reason = `${module.name} rules for tax year ${ctx.year} are not in the app (supported: ${years || 'none'}). Nothing was figured for this state.`;
  return {
    result: 0,
    state: module.code,
    stateName: module.name,
    residentStatus: residentStatusOf(ctx),
    formName: formOf(module, ctx),
    hasIncomeTax: true,
    ...(module.noWageTax ? { noWageTaxLabel: module.noWageTax } : {}),
    stateWages: 0,
    stateStandardDeduction: 0,
    stateTaxableIncome: 0,
    stateTaxBeforeCredit: 0,
    creditForOtherStates: 0,
    creditedStates: [],
    reciprocityExemption: false,
    stateTaxLiability: 0,
    localTaxLiability: 0,
    stateWithholding: 0,
    localTaxWithheld: 0,
    netOutcome: 0,
    isRefund: true,
    engine: 'module',
    supported: false,
    unsupportedReason: reason,
    notes: [reason],
    sourceFields: [],
    generalFormula: `${module.forms.resident}: not supported for ${ctx.year}`,
    pluggedFormula: reason,
  };
}

/** Turn a module's computation into the return: credit limits, totals, refund or amount owed. */
export function finalizeModuleReturn(module: StateModule, ctx: StateContext, comp: StateComputation): StateReturnCalculation {
  let remaining = r2(Math.max(0, comp.taxBeforeCredits));
  const credits = comp.credits.map(c => {
    const amount = r2(Math.max(0, c.amount));
    if (c.refundable) return { ...c, amount, allowed: amount };
    const allowed = r2(Math.min(amount, remaining));
    remaining = r2(remaining - allowed);
    return { ...c, amount, allowed };
  });
  const nonrefundable = r2(credits.filter(c => !c.refundable).reduce((s, c) => s + c.allowed, 0));
  const refundable = r2(credits.filter(c => c.refundable).reduce((s, c) => s + c.allowed, 0));
  const otherTaxes = r2(comp.otherTaxes.reduce((s, l) => s + l.amount, 0));
  const totalTax = r2(Math.max(0, comp.taxBeforeCredits) - nonrefundable + otherTaxes);
  const paid = r2(comp.payments.reduce((s, p) => s + Math.max(0, p.amount), 0));
  const totalPayments = r2(paid + refundable);
  const net = r2(totalPayments - totalTax);
  const otherStateCredit = credits.filter(c => c.id === 'other_states').reduce((s, c) => s + c.allowed, 0);
  const withheld = comp.payments.filter(p => p.id === 'withholding').reduce((s, p) => s + p.amount, 0);
  const local = comp.localTax || { liability: 0, withheld: 0, label: '' };
  const form = formOf(module, ctx);
  const sourceIds = Array.from(new Set(comp.steps.reduce((acc, s) => acc.concat(s.sourceIds || []), [] as string[])
    .concat(comp.payments.reduce((acc, p) => acc.concat(p.sourceIds || []), [] as string[]))));
  const lossRuleNotes = [netOperatingLossNote(ctx, module.treatmentOfFederalLossAmounts?.netOperatingLoss), excessBusinessLossNote(ctx, module.treatmentOfFederalLossAmounts?.excessBusinessLoss)].filter((n): n is string => !!n);

  return {
    result: totalTax,
    state: module.code,
    stateName: module.name,
    residentStatus: residentStatusOf(ctx),
    ...(ctx.partYear ? { residencyLabel: ctx.partYear.label } : {}),
    formName: form,
    hasIncomeTax: true,
    ...(module.noWageTax ? { noWageTaxLabel: module.noWageTax } : {}),
    stateWages: comp.stateIncome,
    stateStandardDeduction: comp.deductions,
    stateTaxableIncome: comp.taxableIncome,
    stateTaxBeforeCredit: r2(comp.taxBeforeCredits),
    creditForOtherStates: r2(otherStateCredit),
    creditedStates: comp.creditedStates || [],
    reciprocityExemption: false,
    ...(comp.creditBase ? { creditBase: comp.creditBase } : {}),
    ...(comp.apportionedTaxableIncome !== undefined ? { apportionedTaxableIncome: comp.apportionedTaxableIncome } : {}),
    stateTaxLiability: totalTax,
    localTaxLiability: local.liability,
    localRuleLabel: local.label || undefined,
    // Every payment and refundable credit, so that withholding minus liability is the refund or amount owed.
    stateWithholding: totalPayments,
    localTaxWithheld: local.withheld,
    netOutcome: Math.abs(net),
    isRefund: net >= 0,
    notes: comp.notes.concat(lossRuleNotes),
    isFlat: undefined,
    stateExemptionAmount: comp.exemptions,
    engine: 'module',
    supported: true,
    stateFilingStatus: comp.filingStatus,
    stateFilingStatusLabel: comp.filingStatusLabel,
    startingPoint: comp.startingPoint,
    lines: comp.lines,
    steps: comp.steps,
    credits,
    nonrefundableCredits: nonrefundable,
    refundableCredits: refundable,
    totalTax,
    payments: comp.payments,
    totalPayments,
    refund: net > 0 ? net : 0,
    amountOwed: net < 0 ? -net : 0,
    sourceFields: sourceIds,
    generalFormula: `${form}: tax − nonrefundable credits (limited to the tax) + other taxes; payments + refundable credits − total tax = refund or amount owed`,
    pluggedFormula: `Tax ${money(comp.taxBeforeCredits)} − credits ${money(nonrefundable)}${otherTaxes ? ` + ${money(otherTaxes)}` : ''} = ${money(totalTax)}; payments ${money(paid)}${refundable ? ` + refundable credits ${money(refundable)}` : ''} − ${money(totalTax)} = ${net >= 0 ? 'refund' : 'owed'} ${money(Math.abs(net))}` +
      (withheld ? ` (withholding ${money(withheld)})` : ''),
  };
}

/** The context with the module's treatment of federal loss amounts, and its income split under that treatment. */
function contextWithStateLossRule(moduleOfState: StateModule, contextOfReturn: StateContext): StateContext {
  if (!moduleOfState.treatmentOfFederalLossAmounts) return contextOfReturn;
  const contextWithRule: StateContext = { ...contextOfReturn, treatmentOfFederalLossAmounts: moduleOfState.treatmentOfFederalLossAmounts };
  if (contextWithRule.partYear) contextWithRule.partYear = incomeSplitWithStateLossRules(contextWithRule.partYear, contextWithRule);
  if (contextWithRule.nonresident) contextWithRule.nonresident = incomeSplitWithStateLossRules(contextWithRule.nonresident, contextWithRule);
  return contextWithRule;
}

/** Run a module's resident (or nonresident) return for the context's year. */
export function runModuleReturn(module: StateModule, contextOfReturn: StateContext): StateReturnCalculation {
  const rules = rulesForYear(module, contextOfReturn.year);
  if (!rules) return unsupportedYearReturn(module, contextOfReturn);
  const ctx = contextWithStateLossRule(module, contextOfReturn);
  if (ctx.residency === 'part_year') {
    if (!module.partYear) return partYearNotFiguredReturn(module.code, module.name, formOf(module, ctx), ctx, stateWithholding(ctx).amount);
    const comp = withCreditNote(module, ctx, module.partYear.compute(ctx, rules));
    // The residency notes (gaps, items split by days) belong on every part-year return; the note on items split by days
    // only where the module's return uses that split.
    const pyNotes = (ctx.partYear?.notes || []).filter(n => module.partYear!.usesDaySplit !== false || n !== ctx.partYear?.daySplitNote);
    comp.notes = comp.notes.concat(pyNotes.filter(n => !comp.notes.includes(n)));
    return finalizeModuleReturn(module, ctx, comp);
  }
  if (ctx.residency === 'nonresident') {
    if (module.nonresident) {
      const comp = module.nonresident.compute(ctx, rules);
      const unknownSourceNote = ctx.nonresident?.unknownSourceNote;
      return finalizeModuleReturn(module, ctx, unknownSourceNote ? { ...comp, notes: comp.notes.concat(unknownSourceNote) } : comp);
    }
    if (!module.computeNonresident) throw new Error(`${module.code}: no nonresident computation`);
    return finalizeModuleReturn(module, ctx, module.computeNonresident(ctx, rules));
  }
  return finalizeModuleReturn(module, ctx, withCreditNote(module, ctx, module.computeResident(ctx, rules)));
}

/** True when the module figures nonresident returns itself (WP-M2 hook, or the older computeNonresident). */
export function hasNonresidentMethod(module: StateModule): boolean {
  return !!(module.nonresident || module.computeNonresident);
}

/**
 * WP-M2: a module without its own credit schedule (`otherStateCredit`) still uses the old generic formula
 * (`legacyOtherStateCredit`). When that formula gave a credit, the return says it is an approximation.
 */
function withCreditNote(module: StateModule, ctx: StateContext, comp: StateComputation): StateComputation {
  if (module.otherStateCredit || !(comp.creditedStates || []).some(c => c.creditAllowed > 0)) return comp;
  const note = `The credit for tax paid to other states (${(comp.creditedStates || []).map(c => c.fromState).join(', ')}) is an approximation: the lower of the other state's tax and ${module.name} tax times the share of income taxed there, not ${module.name}'s own schedule, which the app does not figure yet (WP-M2). Check it against ${module.name}'s credit form.`;
  void ctx;
  return comp.notes.includes(note) ? comp : { ...comp, notes: comp.notes.concat(note) };
}

/**
 * Pre-M2 nonresident return for a migrated state that has no computeNonresident: the module's legacyNonresidentTax on
 * the income sourced to the state, minus withholding. Same result as the old table for the state.
 */
export function legacyModuleNonresidentReturn(
  module: StateModule, ctx: StateContext, federalStatus: FilingStatus, sourcedIncome: number, withholding: number, localWithheld: number, sourceFieldIds: string[]
): StateReturnCalculation {
  const rules = rulesForYear(module, ctx.year);
  if (!rules) return unsupportedYearReturn(module, ctx);
  if (!module.legacyNonresidentTax) throw new Error(`${module.code}: no nonresident computation`);
  const { taxable, tax, deduction } = module.legacyNonresidentTax(sourcedIncome, federalStatus, rules);
  const liability = Math.max(0, r2(tax));
  const net = r2(withholding - liability);
  return {
    result: liability,
    state: module.code,
    stateName: module.name,
    residentStatus: 'non_resident',
    formName: module.forms.nonresident,
    hasIncomeTax: true,
    ...(module.noWageTax ? { noWageTaxLabel: module.noWageTax } : {}),
    stateWages: sourcedIncome,
    stateStandardDeduction: deduction,
    stateTaxableIncome: taxable,
    stateTaxBeforeCredit: liability,
    creditForOtherStates: 0,
    creditedStates: [],
    reciprocityExemption: false,
    stateTaxLiability: liability,
    localTaxLiability: 0,
    stateWithholding: withholding,
    localTaxWithheld: localWithheld,
    netOutcome: Math.abs(net),
    isRefund: net >= 0,
    engine: 'module',
    supported: true,
    nonresidentApproximation: true,
    notes: [`This ${module.name} nonresident return is an approximation: tax on the income tagged to ${module.code} less the full standard deduction, not ${module.forms.nonresident}'s own method (proration, sourcing rules by income type), which the app does not figure yet for ${module.name} (WP-M2). Check it against ${module.forms.nonresident} before filing.`],
    sourceFields: sourceFieldIds,
    generalFormula: `${module.forms.nonresident} (approximation until WP-M2): tax on income sourced to ${module.code}`,
    pluggedFormula: `Taxable ${money(taxable)} ➔ ${module.code} tax ${money(liability)}`,
  };
}

/** The parts of a state line's formula, for the general formula and the one with the filer's numbers. */
function nodesOfStateFormula(formulaOfLine: StateLineFormula, idOfFormula: string, sourceOfAmounts: string): FormulaNode[] {
  return formulaOfLine.partsOfFormula.map((partOfFormula, positionInFormula) => {
    const idOfPart = `${idOfFormula}-${positionInFormula}`;
    if (partOfFormula.formulaOfAmount) return opNode(idOfPart, partOfFormula.label, partOfFormula.formulaOfAmount.operationOnParts, nodesOfStateFormula(partOfFormula.formulaOfAmount, idOfPart, sourceOfAmounts), { value: partOfFormula.amount });
    if (partOfFormula.isRate) return constNode(idOfPart, partOfFormula.label, partOfFormula.amount, 'percent');
    return inputNode(idOfPart, sourceOfAmounts, partOfFormula.label, partOfFormula.amount);
  });
}

/** Calculation blocks for a module return: one for income to taxable income, one for tax to refund. */
export function buildModuleStateCalcBlocks(sr: StateReturnCalculation): CalcBlockDefinition[] {
  const key = sr.state.toLowerCase();
  const cardId = `calc-state-${key}-card`;
  const taxableId = `calc-state-${key}-taxable`;
  const vars: Record<string, CalcVariableBreakdown> = {};
  const lineLabel = (line: string) => (line ? `${sr.formName} line ${line}` : null);

  if (sr.supported === false) {
    const what = sr.partYearNotFigured ? 'Part-year return not figured yet' : 'Not supported for this tax year';
    const node = opNode(`line-state-${key}-unsupported`, what, 'add', [
      inputNode(`st-unsup-${key}`, `state-group-${key}`, sr.unsupportedReason || 'Not supported', 0),
    ], { value: 0, formLineLabel: sr.formName });
    return [{
      id: cardId, stepLabel: `${sr.stateName} • ${sr.partYearNotFigured ? 'Part-year not figured' : 'Not supported'}`, title: sr.unsupportedReason || sr.formName,
      hasImpact: false, isOutput: true, lines: compileFormulaToLines(node, vars), variables: vars, sourceIds: [],
    }];
  }
  const steps = sr.steps || [];
  const cut = steps.findIndex(s => s.label.toLowerCase().includes('taxable income'));
  const incomeSteps = cut >= 0 ? steps.slice(0, cut + 1) : steps;
  const restSteps = cut >= 0 ? steps.slice(cut + 1) : [];
  const toLines = (list: typeof steps, prefix: string): CalcLineItem[] => list.reduce((acc, s, i) => {
    const idOfStep = `st-${key}-${prefix}-${i}`;
    const sourceOfStep = (s.sourceIds && s.sourceIds[0]) || `state-group-${key}`;
    const partsOfStep = s.formulaOfAmount ? nodesOfStateFormula(s.formulaOfAmount, idOfStep, sourceOfStep) : [inputNode(idOfStep, sourceOfStep, s.label, s.amount)];
    const node = opNode(`line-state-${key}-${prefix}-${i}`, s.line ? `Line ${s.line}: ${s.label}` : s.label, s.formulaOfAmount?.operationOnParts || 'add', partsOfStep, { value: s.amount, formLineLabel: lineLabel(s.line) });
    return acc.concat(compileFormulaToLines(node, vars));
  }, [] as CalcLineItem[]);

  const outcome = opNode(`line-state-${key}-outcome`, sr.isRefund ? 'Refund' : 'Amount owed', 'sub', [
    inputNode(`st-pay-${key}`, `state-group-${key}`, 'Payments and refundable credits', sr.totalPayments ?? sr.stateWithholding),
    inputNode(`st-tax-${key}`, taxableId, `Total ${sr.state} tax`, sr.totalTax ?? sr.stateTaxLiability),
  ], { value: (sr.totalPayments ?? sr.stateWithholding) - (sr.totalTax ?? sr.stateTaxLiability), formLineLabel: sr.formName });

  return [
    {
      id: taxableId,
      stepLabel: `${sr.stateName} • Step 1: Income to taxable income`,
      title: `${sr.formName}${sr.stateFilingStatusLabel ? ` (${sr.stateFilingStatusLabel})` : ''}`,
      hasImpact: true,
      lines: toLines(incomeSteps, 'inc'),
      variables: vars,
      sourceIds: Array.from(new Set(incomeSteps.reduce((acc, s) => acc.concat(s.sourceIds || []), [] as string[]).concat([`state-group-${key}`]))),
    },
    {
      id: cardId,
      stepLabel: `${sr.stateName} • Step 2: Tax, credits, payments`,
      title: `${sr.formName} • Bottom Line`,
      hasImpact: true,
      isOutput: true,
      lines: toLines(restSteps, 'tax').concat(compileFormulaToLines(outcome, vars)),
      variables: vars,
      sourceIds: [taxableId],
    },
  ];
}
