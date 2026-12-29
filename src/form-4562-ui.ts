/**
 * The Depreciation and Amortization panel: the fields of an asset and of an amortized cost, and the working of Form 4562.
 * src/form4562.ts and src/amortization.ts figure every amount; nothing is figured here.
 */
import { amortizationRuleOfKind } from './amortization.js';
import { describeWorksheetLine, WorksheetLineShown } from './figured-worksheet-ui.js';
import type { Form4562AssetResult } from './form4562.js';
import type { DocListField } from './income-docs-ui.js';
import { hasOwnRecoveryPeriod, isDepreciationTypedForAsset, isListedProperty, isPassengerAutomobile } from './macrs-depreciation.js';
import type { DepreciableAssetRow, TaxYear } from './types.js';

const shownForAssets = (isShownForAsset: (depreciableAssetRow: DepreciableAssetRow) => boolean) => (rowOfList: Record<string, unknown>) => isShownForAsset(rowOfList as unknown as DepreciableAssetRow);
const isFiguredHere = shownForAssets(depreciableAssetRow => !isDepreciationTypedForAsset(depreciableAssetRow));
const usesAlternativeSystem = (depreciableAssetRow: DepreciableAssetRow) => ['alternativeElected', 'alternativeRequired'].includes(depreciableAssetRow.depreciationMethodChosen || '');

/** Form 4562, one row per asset; the 'usedIn' select is added by the panel with the current businesses and properties. */
export const DEPRECIABLE_ASSET_FIELDS: DocListField[] = [
  { key: 'description', label: 'What the asset is', kind: 'text' },
  { key: 'propertyKindForDepreciation', label: 'Kind of property', kind: 'select', changesFieldsShown: true, options: [
    ['', 'Equipment, furniture, buildings and everything not below'],
    ['passengerCar', 'Car, 6,000 pounds or less'], ['lightTruckOrVan', 'Truck or van, 6,000 pounds or less'],
    ['heavySportUtilityVehicle', 'Sport utility vehicle over 6,000 pounds'], ['otherListedProperty', 'Other listed property (boats, aircraft, cameras and other entertainment property)'],
    ['qualifiedImprovementProperty', 'Improvement inside a nonresidential building'], ['buildingSystemOrRoof', 'Roof, heating and cooling, fire protection, alarm or security system of a nonresidential building'],
    ['fruitOrNutTreeOrVine', 'Trees or vines bearing fruit or nuts'], ['computerSoftware', 'Computer software sold to the general public'],
    ['qualifiedProductionProperty', 'Factory building (qualified production property)'],
    ['methodNotBasedOnYears', 'Depreciated by units of production or another method not based on years (line 15)'], ['otherDepreciation', 'Other depreciation, such as property placed in service before 1987 (line 16)']],
  title: 'Cars, trucks, vans and entertainment property are listed property: they need more than 50% business use for the faster methods. The weight is the gross vehicle weight rating.' },
  { key: 'depreciationFiguredElsewhere', label: 'This year\'s depreciation, figured by you', kind: 'money', isShownFor: shownForAssets(isDepreciationTypedForAsset) },
  { key: 'recoveryPeriod', label: 'Recovery period (GDS)', kind: 'select', isShownFor: shownForAssets(depreciableAssetRow => !isDepreciationTypedForAsset(depreciableAssetRow) && !hasOwnRecoveryPeriod(depreciableAssetRow.propertyKindForDepreciation)), options: [['3', '3 years (breeding hogs, over-the-road tractors)'], ['5', '5 years (computers, office machinery, heavy trucks, breeding cattle, new farm machinery)'], ['7', '7 years (furniture, equipment, used farm machinery, grain bins, farm fences)'], ['10', '10 years (single purpose farm structures, boats and barges)'], ['15', '15 years (land improvements, drainage tile, paved lots)'], ['20', '20 years (farm buildings such as barns)'], ['25', '25 years (water utility property)'], ['27.5', '27.5 years (residential rental building)'], ['31.5', '31.5 years (nonresidential building placed in service before May 13, 1993)'], ['39', '39 years (nonresidential building)'], ['50', '50 years (railroad grading or tunnel bore)']] },
  { key: 'datePlacedInService', label: 'Date placed in service', kind: 'date', isShownFor: isFiguredHere, title: 'Trees and vines: the year they first bear fruit or nuts in a quantity worth selling. Leave it empty until then.' },
  { key: 'dateAcquired', label: 'Date acquired, if earlier (special allowance; trees and vines: date planted or grafted)', kind: 'date', isShownFor: isFiguredHere, title: 'Property acquired after January 19, 2025 gets the 100% special allowance; earlier acquisitions 40% in 2025 and 20% in 2026. Property acquired before September 28, 2017 gets none.' },
  { key: 'cost', label: 'Cost or other basis (buildings: without the land)', kind: 'money', isShownFor: isFiguredHere },
  { key: 'businessUsePercent', label: 'Business use % (empty: 100)', kind: 'number', isShownFor: isFiguredHere },
  { key: 'investmentUsePercent', label: 'Investment use % (to earn income outside a business)', kind: 'number', isShownFor: shownForAssets(isListedProperty) },
  { key: 'depreciationMethodChosen', label: 'Method', kind: 'select', changesFieldsShown: true, isShownFor: shownForAssets(depreciableAssetRow => !isDepreciationTypedForAsset(depreciableAssetRow) && depreciableAssetRow.propertyKindForDepreciation !== 'computerSoftware'), options: [['', 'The usual one for the property'], ['decliningBalance150', '150% declining balance, elected (3- to 10-year property)'], ['straightLine', 'Straight line over the same period, elected'], ['alternativeElected', 'Alternative system (ADS), elected'], ['alternativeRequired', 'Alternative system (ADS), required']], title: 'ADS is required for property used mostly outside the United States, for property of a farm that elected out of the uniform capitalization rules, and for buildings of a real property business that elected out of the business interest limit. An election covers every asset of the same class placed in service in the same year.' },
  { key: 'alternativeRecoveryYears', label: 'Years under ADS (empty: the usual years for buildings, vehicles and trees)', kind: 'number', stepOfNumberBox: 'any', isShownFor: shownForAssets(depreciableAssetRow => usesAlternativeSystem(depreciableAssetRow) || depreciableAssetRow.propertyKindForDepreciation === 'otherListedProperty'), title: 'The class life in Pub. 946 Appendix B: for example 10 years for office furniture, 5 for computers, 6 for copiers and heavy trucks, 20 for land improvements, and 12 for equipment with no class life.' },
  { key: 'section179Elected', label: 'This year\'s assets: cost elected under section 179 (line 6)', kind: 'money', isShownFor: isFiguredHere },
  { key: 'electOutOfSpecialAllowance', label: 'Elect not to claim the special depreciation allowance', kind: 'check', isShownFor: isFiguredHere },
  { key: 'electFortyPercentSpecialAllowance', label: '2025: elect 40% instead of 100% (60% for property with a long production period)', kind: 'check', isShownFor: isFiguredHere },
  { key: 'isLongProductionProperty', label: 'Property with a long production period, or a qualifying aircraft (higher special allowance rate)', kind: 'check', isShownFor: shownForAssets(depreciableAssetRow => ['', 'otherListedProperty'].includes(depreciableAssetRow.propertyKindForDepreciation || '')) },
  { key: 'electSpecialAllowanceWhenPlanted', label: 'Elect the special allowance for the year planted or grafted', kind: 'check', isShownFor: shownForAssets(depreciableAssetRow => depreciableAssetRow.propertyKindForDepreciation === 'fruitOrNutTreeOrVine') },
  { key: 'designatedProductionBasis', label: 'Part of the basis designated for the 100% allowance (building placed in service after July 4, 2025)', kind: 'money', isShownFor: shownForAssets(depreciableAssetRow => depreciableAssetRow.propertyKindForDepreciation === 'qualifiedProductionProperty'), title: 'Construction must have begun after January 19, 2025. Offices, lodging, parking, sales and research space don\'t count.' },
  { key: 'isIndianReservationProperty', label: 'On an Indian reservation and placed in service before 2022 (shorter recovery period)', kind: 'check', isShownFor: shownForAssets(depreciableAssetRow => !depreciableAssetRow.propertyKindForDepreciation || depreciableAssetRow.propertyKindForDepreciation === 'buildingSystemOrRoof') },
  { key: 'priorSection179', label: 'Earlier years\' assets: section 179 taken', kind: 'money', isShownFor: isFiguredHere },
  { key: 'priorSpecialAllowance', label: 'Earlier years\' assets: special allowance taken', kind: 'money', isShownFor: isFiguredHere },
  { key: 'unrecoveredBasisAtStart', label: 'After the 6th year: unrecovered basis on January 1 (empty: figured from the yearly limits)', kind: 'money', isShownFor: shownForAssets(isPassengerAutomobile), title: 'The cost less the depreciation, section 179 deduction and special allowance that would have been allowed with 100% business and investment use (Pub. 463).' },
  { key: 'convention', label: 'Earlier years\' assets other than buildings: convention that year', kind: 'select', isShownFor: isFiguredHere, options: [['half_year', 'Half-year'], ['mid_quarter', 'Mid-quarter']] },
  { key: 'adjustedBasisAtStart', label: 'Only after a casualty or a short tax year in an earlier year: adjusted basis of the business part on January 1 (else empty)', kind: 'money', isShownFor: isFiguredHere, title: 'From then on the percentage tables can\'t be used (Pub. 946). Enter what is left of the basis after all depreciation and basis changes.' },
  { key: 'recoveryYearsLeftAtStart', label: 'and the years left in the recovery period on January 1 (empty: as without the short year)', kind: 'number', stepOfNumberBox: 'any', isShownFor: isFiguredHere },
  { key: 'basisChangeThisYear', label: 'Change in the basis this year, such as repairs after a casualty (minus for a decrease)', kind: 'signed', isShownFor: isFiguredHere, title: 'A casualty in the Casualty panel that names this asset is counted by itself. Enter a new part or an improvement as an asset of its own.' },
];

const isAmortizationPeriodOpen = (rowOfList: Record<string, unknown>) => {
  const ruleOfKind = amortizationRuleOfKind(String(rowOfList.kindOfAmortizedCost || ''));
  return !!ruleOfKind && !ruleOfKind.monthsOfPeriod;
};

/** Form 4562 Part VI, one row per cost; the 'usedIn' select is added by the panel. */
export const AMORTIZED_COST_FIELDS: DocListField[] = [
  { key: 'description', label: 'What the cost is', kind: 'text' },
  { key: 'kindOfAmortizedCost', label: 'Kind of cost', kind: 'select', changesFieldsShown: true, options: [
    ['', 'Choose one'], ['section197Intangible', 'Goodwill, customer list, franchise, license, covenant not to compete or other intangible bought with a business (180 months)'],
    ['startupCosts', 'Business startup costs (up to $5,000 at once, the rest over 180 months)'], ['reforestationCosts', 'Reforestation costs (up to $10,000 at once, the rest over 84 months)'],
    ['leaseAcquisitionCosts', 'Cost of getting a lease (over the lease term)'], ['domesticResearch', 'Research in the United States paid after 2024, amortization elected (60 months or more)'],
    ['domesticResearchBefore2025', 'Research in the United States paid in 2022 to 2024 (5 years)'], ['foreignResearch', 'Research outside the United States (15 years)'],
    ['pollutionControlFacility', 'Certified pollution control facility (60 months, or 84)'], ['geologicalCosts', 'Geological and geophysical costs (24 months)'],
    ['optionalWriteOff', 'Costs written off over 3 or 10 years, or 60 months, to avoid alternative minimum tax (section 59(e))'], ['otherIntangible', 'Other intangible with a known life (patent or copyright bought by itself)']] },
  { key: 'costToAmortize', label: 'Whole cost, before any part deducted at once', kind: 'money' },
  { key: 'dateAmortizationBegins', label: 'Month amortization begins (reforestation, research and geological costs: a day in the year paid)', kind: 'date', title: 'Startup costs: the month the business began. An intangible: the month it was acquired, or the business began if later. Reforestation, research and geological costs begin in the middle of the year they were paid, which is worked out here.' },
  { key: 'monthsOfAmortization', label: 'Months it is amortized over', kind: 'number', isShownFor: isAmortizationPeriodOpen },
];

export const FORM_4562_FACT_FIELDS: DocListField[] = [
  { key: 'section179Carryover', label: 'Line 10: section 179 carried over from last year (last year\'s line 13)', kind: 'money' },
  { key: 'shortTaxYearFirstDay', label: 'Only if your tax year is shorter than 12 months: its first day', kind: 'date', title: 'For most people the tax year is the calendar year: leave both empty. A final return of someone who died this year is a short tax year.' },
  { key: 'shortTaxYearLastDay', label: 'and its last day', kind: 'date' },
];

const NAMES_OF_LINE_19: Record<string, string> = { a: '3-year property', b: '5-year property', c: '7-year property', d: '10-year property', e: '15-year property', f: '20-year property', g: 'Water utility property, 25 years' };
const NAMES_OF_LINE_19_BUILDINGS_2024: Record<string, string> = { h: 'Residential rental property', i: 'Nonresidential real property' };
const NAMES_OF_LINE_19_BUILDINGS: Record<string, string> = { h: 'Railroad grading or tunnel bore, 50 years', i: 'Residential rental property', j: 'Nonresidential real property', k: 'Qualified production property' };
const NAMES_OF_LINE_20: Record<string, string> = { a: 'ADS, class life', b: 'ADS, 12 years', c: 'ADS, 30 years', d: 'ADS, 40 years', e: 'ADS, 50 years' };

/** Form 4562 Parts I to V. The lines by class are the ones this return has. */
export function form4562WorksheetLines(taxReturnYear: TaxYear, isMarriedFilingSeparately: boolean, figuredFormLines: Record<string, number> | undefined): WorksheetLineShown[] {
  const linesByClass = Object.keys(figuredFormLines || {}).filter(keyOfLine => /^(19|20)[a-k]$/.test(keyOfLine)).sort();
  const sumOfClasses = (numberOfLine: string) => linesByClass.filter(keyOfLine => keyOfLine.startsWith(numberOfLine)).map(keyOfLine => `{${keyOfLine}}`).join(' + ') || undefined;
  const nameOfClass = (keyOfLine: string) => {
    const letterOfLine = keyOfLine.slice(2);
    if (keyOfLine.startsWith('20')) return NAMES_OF_LINE_20[letterOfLine];
    return NAMES_OF_LINE_19[letterOfLine] || (taxReturnYear === 2024 ? NAMES_OF_LINE_19_BUILDINGS_2024 : NAMES_OF_LINE_19_BUILDINGS)[letterOfLine];
  };
  return [
    describeWorksheetLine('1', 'Most that can be expensed under section 179'),
    describeWorksheetLine('2', 'Cost of section 179 property placed in service this year'),
    describeWorksheetLine('3', 'Cost above which that amount goes down'),
    describeWorksheetLine('4', 'Reduction', '{2} − {3}, not below zero'),
    describeWorksheetLine('5', isMarriedFilingSeparately ? 'Dollar limit, half for married filing separately' : 'Dollar limit', isMarriedFilingSeparately ? '({1} − {4}) ÷ 2, not below zero' : '{1} − {4}, not below zero'),
    describeWorksheetLine('29', 'Elected cost of listed property'),
    describeWorksheetLine('7', 'Listed property', '{29}'),
    describeWorksheetLine('8', 'Elected cost of all section 179 property'),
    describeWorksheetLine('9', 'Tentative deduction', 'the smaller of {5} and {8}'),
    describeWorksheetLine('10', 'Carried over from last year'),
    describeWorksheetLine('businessIncomeForSection179', 'Business income: wages, active businesses and farms with their business property sales, and Schedules K-1'),
    describeWorksheetLine('11', 'Business income limit', 'the smaller of {5} and {businessIncomeForSection179}'),
    describeWorksheetLine('12', 'Section 179 deduction', 'the smaller of {9} + {10} and {11}'),
    describeWorksheetLine('13', 'Carried to next year', '{9} + {10} − {12}'),
    describeWorksheetLine('14a', 'Special allowance for qualified property'),
    describeWorksheetLine('14b', 'Special allowance for plants bearing fruit and nuts'),
    describeWorksheetLine('14d', 'Special allowance for qualified production property'),
    describeWorksheetLine('14', taxReturnYear >= 2026 ? 'Special allowance, not listed property (lines 14a to 14d)' : 'Special allowance, not listed property', taxReturnYear >= 2026 ? '{14a} + {14b} + {14d}' : undefined),
    describeWorksheetLine('15', 'Property under a method not based on years'),
    describeWorksheetLine('16', 'Other depreciation, with computer software'),
    describeWorksheetLine('17', 'MACRS for assets of earlier years'),
    ...linesByClass.map(keyOfLine => describeWorksheetLine(keyOfLine, nameOfClass(keyOfLine))),
    describeWorksheetLine('19', 'This year\'s assets under GDS', sumOfClasses('19')),
    describeWorksheetLine('20', 'This year\'s assets under ADS', sumOfClasses('20')),
    describeWorksheetLine('25', 'Special allowance for listed property'),
    describeWorksheetLine('26', 'Listed property used more than 50% in a business'),
    describeWorksheetLine('27', 'Listed property used 50% or less in a business'),
    describeWorksheetLine('28', 'Listed property', '{25} + {26} + {27}'),
    describeWorksheetLine('21', 'Listed property (line 28)', '{28}'),
    describeWorksheetLine('22', 'Total depreciation', '{12} + {14} + {15} + {16} + {17} + {19} + {20} + {21}'),
  ];
}

const FORMULAS_OF_ONE_YEAR = [
  '({adjustedBasisBeforeYear} + {basisChangeInYear}) × {yearlyDepreciationRate} × {monthsInService} ÷ 12',
  '({adjustedBasisBeforeYear} + {basisChangeInYear}) × {yearlyDepreciationRate}',
  '{adjustedBasisBeforeYear} × {yearlyDepreciationRate} × {monthsInService} ÷ 12',
  '{adjustedBasisBeforeYear} × {yearlyDepreciationRate}',
  '{basisForDepreciation} × {percentFromTable} × {monthsInService} ÷ 12',
  '{basisForDepreciation} × {percentFromTable}',
];

/** One asset, from its cost to this year's deduction. */
export const DEPRECIABLE_ASSET_LINES: WorksheetLineShown[] = [
  describeWorksheetLine('depreciationEntered', 'Depreciation you entered'),
  describeWorksheetLine('costOfAsset', 'Cost or other basis'),
  describeWorksheetLine('percentOfUse', 'Business and investment use', undefined, 'percent'),
  describeWorksheetLine('basisInBusiness', 'Business part of the basis', '{costOfAsset} × {percentOfUse}'),
  describeWorksheetLine('section179InBasis', 'Section 179 cost taken off the basis'),
  describeWorksheetLine('section179Deducted', 'Section 179 deduction this year'),
  describeWorksheetLine('designatedBasis', 'Basis designated as qualified production property'),
  describeWorksheetLine('basisForAllowance', 'Basis for the special allowance', ['the smaller of {basisInBusiness} and {designatedBasis}', '{basisInBusiness} − {section179InBasis}']),
  describeWorksheetLine('percentOfAllowance', 'Special allowance rate', undefined, 'percent'),
  describeWorksheetLine('yearlyLimitForAutomobile', 'Yearly limit for this automobile'),
  describeWorksheetLine('monthsInTaxYear', 'Months in the tax year', undefined, 'number'),
  describeWorksheetLine('limitForBusinessUse', 'Limit for this use', ['{yearlyLimitForAutomobile} × {percentOfUse} × {monthsInTaxYear} ÷ 12', '{yearlyLimitForAutomobile} × {percentOfUse}']),
  describeWorksheetLine('allowanceBeforeLimit', 'Special allowance before the limit', '{basisForAllowance} × {percentOfAllowance}'),
  describeWorksheetLine('allowanceInBasis', 'Special allowance taken off the basis', ['the smaller of {allowanceBeforeLimit} and {limitForBusinessUse} − {section179Deducted}, not below zero', '{basisForAllowance} × {percentOfAllowance}']),
  describeWorksheetLine('allowanceThisYear', 'Special allowance this year'),
  describeWorksheetLine('basisForDepreciation', 'Basis for depreciation', '{basisInBusiness} − {section179InBasis} − {allowanceInBasis}, not below zero'),
  describeWorksheetLine('unrecoveredBasis', 'Unrecovered basis on January 1, as if all use were business'),
  describeWorksheetLine('percentFromTable', 'Percentage from the Pub. 946 table', undefined, 'percent'),
  describeWorksheetLine('adjustedBasisBeforeYear', 'Adjusted basis at the start'),
  describeWorksheetLine('basisChangeInYear', 'Change in the basis this year'),
  describeWorksheetLine('recoveryYearsLeft', 'Years left in the recovery period', undefined, 'number'),
  describeWorksheetLine('yearlyDepreciationRate', 'Rate: declining balance, or straight line over the years left if higher', undefined, 'percent'),
  describeWorksheetLine('monthsOfPeriod', 'Months in the whole period', undefined, 'number'),
  describeWorksheetLine('monthsThisYear', 'Months this year', undefined, 'number'),
  describeWorksheetLine('monthsInService', 'Months counted this year', undefined, 'number'),
  describeWorksheetLine('depreciationBeforeLimit', 'Depreciation before the limit', [...FORMULAS_OF_ONE_YEAR, '{unrecoveredBasis} × {percentOfUse}']),
  describeWorksheetLine('depreciationThisYear', 'Depreciation this year', [
    'the smaller of {depreciationBeforeLimit} and {limitForBusinessUse} − {section179Deducted} − {allowanceThisYear}, not below zero',
    'the smaller of {depreciationBeforeLimit} and {limitForBusinessUse}', '{basisForDepreciation} ÷ {monthsOfPeriod} × {monthsThisYear}', ...FORMULAS_OF_ONE_YEAR]),
  describeWorksheetLine('adjustedBasisAfterYear', 'Adjusted basis after this year', ['{adjustedBasisBeforeYear} + {basisChangeInYear} − {depreciationThisYear}', '{adjustedBasisBeforeYear} − {depreciationThisYear}']),
  describeWorksheetLine('totalForAsset', 'Deducted for this asset', ['{section179Deducted} + {allowanceThisYear} + {depreciationThisYear}', '{section179Deducted} + {allowanceThisYear}']),
];

const NAMES_OF_CONVENTIONS = { half_year: 'half-year convention', mid_quarter: 'mid-quarter convention', mid_month: 'mid-month convention' };
/** "Desk: 200 DB over 7 years, half-year convention (line 19c)". */
export function titleOfAssetWorksheet(figuredDepreciableAsset: Form4562AssetResult): string {
  const methodAndPeriod = !figuredDepreciableAsset.nameOfMethod || figuredDepreciableAsset.yearsOfRecoveryPeriod <= 0 ? '' : figuredDepreciableAsset.workingOfAsset.monthsOfPeriod !== undefined ? `: straight line over ${figuredDepreciableAsset.workingOfAsset.monthsOfPeriod} months`
    : `: ${figuredDepreciableAsset.nameOfMethod} over ${figuredDepreciableAsset.yearsOfRecoveryPeriod} years, ${NAMES_OF_CONVENTIONS[figuredDepreciableAsset.convention]}`;
  return `${figuredDepreciableAsset.description}${methodAndPeriod} (line ${figuredDepreciableAsset.formLineOfAsset})`;
}

/** Part VI in total; from 2026 Form 4562-B. */
export const amortizationTotalLines = (taxReturnYear: TaxYear): WorksheetLineShown[] => {
  const [lineBegunThisYear, lineBegunBefore, lineOfTotal] = taxReturnYear >= 2026 ? ['1', '2', '3'] : ['42', '43', '44'];
  return [
    describeWorksheetLine(lineBegunThisYear, `Amortization of costs that begins in ${taxReturnYear}`),
    describeWorksheetLine(lineBegunBefore, `Amortization of costs that began before ${taxReturnYear}`),
    describeWorksheetLine(lineOfTotal, 'Total amortization', `{${lineBegunThisYear}} + {${lineBegunBefore}}`),
  ];
};

/** One amortized cost. */
export const AMORTIZED_COST_LINES: WorksheetLineShown[] = [
  describeWorksheetLine('costToAmortize', 'Cost'),
  describeWorksheetLine('largestDeductionAtOnce', 'Most that can be deducted at once'),
  describeWorksheetLine('costsBeforeReduction', 'Costs above which that amount goes down'),
  describeWorksheetLine('costsOverLimit', 'Costs over that', '{costToAmortize} − {costsBeforeReduction}, not below zero'),
  describeWorksheetLine('mostDeductedAtOnce', 'Limit on the part deducted at once', '{largestDeductionAtOnce} − {costsOverLimit}, not below zero'),
  describeWorksheetLine('deductedAtOnce', 'Deducted at once, in the first year', 'the smaller of {costToAmortize} and {mostDeductedAtOnce}'),
  describeWorksheetLine('amortizableAmount', 'Amount to amortize', ['{costToAmortize} − {deductedAtOnce}', '{costToAmortize}']),
  describeWorksheetLine('monthsOfPeriod', 'Months in the whole period', undefined, 'number'),
  describeWorksheetLine('monthsThisYear', 'Months this year', undefined, 'number'),
  describeWorksheetLine('amortizationThisYear', 'Amortization this year', '{amortizableAmount} ÷ {monthsOfPeriod} × {monthsThisYear}'),
  describeWorksheetLine('deductionThisYear', 'Deducted this year', '{deductedAtOnce} + {amortizationThisYear}'),
];
