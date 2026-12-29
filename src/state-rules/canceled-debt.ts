/**
 * Canceled debt on the state returns that do not take the federal exclusions of 26 U.S.C. 108 as they are (WP-F8): the
 * debt left out federally that a state taxes, and student loan debt taxed federally that a state leaves out. Each state
 * module names its own rule and line; this file reads the amounts from Form 982, by person.
 *
 * "Left out only as ...": a filer who was insolvent or in bankruptcy leaves the debt out for that reason too, in every
 * state here. North Carolina says so in words (G.S. 105-153.5(c)(1)); for Arkansas and Wisconsin it follows from
 * the insolvency rule of section 108(a)(1)(B) they have adopted (docs/owner_actions.md B75).
 */
import type { CanceledDebtResult } from '../form982.js';
import type { PersonRole, StudentLoanCancellationReason } from '../types.js';
import { num, pos } from './common.js';
import { shareOfScheduleOneItem } from './schedule-one-other-income.js';
import type { StateContext } from './types.js';

/** Reasons that need no exclusion newer than 2018: section 108(f)(1), and the relief for closed schools (Rev. Proc. 2020-11). */
export const STUDENT_LOAN_REASONS_LEFT_OUT_BEFORE_2021: StudentLoanCancellationReason[] = ['workRequirement', 'closedSchoolOrMisled'];
/** Reasons left out federally in 2021 to 2025 only by the American Rescue Plan Act (P.L. 117-2 section 9675). */
export const STUDENT_LOAN_REASONS_OF_AMERICAN_RESCUE_PLAN: StudentLoanCancellationReason[] = ['educationDepartment', 'stateProgram', 'privateLender'];

const debtsOf = (ctx: StateContext): CanceledDebtResult[] => ctx.federal.form982?.debts || [];
const byPerson = (ctx: StateContext, amountOf: (debt: CanceledDebtResult) => number): Record<PersonRole, number> => {
  const joint = ctx.input.filingStatus === 'married_joint';
  const total: Record<PersonRole, number> = { taxpayer: 0, spouse: 0 };
  debtsOf(ctx).forEach(debt => { total[joint && debt.owner === 'spouse' ? 'spouse' : 'taxpayer'] += amountOf(debt); });
  return total;
};
export const ofBothPeople = (amounts: Record<PersonRole, number>): number => amounts.taxpayer + amounts.spouse;

/** Main home debt left out federally only as such (Form 982 box 1e), not for insolvency too. */
export function mainHomeDebtLeftOutOnlyAsSuch(ctx: StateContext): Record<PersonRole, number> {
  return byPerson(ctx, debt => pos(debt.excludedByBox['1e'] - (debt.excludedByBox['1e'] ? debt.otherExclusionsCoveredByInsolvency : 0)));
}

/** Student loan debt left out federally for one of these reasons, and not covered by insolvency or bankruptcy. */
export function studentLoanDebtLeftOutFederally(ctx: StateContext, reasons: StudentLoanCancellationReason[]): Record<PersonRole, number> {
  return byPerson(ctx, debt => (debt.studentLoanReason && reasons.includes(debt.studentLoanReason) ? pos(debt.notIncomeByException - debt.otherExclusionsCoveredByInsolvency) : 0));
}

/** Student loan debt left out federally for any reason but a bankruptcy case, whether the filer was insolvent or not. */
export function studentLoanDebtLeftOutExceptInBankruptcy(ctx: StateContext): Record<PersonRole, number> {
  return byPerson(ctx, debt => (debt.studentLoanReason && !debt.isInBankruptcy ? debt.notIncomeByException : 0));
}

/** Student loan debt that is federal income, on Schedule 1 line 8c. */
export function studentLoanDebtTaxedFederally(ctx: StateContext, isCounted: (reason: StudentLoanCancellationReason) => boolean = () => true): number {
  return debtsOf(ctx).reduce((total, debt) => total + (debt.studentLoanReason && isCounted(debt.studentLoanReason) ? debt.taxable : 0), 0);
}

/** Main home debt that is federal income only because the exclusion ended with 2025. */
export function mainHomeDebtTaxedBecauseOfDate(ctx: StateContext): number {
  return debtsOf(ctx).reduce((total, debt) => total + Math.min(debt.taxable, debt.mainHomeDebtTaxedBecauseOfDate), 0);
}

/** Canceled debt left out by the exclusions of Form 982 other than bankruptcy, and other than main home debt as such. */
export function debtLeftOutForInsolvencyOrBusiness(ctx: StateContext): Record<PersonRole, number> {
  return byPerson(ctx, debt => debt.excludedByBox['1b'] + debt.excludedByBox['1c'] + debt.excludedByBox['1d']);
}

/** Everything Form 982 leaves out but debt canceled in bankruptcy. */
export function canceledDebtLeftOutExceptInBankruptcy(ctx: StateContext): Record<PersonRole, number> {
  return byPerson(ctx, debt => debt.excluded - debt.excludedByBox['1a']);
}

/** Canceled debt that raised the profit of one kind of activity. */
export function canceledDebtInActivities(ctx: StateContext, incomeLines: CanceledDebtResult['incomeLine'][]): number {
  return debtsOf(ctx).reduce((total, debt) => total + (incomeLines.includes(debt.incomeLine) ? num(debt.taxable) : 0), 0);
}

/**
 * The part of a debt left out federally that a part-year or nonresident return counts: no item of the split holds it, so
 * it goes by days of residence, and a nonresident has none (canceling a personal debt has no source in the state).
 */
export function shareOfDebtNotOnFederalReturn(ctx: StateContext): number {
  return ctx.residency === 'part_year' ? ctx.partYear?.dayShare ?? 1 : ctx.residency === 'nonresident' ? 0 : 1;
}

/** The part of the federal line 8c amount that is in the state's own column. */
export const shareOfCanceledDebtIncome = (ctx: StateContext, stateCode: string): number => shareOfScheduleOneItem(ctx, stateCode, '8c').state;

/** Asked where a typed amount can hold several items: whether canceled debt is in it. */
export const canceledDebtInTypedAmountField = (typedAmountName: string): { key: string; label: string; kind: 'select'; options: [string, string][] } => ({
  key: 'canceledDebtInTypedAmount', kind: 'select',
  label: `If a debt of yours was canceled: is it already in ${typedAmountName}?`,
  options: [['', 'Not answered'], ['no', 'No: figure it from my federal return'], ['yes', 'Yes: do not count it again']],
});
