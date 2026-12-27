/**
 * Schedule H (Form 1040), Household Employment Taxes (WP-F8): lines A-C, Part I (social security, Medicare, Additional
 * Medicare Tax withholding and federal income tax withheld), Part II (FUTA tax, Section A or Section B with Worksheet 1
 * for late state contributions and Worksheet 2 for a credit reduction state) and Part III (line 26 to Schedule 2 line 9).
 *
 * Sources, read 2026-12-24: Schedule H and its instructions for 2024 (irs-prior/f1040sh--2024, i1040sh--2024) and 2025
 * (irs-prior/f1040sh--2025, i1040sh--2025), and the final 2026 Schedule H (created 5/8/26) and 2026 instructions
 * (irs-pdf/f1040sh, i1040sh); Pub. 926 for 2024, 2025 and 2026 (the Mary Brown example).
 *
 * The cash wage test (line A): $2,700 (2024), $2,800 (2025), $3,000 (2026) paid to any one employee, not counting the
 * employer's spouse, child under 21, parent (unless the parent exception applies) or an employee under 18 at any time in
 * the year (unless household work is that employee's principal occupation and the employee is not a student). Social
 * security wages stop at the wage base ($168,600 / $176,100 / $184,500); Additional Medicare Tax withholding is on wages
 * over $200,000 to one employee. FUTA (line C / line 9): $1,000 of cash wages in any calendar quarter of this year or
 * last, to all employees other than the spouse, a child under 21 and a parent; the first $7,000 of each employee's cash
 * wages. Credit reduction rates (Worksheet 2): 2024 California and New York 0.009, Virgin Islands 0.042; 2025 California
 * 0.012, Virgin Islands 0.045; 2026 California 0.015.
 *
 * Not modeled: noncash wages and the transportation benefit limits (enter cash wages subject to the taxes), state
 * disability payments treated as wages, more than one state or more than one experience rate period on line 17, and
 * fiscal year filers. Part IV (filing Schedule H without Form 1040) does not apply here.
 */
import { dollarsAndCents } from './amount-text.js';
import type { TaxYear, HouseholdEmployee, ScheduleHFacts } from './types.js';

const r2 = (n: number) => Math.round(n * 100) / 100;
const amount = (v: unknown) => Math.max(0, Number(v) || 0);
/** A yes/no answer saved as a boolean or as the select's 'true' / 'false'; undefined when not answered. */
const answer = (v: unknown): boolean | undefined => v === true || v === 'true' ? true : v === false || v === 'false' ? false : undefined;

export const SCHEDULE_H_AMOUNTS: Record<TaxYear, { cashWageTest: number; socialSecurityWageBase: number; creditReductionRates: Record<string, number> }> = {
  2024: { cashWageTest: 2700, socialSecurityWageBase: 168600, creditReductionRates: { CA: 0.009, NY: 0.009, VI: 0.042 } },
  2025: { cashWageTest: 2800, socialSecurityWageBase: 176100, creditReductionRates: { CA: 0.012, VI: 0.045 } },
  2026: { cashWageTest: 3000, socialSecurityWageBase: 184500, creditReductionRates: { CA: 0.015 } },
};
const FUTA_WAGE_BASE = 7000;
const ADDITIONAL_MEDICARE_THRESHOLD = 200000;

export interface ScheduleHResult {
  /** Line A: some employee was paid cash wages of at least the year's test amount. */
  lineA: boolean;
  /** Line B: federal income tax was withheld. */
  lineB: boolean;
  /** Line C / line 9: $1,000 in any calendar quarter of this year or last. */
  quarterTest: boolean;
  /** Whether Schedule H is needed at all. */
  required: boolean;
  /** Lines 1-26 that apply. */
  lines: Record<string, number>;
  /** 'A' or 'B' when Part II is figured. */
  futaSection?: 'A' | 'B';
  /** Worksheets 1 and 2 when used. */
  worksheet1?: Record<string, number>;
  worksheet2?: Record<string, number>;
  /** Line 26, to Schedule 2 line 9. */
  total: number;
  notes: string[];
}

export function hasScheduleHFacts(rows: HouseholdEmployee[] | undefined): boolean {
  return !!rows && rows.length > 0;
}

export function computeScheduleH(year: TaxYear, rows: HouseholdEmployee[], facts: ScheduleHFacts): ScheduleHResult {
  const A = SCHEDULE_H_AMOUNTS[year];
  const notes: string[] = [];
  const L: Record<string, number> = {};
  // Line A: the wages counted for each employee (family members and young employees left out).
  const countedForSocialSecurity = (e: HouseholdEmployee) => {
    const rel = e.relationship || 'unrelated';
    if (rel === 'spouse' || rel === 'child_under_21') return false;
    if (rel === 'parent') return !!e.parentExceptionApplies;
    if (rel === 'under_18') return !!e.householdWorkIsPrincipalOccupation;
    return true;
  };
  const countedForFuta = (e: HouseholdEmployee) => !['spouse', 'child_under_21', 'parent'].includes(e.relationship || 'unrelated');
  const cash = (e: HouseholdEmployee) => r2(amount(e.cashWages));
  const meetsTest = rows.filter(e => countedForSocialSecurity(e) && cash(e) >= A.cashWageTest);
  const lineA = meetsTest.length > 0;
  const withheld = r2(rows.reduce((t, e) => t + amount(e.federalIncomeTaxWithheld), 0));
  const lineB = withheld > 0;
  // Line C / 9: the answer when given; otherwise yes when the year's FUTA-counted cash wages reach $1,000 (a quarter of
  // $1,000 needs at least that much in the year), with a note.
  const futaCashTotal = r2(rows.filter(countedForFuta).reduce((t, e) => t + cash(e), 0));
  let quarterTest: boolean;
  const quarterAnswer = answer(facts.paidThousandInAnyQuarter);
  if (quarterAnswer !== undefined) quarterTest = quarterAnswer;
  else {
    quarterTest = futaCashTotal >= 1000;
    if (quarterTest) notes.push(`Schedule H line ${lineA || lineB ? '9' : 'C'}: not answered; taken as "Yes" because the year's cash wages to household employees (${futaCashTotal.toLocaleString('en-US', { style: 'currency', currency: 'USD' })}) are $1,000 or more. Answer whether $1,000 was paid in any one calendar quarter of this year or last.`);
  }
  const result: ScheduleHResult = { lineA, lineB, quarterTest, required: lineA || lineB || quarterTest, lines: L, total: 0, notes };
  if (!result.required) {
    notes.push('Schedule H: no employee was paid the cash wage test amount, no tax was withheld and no quarter reached $1,000, so no household employment taxes are owed.');
    return result;
  }

  // Part I (lines 1-8) unless line C sends the filer straight to Part II.
  if (lineA || lineB) {
    L[1] = r2(meetsTest.reduce((t, e) => t + Math.min(cash(e), A.socialSecurityWageBase), 0));
    L[2] = r2(L[1] * 0.124);
    L[3] = r2(meetsTest.reduce((t, e) => t + cash(e), 0));
    L[4] = r2(L[3] * 0.029);
    L[5] = r2(meetsTest.reduce((t, e) => t + Math.max(0, cash(e) - ADDITIONAL_MEDICARE_THRESHOLD), 0));
    L[6] = r2(L[5] * 0.009);
    L[7] = withheld;
    L[8] = r2(L[2] + L[4] + L[6] + L[7]);
  }
  // Part II.
  let futaTax = 0;
  if (quarterTest) {
    const futaWages = r2(rows.filter(countedForFuta).reduce((t, e) => t + Math.min(cash(e), FUTA_WAGE_BASE), 0));
    const state = String(facts.unemploymentState || '').toUpperCase();
    const reductionRate = A.creditReductionRates[state] || 0;
    const onlyOneState = answer(facts.contributionsToMoreThanOneState) !== true && reductionRate === 0;
    const paidOnTime = answer(facts.allContributionsPaidByDueDate) !== false;
    const allWagesStateTaxable = answer(facts.allFutaWagesTaxableForState) !== false;
    if (onlyOneState && paidOnTime && allWagesStateTaxable) {
      result.futaSection = 'A';
      L[14] = r2(amount(facts.stateContributionsPaid));
      L[15] = futaWages;
      L[16] = r2(L[15] * 0.006);
      futaTax = L[16];
    } else {
      result.futaSection = 'B';
      // Line 17 (one state, one rate period): column (b) state taxable wages, (d) experience rate, (e) b x 5.4%, (f) b x d,
      // (g) e - f not below 0, (h) contributions paid by the due date. Without the state figures the credit is taken as
      // the full 5.4%, with a note.
      const stateWages = facts.stateTaxableWages !== undefined && String(facts.stateTaxableWages) !== '' ? amount(facts.stateTaxableWages) : futaWages;
      const hasRate = facts.stateExperienceRate !== undefined && String(facts.stateExperienceRate) !== '';
      const rate = amount(facts.stateExperienceRate);
      const colE = r2(stateWages * 0.054);
      const colF = r2(stateWages * rate);
      const colG = r2(Math.max(0, colE - colF));
      const contributionsGiven = facts.stateContributionsPaid !== undefined && String(facts.stateContributionsPaid) !== '';
      const colH = contributionsGiven ? amount(facts.stateContributionsPaid) : r2(Math.max(0, colE - colG));
      L['17b'] = stateWages; L['17e'] = colE; L['17f'] = colF; L['17g'] = colG; L['17h'] = colH;
      if (!hasRate || !contributionsGiven) notes.push('Schedule H line 17: the state experience rate or the contributions paid are not entered; the credit is figured as if they give the full 5.4%.');
      L[18] = r2(colG + colH);
      L[19] = L[18];
      L[20] = futaWages;
      L[21] = r2(L[20] * 0.06);
      L[22] = r2(L[20] * 0.054);
      let line23 = Math.min(L[19], L[22]);
      const lateContributions = amount(facts.contributionsPaidAfterDueDate);
      if (!paidOnTime && lateContributions > 0) {
        // Worksheet 1. Credit for Late Contributions. (Line 19 holds only the contributions paid by the due date.)
        const W: Record<string, number> = {};
        W[1] = L[22]; W[2] = L[19];
        W[3] = r2(Math.max(0, W[1] - W[2]));
        W[4] = lateContributions;
        W[5] = Math.min(W[3], W[4]);
        W[6] = r2(W[5] * 0.90);
        W[7] = r2(W[2] + W[6]);
        W[8] = Math.min(W[1], W[7]);
        result.worksheet1 = W;
        line23 = W[8];
      }
      if (reductionRate > 0) {
        // Worksheet 2. Household Employers in a Credit Reduction State.
        const W: Record<string, number> = {};
        W[1] = line23;
        W[2] = L[20];
        W[3] = r2(L[20] * reductionRate);
        W[4] = W[3];
        W[5] = r2(Math.max(0, W[1] - W[4]));
        result.worksheet2 = W;
        line23 = W[5];
        notes.push(`Schedule H Worksheet 2: ${state} is a credit reduction state for ${year} (${reductionRate}); the credit is reduced by ${dollarsAndCents(W[4])}.`);
      }
      L[23] = r2(line23);
      L[24] = r2(L[21] - L[23]);
      futaTax = L[24];
    }
  }
  // Part III.
  L[25] = lineA || lineB ? L[8] : 0;
  L[26] = r2(futaTax + L[25]);
  result.total = L[26];
  return result;
}
