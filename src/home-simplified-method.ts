/**
 * The simplified method for business use of a home: $5 for each square foot, at most 300 square feet, limited to the gross
 * income from the home. No depreciation, no carryover of its own, and all interest and taxes stay on Schedule A.
 *
 * Sources, read 2026-12-30: Instructions for Schedule C (2025; 2026 draft), line 30: Simplified Method Worksheet, Daycare
 * Facility Worksheet, Part-year use or area changes with Examples 1 to 3 (a month counts with 15 days or more of use, at
 * most 300 square feet a month, and the sum is divided by 12), Business use of more than one home, and Carryover of actual
 * expenses; Pub. 587 (2024, 2025), Area Adjustment Worksheet line 3: "the total area that you can use to figure the
 * deduction is still only 300 square feet, not 300 square feet per business use".
 */
import { amountNotBelowZero as amount, roundToWholeCents as r2 } from './entered-amounts.js';
import { areaOfBusinessInHome, daycareTimeOfHome, periodOfBusinessUse } from './homes-used-for-business.js';
import type { HomeUsedForBusinessRow, TaxYear } from './types.js';

export const SIMPLIFIED_METHOD_RATE = 5;
export const MOST_SQUARE_FEET_SIMPLIFIED = 300;
const LEAST_DAYS_IN_MONTH = 15;

const roundToFourDecimals = (averageArea: number) => Math.round(averageArea * 1e4) / 1e4;

export interface AllowedAreaOfBusiness { averageMonthlyArea: number; averageAreaSharedWithFamily: number; allowedAreaByMonth: number[] }

/** The average monthly allowable square footage of each of one person's businesses in the home. */
export function allowedAreaByBusiness(homeRow: HomeUsedForBusinessRow, businessIdsOfPerson: number[], taxReturnYear: TaxYear): Record<string, AllowedAreaOfBusiness> {
  const { firstDayOfUse, lastDayOfUse } = periodOfBusinessUse(homeRow, taxReturnYear);
  const dateOfTheChange = homeRow.dateAreaChanged || '';
  const monthlyAreas: Record<string, { ofAllRooms: number[]; ofSharedRooms: number[] }> = {};
  businessIdsOfPerson.forEach(businessId => { monthlyAreas[businessId] = { ofAllRooms: [], ofSharedRooms: [] }; });
  for (let monthNumber = 1; monthNumber <= 12; monthNumber++) {
    const lastDayOfMonth = new Date(Date.UTC(taxReturnYear, monthNumber, 0)).getUTCDate();
    let daysUsedInMonth = 0;
    let daysAfterChange = 0;
    for (let dayOfMonth = 1; dayOfMonth <= lastDayOfMonth; dayOfMonth++) {
      const dateToCheck = `${taxReturnYear}-${String(monthNumber).padStart(2, '0')}-${String(dayOfMonth).padStart(2, '0')}`;
      if (dateToCheck < firstDayOfUse || dateToCheck > lastDayOfUse) continue;
      daysUsedInMonth++;
      if (dateOfTheChange && dateToCheck >= dateOfTheChange) daysAfterChange++;
    }
    // The month of a change counts with the area used on 15 days or more.
    const isAreaAfterChange = daysAfterChange >= LEAST_DAYS_IN_MONTH;
    const areasInMonth = businessIdsOfPerson.map(businessId => (isAreaAfterChange ? { usedOnlyForBusiness: amount(homeRow.areaAfterTheChange?.[String(businessId)]), sharedWithFamily: 0 } : areaOfBusinessInHome(homeRow, businessId)));
    const totalOnlyForBusiness = areasInMonth.reduce((areaSoFar, areaInMonth) => areaSoFar + areaInMonth.usedOnlyForBusiness, 0);
    const totalSharedWithFamily = areasInMonth.reduce((areaSoFar, areaInMonth) => areaSoFar + areaInMonth.sharedWithFamily, 0);
    // Rooms used only for the business first: they give the full rate.
    const shareOfUnsharedAllowed = totalOnlyForBusiness > 0 ? Math.min(1, MOST_SQUARE_FEET_SIMPLIFIED / totalOnlyForBusiness) : 0;
    const shareOfSharedAllowed = totalSharedWithFamily > 0 ? Math.min(1, Math.max(0, MOST_SQUARE_FEET_SIMPLIFIED - totalOnlyForBusiness) / totalSharedWithFamily) : 0;
    businessIdsOfPerson.forEach((businessId, indexOfBusiness) => {
      const sharedAreaAllowed = daysUsedInMonth >= LEAST_DAYS_IN_MONTH ? areasInMonth[indexOfBusiness].sharedWithFamily * shareOfSharedAllowed : 0;
      const unsharedAreaAllowed = daysUsedInMonth >= LEAST_DAYS_IN_MONTH ? areasInMonth[indexOfBusiness].usedOnlyForBusiness * shareOfUnsharedAllowed : 0;
      monthlyAreas[businessId].ofAllRooms.push(r2(unsharedAreaAllowed + sharedAreaAllowed));
      monthlyAreas[businessId].ofSharedRooms.push(sharedAreaAllowed);
    });
  }
  const averageOfMonths = (areaByMonth: number[]) => roundToFourDecimals(areaByMonth.reduce((areaSoFar, areaInMonth) => areaSoFar + areaInMonth, 0) / 12);
  return Object.fromEntries(businessIdsOfPerson.map(businessId => [String(businessId), {
    averageMonthlyArea: averageOfMonths(monthlyAreas[businessId].ofAllRooms), averageAreaSharedWithFamily: averageOfMonths(monthlyAreas[businessId].ofSharedRooms), allowedAreaByMonth: monthlyAreas[businessId].ofAllRooms,
  }]));
}

/** The Simplified Method Worksheet of one business. Line 1 is `incomeFromHome`. */
export function simplifiedMethodWorksheet(homeRow: HomeUsedForBusinessRow, allowedArea: AllowedAreaOfBusiness, incomeFromHome: number, taxReturnYear: TaxYear): Record<string, number> {
  const worksheetLines: Record<string, number> = { '1': r2(incomeFromHome) };
  const { averageMonthlyArea, averageAreaSharedWithFamily, allowedAreaByMonth } = allowedArea;
  if (allowedAreaByMonth.some(areaInMonth => areaInMonth !== allowedAreaByMonth[0])) worksheetLines.areaOfAllMonths = r2(allowedAreaByMonth.reduce((areaSoFar, areaInMonth) => areaSoFar + areaInMonth, 0));
  worksheetLines['2'] = averageMonthlyArea;
  worksheetLines['3a'] = SIMPLIFIED_METHOD_RATE;
  worksheetLines['3b'] = 1;
  if (averageAreaSharedWithFamily > 0) {
    const { hoursUsedForDaycare, hoursAvailableInYear, shareOfTimeForDaycare } = daycareTimeOfHome(homeRow, taxReturnYear);
    Object.assign(worksheetLines, { hoursUsedForDaycare, hoursAvailableInYear, shareOfTimeForDaycare });
    if (averageAreaSharedWithFamily < averageMonthlyArea) worksheetLines.averageAreaSharedWithFamily = averageAreaSharedWithFamily;
    worksheetLines['3b'] = Math.round((1 - averageAreaSharedWithFamily / averageMonthlyArea * (1 - shareOfTimeForDaycare)) * 1e6) / 1e6;
  }
  worksheetLines['3c'] = r2(worksheetLines['3a'] * worksheetLines['3b']);
  worksheetLines['4'] = r2(worksheetLines['2'] * worksheetLines['3c']);
  worksheetLines['5'] = Math.max(0, Math.min(worksheetLines['1'], worksheetLines['4']));
  return worksheetLines;
}
