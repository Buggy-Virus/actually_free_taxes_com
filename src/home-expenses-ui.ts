/**
 * The screen for homes used for business (Form 8829 and the simplified method) and for the division of a home's interest
 * and taxes: the fields of a home, and the working line by line. When a field applies is decided once, by isHomeFieldUsed
 * in src/homes-used-for-business.ts; the amounts are figured by the modules that own each form.
 */
import type { BusinessInHome, FiguredHomeOfPerson } from './businesses-in-homes.js';
import { describeWorksheetLine, renderFiguredWorksheet, WorksheetLineShown } from './figured-worksheet-ui.js';
import type { DividedInterestAndTaxes, NoteOnHomes } from './home-interest-and-taxes.js';
import { isBusinessInHome, isHomeFieldUsed } from './homes-used-for-business.js';
import type { DocListField } from './income-docs-ui.js';
import { EXPENSES_SHARED_WITH_RENTAL } from './rental-part-of-home.js';
import { DIVIDED_EXPENSE_LINES, OPERATING_EXPENSE_LINES, RentalPropertyResult } from './schedule-e-rental-properties.js';
import type { HomeUsedForBusinessRow, ScheduleCBusiness, TaxYear } from './types.js';

export const PLACE_OF_INTEREST_AND_TAXES_OPTIONS: [string, string][] = [
  ['onlyHere', 'Only here (the personal part goes to Schedule A for you)'],
  ['wholeAmountOnScheduleA', 'Here, and in full in the Mortgage Interest and Real Estate Taxes panels too'],
  ['personalPartOnScheduleA', 'Here, and only the personal part in the Mortgage Interest and Real Estate Taxes panels'],
];
export const PLACE_OF_INTEREST_AND_TAXES_LABEL = 'Where these interest and tax amounts are entered';

const EXPENSES_OF_HOME: [string, string, string][] = [
  ['mortgageInterest', '10', 'mortgage interest'], ['realEstateTaxes', '11', 'real estate taxes'], ['insurance', '18', 'insurance'],
  ['rent', '19', 'rent'], ['repairs', '20', 'repairs and maintenance'], ['utilities', '21', 'utilities'], ['otherExpenses', '22', 'other expenses'],
];

/** The panels show the notes of their own topic, and those about the deduction the whole return takes. */
export const notesShownIn = (topicOfPanel: 'homeUsedForBusiness' | 'rentalProperty', notesOnHomes: NoteOnHomes[] | undefined): string[] =>
  (notesOnHomes || []).filter(({ topicOfNote }) => topicOfNote === topicOfPanel || topicOfNote === 'deductionOfReturn').map(({ textOfNote }) => textOfNote);

/** The fields of one home. Areas and shares of income are asked for each business, and only then named. */
export function homeUsedForBusinessFields(rowsOfTheBusinesses: ScheduleCBusiness[], isJointReturn: boolean, taxReturnYear: TaxYear): DocListField[] {
  const nameOfBusiness = (rowOfTheBusiness: ScheduleCBusiness) => rowOfTheBusiness.name || `Business ${rowOfTheBusiness.id}`;
  const askedForEachBusiness = (fieldOfTheHome: string, labelOfField: (nameOfTheBusiness: string) => string, otherFacts: Partial<DocListField>, isAskedFor: (rowOfTheHome: HomeUsedForBusinessRow, rowOfTheBusiness: ScheduleCBusiness) => boolean = () => true): DocListField[] =>
    rowsOfTheBusinesses.map(rowOfTheBusiness => ({
      key: `${fieldOfTheHome}.${rowOfTheBusiness.id}`, label: labelOfField(nameOfBusiness(rowOfTheBusiness)), kind: 'number' as const, stepOfNumberBox: 'any' as const, ...otherFacts,
      isShownFor: (rowOfList: Record<string, unknown>) => isAskedFor(rowOfList as unknown as HomeUsedForBusinessRow, rowOfTheBusiness),
    }));
  const isUsedByBusiness = (rowOfTheHome: HomeUsedForBusinessRow, rowOfTheBusiness: ScheduleCBusiness) => isBusinessInHome(rowOfTheHome, rowOfTheBusiness.id);
  const isBothSpousesHome = (rowOfTheHome: HomeUsedForBusinessRow) => isJointReturn && [true, false].every(isOfSpouse => rowsOfTheBusinesses.some(rowOfTheBusiness => (rowOfTheBusiness.owner === 'spouse') === isOfSpouse && isBusinessInHome(rowOfTheHome, rowOfTheBusiness.id)));
  const fieldsOfTheHome: DocListField[] = [
    { key: 'description', label: 'Name of this home', kind: 'text' },
    { key: 'homeExpenseMethod', label: 'How to figure the deduction', kind: 'select', changesFieldsShown: true, options: [['actualExpenses', 'Actual expenses (Form 8829)'], ['simplifiedMethod', 'Simplified method ($5 a square foot, at most 300)']] },
    ...askedForEachBusiness('areaUsedOnlyForBusiness', nameOfTheBusiness => `${nameOfTheBusiness}: square feet used only for it`, { changesFieldsShown: true }),
    { key: 'totalAreaOfHome', label: 'Line 2: total area of the home (square feet)', kind: 'number', stepOfNumberBox: 'any' },
    { key: 'daycareRoomsUse', label: 'Is it a daycare in rooms the family also uses?', kind: 'select', changesFieldsShown: true, options: [['', 'No'], ['sharedWithFamily', 'Yes, some or all of its rooms']] },
    ...askedForEachBusiness('areaSharedWithFamily', nameOfTheBusiness => `${nameOfTheBusiness}: square feet the family also uses`, { changesFieldsShown: true }),
    { key: 'daycareHoursInYear', label: 'Line 4: hours the rooms were used for daycare this year', kind: 'number', stepOfNumberBox: 'any', title: 'For example, 12 hours a day for 250 days is 3,000 hours. Count the time to prepare and clean up.' },
    { key: 'areDirectExpensesForUnsharedRooms', label: 'The direct expenses below are only for rooms the family does not use', kind: 'check' },
    { key: 'dateFirstUsedForBusiness', label: 'Date the home was first used for business', kind: 'date', changesFieldsShown: true },
    { key: 'partOfYearInBusinessUse', label: 'Used for business all year?', kind: 'select', changesFieldsShown: true, options: [['', 'Yes, or since the date above'], ['partOfYear', 'Only part of this year']], title: 'Choose "Only part of this year" when the use stopped or changed this year, or started at another date than the one above.' },
    { key: 'firstDayOfBusinessUse', label: 'First day of business use this year (empty: January 1, or the date above)', kind: 'date' },
    { key: 'lastDayOfBusinessUse', label: 'Last day of business use this year (empty: December 31)', kind: 'date' },
    { key: 'firstDayHomeOwned', label: 'First day this year you owned the home (empty: January 1)', kind: 'date', title: 'The interest and taxes entered are for the days you owned it.' },
    { key: 'lastDayHomeOwned', label: 'Last day this year you owned the home (empty: December 31)', kind: 'date' },
    { key: 'periodOfInterestAndTaxesEntered', label: 'Lines 10 and 11: the interest and taxes typed below are', kind: 'select', options: [['', 'For the whole year, or all the days you owned the home (divided by days for you)'], ['onlyBusinessUse', 'Only for the time of business use (enter the rest in the Mortgage Interest and Real Estate Taxes panels)']], title: 'A Form 1098 that names this home is always taken as the whole year.' },
    { key: 'dateAreaChanged', label: 'Date the area changed, if it did (empty: no change)', kind: 'date', changesFieldsShown: true },
    ...askedForEachBusiness('areaAfterTheChange', nameOfTheBusiness => `${nameOfTheBusiness}: square feet from that date`, { changesFieldsShown: true }),
    ...askedForEachBusiness('percentOfIncomeFromHome', nameOfTheBusiness => `Line 8: percent of the income of ${nameOfTheBusiness} earned in this home (empty: all, or by days with several homes)`, {}, isUsedByBusiness),
    ...askedForEachBusiness('percentOfExpensesDuringUse', nameOfTheBusiness => `Line 8: percent of the other expenses of ${nameOfTheBusiness} from the time in this home (empty: all, or by days with several homes)`, {}, isUsedByBusiness),
    { key: 'capitalGainsOfHomeBusiness', label: 'Line 8: Form 8949 gains from the business use of this home', kind: 'money', title: 'Gains on Form 4797 are counted for you.' },
    { key: 'capitalLossesOfHomeBusiness', label: 'Line 8: Form 8949 losses of the business that are not from the home', kind: 'money' },
    ...EXPENSES_OF_HOME.flatMap(([nameOfExpense, lineOfForm8829, labelOfExpense]) => [
      { key: `${nameOfExpense}Indirect`, label: `Line ${lineOfForm8829}: ${labelOfExpense}, whole home`, kind: 'money' as const, ...(['10', '11'].includes(lineOfForm8829) ? { title: 'Leave it empty when the Form 1098 in the Mortgage Interest panel names this home: its amounts come from there.' } : { title: 'Only for the time of business use this year.' }) },
      // The instructions rule out mortgage interest in the column for the business part (Form 8829, line 10).
      ...(lineOfForm8829 === '10' ? [] : [{ key: `${nameOfExpense}Direct`, label: `Line ${lineOfForm8829}: ${labelOfExpense}, only for the business part`, kind: 'money' as const }]),
    ]),
    { key: 'excessMortgageInterestIndirect', label: 'Line 16: mortgage interest over the debt limit, whole home, not entered above', kind: 'money', title: 'Not needed for a loan entered in the Mortgage Interest panel: the limit is figured there.' },
    { key: 'placeOfInterestAndTaxes', label: PLACE_OF_INTEREST_AND_TAXES_LABEL, kind: 'select', options: PLACE_OF_INTEREST_AND_TAXES_OPTIONS },
    { key: 'homeBasis', label: 'Line 37: the home\'s cost or its value when first used for business, whichever is less (with land)', kind: 'money' },
    { key: 'landValue', label: 'Line 38: value of the land in that amount', kind: 'money' },
    { key: 'hadContractBeforeMay13Of1993', label: 'Line 41: bought or built under a contract from before May 13, 1993', kind: 'check' },
    { key: 'percentWhenFirstUsedBefore1987', label: 'Line 41: percentage from Pub. 534 (first used before 1987)', kind: 'number', stepOfNumberBox: 'any' },
    { key: 'operatingExpenseCarryover', label: 'Operating expenses carried from last year\'s Form 8829 (line 43)', kind: 'money' },
    { key: 'depreciationCarryover', label: 'Depreciation carried from last year\'s Form 8829 (line 44)', kind: 'money' },
    { key: 'operatingExpenseCarryoverOfSpouse', label: 'Your spouse\'s operating expenses carried from last year (line 43 of their Form 8829)', kind: 'money', isShownFor: rowOfList => isBothSpousesHome(rowOfList as unknown as HomeUsedForBusinessRow) },
    { key: 'depreciationCarryoverOfSpouse', label: 'Your spouse\'s depreciation carried from last year (line 44 of their Form 8829)', kind: 'money', isShownFor: rowOfList => isBothSpousesHome(rowOfList as unknown as HomeUsedForBusinessRow) },
  ];
  return fieldsOfTheHome.map(fieldOfTheHome => ({
    ...fieldOfTheHome,
    isShownFor: (rowOfList: Record<string, unknown>) => isHomeFieldUsed(fieldOfTheHome.key.split('.')[0], rowOfList as unknown as HomeUsedForBusinessRow, taxReturnYear) && (fieldOfTheHome.isShownFor?.(rowOfList) ?? true),
  }));
}

const SHOWN_AS_NUMBER = 'number' as const;
const SHOWN_AS_PERCENT = 'percent' as const;
const DAYS_OF_USE = ' × {daysOfBusinessUse} ÷ {daysHomeOwned}';
const describeDirectExpenseLine = (lineOfForm8829: string, nameOfExpense: string) => describeWorksheetLine(`${lineOfForm8829}a`, `${nameOfExpense}, only for the business part`);

/** Form 8829, line by line. A line with several formulas uses the first whose amounts apply. */
export const FORM_8829_LINES: WorksheetLineShown[] = [
  describeWorksheetLine('1', 'Area used for business (square feet)', '{areaOnlyForBusiness} + {areaSharedWithFamily}', SHOWN_AS_NUMBER),
  describeWorksheetLine('2', 'Total area of the home (square feet)', undefined, SHOWN_AS_NUMBER),
  describeWorksheetLine('3', 'Percentage of the area', '{1} ÷ {2}', SHOWN_AS_PERCENT),
  describeWorksheetLine('daysOfBusinessUse', 'Days of business use this year', undefined, SHOWN_AS_NUMBER),
  describeWorksheetLine('daysHomeOwned', 'Days this year you owned the home', undefined, SHOWN_AS_NUMBER),
  describeWorksheetLine('4', 'Hours used for daycare', undefined, SHOWN_AS_NUMBER),
  describeWorksheetLine('5', 'Hours in the days of business use', '24 × {daysOfBusinessUse}', SHOWN_AS_NUMBER),
  describeWorksheetLine('6', 'Part of the time used for daycare', '{4} ÷ {5}, at most 100%', SHOWN_AS_NUMBER),
  describeWorksheetLine('areaOnlyForBusiness', 'Area used only for the business (square feet)', undefined, SHOWN_AS_NUMBER),
  describeWorksheetLine('areaSharedWithFamily', 'Area the family also uses (square feet)', undefined, SHOWN_AS_NUMBER),
  describeWorksheetLine('percentOnlyForBusiness', 'Percentage used only for the business', '{areaOnlyForBusiness} ÷ {2}', SHOWN_AS_PERCENT),
  describeWorksheetLine('percentSharedWithFamily', 'Percentage the family also uses', '{3} − {percentOnlyForBusiness}', SHOWN_AS_PERCENT),
  describeWorksheetLine('7', 'Business percentage', ['{percentOnlyForBusiness} + {percentSharedWithFamily} × {6}', '{3} × {6}', '{3}'], SHOWN_AS_PERCENT),
  describeWorksheetLine('8', 'Income from the business use of the home (figured below, not below zero)'),
  describeWorksheetLine('shareOfDirectCounted', 'Part of the direct expenses that counts: the time of business use, and this person\'s part of a shared home', undefined, SHOWN_AS_NUMBER),
  describeWorksheetLine('interestOfYearWithinLimits', 'Mortgage interest of the year that Schedule A would allow, whole home'),
  describeWorksheetLine('interestOfYearOverLimits', 'Mortgage interest of the year over those limits, whole home'),
  describeWorksheetLine('interestOfYear', 'Mortgage interest of the year, whole home'),
  describeWorksheetLine('taxesOfYearForLine11', 'Real estate taxes of the year, whole home'),
  describeWorksheetLine('taxesOfYearForLine17', 'Real estate taxes of the year, whole home (all on line 17 with the standard deduction)'),
  describeWorksheetLine('interestTypedForPeriod', 'Mortgage interest entered for the days of business use only, whole home'),
  describeWorksheetLine('interestOverLimitsTypedForPeriod', 'Mortgage interest over the limits entered for those days only, whole home'),
  describeWorksheetLine('taxesTypedForPeriod', 'Real estate taxes entered for those days only, whole home'),
  describeWorksheetLine('10a', 'Mortgage interest, only for the business part (always 0: all of it goes in the column for the whole home)'),
  describeWorksheetLine('10b', 'Mortgage interest, whole home (nothing here with the standard deduction)', [`{interestOfYearWithinLimits}${DAYS_OF_USE} + {interestTypedForPeriod}`, `{interestOfYearWithinLimits}${DAYS_OF_USE}`, '{interestOfYearWithinLimits}']),
  describeWorksheetLine('11a', 'Real estate taxes, business part (from the Line 11 Worksheet when the limit may matter)'),
  describeWorksheetLine('11b', 'Real estate taxes, whole home (nothing here with the worksheet or the standard deduction)', [`{taxesOfYearForLine11}${DAYS_OF_USE} + {taxesTypedForPeriod}`, `{taxesOfYearForLine11}${DAYS_OF_USE}`, '{taxesOfYearForLine11}']),
  describeWorksheetLine('12a', 'Total, business part', '{10a} + {11a}'),
  describeWorksheetLine('12b', 'Total, whole home', '{10b} + {11b}'),
  describeWorksheetLine('13', 'Business part of line 12b', '{12b} × {7}'),
  describeWorksheetLine('14', 'Interest and taxes deducted first', '{12a} + {13}'),
  describeWorksheetLine('15', 'Limit for the other expenses', '{8} − {14}, not below zero'),
  describeWorksheetLine('16a', 'Mortgage interest over the limits, only for the business part (always 0)'),
  describeWorksheetLine('16b', 'Mortgage interest over the limits, whole home (all of it with the standard deduction)', [`{interestOfYearOverLimits}${DAYS_OF_USE} + {interestOverLimitsTypedForPeriod}`, `{interestOfYearOverLimits}${DAYS_OF_USE}`, '{interestOfYearOverLimits}', `{interestOfYear}${DAYS_OF_USE} + {interestTypedForPeriod}`, `{interestOfYear}${DAYS_OF_USE}`, '{interestOfYear}']),
  describeWorksheetLine('17a', 'Real estate taxes over the limit, business part'),
  describeWorksheetLine('17b', 'Real estate taxes, whole home (with the standard deduction)', [`{taxesOfYearForLine17}${DAYS_OF_USE} + {taxesTypedForPeriod}`, `{taxesOfYearForLine17}${DAYS_OF_USE}`, '{taxesOfYearForLine17}']),
  ...EXPENSES_OF_HOME.slice(2).flatMap(([, lineOfForm8829, labelOfExpense]) => {
    const nameOfExpense = labelOfExpense.charAt(0).toUpperCase() + labelOfExpense.slice(1);
    return [describeDirectExpenseLine(lineOfForm8829, nameOfExpense), describeWorksheetLine(`${lineOfForm8829}b`, `${nameOfExpense}, whole home`)];
  }),
  describeWorksheetLine('otherDirectExpensesEntered', 'Direct expenses entered for lines 18 to 22, before the part above'),
  describeWorksheetLine('23a', 'Total of the business part, lines 16 to 22', ['{16a} + {17a} + {otherDirectExpensesEntered} × {shareOfDirectCounted}', '{16a} + {17a} + {18a} + {19a} + {20a} + {21a} + {22a}']),
  describeWorksheetLine('23b', 'Total for the whole home, lines 16 to 22', '{16b} + {17b} + {18b} + {19b} + {20b} + {21b} + {22b}'),
  describeWorksheetLine('24', 'Business part of line 23b', '{23b} × {7}'),
  describeWorksheetLine('25', 'Operating expenses carried from last year'),
  describeWorksheetLine('26', 'Operating expenses', '{23a} + {24} + {25}'),
  describeWorksheetLine('27', 'Operating expenses allowed', 'the smaller of {15} and {26}'),
  describeWorksheetLine('28', 'Limit for depreciation', '{15} − {27}'),
  describeWorksheetLine('37', 'Cost of the home, or its value when first used for business'),
  describeWorksheetLine('38', 'Value of the land'),
  describeWorksheetLine('39', 'Basis of the building', '{37} − {38}'),
  describeWorksheetLine('40', 'Business basis of the building', '{39} × {7}'),
  describeWorksheetLine('41', 'Depreciation percentage', undefined, SHOWN_AS_PERCENT),
  describeWorksheetLine('partOfYearBeforeUseEnded', 'Part of the year before the use ended (its last month counts half)', undefined, SHOWN_AS_NUMBER),
  describeWorksheetLine('depreciationOfHomeItself', 'Depreciation of the building', ['{40} × {41} × {partOfYearBeforeUseEnded}', '{40} × {41}']),
  describeWorksheetLine('depreciationOfImprovements', 'Depreciation of the improvements (Depreciation and Amortization panel)'),
  describeWorksheetLine('42', 'Depreciation this year', ['{depreciationOfHomeItself} + {depreciationOfImprovements}', '{depreciationOfHomeItself}']),
  describeWorksheetLine('30', 'Depreciation, from line 42', '{42}'),
  describeWorksheetLine('31', 'Depreciation carried from last year'),
  describeWorksheetLine('32', 'Depreciation in total', '{30} + {31}'),
  describeWorksheetLine('33', 'Depreciation allowed', 'the smaller of {28} and {32}'),
  describeWorksheetLine('34', 'Expenses allowed', '{14} + {27} + {33}'),
  describeWorksheetLine('36', 'Deduction for the home, to Schedule C line 30', '{34}'),
  describeWorksheetLine('43', 'Operating expenses carried to next year', '{26} − {27}, not below zero'),
  describeWorksheetLine('44', 'Depreciation carried to next year', '{32} − {33}, not below zero'),
];

/** The Line 11 Worksheet of Form 8829; 2024 numbers its last lines differently. */
export const line11WorksheetLines = (taxReturnYear: TaxYear): WorksheetLineShown[] => [
  describeWorksheetLine('taxesOnHome', 'Real estate taxes on the home for the time of business use'),
  describeWorksheetLine('businessPercentOfHome', 'Business percentage of the home (Form 8829 line 7)', undefined, SHOWN_AS_PERCENT),
  describeWorksheetLine('directTaxesOnHome', 'Real estate taxes only for the business part'),
  ...taxLimitLines('Business part of those taxes', '{directTaxesOnHome} + {taxesOnHome} × {businessPercentOfHome}', taxReturnYear !== 2024),
];
/** The Line 2b Worksheet of Pub. 527. */
export const LINE_2B_WORKSHEET_LINES: WorksheetLineShown[] = [
  describeWorksheetLine('taxesOnHome', 'Real estate taxes on the property'),
  describeWorksheetLine('rentalUsePercent', 'Rental part of the use', undefined, SHOWN_AS_PERCENT),
  ...taxLimitLines('Rental part of those taxes', '{taxesOnHome} × {rentalUsePercent}', false),
];
function taxLimitLines(nameOfTaxesDivided: string, formulaOfTaxesDivided: string, isNumberedWithLine7a: boolean): WorksheetLineShown[] {
  const [personalStateAndLocalTaxes, taxLimit, limitLeft, taxesWithin, taxesOver] = isNumberedWithLine7a ? ['7a', '8', '9', '10', '11'] : ['7', 'stateAndLocalTaxLimit', '8', '9', '10'];
  return [
    describeWorksheetLine('5', 'All state and local taxes: the personal ones and this part'),
    describeWorksheetLine('6', nameOfTaxesDivided, formulaOfTaxesDivided),
    describeWorksheetLine(personalStateAndLocalTaxes, 'Personal state and local taxes, which use the limit first', '{5} − {6}'),
    describeWorksheetLine(taxLimit, 'Limit on state and local taxes for this return'),
    describeWorksheetLine('limitUsedByOtherHomes', 'Part of the limit used by the homes and rentals before this one'),
    describeWorksheetLine(limitLeft, 'Limit left', [`{${taxLimit}} − {${personalStateAndLocalTaxes}} − {limitUsedByOtherHomes}, not below zero`, `{${taxLimit}} − {${personalStateAndLocalTaxes}}, not below zero`]),
    describeWorksheetLine(taxesWithin, 'Taxes within the limit', `the smaller of {6} and {${limitLeft}}`),
    describeWorksheetLine(taxesOver, 'Taxes over the limit, deducted with the other expenses', `{6} − {${taxesWithin}}`),
  ];
}

/** One business's part of the income from the home. */
export const INCOME_FROM_HOME_LINES: WorksheetLineShown[] = [
  describeWorksheetLine('grossIncomeOfBusiness', 'Gross income (Schedule C line 7)'),
  describeWorksheetLine('gainsOfBusiness', 'Gains on business property (Form 4797)'),
  describeWorksheetLine('percentOfIncomeFromHome', 'Percent earned in this home', undefined, SHOWN_AS_PERCENT),
  describeWorksheetLine('otherExpensesOfBusiness', 'Expenses besides the home (Schedule C line 28)'),
  describeWorksheetLine('lossesOfBusiness', 'Losses on business property (Form 4797)'),
  describeWorksheetLine('percentOfExpensesDuringUse', 'Percent of the expenses from the time in this home', undefined, SHOWN_AS_PERCENT),
  describeWorksheetLine('gainsLessLossesOfHome', 'Gains from the home less losses not from it'),
  describeWorksheetLine('incomeFromHome', 'Income from the home', [
    '({grossIncomeOfBusiness} + {gainsOfBusiness}) × {percentOfIncomeFromHome} − ({otherExpensesOfBusiness} + {lossesOfBusiness}) × {percentOfExpensesDuringUse} + {gainsLessLossesOfHome}',
    '({grossIncomeOfBusiness} + {gainsOfBusiness}) × {percentOfIncomeFromHome} − ({otherExpensesOfBusiness} + {lossesOfBusiness}) × {percentOfExpensesDuringUse}',
  ]),
];

export const DIVISION_OF_DEDUCTION_LINES: WorksheetLineShown[] = [
  describeWorksheetLine('deductionOfAllBusinesses', 'Deduction on Form 8829 line 36, for all of this person\'s businesses in the home'),
  describeWorksheetLine('areaOfBusiness', 'Area of this business (square feet; rooms the family uses count for the daycare\'s part of the time)', undefined, SHOWN_AS_NUMBER),
  describeWorksheetLine('areaOfAllBusinesses', 'Area of all these businesses (square feet)', undefined, SHOWN_AS_NUMBER),
  describeWorksheetLine('deductionOfBusiness', 'Part for this business', '{deductionOfAllBusinesses} × {areaOfBusiness} ÷ {areaOfAllBusinesses}'),
];

/** Simplified Method Worksheet (Instructions for Schedule C, line 30). */
export const SIMPLIFIED_METHOD_WORKSHEET_LINES: WorksheetLineShown[] = [
  describeWorksheetLine('1', 'Income from the business use of the home'),
  describeWorksheetLine('areaOfAllMonths', 'Allowed areas of the 12 months added together (square feet)', undefined, SHOWN_AS_NUMBER),
  describeWorksheetLine('2', 'Allowed area, the average of the 12 months (square feet)', '{areaOfAllMonths} ÷ 12', SHOWN_AS_NUMBER),
  describeWorksheetLine('3a', 'Rate for each square foot'),
  describeWorksheetLine('hoursUsedForDaycare', 'Hours used for daycare', undefined, SHOWN_AS_NUMBER),
  describeWorksheetLine('hoursAvailableInYear', 'Hours in the days of business use', undefined, SHOWN_AS_NUMBER),
  describeWorksheetLine('shareOfTimeForDaycare', 'Part of the time used for daycare', '{hoursUsedForDaycare} ÷ {hoursAvailableInYear}, at most 100%', SHOWN_AS_NUMBER),
  describeWorksheetLine('averageAreaSharedWithFamily', 'Part of line 2 that the family also uses (square feet)', undefined, SHOWN_AS_NUMBER),
  describeWorksheetLine('3b', 'Part of the rate that counts (1 unless it is a daycare)', ['1 − {averageAreaSharedWithFamily} ÷ {2} × (1 − {shareOfTimeForDaycare})', '{shareOfTimeForDaycare}'], SHOWN_AS_NUMBER),
  describeWorksheetLine('3c', 'Rate that counts', '{3a} × {3b}'),
  describeWorksheetLine('4', 'Area times the rate', '{2} × {3c}'),
  describeWorksheetLine('5', 'Deduction for the home, to Schedule C line 30', 'the smaller of {1} and {4}, not below zero'),
  describeWorksheetLine('6a', 'Operating expenses of an earlier Form 8829, kept for a later year'),
  describeWorksheetLine('6b', 'Depreciation of an earlier Form 8829, kept for a later year'),
];

/** Rental and personal parts of the expenses that serve both uses (Pub. 527 chapter 5, Dividing Expenses): those with an amount. */
const dividedExpenseWorksheetLines = (expensesDividedByUse: Record<string, number>): WorksheetLineShown[] => [
  describeWorksheetLine('fairRentalDays', 'Days rented at a fair price', undefined, SHOWN_AS_NUMBER),
  describeWorksheetLine('personalUseDays', 'Days of personal use', undefined, SHOWN_AS_NUMBER),
  describeWorksheetLine('rentalUsePercent', 'Rental part of the use', '{fairRentalDays} ÷ ({fairRentalDays} + {personalUseDays})', SHOWN_AS_PERCENT),
  ...DIVIDED_EXPENSE_LINES.filter(scheduleELine => expensesDividedByUse[`wholeExpense${scheduleELine}`] > 0).flatMap(scheduleELine => [
    describeWorksheetLine(`wholeExpense${scheduleELine}`, `Expense of the year on Schedule E line ${scheduleELine}`),
    describeWorksheetLine(`rentalPart${scheduleELine}`, `Rental part of line ${scheduleELine}`, `{wholeExpense${scheduleELine}} × {rentalUsePercent}`),
  ]),
  describeWorksheetLine('operatingExpenses', 'Operating expenses, rental part', OPERATING_EXPENSE_LINES.filter(scheduleELine => expensesDividedByUse[`wholeExpense${scheduleELine}`] > 0).map(scheduleELine => `{rentalPart${scheduleELine}}`).join(' + ') || undefined),
  describeWorksheetLine('directRentalExpenses', 'Expenses only for renting, in full: lines 5, 6, 8, 10, 11 and 13'),
];

/** A rental that is a part of a home used for business: the whole home's expenses and its part of them, before the days. */
const expensesSharedWithHomeLines = (expensesSharedWithHome: Record<string, number>): WorksheetLineShown[] => [
  describeWorksheetLine('percentOfHomeRented', 'Part of the home that is rented', undefined, SHOWN_AS_PERCENT),
  ...EXPENSES_SHARED_WITH_RENTAL.filter(({ scheduleELine }) => expensesSharedWithHome[`expenseOfWholeHome${scheduleELine}`] !== undefined).flatMap(({ scheduleELine }) => [
    describeWorksheetLine(`expenseOfWholeHome${scheduleELine}`, `Expense of the whole home for Schedule E line ${scheduleELine}`),
    describeWorksheetLine(`partOfRentedArea${scheduleELine}`, `Its part for the rented area, in line ${scheduleELine} below`, `{expenseOfWholeHome${scheduleELine}} × {percentOfHomeRented}`),
  ]),
];

/** Expenses carried from a year of use as a home to a year without it (Pub. 527 chapter 5, Limit on deductions). */
export const CARRIED_EXPENSES_LINES: WorksheetLineShown[] = [
  describeWorksheetLine('rentsOfThisYear', 'Rents received'),
  describeWorksheetLine('expensesOfThisYear', 'Rental expenses of this year'),
  describeWorksheetLine('rentLeftForCarried', 'Rent left for the carried expenses', '{rentsOfThisYear} − {expensesOfThisYear}, not below zero'),
  describeWorksheetLine('operatingCarryIn', 'Operating expenses carried from last year'),
  describeWorksheetLine('operatingCarryDeducted', 'Carried operating expenses deducted, on line 19', 'the smaller of {rentLeftForCarried} and {operatingCarryIn}'),
  describeWorksheetLine('rentLeftForDepreciation', 'Rent left for the carried depreciation', '{rentLeftForCarried} − {operatingCarryDeducted}'),
  describeWorksheetLine('depreciationCarryIn', 'Depreciation carried from last year'),
  describeWorksheetLine('depreciationCarryDeducted', 'Carried depreciation deducted, on line 18', 'the smaller of {rentLeftForDepreciation} and {depreciationCarryIn}'),
  describeWorksheetLine('operatingCarryLeft', 'Operating expenses carried to next year', '{operatingCarryIn} − {operatingCarryDeducted}'),
  describeWorksheetLine('depreciationCarryLeft', 'Depreciation carried to next year', '{depreciationCarryIn} − {depreciationCarryDeducted}'),
];

/** Pub. 527 Worksheet 5-1. */
export const WORKSHEET_5_1_LINES: WorksheetLineShown[] = [
  describeWorksheetLine('1', 'Rents received'),
  describeWorksheetLine('2a', 'Rental part of the mortgage interest that Schedule A would allow (0 with the standard deduction)'),
  describeWorksheetLine('2b', 'Rental part of the real estate taxes within the limit (0 with the standard deduction)'),
  describeWorksheetLine('2d', 'Expenses only for renting'),
  describeWorksheetLine('2e', 'Expenses deducted in full', '{2a} + {2b} + {2d}'),
  describeWorksheetLine('3', 'Limit for the other expenses', '{1} − {2e}, not below zero'),
  describeWorksheetLine('4a', 'Operating expenses, rental part'),
  describeWorksheetLine('4b', 'Rental part of the other mortgage interest'),
  describeWorksheetLine('4c', 'Rental part of the other real estate taxes'),
  describeWorksheetLine('4d', 'Operating expenses carried from last year'),
  describeWorksheetLine('4e', 'Operating expenses in total', '{4a} + {4b} + {4c} + {4d}'),
  describeWorksheetLine('4f', 'Operating expenses allowed', 'the smaller of {3} and {4e}'),
  describeWorksheetLine('5', 'Limit for depreciation', '{3} − {4f}'),
  describeWorksheetLine('6b', 'Depreciation, rental part'),
  describeWorksheetLine('6c', 'Depreciation and casualty losses carried from last year'),
  describeWorksheetLine('6d', 'Depreciation in total', '{6b} + {6c}'),
  describeWorksheetLine('6e', 'Depreciation allowed', 'the smaller of {5} and {6d}'),
  describeWorksheetLine('7a', 'Operating expenses carried to next year', '{4e} − {4f}'),
  describeWorksheetLine('7b', 'Depreciation carried to next year', '{6d} − {6e}'),
];

/** One home or rental: its interest and taxes, between Schedule A and the other form. */
export const DIVIDED_INTEREST_AND_TAXES_LINES: WorksheetLineShown[] = [
  describeWorksheetLine('interestOfYear', 'Mortgage interest of the year'),
  describeWorksheetLine('taxesOfYear', 'Real estate taxes of the year'),
  describeWorksheetLine('percentInBusiness', 'Part for the business', undefined, SHOWN_AS_PERCENT),
  describeWorksheetLine('percentInRental', 'Part for the rental: its part of the home times its rental days over its rental and personal days', undefined, SHOWN_AS_PERCENT),
  describeWorksheetLine('percentInBusinessOrRental', 'Part for the business or the rental', '{percentInBusiness} + {percentInRental}', SHOWN_AS_PERCENT),
  describeWorksheetLine('directRealEstateTaxes', 'Real estate taxes entered only for the business part'),
  describeWorksheetLine('directTaxesInBusiness', 'What the business takes of those (in rooms the family also uses, the daycare\'s part of the time)'),
  describeWorksheetLine('interestTypedForPeriod', 'Interest entered for the time of business use only'),
  describeWorksheetLine('taxesTypedForPeriod', 'Taxes entered for the time of business use only'),
  describeWorksheetLine('percentOfTypedAmounts', 'Part of those amounts for the business or the rental', undefined, SHOWN_AS_PERCENT),
  describeWorksheetLine('interestInBusinessOrRental', 'Interest for the business or the rental', ['{interestTypedForPeriod} × {percentOfTypedAmounts} + ({interestOfYear} − {interestTypedForPeriod}) × {percentInBusinessOrRental}', '{interestOfYear} × {percentInBusinessOrRental}']),
  describeWorksheetLine('taxesInBusinessOrRental', 'Taxes for the business or the rental', [
    '{directTaxesInBusiness} + {taxesTypedForPeriod} × {percentOfTypedAmounts} + ({taxesOfYear} − {directRealEstateTaxes} − {taxesTypedForPeriod}) × {percentInBusinessOrRental}',
    '{directTaxesInBusiness} + ({taxesOfYear} − {directRealEstateTaxes}) × {percentInBusinessOrRental}', '{taxesOfYear} × {percentInBusinessOrRental}']),
  describeWorksheetLine('personalPartOfInterest', 'Personal interest, before the debt limit', '{interestOfYear} − {interestInBusinessOrRental}'),
  describeWorksheetLine('personalPartOfTaxes', 'Personal real estate taxes, before the limit on state and local taxes', '{taxesOfYear} − {taxesInBusinessOrRental}'),
];

/** Schedule E lines with an amount, as each spouse reports them. */
export function jointVentureLines(figuredRentalProperty: RentalPropertyResult): { linesOfJointVenture: WorksheetLineShown[]; amountsOfJointVenture: Record<string, number> } | undefined {
  const { jointVentureShares, lines } = figuredRentalProperty;
  if (!jointVentureShares) return undefined;
  const amountsOfJointVenture: Record<string, number> = {};
  const linesOfJointVenture = Object.keys(lines).filter(scheduleELine => lines[scheduleELine]).sort((x, y) => Number(x) - Number(y)).flatMap(scheduleELine => {
    Object.assign(amountsOfJointVenture, { [`wholeLine${scheduleELine}`]: lines[scheduleELine], [`yourLine${scheduleELine}`]: jointVentureShares.taxpayer[scheduleELine], [`spouseLine${scheduleELine}`]: jointVentureShares.spouse[scheduleELine] });
    return [
      describeWorksheetLine(`wholeLine${scheduleELine}`, `Line ${scheduleELine} of the whole property`), describeWorksheetLine(`yourLine${scheduleELine}`, `Your line ${scheduleELine}`),
      describeWorksheetLine(`spouseLine${scheduleELine}`, `Your spouse's line ${scheduleELine}`, `{wholeLine${scheduleELine}} − {yourLine${scheduleELine}}`),
    ];
  });
  return { linesOfJointVenture, amountsOfJointVenture };
}

/** A worksheet to show: its title, lines and amounts. The tests check every formula in this list. */
export interface WorksheetOfHomes { titleOfWorksheet: string; linesOfWorksheet: WorksheetLineShown[]; figuredLineAmounts: Record<string, number> | undefined }

export function worksheetsOfHome(figuredHomeOfPerson: FiguredHomeOfPerson, taxReturnYear: TaxYear): WorksheetOfHomes[] {
  const { nameOfHome, personOfBusinesses, form8829, businessesInHome } = figuredHomeOfPerson;
  const nameWithPerson = `${nameOfHome}${personOfBusinesses === 'spouse' ? ' (spouse)' : ''}`;
  const worksheetsOfOneBusiness = ({ nameOfBusiness, incomeFromHomeLines, simplifiedWorksheet, divisionOfDeduction }: BusinessInHome): WorksheetOfHomes[] => [
    { titleOfWorksheet: `${nameWithPerson}: income of ${nameOfBusiness} from the home`, linesOfWorksheet: INCOME_FROM_HOME_LINES, figuredLineAmounts: incomeFromHomeLines },
    { titleOfWorksheet: `${nameWithPerson}: Simplified Method Worksheet, ${nameOfBusiness}`, linesOfWorksheet: SIMPLIFIED_METHOD_WORKSHEET_LINES, figuredLineAmounts: simplifiedWorksheet },
    { titleOfWorksheet: `${nameWithPerson}: part of ${nameOfBusiness}`, linesOfWorksheet: DIVISION_OF_DEDUCTION_LINES, figuredLineAmounts: divisionOfDeduction },
  ];
  return [
    { titleOfWorksheet: `${nameWithPerson}: Form 8829, line by line`, linesOfWorksheet: FORM_8829_LINES, figuredLineAmounts: form8829?.lines },
    { titleOfWorksheet: `${nameWithPerson}: Line 11 Worksheet`, linesOfWorksheet: line11WorksheetLines(taxReturnYear), figuredLineAmounts: form8829?.line11Worksheet },
    ...businessesInHome.flatMap(worksheetsOfOneBusiness),
  ];
}

export function worksheetsOfRental(figuredRentalProperty: RentalPropertyResult): WorksheetOfHomes[] {
  const jointVentureToShow = jointVentureLines(figuredRentalProperty);
  return [
    { titleOfWorksheet: `${figuredRentalProperty.label}: expenses shared with the home used for business`, linesOfWorksheet: expensesSharedWithHomeLines(figuredRentalProperty.expensesSharedWithHome || {}), figuredLineAmounts: figuredRentalProperty.expensesSharedWithHome },
    { titleOfWorksheet: `${figuredRentalProperty.label}: rental part of the expenses`, linesOfWorksheet: dividedExpenseWorksheetLines(figuredRentalProperty.expensesDividedByUse || {}), figuredLineAmounts: figuredRentalProperty.expensesDividedByUse },
    { titleOfWorksheet: `${figuredRentalProperty.label}: Pub. 527 Worksheet 5-1`, linesOfWorksheet: WORKSHEET_5_1_LINES, figuredLineAmounts: figuredRentalProperty.worksheet51 },
    { titleOfWorksheet: `${figuredRentalProperty.label}: Pub. 527 Line 2b Worksheet`, linesOfWorksheet: LINE_2B_WORKSHEET_LINES, figuredLineAmounts: figuredRentalProperty.line2bWorksheet },
    { titleOfWorksheet: `${figuredRentalProperty.label}: carried expenses, limited to the rent left`, linesOfWorksheet: CARRIED_EXPENSES_LINES, figuredLineAmounts: figuredRentalProperty.carriedExpensesWorksheet },
    { titleOfWorksheet: `${figuredRentalProperty.label}: qualified joint venture, each spouse's lines`, linesOfWorksheet: jointVentureToShow?.linesOfJointVenture || [], figuredLineAmounts: jointVentureToShow?.amountsOfJointVenture },
  ];
}

export function worksheetOfDividedInterestAndTaxes(onePropertyDivided: DividedInterestAndTaxes): WorksheetOfHomes {
  const { interestOfYear, taxesOfYear, percentInBusiness, percentInRental, percentInBusinessOrRental, directRealEstateTaxes, directTaxesInBusiness, typedForBusinessPeriod, interestInBusinessOrRental, taxesInBusinessOrRental, personalPartOfInterest, personalPartOfTaxes, isQualifiedHome } = onePropertyDivided;
  return {
    titleOfWorksheet: `${onePropertyDivided.nameOfProperty}: interest and taxes, divided with Schedule A${isQualifiedHome ? '' : ' (its personal interest is not deductible)'}`, linesOfWorksheet: DIVIDED_INTEREST_AND_TAXES_LINES,
    figuredLineAmounts: interestOfYear + taxesOfYear > 0 ? {
      interestOfYear, taxesOfYear, ...(percentInBusiness > 0 && percentInRental > 0 ? { percentInBusiness, percentInRental } : {}), percentInBusinessOrRental,
      ...(directRealEstateTaxes > 0 || typedForBusinessPeriod ? { directRealEstateTaxes, directTaxesInBusiness } : {}), ...typedForBusinessPeriod,
      interestInBusinessOrRental, taxesInBusinessOrRental, personalPartOfInterest, personalPartOfTaxes,
    } : undefined,
  };
}

export const renderWorksheetsOfHomes = (worksheetsToShow: WorksheetOfHomes[]): string => worksheetsToShow.map(({ titleOfWorksheet, linesOfWorksheet, figuredLineAmounts }) => renderFiguredWorksheet(titleOfWorksheet, linesOfWorksheet, figuredLineAmounts)).join('');
