/**
 * Form 8962, Premium Tax Credit (2024 and 2025 forms and instructions; 2026 form and the draft 2026 instructions of
 * October 20, 2026), figured from the Forms 1095-A entered (WP-F8).
 *
 * Part I. Line 1 is the tax family: the filer (unless someone can claim them as a dependent), the spouse on a joint
 * return (same test) and the dependents claimed. Line 2a is Worksheet 1-1 (AGI, tax-exempt interest, the Form 2555
 * exclusion and the social security benefits not taxed); line 2b the modified AGI of dependents who must file (an
 * input); line 3 their total (not below zero). Line 4 is the federal poverty line of the year before (Tables 1-1, 1-2
 * and 1-3: 48 states and DC, Alaska, Hawaii). Line 5 is Worksheet 2: 401 when line 3 is more than four times line 4,
 * otherwise line 3 / line 4 x 100 with the decimals dropped. Line 7 is Table 2; 8a = line 3 x line 7 and 8b = 8a / 12,
 * each rounded to whole dollars.
 *
 * Part II. Line 11 (annual) is used when every policy covers all 12 months with the same premium and second lowest
 * cost silver plan (SLCSP) premium every month and no policy amounts are allocated; otherwise lines 12-23 (monthly).
 * Column (a) adds the premiums of all statements, column (f) the advance payments; column (b) takes the SLCSP premium
 * of one statement for policies in the same state, adds it across states, and adds it across the statements each
 * spouse's family received for the months before the first full month of marriage. (c) is 8a or 8b, (d) = (b) - (c)
 * not below zero, (e) the smaller of (a) and (d). Line 24 adds (e), 25 adds (f); 26 = 24 - 25 when positive (Schedule 3
 * line 9).
 *
 * Part III. 27 = 25 - 24 when positive. 2024 and 2025: line 28 is Table 5 (single, or any other filing status, by the
 * line 5 band; blank at 400 or more) and 29 the smaller of 27 and 28 (Schedule 2 line 1a). 2026: the repayment limit is
 * repealed (P.L. 119-21 section 71305, striking IRC 36B(f)(2)(B)); lines 28 and 29 are "Reserved for future use" and
 * line 27 goes to Schedule 2 line 1a.
 *
 * Who is not allowed the credit (only column (f) is completed and line 24 is zero): married filing separately without
 * the domestic abuse or spousal abandonment exception (item A); household income below 100% of the poverty line unless
 * the Marketplace estimated it at 100% or more and advance payments were made (2024 and 2025 also: a lawfully present
 * alien not eligible for Medicaid because of immigration status); 2026: line 5 of 401 (line 6 "Yes", the 400% limit
 * returns since the temporary percentages of IRC 36B(b)(3)(A)(iii) ended with 2025). 2026 also excludes a policy
 * enrolled in during a Marketplace special enrollment period based on expected household income and not connected
 * with a qualifying life event (P.L. 119-21 section 71304): its premiums are not counted, its advance payments are.
 *
 * Part IV (allocation of policy amounts with another tax family) is applied per statement for the months given:
 * situations 1 and 4 apply one share to columns A, B and C; situation 2 (married at year end, separate returns) takes
 * 50% of columns A and C and leaves B as entered (the SLCSP premium for the filer's own coverage family); situation 3
 * (no advance payments) applies the share to column A only.
 */
import { MarketplaceStatement, PremiumTaxCreditFacts, TaxYear } from './types.js';

const r2 = (n: number) => Math.round(n * 100) / 100;
const pos = (v: unknown) => Math.max(0, Number(v) || 0);
const wholeDollars = (n: number) => Math.round(n);

/** The federal poverty line tables of the instructions: the amount for 1 to 8 people and for each additional person. */
export interface PovertyLineTable { firstEight: number[]; eachAdditional: number }
export type PovertyLineRegion = 'contiguous' | 'alaska' | 'hawaii';

/**
 * Form 8962 instructions Tables 1-1, 1-2 and 1-3. 2024 uses the 2023 poverty lines, 2025 the 2024 lines and 2026 the
 * 2025 lines ("For 2025, the 2024 federal poverty lines are used for this purpose").
 */
export const FORM_8962_POVERTY_LINES: Record<TaxYear, Record<PovertyLineRegion, PovertyLineTable>> = {
  2024: {
    contiguous: { firstEight: [14580, 19720, 24860, 30000, 35140, 40280, 45420, 50560], eachAdditional: 5140 },
    alaska: { firstEight: [18210, 24640, 31070, 37500, 43930, 50360, 56790, 63220], eachAdditional: 6430 },
    hawaii: { firstEight: [16770, 22680, 28590, 34500, 40410, 46320, 52230, 58140], eachAdditional: 5910 },
  },
  2025: {
    contiguous: { firstEight: [15060, 20440, 25820, 31200, 36580, 41960, 47340, 52720], eachAdditional: 5380 },
    alaska: { firstEight: [18810, 25540, 32270, 39000, 45730, 52460, 59190, 65920], eachAdditional: 6730 },
    hawaii: { firstEight: [17310, 23500, 29690, 35880, 42070, 48260, 54450, 60640], eachAdditional: 6190 },
  },
  2026: {
    contiguous: { firstEight: [15650, 21150, 26650, 32150, 37650, 43150, 48650, 54150], eachAdditional: 5500 },
    alaska: { firstEight: [19550, 26430, 33310, 40190, 47070, 53950, 60830, 67710], eachAdditional: 6880 },
    hawaii: { firstEight: [17990, 24320, 30650, 36980, 43310, 49640, 55970, 62300], eachAdditional: 6330 },
  },
};

export function povertyLineFor(year: TaxYear, region: PovertyLineRegion, familySize: number): number {
  const table = FORM_8962_POVERTY_LINES[year][region];
  if (familySize <= 0) return 0;
  if (familySize <= 8) return table.firstEight[familySize - 1];
  return table.firstEight[7] + (familySize - 8) * table.eachAdditional;
}

/**
 * Table 2 (applicable figure), in ten-thousandths, as straight lines between these points of line 5; the printed
 * tables are these lines rounded half up to four decimals (every row of the 2024, 2025 and 2026 tables was checked).
 * 2024 and 2025 (IRC 36B(b)(3)(A)(iii)): 0 below 150, 0 to 2% from 150 to 200, to 4% at 250, to 6% at 300, to 8.5% at
 * 400 and 8.5% above. 2026 (Rev. Proc. 2025-25 section 4.01): 2.10% below 133, 3.14% at 133 to 4.19% at 150, to 6.60%
 * at 200, to 8.44% at 250, to 9.96% at 300, and 9.96% from 300 through 400.
 */
export const FORM_8962_APPLICABLE_FIGURE_POINTS: Record<TaxYear, { belowFirstPoint: number; points: [number, number][] }> = {
  2024: { belowFirstPoint: 0, points: [[150, 0], [200, 200], [250, 400], [300, 600], [400, 850]] },
  2025: { belowFirstPoint: 0, points: [[150, 0], [200, 200], [250, 400], [300, 600], [400, 850]] },
  2026: { belowFirstPoint: 210, points: [[133, 314], [150, 419], [200, 660], [250, 844], [300, 996], [400, 996]] },
};

export function applicableFigureFor(year: TaxYear, line5Percent: number): number {
  const { belowFirstPoint, points } = FORM_8962_APPLICABLE_FIGURE_POINTS[year];
  if (line5Percent < points[0][0]) return belowFirstPoint / 10000;
  for (let i = 1; i < points.length; i++) {
    const [lowPercent, lowFigure] = points[i - 1];
    const [highPercent, highFigure] = points[i];
    if (line5Percent <= highPercent) {
      const figure = lowFigure + ((highFigure - lowFigure) * (line5Percent - lowPercent)) / (highPercent - lowPercent);
      return Math.floor(figure + 0.5 + 1e-9) / 10000;
    }
  }
  return points[points.length - 1][1] / 10000;
}

/** Table 5, the repayment limit for 2024 and 2025 by line 5 band: [single, any other filing status]. Repealed for 2026. */
export const FORM_8962_REPAYMENT_LIMITS: Partial<Record<TaxYear, { below200: [number, number]; below300: [number, number]; below400: [number, number] }>> = {
  2024: { below200: [375, 750], below300: [950, 1900], below400: [1575, 3150] },
  2025: { below200: [375, 750], below300: [975, 1950], below400: [1625, 3250] },
};

export const MONTH_NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export interface Form8962MonthRow {
  month: number;
  /** Columns (a) to (f) of lines 12-23. */
  enrollmentPremium: number;
  secondLowestCostSilverPlanPremium: number;
  contributionAmount: number;
  maximumPremiumAssistance: number;
  premiumTaxCreditAllowed: number;
  advancePayment: number;
}

export interface Form8962Result {
  /** Lines 1-5, 7, 8a, 8b, 11a-11f (line 11 columns), 24-29 as the year's form numbers them. */
  lines: Record<string, number>;
  /** Line 4 table used. */
  povertyLineRegion: PovertyLineRegion;
  /** Line 10: true when line 11 (annual) was used. */
  usedAnnualCalculation: boolean;
  /** Lines 12-23, one row a month (empty when line 11 was used). */
  months: Form8962MonthRow[];
  /** The filer is an applicable taxpayer allowed the credit (otherwise only column (f) is completed). */
  allowedCredit: boolean;
  /** Premiums and advance payments of each month after the Part IV allocation, also when no credit is allowed (Pub. 974). */
  monthlyPremiums: { enrollmentPremium: number; advancePayment: number }[];
  /** Schedule 3 line 9. */
  netPremiumTaxCredit: number;
  /** Schedule 2 line 1a. */
  excessAdvancePaymentRepayment: number;
  notes: string[];
}

export interface Form8962Input {
  year: TaxYear;
  filingStatus: string;
  statements: MarketplaceStatement[];
  facts: PremiumTaxCreditFacts;
  /** Line 1 counts. */
  filerCanBeClaimedAsDependent: boolean;
  spouseInTaxFamily: boolean;
  dependentsClaimed: number;
  /** Worksheet 1-1 lines 1-4. */
  adjustedGrossIncome: number;
  taxExemptInterest: number;
  foreignEarnedIncomeExclusion: number;
  socialSecurityNotTaxed: number;
  residentState: string;
}

function monthAmount(statement: MarketplaceStatement, column: 'enrollmentPremiumMonth' | 'secondLowestCostSilverPlanPremiumMonth' | 'advancePremiumTaxCreditMonth', month: number): number {
  return pos((statement as unknown as Record<string, unknown>)[`${column}${month}`]);
}

/** The month (1-12) that is the first full month of marriage, or 13 when there is none in the year (married in December after the 1st). */
function firstFullMonthOfMarriage(marriageDate: string | undefined, year: number): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(marriageDate || ''));
  if (!m || Number(m[1]) !== year) return null;
  const month = Number(m[2]);
  const day = Number(m[3]);
  return day === 1 ? month : month + 1;
}

/** A statement's amounts for one month after the Part IV allocation, before rounding. */
function allocatedMonth(statement: MarketplaceStatement, month: number, allowedCredit: boolean, year: TaxYear) {
  let premium = monthAmount(statement, 'enrollmentPremiumMonth', month);
  let silverPlan = monthAmount(statement, 'secondLowestCostSilverPlanPremiumMonth', month);
  let advance = monthAmount(statement, 'advancePremiumTaxCreditMonth', month);
  const situation = statement.allocationSituation || '';
  const start = Math.min(12, Math.max(1, Math.floor(Number(statement.allocationStartMonth) || 1)));
  const stop = Math.min(12, Math.max(start, Math.floor(Number(statement.allocationStopMonth) || 12)));
  if (situation && month >= start && month <= stop) {
    const share = Math.min(1, pos(statement.allocationShareOfPolicy));
    if (situation === 'divorced_or_separated' || situation === 'other_shared_policy') {
      premium *= share; silverPlan *= share; advance *= share;
    } else if (situation === 'married_filing_separately') {
      premium = allowedCredit ? premium * 0.5 : premium;
      advance *= 0.5;
    } else if (situation === 'no_advance_payments') {
      premium *= share;
    }
  }
  // 2026: a policy enrolled in during an income-based special enrollment period is not a qualified health plan.
  if (year >= 2026 && statement.incomeBasedSpecialEnrollment) { premium = 0; silverPlan = 0; }
  return { premium, silverPlan, advance };
}

export function computeForm8962(input: Form8962Input): Form8962Result | null {
  const { year, facts } = input;
  const statements = (input.statements || []).filter(s => !s.isVoid);
  if (statements.length === 0) return null;
  const notes: string[] = [];
  const L: Record<string, number> = {};
  const isSeparate = input.filingStatus === 'married_separate';

  // Line 1.
  const familySize = (input.filerCanBeClaimedAsDependent ? 0 : 1) + (input.spouseInTaxFamily ? 1 : 0) + Math.max(0, Math.floor(input.dependentsClaimed));
  L['1'] = familySize;
  // Lines 2a, 2b, 3 (Worksheets 1-1 and 1-2).
  L['2a'] = r2(input.adjustedGrossIncome + input.taxExemptInterest + input.foreignEarnedIncomeExclusion + Math.max(0, input.socialSecurityNotTaxed));
  L['2b'] = r2(Number(facts.dependentsModifiedAgi) || 0);
  L['3'] = r2(Math.max(0, L['2a'] + L['2b']));
  // Line 4.
  const stateCode = String(input.residentState || '').toUpperCase();
  const region: PovertyLineRegion = facts.povertyLineTable === 'alaska' || facts.povertyLineTable === 'hawaii' || facts.povertyLineTable === 'contiguous'
    ? facts.povertyLineTable
    : stateCode === 'AK' ? 'alaska' : stateCode === 'HI' ? 'hawaii' : 'contiguous';
  L['4'] = povertyLineFor(year, region, familySize);
  // Line 5 (Worksheet 2).
  L['5'] = L['4'] <= 0 ? 0 : L['3'] > L['4'] * 4 ? 401 : Math.floor((L['3'] * 100) / L['4'] + 1e-9);

  const anyAdvance = statements.some(s => MONTH_NUMBERS.some(m => monthAmount(s, 'advancePremiumTaxCreditMonth', m) > 0));
  let allowedCredit = true;
  if (input.filerCanBeClaimedAsDependent) {
    allowedCredit = false;
    notes.push('Form 8962: someone can claim you as a dependent, so you can\'t take the premium tax credit; the person who claims you files Form 8962 for your coverage.');
  } else if (isSeparate && !facts.domesticAbuseOrAbandonmentException) {
    allowedCredit = false;
    notes.push('Form 8962: married filing separately without the domestic abuse or spousal abandonment exception (item A), so you are not an applicable taxpayer; only the advance payments (column (f)) are reconciled.');
  } else if (L['5'] < 100) {
    const estimatedException = !!facts.marketplaceEstimatedIncomeAtLeastPovertyLine && anyAdvance;
    const alienException = year <= 2025 && !!facts.lawfullyPresentAlienIneligibleForMedicaid;
    if (!estimatedException && !alienException) {
      allowedCredit = false;
      notes.push('Form 8962 line 5: household income is below 100% of the federal poverty line and neither exception applies (the Marketplace estimated at least 100% and advance payments were made' + (year <= 2025 ? ', or a lawfully present alien not eligible for Medicaid' : '') + '), so the credit is not allowed.');
    }
  } else if (year >= 2026 && L['5'] > 400) {
    allowedCredit = false;
    L['6'] = 1;
    notes.push('Form 8962 line 6: household income is more than 400% of the federal poverty line, so for 2026 the credit is not allowed and all advance payments are repaid.');
  }
  if (year >= 2026 && L['6'] === undefined) L['6'] = 0;
  const monthlyPremiums = MONTH_NUMBERS.map(m => {
    const parts = statements.map(s => allocatedMonth(s, m, true, year));
    return { enrollmentPremium: parts.reduce((t, p) => t + p.premium, 0), advancePayment: parts.reduce((t, p) => t + p.advance, 0) };
  });
  if (!allowedCredit && !anyAdvance) {
    notes.push('Form 8962: no advance payments were made and no credit is allowed, so the form is not filed.');
    return { lines: { ...L, '24': 0, '25': 0 }, povertyLineRegion: region, usedAnnualCalculation: false, months: [], allowedCredit, monthlyPremiums, netPremiumTaxCredit: 0, excessAdvancePaymentRepayment: 0, notes };
  }
  if (allowedCredit) {
    L['7'] = applicableFigureFor(year, L['5']);
    L['8a'] = wholeDollars(L['3'] * L['7']);
    L['8b'] = wholeDollars(L['8a'] / 12);
  }

  // Column (b) combining: one statement's SLCSP premium per state (the largest when they differ), added across states,
  // and across the two spouses' families before the first full month of marriage.
  const marriageMonth = firstFullMonthOfMarriage(facts.marriageDateThisYear, year);
  const combineSilverPlan = (perStatement: number[], month: number): number => {
    const byGroup = new Map<string, number>();
    statements.forEach((s, i) => {
      const beforeMarriage = marriageMonth !== null && month < marriageMonth;
      const key = String(s.policyState || '').toUpperCase() + (beforeMarriage ? `|${s.enrolledBy === 'spouse' ? 'spouse' : 'taxpayer'}` : '');
      byGroup.set(key, Math.max(byGroup.get(key) || 0, perStatement[i]));
    });
    return Array.from(byGroup.values()).reduce((t, v) => t + v, 0);
  };

  // Line 10: every policy covers all 12 months with the same premium each month, and the combined SLCSP premium
  // (column (b)) is the same every month; no policy amounts are allocated.
  const anyAllocation = statements.some(s => !!s.allocationSituation);
  const allocatedByMonth = MONTH_NUMBERS.map(m => statements.map(s => allocatedMonth(s, m, allowedCredit, year)));
  const combinedSilverPlanByMonth = MONTH_NUMBERS.map((m, i) => combineSilverPlan(allocatedByMonth[i].map(p => p.silverPlan), m));
  const constantFullYear = statements.every(s => {
    const premiums = MONTH_NUMBERS.map(m => monthAmount(s, 'enrollmentPremiumMonth', m));
    const silver = MONTH_NUMBERS.map(m => monthAmount(s, 'secondLowestCostSilverPlanPremiumMonth', m));
    return premiums.every(p => p > 0 && p === premiums[0]) && silver.every(p => p === silver[0]);
  }) && combinedSilverPlanByMonth.every(v => v === combinedSilverPlanByMonth[0]);
  const usedAnnual = !anyAllocation && constantFullYear && !(year >= 2026 && statements.some(s => s.incomeBasedSpecialEnrollment));
  const months: Form8962MonthRow[] = [];
  if (usedAnnual) {
    L['11f'] = wholeDollars(allocatedByMonth.reduce((t, parts) => t + parts.reduce((u, p) => u + p.advance, 0), 0));
    if (allowedCredit) {
      L['11a'] = wholeDollars(allocatedByMonth.reduce((t, parts) => t + parts.reduce((u, p) => u + p.premium, 0), 0));
      // One statement's line 33B per state; the spouses' statements added when married in December.
      L['11b'] = wholeDollars(combinedSilverPlanByMonth.reduce((t, v) => t + v, 0));
      L['11c'] = L['8a'];
      L['11d'] = Math.max(0, L['11b'] - L['11c']);
      L['11e'] = Math.min(L['11a'], L['11d']);
    }
    L['24'] = allowedCredit ? L['11e'] : 0;
    L['25'] = L['11f'];
  } else {
    MONTH_NUMBERS.forEach(m => {
      const parts = allocatedByMonth[m - 1];
      const advance = parts.reduce((t, p) => t + wholeDollars(p.advance), 0);
      const premium = allowedCredit ? parts.reduce((t, p) => t + wholeDollars(p.premium), 0) : 0;
      const silverPlan = allowedCredit ? combineSilverPlan(parts.map(p => wholeDollars(p.silverPlan)), m) : 0;
      const blank = premium === 0 && silverPlan === 0;
      const contribution = allowedCredit && !blank ? L['8b'] : 0;
      const assistance = Math.max(0, silverPlan - contribution);
      months.push({ month: m, enrollmentPremium: premium, secondLowestCostSilverPlanPremium: silverPlan, contributionAmount: contribution,
        maximumPremiumAssistance: allowedCredit && !blank ? assistance : 0, premiumTaxCreditAllowed: allowedCredit && !blank ? Math.min(premium, assistance) : 0, advancePayment: advance });
    });
    L['24'] = months.reduce((t, r) => t + r.premiumTaxCreditAllowed, 0);
    L['25'] = months.reduce((t, r) => t + r.advancePayment, 0);
    const unpaid = months.filter(r => r.enrollmentPremium === 0 && r.secondLowestCostSilverPlanPremium > 0).map(r => MONTH_NAMES[r.month - 1]);
    if (unpaid.length > 0) notes.push(`Form 8962: no enrollment premium is entered for ${unpaid.join(', ')}, so no credit is figured for ${unpaid.length === 1 ? 'that month' : 'those months'}.`);
  }

  // Lines 26-29.
  let net = 0;
  let repayment = 0;
  if (L['24'] >= L['25']) {
    L['26'] = r2(L['24'] - L['25']);
    net = L['26'];
  } else {
    L['27'] = r2(L['25'] - L['24']);
    const limits = FORM_8962_REPAYMENT_LIMITS[year];
    if (limits) {
      const column = input.filingStatus === 'single' ? 0 : 1;
      const limit = L['5'] < 200 ? limits.below200[column] : L['5'] < 300 ? limits.below300[column] : L['5'] < 400 ? limits.below400[column] : null;
      if (limit !== null) L['28'] = limit;
      L['29'] = limit === null ? L['27'] : Math.min(L['27'], limit);
      repayment = L['29'];
    } else {
      repayment = L['27'];
    }
  }
  if (anyAllocation) notes.push('Form 8962 Part IV: policy amounts are allocated with another tax family as entered on the Forms 1095-A.');
  if (statements.some(s => s.allocationSituation === 'married_filing_separately')) {
    notes.push('Form 8962 Part IV, allocation situation 2: column B is not allocated; enter on that Form 1095-A the second lowest cost silver plan premium for your own coverage family.');
  }
  return { lines: L, povertyLineRegion: region, usedAnnualCalculation: usedAnnual, months, allowedCredit, monthlyPremiums, netPremiumTaxCredit: net, excessAdvancePaymentRepayment: repayment, notes };
}
