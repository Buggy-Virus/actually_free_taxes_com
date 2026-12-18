/**
 * Form 8889 Parts II and III, one for each account holder (2024 and 2025 forms and instructions, the 2026 form and the
 * draft 2026 instructions; Pub. 969 for 2025). Part I (the deduction) is computeForm8889PartI in src/adjustments.ts.
 *
 * Part II, HSA distributions (Form 1099-SA). Line 14a is box 1 of every Form 1099-SA (for a death distribution, the
 * value of the account at death, box 4); 14b the distributions rolled over to another HSA and the excess contributions
 * (with their earnings) withdrawn by the due date of the return; 14c = 14a - 14b; 15 the distributions used for
 * qualified medical expenses; 16 = 14c - 15, not below zero (Schedule 1 line 8f). Line 17b is 20% of the part of line 16
 * that meets none of the exceptions (made after the account beneficiary died, became disabled or turned 65); line 17a
 * is checked when any of line 16 meets one (Schedule 2 line 17c; 2026 line 13c). Box 3 code 3 (disability), 4 and 6
 * (death) meet an exception for the whole distribution; so does an account holder who was 65 before the year began. A
 * part that meets an exception for another reason (turned 65 during the year) is entered.
 *
 * Part III, failure to stay an eligible individual during the testing period. Line 18: contributions made for last year
 * under the last-month rule, less the amount refigured with last year's Line 3 Limitation Chart and Worksheet for the
 * months actually eligible (Pub. 969 Examples 1 and 2); line 19 a qualified HSA funding distribution whose testing period
 * was failed; 20 = 18 + 19 (Schedule 1 line 8f); 21 = 10% of line 20 (Schedule 2 line 17d; 2026 line 13d). Nothing is
 * included when the failure is because of death or disability.
 */
import { HsaAccount, HsaDistributionRow, PersonRole, TaxYear } from './types.js';
import { HSA_LIMITS } from './adjustments.js';

const r2 = (n: number) => Math.round(n * 100) / 100;
const pos = (v: unknown) => Math.max(0, Number(v) || 0);

/** The year before each return year, for the Part III refigured limit: 2023 from the 2023 Form 8889 instructions. */
export const HSA_PRIOR_YEAR_LIMITS: Record<TaxYear, { selfOnly: number; family: number; catchUp: number }> = {
  2024: { selfOnly: 3850, family: 7750, catchUp: 1000 },
  2025: HSA_LIMITS[2024],
  2026: HSA_LIMITS[2025],
};

/** Form 1099-SA box 3 codes that meet an exception to the additional 20% tax: disability (3) and death (4, 6). */
const EXCEPTION_CODES = ['3', '4', '6'];

export interface Form8889PartsIIAndIII {
  owner: PersonRole;
  /** Lines 14a-17b (17a is 1 when checked) and 18-21. */
  lines: Record<string, number>;
  /** Schedule 1 line 8f: lines 16 and 20. */
  income: number;
  /** Schedule 2 line 17c (line 17b) and line 17d (line 21). */
  distributionAdditionalTax: number;
  testingPeriodAdditionalTax: number;
  notes: string[];
}

export interface Form8889PartsIIAndIIIInput {
  year: TaxYear;
  owner: PersonRole;
  rows: HsaDistributionRow[];
  account?: HsaAccount;
  /** The account holder was 65 or older on January 1 of the year (every distribution is after turning 65). */
  sixtyFiveBeforeYear: boolean;
  /** Age 55 or older at the end of last year, and married: for the refigured Part III line 18 limit. */
  age55LastYear: boolean;
  married: boolean;
}

/** Part III line 18: last year's Line 3 worksheet for the months eligible (plus the line 7 amount for a married person with family coverage). */
export function lastMonthRuleRefiguredLimit(year: TaxYear, account: HsaAccount, age55LastYear: boolean, married: boolean): number {
  const L = HSA_PRIOR_YEAR_LIMITS[year];
  const clamp = (n: unknown) => Math.max(0, Math.min(12, Math.floor(Number(n) || 0)));
  const family = clamp(account.lastMonthRulePriorYearFamilyMonths);
  const self = Math.min(clamp(account.lastMonthRulePriorYearSelfOnlyMonths), 12 - family);
  const catchUpOnLine3 = age55LastYear && (!married || family === 0);
  const worksheet = (self * (L.selfOnly + (catchUpOnLine3 ? L.catchUp : 0)) + family * (L.family + (catchUpOnLine3 ? L.catchUp : 0))) / 12;
  const line7 = age55LastYear && married && family > 0 ? (L.catchUp * (self + family)) / 12 : 0;
  return r2(worksheet + line7);
}

export function computeForm8889PartsIIAndIII(input: Form8889PartsIIAndIIIInput): Form8889PartsIIAndIII | null {
  const { rows, account } = input;
  const failedLastMonthRule = !!account?.lastMonthRuleTestingPeriodFailed;
  const failedFunding = pos(account?.fundingDistributionTestingPeriodFailed) > 0;
  if (rows.length === 0 && !failedLastMonthRule && !failedFunding) return null;
  const notes: string[] = [];
  const L: Record<string, number> = {};
  // Part II.
  L['14a'] = r2(rows.reduce((t, r) => t + pos(r.distributions), 0));
  L['14b'] = r2(rows.reduce((t, r) => t + pos(r.rolledOverOrExcessWithdrawn), 0));
  L['14c'] = r2(Math.max(0, L['14a'] - L['14b']));
  L['15'] = r2(rows.reduce((t, r) => t + pos(r.qualifiedMedicalExpenses), 0));
  L['16'] = r2(Math.max(0, L['14c'] - L['15']));
  let meetsException = false;
  const subject = rows.reduce((t, r) => {
    const taxable = Math.max(0, pos(r.distributions) - pos(r.rolledOverOrExcessWithdrawn) - pos(r.qualifiedMedicalExpenses));
    if (taxable <= 0) return t;
    if (input.sixtyFiveBeforeYear || EXCEPTION_CODES.includes(String(r.distributionCode || ''))) { meetsException = true; return t; }
    const excepted = Math.min(taxable, pos(r.amountMeetingException));
    if (excepted > 0) meetsException = true;
    return t + taxable - excepted;
  }, 0);
  L['17a'] = meetsException && L['16'] > 0 ? 1 : 0;
  L['17b'] = r2(Math.min(L['16'], subject) * 0.20);
  if (rows.some(r => String(r.distributionCode || '') === '5')) {
    notes.push('Form 8889: a prohibited transaction (Form 1099-SA code 5) is a distribution of the whole account; it is not used for qualified medical expenses.');
  }
  // Part III.
  if (failedLastMonthRule && account) {
    const contributed = pos(account.lastMonthRulePriorYearContributions);
    const refigured = lastMonthRuleRefiguredLimit(input.year, account, input.age55LastYear, input.married);
    L['18'] = r2(Math.max(0, contributed - refigured));
  } else {
    L['18'] = 0;
  }
  L['19'] = r2(pos(account?.fundingDistributionTestingPeriodFailed));
  L['20'] = r2(L['18'] + L['19']);
  L['21'] = r2(L['20'] * 0.10);
  return {
    owner: input.owner,
    lines: L,
    income: r2(L['16'] + L['20']),
    distributionAdditionalTax: L['17b'],
    testingPeriodAdditionalTax: L['21'],
    notes,
  };
}
