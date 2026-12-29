/**
 * Earned income of people who file Schedule SE: self-employed people, ministers and church employees (WP-F8).
 *
 * Sources, read 2026-12-28: Form 1040 instructions for 2024, 2025 and 2026 (draft), line 27a Step 5 ("Church employees",
 * "Clergy") and EIC Worksheet B Parts 1 and 2; Pub. 596 for 2024 and 2026, chapters 1 and 4; Schedule 8812
 * instructions, Earned Income Chart and Earned Income Worksheet (line 18a); Form 2441 instructions, lines 4 and 5.
 *
 * - Pay reported both on Form 1040 line 1z and on Schedule SE line 2 (ministers) or line 5a (church employees) is taken
 *   off the wages, because Schedule SE brings it back: Worksheet B line 1 = Schedule SE lines 3 + 4b + 5a - 13.
 * - A minister's housing allowance is earned income for the earned income credit (it is on Schedule SE line 2), but not
 *   for the additional child tax credit. With Form 4361 approved it is not on Schedule SE, and is not earned income.
 * - "Don't include ... any amount exempt from self-employment tax" (Worksheet B line 2): notary fees, Forms 4361 and 4029.
 */
import type { SelfEmploymentTaxFacts } from './types.js';
import type { ScheduleSEPersonResult } from './schedule-se.js';

const r2 = (n: number) => Math.round(n * 100) / 100;
const positive = (v: unknown) => Math.max(0, Number(v) || 0);

export interface EarnedIncomeFromSelfEmploymentInput {
  scheduleSE?: ScheduleSEPersonResult;
  facts: SelfEmploymentTaxFacts;
  /** Net profit or loss of farms and other businesses, without the ones exempt from self-employment tax. */
  farmProfit: number;
  nonfarmProfit: number;
  /** The person's W-2 box 1 wages. */
  wages: number;
  personName: string;
}

export interface EarnedIncomeFromSelfEmployment {
  /** What is added to Form 1040 line 1z for the earned income credit and Form 2441 (it can be below zero). */
  addedToWages: number;
  /** The same for the Schedule 8812 Earned Income Worksheet (lines 2b to 2e less line 5). */
  addedToWagesOnSchedule8812Worksheet: number;
  /** Housing and meals of a minister counted in `addedToWages`, which Schedule 8812 line 18a subtracts. */
  ministerHousingAndMeals: number;
  usesOptionalMethod: boolean;
  isMinisterOrChurchEmployee: boolean;
  /** Form 1040 line 27b: a minister whose Schedule SE line 2 holds pay that is also on line 1z. */
  isMinisterWithPayOnLine1z: boolean;
  notes: string[];
}

export function earnedIncomeFromSelfEmployment(inp: EarnedIncomeFromSelfEmploymentInput): EarnedIncomeFromSelfEmployment {
  const { facts } = inp;
  const notes: string[] = [];
  if (facts.form4029Approved || !inp.scheduleSE) {
    return { addedToWages: 0, addedToWagesOnSchedule8812Worksheet: 0, ministerHousingAndMeals: 0, usesOptionalMethod: false, isMinisterOrChurchEmployee: false, isMinisterWithPayOnLine1z: false, notes };
  }
  const L = inp.scheduleSE.lines;
  const filesScheduleSE = L['13'] !== undefined;
  const optionalFarm = positive(L['15']);
  const usesOptionalMethod = optionalFarm > 0 || positive(L['17']) > 0;
  const halfOfTax = L['13'] || 0;
  // Schedule 8812 worksheet: the profits themselves (line 2e: the smaller of a farm profit and Schedule SE line 15).
  const farmOnWorksheet = optionalFarm > 0 && inp.farmProfit > 0 ? Math.min(inp.farmProfit, optionalFarm) : inp.farmProfit;
  const addedToWagesOnSchedule8812Worksheet = r2(inp.nonfarmProfit + farmOnWorksheet - halfOfTax);
  if (!filesScheduleSE) {
    return { addedToWages: r2(inp.farmProfit + inp.nonfarmProfit), addedToWagesOnSchedule8812Worksheet, ministerHousingAndMeals: 0, usesOptionalMethod: false, isMinisterOrChurchEmployee: false, isMinisterWithPayOnLine1z: false, notes };
  }
  const ministerialPay = facts.form4361Approved ? 0 : positive(facts.ministerialEarnings);
  let ministerialPayInWages = 0;
  if (ministerialPay > 0) {
    if (facts.ministerialPayInWages === undefined || String(facts.ministerialPayInWages) === '') {
      ministerialPayInWages = Math.min(ministerialPay, positive(inp.wages));
      if (ministerialPayInWages > 0) notes.push(`Earned income of a minister: ${inp.personName}'s pay on Schedule SE line 2 is taken to include their W-2 wages (${Math.round(ministerialPayInWages).toLocaleString('en-US')}), so those are counted once. Enter how much of that pay is in W-2 box 1, under self-employment tax, if this is wrong.`);
    } else ministerialPayInWages = Math.min(positive(facts.ministerialPayInWages), positive(inp.wages));
  }
  const churchEmployeeIncome = positive(L['5a']);
  return {
    addedToWages: r2((L['3'] || 0) + positive(L['4b']) + churchEmployeeIncome - halfOfTax - ministerialPayInWages - Math.min(churchEmployeeIncome, positive(inp.wages))),
    addedToWagesOnSchedule8812Worksheet,
    ministerHousingAndMeals: ministerialPay > 0 ? Math.min(ministerialPay, positive(facts.ministerialHousingAndMealsNotTaxed)) : 0,
    usesOptionalMethod,
    isMinisterOrChurchEmployee: ministerialPay > 0 || churchEmployeeIncome > 0,
    isMinisterWithPayOnLine1z: ministerialPayInWages > 0,
    notes,
  };
}
