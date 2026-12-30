/**
 * A rental that is a part of a home used for business: a rented room, or that home rented at times. The payments for the
 * whole home are entered once, with the home, and divided three ways: the business part, the rented part and the rest.
 *
 * How the two percentages combine (agent's reading, 2026-12-30): the business has its percentage of the area. The rental
 * has its own percentage of the area, never more than the business leaves, times its rental days over its rental and
 * personal days. Sources, read 2026-12-30: Pub. 587 (2024, 2025), Rental use ("You cannot use the same area to figure a
 * deduction for the qualified business use as you are using to figure the deduction for the rental use"); Pub. 527 (2024,
 * 2025) chapter 4, Renting Part of Property (divide by rooms or square feet), and chapter 5, Dividing Expenses (by days) and
 * Example 2 (a rented guest room is judged by the days of that room).
 */
import { amountNotBelowZero as amount, isAmountEntered, roundToWholeCents as r2 } from './entered-amounts.js';
import type { HomeCostsOfYear } from './home-interest-and-taxes.js';
import { keyOfHomeActivity, nameOfHome } from './homes-used-for-business.js';
import { keyOfRentalProperty, nameOfRentalProperty } from './schedule-e-rental-properties.js';
import type { HomeUsedForBusinessRow, RentalPropertyRow } from './types.js';

/** Expenses of the whole home on Form 8829, and the Schedule E line their rented part goes on. */
export const EXPENSES_SHARED_WITH_RENTAL: { fieldsOfTheHome: (keyof HomeUsedForBusinessRow)[]; fieldOfTheRental: 'mortgageInterest' | 'taxes' | 'insurance' | 'repairs' | 'utilities' | 'otherExpenses'; scheduleELine: string }[] = [
  { fieldsOfTheHome: ['insuranceIndirect'], fieldOfTheRental: 'insurance', scheduleELine: '9' },
  { fieldsOfTheHome: ['mortgageInterestIndirect'], fieldOfTheRental: 'mortgageInterest', scheduleELine: '12' },
  { fieldsOfTheHome: ['repairsIndirect'], fieldOfTheRental: 'repairs', scheduleELine: '14' },
  { fieldsOfTheHome: ['realEstateTaxesIndirect'], fieldOfTheRental: 'taxes', scheduleELine: '16' },
  { fieldsOfTheHome: ['utilitiesIndirect'], fieldOfTheRental: 'utilities', scheduleELine: '17' },
  { fieldsOfTheHome: ['rentIndirect', 'otherExpensesIndirect'], fieldOfTheRental: 'otherExpenses', scheduleELine: '19' },
];

/** The home a rental is a part of; undefined when none is named or it is no longer entered. */
export const homeOfRental = (rowOfTheRental: RentalPropertyRow, rowsOfTheHomes: HomeUsedForBusinessRow[]): HomeUsedForBusinessRow | undefined =>
  rowsOfTheHomes.find(rowOfTheHome => keyOfHomeActivity(rowOfTheHome) === rowOfTheRental.homeThisRentalIsPartOf);

/** The part of the home's area that each of its rentals has, by the rental's key: the percentages entered first, then what is left. */
export function areaSharesOfRentals(rentalsInHome: RentalPropertyRow[], shareOfAreaInBusiness: number): Record<string, number> {
  const areaSharesByRental: Record<string, number> = {};
  let shareOfAreaLeft = Math.max(0, 1 - shareOfAreaInBusiness);
  const isPercentEntered = ({ percentOfHomeRented }: RentalPropertyRow) => isAmountEntered(percentOfHomeRented);
  [...rentalsInHome.filter(isPercentEntered), ...rentalsInHome.filter(rowOfTheRental => !isPercentEntered(rowOfTheRental))].forEach(rowOfTheRental => {
    const areaShareOfRental = isPercentEntered(rowOfTheRental) ? Math.min(shareOfAreaLeft, amount(rowOfTheRental.percentOfHomeRented) / 100) : shareOfAreaLeft;
    areaSharesByRental[keyOfRentalProperty(rowOfTheRental)] = areaShareOfRental;
    shareOfAreaLeft -= areaShareOfRental;
  });
  return areaSharesByRental;
}

export interface RentalWithExpensesOfHome {
  /** The rental with its part of the whole home's expenses added; the days of use are applied afterwards, as for any rental. */
  rowWithExpensesOfHome: RentalPropertyRow;
  costsOfLoansForRental: HomeCostsOfYear;
  /** The shown working: the whole home's expense and the rented part of the area, by Schedule E line. */
  expensesSharedWithHome: Record<string, number>;
}

/** Interest and taxes come only from the home; what the rental has of its own stays with it. */
export function rentalWithExpensesOfHome(rowOfTheRental: RentalPropertyRow, rowOfTheHome: HomeUsedForBusinessRow, areaShareOfRental: number, costsOfLoansOnHome: HomeCostsOfYear): RentalWithExpensesOfHome {
  const partForRental = (amountOfWholeHome: number) => r2(amountOfWholeHome * areaShareOfRental);
  const rowWithExpensesOfHome: RentalPropertyRow = { ...rowOfTheRental, mortgageInterest: 0, taxes: 0, placeOfInterestAndTaxes: rowOfTheHome.placeOfInterestAndTaxes || 'onlyHere' };
  const expensesSharedWithHome: Record<string, number> = { percentOfHomeRented: Math.round(areaShareOfRental * 1e8) / 1e6 };
  EXPENSES_SHARED_WITH_RENTAL.forEach(({ fieldsOfTheHome, fieldOfTheRental, scheduleELine }) => {
    const typedWithHome = r2(fieldsOfTheHome.reduce((totalSoFar, fieldOfTheHome) => totalSoFar + amount(rowOfTheHome[fieldOfTheHome]), 0));
    const amountOfLoans = scheduleELine === '12' ? r2(amount(rowOfTheHome.excessMortgageInterestIndirect) + costsOfLoansOnHome.interestWithinLimits + costsOfLoansOnHome.interestOverLimits) : scheduleELine === '16' ? costsOfLoansOnHome.realEstateTaxes : 0;
    rowWithExpensesOfHome[fieldOfTheRental] = r2(amount(rowWithExpensesOfHome[fieldOfTheRental]) + partForRental(typedWithHome));
    if (typedWithHome + amountOfLoans > 0) Object.assign(expensesSharedWithHome, { [`expenseOfWholeHome${scheduleELine}`]: r2(typedWithHome + amountOfLoans), [`partOfRentedArea${scheduleELine}`]: r2(partForRental(typedWithHome) + partForRental(amountOfLoans)) });
  });
  return {
    rowWithExpensesOfHome, expensesSharedWithHome,
    costsOfLoansForRental: {
      interestWithinLimits: partForRental(costsOfLoansOnHome.interestWithinLimits), interestOverLimits: partForRental(costsOfLoansOnHome.interestOverLimits + amount(rowOfTheHome.excessMortgageInterestIndirect)),
      mortgageInsurancePremiums: 0, realEstateTaxes: partForRental(costsOfLoansOnHome.realEstateTaxes),
    },
  };
}

/** Notes on rentals that are a part of a home, and on a rental and a home that look like the same one but aren't linked. */
export function notesOnRentalsAndHomes(rentalPropertyRows: RentalPropertyRow[], rowsOfTheHomes: HomeUsedForBusinessRow[], shareOfAreaInBusiness: Record<string, number>): string[] {
  const nameWithoutCapitals = (nameFilerTyped: string | undefined) => (nameFilerTyped || '').trim().toLowerCase();
  const looksLikeSameHome = (rowOfTheRental: RentalPropertyRow, rowOfTheHome: HomeUsedForBusinessRow) => {
    const isSamePayment = (paidForRental: unknown, paidForHome: unknown) => amount(paidForRental) > 0 && amount(paidForRental) === amount(paidForHome);
    return isSamePayment(rowOfTheRental.mortgageInterest, rowOfTheHome.mortgageInterestIndirect) || isSamePayment(rowOfTheRental.taxes, rowOfTheHome.realEstateTaxesIndirect)
      || (nameWithoutCapitals(rowOfTheRental.address) !== '' && nameWithoutCapitals(rowOfTheRental.address) === nameWithoutCapitals(rowOfTheHome.description));
  };
  return rentalPropertyRows.flatMap(rowOfTheRental => {
    const nameOfRental = nameOfRentalProperty(rowOfTheRental);
    const rowOfTheHome = homeOfRental(rowOfTheRental, rowsOfTheHomes);
    if (!rowOfTheHome) {
      return rowsOfTheHomes.filter(homeToCompare => looksLikeSameHome(rowOfTheRental, homeToCompare)).slice(0, 1)
        .map(homeToCompare => `${nameOfRental}: it has the same payment or name as ${nameOfHome(homeToCompare)}, a home used for business. If it is the same home, choose that home under "Is it a part of a home used for business?". Otherwise the same payments are deducted twice.`);
    }
    const isShareOfBusinessKnown = shareOfAreaInBusiness[keyOfHomeActivity(rowOfTheHome)] > 0;
    const otherRentalsWithoutPercent = rentalPropertyRows.filter(otherRow => otherRow !== rowOfTheRental && otherRow.homeThisRentalIsPartOf === rowOfTheRental.homeThisRentalIsPartOf && !isAmountEntered(otherRow.percentOfHomeRented));
    if (isAmountEntered(rowOfTheRental.percentOfHomeRented)) return [];
    if (otherRentalsWithoutPercent.length > 0) return [`${nameOfRental}: enter the percent of ${nameOfHome(rowOfTheHome)} that is rented. Without it, the first of its rentals has all of the home that is left.`];
    return isShareOfBusinessKnown ? [] : [`${nameOfRental}: enter the percent of ${nameOfHome(rowOfTheHome)} that is rented, without the rooms used for business. Until then the whole home counts as rented on the rental days.`];
  });
}
