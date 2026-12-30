/**
 * Form 4562, Depreciation: Part I (section 179), Part II (special depreciation allowance and other depreciation), Part III
 * (MACRS under GDS and ADS), line 22 and Part V (listed property). Part VI, amortization, is in src/amortization.ts, and
 * the MACRS method, percentage and deduction of one asset in src/macrs-depreciation.ts. What one asset's basis and earlier
 * deductions are is in src/depreciable-asset-history.ts, with the special allowance rates, and what each kind of property
 * can have in src/depreciable-property-kinds.ts.
 *
 * Sources, read 2026-12-23:
 * - Instructions for Form 4562 (2024, 2025; the 2026 instructions are not out, and the draft found is the 2025 one):
 *   section 179 limits $1,220,000 / $3,050,000 (2024) and $2,500,000 / $4,000,000 (2025), the separate return half,
 *   line 11 business income limit and line 13 carryover; the special depreciation allowance: 60% for 2024; for 2025
 *   100% for property acquired after January 19, 2025 (40% by election) and 40% for property acquired before
 *   January 20, 2025; the mid-quarter convention
 *   (more than 40% of the year's depreciable bases placed in service in the last 3 months).
 * - Rev. Proc. 2026-15 section 2.02, the 2026 Instructions for Form 2106 (line 31 note) and IRC 168(k)(6)(A)(v) before
 *   P.L. 119-21 (read 2026-12-26): property acquired after September 27, 2017 and before January 20, 2025, and placed
 *   in service in 2026, gets 20%. The 2025 instructions' "placed in service before January 1, 2026" is only the limit
 *   of that year's 40% rate.
 * - Property acquired before September 28, 2017 (read 2026-12-26): the 2024 and 2025 instructions give the allowance only
 *   to "certain qualified property acquired after September 27, 2017"; P.L. 115-97 section 13201(h) applies the present
 *   IRC 168(k) only to property acquired after that day (not later than its written binding contract), and the older
 *   allowance ended for property placed in service after 2019 (2020 with a long production period). So the rate is 0.
 * - Rev. Proc. 2025-32 section 4.24: 2026 section 179 limit $2,560,000, reduced above $4,090,000.
 * - Pub. 225 (2026) Table 7-1 and chapter 7: farm recovery periods (new farm machinery 5 years, used 7, single purpose
 *   agricultural structures 10, drainage tile 15, farm buildings 20, breeding hogs 3), the 200% declining balance method
 *   for 3- to 10-year farm property placed in service after 2017 (150% for 15- and 20-year property, as Tables A-1 to A-5
 *   have it), and drainage tile among the property that can qualify for the section 179 deduction.
 * - Pub. 946 (2025) chapter 4, Sale or Other Disposition Before the Recovery Period Ends (read 2026-12-25, with Form
 *   4797): the year of sale gets half a year's depreciation (half-year convention), 12.5%, 37.5%, 62.5% or 87.5% by the
 *   quarter of sale (mid-quarter), or the months in service with half a month for the month of sale (mid-month);
 *   property placed in service and disposed of in the same year gets none and is not in the mid-quarter test.
 * - Pub. 946 (2024, 2025) Appendix A Tables A-1 (half-year), A-2 to A-5 (mid-quarter), A-6 (27.5 years, mid-month) and
 *   A-7a (39 years, mid-month); section 179 business income limit (wages count; figured without the section 179
 *   deduction and the self-employment tax deduction); property expensed under section 179 is left out of the
 *   mid-quarter test.
 *
 * Read 2026-12-29:
 * - Instructions for Form 4562 (2024) and (2025), lines 14 to 20 and Part V: long production period property and certain
 *   aircraft get 80% in 2024, and in 2025 60% when acquired before January 20, 2025 or by election; specified plants in
 *   the year planted; qualified production property placed in service after July 4, 2025; no allowance for property that
 *   must be depreciated under ADS, or for listed property used 50% or less in a qualified business use.
 * - Instructions for Form 2106 (2026), line 31, and Rev. Proc. 2026-15: 40% in 2026 for long production period property
 *   acquired before January 20, 2025.
 * - Form 4562 for 2026 (draft created 12/14/26): lines 14a to 14d, 19g to 19k and 20a to 20e.
 * - Pub. 946 (2024) and (2025) chapter 2 (qualified section 179 real property; sport utility vehicles; "Section 1231 gains
 *   (or losses)" and a partner's share of business income in the business income limit) and chapter 5 (listed property:
 *   the more-than-50% test, straight line over the ADS period below it, passenger automobile limits, deductions after the
 *   recovery period).
 * - Rev. Proc. 2019-13: after a 100% allowance held down by the automobile limit, the tables are applied to what is left.
 */
import { dollarsAndCents } from './amount-text.js';
import { isAmountEntered } from './entered-amounts.js';
import {
  AssetEventsOfYear, assetHistoryInYear, automobileLimitOfYear, DeductionsOfNewAsset, DepreciableAssetHistory, FULL_SPECIAL_ALLOWANCE_ACQUIRED_AFTER, isAllowanceElectedWhenPlanted, NO_ASSET_EVENTS,
  SPECIAL_ALLOWANCE_ACQUIRED_AFTER, specialAllowanceRate, waitsForEndOfRecoveryPeriod,
} from './depreciable-asset-history.js';
import { isComputerSoftware, isDepreciationTypedForAsset, isListedAndNotMostlyBusiness, isListedProperty, isPassengerAutomobile, percentsOfUse, rulesOfPropertyKind } from './depreciable-property-kinds.js';
import {
  DepreciationConvention, depreciationMethodOfAsset, monthsInShortTaxYear, nameOfDepreciationMethod, PERSONAL_PROPERTY_PERIODS, propertyClassOfAsset, SOFTWARE_AMORTIZATION_MONTHS, usesMidMonthConvention,
} from './macrs-depreciation.js';
import { SPORT_UTILITY_VEHICLE_SECTION_179_LIMIT } from './passenger-automobile-limits.js';
import { DepreciableAssetRow, TaxYear } from './types.js';

const r2 = (n: number) => Math.round(n * 100) / 100;
const amount = (v: unknown) => Math.max(0, Number(v) || 0);
const yearOf = (d?: string) => Number((d || '').slice(0, 4)) || 0;
const monthOf = (d?: string) => Number((d || '').slice(5, 7)) || 1;

/** Form 4562 lines 1 and 3. */
export const SECTION_179_LIMITS: Record<TaxYear, { maximum: number; phaseoutThreshold: number }> = {
  2024: { maximum: 1220000, phaseoutThreshold: 3050000 },
  2025: { maximum: 2500000, phaseoutThreshold: 4000000 },
  2026: { maximum: 2560000, phaseoutThreshold: 4090000 },
};

export interface Form4562AssetResult {
  id: number;
  description: string;
  usedIn: string;
  placedInServiceThisYear: boolean;
  businessBasis: number;
  section179Elected: number;
  section179Deduction: number; // share of line 12
  specialAllowance: number; // line 14, or line 25 for listed property
  macrsBasis: number; // basis for depreciation (column (c))
  convention: DepreciationConvention;
  tablePercent: number;
  macrsDepreciation: number; // line 15, 16, 17, 19, 20, 26 or 27
  total: number;
  /** The form line the depreciation is on: '17', '19c', '20a', '26', '27', '15' or '16'. */
  formLineOfAsset: string;
  /** "200 DB", "150 DB" or "S/L", and the recovery period, for column (f) and (d) and for the alternative minimum tax. */
  nameOfMethod: string;
  yearsOfRecoveryPeriod: number;
  /** The numbers behind the depreciation, for the working. */
  workingOfAsset: Record<string, number>;
}

export interface Form4562Result {
  /** Parts I to V by line: 1-13, 14 (and 14a, 14b, 14d in 2026), 15-17, 19 and 20 in total and by letter, 21, 22, 25-29. */
  lines: Record<string, number>;
  midQuarterConvention: boolean;
  assets: Form4562AssetResult[];
  /** Line 22 by activity ('business:<id>' or 'rental:<id>'). */
  byActivity: Record<string, number>;
  notes: string[];
}

export interface Form4562Input {
  year: TaxYear;
  assets: DepreciableAssetRow[];
  section179Carryover: number;
  marriedFilingSeparately: boolean;
  /**
   * Line 11 income: wages plus the net profit of the trades or businesses actively conducted, for the given depreciation
   * and allowances of each activity ('business:<id>'), the section 179 deduction left out. Without it the income limit
   * isn't applied.
   */
  businessIncomeAfterDepreciation?: (depreciationBesidesSection179: Record<string, number>) => number;
  /** Sales, total losses, casualties and the dates of a short tax year. */
  assetEventsOfYear?: AssetEventsOfYear;
}

/** The letter of lines 19 and 20 for property placed in service this year. */
function lineOfNewAsset(depreciableAssetRow: DepreciableAssetRow, taxReturnYear: TaxYear, isAlternativeSystem: boolean, yearsOfRecoveryPeriod: number): string {
  const propertyClassUnderGds = propertyClassOfAsset(depreciableAssetRow);
  const isMidMonth = usesMidMonthConvention(depreciableAssetRow);
  if (isAlternativeSystem) {
    if (yearsOfRecoveryPeriod === 50 && taxReturnYear >= 2025) return '20e';
    if (isMidMonth && yearsOfRecoveryPeriod === 30) return '20c';
    if (isMidMonth && yearsOfRecoveryPeriod === 40) return '20d';
    return yearsOfRecoveryPeriod === 12 ? '20b' : '20a';
  }
  if (rulesOfPropertyKind(depreciableAssetRow).specialAllowanceRule === 'designatedBasis' && taxReturnYear >= 2026) return '19k';
  const letterOfClass: Record<string, string> = { '3': 'a', '5': 'b', '7': 'c', '10': 'd', '15': 'e', '20': 'f', '25': 'g' };
  if (letterOfClass[propertyClassUnderGds]) return `19${letterOfClass[propertyClassUnderGds]}`;
  if (taxReturnYear === 2024) return propertyClassUnderGds === '27.5' ? '19h' : propertyClassUnderGds === '50' ? '19' : '19i';
  return propertyClassUnderGds === '50' ? '19h' : propertyClassUnderGds === '27.5' ? '19i' : '19j';
}

const QUALIFIED_PRODUCTION_PROPERTY_PLACED_AFTER = '2025-07-04';

/**
 * Figures Form 4562 for every asset entered.
 *
 * The section 179 deduction of an automobile and its other depreciation share one yearly limit, so the business income for
 * line 11 depends on the deduction it limits. The steps of Pub. 946 (2025) chapter 2, "Two different taxable income limits"
 * (Regulations section 1.179-2(c)(5)), are used for it: the income without either deduction, a hypothetical section 179
 * deduction, the other depreciation that goes with it, and the real section 179 deduction from the income after that
 * depreciation. The source has them for two limits on taxable income; using them here is the agent's reading, 2026-12-30.
 */
export function computeForm4562(form4562InputFacts: Form4562Input): Form4562Result {
  const { businessIncomeAfterDepreciation } = form4562InputFacts;
  if (!businessIncomeAfterDepreciation) return figureForm4562(form4562InputFacts);
  const incomeAfterDepreciationOf = (figuredForm4562Result: Form4562Result, isAssetCounted: (figuredAssetFound: Form4562AssetResult) => boolean) => {
    const depreciationBesidesSection179: Record<string, number> = {};
    figuredForm4562Result.assets.forEach(figuredAssetFound => {
      depreciationBesidesSection179[figuredAssetFound.usedIn] = r2((depreciationBesidesSection179[figuredAssetFound.usedIn] || 0) + (isAssetCounted(figuredAssetFound) ? figuredAssetFound.specialAllowance + figuredAssetFound.macrsDepreciation : 0));
    });
    return businessIncomeAfterDepreciation(depreciationBesidesSection179);
  };
  const formWithoutIncomeLimit = figureForm4562(form4562InputFacts);
  const automobilesWithSection179 = form4562InputFacts.assets.filter(depreciableAssetRow => isPassengerAutomobile(depreciableAssetRow) && amount(depreciableAssetRow.section179Elected) > 0).map(depreciableAssetRow => depreciableAssetRow.id);
  const incomeWithoutThoseAutomobiles = incomeAfterDepreciationOf(formWithoutIncomeLimit, figuredAssetFound => !automobilesWithSection179.includes(figuredAssetFound.id));
  if (automobilesWithSection179.length === 0) return figureForm4562(form4562InputFacts, incomeWithoutThoseAutomobiles);
  const formWithHypotheticalDeduction = figureForm4562(form4562InputFacts, incomeWithoutThoseAutomobiles);
  return figureForm4562(form4562InputFacts, incomeAfterDepreciationOf(formWithHypotheticalDeduction, () => true));
}

function figureForm4562(form4562InputFacts: Form4562Input, businessIncomeForLimit?: number): Form4562Result {
  const { year: taxReturnYear, assetEventsOfYear = NO_ASSET_EVENTS } = form4562InputFacts;
  const { shortTaxYear } = assetEventsOfYear;
  const notes: string[] = [];
  const nameOfAsset = (depreciableAssetRow: DepreciableAssetRow) => depreciableAssetRow.description || `asset ${depreciableAssetRow.id}`;
  /** The history before this year's own deductions. */
  const historyByAsset: Record<number, DepreciableAssetHistory> = {};
  form4562InputFacts.assets.forEach(depreciableAssetRow => { historyByAsset[depreciableAssetRow.id] = assetHistoryInYear(depreciableAssetRow, taxReturnYear, assetEventsOfYear); });
  const isPlacedInService = (depreciableAssetRow: DepreciableAssetRow) => historyByAsset[depreciableAssetRow.id].isInService;
  const dateSoldThisYear = (depreciableAssetRow: DepreciableAssetRow) => historyByAsset[depreciableAssetRow.id].dateDisposedThisYear;
  const isPlantAllowanceYear = (depreciableAssetRow: DepreciableAssetRow) => isAllowanceElectedWhenPlanted(depreciableAssetRow) && yearOf(depreciableAssetRow.dateAcquired) === taxReturnYear && !dateSoldThisYear(depreciableAssetRow);
  const isWaitingToBearFruit = (depreciableAssetRow: DepreciableAssetRow) => isAllowanceElectedWhenPlanted(depreciableAssetRow) && !isPlacedInService(depreciableAssetRow) && !isPlantAllowanceYear(depreciableAssetRow) && amount(depreciableAssetRow.cost) > 0;
  const rows = form4562InputFacts.assets.filter(depreciableAssetRow => (isDepreciationTypedForAsset(depreciableAssetRow) ? amount(depreciableAssetRow.depreciationFiguredElsewhere) > 0 : amount(depreciableAssetRow.cost) > 0 && (isPlacedInService(depreciableAssetRow) || isPlantAllowanceYear(depreciableAssetRow))));
  const plantsNotYetBearing = form4562InputFacts.assets.filter(isWaitingToBearFruit);
  plantsNotYetBearing.forEach(depreciableAssetRow => {
    const { specialAllowanceTakenBefore, adjustedBasisBeforeYear, isPlantAllowanceNeeded } = historyByAsset[depreciableAssetRow.id];
    notes.push(isPlantAllowanceNeeded ? `Form 4562: ${nameOfAsset(depreciableAssetRow)}: enter the special allowance taken in the year planted or grafted, and that year in the date acquired. Its other depreciation starts in the year it first bears fruit or nuts worth selling.`
      : `Form 4562: nothing is deducted this year for ${nameOfAsset(depreciableAssetRow)}. ${dollarsAndCents(specialAllowanceTakenBefore)} was the special allowance of the year planted or grafted; the other ${dollarsAndCents(adjustedBasisBeforeYear)} is depreciated from the year it first bears fruit or nuts worth selling, which is its date placed in service.`);
  });
  const skipped = form4562InputFacts.assets.length - rows.length - plantsNotYetBearing.length;
  if (skipped > 0) notes.push(`Form 4562: ${skipped} asset(s) without a cost or a date placed in service on or before this year are left out.`);
  const period = propertyClassOfAsset;
  const isPersonal = (depreciableAssetRow: DepreciableAssetRow) => !usesMidMonthConvention(depreciableAssetRow) && rulesOfPropertyKind(depreciableAssetRow).depreciationSystem === 'macrs';
  const businessBasis = (depreciableAssetRow: DepreciableAssetRow) => historyByAsset[depreciableAssetRow.id].unadjustedBusinessBasis;
  const placedAndSoldThisYear = (depreciableAssetRow: DepreciableAssetRow) => yearOf(depreciableAssetRow.datePlacedInService) === taxReturnYear && !!dateSoldThisYear(depreciableAssetRow);
  const thisYear = rows.filter(depreciableAssetRow => !isDepreciationTypedForAsset(depreciableAssetRow) && yearOf(depreciableAssetRow.datePlacedInService) === taxReturnYear && !placedAndSoldThisYear(depreciableAssetRow));
  /** What can still be deducted at once on this year's asset: its cost less an allowance taken when planted and a casualty this year. */
  const basisLeftForDeductions = (depreciableAssetRow: DepreciableAssetRow) => r2(historyByAsset[depreciableAssetRow.id].adjustedBasisBeforeYear + Math.min(0, historyByAsset[depreciableAssetRow.id].basisChangeThisYear));

  /** Used 50% or less for business, with no kind chosen: the filer hasn't said whether it is listed property. */
  const mayBeListedProperty = (depreciableAssetRow: DepreciableAssetRow) => !depreciableAssetRow.propertyKindForDepreciation && !depreciableAssetRow.isNotListedProperty && isPersonal(depreciableAssetRow) && percentsOfUse(depreciableAssetRow).percentInBusiness <= 50;
  // The special allowance rate of each asset placed in service this year; 0 without the allowance.
  const specialAllowanceRateByAsset: Record<number, number> = {};
  rows.forEach(depreciableAssetRow => {
    const isPlacedThisYear = thisYear.includes(depreciableAssetRow);
    if (isPlantAllowanceYear(depreciableAssetRow)) specialAllowanceRateByAsset[depreciableAssetRow.id] = specialAllowanceRate(taxReturnYear, depreciableAssetRow.dateAcquired || '', !!depreciableAssetRow.electFortyPercentSpecialAllowance);
    if (!isPlacedThisYear || isPlantAllowanceYear(depreciableAssetRow) || depreciableAssetRow.electOutOfSpecialAllowance || isAllowanceElectedWhenPlanted(depreciableAssetRow)) return; // plants: taken in the year planted
    const { specialAllowanceRule } = rulesOfPropertyKind(depreciableAssetRow);
    if (specialAllowanceRule === 'designatedBasis') {
      if ((depreciableAssetRow.datePlacedInService || '') > QUALIFIED_PRODUCTION_PROPERTY_PLACED_AFTER) specialAllowanceRateByAsset[depreciableAssetRow.id] = 1;
      else notes.push(`Form 4562 line 14: ${nameOfAsset(depreciableAssetRow)} was placed in service before July 5, 2025, so it gets no allowance for qualified production property.`);
      return;
    }
    if (specialAllowanceRule === 'notAllowed' || (specialAllowanceRule === 'byPropertyClass' && !isPersonal(depreciableAssetRow))) return;
    if (depreciableAssetRow.depreciationMethodChosen === 'alternativeRequired' || isListedAndNotMostlyBusiness(depreciableAssetRow)) return;
    if (mayBeListedProperty(depreciableAssetRow)) {
      notes.push(`Form 4562 line 14: ${nameOfAsset(depreciableAssetRow)} is used 50% or less for business. A vehicle, a boat, an aircraft or property used for entertainment then can't have the special allowance and is depreciated by the straight line method; other equipment can. No allowance is taken until you say which it is: choose its kind of property, or check that it isn't one of these.`);
      return;
    }
    if (depreciableAssetRow.dateAcquired && depreciableAssetRow.dateAcquired <= SPECIAL_ALLOWANCE_ACQUIRED_AFTER) notes.push(`Form 4562 line 14: ${nameOfAsset(depreciableAssetRow)} was acquired before September 28, 2017, so it gets no special depreciation allowance.`);
    specialAllowanceRateByAsset[depreciableAssetRow.id] = specialAllowanceRate(taxReturnYear, depreciableAssetRow.dateAcquired || depreciableAssetRow.datePlacedInService || '', !!depreciableAssetRow.electFortyPercentSpecialAllowance, !!depreciableAssetRow.isLongProductionProperty);
  });
  const specialAllowanceRateOf = (depreciableAssetRow: DepreciableAssetRow) => specialAllowanceRateByAsset[depreciableAssetRow.id] || 0;
  const monthsShareOfYear = shortTaxYear ? monthsInShortTaxYear(shortTaxYear) / 12 : 1;
  const automobileLimitForUse = (depreciableAssetRow: DepreciableAssetRow) => {
    const automobileLimitForYear = isPassengerAutomobile(depreciableAssetRow) ? automobileLimitOfYear(depreciableAssetRow, taxReturnYear, specialAllowanceRateOf(depreciableAssetRow) > 0) : undefined;
    return automobileLimitForYear === undefined ? Infinity : r2(automobileLimitForYear * percentsOfUse(depreciableAssetRow).ofBusinessOrIncome / 100 * monthsShareOfYear);
  };

  // Section 179 property: this year's 3- to 10-year property of a business, farm or employee (not lodging such as a
  // residential rental, IRC 50(b)(2)), a farm's 15-year property (drainage tile, Pub. 225), qualified improvement
  // property, building systems and roofs, and software, used more than 50% for business.
  const isTradeOrBusiness = (usedIn?: string) => /^(business|farm|employee):/.test(usedIn || '');
  const hasSection179Class = (depreciableAssetRow: DepreciableAssetRow) => {
    const { section179Rule } = rulesOfPropertyKind(depreciableAssetRow);
    return section179Rule === 'allowed' || (section179Rule === 'byPropertyClass' && (['3', '5', '7', '10'].includes(period(depreciableAssetRow)) || (period(depreciableAssetRow) === '15' && (depreciableAssetRow.usedIn || '').startsWith('farm:'))));
  };
  const section179Eligible = (depreciableAssetRow: DepreciableAssetRow) => hasSection179Class(depreciableAssetRow) && isTradeOrBusiness(depreciableAssetRow.usedIn) && percentsOfUse(depreciableAssetRow).percentInBusiness > 50;
  const costForSection179 = (depreciableAssetRow: DepreciableAssetRow) => r2(amount(depreciableAssetRow.cost) * percentsOfUse(depreciableAssetRow).percentInBusiness / 100);
  const lines: Record<string, number> = {};
  const limits = SECTION_179_LIMITS[taxReturnYear];
  lines['1'] = limits.maximum;
  lines['2'] = r2(thisYear.filter(section179Eligible).reduce((t, depreciableAssetRow) => t + costForSection179(depreciableAssetRow), 0));
  lines['3'] = limits.phaseoutThreshold;
  lines['4'] = r2(Math.max(0, lines['2'] - lines['3']));
  lines['5'] = r2(Math.max(0, lines['1'] - lines['4']) * (form4562InputFacts.marriedFilingSeparately ? 0.5 : 1));
  const elected: Record<number, number> = {};
  thisYear.forEach(a => {
    const want = amount(a.section179Elected);
    if (want <= 0) return;
    if (!section179Eligible(a)) {
      notes.push(`Form 4562: ${nameOfAsset(a)} can't be expensed under section 179 (only 3- to 10-year property, software, qualified improvement property, and roofs and building systems of a nonresidential building, of a business or farm, and a farm's 15-year property, used more than 50% for business); the election is ignored.`);
      return;
    }
    const isHeavyVehicle = rulesOfPropertyKind(a).section179Cap === 'heavySportUtilityVehicle';
    const mostForVehicle = isHeavyVehicle ? SPORT_UTILITY_VEHICLE_SECTION_179_LIMIT[taxReturnYear] : automobileLimitForUse(a);
    if (Math.min(want, costForSection179(a)) > mostForVehicle) notes.push(`Form 4562 Part I: at most ${dollarsAndCents(mostForVehicle)} of the cost of ${nameOfAsset(a)} can be expensed, because of the limit for ${isHeavyVehicle ? 'sport utility vehicles' : 'passenger automobiles'}.`);
    if (Math.min(want, costForSection179(a), mostForVehicle) > basisLeftForDeductions(a)) notes.push(`Form 4562 Part I: at most ${dollarsAndCents(basisLeftForDeductions(a))} of the cost of ${nameOfAsset(a)} can be expensed: the rest was deducted as the allowance of the year planted, or lost or paid for by insurance in a casualty this year.`);
    elected[a.id] = Math.min(want, costForSection179(a), mostForVehicle, basisLeftForDeductions(a));
  });
  lines['29'] = r2(thisYear.filter(isListedProperty).reduce((t, depreciableAssetRow) => t + (elected[depreciableAssetRow.id] || 0), 0));
  lines['7'] = lines['29'];
  lines['8'] = r2(Object.values(elected).reduce((t, v) => t + v, 0));
  lines['9'] = Math.min(lines['5'], lines['8']);
  lines['10'] = r2(amount(form4562InputFacts.section179Carryover));
  if (businessIncomeForLimit !== undefined) lines.businessIncomeForSection179 = r2(Math.max(0, businessIncomeForLimit));
  lines['11'] = businessIncomeForLimit === undefined ? lines['5'] : Math.min(lines['5'], lines.businessIncomeForSection179);
  lines['12'] = Math.min(r2(lines['9'] + lines['10']), lines['11']);
  lines['13'] = r2(lines['9'] + lines['10'] - lines['12']);
  if (lines['13'] > 0) notes.push(`Form 4562 line 13: ${dollarsAndCents(lines['13'])} of section 179 deduction is carried to next year (business income limit or dollar limit).`);
  // Each asset's basis is reduced by its share of line 9 (the elected cost within the dollar limit), even when the
  // business income limit carries part of it over.
  const basisReduction = (id: number) => (lines['8'] > 0 ? r2((elected[id] || 0) * lines['9'] / lines['8']) : 0);
  // Line 12 shared among this year's expensed assets by their line 9 shares (with last year's carryover); with no asset
  // expensed this year, the carryover goes to the first business asset.
  const section179DeductionByAsset: Record<number, number> = {};
  const line9Total = rows.reduce((t, depreciableAssetRow) => t + basisReduction(depreciableAssetRow.id), 0);
  if (lines['12'] > 0) {
    const holders = line9Total > 0 ? rows.filter(depreciableAssetRow => basisReduction(depreciableAssetRow.id) > 0) : rows.filter(depreciableAssetRow => isTradeOrBusiness(depreciableAssetRow.usedIn)).slice(0, 1);
    holders.forEach(depreciableAssetRow => { section179DeductionByAsset[depreciableAssetRow.id] = line9Total > 0 ? r2(lines['12'] * basisReduction(depreciableAssetRow.id) / line9Total) : lines['12']; });
    const difference = r2(lines['12'] - holders.reduce((t, depreciableAssetRow) => t + section179DeductionByAsset[depreciableAssetRow.id], 0));
    if (holders.length && difference !== 0) section179DeductionByAsset[holders[0].id] = r2(section179DeductionByAsset[holders[0].id] + difference);
    if (!holders.length) notes.push('Form 4562: the section 179 carryover has no business asset to go with; it is not deducted.');
  }

  // Mid-quarter test for this year's property other than buildings, on bases after the section 179 deduction.
  const lastMonthOfYear = shortTaxYear ? monthOf(shortTaxYear.lastDayOfYear) : 12;
  const personalThisYear = thisYear.filter(isPersonal);
  const totalBasis = personalThisYear.reduce((t, a) => t + businessBasis(a) - basisReduction(a.id), 0);
  const fourthQuarterBasis = personalThisYear.filter(depreciableAssetRow => monthOf(depreciableAssetRow.datePlacedInService) > lastMonthOfYear - 3).reduce((t, depreciableAssetRow) => t + businessBasis(depreciableAssetRow) - basisReduction(depreciableAssetRow.id), 0);
  const midQuarterConvention = totalBasis > 0 && fourthQuarterBasis > 0.4 * totalBasis;
  if (midQuarterConvention) notes.push(`Form 4562: more than 40% of this year's property other than buildings was placed in service in ${shortTaxYear ? 'the last 3 months of the short tax year' : 'October-December'}, so the mid-quarter convention applies to it.`);
  if (shortTaxYear && rows.length > 0) notes.push(`Form 4562: the tax year is ${monthsInShortTaxYear(shortTaxYear)} months, so the percentage tables are not used. Next year, enter with each asset the years of its recovery period left then.`);

  const assets: Form4562AssetResult[] = rows.map(a => {
    const historyBeforeDeductions = historyByAsset[a.id];
    const current = yearOf(a.datePlacedInService) === taxReturnYear;
    const basis = historyBeforeDeductions.unadjustedBusinessBasis;
    const percentsUsedByOwner = percentsOfUse(a);
    const isNotMostlyBusiness = isListedAndNotMostlyBusiness(a);
    const convention: DepreciationConvention = !current ? historyBeforeDeductions.conventionForAsset : !isPersonal(a) ? 'mid_month' : midQuarterConvention ? 'mid_quarter' : 'half_year';
    const workingOfThisAsset: Record<string, number> = { costOfAsset: amount(a.cost), percentOfUse: percentsUsedByOwner.ofBusinessOrIncome, basisInBusiness: basis };
    const figuredAssetResult: Form4562AssetResult = {
      id: a.id, description: a.description || `Asset ${a.id}`, usedIn: a.usedIn || '', placedInServiceThisYear: current, businessBasis: basis, section179Elected: elected[a.id] || 0,
      section179Deduction: section179DeductionByAsset[a.id] || 0, specialAllowance: 0, macrsBasis: 0, convention, tablePercent: 0, macrsDepreciation: 0, total: 0, formLineOfAsset: '16', nameOfMethod: '', yearsOfRecoveryPeriod: 0, workingOfAsset: workingOfThisAsset,
    };
    const { onlyFormLine, specialAllowanceRule } = rulesOfPropertyKind(a);
    if (isDepreciationTypedForAsset(a)) {
      figuredAssetResult.formLineOfAsset = onlyFormLine || '16';
      figuredAssetResult.macrsDepreciation = r2(amount(a.depreciationFiguredElsewhere));
      figuredAssetResult.workingOfAsset = { depreciationEntered: figuredAssetResult.macrsDepreciation };
      return figuredAssetResult;
    }
    const methodOfDepreciation = depreciationMethodOfAsset(a, isNotMostlyBusiness);
    figuredAssetResult.nameOfMethod = nameOfDepreciationMethod(methodOfDepreciation);
    figuredAssetResult.yearsOfRecoveryPeriod = methodOfDepreciation.yearsOfRecoveryPeriod;
    figuredAssetResult.formLineOfAsset = isListedProperty(a) ? (isNotMostlyBusiness ? '27' : '26') : onlyFormLine || (current ? lineOfNewAsset(a, taxReturnYear, methodOfDepreciation.isAlternativeSystem, methodOfDepreciation.yearsOfRecoveryPeriod) : '17');
    if (placedAndSoldThisYear(a)) {
      notes.push(`Form 4562: ${nameOfAsset(a)} was placed in service and ${assetEventsOfYear.assetsDestroyed.includes(String(a.id)) ? 'lost' : 'sold'} in the same year, so it has no depreciation.`);
      return figuredAssetResult;
    }
    if (historyBeforeDeductions.isPlantAllowanceNeeded) {
      notes.push(`Form 4562: enter the special allowance taken on ${nameOfAsset(a)} in the year planted or grafted. Its depreciation is not figured without it.`);
      return figuredAssetResult;
    }
    // The section 179 deduction carried over from last year and deducted beside this asset's own isn't part of its limit.
    const deductionsOfNewAsset: DeductionsOfNewAsset = { conventionForAsset: convention, section179InBasis: basisReduction(a.id), section179Deducted: Math.min(figuredAssetResult.section179Deduction, basisReduction(a.id)), specialAllowance: 0, takesSpecialAllowance: specialAllowanceRateOf(a) > 0 };
    if (specialAllowanceRateOf(a) > 0) {
      const isDesignatedBasis = specialAllowanceRule === 'designatedBasis';
      const basisLeftAfterSection179 = r2(Math.max(0, basisLeftForDeductions(a) - deductionsOfNewAsset.section179InBasis));
      const basisForAllowance = isDesignatedBasis ? Math.min(basisLeftAfterSection179, amount(a.designatedProductionBasis)) : basisLeftAfterSection179;
      if (isDesignatedBasis) Object.assign(workingOfThisAsset, { designatedBasis: r2(amount(a.designatedProductionBasis)), basisLeftForAllowance: basisLeftAfterSection179 });
      const allowanceBeforeLimit = r2(basisForAllowance * specialAllowanceRateOf(a));
      deductionsOfNewAsset.specialAllowance = Math.min(allowanceBeforeLimit, r2(Math.max(0, automobileLimitForUse(a) - deductionsOfNewAsset.section179Deducted)));
      figuredAssetResult.specialAllowance = deductionsOfNewAsset.specialAllowance;
      if (historyBeforeDeductions.basisChangeThisYear < 0) workingOfThisAsset.basisLostThisYear = -historyBeforeDeductions.basisChangeThisYear;
      Object.assign(workingOfThisAsset, { basisForAllowance, percentOfAllowance: specialAllowanceRateOf(a) * 100, ...(figuredAssetResult.specialAllowance < allowanceBeforeLimit ? { allowanceBeforeLimit } : {}) });
      if (isDesignatedBasis && basisForAllowance === 0) notes.push(`Form 4562 line 14: enter the part of the basis of ${nameOfAsset(a)} that you designate as qualified production property; nothing is allowed without it.`);
    }
    const historyOfAsset = assetHistoryInYear(a, taxReturnYear, assetEventsOfYear, current || !isPlacedInService(a) ? deductionsOfNewAsset : undefined);
    figuredAssetResult.macrsBasis = historyOfAsset.basisForDepreciation;
    Object.assign(workingOfThisAsset, { section179InBasis: historyOfAsset.section179InBasis, allowanceInBasis: historyOfAsset.allowanceInBasis, basisForDepreciation: figuredAssetResult.macrsBasis });
    if (!isPlacedInService(a)) return figuredAssetResult;

    if (methodOfDepreciation.yearsOfRecoveryPeriod <= 0) {
      notes.push(`Form 4562: enter the recovery period of ${nameOfAsset(a)} under ADS (Pub. 946 Appendix B; 12 years for equipment without a class life). Its depreciation is not figured without it.`);
      return figuredAssetResult;
    }
    const { depreciationOfYear: figuredAssetYear, dateDisposedThisYear } = historyOfAsset;
    const { figuredMethodYear } = figuredAssetYear;
    if (figuredMethodYear.isTableMissing) notes.push(`Form 4562: the percentage table for ${nameOfAsset(a)} is still loading, so its depreciation is not figured yet.`);
    if (figuredAssetYear.isUnrecoveredBasisNeeded) notes.push(`Form 4562 Part V: the recovery period of ${nameOfAsset(a)} is over. Enter its unrecovered basis (Pub. 463, Deductions in years after the recovery period); nothing is deducted without it.`);
    if (isPassengerAutomobile(a) && figuredAssetYear.yearlyLimitForAutomobile === undefined && !figuredAssetYear.isUnrecoveredBasisNeeded) notes.push(`Form 4562 Part V: the yearly limit for ${nameOfAsset(a)}, placed in service before 2004, is not in this app, so no limit is applied.`);
    if (!current && waitsForEndOfRecoveryPeriod(a)) notes.push(`Form 4562 Part V: ${nameOfAsset(a)} had a section 179 deduction and a 100% allowance in its first year, so what the yearly limit left is deducted only after the recovery period (Rev. Proc. 2019-13).`);
    if (!current && isNotMostlyBusiness && a.depreciationMethodChosen !== 'alternativeRequired') {
      notes.push(`Form 4562 Part V: ${nameOfAsset(a)} is used 50% or less for business this year, so straight line over ${methodOfDepreciation.yearsOfRecoveryPeriod} years is used. If it was more than 50% before, part of the depreciation, section 179 deduction and allowance of earlier years is income this year (Form 4797 Part IV), which is not figured here. From next year on, choose the required alternative system for it, even if business use goes up.`);
    }
    if (!current && isAmountEntered(a.basisChangesBeforeThisYear) && Number(a.basisChangesBeforeThisYear) !== 0 && !isAmountEntered(a.adjustedBasisAtStart)) notes.push(`Form 4562: enter the adjusted basis of ${nameOfAsset(a)} on January 1 as well; its changes in basis in earlier years don't count without it.`);
    figuredAssetResult.tablePercent = figuredMethodYear.percentFromTable || 0;
    figuredAssetResult.macrsDepreciation = figuredAssetYear.depreciationThisYear;
    if (figuredAssetYear.softwareMonthsThisYear !== undefined) Object.assign(workingOfThisAsset, { monthsThisYear: figuredAssetYear.softwareMonthsThisYear, ...(figuredAssetYear.softwareMonthsLeft !== undefined ? { monthsLeftInPeriod: figuredAssetYear.softwareMonthsLeft } : { monthsOfPeriod: SOFTWARE_AMORTIZATION_MONTHS }) });
    if (figuredAssetYear.unrecoveredAutomobileBasis !== undefined) {
      delete workingOfThisAsset.basisInBusiness; delete workingOfThisAsset.section179InBasis; delete workingOfThisAsset.allowanceInBasis; delete workingOfThisAsset.basisForDepreciation;
      workingOfThisAsset.unrecoveredBasis = figuredAssetYear.unrecoveredAutomobileBasis;
    }
    if (figuredMethodYear.adjustedBasisBeforeYear !== undefined) workingOfThisAsset.adjustedBasisBeforeYear = figuredMethodYear.adjustedBasisBeforeYear;
    if (figuredMethodYear.basisChangeInYear !== undefined) workingOfThisAsset.basisChangeInYear = figuredMethodYear.basisChangeInYear;
    if (figuredMethodYear.recoveryYearsLeft !== undefined) workingOfThisAsset.recoveryYearsLeft = figuredMethodYear.recoveryYearsLeft;
    if (figuredMethodYear.yearlyDepreciationRate !== undefined) workingOfThisAsset.yearlyDepreciationRate = Math.round(figuredMethodYear.yearlyDepreciationRate * 1e5) / 1e3;
    if (figuredMethodYear.percentFromTable !== undefined) workingOfThisAsset.percentFromTable = figuredMethodYear.percentFromTable;
    if (figuredMethodYear.partOfYearInService !== undefined && figuredMethodYear.partOfYearInService < 1) workingOfThisAsset.monthsInService = Math.round(figuredMethodYear.partOfYearInService * 12 * 1e4) / 1e4;
    if (figuredAssetYear.yearlyLimitForAutomobile !== undefined) {
      Object.assign(workingOfThisAsset, { depreciationBeforeLimit: figuredAssetYear.depreciationBeforeLimit, yearlyLimitForAutomobile: figuredAssetYear.yearlyLimitForAutomobile, limitForBusinessUse: figuredAssetYear.limitForBusinessUse });
      if (shortTaxYear) workingOfThisAsset.monthsInTaxYear = monthsInShortTaxYear(shortTaxYear);
    }
    workingOfThisAsset.depreciationThisYear = figuredAssetResult.macrsDepreciation;
    if (figuredMethodYear.adjustedBasisBeforeYear !== undefined && !dateDisposedThisYear) {
      const adjustedBasisAfterYear = r2(Math.max(0, figuredMethodYear.adjustedBasisBeforeYear + (figuredMethodYear.basisChangeInYear || 0) - figuredAssetResult.macrsDepreciation));
      workingOfThisAsset.adjustedBasisAfterYear = adjustedBasisAfterYear;
      const allBasisChanges = r2(historyOfAsset.basisChangesBefore + historyOfAsset.basisChangeThisYear);
      notes.push(adjustedBasisAfterYear === 0 ? `Form 4562: nothing is left of the basis of ${nameOfAsset(a)}. Next year, enter $0 as its adjusted basis on January 1, and ${dollarsAndCents(allBasisChanges)} as the changes in its basis that weren't depreciation.`
        : `Form 4562: the percentage tables can't be used for ${nameOfAsset(a)}. Next year, enter ${dollarsAndCents(adjustedBasisAfterYear)} as its adjusted basis on January 1, and ${dollarsAndCents(allBasisChanges)} as the changes in its basis that weren't depreciation.`);
    }
    return figuredAssetResult;
  });
  const byActivity: Record<string, number> = {};
  assets.forEach(a => {
    a.total = r2(a.section179Deduction + a.specialAllowance + a.macrsDepreciation);
    if (a.section179Deduction + a.specialAllowance > 0) Object.assign(a.workingOfAsset, { section179Deducted: a.section179Deduction, allowanceThisYear: a.specialAllowance, totalForAsset: a.total });
    if (!a.usedIn) {
      notes.push(`Form 4562: ${a.description} is not linked to a business or rental property, so its depreciation is not deducted.`);
      return;
    }
    byActivity[a.usedIn] = r2((byActivity[a.usedIn] || 0) + a.total);
  });
  const rowOfFiguredAsset = (idOfAsset: number) => rows.find(depreciableAssetRow => depreciableAssetRow.id === idOfAsset)!;
  const isListedResult = (depreciableAssetRow: Form4562AssetResult) => isListedProperty(rowOfFiguredAsset(depreciableAssetRow.id));
  const sumOfAllowances = (isCountedInSum: (depreciableAssetRow: Form4562AssetResult) => boolean) => r2(assets.filter(isCountedInSum).reduce((t, depreciableAssetRow) => t + depreciableAssetRow.specialAllowance, 0));
  const sumOnLine = (isOnLine: (formLineOfAsset: string) => boolean) => r2(assets.filter(depreciableAssetRow => isOnLine(depreciableAssetRow.formLineOfAsset)).reduce((t, depreciableAssetRow) => t + depreciableAssetRow.macrsDepreciation, 0));
  lines['14'] = sumOfAllowances(depreciableAssetRow => !isListedResult(depreciableAssetRow));
  if (taxReturnYear >= 2026) {
    const isPlantAllowance = (depreciableAssetRow: Form4562AssetResult) => isPlantAllowanceYear(rowOfFiguredAsset(depreciableAssetRow.id));
    lines['14b'] = sumOfAllowances(isPlantAllowance);
    lines['14d'] = sumOfAllowances(depreciableAssetRow => rulesOfPropertyKind(rowOfFiguredAsset(depreciableAssetRow.id)).specialAllowanceRule === 'designatedBasis');
    lines['14a'] = r2(lines['14'] - lines['14b'] - lines['14d']);
  }
  ['15', '16', '17', '26', '27'].forEach(line => { lines[line] = sumOnLine(formLineOfAsset => formLineOfAsset === line); });
  ['19', '20'].forEach(line => { lines[line] = sumOnLine(formLineOfAsset => formLineOfAsset.startsWith(line)); });
  assets.filter(depreciableAssetRow => /^(19|20)[a-k]$/.test(depreciableAssetRow.formLineOfAsset)).forEach(depreciableAssetRow => { lines[depreciableAssetRow.formLineOfAsset] = sumOnLine(formLineOfAsset => formLineOfAsset === depreciableAssetRow.formLineOfAsset); });
  lines['25'] = sumOfAllowances(isListedResult);
  lines['28'] = r2(lines['25'] + lines['26'] + lines['27']);
  lines['21'] = lines['28'];
  lines['22'] = r2(lines['12'] + lines['14'] + lines['15'] + lines['16'] + lines['17'] + lines['19'] + lines['20'] + lines['21']);
  return { lines, midQuarterConvention, assets, byActivity, notes };
}
