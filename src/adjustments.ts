/**
 * Schedule 1 Part II adjustments with limits of their own (WP-F5): the traditional IRA deduction (line 20), the HSA
 * deduction (line 13, Form 8889 Part I), the student loan interest deduction (line 21) and the self-employed SEP,
 * SIMPLE and qualified plan deduction (line 16); and Schedule 1-A Parts II to V (qualified tips, overtime, car loan
 * interest and the enhanced deduction for seniors). The engine
 * (src/tax-engine.ts) gathers each person's facts and the modified AGI; this module does the worksheet arithmetic.
 *
 * Sources, read 2026-11-29:
 * - Pub. 590-A for 2024 (irs-prior/p590a--2024), 2025 (irs-pdf/p590a, Jan 15, 2026) and 2026 (draft irs-dft/p590a--dft,
 *   Nov 10, 2026): General Limit, Kay Bailey Hutchison Spousal IRA Limit, What Is Compensation, Tables 1-2 and 1-3,
 *   Worksheet 1-1 (modified AGI), Worksheet 1-2 (reduced IRA deduction) with Examples 1 and 2, Appendix B (social
 *   security recipients).
 * - Form 1040 instructions, Schedule 1 line 20 and the IRA Deduction Worksheet, for 2024, 2025 and 2026 (draft of
 *   Nov 24, 2026).
 * - Notice 2023-75 (2024), Notice 2024-80 (2025) and Notice 2025-67 (2026): IRC 219(b)(5)(A) deductible amount,
 *   219(b)(5)(B) age-50 increase, 219(g)(3)(B)(i)/(ii)/(iii) and 219(g)(7)(A) applicable amounts.
 * - Form 8889 and its instructions for 2024 (irs-prior), 2025 (irs-pdf i8889, Nov 25, 2025) and 2026 (final form
 *   irs-pdf/f8889, draft instructions irs-dft/i8889--dft): Part I lines 1-13, the Line 3 Limitation Chart and Worksheet,
 *   the line 6 rules for spouses with separate HSAs, the Additional Contribution Amount Worksheet and the Employer
 *   Contribution Worksheet. Rev. Proc. 2023-23, 2024-25 and 2025-19 (self-only and family limits). Pub. 969 for 2024,
 *   2025 and the 2026 draft (Nov 17, 2026): Limit on Contributions, last-month rule, rules for married people,
 *   Enrolled in Medicare.
 * - Form 1040 instructions, Schedule 1 line 21 and the Student Loan Interest Deduction Worksheet, for 2024, 2025 and
 *   2026 (draft of Nov 24, 2026); Pub. 970 (2024 and 2025) chapter 4, Worksheet 4-1 and the examples; Rev. Proc.
 *   2023-34, 2024-40 and 2025-32 (phase-out amounts).
 * - Pub. 560 for 2024 and 2025 (Feb 18, 2026): chapter 2 (SEP), chapter 3 (SIMPLE IRA plans: salary reduction,
 *   catch-up, matching and nonelective contributions, compensation of the self-employed), chapter 4 (qualified plans),
 *   chapter 5 (Rate Table, Rate Worksheet and Deduction Worksheet for Self-Employed) and the examples. Notices 2023-75,
 *   2024-80 and 2025-67: IRC 415(c)(1)(A), 402(g)(1), 401(a)(17), 408(p)(2)(E), 414(v)(2)(B) and (E) limits.
 * - Schedule 1-A for 2025 (irs-pdf/f1040s1a, created 11/4/25) and its instructions in the 2025 Form 1040 instructions;
 *   the 2026 draft Schedule 1-A (created 6/16/26) and its instructions in the 2026 draft Form 1040 instructions
 *   (Nov 24, 2026); Notice 2025-69; the list of occupations that customarily and regularly received tips
 *   (IRS.gov/TippedOccupations, page updated June 28, 2026); the 2026 Instructions for Forms W-2 and W-3 (box 12 code
 *   TP, box 14b).
 */
import { isAmountEntered } from './entered-amounts.js';
import { FilerInfo, HsaAccount, PersonRole, SeRetirementPlan, TaxAppState, TaxYear, VehicleLoan, W2Data, W2Summary } from './types.js';
import { ageAtEndOfYear } from './household.js';
import { w2Box12Entries } from './income-docs.js';
import { dollarsAndCents } from './amount-text.js';

const r2 = (n: number) => Math.round(n * 100) / 100;

/** A modified-AGI range over which the IRA deduction limit phases out: [amount it starts above, amount it ends at]. */
export type PhaseoutRange = [number, number];

export interface IraYearLimits {
  /** IRC 219(b)(5)(A) deductible amount. */
  limit: number;
  /** IRC 219(b)(5)(B): increase for a person who is age 50 or older at the end of the year. */
  catchUp: number;
  /** Active participant, single or head of household (and married filing separately living apart all year). */
  coveredSingle: PhaseoutRange;
  /** Active participant, married filing jointly or qualifying surviving spouse. */
  coveredJoint: PhaseoutRange;
  /** Not an active participant, spouse is (married filing jointly). */
  spouseCovered: PhaseoutRange;
  /** Married filing separately and lived with the spouse at any time in the year (not indexed). */
  separate: PhaseoutRange;
}

export const IRA_LIMITS: Record<TaxYear, IraYearLimits> = {
  // Notice 2023-75; 2024 Pub. 590-A Worksheet 1-2 table and 2024 IRA Deduction Worksheet line 2.
  2024: { limit: 7000, catchUp: 1000, coveredSingle: [77000, 87000], coveredJoint: [123000, 143000], spouseCovered: [230000, 240000], separate: [0, 10000] },
  // Notice 2024-80; 2025 Pub. 590-A Worksheet 1-2 table and 2025 IRA Deduction Worksheet line 2.
  2025: { limit: 7000, catchUp: 1000, coveredSingle: [79000, 89000], coveredJoint: [126000, 146000], spouseCovered: [236000, 246000], separate: [0, 10000] },
  // Notice 2025-67; 2026 draft Pub. 590-A Worksheet 1-2 table and 2026 draft IRA Deduction Worksheet line 2.
  2026: { limit: 7500, catchUp: 1100, coveredSingle: [81000, 91000], coveredJoint: [129000, 149000], spouseCovered: [242000, 252000], separate: [0, 10000] },
};

/**
 * How the filing status enters the IRA worksheets. 'single' is single, head of household and a separate filer who
 * lived apart from the spouse all year ("your filing status is considered Single for this purpose", Table 1-2 note 2);
 * 'joint' is married filing jointly; 'qss' is a qualifying surviving spouse (joint range and percentages, no spouse);
 * 'separate' is married filing separately and lived with the spouse at any time in the year.
 */
export type IraFilingCategory = 'single' | 'joint' | 'qss' | 'separate';

export interface IraPerson {
  /** Age 50 or older at the end of the year. */
  age50: boolean;
  /** Traditional IRA contributions made for the year (Worksheet 1-2 line 6 before its cap). */
  traditional: number;
  /** Roth IRA contributions for the year (they lower the other spouse's Kay Bailey Hutchison compensation). */
  roth: number;
  /**
   * The person's own compensation for IRA purposes: wages (W-2 box 1 less box 11 and code Z), tips, nontaxable combat
   * pay, taxable alimony, and net earnings from self-employment less Schedule 1 lines 15 and 16 (a loss is not
   * subtracted).
   */
  compensation: number;
  /** Covered by an employer retirement plan (W-2 box 13, or a SEP, SIMPLE or qualified plan through self-employment). */
  covered: boolean;
}

export interface IraPersonResult {
  /** Worksheet 1-2: line 1 (phase-out end used), line 3, line 4 (reduced limit), line 5, line 6, line 7. */
  phaseoutEnd: number | null;
  line3: number | null;
  reducedLimit: number;
  compensationLimit: number;
  contributions: number;
  deduction: number;
  /** Line 8: nondeductible contribution (to Form 8606). */
  nondeductible: number;
}

export interface IraResult {
  modifiedAgi: number;
  /** By person: taxpayer first, then the spouse on a joint return. */
  persons: IraPersonResult[];
  /** Schedule 1 line 20. */
  deduction: number;
}

/**
 * Pub. 590-A Worksheet 1-2 for each person (the Form 1040 IRA Deduction Worksheet gives the same result where it can be
 * used, and Appendix B Worksheet 2 is the same worksheet on a modified AGI that counts social security benefits as
 * Appendix B Worksheet 1 does; the engine supplies that modified AGI).
 *
 * - Line 1 is the end of the range for the person's coverage and filing status. A person who is not covered but
 *   whose spouse is uses the "spouse covered" range on a joint return and $0-$10,000 on a separate return (living
 *   with the spouse); otherwise a person who is not covered has no phase-out.
 * - Line 3 = line 1 - modified AGI. At or below zero nothing is deductible; at or above the range width ($10,000, or
 *   $20,000 for a covered person filing jointly or as a qualifying surviving spouse) the full limit applies.
 * - Line 4 = limit x line 3 / width (the printed percentages: 70% / 80% and 35% / 40% for 2024-2025; 75% / 86% and
 *   37.5% / 43% for 2026), increased to the next multiple of $10, and $200 if less than $200.
 * - Line 5 = the person's compensation; on a joint return a person whose compensation is less than the spouse's adds the
 *   spouse's compensation reduced by the spouse's traditional and Roth IRA contributions.
 * - Line 6 = contributions, not more than the limit ($7,000 / $8,000 for 2024-2025, $7,500 / $8,600 for 2026).
 * - Line 7 = the smallest of lines 4, 5 and 6.
 */
export function computeIraDeduction(year: TaxYear, category: IraFilingCategory, modifiedAgi: number, persons: IraPerson[], spouseCoveredOnSeparateReturn = false): IraResult {
  const L = IRA_LIMITS[year];
  const results = persons.map((p, i) => {
    const other = category === 'joint' ? persons[1 - i] : undefined;
    const limit = L.limit + (p.age50 ? L.catchUp : 0);
    let range: PhaseoutRange | null = null;
    if (p.covered) {
      range = category === 'joint' || category === 'qss' ? L.coveredJoint : category === 'separate' ? L.separate : L.coveredSingle;
    } else if (category === 'joint' && other?.covered) {
      range = L.spouseCovered;
    } else if (category === 'separate' && spouseCoveredOnSeparateReturn) {
      range = L.separate;
    }
    let reducedLimit = limit;
    let line3: number | null = null;
    if (range) {
      const width = range[1] - range[0];
      line3 = Math.max(0, r2(range[1] - modifiedAgi));
      if (line3 <= 0) reducedLimit = 0;
      else if (line3 < width) {
        const x = r2(limit * line3 / width);
        reducedLimit = Math.max(200, Math.ceil(x / 10) * 10);
      }
    }
    let compensationLimit = Math.max(0, p.compensation);
    if (other && p.compensation < other.compensation) {
      compensationLimit += Math.max(0, other.compensation - other.traditional - other.roth);
    }
    const contributions = Math.min(Math.max(0, p.traditional), limit);
    const deduction = r2(Math.max(0, Math.min(reducedLimit, compensationLimit, contributions)));
    return {
      phaseoutEnd: range ? range[1] : null,
      line3,
      reducedLimit,
      compensationLimit: r2(compensationLimit),
      contributions,
      deduction,
      nondeductible: r2(Math.max(0, Math.min(compensationLimit, contributions) - deduction)),
    };
  });
  return { modifiedAgi: r2(modifiedAgi), persons: results, deduction: r2(results.reduce((s, r) => s + r.deduction, 0)) };
}

const pos = (v: unknown) => Math.max(0, Number(v) || 0);

/**
 * Each person's facts for the IRA worksheet (taxpayer, then the spouse on a joint return).
 *
 * - Contributions: the per-person rows when entered; otherwise the older single amount is the taxpayer's, and on a
 *   joint return the part above the taxpayer's limit is the spouse's.
 * - Compensation (Pub. 590-A, What Is Compensation; IRA Deduction Worksheet lines 8-9): each W-2's box 1 less box 11
 *   (nonqualified plans) and box 12 code Z, plus box 12 code Q (nontaxable combat pay), plus net self-employment
 *   profit less the deductible part of self-employment tax and the line 16 plan deduction (a loss counts as zero).
 *   `otherTaxpayerCompensation` (taxable alimony and Form 4137 tips, which have no owner) is the taxpayer's.
 * - Covered: W-2 box 13 "Retirement plan", the person's own flag, or a self-employed plan deduction on line 16.
 * - Age 50 or older at the end of the year, from the date of birth (missing: under 50).
 */
export function iraPersonFacts(
  state: TaxAppState,
  year: TaxYear,
  joint: boolean,
  w2s: W2Data[],
  ownerOf: (x: { owner?: PersonRole }) => PersonRole,
  w2Summary: W2Summary,
  seProfitBy: Record<PersonRole, number>,
  seTaxBy: Record<PersonRole, number>,
  seRetirementBy: Record<PersonRole, number>,
  /** Other compensation of each person: alimony and Form 4137 tips (taxpayer), Form 1040 line 1b wages. */
  otherCompensationBy: Record<PersonRole, number>,
): IraPerson[] {
  const roles: PersonRole[] = joint ? ['taxpayer', 'spouse'] : ['taxpayer'];
  const info = (who: PersonRole) => (who === 'spouse' ? state.spouse : state.taxpayer) || {};
  const age50 = (who: PersonRole) => (ageAtEndOfYear(info(who).dateOfBirth, year) ?? 0) >= 50;
  const rows = state.adjustments?.iraContributions;
  const traditional: Record<PersonRole, number> = { taxpayer: 0, spouse: 0 };
  const roth: Record<PersonRole, number> = { taxpayer: 0, spouse: 0 };
  if (rows) {
    rows.forEach(r => {
      const who = ownerOf(r);
      traditional[who] += pos(r.traditional);
      roth[who] += pos(r.roth);
    });
  } else {
    const legacy = pos(state.adjustments?.ira);
    const L = IRA_LIMITS[year];
    const tpLimit = L.limit + (age50('taxpayer') ? L.catchUp : 0);
    traditional.taxpayer = joint ? Math.min(legacy, tpLimit) : legacy;
    if (joint) traditional.spouse = Math.max(0, legacy - tpLimit);
  }
  return roles.map(who => {
    const wages = w2s.filter(w => ownerOf(w) === who).reduce((sum, w) => {
      const codeZ = w2Box12Entries(w).filter(e => e.code === 'Z').reduce((t, e) => t + e.amount, 0);
      return sum + (Number(w.box1) || 0) - pos(w.box11) - codeZ;
    }, 0);
    const se = Math.max(0, seProfitBy[who] - seTaxBy[who] / 2 - seRetirementBy[who]);
    const compensation = r2(Math.max(0, wages) + w2Summary.combatPay[who] + se + otherCompensationBy[who]);
    return {
      age50: age50(who),
      traditional: r2(traditional[who]),
      roth: r2(roth[who]),
      compensation,
      covered: w2Summary.retirementPlan[who] || !!info(who).coveredByRetirementPlan || seRetirementBy[who] > 0,
    };
  });
}

export interface HsaYearLimits {
  selfOnly: number;
  family: number;
  /** IRC 223(b)(3): additional contribution amount at age 55 (not indexed). */
  catchUp: number;
}

/** Rev. Proc. 2023-23 (2024), 2024-25 (2025), 2025-19 (2026); the same amounts are printed on Form 8889 line 3. */
export const HSA_LIMITS: Record<TaxYear, HsaYearLimits> = {
  2024: { selfOnly: 4150, family: 8300, catchUp: 1000 },
  2025: { selfOnly: 4300, family: 8550, catchUp: 1000 },
  2026: { selfOnly: 4400, family: 8750, catchUp: 1000 },
};

export interface Form8889Input {
  account: HsaAccount;
  owner: PersonRole;
  /** Age 55 or older at the end of the year. */
  age55: boolean;
  /** Married (joint or separate return): the age-55 amount then goes on line 7 when there was family coverage. */
  married: boolean;
  /** Someone else can claim the account holder as a dependent: no deduction. */
  dependent: boolean;
  /** W-2 box 12 code W of this person's W-2s (Employer Contribution Worksheet line 1). */
  employerW2: number;
  /** Share of the family limit when no amount is given on the account: 1, or 0.5 for spouses who both have HSAs with family coverage. */
  defaultFamilyShare: number;
}

export interface Form8889PartI {
  owner: PersonRole;
  /** Lines 2 to 13 by number, and the Line 3 worksheet total for the months. */
  lines: Record<string, number>;
  coverage: 'self' | 'family';
  lastMonthRule: boolean;
  /** Line 13. */
  deduction: number;
  /** Line 2 above line 13 (an excess unless withdrawn in time; Form 5329). */
  excessContributions: number;
}

/** Each account holder's months: self-only, family, and the coverage on December 1. */
export function hsaMonths(a: HsaAccount): { self: number; family: number; december: 'self' | 'family' | 'none' } {
  const cov = a.coverage || 'family';
  if (cov === 'self') return { self: 12, family: 0, december: 'self' };
  if (cov === 'family') return { self: 0, family: 12, december: 'family' };
  const clamp = (n: unknown) => Math.max(0, Math.min(12, Math.floor(Number(n) || 0)));
  const family = clamp(a.familyMonths);
  const self = Math.min(clamp(a.selfOnlyMonths), 12 - family);
  return { self, family, december: a.decemberCoverage || 'none' };
}

/**
 * Form 8889 Part I for one account holder.
 *
 * - Line 3: with the last-month rule (an eligible individual on December 1) the person is treated as eligible all year
 *   with the December coverage, and line 3 is the greater of the Line 3 worksheet and the full amount for that coverage
 *   (instructions items 2 to 4). Otherwise line 3 is the worksheet: each month's amount ($4,150 / $8,300 for 2024,
 *   $4,300 / $8,550 for 2025, $4,400 / $8,750 for 2026), totalled and divided by 12. The $1,000 age-55 amount is part
 *   of each month's amount for someone unmarried, or married with self-only coverage all year; a married person with
 *   family coverage at any time takes it on line 7 instead.
 * - Line 5 = line 3 - line 4. Line 6: spouses with separate HSAs share the family part of the limit (half each unless
 *   they agree otherwise); the part of line 5 for self-only months stays the person's own (steps 1-4).
 * - Line 7 (married, age 55, family coverage): $1,000 x months eligible / 12 (12 with the last-month rule).
 * - Line 9: code W less last year's contributions in it, plus this year's contributions made next year. Line 12 =
 *   line 8 - lines 9 and 10, not below zero. Line 13 = the smaller of lines 2 and 12. Someone who can be claimed as a
 *   dependent cannot deduct contributions.
 */
export function computeForm8889PartI(year: TaxYear, inp: Form8889Input): Form8889PartI {
  const L = HSA_LIMITS[year];
  const a = inp.account;
  const m = hsaMonths(a);
  const lastMonthRule = m.december !== 'none';
  const anyFamily = m.family > 0 || m.december === 'family';
  const catchUpOnLine3 = inp.age55 && (!inp.married || !anyFamily);
  const monthlySelf = L.selfOnly + (catchUpOnLine3 ? L.catchUp : 0);
  const monthlyFamily = L.family + (catchUpOnLine3 ? L.catchUp : 0);
  const worksheet = r2((m.self * monthlySelf + m.family * monthlyFamily) / 12);
  const fullForDecember = m.december === 'family' ? monthlyFamily : m.december === 'self' ? monthlySelf : 0;
  const line3 = lastMonthRule ? Math.max(worksheet, fullForDecember) : worksheet;
  const line4 = pos(a.archerMsaContributions);
  const line5 = r2(Math.max(0, line3 - line4));
  // The family part of line 5 (step 1): the whole line with family coverage on December 1, otherwise the family months.
  const familyLine3 = m.december === 'family' ? line3 : r2(m.family * monthlyFamily / 12);
  const familyLine5 = anyFamily ? r2(Math.max(0, Math.min(line5, familyLine3 - line4))) : 0;
  const shareGiven = isAmountEntered(a.familyLimitShare);
  const ownFamily = shareGiven ? Math.min(familyLine5, pos(a.familyLimitShare)) : r2(familyLine5 * inp.defaultFamilyShare);
  const line6 = r2(line5 - familyLine5 + ownFamily);
  const eligibleMonths = lastMonthRule ? 12 : m.self + m.family;
  const line7 = inp.age55 && inp.married && anyFamily ? r2(L.catchUp * eligibleMonths / 12) : 0;
  const line8 = r2(line6 + line7);
  const line9 = r2(Math.max(0, inp.employerW2 - pos(a.employerContributionsPriorYear) + pos(a.employerContributionsNextYear)));
  const line10 = pos(a.fundingDistribution);
  const line11 = r2(line9 + line10);
  const line12 = r2(Math.max(0, line8 - line11));
  const line2 = pos(a.contributions);
  const deduction = inp.dependent ? 0 : r2(Math.min(line2, line12));
  return {
    owner: inp.owner,
    lines: { worksheet, '2': line2, '3': line3, '4': line4, '5': line5, '6': line6, '7': line7, '8': line8, '9': line9, '10': line10, '11': line11, '12': line12, '13': deduction },
    coverage: anyFamily ? 'family' : 'self',
    lastMonthRule,
    deduction,
    excessContributions: r2(Math.max(0, line2 - deduction)),
  };
}

/** Student loan interest deduction: the $2,500 cap and the modified AGI where the phase-out starts (IRC 221). */
export const STUDENT_LOAN_INTEREST: Record<TaxYear, { max: number; startSingle: number; startJoint: number }> = {
  // Worksheet line 5: "Single, head of household, or qualifying surviving spouse" / "Married filing jointly".
  2024: { max: 2500, startSingle: 80000, startJoint: 165000 },
  2025: { max: 2500, startSingle: 85000, startJoint: 170000 },
  2026: { max: 2500, startSingle: 85000, startJoint: 175000 },
};

export interface StudentLoanInterestResult {
  /** Worksheet lines 1 to 9 (line 7 is the ratio, rounded to three places). */
  lines: Record<string, number>;
  /** Why there is no deduction, when there is none despite interest paid. */
  barred: '' | 'married_filing_separately' | 'claimed_as_dependent';
  deduction: number;
}

/**
 * The Student Loan Interest Deduction Worksheet (Pub. 970 Worksheet 4-1 when Form 2555 is filed, which adds the
 * exclusion back to line 4). Line 1 is the interest paid, not more than $2,500; line 4 is the modified AGI; line 6 the
 * excess over $80,000 / $165,000 (2024), $85,000 / $170,000 (2025) or $85,000 / $175,000 (2026); line 7 = line 6 /
 * $15,000 ($30,000 joint) rounded to three places, at most 1.000; line 9 = line 1 - line 1 x line 7. No deduction on
 * a separate return or when you (or your spouse on a joint return) can be claimed as a dependent.
 */
export function computeStudentLoanInterest(year: TaxYear, interestPaid: number, modifiedAgi: number, joint: boolean, separate: boolean, claimedAsDependent: boolean): StudentLoanInterestResult {
  const P = STUDENT_LOAN_INTEREST[year];
  const line1 = Math.min(P.max, pos(interestPaid));
  const line5 = joint ? P.startJoint : P.startSingle;
  const line6 = Math.max(0, r2(modifiedAgi - line5));
  const line7 = line6 > 0 ? Math.min(1, Math.round(line6 / (joint ? 30000 : 15000) * 1000) / 1000) : 0;
  const line8 = r2(line1 * line7);
  const barred = line1 > 0 && separate ? 'married_filing_separately' : line1 > 0 && claimedAsDependent ? 'claimed_as_dependent' : '';
  const deduction = barred ? 0 : r2(line1 - line8);
  return { lines: { '1': line1, '4': r2(modifiedAgi), '5': line5, '6': line6, '7': line7, '8': line8, '9': deduction }, barred, deduction };
}

export interface SeRetirementYearLimits {
  /** IRC 415(c)(1)(A): defined contribution limit (Deduction Worksheet step 8). */
  definedContribution: number;
  /** IRC 402(g)(1): elective deferral limit (step 9). */
  electiveDeferral: number;
  /** IRC 401(a)(17): compensation limit (step 6). */
  compensation: number;
  /** IRC 414(v)(2)(B)(i): catch-up at age 50 for plans other than SIMPLE plans; 414(v)(2)(E)(i) at ages 60-63. */
  catchUp: number;
  catchUp60to63: number | null;
  /** IRC 408(p)(2)(E): SIMPLE salary reduction limit, and the section 117 higher limit. */
  simple: number;
  simpleHigher: number;
  /** IRC 414(v)(2)(B)(ii) / (iii) and (E)(ii): SIMPLE catch-up, the higher one, and at ages 60-63. */
  simpleCatchUp: number;
  simpleCatchUpHigher: number;
  simpleCatchUp60to63: number | null;
  /** IRC 408(p)(2)(A)(iv): additional nonelective contributions to a SIMPLE plan. */
  simpleAdditionalNonelective: number;
}

/**
 * Notice 2023-75 (2024), Notice 2024-80 (2025), Notice 2025-67 (2026). The ages 60-63 limits start in 2025. The 2024
 * section 117 amounts ($17,600 and $3,850) are the ones Notice 2024-80 says "remain" for 2025. The additional nonelective
 * contribution is "initially limited to $5,000" (Notice 2024-2), then $5,100 and $5,300.
 */
export const SE_RETIREMENT_LIMITS: Record<TaxYear, SeRetirementYearLimits> = {
  2024: { definedContribution: 69000, electiveDeferral: 23000, compensation: 345000, catchUp: 7500, catchUp60to63: null, simple: 16000, simpleHigher: 17600, simpleCatchUp: 3500, simpleCatchUpHigher: 3850, simpleCatchUp60to63: null, simpleAdditionalNonelective: 5000 },
  2025: { definedContribution: 70000, electiveDeferral: 23500, compensation: 350000, catchUp: 7500, catchUp60to63: 11250, simple: 16500, simpleHigher: 17600, simpleCatchUp: 3500, simpleCatchUpHigher: 3850, simpleCatchUp60to63: 5250, simpleAdditionalNonelective: 5100 },
  2026: { definedContribution: 72000, electiveDeferral: 24500, compensation: 360000, catchUp: 8000, catchUp60to63: 11250, simple: 17000, simpleHigher: 18100, simpleCatchUp: 4000, simpleCatchUpHigher: 3850, simpleCatchUp60to63: 5250, simpleAdditionalNonelective: 5300 },
};

/** One source of a person's self-employment income: a business, a farm, a partnership, or forms linked to none. */
export interface SelfEmployedPlanIncomeSource {
  key: string;
  netProfit: number;
  /** The part of the owner's Schedule 1 line 15 deduction that belongs to this source. */
  selfEmploymentTaxDeduction: number;
}

export interface SelfEmployedPlanPersonFacts {
  incomeSources: SelfEmployedPlanIncomeSource[];
  /** Net profit from all self-employment (Schedule C line 31, Schedule F line 34, K-1 box 14 code A). */
  netProfit: number;
  /** The person's deduction for self-employment tax (Schedule 1 line 15). */
  selfEmploymentTaxDeduction: number;
  /** Age at the end of the year (null when no date of birth). */
  age: number | null;
  /** Elective deferrals already made this year in W-2 jobs (box 12 codes D, E, F, S, AA, BB), which share the 402(g) limit. */
  w2ElectiveDeferrals: number;
}

export interface SeRetirementResult {
  id: number;
  owner: PersonRole;
  planType: SeRetirementPlan['planType'];
  /** Pub. 560 Deduction Worksheet for Self-Employed steps 1-21, or the SIMPLE amounts. Plans of one business share a worksheet. */
  steps: Record<string, number>;
  /** The worksheet's maximum (for plans that share a worksheet, their maximum together). */
  maxDeduction: number;
  /** The deductible contributions made (employer contributions plus pre-tax deferrals and catch-up). */
  contributions: number;
  deduction: number;
}

/** Rate Table for Self-Employed (whole percentages, six places) or Rate Worksheet (rounded to three places, as in its example). */
export function selfEmployedRate(planRatePercent: number): number {
  const r = Math.max(0, Number(planRatePercent) || 0) / 100;
  if (r <= 0) return 0;
  const whole = Math.abs(planRatePercent - Math.round(planRatePercent)) < 1e-9;
  const x = r / (1 + r);
  return whole ? Math.round(x * 1e6) / 1e6 : Math.round(x * 1000) / 1000;
}

/** Pub. 560: the deduction for defined contribution plans "can't be more than 25% of the compensation". */
const MAXIMUM_PLAN_RATE_PERCENT = 25;

/**
 * Schedule 1 line 16 for all the plans of one self-employed person (Pub. 560, read 2026-12-29).
 *
 * SEP, profit-sharing and 401(k) plans follow the Deduction Worksheet for Self-Employed (chapter 5), on whole dollars as its
 * example does: step 3 = net profit - the line 15 deduction; step 5 = step 3 x the reduced rate; step 6 = compensation
 * limit x the plan rate; step 7 = the smaller; step 8 = the 415(c) limit. Without elective deferrals the maximum is the
 * smaller of steps 7 and 8. With them, step 9 is the deferrals, steps 10-15 fit the employer part and the deferrals under
 * the limits, steps 16-18 add catch-up contributions (limit $7,500 / $7,500 / $8,000 at 50, $11,250 at 60-63 from 2025),
 * and steps 20-21 take out designated Roth contributions. The deduction is the contributions made, not more than the maximum.
 *
 * What the plans share:
 * - "If you have more than one business, but only one has a retirement plan, only the earned income from that business is
 *   considered for that plan" (chapter 1): a plan linked to a business uses that business's profit.
 * - "You must add your contributions to all defined contribution plans maintained by you" for the 415(c) limit; the 402(g)
 *   limit covers deferrals to 401(k) plans, SARSEPs, SIMPLE IRAs and W-2 jobs together.
 * - The worksheet is for one plan. Several plans of one business go through it once, with their rates added up to 25% (the
 *   deduction limit) and their contributions together: a reading (docs/owner_actions.md section 2).
 * - A SARSEP can't use the worksheet as it stands (chapter 5), but its limits are chapter 2's: deferrals up to 25% of
 *   compensation, and deferrals plus other contributions up to 25% of compensation, reduced like any rate for the owner.
 * - SIMPLE IRA: salary reduction contributions up to the SIMPLE limit, catch-up contributions, and a match up to 3% (4%) or
 *   2% (3%) of net earnings (Schedule SE line 4), the higher rates for an employer that elected the higher limits
 *   (Notice 2024-2, Q&A E-5); from 2024 an additional nonelective contribution up to 10% of compensation or $5,000 /
 *   $5,100 / $5,300 (Notice 2024-2 section II.E, Notice 2024-80, Notice 2025-67).
 * - Defined benefit: "an actuary must figure your deduction limit". The figure is entered; it is limited to the earned income
 *   and lowers the earned income the other plans use, because net earnings take all of the owner's plan deductions into account.
 */
export function computeSelfEmployedRetirementPlans(year: TaxYear, retirementPlanRows: SeRetirementPlan[], owner: PersonRole, selfEmployedPersonFacts: SelfEmployedPlanPersonFacts): { results: SeRetirementResult[]; notes: string[] } {
  const L = SE_RETIREMENT_LIMITS[year];
  const retirementPlanNotes: string[] = [];
  const resultsByRow = new Map<SeRetirementPlan, SeRetirementResult>();
  const ageAtYearEnd = selfEmployedPersonFacts.age ?? 0;
  const isAgeSixtyToSixtyThree = ageAtYearEnd >= 60 && ageAtYearEnd <= 63;
  const catchUpContributionLimit = isAgeSixtyToSixtyThree && L.catchUp60to63 !== null ? L.catchUp60to63 : L.catchUp;
  const catchUpMade = (retirementPlanRow: SeRetirementPlan) => (ageAtYearEnd >= 50 ? pos(retirementPlanRow.catchUpContributions) : 0);
  // What earlier plans and W-2 jobs have used of the limits a person has once.
  let deferralLimitUsed = Math.min(L.electiveDeferral, selfEmployedPersonFacts.w2ElectiveDeferrals);
  let catchUpLimitUsed = Math.max(0, selfEmployedPersonFacts.w2ElectiveDeferrals - L.electiveDeferral);
  let contributionLimitUsed = 0;
  const sourceOfPlan = (retirementPlanRow: SeRetirementPlan) => selfEmployedPersonFacts.incomeSources.find(incomeSource => incomeSource.key === retirementPlanRow.businessKeyOfPlan);
  const ALL_SOURCES_KEY = 'all';
  const sourceKeyOfPlan = (retirementPlanRow: SeRetirementPlan) => retirementPlanRow.businessKeyOfPlan || ALL_SOURCES_KEY;
  // A plan linked to a business with no self-employment income on this return (or one since removed) has no earned income.
  const incomeOfPlan = (retirementPlanRow: SeRetirementPlan) => (retirementPlanRow.businessKeyOfPlan ? sourceOfPlan(retirementPlanRow) || { netProfit: 0, selfEmploymentTaxDeduction: 0 } : selfEmployedPersonFacts);
  if (retirementPlanRows.some(retirementPlanRow => retirementPlanRow.businessKeyOfPlan && !sourceOfPlan(retirementPlanRow))) {
    retirementPlanNotes.push('Schedule 1 line 16: a plan is linked to a business, farm or Schedule K-1 that has no self-employment income on this return, so nothing is deducted for it. Choose the business that has the plan.');
  }
  // A plan for all the self-employment and a plan of one business use the same profit: what one took counts for the other,
  // shared between the businesses by their profit as line 15 is.
  const profitOfAllSources = selfEmployedPersonFacts.incomeSources.reduce((profitSoFar, incomeSource) => profitSoFar + Math.max(0, incomeSource.netProfit), 0);
  const amountTakenFromSource = (amountsBySource: Record<string, number>, planSourceKey: string) => {
    if (planSourceKey === ALL_SOURCES_KEY) return r2(Object.values(amountsBySource).reduce((amountSoFar, amountOfSource) => amountSoFar + amountOfSource, 0));
    const profitOfSource = Math.max(0, selfEmployedPersonFacts.incomeSources.find(incomeSource => incomeSource.key === planSourceKey)?.netProfit || 0);
    return r2((amountsBySource[planSourceKey] || 0) + (profitOfAllSources > 0 ? (amountsBySource[ALL_SOURCES_KEY] || 0) * profitOfSource / profitOfAllSources : 0));
  };
  const definedBenefitBySource: Record<string, number> = {};
  const employerPartBySource: Record<string, number> = {};

  retirementPlanRows.filter(retirementPlanRow => retirementPlanRow.planType === 'simple_ira').forEach(retirementPlanRow => {
    const compensationForSimple = r2(Math.max(0, incomeOfPlan(retirementPlanRow).netProfit) * 0.9235);
    const salaryReductionLimit = Math.min(retirementPlanRow.simpleHigherLimit ? L.simpleHigher : L.simple, Math.max(0, L.electiveDeferral - deferralLimitUsed));
    const simpleCatchUpLimit = isAgeSixtyToSixtyThree && L.simpleCatchUp60to63 !== null ? L.simpleCatchUp60to63 : (retirementPlanRow.simpleHigherLimit ? L.simpleCatchUpHigher : L.simpleCatchUp);
    const salaryReductionCounted = Math.min(pos(retirementPlanRow.electiveDeferrals), salaryReductionLimit, compensationForSimple);
    const catchUpCounted = Math.min(catchUpMade(retirementPlanRow), simpleCatchUpLimit, Math.max(0, catchUpContributionLimit - catchUpLimitUsed), Math.max(0, compensationForSimple - salaryReductionCounted));
    const usesHigherRates = !!retirementPlanRow.simpleHigherEmployerContributions;
    const employerContributionMaximum = (retirementPlanRow.simpleEmployerKind || 'match') === 'nonelective'
      ? (usesHigherRates ? 0.03 : 0.02) * Math.min(compensationForSimple, L.compensation)
      : Math.min(salaryReductionCounted + catchUpCounted, (usesHigherRates ? 0.04 : 0.03) * compensationForSimple);
    const additionalNonelectiveCounted = Math.min(pos(retirementPlanRow.simpleAdditionalNonelectiveContribution), L.simpleAdditionalNonelective, 0.10 * Math.min(compensationForSimple, L.compensation));
    const pretaxSalaryReduction = Math.max(0, salaryReductionCounted + catchUpCounted - pos(retirementPlanRow.rothContributions));
    const maximumPlanDeduction = r2(pretaxSalaryReduction + employerContributionMaximum + additionalNonelectiveCounted);
    const contributionsOfPlan = r2(pretaxSalaryReduction + Math.min(pos(retirementPlanRow.employerContribution), employerContributionMaximum) + additionalNonelectiveCounted);
    const deductionWorksheetSteps: Record<string, number> = {
      netProfitOfBusiness: r2(Math.max(0, incomeOfPlan(retirementPlanRow).netProfit)), compensation: compensationForSimple,
      salaryReductionMade: pos(retirementPlanRow.electiveDeferrals), salaryReductionLimit: r2(salaryReductionLimit), salaryReduction: r2(salaryReductionCounted),
      catchUpMade: catchUpMade(retirementPlanRow), catchUpLimitLeft: r2(Math.min(simpleCatchUpLimit, Math.max(0, catchUpContributionLimit - catchUpLimitUsed))), catchUp: r2(catchUpCounted),
      employerRatePercent: (usesHigherRates ? 1 : 0) + ((retirementPlanRow.simpleEmployerKind || 'match') === 'nonelective' ? 2 : 3),
      employerMax: r2(employerContributionMaximum), pretaxSalaryReduction: r2(pretaxSalaryReduction), maximumDeduction: maximumPlanDeduction,
    };
    if (retirementPlanRow.simpleEmployerKind === 'nonelective') deductionWorksheetSteps.compensationCountedForPlan = Math.min(compensationForSimple, L.compensation);
    if (pos(retirementPlanRow.rothContributions) > 0) deductionWorksheetSteps.rothContributionsMade = pos(retirementPlanRow.rothContributions);
    if (additionalNonelectiveCounted > 0) {
      deductionWorksheetSteps.additionalNonelectiveMade = pos(retirementPlanRow.simpleAdditionalNonelectiveContribution);
      deductionWorksheetSteps.additionalNonelectiveLimit = r2(Math.min(L.simpleAdditionalNonelective, 0.10 * Math.min(compensationForSimple, L.compensation)));
      deductionWorksheetSteps.additionalNonelective = r2(additionalNonelectiveCounted);
    }
    deferralLimitUsed += salaryReductionCounted;
    catchUpLimitUsed += catchUpCounted;
    resultsByRow.set(retirementPlanRow, { id: retirementPlanRow.id, owner, planType: retirementPlanRow.planType, steps: deductionWorksheetSteps, maxDeduction: maximumPlanDeduction, contributions: contributionsOfPlan, deduction: r2(Math.min(contributionsOfPlan, maximumPlanDeduction)) });
  });
  if (retirementPlanRows.some(retirementPlanRow => retirementPlanRow.planType === 'simple_ira') && retirementPlanRows.some(retirementPlanRow => retirementPlanRow.planType !== 'simple_ira')) {
    retirementPlanNotes.push('Schedule 1 line 16: an employer generally can\'t contribute to a SIMPLE IRA plan in a year it has another plan (Notice 2024-2). Check that the plans belong to different businesses that are allowed to have both.');
  }

  retirementPlanRows.filter(retirementPlanRow => retirementPlanRow.planType === 'defined_benefit').forEach(retirementPlanRow => {
    const incomeOfPlanBusiness = incomeOfPlan(retirementPlanRow);
    const planSourceKey = sourceKeyOfPlan(retirementPlanRow);
    const definedBenefitTakenBefore = amountTakenFromSource(definedBenefitBySource, planSourceKey);
    const earnedIncomeLeft = Math.max(0, r2(incomeOfPlanBusiness.netProfit - incomeOfPlanBusiness.selfEmploymentTaxDeduction - definedBenefitTakenBefore));
    const deductionFiguredByActuary = pos(retirementPlanRow.definedBenefitDeduction);
    const deductionOfPlan = r2(Math.min(deductionFiguredByActuary, earnedIncomeLeft));
    if (deductionOfPlan < deductionFiguredByActuary) retirementPlanNotes.push(`Schedule 1 line 16: the defined benefit deduction is limited to your net earnings from the business (${dollarsAndCents(earnedIncomeLeft)}).`);
    definedBenefitBySource[planSourceKey] = r2((definedBenefitBySource[planSourceKey] || 0) + deductionOfPlan);
    resultsByRow.set(retirementPlanRow, { id: retirementPlanRow.id, owner, planType: retirementPlanRow.planType, steps: { netProfitOfBusiness: r2(incomeOfPlanBusiness.netProfit), selfEmploymentTaxDeduction: r2(incomeOfPlanBusiness.selfEmploymentTaxDeduction), ...(definedBenefitTakenBefore > 0 ? { definedBenefitTakenBefore } : {}), earnedIncome: earnedIncomeLeft, actuarial: deductionFiguredByActuary, definedBenefitAllowed: deductionOfPlan }, maxDeduction: deductionOfPlan, contributions: deductionFiguredByActuary, deduction: deductionOfPlan });
  });

  // Defined contribution plans: a SARSEP on its own first (its total limit is stricter), then the other plans of each business.
  const contributionPlanRows = retirementPlanRows.filter(retirementPlanRow => retirementPlanRow.planType !== 'simple_ira' && retirementPlanRow.planType !== 'defined_benefit');
  const planRowsByGroup = new Map<string, SeRetirementPlan[]>();
  [...contributionPlanRows.filter(retirementPlanRow => retirementPlanRow.planType === 'sarsep'), ...contributionPlanRows.filter(retirementPlanRow => retirementPlanRow.planType !== 'sarsep')].forEach(retirementPlanRow => {
    const planGroupKey = `${retirementPlanRow.planType === 'sarsep' ? 'sarsep' : 'worksheet'}|${sourceKeyOfPlan(retirementPlanRow)}`;
    planRowsByGroup.set(planGroupKey, [...(planRowsByGroup.get(planGroupKey) || []), retirementPlanRow]);
  });
  planRowsByGroup.forEach((rowsOfPlanGroup, planGroupKey) => {
    const isSarsepGroup = planGroupKey.startsWith('sarsep|');
    const incomeOfPlanBusiness = incomeOfPlan(rowsOfPlanGroup[0]);
    const planSourceKey = sourceKeyOfPlan(rowsOfPlanGroup[0]);
    const definedBenefitTaken = amountTakenFromSource(definedBenefitBySource, planSourceKey);
    const planRatesTogether = rowsOfPlanGroup.reduce((rateSoFar, retirementPlanRow) => rateSoFar + pos(retirementPlanRow.contributionRatePercent), 0);
    const planRateUsed = Math.min(MAXIMUM_PLAN_RATE_PERCENT, planRatesTogether);
    if (planRatesTogether > MAXIMUM_PLAN_RATE_PERCENT) retirementPlanNotes.push(`Schedule 1 line 16: the plan contribution rate is limited to ${MAXIMUM_PLAN_RATE_PERCENT}% of compensation.`);
    const deductionWorksheetSteps: Record<string, number> = {};
    deductionWorksheetSteps['1'] = Math.round(incomeOfPlanBusiness.netProfit);
    deductionWorksheetSteps['2'] = Math.round(incomeOfPlanBusiness.selfEmploymentTaxDeduction);
    if (definedBenefitTaken > 0) deductionWorksheetSteps.definedBenefitDeduction = definedBenefitTaken;
    deductionWorksheetSteps['3'] = Math.max(0, deductionWorksheetSteps['1'] - deductionWorksheetSteps['2'] - Math.round(definedBenefitTaken));
    deductionWorksheetSteps.planRatePercent = planRateUsed;
    deductionWorksheetSteps.compensationLimitOfYear = L.compensation;
    deductionWorksheetSteps['4'] = selfEmployedRate(planRateUsed);
    deductionWorksheetSteps['5'] = Math.round(deductionWorksheetSteps['3'] * deductionWorksheetSteps['4']);
    deductionWorksheetSteps['6'] = Math.round(L.compensation * planRateUsed / 100);
    // The 25% deduction limit is one for the business: what a SARSEP's employer part used is not available again.
    const employerPartUsed = amountTakenFromSource(employerPartBySource, planSourceKey);
    const businessEmployerLimit = Math.min(Math.round(deductionWorksheetSteps['3'] * selfEmployedRate(MAXIMUM_PLAN_RATE_PERCENT)), Math.round(L.compensation * MAXIMUM_PLAN_RATE_PERCENT / 100));
    deductionWorksheetSteps.employerLimitLeft = r2(Math.max(0, businessEmployerLimit - employerPartUsed));
    deductionWorksheetSteps['7'] = Math.min(deductionWorksheetSteps['5'], deductionWorksheetSteps['6'], Math.max(0, businessEmployerLimit - employerPartUsed));
    deductionWorksheetSteps.contributionLimitOfYear = L.definedContribution;
    deductionWorksheetSteps.contributionLimitUsedBefore = r2(contributionLimitUsed);
    deductionWorksheetSteps['8'] = Math.max(0, L.definedContribution - contributionLimitUsed);
    const rowsAllowingDeferrals = rowsOfPlanGroup.filter(retirementPlanRow => retirementPlanRow.planType !== 'sep');
    const deferralsMadeTogether = rowsAllowingDeferrals.reduce((deferralsSoFar, retirementPlanRow) => deferralsSoFar + pos(retirementPlanRow.electiveDeferrals), 0);
    const catchUpsMade = rowsAllowingDeferrals.reduce((catchUpSoFar, retirementPlanRow) => catchUpSoFar + catchUpMade(retirementPlanRow), 0);
    const rothContributionsMade = rowsAllowingDeferrals.reduce((rothSoFar, retirementPlanRow) => rothSoFar + pos(retirementPlanRow.rothContributions), 0);
    const employerContributionsMade = rowsOfPlanGroup.reduce((employerSoFar, retirementPlanRow) => employerSoFar + pos(retirementPlanRow.employerContribution), 0);
    if (deferralsMadeTogether > 0 || catchUpsMade > 0) {
      deductionWorksheetSteps['9'] = Math.min(deferralsMadeTogether, Math.max(0, L.electiveDeferral - deferralLimitUsed));
      if (isSarsepGroup) deductionWorksheetSteps['9'] = Math.min(deductionWorksheetSteps['9'], businessEmployerLimit);
      deductionWorksheetSteps.electiveDeferralsMade = deferralsMadeTogether;
      deductionWorksheetSteps.deferralLimitLeft = r2(Math.min(Math.max(0, L.electiveDeferral - deferralLimitUsed), isSarsepGroup ? businessEmployerLimit : Infinity));
      deductionWorksheetSteps['10'] = Math.max(0, deductionWorksheetSteps['8'] - deductionWorksheetSteps['9']);
      deductionWorksheetSteps['11'] = deductionWorksheetSteps['3'] - deductionWorksheetSteps['9'];
      deductionWorksheetSteps['12'] = Math.round(deductionWorksheetSteps['11'] / 2);
      deductionWorksheetSteps['13'] = Math.max(0, Math.min(deductionWorksheetSteps['7'], deductionWorksheetSteps['10'], deductionWorksheetSteps['12']));
      if (isSarsepGroup) {
        // A SARSEP's 25% limit covers the deferrals too.
        deductionWorksheetSteps.employerLimitAfterDeferrals = r2(Math.max(0, businessEmployerLimit - deductionWorksheetSteps['9']));
        deductionWorksheetSteps['13'] = Math.min(deductionWorksheetSteps['13'], deductionWorksheetSteps.employerLimitAfterDeferrals);
      }
      deductionWorksheetSteps['14'] = deductionWorksheetSteps['3'] - deductionWorksheetSteps['13'];
      deductionWorksheetSteps['15'] = Math.max(0, Math.min(deductionWorksheetSteps['9'], deductionWorksheetSteps['14'], deductionWorksheetSteps['8']));
      deductionWorksheetSteps['18'] = 0;
      if (catchUpsMade > 0) {
        deductionWorksheetSteps['16'] = Math.max(0, deductionWorksheetSteps['14'] - deductionWorksheetSteps['15']);
        deductionWorksheetSteps.catchUpMade = catchUpsMade;
        deductionWorksheetSteps.catchUpLimitLeft = r2(Math.max(0, catchUpContributionLimit - catchUpLimitUsed));
        deductionWorksheetSteps['17'] = Math.min(catchUpsMade, Math.max(0, catchUpContributionLimit - catchUpLimitUsed));
        deductionWorksheetSteps['18'] = Math.min(deductionWorksheetSteps['16'], deductionWorksheetSteps['17']);
      }
      deductionWorksheetSteps['19'] = deductionWorksheetSteps['13'] + deductionWorksheetSteps['15'] + deductionWorksheetSteps['18'];
      deductionWorksheetSteps.rothContributionsMade = rothContributionsMade;
      deductionWorksheetSteps['20'] = Math.min(rothContributionsMade, deductionWorksheetSteps['15'] + deductionWorksheetSteps['18']);
      deductionWorksheetSteps['21'] = Math.max(0, deductionWorksheetSteps['19'] - deductionWorksheetSteps['20']);
    } else {
      deductionWorksheetSteps['13'] = Math.min(deductionWorksheetSteps['7'], deductionWorksheetSteps['8']);
      deductionWorksheetSteps['21'] = deductionWorksheetSteps['13'];
    }
    deferralLimitUsed += deductionWorksheetSteps['9'] || 0;
    catchUpLimitUsed += deductionWorksheetSteps['18'] || 0;
    const employerPartCounted = Math.min(employerContributionsMade, deductionWorksheetSteps['13']);
    employerPartBySource[planSourceKey] = (employerPartBySource[planSourceKey] || 0) + employerPartCounted;
    contributionLimitUsed += employerPartCounted + (deductionWorksheetSteps['15'] || 0);
    // Each plan in turn takes its contributions out of the group's limits.
    let deferralsLeftToPlace = deductionWorksheetSteps['9'] || 0;
    let catchUpLeftToPlace = deductionWorksheetSteps['18'] || 0;
    let deductionLeftToPlace = deductionWorksheetSteps['21'];
    rowsOfPlanGroup.forEach(retirementPlanRow => {
      const planAllowsDeferrals = retirementPlanRow.planType !== 'sep';
      const deferralsPlacedHere = planAllowsDeferrals ? Math.min(pos(retirementPlanRow.electiveDeferrals), deferralsLeftToPlace) : 0;
      const catchUpPlaced = planAllowsDeferrals ? Math.min(catchUpMade(retirementPlanRow), catchUpLeftToPlace) : 0;
      const contributionsOfPlan = r2(pos(retirementPlanRow.employerContribution) + Math.max(0, deferralsPlacedHere + catchUpPlaced - (planAllowsDeferrals ? pos(retirementPlanRow.rothContributions) : 0)));
      const deductionOfPlan = r2(Math.min(contributionsOfPlan, deductionLeftToPlace));
      deferralsLeftToPlace = r2(deferralsLeftToPlace - deferralsPlacedHere);
      catchUpLeftToPlace = r2(catchUpLeftToPlace - catchUpPlaced);
      deductionLeftToPlace = r2(deductionLeftToPlace - deductionOfPlan);
      resultsByRow.set(retirementPlanRow, { id: retirementPlanRow.id, owner, planType: retirementPlanRow.planType, steps: deductionWorksheetSteps, maxDeduction: r2(deductionWorksheetSteps['21']), contributions: contributionsOfPlan, deduction: deductionOfPlan });
    });
  });
  return { results: retirementPlanRows.map(retirementPlanRow => resultsByRow.get(retirementPlanRow)!), notes: retirementPlanNotes };
}

/**
 * Treasury Tipped Occupation Codes on IRS.gov/TippedOccupations (read 2026-11-29): 101-110, 201-211, 301-304, 401-409,
 * 501-510, 601-611, 701-706 and 801-810.
 */
export const TIPPED_OCCUPATION_CODES: ReadonlySet<string> = new Set(
  ([[1, 10], [2, 11], [3, 4], [4, 9], [5, 10], [6, 11], [7, 6], [8, 10]] as [number, number][])
    .flatMap(([group, n]) => Array.from({ length: n }, (_, i) => String(group * 100 + i + 1))),
);

/** The codes entered for a W-2 or a 1099: whether at least one is on the list, and whether "000" or another code is. */
export function tippedCodes(entered?: string): { codes: string[]; listed: boolean; allListed: boolean } {
  const codes = String(entered || '').split(/[\s,;]+/).map(c => c.trim()).filter(Boolean);
  const listed = codes.some(c => TIPPED_OCCUPATION_CODES.has(c));
  return { codes, listed, allListed: listed && codes.every(c => TIPPED_OCCUPATION_CODES.has(c)) };
}

/**
 * Schedule 1-A lines 11-12 and 19-20 (2025; 2026 lines 13-14 and 25-26): $100 for each whole $1,000 of modified AGI
 * over the threshold ("decrease the result to the next lower whole number"). Lines 28-29 (car loan interest) count each
 * $1,000 or part of $1,000 ("increase the result to the next higher whole number") at $200.
 */
export function phaseoutSteps(magi: number, threshold: number, perThousand: number, roundUp: boolean): number {
  const over = r2(magi - threshold);
  if (over <= 0) return 0;
  const n = over / 1000;
  return (roundUp ? Math.ceil(n - 1e-9) : Math.floor(n + 1e-9)) * perThousand;
}

export interface TipsEmployeeRow {
  employer: string;
  owner: PersonRole;
  codes: string[];
  /** Worksheet column (b): qualified tips on the W-2 (or the amount entered); (c): Form 4137; (d) the larger. */
  w2Tips: number;
  form4137Tips: number;
  qualified: number;
  note: string;
}

export interface TipsBusinessRow {
  name: string;
  owner: PersonRole;
  tips: number;
  /** Net profit less the deductions allocable to the business (half SE tax, line 16, line 17), not below zero. */
  netIncomeLimit: number;
  qualified: number;
}

export interface QualifiedTipsResult {
  employee: TipsEmployeeRow[];
  business: TipsBusinessRow[];
  /** 2025 line numbers: 4c (employee), 5 (business), 6, 7 (capped at $25,000), 8-13. */
  lines: Record<string, number>;
  deduction: number;
  /** A return saved before WP-F5 with one typed amount and no tip details. */
  fromTypedAmount: boolean;
  notes: string[];
}

/**
 * Worksheet column (b) for one W-2. With a listed occupation code: the amount entered, or for 2025 the qualified tips
 * an employer shows in box 14 (method 3), else box 7 (method 1); from 2026 box 12 code TP. Where box 14b (or the
 * employee) shows "000" or another unlisted code, only an amount entered counts, since the W-2 then includes tips that
 * are not qualified. Column (c) is the Form 4137 amount for the employer, with a listed code.
 */
export function w2QualifiedTips(year: TaxYear, w: W2Data): { w2Tips: number; form4137Tips: number; codes: string[]; note: string } {
  const t = tippedCodes(w.tippedOccupationCodes);
  const entered = isAmountEntered(w.qualifiedTips);
  if (!t.listed) {
    const hasTips = pos(w.box7) > 0 || w2Box12Entries(w).some(e => e.code === 'TP') || entered || pos(w.form4137Tips) > 0;
    return { w2Tips: 0, form4137Tips: 0, codes: t.codes, note: hasTips ? 'No listed Treasury Tipped Occupation Code: the tips are not counted.' : '' };
  }
  let w2Tips = 0;
  let note = '';
  if (entered) w2Tips = pos(w.qualifiedTips);
  else if (!t.allListed) note = 'Code 000 or an unlisted code: enter the qualified part of the tips.';
  else if (year >= 2026) w2Tips = w2Box12Entries(w).filter(e => e.code === 'TP').reduce((a, e) => a + e.amount, 0);
  else {
    const box14 = (w.box14Items || []).filter(i => i.kind === 'qualified_tips').reduce((a, i) => a + pos(i.amount), 0);
    w2Tips = box14 > 0 ? box14 : pos(w.box7);
  }
  return { w2Tips: r2(w2Tips), form4137Tips: pos(w.form4137Tips), codes: t.codes, note };
}

/**
 * Schedule 1-A Part II. Line 4c (2026 line 5) is the sum over employers of the larger of the W-2 and Form 4137 amounts,
 * for a spouse with a valid SSN; line 5 (2026 line 7) the tips of each trade or business up to its net income (net
 * profit less the deductions allocable to it); line 7 caps the total at $25,000 for the return; the reduction is
 * $100 per whole $1,000 of modified AGI over $150,000 ($300,000 joint). A return saved before WP-F5 with no tip details
 * uses its one typed amount for line 6.
 */
export function computeQualifiedTips(employee: TipsEmployeeRow[], business: TipsBusinessRow[], magi: number, cap: number, threshold: number, typedAmount: number | null): QualifiedTipsResult {
  const notes: string[] = [];
  const line4c = r2(employee.reduce((t, r) => t + r.qualified, 0));
  const line5 = r2(business.reduce((t, r) => t + r.qualified, 0));
  const fromTypedAmount = typedAmount !== null;
  const line6 = fromTypedAmount ? pos(typedAmount) : r2(line4c + line5);
  const line7 = Math.min(line6, cap);
  const line9 = threshold;
  const line12 = phaseoutSteps(magi, line9, 100, false);
  const deduction = r2(Math.max(0, line7 - line12));
  employee.forEach(r => { if (r.note) notes.push(`${r.employer}: ${r.note}`); });
  return {
    employee, business, fromTypedAmount, notes, deduction,
    lines: { '4c': line4c, '5': line5, '6': line6, '7': line7, '8': r2(magi), '9': line9, '10': r2(Math.max(0, magi - line9)), '11': line12 / 100, '12': line12, '13': deduction },
  };
}

export interface OvertimeRow {
  payer: string;
  owner: PersonRole;
  /** 14a (W-2) or 14b (Form 1099); 2026 lines 16 and 18. */
  line: '14a' | '14b';
  qualified: number;
  how: string;
}

export interface QualifiedOvertimeResult {
  rows: OvertimeRow[];
  /** 2025 line numbers: 14a, 14b, 14c, 15 (cap), 16-21. */
  lines: Record<string, number>;
  deduction: number;
  fromTypedAmount: boolean;
}

/**
 * The qualified overtime in one W-2. 2025 (instructions, Determining the amount of qualified overtime compensation,
 * methods 1-4 and Examples 1-5): an amount entered, as the FLSA premium, or as all the pay for the overtime hours
 * (divided by the multiplier, then halved: $15,000 / 1.5 / 2 = $5,000, the "divided by 3" of Example 1), or as the pay
 * above the regular rate (times 0.5 / (multiplier - 1): $10,000 at double time gives $5,000, Example 2); without an
 * amount, the qualified overtime an employer shows in box 14. From 2026, box 12 code TT ("Enter on line 16 only the
 * qualified overtime compensation amount that is reported on Form W-2, box 12 with code 'TT'").
 */
export function w2QualifiedOvertime(year: TaxYear, w: W2Data): { qualified: number; how: string } {
  if (year >= 2026) {
    const tt = w2Box12Entries(w).filter(e => e.code === 'TT').reduce((a, e) => a + e.amount, 0);
    return { qualified: r2(tt), how: tt > 0 ? 'box 12 code TT' : '' };
  }
  const amount = pos(w.overtimeAmount);
  if (amount > 0) {
    const m = Number(w.overtimeMultiplier) > 1 ? Number(w.overtimeMultiplier) : 1.5;
    const basis = w.overtimeBasis || 'flsa_premium';
    if (basis === 'total_overtime_pay') return { qualified: r2(amount / m * 0.5), how: `overtime pay ${amount} / ${m} x 0.5` };
    if (basis === 'premium_portion') return { qualified: r2(amount * 0.5 / (m - 1)), how: `premium ${amount} x 0.5 / ${r2(m - 1)}` };
    return { qualified: amount, how: 'FLSA premium entered' };
  }
  const box14 = (w.box14Items || []).filter(i => i.kind === 'qualified_overtime').reduce((a, i) => a + pos(i.amount), 0);
  return { qualified: r2(box14), how: box14 > 0 ? 'box 14 qualified overtime' : '' };
}

/**
 * Schedule 1-A Part III: line 14c = W-2 and Form 1099 qualified overtime of people with a valid SSN; line 15 caps it
 * at $12,500 ($25,000 joint) for the return; lines 16-21 reduce it by $100 per whole $1,000 of modified AGI over
 * $150,000 ($300,000 joint). A return saved before WP-F5 with no overtime details uses its one typed amount for 14c.
 */
export function computeQualifiedOvertime(rows: OvertimeRow[], magi: number, cap: number, threshold: number, typedAmount: number | null): QualifiedOvertimeResult {
  const line14a = r2(rows.filter(r => r.line === '14a').reduce((t, r) => t + r.qualified, 0));
  const line14b = r2(rows.filter(r => r.line === '14b').reduce((t, r) => t + r.qualified, 0));
  const fromTypedAmount = typedAmount !== null;
  const line14c = fromTypedAmount ? pos(typedAmount) : r2(line14a + line14b);
  const line15 = Math.min(line14c, cap);
  const line20 = phaseoutSteps(magi, threshold, 100, false);
  const deduction = r2(Math.max(0, line15 - line20));
  return {
    rows, fromTypedAmount, deduction,
    lines: { '14a': line14a, '14b': line14b, '14c': line14c, '15': line15, '16': r2(magi), '17': threshold, '18': r2(Math.max(0, magi - threshold)), '19': line20 / 100, '20': line20, '21': deduction },
  };
}

export interface CarLoanRow {
  vin: string;
  /** Line 22 columns (ii) and (iii). */
  deductedElsewhere: number;
  qualified: number;
  /** The tests the loan or vehicle does not meet (then column (iii) is zero). */
  fails: string[];
}

export interface CarLoanInterestResult {
  rows: CarLoanRow[];
  /** 2025 line numbers 23-30 (2026 lines 29-36). */
  lines: Record<string, number>;
  deduction: number;
  fromTypedAmount: boolean;
}

/**
 * Schedule 1-A Part IV. Each vehicle (line 22, 2026 line 28) counts its interest less the part deducted on Schedule
 * C, E or F, only when the loan and vehicle meet the tests (the 2026 form asks two of them on the form: original use
 * and final assembly in the United States) and a 17-character VIN is given ("In order to take the QPVLI deduction, you
 * must include the vehicle identification number"). Line 24 caps the total at $10,000; lines 25-29 reduce it by $200
 * for each $1,000 or part of $1,000 of modified AGI over $100,000 ($200,000 joint). A return saved before WP-F5 with no
 * vehicle rows uses its one typed amount for line 23.
 */
export function computeCarLoanInterest(loans: VehicleLoan[] | undefined, magi: number, cap: number, threshold: number, per1000: number, typedAmount: number): CarLoanInterestResult {
  const tests: [keyof VehicleLoan, string][] = [
    ['loanAfter2024', 'loan originated after 2024'], ['securedByFirstLien', 'first lien on the vehicle'], ['newVehicle', 'original use started with you'],
    ['qualifyingVehicleType', 'car, van, SUV, pickup or motorcycle under 14,000 lbs'], ['finalAssemblyInUS', 'final assembly in the U.S.'], ['personalUse', 'personal use over 50%'],
  ];
  const rows: CarLoanRow[] = (loans || []).map(l => {
    const vin = String(l.vin || '').trim().toUpperCase();
    const fails = tests.filter(([k]) => !l[k]).map(([, label]) => label);
    if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(vin)) fails.push('17-character VIN');
    const deductedElsewhere = pos(l.deductedElsewhere);
    const qualified = fails.length ? 0 : r2(Math.max(0, pos(l.interestPaid) - deductedElsewhere));
    return { vin, deductedElsewhere, qualified, fails };
  });
  const fromTypedAmount = !loans && pos(typedAmount) > 0;
  const line23 = fromTypedAmount ? pos(typedAmount) : r2(rows.reduce((t, r) => t + r.qualified, 0));
  const line24 = Math.min(line23, cap);
  const line29 = phaseoutSteps(magi, threshold, per1000, true);
  const deduction = r2(Math.max(0, line24 - line29));
  return {
    rows, fromTypedAmount, deduction,
    lines: { '23': line23, '24': line24, '25': r2(magi), '26': threshold, '27': r2(Math.max(0, magi - threshold)), '28': line29 / per1000, '29': line29, '30': deduction },
  };
}

export interface SeniorPerson {
  who: PersonRole;
  qualifies: boolean;
  reason: string;
}

export interface SeniorDeductionResult {
  people: SeniorPerson[];
  /** 2025 line numbers 31-37 (2026 lines 37-43); 36a and 36b by person. */
  lines: Record<string, number>;
  deduction: number;
  /** A return saved before dates of birth were entered: the typed number of seniors was used. */
  fromTypedCount: boolean;
}

/** Whether the person reached 65 by the end of the year: born before January 2 of (year - 64), and, for someone who
 * died during the year, alive on the day before the 65th birthday ("A person is considered to reach age 65 on the day
 * before the person's 65th birthday"). Null without a date of birth. */
export function reached65(p: FilerInfo, year: number): boolean | null {
  const dob = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(p.dateOfBirth || '').trim());
  if (!dob) return null;
  const birth = Date.UTC(Number(dob[1]), Number(dob[2]) - 1, Number(dob[3]));
  const reaches = new Date(birth);
  reaches.setUTCFullYear(reaches.getUTCFullYear() + 65);
  reaches.setUTCDate(reaches.getUTCDate() - 1);
  if (reaches.getTime() > Date.UTC(year, 11, 31)) return false;
  const dod = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(p.dateOfDeath || '').trim());
  if (dod && Number(dod[1]) === year && Date.UTC(Number(dod[1]), Number(dod[2]) - 1, Number(dod[3])) < reaches.getTime()) return false;
  return true;
}

/**
 * Schedule 1-A Part V. Line 35 = $6,000 less 6% of modified AGI over $75,000 ($150,000 joint), not below zero; lines
 * 36a and 36b take line 35 for each of you (and your spouse on a joint return) who has an SSN valid for employment
 * and reached 65. Married filing separately gets nothing. A return saved before WP-F1 with no dates of birth uses the
 * typed number of seniors, capped at the number of people with a valid SSN.
 */
export function computeSeniorDeduction(people: { who: PersonRole; info: FilerInfo }[], year: number, magi: number, amount: number, threshold: number, rate: number, separate: boolean, typedCount: number): SeniorDeductionResult {
  const line33 = r2(Math.max(0, magi - threshold));
  const line34 = r2(line33 * rate);
  const line35 = r2(Math.max(0, amount - line34));
  const anyDate = people.some(p => !!p.info.dateOfBirth);
  const result: SeniorPerson[] = people.map(({ who, info }) => {
    if (separate) return { who, qualifies: false, reason: 'married filing separately' };
    if ((info.idType || 'ssn') !== 'ssn') return { who, qualifies: false, reason: 'no SSN valid for employment' };
    const r = reached65(info, year);
    if (r === null) return { who, qualifies: false, reason: anyDate ? 'no date of birth' : '' };
    return { who, qualifies: r, reason: r ? '' : 'not 65 by the end of the year' };
  });
  let count = result.filter(p => p.qualifies).length;
  const fromTypedCount = !anyDate && !separate;
  if (fromTypedCount) {
    const withSsn = people.filter(p => (p.info.idType || 'ssn') === 'ssn').length;
    count = Math.max(0, Math.min(people.length, withSsn, Math.floor(Number(typedCount) || 0)));
  }
  const line36a = !fromTypedCount ? (result[0]?.qualifies ? line35 : 0) : (count >= 1 ? line35 : 0);
  const line36b = !fromTypedCount ? (result[1]?.qualifies ? line35 : 0) : (count >= 2 ? line35 : 0);
  const deduction = r2(line36a + line36b);
  return { people: result, fromTypedCount, deduction, lines: { '31': r2(magi), '32': threshold, '33': line33, '34': line34, '35': line35, '36a': line36a, '36b': line36b, '37': deduction } };
}
