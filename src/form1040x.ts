/**
 * Form 1040-X, Amended U.S. Individual Income Tax Return (WP-F8): the original amounts (column A), the corrected return as
 * entered in the app (column C), the change (column B), and what is still owed or refunded.
 *
 * Sources, read 2026-12-28: Form 1040-X and its instructions (Rev. December 2025), used for 2024, 2025 and 2026 returns.
 */
import { dollarsAndCents } from './amount-text.js';
import type { AmendedReturnFacts, OriginalReturnAmounts, TaxYear } from './types.js';

const cents = (n: number) => Math.round(n * 100) / 100;
const amount = (v: unknown) => Number(v) || 0;
const isTyped = (v: unknown) => v !== undefined && v !== null && String(v).trim() !== '' && Number.isFinite(Number(v));

/** Form 1040 amounts in the order of Form 1040-X, from a figured return. */
export interface ReturnAmountsForForm1040X extends Required<Omit<OriginalReturnAmounts, 'overpaymentOnReturn'>> {
  /** Form 1040 line 34. */
  overpaymentOnReturn: number;
  /** Schedule 3 line 10. */
  extensionPayment: number;
  /** The part of `deduction` from 2026 Form 1040 line 12f. */
  charityInDeduction: number;
  /** What to write beside line 6 ("Table", "TCW", ...). */
  taxMethod: string;
}

export interface Form1040XRow { line: string; original?: number; change?: number; corrected: number }

export interface Form1040XResult {
  /** Lines 1 to 15, columns A, B and C. */
  rows: Form1040XRow[];
  /** Lines 16 to 23. */
  lines: Record<string, number>;
  taxMethod: string;
  changedLines: string[];
  explanationMissing: boolean;
  notes: string[];
}

/** Columns A-C lines that are entered; the rest are figured from them. */
const ENTERED_LINES: [line: string, key: keyof OriginalReturnAmounts][] = [
  ['1', 'adjustedGrossIncome'], ['2', 'deduction'], ['4a', 'qualifiedBusinessIncomeDeduction'], ['4b', 'scheduleOneADeductions'],
  ['6', 'taxIncludingScheduleTwoPartOne'], ['7', 'nonrefundableCredits'], ['10', 'otherTaxes'], ['12', 'taxWithheld'],
  ['13', 'estimatedTaxPayments'], ['14', 'earnedIncomeCredit'], ['15', 'otherRefundableCredits'],
];

export function hasAmendedReturnFacts(facts: AmendedReturnFacts | undefined): boolean {
  if (!facts) return false;
  const { originalReturn, ...others } = facts;
  return Object.values(others).some(v => v !== undefined && v !== null && v !== '' && v !== false)
    || Object.values(originalReturn || {}).some(v => isTyped(v));
}

/** Column A from a figured return, such as the saved draft of the original return. */
export function originalAmountsOfReturn(r: ReturnAmountsForForm1040X): OriginalReturnAmounts {
  return {
    ...Object.fromEntries(ENTERED_LINES.map(([, key]) => [key, r[key]])), overpaymentOnReturn: r.overpaymentOnReturn,
  } as OriginalReturnAmounts;
}

export function computeForm1040X(input: { year: TaxYear; facts: AmendedReturnFacts; corrected: ReturnAmountsForForm1040X }): Form1040XResult {
  const { year, facts, corrected } = input;
  const original = facts.originalReturn || {};
  const notes: string[] = [];
  const column = (of: (key: keyof OriginalReturnAmounts) => number, isColumnC: boolean): Record<string, number> => {
    const L: Record<string, number> = {};
    for (const [line, key] of ENTERED_LINES) L[line] = cents(of(key));
    L['3'] = cents(L['1'] - L['2']);
    // Line 5: column A keeps a loss ("the actual taxable income instead of $0"); column C is not under zero.
    const taxable = cents(L['3'] - L['4a'] - L['4b']);
    L['5'] = isColumnC ? Math.max(0, taxable) : taxable;
    L['8'] = cents(Math.max(0, L['6'] - L['7']));
    L['11'] = cents(L['8'] + L['10']);
    return L;
  };
  const A = column(key => amount(original[key]), false);
  const C = column(key => amount(corrected[key as keyof ReturnAmountsForForm1040X]), true);
  const originalEntered = isTyped(original.adjustedGrossIncome);
  const order = ['1', '2', '3', '4a', '4b', '5', '6', '7', '8', '10', '11', '12', '13', '14', '15'];
  const rows = order.map((line): Form1040XRow => {
    if (!originalEntered) return { line, corrected: C[line] };
    // Line 5: the change is what lines 1 to 4b change, so that a loss in column A is used up first.
    const change = line === '5' ? cents((C['3'] - C['4a'] - C['4b']) - A['5']) : cents(C[line] - A[line]);
    return { line, original: A[line], change, corrected: C[line] };
  });
  const changedLines = originalEntered ? rows.filter(r => Math.abs(r.change || 0) >= 0.005).map(r => r.line) : [];

  const L: Record<string, number> = {};
  const paidWithReturn = Math.max(0, cents(amount(facts.amountPaidWithOriginalReturn) + amount(facts.amountPaidAfterOriginalReturn) - amount(facts.penaltyAndInterestInThosePayments)));
  L['16'] = cents(corrected.extensionPayment + paidWithReturn);
  L['17'] = cents(C['12'] + C['13'] + C['14'] + C['15'] + L['16']);
  L['18'] = cents(Math.max(0, amount(original.overpaymentOnReturn)));
  L['19'] = cents(L['17'] - L['18']);
  L['20'] = cents(Math.max(0, C['11'] - L['19']));
  L['21'] = cents(Math.max(0, L['19'] - C['11']));
  L['23'] = Math.min(L['21'], cents(Math.max(0, amount(facts.overpaymentToApplyToNextYear))));
  L['22'] = cents(L['21'] - L['23']);

  if (!originalEntered) {
    notes.push('Form 1040-X: enter the amounts of your original return, or copy them from its saved draft. Until then lines 16 to 23 are not right.');
  } else {
    // What the original return showed before any payment made with it or refund.
    const paymentsOnOriginal = cents(A['12'] + A['13'] + A['14'] + A['15'] + corrected.extensionPayment);
    const originalBalance = cents(A['11'] - paymentsOnOriginal);
    if (originalBalance > 1 && paidWithReturn === 0) {
      notes.push(`Form 1040-X line 16: the original return owed ${dollarsAndCents(originalBalance)}. Enter the tax you paid with it or later; without it, line 20 asks for that tax again.`);
    }
    if (originalBalance < -1 && Math.abs(L['18'] + originalBalance) > 1) {
      notes.push(`Form 1040-X line 18: the original amounts give an overpayment of ${dollarsAndCents(-originalBalance)}, but ${dollarsAndCents(L['18'])} is entered. Enter line 34 of the original return, or the amount after an IRS adjustment, whether or not you have received it.`);
    }
    if (originalBalance > 1 && L['18'] > 0 && paidWithReturn < cents(originalBalance + L['18'])) {
      notes.push('Form 1040-X line 18: an overpayment is entered, but the original amounts show tax owed. Check the original amounts.');
    }
    if (changedLines.length === 0) notes.push('Form 1040-X: no amount differs from the original return. Correct the return in the app, or file Form 1040-X only to change information, with the explanation.');
  }
  const explanationMissing = !String(facts.explanationOfChanges || '').trim();
  if (explanationMissing) notes.push('Form 1040-X Part II: say why you are amending. The IRS requires an explanation of every change.');
  if (amount(facts.overpaymentToApplyToNextYear) > L['21']) notes.push(`Form 1040-X line 23 is limited to the overpayment on line 21, ${dollarsAndCents(L['21'])}.`);
  if (year === 2026 && corrected.charityInDeduction > 0) {
    notes.push('Form 1040-X line 2: the form has no line for the charitable deduction of filers who do not itemize (2026 Form 1040 line 12f), so the app adds it to line 2.');
  }
  notes.push('Form 1040-X: when the federal return changes, you may have to change your state return too. This app does not figure amended state returns.');
  notes.push('Form 1040-X: what you pay or get back is on lines 20 to 22, not in the summary of the return, which leaves out what you paid with the original return and the refund you already had. Interest is not included. Generally file within 3 years of the original return or 2 years of paying the tax. This app does not send the form. If your state return changes too, amend it separately.');
  return { rows, lines: L, taxMethod: corrected.taxMethod, changedLines, explanationMissing, notes };
}
