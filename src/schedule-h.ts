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
 * Read 2026-12-29 in the instructions for 2024, 2025 and 2026:
 * - Cash wages leave out "the value of food, lodging, clothing, transit passes, or other noncash items"; taxable noncash wages
 *   go in box 1 of the Form W-2 only.
 * - Transportation (commuting) benefits: cash that pays the employee back for parking, and for commuter vehicles and transit
 *   passes together, is not cash wages up to $315 / $325 / $340 a month for each of the two.
 * - State Disability Payments: the payments go on lines 1, 3 and 5, and line 8 is less "the amount of these taxes withheld by
 *   the state". They are not cash wages the employer paid, so they don't count for lines A, 9 or 15.
 * - Line 17: a line for each state, and for each period with a different rate. Columns (a), (b) and (h) always; (c) and (d)
 *   too with a rate of 5.4% or more; all of them with a lower rate, so without a rate there is no additional credit in
 *   column (g). Worksheet 2 takes each credit reduction state's own FUTA wages.
 *
 * Part IV (filing Schedule H without Form 1040) and fiscal years do not apply here: the app prepares calendar-year returns.
 */
import { dollarsAndCents } from './amount-text.js';
import { amountNotBelowZero, isAmountEntered, roundToWholeCents } from './entered-amounts.js';
import type { TaxYear, HouseholdEmployee, HouseholdUnemploymentContributionRow, ScheduleHFacts } from './types.js';

/** A yes/no answer saved as a boolean or as the select's 'true' / 'false'; undefined when not answered. */
const answer = (v: unknown): boolean | undefined => v === true || v === 'true' ? true : v === false || v === 'false' ? false : undefined;

export const SCHEDULE_H_AMOUNTS: Record<TaxYear, { cashWageTest: number; monthlyCommutingLimit: number; socialSecurityWageBase: number; creditReductionRates: Record<string, number> }> = {
  2024: { cashWageTest: 2700, monthlyCommutingLimit: 315, socialSecurityWageBase: 168600, creditReductionRates: { CA: 0.009, NY: 0.009, VI: 0.042 } },
  2025: { cashWageTest: 2800, monthlyCommutingLimit: 325, socialSecurityWageBase: 176100, creditReductionRates: { CA: 0.012, VI: 0.045 } },
  2026: { cashWageTest: 3000, monthlyCommutingLimit: 340, socialSecurityWageBase: 184500, creditReductionRates: { CA: 0.015 } },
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
  /** Line 17, one for each state or rate period (columns b and d to h), when Section B is figured. */
  lineSeventeenRows?: { state: string; lineSeventeenColumns: Record<string, number> }[];
  /** Line 8: the taxes withheld by a state disability plan, subtracted there. */
  disabilityTaxesSubtracted?: number;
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

/** Line 17 columns (e) to (h). Without a rate there is no column (g); with neither a rate nor contributions the full 5.4% is
 * assumed, so that a return without the state's figures is not charged the whole 6%. A filer who answered that not all
 * contributions were paid on time gets neither assumption: what was paid by the due date is 0 until it is entered. */
function figureLineSeventeenRow(stateContributionRow: HouseholdUnemploymentContributionRow, wagesWhenLeftEmpty: number, allContributionsPaidOnTime: boolean): { state: string; lineSeventeenColumns: Record<string, number>; isAssumedFullCredit: boolean; hasNoRate: boolean; isContributionAssumedPaid: boolean; isContributionCountedAsZero: boolean } {
  const isRateEntered = isAmountEntered(stateContributionRow.stateExperienceRate);
  const isContributionEntered = isAmountEntered(stateContributionRow.contributionsPaidByDueDate);
  const isAssumedFullCredit = !isRateEntered && !isContributionEntered && allContributionsPaidOnTime;
  const lineSeventeenColumns: Record<string, number> = {};
  lineSeventeenColumns.b = isAmountEntered(stateContributionRow.stateTaxableWages) ? amountNotBelowZero(stateContributionRow.stateTaxableWages) : wagesWhenLeftEmpty;
  if (isRateEntered) lineSeventeenColumns.d = amountNotBelowZero(stateContributionRow.stateExperienceRate);
  lineSeventeenColumns.e = roundToWholeCents(lineSeventeenColumns.b * 0.054);
  if (isRateEntered) lineSeventeenColumns.f = roundToWholeCents(lineSeventeenColumns.b * lineSeventeenColumns.d);
  if (isRateEntered || isAssumedFullCredit) lineSeventeenColumns.g = roundToWholeCents(Math.max(0, lineSeventeenColumns.e - (lineSeventeenColumns.f || 0)));
  lineSeventeenColumns.h = isContributionEntered ? amountNotBelowZero(stateContributionRow.contributionsPaidByDueDate) : (isRateEntered && allContributionsPaidOnTime ? roundToWholeCents(Math.min(lineSeventeenColumns.e, lineSeventeenColumns.f)) : 0);
  return { state: String(stateContributionRow.state || '').toUpperCase().trim(), lineSeventeenColumns, isAssumedFullCredit, hasNoRate: !isRateEntered && isContributionEntered, isContributionAssumedPaid: isRateEntered && !isContributionEntered && lineSeventeenColumns.h > 0,
    isContributionCountedAsZero: !isContributionEntered && !allContributionsPaidOnTime && lineSeventeenColumns.f !== 0 };
}

export function computeScheduleH(year: TaxYear, rows: HouseholdEmployee[], facts: ScheduleHFacts, stateContributionRows: HouseholdUnemploymentContributionRow[] = []): ScheduleHResult {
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
  const commutingCostsOverLimit = (amountPaidBack: unknown, monthsPaidBack: unknown) => Math.max(0, amountNotBelowZero(amountPaidBack) - A.monthlyCommutingLimit * Math.min(12, amountNotBelowZero(monthsPaidBack)));
  const cash = (e: HouseholdEmployee) => roundToWholeCents(amountNotBelowZero(e.cashWages) + commutingCostsOverLimit(e.parkingCostsPaidBack, e.monthsOfParkingCostsPaidBack)
    + commutingCostsOverLimit(e.transitCostsPaidBack, e.monthsOfTransitCostsPaidBack));
  const wagesWithDisabilityPayments = (e: HouseholdEmployee) => roundToWholeCents(cash(e) + amountNotBelowZero(e.stateDisabilityPlanPayments));
  const meetsTest = rows.filter(e => countedForSocialSecurity(e) && cash(e) >= A.cashWageTest);
  const lineA = meetsTest.length > 0;
  const withheld = roundToWholeCents(rows.reduce((t, e) => t + amountNotBelowZero(e.federalIncomeTaxWithheld), 0));
  const lineB = withheld > 0;
  // Line C / 9: the answer when given; otherwise yes when the year's FUTA-counted cash wages reach $1,000 (a quarter of
  // $1,000 needs at least that much in the year), with a note.
  const futaCashTotal = roundToWholeCents(rows.filter(countedForFuta).reduce((t, e) => t + cash(e), 0));
  let quarterTest: boolean;
  const quarterAnswer = answer(facts.paidThousandInAnyQuarter);
  if (quarterAnswer !== undefined) quarterTest = quarterAnswer;
  else {
    quarterTest = futaCashTotal >= 1000;
    if (quarterTest) notes.push(`Schedule H line ${lineA || lineB ? '9' : 'C'}: not answered; taken as "Yes" because the year's cash wages to household employees (${futaCashTotal.toLocaleString('en-US', { style: 'currency', currency: 'USD' })}) are $1,000 or more. Answer whether $1,000 was paid in any one calendar quarter of this year or last.`);
  }
  rows.forEach(householdEmployeeEntry => {
    const employeeDisplayName = householdEmployeeEntry.name || 'an employee';
    const countedCommutingCosts = roundToWholeCents(cash(householdEmployeeEntry) - amountNotBelowZero(householdEmployeeEntry.cashWages));
    if (countedCommutingCosts > 0) notes.push(`Schedule H: ${dollarsAndCents(countedCommutingCosts)} of the parking or transit costs paid back to ${employeeDisplayName} is over $${A.monthlyCommutingLimit} a month and counts as cash wages.`);
    if (amountNotBelowZero(householdEmployeeEntry.taxableNoncashWages) > 0) notes.push(`Schedule H: the ${dollarsAndCents(amountNotBelowZero(householdEmployeeEntry.taxableNoncashWages))} of noncash wages of ${employeeDisplayName} is not subject to these taxes. It goes in box 1 of the Form W-2 with the cash wages, not in boxes 3 and 5.`);
    if (amountNotBelowZero(householdEmployeeEntry.stateDisabilityPlanPayments) > 0 && !meetsTest.includes(householdEmployeeEntry)) notes.push(`Schedule H: the state disability payments of ${employeeDisplayName} are not counted, because the employee's cash wages are under the line A amount or are exempt.`);
  });
  const result: ScheduleHResult = { lineA, lineB, quarterTest, required: lineA || lineB || quarterTest, lines: L, total: 0, notes };
  if (!result.required) {
    notes.push('Schedule H: no employee was paid the cash wage test amount, no tax was withheld and no quarter reached $1,000, so no household employment taxes are owed.');
    return result;
  }

  // Part I (lines 1-8) unless line C sends the filer straight to Part II.
  if (lineA || lineB) {
    L[1] = roundToWholeCents(meetsTest.reduce((t, e) => t + Math.min(wagesWithDisabilityPayments(e), A.socialSecurityWageBase), 0));
    L[2] = roundToWholeCents(L[1] * 0.124);
    L[3] = roundToWholeCents(meetsTest.reduce((t, e) => t + wagesWithDisabilityPayments(e), 0));
    L[4] = roundToWholeCents(L[3] * 0.029);
    L[5] = roundToWholeCents(meetsTest.reduce((t, e) => t + Math.max(0, wagesWithDisabilityPayments(e) - ADDITIONAL_MEDICARE_THRESHOLD), 0));
    L[6] = roundToWholeCents(L[5] * 0.009);
    L[7] = withheld;
    const disabilityTaxesSubtracted = roundToWholeCents(meetsTest.reduce((taxesSoFar, e) => taxesSoFar + (amountNotBelowZero(e.stateDisabilityPlanPayments) > 0 ? amountNotBelowZero(e.taxesWithheldByStateDisabilityPlan) : 0), 0));
    L[8] = roundToWholeCents(Math.max(0, L[2] + L[4] + L[6] + L[7] - disabilityTaxesSubtracted));
    if (disabilityTaxesSubtracted > 0) {
      result.disabilityTaxesSubtracted = disabilityTaxesSubtracted;
      notes.push(`Schedule H line 8: ${dollarsAndCents(disabilityTaxesSubtracted)} of taxes withheld by the state disability plan is subtracted; write "disability" and the amount on the dotted line.`);
    }
  }
  // Part II.
  let futaTax = 0;
  if (quarterTest) {
    const futaWages = roundToWholeCents(rows.filter(countedForFuta).reduce((t, e) => t + Math.min(cash(e), FUTA_WAGE_BASE), 0));
    // Line 17 rows: the ones entered, or the one state in the answers.
    const enteredContributionRows = stateContributionRows.filter(stateContributionRow => isAmountEntered(stateContributionRow.state) || isAmountEntered(stateContributionRow.stateTaxableWages) || isAmountEntered(stateContributionRow.contributionsPaidByDueDate));
    const usedContributionRows: HouseholdUnemploymentContributionRow[] = enteredContributionRows.length > 0 ? enteredContributionRows
      : [{ id: 0, state: facts.unemploymentState, stateTaxableWages: facts.stateTaxableWages, stateExperienceRate: facts.stateExperienceRate, contributionsPaidByDueDate: facts.stateContributionsPaid }];
    if (enteredContributionRows.length > 0 && [facts.unemploymentState, facts.stateTaxableWages, facts.stateExperienceRate, facts.stateContributionsPaid].some(isAmountEntered)) {
      notes.push('Schedule H line 17: the states entered one by one are used, not the single state in the answers.');
    }
    const statesOfContributions = Array.from(new Set(usedContributionRows.map(stateContributionRow => String(stateContributionRow.state || '').toUpperCase().trim())));
    const creditReductionStates = statesOfContributions.filter(contributionStateCode => (A.creditReductionRates[contributionStateCode] || 0) > 0);
    const onlyOneState = answer(facts.contributionsToMoreThanOneState) !== true && statesOfContributions.length === 1 && creditReductionStates.length === 0;
    const paidOnTime = answer(facts.allContributionsPaidByDueDate) !== false;
    const allWagesStateTaxable = answer(facts.allFutaWagesTaxableForState) !== false;
    if (onlyOneState && paidOnTime && allWagesStateTaxable) {
      result.futaSection = 'A';
      L[14] = roundToWholeCents(usedContributionRows.reduce((contributionsSoFar, stateContributionRow) => contributionsSoFar + amountNotBelowZero(stateContributionRow.contributionsPaidByDueDate), 0));
      L[15] = futaWages;
      L[16] = roundToWholeCents(L[15] * 0.006);
      futaTax = L[16];
    } else {
      result.futaSection = 'B';
      const lineSeventeenRows = usedContributionRows.map(stateContributionRow => figureLineSeventeenRow(stateContributionRow, usedContributionRows.length === 1 ? futaWages : 0, paidOnTime));
      result.lineSeventeenRows = lineSeventeenRows.map(({ state, lineSeventeenColumns }) => ({ state, lineSeventeenColumns }));
      ['b', 'e', 'f', 'g', 'h'].forEach(columnLetter => { L[`17${columnLetter}`] = roundToWholeCents(lineSeventeenRows.reduce((columnTotalSoFar, figuredContributionRow) => columnTotalSoFar + (figuredContributionRow.lineSeventeenColumns[columnLetter] || 0), 0)); });
      lineSeventeenRows.forEach(({ state, lineSeventeenColumns, isContributionAssumedPaid, isContributionCountedAsZero, isAssumedFullCredit, hasNoRate }) => {
        const lineSeventeenOfState = `Schedule H line 17${state ? `, ${state}` : ''}:`;
        if (isContributionAssumedPaid) notes.push(`${lineSeventeenOfState} the contributions paid are not entered; they are taken as paid on time at the state's rate (${dollarsAndCents(lineSeventeenColumns.h)}). Enter what you paid.`);
        if (isContributionCountedAsZero) notes.push(`${lineSeventeenOfState} you answered that not all contributions were paid on time, and what was paid by the due date is not entered, so it is counted as 0. Enter that amount${lineSeventeenColumns.d === undefined ? ', and the state experience rate if your state gave you one' : ''}.`);
        if (isAssumedFullCredit) notes.push(`${lineSeventeenOfState} neither the state experience rate nor the contributions paid are entered; the credit is figured as if they give the full 5.4%. Enter them: without them the form gives no credit.`);
        if (hasNoRate) notes.push(`${lineSeventeenOfState} with no state experience rate the credit is only the contributions paid. If your state gave you a rate, enter it (0 for a 0% rate).`);
      });
      L[18] = roundToWholeCents(L['17g'] + L['17h']);
      L[19] = L[18];
      L[20] = futaWages;
      L[21] = roundToWholeCents(L[20] * 0.06);
      L[22] = roundToWholeCents(L[20] * 0.054);
      let line23 = Math.min(L[19], L[22]);
      const lateContributions = amountNotBelowZero(facts.contributionsPaidAfterDueDate);
      if (!paidOnTime && lateContributions > 0) {
        // Worksheet 1. Credit for Late Contributions. (Line 19 holds only the contributions paid by the due date.)
        const W: Record<string, number> = {};
        W[1] = L[22]; W[2] = L[19];
        W[3] = roundToWholeCents(Math.max(0, W[1] - W[2]));
        W[4] = lateContributions;
        W[5] = Math.min(W[3], W[4]);
        W[6] = roundToWholeCents(W[5] * 0.90);
        W[7] = roundToWholeCents(W[2] + W[6]);
        W[8] = Math.min(W[1], W[7]);
        result.worksheet1 = W;
        line23 = W[8];
      }
      if (creditReductionStates.length > 0) {
        // Worksheet 2. Household Employers in a Credit Reduction State. Each state's FUTA wages: as entered; all of them with
        // one state; otherwise in proportion to the wages the states taxed.
        const W: Record<string, number> = {};
        W[1] = line23;
        W[2] = L[20];
        let isFutaShareEstimated = false;
        W[3] = roundToWholeCents(creditReductionStates.reduce((reductionSoFar, contributionStateCode) => {
          const rowsOfState = usedContributionRows.filter(stateContributionRow => String(stateContributionRow.state || '').toUpperCase().trim() === contributionStateCode);
          const isShareEntered = rowsOfState.some(stateContributionRow => isAmountEntered(stateContributionRow.futaWagesInState));
          const taxedWagesOfState = lineSeventeenRows.filter(figuredContributionRow => figuredContributionRow.state === contributionStateCode).reduce((wagesSoFar, figuredContributionRow) => wagesSoFar + figuredContributionRow.lineSeventeenColumns.b, 0);
          if (!isShareEntered && statesOfContributions.length > 1) isFutaShareEstimated = true;
          const futaWagesOfState = isShareEntered ? rowsOfState.reduce((wagesSoFar, stateContributionRow) => wagesSoFar + amountNotBelowZero(stateContributionRow.futaWagesInState), 0)
            : (statesOfContributions.length === 1 ? L[20] : (L['17b'] > 0 ? L[20] * taxedWagesOfState / L['17b'] : 0));
          W[`futaWages${contributionStateCode}`] = roundToWholeCents(Math.min(L[20], futaWagesOfState));
          W[`creditReductionRate${contributionStateCode}`] = A.creditReductionRates[contributionStateCode];
          return reductionSoFar + roundToWholeCents(Math.min(L[20], futaWagesOfState) * A.creditReductionRates[contributionStateCode]);
        }, 0));
        if (isFutaShareEstimated) notes.push('Schedule H Worksheet 2: the FUTA wages of the credit reduction state are not entered; its share of the wages the states taxed is used.');
        W[4] = W[3];
        W[5] = roundToWholeCents(Math.max(0, W[1] - W[4]));
        result.worksheet2 = W;
        line23 = W[5];
        notes.push(`Schedule H Worksheet 2: ${creditReductionStates.map(contributionStateCode => `${contributionStateCode} (${A.creditReductionRates[contributionStateCode]})`).join(', ')}: credit reduction state for ${year}; the credit is reduced by ${dollarsAndCents(W[4])}.`);
      }
      L[23] = roundToWholeCents(line23);
      L[24] = roundToWholeCents(L[21] - L[23]);
      futaTax = L[24];
    }
  }
  // Part III.
  L[25] = lineA || lineB ? L[8] : 0;
  L[26] = roundToWholeCents(futaTax + L[25]);
  result.total = L[26];
  return result;
}
