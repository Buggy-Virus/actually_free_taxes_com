/**
 * Form 4562, Depreciation and Amortization (WP-F8): Part I (section 179), Part II line 14 (special depreciation
 * allowance), Part III lines 17 and 19 (MACRS GDS) and line 22, for 3-, 5-, 7-, 10-, 15-, 20-, 27.5- and 39-year
 * property (3, 10, 15 and 20 years and the farm assets added with Schedule F, 2026-12-25).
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
 */
import { dollarsAndCents } from './amount-text.js';
import { DepreciableAssetRow, TaxYear } from './types.js';

const r2 = (n: number) => Math.round(n * 100) / 100;
const amount = (v: unknown) => Math.max(0, Number(v) || 0);

/** Form 4562 lines 1 and 3. */
export const SECTION_179_LIMITS: Record<TaxYear, { maximum: number; phaseoutThreshold: number }> = {
  2024: { maximum: 1220000, phaseoutThreshold: 3050000 },
  2025: { maximum: 2500000, phaseoutThreshold: 4000000 },
  2026: { maximum: 2560000, phaseoutThreshold: 4090000 },
};

/** The first day after which acquired property gets the 100% special allowance (P.L. 119-21 section 70301). */
export const FULL_SPECIAL_ALLOWANCE_ACQUIRED_AFTER = '2025-01-19';
/** Property acquired on or before this day gets no special allowance (P.L. 115-97 section 13201(h)). */
export const SPECIAL_ALLOWANCE_ACQUIRED_AFTER = '2017-09-27';

/** The recovery periods of property other than buildings held 27.5 or 39 years (half-year or mid-quarter convention). */
export type PersonalPropertyRecoveryPeriod = '3' | '5' | '7' | '10' | '15' | '20';
const PERSONAL_PROPERTY_PERIODS: string[] = ['3', '5', '7', '10', '15', '20'];

/** Pub. 946 Table A-1: 200% (15 and 20 years: 150%) declining balance, half-year convention, percent by recovery year. */
const HALF_YEAR_TABLE: Record<PersonalPropertyRecoveryPeriod, number[]> = {
  '3': [33.33, 44.45, 14.81, 7.41],
  '5': [20.00, 32.00, 19.20, 11.52, 11.52, 5.76],
  '7': [14.29, 24.49, 17.49, 12.49, 8.93, 8.92, 8.93, 4.46],
  '10': [10, 18, 14.4, 11.52, 9.22, 7.37, 6.55, 6.55, 6.56, 6.55, 3.28],
  '15': [5, 9.5, 8.55, 7.7, 6.93, 6.23, 5.9, 5.9, 5.91, 5.9, 5.91, 5.9, 5.91, 5.9, 5.91, 2.95],
  '20': [3.75, 7.219, 6.677, 6.177, 5.713, 5.285, 4.888, 4.522, 4.462, 4.461, 4.462, 4.461, 4.462, 4.461, 4.462, 4.461, 4.462, 4.461, 4.462, 4.461, 2.231],
};
/** Pub. 946 Tables A-2 to A-5: mid-quarter convention, by the quarter placed in service. */
const MID_QUARTER_TABLE: Record<PersonalPropertyRecoveryPeriod, number[][]> = {
  '3': [
    [58.33, 27.78, 12.35, 1.54],
    [41.67, 38.89, 14.14, 5.3],
    [25, 50, 16.67, 8.33],
    [8.33, 61.11, 20.37, 10.19],
  ],
  '5': [
    [35.00, 26.00, 15.60, 11.01, 11.01, 1.38],
    [25.00, 30.00, 18.00, 11.37, 11.37, 4.26],
    [15.00, 34.00, 20.40, 12.24, 11.30, 7.06],
    [5.00, 38.00, 22.80, 13.68, 10.94, 9.58],
  ],
  '7': [
    [25.00, 21.43, 15.31, 10.93, 8.75, 8.74, 8.75, 1.09],
    [17.85, 23.47, 16.76, 11.97, 8.87, 8.87, 8.87, 3.34],
    [10.71, 25.51, 18.22, 13.02, 9.30, 8.85, 8.86, 5.53],
    [3.57, 27.55, 19.68, 14.06, 10.04, 8.73, 8.73, 7.64],
  ],
  '10': [
    [17.5, 16.5, 13.2, 10.56, 8.45, 6.76, 6.55, 6.55, 6.56, 6.55, 0.82],
    [12.5, 17.5, 14, 11.2, 8.96, 7.17, 6.55, 6.55, 6.56, 6.55, 2.46],
    [7.5, 18.5, 14.8, 11.84, 9.47, 7.58, 6.55, 6.55, 6.56, 6.55, 4.1],
    [2.5, 19.5, 15.6, 12.48, 9.98, 7.99, 6.55, 6.55, 6.56, 6.55, 5.74],
  ],
  '15': [
    [8.75, 9.13, 8.21, 7.39, 6.65, 5.99, 5.9, 5.91, 5.9, 5.91, 5.9, 5.91, 5.9, 5.91, 5.9, 0.74],
    [6.25, 9.38, 8.44, 7.59, 6.83, 6.15, 5.91, 5.9, 5.91, 5.9, 5.91, 5.9, 5.91, 5.9, 5.91, 2.21],
    [3.75, 9.63, 8.66, 7.8, 7.02, 6.31, 5.9, 5.9, 5.91, 5.9, 5.91, 5.9, 5.91, 5.9, 5.91, 3.69],
    [1.25, 9.88, 8.89, 8, 7.2, 6.48, 5.9, 5.9, 5.9, 5.91, 5.9, 5.91, 5.9, 5.91, 5.9, 5.17],
  ],
  '20': [
    [6.563, 7, 6.482, 5.996, 5.546, 5.13, 4.746, 4.459, 4.459, 4.459, 4.459, 4.46, 4.459, 4.46, 4.459, 4.46, 4.459, 4.46, 4.459, 4.46, 0.565],
    [4.688, 7.148, 6.612, 6.116, 5.658, 5.233, 4.841, 4.478, 4.463, 4.463, 4.463, 4.463, 4.463, 4.463, 4.462, 4.463, 4.462, 4.463, 4.462, 4.463, 1.673],
    [2.813, 7.289, 6.742, 6.237, 5.769, 5.336, 4.936, 4.566, 4.46, 4.46, 4.46, 4.46, 4.461, 4.46, 4.461, 4.46, 4.461, 4.46, 4.461, 4.46, 2.788],
    [0.938, 7.43, 6.872, 6.357, 5.88, 5.439, 5.031, 4.654, 4.458, 4.458, 4.458, 4.458, 4.458, 4.458, 4.458, 4.458, 4.458, 4.459, 4.458, 4.459, 3.901],
  ],
};
/** Pub. 946 Table A-6 first and last years by month placed in service (27.5 years, mid-month). */
const RESIDENTIAL_FIRST_YEAR = [3.485, 3.182, 2.879, 2.576, 2.273, 1.970, 1.667, 1.364, 1.061, 0.758, 0.455, 0.152];
const RESIDENTIAL_YEAR_28 = [1.970, 2.273, 2.576, 2.879, 3.182, 3.485, 3.636, 3.636, 3.636, 3.636, 3.636, 3.636];
const RESIDENTIAL_YEAR_29 = [0, 0, 0, 0, 0, 0, 0.152, 0.455, 0.758, 1.061, 1.364, 1.667];
/** Pub. 946 Table A-7a first and last years by month placed in service (39 years, mid-month). */
const NONRESIDENTIAL_FIRST_YEAR = [2.461, 2.247, 2.033, 1.819, 1.605, 1.391, 1.177, 0.963, 0.749, 0.535, 0.321, 0.107];
const NONRESIDENTIAL_YEAR_40 = [0.107, 0.321, 0.535, 0.749, 0.963, 1.177, 1.391, 1.605, 1.819, 2.033, 2.247, 2.461];

/** The table percent for a recovery year (1 = the year placed in service); 0 after the last year. */
export function macrsTablePercent(period: PersonalPropertyRecoveryPeriod | '27.5' | '39', recoveryYear: number, month: number, convention: 'half_year' | 'mid_quarter'): number {
  if (recoveryYear < 1) return 0;
  const m = Math.min(12, Math.max(1, month)) - 1;
  if (period !== '27.5' && period !== '39') {
    const table = convention === 'mid_quarter' ? MID_QUARTER_TABLE[period][Math.floor(m / 3)] : HALF_YEAR_TABLE[period];
    return table[recoveryYear - 1] || 0;
  }
  if (period === '27.5') {
    if (recoveryYear === 1) return RESIDENTIAL_FIRST_YEAR[m];
    if (recoveryYear <= 9) return 3.636;
    if (recoveryYear <= 27) {
      // Years 10-27 alternate 3.637 and 3.636: even years 3.637 for January-June, odd years 3.637 for July-December.
      const even = recoveryYear % 2 === 0;
      return (m < 6) === even ? 3.637 : 3.636;
    }
    if (recoveryYear === 28) return RESIDENTIAL_YEAR_28[m];
    if (recoveryYear === 29) return RESIDENTIAL_YEAR_29[m];
    return 0;
  }
  if (recoveryYear === 1) return NONRESIDENTIAL_FIRST_YEAR[m];
  if (recoveryYear <= 39) return 2.564;
  if (recoveryYear === 40) return NONRESIDENTIAL_YEAR_40[m];
  return 0;
}

/**
 * The special depreciation allowance rate for property placed in service this year (0 for real property). An empty
 * acquisition date is not taken as an old one, except in 2026, where it gets no allowance.
 */
export function specialAllowanceRate(year: TaxYear, acquired: string, electFortyPercent: boolean): number {
  const afterJanuary19 = acquired > FULL_SPECIAL_ALLOWANCE_ACQUIRED_AFTER;
  if (acquired && acquired <= SPECIAL_ALLOWANCE_ACQUIRED_AFTER) return 0;
  if (year === 2024) return 0.6;
  if (year === 2025) return afterJanuary19 ? (electFortyPercent ? 0.4 : 1) : 0.4;
  // 2026: 100% for property acquired after January 19, 2025, and 20% for property acquired earlier, back to September
  // 28, 2017 (Rev. Proc. 2026-15 section 2.02).
  if (afterJanuary19) return 1;
  return acquired > SPECIAL_ALLOWANCE_ACQUIRED_AFTER ? 0.2 : 0;
}

export interface DepreciationThroughSale {
  businessBasis: number;
  section179: number;
  /** Every deduction to the date of sale: section 179, special allowance and MACRS, the year of sale's part included. */
  total: number;
  /** Form 4797 line 26a (line 28a in 2026): special allowance and MACRS over straight line; 0 for 27.5 and 39 years. */
  additionalDepreciation: number;
}

/** The middle of the period in which the convention puts a date, as a fraction of the year. */
function conventionPoint(convention: 'half_year' | 'mid_quarter' | 'mid_month', month: number): number {
  if (convention === 'half_year') return 0.5;
  if (convention === 'mid_quarter') return (Math.floor((month - 1) / 3) + 0.5) / 4;
  return (month - 0.5) / 12;
}

/** The part of the year's table depreciation allowed in the year of sale. */
function yearOfSaleFraction(recoveryYears: number, convention: 'half_year' | 'mid_quarter' | 'mid_month', placed: string, sold: string): number {
  const year = yearOf(sold);
  const end = yearOf(placed) + conventionPoint(convention, monthOf(placed)) + recoveryYears;
  if (end <= year) return 0;
  const saleOrEnd = Math.min(year + conventionPoint(convention, monthOf(sold)), end);
  return (saleOrEnd - year) / (Math.min(year + 1, end) - year);
}

/** Depreciation allowed on an asset from the year placed in service to the date of sale in `year` (Form 4797 line 22). */
export function depreciationThroughSale(asset: DepreciableAssetRow, year: TaxYear, dateSold: string): DepreciationThroughSale {
  const period = asset.recoveryPeriod || '7';
  const use = asset.businessUsePercent === undefined || asset.businessUsePercent === null || (asset.businessUsePercent as unknown) === '' ? 100 : Math.min(100, amount(asset.businessUsePercent));
  const businessBasis = r2(amount(asset.cost) * use / 100);
  const placed = asset.datePlacedInService || '';
  if (!placed || yearOf(placed) >= year) return { businessBasis, section179: 0, total: 0, additionalDepreciation: 0 };
  const building = !PERSONAL_PROPERTY_PERIODS.includes(period);
  const convention = building ? 'mid_month' as const : asset.convention === 'mid_quarter' ? 'mid_quarter' as const : 'half_year' as const;
  const section179 = Math.min(businessBasis, amount(asset.priorSection179));
  const special = building ? 0 : Math.min(r2(businessBasis - section179), amount(asset.priorSpecialAllowance));
  const macrsBasis = r2(businessBasis - section179 - special);
  let macrs = 0;
  for (let y = yearOf(placed); y <= year; y++) {
    const percent = macrsTablePercent(period, y - yearOf(placed) + 1, monthOf(placed), convention === 'mid_quarter' ? 'mid_quarter' : 'half_year');
    macrs += r2(r2(macrsBasis * percent / 100) * (y === year ? yearOfSaleFraction(Number(period), convention, placed, dateSold) : 1));
  }
  macrs = Math.min(r2(macrs), macrsBasis);
  const start = yearOf(placed) + conventionPoint(convention, monthOf(placed));
  const straightLineShare = Math.min(1, (year + conventionPoint(convention, monthOf(dateSold)) - start) / Number(period));
  const additionalDepreciation = building ? 0 : r2(Math.max(0, special + macrs - (businessBasis - section179) * straightLineShare));
  return { businessBasis, section179, total: r2(section179 + special + macrs), additionalDepreciation };
}

export interface Form4562AssetResult {
  id: number;
  description: string;
  usedIn: string;
  placedInServiceThisYear: boolean;
  businessBasis: number;
  section179Elected: number;
  section179Deduction: number; // share of line 12
  specialAllowance: number; // line 14
  macrsBasis: number; // basis for depreciation (column (c))
  convention: 'half_year' | 'mid_quarter' | 'mid_month';
  tablePercent: number;
  macrsDepreciation: number; // line 17 or 19
  total: number;
}

export interface Form4562Result {
  /** Part I lines 1-13, line 14, 17, 19 total and 22. */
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
   * Line 11 income: wages plus the net profit of the trades or businesses actively conducted, figured without the
   * section 179 deduction. Undefined: not limited (a first pass to find that income).
   */
  businessIncome?: number;
  /** Date of sale of each asset sold this year (Form 4797), by asset id. */
  datesSold?: Record<string, string>;
}

const yearOf = (d?: string) => Number((d || '').slice(0, 4)) || 0;
const monthOf = (d?: string) => Number((d || '').slice(5, 7)) || 1;

/** Figures Form 4562 for every asset entered. */
export function computeForm4562(input: Form4562Input): Form4562Result {
  const { year } = input;
  const notes: string[] = [];
  const rows = input.assets.filter(a => amount(a.cost) > 0 && yearOf(a.datePlacedInService) > 0 && yearOf(a.datePlacedInService) <= year);
  const skipped = input.assets.length - rows.length;
  if (skipped > 0) notes.push(`Form 4562: ${skipped} asset(s) without a cost or a date placed in service on or before this year are left out.`);
  const period = (a: DepreciableAssetRow) => (a.recoveryPeriod || '7');
  const isPersonal = (a: DepreciableAssetRow) => PERSONAL_PROPERTY_PERIODS.includes(period(a));
  const businessBasis = (a: DepreciableAssetRow) => {
    const use = a.businessUsePercent === undefined || a.businessUsePercent === null || (a.businessUsePercent as unknown) === '' ? 100 : Math.min(100, amount(a.businessUsePercent));
    return r2(amount(a.cost) * use / 100);
  };
  const dateSoldThisYear = (a: DepreciableAssetRow) => { const d = input.datesSold?.[String(a.id)]; return d && yearOf(d) === year ? d : ''; };
  const placedAndSoldThisYear = (a: DepreciableAssetRow) => yearOf(a.datePlacedInService) === year && !!dateSoldThisYear(a);
  const thisYear = rows.filter(a => yearOf(a.datePlacedInService) === year && !placedAndSoldThisYear(a));
  // Section 179 property: this year's 3- to 10-year property of a business or farm (not lodging such as a residential
  // rental, IRC 50(b)(2)) and a farm's 15-year property (drainage tile, Pub. 225), used more than 50% for business.
  const isTradeOrBusiness = (usedIn?: string) => (usedIn || '').startsWith('business:') || (usedIn || '').startsWith('farm:');
  const section179Eligible = (a: DepreciableAssetRow) => isPersonal(a) && isTradeOrBusiness(a.usedIn) && period(a) !== '20'
    && (period(a) !== '15' || (a.usedIn || '').startsWith('farm:')) && businessBasis(a) > amount(a.cost) * 0.5;
  const lines: Record<string, number> = {};
  const limits = SECTION_179_LIMITS[year];
  lines['1'] = limits.maximum;
  lines['2'] = r2(thisYear.filter(section179Eligible).reduce((t, a) => t + businessBasis(a), 0));
  lines['3'] = limits.phaseoutThreshold;
  lines['4'] = r2(Math.max(0, lines['2'] - lines['3']));
  lines['5'] = r2(Math.max(0, lines['1'] - lines['4']) * (input.marriedFilingSeparately ? 0.5 : 1));
  const elected: Record<number, number> = {};
  thisYear.forEach(a => {
    const want = amount(a.section179Elected);
    if (want <= 0) return;
    if (!section179Eligible(a)) {
      notes.push(`Form 4562: ${a.description || `asset ${a.id}`} can't be expensed under section 179 (only 3- to 10-year property of a business or farm, and a farm's 15-year property, used more than 50% for business); the election is ignored.`);
      return;
    }
    elected[a.id] = Math.min(want, businessBasis(a));
  });
  lines['8'] = r2(Object.values(elected).reduce((t, v) => t + v, 0));
  lines['9'] = Math.min(lines['5'], lines['8']);
  lines['10'] = r2(amount(input.section179Carryover));
  lines['11'] = input.businessIncome === undefined ? lines['5'] : Math.min(lines['5'], r2(Math.max(0, input.businessIncome)));
  lines['12'] = Math.min(r2(lines['9'] + lines['10']), lines['11']);
  lines['13'] = r2(lines['9'] + lines['10'] - lines['12']);
  if (lines['13'] > 0) notes.push(`Form 4562 line 13: ${dollarsAndCents(lines['13'])} of section 179 deduction is carried to next year (business income limit or dollar limit).`);
  // Each asset's basis is reduced by its share of line 9 (the elected cost within the dollar limit), even when the
  // business income limit carries part of it over.
  const basisReduction = (id: number) => (lines['8'] > 0 ? r2((elected[id] || 0) * lines['9'] / lines['8']) : 0);

  // Mid-quarter test for this year's 3- to 20-year property, on bases after the section 179 deduction.
  const personalThisYear = thisYear.filter(isPersonal);
  const totalBasis = personalThisYear.reduce((t, a) => t + businessBasis(a) - basisReduction(a.id), 0);
  const fourthQuarterBasis = personalThisYear.filter(a => monthOf(a.datePlacedInService) >= 10).reduce((t, a) => t + businessBasis(a) - basisReduction(a.id), 0);
  const midQuarterConvention = totalBasis > 0 && fourthQuarterBasis > 0.4 * totalBasis;
  if (midQuarterConvention) notes.push('Form 4562: more than 40% of this year\'s property other than buildings was placed in service in October-December, so the mid-quarter convention applies to it.');

  const assets: Form4562AssetResult[] = rows.map(a => {
    const placedYear = yearOf(a.datePlacedInService);
    const month = monthOf(a.datePlacedInService);
    const current = placedYear === year;
    const basis = businessBasis(a);
    const p = period(a);
    let convention: Form4562AssetResult['convention'] = isPersonal(a) ? 'half_year' : 'mid_month';
    let section179Basis = 0;
    let specialAllowance = 0;
    if (current) {
      section179Basis = basisReduction(a.id);
      if (isPersonal(a)) {
        if (midQuarterConvention) convention = 'mid_quarter';
        if (a.dateAcquired && a.dateAcquired <= SPECIAL_ALLOWANCE_ACQUIRED_AFTER && !a.electOutOfSpecialAllowance) {
          notes.push(`Form 4562 line 14: ${a.description || `asset ${a.id}`} was acquired before September 28, 2017, so it gets no special depreciation allowance.`);
        }
        const rate = a.electOutOfSpecialAllowance || basis <= amount(a.cost) * 0.5 ? 0
          : specialAllowanceRate(year, a.dateAcquired || a.datePlacedInService || '', !!a.electFortyPercentSpecialAllowance);
        specialAllowance = r2((basis - section179Basis) * rate);
      }
    } else {
      section179Basis = amount(a.priorSection179);
      specialAllowance = 0;
      if (isPersonal(a) && a.convention === 'mid_quarter') convention = 'mid_quarter';
    }
    const priorSpecial = current ? 0 : amount(a.priorSpecialAllowance);
    const macrsBasis = r2(Math.max(0, basis - section179Basis - (current ? specialAllowance : priorSpecial)));
    const tablePercent = macrsTablePercent(p, year - placedYear + 1, month, convention === 'mid_month' ? 'half_year' : convention);
    let macrsDepreciation = r2(macrsBasis * tablePercent / 100);
    const sold = dateSoldThisYear(a);
    if (placedAndSoldThisYear(a)) {
      specialAllowance = 0;
      macrsDepreciation = 0;
      notes.push(`Form 4562: ${a.description || `asset ${a.id}`} was placed in service and sold in the same year, so it has no depreciation.`);
    } else if (sold) {
      macrsDepreciation = r2(macrsDepreciation * yearOfSaleFraction(Number(p), convention, a.datePlacedInService || '', sold));
    }
    return {
      id: a.id, description: a.description || `Asset ${a.id}`, usedIn: a.usedIn || '', placedInServiceThisYear: current,
      businessBasis: basis, section179Elected: elected[a.id] || 0, section179Deduction: 0, specialAllowance, macrsBasis,
      convention, tablePercent, macrsDepreciation, total: 0,
    };
  });
  // Line 12 shared among this year's expensed assets by their line 9 shares (with last year's carryover); with no asset
  // expensed this year, the carryover goes to the first business asset.
  const line9Total = assets.reduce((t, a) => t + basisReduction(a.id), 0);
  if (lines['12'] > 0) {
    const holders = line9Total > 0 ? assets.filter(a => basisReduction(a.id) > 0) : assets.filter(a => isTradeOrBusiness(a.usedIn)).slice(0, 1);
    holders.forEach(a => { a.section179Deduction = line9Total > 0 ? r2(lines['12'] * basisReduction(a.id) / line9Total) : lines['12']; });
    const difference = r2(lines['12'] - holders.reduce((t, a) => t + a.section179Deduction, 0));
    if (holders.length && difference !== 0) holders[0].section179Deduction = r2(holders[0].section179Deduction + difference);
    if (!holders.length) notes.push('Form 4562: the section 179 carryover has no business asset to go with; it is not deducted.');
  }
  const byActivity: Record<string, number> = {};
  assets.forEach(a => {
    a.total = r2(a.section179Deduction + a.specialAllowance + a.macrsDepreciation);
    if (!a.usedIn) {
      notes.push(`Form 4562: ${a.description} is not linked to a business or rental property, so its depreciation is not deducted.`);
      return;
    }
    byActivity[a.usedIn] = r2((byActivity[a.usedIn] || 0) + a.total);
  });
  lines['14'] = r2(assets.reduce((t, a) => t + a.specialAllowance, 0));
  lines['17'] = r2(assets.filter(a => !a.placedInServiceThisYear).reduce((t, a) => t + a.macrsDepreciation, 0));
  lines['19'] = r2(assets.filter(a => a.placedInServiceThisYear).reduce((t, a) => t + a.macrsDepreciation, 0));
  lines['22'] = r2(lines['12'] + lines['14'] + lines['17'] + lines['19']);
  return { lines, midQuarterConvention, assets, byActivity, notes };
}
