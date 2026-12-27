/**
 * Form 8829, Expenses for Business Use of Your Home (WP-F8): the regular method for one Schedule C business, Parts I,
 * II (the gross income limit in three tiers), III (depreciation of the home) and IV (carryover to next year).
 *
 * Sources, read 2026-12-23: Form 8829 (2026) and its instructions (2024, 2025, 2026 and the 2026 draft; the lines are
 * the same each year): line 8 (Schedule C line 29 when all the business's gross income comes from the home), columns
 * (a) direct and (b) indirect, lines 10-11 only when itemizing (with the standard deduction the mortgage interest and
 * real estate taxes go on lines 16 and 17), lines 25 and 31 carryovers, line 36 to Schedule C line 30, lines 37-42 and
 * the line 41 table (39-year mid-month percent by the month first used in the year; 2.564% for a home first used in an
 * earlier year after May 12, 1993). Pub. 587 (2024, 2025) gives the worked example used as a case.
 */
import { dollarsAndCents } from './amount-text.js';
import { TaxYear, Form8829Facts } from './types.js';

const r2 = (n: number) => Math.round(n * 100) / 100;
const amount = (v: unknown) => Math.max(0, Number(v) || 0);

/** Line 41 when the home was first used for business this year, by month (the 39-year mid-month first-year percent). */
export const HOME_DEPRECIATION_FIRST_YEAR_PERCENT = [2.461, 2.247, 2.033, 1.819, 1.605, 1.391, 1.177, 0.963, 0.749, 0.535, 0.321, 0.107];
/** Line 41 for a home first used for business in an earlier year after May 12, 1993. */
export const HOME_DEPRECIATION_LATER_YEAR_PERCENT = 2.564;

export interface Form8829Result {
  lines: Record<string, number>;
  /** Business parts of mortgage interest and real estate taxes on lines 10 and 11, to leave off Schedule A. */
  scheduleAMortgageInterestRemoved: number;
  scheduleARealEstateTaxesRemoved: number;
  notes: string[];
}

/** True when the business row has the Form 8829 facts needed for the regular method. */
export function hasForm8829Facts(f: Form8829Facts | undefined): boolean {
  return !!f && amount(f.areaUsedForBusiness) > 0 && amount(f.totalAreaOfHome) > 0;
}

/**
 * Figures Form 8829. `tentativeProfit` is Schedule C line 29; `itemizes` puts mortgage interest and real estate taxes on
 * lines 10 and 11 instead of 16 and 17.
 */
export function computeForm8829(year: TaxYear, f: Form8829Facts, tentativeProfit: number, itemizes: boolean): Form8829Result {
  const notes: string[] = [];
  const L: Record<string, number> = {};
  L['1'] = amount(f.areaUsedForBusiness);
  L['2'] = amount(f.totalAreaOfHome);
  // Line 3 as a percentage; line 7 the business percentage (no daycare).
  const percent = L['2'] > 0 ? Math.min(1, L['1'] / L['2']) : 0;
  L['3'] = r2(percent * 100);
  L['7'] = L['3'];
  const share = L['7'] / 100;
  L['8'] = r2(Math.max(0, tentativeProfit));
  const a = (v: unknown) => r2(amount(v));
  // Lines 9-11: casualty losses are not entered; with the standard deduction lines 10 and 11 stay empty.
  L['10a'] = itemizes ? a(f.mortgageInterestDirect) : 0;
  L['10b'] = itemizes ? a(f.mortgageInterestIndirect) : 0;
  L['11a'] = itemizes ? a(f.realEstateTaxesDirect) : 0;
  L['11b'] = itemizes ? a(f.realEstateTaxesIndirect) : 0;
  L['12a'] = r2(L['10a'] + L['11a']);
  L['12b'] = r2(L['10b'] + L['11b']);
  L['13'] = r2(L['12b'] * share);
  L['14'] = r2(L['12a'] + L['13']);
  L['15'] = r2(Math.max(0, L['8'] - L['14']));
  L['16a'] = itemizes ? 0 : a(f.mortgageInterestDirect);
  L['16b'] = itemizes ? a(f.excessMortgageInterestIndirect) : a(f.mortgageInterestIndirect);
  L['17a'] = itemizes ? 0 : a(f.realEstateTaxesDirect);
  L['17b'] = itemizes ? 0 : a(f.realEstateTaxesIndirect);
  L['18a'] = a(f.insuranceDirect); L['18b'] = a(f.insuranceIndirect);
  L['19a'] = a(f.rentDirect); L['19b'] = a(f.rentIndirect);
  L['20a'] = a(f.repairsDirect); L['20b'] = a(f.repairsIndirect);
  L['21a'] = a(f.utilitiesDirect); L['21b'] = a(f.utilitiesIndirect);
  L['22a'] = a(f.otherExpensesDirect); L['22b'] = a(f.otherExpensesIndirect);
  L['23a'] = r2(['16a', '17a', '18a', '19a', '20a', '21a', '22a'].reduce((t, k) => t + L[k], 0));
  L['23b'] = r2(['16b', '17b', '18b', '19b', '20b', '21b', '22b'].reduce((t, k) => t + L[k], 0));
  L['24'] = r2(L['23b'] * share);
  L['25'] = a(f.operatingExpenseCarryover);
  L['26'] = r2(L['23a'] + L['24'] + L['25']);
  L['27'] = Math.min(L['15'], L['26']);
  L['28'] = r2(L['15'] - L['27']);
  // Part III: depreciation of the home.
  L['37'] = a(f.homeBasis);
  L['38'] = Math.min(L['37'], a(f.landValue));
  L['39'] = r2(L['37'] - L['38']);
  L['40'] = r2(L['39'] * share);
  const first = (f.dateFirstUsedForBusiness || '').trim();
  const firstYear = Number(first.slice(0, 4)) || 0;
  const firstMonth = Math.min(12, Math.max(1, Number(first.slice(5, 7)) || 1));
  L['41'] = L['40'] <= 0 ? 0 : firstYear === year ? HOME_DEPRECIATION_FIRST_YEAR_PERCENT[firstMonth - 1]
    : (firstYear > 0 && firstYear < 1994 ? 0 : HOME_DEPRECIATION_LATER_YEAR_PERCENT);
  if (L['40'] > 0 && firstYear > 0 && firstYear < 1994) notes.push('Form 8829 line 41: a home first used for business before 1994 takes the percentage from Pub. 946 or Pub. 534, which is not figured; no depreciation is taken.');
  if (L['40'] > 0 && firstYear > year) notes.push('Form 8829 line 41: the date first used for business is after this year; no depreciation is taken.');
  if (firstYear > year) L['41'] = 0;
  L['42'] = r2(L['40'] * L['41'] / 100);
  L['29'] = 0;
  L['30'] = L['42'];
  L['31'] = a(f.depreciationCarryover);
  L['32'] = r2(L['29'] + L['30'] + L['31']);
  L['33'] = Math.min(L['28'], L['32']);
  L['34'] = r2(L['14'] + L['27'] + L['33']);
  L['35'] = 0;
  L['36'] = r2(L['34'] - L['35']);
  L['43'] = r2(Math.max(0, L['26'] - L['27']));
  L['44'] = r2(Math.max(0, L['32'] - L['33']));
  if (L['43'] > 0 || L['44'] > 0) {
    notes.push(`Form 8829: the gross income limit carries ${dollarsAndCents(L['43'])} of operating expenses (line 43) and ${dollarsAndCents(L['44'])} of depreciation (line 44) to next year.`);
  }
  return {
    lines: L,
    scheduleAMortgageInterestRemoved: r2(L['10a'] + L['10b'] * share),
    scheduleARealEstateTaxesRemoved: r2(L['11a'] + L['11b'] * share),
    notes,
  };
}
