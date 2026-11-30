/**
 * Income documents (WP-F4): what each box of an information return does on Form 1040 and its schedules. The engine
 * (src/tax-engine.ts) calls these functions and adds their results into the lines of the return.
 *
 * Every rule here was read in the official source for tax years 2024, 2025 and 2026 before it was written; the source
 * is named at each function. IRS PDFs were read from irs.gov/pub/irs-prior (2024, 2025), irs.gov/pub/irs-pdf (current
 * revision) and irs.gov/pub/irs-dft (2026 drafts) on 2026-11-29.
 */
import { Form2441PartIII, IncomeSource, PersonRole, RetirementDistribution, ScheduleBResult, ScheduleBRow, TaxYear, W2Data, W2Summary } from './types.js';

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
      if (item.kind === 'rrta_compensation') s.rrtaCompensation += amt;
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
 * instructions). Lines 13 and 14 (grace-period carryover and forfeitures) and line 22 (benefits from your own sole
 * proprietorship or partnership) have no inputs and are zero.
 */
export function computeForm2441PartIII(inp: Form2441PartIIIInput): Form2441PartIII {
  const L: Record<string, number> = {};
  L['12'] = r2(inp.benefits);
  L['13'] = 0;
  L['14'] = 0;
  L['15'] = r2(L['12'] + L['13'] - L['14']);
  L['16'] = r2(pos(inp.expensesIncurred));
  L['17'] = Math.min(L['15'], L['16']);
  L['18'] = r2(Math.max(0, inp.earnedIncomeYou));
  L['19'] = r2(Math.max(0, inp.earnedIncomeLine19));
  L['20'] = Math.max(0, Math.min(L['17'], L['18'], L['19']));
  const cap = inp.year >= 2026 ? 7500 : 5000;
  L['21'] = inp.mfsSpouseLine19 ? cap / 2 : cap;
  L['22'] = 0;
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
 * seller-financed mortgage interest, OID adjustments, Form 8815 and foreign accounts, have no inputs). Line 3 (Form
 * 8815) has no input and is zero.
 */
export function buildScheduleB(sources: IncomeSource[], plainInterest: number, dividendsOf: (s: IncomeSource) => { line5: number; nominee: number }): ScheduleBResult {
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
  const line3 = 0;
  const line4 = r2(line2 - line3);
  const line5Subtotal = r2(line5.reduce((t, r) => t + r.amount, 0));
  const line5Adjustments: ScheduleBRow[] = divNominee > 0 ? [{ payer: 'Nominee Distribution', amount: r2(divNominee) }] : [];
  const line6 = r2(Math.max(0, line5Subtotal - divNominee));
  const reasons: string[] = [];
  if (line4 > 1500) reasons.push('Taxable interest is over $1,500.');
  if (line6 > 1500) reasons.push('Ordinary dividends are over $1,500.');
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
 * distributions with code J or T before the five-year point; Form 4972 (code A); Form 5329 exceptions and the 25% SIMPLE
 * rate (code S); the $3,000 retired public safety officer exclusion.
 */
export function retirementFromForm(s: IncomeSource, year: TaxYear, owner: PersonRole, qcdRoom: number): RetirementDistribution {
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
  out.taxable = taxable;
  if (has('1')) out.additionalTax = r2(taxable * 0.10);
  if (has('S') || has('J')) notes.push('Codes S and J need Form 5329 for the additional tax (25% for a SIMPLE IRA in its first 2 years), which is not modeled.');
  if (has('A')) notes.push('Code A: you may be able to use Form 4972 (10-year tax option), which is not modeled.');
  return out;
}
