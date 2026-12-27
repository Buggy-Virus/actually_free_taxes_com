/**
 * Form 461, Limitation on Business Losses (WP-F8), for an individual: Part I (every income and loss item), Part II (what
 * is not from a trade or business) and Part III (the threshold and the excess business loss, Schedule 1 line 8p).
 *
 * Sources, read 2026-12-25: Form 461 2024, 2025 (irs-prior/f461--2024, --2025) and the final 2026 form (irs-pdf/f461,
 * created 6/4/26) and their instructions (irs-prior/i461--2024 of January 7, 2025, --2025 of December 10, 2025; final 2026
 * irs-pdf/i461 of September 28, 2026).
 *
 * - The thresholds are $305,000 (2024), $313,000 (2025) and $256,000 (2026), and twice that on a joint return. P.L.
 *   119-21 made the limitation permanent and reset the base the 2026 amount is indexed from.
 * - Order: basis, then at-risk (Form 6198), then passive losses (Form 8582), then this form. Lines 2 to 6 are read from
 *   the return after those limits.
 * - "Losses from sales or exchanges of capital assets are not included"; gains count up to the lesser of the capital gain
 *   net income from trades or businesses and all capital gain net income.
 * - Income and deductions of the trade or business of being an employee are left out: wages are on none of the lines.
 * - The excess is a net operating loss carryover to next year (Form 172).
 */
import { dollarsAndCents } from './amount-text.js';
import { FilingStatus, Form461Facts, TaxYear } from './types.js';

const r2 = (n: number) => Math.round(n * 100) / 100;
const positive = (v: unknown) => Math.max(0, Number(v) || 0);
const signed = (v: unknown) => Number(v) || 0;

/** Line 15 for every status but a joint return, which has twice the amount. */
export const EXCESS_BUSINESS_LOSS_THRESHOLD: Record<TaxYear, number> = { 2024: 305000, 2025: 313000, 2026: 256000 };

export interface Form461Input {
  year: TaxYear;
  filingStatus: FilingStatus;
  scheduleOneLine3: number;
  /** Form 1040 line 7 (7a from 2025), after the capital loss limit. */
  form1040Line7: number;
  scheduleOneLine4: number;
  scheduleOneLine5: number;
  scheduleOneLine6: number;
  /** Capital gain net income from all sources (Schedule D line 16; a loss counts as zero). */
  scheduleDLine16: number;
  /** The section 1231 gain Form 4797 sends to Schedule D line 11. */
  form4797CapitalGain: number;
  /** The amount on line 5 of each rental or K-1 marked as not a trade or business. */
  scheduleENonbusinessAmounts: number[];
  facts?: Form461Facts;
}

export interface Form461Result {
  lines: Record<string, number>;
  threshold: number;
  /** Line 16 as a positive number: to Schedule 1 line 8p, and a net operating loss carryover to next year. */
  excessBusinessLoss: number;
  /** Who Must File: net business losses over the threshold, or a loss over half the single threshold on any one line. */
  isRequired: boolean;
  /** False when an amount typed on Schedule 1 line 8p is kept instead. */
  isUsedOnReturn: boolean;
  notes: string[];
}

export function hasForm461Facts(facts?: Form461Facts): boolean {
  return !!facts && [facts.otherBusinessIncomeOrLoss, facts.businessCapitalGainNotOnForm4797, facts.nonbusinessIncomeOnOtherLines, facts.nonbusinessLossOnOtherLines]
    .some(v => signed(v) !== 0);
}

export function computeForm461(input: Form461Input): Form461Result {
  const { facts } = input;
  const L: Record<string, number> = {};
  L['2'] = r2(input.scheduleOneLine3);
  L['3'] = r2(input.form1040Line7);
  L['4'] = r2(input.scheduleOneLine4);
  L['5'] = r2(input.scheduleOneLine5);
  L['6'] = r2(input.scheduleOneLine6);
  L['8'] = r2(signed(facts?.otherBusinessIncomeOrLoss));
  L['9'] = r2(L['2'] + L['3'] + L['4'] + L['5'] + L['6'] + L['8']);

  // Line 3 keeps only the business capital gain, and no loss.
  const businessCapitalGainNetIncome = Math.max(0, input.form4797CapitalGain + signed(facts?.businessCapitalGainNotOnForm4797));
  const businessCapitalGain = Math.min(businessCapitalGainNetIncome, Math.max(0, input.scheduleDLine16));
  const notBusiness = [r2(L['3'] - businessCapitalGain), ...input.scheduleENonbusinessAmounts];
  L['10'] = r2(notBusiness.reduce((t, v) => t + Math.max(0, v), 0) + positive(facts?.nonbusinessIncomeOnOtherLines));
  L['11'] = r2(notBusiness.reduce((t, v) => t + Math.max(0, -v), 0) + positive(facts?.nonbusinessLossOnOtherLines));
  L['12'] = r2(L['10'] - L['11']);
  L['13'] = r2(-L['12']) || 0;
  L['14'] = r2(L['9'] + L['13']);
  const singleThreshold = EXCESS_BUSINESS_LOSS_THRESHOLD[input.year];
  const threshold = singleThreshold * (input.filingStatus === 'married_joint' ? 2 : 1);
  L['15'] = threshold;
  L['16'] = r2(L['14'] + L['15']);
  const excessBusinessLoss = Math.max(0, -L['16']);
  const isRequired = excessBusinessLoss > 0 || ['2', '3', '4', '5', '6', '8'].some(line => L[line] < -singleThreshold / 2);
  const notes: string[] = [];
  if (excessBusinessLoss > 0) {
    notes.push(`Form 461: business losses are over the ${threshold.toLocaleString('en-US')} limit for this return, so ${dollarsAndCents(excessBusinessLoss)} (line 16) is added back on Schedule 1 line 8p. Keep a record of it: it is a net operating loss you can carry to next year.`);
  } else if (isRequired) {
    notes.push('Form 461 must be attached because one of its lines is a large loss, but nothing is added back.');
  }
  return { lines: L, threshold, excessBusinessLoss, isRequired, isUsedOnReturn: true, notes };
}
