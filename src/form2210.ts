/**
 * Form 2210, Underpayment of Estimated Tax by Individuals, Estates, and Trusts (WP-F8): Part I (the required annual
 * payment and the tests that end the form), Part II (the boxes), Part III Section A, the penalty worksheet (Section B)
 * and Schedule AI (the annualized income installment method).
 *
 * Sources, read 2026-12-24: Form 2210 and its instructions for 2024 and 2025; the 2026 Form 2210 is a draft (created
 * 4/16/26) and the 2026 instructions are not out, so 2026 uses the 2025 instructions with the 2026 dates, the 2026
 * Schedule AI figures of the draft form and the quarterly rates the IRS has published. Pub. 505 (2025, 2026) for the
 * required annual payment example. The short method no longer exists: the 2024 and 2025 forms have only the regular
 * method (Part III) and Schedule AI.
 *
 * The penalty: each payment (withholding as one quarter on each due date unless the actual amounts are entered, box D;
 * estimated payments on their dates; the balance paid with the return on the filing date or April 15, whichever is
 * earlier) is applied first to the earliest installment not yet paid (IRC 6654; instructions, Section B: "Your payments
 * are applied first to any underpayment balance on an earlier installment"). Each part of an installment paid late
 * bears interest for the days between the due date and the payment, in each rate period at that period's rate over the
 * days in that year (366 in 2024). A payment on the next business day after a weekend due date is on time.
 */
import { dollarsAndCents } from './amount-text.js';
import type { TaxYear, FilingStatus, PriorYearReturnFacts, Form2210Facts, EstimatedTaxPaymentRow } from './types.js';

const r2 = (n: number) => Math.round(n * 100) / 100;
const amount = (v: unknown) => Math.max(0, Number(v) || 0);

interface RatePeriod { start: string; end: string; rate: number; daysInYear: number }
interface YearRules {
  /** Due dates printed on the form (columns a-d). */
  dueDates: [string, string, string, string];
  /** Last day a payment counts as made on the due date (the next business day after a weekend). */
  onTimeThrough: [string, string, string, string];
  /** Rate periods of the penalty worksheet, the last ending April 15 of next year. */
  ratePeriods: RatePeriod[];
  /** Schedule AI line 29 (the prorated social security wage base) for columns a-d. */
  socialSecurityLimits: [number, number, number, number];
}

/**
 * 2024 and 2025 from the penalty worksheets of the instructions. 2026: the quarterly underpayment rates published at
 * irs.gov/payments/quarterly-interest-rates (2nd quarter 2026 6%, 3rd and 4th 7%, 1st quarter 2027 8%); the rate for
 * April 1-15, 2027 is not published and is taken as 8%.
 */
export const FORM_2210_YEAR_RULES: Record<TaxYear, YearRules> = {
  2024: {
    dueDates: ['2024-04-15', '2024-06-15', '2024-09-15', '2025-01-15'],
    onTimeThrough: ['2024-04-15', '2024-06-17', '2024-09-16', '2025-01-15'],
    ratePeriods: [
      { start: '2024-04-15', end: '2024-06-30', rate: 0.08, daysInYear: 366 },
      { start: '2024-06-30', end: '2024-09-30', rate: 0.08, daysInYear: 366 },
      { start: '2024-09-30', end: '2024-12-31', rate: 0.08, daysInYear: 366 },
      { start: '2024-12-31', end: '2025-04-15', rate: 0.07, daysInYear: 365 },
    ],
    socialSecurityLimits: [42150, 70250, 112400, 168600],
  },
  2025: {
    dueDates: ['2025-04-15', '2025-06-15', '2025-09-15', '2026-01-15'],
    onTimeThrough: ['2025-04-15', '2025-06-16', '2025-09-15', '2026-01-15'],
    ratePeriods: [
      { start: '2025-04-15', end: '2025-06-30', rate: 0.07, daysInYear: 365 },
      { start: '2025-06-30', end: '2025-09-30', rate: 0.07, daysInYear: 365 },
      { start: '2025-09-30', end: '2025-12-31', rate: 0.07, daysInYear: 365 },
      { start: '2025-12-31', end: '2026-04-15', rate: 0.07, daysInYear: 365 },
    ],
    socialSecurityLimits: [44025, 73375, 117400, 176100],
  },
  2026: {
    dueDates: ['2026-04-15', '2026-06-15', '2026-09-15', '2027-01-15'],
    onTimeThrough: ['2026-04-15', '2026-06-15', '2026-09-15', '2027-01-15'],
    ratePeriods: [
      { start: '2026-04-15', end: '2026-06-30', rate: 0.06, daysInYear: 365 },
      { start: '2026-06-30', end: '2026-09-30', rate: 0.07, daysInYear: 365 },
      { start: '2026-09-30', end: '2026-12-31', rate: 0.07, daysInYear: 365 },
      { start: '2026-12-31', end: '2027-04-15', rate: 0.08, daysInYear: 365 },
    ],
    socialSecurityLimits: [46125, 76875, 123000, 184500],
  },
};
/** Schedule AI lines 2 and 5, 20, 32 and 34 by column. */
const ANNUALIZATION_FACTORS = [4, 2.4, 1.5, 1];
const APPLICABLE_PERCENTAGES = [0.225, 0.45, 0.675, 0.9];
const SOCIAL_SECURITY_FACTORS = [0.496, 0.2976, 0.186, 0.124];
const MEDICARE_FACTORS = [0.116, 0.0696, 0.0435, 0.029];

/** Days from one ISO date to another (b - a). */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
}

export type Form2210Outcome =
  | 'line4_under_1000' | 'line7_under_1000' | 'required_payment_met_by_withholding' | 'no_underpayment'
  | 'penalty' | 'waiver_of_entire_penalty' | 'prior_year_tax_needed';

export interface Form2210Result {
  year: TaxYear;
  outcome: Form2210Outcome;
  /** Part I lines 1-9. */
  lines: Record<string, number>;
  /** Part II boxes that apply. */
  boxes: { A: boolean; B: boolean; C: boolean; D: boolean; E: boolean };
  /** Whether the form must be filed: 'no', 'page1' (boxes A or E only) or 'full' (box B, C or D). */
  mustFile: 'no' | 'page1' | 'full';
  /** Part III Section A by column (a-d): lines 10-18. */
  sectionA: Record<string, number>[];
  /** Schedule AI lines by column, when it is used or tried. */
  scheduleAI?: Record<string, number>[];
  /** The penalty by the regular installments and, when tried, by Schedule AI. */
  penaltyRegular: number;
  penaltyAnnualized?: number;
  /** Penalty worksheet: each late part of an installment with its days and penalty. */
  lateParts: { column: number; amount: number; from: string; to: string; days: number; penalty: number }[];
  /** Line 19 before the waiver asked for in box B. */
  penaltyBeforeWaiver: number;
  /** Line 19, to Form 1040 line 38. */
  penalty: number;
  notes: string[];
}

export interface AnnualizedTaxInput { taxableIncome: number; qualifiedDividends: number; netCapitalGain: number }

export function hasForm2210Facts(facts: Form2210Facts | undefined, rows: EstimatedTaxPaymentRow[] | undefined, prior: PriorYearReturnFacts | undefined): boolean {
  return (!!rows && rows.length > 0) || (prior?.totalTax !== undefined && String(prior.totalTax) !== '') || !!prior?.hasNoFullYearReturn
    || (!!facts && Object.values(facts).some(v => Array.isArray(v) ? v.length > 0 : Boolean(v)));
}

export function computeForm2210(input: {
  year: TaxYear;
  filingStatus: FilingStatus;
  /** Part I line 1: Form 1040 line 22. */
  taxAfterCredits: number;
  /** Part I line 2: the Schedule 2 taxes the instructions list, other than household employment taxes. */
  otherTaxes: number;
  /** Schedule 2 line 9. Line 2 includes it "only if you had federal income tax withheld from your income or you would be
   * required to make estimated tax payments even if the household employment taxes weren't included". */
  householdEmploymentTax: number;
  /** Part I line 3: refundable credits. */
  refundableCredits: number;
  /** Part I line 6: Form 1040 line 25d plus Schedule 3 line 11. */
  withholding: number;
  prior: PriorYearReturnFacts | undefined;
  facts: Form2210Facts;
  payments: EstimatedTaxPaymentRow[];
  /** For Schedule AI: the standard deduction of the return, whether it itemizes, and the tax on taxable income. */
  standardDeduction: number;
  itemizes: boolean;
  taxOnTaxableIncome: (t: AnnualizedTaxInput) => number;
}): Form2210Result {
  const { year, facts } = input;
  const rules = FORM_2210_YEAR_RULES[year];
  const notes: string[] = [];
  const L: Record<string, number> = {};
  const boxes = { A: !!facts.waiverOfEntirePenaltyRequested, B: amount(facts.waiverAmountRequested) > 0, C: false, D: false, E: false };
  const result: Form2210Result = {
    year, outcome: 'no_underpayment', lines: L, boxes, mustFile: 'no', sectionA: [], penaltyRegular: 0, lateParts: [],
    penaltyBeforeWaiver: 0, penalty: 0, notes,
  };
  const finish = (outcome: Form2210Outcome) => {
    result.outcome = outcome;
    result.mustFile = boxes.B || boxes.C || boxes.D ? 'full' : (boxes.A || boxes.E) && outcome !== 'line4_under_1000' && outcome !== 'line7_under_1000' ? 'page1' : 'no';
    return result;
  };

  // Part I.
  L['1'] = r2(Math.max(0, input.taxAfterCredits));
  // Household employment taxes: in when there is withholding, or when the form would not end at line 4, 7 or 9 without
  // them (the line 9 test needs last year's tax; without it the taxes are left in).
  const household = Math.max(0, input.householdEmploymentTax);
  let includeHousehold = household > 0;
  if (household > 0 && !(input.withholding > 0)) {
    const without = r2(Math.max(0, input.taxAfterCredits) + Math.max(0, input.otherTaxes) - Math.max(0, input.refundableCredits));
    const priorFacts = input.prior || {};
    const priorKnown = priorFacts.totalTax !== undefined && String(priorFacts.totalTax) !== '';
    const priorLimit = priorFacts.hasNoFullYearReturn || !priorKnown ? Infinity
      : (amount(priorFacts.adjustedGrossIncome) > (input.filingStatus === 'married_separate' ? 75000 : 150000) ? 1.1 : 1) * amount(priorFacts.totalTax);
    includeHousehold = !(without < 1000 || Math.min(without * 0.9, priorLimit) <= 0);
    if (!includeHousehold) notes.push('Form 2210 line 2: household employment taxes are left out, since nothing was withheld and estimated tax would not be required without them.');
  }
  L['2'] = r2(Math.max(0, input.otherTaxes) + (includeHousehold ? household : 0));
  L['3'] = r2(Math.max(0, input.refundableCredits));
  L['4'] = r2(L['1'] + L['2'] - L['3']);
  if (L['4'] < 1000) return finish('line4_under_1000');
  L['5'] = r2(L['4'] * 0.9);
  L['6'] = r2(Math.max(0, input.withholding));
  L['7'] = r2(L['4'] - L['6']);
  if (L['7'] < 1000) return finish('line7_under_1000');
  // Line 8: last year's tax, 110% when last year's AGI was over $150,000 ($75,000 married filing separately this year).
  const prior = input.prior || {};
  if (prior.hasNoFullYearReturn) {
    notes.push('Form 2210 line 8: no return for last year, or it was for less than 12 months, so line 9 is line 5.');
    L['9'] = L['5'];
  } else {
    if (prior.totalTax === undefined || String(prior.totalTax) === '') {
      notes.push('Form 2210: enter last year\'s total tax (Form 2210 line 8 instructions) to see whether an estimated tax penalty is owed; until then no penalty is figured.');
      return finish('prior_year_tax_needed');
    }
    const highIncomeLimit = input.filingStatus === 'married_separate' ? 75000 : 150000;
    const priorTax = amount(prior.totalTax);
    L['8'] = r2(amount(prior.adjustedGrossIncome) > highIncomeLimit ? priorTax * 1.1 : priorTax);
    L['9'] = Math.min(L['5'], L['8']);
    const priorJoint = (prior.filingStatus || input.filingStatus) === 'married_joint';
    boxes.E = priorJoint !== (input.filingStatus === 'married_joint') && L['8'] < L['5'];
  }
  if (L['9'] <= L['6']) return finish('required_payment_met_by_withholding');
  if (boxes.A) {
    notes.push('Form 2210 box A: a waiver of the whole penalty is asked; the IRS decides it, and no penalty is entered on the return.');
    return finish('waiver_of_entire_penalty');
  }

  // Payments: withholding on the due dates (or as entered by period, box D), estimated payments, last year's overpayment.
  // Read by index: the screen stores the four amounts as keys 0-3 of an object, a saved return may hold an array.
  const enteredByPeriod = facts.withholdingByPeriod as unknown as Record<number, unknown> | undefined;
  const byPeriod = [0, 1, 2, 3].map(i => amount(enteredByPeriod?.[i]));
  const withholdingByPeriodEntered = byPeriod.some(v => v > 0);
  if (withholdingByPeriodEntered && Math.abs(byPeriod.reduce((t, v) => t + v, 0) - L['6']) >= 0.01) {
    notes.push('Form 2210 box D: the withholding entered by period does not add up to line 6; the amounts by period are used as entered.');
  }
  const withholdingAt = withholdingByPeriodEntered ? byPeriod : [0, 1, 2, 3].map(() => L['6'] / 4);
  const payments: { date: string; amount: number }[] = [];
  rules.dueDates.forEach((d, i) => { if (withholdingAt[i] > 0) payments.push({ date: d, amount: withholdingAt[i] }); });
  input.payments.forEach(p => { if (amount(p.amount) > 0 && p.date) payments.push({ date: String(p.date), amount: amount(p.amount) }); });
  // A payment on or before the "on time" date of a column counts as made on its due date.
  const effectiveDate = (date: string) => {
    for (let i = 0; i < 4; i++) if (date > (i ? rules.onTimeThrough[i - 1] : '0000') && date <= rules.onTimeThrough[i]) return date > rules.dueDates[i] ? rules.dueDates[i] : date;
    return date;
  };
  const filing = (facts.returnFilingDate || '').trim();
  const endDate = rules.ratePeriods[rules.ratePeriods.length - 1].end;
  const balancePaidOn = filing && filing < endDate ? filing : endDate;
  const januaryRule = !!filing && filing <= `${year + 1}-01-31`;
  if (januaryRule) notes.push(`Form 2210: the return was filed by January 31, ${year + 1}, so the January 15 installment is not late when the rest of the tax is paid with it; the penalty on earlier installments runs to the filing date.`);

  // Section A by the form.
  const sectionA = (installments: number[]) => {
    const cols: Record<string, number>[] = [];
    for (let i = 0; i < 4; i++) {
      const c: Record<string, number> = {};
      const inColumn = payments.filter(p => { const d = p.date; return d <= rules.onTimeThrough[i] && (i === 0 || d > rules.onTimeThrough[i - 1]); });
      c['10'] = r2(installments[i]);
      c['11'] = r2(inColumn.reduce((t, p) => t + p.amount, 0));
      if (i === 0) {
        c['15'] = c['11'];
      } else {
        const prev = cols[i - 1];
        c['12'] = prev['18'] || 0;
        c['13'] = r2(c['11'] + c['12']);
        c['14'] = r2((prev['16'] || 0) + (prev['17'] || 0));
        c['15'] = r2(Math.max(0, c['13'] - c['14']));
        c['16'] = c['15'] === 0 ? r2(c['14'] - c['13']) : 0;
      }
      c['17'] = c['10'] >= c['15'] ? r2(c['10'] - c['15']) : 0;
      c['18'] = c['15'] > c['10'] ? r2(c['15'] - c['10']) : 0;
      cols.push(c);
    }
    return cols;
  };

  // The penalty: payments in date order to the earliest unpaid installment.
  const penaltyFor = (installments: number[]) => {
    const parts: Form2210Result['lateParts'] = [];
    const unpaid = installments.map(v => r2(v));
    const ordered = payments.map(p => ({ date: effectiveDate(p.date), amount: p.amount })).sort((a, b) => a.date.localeCompare(b.date));
    // Anything still unpaid is paid with the return.
    const totalDue = unpaid.reduce((t, v) => t + v, 0);
    const totalPaid = ordered.reduce((t, p) => t + p.amount, 0);
    if (totalDue > totalPaid) ordered.push({ date: balancePaidOn, amount: totalDue - totalPaid });
    const accrue = (column: number, amt: number, to: string) => {
      const from = rules.dueDates[column];
      if (amt <= 0 || to <= from) return;
      if (januaryRule && column === 3) return;
      const stop = to > endDate ? endDate : to;
      let penalty = 0;
      rules.ratePeriods.forEach(rp => {
        const start = from > rp.start ? from : rp.start;
        const end = stop < rp.end ? stop : rp.end;
        const days = daysBetween(start, end);
        if (days > 0) penalty += r2(amt * days / rp.daysInYear * rp.rate);
      });
      parts.push({ column, amount: r2(amt), from, to: stop, days: daysBetween(from, stop), penalty: r2(penalty) });
    };
    for (const p of ordered) {
      let left = p.amount;
      for (let j = 0; j < 4 && left > 1e-9; j++) {
        if (unpaid[j] <= 1e-9) continue;
        const applied = Math.min(unpaid[j], left);
        if (p.date > rules.dueDates[j]) accrue(j, applied, p.date);
        unpaid[j] = r2(unpaid[j] - applied);
        left -= applied;
      }
    }
    return { parts, total: r2(parts.reduce((t, x) => t + x.penalty, 0)) };
  };

  const regularInstallments = [0, 1, 2, 3].map(() => r2(L['9'] / 4));
  const regular = penaltyFor(regularInstallments);
  result.sectionA = sectionA(regularInstallments);
  result.penaltyRegular = regular.total;
  let chosen = regular;
  if (withholdingByPeriodEntered) boxes.D = true;

  // Schedule AI, when the three periods are entered.
  const periods = facts.annualizedIncomePeriods || [];
  if (periods.length >= 3) {
    const ai: Record<string, number>[] = [];
    for (let i = 0; i < 4; i++) {
      const c: Record<string, number> = {};
      const f = ANNUALIZATION_FACTORS[i];
      if (i < 3) {
        const p = periods[i];
        c['1'] = r2(Number(p.adjustedGrossIncome) || 0);
        c['2'] = f;
        c['3'] = r2(c['1'] * f);
        c['4'] = input.itemizes ? r2(amount(p.itemizedDeductions)) : 0;
        c['5'] = f;
        c['6'] = r2(c['4'] * f);
        c['7'] = r2(input.standardDeduction);
        c['8'] = Math.max(c['6'], c['7']);
        c['9'] = r2(amount(p.qualifiedBusinessIncomeDeduction));
        c['10'] = r2(c['8'] + c['9']);
        c['11'] = r2(c['3'] - c['10']);
        c['12'] = 0;
        c['13'] = r2(Math.max(0, c['11'] - c['12']));
        c['14'] = r2(input.taxOnTaxableIncome({ taxableIncome: c['13'], qualifiedDividends: amount(p.qualifiedDividends) * f, netCapitalGain: amount(p.netCapitalGain) * f }));
        // Part II: annualized self-employment tax.
        const netEarnings = r2(Math.max(0, Number(p.selfEmploymentNetProfit) || 0) * 0.9235);
        c['28'] = netEarnings < 400 ? 0 : netEarnings;
        c['29'] = rules.socialSecurityLimits[i];
        c['30'] = r2(amount(p.socialSecurityWages));
        c['31'] = r2(Math.max(0, c['29'] - c['30']));
        c['32'] = SOCIAL_SECURITY_FACTORS[i];
        c['33'] = r2(c['32'] * Math.min(c['28'], c['31']));
        c['34'] = MEDICARE_FACTORS[i];
        c['35'] = r2(c['28'] * c['34']);
        c['36'] = r2(c['33'] + c['35']);
        c['15'] = c['36'];
        c['16'] = r2(amount(p.otherTaxes));
        c['17'] = r2(c['14'] + c['15'] + c['16']);
        c['18'] = r2(amount(p.credits));
        c['19'] = r2(Math.max(0, c['17'] - c['18']));
      } else {
        // Column (d), the whole year at a factor of 1, is the return itself: line 19 is Part I line 4.
        c['19'] = L['4'];
      }
      c['20'] = APPLICABLE_PERCENTAGES[i];
      c['21'] = r2(c['19'] * c['20']);
      c['22'] = r2(ai.reduce((t, x) => t + x['27'], 0));
      c['23'] = r2(Math.max(0, c['21'] - c['22']));
      c['24'] = r2(L['9'] * 0.25);
      c['25'] = i === 0 ? 0 : r2(ai[i - 1]['26'] - ai[i - 1]['27']);
      c['26'] = r2(c['24'] + c['25']);
      c['27'] = Math.min(c['23'], c['26']);
      ai.push(c);
    }
    result.scheduleAI = ai;
    const annualized = penaltyFor(ai.map(c => c['27']));
    result.penaltyAnnualized = annualized.total;
    if (annualized.total < regular.total) {
      chosen = annualized;
      boxes.C = true;
      result.sectionA = sectionA(ai.map(c => c['27']));
      notes.push(`Form 2210 box C: the annualized income installment method (Schedule AI) gives a smaller penalty (${dollarsAndCents(annualized.total)} instead of ${dollarsAndCents(regular.total)}).`);
    }
  }
  result.lateParts = chosen.parts;
  result.penaltyBeforeWaiver = chosen.total;
  const waiver = Math.min(chosen.total, amount(facts.waiverAmountRequested));
  result.penalty = r2(chosen.total - waiver);
  if (waiver > 0) notes.push(`Form 2210 box B: a waiver of ${dollarsAndCents(waiver)} is asked and taken off line 19; the IRS decides it, and a statement must be attached.`);
  if (boxes.E) notes.push('Form 2210 box E: a joint return in one of the two years but not both, with line 8 smaller than line 5; file page 1 of Form 2210.');
  if (chosen.total === 0 && result.sectionA.every(c => c['17'] === 0)) return finish('no_underpayment');
  return finish(chosen.total > 0 || result.sectionA.some(c => c['17'] > 0) ? 'penalty' : 'no_underpayment');
}
