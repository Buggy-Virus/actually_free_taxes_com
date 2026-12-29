/**
 * Lump-sum distributions (federal Form 4972) on the state returns (WP-F8 part 15). The federal form takes the distribution
 * out of federal adjusted gross income, so a state that taxes it adds it back or has a separate tax of its own.
 *
 * Form 4972 lines 8 to 28 are for the whole distribution, for all who shared it; line 6 is the filer's own part. Every
 * amount here is the filer's own part (Form 1099-R box 9a).
 */
import { Form4972ForParticipant } from '../form4972.js';
import { PersonRole, TaxAppState } from '../types.js';
import { num } from './common.js';
import { StateContext } from './types.js';

export const lumpSumForms = (ctx: StateContext): Form4972ForParticipant[] => ctx.federal.form4972?.forms || [];

/** Form 4972 lines 6 and 10: the taxable amount left out of federal income, before the minimum distribution allowance. */
export const lumpSumTaxedAmount = (form: Form4972ForParticipant): number => num(form.lines['6']) + num(form.lines['10']) * form.shareOfDistribution;

/** The amount left out of federal income before anything is taken off: box 2a, or box 3 when only the 20% election is used. */
export const lumpSumLeftOutOfFederalIncome = (form: Form4972ForParticipant): number =>
  (form.usesTenYearOption ? form.distributions.reduce((sum, d) => sum + d.taxableAmount, 0) : form.capitalGain);

/** Form 4972 line 8: the part taxed as ordinary income under the 10-year option. */
export const lumpSumOrdinaryPart = (form: Form4972ForParticipant): number => num(form.lines['8']) * form.shareOfDistribution;

/** Form 4972 line 10: the ordinary part after the death benefit exclusion. */
export const lumpSumOrdinaryAfterDeathBenefitExclusion = (form: Form4972ForParticipant): number => num(form.lines['10']) * form.shareOfDistribution;

/** The lines the 10-year option takes off: the minimum distribution allowance (16) and the federal estate tax (18). */
export const lumpSumLineForFiler = (form: Form4972ForParticipant, line: string): number => num(form.lines[line]) * form.shareOfDistribution;

/**
 * The part of a distribution received while living in the state: by the period the filer chose for the Form 1099-R, or by
 * days when none is chosen. A pension of a person who lives elsewhere is not state income (4 U.S.C. 114).
 */
export function shareOfLumpSumReceivedAsResident(ctx: StateContext, form: Form4972ForParticipant): number {
  if (ctx.nonresident || ctx.residency === 'nonresident') return 0;
  return ctx.partYear ? shareOfLumpSumReceivedInPeriods(ctx.input, form, ctx.partYear.periods, ctx.partYear.dayShare) : 1;
}

/** The same for any periods of the year (a city's), with their share of its days. */
export function shareOfLumpSumReceivedInPeriods(input: TaxAppState, form: Form4972ForParticipant, periods: { id: number }[], shareOfDays: number): number {
  const total = form.distributions.reduce((sum, d) => sum + d.taxableAmount, 0);
  if (!(total > 0)) return shareOfDays;
  const receivedInPeriods = form.distributions.reduce((sum, distribution) => {
    const rows = (input.incomeAssignments || []).filter(row => row.item === `source:${distribution.sourceId}`);
    const isAmountTyped = (row: { amount?: number }) => row.amount !== undefined && row.amount !== null && String(row.amount) !== '';
    const typedTotal = rows.filter(isAmountTyped).reduce((t, row) => t + num(row.amount), 0);
    const rowsForTheRest = rows.filter(row => !isAmountTyped(row));
    const rest = Math.max(0, distribution.taxableAmount - typedTotal);
    const shareOfRow = (periodId?: number) => (periodId === undefined || periodId === null ? shareOfDays
      : periods.some(period => String(period.id) === String(periodId)) ? 1 : 0);
    return sum + rows.filter(isAmountTyped).reduce((t, row) => t + num(row.amount) * shareOfRow(row.periodId), 0)
      + (rowsForTheRest.length ? rowsForTheRest.reduce((t, row) => t + rest * shareOfRow(row.periodId) / rowsForTheRest.length, 0) : rest * shareOfDays);
  }, 0);
  return Math.max(0, Math.min(1, receivedInPeriods / total));
}

/** One amount of every Form 4972 on the return, or of one person's: the whole, or only what came while living in the state. */
export function lumpSumTotal(ctx: StateContext, amountOfForm: (form: Form4972ForParticipant) => number, counted: 'whole' | 'receivedAsResident', recipient?: PersonRole): number {
  return lumpSumForms(ctx).filter(form => !recipient || form.recipient === recipient)
    .reduce((sum, form) => sum + amountOfForm(form) * (counted === 'whole' ? 1 : shareOfLumpSumReceivedAsResident(ctx, form)), 0);
}

/** Asked where a typed amount can hold several items: whether the lump sum is in it. */
export const lumpSumInTypedAmountField = (typedAmountName: string): { key: string; label: string; kind: 'select'; options: [string, string][] } => ({
  key: 'lumpSumInTypedAmount', kind: 'select',
  label: `If you used Form 4972 for a lump sum: is it already in ${typedAmountName}?`,
  options: [['', 'Not answered'], ['no', 'No: figure it from my federal return'], ['yes', 'Yes: do not count it again']],
});

/**
 * The averaging method that several states copied from the federal form with their own rates: a number of times the tax on
 * an equal part of the distribution, less the same for the annuity part. Amounts are for the whole distribution.
 */
export function lumpSumAveragingTax(facts: {
  taxableAmount: number;
  annuityValue: number;
  /** Lines 13 to 16 of the federal form, for a total under $70,000. */
  hasMinimumDistributionAllowance: boolean;
  federalEstateTax?: number;
  taxOnEqualPart: (amount: number) => number;
  yearsAveraged?: number;
  /** Decimal places the form gives the annuity fraction. */
  annuityFractionPlaces?: number;
}): number {
  const years = facts.yearsAveraged ?? 10;
  const total = facts.taxableAmount + facts.annuityValue;
  const allowance = facts.hasMinimumDistributionAllowance && total < 70000
    ? Math.max(0, Math.min(10000, total * 0.5) - Math.max(0, total - 20000) * 0.2) : 0;
  const taxOn = (amount: number) => years * facts.taxOnEqualPart(Math.max(0, amount) / years);
  const tax = taxOn(total - allowance - (facts.federalEstateTax || 0));
  if (!(facts.annuityValue > 0)) return tax;
  const scale = 10 ** (facts.annuityFractionPlaces ?? 4);
  const annuityFraction = Math.round(facts.annuityValue / total * scale) / scale;
  return Math.max(0, tax - taxOn(facts.annuityValue - allowance * annuityFraction));
}

/** A rate schedule as printed: over, tax on that amount, rate on the rest. */
export const taxByRateSchedule = (schedule: [over: number, taxOnThat: number, rateOnTheRest: number][]) => (amount: number): number => {
  const row = schedule.filter(([over]) => amount > over).pop();
  return row ? row[1] + (amount - row[0]) * row[2] : 0;
};
