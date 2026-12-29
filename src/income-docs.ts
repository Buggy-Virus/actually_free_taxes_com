/**
 * Income documents (WP-F4): what each box of an information return does on Form 1040 and its schedules. The engine
 * (src/tax-engine.ts) calls these functions and adds their results into the lines of the return.
 *
 * Every rule here was read in the official source for tax years 2024, 2025 and 2026 before it was written; the source
 * is named at each function. IRS PDFs were read from irs.gov/pub/irs-prior (2024, 2025), irs.gov/pub/irs-pdf (current
 * revision) and irs.gov/pub/irs-dft (2026 drafts) on 2026-11-29.
 */
import { dollarsAndCents } from './amount-text.js';
import { computeForm8829, hasForm8829Facts, Form8829Result } from './form8829.js';
import { CapitalAssetSale, CapitalGainFromAnotherForm, FilingStatus, Form1098, PriorYearDeductions, RecoveryResult, CapitalGainsInput, Form2441PartIII, Form8949Row, IncomeSource, PersonRole, RetirementDistribution, ScheduleBResult, ScheduleCBusiness, ScheduleCResult, ScheduleBRow, ScheduleDResult, SocialSecurityLumpSumYear, SocialSecurityResult, TaxYear, W2Data, W2Summary } from './types.js';

const r2 = (n: number): number => Math.round(n * 100) / 100;
const pos = (v: unknown): number => Math.max(0, Number(v) || 0);
const byPerson = (): Record<PersonRole, number> => ({ taxpayer: 0, spouse: 0 });

/**
 * W-2 box 12 codes. Descriptions as the General Instructions for Forms W-2 and W-3 (2024, 2025 and 2026) name them;
 * TA, TP and TT are new for 2026.
 */
export const W2_BOX12_CODES: Record<string, string> = {
  A: 'Uncollected social security or RRTA tax on tips',
  B: 'Uncollected Medicare tax on tips',
  C: 'Taxable cost of group-term life insurance over $50,000',
  D: 'Elective deferrals to a section 401(k) plan',
  E: 'Elective deferrals under a section 403(b) salary reduction agreement',
  F: 'Elective deferrals under a section 408(k)(6) salary reduction SEP',
  G: 'Elective deferrals and employer contributions to a section 457(b) plan',
  H: 'Elective deferrals to a section 501(c)(18)(D) plan',
  J: 'Nontaxable sick pay',
  K: '20% excise tax on excess golden parachute payments',
  L: 'Substantiated employee business expense reimbursements',
  M: 'Uncollected social security or RRTA tax on group-term life insurance over $50,000 (former employees)',
  N: 'Uncollected Medicare tax on group-term life insurance over $50,000 (former employees)',
  P: 'Excludable moving expense reimbursements (Armed Forces)',
  Q: 'Nontaxable combat pay',
  R: 'Employer contributions to an Archer MSA',
  S: 'Employee salary reduction contributions to a SIMPLE plan',
  T: 'Adoption benefits',
  V: 'Income from the exercise of nonstatutory stock options',
  W: 'Employer contributions to a health savings account (HSA)',
  Y: 'Deferrals under a section 409A nonqualified deferred compensation plan',
  Z: 'Income under a section 409A nonqualified deferred compensation plan',
  AA: 'Designated Roth contributions to a section 401(k) plan',
  BB: 'Designated Roth contributions to a section 403(b) plan',
  DD: 'Cost of employer-sponsored health coverage',
  EE: 'Designated Roth contributions to a governmental section 457(b) plan',
  FF: 'Permitted benefits under a QSEHRA',
  GG: 'Income from qualified equity grants under section 83(i)',
  HH: 'Aggregate deferrals under section 83(i) elections',
  II: 'Medicaid waiver payments excluded from gross income',
  TA: 'Employer contributions to a Trump account (2026)',
  TP: 'Total cash tips reported to the employer (2026)',
  TT: 'Total qualified overtime compensation (2026)',
};

/**
 * Form 8880 line 2 (2024, 2025, 2026 draft): "Elective deferrals (including designated Roth contributions ...) to a
 * 401(k), 403(b), governmental 457(b), SEP, SIMPLE, or the federal TSP" and contributions to a 501(c)(18)(D) plan,
 * which "may be shown in box 12". Code G can also include employer contributions, which do not count; the W-2 does
 * not separate them.
 */
export const ELECTIVE_DEFERRAL_CODES = ['D', 'E', 'F', 'G', 'H', 'S', 'AA', 'BB', 'EE'];

/** The box 12 entries of a W-2 (12a to 12d; returns saved before 12a had its own field use box12Code). */
export function w2Box12Entries(w: W2Data): { code: string; amount: number }[] {
  const raw: [string | undefined, number | undefined][] = [
    [w.box12aCode ?? w.box12Code, w.box12aAmount ?? w.box12Amount],
    [w.box12bCode, w.box12bAmount],
    [w.box12cCode, w.box12cAmount],
    [w.box12dCode, w.box12dAmount],
  ];
  return raw
    .map(([c, a]) => ({ code: (c || '').trim().toUpperCase(), amount: pos(a) }))
    .filter(e => e.code !== '' && e.amount > 0);
}

/**
 * The W-2 boxes beyond wages and withholding, and what each does on the return. Sources read 2026-11-29:
 * - General Instructions for Forms W-2 and W-3 (2024, 2025, 2026): box 7, 10, 12 codes, 13 and 14.
 * - Form 1040 instructions (2024, 2025, 2026 draft): line 1a ("Statutory employees report the amount shown in box 1 of
 *   Form W-2 on a Schedule C"), line 1e (Form 2441 line 26), line 1i; Schedule 2 line 13 ("Uncollected social security
 *   and Medicare or RRTA tax on tips or group-term life insurance ... box 12 of Form W-2 with codes A and B or M and
 *   N"), line 17h (code Z: "The tax is 20% of the amount required to be included in income plus an interest amount
 *   determined under section 409A(a)(1)(B)(ii)"), line 17k (code K: "This tax should be shown in box 12 of Form W-2 with
 *   code K").
 * - Schedule SE (2025) line 8a: "Total social security wages and tips (total of boxes 3 and 7 on Form(s) W-2)".
 * - Instructions for Schedule C (2025): statutory employees enter box 1 on line 1 and "do not report this amount on
 *   Schedule SE (Form 1040), line 2"; Instructions for Form 8995 (2025): box 1 wages "aren't QBI" except where the
 *   "Statutory Employee" box is checked.
 * - Schedule 8812 instructions (2025), Additional Medicare Tax and RRTA Tax Worksheet lines 8 and 9 (tier 1 and Medicare
 *   tax from box 14); Form 8959 (2024, 2025, 2026 draft) line 14 (RRTA compensation and tips from box 14) and line 23
 *   (Additional Medicare Tax withheld on RRTA compensation from box 14).
 */
export function summarizeW2s(w2s: W2Data[], ownerOf: (w: W2Data) => PersonRole): W2Summary {
  const s: W2Summary = {
    line1a: 0,
    statutoryWages: byPerson(),
    electiveDeferrals: byPerson(),
    uncollectedTax: 0,
    goldenParachuteExcise: 0,
    section409AIncome: 0,
    section409ATax: 0,
    employerHsa: byPerson(),
    adoptionBenefits: 0,
    medicaidWaiverPayments: 0,
    reportedTips: byPerson(),
    qualifiedOvertime: byPerson(),
    combatPay: byPerson(),
    dependentCareBenefits: byPerson(),
    retirementPlan: { taxpayer: false, spouse: false },
    socialSecurityTips: byPerson(),
    rrtaCompensation: 0,
    rrtaCompensationBy: byPerson(),
    rrtaTier1Tax: 0,
    rrtaMedicareTax: 0,
    rrtaAdditionalMedicareWithheld: 0,
    box12ByCode: {},
  };
  w2s.forEach(w => {
    const who = ownerOf(w);
    const box1 = Number(w.box1) || 0;
    if (w.box13Statutory) s.statutoryWages[who] += box1;
    else s.line1a += box1;
    if (w.box13Retirement) s.retirementPlan[who] = true;
    s.dependentCareBenefits[who] += pos(w.box10);
    s.socialSecurityTips[who] += pos(w.box7);
    w2Box12Entries(w).forEach(({ code, amount }) => {
      s.box12ByCode[code] = r2((s.box12ByCode[code] || 0) + amount);
      if (ELECTIVE_DEFERRAL_CODES.includes(code)) s.electiveDeferrals[who] += amount;
      else if (code === 'A' || code === 'B' || code === 'M' || code === 'N') s.uncollectedTax += amount;
      else if (code === 'K') s.goldenParachuteExcise += amount;
      else if (code === 'Z') s.section409AIncome += amount;
      else if (code === 'W') s.employerHsa[who] += amount;
      else if (code === 'T') s.adoptionBenefits += amount;
      else if (code === 'Q') s.combatPay[who] += amount;
      else if (code === 'II') s.medicaidWaiverPayments += amount;
      else if (code === 'TP') s.reportedTips[who] += amount;
      else if (code === 'TT') s.qualifiedOvertime[who] += amount;
    });
    (w.box14Items || []).forEach(item => {
      const amt = pos(item.amount);
      if (item.kind === 'rrta_compensation') { s.rrtaCompensation += amt; s.rrtaCompensationBy[who] += amt; }
      else if (item.kind === 'rrta_tier1') s.rrtaTier1Tax += amt;
      else if (item.kind === 'rrta_medicare') s.rrtaMedicareTax += amt;
      else if (item.kind === 'rrta_additional_medicare') s.rrtaAdditionalMedicareWithheld += amt;
    });
  });
  s.line1a = r2(s.line1a);
  s.uncollectedTax = r2(s.uncollectedTax);
  s.goldenParachuteExcise = r2(s.goldenParachuteExcise);
  s.section409AIncome = r2(s.section409AIncome);
  s.section409ATax = r2(s.section409AIncome * 0.20);
  return s;
}

export interface Form2441PartIIIInput {
  year: TaxYear;
  /** Box 10 of every W-2 (line 12). */
  benefits: number;
  /** Line 12 also: benefits from your own sole proprietorship's or partnership's plan, which are line 22 (WP-F7). */
  ownBusinessBenefits?: number;
  /** Line 13: last year's benefits carried forward and used in the grace period this year (WP-F7). */
  gracePeriodBenefitsUsed?: number;
  /** Line 14: benefits on line 12 forfeited or carried forward to next year (WP-F7). */
  forfeitedOrCarriedForward?: number;
  /** Line 21: a lower maximum set by your dependent care plan (WP-F7). */
  planMaximumExclusion?: number;
  /** Line 16: qualified expenses incurred in the year (the Form 2441 expense input). */
  expensesIncurred: number;
  /** Line 18 and line 19 (already chosen for the filing status). */
  earnedIncomeYou: number;
  earnedIncomeLine19: number;
  /** Married filing separately and required to enter the spouse's earned income on line 19. */
  mfsSpouseLine19: boolean;
  qualifyingPersons: number;
}

/**
 * Form 2441 Part III, lines 12 to 31, as printed on the 2024 and 2025 forms and the 2026 draft (read 2026-11-29).
 * Line 21 is $5,000 ($2,500 married filing separately when the spouse's earned income goes on line 19) for 2024 and
 * 2025, and $7,500 ($3,750) from 2026 ("The maximum amount is increased to $7,500 (previously $5,000)", 2026 draft
 * instructions). Line 12 adds benefits from your own sole proprietorship's or partnership's plan ("If you were
 * self-employed or a partner, include amounts you received under a dependent care assistance program from your sole
 * proprietorship or partnership"), which are also line 22; line 13 is the grace-period amount carried forward from last
 * year and used this year; line 14 the amounts on line 12 forfeited or carried forward; line 21 "Don't enter more than
 * the maximum amount allowed under your dependent care plan" (2024, 2025, 2026 instructions, read 2026-12-18; WP-F7).
 */
export function computeForm2441PartIII(inp: Form2441PartIIIInput): Form2441PartIII {
  const L: Record<string, number> = {};
  const ownBusiness = pos(inp.ownBusinessBenefits);
  L['12'] = r2(inp.benefits + ownBusiness);
  L['13'] = r2(pos(inp.gracePeriodBenefitsUsed));
  L['14'] = r2(pos(inp.forfeitedOrCarriedForward));
  L['15'] = r2(L['12'] + L['13'] - L['14']);
  L['16'] = r2(pos(inp.expensesIncurred));
  L['17'] = Math.min(L['15'], L['16']);
  L['18'] = r2(Math.max(0, inp.earnedIncomeYou));
  L['19'] = r2(Math.max(0, inp.earnedIncomeLine19));
  L['20'] = Math.max(0, Math.min(L['17'], L['18'], L['19']));
  const cap = inp.year >= 2026 ? 7500 : 5000;
  const statutoryMax = inp.mfsSpouseLine19 ? cap / 2 : cap;
  const planMax = inp.planMaximumExclusion === undefined || inp.planMaximumExclusion === null || String(inp.planMaximumExclusion) === '' ? statutoryMax : pos(inp.planMaximumExclusion);
  L['21'] = Math.min(statutoryMax, planMax);
  L['22'] = r2(ownBusiness);
  L['23'] = r2(L['15'] - L['22']);
  L['24'] = Math.min(L['20'], L['21'], L['22']);
  L['25'] = Math.max(0, Math.min(L['20'], L['21']) - L['24']);
  L['26'] = r2(Math.max(0, L['23'] - L['25']));
  L['27'] = inp.qualifyingPersons >= 2 ? 6000 : (inp.qualifyingPersons === 1 ? 3000 : 0);
  L['28'] = r2(L['24'] + L['25']);
  L['29'] = Math.max(0, L['27'] - L['28']);
  // Line 30: "Complete line 2 on page 1 of this form. Don't include in column (d) any benefits shown on line 28 above."
  L['30'] = r2(Math.max(0, L['16'] - L['28']));
  L['31'] = L['29'] > 0 ? Math.min(L['29'], L['30']) : 0;
  return { lines: L, taxableBenefits: L['26'], line31: L['31'] };
}

/** What one Form 1099-INT puts on the return. */
export interface InterestForm {
  /** Schedule B line 1 entry for this payer: box 1 + box 3 + box 10. */
  line1: number;
  /** Subtractions under the line 1 subtotal: nominee, accrued interest, ABP (boxes 11 and 12). */
  nominee: number;
  accrued: number;
  bondPremium: number;
  /** Taxable interest from this form (its share of Schedule B line 2), not below zero. */
  taxable: number;
  /** Form 1040 line 2a: box 8 less box 13. */
  taxExempt: number;
  /** Schedule 1 line 18: box 2. */
  earlyWithdrawalPenalty: number;
  /** Box 6 (Schedule 3 line 1) and box 9 (Form 6251 line 2g). */
  foreignTax: number;
  privateActivityBond: number;
}

/**
 * One Form 1099-INT. Sources read 2026-11-29: Form 1099-INT (Rev. January 2024, the revision used for 2024 through
 * 2026) Instructions for Recipient, boxes 1-13; Instructions for Schedule B for 2024, 2025 and 2026: line 1 includes
 * U.S. savings bond interest and accrued market discount that is includible; nominee distributions, accrued interest
 * and the "ABP Adjustment" are subtracted below the line 1 subtotal; Form 1040 instructions (2024, 2025, 2026 draft)
 * line 2a: tax-exempt interest net of the amortized premium on a tax-exempt bond.
 * - Box 3 is "not included in box 1" and is taxable federally ("This interest is exempt from state and local income
 *   taxes"). Box 10 shows market discount only when the election under section 1278(b) to include it as it accrues was
 *   made, so it is included. Box 11 / 12 is the premium amortization when the payer reports gross interest; when the
 *   payer reports a net amount, the box is blank and nothing is subtracted.
 */
export function interestFromForm(s: IncomeSource): InterestForm {
  const box1 = pos(s.amount);
  const line1 = r2(box1 + pos(s.treasuryInterest) + pos(s.marketDiscount));
  const nominee = pos(s.nomineeAmount);
  const accrued = pos(s.accruedInterestPaid);
  const bondPremium = r2(pos(s.bondPremium) + pos(s.treasuryBondPremium));
  return {
    line1,
    nominee,
    accrued,
    bondPremium,
    taxable: r2(Math.max(0, line1 - nominee - accrued - bondPremium)),
    taxExempt: r2(Math.max(0, pos(s.taxExemptInterest) - pos(s.taxExemptBondPremium))),
    earlyWithdrawalPenalty: pos(s.earlyWithdrawalPenalty),
    foreignTax: pos(s.foreignTaxPaid),
    privateActivityBond: pos(s.privateActivityBondInterest),
  };
}

/**
 * Schedule B Parts I and II from the 1099-INT and 1099-DIV forms and the plain interest amount (interest not entered
 * form by form). Instructions for Schedule B (2024, 2025, 2026): file it if taxable interest or ordinary dividends are
 * over $1,500, or you report accrued interest, an ABP adjustment, or amounts received as a nominee (the other triggers,
 * seller-financed mortgage interest, OID adjustments and foreign accounts, have no inputs). Line 3 is the savings bond
 * interest exclusion of Form 8815 (src/form8815.ts), which also makes Schedule B required.
 */
export function buildScheduleB(sources: IncomeSource[], plainInterest: number, dividendsOf: (s: IncomeSource) => { line5: number; nominee: number }, savingsBondExclusion = 0): ScheduleBResult {
  const line1: ScheduleBRow[] = [];
  const adj = { nominee: 0, accrued: 0, abp: 0 };
  if (plainInterest !== 0) line1.push({ payer: 'Interest (not entered form by form)', amount: r2(plainInterest) });
  const line5: ScheduleBRow[] = [];
  let divNominee = 0;
  let line2Total = plainInterest;
  sources.forEach(s => {
    if (s.type === '1099-INT') {
      const f = interestFromForm(s);
      line1.push({ payer: s.payer || 'Payer', amount: f.line1 });
      adj.nominee += f.nominee;
      adj.accrued += f.accrued;
      adj.abp += f.bondPremium;
      line2Total += f.taxable;
    } else if (s.type === '1099-DIV') {
      const d = dividendsOf(s);
      line5.push({ payer: s.payer || 'Payer', amount: d.line5 });
      divNominee += d.nominee;
    }
  });
  const line1Subtotal = r2(line1.reduce((t, r) => t + r.amount, 0));
  const line1Adjustments: ScheduleBRow[] = [];
  if (adj.nominee > 0) line1Adjustments.push({ payer: 'Nominee Distribution', amount: r2(adj.nominee) });
  if (adj.accrued > 0) line1Adjustments.push({ payer: 'Accrued Interest', amount: r2(adj.accrued) });
  if (adj.abp > 0) line1Adjustments.push({ payer: 'ABP Adjustment', amount: r2(adj.abp) });
  const line2 = r2(line2Total);
  const line3 = r2(savingsBondExclusion);
  const line4 = r2(line2 - line3);
  const line5Subtotal = r2(line5.reduce((t, r) => t + r.amount, 0));
  const line5Adjustments: ScheduleBRow[] = divNominee > 0 ? [{ payer: 'Nominee Distribution', amount: r2(divNominee) }] : [];
  const line6 = r2(Math.max(0, line5Subtotal - divNominee));
  const reasons: string[] = [];
  if (line4 > 1500) reasons.push('Taxable interest is over $1,500.');
  if (line6 > 1500) reasons.push('Ordinary dividends are over $1,500.');
  if (line3 > 0) reasons.push('You exclude savings bond interest with Form 8815.');
  if (adj.accrued > 0) reasons.push('You have accrued interest from a bond.');
  if (adj.abp > 0) reasons.push('You report less interest than a Form 1099 shows because of amortizable bond premium.');
  if (adj.nominee > 0 || divNominee > 0) reasons.push('You received interest or dividends as a nominee.');
  return { line1, line1Subtotal, line1Adjustments, line2, line3, line4, line5, line5Subtotal, line5Adjustments, line6, required: reasons.length > 0, reasons };
}

/** What one Form 1099-DIV puts on the return. */
export interface DividendForm {
  /** Schedule B line 5 entry (box 1a) and the nominee subtraction. */
  line5: number;
  nominee: number;
  /** Ordinary dividends on line 3b (box 1a less the nominee part) and qualified dividends on line 3a. */
  ordinary: number;
  qualified: number;
  /**
   * Box 2a (Schedule D line 13), 2b (Unrecaptured Section 1250 Gain Worksheet line 11), 2d (28% Rate Gain Worksheet
   * line 4), 2c (section 1202 gain, recorded).
   */
  capitalGainDistributions: number;
  unrecaptured1250: number;
  collectibles: number;
  section1202: number;
  /** Box 5 (Form 8995 line 6), box 7 (Schedule 3 line 1), box 12 (line 2a), box 13 (Form 6251 line 2g). */
  section199a: number;
  foreignTax: number;
  exemptInterest: number;
  privateActivityBond: number;
}

/**
 * One Form 1099-DIV. Sources read 2026-11-29: Form 1099-DIV (Rev. January 2024, used for 2024 through 2026)
 * Instructions for Recipient, boxes 1a-13 and Nominees; Form 1040 instructions (2024, 2025, 2026 draft) lines 2a, 3a,
 * 3b and 7; Instructions for Schedule B (2024, 2025, 2026) line 5 and its nominee subtraction; Schedule D instructions
 * (2024, 2025) line 13. Box 3 (return of capital) and boxes 9-10 (liquidation distributions) reduce basis and are not
 * income until the basis is used up, which is then reported as a sale on Form 8949. Boxes 2b, 2c and 2d are parts of
 * box 2a; box 13 is part of box 12; box 5 and box 1b are parts of box 1a.
 */
export function dividendFromForm(s: IncomeSource): DividendForm {
  const line5 = pos(s.amount);
  const nominee = Math.min(line5, pos(s.nomineeAmount));
  const ordinary = r2(line5 - nominee);
  const capitalGainDistributions = pos(s.capitalGainDistributions);
  return {
    line5,
    nominee,
    ordinary,
    qualified: Math.min(ordinary, pos(s.qualifiedDividends)),
    capitalGainDistributions,
    unrecaptured1250: Math.min(capitalGainDistributions, pos(s.unrecaptured1250Distributions)),
    collectibles: Math.min(capitalGainDistributions, pos(s.collectiblesDistributions)),
    section1202: Math.min(capitalGainDistributions, pos(s.section1202Gain)),
    section199a: Math.min(ordinary, pos(s.section199aDividends)),
    foreignTax: pos(s.foreignTaxPaid),
    exemptInterest: pos(s.exemptInterestDividends),
    privateActivityBond: Math.min(pos(s.exemptInterestDividends), pos(s.privateActivityBondInterest)),
  };
}

/**
 * Qualified charitable distribution limit per person: "your total QCDs for the year can't be more than" $105,000 (2024),
 * $108,000 (2025) and $111,000 (2026 draft), Form 1040 instructions lines 4a and 4b, Exception 3.
 */
export const QCD_LIMIT: Record<TaxYear, number> = { 2024: 105000, 2025: 108000, 2026: 111000 };

/**
 * Simplified Method Worksheet (Form 1040 instructions lines 5a and 5b, 2024, 2025 and 2026 draft; Pub. 575 Worksheet A).
 * Table 1 by age at the annuity starting date, before November 19, 1996 / after November 18, 1996: 55 or under 300 /
 * 360, 56-60 260 / 310, 61-65 240 / 260, 66-70 170 / 210, 71 or older 120 / 160. Table 2 (start after 1997, payments
 * for your life and your beneficiary's) by combined ages: 110 or under 410, 111-120 360, 121-130 310, 131-140 260, 141
 * or older 210. For a start before 1987, line 5 goes straight to line 8 (no recovery limit).
 */
export function simplifiedMethod(inp: { payments: number; cost: number; startDate?: string; age?: number; combinedAges?: number; months: number; recovered: number }): Record<string, number> {
  const L: Record<string, number> = {};
  L['1'] = r2(inp.payments);
  L['2'] = r2(inp.cost);
  const start = inp.startDate || '';
  const after1996 = start === '' || start > '1996-11-18';
  const after1997 = start === '' || start >= '1998-01-01';
  const before1987 = start !== '' && start < '1987-01-01';
  if (after1997 && (Number(inp.combinedAges) || 0) > 0) {
    const c = Number(inp.combinedAges);
    L['3'] = c <= 110 ? 410 : c <= 120 ? 360 : c <= 130 ? 310 : c <= 140 ? 260 : 210;
  } else {
    const a = Number(inp.age) || 0;
    const row = a <= 55 ? 0 : a <= 60 ? 1 : a <= 65 ? 2 : a <= 70 ? 3 : 4;
    L['3'] = (after1996 ? [360, 310, 260, 210, 160] : [300, 260, 240, 170, 120])[row];
  }
  L['4'] = r2(L['2'] / L['3']);
  L['5'] = r2(L['4'] * Math.max(0, Math.min(12, Number(inp.months) || 0)));
  if (before1987) {
    L['8'] = L['5'];
  } else {
    L['6'] = r2(pos(inp.recovered));
    L['7'] = r2(Math.max(0, L['2'] - L['6']));
    L['8'] = Math.min(L['5'], L['7']);
  }
  L['9'] = r2(Math.max(0, L['1'] - L['8']));
  if (!before1987) {
    L['10'] = r2(L['6'] + L['8']);
    L['11'] = r2(Math.max(0, L['2'] - L['10']));
  }
  return L;
}

/**
 * One Form 1099-R. Sources read 2026-11-29: Form 1099-R for 2024, 2025 and the 2026 revision, Instructions for
 * Recipient (boxes 1, 2a, 2b, 5, 7 and the distribution code list); Form 1040 instructions (2024, 2025, 2026 draft)
 * lines 4a-4c (fully taxable IRA distributions; Exception 1 rollovers; Exception 2 Form 8606, with code Q and code T
 * after the five-year Roth contribution entering -0-; Exception 3 QCDs), lines 5a-5c (fully and partially taxable
 * pensions, the Simplified Method, rollovers: box 1 less box 5 less the rollover) and Schedule 2 line 8 (code 1: "multiply
 * the taxable amount of the distribution by 10%" without Form 5329). Box 2a for a direct rollover (code G or H) is zero
 * unless the rollover went to a Roth account, and that amount is used.
 *
 * Not modeled here (the box 2a figure is used, with a note): Form 8606 for traditional IRA basis and for Roth IRA
 * distributions with code J or T before the five-year point; Form 5329 exceptions and the 25% SIMPLE
 * rate (code S); the $3,000 retired public safety officer exclusion.
 */
/** Most a retired public safety officer can exclude for insurance premiums in a year (IRC 402(l)(2); Form 1040
 * instructions 2024-2026, lines 5a and 5b: "the smaller of the amount of the premiums paid or $3,000"). */
export const PUBLIC_SAFETY_OFFICER_EXCLUSION_LIMIT = 3000;

export function retirementFromForm(s: IncomeSource, year: TaxYear, owner: PersonRole, qcdRoom: number, publicSafetyOfficerRoom = 0): RetirementDistribution {
  const notes: string[] = [];
  const legacy = s.grossDistribution === undefined;
  const box2a = pos(s.amount);
  const gross = legacy ? box2a : pos(s.grossDistribution);
  const codes = String(s.distributionCode || '').toUpperCase().replace(/[^0-9A-Z]/g, '').split('');
  // Returns saved before box 7 had a field: the "code 1" checkbox stands for code 1.
  if (s.earlyDistributionPenalty && codes.length === 0) codes.push('1');
  const has = (c: string) => codes.includes(c);
  const rothIra = has('J') || has('Q') || has('T');
  const out: RetirementDistribution = {
    id: s.id, payer: s.payer || 'Payer', owner, line: (s.iraSepSimple || rothIra) ? 'ira' : 'pension',
    gross, taxable: 0, codes, rolledOver: 0, qcd: 0, additionalTax: 0, notes,
  };
  if (has('6') || has('W')) {
    // "You need not report these amounts on your tax return."
    out.line = 'none';
    out.gross = 0;
    return out;
  }
  let taxable: number;
  if (has('G') || has('H')) {
    taxable = box2a; // direct rollover: zero unless rolled into a Roth account
  } else if (has('Q')) {
    taxable = 0; // qualified Roth IRA distribution
  } else if (has('T') && s.rothFiveYearMet) {
    taxable = 0;
  } else if (s.taxableNotDetermined && box2a === 0) {
    const cost = pos(s.costInPlan);
    if (out.line === 'pension' && cost > 0) {
      out.simplifiedMethod = simplifiedMethod({
        payments: gross, cost, startDate: s.annuityStartDate, age: s.ageAtAnnuityStart,
        combinedAges: s.combinedAgesAtAnnuityStart, months: Number(s.monthsPaid) || 0, recovered: pos(s.previouslyRecovered),
      });
      taxable = out.simplifiedMethod['9'];
    } else if (out.line === 'pension') {
      taxable = r2(Math.max(0, gross - pos(s.employeeContributions)));
      notes.push('Taxable amount not determined by the payer: box 1 less box 5 is used. Enter your cost in the plan to use the Simplified Method.');
    } else {
      taxable = gross;
      if (rothIra) notes.push('Roth IRA distribution: the taxable part is figured on Form 8606 Part III, which is not modeled; the whole distribution is treated as taxable.');
    }
  } else {
    taxable = box2a;
    if (has('J') || has('T')) notes.push('Roth IRA distribution before the five-year point: Form 8606 Part III figures the taxable part; box 2a is used.');
  }
  // Exception 1 (IRA) / lines 5a-5b rollovers: subtract the part rolled over within 60 days.
  const rolled = Math.min(taxable, pos(s.rolledOver));
  taxable = r2(taxable - rolled);
  out.rolledOver = rolled;
  // Exception 3: QCDs from an IRA, up to the yearly limit per person, and only out of the taxable amount.
  if (out.line === 'ira' && !rothIra) {
    const want = has('Y') && s.qcdAmount === undefined ? gross : pos(s.qcdAmount);
    const qcd = Math.min(want, taxable, Math.max(0, qcdRoom));
    if (qcd < want) notes.push(`QCD limited to the $${QCD_LIMIT[year].toLocaleString('en-US')} yearly limit and to the taxable amount.`);
    out.qcd = r2(qcd);
    taxable = r2(taxable - qcd);
  }
  // Lines 5a-5b, Insurance Premiums for Retired Public Safety Officers: the premiums paid from a governmental plan's
  // distribution are excluded up to $3,000 for the person, and "only for amounts that would otherwise be included in
  // your income".
  if (out.line === 'pension' && pos(s.publicSafetyOfficerPremiums) > 0) {
    const excluded = r2(Math.min(pos(s.publicSafetyOfficerPremiums), taxable, Math.max(0, publicSafetyOfficerRoom)));
    out.publicSafetyOfficerExclusion = excluded;
    taxable = r2(taxable - excluded);
    notes.push(`Retired public safety officer premiums: ${excluded.toLocaleString('en-US')} excluded (line 5c box 2, "PSO"). The excluded premiums can't also be a medical expense deduction.`);
  }
  out.taxable = taxable;
  if (has('1')) out.additionalTax = r2(taxable * 0.10);
  // Codes 1, J and S: the additional tax and its exceptions are on Form 5329 (src/form5329.ts); additionalTax stays the
  // plain 10% for code 1 that may go on Schedule 2 without the form.
  if (has('A')) notes.push('Code A: you may be able to pay less with the 10-year tax option. See the Lump-Sum Pension Payment panel (Form 4972).');
  return out;
}

/**
 * Holding period (Pub. 550, 2025): "begin counting on the date after the day you acquired the property. The day you
 * disposed of the property is part of your holding period", and more than 1 year is long-term (bought January 31,
 * 2024 and sold January 29, 2025 is short-term). Inherited property is long-term (Form 8949 instructions: Part II,
 * "INHERITED" in column (b)). Without both dates the 1099-B box 2 term is used, and short-term when that is missing.
 */
export function saleTerm(sale: CapitalAssetSale): 'short' | 'long' {
  if (sale.inherited) return 'long';
  const a = /^(\d{4})-(\d{2})-(\d{2})$/.exec(sale.dateAcquired || '');
  const d = /^\d{4}-\d{2}-\d{2}$/.test(sale.dateSold || '') ? sale.dateSold as string : '';
  if (a && d) {
    const md = a[2] + '-' + a[3] === '02-29' ? '02-28' : a[2] + '-' + a[3];
    const anniversary = `${Number(a[1]) + 1}-${md}`;
    return d > anniversary ? 'long' : 'short';
  }
  return sale.term === 'long' ? 'long' : 'short';
}

/**
 * Form 8949 box for a sale (Form 8949 for 2024; 2025 and the 2026 draft add G, H and I / J, K and L for Form 1099-DA):
 * A / D 1099-B with basis reported to the IRS, B / E 1099-B without, C / F no 1099-B (other than digital assets from
 * 2025), G / J 1099-DA with basis reported, H / K 1099-DA without, I / L digital assets with no form. 2024 has no 1099-DA
 * boxes: those sales use A-C and D-F.
 */
export function form8949Box(sale: CapitalAssetSale, term: 'short' | 'long', year: TaxYear): string {
  const on = sale.reportedOn || '1099-B';
  const digitalBoxes = year >= 2025;
  let i: number; // 0, 1, 2 within the group of three
  let digital = false;
  if (on === 'none') {
    i = 2;
    digital = !!sale.digitalAsset && digitalBoxes;
  } else {
    i = sale.basisReported ? 0 : 1;
    digital = on === '1099-DA' && digitalBoxes;
  }
  const groups = term === 'short' ? (digital ? 'GHI' : 'ABC') : (digital ? 'JKL' : 'DEF');
  return groups[i];
}

export interface ScheduleDInput {
  year: TaxYear;
  sales: CapitalAssetSale[];
  legacy?: CapitalGainsInput;
  /** Schedule D line 13 (1099-DIV box 2a) and the 25% / 28% parts of it (boxes 2b, 2d). */
  capitalGainDistributions: number;
  distributionUnrecaptured1250: number;
  distributionCollectibles: number;
  /** Form 4684 line 15, a net gain on personal-use property: lines 4 and 11 (WP-F8). */
  casualtyShortTermGain?: number;
  casualtyLongTermGain?: number;
  /** Form 4797: the long-term gain for line 11, and Unrecaptured Section 1250 Gain Worksheet lines 1-9 and 10 (WP-F8). */
  form4797LongTermGain?: number;
  unrecaptured1250WorksheetLines1To9?: Record<string, number>;
  /** Gains from Forms 2439, 6252, 6781, 8824 and Schedules K-1, and the 1250 worksheet's line 10 (WP-F8). */
  gainsFromOtherForms?: CapitalGainFromAnotherForm[];
  partnershipInterestUnrecaptured1250Gain?: number;
}

/** Net gain of one row that is not on Form 8949, after its section 1202 exclusion. Form 2439 has long-term gain only. */
function netOfGainFromAnotherForm(row: CapitalGainFromAnotherForm): { short: number; long: number; exclusion: number } {
  const long = Number(row.longTermGain) || 0;
  const exclusion = Math.min(pos(row.smallBusinessStockExclusion), Math.max(0, long));
  return { short: row.reportedOnForm === 'form2439' ? 0 : Number(row.shortTermGain) || 0, long, exclusion };
}

/** Net gain of the rows that are not on Form 8949, for states that add up gains or divide them between spouses. */
export function capitalGainsFromOtherFormsByTerm(rows: CapitalGainFromAnotherForm[] | undefined, owner?: PersonRole): { short: number; long: number; exclusion: number } {
  const total = { short: 0, long: 0, exclusion: 0 };
  (rows || []).filter(row => !owner || (row.owner === 'spouse' ? 'spouse' : 'taxpayer') === owner).forEach(row => {
    const net = netOfGainFromAnotherForm(row);
    total.short += net.short; total.long += net.long - net.exclusion; total.exclusion += net.exclusion;
  });
  return { short: r2(total.short), long: r2(total.long), exclusion: r2(total.exclusion) };
}

/** 28% Rate Gain Worksheet line 2: all of a 50% exclusion, 2/3 of a 60% one, 1/3 of a 75% one, nothing of a 100% one. */
function smallBusinessStockExclusionTaxedAt28Percent(exclusion: number, percent: unknown): number {
  return exclusion * (({ 50: 1, 60: 2 / 3, 75: 1 / 3 } as Record<string, number>)[String(percent || '')] || 0);
}

/**
 * Form 8949 and Schedule D lines 1a-16, 18 and 19, and the line 21 loss limit is applied by the caller. Sources read
 * 2026-11-29: Schedule D (2024, 2025, 2026 draft) Parts I-III; Instructions for Schedule D (2024, 2025): lines 1a and 8a
 * (aggregate totals for 1099-B / 1099-DA sales with basis reported and no adjustments, except collectibles), lines 6
 * and 14 (carryovers), 28% Rate Gain Worksheet lines 1-7, Unrecaptured Section 1250 Gain Worksheet lines 10-18; Form
 * 8949 (2024, 2025, 2026 draft) columns (a)-(h) and boxes A-L; Instructions for Form 8949 (2025) codes W (wash sale,
 * box 1g) and the column (g) sign rule.
 *
 * Totals typed without sale detail (the older inputs) are kept as one short-term and one long-term figure; the older
 * typed 28% and 25% gains enter the worksheets as their line 1 and line 12 amounts.
 */
export function computeScheduleD(inp: ScheduleDInput): ScheduleDResult {
  const L: Record<string, number> = {};
  const rows: Form8949Row[] = inp.sales.map(sale => {
    const term = saleTerm(sale);
    const codes: string[] = [];
    let adjustment = 0;
    const wash = pos(sale.washSaleLossDisallowed);
    if (wash > 0) { codes.push('W'); adjustment += wash; }
    const other = Number(sale.adjustmentAmount) || 0;
    const otherCode = String(sale.adjustmentCode || '').toUpperCase().replace(/[^A-Z]/g, '');
    if (other !== 0 || otherCode) { if (otherCode) codes.push(otherCode); adjustment += other; }
    const proceeds = r2(Number(sale.proceeds) || 0);
    const basis = r2(Number(sale.costBasis) || 0);
    return {
      id: sale.id, description: sale.description || 'Sale', box: form8949Box(sale, term, inp.year), term,
      proceeds, basis, adjustmentCodes: codes.join(''), adjustment: r2(adjustment),
      gain: r2(proceeds - basis + adjustment), collectibles: !!sale.collectibles,
    };
  });
  const sum = (f: (r: Form8949Row) => boolean) => r2(rows.filter(f).reduce((t, r) => t + r.gain, 0));
  const otherForms = (inp.gainsFromOtherForms || []).map(row => ({ row, net: netOfGainFromAnotherForm(row), fromK1: row.reportedOnForm === 'k1PartnershipOrSCorporation' || row.reportedOnForm === 'k1EstateOrTrust' }));
  const sumOther = (f: (r: typeof otherForms[number]) => number) => r2(otherForms.reduce((t, r) => t + f(r), 0));
  const excludedSmallBusinessStockGains = [
    ...inp.sales.filter(s => String(s.adjustmentCode || '').toUpperCase().includes('Q')).map(s => ({ exclusion: pos(-(Number(s.adjustmentAmount) || 0)), percent: s.smallBusinessStockExclusionPercent })),
    ...otherForms.map(({ row, net }) => ({ exclusion: net.exclusion, percent: row.smallBusinessStockExclusionPercent })),
  ].filter(x => x.exclusion > 0);
  const onLine1a8a = (r: Form8949Row) => (r.box === 'A' || r.box === 'G' || r.box === 'D' || r.box === 'J') && r.adjustment === 0 && !r.collectibles;
  L['1a'] = sum(r => r.term === 'short' && onLine1a8a(r));
  L['1b'] = sum(r => (r.box === 'A' || r.box === 'G') && !onLine1a8a(r));
  L['2'] = sum(r => r.box === 'B' || r.box === 'H');
  L['3'] = sum(r => r.box === 'C' || r.box === 'I');
  L['4'] = r2((inp.casualtyShortTermGain || 0) + sumOther(r => r.fromK1 ? 0 : r.net.short));
  L['5'] = sumOther(r => r.fromK1 ? r.net.short : 0);
  const legacyCarry = pos(inp.legacy?.carryoverLoss);
  L['6'] = -r2(pos(inp.legacy?.shortTermCarryover) + legacyCarry);
  L['legacyShortTerm'] = r2(Number(inp.legacy?.shortTerm) || 0);
  L['7'] = r2(L['1a'] + L['1b'] + L['2'] + L['3'] + L['4'] + L['5'] + L['6'] + L['legacyShortTerm']);
  L['8a'] = sum(r => r.term === 'long' && onLine1a8a(r));
  L['8b'] = sum(r => (r.box === 'D' || r.box === 'J') && !onLine1a8a(r));
  L['9'] = sum(r => r.box === 'E' || r.box === 'K');
  // A section 1202 exclusion on a gain from another form is its own Form 8949 row, code Q, with only column (g).
  L['10'] = r2(sum(r => r.box === 'F' || r.box === 'L') - sumOther(r => r.net.exclusion));
  L['11'] = r2((inp.form4797LongTermGain || 0) + (inp.casualtyLongTermGain || 0) + sumOther(r => r.fromK1 ? 0 : r.net.long));
  L['12'] = sumOther(r => r.fromK1 ? r.net.long : 0);
  L['13'] = r2(inp.capitalGainDistributions);
  L['14'] = -r2(pos(inp.legacy?.longTermCarryover));
  L['legacyLongTerm'] = r2(Number(inp.legacy?.longTerm) || 0);
  L['15'] = r2(L['8a'] + L['8b'] + L['9'] + L['10'] + L['11'] + L['12'] + L['13'] + L['14'] + L['legacyLongTerm']);
  L['16'] = r2(L['7'] + L['15']);

  // 28% Rate Gain Worksheet (line 18).
  const W: Record<string, number> = {};
  W['1'] = r2(sum(r => r.term === 'long' && r.collectibles) + pos(inp.legacy?.collectiblesGain));
  const reportedByPayer = (r: typeof otherForms[number]) => r.fromK1 || r.row.reportedOnForm === 'form2439';
  W['2'] = r2(excludedSmallBusinessStockGains.reduce((t, x) => t + smallBusinessStockExclusionTaxedAt28Percent(x.exclusion, x.percent), 0));
  W['3'] = sumOther(r => reportedByPayer(r) ? 0 : Number(r.row.collectiblesGain) || 0);
  W['4'] = r2(inp.distributionCollectibles + sumOther(r => reportedByPayer(r) ? Number(r.row.collectiblesGain) || 0 : 0));
  W['5'] = L['14'];
  W['6'] = Math.min(0, L['7']);
  W['7'] = r2(Math.max(0, W['1'] + W['2'] + W['3'] + W['4'] + W['5'] + W['6']));
  // Unrecaptured Section 1250 Gain Worksheet (line 19). Lines 1-9 are from Form 4797.
  // Line 5 (partnerships and S corporations) is reached only with a gain on Form 4797 line 7, so a row's amount for one
  // goes on line 12, where nothing limits it to the section 1231 gain.
  const U: Record<string, number> = { ...(inp.unrecaptured1250WorksheetLines1To9 || {}) };
  const paidByFundOrTrust = (r: typeof otherForms[number]) => r.row.reportedOnForm === 'form2439' || r.row.reportedOnForm === 'k1EstateOrTrust';
  U['10'] = r2(pos(inp.partnershipInterestUnrecaptured1250Gain));
  U['11'] = r2(inp.distributionUnrecaptured1250 + sumOther(r => paidByFundOrTrust(r) ? pos(r.row.unrecaptured1250Gain) : 0));
  U['12'] = r2(pos(inp.legacy?.unrecaptured1250Gain) + sumOther(r => paidByFundOrTrust(r) ? 0 : pos(r.row.unrecaptured1250Gain)));
  U['13'] = r2((U['9'] || 0) + U['10'] + U['11'] + U['12']);
  const hasCollectibles = [1, 2, 3, 4].some(n => W[n] !== 0);
  U['14'] = hasCollectibles ? r2(W['1'] + W['2'] + W['3'] + W['4']) : 0;
  U['15'] = Math.min(0, L['7']);
  U['16'] = L['14'];
  const c = U['14'] + U['15'] + U['16'];
  U['17'] = c < 0 ? r2(-c) : 0;
  U['18'] = r2(Math.max(0, U['13'] - U['17']));
  // Line 17: both lines 15 and 16 gains; lines 18 and 19 only then matter (the worksheets use them only in that case).
  L['18'] = W['7'];
  L['19'] = U['18'];
  const partlyExcluded = excludedSmallBusinessStockGains.filter(x => ['50', '60', '75'].includes(String(x.percent)));
  return { form8949: rows, lines: L, rateGain28: W, unrecaptured1250: U,
    partlyExcludedSmallBusinessStockGain: r2(partlyExcluded.reduce((t, x) => t + x.exclusion, 0)) };
}

/** Net short-term and long-term gain of the sales entered row by row (for the state returns, which read the totals). */
export function salesNetByTerm(sales: CapitalAssetSale[] | undefined): { short: number; long: number } {
  const out = { short: 0, long: 0 };
  (sales || []).forEach(s => {
    const g = (Number(s.proceeds) || 0) - (Number(s.costBasis) || 0) + pos(s.washSaleLossDisallowed) + (Number(s.adjustmentAmount) || 0);
    out[saleTerm(s)] += g;
  });
  return { short: r2(out.short), long: r2(out.long) };
}

/**
 * Capital Loss Carryover Worksheet (Instructions for Schedule D, 2024 and 2025, "Lines 6 and 14"), run on this year's
 * figures to give next year's carryovers: line 1 = Form 1040 line 15 (negative if it would be a loss), line 2 = the
 * Schedule D line 21 loss, lines 5-8 short-term, lines 9-13 long-term. Returns null when there is no carryover (line 21
 * is not a loss, or not smaller than the line 16 loss with line 15 not below zero).
 */
export function capitalLossCarryover(taxableIncomeUnfloored: number, d: Record<string, number>): Record<string, number> | null {
  const line21 = d['21'] ?? 0;
  if (!(line21 < 0) || !(line21 > d['16'] || taxableIncomeUnfloored < 0)) return null;
  const W: Record<string, number> = {};
  W['1'] = r2(taxableIncomeUnfloored);
  W['2'] = r2(-line21);
  W['3'] = Math.max(0, r2(W['1'] + W['2']));
  W['4'] = Math.min(W['2'], W['3']);
  W['5'] = d['7'] < 0 ? r2(-d['7']) : 0;
  if (W['5'] > 0) {
    W['6'] = Math.max(0, d['15']);
    W['7'] = r2(W['4'] + W['6']);
    W['8'] = Math.max(0, r2(W['5'] - W['7']));
  } else {
    W['8'] = 0;
  }
  if (d['15'] < 0) {
    W['9'] = r2(-d['15']);
    W['10'] = Math.max(0, d['7']);
    W['11'] = Math.max(0, r2(W['4'] - W['5']));
    W['12'] = r2(W['10'] + W['11']);
    W['13'] = Math.max(0, r2(W['9'] - W['12']));
  } else {
    W['13'] = 0;
  }
  return W;
}

/** Lines 9-19 of Pub. 915 Worksheet 1 (lines 8-18 of the Form 1040 worksheet), shared by Worksheets 2 and 4. */
function benefitTiers(L: Record<string, number>, base: 'joint' | 'other' | 'mfs_lived_together', line1: number, line2: number, line8: number): number {
  if (base === 'mfs_lived_together') {
    L['17'] = r2(line8 * 0.85);
  } else {
    L['9'] = base === 'joint' ? 32000 : 25000;
    if (!(L['9'] < line8)) return 0;
    L['10'] = r2(line8 - L['9']);
    L['11'] = base === 'joint' ? 12000 : 9000;
    L['12'] = Math.max(0, r2(L['10'] - L['11']));
    L['13'] = Math.min(L['10'], L['11']);
    L['14'] = r2(L['13'] * 0.5);
    L['15'] = Math.min(line2, L['14']);
    L['16'] = r2(L['12'] * 0.85);
    L['17'] = r2(L['15'] + L['16']);
  }
  L['18'] = r2(line1 * 0.85);
  return Math.min(L['17'], L['18']);
}

export interface SocialSecurityInput {
  /** Line 1: box 5 of all SSA-1099 and RRB-1099 forms (may be negative after repayments). */
  netBenefits: number;
  /** Line 3: Form 1040 lines 1z, 2b, 3b, 4b, 5b, 7 and 8. */
  otherIncome: number;
  /** Line 4: Form 1040 line 2a. */
  taxExemptInterest: number;
  /** Pub. 915 Worksheet 1 line 5: adoption benefit, Form 2555 and Form 4563 exclusions. */
  exclusions: number;
  /** Line 7 (Pub. 915) / line 6 (Form 1040): Schedule 1 lines 11-20, 23 and 25. */
  adjustments: number;
  base: 'joint' | 'other' | 'mfs_lived_together';
  lumpSums: SocialSecurityLumpSumYear[];
}

/**
 * Taxable social security benefits. Sources read 2026-11-29: Social Security Benefits Worksheet in the Form 1040
 * instructions for 2024, 2025 and the 2026 draft (line 3 lines 1z, 2b, 3b, 4b, 5b, 7 and 8; line 6 Schedule 1 lines 11
 * through 20, 23 and 25, so only student loan interest on line 21 is left out; $25,000 / $32,000 and $9,000 / $12,000;
 * married filing separately and lived with the spouse at any time: 85% of line 7); Pub. 915 for 2024, 2025 and 2026:
 * Worksheet 1 (line 5 adds back the adoption benefit, Form 2555 and Form 4563 exclusions), Worksheet 2 (lump sum for an
 * earlier year after 1993), Worksheet 3 (for a year before 1994, when at most 50% of the benefits was taxable; "That part of
 * any lump-sum payment for years before 1984 isn't taxed and won't be shown on the form"), Worksheet 4 (lump-sum election), and "Repayments More Than Gross Benefits" (if the total of
 * box 5 is zero or less, none is taxable; on a joint return the spouses' box 5 amounts are combined).
 */
export function socialSecurityWorksheet(inp: SocialSecurityInput): SocialSecurityResult {
  const notes: string[] = [];
  const W1: Record<string, number> = {};
  W1['1'] = r2(inp.netBenefits);
  const out: SocialSecurityResult = { worksheet1: W1, worksheet2: {}, worksheet3: {}, lumpSumElection: false, taxable: 0, notes };
  if (W1['1'] <= 0) {
    if (W1['1'] < 0) notes.push('Repayments are more than the benefits: none is taxable. A net repayment over $3,000 of benefits taxed in an earlier year may give an itemized deduction or a credit (Pub. 915), which is not figured.');
    return out;
  }
  W1['2'] = r2(W1['1'] * 0.5);
  W1['3'] = r2(inp.otherIncome);
  W1['4'] = r2(inp.taxExemptInterest);
  W1['5'] = r2(inp.exclusions);
  W1['6'] = r2(W1['2'] + W1['3'] + W1['4'] + W1['5']);
  W1['7'] = r2(inp.adjustments);
  if (!(W1['7'] < W1['6'])) return out;
  W1['8'] = r2(W1['6'] - W1['7']);
  W1['19'] = benefitTiers(W1, inp.base, W1['1'], W1['2'], W1['8']);
  out.taxable = W1['19'];

  const lumps = inp.lumpSums.filter(l => pos(l.lumpSumAmount) > 0);
  if (lumps.length === 0) return out;
  let additional = 0;
  lumps.forEach(l => {
    const isYearBefore1994 = l.year < 1994;
    if (l.year < 1984) notes.push(`Lump sum for ${l.year}: benefits for years before 1984 are not taxed and are not in box 5 (Pub. 915). Check the year, and take the amount off the benefits if box 5 holds it.`);
    // Worksheets 2 and 3 have the same lines 1 to 8.
    const W2: Record<string, number> = {};
    W2['1'] = r2(pos(l.earlierYearBenefits) + pos(l.lumpSumAmount));
    W2['2'] = r2(W2['1'] * 0.5);
    W2['3'] = r2(Number(l.earlierYearAgi) || 0);
    W2['4'] = r2(pos(l.earlierYearExclusions));
    W2['5'] = r2(pos(l.earlierYearTaxExemptInterest));
    W2['6'] = r2(W2['2'] + W2['3'] + W2['4'] + W2['5']);
    W2['7'] = r2(pos(l.earlierYearTaxableBenefits));
    W2['8'] = r2(W2['6'] - W2['7']);
    if (isYearBefore1994) {
      W2['9'] = l.earlierYearStatus === 'joint' ? 32000 : (l.earlierYearStatus === 'mfs_lived_together' ? 0 : 25000);
      if (W2['8'] > W2['9']) {
        W2['10'] = r2(W2['8'] - W2['9']);
        W2['11'] = r2(W2['10'] * 0.5);
        W2['12'] = Math.min(W2['2'], W2['11']);
        W2['13'] = W2['7'];
      }
      W2['14'] = Math.max(0, r2((W2['12'] || 0) - (W2['13'] || 0)));
      out.worksheet3[String(l.year)] = W2;
      additional += W2['14'];
      return;
    }
    W2['19'] = benefitTiers(W2, l.earlierYearStatus, W2['1'], W2['2'], W2['8']);
    W2['20'] = W2['7'];
    W2['21'] = Math.max(0, r2(W2['19'] - W2['20']));
    out.worksheet2[String(l.year)] = W2;
    additional += W2['21'];
  });
  const lumpTotal = lumps.reduce((t, l) => t + pos(l.lumpSumAmount), 0);
  const W4: Record<string, number> = {};
  W4['1'] = r2(W1['1'] - lumpTotal);
  if (W4['1'] <= 0) {
    W4['19'] = 0;
  } else {
    W4['2'] = r2(W4['1'] * 0.5);
    W4['3'] = W1['3'];
    W4['4'] = W1['4'];
    W4['5'] = W1['5'];
    W4['6'] = r2(W4['2'] + W4['3'] + W4['4'] + W4['5']);
    W4['7'] = W1['7'];
    W4['8'] = r2(W4['6'] - W4['7']);
    W4['19'] = W4['8'] > 0 ? benefitTiers(W4, inp.base, W4['1'], W4['2'], W4['8']) : 0;
  }
  W4['20'] = r2(additional);
  W4['21'] = r2(W4['19'] + W4['20']);
  out.worksheet4 = W4;
  if (W4['21'] < W1['19']) {
    out.lumpSumElection = true;
    out.taxable = W4['21'];
  }
  return out;
}

/**
 * Business standard mileage rate (Schedule C instructions, line 9): 67 cents (2024), 70 cents (2025); for 2026 the
 * draft instructions give 72.5 cents from January 1 to June 30 and 76 cents from July 1 to December 31.
 */
export const MILEAGE_RATE: Record<TaxYear, { first: number; second: number }> = {
  2024: { first: 0.67, second: 0.67 },
  2025: { first: 0.70, second: 0.70 },
  2026: { first: 0.725, second: 0.76 },
};

/**
 * One Schedule C. Sources read 2026-11-29: Schedule C (2024, 2025, 2026 draft) Parts I-III and lines 28-32; Instructions
 * for Schedule C (2024, 2025, 2026 draft): line 1 (statutory employee box), line 9 standard mileage rates, line 30 and
 * the Simplified Method Worksheet ($5 a square foot, at most 300 square feet, limited to the gross income limitation,
 * which is line 29 when all of the business's income is from the home), line 31 (profit or loss to Schedule 1 line 3
 * and, except for a statutory employee, Schedule SE line 2) and line 32 (a loss with some investment not at risk needs
 * Form 6198).
 */
export function computeScheduleC(b: ScheduleCBusiness, year: TaxYear, owner: PersonRole, linkedReceipts: number, statutoryWages: number, depreciationFromForm4562?: number, itemizes = false): ScheduleCResult {
  const L: Record<string, number> = {};
  const notes: string[] = [];
  L['1'] = r2(pos(b.otherReceipts) + linkedReceipts + (b.statutoryEmployee ? statutoryWages : 0));
  L['2'] = r2(pos(b.returnsAllowances));
  L['3'] = r2(L['1'] - L['2']);
  L['35'] = r2(pos(b.beginningInventory));
  L['36'] = r2(pos(b.purchases));
  L['37'] = r2(pos(b.costOfLabor));
  L['38'] = r2(pos(b.materialsSupplies));
  L['39'] = r2(pos(b.otherCosts));
  L['40'] = r2(L['35'] + L['36'] + L['37'] + L['38'] + L['39']);
  L['41'] = r2(pos(b.endingInventory));
  L['42'] = r2(L['40'] - L['41']);
  L['4'] = L['42'];
  L['5'] = r2(L['3'] - L['4']);
  L['6'] = r2(Number(b.otherIncome) || 0);
  L['7'] = r2(L['5'] + L['6']);
  const e = b.expenses || {};
  const rate = MILEAGE_RATE[year];
  const mileage = r2(pos(b.businessMiles) * rate.first + (year === 2026 ? pos(b.businessMilesJulDec) * rate.second : 0));
  L['9'] = r2(mileage + pos(e.carTruckActual));
  if (mileage > 0 && pos(e.carTruckActual) > 0) notes.push('Line 9 has both standard mileage and actual car expenses; use one method for each vehicle.');
  // Line 13: Form 4562 line 22 for the business's assets when any are entered (WP-F8), otherwise the typed amount.
  const typedDepreciation = pos(e.depreciation);
  if (depreciationFromForm4562 !== undefined) {
    L['13'] = r2(depreciationFromForm4562);
    if (typedDepreciation > 0) notes.push(`Line 13: the depreciation typed (${dollarsAndCents(typedDepreciation)}) is ignored; Form 4562 figures ${dollarsAndCents(L['13'])} from the assets entered.`);
  } else {
    L['13'] = r2(typedDepreciation);
    if (typedDepreciation > 0) notes.push('Line 13: depreciation is the amount typed; enter the assets on Form 4562 to have it figured.');
  }
  const other = L['13'] + (['advertising', 'commissions', 'contractLabor', 'depletion', 'employeeBenefits', 'insurance', 'mortgageInterest',
    'vehicleLoanInterest', 'otherInterest', 'legal', 'office', 'pensionPlans', 'rentVehicles', 'rentOther', 'repairs', 'supplies', 'taxesLicenses',
    'travel', 'meals', 'utilities', 'wages', 'energyEfficientBuildings', 'otherExpenses'] as const)
    .reduce((t, k) => t + pos(e[k]), 0);
  L['28'] = r2(L['9'] + other);
  L['29'] = r2(L['7'] - L['28']);
  const sqft = Math.min(300, pos(b.homeOfficeSquareFeet));
  let form8829: Form8829Result | undefined;
  if (hasForm8829Facts(b.homeOfficeFacts)) {
    // Form 8829 regular method (src/form8829.ts, WP-F8).
    form8829 = computeForm8829(year, b.homeOfficeFacts!, L['29'], itemizes);
    L['30'] = form8829.lines['36'];
    notes.push(...form8829.notes);
    if (sqft > 0) notes.push('Line 30: Form 8829 is entered, so the simplified method square footage is ignored.');
    if (pos(b.homeOfficeForm8829) > 0) notes.push(`Line 30: the Form 8829 amount typed (${dollarsAndCents(pos(b.homeOfficeForm8829))}) is ignored; Form 8829 figures ${dollarsAndCents(L['30'])}.`);
  } else if (sqft > 0) {
    L['30'] = Math.max(0, Math.min(Math.max(0, L['29']), r2(5 * sqft)));
  } else {
    L['30'] = r2(pos(b.homeOfficeForm8829));
    if (L['30'] > 0) notes.push('Line 30: the Form 8829 amount is the one typed; enter the Form 8829 facts to have it figured.');
  }
  L['31'] = r2(L['29'] - L['30']);
  if (L['31'] < 0 && b.notAtRisk) notes.push('Some investment is not at risk: Form 6198 may limit the loss, which is not figured.');
  return { id: b.id, name: b.name || 'Business', owner, statutoryEmployee: !!b.statutoryEmployee, lines: L, netProfit: L['31'], notes, ...(form8829 ? { form8829 } : {}) };
}

/**
 * Last year's standard deduction as the State and Local Income Tax Refund Worksheet prints it (Schedule 1 line 1, Form
 * 1040 instructions): for 2024 returns the 2023 amounts $13,850 / $27,700 / $20,800 and $1,500 ($1,850 single or
 * HOH) a box; for 2025, $14,600 / $29,200 / $21,900 and $1,550 ($1,950); for 2026 (draft), $15,750 / $31,500 / $23,625
 * and $1,600 ($2,000).
 */
export const PRIOR_YEAR_STANDARD_DEDUCTION: Record<TaxYear, { single: number; joint: number; hoh: number; boxMarried: number; boxUnmarried: number }> = {
  2024: { single: 13850, joint: 27700, hoh: 20800, boxMarried: 1500, boxUnmarried: 1850 },
  2025: { single: 14600, joint: 29200, hoh: 21900, boxMarried: 1550, boxUnmarried: 1950 },
  2026: { single: 15750, joint: 31500, hoh: 23625, boxMarried: 1600, boxUnmarried: 2000 },
};

export function priorYearStandardDeduction(year: TaxYear, p: PriorYearDeductions): number {
  if (p.standardDeductionOverride !== undefined && p.standardDeductionOverride !== null) return pos(p.standardDeductionOverride);
  const t = PRIOR_YEAR_STANDARD_DEDUCTION[year];
  const status: FilingStatus = p.filingStatus;
  if (status === 'married_separate' && p.spouseItemizedSeparately) return 0;
  const base = status === 'married_joint' || status === 'qualifying_surviving_spouse' ? t.joint : status === 'head_of_household' ? t.hoh : t.single;
  const unmarried = status === 'single' || status === 'head_of_household';
  return base + Math.max(0, Math.min(4, Number(p.age65OrBlindBoxes) || 0)) * (unmarried ? t.boxUnmarried : t.boxMarried);
}

/**
 * Taxable part of this year's state and local income tax refunds (Form 1099-G box 2) and other recoveries of last
 * year's itemized deductions. Sources read 2026-11-29: Form 1040 instructions (2024, 2025, 2026 draft) Schedule 1 line
 * 1 and the State and Local Income Tax Refund Worksheet (none taxable if you did not itemize or deducted sales taxes;
 * line 1 limited to the income taxes deducted; lines 2-3 remove the part of the refund that the SALT cap kept from
 * reducing your tax; lines 4-9 limit it to the itemized deductions above the standard deduction); Pub. 525 (2024, 2025,
 * 2026 draft) Itemized Deduction Recoveries and Worksheet 2 (other recoveries on line 2, the prior-year taxable income
 * on lines 10-11, and the split between Schedule 1 line 1 and line 8z), with Examples 30-33.
 */
export function itemizedRecoveries(year: TaxYear, refund: number, otherRecoveries: number, p: PriorYearDeductions | undefined): RecoveryResult {
  const L: Record<string, number> = {};
  const notes: string[] = [];
  const out: RecoveryResult = { lines: L, scheduleLine1: 0, scheduleLine8z: 0, notes };
  if ((refund <= 0 && otherRecoveries <= 0)) return out;
  if (!p) {
    notes.push('Last year\'s Schedule A figures are not entered: refunds are treated as not taxable, as for a filer who did not itemize. Enter them if you itemized last year.');
    return out;
  }
  if (!p.itemized) return out;
  // Worksheet 2a / the 1040 worksheet lines 1-3 for the income tax refund.
  const cap = p.deductedSalesTax ? 0 : Math.min(r2(refund), pos(p.incomeTaxesDeducted));
  const capExcess = Math.max(0, r2(pos(p.saltPaid) - pos(p.saltDeducted)));
  L['1a'] = Math.max(0, r2(cap - capExcess));
  L['2'] = r2(pos(otherRecoveries));
  L['3'] = r2(L['1a'] + L['2']);
  if (L['3'] <= 0) return out;
  L['4'] = r2(pos(p.totalItemized));
  L['6'] = L['4'];
  L['7'] = priorYearStandardDeduction(year, p);
  L['8'] = r2(L['6'] - L['7']);
  if (L['8'] <= 0) return out;
  L['9'] = Math.min(L['3'], L['8']);
  L['10'] = r2(Number(p.taxableIncome) || 0);
  L['11'] = L['10'] >= 0 ? L['9'] : Math.max(0, r2(L['9'] + L['10']));
  if (L['11'] === L['3']) {
    out.scheduleLine1 = L['1a'];
    out.scheduleLine8z = L['2'];
  } else if (L['1a'] === 0 || L['2'] === 0) {
    if (L['1a'] > 0) out.scheduleLine1 = L['11'];
    else out.scheduleLine8z = L['11'];
  } else {
    out.scheduleLine1 = r2(L['11'] * (L['1a'] / L['3']));
    out.scheduleLine8z = r2(L['11'] - out.scheduleLine1);
  }
  return out;
}

/** What the Forms 1098 add to the return. */
export interface Form1098Totals {
  /** Schedule A line 8a: box 1 interest and box 6 points. */
  line8a: number;
  /** Box 10 real estate taxes paid from escrow (Schedule A line 5b). */
  realEstateTaxes: number;
  /** Box 4: refunds of interest paid in an earlier year (Pub. 525 Worksheet 2 line 2). */
  refunds: number;
  /** Box 5, recorded. */
  mortgageInsurancePremiums: number;
}

/**
 * Forms 1098. Sources read 2026-11-29: Form 1098 (Rev. April 2025 and Rev. December 2026) Instructions for Payer/Borrower,
 * boxes 1-11; Instructions for Schedule A (2024, 2025; the 2026 draft folder still holds the 2025 text) line 8a: "Enter on
 * line 8a mortgage interest and points reported to you on Form 1098 unless one or more of the limits on home mortgage
 * interest apply to you" and "If your Form 1098 shows any refund of overpaid interest, don't reduce your deduction by
 * the refund. Instead, see the instructions for Schedule 1 (Form 1040), line 8z"; line 8d reserved for 2024 and 2025
 * (mortgage insurance premiums not deductible). The 2026 draft Form 1040 instructions say the mortgage insurance premium
 * deduction "has been made permanent" from 2026, but the 2026 Schedule A instructions with its rules are not published:
 * box 5 is recorded and not deducted (WP-F6). The $750,000 / $1,000,000 debt limit (Pub. 936 Table 1) is WP-F6.
 */
export function form1098Totals(forms: Form1098[] | undefined): Form1098Totals {
  const out: Form1098Totals = { line8a: 0, realEstateTaxes: 0, refunds: 0, mortgageInsurancePremiums: 0 };
  (forms || []).forEach(f => {
    out.line8a += pos(f.mortgageInterest) + pos(f.points);
    out.realEstateTaxes += pos(f.realEstateTaxes);
    out.refunds += pos(f.refundOfOverpaidInterest);
    out.mortgageInsurancePremiums += pos(f.mortgageInsurancePremiums);
  });
  out.line8a = r2(out.line8a);
  out.realEstateTaxes = r2(out.realEstateTaxes);
  out.refunds = r2(out.refunds);
  out.mortgageInsurancePremiums = r2(out.mortgageInsurancePremiums);
  return out;
}

/**
 * A Form 1099-K split into the part in error or for personal items sold at a loss (not income; entry space at the top
 * of Schedule 1), and the part that is business income: box 1a less that part and the part reported elsewhere.
 */
export function form1099KBusinessPart(s: IncomeSource): { notIncome: number; business: number } {
  const gross = Number(s.amount) || 0;
  const notIncome = Math.min(Math.max(0, gross), Math.max(0, Number(s.notIncomeAmount) || 0));
  const elsewhere = Math.min(Math.max(0, gross) - notIncome, Math.max(0, Number(s.reportedElsewhereAmount) || 0));
  return { notIncome, business: Math.round((gross - notIncome - elsewhere) * 100) / 100 };
}
