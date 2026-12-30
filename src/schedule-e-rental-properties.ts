/**
 * Schedule E (Form 1040) Part I, rental real estate, one property at a time (WP-F8).
 *
 * Sources, read for 2024, 2025 and 2026 (the 2026 Schedule E instructions are a draft):
 * - Instructions for Schedule E, line 2 (days of personal use, use as a home, rented fewer than 15 days), lines 3-22.
 * - Pub. 527 (2024, 2025) chapter 5: Dividing Expenses (rental days over rental plus personal days; a day rented at a
 *   fair price is a rental day even if you used it, but a personal day for the home test), Dwelling Unit Used as a Home
 *   (personal use more than the greater of 14 days or 10% of the days rented at a fair price), and Worksheet 5-1
 *   (the order of deduction when the rents are less than the expenses, and the carryover to next year).
 *
 * Read again 2026-12-30: Worksheet 5-1 lines 2a, 2b, 4b and 4c with the Line 2b Worksheet (the limits of Schedule A on
 * the interest and taxes of a rented home), and Instructions for Schedule E (2024, 2025, 2026 draft), line 2, Qualified
 * joint venture (each spouse reports their share of lines 3 to 22; the box is only for a joint return).
 *
 * Read again 2026-12-30: Pub. 527 (2024, 2025) chapter 5, Limit on deductions: "Any expenses carried forward to the next year
 * will be subject to any limits that apply for that year. This limitation will apply to expenses carried forward to another
 * year even if you don't use the property as your home for that subsequent year." The limit is then on the carried amounts
 * only: Worksheet 5-1 is for a year of use as a home ("Did you use the dwelling unit as a home this year?").
 *
 * The passive activity limit (Form 8582) is applied afterwards in src/form8582.ts; this module says which part of
 * Form 8582 each property belongs to.
 */
import { dollarsAndCents } from './amount-text.js';
import { divideBusinessTaxes, HomeCostsOfYear, PropertyWithBothUses, TaxLimitForHome } from './home-interest-and-taxes.js';
import { RentalPropertyRow } from './types.js';

const r2 = (n: number) => Math.round(n * 100) / 100;
const amount = (v: unknown) => Math.max(0, Number(v) || 0);

/** Schedule E lines 5-19 for one property. */
export const RENTAL_EXPENSE_LINES: { line: string; key: keyof RentalPropertyRow }[] = [
  { line: '5', key: 'advertising' }, { line: '6', key: 'autoAndTravel' }, { line: '7', key: 'cleaningAndMaintenance' },
  { line: '8', key: 'commissions' }, { line: '9', key: 'insurance' }, { line: '10', key: 'legalAndProfessionalFees' },
  { line: '11', key: 'managementFees' }, { line: '12', key: 'mortgageInterest' }, { line: '13', key: 'otherInterest' },
  { line: '14', key: 'repairs' }, { line: '15', key: 'supplies' }, { line: '16', key: 'taxes' }, { line: '17', key: 'utilities' },
  { line: '18', key: 'depreciation' }, { line: '19', key: 'otherExpenses' },
];

/**
 * Expenses that relate only to renting (Pub. 527 Worksheet 5-1 line 2d: rental agency fees, advertising, interest on
 * loans for the rental other than to buy or improve the unit). They are not divided by days. Travel to the rental and
 * legal and professional fees are read as such expenses too.
 */
const DIRECT_RENTAL_EXPENSE_LINES = ['5', '6', '8', '10', '11', '13'];
/** Pub. 527 Worksheet 5-1 line 4a: operating and maintenance expenses, divided by days. */
export const OPERATING_EXPENSE_LINES = ['7', '9', '14', '15', '17', '19'];

export const DIVIDED_EXPENSE_LINES = ['7', '9', '12', '14', '15', '16', '17', '18', '19'];

/** How Form 8582 treats a property. */
export type RentalActivityTreatment =
  | 'rental_active_participation' // Form 8582 Part IV, with the special allowance
  | 'passive_other' // Form 8582 Part V
  | 'nonpassive' // not limited by Form 8582
  | 'used_as_home' // IRC 280A: not a passive activity; Worksheet 5-1 limits the expenses instead
  | 'not_reported'; // used as a home and rented fewer than 15 days

export interface RentalPropertyResult {
  id: number;
  label: string;
  propertyState: string;
  treatment: RentalActivityTreatment;
  /** Real estate professional who materially participates: the loss is left out of Form 8582 line 6 modified AGI. */
  realEstateProfessionalNonpassive: boolean;
  usedAsHome: boolean;
  /** Pub. 527 Worksheet 5-1 line F: the rental share of expenses that serve both uses (1 with no personal use). */
  rentalUsePercentage: number;
  /** Schedule E lines 3, 5-19, 20 and 21; line 22 is set once Form 8582 is figured. */
  lines: Record<string, number>;
  /** Pub. 527 Worksheet 5-1 lines, when the worksheet applies. */
  worksheet51?: Record<string, number>;
  /** Carried expenses of a year it was used as a home, in a year it isn't: deducted from what this year's expenses leave of the rent. */
  carriedExpensesWorksheet?: Record<string, number>;
  /** A part of a home used for business: the whole home's expenses and the rented part (src/rental-part-of-home.ts). */
  expensesSharedWithHome?: Record<string, number>;
  /** The rental part of each expense, when the property also had personal use. */
  expensesDividedByUse?: Record<string, number>;
  /** Pub. 527 Line 2b Worksheet, when the state and local tax limit may matter. */
  line2bWorksheet?: Record<string, number>;
  stateAndLocalTaxLimitUsed: number;
  /** A qualified joint venture: each spouse's part of the lines, reported as two properties. */
  jointVentureShares?: { taxpayer: Record<string, number>; spouse: Record<string, number> };
  /** Worksheet 5-1 lines 7a and 7b: carried to next year. */
  operatingExpenseCarryover: number;
  depreciationCarryover: number;
  priorYearUnallowedLoss: number;
  disposedOfEntireInterest: boolean;
  dispositionGain: number;
  notes: string[];
}

/** How a property was used: Schedule E line 2 and Pub. 527 chapter 5. */
export interface UseOfRentalProperty {
  fairRentalDays: number;
  personalUseDays: number;
  usedAsHome: boolean;
  /** Used as a home and rented fewer than 15 days: neither the rent nor the expenses are reported. */
  isNotReported: boolean;
  /** Rental days over rental and personal days; 1 with no personal use. */
  rentalUsePercentage: number;
}

export function useOfRentalProperty(row: RentalPropertyRow): UseOfRentalProperty {
  const fairRentalDays = Math.max(0, Math.round(Number(row.fairRentalDays) || 0));
  const personalUseDays = Math.max(0, Math.round(Number(row.personalUseDays) || 0));
  const usedWhileRented = Math.min(fairRentalDays, Math.max(0, Math.round(Number(row.personalUseDaysWhileRented) || 0)));
  // Use as a home (Schedule E line 2; Pub. 527): personal days, counting days rented but used, against the greater of
  // 14 days or 10% of the days rented at a fair price without those days.
  const usedAsHome = personalUseDays + usedWhileRented > Math.max(14, 0.10 * (fairRentalDays - usedWhileRented));
  return {
    fairRentalDays, personalUseDays, usedAsHome, isNotReported: usedAsHome && fairRentalDays < 15,
    rentalUsePercentage: personalUseDays > 0 && fairRentalDays + personalUseDays > 0 ? fairRentalDays / (fairRentalDays + personalUseDays) : 1,
  };
}

export const nameOfRentalProperty = (row: RentalPropertyRow) => (row.address || '').trim() || `Property ${row.id}`;
export const keyOfRentalProperty = (row: { id: number }): string => `rental:${row.id}`;

/**
 * The rented home that counts as the second home (Pub. 936): one property only, the filer's choice. Without a question,
 * it is the one with the most interest, which is never worse for the filer (agent's reading, 2026-12-30).
 */
export function rentalThatIsSecondHome(rentalPropertyRows: RentalPropertyRow[], interestOfLinkedLoans: (keyOfProperty: string) => number): RentalPropertyRow | undefined {
  const interestOfRental = (row: RentalPropertyRow) => amount(row.mortgageInterest) + interestOfLinkedLoans(keyOfRentalProperty(row));
  return rentalPropertyRows.filter(row => useOfRentalProperty(row).usedAsHome)
    .reduce<RentalPropertyRow | undefined>((bestRowSoFar, row) => (!bestRowSoFar || interestOfRental(row) > interestOfRental(bestRowSoFar) ? row : bestRowSoFar), undefined);
}

/** Without personal use there is nothing to divide, unless the filer said that the amounts are on Schedule A too. */
export function isPlaceOfInterestAsked(row: RentalPropertyRow): boolean {
  const { isNotReported, rentalUsePercentage } = useOfRentalProperty(row);
  return rentalUsePercentage < 1 || isNotReported || row.placeOfInterestAndTaxes === 'wholeAmountOnScheduleA';
}

/** The part of the expenses that Schedule E takes; none for a home rented fewer than 15 days. */
export const shareOfYearRented = (row: RentalPropertyRow): number => (useOfRentalProperty(row).isNotReported ? 0 : useOfRentalProperty(row).rentalUsePercentage);

export function rentalWithBothUses(row: RentalPropertyRow, isQualifiedHome: boolean): PropertyWithBothUses {
  return {
    keyOfProperty: keyOfRentalProperty(row), nameOfProperty: nameOfRentalProperty(row), keysOfRentalsInHome: [], isQualifiedHome,
    placeOfInterestAndTaxes: isPlaceOfInterestAsked(row) ? row.placeOfInterestAndTaxes || 'notAnswered' : 'onlyHere',
    shareInBusiness: 0, shareOfTypedInBusiness: 0, shareInRental: shareOfYearRented(row),
    mortgageInterestTyped: amount(row.mortgageInterest), realEstateTaxesTyped: amount(row.taxes), directTaxesTyped: 0, shareOfDirectInBusiness: 0,
  };
}

/** Each spouse's part of a qualified joint venture; the spouse has the cents that rounding leaves. */
export function jointVentureSharesOf(row: RentalPropertyRow, linesOfTheProperty: Record<string, number>): NonNullable<RentalPropertyResult['jointVentureShares']> {
  const percentOfTheSpouse = row.spousePercentOfJointVenture === undefined || String(row.spousePercentOfJointVenture) === '' ? 50 : Math.min(100, amount(row.spousePercentOfJointVenture));
  const linesOfTaxpayer: Record<string, number> = {};
  const linesOfSpouse: Record<string, number> = {};
  Object.keys(linesOfTheProperty).forEach(lineNumber => {
    linesOfTaxpayer[lineNumber] = r2(linesOfTheProperty[lineNumber] * (100 - percentOfTheSpouse) / 100);
    linesOfSpouse[lineNumber] = r2(linesOfTheProperty[lineNumber] - linesOfTaxpayer[lineNumber]);
  });
  return { taxpayer: linesOfTaxpayer, spouse: linesOfSpouse };
}

export interface RentalPropertyContext {
  isReturnItemizing: boolean;
  /** Married filing separately and living with the spouse at any time in the year, which rules out active participation
   * (Form 8582 instructions, Part IV). */
  separateReturnLivingTogether: boolean;
  /** Loans linked to the property; they add to the interest and taxes typed. */
  costsOfLinkedLoansOfRental: HomeCostsOfYear;
  /** The home whose interest is home mortgage interest (rentalThatIsSecondHome). */
  isQualifiedHome: boolean;
  taxLimitForHome: TaxLimitForHome;
}

/**
 * Figures one property's Schedule E lines 3-21. Itemizing decides whether the rental part of mortgage interest and real
 * estate taxes is on Worksheet 5-1 line 2 (deductible in full, within the limits of Schedule A) or line 4.
 */
export function computeRentalProperty(row: RentalPropertyRow, contextOfProperty: RentalPropertyContext): RentalPropertyResult {
  const { isReturnItemizing: itemizes, separateReturnLivingTogether, costsOfLinkedLoansOfRental, isQualifiedHome, taxLimitForHome } = contextOfProperty;
  const notes: string[] = [];
  const label = nameOfRentalProperty(row);
  const { fairRentalDays, personalUseDays, usedAsHome, isNotReported, rentalUsePercentage } = useOfRentalProperty(row);
  const rents = amount(row.rentsReceived);
  const whole: Record<string, number> = {};
  RENTAL_EXPENSE_LINES.forEach(e => { whole[e.line] = amount(row[e.key]); });
  const interestWithinLimits = isQualifiedHome || !usedAsHome ? whole['12'] + costsOfLinkedLoansOfRental.interestWithinLimits : 0;
  whole['12'] = r2(whole['12'] + costsOfLinkedLoansOfRental.interestWithinLimits + costsOfLinkedLoansOfRental.interestOverLimits);
  whole['16'] = r2(whole['16'] + costsOfLinkedLoansOfRental.realEstateTaxes);
  const operatingCarryIn = amount(row.priorYearOperatingExpenseCarryover);
  const depreciationCarryIn = amount(row.priorYearDepreciationCarryover);

  const base: RentalPropertyResult = {
    id: row.id, label, propertyState: (row.propertyState || '').toUpperCase().trim(), treatment: 'passive_other',
    realEstateProfessionalNonpassive: false, usedAsHome, rentalUsePercentage, lines: {}, operatingExpenseCarryover: 0,
    depreciationCarryover: 0, stateAndLocalTaxLimitUsed: 0, priorYearUnallowedLoss: amount(row.priorYearUnallowedLoss),
    disposedOfEntireInterest: !!row.disposedOfEntireInterest, dispositionGain: r2(Number(row.dispositionGain) || 0), notes,
  };

  // Asked only of returns saved before the question: a new rental starts with an answer.
  const isPlaceNotAnswered = isPlaceOfInterestAsked(row) && !row.placeOfInterestAndTaxes && amount(row.mortgageInterest) + amount(row.taxes) > 0;
  const addNoteWhenPlaceNotAnswered = () => { if (isPlaceNotAnswered) notes.push(`${label}: the personal part of the mortgage interest and taxes typed with it is not moved to Schedule A until you answer "Where these interest and tax amounts are entered".`); };
  if (isNotReported) {
    notes.push(`${label}: used as a home and rented fewer than 15 days, so the rent is not income and the rental expenses are not deducted (Schedule E line 2). Mortgage interest and taxes go on Schedule A if you itemize${isQualifiedHome ? '' : ', but not this interest: only one second home counts (Pub. 936)'}.`);
    addNoteWhenPlaceNotAnswered();
    RENTAL_EXPENSE_LINES.forEach(e => { base.lines[e.line] = 0; });
    return { ...base, treatment: 'not_reported', lines: { ...base.lines, '3': 0, '20': 0, '21': 0 } };
  }

  // The rental part of each expense: direct rental expenses in full, the rest by days (Pub. 527 Dividing Expenses).
  const rentalPart: Record<string, number> = {};
  RENTAL_EXPENSE_LINES.forEach(e => {
    rentalPart[e.line] = DIRECT_RENTAL_EXPENSE_LINES.includes(e.line) ? whole[e.line] : r2(whole[e.line] * rentalUsePercentage);
  });
  if (rentalUsePercentage < 1) {
    notes.push(`${label}: ${fairRentalDays} rental days and ${personalUseDays} personal days, so ${(rentalUsePercentage * 100).toFixed(2)}% of the expenses that serve both uses are rental expenses (Pub. 527 chapter 5).`);
  }
  const rentalUsePercent = Math.round(rentalUsePercentage * 1e8) / 1e6;
  const totalOfLines = (scheduleELines: string[]) => r2(scheduleELines.reduce((t, l) => t + rentalPart[l], 0));
  if (rentalUsePercentage < 1 || usedAsHome) {
    base.expensesDividedByUse = { fairRentalDays, personalUseDays, rentalUsePercent };
    DIVIDED_EXPENSE_LINES.forEach(l => { Object.assign(base.expensesDividedByUse!, { [`wholeExpense${l}`]: whole[l], [`rentalPart${l}`]: rentalPart[l] }); });
    Object.assign(base.expensesDividedByUse, { operatingExpenses: totalOfLines(OPERATING_EXPENSE_LINES), directRentalExpenses: totalOfLines(DIRECT_RENTAL_EXPENSE_LINES) });
  }
  addNoteWhenPlaceNotAnswered();
  const lines: Record<string, number> = { '3': rents };
  const totalRentalExpenses = r2(Object.values(rentalPart).reduce((t, v) => t + v, 0) + operatingCarryIn + depreciationCarryIn);

  // Pub. 527 Worksheet 5-1 when the property was used as a home and the rents are less than the expenses.
  if (usedAsHome && totalRentalExpenses > rents) {
    const w: Record<string, number> = {};
    w['1'] = rents;
    const rentalInterestWithinLimits = Math.min(rentalPart['12'], r2(interestWithinLimits * rentalUsePercentage));
    let taxesOverLimit = 0;
    if (itemizes && rentalPart['16'] > 0) {
      const taxesDividedByLimit = divideBusinessTaxes(rentalPart['16'], taxLimitForHome, false);
      taxesOverLimit = taxesDividedByLimit.taxesOverLimit;
      base.line2bWorksheet = { taxesOnHome: whole['16'], rentalUsePercent, ...taxesDividedByLimit.taxLimitWorksheet };
      base.stateAndLocalTaxLimitUsed = taxesDividedByLimit.taxesWithinLimit;
    }
    w['2a'] = itemizes ? rentalInterestWithinLimits : 0;
    w['2b'] = itemizes ? r2(rentalPart['16'] - taxesOverLimit) : 0;
    w['2d'] = r2(DIRECT_RENTAL_EXPENSE_LINES.reduce((t, l) => t + rentalPart[l], 0));
    w['2e'] = r2(w['2a'] + w['2b'] + w['2d']);
    w['3'] = r2(Math.max(0, w['1'] - w['2e']));
    w['4a'] = r2(OPERATING_EXPENSE_LINES.reduce((t, l) => t + rentalPart[l], 0));
    w['4b'] = r2(rentalPart['12'] - w['2a']);
    w['4c'] = r2(rentalPart['16'] - w['2b']);
    w['4d'] = operatingCarryIn;
    w['4e'] = r2(w['4a'] + w['4b'] + w['4c'] + w['4d']);
    w['4f'] = Math.min(w['3'], w['4e']);
    w['5'] = r2(Math.max(0, w['3'] - w['4f']));
    w['6b'] = rentalPart['18'];
    w['6c'] = depreciationCarryIn;
    w['6d'] = r2(w['6b'] + w['6c']);
    w['6e'] = Math.min(w['5'], w['6d']);
    w['7a'] = r2(w['4e'] - w['4f']);
    w['7b'] = r2(w['6d'] - w['6e']);
    // The limited line 4 amount may be spread over the line 4 expenses any way you wish; it is spread in proportion,
    // with the carryover from last year on line 19.
    const share = w['4e'] > 0 ? w['4f'] / w['4e'] : 0;
    DIRECT_RENTAL_EXPENSE_LINES.forEach(l => { lines[l] = rentalPart[l]; });
    OPERATING_EXPENSE_LINES.forEach(l => { lines[l] = r2(rentalPart[l] * share); });
    lines['12'] = r2(w['2a'] + w['4b'] * share);
    lines['16'] = r2(w['2b'] + w['4c'] * share);
    lines['19'] = r2(lines['19'] + w['4d'] * share);
    lines['18'] = w['6e'];
    // Keep line 20 equal to line 3 when the worksheet limits the deduction (rounding of the proportional shares).
    const sumLines = () => r2(RENTAL_EXPENSE_LINES.reduce((t, e) => t + (lines[e.line] || 0), 0));
    const expected = r2(w['2e'] + w['4f'] + w['6e']);
    lines['19'] = r2(lines['19'] + (expected - sumLines()));
    lines['20'] = sumLines();
    lines['21'] = r2(rents - lines['20']);
    base.worksheet51 = w;
    base.operatingExpenseCarryover = w['7a'];
    base.depreciationCarryover = w['7b'];
    if (w['7a'] > 0 || w['7b'] > 0) {
      notes.push(`${label}: Pub. 527 Worksheet 5-1 limits the expenses to the rent; ${dollarsAndCents(w['7a'])} of operating expenses and ${dollarsAndCents(w['7b'])} of depreciation carry to next year.`);
    }
  } else {
    RENTAL_EXPENSE_LINES.forEach(e => { lines[e.line] = rentalPart[e.line]; });
    let operatingCarryDeducted = operatingCarryIn;
    let depreciationCarryDeducted = depreciationCarryIn;
    if (!usedAsHome && operatingCarryIn + depreciationCarryIn > 0) {
      const expensesOfThisYear = r2(totalRentalExpenses - operatingCarryIn - depreciationCarryIn);
      const rentLeftForCarried = r2(Math.max(0, rents - expensesOfThisYear));
      operatingCarryDeducted = Math.min(rentLeftForCarried, operatingCarryIn);
      const rentLeftForDepreciation = r2(rentLeftForCarried - operatingCarryDeducted);
      depreciationCarryDeducted = Math.min(rentLeftForDepreciation, depreciationCarryIn);
      base.operatingExpenseCarryover = r2(operatingCarryIn - operatingCarryDeducted);
      base.depreciationCarryover = r2(depreciationCarryIn - depreciationCarryDeducted);
      base.carriedExpensesWorksheet = { rentsOfThisYear: rents, expensesOfThisYear, rentLeftForCarried, operatingCarryIn, operatingCarryDeducted, rentLeftForDepreciation, depreciationCarryIn, depreciationCarryDeducted, operatingCarryLeft: base.operatingExpenseCarryover, depreciationCarryLeft: base.depreciationCarryover };
      if (base.operatingExpenseCarryover + base.depreciationCarryover > 0) notes.push(`${label}: the expenses carried from a year it was used as a home are deducted only from the rent that this year's expenses leave (Pub. 527 chapter 5); ${dollarsAndCents(base.operatingExpenseCarryover)} of operating expenses and ${dollarsAndCents(base.depreciationCarryover)} of depreciation carry to next year.`);
    }
    lines['19'] = r2(lines['19'] + operatingCarryDeducted);
    lines['18'] = r2(lines['18'] + depreciationCarryDeducted);
    lines['20'] = r2(RENTAL_EXPENSE_LINES.reduce((t, e) => t + lines[e.line], 0));
    lines['21'] = r2(rents - lines['20']);
  }
  base.lines = lines;

  if (usedAsHome) return { ...base, treatment: 'used_as_home' };
  if (row.averageStaySevenDaysOrLess) {
    if (row.materiallyParticipates) return { ...base, treatment: 'nonpassive' };
    notes.push(`${label}: with an average stay of 7 days or less it is not a rental activity; without material participation it is passive, without the special allowance (Form 8582 Part V).`);
    return { ...base, treatment: 'passive_other' };
  }
  if (row.realEstateProfessional && row.materiallyParticipates) {
    return { ...base, treatment: 'nonpassive', realEstateProfessionalNonpassive: true };
  }
  if (row.didNotActivelyParticipate || separateReturnLivingTogether) return { ...base, treatment: 'passive_other' };
  return { ...base, treatment: 'rental_active_participation' };
}
