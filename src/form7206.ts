/**
 * Form 7206, Self-Employed Health Insurance Deduction (WP-F8), one for each trade or business under which a plan is
 * established, and Pub. 974 Worksheets W and X for a Marketplace plan that also has the premium tax credit.
 *
 * Sources, read 2026-12-25: Form 7206 and instructions 2024 and 2025 (irs-prior/f7206, i7206), the final 2026 form
 * (irs-pdf/f7206, created 4/15/26) and the draft 2026 instructions (irs-dft/i7206, May 26, 2026); Pub. 974 (2024) and
 * (2025), Self-Employed Health Insurance Deduction and PTC. No 2026 Pub. 974 exists yet.
 *
 * - Line 2: for each person covered, long-term care premiums up to the amount for the person's age at the end of the year;
 *   the total over all Forms 7206 "can't be more than the appropriate limit".
 * - Lines 4 to 10: the net profit of the business, less its share (line 4 / line 5) of Schedule 1 line 15 and its
 *   Schedule 1 line 16. Line 11: Medicare wages from the S corporation instead. Line 12: the Form 2555 exclusion.
 * - Pub. 974: "you may use any computation method ... as long as the sum of the deduction claimed for the premiums and the
 *   PTC computed ... is less than or equal to the enrollment premiums". The iterative method is used and, where it does not
 *   settle or when it is chosen, the simplified method.
 */
import { Form8962Result, FORM_8962_REPAYMENT_LIMITS } from './form8962.js';
import { LongTermCareInsuredPerson, PersonRole, SelfEmployedHealthPlan, TaxYear } from './types.js';

const r2 = (n: number) => Math.round(n * 100) / 100;
const positive = (v: unknown) => Math.max(0, Number(v) || 0);
const isBlank = (v: unknown) => v === undefined || v === null || String(v) === '';

/** Form 7206 line 2(b): the most long-term care premiums that count for one person, by age at the end of the year. */
export const LONG_TERM_CARE_PREMIUM_LIMITS: Record<TaxYear, { age40OrYounger: number; age41To50: number; age51To60: number; age61To70: number; age71OrOlder: number }> = {
  2024: { age40OrYounger: 470, age41To50: 880, age51To60: 1760, age61To70: 4710, age71OrOlder: 5880 },
  2025: { age40OrYounger: 480, age41To50: 900, age51To60: 1800, age61To70: 4810, age71OrOlder: 6020 },
  2026: { age40OrYounger: 500, age41To50: 930, age51To60: 1860, age61To70: 4960, age71OrOlder: 6200 },
};

export function longTermCarePremiumLimit(year: TaxYear, age: number): number {
  const limits = LONG_TERM_CARE_PREMIUM_LIMITS[year];
  return age <= 40 ? limits.age40OrYounger : age <= 50 ? limits.age41To50 : age <= 60 ? limits.age51To60 : age <= 70 ? limits.age61To70 : limits.age71OrOlder;
}

/** One source of self-employment income, for lines 4 and 5. */
export interface SelfEmploymentSource {
  /** 'business:1', 'farm:2', 'k1:3', or 'unlinked:taxpayer' for forms not linked to a business. */
  key: string;
  owner: PersonRole;
  /** Net profit, or the amount from Schedule SE line 4b under an optional method. */
  netProfit: number;
}

export interface Form7206Input {
  year: TaxYear;
  isJointReturn: boolean;
  plans: SelfEmployedHealthPlan[];
  longTermCareInsured: LongTermCareInsuredPerson[];
  ageOf: (person: 'taxpayer' | 'spouse') => number | null;
  sources: SelfEmploymentSource[];
  /** Schedule 1 line 15. */
  deductiblePartOfSelfEmploymentTax: number;
  retirementPlanDeductionBy: Record<PersonRole, number>;
  /** Pub. 974: the deduction for the Marketplace premiums, from the calculation with the premium tax credit. */
  marketplaceDeduction: number;
}

export interface Form7206ForBusiness {
  businessKey: string;
  owner: PersonRole;
  /** Lines 1 to 14, for the premiums that are not for a Marketplace plan with the credit (Pub. 974 nonspecified premiums). */
  lines: Record<string, number>;
  hasMarketplacePlan: boolean;
  /** Line 14 plus this business's part of the Marketplace deduction. */
  deduction: number;
}

export interface Form7206Result {
  forms: Form7206ForBusiness[];
  /** Schedule 1 line 17. */
  deduction: number;
  /** Pub. 974 Worksheet W line 14: the deduction for premiums with no premium tax credit. */
  deductionForOtherPremiums: number;
  /** Pub. 974 Worksheet W line 15, or undefined without a Marketplace plan. */
  marketplaceIncomeLimit?: number;
  marketplaceDeduction: number;
  notes: string[];
}

export function enteredSelfEmployedHealthPlans(plans: SelfEmployedHealthPlan[] | undefined, isJointReturn: boolean): SelfEmployedHealthPlan[] {
  return (plans || []).filter(plan => isJointReturn || plan.owner !== 'spouse');
}

export function computeForm7206(input: Form7206Input): Form7206Result {
  const notes: string[] = [];
  const { sources } = input;
  const unlinkedKey = (owner: PersonRole) => `unlinked:${owner}`;
  const isShareholderPlan = (plan: SelfEmployedHealthPlan) => plan.businessKey === 's_corporation';
  const keyOf = (plan: SelfEmployedHealthPlan) => (isShareholderPlan(plan) ? `s_corporation:${plan.owner === 'spouse' ? 'spouse' : 'taxpayer'}:${plan.id}` : plan.businessKey || unlinkedKey(plan.owner === 'spouse' ? 'spouse' : 'taxpayer'));
  const ownerOfPlan = (plan: SelfEmployedHealthPlan): PersonRole => sources.find(s => s.key === plan.businessKey)?.owner || (plan.owner === 'spouse' ? 'spouse' : 'taxpayer');

  // Line 2, one person at a time: the limit is for all of the person's contracts together.
  const limitUsed: Record<string, number> = {};
  const longTermCareByPlan = new Map<number, number>();
  input.longTermCareInsured.forEach(row => {
    if (row.person === 'spouse' && !input.isJointReturn) return;
    const who = row.person === 'spouse' ? 'spouse' : row.person === 'other' ? `other:${(row.name || String(row.id)).trim().toLowerCase()}` : 'taxpayer';
    const age = isBlank(row.ageAtYearEnd) ? (row.person === 'other' ? null : input.ageOf(row.person === 'spouse' ? 'spouse' : 'taxpayer')) : Number(row.ageAtYearEnd);
    if (age === null) {
      if (positive(row.premiumsPaid) > 0) notes.push('Form 7206 line 2: enter the age or date of birth of each person with long-term care insurance; until then the limit for age 40 or younger is used.');
    }
    const allowed = Math.min(positive(row.premiumsPaid), Math.max(0, longTermCarePremiumLimit(input.year, age ?? 0) - (limitUsed[who] || 0)));
    limitUsed[who] = (limitUsed[who] || 0) + allowed;
    const plan = input.plans.find(p => Number(p.id) === Number(row.planId)) || input.plans[0];
    if (plan) longTermCareByPlan.set(plan.id, r2((longTermCareByPlan.get(plan.id) || 0) + allowed));
  });

  const keys = Array.from(new Set(input.plans.map(keyOf)));
  const otherEarnedIncomeOf = (key: string) => input.plans.filter(p => keyOf(p) === key && !isShareholderPlan(p)).reduce((t, p) => t + positive(p.otherEarnedIncome), 0);
  const allProfits = r2(sources.reduce((t, s) => t + Math.max(0, s.netProfit), 0) + keys.reduce((t, key) => t + otherEarnedIncomeOf(key), 0));
  let marketplaceIncomeLimit = 0;
  const forms = keys.map((key): Form7206ForBusiness => {
    const plans = input.plans.filter(p => keyOf(p) === key);
    const owner = ownerOfPlan(plans[0]);
    const premiumsOf = (p: SelfEmployedHealthPlan) => Math.max(0, positive(p.premiums) - positive(p.premiumsForMonthsWithEmployerPlan));
    const L: Record<string, number> = {};
    L['1'] = r2(plans.filter(p => !p.isMarketplacePlan).reduce((t, p) => t + premiumsOf(p), 0));
    L['2'] = r2(plans.reduce((t, p) => t + (longTermCareByPlan.get(p.id) || 0), 0));
    L['3'] = r2(L['1'] + L['2']);
    if (isShareholderPlan(plans[0])) {
      L['11'] = r2(Math.max(...plans.map(p => positive(p.sCorporationMedicareWages))));
    } else {
      L['4'] = r2(Math.max(0, sources.find(s => s.key === key)?.netProfit || 0) + otherEarnedIncomeOf(key));
      L['5'] = allProfits;
      L['6'] = L['5'] > 0 ? L['4'] / L['5'] : 0;
      L['7'] = r2(input.deductiblePartOfSelfEmploymentTax * L['6']);
      L['8'] = r2(L['4'] - L['7']);
      const ownerProfits = sources.filter(s => s.owner === owner).reduce((t, s) => t + Math.max(0, s.netProfit), 0) + otherEarnedIncomeOf(key);
      const typedRetirement = plans.filter(p => !isBlank(p.retirementPlanDeduction));
      L['9'] = r2(typedRetirement.length ? typedRetirement.reduce((t, p) => t + positive(p.retirementPlanDeduction), 0)
        : ownerProfits > 0 ? input.retirementPlanDeductionBy[owner] * Math.min(1, L['4'] / ownerProfits) : 0);
      L['10'] = r2(L['8'] - L['9']);
    }
    L['12'] = r2(plans.reduce((t, p) => t + positive(p.foreignEarnedIncomeExcluded), 0));
    L['13'] = r2(Math.max(0, (L['11'] ?? L['10']) - L['12']));
    L['14'] = r2(Math.min(L['3'], L['13']));
    const hasMarketplacePlan = plans.some(p => p.isMarketplacePlan);
    if (hasMarketplacePlan) marketplaceIncomeLimit += L['13'];
    if (L['13'] === 0 && (L['3'] > 0 || hasMarketplacePlan)) notes.push('Form 7206: a health plan gets no deduction, because the business it is entered under has no profit (or S corporation wages) on this return. Check the business chosen for the plan.');
    return { businessKey: key, owner, lines: L, hasMarketplacePlan, deduction: L['14'] };
  });
  const deductionForOtherPremiums = r2(forms.reduce((t, f) => t + f.lines['14'], 0));
  const marketplaceForms = forms.filter(f => f.hasMarketplacePlan);
  const marketplaceDeduction = marketplaceForms.length ? input.marketplaceDeduction : 0;
  // The Marketplace deduction, shared by the income each business has left for it.
  const roomOf = (f: Form7206ForBusiness) => Math.max(0, f.lines['13'] - f.lines['14']);
  const totalRoom = marketplaceForms.reduce((t, f) => t + roomOf(f), 0);
  marketplaceForms.forEach(f => { f.deduction = r2(f.lines['14'] + (totalRoom > 0 ? marketplaceDeduction * roomOf(f) / totalRoom : 0)); });
  return {
    forms, deduction: r2(deductionForOtherPremiums + marketplaceDeduction), deductionForOtherPremiums,
    marketplaceIncomeLimit: marketplaceForms.length ? r2(Math.max(0, marketplaceIncomeLimit - deductionForOtherPremiums)) : undefined,
    marketplaceDeduction: r2(marketplaceDeduction), notes,
  };
}

/** Pub. 974 specified premiums: Worksheet W lines 1 and 2, from the Forms 1095-A for the months of self-employment. */
export interface MarketplacePremiums { premiums: number; advancePayments: number; firstMonth: number; lastMonth: number }

export function marketplacePremiums(plans: SelfEmployedHealthPlan[], form8962: Form8962Result): MarketplacePremiums {
  const plan = plans.filter(p => p.isMarketplacePlan);
  const month = (v: unknown, otherwise: number) => (isBlank(v) ? otherwise : Math.min(12, Math.max(1, Math.floor(Number(v) || otherwise))));
  const firstMonth = Math.min(...plan.map(p => month(p.firstMonthSelfEmployed, 1)));
  const lastMonth = Math.max(firstMonth, ...plan.map(p => month(p.lastMonthSelfEmployed, 12)));
  const monthsCounted = form8962.monthlyPremiums.slice(firstMonth - 1, lastMonth);
  const allPremiums = r2(monthsCounted.reduce((t, m) => t + m.enrollmentPremium, 0));
  const allAdvance = r2(monthsCounted.reduce((t, m) => t + m.advancePayment, 0));
  const typed = plan.filter(p => !isBlank(p.premiums) && positive(p.premiums) > 0);
  const premiums = r2(typed.length ? typed.reduce((t, p) => t + Math.max(0, positive(p.premiums) - positive(p.premiumsForMonthsWithEmployerPlan)), 0)
    : Math.max(0, allPremiums - plan.reduce((t, p) => t + positive(p.premiumsForMonthsWithEmployerPlan), 0)));
  const share = allPremiums > 0 ? Math.min(1, premiums / allPremiums) : 1;
  return { premiums, advancePayments: r2(allAdvance * share), firstMonth, lastMonth };
}

/** Step 3 Worksheet line 6: the premium tax credit (Form 8962 column (e)) of the months of self-employment. */
export function premiumTaxCreditOverMonths(form8962: Form8962Result, firstMonth: number, lastMonth: number): number {
  if (!form8962.allowedCredit) return 0;
  if (form8962.usedAnnualCalculation) return r2((form8962.lines['11e'] || 0) * (lastMonth - firstMonth + 1) / 12);
  return r2(form8962.months.filter(m => m.month >= firstMonth && m.month <= lastMonth).reduce((t, m) => t + m.premiumTaxCreditAllowed, 0));
}

export interface MarketplaceDeductionLimits {
  worksheetW: Record<string, number>;
  /** Only when advance payments were made. */
  worksheetX?: Record<string, number>;
  /** Worksheet X line 30, or Worksheet W line 16: the most that can be deducted for the Marketplace premiums. */
  maximumDeduction: number;
}

/**
 * Worksheets W (lines 1-3 and 13-19) and X (lines 14-30). `incomeWithoutRepayment` is Worksheet X line 14: household income
 * with Worksheet W line 17 as the deduction. For 2026 there is no repayment limit (P.L. 119-21), so line 25 is all of the
 * advance payments, as the worksheet does at 400% of the poverty line.
 */
export function marketplaceDeductionLimits(input: { year: TaxYear; filingStatus: string; marketplace: MarketplacePremiums; incomeLimit: number; incomeWithoutRepayment: number; povertyLine: number }): MarketplaceDeductionLimits {
  const W: Record<string, number> = {};
  W['1'] = input.marketplace.premiums;
  W['2'] = input.marketplace.advancePayments;
  W['3'] = r2(Math.max(0, W['1'] - W['2']));
  W['15'] = input.incomeLimit;
  W['16'] = Math.min(W['3'], W['15']);
  if (!(W['2'] > 0)) return { worksheetW: W, maximumDeduction: W['16'] };
  W['19'] = r2(W['15'] - W['16']);
  const X: Record<string, number> = { '6': W['16'], '14': input.incomeWithoutRepayment, '17b': input.povertyLine };
  const limits = FORM_8962_REPAYMENT_LIMITS[input.year];
  let line25 = W['2'];
  if (limits) {
    const column = input.filingStatus === 'single' ? 0 : 1;
    const percentAfter = (limit: number) => (X['17b'] > 0 ? Math.floor(Math.max(0, X['14'] - Math.min(W['19'], limit)) * 100 / X['17b'] + 1e-9) : 0);
    X['18'] = percentAfter(limits.below200[column]);
    if (X['18'] < 200) line25 = limits.below200[column];
    else {
      X['21'] = percentAfter(limits.below300[column]);
      if (X['21'] < 300) line25 = limits.below300[column];
      else {
        X['24'] = percentAfter(limits.below400[column]);
        if (X['24'] < 400) line25 = limits.below400[column];
      }
    }
  }
  X['25'] = line25;
  X['26'] = r2(X['6'] + X['25']);
  X['27'] = W['1'];
  X['28'] = Math.min(X['26'], X['27']);
  X['29'] = W['15'];
  X['30'] = Math.min(X['28'], X['29']);
  return { worksheetW: W, worksheetX: X, maximumDeduction: X['30'] };
}
