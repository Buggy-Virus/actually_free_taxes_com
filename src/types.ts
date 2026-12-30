/**
 * Actually Free Taxes - Type Definitions
 */
import type { EicResult, Schedule8812Result } from './family-credits.js';
import type { IraResult, Form8889PartI, StudentLoanInterestResult, SeRetirementResult, QualifiedTipsResult, QualifiedOvertimeResult, CarLoanInterestResult, SeniorDeductionResult } from './adjustments.js';

export type FilingStatus =
  | 'single'
  | 'married_joint'
  | 'married_separate'
  | 'head_of_household'
  | 'qualifying_surviving_spouse';

export type TaxYear = 2024 | 2025 | 2026;

/** Whose document an item is on a joint return. Missing means the taxpayer. */
export type PersonRole = 'taxpayer' | 'spouse';

/**
 * Identification number. 'ssn' is a social security number valid for employment; 'ssn_not_valid_for_work'
 * is a card printed "Not Valid for Employment"; 'atin' is an adoption taxpayer identification number.
 * Each must be issued on or before the return's due date (including extensions) to count.
 */
export type IdType = 'ssn' | 'ssn_not_valid_for_work' | 'itin' | 'atin' | 'none';

/** The taxpayer or the spouse. Missing fields keep the behaviour of returns saved before these inputs existed. */
export interface FilerInfo {
  dateOfBirth?: string; // YYYY-MM-DD
  idType?: IdType; // default 'ssn'
  /** Someone else can claim this person as a dependent (the other person files, other than only for a refund). */
  canBeClaimedAsDependent?: boolean;
  /** Physically or mentally unable to care for themselves (Form 2441 qualifying person for a spouse). */
  incapableOfSelfCare?: boolean;
  /** Blind on the last day of the year (Form 1040 line 12d). */
  blind?: boolean;
  /**
   * EIC Step 3 question 6 / Step 4 question 5: could be the qualifying child of another person who must file (or files
   * other than only for a refund). Asked of the taxpayer on a return other than a joint return.
   */
  qualifyingChildOfAnotherPerson?: boolean;
  /** Was a nonresident alien for any part of the year (EIC Step 1 question 4). */
  nonresidentAlienPartOfYear?: boolean;
  /**
   * Form 1040 line 12c (2024: "you were a dual-status alien" on the Spouse standard deduction line): the person was a
   * dual-status alien. The standard deduction is then zero, unless the couple files jointly and chose to be taxed as
   * U.S. residents on their combined worldwide income (then the box is not checked). Read for the taxpayer only.
   */
  dualStatusAlien?: boolean;
  /**
   * Covered by a retirement plan at work or through self-employment that is not shown by a W-2 box 13 "Retirement
   * plan" check (traditional IRA deduction limit, Pub. 590-A). For a separate return, the spouse's flag is the
   * spouse's coverage.
   */
  coveredByRetirementPlan?: boolean;
  /** Date of death, when the person died during the tax year (YYYY-MM-DD). */
  dateOfDeath?: string;
  /**
   * Months (0-12) the person was a full-time student or unable to care for themselves (Form 2441 deemed earned income,
   * $250 / $500 a month). Empty: 12 for a spouse marked unable to care for themselves, otherwise 0. WP-F6.
   */
  monthsStudentOrDisabled?: number;
  /** Form 2441: the calendar months this person was a full-time student or disabled, such as "1-5, 9" (WP-F7). When
   * given, they replace the count above, and a month both spouses share is given to one of them. */
  studentOrDisabledCalendarMonths?: string;
  /** Form 2441: actual earned income in each of those months, in the same order, such as "0, 0, 300" (WP-F7). */
  earningsInStudentOrDisabledMonths?: string;
  /**
   * Another person claims this person as a dependent on their return (Forms 8863 and 8880). Empty: taken from
   * canBeClaimedAsDependent. WP-F6.
   */
  claimedAsDependent?: boolean;
  /** Form 8863 line 7 conditions: a full-time student for some part of 5 months of the year. */
  fullTimeStudent?: boolean;
  /** Form 8863 line 7 conditions: earned income was less than half of the person's support. */
  earnedLessThanHalfSupport?: boolean;
  /** Form 8863 line 7 conditions: at least one parent was alive at the end of the year. */
  parentAliveAtYearEnd?: boolean;
  /** Form 8880 line 1: ABLE account contributions as the designated beneficiary. WP-F6. */
  ableContributions?: number;
  /**
   * Form 8880 line 4: this person's retirement plan, IRA and ABLE distributions in the other years of the testing
   * period (the two years before, and the next year before the due date), not rollovers or the other exclusions, in
   * years filed jointly with the present spouse (Joint) or not (Separate). WP-F6.
   */
  saversOtherYearDistributionsJoint?: number;
  saversOtherYearDistributionsSeparate?: number;
  /** Medicaid waiver payments received by this person (Form 1040 line 1d, Schedule 1 line 8s). WP-F7. */
  medicaidWaiverPayments?: MedicaidWaiverPayments;
  /** Facts for the excess elective deferral on Form 1040 line 1h that W-2 box 12 does not show. WP-F7. */
  electiveDeferralFacts?: ElectiveDeferralFacts;
  /** Schedule SE facts beyond the business and K-1 amounts (lines 1b, 5a, Part II, Form 4029). WP-F7. */
  selfEmploymentTaxFacts?: SelfEmploymentTaxFacts;
}

/** Form 2441 Part III facts beyond W-2 box 10 (WP-F7). */
export interface DependentCareBenefitFacts {
  /** Line 13: benefits carried forward from last year and used during this year's grace period. */
  gracePeriodBenefitsUsed?: number;
  /** Line 14: benefits on line 12 forfeited, or not received and carried forward to next year. */
  forfeitedOrCarriedForward?: number;
  /** Lines 12 and 22: benefits from your own sole proprietorship's or partnership's plan (not on a W-2). */
  ownBusinessBenefits?: number;
  /** Line 21: the most your dependent care plan lets you exclude, when lower than $5,000 ($7,500 from 2026). */
  planMaximumExclusion?: number;
}

/** One person's Schedule SE facts beyond the Schedule C, Schedule F and K-1 amounts (WP-F7). */
export interface SelfEmploymentTaxFacts {
  /** Line 1b: Conservation Reserve Program payments in farm profit, received while getting social security retirement
   * or disability benefits (Schedule F line 4b, Schedule K-1 (Form 1065) box 20 code AQ). Subtracted. */
  conservationReservePaymentsWithSocialSecurity?: number;
  /** Line 5a: church employee income, wages from a church or church-controlled organization that elected exemption from
   * employer social security and Medicare taxes (not ministers' pay). It is also in W-2 box 1. */
  churchEmployeeIncome?: number;
  /** Pay for services as a minister, member of a religious order (no vow of poverty) or Christian Science practitioner
   * not on a Schedule C: W-2 pay, the rental value or allowance for a home and meals and lodging furnished, less the
   * allowable unreimbursed business expenses (Schedule SE instructions, Ministers). Goes on line 2. */
  ministerialEarnings?: number;
  /** The part of `ministerialEarnings` that is also in W-2 box 1 (Form 1040 line 1z), before expenses: taken off the wages
   * for the earned income credit, because Schedule SE line 2 holds it. */
  ministerialPayInWages?: number;
  /** The part of `ministerialEarnings` that is a rental value or nontaxable housing allowance, or meals and lodging:
   * earned income for the earned income credit, but not for the additional child tax credit. */
  ministerialHousingAndMealsNotTaxed?: number;
  /** Form 4361 approved: those ministerial earnings are exempt (Schedule 2 line 4 box 1 with no other such income). */
  form4361Approved?: boolean;
  /** Form 4029 approved (member of a recognized religious sect): no self-employment tax; Schedule 2 line 4 box 2. */
  form4029Approved?: boolean;
  /** Part II farm optional method chosen, with gross farm income (Schedule F line 9; K-1 (Form 1065) box 14 code B). */
  useFarmOptionalMethod?: boolean;
  grossFarmIncome?: number;
  /** Gross farm income from partnerships (Schedule K-1 (Form 1065) box 14 code B); Schedule F line 9 is added to it when a
   * farm is entered, and `grossFarmIncome` is then not used. */
  partnershipGrossFarmIncome?: number;
  /** Part II nonfarm optional method chosen. */
  useNonfarmOptionalMethod?: boolean;
  /** Net earnings from self-employment were $400 or more in 2 of the 3 years before this one. */
  regularlySelfEmployedInPriorYears?: boolean;
  /** Years the nonfarm optional method was used before (at most 5 in all). */
  nonfarmOptionalMethodYearsUsedBefore?: number;
  /** Gross nonfarm income from partnerships (Schedule K-1 (Form 1065) box 14 code C); Schedule C line 7 is added. */
  partnershipGrossNonfarmIncome?: number;
  /** Net profit or loss from self-employment that the Form 1041 of the person's Chapter 11 bankruptcy estate reports. It is
   * not income on this return, but the person owes the self-employment tax on it (Schedule SE line 3). */
  chapterElevenBankruptcyNetProfit?: number;
}

/** Why a business's net profit is not net earnings from self-employment (Schedule SE and Schedule 2 line 4 box 1 or 3). */
export type SelfEmploymentTaxExemption =
  | 'notary_public' | 'minister_form_4361' | 'foreign_social_security_agreement' | 'community_income_of_other_spouse';

/** Facts for Form 1040 line 1h, excess elective deferrals, beyond W-2 box 12 (WP-F7). */
export interface ElectiveDeferralFacts {
  /** The person's SIMPLE plan allows the higher SIMPLE limit ($17,600 in 2024 and 2025, $18,100 in 2026). */
  simpleHigherLimit?: boolean;
  /** The 403(b) 15-year rule increase to the limit (Pub. 571), at most $3,000. */
  section403bFifteenYearIncrease?: number;
  /** The part of the excess deferral the person identified to the plan as designated Roth contributions and received
   * back as a corrective distribution (Treas. Reg. 1.402(g)-1(a)). It is in W-2 box 1 already. */
  rothExcessDistributed?: number;
  /** The limit the person's section 457(b) plan allows in the last 3 years before its normal retirement age, when it is
   * more than the usual limit plus catch-up contributions (Pub. 525, Increased limit). At most twice the usual limit. */
  section457IncreasedPlanLimit?: number;
}

/** Form 1040 line 1h: one person's excess elective deferral figured from W-2 box 12 (WP-F7). */
export interface ExcessDeferralSummary {
  who: PersonRole;
  pretaxDeferrals: number;
  deferralsInBox1: number;
  totalDeferrals: number;
  onlySimplePlans: boolean;
  limit: number;
  catchUpLimit: number;
  excess: number;
  excessInBox1: number;
  line1h: number;
  /** The typed excess deferral, or the figured one: `line1h` without the Trump account contributions. */
  excessDeferralOnLine1h: number;
  section457Deferrals: number;
  section457LimitThisYear: number;
  section457Over: number;
  /** The part of `section457Over` that is not in box 1 yet; it is in the figured excess. */
  section457OnLine1h: number;
  /** W-2 box 12 code TA (2026 on): the employers' Trump account contributions, and the part over the yearly exclusion. */
  trumpAccountContributions: number;
  trumpAccountExcess: number;
}

/** After a credit was denied for a reason other than a math or clerical error (Form 8862). */
export type CreditDisallowanceStatus = 'none' | 'form8862' | 'banned';

/** Facts for the filing-status tests (Form 1040 instructions, Filing Status). */
export interface HouseholdInfo {
  /** Paid over half the cost of keeping up the home (HOH Test 2, QSS, married persons who live apart). */
  paidOverHalfHomeCost?: boolean;
  /**
   * Pub. 501 Worksheet 1, Cost of Keeping Up a Home: the total cost for the year (rent, mortgage interest, real estate
   * taxes, home insurance, repairs, utilities, food eaten in the home, other household expenses) and the part you paid.
   * When both are entered they decide paidOverHalfHomeCost. WP-F6b.
   */
  homeCostTotal?: number;
  homeCostYouPaid?: number;
  /** HOH Test 1: paid over half the cost of keeping up a parent's main home for the whole year. */
  paidOverHalfParentHomeCost?: boolean;
  /** Married at the end of the year and not legally separated (decree of divorce or separate maintenance). */
  marriedAtYearEnd?: boolean;
  /** Lived apart from the spouse for the last 6 months of the year. */
  livedApartFromSpouseLast6Months?: boolean;
  /** Married filing separately: the spouse's earned income (Form 2441 line 19 when not treated as unmarried). WP-F6. */
  spouseEarnedIncome?: number;
  /** Married filing separately and lived apart from the spouse for all of the year (Form 1040 line 6d). */
  livedApartFromSpouseAllYear?: boolean;
  /** Year the spouse died (QSS: the 2 years before the tax year). */
  spouseDeathYear?: number;
  /** QSS condition 1: you were entitled to file a joint return with your spouse for the year your spouse died. WP-F6b. */
  jointReturnEntitledInDeathYear?: boolean;
  /** Remarried before the end of the tax year (ends QSS). */
  remarried?: boolean;
  /** Married filing separately and the spouse itemizes deductions on their own return (Form 1040 line 12b). */
  spouseItemizes?: boolean;
  /**
   * Married filing separately: the spouse had no income, isn't filing a return and can't be claimed as a dependent,
   * so the spouse's age 65 and blind boxes can be checked on line 12d.
   */
  spouseNoIncomeNotFiling?: boolean;
  /**
   * EIC with no qualifying child (Step 4 question 3): your main home, and your spouse's on a joint return, was in the
   * United States (the 50 states and DC; extended active military duty abroad counts) for more than half the year.
   * Default true.
   */
  mainHomeInUnitedStates?: boolean;
  /**
   * EIC special rule for separated spouses (Step 3 question 5): legally separated under a written separation agreement
   * or decree of separate maintenance and not living in the same household as the spouse at the end of the year.
   */
  separationAgreementApartAtYearEnd?: boolean;
  /** A nonresident alien spouse is treated as a U.S. resident for the whole year (joint return election). */
  residentElection?: boolean;
  /**
   * EIC disallowed in an earlier year: 'form8862' = Form 8862 must be attached to claim it; 'banned' = this year is in
   * the 2-year (reckless or intentional disregard) or 10-year (fraud) period. Default 'none'.
   */
  eicDisallowance?: CreditDisallowanceStatus;
  /** Form 1040 line 27c (2025 and later; 2024 has no box): you do not want to claim the earned income credit. */
  declineEarnedIncomeCredit?: boolean;
  /**
   * The Form 1040 digital assets question: at any time during the year did you receive (as a reward, award or payment
   * for property or services), or sell, exchange or otherwise dispose of, a digital asset or a financial interest in one.
   * Empty: not answered yet.
   */
  digitalAssetsAnswer?: 'yes' | 'no';
  /** The same for the child tax credit, additional child tax credit and credit for other dependents. */
  ctcDisallowance?: CreditDisallowanceStatus;
  /** American opportunity credit disallowed in an earlier year (Form 8862). WP-F6. */
  aotcDisallowance?: CreditDisallowanceStatus;
}

/** Relationship of a dependent to the taxpayer (or spouse on a joint return). */
export type DependentRelationship =
  | 'son_daughter' // includes an adopted child or a child placed for adoption
  | 'stepchild'
  | 'foster_child'
  | 'sibling' // brother, sister, half brother, half sister
  | 'step_sibling'
  | 'grandchild' // or other descendant of a son, daughter, stepchild or foster child
  | 'niece_nephew' // son or daughter of a brother, sister, half brother or half sister
  // Any other descendant of a brother, sister, stepbrother or stepsister (a stepsibling's child, a grandniece): a
  // qualifying child, but a qualifying relative only by living with you all year (Pub. 501, Relatives who don't have
  // to live with you). WP-F6b.
  | 'sibling_descendant_other'
  | 'parent'
  | 'grandparent' // or other ancestor
  | 'aunt_uncle'
  | 'step_parent'
  | 'in_law' // son-, daughter-, father-, mother-, brother- or sister-in-law
  | 'other'; // anyone else; a qualifying relative only if they lived with you all year

/** One person in the Form 1040 Dependents section (or a qualifying person who is not a dependent). */
export interface DependentPerson {
  id: number;
  name?: string;
  dateOfBirth?: string; // YYYY-MM-DD
  relationship: DependentRelationship;
  /**
   * Months the person's main home was your home (temporary absences count as time at home). A person born
   * or who died this year: 12 if your home was their home the whole time they were alive.
   */
  monthsLivedWithYou: number;
  /** Your home with this person was in the United States (EIC). Default true. */
  livedInUnitedStates?: boolean;
  fullTimeStudent?: boolean;
  permanentlyDisabled?: boolean;
  /** Your child, presumed by law enforcement to have been kidnapped by someone outside your family or the child's, who
   * lived with you more than half the part of the kidnapping year before the kidnapping (in the year of the child's
   * return, more than half the part after it), with no determination of death in an earlier year. */
  presumedKidnappedChild?: boolean;
  /** A child presumed by law enforcement to have been kidnapped by someone outside your family or the child's, who met the
   * tests to be your qualifying relative for the part of the kidnapping year before the kidnapping (in the year of the
   * child's return, for the part after it), with no determination of death in an earlier year (IRC 152(f)(6)(C)). */
  kidnappedQualifyingRelative?: boolean;
  /** Physically or mentally unable to care for themselves (Form 2441). */
  incapableOfSelfCare?: boolean;
  /** Form 2441: the part of `Dependents.childCareExpenses` paid for this child's care from the 13th birthday on. It does not
   * count unless the child can't care for themselves. */
  careExpensesFromThirteenthBirthday?: number;
  idType?: IdType; // default 'ssn'
  /** 'us' = U.S. citizen, U.S. national or U.S. resident alien. Default 'us'. */
  citizenship?: 'us' | 'canada_mexico_resident' | 'other';
  /** Qualifying child support test: the person provided over half of their own support. */
  providedOverHalfOwnSupport?: boolean;
  /** Qualifying relative support test: you provided over half of the person's support. */
  youProvidedOverHalfSupport?: boolean;
  /** Qualifying relative gross income test. */
  grossIncome?: number;
  /** Files a joint return for the year, other than only to claim a refund of withholding or estimated tax. */
  filesJointReturn?: boolean;
  /** Married at the end of the year (EIC "Married child" rule). */
  marriedAtYearEnd?: boolean;
  /** Is the qualifying child of another taxpayer (qualifying relative test). */
  qualifyingChildOfAnotherTaxpayer?: boolean;
  /**
   * You let another person who can also treat this child as a qualifying child claim the child (Pub. 501: "you and the
   * other person may be able to choose which of you claims the child"). The tie-breaker rules themselves are applied
   * from otherQualifyingPerson below.
   */
  claimedByOtherUnderTieBreaker?: boolean;
  /**
   * Tie-breaker rules (Pub. 501, Qualifying Child of More Than One Person): the child is also the qualifying child of
   * one other person, not your spouse on a joint return. 'parent' = the child's biological or adoptive parent; 'other'
   * = anyone else (a stepparent or foster parent who has not adopted the child counts as 'other'). Default 'none'.
   * WP-F6b.
   */
  otherQualifyingPerson?: 'none' | 'parent' | 'other';
  /** That person's adjusted gross income for the year. */
  otherPersonAgi?: number;
  /** Months the child lived with that person (used when both parents claim the child). */
  otherPersonMonthsWithChild?: number;
  /** That person also claims the child as a qualifying child. */
  otherPersonClaims?: boolean;
  /**
   * Multiple support agreement (Form 2120): no one provided over half of the person's support, and the persons who
   * signed statements agreeing not to claim the person are each of the others who provided over 10%. WP-F6b.
   */
  multipleSupportAgreement?: boolean;
  /** Percent of the person's total support you provided (over 10% is needed). */
  multipleSupportYourPercent?: number;
  /**
   * Percent of the person's support provided together by you and the others who could claim the person as a
   * dependent except for the support test (over 50% is needed).
   */
  multipleSupportGroupPercent?: number;
  /**
   * Children of divorced or separated parents: 'received' = you are the noncustodial parent and the custodial
   * parent released the claim (Form 8332); 'given' = you are the custodial parent and released the claim.
   */
  form8332Release?: 'none' | 'received' | 'given';
}

export interface StateTaxLine {
  id: number;
  state: string; // 2-letter state code, e.g. 'CA', 'NY', 'TX'
  stateId: string; // Employer's state ID number
  stateWages: number; // Box 16
  stateTaxWithheld: number; // Box 17
  localWages: number; // Box 18
  localTaxWithheld: number; // Box 19
  localityName: string; // Box 20
}

export interface W2Data {
  id: number;
  employer: string;
  ein: string;
  employeeSsn?: string;
  controlNumber?: string;
  employeeName?: string;
  employeeAddress?: string;
  box1: number; // Wages, tips, other compensation
  box2: number; // Federal income tax withheld
  box3: number; // Social security wages
  box4: number; // Social security tax withheld
  box5: number; // Medicare wages and tips
  box6: number; // Medicare tax withheld
  box7?: number; // Social security tips
  box8?: number; // Allocated tips
  box10?: number; // Dependent care benefits
  box11?: number; // Nonqualified plans
  box12Code?: string;
  box12Amount?: number;
  box12aCode?: string;
  box12aAmount?: number;
  box12bCode?: string;
  box12bAmount?: number;
  box12cCode?: string;
  box12cAmount?: number;
  box12dCode?: string;
  box12dAmount?: number;
  box13Statutory?: boolean;
  box13Retirement?: boolean;
  box13ThirdPartySick?: boolean;
  box14?: string; // Other 14a
  box14bLeft?: string;
  box14bRight?: string;
  /**
   * Box 14 entries that carry an amount, each with what the employer's label means for the return (WP-F4). The free
   * text in box14 is kept for labels with no effect.
   */
  box14Items?: W2Box14Item[];
  owner?: PersonRole; // whose W-2 on a joint return (default taxpayer)
  /**
   * Schedule 1-A Part II (WP-F5): the Treasury Tipped Occupation Code(s) of the tips, comma-separated: box 14b from
   * 2026, entered by the employee for 2025. "000" means some tips were in an occupation not on the list.
   */
  tippedOccupationCodes?: string;
  /**
   * Qualified tips from this employer when not every tip in box 7 (2025) or code TP (2026) is qualified, or when
   * another 2025 method is used (Forms 4070 total, an employer statement). Missing: box 14 qualified tips, then box 7
   * (2025), or code TP (2026).
   */
  qualifiedTips?: number;
  /** Form 4137 line 1 column (c) for this employer (qualified tips). */
  form4137Tips?: number;
  /**
   * Schedule 1-A Part III for 2025 (WP-F5): an overtime amount from a pay statement or payroll records and what it is:
   * 'flsa_premium' (the "half" of time-and-a-half, or an amount you figured), 'total_overtime_pay' (all pay for the
   * overtime hours) or 'premium_portion' (the pay above the regular rate), at `overtimeMultiplier` times the regular
   * rate (default 1.5). Missing: box 14 qualified overtime. From 2026 only box 12 code TT counts.
   */
  overtimeAmount?: number;
  overtimeBasis?: 'flsa_premium' | 'total_overtime_pay' | 'premium_portion';
  overtimeMultiplier?: number;
  states: StateTaxLine[];
}

/**
 * What a W-2 box 14 amount is. Railroad employers report tier 1 and Medicare RRTA tax and Additional Medicare Tax
 * withheld on RRTA compensation in box 14 (Schedule 8812 Additional Medicare Tax and RRTA Tax Worksheet lines 8 and 9;
 * Form 8959 line 23). 'state_benefit_fund' is a state payroll contribution (disability, family leave, unemployment;
 * which one is `payrollContribution` or the label), read by src/state-rules/payroll-contributions.ts for the state's
 * excess credit and Schedule A line 5a (WP-P1). The 2025 overtime and tips amounts some employers show in box 14 are
 * Schedule 1-A (WP-F5).
 */
export type W2Box14Kind =
  | 'other'
  | 'rrta_compensation'
  | 'rrta_tier1'
  | 'rrta_medicare'
  | 'rrta_additional_medicare'
  | 'state_benefit_fund'
  | 'qualified_overtime'
  | 'qualified_tips';

export interface W2Box14Item {
  label: string;
  amount: number;
  kind?: W2Box14Kind;
  /**
   * WP-P1: which state payroll contribution a 'state_benefit_fund' amount is (src/state-rules/payroll-contributions.ts).
   * Missing: worked out from the label and the W-2's states when the label is one states and payroll providers print.
   */
  payrollContribution?: PayrollContributionId;
}

/**
 * WP-P1: a contribution a state makes employees pay through payroll (disability insurance, paid family and medical
 * leave, the employee share of unemployment insurance), as defined in src/state-rules/payroll-contributions.ts.
 */
export type PayrollContributionId =
  | 'ak_unemployment_insurance'
  | 'ca_state_disability_insurance'
  | 'hi_temporary_disability_insurance'
  | 'nj_unemployment_workforce_funds'
  | 'nj_disability_insurance'
  | 'nj_family_leave_insurance'
  | 'ny_paid_family_leave'
  | 'ny_disability_benefits'
  | 'or_paid_leave'
  | 'ri_temporary_disability_insurance'
  | 'wa_paid_family_medical_leave'
  | 'wa_cares_long_term_care'
  | 'ma_paid_family_medical_leave'
  | 'ct_paid_leave'
  | 'co_paid_family_medical_leave'
  | 'de_paid_leave'
  | 'me_paid_family_medical_leave'
  | 'mn_paid_leave'
  | 'pa_unemployment_compensation';

export type IncomeSourceType =
  | '1099-NEC'
  | '1099-K'
  | '1099-DIV'
  | '1099-INT'
  | '1099-MISC'
  | '1099-R'
  | 'SSA-1099'
  | 'Schedule K-1'
  | 'Schedule F'
  | '1099-G'
  | 'W-2G'
  | 'Other';

/** Form 8853 Part I for one account holder (WP-F7). */
/** Form 8853 Section C: payments for one insured person in one long-term care (LTC) period. */
export interface LongTermCarePaymentsRow {
  id: number;
  insuredName?: string;
  /** You, or your spouse on a joint return, are the insured person. */
  youAreTheInsured?: boolean;
  /** Lines 16 and 26: the only payments were accelerated death benefits because the insured was terminally ill. */
  onlyPaidBecauseTerminallyIll?: boolean;
  perDiemPayments?: number; // line 17: Form 1099-LTC box 1 with "Per diem" checked in box 3
  paymentsFromContractsNotQualified?: number; // the part of line 17 that is not on line 18
  acceleratedDeathBenefitsForChronicIllness?: number; // line 19
  daysInPeriod?: number; // line 21
  costsOfCare?: number; // line 22
  reimbursements?: number; // line 24
  /** Line 15: what others received for the same insured and period, apart from the insured. */
  paymentsToOtherPeople?: number;
  paymentsToTheInsured?: number;
}

/** One account holder's Archer MSA or Medicare Advantage MSA distributions for the year (Form 8853 Part II, WP-F7). */
export interface MsaDistributionRow {
  id: number;
  owner?: PersonRole;
  accountType?: 'archer' | 'medicare_advantage';
  distributions?: number; // Form 1099-SA box 1 (line 6a or 10)
  rolledOverOrExcessWithdrawn?: number; // line 6b (Archer MSA only)
  qualifiedMedicalExpenses?: number; // line 7 or 11
  /** Taxable part made after the account holder died or became disabled (or, Archer MSA, turned 65). */
  amountMeetingException?: number;
  /** Medicare Advantage MSA, Additional 50% Tax Worksheet line 2: had the account on December 31 of the prior year. */
  hadAccountAtPriorYearEnd?: boolean;
  priorYearEndBalance?: number; // worksheet line 2
  annualDeductible?: number; // worksheet line 3: the HDHP's deductible on January 1
}

export interface ArcherMsaAccount {
  id: number;
  owner?: PersonRole;
  /** Line 1: employer contributions; blank uses the person's W-2 box 12 code R. */
  employerContributions?: number;
  /** Line 2: contributions you made for the year (through the unextended due date), not rollovers. */
  contributions?: number;
  /** The high deductible health plan's coverage on the first day of the months counted. */
  coverage?: 'self_only' | 'family';
  /** The plan's annual deductible. */
  annualDeductible?: number;
  /** Line 3 worksheet: months you were an eligible individual on the first day of the month and not enrolled in Medicare. */
  eligibleMonths?: number;
  /** Line 4: compensation from the employer maintaining the plan (self-employed: earned income from the business); blank uses all wages and self-employment earnings. */
  compensation?: number;
}

/** Form 3903, Moving Expenses (WP-F7). */
export interface MovingExpenseForm {
  /** "Check here to certify": an Armed Forces member on active duty moving under a permanent change of station order (from 2026, also an intelligence community member relocated by a change in assignment). */
  certified?: boolean;
  /** Line 1: transportation and storage of household goods and personal effects. */
  transportationAndStorage?: number;
  /** Line 2: travel and lodging from the old home to the new home (no meals), other than car mileage. */
  travel?: number;
  /** Line 2: miles driven in your own vehicle (21 cents a mile in 2024 and 2025; 20.5 cents in 2026 before July). */
  miles?: number;
  /** Line 2 (2026 only): miles driven after June 30, 2026 (23.5 cents a mile). */
  milesAfterJune30?: number;
}

/** Form 8919 lines 1-5, one firm (WP-F7). */
export interface UncollectedTaxWageFirm {
  id: number;
  owner?: PersonRole;
  /** Column (a). */
  firmName?: string;
  /** Column (b): EIN or SSN, or "unknown". */
  firmIdentificationNumber?: string;
  /** Column (c): A, C, G or H. */
  reasonCode?: string;
  /** Column (d): only for reason code A or C. */
  determinationDate?: string;
  /** Column (e): a Form 1099-MISC or 1099-NEC was received from the firm. */
  received1099?: boolean;
  /** Column (f): wages with no social security or Medicare tax withheld and not on a Form W-2. */
  wages?: number;
}

/** Form 8839 Part I, one eligible child (under 18, or unable to care for themselves). WP-F7. */
export interface AdoptionCreditCarryforwardRow {
  id: number;
  /** The year the credit arose. */
  yearCreditArose?: number;
  creditAmountCarriedForward?: number;
}

export interface AdoptionChild {
  id: number;
  name?: string;
  birthYear?: number;
  /** Column (d): a U.S. child with special needs. */
  specialNeeds?: boolean;
  /** Column (e): not a U.S. citizen or resident when the adoption effort began. */
  foreignChild?: boolean;
  /** Column (g): the year the adoption became final (empty: not final yet). */
  adoptionFinalYear?: number;
  /**
   * Lines 2 and 19: the filer's share of the maximum per child when another person (other than a spouse filing jointly)
   * also paid expenses or received benefits for the same child. Empty: the whole maximum.
   */
  limitShare?: number;
  /** Line 3: the amounts on lines 3 and 6 of the last Form 8839 filed for this child. */
  priorYearCreditAmounts?: number;
  /** Line 5 as one amount, already chosen by year. Used only when none of the three amounts by year paid is entered. */
  qualifiedExpenses?: number;
  /** Qualified adoption expenses by when they were paid, less what an employer or a program paid back. Line 5 takes the
   * years that count from whether and when the adoption became final. */
  expensesPaidThisYear?: number;
  expensesPaidLastYear?: number;
  expensesPaidInEarlierYears?: number;
  /** Line 20: the amounts on lines 20 and 24 of the last Form 8839 filed for this child. */
  priorYearBenefits?: number;
  /** Line 22: employer-provided adoption benefits received this year for this child (W-2 box 12 code T). */
  employerBenefits?: number;
  /** Benefits received in earlier years for a foreign child, taxed then because the adoption was not final (the Exclusion of
   * Prior Year Benefits Worksheet, for the year the adoption becomes final). */
  employerBenefitsInEarlierYears?: number;
  /** Married filing separately: the child lived in the filer's home more than half the year. */
  livedInYourHomeOverHalfYear?: boolean;
  /** Line 24: the employer has a written qualified adoption assistance program (the special needs rule). */
  employerHasQualifiedProgram?: boolean;
}

export interface IncomeSource {
  id: number;
  type: IncomeSourceType;
  payer: string;
  amount: number;
  /**
   * Form 1099-K: the part of box 1a that was included in error (gifts, reimbursements) or was for personal items sold at
   * a loss. It is not income: it goes in the entry space at the top of Schedule 1 (2024 and later).
   */
  notIncomeAmount?: number;
  /**
   * Form 1099-K: the part of box 1a reported elsewhere on the return (for example a personal item sold at a gain,
   * entered as a Form 8949 sale). It is left out of Schedule C.
   */
  reportedElsewhereAmount?: number;
  qualifiedDividends?: number; // 1099-DIV Box 1b
  accruedInterestPaid?: number; // 1099-INT Schedule B adjustment for accrued interest paid on bond purchase
  taxExemptInterest?: number; // 1099-INT Box 8 municipal bond tax-exempt interest (included in MAGI/SS provisional income)
  earlyDistributionPenalty?: boolean; // 1099-R Code 1 (Form 5329 10% early withdrawal penalty)
  federalTaxWithheld?: number; // Box 4 federal income tax withheld on 1099
  // Form 1099-INT boxes beyond box 1 (amount), box 4 (federalTaxWithheld) and box 8 (taxExemptInterest). WP-F4.
  earlyWithdrawalPenalty?: number; // 1099-INT box 2: Schedule 1 line 18
  treasuryInterest?: number; // 1099-INT box 3: U.S. savings bond and Treasury interest (taxable; not in box 1)
  foreignTaxPaid?: number; // 1099-INT box 6 / 1099-DIV box 7: Schedule 3 line 1
  privateActivityBondInterest?: number; // 1099-INT box 9 / 1099-DIV box 13: Form 6251 line 2g
  marketDiscount?: number; // 1099-INT box 10: accrued market discount (shown only when the election to include it is made)
  bondPremium?: number; // 1099-INT box 11: Schedule B "ABP Adjustment"
  treasuryBondPremium?: number; // 1099-INT box 12: Schedule B "ABP Adjustment" on Treasury interest
  taxExemptBondPremium?: number; // 1099-INT box 13: reduces the tax-exempt interest on line 2a
  nomineeAmount?: number; // Schedule B "Nominee Distribution": part of this form that belongs to someone else
  // Form 1099-DIV boxes beyond box 1a (amount), 1b (qualifiedDividends), 4, 7 (foreignTaxPaid) and 13. WP-F4.
  capitalGainDistributions?: number; // box 2a: Schedule D line 13 (or Form 1040 line 7)
  unrecaptured1250Distributions?: number; // box 2b: Unrecaptured Section 1250 Gain Worksheet line 11
  section1202Gain?: number; // box 2c: part of 2a that may qualify for the section 1202 exclusion
  collectiblesDistributions?: number; // box 2d: 28% Rate Gain Worksheet line 4
  nondividendDistributions?: number; // box 3: return of capital (reduces basis; not income)
  section199aDividends?: number; // box 5: qualified REIT dividends for Form 8995
  exemptInterestDividends?: number; // box 12: Form 1040 line 2a
  // Form 1099-R. `amount` is box 2a (the taxable amount; returns saved before box 1 had a field used it as the one
  // amount, both gross and taxable). WP-F4.
  grossDistribution?: number; // box 1
  taxableNotDetermined?: boolean; // box 2b, first checkbox
  employeeContributions?: number; // box 5
  distributionCode?: string; // box 7 code(s), e.g. "7", "1", "G", "4D"
  iraSepSimple?: boolean; // box 7 IRA/SEP/SIMPLE checkbox
  /** Code 8 from an employer plan: the part of box 2a that is this year's excess elective deferral (WP-F8). */
  correctiveExcessDeferralOfThisYear?: number;
  /** Code 8: box 2a is only earnings or excess contributions. */
  correctiveHasNoExcessDeferralOfThisYear?: boolean;
  /** Code P: received after April 15 of the year after the deferral, so taxed in the year received too. */
  correctiveReceivedAfterApril15?: boolean;
  /** Loss on a corrective distribution of an excess deferral (Schedule 1 line 8z, a negative amount). */
  correctiveDistributionLoss?: number;
  rolledOver?: number; // part rolled over within 60 days (Form 1040 line 4c / 5c box 1)
  qcdAmount?: number; // qualified charitable distribution paid straight to a charity (line 4c box 2)
  /** Retired public safety officer: accident, health or long-term care insurance premiums paid from this distribution
   * of a governmental plan of the employer retired from (excluded up to $3,000 a person; line 5c box 2, "PSO"). */
  publicSafetyOfficerPremiums?: number;
  rothFiveYearMet?: boolean; // code T: a Roth IRA contribution or conversion was made for (tax year - 5) or earlier
  /** Form 8606 line 8: the part of this traditional IRA distribution converted to a Roth IRA (net of any recharacterization). */
  convertedToRoth?: number;
  /** Form 5329 line 2 for this distribution (code 1, J or S): the exception number (01-23; 2026 also 24) and the amount it covers. */
  earlyDistributionExceptionNumber?: string;
  earlyDistributionExceptionAmount?: number;
  /** Vested balance (IRA: total interest) when paid, for the exception 22, 23 and 24 limits. */
  planBalanceAtDistribution?: number;
  /** Exception 24 (2026): long-term care insurance premiums paid this year. */
  longTermCarePremiums?: number;
  // Simplified Method Worksheet (Form 1040 lines 5a and 5b) for a pension with after-tax cost and no box 2a.
  costInPlan?: number; // cost (investment in the contract) at the annuity starting date, often box 9b
  annuityStartDate?: string; // YYYY-MM-DD
  ageAtAnnuityStart?: number; // your age (the retiree's age if you are the survivor)
  combinedAgesAtAnnuityStart?: number; // when the annuity is for your life and your beneficiary's (start after 1997)
  monthsPaid?: number; // months this year's payments were for
  previouslyRecovered?: number; // amount recovered tax free in earlier years (line 10 of last year's worksheet)
  // General Rule (Pub. 939), with costInPlan, annuityStartDate, ageAtAnnuityStart and previouslyRecovered above.
  /** What the contract pays. Empty: the General Rule isn't used. 'exclusion_known': the percentage or amount is already fixed. */
  annuityContractKind?: '' | 'single_life' | 'joint_and_survivor' | 'changes_at_first_death' | 'fixed_period' | 'life_or_period' | 'exclusion_known';
  ageOfSecondAnnuitant?: number; // at the birthday nearest the annuity starting date
  firstRegularAnnuityPayment?: number; // before any later increase
  annuityPaymentsPerYear?: number | string; // 12 (default), 4, 2 or 1
  monthsToFirstAnnuityPayment?: number; // whole months from the starting date, when payments aren't monthly
  annuityPaymentAfterFirstDeath?: number; // each payment to the survivor
  annuityPaidToSurvivorNow?: boolean;
  annuityPeriodYears?: number; // a fixed period, or the longest time a life annuity can last
  annuityPaymentsReceivedThisYear?: number;
  annuityGuaranteedAmount?: number; // the total the contract promises to pay back
  annuityRefundFeatureValue?: number; // typed when the IRS figured it
  annuityPaymentIsVariable?: boolean;
  otherAnnuitiesExpectedReturn?: number; // children's annuities under the same contract
  exclusionPercentageFiguredBefore?: number; // percent, such as 45.0
  taxFreeAmountPerPayment?: number;
  // Form 1099-NEC / 1099-K. WP-F4.
  businessId?: number | string; // the Schedule C business this form's income belongs to
  /**
   * Schedule 1-A Part II: qualified tips included in this 1099-NEC (box 1, 2026 box 1(b)) or 1099-K (box 1a, 2026
   * box 1(c)), and the Treasury Tipped Occupation Code of the work. WP-F5.
   */
  qualifiedTips?: number;
  tippedOccupationCode?: string;
  /** Schedule 1-A Part III: qualified overtime included in this 1099-NEC (2026 box 1d) or 1099-MISC (2026 box 14). */
  qualifiedOvertime?: number;
  goldenParachutePayments?: number; // 1099-NEC box 3 (2025 revision on), or 1099-MISC box 14 (2024 and earlier revisions): excess golden parachute payments
  /** Form 1099-MISC box 15: nonqualified deferred compensation that fails section 409A, included in the amount (Schedule 2
   * line 17h; 13h from 2026). */
  nonqualifiedDeferredCompensation?: number;
  // Form 1099-G. `amount` is box 1 (unemployment compensation, Schedule 1 line 7). WP-F4.
  stateRefund?: number; // box 2: state or local income tax refunds, credits, or offsets
  refundTaxYear?: number; // box 3: the tax year of the refund
  // Form SSA-1099 / RRB-1099. `amount` is box 5 (net benefits). WP-F6.
  medicarePremiums?: number; // Medicare Part B, C and D premiums deducted from the benefits (Schedule A line 1; Pub. 915)
  /**
   * SSA-1099 with a negative box 5: the part of the net repayment that was benefits included in gross income in
   * earlier years (Pub. 915, Repayment of benefits received in an earlier year). WP-F6b.
   */
  repaymentTaxedEarlier?: number;
  /**
   * Pub. 915 method 2 step 2c: the total decrease in the earlier years' tax when their taxable benefits are refigured
   * without the repaid benefits (the IRC 1341 credit). WP-F6b.
   */
  repaymentTaxDecrease?: number;
  // Schedule K-1. `amount` is the income or loss reported on Schedule E Part II. WP-F4.
  k1Passive?: boolean; // a passive activity (Pub. 596 Worksheet 1 lines 11-12 for the EIC investment income limit)
  partnershipSeEarnings?: number; // Form 1065 Schedule K-1 box 14 code A: Schedule SE line 2, EIC Worksheet B
  /**
   * Form 1116 (WP-F8). On a 1099-INT, 1099-DIV or Schedule K-1 with foreign tax (foreignTaxPaid; for a K-1, Schedule
   * K-3 Part III): the foreign source part of the form's income, its qualified dividends and capital gain
   * distributions, and the category (a 1099 is always passive; a K-1 says passive or general, passive by default).
   * Without foreignSourceIncome the whole taxable amount of the form is taken as foreign source.
   */
  foreignSourceIncome?: number;
  foreignSourceQualifiedDividends?: number;
  foreignSourceCapitalGainDistributions?: number;
  foreignIncomeCategory?: 'passive' | 'general';
  /** K-1 passive activity that is rental real estate in which you actively participated: Form 8582 Part IV (WP-F8). */
  k1RentalRealEstateActiveParticipation?: boolean;
  /** Form 8582 column (c) for this K-1's passive activity: its unallowed loss from earlier years. */
  k1PriorYearUnallowedLoss?: number;
  /** Schedule K-1: the income or loss is not from a trade or business (Form 461 lines 10 and 11). */
  k1NotTradeOrBusiness?: boolean;
  foreignCountry?: string;
  // Schedule K-1 section 199A information (Form 1065 box 20 code Z / Form 1120-S box 17 code V). WP-F6.
  k1Qbi?: number; // qualified business income or (loss); empty: the K-1 amount, as before
  k1W2Wages?: number;
  k1Ubia?: number;
  sstb?: boolean;
  owner?: PersonRole; // whose document on a joint return (default taxpayer)
  /** State of the form's state boxes (empty: the resident state). */
  state?: string;
  /** State income tax withheld, from the state boxes at the bottom of the form (WP-S0). */
  stateTaxWithheld?: number;
  /** The state income (or state distribution, state winnings) box of the form's state boxes, when it has one. */
  stateIncome?: number;
}

/**
 * One sale from Form 1099-B (or Form 1099-DA, or a sale with no form), a row of Form 8949 (WP-F4). Gain or loss is
 * proceeds less basis plus the adjustments in column (g).
 */
export interface CapitalAssetSale {
  id: number;
  description: string; // column (a), 1099-B box 1a
  dateAcquired?: string; // column (b), YYYY-MM-DD; empty for "Various"
  inherited?: boolean; // "INHERITED" in column (b): always long-term
  dateSold?: string; // column (c), YYYY-MM-DD
  proceeds: number; // column (d), box 1d
  costBasis: number; // column (e), box 1e
  /** 1099-B box 2 (short-term / long-term), used when the dates do not decide it. */
  term?: 'short' | 'long';
  /** The form the sale was reported on: decides the Form 8949 box (A-F, and G-L for 1099-DA from 2025). */
  reportedOn?: '1099-B' | '1099-DA' | 'none';
  /** Digital asset (for a sale with no form: box I / L from 2025). */
  digitalAsset?: boolean;
  /** 1099-B box 12: basis reported to the IRS (covered security). */
  basisReported?: boolean;
  washSaleLossDisallowed?: number; // box 1g: column (g) adjustment, code W
  adjustmentCode?: string; // other column (f) code(s)
  adjustmentAmount?: number; // other column (g) adjustment, negative to reduce the gain
  collectibles?: boolean; // box 3: collectibles (28% rate gain when long-term)
  federalTaxWithheld?: number; // box 4
  /** Code Q (section 1202): the part of the gain on small business stock that is excluded; empty is read as 100. */
  smallBusinessStockExclusionPercent?: SmallBusinessStockExclusionPercent;
  owner?: PersonRole;
}

export type SmallBusinessStockExclusionPercent = '' | '50' | '60' | '75' | '100';

/** A gain or loss that reaches Schedule D from another form or a Schedule K-1, not from Form 8949 (lines 4, 5, 11 and 12). WP-F8. */
export interface CapitalGainFromAnotherForm {
  id: number;
  /** Form 2439 (line 11), Forms 6252, 6781 and 8824 (lines 4 and 11), Schedules K-1 (lines 5 and 12). */
  reportedOnForm: '' | 'form2439' | 'form6252' | 'form6781' | 'form8824' | 'k1PartnershipOrSCorporation' | 'k1EstateOrTrust';
  payer?: string;
  owner?: PersonRole;
  shortTermGain?: number;
  longTermGain?: number;
  /** The part of the long-term gain or loss from collectibles: 28% Rate Gain Worksheet line 3 or 4. */
  collectiblesGain?: number;
  /** The part that is unrecaptured section 1250 gain: that worksheet's line 5 (partnership or S corporation), 11 (estate, trust, Form 2439) or 12. */
  unrecaptured1250Gain?: number;
  /** Part of the long-term gain excluded under section 1202: Form 8949 code Q. */
  smallBusinessStockExclusion?: number;
  smallBusinessStockExclusionPercent?: SmallBusinessStockExclusionPercent;
}

/**
 * Part of this year's social security benefits paid as a lump sum for an earlier year, with the figures from that
 * year's return that Pub. 915 Worksheet 2 needs (lump-sum election, Form 1040 line 6c). WP-F4.
 */
export interface SocialSecurityLumpSumYear {
  id: number;
  year: number; // the earlier year (after 1983: benefits for earlier years are not taxed and not on the form)
  lumpSumAmount: number; // part of this year's box 5 that is for that year
  earlierYearBenefits: number; // box 5 of all that year's SSA-1099 / RRB-1099 forms
  earlierYearAgi: number;
  /** Adoption benefits, savings bond interest (Form 8815), student loan interest, Form 2555 / 4563 exclusions. */
  earlierYearExclusions: number;
  earlierYearTaxExemptInterest: number;
  earlierYearTaxableBenefits: number; // as reported (or refigured for an earlier lump sum)
  earlierYearStatus: 'joint' | 'other' | 'mfs_lived_together';
}

export interface CapitalGainsInput {
  shortTerm: number;
  longTerm: number;
  collectiblesGain?: number; // 28% rate gain (Schedule D Line 18)
  unrecaptured1250Gain?: number; // 25% unrecaptured Section 1250 depreciation gain (Schedule D Line 19)
  carryoverLoss?: number; // Prior-year capital loss carryover, read as short-term (Schedule D line 6); returns saved before the split
  shortTermCarryover?: number; // Schedule D line 6 (Capital Loss Carryover Worksheet line 8)
  longTermCarryover?: number; // Schedule D line 14 (Capital Loss Carryover Worksheet line 13)
}

export interface ScheduleERentalInput {
  grossRents: number;
  expenses: number; // HOA, repairs, insurance, property tax, mortgage interest
  depreciation: number; // Form 4562 MACRS 27.5-year residential rental depreciation
  propertyState?: string; // 2-letter state or 'DC' where rental property is located
}

/**
 * One rental real estate property on Schedule E Part I (WP-F8): lines 1a-2 and 3-19, the facts that decide how Form 8582
 * treats it, and the amounts carried from last year. Expenses are the whole property's for the year; the engine takes
 * the rental part when there are days of personal use (Pub. 527 chapter 5).
 */
export interface RentalPropertyRow {
  id: number;
  address?: string; // line 1a
  propertyState?: string; // 2-letter state or 'DC'
  propertyType?: string; // line 1b code: 1 single family, 2 multi-family, 3 vacation or short-term, 4 commercial, 5 land, 7 self-rental, 8 other
  fairRentalDays?: number; // line 2: days rented at a fair rental price
  personalUseDays?: number; // line 2: days of personal use
  /** Days counted in fairRentalDays on which you also used the property: rental days for dividing expenses, personal
   * days for the test of use as a home (Pub. 527 chapter 5). */
  personalUseDaysWhileRented?: number;
  rentsReceived?: number; // line 3
  advertising?: number; // line 5
  autoAndTravel?: number; // line 6
  cleaningAndMaintenance?: number; // line 7
  commissions?: number; // line 8
  insurance?: number; // line 9
  legalAndProfessionalFees?: number; // line 10
  managementFees?: number; // line 11
  mortgageInterest?: number; // line 12, paid to banks and others
  otherInterest?: number; // line 13
  repairs?: number; // line 14
  supplies?: number; // line 15
  taxes?: number; // line 16
  utilities?: number; // line 17
  depreciation?: number; // line 18 (Form 4562)
  otherExpenses?: number; // line 19
  /** You did not actively participate (for example, you own less than 10%, or only as a limited partner): Form 8582
   * Part V instead of Part IV, without the special allowance. */
  didNotActivelyParticipate?: boolean;
  /** You (or your spouse) qualify as a real estate professional this year (IRC 469(c)(7)). */
  realEstateProfessional?: boolean;
  /** You materially participate in this rental. With realEstateProfessional, or with a short average stay, the
   * rental is not passive. */
  materiallyParticipates?: boolean;
  /** The average customer stay is 7 days or less, so it is not a rental activity (Temp. Reg. 1.469-1T(e)(3)(ii)(A)). */
  averageStaySevenDaysOrLess?: boolean;
  /** You disposed of your entire interest this year to an unrelated person in a fully taxable transaction. */
  disposedOfEntireInterest?: boolean;
  /** Gain (minus for a loss) on that disposition, reported on Form 4797 or Form 8949. Used only to see whether the
   * activity has an overall gain or loss; enter the sale itself where it is reported. */
  dispositionGain?: number;
  /** This rental is not a trade or business (no continuity and regularity): Form 461 lines 10 and 11. */
  notTradeOrBusiness?: boolean;
  /** Form 8582 column (c): this property's unallowed loss from earlier years (last year's Form 8582 Part VIII column (b)). */
  priorYearUnallowedLoss?: number;
  placeOfInterestAndTaxes?: PlaceOfInterestAndTaxes;
  /** 'home:<id>': this is a part of that home used for business, or that home rented at times. The payments for the whole home
   * are entered with the home. */
  homeThisRentalIsPartOf?: string;
  /** Percent of that home that is rented; empty: all of it but the business part. */
  percentOfHomeRented?: number;
  /** Schedule E line 2 box: a married couple who own and run the rental together, each reporting a share. */
  isQualifiedJointVenture?: boolean;
  /** The spouse's percent of the qualified joint venture; empty: 50. */
  spousePercentOfJointVenture?: number;
  /** Pub. 527 Worksheet 5-1 line 4d: operating expenses carried from last year's worksheet. */
  priorYearOperatingExpenseCarryover?: number;
  /** Pub. 527 Worksheet 5-1 line 6c: casualty losses and depreciation carried from last year's worksheet. */
  priorYearDepreciationCarryover?: number;
}

/**
 * One depreciable asset on Form 4562. Its depreciation goes to the business, farm, rental property or Form 2106 named in
 * usedIn, replacing the depreciation typed there.
 */
export interface DepreciableAssetRow {
  id: number;
  description?: string;
  /** 'business:<Schedule C id>', 'farm:<Schedule F id>', 'rental:<rental property id>', 'employee:<Form 2106 id>', or
   * 'home:<id>' for an improvement to a home used for business (Form 8829 line 42). */
  usedIn?: string;
  /** What the asset is, when its class has rules of its own; empty: the recovery period says it all. */
  propertyKindForDepreciation?: '' | 'qualifiedImprovementProperty' | 'buildingSystemOrRoof' | 'fruitOrNutTreeOrVine' | 'passengerCar'
    | 'lightTruckOrVan' | 'heavySportUtilityVehicle' | 'otherListedProperty' | 'computerSoftware' | 'qualifiedProductionProperty'
    | 'methodNotBasedOnYears' | 'otherDepreciation';
  /** The property class under GDS. 25: water utility property; 31.5: a building placed in service before May 13, 1993;
   * 50: railroad grading or tunnel bore. */
  recoveryPeriod?: '3' | '5' | '7' | '10' | '15' | '20' | '25' | '27.5' | '31.5' | '39' | '50';
  /** Empty: the method of the property class. alternativeRequired: ADS because the law asks for it (a farm that elected out
   * of section 263A, an electing real property business, property used abroad), so no special allowance. */
  depreciationMethodChosen?: '' | 'decliningBalance150' | 'straightLine' | 'alternativeElected' | 'alternativeRequired';
  /** ADS recovery period (Pub. 946 Appendix B), when the property class doesn't give it. */
  alternativeRecoveryYears?: number;
  /** On an Indian reservation and placed in service before 2022: shorter GDS periods. */
  isIndianReservationProperty?: boolean;
  datePlacedInService?: string; // YYYY-MM-DD
  /** Date acquired (bought or under a binding contract), for the special allowance; empty: the date placed in service. */
  dateAcquired?: string;
  cost?: number; // the whole cost or other basis, before the business use share
  businessUsePercent?: number; // empty: 100
  /** This year's assets: cost elected as a section 179 expense (Form 4562 line 6). */
  section179Elected?: number;
  /** Election not to claim the special depreciation allowance for this asset's class (IRC 168(k)(7)). */
  electOutOfSpecialAllowance?: boolean;
  /** 2025 only, property acquired after January 19, 2025: election of 40% instead of 100% (IRC 168(k)(10)). */
  electFortyPercentSpecialAllowance?: boolean;
  /** Earlier years' assets: section 179 and special allowance taken in the year placed in service. */
  priorSection179?: number;
  priorSpecialAllowance?: number;
  /** Earlier years' assets other than buildings: the convention that year (mid-quarter if more than 40% of that year's
   * property was placed in service in October-December). Empty: half-year. */
  convention?: 'half_year' | 'mid_quarter';
  /** Listed property: use to produce income that isn't a trade or business. It counts for the depreciation, but not for the
   * more-than-50% test. */
  investmentUsePercent?: number;
  /** Kind left empty and used 50% or less for business: the filer has said that it isn't listed property. */
  isNotListedProperty?: boolean;
  /** Long production period property and certain aircraft: a higher special allowance rate while the rates went down. */
  isLongProductionProperty?: boolean;
  /** Fruit or nut trees and vines: the special allowance was elected for the year planted or grafted (dateAcquired). */
  electSpecialAllowanceWhenPlanted?: boolean;
  /** Qualified production property: the part of the basis designated for the 100% allowance. */
  designatedProductionBasis?: number;
  /** A passenger automobile past its recovery period: what the yearly limits left, figured as if all use was business. */
  unrecoveredBasisAtStart?: number;
  /** When the percentage tables stopped applying in an earlier year (a casualty, a short tax year, a credit recaptured):
   * the business part's adjusted basis on January 1, and the recovery period left then. */
  adjustedBasisAtStart?: number;
  recoveryYearsLeftAtStart?: number;
  /** With adjustedBasisAtStart: the changes in the basis in earlier years that weren't depreciation (casualties, insurance,
   * repairs), minus for a decrease. A sale needs them, to tell depreciation from the rest. 0: there were none. */
  basisChangesBeforeThisYear?: number;
  /** A change in the basis this year other than depreciation, minus for a decrease: repairs after a casualty, for one. A
   * casualty on Form 4684 that names this asset is added by itself. */
  basisChangeThisYear?: number;
  /** methodNotBasedOnYears and otherDepreciation: this year's amount (Form 4562 line 15 or 16). */
  depreciationFiguredElsewhere?: number;
}

/** One cost amortized on Form 4562 Part VI (2026: Form 4562-B). */
export interface AmortizedCostRow {
  id: number;
  description?: string;
  /** As for a depreciable asset; 'timber' for reforestation costs of timber held outside a business (Schedule 1 line 24d). */
  usedIn?: string;
  /** What the cost is: the law that lets it be amortized, its period and when it starts. */
  kindOfAmortizedCost?: '' | 'section197Intangible' | 'startupCosts' | 'reforestationCosts' | 'leaseAcquisitionCosts' | 'pollutionControlFacility'
    | 'domesticResearch' | 'domesticResearchBefore2025' | 'foreignResearch' | 'geologicalCosts' | 'optionalWriteOff' | 'otherIntangible';
  /** The whole cost, before any part deducted at once. */
  costToAmortize?: number;
  /** The first month amortized, or the date the cost was paid when the law starts the period itself. */
  dateAmortizationBegins?: string;
  /** Asked only when the law leaves the period open. */
  monthsOfAmortization?: number;
}

/** One sale of business property on Form 4797 (WP-F8). */
export interface BusinessPropertySale {
  id: number;
  description?: string;
  /** 'business:<id>', 'farm:<id>' or 'rental:<id>', as for a depreciable asset; empty: the linked asset's. */
  usedIn?: string;
  /** The Form 4562 asset sold: gives the cost, the dates and the depreciation when they are not typed here. */
  depreciableAssetId?: string;
  /** Empty: from the linked asset, else depreciable property when depreciation is typed, else land. ordinaryOnly: an
   * item always entered on Part II line 10 (de minimis safe harbor property, a trader's or section 1244 loss). */
  propertyType?: '' | 'section1245' | 'section1250' | 'land' | 'cattleOrHorses' | 'otherLivestock' | 'ordinaryOnly';
  dateAcquired?: string;
  inherited?: boolean;
  dateSold?: string;
  grossSalesPrice?: number;
  costOrOtherBasis?: number;
  expenseOfSale?: number;
  /** Depreciation allowed or allowable, section 179 and special allowance included. */
  depreciation?: number;
  /** Line 26a (28a in 2026): the part of the depreciation of real property over straight line. */
  additionalDepreciation?: number;
  /** Line 27a (29a in 2026): soil, water and land clearing expenses on farmland held less than 10 years. */
  soilAndWaterExpenses?: number;
  /** Line 28a (30a in 2026): intangible drilling, mining and depletion costs. */
  section1254Costs?: number;
  /** Line 29a (31a in 2026): cost-sharing payments excluded under section 126, and when they were received. */
  excludedCostSharingPayments?: number;
  costSharingPaymentsReceived?: string;
  /** Section 121 exclusion on a home used for business. */
  homeSaleExclusion?: number;
}

/** Form 461 (WP-F8): what the rest of the return does not show. The form itself is figured from the return. */
export interface Form461Facts {
  /** Line 8: other trade or business income, gain or loss (minus for a loss) reported on this return. */
  otherBusinessIncomeOrLoss?: number;
  /** Capital gains, less losses, of a trade or business not on Form 4797 (for example from a Schedule K-1). */
  businessCapitalGainNotOnForm4797?: number;
  /** Line 10: income on Schedule 1 lines 3 to 6 that is not from a trade or business. */
  nonbusinessIncomeOnOtherLines?: number;
  /** Line 11: losses on those lines that are not from a trade or business, as a positive number. */
  nonbusinessLossOnOtherLines?: number;
}

/** One net operating loss of an earlier year (WP-F8, Form 172). With any row, the amount typed on Schedule 1 line 8a is not used. */
export interface NetOperatingLossRow {
  id: number;
  /** Whose loss it is on a joint return, for the states that split a couple's income; blank or '': not chosen. */
  owner?: PersonRole | '';
  /** The year the loss comes from. */
  lossYear?: number;
  /** What is left of it at the start of this year, as a positive number. */
  amount?: number;
  /** What is left of the loss figured for the alternative minimum tax; blank uses `amount`. */
  alternativeTaxAmount?: number;
  /** Percent of the loss that comes from investment income and deductions (Form 8960, section 1411 NOL). */
  netInvestmentIncomePercent?: number;
  /** The part that was an excess business loss (Form 461) of a qualified business: it lowers this year's QBI. */
  excessBusinessLossPart?: number;
  /** Only when the spouses were not married to each other in every year of the loss: this year's income of the one who had it. */
  incomeOfSpouseWithLoss?: number;
}

/** Form 172 Part I (WP-F8): what the return does not show about this year's own net operating loss. */
export interface Form172Facts {
  section1202Exclusion?: number;
  businessCapitalGainsNotOnForm4797?: number;
  businessCapitalLosses?: number;
  /** Itemized deductions tied to a business or job, such as state income tax on wages; casualty losses are added by the app. */
  businessPartOfItemizedDeductions?: number;
  otherNonbusinessIncome?: number;
  otherNonbusinessDeductions?: number;
  farmingLossCarriedBackAndUsed?: number;
  waivesFarmingLossCarryback?: boolean;
}

/** One lump-sum distribution taxed on Form 4972 (WP-F8). Box 2a, withholding and the recipient are on its Form 1099-R. */
export interface LumpSumDistributionRow {
  id: number;
  /** The id of the Form 1099-R (IncomeSource). */
  sourceId?: number | string;
  /** alternatePayee: a spouse or former spouse under a qualified domestic relations order. */
  receivedAs?: 'participant' | 'beneficiary' | 'alternatePayee';
  /** Beneficiary or alternate payee: whose plan it was. Rows with the same name go on one form. */
  participantName?: string;
  /** Blank for the recipient's own plan: the birth date on the return. */
  participantBirthDate?: string;
  participantDeathDate?: string;
  /** Line 1: the whole balance from all of the employer's qualified plans of one kind. */
  isWholeBalance?: boolean;
  /** Line 2. */
  wasPartlyRolledOver?: boolean;
  /** Line 4(c). */
  wasInPlanFiveYears?: boolean;
  /** Line 5a or 5b: Form 4972 was used after 1986 for the same participant. */
  usedFormBefore?: boolean;
  /** Part II, and Part III. */
  electsCapitalGain?: boolean;
  electsTenYearOption?: boolean;
  capitalGainBox3?: number;
  /** Box 6, and the election to have it taxed this year. */
  unrealizedAppreciationBox6?: number;
  includesUnrealizedAppreciation?: boolean;
  /** Box 8 (8a from 2026), and with more than one recipient the percentages in boxes 8b and 9a. */
  annuityValueBox8?: number;
  shareOfAnnuityPercent?: number;
  shareOfDistributionPercent?: number;
  /** Line 9: the whole exclusion, for all recipients (participants who died before August 21, 1996). */
  deathBenefitExclusion?: number;
  /** Lines 6 and 18: federal estate tax on the whole lump sum. */
  estateTaxOnLumpSum?: number;
}

/**
 * Why a student loan was canceled. workRequirement: Public Service Loan Forgiveness, teacher or health service programs;
 * educationDepartment: income-driven repayment and any other federal program.
 */
export type StudentLoanCancellationReason = 'deathOrDisability' | 'workRequirement' | 'closedSchoolOrMisled' | 'educationDepartment' | 'stateProgram' | 'privateLender';

/** One canceled debt (Form 1099-C), for Form 982 (WP-F8). With any row, taxable debt goes to its own line. */
export interface CanceledDebtRow {
  id: number;
  creditor?: string;
  owner?: PersonRole;
  /** Form 1099-C box 1. */
  dateCanceled?: string;
  /** Box 2 (the filer's own share of a joint debt). */
  amountCanceled?: number;
  /** The part that is not income to begin with: a gift, an exempt student loan discharge, interest that would have been
   * deductible, or a price reduction by the seller. */
  amountNotIncome?: number;
  /** Blank when it is not a student loan. Some states have rules of their own for it. */
  studentLoanReason?: StudentLoanCancellationReason | '';
  /** Box 6 code A, or granted by the court in a title 11 case. */
  isInBankruptcy?: boolean;
  /** business: also farm and rental debt, with usedIn. */
  kind?: 'personal' | 'mainHome' | 'business';
  /** 'business:<id>', 'farm:<id>' or 'rental:<id>'. */
  usedIn?: string;
  /** Insolvency right before this cancellation, when a worksheet was filled in for it; blank uses the one entered. */
  insolvencyBeforeCancellation?: number;
  loanBalanceBefore?: number;
  /** Main home: the part of the balance used to buy, build or substantially improve it. */
  qualifiedPartOfLoan?: number;
  /** Main home: apply the insolvency rules instead of the main home exclusion. */
  useInsolvencyForMainHome?: boolean;
  wasAgreedInWritingBefore2026?: boolean;
  /** The farm debt tests (use, half of gross receipts of the three years before, lender) are met. */
  isQualifiedFarmDebt?: boolean;
  electsRealPropertyDebtExclusion?: boolean;
  propertyFairMarketValue?: number;
  otherQualifiedDebtOnProperty?: number;
}

/** What Form 982 needs besides the debts (WP-F8). */
export interface Form982Facts {
  /** Insolvency Worksheet of Pub. 4681 by line: 1 to 14 what was owed, 16 to 36 what was owned. */
  insolvencyWorksheetLines?: Record<string, number | undefined>;
  /** Blank: worksheet line 15 less the canceled debts. */
  liabilitiesAfterCancellation?: number;
  /** Blank: worksheet line 16. */
  moneyAfterCancellation?: number;
  /** Line 5. */
  depreciableBasisReductionElected?: number;
  /** Line 3. */
  treatsRealPropertyForSaleAsDepreciable?: boolean;
  stillOwnsMainHome?: boolean;
  mainHomeBasis?: number;
  generalBusinessCreditCarryover?: number;
  minimumTaxCreditCarryover?: number;
  passiveCreditCarryover?: number;
}

/** One property held on the first day of next year, whose basis Form 982 can lower (WP-F8). */
export interface Form982PropertyRow {
  id: number;
  description?: string;
  /** business: also held for investment. heldForSale: inventory, receivables, property for sale to customers. */
  use?: 'business' | 'heldForSale' | 'personalUse';
  adjustedBasis?: number;
  isRealProperty?: boolean;
  isDepreciable?: boolean;
  isFarmLand?: boolean;
  securesCanceledDebt?: boolean;
}

/** One of the three years before this one, for Schedule J (WP-F8). */
export interface ScheduleJBaseYear {
  year: number;
  /** That year's filing status. Missing: this year's. */
  filingStatus?: FilingStatus;
  /** Form 1040 line 15 of that year, or the line of an earlier Schedule J that the form names (it can be negative). */
  taxableIncome?: number;
  /** Form 1040 line 16 of that year (section 1 tax only), or the line of an earlier Schedule J. */
  tax?: number;
  qualifiedDividends?: number;
  /** The smaller of Schedule D lines 15 and 16 when both are gains, or capital gain distributions without Schedule D. */
  netCapitalGain?: number;
  /** Schedule D lines 18 and 19. */
  rate28Gain?: number;
  unrecaptured1250Gain?: number;
  /** Taxable Income Worksheet, when that year's taxable income was zero: line 1, a positive amount. */
  amountBelowZero?: number;
  /** Line 2: Schedule D line 21, the loss carried to the next year, and Schedule D line 16, all as positive amounts. */
  capitalLossDeducted?: number;
  capitalLossCarriedToNextYear?: number;
  scheduleDLine16Loss?: number;
  /** Line 3. */
  netOperatingLoss?: number;
}

/** Schedule J, farm and fishing income averaging (WP-F8). */
export interface ScheduleJFacts {
  /** Line 2a. Entering it turns the form on. */
  electedFarmIncome?: number;
  /** Lines 2b and 2c. */
  electedNetCapitalGain?: number;
  electedUnrecaptured1250Gain?: number;
  baseYears?: ScheduleJBaseYear[];
}

/** One Form 2106, Part I (WP-F8). Its vehicles are in `Adjustments.employeeVehicles`. */
export interface EmployeeBusinessExpenseForm {
  id: number;
  owner?: PersonRole;
  /** The kind of employee who can use the form; empty: the row is not used. */
  category?: 'reservist' | 'performingArtist' | 'feeBasisOfficial' | 'impairmentRelated';
  /** Line 2. */
  parkingTollsAndLocalTransportation?: number;
  /** Line 3: lodging, and the other costs of travel overnight (fares, car rental). */
  lodging?: number;
  otherTravel?: number;
  /** Line 4. */
  otherExpenses?: number;
  /** Line 5, before the 50% limit (80% under the Department of Transportation's hours of service limits). */
  meals?: number;
  isUnderHoursOfServiceLimits?: boolean;
  /** Line 7: reimbursements that are not in Form W-2 box 1 (box 12 code L included). */
  reimbursementOtherThanMeals?: number;
  reimbursementForMeals?: number;
  /** Reimbursement Allocation Worksheet lines 1 to 3: one payment for meals and other expenses together. */
  reimbursementForMealsAndOthers?: number;
  expensesCoveredByThatReimbursement?: number;
  mealsCoveredByThatReimbursement?: number;
  /** Reservist: the federal per diem for lodging, and for meals and incidental expenses, for all the days away. */
  federalLodgingRateForTheTravel?: number;
  federalMealsRateForTheTravel?: number;
  /** Performing artist: employers that each paid $200 or more, and gross income from the performing arts. */
  performingArtsEmployersPaying200OrMore?: number;
  performingArtsIncome?: number;
}

/** One vehicle on Form 2106 Part II (WP-F8). */
export interface EmployeeVehicle {
  id: number;
  /** The Form 2106 row; empty: the first one. */
  formId?: number | string;
  method?: 'standardMileage' | 'actualExpenses';
  /** Line 11. */
  datePlacedInService?: string;
  /** Lines 12, 13 (for 2026, January to June, then July to December) and 16. */
  totalMiles?: number;
  businessMiles?: number;
  businessMilesJulyToDecember?: number;
  commutingMiles?: number;
  /** Line 14: a vehicle changed to business use in the year without mileage records for the time before. */
  monthsAfterChangeToBusinessUse?: number;
  /** Lines 23, 24a, 24b and 25. */
  gasRepairsInsurance?: number;
  rentals?: number;
  leaseInclusionAmount?: number;
  employerProvidedVehicleValue?: number;
  /** Line 28 typed (from Form 4562 or Pub. 463); Section D is then not used. */
  depreciationFiguredElsewhere?: number;
  /** Section D. */
  cost?: number;
  dateAcquired?: string;
  dateSold?: string;
  /** The part of the cost chosen for section 179, before the business percentage. */
  section179CostChosen?: number;
  takesSpecialDepreciationAllowance?: boolean;
  /** Line 32: section 179 deduction and special allowance claimed in earlier years. */
  priorSection179AndSpecialAllowance?: number;
  depreciationMethod?: '200DB' | '150DB' | 'SL';
  /** Placed in service October to December, but no more than 40% of the year's business property was. */
  usesJanuaryToSeptemberPercentage?: boolean;
  /** Over 6,000 pounds, an ambulance, a taxi: no line 36 limit. */
  isNotUnderPassengerAutomobileLimits?: boolean;
  isSportUtilityVehicle?: boolean;
  /** From the seventh year: the basis left because of the limits. */
  unrecoveredBasis?: number;
}

/** A health plan established under a business (WP-F8, Form 7206). */
export interface SelfEmployedHealthPlan {
  id: number;
  /** 'business:1', 'farm:2', 'k1:3', 's_corporation', or empty for self-employment income not linked to a business. */
  businessKey?: string;
  /** Used for an S corporation and for income not linked to a business; otherwise the business has its owner. */
  owner?: PersonRole;
  /** Paid in the year, without long-term care insurance. For a Marketplace plan, the whole premium; blank takes the Forms 1095-A. */
  premiums?: number;
  /** The part of `premiums` for months in which you could join a plan an employer helps pay for. */
  premiumsForMonthsWithEmployerPlan?: number;
  /** Bought through the Marketplace, with a Form 1095-A on this return (Pub. 974 specified premiums). */
  isMarketplacePlan?: boolean;
  /** Months (1-12) with self-employment income, for a Marketplace plan; blank is the whole year. */
  firstMonthSelfEmployed?: number;
  lastMonthSelfEmployed?: number;
  /** Line 11: Medicare wages (W-2 box 5) from the S corporation. */
  sCorporationMedicareWages?: number;
  /** Line 4: earned income of the business besides its net profit. */
  otherEarnedIncome?: number;
  /** Line 9, when the owner's plan contributions are not shared by profit. */
  retirementPlanDeduction?: number;
  /** Line 12: Form 2555 line 45 amount from this business. */
  foreignEarnedIncomeExcluded?: number;
}

/** One person covered by qualified long-term care insurance (Form 7206 line 2). */
export interface LongTermCareInsuredPerson {
  id: number;
  person?: 'taxpayer' | 'spouse' | 'other';
  name?: string;
  /** Blank for you and your spouse: from the date of birth. */
  ageAtYearEnd?: number;
  /** Without months in which the person could join a long-term care plan an employer helps pay for. */
  premiumsPaid?: number;
  /** The plan row whose business this insurance is established under; blank: the first one. */
  planId?: number;
}

/** Form 8815 (WP-F8): U.S. savings bonds cashed in a year you paid higher education expenses. */
export interface SavingsBondFacts {
  /** 'no': not issued after 1989 in your or your spouse's name when the owner was 24 or older. */
  bondsQualify?: 'yes' | 'no';
  studentAndSchool?: string; // line 1
  qualifiedExpenses?: number; // line 2
  nontaxableBenefits?: number; // line 3
  bondProceeds?: number; // line 5
  /** Line 6. Left empty, it is figured from the face values below. */
  bondInterest?: number;
  paperEEFaceValue?: number; // Line 6 Worksheet line 2
  electronicEEAndIFaceValue?: number; // line 4
  interestReportedInEarlierYears?: number; // line 7
}

/** One property lost, damaged or stolen, on Form 4684 (WP-F8). Rows with the same event number are one casualty or theft. */
export interface CasualtyPropertyRow {
  id: number;
  description?: string;
  eventNumber?: number;
  /** business: also rental and royalty property. incomeProducing: held for investment. */
  propertyUse?: 'personal' | 'business' | 'incomeProducing';
  /** 'business:<id>', 'farm:<id>' or 'rental:<id>' for business property. */
  usedIn?: string;
  /** What declared the disaster that caused it. qualified: a major disaster under the special rules ($500, no 10% floor). */
  disaster?: 'none' | 'federal' | 'state' | 'qualified';
  dateAcquired?: string;
  inherited?: boolean;
  dateOfCasualty?: string;
  /** Line 2 or, before depreciation, line 20. */
  costOrOtherBasis?: number;
  /** Line 3 or 21: insurance and other reimbursement, claimed or not. */
  reimbursement?: number;
  /** The part of it you did not claim or had not received by the end of the year: it makes no gain. */
  reimbursementNotReceived?: number;
  fairMarketValueBefore?: number;
  fairMarketValueAfter?: number;
  /** Gain you postpone by buying replacement property, or exclude (main home). */
  gainPostponedOrExcluded?: number;
  /** Section B: line 26 is then the whole adjusted basis. */
  totallyDestroyedOrStolen?: boolean;
  /** Section B: depreciation taken, and for a building the part over straight line. */
  depreciation?: number;
  isDepreciableRealProperty?: boolean;
  additionalDepreciation?: number;
  /** Business property that is on Form 4562: its cost and depreciation are used when they aren't typed here, and its later
   * depreciation is figured on what is left. */
  damagedAssetId?: string;
}

/** Form 4797 amounts that don't come from a sale row (WP-F8). */
export interface Form4797Facts {
  id?: number;
  /** Net section 1231 gain, or loss with a minus, of each of the 5 years before (line 8; line 9 in 2026). */
  netSection1231FiveYearsAgo?: number;
  netSection1231FourYearsAgo?: number;
  netSection1231ThreeYearsAgo?: number;
  netSection1231TwoYearsAgo?: number;
  netSection1231LastYear?: number;
  /** Schedule K-1 (1065) box 10 or (1120-S) box 9. */
  scheduleK1NetSection1231Gain?: number;
  /** Schedule K-1 "unrecaptured section 1250 gain" of a partnership or S corporation. */
  scheduleK1Unrecaptured1250Gain?: number;
  /** Form 6252 line 26 or 37, its unrecaptured section 1250 part, and line 25 or 36. */
  installmentSaleSection1231Gain?: number;
  installmentSaleUnrecaptured1250Gain?: number;
  installmentSaleOrdinaryGain?: number;
  /** Form 8824, to lines 5 and 16 (5 and 17 in 2026). */
  likeKindExchangeSection1231Gain?: number;
  likeKindExchangeOrdinaryGain?: number;
  /** Other line 10 (11 in 2026) amounts. */
  otherOrdinaryGains?: number;
}

/** Schedule F Part II expense lines (WP-F8). Line 10 is actual car and truck expenses; line 14 the depreciation typed. */
export type ScheduleFExpenseKey =
  | 'carTruckActual' | 'chemicals' | 'conservation' | 'customHire' | 'depreciation' | 'employeeBenefits' | 'feed'
  | 'fertilizersLime' | 'freightTrucking' | 'fuel' | 'insurance' | 'mortgageInterest' | 'vehicleLoanInterest' | 'otherInterest'
  | 'laborHired' | 'pensionPlans' | 'rentVehiclesMachinery' | 'rentOther' | 'repairs' | 'seedsPlants' | 'storage'
  | 'supplies' | 'taxes' | 'utilities' | 'veterinary' | 'otherExpenses';

/** One Schedule F, Profit or Loss From Farming, by the cash method (WP-F8). */
export interface ScheduleFFarm {
  id: number;
  /** Line A: principal crop or activity. */
  principalCropOrActivity?: string;
  owner?: PersonRole;
  /** Line E answered No: the owner did not materially participate, so a loss goes through Form 8582. */
  didNotMateriallyParticipate?: boolean;
  /** Losses of this passive farm not allowed in earlier years (Form 8582). */
  priorYearUnallowedPassiveLoss?: number;
  /** Line 36b: some investment is not at risk, and the loss Form 6198 allows (nothing entered: no loss is allowed). */
  someInvestmentNotAtRisk?: boolean;
  lossAllowedOnForm6198?: number;
  /** Lines 1a and 1b: sales and cost of livestock and other items bought for resale. */
  salesOfPurchasedItems?: number;
  costOfPurchasedItemsSold?: number;
  /** Line 2: sales of livestock, produce, grains and other products raised (and crop shares). */
  salesOfRaisedProducts?: number;
  /** Line 3a cooperative distributions (Forms 1099-PATR), and the part not taxable (line 3b is the difference). */
  cooperativeDistributions?: number;
  cooperativeDistributionsNotTaxable?: number;
  /** Line 4a agricultural program payments, and the part not taxable. */
  agriculturalProgramPayments?: number;
  agriculturalProgramPaymentsNotTaxable?: number;
  /** Lines 5a-5c: CCC loans reported as income under the election; loans forfeited; and, when the election was made, any
   * taxable amount on the forfeiture (without the election the whole forfeited amount is taxable). */
  cccLoansReportedAsIncome?: number;
  cccLoansForfeited?: number;
  cccLoanElectionMade?: boolean;
  cccForfeitedTaxableAmount?: number;
  /** Lines 6a-6d: crop insurance and crop disaster payments received this year, the part put off to next year by the
   * election (box 6c), and the amount put off from last year. */
  cropInsuranceReceived?: number;
  cropInsuranceDeferredToNextYear?: number;
  cropInsuranceDeferredFromLastYear?: number;
  customHireIncome?: number; // line 7
  otherFarmIncome?: number; // line 8 (may be a loss on a hedge)
  /** Line 10 by the standard mileage rate: farm miles (for 2026, January to June), with parking and tolls. */
  farmMiles?: number;
  farmMilesJulyToDecember?: number;
  parkingAndTolls?: number;
  expenses?: Partial<Record<ScheduleFExpenseKey, number>>;
  /** Line 12: conservation expenses carried over from earlier years by the 25% limit, and gains on draft, breeding or
   * dairy livestock (Form 4797) that count as gross income from farming for it. */
  conservationExpenseCarryover?: number;
  breedingLivestockGainsForConservationLimit?: number;
  /** The part of feed, seed, fertilizer, supplies and poultry bought for a later year (50% limit), and an exception. */
  prepaidFarmSupplies?: number;
  prepaidFarmSuppliesLimitExceptionApplies?: boolean;
  /** Line 32f: preproductive period expenses capitalized under section 263A (subtracted from the expenses). */
  capitalizedPreproductiveExpenses?: number;
  /** Form 8995-A: W-2 wages the farm paid and UBIA of its qualified property. */
  qbiW2Wages?: number;
  qbiUbia?: number;
}

/** Form 4562 amounts from last year (WP-F8). */
export interface Form4562Facts {
  /** Line 10: section 179 deduction carried over from last year (last year's line 13). */
  section179Carryover?: number;
  /** A tax year of less than 12 months: its first and last day. Empty: the calendar year. */
  shortTaxYearFirstDay?: string;
  shortTaxYearLastDay?: string;
}

/** One Form 1098, Mortgage Interest Statement (WP-F4). */
export interface Form1098 {
  id: number;
  lender: string;
  mortgageInterest: number; // box 1
  outstandingPrincipal?: number; // box 2 (for the debt limit, WP-F6)
  originationDate?: string; // box 3 (for the $750,000 / $1,000,000 limit, WP-F6)
  refundOfOverpaidInterest?: number; // box 4: a recovery of a prior-year deduction (Pub. 525)
  mortgageInsurancePremiums?: number; // box 5
  points?: number; // box 6: points on the purchase of the main home
  realEstateTaxes?: number; // box 10 (other information): real estate taxes paid from escrow
  acquisitionDate?: string; // box 11
  /** Pub. 936 average balance for the year; box 2 (the principal at the start of the year) is used when empty. WP-F6. */
  averageBalance?: number;
  /** Pub. 936 Table 1 category; 'auto' or empty takes it from box 3. WP-F6. */
  debtCategory?: 'auto' | 'grandfathered' | 'before_dec_16_2017' | 'after_dec_15_2017' | 'not_home_acquisition';
  /** A home loan with no Form 1098 (Schedule A line 8b): enter the interest paid as box 1. WP-F6. */
  notOnForm1098?: boolean;
  /** 'home:<id>' or 'rental:<id>' when the loan is on a home used for business or a rental property; empty: only personal use. */
  propertySecuringLoan?: string;
}

/** Gifts to charity by Pub. 526 Worksheet 2 category (WP-F6). */
export interface CharityAmounts {
  cash60: number; // line 10: cash to 50% limit organizations (60% of AGI)
  noncash50: number; // line 9: noncash gifts to 50% limit organizations other than capital gain property at FMV (50%)
  capitalGain30: number; // line 8: capital gain property to 50% limit organizations deducted at FMV (30%)
  other30: number; // lines 5 and 7: other gifts to organizations that aren't 50% limit organizations, and "for the use of" (30%)
  capitalGain20: number; // lines 4 and 6: capital gain property to other organizations, and "for the use of" (20%)
}

export interface ItemizedDeductionsInput {
  medicalExpenses: number;
  realEstateTax: number;
  mortgageInterest: number;
  charity: number;
  gamblingLosses?: number; // The whole losses: Schedule A line 16 (2026: 90% of them, line 17a) up to the winnings on Schedule 1 line 8b
  investmentInterest?: number; // Form 4952 / Schedule A Line 9 (capped at Net Investment Income)
  casualtyLoss?: number; // Form 4684 / Schedule A Line 15 (federally declared disaster)
  /** Form 4684 line 15, net qualified disaster loss: added to the standard deduction (Exception 5, line 12e) or, when
   * itemizing, to Schedule A line 16 (WP-F7; Form 4684 itself is WP-F8). */
  netQualifiedDisasterLoss?: number;
  /** Forms 1098 (WP-F4): boxes 1 and 6 add to line 8a, box 10 escrow taxes to line 5b, box 4 is a recovery. */
  form1098s?: Form1098[];
  /** Line 5a: state and local income taxes paid in the year besides W-2 boxes 17 and 19 (estimated payments, a balance
   * paid for an earlier year, withholding on Forms 1099 and W-2G, mandatory state disability fund contributions). WP-F6. */
  stateLocalIncomeTaxPaid?: number;
  /** Line 5a box: deduct general sales taxes instead of income taxes. WP-F6. */
  salesTaxElection?: boolean;
  /** Line 5a when the box is checked: actual sales taxes, or the State and Local General Sales Tax Deduction Worksheet
   * / IRS Sales Tax Deduction Calculator amount with the specified items. WP-F6. */
  generalSalesTax?: number;
  /** Line 5c: personal property taxes based on value alone and imposed yearly. WP-F6. */
  personalPropertyTax?: number;
  /** Pub. 526 Worksheet 2 categories; `charity` above is line 10, cash to 50% limit organizations. WP-F6. */
  charityNoncash50?: number;
  charityCapitalGain50?: number;
  charityOther30?: number;
  charityCapitalGain20?: number;
  /** Unused contributions carried over from the 5 earlier years, by the category they had in the year of the gift. */
  charityCarryover?: Partial<CharityAmounts>;
}

/**
 * Figures from last year's return that decide how much of a refund or other recovery of an itemized deduction is
 * income this year (Schedule 1 line 1 and line 8z; Pub. 525 Worksheet 2). WP-F4.
 */
export interface PriorYearDeductions {
  itemized: boolean; // itemized deductions on last year's Schedule A
  deductedSalesTax?: boolean; // chose general sales taxes instead of income taxes (line 5a)
  /** Line 5a income taxes (or the excess of them over the sales taxes you could have deducted). */
  incomeTaxesDeducted: number;
  saltPaid: number; // line 5d
  saltDeducted: number; // line 5e (after the cap)
  totalItemized: number; // line 17
  filingStatus: FilingStatus;
  /** Last year's line 12d boxes (age 65 or older, blind). */
  age65OrBlindBoxes?: number;
  /** Married filing separately last year and the spouse itemized (standard deduction zero). */
  spouseItemizedSeparately?: boolean;
  /** Use instead of the table when last year's standard deduction was different (for example a dependent's). */
  standardDeductionOverride?: number;
  taxableIncome: number; // last year's line 15; negative if it would have been a loss
  /** General sales taxes that could have been deducted instead of the income taxes. */
  salesTaxCouldHaveDeducted?: number;
  /** Refunds this year of that year's real estate and personal property taxes (Pub. 525 Worksheet 2 line 1b). */
  propertyTaxRefundsReceived?: number;
  /** Itemized deductions of that year already refunded in an earlier year (Worksheet 2 line 5). */
  itemizedDeductionsRefundedBefore?: number;
  /** State income tax paid for that year, and the part of it paid after the year ended (Pub. 525 Example 28). */
  stateIncomeTaxPaidForThatYear?: number;
  stateIncomeTaxPaidAfterThatYear?: number;
  /** For refiguring that year's tax: Form 1040 line 3a, the smaller of Schedule D lines 15 and 16, and lines 18 and 19. */
  qualifiedDividendsThatYear?: number;
  netCapitalGainThatYear?: number;
  gainAt28PercentThatYear?: number;
  unrecaptured1250GainThatYear?: number;
  /** Form 6251 lines 11 and 4. */
  alternativeMinimumTaxThatYear?: number;
  minimumTaxableIncomeThatYear?: number;
  /** Nonrefundable credits that couldn't be used, were not refunded and were not carried to another year. */
  unusedCreditsThatYear?: number;
  /** Years before 2018 only: the part of the recovery that, added back, leaves that year's tax the same. */
  recoveryThatSavedNoTaxFiguredByFiler?: number;
}

/** A return of a year before last year whose deductions were refunded this year, or one spouse's own return for last year. */
export interface EarlierYearDeductionRecovery extends PriorYearDeductions {
  id: number;
  refundedTaxYear: number;
  /** Set when each spouse filed a separate return that year: whose return this row is. */
  separateReturnFiledBy?: PersonRole;
  otherRecoveriesReceived?: number;
}

/** Schedule C Part II expense lines (2025 numbering; 2026 adds vehicle loan interest as line 16b). */
export type ScheduleCExpenseKey =
  | 'advertising' | 'carTruckActual' | 'commissions' | 'contractLabor' | 'depletion' | 'depreciation'
  | 'employeeBenefits' | 'insurance' | 'mortgageInterest' | 'vehicleLoanInterest' | 'otherInterest' | 'legal'
  | 'office' | 'pensionPlans' | 'rentVehicles' | 'rentOther' | 'repairs' | 'supplies' | 'taxesLicenses' | 'travel'
  | 'meals' | 'utilities' | 'wages' | 'energyEfficientBuildings' | 'otherExpenses';

/** One Schedule C business (WP-F4). */
/** The facts of Form 8829 for one business, entered on the Schedule C business row (WP-F8). */
export interface Form8829Facts {
  areaUsedForBusiness?: number; // line 1
  totalAreaOfHome?: number; // line 2
  /** Column (a) of line 10, which the instructions rule out: read with the interest of the whole home. */
  mortgageInterestDirect?: number;
  mortgageInterestIndirect?: number;
  realEstateTaxesDirect?: number;
  realEstateTaxesIndirect?: number;
  /** Line 16 when itemizing: mortgage interest over the Schedule A limits, on loans for the home (indirect). */
  excessMortgageInterestIndirect?: number;
  insuranceDirect?: number;
  insuranceIndirect?: number;
  rentDirect?: number;
  rentIndirect?: number;
  repairsDirect?: number;
  repairsIndirect?: number;
  utilitiesDirect?: number;
  utilitiesIndirect?: number;
  otherExpensesDirect?: number;
  otherExpensesIndirect?: number;
  operatingExpenseCarryover?: number; // line 25 (last year's line 43)
  depreciationCarryover?: number; // line 31 (last year's line 44)
  homeBasis?: number; // line 37: smaller of adjusted basis or value when first used for business, with land
  landValue?: number; // line 38
  dateFirstUsedForBusiness?: string; // YYYY-MM-DD, for line 41
}

/**
 * Where the interest and taxes entered with a home or a rental property are, so that one payment is never deducted twice.
 * onlyHere: the personal part goes to Schedule A. wholeAmountOnScheduleA: the business or rental part comes off Schedule A.
 * personalPartOnScheduleA: Schedule A already has only the personal part.
 */
export type PlaceOfInterestAndTaxes = 'onlyHere' | 'wholeAmountOnScheduleA' | 'personalPartOnScheduleA';

/**
 * One home in which one or more Schedule C businesses are carried on (Form 8829, or the simplified method). Expenses paid
 * for the whole home are entered once, however many businesses share it. Records are keyed by the business's id.
 */
export interface HomeUsedForBusinessRow extends Omit<Form8829Facts, 'areaUsedForBusiness' | 'mortgageInterestDirect'> {
  id: number;
  description?: string;
  /** Empty: actual expenses. */
  homeExpenseMethod?: 'actualExpenses' | 'simplifiedMethod';
  /** Square feet used only for the business. */
  areaUsedOnlyForBusiness?: Record<string, number>;
  /** 'sharedWithFamily': a daycare some of whose rooms the family uses too (Form 8829 lines 4 to 6). */
  daycareRoomsUse?: '' | 'sharedWithFamily';
  areaSharedWithFamily?: Record<string, number>;
  daycareHoursInYear?: number;
  /** Rooms of both kinds: the direct expenses are all for the rooms used only for the business. */
  areDirectExpensesForUnsharedRooms?: boolean;
  /** 'partOfYear': the dates below say which part. */
  partOfYearInBusinessUse?: '' | 'partOfYear';
  firstDayOfBusinessUse?: string;
  lastDayOfBusinessUse?: string;
  /** Used for business in part of the year only: the interest and taxes typed with the home are for the whole year (empty),
   * and then divided by days, or only for the time of business use. */
  periodOfInterestAndTaxesEntered?: '' | 'onlyBusinessUse';
  firstDayHomeOwned?: string;
  lastDayHomeOwned?: string;
  /** Simplified method: another area from this day on. */
  dateAreaChanged?: string;
  areaAfterTheChange?: Record<string, number>;
  /** Percent of the business's gross income earned in this home; empty: all of it, or its share of the days. */
  percentOfIncomeFromHome?: Record<string, number>;
  /** Percent of the business's other expenses that belong to the time in this home; empty as above. */
  percentOfExpensesDuringUse?: Record<string, number>;
  /** Form 8949 gains from the business use of the home, and losses of the business that aren't from the home. */
  capitalGainsOfHomeBusiness?: number;
  capitalLossesOfHomeBusiness?: number;
  placeOfInterestAndTaxes?: PlaceOfInterestAndTaxes;
  /** The spouse's own carryovers, when both spouses have a business in this home. */
  operatingExpenseCarryoverOfSpouse?: number;
  depreciationCarryoverOfSpouse?: number;
  /** Bought or begun under a contract from before May 13, 1993, and first used in 1993 after May 12. */
  hadContractBeforeMay13Of1993?: boolean;
  /** Line 41 for a home first used before 1987 (Pub. 534). */
  percentWhenFirstUsedBefore1987?: number;
}

export interface ScheduleCBusiness {
  id: number;
  name: string;
  owner?: PersonRole;
  /** Form 8995-A: W-2 wages the business paid, UBIA of its qualified property, whether it is a specified service trade
   * or business, and whether the owner did not materially participate (2026 minimum deduction). WP-F6. */
  qbiW2Wages?: number;
  qbiUbia?: number;
  sstb?: boolean;
  notMaterialParticipation?: boolean;
  /** Line 1 box: statutory employee. The owner's statutory employee W-2 wages are this business's line 1 income. */
  statutoryEmployee?: boolean;
  /** Line 1 receipts not on a 1099-NEC or 1099-K linked to this business. */
  otherReceipts?: number;
  returnsAllowances?: number; // line 2
  // Part III cost of goods sold, lines 35-41.
  beginningInventory?: number;
  purchases?: number;
  costOfLabor?: number;
  materialsSupplies?: number;
  otherCosts?: number;
  endingInventory?: number;
  otherIncome?: number; // line 6
  /** Part II expenses by line (amounts as deductible; meals at the deductible percentage). */
  expenses?: Partial<Record<ScheduleCExpenseKey, number>>;
  /** Line 9 by the standard mileage rate: business miles (for 2026, January to June). */
  businessMiles?: number;
  businessMilesJulDec?: number; // 2026 only: July to December, at the second-half rate
  /** The three fields below are from returns saved before homes had a list of their own (HomeUsedForBusinessRow);
   * homesUsedForBusinessOf reads the first and the last as homes. */
  homeOfficeSquareFeet?: number;
  /** Line 30 typed; used only while no home names this business. */
  homeOfficeForm8829?: number;
  homeOfficeFacts?: Form8829Facts;
  /** Line 32b: some investment is not at risk (Form 6198). */
  notAtRisk?: boolean;
  /** The net profit is not subject to self-employment tax, and why (Schedule SE instructions; WP-F7). */
  selfEmploymentTaxExemption?: SelfEmploymentTaxExemption;
}

/**
 * Schedule 1 lines 8a-8z entered as one amount each (WP-F7). Line 8b adds the Forms W-2G and the winnings typed here, which
 * are on none of them; 8d comes from the Form 2555 exclusion and 8s from the Medicaid waiver facts on each person; the generic 1099-MISC panel still goes to line 8z.
 */
export type ScheduleOneOtherIncomeLine =
  | '8a' | '8b' | '8c' | '8e' | '8f' | '8g' | '8h' | '8i' | '8j' | '8k' | '8l' | '8m' | '8n' | '8o' | '8p' | '8q' | '8r'
  | '8t' | '8u' | '8v' | '8z';

/** One amount on a Schedule 1 line 8 (WP-F7). Every amount is entered as a positive number; 8a is subtracted. */
export interface ScheduleOneOtherIncomeItem {
  id: number;
  line: ScheduleOneOtherIncomeLine;
  amount: number;
  /** Line 8z: the type of income ("List type and amount"); any line: a note for the filer. */
  description?: string;
  owner?: PersonRole; // whose income on a joint return (default taxpayer)
  /**
   * Lines 8t and 8u: the amount is also in box 1 of a Form W-2 entered on this return. It is taken off line 1a ("do not
   * include this amount on Form 1040, line 1a"; "Do not report these wages on line 1a").
   */
  reportedInW2Box1?: boolean;
  /**
   * Line 8r: the person was a degree candidate, and the part of the grant used for tuition and course-related expenses
   * ("if you were a degree candidate, include on line 8r only the amounts you used for expenses other than tuition and
   * course-related expenses"). `amount` is then the whole grant not reported on a W-2.
   */
  degreeCandidate?: boolean;
  usedForTuitionAndCourseExpenses?: number;
}

/** Schedule 1 lines 24b and 24d-24k entered as one amount each (WP-F7). Line 24a is Adjustments.juryDutyPay, 24c is figured. */
export type ScheduleOneOtherAdjustmentLine = '24b' | '24d' | '24e' | '24f' | '24g' | '24h' | '24i' | '24j' | '24k';

/** One amount on a Schedule 1 line 24 (WP-F7). */
export interface ScheduleOneOtherAdjustmentItem {
  id: number;
  line: ScheduleOneOtherAdjustmentLine;
  amount: number;
  /**
   * Line 24h: the gross income from the discrimination action included in income this year; line 24i: the part of the
   * IRS whistleblower award included in gross income. The deduction is limited to it ("only to the extent of gross
   * income from such actions"; "up to the amount of the award includible in your gross income").
   */
  relatedIncomeIncluded?: number;
  description?: string;
  /** Whose adjustment on a joint return; a spouse's counts only there. Without it, states that split income ask. */
  owner?: PersonRole;
}

/**
 * Form 1040 line 1b (household employee wages not on a W-2) or line 1h (other earned income) (WP-F7). For line 1h the
 * kind says which of the instructions' items it is.
 */
export interface WageLineItem {
  id: number;
  line: '1b' | '1h';
  /** Line 1h only: strike or lockout benefits, excess elective deferrals, a disability pension before minimum
   * retirement age, or a corrective distribution of excess deferrals or contributions. */
  otherEarnedIncomeKind?: 'strike_benefits' | 'excess_elective_deferrals' | 'disability_pension' | 'corrective_distribution';
  amount: number;
  owner?: PersonRole; // default taxpayer; spouse items count on a joint return only
  description?: string;
}

/**
 * One person's Medicaid waiver payments for care of someone living in their home (Form 1040 line 1d, Schedule 1 line
 * 8s, EIC Step 5 line 2, Schedule 8812 Earned Income Worksheet line 4) (WP-F7).
 */
export interface MedicaidWaiverPayments {
  /** Nontaxable payments included in W-2 box 1 (they stay on line 1a and are subtracted on line 8s). */
  nontaxableInW2Box1?: number;
  /** Payments reported on Form 1099-MISC or 1099-NEC with no separate business: all go on line 1d. The taxable part. */
  form1099Taxable?: number;
  /** The nontaxable part of the 1099-MISC / 1099-NEC payments (line 1d and line 8s). */
  form1099Nontaxable?: number;
  /** Taxable payments not reported on any Form W-2 or 1099 (line 1d). */
  taxableNotReported?: number;
  /** Nontaxable payments not in box 1 of a W-2 and not on a 1099 (for example W-2 box 12 code II with box 1 blank):
   * on lines 1d and 8s only when the person chooses to include nontaxable payments in earned income. */
  nontaxableNotInBox1?: number;
  /** The choice to include nontaxable payments in earned income for the EIC and the additional child tax credit. */
  includeNontaxableInEarnedIncome?: boolean;
}

/** Schedule 1 lines 2a/2b and 19a-19c: alimony under one divorce or separation agreement (WP-F7). */
export interface AlimonyAgreement {
  id: number;
  amount: number;
  /** Date of the original divorce or separation agreement (YYYY-MM-DD; the form asks for month and year). */
  agreementDate?: string;
  /** The agreement was changed after 2018 to say expressly that alimony isn't income to the recipient. */
  modifiedToExcludeFromIncome?: boolean;
  /** Line 19b: the recipient's SSN or ITIN (alimony paid). */
  recipientSsn?: string;
  /** Who received or paid it on a joint return; a spouse's counts only there. Without it, states that split income ask. */
  owner?: PersonRole;
}

export interface OtherIncome {
  interest: number;
  /** Schedule 1 lines 8a-8z entered as amounts (WP-F7). */
  otherIncomeItems?: ScheduleOneOtherIncomeItem[];
  /** Form 1040 lines 1b and 1h (WP-F7). */
  wageLineItems?: WageLineItem[];
  /** Schedule 1 lines 2a and 2b, one row per agreement (WP-F7). When present, alimonyReceived is ignored. */
  alimonyReceivedAgreements?: AlimonyAgreement[];
  /** Form 8995 line 3 / 8995-A Schedule C line 2: qualified business net loss carried from last year (a positive
   * amount), and Form 8995 line 7: the qualified REIT dividend / PTP loss carryforward. WP-F6. */
  qbiLossCarryforward?: number;
  reitPtpLossCarryforward?: number;
  sources?: IncomeSource[];
  /** Form 1099-B / 1099-DA sales, one per row of Form 8949 (WP-F4). */
  capitalSales?: CapitalAssetSale[];
  /** Schedule D lines 4, 5, 11 and 12: gains from Forms 2439, 6252, 6781 and 8824 and Schedules K-1 (WP-F8). */
  capitalGainsFromOtherForms?: CapitalGainFromAnotherForm[];
  /** Unrecaptured Section 1250 Gain Worksheet line 10: gain on selling a partnership interest that comes from its real estate. */
  partnershipInterestUnrecaptured1250Gain?: number;
  /** Schedule C businesses (WP-F4). 1099-NEC and 1099-K forms link to one by businessId. */
  scheduleCBusinesses?: ScheduleCBusiness[];
  /** Homes used for the Schedule C businesses. */
  homesUsedForBusiness?: HomeUsedForBusinessRow[];
  /** Last year's Schedule A figures, for refunds and other recoveries this year (Pub. 525). */
  priorYearDeductions?: PriorYearDeductions;
  /** Other recoveries this year of last year's itemized deductions (medical reimbursements and the like), each no more than what was deducted. */
  otherItemizedRecoveries?: number;
  /** The same for deductions taken in the years before last year, one row a year. */
  earlierYearDeductionRecoveries?: EarlierYearDeductionRecovery[];
  /** Lump-sum social security payments for earlier years (Pub. 915 lump-sum election). */
  socialSecurityLumpSums?: SocialSecurityLumpSumYear[];
  capitalGains?: CapitalGainsInput;
  scheduleCExpenses?: number;
  scheduleERental?: ScheduleERentalInput;
  /** Schedule E Part I, one row per rental property (WP-F8). When any row exists, the typed scheduleERental amounts are
   * ignored. */
  rentalProperties?: RentalPropertyRow[];
  /** Form 4562, one row per depreciable asset of a Schedule C business or a rental property (WP-F8). */
  depreciableAssets?: DepreciableAssetRow[];
  /** Schedule F, one row for each farm (WP-F8). When any holds something, the typed 'Schedule F' amounts are not used. */
  scheduleFFarms?: ScheduleFFarm[];
  /** Form 4797 (WP-F8): sales of business property, and the amounts that come from elsewhere (one row). */
  form4797Sales?: BusinessPropertySale[];
  form4797Facts?: Form4797Facts;
  /** Form 4684 (WP-F8): when any row is personal-use property, the typed casualty loss and disaster loss are not used. */
  casualtyProperties?: CasualtyPropertyRow[];
  savingsBondFacts?: SavingsBondFacts;
  form461Facts?: Form461Facts;
  scheduleJFacts?: ScheduleJFacts;
  netOperatingLosses?: NetOperatingLossRow[];
  canceledDebts?: CanceledDebtRow[];
  lumpSumDistributions?: LumpSumDistributionRow[];
  form982Facts?: Form982Facts;
  form982Properties?: Form982PropertyRow[];
  form172Facts?: Form172Facts;
  form4562Facts?: Form4562Facts;
  /** Costs amortized on Form 4562 Part VI (2026: Form 4562-B). */
  amortizedCosts?: AmortizedCostRow[];
  alimonyReceived?: number; // Schedule 1 Line 2a (Pre-2019 divorce)
  foreignEarnedIncomeExclusion?: number; // Form 2555 exclusion (up to $126,500/$130,000)
  /** Income from sources within Puerto Rico excluded from income (IRC 933): Schedule 1-A line 2a, Schedule A SALT
   * worksheet line 3a (WP-F7). */
  puertoRicoExcludedIncome?: number;
  /** Form 4563 line 15, the American Samoa possession exclusion (IRC 931): Schedule 1-A line 2d, Schedule A SALT
   * worksheet line 3d (WP-F7). */
  americanSamoaExclusionForm4563?: number;
  unreportedTips?: number; // Form 4137 unreported tip income
  /** The spouse's unreported tips on a joint return (the spouse's own Form 4137). */
  unreportedTipsSpouse?: number;
  /** Form 8919 lines 1-5: wages from firms that treated the worker as an independent contractor (Form 1040 line 1g). */
  uncollectedTaxWageFirms?: UncollectedTaxWageFirm[];
  /** Form 4137 line 1, one row per employer (WP-F7). When a person has rows, they replace that person's typed amount. */
  tipEmployers?: TipEmployerRow[];
  /**
   * Form 4137 "Allocated tips": the W-2 box 8 allocated tips are included in line 1c "unless you have adequate records to
   * show that your unreported tips are less than the amount in box 8". Checked: the unreported tips entered are used as
   * they are; otherwise each person's line 1c is at least that person's box 8 total.
   */
  allocatedTipsRecordsShowLess?: boolean;
}

/** One person's IRA contributions for the year (Schedule 1 line 20, Pub. 590-A). */
export interface IraContribution {
  id: number;
  owner?: PersonRole; // default taxpayer; spouse rows count on a joint return only
  /** Traditional IRA contributions made for the year, including those made by the return's due date. */
  traditional?: number;
  /** Roth IRA contributions for the year (they lower the other spouse's spousal IRA limit). */
  roth?: number;
}

/**
 * One account holder's Form 8889 Part I facts (WP-F5). Months are those in which the person was an eligible individual
 * on the first day (covered by an HDHP, no other disqualifying coverage, not enrolled in Medicare).
 */
export interface HsaAccount {
  id: number;
  owner?: PersonRole; // default taxpayer; spouse rows count on a joint return only
  /** Line 1: HDHP coverage for the whole year, or 'changed' to give the months below. Missing: family (older returns). */
  coverage?: 'self' | 'family' | 'changed';
  /** With 'changed': months eligible with self-only and with family coverage, and the coverage on December 1. */
  selfOnlyMonths?: number;
  familyMonths?: number;
  decemberCoverage?: 'self' | 'family' | 'none';
  /** Line 2: contributions you (or others for you, not your employer) made for the year. */
  contributions?: number;
  /** Line 4: Archer MSA contributions (Form 8853 lines 1 and 2). */
  archerMsaContributions?: number;
  /** Line 6: the part of the family limit allocated to this account holder, when spouses have separate HSAs. */
  familyLimitShare?: number;
  /** Employer Contribution Worksheet line 2 (last year's contributions in this year's code W) and line 4. */
  employerContributionsPriorYear?: number;
  employerContributionsNextYear?: number;
  /** Line 10: qualified HSA funding distribution from an IRA. */
  fundingDistribution?: number;
  /**
   * Part III line 18 (WP-F8): you counted on the last-month rule for last year and stopped being an eligible individual
   * during the testing period this year, other than because of death or disability.
   */
  lastMonthRuleTestingPeriodFailed?: boolean;
  /** Part III line 18: contributions made for last year under the last-month rule. */
  lastMonthRulePriorYearContributions?: number;
  /** Part III line 18: months of last year you were actually eligible with self-only and with family coverage. */
  lastMonthRulePriorYearSelfOnlyMonths?: number;
  lastMonthRulePriorYearFamilyMonths?: number;
  /** Part III line 19: a qualified HSA funding distribution whose testing period you failed this year (not by death or disability). */
  fundingDistributionTestingPeriodFailed?: number;
}

/** One Form 1099-SA from an HSA (Form 8889 Part II, WP-F8). Archer MSA rows are MsaDistributionRow. */
/**
 * The Form 8606 amounts that come from the person's own records rather than from this year's forms (WP-F8). Line 1 is
 * the IRA deduction worksheet's nondeductible amount, lines 7, 8 and 19 come from the Forms 1099-R, and this year's
 * Roth IRA contributions (IRA rows) and conversions (line 16) are added to lines 22 and 24.
 */
export interface Form8606Facts {
  id: number;
  owner?: PersonRole;
  /** Line 2: total basis in traditional IRAs from the last Form 8606 (line 14), adjusted as the Total Basis Chart says. */
  traditionalBasisBeforeThisYear?: number;
  /** Line 4: the part of line 1 contributed from January 1 through April 15 of next year. */
  nondeductibleContributionsMadeNextYear?: number;
  /** Line 6: value of all traditional IRAs on December 31, plus outstanding rollovers. */
  traditionalIraValueAtYearEnd?: number;
  /** Line 22 before this year's Roth IRA contributions: regular Roth IRA contributions of earlier years less earlier distributions of them. */
  rothContributionBasisBeforeThisYear?: number;
  /** Line 24 before this year's conversions: earlier conversions and qualified-plan rollovers to Roth IRAs, less earlier distributions of them. */
  rothConversionBasisBeforeThisYear?: number;
  /** Line 20: qualified first-time homebuyer expenses (only with a Roth IRA contribution made at least five years before). */
  firstTimeHomebuyerExpenses?: number;
  /** Earlier qualified first-time homebuyer distributions (they lower the $10,000 limit on line 20). */
  priorFirstTimeHomebuyerDistributions?: number;
}

/**
 * Form 1116 (WP-F8): foreign source income already on the return that no 1099-INT, 1099-DIV or K-1 shows (foreign
 * wages, business income, rents, interest, dividends or capital gains), with the foreign tax paid on it in U.S.
 * dollars. These rows only say where income comes from; they add nothing to income.
 */
export interface Form1116IncomeRow {
  id: number;
  /** Form 1116 category: general (wages, business income) by default, or passive (interest, dividends, rents, gains). */
  category?: 'passive' | 'general';
  country?: string;
  description?: string;
  /** Gross foreign income other than qualified dividends and capital gains. */
  grossIncome?: number;
  qualifiedDividends?: number;
  /** Net long-term capital gain (with capital gain distributions) and net short-term gain; a loss is negative. */
  longTermCapitalGain?: number;
  shortTermCapitalGain?: number;
  /** Line 2: expenses definitely related to this income. */
  definitelyRelatedExpenses?: number;
  /** Foreign taxes paid or accrued on this income, in U.S. dollars. */
  foreignTaxPaid?: number;
  /** Foreign earned income excluded on Form 2555 (counts on lines 3d and 3e only). */
  excludedOnForm2555?: number;
}

/** An unused foreign tax carried to this year from an earlier year (Schedule B (Form 1116) line 3, column (xiv)). */
export interface ForeignTaxCarryoverRow {
  id: number;
  category?: 'passive' | 'general';
  /** The year the unused foreign tax arose (carryovers last ten years). */
  originYear?: number;
  amount?: number;
  /** An AMT foreign tax credit carryover (Form 6251 line 8), not a regular one. */
  isAlternativeMinimumTax?: boolean;
}

/**
 * Form 5695 facts (WP-F8): this year's costs and the Part I carryforward from last year. The yes/no questions of the
 * form are kept as flags that are true only for the answer that takes the credit away, so a cost entered alone counts.
 */
export interface Form5695Facts {
  solarElectricCosts?: number; // line 1
  solarWaterHeatingCosts?: number; // line 2
  smallWindCosts?: number; // line 3
  geothermalHeatPumpCosts?: number; // line 4
  batteryStorageCosts?: number; // line 5b
  batteryStorageIsUnderThreeKilowattHours?: boolean; // line 5a "No"
  fuelCellCosts?: number; // line 8
  fuelCellIsNotOnMainHomeInUnitedStates?: boolean; // line 7a "No"
  fuelCellKilowattCapacity?: number; // line 10
  /** Part I line 12 (2026: line 1): last year's Form 5695 line 16. */
  residentialCleanEnergyCarryforwardFromLastYear?: number;
  improvementsAreNotOnMainHomeInUnitedStates?: boolean; // line 17a "No"
  isNotOriginalUserOfImprovements?: boolean; // line 17b "No"
  componentsAreNotExpectedToLastFiveYears?: boolean; // line 17c "No"
  insulationAndAirSealingCosts?: number; // line 18a
  mostExpensiveExteriorDoorCost?: number; // line 19a
  otherExteriorDoorsCost?: number; // 2025 lines 19d + 19e (2024 line 19c)
  windowsAndSkylightsCost?: number; // 2025 line 20c (2024 line 20a)
  energyPropertyIsNotOnUnitedStatesResidence?: boolean; // line 21a "No"
  energyPropertyWasNotOriginallyPlacedInServiceByYou?: boolean; // line 21b "No"
  centralAirConditionerCosts?: number; // 2025 line 22c
  gasPropaneOilWaterHeaterCosts?: number; // 2025 line 23c
  gasPropaneOilFurnaceOrBoilerCosts?: number; // 2025 line 24c
  enablingPropertyCosts?: number; // 2025 line 25c (2024 line 25a)
  enablingPropertyIsNotInstalledWithEnabledPropertyThisYear?: boolean; // 2025 line 25a "No"
  homeEnergyAuditCosts?: number; // line 26b
  homeEnergyAuditDoesNotMeetRequirements?: boolean; // line 26a "No"
  heatPumpCosts?: number; // 2025 lines 29a-29b
  heatPumpWaterHeaterCosts?: number; // 2025 lines 29c-29d
  biomassStoveOrBoilerCosts?: number; // 2025 lines 29e-29f
  /** 2025: a QMID is missing for some door, window or energy property item, so none of those get the credit. */
  isMissingQualifiedManufacturerIds?: boolean;
}

/** One clean vehicle placed in service this year: Schedule A (Form 8936) (WP-F8). */
export interface CleanVehicle {
  id: number;
  kind: 'new' | 'previously_owned' | 'commercial';
  /** Year, make and model (line 1). */
  description?: string;
  vehicleIdentificationNumber?: string; // line 2
  /** Date of the written binding contract and payment (YYYY-MM-DD); missing means the date placed in service. */
  acquisitionDate?: string;
  placedInServiceDate?: string; // line 3, the date possession was taken
  /** Line 4a: the credit transferred to the dealer at the time of sale, from the seller's report. */
  creditTransferredToDealer?: number;
  wasResoldWithinThirtyDays?: boolean; // lines 8a, 13a
  isNotAcquiredForOwnUse?: boolean; // lines 8e, 13f, 18c "No"
  tentativeCreditFromSellerReport?: number; // line 9
  manufacturerSuggestedRetailPrice?: number;
  isVanSportUtilityOrPickup?: boolean;
  businessUsePercent?: number; // line 10
  salesPrice?: number; // line 14
  claimedPreviouslyOwnedCreditInLastThreeYears?: boolean; // line 13d
  costOrBasis?: number; // line 19
  section179Deduction?: number; // line 20
  incrementalCost?: number; // line 23
  isAlsoPoweredByGasOrDiesel?: boolean; // line 18d
  grossVehicleWeightRatingPounds?: number; // line 18e
}

/** Figures from last year's return that this year's forms need (WP-F8). */
/** Form 1040-ES (WP-F8): what the filer expects for next year. An amount left empty is taken from this year's return. */
export interface NextYearEstimatedTaxFacts {
  /** Figure the worksheet even when nothing else is entered. */
  figureNextYearEstimatedTax?: boolean;
  /** Missing means this year's filing status. */
  expectedFilingStatus?: FilingStatus | '';
  expectedAdjustedGrossIncome?: number;
  expectedItemizedDeductions?: number;
  expectedCharitableGiftsWithoutItemizing?: number;
  /** Boxes for being 65 or older or blind at the end of next year (0-4). */
  expectedAgeOrBlindnessBoxes?: number;
  expectedQualifiedBusinessIncomeDeduction?: number;
  expectedScheduleOneADeductions?: number;
  expectedQualifiedDividends?: number;
  expectedNetCapitalGain?: number;
  expectedAlternativeMinimumTax?: number;
  /** Form 8814, Form 4972 and education credit recapture (part of line 6). */
  expectedOtherLine16Taxes?: number;
  expectedNonrefundableCredits?: number;
  expectedSelfEmploymentProfit?: number;
  expectedConservationReservePayments?: number;
  expectedWagesOfSelfEmployedPerson?: number;
  expectedSpouseSelfEmploymentProfit?: number;
  expectedSpouseWages?: number;
  expectedOtherTaxes?: number;
  expectedHouseholdEmploymentTax?: number;
  expectedRefundableCredits?: number;
  expectedIncomeTaxWithheld?: number;
  /** At least two-thirds of gross income this year or next from farming or fishing. */
  isFarmerOrFisher?: boolean;
  /** Line 12b when the filer changes between a joint and another return. */
  thisYearsTaxForLine12b?: number;
  thisYearHasNoFullYearReturn?: boolean;
  /** Pub. 505 Worksheet 2-12: the next payment to make, when it is not the April one. */
  nextPaymentDueMonth?: '' | 'june' | 'september' | 'january';
  estimatedPaymentsAlreadyMade?: number;
}

/** Form 9465 (WP-F8). The two bank numbers are left out of exports: see refund-deposit.ts. */
export interface PaymentPlanFacts {
  /** Line 5. Missing means the amount owed on this return. */
  amountOwedOnReturnsAndNotices?: number;
  /** Line 6. */
  otherBalancesDue?: number;
  /** Line 8. */
  amountPaidWithRequest?: number;
  /** Line 10. */
  monthlyPayment?: number;
  /** Line 11, 1 to 28. */
  dayOfMonthForPayment?: number;
  /** Lines 12a and 12b. */
  routingNumber?: string;
  accountNumber?: string;
  /** Line 12c. */
  cannotPayByDirectDebit?: boolean;
  /** Adjusted gross income at or below 250% of the federal poverty guidelines (Form 13844). */
  isLowIncomeTaxpayer?: boolean;
  canPayInFullWithin180Days?: boolean;
  isInBankruptcyOrOfferInCompromise?: boolean;
  /** For the guaranteed plan: the part of line 9 that is not tax, and the rule for the past 5 years. */
  penaltiesAndInterestInBalance?: number;
  meetsFiveYearRuleOfGuaranteedPlan?: boolean;
}

/** One bank account for the refund (WP-F8). The two numbers are left out of exports: see refund-deposit.ts. */
export interface RefundDepositAccount {
  id: number;
  /** Missing on one account means the rest of the refund. */
  amount?: number;
  routingNumber?: string;
  accountType?: '' | 'checking' | 'savings';
  accountNumber?: string;
}

/** Form 1040 lines 35b to 35d and Form 8888 (WP-F8). */
export interface RefundDepositFacts {
  /** Up to three. */
  accounts?: RefundDepositAccount[];
  /** Form 8888 line 4, on the 2024 form only. */
  amountByPaperCheck?: number;
}

/** Form 8379 (WP-F8). */
export interface InjuredSpouseFacts {
  injuredSpouse?: PersonRole | '';
  /** Line 3. */
  debtIsOwedOnlyByOtherSpouse?: '' | 'yes' | 'no';
  /** Line 4. */
  injuredSpouseLegallyOwesDebt?: '' | 'yes' | 'no';
  /** Lines 6 and 7. Missing means as the allocation shows. */
  injuredSpouseMadePayments?: '' | 'yes' | 'no';
  injuredSpouseHadEarnedIncome?: '' | 'yes' | 'no';
  /** Line 11. */
  refundIsIssuedInBothNames?: boolean;
  /** Part III column (b) by line. Missing means what the return shows for that spouse. */
  allocatedToInjuredSpouse?: Partial<Record<'13a' | '13b' | '14' | '15' | '16' | '17' | '18' | '19' | '20', number>>;
}

/** Form 1040-X column A (WP-F8): the original return, or that return as the IRS or an earlier Form 1040-X changed it. */
export interface OriginalReturnAmounts {
  adjustedGrossIncome?: number; // line 1
  deduction?: number; // line 2
  qualifiedBusinessIncomeDeduction?: number; // line 4a
  scheduleOneADeductions?: number; // line 4b
  taxIncludingScheduleTwoPartOne?: number; // line 6: Form 1040 line 18
  nonrefundableCredits?: number; // line 7: Form 1040 line 21
  otherTaxes?: number; // line 10: Form 1040 line 23
  taxWithheld?: number; // line 12: Form 1040 line 25d and Schedule 3 line 11
  estimatedTaxPayments?: number; // line 13
  earnedIncomeCredit?: number; // line 14
  otherRefundableCredits?: number; // line 15
  overpaymentOnReturn?: number; // line 18: Form 1040 line 34
}

/** Form 1040-X facts (WP-F8). The rest of the draft is the corrected return. */
export interface AmendedReturnFacts {
  isAmendedReturn?: boolean;
  originalReturn?: OriginalReturnAmounts;
  /** Line 16, with any penalty and interest that was in the payment. */
  amountPaidWithOriginalReturn?: number;
  amountPaidAfterOriginalReturn?: number;
  penaltyAndInterestInThosePayments?: number;
  /** Line 23. */
  overpaymentToApplyToNextYear?: number;
  /** Part II. */
  explanationOfChanges?: string;
}

/** Form 4868 (WP-F8). The payment made with it is scheduleThreeOtherCredits.extensionPayment. */
export interface ExtensionRequestFacts {
  /** Show the form even when nothing else is entered. */
  figureExtensionRequest?: boolean;
  /** Line 4. Missing means the total tax of this return. */
  estimatedTotalTax?: number;
  /** Line 5. Missing means the payments of this return, without the extension payment. */
  estimatedTotalPayments?: number;
  isOutOfTheCountryOnDueDate?: boolean;
  isAffectedByDeclaredDisaster?: boolean;
}

export interface PriorYearReturnFacts {
  /** Last year's Form 1040 line 11 (Form 8936 line 3a). */
  adjustedGrossIncome?: number;
  /** Last year's excluded Puerto Rico income and Form 2555 and 4563 exclusions (Form 8936 lines 3b-3e). */
  excludedIncomeAddedBackForModifiedAgi?: number;
  /** Last year's filing status (Form 8936 line 5). Missing means this year's. */
  filingStatus?: FilingStatus;
  /** Last year's tax as Form 2210 line 8 instructions figure it (line 22 plus the listed Schedule 2 taxes, less refundable credits). */
  totalTax?: number;
  /** No return for last year, or one for less than 12 months (Form 2210 line 8 is then left blank). */
  hasNoFullYearReturn?: boolean;
}

/** One estimated tax payment for the year (Form 2210 Table 1; WP-F8). */
export interface EstimatedTaxPaymentRow {
  id: number;
  date?: string; // YYYY-MM-DD, the postmark date when mailed
  amount?: number;
}

/** One period of Schedule AI (Form 2210), cumulative from January 1 (columns a-c; WP-F8). */
export interface AnnualizedIncomePeriod {
  id?: number;
  adjustedGrossIncome?: number; // line 1
  itemizedDeductions?: number; // line 4
  qualifiedBusinessIncomeDeduction?: number; // line 9
  qualifiedDividends?: number; // for the line 14 worksheet, before annualizing
  netCapitalGain?: number; // for the line 14 worksheet, before annualizing
  selfEmploymentNetProfit?: number; // line 28 before the 92.35%
  socialSecurityWages?: number; // line 30
  otherTaxes?: number; // line 16
  credits?: number; // line 18
}

/** Form 2210 facts (WP-F8). */
export interface Form2210Facts {
  /** Box A: a waiver of the whole penalty is asked. */
  waiverOfEntirePenaltyRequested?: boolean;
  /** Box B: the part of the penalty asked to be waived. */
  waiverAmountRequested?: number;
  /** Box D: tax withheld in each period (through April 15, June 15, September 15, January 15), instead of a quarter on each due date. */
  withholdingByPeriod?: number[];
  /** The date the return is (or will be) filed, for the balance paid with it and the January 31 rule. */
  returnFilingDate?: string;
  /** Schedule AI columns (a), (b) and (c); column (d) is the return. */
  annualizedIncomePeriods?: AnnualizedIncomePeriod[];
}

/** Form 8615 facts: the parent's return and the other children's Forms 8615 (WP-F8). Read on the child's return. */
export interface Form8615Facts {
  /** Line C. Missing: married filing jointly. */
  parentFilingStatus?: FilingStatus;
  /** Line 6: the parent's Form 1040 line 15. Entering it turns the form on. */
  parentTaxableIncome?: number;
  /** Line 10: the parent's Form 1040 line 16 less any AMT, without tax from Forms 4972 or 8814 or education credit recapture. */
  parentTax?: number;
  /** The parent's qualified dividends (Form 1040 line 3a) and net capital gain (smaller of Schedule D lines 15 and 16, or line 7a). */
  parentQualifiedDividends?: number;
  parentNetCapitalGain?: number;
  /** The parent's Schedule D lines 18 and 19. */
  parentRate28Gain?: number;
  parentUnrecaptured1250Gain?: number;
  /** Line 9 when the parent used Schedule J: its lines 2a, 2b and 2c, the total of lines 8, 12 and 16, and line 22. */
  parentScheduleJElectedFarmIncome?: number;
  parentScheduleJElectedNetCapitalGain?: number;
  parentScheduleJElectedUnrecaptured1250Gain?: number;
  parentScheduleJBaseYearTaxes?: number;
  parentScheduleJLine22?: number;
  /** Line 7: the total of line 5 of the other children's Forms 8615 that use this parent, and what those include. */
  otherChildrenNetUnearnedIncome?: number;
  otherChildrenQualifiedDividends?: number;
  otherChildrenNetCapitalGain?: number;
  otherChildrenRate28Gain?: number;
  otherChildrenUnrecaptured1250Gain?: number;
  /** Line 2 when itemizing: Schedule A deductions directly connected with producing the unearned income. */
  directlyConnectedItemizedDeductions?: number;
  /** Line 5 Worksheets #2 and #3 line 5: the itemized deductions directly connected with the qualified dividends and net capital gain. */
  itemizedDeductionsForDividendsAndGains?: number;
}

/** One child on Form 8814, the parents' election to report a child's interest and dividends (WP-F8). */
export interface Form8814Child {
  id: number;
  childName?: string;
  dateOfBirth?: string; // YYYY-MM-DD
  /** A full-time student for some part of 5 months of the year (the age limit is then under 24). */
  fullTimeStudent?: boolean;
  /** The child had income other than interest and dividends, withholding, or estimated tax payments: no election. */
  hadOtherIncomeWithholdingOrEstimatedPayments?: boolean;
  taxableInterest?: number; // line 1a
  taxExemptInterest?: number; // line 1b
  ordinaryDividends?: number; // line 2a, Alaska Permanent Fund dividends included
  qualifiedDividends?: number; // line 2b
  capitalGainDistributions?: number; // line 3
  /** The parts of line 3 reported as unrecaptured section 1250 gain (1099-DIV box 2b) and 28% rate gain (box 2d). */
  capitalGainDistributionsUnrecaptured1250?: number;
  capitalGainDistributionsCollectibles?: number;
  /** The Alaska Permanent Fund dividend included on line 2a (Pub. 596 Worksheet 2). */
  alaskaPermanentFundDividend?: number;
}

/** One household employee on Schedule H (WP-F8). */
export interface HouseholdEmployee {
  id: number;
  name?: string;
  /** Who the employee is to the employer: family members' wages are not counted for social security, Medicare or FUTA. */
  relationship?: 'unrelated' | 'spouse' | 'child_under_21' | 'parent' | 'under_18';
  /** A parent's wages count for social security and Medicare when the parent cares for the employer's child under 18 (or
   * one needing care) and the employer is divorced and not remarried, widowed, or married to a spouse unable to care for the child. */
  parentExceptionApplies?: boolean;
  /** An employee under 18 who is not a student and whose principal occupation is household work. */
  householdWorkIsPrincipalOccupation?: boolean;
  /** Cash wages paid in the year (not noncash items, and not the commuting costs paid back below). */
  cashWages?: number;
  federalIncomeTaxWithheld?: number;
  /** The value of food, lodging, clothing, transit passes and other noncash wages that are taxable to the employee: in box 1 of
   * the Form W-2 only, not subject to the taxes on Schedule H. */
  taxableNoncashWages?: number;
  /** Cash that paid the employee back for parking near work, and the number of months it was for. What is over the monthly
   * limit counts as cash wages. */
  parkingCostsPaidBack?: number;
  monthsOfParkingCostsPaidBack?: number;
  /** The same for transit passes and commuter highway vehicles together. */
  transitCostsPaidBack?: number;
  monthsOfTransitCostsPaidBack?: number;
  /** State disability plan payments treated as wages, from the state's notice (lines 1, 3 and 5), and the employee's social
   * security and Medicare taxes the state withheld from them (subtracted on line 8). */
  stateDisabilityPlanPayments?: number;
  taxesWithheldByStateDisabilityPlan?: number;
}

/** Schedule H line 17: one state's unemployment contributions, or one of the periods with a different experience rate. */
export interface HouseholdUnemploymentContributionRow {
  id: number;
  state?: string; // (a), two letters
  stateTaxableWages?: number; // (b)
  rateStartDate?: string; // (c)
  rateEndDate?: string; // (c)
  stateExperienceRate?: number; // (d) as a decimal; empty when the state gave no rate
  contributionsPaidByDueDate?: number; // (h)
  /** Worksheet 2: the part of the FUTA wages (line 20) that was subject to this state's unemployment tax. */
  futaWagesInState?: number;
}

/**
 * Schedule R facts (WP-F8). Ages come from the dates of birth. When any field is entered the credit is figured from
 * these and the return, and the typed `elderlyDisabledCredit` is ignored.
 */
export interface ScheduleRFacts {
  /** Figure Schedule R here: needed only when none of the other facts applies (someone 65 or older). */
  figureCredit?: boolean;
  /** Under 65 and retired on permanent and total disability (permanently and totally disabled when you retired). */
  taxpayerRetiredOnPermanentAndTotalDisability?: boolean;
  spouseRetiredOnPermanentAndTotalDisability?: boolean;
  /** Reached the employer's mandatory retirement age before January 1 of the year (then not a qualified individual). */
  taxpayerReachedMandatoryRetirementAgeBeforeYear?: boolean;
  spouseReachedMandatoryRetirementAgeBeforeYear?: boolean;
  /** Line 11: taxable disability income reported on the return (wages or pension paid in place of wages). */
  taxpayerTaxableDisabilityIncome?: number;
  spouseTaxableDisabilityIncome?: number;
  /** Line 13a: workers' compensation that reduced social security or equivalent railroad retirement benefits. */
  workersCompensationTreatedAsSocialSecurity?: number;
  /** Line 13a: nontaxable social security or tier 1 railroad retirement benefits not entered as SSA-1099 / RRB-1099 rows. */
  otherNontaxableSocialSecurity?: number;
  /** Line 13b: nontaxable veterans' pensions (not military disability pensions) and other pensions, annuities or
   * disability benefits excluded from income under a law other than the Internal Revenue Code. */
  nontaxableVeteransAndOtherPensions?: number;
}

/** Schedule H answers for the return (WP-F8). */
export interface ScheduleHFacts {
  /** Line C / line 9: $1,000 or more of cash wages in any calendar quarter of this year or last (not counting the spouse, a child under 21 or a parent). */
  paidThousandInAnyQuarter?: boolean;
  /** Line 10 / 13: the state of the unemployment contributions (two letters; a credit reduction state uses Section B). */
  unemploymentState?: string;
  /** Line 10: contributions were paid to more than one state. */
  contributionsToMoreThanOneState?: boolean;
  /** Line 11: all state contributions paid by April 15 of next year. Missing: yes. */
  allContributionsPaidByDueDate?: boolean;
  /** Line 12: all FUTA wages also taxable for state unemployment tax. Missing: yes. */
  allFutaWagesTaxableForState?: boolean;
  /** Line 14 / column (h): contributions paid to the state fund by the due date. */
  stateContributionsPaid?: number;
  /** Column (b): state taxable wages (missing: the FUTA wages). */
  stateTaxableWages?: number;
  /** Column (d): the state experience rate, as a decimal (0.027 for 2.7%). */
  stateExperienceRate?: number;
  /** Worksheet 1 line 4: contributions paid after the due date. */
  contributionsPaidAfterDueDate?: number;
}

/** Form 1116 facts for the whole return (WP-F8). */
export interface Form1116Facts {
  /** Line 2: the part of state and local income taxes related to the foreign income, per category. */
  passiveStateIncomeTax?: number;
  generalStateIncomeTax?: number;
  /** Line 4b: other interest expense apportioned to foreign income by the asset method, per category. */
  passiveOtherInterestExpense?: number;
  generalOtherInterestExpense?: number;
  /** Line 12: reductions in foreign taxes, per category. */
  passiveForeignTaxReduction?: number;
  generalForeignTaxReduction?: number;
  /** Last year's excess limit per category, which this year's unused foreign tax is carried back to first. */
  passivePriorYearExcessLimitation?: number;
  generalPriorYearExcessLimitation?: number;
  /** Line 3e when the return's own items don't show the gross income (for example a K-1 that shows only a net loss). */
  grossIncomeAllSources?: number;
  /** Adjust foreign qualified dividends and capital gains even when the adjustment exception allows not to. */
  declineAdjustmentException?: boolean;
  /** Form 6251 line 8: the simplified limitation election (AMT Form 1116 line 17 = regular line 17). */
  amtSimplifiedLimitationElection?: boolean;
  /** File Form 1116 even when the $300 / $600 election to claim the credit without it would apply. */
  fileForm1116?: boolean;
}

/**
 * Form 5329 amounts that come from the person's own records (WP-F8), one row per spouse. Part I comes from the Forms
 * 1099-R; Parts II to XI use these. Lines 10, 11, 15, 19, 20, 23, 36, 43, 44 and 47 are figured from the rest of the return.
 */
export interface Form5329Facts {
  id: number;
  owner?: PersonRole;
  /** Line 1: early distributions includible in income that are not on a Form 1099-R with code 1, J or S (for example a modified endowment contract). */
  otherEarlyDistributions?: number;
  /** Line 1: the Roth IRA recapture amount (taxable parts of 5-year-old conversions an early distribution is allocated to). */
  rothRecaptureAmount?: number;
  /** Lines 5 and 6: Coverdell ESA, QTP and ABLE distributions included in income, and the part not subject to the tax. */
  educationAbleDistributionsIncluded?: number;
  educationAbleDistributionsExcepted?: number;
  /** Line 9: line 16 of last year's Form 5329 (when its line 17 was more than zero). */
  traditionalExcessFromLastYear?: number;
  /** Line 12: earlier years' excess traditional IRA contributions returned this year. */
  traditionalExcessReturnedFromPriorYears?: number;
  /** This year's excess traditional IRA contributions withdrawn with their earnings by the due date (not counted on line 15). */
  traditionalExcessWithdrawnByDueDate?: number;
  /** Line 17: value of the traditional IRAs on December 31 (with this year's contributions made next year). */
  traditionalIraValueAtYearEnd?: number;
  /** Line 18: line 24 of last year's Form 5329. */
  rothExcessFromLastYear?: number;
  /** The amount Pub. 590-A Worksheet 2-2 takes off the Roth IRA limit for modified AGI (line 19 and 23). */
  rothIncomeLimitReduction?: number;
  rothExcessWithdrawnByDueDate?: number;
  rothIraValueAtYearEnd?: number;
  /** Part V: line 26, line 27, line 28, line 31 and the value on December 31. */
  coverdellExcessFromLastYear?: number;
  coverdellContributionRoomThisYear?: number;
  coverdellDistributions?: number;
  coverdellExcessThisYear?: number;
  coverdellValueAtYearEnd?: number;
  /** Part VI: line 34, line 35, line 39 and the value on December 31 (line 36 is Form 8853 line 8). */
  archerMsaExcessFromLastYear?: number;
  archerMsaContributionRoomThisYear?: number;
  archerMsaExcessThisYear?: number;
  archerMsaValueAtYearEnd?: number;
  /** Part VII: line 42, the excess withdrawn by the due date, and the value on December 31. */
  hsaExcessFromLastYear?: number;
  hsaExcessWithdrawnByDueDate?: number;
  hsaValueAtYearEnd?: number;
  /** Part VIII: line 50 and the value on December 31. */
  ableExcessThisYear?: number;
  ableValueAtYearEnd?: number;
  /** Part IX: lines 52a, 52b, 53a and 53b, and the shortfall asked to be waived for reasonable cause ("RC") next to 54a and 54b. */
  requiredDistributionCorrectedInWindow?: number;
  requiredDistributionOtherPlans?: number;
  distributedCorrectedInWindow?: number;
  distributedOtherPlans?: number;
  shortfallWaiverRequestedCorrectedInWindow?: number;
  shortfallWaiverRequestedOtherPlans?: number;
  /** 2026 Part X: line 57, line 59 and the value on December 31; Part XI line 62 (Form 1099-R box 7d). */
  trumpAccountExcessThisYear?: number;
  trumpAccountExcessDistributed?: number;
  trumpAccountValueAtYearEnd?: number;
  trumpAccountExcessEarningsDistributed?: number;
}

export interface HsaDistributionRow {
  id: number;
  owner?: PersonRole; // the account beneficiary; spouse rows count on a joint return only
  /** Box 3: 1 normal, 2 excess contributions, 3 disability, 4 death (other than 6), 5 prohibited transaction, 6 death after the year of death to a nonspouse beneficiary. */
  distributionCode?: '1' | '2' | '3' | '4' | '5' | '6';
  /** Line 14a: box 1 (for a death distribution to a beneficiary other than the spouse, the value at death, box 4). */
  distributions?: number;
  /** Line 14b: rolled over to another HSA, or excess contributions and their earnings withdrawn by the return's due date. */
  rolledOverOrExcessWithdrawn?: number;
  /** Line 15: used for qualified medical expenses (not also deducted on Schedule A). */
  qualifiedMedicalExpenses?: number;
  /** Taxable part paid after the account beneficiary became disabled or turned 65 when box 3 does not show it. */
  amountMeetingException?: number;
}

/** A retirement plan of a self-employed person's business, with the contributions made for that person (WP-F5). */
export interface SeRetirementPlan {
  id: number;
  owner?: PersonRole; // whose self-employment (default taxpayer); spouse rows count on a joint return only
  /**
   * 'sep' (SEP-IRA), 'profit_sharing' (profit-sharing or money purchase plan), 'solo_401k' (401(k) with employer
   * contributions), 'simple_ira', 'sarsep' (a SEP from before 1997 with salary reduction), or 'defined_benefit' (the
   * deduction figured by the plan's actuary).
   */
  planType: 'sep' | 'profit_sharing' | 'solo_401k' | 'simple_ira' | 'sarsep' | 'defined_benefit';
  /** The business that has the plan: 'business:1', 'farm:1' or 'k1:1'. Empty: all of the owner's self-employment. */
  businessKeyOfPlan?: string;
  /** SEP, profit-sharing and 401(k): the plan's contribution rate for employer contributions, in percent (e.g. 25). */
  contributionRatePercent?: number;
  /** Employer (nonelective or matching) contributions made for yourself. */
  employerContribution?: number;
  /** 401(k) elective deferrals or SIMPLE salary reduction contributions, not counting catch-up contributions. */
  electiveDeferrals?: number;
  /** Catch-up contributions (age 50 or older). */
  catchUpContributions?: number;
  /** Designated Roth contributions included in the deferrals and catch-up contributions (not deductible). */
  rothContributions?: number;
  /** SIMPLE IRA: employer contributions are a match (up to 3%) or 2% nonelective contributions. */
  simpleEmployerKind?: 'match' | 'nonelective';
  /** SIMPLE IRA plan with the higher SECURE 2.0 section 117 limits. */
  simpleHigherLimit?: boolean;
  /** SIMPLE IRA: the employer elected the higher limits and so contributes a 4% match or 3% nonelective. */
  simpleHigherEmployerContributions?: boolean;
  /** SIMPLE IRA: additional nonelective contributions (up to 10% of compensation or the year's dollar limit). */
  simpleAdditionalNonelectiveContribution?: number;
  /** Defined benefit plan: the deductible contribution figured by the plan's actuary. */
  definedBenefitDeduction?: number;
}

export interface Adjustments {
  /** Interest paid on qualified student loans (Form 1098-E box 1, plus qualifying interest not on a 1098-E). */
  studentLoan: number;
  /**
   * The part of `studentLoan` the spouse paid on a joint return, for the states that split a couple's income. Absent: not
   * answered; zero: the taxpayer paid all of it.
   */
  studentLoanInterestPaidBySpouse?: number;
  /**
   * Traditional IRA contributions entered as one amount (returns saved before WP-F5). Used only when
   * `iraContributions` is absent: the taxpayer's contributions, and on a joint return any part above the taxpayer's
   * limit is the spouse's.
   */
  ira: number;
  /** IRA contributions per person (WP-F5). When present, `ira` is ignored. */
  iraContributions?: IraContribution[];
  /**
   * HSA contributions entered as one amount (returns saved before WP-F5): Form 8889 line 2 of the taxpayer, with family
   * coverage for the whole year. Used only when `hsaAccounts` is absent.
   */
  hsa: number;
  /** Form 8889 Part I per account holder (WP-F5). When present, `hsa` is ignored. */
  hsaAccounts?: HsaAccount[];
  educatorExpenses?: number; // Schedule 1 Line 11 (up to $300 / $600 MFJ)
  /**
   * Schedule 1 line 11 for each eligible educator: qualified expenses after the reductions the instructions list. When
   * present it replaces `educatorExpenses`; each person is limited to $300 ($350 from 2026), the spouse only on a joint
   * return.
   */
  educatorExpensesByPerson?: Partial<Record<PersonRole, number>>;
  /**
   * Schedule 1 line 16 as one typed amount (returns saved before WP-F5): kept as entered, the taxpayer's, when
   * `seRetirementPlans` is absent.
   */
  seRetirement?: number;
  /** Self-employed plans with their contributions (WP-F5). When present, `seRetirement` is ignored. */
  seRetirementPlans?: SeRetirementPlan[];
  seHealthInsurance?: number; // Schedule 1 Line 17 (Self-employed health insurance)
  /** Line 17 worksheet: whose business the insurance plan is established under (the spouse only on a joint return). */
  seHealthInsuranceOwner?: PersonRole;
  /**
   * Line 17 worksheet line 2 for a more-than-2% S corporation shareholder: Medicare wages (W-2 box 5) from the S
   * corporation under which the plan is established. Empty: the owner's net profit is used.
   */
  seHealthInsuranceSCorpMedicareWages?: number;
  /** Form 7206 (WP-F8). With any row, the four worksheet fields above are not used. */
  selfEmployedHealthPlans?: SelfEmployedHealthPlan[];
  longTermCareInsured?: LongTermCareInsuredPerson[];
  /** Pub. 974: how the deduction and the premium tax credit are figured together. */
  healthDeductionWithPremiumTaxCreditMethod?: 'iterative' | 'simplified';
  alimonyPaid?: number; // Schedule 1 Line 19a (Pre-2019 divorce agreements)
  /** Form 2106 (WP-F8): Schedule 1 line 12 and, for impairment-related work expenses, Schedule A line 16. */
  employeeBusinessExpenseForms?: EmployeeBusinessExpenseForm[];
  employeeVehicles?: EmployeeVehicle[];
  militaryMoving?: number; // Form 3903 / Schedule 1 Line 14 (one typed amount, used until movingExpenseForm is filled in)
  /** Form 8853 Section A Part I, one row for each spouse's Archer MSA (Schedule 1 line 23; WP-F7). */
  archerMsaAccounts?: ArcherMsaAccount[];
  /** Form 8853 Part II and Section B: Archer MSA and Medicare Advantage MSA distributions (WP-F7). */
  msaDistributions?: MsaDistributionRow[];
  /** Form 8853 Section C, Form 1099-LTC: one row for each insured person and long-term care period (WP-F8). */
  longTermCarePayments?: LongTermCarePaymentsRow[];
  /** Form 8889 Part II: HSA distributions (Forms 1099-SA), one row per form (WP-F8). */
  hsaDistributions?: HsaDistributionRow[];
  /** Form 8606 facts, one row per spouse who files the form (WP-F8). Line 1 comes from the IRA deduction worksheet. */
  form8606Facts?: Form8606Facts[];
  /** Form 3903 lines 1, 2 and the certification box (WP-F7). Line 4 is W-2 box 12 code P. */
  movingExpenseForm?: MovingExpenseForm;
  /** Whose moving expenses line 14 has on a joint return; absent or '': not chosen. */
  movingExpensesOwner?: PersonRole | '';
  earlyWithdrawalPenalty?: number; // Schedule 1 Line 18 (1099-INT Box 2)
  /** Whose the typed `earlyWithdrawalPenalty` is on a joint return; absent or '': not chosen. */
  earlyWithdrawalPenaltyOwner?: PersonRole | '';
  juryDutyPay?: number; // Schedule 1 Line 24a (Jury duty pay given to employer)
  /** Schedule 1 lines 24b and 24d-24k (WP-F7). */
  otherAdjustmentItems?: ScheduleOneOtherAdjustmentItem[];
  /** Schedule 1 lines 19a-19c, one row per agreement (WP-F7). When present, alimonyPaid is ignored. */
  alimonyPaidAgreements?: AlimonyAgreement[];
}

/** A student on Form 8863 Part III (WP-F6). */
export interface EducationStudent {
  id: number;
  name?: string;
  /** Who the student is; a dependent student needs a valid SSN from 2026. */
  who?: 'taxpayer' | 'spouse' | 'dependent';
  /** The credit asked for; an AOTC student who fails a line 23-26 test is figured for the lifetime learning credit. */
  credit: 'aotc' | 'llc';
  /** Qualified education expenses paid in the year (tuition and required fees; course materials count for the AOTC). */
  qualifiedExpenses: number;
  /** Tax-free educational assistance (scholarships, grants such as Form 1098-T box 5, employer assistance) and refunds. */
  taxFreeAssistance?: number;
  aotcPriorYears?: number; // line 23: years the AOTC was claimed before
  atLeastHalfTime?: boolean; // line 24 (empty means yes)
  completedFirstFourYears?: boolean; // line 25
  felonyDrugConviction?: boolean; // line 26
  validSsn?: boolean; // 2026 identification requirement for a dependent student (empty means yes)
}

type CalendarMonthNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;
/** Form 1095-A Part III columns A, B and C for each month (keys end in the month number, 1 = January). */
export type MarketplaceStatementMonthlyAmounts = {
  [K in `enrollmentPremiumMonth${CalendarMonthNumber}` | `secondLowestCostSilverPlanPremiumMonth${CalendarMonthNumber}` | `advancePremiumTaxCreditMonth${CalendarMonthNumber}`]?: number;
};

/** Form 8962 Part IV allocation situations (Table 3). */
export type PolicyAllocationSituation = '' | 'divorced_or_separated' | 'married_filing_separately' | 'no_advance_payments' | 'other_shared_policy';

/** One Form 1095-A (WP-F8). Column B is the second lowest cost silver plan premium for your own coverage family. */
export interface MarketplaceStatement extends MarketplaceStatementMonthlyAmounts {
  id: number;
  /** Line 2, Marketplace-assigned policy number. */
  policyNumber?: string;
  /** Line 1, Marketplace identifier state (two letters): SLCSP premiums of policies in the same state are not added. */
  policyState?: string;
  /** Who enrolled the people on this policy, for a marriage during the year (the spouses' column B are added before the first full month of marriage). */
  enrolledBy?: 'taxpayer' | 'spouse';
  /** The form has the "VOID" box checked: it is not used. */
  isVoid?: boolean;
  /** Form 8962 Part IV: the allocation situation for this policy ('' = not shared with another tax family). */
  allocationSituation?: PolicyAllocationSituation;
  /** Part IV column (c) and (d): first and last month allocated (1-12; empty = 1 and 12). */
  allocationStartMonth?: number;
  allocationStopMonth?: number;
  /** Part IV columns (e)-(g): your share of the policy amounts as a decimal (0.80 for 80%); situation 2 is always 0.50. */
  allocationShareOfPolicy?: number;
  /** 2026: enrolled during a Marketplace special enrollment period based on expected household income, not tied to a qualifying life event (no credit for it). */
  incomeBasedSpecialEnrollment?: boolean;
}

/** Form 8962 facts that only the taxpayer knows (WP-F8). */
export interface PremiumTaxCreditFacts {
  /** Line 2b (Worksheet 1-2): combined modified AGI of the dependents who must file a return (not those filing only for a refund). */
  dependentsModifiedAgi?: number;
  /** Line 4 table when it isn't the state of residence: moved during the year or spouses lived in different states (use the higher table). Empty = from the resident state. */
  povertyLineTable?: '' | 'contiguous' | 'alaska' | 'hawaii';
  /** Item A: married filing separately as a victim of domestic abuse or spousal abandonment (Exception 2, not more than 3 years in a row). */
  domesticAbuseOrAbandonmentException?: boolean;
  /** Line 5 below 100%: the Marketplace estimated at enrollment that household income would be at least 100% of the poverty line. */
  marketplaceEstimatedIncomeAtLeastPovertyLine?: boolean;
  /** 2024 and 2025, line 5 below 100%: an enrolled person is a lawfully present alien not eligible for Medicaid because of immigration status. */
  lawfullyPresentAlienIneligibleForMedicaid?: boolean;
  /** Date of marriage when you married during the tax year (YYYY-MM-DD). */
  marriageDateThisYear?: string;
}

export interface Dependents {
  /**
   * The people on the Dependents section. When present (even empty) it replaces childrenCount and
   * otherDependentsCount: each person is tested and the counts for each credit are derived.
   */
  list?: DependentPerson[];
  childrenCount: number; // Legacy count of CTC children, used only when list is absent
  otherDependentsCount?: number; // Legacy count of ODC dependents, used only when list is absent
  age65OrBlindCount?: number; // Number of Age 65+ or Blind boxes checked on Form 1040 (0 to 4)
  /** Form 2441 care expenses. Care from a child's 13th birthday on, entered with the child, is taken off first (careExpensesThatCount). */
  childCareExpenses?: number;
  /** Form 2441 line 9b: last year's qualified care expenses paid this year (Worksheet A). WP-F6b. */
  priorYearCareExpenses?: PriorYearCareExpenses;
  /** Form 2441 Part III facts beyond W-2 box 10: lines 13, 14 and 22 and the plan's own maximum (line 21). WP-F7. */
  dependentCareBenefitFacts?: DependentCareBenefitFacts;
  /** Schedule 2 line 1a typed as one amount (Form 8962 line 29; 2026 line 27). Used only when no Form 1095-A is entered. */
  excessAdvancePremiumTaxCreditRepayment?: number;
  /** Schedule 2 amounts that come from other forms or statements (WP-F7). */
  scheduleTwoOtherTaxes?: ScheduleTwoOtherTaxesInput;
  /** Form 5329 facts, one row per spouse (WP-F8). Part I comes from the Forms 1099-R. */
  form5329Facts?: Form5329Facts[];
  /** Schedule 3 credits and payments that come from other forms (WP-F7). */
  scheduleThreeOtherCredits?: ScheduleThreeOtherCreditsInput;
  educationExpensesAotc?: number; // Form 8863 American Opportunity Tax Credit qualified tuition
  educationExpensesLlc?: number; // Form 8863 Lifetime Learning Credit qualified tuition
  /** Form 8863 Part III, one row per student (WP-F6). When present it replaces the two amounts above. */
  educationStudents?: EducationStudent[];
  foreignTaxCredit?: number; // Form 1116 Foreign Tax Credit, typed (used only when no Form 1116 facts are entered)
  /** Form 1116 (WP-F8): foreign income rows, carryovers in and the facts. With any of them the form is figured. */
  form1116IncomeRows?: Form1116IncomeRow[];
  foreignTaxCarryovers?: ForeignTaxCarryoverRow[];
  form1116Facts?: Form1116Facts;
  cleanEnergyCredit?: number; // Form 5695 Part II / Form 8936 credit (Schedule 3 lines 5b, 6f); for 2026, Form 5695
  /** Form 5695 Part I residential clean energy credit (Schedule 3 line 5a; Credit Limit Worksheet B). WP-F6. */
  residentialCleanEnergyCredit?: number;
  /** Form 5695 facts (WP-F8). With any cost or carryforward entered, Form 5695 is figured and the typed amounts are not used for it. */
  form5695Facts?: Form5695Facts;
  /** Schedule A (Form 8936), one row for each clean vehicle placed in service (WP-F8). With any row, Form 8936 is figured. */
  cleanVehicles?: CleanVehicle[];
  adoptionCredit?: number; // Form 8839 Adoption Credit
  /**
   * Form 8839 Part I, one row for each eligible child (WP-F7). When present, Form 8839 Parts II and III are figured
   * from these rows and `adoptionCredit` is not used.
   */
  adoptionChildren?: AdoptionChild[];
  /** Form 8839 line 15 (2024: line 13): the adoption credit carried forward from earlier years. */
  adoptionCreditCarryforward?: number;
  /** The same by the year the credit arose, from last year's carryforward worksheet. Any row replaces the single amount. */
  adoptionCreditCarryforwardRows?: AdoptionCreditCarryforwardRow[];
  /**
   * Form 8962 net premium tax credit (Schedule 3 line 9) typed as one amount. Used only when no Form 1095-A is entered
   * (`marketplaceStatements`); a return saved before WP-F8 keeps it.
   */
  premiumTaxCredit?: number;
  /** Forms 1095-A, Health Insurance Marketplace Statement (WP-F8). When any is entered, Form 8962 is figured from them. */
  marketplaceStatements?: MarketplaceStatement[];
  /** Form 8962 facts that are not on Form 1095-A (WP-F8). */
  premiumTaxCreditFacts?: PremiumTaxCreditFacts;
  elderlyDisabledCredit?: number; // Schedule R Credit for the Elderly or Disabled (typed; replaced by scheduleRFacts when entered)
  /** Schedule R facts (WP-F8). */
  scheduleRFacts?: ScheduleRFacts;
  householdEmploymentTax?: number; // Schedule H Household Employment Taxes (typed; replaced by the employees below when entered)
  /** Schedule H employees and answers (WP-F8). */
  householdEmployees?: HouseholdEmployee[];
  scheduleHFacts?: ScheduleHFacts;
  /** Schedule H line 17 by state and rate period. Any row replaces the one state in `scheduleHFacts`. */
  householdUnemploymentContributionRows?: HouseholdUnemploymentContributionRow[];
  estimatedTaxPayments?: number; // Form 1040-ES quarterly estimated payments
  /** Each estimated tax payment with its date (WP-F8). When any is entered, their total replaces `estimatedTaxPayments`. */
  estimatedTaxPaymentRows?: EstimatedTaxPaymentRow[];
  /** Form 2210 facts (WP-F8). */
  form2210Facts?: Form2210Facts;
  /** Form 9465 facts (WP-F8). */
  paymentPlanFacts?: PaymentPlanFacts;
  /** Refund direct deposit and Form 8888 (WP-F8). */
  refundDepositFacts?: RefundDepositFacts;
  /** Form 8379 facts (WP-F8). */
  injuredSpouseFacts?: InjuredSpouseFacts;
  /** Form 1040-X facts (WP-F8). */
  amendedReturnFacts?: AmendedReturnFacts;
  /** Form 4868 facts (WP-F8). */
  extensionRequestFacts?: ExtensionRequestFacts;
  /** Form 1040-ES facts for next year (WP-F8). */
  nextYearEstimatedTaxFacts?: NextYearEstimatedTaxFacts;
  /** Form 8814 children (WP-F8). */
  form8814Children?: Form8814Child[];
  /** Form 8615 facts, on a child's return (WP-F8). */
  form8615Facts?: Form8615Facts;
  /** Form 1040 line 25c: tax withheld shown on Forms 1042-S, 8805 and 8288-A (the forms are attached to the return). */
  otherFormsWithholding?: number;
  /** Form 1040 line 36: the part of the overpayment (line 34) to apply to next year's estimated tax. */
  overpaymentAppliedToNextYearEstimatedTax?: number;
}

/**
 * One loan for a vehicle on Schedule 1-A Part IV (WP-F5). The interest counts only when every test is answered yes:
 * the loan was originated by you after December 31, 2024 to buy the vehicle (not a lease) and is secured by a first
 * lien on it; the original use started with you; it is a car, minivan, van, SUV, pickup truck or motorcycle under
 * 14,000 pounds gross vehicle weight rating, made for public roads; final assembly was in the United States; and you
 * expected personal use more than 50% of the time.
 */
export interface VehicleLoan {
  id: number;
  vin?: string;
  /** Interest paid or accrued on the loan this year (from 2026, Form 1098-VLI box 1). */
  interestPaid?: number;
  /** Line 22 column (ii): the part deducted on Schedule C, E or F. */
  deductedElsewhere?: number;
  loanAfter2024?: boolean;
  securedByFirstLien?: boolean;
  newVehicle?: boolean;
  qualifyingVehicleType?: boolean;
  finalAssemblyInUS?: boolean;
  personalUse?: boolean;
}

/** Schedule 1-A Additional Deductions (Form 1040 Line 13b, tax years 2025–2028). */
export interface AdditionalDeductionsInput {
  qualifiedTips?: number; // Part II: qualified tips reported on W-2/1099/Form 4137 (cap $25,000)
  qualifiedOvertime?: number; // Part III: FLSA overtime premium ("half" of time-and-a-half) (cap $12,500 / $25,000 MFJ)
  carLoanInterest?: number; // Part IV as one typed amount (returns saved before WP-F5); used only when vehicleLoans is absent
  /** Part IV line 22, one row per vehicle (WP-F5). */
  vehicleLoans?: VehicleLoan[];
  seniorCount?: number; // Part V: taxpayer and/or spouse age 65+ by year end (0–2)
}

export type DeductionMethod = 'auto' | 'standard' | 'itemized';

export interface StateSpecificInputs {
  otherIncome?: number;
  adjustments?: number;
  credits?: number;
  itemizedDeductions?: number;
}

export interface StatePanelItem {
  id: number;
  state: string;
  section: PanelSectionCategory;
  itemKey: string;
  /** One-amount panels (the shared catalog, and module panels without fields). */
  amount: number;
  /** Panels with fields (a state module's StatePanelDef.fields): one record per row. WP-S0. */
  rows?: Record<string, unknown>[];
}

/**
 * A period of residence during the tax year (WP-M1). With no periods, the filer was a full-year resident of
 * `residentState`. Dates are inclusive, as YYYY-MM-DD; a date outside the tax year is clamped to it. Periods apply to
 * both spouses on a joint return.
 */
export interface ResidencyPeriod {
  id: number;
  /** Two-letter state code (or DC). */
  state: string;
  /**
   * City, county or school district of residence in the period (WP-L1): a locality code of the state's local modules
   * ('NYC', 'YONKERS', 'MONTGOMERY', ...), its name, or 'OTHER'. Empty: not answered (the last period in the year-end
   * state then uses `residentLocality`).
   */
  locality?: string;
  /**
   * WP-L2: school district of residence in the period (Ohio SD 100), as a code of the state's school districts (Ohio's
   * four-digit SD number) or 'OTHER'. Empty: not answered (the last period then uses `residentSchoolDistrict`).
   */
  schoolDistrict?: string;
  from: string;
  to: string;
}

/**
 * Where (part of) one income item belongs (WP-M1). An item without rows is split by the default rule (W-2 state lines
 * by state, everything else by days of residence). Rows of one item: each row with an amount takes that amount; a row
 * without an amount takes what is left (shared equally if several have none).
 */
export interface IncomeAssignment {
  id: number;
  /**
   * The item: 'w2:<id>' (W-2 box 1), 'source:<id>' (a 1099, SSA-1099, K-1 or other income source), 'business:<id>'
   * (a Schedule C business), 'rental' (Schedule E), 'capital' (Schedule D / line 7), 'interest' (interest typed as a
   * total), 'adjustments' (Schedule 1 Part II).
   */
  item: string;
  /** The residency period the amount was received in. Blank: spread over the periods by days. */
  periodId?: number;
  /**
   * The state the amount is sourced to when that is not the state of the period (wages for work done in another state,
   * rent from property elsewhere). Blank: the period's state, or the item's own state (W-2 state line, rental property).
   * WP-M2 reads it for nonresident returns.
   */
  state?: string;
  /** The part of the item's amount. Blank: the rest of the item. */
  amount?: number;
}

export interface TaxAppState {
  year: TaxYear;
  filingStatus: FilingStatus;
  residentState?: string;
  /**
   * WP-L1: the locality (city or county) of residence in `residentState` at the end of the year, as a code of the
   * state's local modules ('NYC', 'YONKERS', 'MONTGOMERY', ...), or 'OTHER' for none of them. Missing: not answered.
   * A residency period's own `locality` takes precedence for that period.
   */
  residentLocality?: string;
  /**
   * WP-L2: the school district of residence at the end of the year, for states where it is a separate answer from the
   * city (Ohio: the four-digit SD number). Missing: not answered. A residency period's own `schoolDistrict` takes
   * precedence for that period.
   */
  residentSchoolDistrict?: string;
  /** Residency periods (WP-M1). Empty or missing: a full-year resident of residentState. */
  residencyPeriods?: ResidencyPeriod[];
  /** Assignments of income items to residency periods or states (WP-M1). */
  incomeAssignments?: IncomeAssignment[];
  taxpayer?: FilerInfo;
  spouse?: FilerInfo;
  household?: HouseholdInfo;
  w2s: W2Data[];
  otherIncome: OtherIncome;
  adjustments: Adjustments;
  dependents: Dependents;
  itemizedDeductions?: ItemizedDeductionsInput;
  additionalDeductions?: AdditionalDeductionsInput;
  deductionMethod?: DeductionMethod;
  stateSpecific?: Record<string, StateSpecificInputs>;
  statePanels?: StatePanelItem[];
  /** Figures from last year's return (WP-F8: Form 8936 Part I). */
  priorYearReturn?: PriorYearReturnFacts;
  showAllArrows: boolean;
}

export interface BracketDef {
  rate: number;
  min: number;
  max: number;
}

export interface BracketDetail {
  bracketIndex: number;
  rate: number;
  ratePercent: string;
  range: string;
  taxableAmount: number;
  taxAmount: number;
  formula: string;
  bracketWidth?: number;
  remainingBefore?: number;
  remainingAfter?: number;
}

export interface CalculationResult {
  result: number;
  sourceFields: string[];
  generalFormula: string;
  pluggedFormula: string;
}

export interface TaxBeforeCreditsResult extends CalculationResult {
  brackets: BracketDetail[];
  qualifiedDividendsTotal: number;
  preferentialIncome: number;
  preferentialTax: number;
  ordinaryTaxableIncome: number;
  ordinaryTax: number;
  collectiblesTax?: number;
  unrecaptured1250Tax?: number;
  /**
   * How line 16 was figured: the Tax Table (taxable income under $100,000), the Tax Computation Worksheet, the
   * Qualified Dividends and Capital Gain Tax Worksheet, or the Schedule D Tax Worksheet.
   */
  method?: 'tax_table' | 'tax_computation_worksheet' | 'qdcg_worksheet' | 'schedule_d_worksheet';
  /** Worksheet lines by line number, when a capital gain worksheet was used. */
  worksheetLines?: Record<string, number>;
  /** Tax Table row that holds the ordinary income, when the table was used for it. */
  taxTableRow?: { atLeast: number; lessThan: number };
  /** Tax at the 0/15/20/25/28% rates only (worksheet lines 18 + 21, or 31 + 34 + 40 + 43). */
  capitalGainRateTax?: number;
}

/**
 * Form 2441 Worksheet A (Worksheet for [last year's] Expenses Paid in [this year]): the figures from last year's
 * return and the expenses for last year paid this year. Line numbers are the worksheet's.
 */
export interface PriorYearCareExpenses {
  /** Line 2: last year's qualified expenses paid this year. */
  paidThisYear: number;
  /** Line 1: last year's Form 2441 line 3. */
  priorLine3?: number;
  /** Line 4: qualifying persons last year (1 gives $3,000, 2 or more $6,000). Default 1. */
  qualifyingPersons?: number;
  /** Line 5: dependent care benefits for last year deducted or excluded (last year's Form 2441 lines 24 and 25). */
  priorBenefits?: number;
  /** Line 7: your earned income last year. */
  priorEarnedIncome?: number;
  /** Line 7: your spouse's earned income last year, if you were married then (empty: not used). */
  priorSpouseEarnedIncome?: number;
  /** Line 9: the amount the credit was figured on last year (last year's Form 2441 line 6). */
  priorLine6?: number;
  /** Line 11: last year's AGI. */
  priorAgi?: number;
}

/**
 * Repayment of social security benefits included in income in earlier years (Pub. 915, Repayments More Than Gross
 * Benefits). Over $3,000 the tax is the smaller of method 1 (an itemized deduction on Schedule A line 16) and method 2
 * (the tax without it, less the decrease in the earlier years' tax, claimed on Schedule 3 line 13z "I.R.C. 1341").
 */
export interface ClaimOfRightResult {
  /** The negative of the total box 5 of all forms, when that total is negative. */
  netRepayment: number;
  /** The part of netRepayment that was benefits included in income in earlier years (entered, at most netRepayment). */
  taxedEarlier: number;
  /** Method 2 step 2c as entered. */
  priorYearTaxDecrease: number;
  /** taxedEarlier is more than $3,000. At $3,000 or less it is a miscellaneous itemized deduction and not deductible. */
  eligible: boolean;
  method: 'none' | 'deduction' | 'credit';
  /** Schedule A line 16 amount (method 1) or Schedule 3 line 13z credit (method 2) used on this return. */
  deduction: number;
  credit: number;
  /** Refund (+) or amount owed (−) under each method, when both were figured. */
  netWithDeduction?: number;
  netWithCredit?: number;
}

export interface CreditsCalculation extends CalculationResult {
  childTaxCredit: number;
  additionalChildTaxCredit: number; // Schedule 8812 refundable ACTC
  otherDependentsCredit: number; // $500 ODC
  eitc: number; // Earned Income Tax Credit (Schedule EIC)
  childCareCredit: number; // Form 2441
  /** Form 2441 Part II lines 3-11 by number (WP-F6). */
  form2441?: Record<string, number>;
  /** Form 2441 Worksheet A lines 1-13 by number, when last year's expenses were paid this year (WP-F6b). */
  form2441WorksheetA?: Record<string, number>;
  /** Form 8863 lines, Credit Limit Worksheet and students (WP-F6). */
  form8863?: import('./credits.js').Form8863Result;
  /** Schedule 3 Part I credits as allowed in form order (lines 1, 2, 3, 4, 5a, 5b with 6f, 6c, 6d, and 8). WP-F6. */
  schedule3?: Record<string, number>;
  /** Form 8880 lines (columns as 1a / 1b ...) (WP-F6). */
  form8880?: import('./credits.js').Form8880Result;
  educationCreditNonRefundable: number; // Form 8863
  educationCreditRefundable: number; // Form 8863 40% AOTC refundable
  saversCredit: number; // Form 8880 Retirement Savings Contributions Credit
  foreignTaxCredit: number; // Form 1116
  cleanEnergyCredit: number; // Form 5695 / 8936
  adoptionCreditRefundable?: number; // Form 8839 refundable portion (2025+)
  /** Schedule 8812 line by line (src/family-credits.ts). */
  schedule8812?: Schedule8812Result;
  /** Earned income credit worksheet and the step that stopped it, if any (src/family-credits.ts). */
  eic?: EicResult;
  totalNonRefundableCredits: number;
  totalRefundableCredits: number;
}

export interface FinalResultCalculation extends CalculationResult {
  isRefund: boolean;
  netDifference: number;
}

export interface FicaCalculation extends CalculationResult {
  ssWages: number;
  ssTax: number;
  medWages: number;
  medTax: number;
  totalFica: number;
  excessSSTaxCredit: number; // Schedule 3, Line 11 credit when 2+ employers withhold over annual SS wage cap
}

export interface ScheduleECalculation extends CalculationResult {
  grossRents: number;
  expenses: number;
  depreciation: number;
  netBeforePal: number;
  allowableNet: number;
  disallowedPassiveLoss: number;
  k1Income?: number;
  propertyState: string;
}

/**
 * Schedule 2 amounts the taxpayer takes from another form or statement (WP-F7). Keys name the amount; the comments give
 * the 2024 and 2025 line (2026 line in brackets where the 2026 form renumbers it).
 */
/** Form 4137 line 1: one employer's tips for the year (WP-F7). */
export interface TipEmployerRow {
  id: number;
  owner?: PersonRole;
  employerName?: string; // column (a)
  employerIdentificationNumber?: string; // column (b)
  tipsReceived?: number; // column (c): all cash and charge tips received, allocated tips and tips under $20 included
  tipsReportedToEmployer?: number; // column (d)
  /** Line 5: tips not reported because they were under $20 in a calendar month with this employer. */
  tipsUnderTwentyDollarsInMonth?: number;
  /** Line 10: tips for government work whose pay was subject only to the 1.45% Medicare tax. */
  medicareOnlyGovernmentTips?: number;
}

/** Schedule 3 amounts the taxpayer takes from another form (WP-F7); the comments give the line (2024-2026 forms). */
export interface ScheduleThreeOtherCreditsInput {
  generalBusinessCreditForm3800?: number; // 6a
  priorYearMinimumTaxCreditForm8801?: number; // 6b
  mortgageInterestCreditForm8396?: number; // 6g (Credit Limit Worksheet B)
  districtOfColumbiaHomebuyerCreditForm8859?: number; // 6h (Credit Limit Worksheet B; carryforwards only)
  qualifiedElectricVehicleCreditForm8834?: number; // 6i (passive carryforwards only)
  alternativeFuelRefuelingPropertyCreditForm8911?: number; // 6j
  taxCreditBondsCreditForm8912?: number; // 6k
  otherNonrefundableCredits?: number; // 6z (2024 only; "Leave line 6z blank" from 2025)
  extensionPayment?: number; // 10: paid with Form 4868 or Form 2350, or to get an automatic extension (no fee)
  fuelTaxCreditForm4136?: number; // 12
  undistributedCapitalGainsTaxForm2439?: number; // 13a: Form 2439 box 2
  claimOfRightCreditSection1341?: number; // 13b: Pub. 525 method 2 credit for income repaid (not social security)
  netElectivePaymentForm3800?: number; // 13c: Form 3800 Part III line 6 column (j)
  otherRefundableCredits?: number; // 13z: 960(c), Form 8689, 1062NL (2026: include the line 13e Form 1062 amount)
  otherRefundableCreditsDescription?: string;
}

export interface ScheduleTwoOtherTaxesInput {
  newCleanVehicleCreditRepayment?: number; // 1b: Schedule A (Form 8936) Part I line 4a, Part II
  previouslyOwnedCleanVehicleCreditRepayment?: number; // 1c: Schedule A (Form 8936) Part I line 4a, Part IV
  netElectivePaymentRecaptureForm4255?: number; // 1d: Form 4255 line 2a column (l)
  excessiveElectivePaymentsForm4255?: number; // 1e: Form 4255 column (n)(1)
  twentyPercentExcessivePaymentForm4255?: number; // 1f: Form 4255 column (n)(3)
  otherAdditionsToTax?: number; // 1y: ARPCR, EPE8933, NEPE8933, EPGEPE, 6418(g)(2)
  firstTimeHomebuyerCreditRepayment?: number; // 2024 line 10: Form 5405 (reserved from 2025)
  residentialLotTimeshareInstallmentInterest?: number; // 14 [7]: section 453(l)(3)
  largeInstallmentSaleDeferredTaxInterest?: number; // 15 [8]: section 453A(c)
  lowIncomeHousingCreditRecapture?: number; // 16 [9]: Form 8611
  otherCreditsRecapture?: number; // 17a [13a]
  federalMortgageSubsidyRecapture?: number; // 17b [13b]: Form 8828
  hsaDistributionAdditionalTax?: number; // 17c [13c]: Form 8889 line 17b
  hsaTestingPeriodAdditionalTax?: number; // 17d [13d]: Form 8889 line 21
  fractionalInterestContributionRecapture?: number; // 17g [13g]
  section409AInterest?: number; // 17h [13h]: the interest under section 409A(a)(1)(B)(ii)
  section457ADeferredCompensationTax?: number; // 17i [13i]
  excessBenefitsTaxSection72m5?: number; // 17j [13j]
  trustAccumulationDistributionTax?: number; // 17l [13l]: Form 4970
  expatriatedCorporationInsiderStockTax?: number; // 17m [13m]: section 4985
  lookBackInterest?: number; // 17n [13n]: Form 8697 or 8866
  anyOtherTaxes?: number; // 17z [13z]
  anyOtherTaxesDescription?: string; // 17z: type of tax
  electivePaymentRecaptureForm4255Line1d?: number; // 19 [10]: Form 4255 line 1d column (l)
}

export interface OtherTaxesCalculation extends CalculationResult {
  /** Schedule 2 lines as numbered on the 2024 and 2025 forms (the 2026 form renumbers Part II; WP-O2 prints it). */
  scheduleTwo?: Record<string, number>;
  selfEmploymentTax: number; // Schedule SE (15.3% on 92.35% of net Schedule C profit)
  halfSelfEmploymentTaxDeduction: number; // Schedule 1 Line 15 (50% of SE tax)
  additionalMedicareTax: number; // Form 8959 (0.9% over $200k/$250k)
  niit: number; // Form 8960 (3.8% Net Investment Income Tax)
  amt: number; // Form 6251 Alternative Minimum Tax
  earlyDistributionPenaltyTax: number; // Form 5329 10% early withdrawal penalty
  netInvestmentIncome: number;
  totalOtherTaxes: number;
  seTaxableEarnings?: number;
  seSSPortion?: number;
  seMedPortion?: number;
  combinedMedAndSeWages?: number;
  addMedThreshold?: number;
  excessMedWages?: number;
  niitThreshold?: number;
  magiExcessOverNiit?: number;
  amti?: number;
  amtAllowedDeductions?: number;
  amtExemption?: number;
  tentativeMinimumTax?: number;
  earlyDist1099RTotal?: number;
  /** Schedule 2 Part II total (Form 1040 line 23): everything above except the AMT, which is on line 17. */
  scheduleTwoPartTwoTotal?: number;
  /** Schedule 2 lines 13, 17h and 17k from W-2 box 12 codes A/B/M/N, Z (20%) and K. */
  w2ScheduleTwoTaxes?: number;
  /** Form 8959 line 24: Additional Medicare Tax withheld, credited on Form 1040 line 25c. */
  form8959Line24?: number;
  /** Schedule SE lines by number for each person who has one (WP-F6). */
  scheduleSE?: Partial<Record<PersonRole, Record<string, number>>>;
  /** Schedule SE for each person with the Schedule 2 line 4 boxes (src/schedule-se.ts; WP-F7). */
  scheduleSEBy?: Partial<Record<PersonRole, import('./schedule-se.js').ScheduleSEPersonResult>>;
  /** Form 4137 lines 6-13 (the taxpayer's unreported tips). */
  form4137?: Record<string, number>;
  /** Form 4137 for each person (lines 4 and 6-13); `form4137` is the taxpayer's. */
  form4137By?: Record<PersonRole, Record<string, number>>;
  /** Schedule 2 line 5: line 13 of both Forms 4137. */
  unreportedTipsFicaTax?: number;
  /** Form 8919 lines 6-13 for each person, and line 13 for both (Schedule 2 line 6). */
  form8919By?: Record<PersonRole, Record<string, number>>;
  uncollectedWagesFicaTax?: number;
  /** Form 8959 lines (2025 numbering: 7 wages, 13 self-employment, 17 RRTA, 18 total, 22-24 withholding). */
  form8959?: Record<string, number>;
  /** Form 8960 lines 1-17. */
  form8960?: Record<string, number>;
  /** Form 6251 lines 1a-11 and Part III lines 12-40 (when the capital gain rates apply). WP-F6. */
  form6251?: Record<string, number>;
  form6251PartIII?: Record<string, number>;
}

/** Form 1040 lines 16 to 24. */
export interface Form1040TaxLines {
  line16: number; // Tax
  line17: number; // Schedule 2, line 3 (AMT; excess APTC repayment is not modeled)
  line18: number; // Lines 16 + 17
  line21: number; // Nonrefundable credits (lines 19 + 20), limited to line 18
  line22: number; // Line 18 - line 21, not less than zero
  line23: number; // Schedule 2, line 21 (other taxes)
  line24: number; // Total tax: lines 22 + 23
}

export interface EffectiveRateCalculation {
  rate: number;
  sourceFields: string[];
  generalFormula: string;
  pluggedFormula: string;
}

export interface StateBreakdownItem {
  state: string;
  stateWages: number;
  stateTaxWithheld: number;
  localTaxWithheld: number;
  sourceFieldIds: string[];
}

export interface StateTaxCalculation extends CalculationResult {
  totalStateWages: number;
  totalStateWithheld: number;
  totalLocalWithheld: number;
  byState: StateBreakdownItem[];
}

export interface StateOtherStateCredit {
  fromState: string;
  sourceTaxPaid: number;
  homeAttributableTax: number;
  creditAllowed: number;
}

export interface StateModificationItem {
  label: string;
  amount: number;
  sourceId: string;
}

/** How an amount on a state return was worked out: one operation on named amounts, each of which can have a formula too. */
export interface StateLineFormula {
  operationOnParts: 'add' | 'sub' | 'mul' | 'min' | 'max';
  partsOfFormula: { label: string; amount: number; isRate?: boolean; formulaOfAmount?: StateLineFormula }[];
}

export interface StateReturnCalculation extends CalculationResult {
  state: string;
  stateName: string;
  residentStatus: 'resident' | 'non_resident' | 'part_year';
  formName: string;
  /**
   * WP-M1: a part-year resident return the app does not figure yet (the state has no part-year method). Nothing is
   * figured; `unsupportedReason` says why. Never a full-year resident return in disguise.
   */
  partYearNotFigured?: boolean;
  /** WP-M1, part-year returns: the dates of residence in the state, for display. */
  residencyLabel?: string;
  /** False only for a legacy no-income-tax return (nothing figured). A module return is always true. */
  hasIncomeTax: boolean;
  /** For a state with no tax on wages whose module figures another tax (Washington): that tax's name, for labels. */
  noWageTaxLabel?: string;
  stateWages: number;
  stateStandardDeduction: number;
  stateTaxableIncome: number;
  stateTaxBeforeCredit: number;
  creditForOtherStates: number; // OSTC
  creditedStates: StateOtherStateCredit[];
  reciprocityExemption: boolean;
  reciprocityNote?: string;
  /**
   * WP-M2: what another state's credit for tax paid to this state reads. `income` is the entire income on which this
   * state's tax is imposed (a nonresident's state-source adjusted gross income; a resident's adjusted gross income),
   * `tax` the tax net of every credit except credits for tax paid to other states. Missing on legacy returns: readers
   * fall back to `stateWages` and `stateTaxLiability`.
   */
  creditBase?: { income: number; tax: number };
  /**
   * WP-M2: set on a nonresident return when this state gives the filer's home state's tax a credit (a reverse credit:
   * Arizona for residents of CA, IN, OR and VA). The home state then gives no credit for this state's tax.
   */
  reverseCreditFor?: string;
  /**
   * WP-M2, optional: the taxable income this state's tax falls on after its own allocation or apportionment, for a
   * return that first figures taxable income on all income and then applies a percentage (NY IT-203 line 37 times the
   * line 45 income percentage). A credit schedule that asks for the other state's taxable income "after applying the
   * state's allocation and apportionment percentage" (NM PIT-1 line 20 worksheet) reads it. Left out where taxable
   * income is already the state's part (stateTaxableIncome then serves).
   */
  apportionedTaxableIncome?: number;
  /** WP-M2: the nonresident return is the old approximation (the state has no nonresident method yet). */
  nonresidentApproximation?: boolean;
  /**
   * WP-M2: on a nonresident return, the wages sourced to this state that a reciprocal agreement with the filer's home
   * state exempts (the income split's line '1z' part, scaled to the federal line). This state did not tax them, so a home
   * state's credit leaves them out of the income taxed by both states. Missing when there is no reciprocity.
   */
  reciprocalExemptWages?: number;
  stateTaxLiability: number;
  localTaxLiability: number;
  stateWithholding: number;
  localTaxWithheld: number;
  netOutcome: number; // withholding - liability (+ refund, - owed)
  isRefund: boolean;
  notes?: string[];
  isFlat?: boolean;
  flatRate?: number;
  brackets?: BracketDetail[];
  localBrackets?: BracketDetail[];
  localRuleLabel?: string;
  modifications?: StateModificationItem[];
  baseStdDeduction?: number;
  stateItemizedAmount?: number;
  stateItemizedUsed?: boolean;
  statePanelOtherIncome?: number;
  statePanelAdjustments?: number;
  statePanelItemized?: number;
  statePanelCredits?: number;
  surchargeAmount?: number;
  surchargeLabel?: string;
  stateCreditAmount?: number;
  stateCreditLabel?: string;
  stateExemptionAmount?: number;
  stateExemptionCredit?: number;
  stateEitcAmount?: number;
  stateEitcRate?: number;
  /**
   * WP-S0. 'module' when the return was figured by the state's module in src/state-rules/, 'legacy' when by the old
   * table in src/tax-engine.ts (states not yet migrated).
   */
  engine?: 'module' | 'legacy';
  /** WP-S0, module returns: false when the state's module has no rules for the tax year (nothing is figured). */
  supported?: boolean;
  unsupportedReason?: string;
  /** WP-S0, module returns: the state's own filing status code and label. */
  stateFilingStatus?: string;
  stateFilingStatusLabel?: string;
  /** WP-S0, module returns: the federal figure the return starts from. */
  startingPoint?: { label: string; amount: number };
  /** WP-S0, module returns: every line of the state form by line number as printed. */
  lines?: Record<string, number>;
  /** WP-S0, module returns: the lines in form order, for display. */
  steps?: { line: string; label: string; amount: number; sourceIds?: string[]; formulaOfAmount?: StateLineFormula }[];
  /** WP-S0, module returns: credits as claimed and as allowed after the tax limit. */
  credits?: { id: string; line?: string; label: string; amount: number; allowed: number; refundable: boolean }[];
  nonrefundableCredits?: number;
  refundableCredits?: number;
  /** WP-S0, module returns: tax after nonrefundable credits plus other taxes (use tax and similar). */
  totalTax?: number;
  payments?: { id: string; line?: string; label: string; amount: number; sourceIds?: string[] }[];
  /** WP-S0, module returns: payments plus refundable credits. */
  totalPayments?: number;
  refund?: number;
  amountOwed?: number;
}

export interface UnifiedTaxJurisdictionLine {
  jurisdiction: string;
  formName: string;
  taxLiability: number;
  withholding: number;
  netOutcome: number;
  isRefund: boolean;
  badge?: string;
}

export interface UnifiedTaxSummary extends CalculationResult {
  lines: UnifiedTaxJurisdictionLine[];
  federalNet: number;
  federalIsRefund: boolean;
  totalStateWithholding: number;
  totalStateLiability: number;
  totalStateNet: number;
  /** WP-L1: local returns' tax, payments and net (refund positive), counted once each. */
  totalLocalLiability: number;
  totalLocalWithholding: number;
  totalLocalNet: number;
  grandTotalNet: number;
  isGrandTotalRefund: boolean;
}

/**
 * WP-L1: a local return (city, county, school district or district tax), figured by a local module in
 * src/local-rules/. Filed on its own form (NYC UBT) or as lines of the state return (NYC on IT-201 lines 47-58, Maryland
 * county tax on Form 502 lines 28-33); either way it has its own tax, credits, payments and refund or balance due, and
 * the summary counts it once. `combined` gives the state form's own bottom line for a local tax filed with it.
 */
export interface LocalReturnCalculation extends CalculationResult {
  /** Return id without dots ('NY-nyc_resident', 'MD-county'): test paths read localReturnsCalc.<id>. */
  id: string;
  /** Regime id in coverage/local/universe.json ('NY.nyc_resident', 'MD.county'). */
  regime: string;
  state: string;
  /** Name of the tax ('New York City resident tax'). */
  name: string;
  /** Locality code ('NYC', 'MONTGOMERY') and name; '' for a tax not tied to one locality. */
  locality: string;
  localityName: string;
  residentStatus: 'resident' | 'part_year' | 'non_resident';
  residencyLabel?: string;
  /** The form or the lines of the state form ('IT-201 lines 47-58', 'Form NYC-202'). */
  formName: string;
  filedWith: 'state_return' | 'own_return';
  supported: boolean;
  unsupportedReason?: string;
  /** Income the tax falls on, as the form names it. */
  base: { label: string; amount: number };
  taxBeforeCredits: number;
  credits: { id: string; line?: string; label: string; amount: number; allowed: number; refundable: boolean }[];
  nonrefundableCredits: number;
  refundableCredits: number;
  totalTax: number;
  payments: { id: string; line?: string; label: string; amount: number; sourceIds?: string[] }[];
  totalPayments: number;
  /** Local tax withheld among the payments. */
  withholding: number;
  refund: number;
  amountOwed: number;
  netOutcome: number;
  isRefund: boolean;
  lines: Record<string, number>;
  steps: { line: string; label: string; amount: number; sourceIds?: string[] }[];
  notes: string[];
  /**
   * For a tax filed with the state return: that form's total tax, total payments and refund or amount owed with the
   * local amounts in (the state return in the app keeps its own part only). Display only: the summary counts the state
   * and local returns each once.
   */
  combined?: { form: string; totalTax: number; totalPayments: number; refund: number; amountOwed: number; note: string };
}

export interface CapitalGainsCalculation extends CalculationResult {
  netTotal: number;
  allowableLoss: number;
}

export interface ItemizedDeductionCalculation extends CalculationResult {
  isItemizedBetter: boolean;
  totalItemized: number;
  totalItemizedDeductions: number;
  allowableMedical: number;
  medicalDeductible: number;
  allowableSalt: number;
  saltDeduction: number;
  mortgage: number;
  charity: number;
  standardDeductionAmount: number;
  standardDeduction: number;
  qbiDeduction?: number;
  chosenDeduction: number;
  chosenMethod: 'standard' | 'itemized';
  savingsOverAlternate: number;
  saltCap?: number; // Year/MAGI-adjusted SALT limitation applied
  saltPaid?: number; // Real estate + state + local taxes before the cap
  charityAllowed?: number; // Charity after the 2026+ 0.5% AGI floor
  itemizedLimitationReduction?: number; // 2026+ IRC §68 "2/37" reduction
  /** Line 12d boxes checked (born before January 2 of year - 64, or blind), after the per-status limits. */
  standardDeductionBoxes?: number;
  /**
   * Which standard deduction rule applied: the regular amount, the Standard Deduction Worksheet for Dependents
   * (line 12a), or zero because the spouse itemizes on a separate return (line 12b).
   */
  standardDeductionRule?: 'regular' | 'dependent' | 'spouse_itemizes' | 'dual_status_alien';
  /** Standard deduction before the line 12d additional amounts (worksheet line 4a for a dependent). */
  basicStandardDeduction?: number;
  /** Earned income used by the Standard Deduction Worksheet for Dependents. */
  dependentEarnedIncome?: number;
  /** Schedule A lines by number (1-18; 2025 numbering) and the worksheets behind them. WP-F6. */
  scheduleALines?: Record<string, number>;
  /** The net qualified disaster loss that is part of the standard deduction taken. */
  netQualifiedDisasterLossInStandardDeduction?: number;
  saltWorksheet?: import('./itemized.js').SaltWorksheet;
  homeMortgage?: import('./itemized.js').HomeMortgageInterestResult;
  charityWorksheet?: import('./itemized.js').CharityWorksheetResult;
}

/** Schedule 1-A Additional Deductions plus the 2026+ non-itemizer charitable deduction (Form 1040 Line 13b). */
export interface AdditionalDeductionsCalculation extends CalculationResult {
  available: boolean;
  magi: number;
  /** Schedule 1-A Part I lines 1-3 (WP-F7). */
  partI?: Record<string, number>;
  tipsDeduction: number;
  overtimeDeduction: number;
  carLoanInterestDeduction: number;
  seniorDeduction: number;
  nonItemizerCharityDeduction: number;
  total: number;
  /** Schedule 1-A line 38 (2026 line 44): Form 1040 line 13b (2026 line 13a), without the 2026 line 12f charity. */
  scheduleOneA: number;
  /** Part II from W-2s, Forms 4137 and 1099s (WP-F5). */
  tips?: QualifiedTipsResult;
  /** Part III from W-2s and 1099s (WP-F5). */
  overtime?: QualifiedOvertimeResult;
  /** Part IV from the vehicle loans (WP-F5). */
  carLoan?: CarLoanInterestResult;
  /** Part V by person (WP-F5). */
  senior?: SeniorDeductionResult;
}

/** What the W-2 boxes other than 1 to 6 and 15 to 20 add up to on the return (src/income-docs.ts). */
export interface W2Summary {
  /** Form 1040 line 1a: box 1 of every W-2 without the statutory employee box checked. */
  line1a: number;
  /** Box 1 of W-2s with box 13 "Statutory employee" checked: Schedule C line 1, not subject to SE tax. */
  statutoryWages: Record<PersonRole, number>;
  /** Box 12 codes D, E, F, G, H, S, AA, BB and EE: Form 8880 line 2. */
  electiveDeferrals: Record<PersonRole, number>;
  /** Box 12 codes A, B, M and N: Schedule 2 line 13. */
  uncollectedTax: number;
  /** Box 12 code K, the 20% excise tax itself: Schedule 2 line 17k. */
  goldenParachuteExcise: number;
  /** Box 12 code Z, and 20% of it (Schedule 2 line 17h without the section 409A interest). */
  section409AIncome: number;
  section409ATax: number;
  /** Box 12 code W (Form 8889 line 9), code T (Form 8839), code II, codes TP and TT (2026): recorded, used later. */
  employerHsa: Record<PersonRole, number>;
  adoptionBenefits: number;
  medicaidWaiverPayments: number;
  reportedTips: Record<PersonRole, number>;
  qualifiedOvertime: Record<PersonRole, number>;
  /** Box 12 code Q. */
  combatPay: Record<PersonRole, number>;
  /** Box 10 (Form 2441 line 12). */
  dependentCareBenefits: Record<PersonRole, number>;
  /** Box 13 "Retirement plan" (traditional IRA deduction limit, WP-F5). */
  retirementPlan: Record<PersonRole, boolean>;
  /** Box 7 (Schedule SE line 8a with box 3). */
  socialSecurityTips: Record<PersonRole, number>;
  /** Box 14 railroad amounts (Form 8959 line 14: RRTA compensation and tips). */
  rrtaCompensation: number;
  /** Box 14 RRTA compensation for each person: Schedule SE line 8a, Form 4137 line 8 and Form 8919 line 8 (WP-F7). */
  rrtaCompensationBy: Record<PersonRole, number>;
  rrtaTier1Tax: number;
  rrtaMedicareTax: number;
  rrtaAdditionalMedicareWithheld: number;
  /** Box 12 codes on the W-2s, with the amount for each code. */
  box12ByCode: Record<string, number>;
}

/** Schedule B Parts I and II. */
export interface ScheduleBRow {
  payer: string;
  amount: number;
}
export interface ScheduleBResult {
  /** Line 1: each payer's interest; then the subtractions shown under the subtotal (nominee, accrued, ABP). */
  line1: ScheduleBRow[];
  line1Subtotal: number;
  line1Adjustments: ScheduleBRow[];
  line2: number;
  line3: number; // Form 8815 exclusion
  line4: number; // Form 1040 line 2b
  /** Line 5: each payer's ordinary dividends, then the nominee subtraction. */
  line5: ScheduleBRow[];
  line5Subtotal: number;
  line5Adjustments: ScheduleBRow[];
  line6: number; // Form 1040 line 3b
  /** Whether Schedule B must be attached, and why. */
  required: boolean;
  reasons: string[];
}

/** Recoveries of last year's itemized deductions (Pub. 525 Worksheet 2, with the SALT-cap step of Worksheet 2a). */
export interface RecoveryResult {
  lines: Record<string, number>;
  /** Schedule 1 line 1 and the part that goes on line 8z. */
  scheduleLine1: number;
  scheduleLine8z: number;
  /** The part of line 8z that is real estate and personal property taxes (Form 6251 line 2b). */
  propertyTaxesOnLine8z: number;
  /** The part of last year's refund that is for tax paid this year: taken off this year's Schedule A line 5a. */
  refundOfTaxPaidThisYear: number;
  /** The worksheets of the years before last year, and of one spouse's separate return for last year. */
  earlierYears: { refundedTaxYear: number; nameOfReturn: string; lines: Record<string, number> }[];
  notes: string[];
}

/** One Schedule C as figured. */
export interface ScheduleCResult {
  id: number;
  name: string;
  owner: PersonRole;
  statutoryEmployee: boolean;
  lines: Record<string, number>;
  /** Line 31: net profit or (loss). */
  netProfit: number;
  notes: string[];
  /** Form 8829, when line 30 is figured by the regular method (WP-F8). */
  form8829?: import('./form8829.js').Form8829Result;
}

/** Social Security Benefits Worksheet (Pub. 915 Worksheet 1) and, with an earlier-year lump sum, Worksheets 2 and 4. */
export interface SocialSecurityResult {
  worksheet1: Record<string, number>;
  /** Worksheet 2 for each earlier year, keyed by year. */
  worksheet2: Record<string, Record<string, number>>;
  /** Pub. 915 Worksheet 3, for lump sums for years before 1994. */
  worksheet3: Record<string, Record<string, number>>;
  worksheet4?: Record<string, number>;
  /** Form 1040 line 6c: the lump-sum election gives the smaller taxable amount and is used. */
  lumpSumElection: boolean;
  /** Form 1040 line 6b. */
  taxable: number;
  notes: string[];
}

/** One Form 8949 row with the box it goes in. */
export interface Form8949Row {
  id: number;
  description: string;
  box: string; // 'A'..'L'
  term: 'short' | 'long';
  proceeds: number;
  basis: number;
  adjustmentCodes: string;
  adjustment: number;
  gain: number;
  collectibles: boolean;
}

/** Form 8949 and Schedule D with the 28% Rate Gain and Unrecaptured Section 1250 Gain Worksheets. */
export interface ScheduleDResult {
  form8949: Form8949Row[];
  /** Schedule D lines by number: '1a' .. '21', plus 'legacyShortTerm' / 'legacyLongTerm' for totals entered as one figure. */
  lines: Record<string, number>;
  rateGain28: Record<string, number>;
  /** Section 1202 exclusions of 50%, 60% and 75%: Form 6251 line 2h is 7% of them. */
  partlyExcludedSmallBusinessStockGain: number;
  unrecaptured1250: Record<string, number>;
  /** Capital Loss Carryover Worksheet run on this year's return: line 8 (short-term) and line 13 (long-term) to next year. */
  carryoverToNextYear?: Record<string, number>;
}

/** What one Form 1099-R puts on the return. */
export interface RetirementDistribution {
  id: number;
  payer: string;
  owner: PersonRole;
  /** 'ira' = Form 1040 lines 4a / 4b; 'pension' = lines 5a / 5b; 'none' = not reported (codes 6 and W). */
  line: 'ira' | 'pension' | 'none';
  gross: number;
  taxable: number;
  codes: string[];
  rolledOver: number;
  qcd: number;
  /** Retired public safety officer premiums excluded (lines 5a-5b, "PSO"). */
  publicSafetyOfficerExclusion?: number;
  /** Simplified Method Worksheet lines 1-11 when it was used. */
  simplifiedMethod?: Record<string, number>;
  /** General Rule (Pub. 939) amounts by name when it was used. */
  generalRuleAmounts?: Record<string, number>;
  /** Schedule 2 line 8: 10% of the taxable amount for code 1. */
  additionalTax: number;
  notes: string[];
}

/** A corrective distribution from an employer plan (Form 1099-R code 8 or P): line 1h, not a pension. */
export interface CorrectiveDistribution {
  id: number;
  payer: string;
  owner: PersonRole;
  codes: string[];
  /** Box 2a. */
  taxableOnForm: number;
  /** The part that is on line 1h already, as this year's excess deferral from W-2 box 12. */
  excessAlreadyOnLine1h: number;
  line1h: number;
  loss: number;
}

/** Form 2441 Part III (dependent care benefits), lines 12 to 31. */
export interface Form2441PartIII {
  lines: Record<string, number>;
  /** Line 26: Form 1040 line 1e. */
  taxableBenefits: number;
  /** Line 31 (null when line 29 stopped the credit at zero): the amount for line 3 of Form 2441. */
  line31: number;
}

/** One person's own amounts, for the rules applied per person (Schedule SE, excess social security, Form 2441, IRA). */
export interface PersonIncome {
  wages: number; // W-2 box 1
  socialSecurityWages: number; // W-2 box 3
  socialSecurityTaxWithheld: number; // W-2 box 4
  medicareWages: number; // W-2 box 5
  selfEmploymentProfit: number; // 1099-NEC / 1099-K / Schedule F after Schedule C expenses
  earnedIncome: number; // wages plus self-employment profit (not below zero)
}

/** What the dependent tests found for one person (see src/household.ts). */
export interface DependentDetermination {
  id: number;
  name: string;
  age: number | null; // at the end of the tax year, by the IRS rule (born January 1 counts as a year older)
  qualifyingChild: boolean; // for the dependency, CTC and ODC
  qualifyingRelative: boolean;
  dependent: boolean;
  childTaxCredit: boolean;
  otherDependentCredit: boolean;
  eicQualifyingChild: boolean;
  eicChildHasValidSsn: boolean;
  careQualifyingPerson: boolean;
  hohQualifyingPerson: boolean;
  qssQualifyingChild: boolean;
  /** A dependent only through a multiple support agreement (Form 2120). WP-F6b. */
  multipleSupportAgreement: boolean;
  /** The tie-breaker rules give the child to the other person. WP-F6b. */
  tieBreakerLost: boolean;
  notes: string[];
}

export interface DependentsResult {
  /** True when dependents.list was given; false for returns that only have the legacy counts. */
  fromList: boolean;
  ctcChildren: number;
  odcDependents: number;
  eicChildren: number; // qualifying children for the EIC who have valid SSNs
  careQualifyingPersons: number; // Form 2441, including a spouse unable to care for themselves
  hohQualifyingPerson: boolean;
  qssQualifyingChild: boolean;
  /** A child, stepchild or foster child who makes a married filer living apart "considered unmarried" for HOH. */
  livedApartChild: boolean;
  /** Filer (or one spouse on a joint return) meets the SSN rule for the child tax credit. */
  filerCtcSsnOk: boolean;
  /** Filer (and spouse on a joint return) has an SSN or ITIN, needed for the credit for other dependents. */
  filerOdcTinOk: boolean;
  /** Filer (and spouse on a joint return) has an SSN valid for employment, needed for the EIC. */
  filerEicSsnOk: boolean;
  /** A tie-breaker compared the filer's AGI with another person's, so the result depends on this return's AGI. WP-F6b. */
  usesFilerAgi: boolean;
  people: DependentDetermination[];
  notes: string[];
}

/** Whether the filer meets the tests for the filing status chosen. null = not enough information. */
export interface FilingStatusCheck {
  status: FilingStatus;
  eligible: boolean | null;
  problems: string[];
  missing: string[];
}

export interface TaxCalculationSummary {
  year: TaxYear;
  /** Form 1040 lines 12e, 12f (2026), 13a, 13b and 14 with each year's numbering (WP-F6). */
  deductionLines?: Record<string, number>;
  /** Form 8995 or 8995-A lines, rows and carryforwards (WP-F6). */
  qbi?: import('./qbi.js').QbiResult;
  filingStatus: FilingStatus;
  w2Count: number;
  w2WagesCalc: CalculationResult;
  grossIncomeCalc: CalculationResult;
  adjustmentsCalc: CalculationResult;
  agiCalc: CalculationResult;
  deductionCalc: CalculationResult;
  qbiDeduction: number;
  itemizedCalc: ItemizedDeductionCalculation;
  additionalDeductionsCalc: AdditionalDeductionsCalculation;
  capitalGainsCalc: CapitalGainsCalculation;
  scheduleECalc: ScheduleECalculation;
  taxableIncomeCalc: CalculationResult;
  taxBeforeCreditsCalc: TaxBeforeCreditsResult;
  creditsCalc: CreditsCalculation;
  otherTaxesCalc: OtherTaxesCalculation;
  totalTaxCalc: CalculationResult;
  /** Form 1040 lines 16 to 24 as the form adds them. */
  taxLines?: Form1040TaxLines;
  withholdingCalc: CalculationResult;
  finalResultCalc: FinalResultCalculation;
  ficaCalc: FicaCalculation;
  stateTaxCalc: StateTaxCalculation;
  stateReturnsCalc: StateReturnCalculation[];
  /** WP-L1: local returns (city, county, school district), each once, after the state returns. */
  localReturnsCalc: LocalReturnCalculation[];
  unifiedSummaryCalc: UnifiedTaxSummary;
  effectiveRateCalc: EffectiveRateCalculation;
  dependentsCalc: DependentsResult;
  /** Net SSA-1099 / RRB-1099 repayment of benefits taxed in earlier years (Pub. 915; IRC 1341). WP-F6b. */
  claimOfRight?: ClaimOfRightResult;
  filingStatusCheck: FilingStatusCheck;
  /** Income of each person on a joint return (everything is the taxpayer's on other returns). */
  personIncome: Record<PersonRole, PersonIncome>;
  /** Form 1040 income lines by line number ('1a' to '1z', '2a' to '9', '11'), as the form adds them. */
  incomeLines?: Record<string, number>;
  /** Schedule 1 Part I lines by number ('1' to '10', with '8a' to '8z' for the line 8 items that have an amount). */
  schedule1Lines?: Record<string, number>;
  /** The part of Schedule 1 lines 8b and 8z typed as line 8 items: winnings on no Form W-2G, and other income. */
  typedScheduleOneOtherIncome?: { gamblingWinningsNotOnW2G: number; otherIncomeLine8z: number };
  /** Schedule 1 Part II lines by number ('11' to '26', with '24a' to '24z'). WP-F7. */
  schedule1AdjustmentLines?: Record<string, number>;
  /** Schedule 1 lines 2b, 19b and 19c (month and year of the agreement, recipient's SSN). WP-F7. */
  alimonyDetails?: { receivedAgreementMonth: string; paidAgreementMonth: string; paidRecipientSsn: string };
  /** What the Schedule 1 and Form 1040 line 1 inputs need or why an amount was not counted. WP-F7. */
  scheduleOneNotes?: string[];
  /** Forms 1099-K amounts included in error or for personal items sold at a loss: the entry space at the top of Schedule 1. */
  form1099KNotIncomeTotal?: number;
  /** Schedule 1 line 17, Self-Employed Health Insurance Deduction Worksheet lines 1 to 3. */
  selfEmployedHealthInsuranceWorksheet?: {
    owner: PersonRole; line1: number; line2: number; line3: number;
    /** Line 2 before half of the self-employment tax is taken off (the Arkansas worksheet does not take it off). */
    line2BeforeSelfEmploymentTax: number;
  };
  /** Form 8853 Part I for each account holder (Schedule 1 line 23). */
  form8853PartI?: import('./form8853.js').ArcherMsaPartI[];
  /** Form 8853 Part II lines 6a-9b and Section B lines 10-13b (WP-F7). */
  form8853PartII?: Record<string, number>;
  /** Form 8853 Section C, one for each insured person and long-term care period; line 26 is on Schedule 1 line 8e. */
  form8853SectionC?: { sections: { insuredName: string; lines: Record<string, number> }[]; taxable: number; notes: string[] };
  /** Form 3903 lines 1-5 and the reimbursement over the expenses (Form 1040 line 1h), when the form is filled in. */
  form3903?: Record<string, number>;
  /** Form 1040 line 1h: each person's excess elective deferral from W-2 box 12. */
  excessElectiveDeferrals?: ExcessDeferralSummary[];
  /** Form 8839 (WP-F7): Parts II and III for each child, when adoption children are entered. */
  form8839?: import('./form8839.js').Form8839Result;
  /** Form 8962, figured from the Forms 1095-A (WP-F8). */
  form8962?: import('./form8962.js').Form8962Result;
  /** Form 5329 for each spouse who owes one of its taxes (WP-F8). */
  form5329?: import('./form5329.js').Form5329Result[];
  /** Form 1116 and the AMT Form 1116, when the foreign tax credit is figured on the form (WP-F8). */
  form1116?: import('./form1116.js').Form1116Result;
  /** Form 5695 lines when its facts are entered (WP-F8). */
  form5695?: import('./form5695.js').Form5695Result;
  /** Form 8936 and its Schedules A when clean vehicles are entered (WP-F8). */
  form8936?: import('./form8936.js').Form8936Result;
  /** Form 2210 when its facts are entered (WP-F8). */
  form2210?: import('./form2210.js').Form2210Result;
  /** This return's amounts as Form 1040-X lists them (WP-F8), so that a saved original return can fill column A. */
  returnAmountsForForm1040X?: import('./form1040x.js').ReturnAmountsForForm1040X;
  /** Form 9465 when its facts are entered (WP-F8). Bank numbers are masked. */
  form9465?: import('./form9465.js').Form9465Result;
  /** Form 1040 lines 35b to 35d or Form 8888, when an account is entered (WP-F8). Bank numbers are masked. */
  refundDeposit?: import('./refund-deposit.js').RefundDepositResult;
  /** Form 8379 when its facts are entered (WP-F8). */
  form8379?: import('./form8379.js').Form8379Result;
  /** Form 1040-X when its facts are entered (WP-F8). */
  form1040X?: import('./form1040x.js').Form1040XResult;
  /** Form 4868 when its facts are entered (WP-F8). */
  form4868?: import('./form4868.js').Form4868Result;
  /** Form 1040-ES for next year when its facts are entered (WP-F8). It changes nothing on this return. */
  form1040Es?: import('./form1040es.js').Form1040EsResult;
  /** Schedule H when household employees are entered (WP-F8). */
  scheduleH?: import('./schedule-h.js').ScheduleHResult;
  scheduleR?: import('./schedule-r.js').ScheduleRResult;
  /** Form 8814 when children are entered (WP-F8). */
  form8814?: import('./form8814.js').Form8814Result;
  /** Form 8615 when the child's return has the parent's facts (WP-F8). */
  form8615?: import('./form8615.js').Form8615Result;
  /** Schedule J (WP-F8), when the facts are complete; `used` is false when averaging does not lower the tax. */
  scheduleJ?: import('./schedule-j.js').ScheduleJResult & { used: boolean; taxWithoutAveraging: number };
  amtForm1116?: import('./form1116.js').AmtForm1116Result;
  /** Schedule E Part I by property and Form 8582, when rental property rows or passive K-1 losses are entered (WP-F8). */
  rentalProperties?: import('./schedule-e-rental-properties.js').RentalPropertyResult[];
  /** Form 8829 or the Simplified Method Worksheet of each person in each home. */
  homesUsedForBusiness?: import('./businesses-in-homes.js').FiguredHomeOfPerson[];
  /** What a home or a rental still needs, or why an amount was not counted, by the panel that shows it. */
  notesOnHomes?: import('./home-interest-and-taxes.js').NoteOnHomes[];
  /** The whole real estate taxes of the filer's own home, for a state whose rule is about them (New Jersey line 40a). */
  wholeTaxesOfMainHome?: number;
  /** Interest and taxes of homes and rentals divided between Schedule A and the other forms. */
  interestAndTaxesOfHomes?: import('./home-interest-and-taxes.js').DividedInterestAndTaxes[];
  /** The limits of Schedule A that Form 8829 and Worksheet 5-1 used, and the ones this return gives. */
  homeDeductionLimitsUsed?: import('./home-interest-and-taxes.js').HomeDeductionLimits;
  homeDeductionLimitsFigured?: import('./home-interest-and-taxes.js').HomeDeductionLimits;
  form8582?: import('./form8582.js').Form8582Result;
  /** Form 4562, when depreciable assets are entered (WP-F8). */
  form4562?: import('./form4562.js').Form4562Result;
  /** Form 4562 Part VI; Form 4562-B from 2026. */
  amortizationOfYear?: import('./amortization.js').AmortizationOfYear;
  /** Schedule F for each farm entered (WP-F8). */
  scheduleF?: import('./schedule-f.js').ScheduleFResult[];
  /** Form 4797, when a sale or one of its other amounts is entered (WP-F8). */
  form4797?: import('./form4797.js').Form4797Result;
  /** Form 4684, when a casualty or theft is entered (WP-F8). */
  form4684?: import('./form4684.js').Form4684Result;
  casualtyNotes?: string[];
  form8815?: import('./form8815.js').Form8815Result;
  /** Form 461, when a business loss makes it required or an amount is typed on Schedule 1 line 8p (WP-F8). */
  form461?: import('./form461.js').Form461Result;
  /** Form 461 worked out on every return, filed or not, for a state that limits business losses by its own rule. */
  businessLossLimitAsFigured?: import('./form461.js').Form461Result;
  /** Schedule K-1 amounts marked as not from a trade or business. */
  nonbusinessK1Amounts?: number[];
  form7206?: import('./form7206.js').Form7206Result;
  /** Pub. 974 Worksheets W and X, when a Marketplace plan is under a business. */
  marketplaceDeductionLimits?: import('./form7206.js').MarketplaceDeductionLimits;
  form172?: import('./form172.js').Form172Result;
  form982?: import('./form982.js').Form982Result;
  form4972?: import('./form4972.js').Form4972Result;
  form2106?: import('./form2106.js').Form2106Result;
  /** Form 8582 Part IX: the unallowed loss of an activity ('rental:<id>' or 'farm:<id>') on its schedule and on Form 4797
   * Parts I and II (WP-F8). */
  form8582PartIX?: Record<string, { schedule: number; form4797PartI: number; form4797PartII: number }>;
  /** Form 8606 for each spouse who files one (WP-F8). */
  form8606?: import('./form8606.js').Form8606Result[];
  /** Form 8889 Parts II and III for each account holder (WP-F8). */
  form8889PartsIIAndIII?: import('./form8889.js').Form8889PartsIIAndIII[];
  /** Form 1040 lines 25a to 25d: withholding from Forms W-2, from Forms 1099, from other forms, and the total. */
  withholdingLines?: { line25a: number; line25b: number; line25c: number; line25d: number };
  /** Form 1040 lines 34, 35a and 36: the overpayment, the part refunded and the part applied to next year's estimated tax. */
  overpaymentLines?: { line34: number; line35a: number; line36: number; /** Form 2210 penalty (WP-F8). */ line38?: number };
  /** The digital assets question as answered (null: not answered), and notes when the entries say otherwise. */
  digitalAssetsAnswer?: 'yes' | 'no' | null;
  form1040Notes?: string[];
  /** W-2 boxes and their effects. */
  w2Summary?: W2Summary;
  /** Form 2441 Part III, when a W-2 shows dependent care benefits in box 10. */
  form2441PartIII?: Form2441PartIII;
  /** Schedule B Parts I and II. */
  scheduleB?: ScheduleBResult;
  /** Form 8949 rows and Schedule D lines. */
  scheduleD?: ScheduleDResult;
  /** Each Schedule C business (forms not linked to a business use the older pooled-expense rule). */
  scheduleC?: ScheduleCResult[];
  /** State and local income tax refunds and other itemized deduction recoveries. */
  recoveries?: RecoveryResult;
  /** Child care expenses that count for Form 2441, and those from a child's 13th birthday on. */
  careExpenseTotals?: { countedCareExpenses: number; fromThirteenthBirthday: number };
  /** Social Security Benefits Worksheet and the lump-sum election. */
  socialSecurity?: SocialSecurityResult;
  /** Schedule 1 Part II adjustments figured with their limits (WP-F5). */
  schedule1Adjustments?: Schedule1Adjustments;
  /** Each Form 1099-R: line, gross and taxable amounts, codes, rollover, QCD, Simplified Method, 10% tax. */
  retirementDistributions?: RetirementDistribution[];
  /** Forms 1099-R with code 8 or P from an employer plan; they are not in retirementDistributions. */
  correctiveDistributions?: CorrectiveDistribution[];
  /**
   * WP-P1: state payroll contributions found on the W-2s, per person and contribution, with the excess across
   * employers and the Schedule A line 5a amount (src/state-rules/payroll-contributions.ts).
   */
  payrollContributions?: import('./state-rules/payroll-contributions.js').PayrollContributionsResult;
}

/** Schedule 1 Part II lines with limits of their own, as figured (WP-F5). */
export interface Schedule1Adjustments {
  /** Lines 11-19a, 23 and 25: every adjustment except the IRA deduction and student loan interest. */
  beforeIraAndStudentLoan: number;
  /** Line 11 by educator, each limited; absent when the return has one combined amount. */
  educatorExpensesBy?: Record<PersonRole, number>;
  /** Line 20 and Pub. 590-A Worksheet 1-2 for each person. */
  ira: IraResult;
  /** Line 21 and its worksheet. */
  studentLoanInterest: number;
  studentLoan: StudentLoanInterestResult;
  /** Line 16: each plan's deduction limit and deduction. */
  seRetirement: { deduction: number; plans: SeRetirementResult[] };
  /** Line 13 and Form 8889 Part I for each account holder (taxpayer, then spouse). */
  hsa: { deduction: number; forms: Form8889PartI[] };
}

export type ArrowColorCategory =
  | 'wages'
  | 'withholding'
  | 'ss'
  | 'medicare'
  | 'state'
  | 'state_credit'
  | 'adjustments'
  | 'status'
  | 'tax'
  | 'credits'
  | 'refund'
  | 'owed'
  | 'itemized'
  | 'capital'
  | 'default';

export interface ConnectionDef {
  id: string;
  sourceId: string;
  targetId: string;
  category?: ArrowColorCategory;
  label?: string;
  side?: 'left' | 'right';
}

export type ImportanceLevel = 'critical' | 'important' | 'recommended' | 'optional';
export type IrsRiskLevel = 'high' | 'medium' | 'low';
export type SavingsPotentialLevel = 'high' | 'medium' | 'low' | 'none';
export type ApplicabilityLevel = 'common' | 'moderate' | 'niche';
export type RecommendationPriority = 'must_be_accurate' | 'high_savings' | 'verify_paper' | 'safe_to_ignore';

export interface FieldExplanation {
  whatItMeans: string;
  whereToFind: string;
  whyItMatters: string;
  exampleOrTip: string;
}

export interface FieldRatingDefinition {
  fieldKey: string;
  fieldTitle: string;
  formName: string;
  importance: ImportanceLevel;
  importanceScore: number; // 1 - 4
  importanceLabel: string;
  importanceDescription: string;
  irsRisk: IrsRiskLevel;
  irsRiskScore: number; // 1 - 3
  irsRiskLabel: string;
  irsRiskDescription: string;
  savingsPotential: SavingsPotentialLevel;
  savingsScore: number; // 0 - 3
  savingsLabel: string;
  savingsDescription: string;
  applicability: ApplicabilityLevel;
  applicabilityScore: number; // 1 - 4
  applicabilityPercent: string;
  applicabilityLabel: string;
  applicabilityDescription: string;
  recommendation: RecommendationPriority;
  recommendationTag: string;
  plainEnglishVerdict: string;
  explanation?: FieldExplanation;
}

export type ArrowDisplayMode = 'always' | 'selection' | 'off';
export type PanelSize = 'sm' | 'lg' | 'full';
export type PanelSectionCategory = 'other-income' | 'adjustments' | 'credits' | 'itemized';

export interface FormulaToken {
  type: 'text' | 'var';
  text?: string;
  varId?: string;
  label?: string;
  valueFormatted?: string;
  isEmpty?: boolean;
}

export interface CalcVariableContributor {
  label: string;
  sign: '+' | '-' | '×' | 'info';
  amount: number;
  amountFormatted: string;
  isSetUp: boolean;
  targetElementId: string;
  panelKey?: string;
  panelSection?: PanelSectionCategory;
}

export interface CalcVariableBreakdown {
  varId: string;
  label: string;
  totalValue: number;
  totalFormatted: string;
  isEmpty: boolean;
  contributors: CalcVariableContributor[];
}

export interface CalcLineItem {
  id: string;
  label: string;
  formLineLabel: string | null;
  isIntermediate?: boolean;
  generalTokens: FormulaToken[];
  pluggedTokens: FormulaToken[];
  resultFormatted: string;
  isEmpty?: boolean;
}

export interface CalcBlockDefinition {
  id: string;
  stepLabel: string;
  title: string;
  hasImpact: boolean;
  isOutput?: boolean;
  lines: CalcLineItem[];
  variables: Record<string, CalcVariableBreakdown>;
  sourceIds: string[];
}

export interface AutoPanelItem {
  id: string;
  section: PanelSectionCategory;
  state?: string;
  title: string;
  officialTitle: string;
  amount: number;
  formulaSummary: string;
  shortExplanation: string;
  sourceIds: string[];
  badgeLabel: string;
}


