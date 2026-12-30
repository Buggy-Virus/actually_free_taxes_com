/**
 * Michigan (WP-S1): resident Form MI-1040 for tax years 2024, 2025 and 2026, line by line, with Schedule 1, the
 * Retirement and Pension Schedule (Form 4884) and the Homestead Property Tax Credit Claim (MI-1040CR).
 *
 * Sources, read 2026-11-30 on michigan.gov (taxes/-/media/Project/Websites/taxes/Forms/IIT/TY<year>/):
 * - MI-1040 instruction booklets: TY2024/MI-1040-Instructions.pdf, TY2025/MI-1040-Book.pdf (MI-1040 lines pp. 10-12,
 *   use tax p. 9, Schedule 1 pp. 13-18 with Worksheet 2, Form 4884 pp. 19-25 with Worksheets 3.1-3.3, MI-1040CR
 *   pp. 26-34 with Tables 2, A and B).
 * - The forms MI-1040, Schedule 1, Form 4884 and MI-1040CR for 2024 and 2025.
 * - 2026: the MI-1040 and its booklet are not published (TY2026 paths return the site's error page). The rate and
 *   personal exemption are read from Treasury's "Calendar Year Tax Information" page and the 2026 Withholding Guide
 *   (Form 446, Rev. 02-26: 4.25%, $5,900, retirement maximum $67,610 / $135,220); the retirement rules for 2026 from
 *   Revenue Administrative Bulletin 2026-1; the tips and overtime deduction from Treasury's notice of 2026-01-06
 *   (2025 PA 24). Figures no 2026 source gives are carried from 2025 and listed in MI_RULES[2026].provisional.
 *
 * Michigan starts from federal AGI (line 10), adds and subtracts the Schedule 1 items (including the retirement
 * subtraction of Form 4884 or the Tier 2 / Tier 3 Michigan standard deduction), subtracts the exemption allowance and
 * applies one flat rate. The homestead property tax credit and the earned income tax credit are refundable.
 *
 * Left to other packages: part-year and nonresident returns (WP-M1, WP-M2: Schedule NR; the nonresident tax below is
 * the old approximation), the credit for tax imposed by government units outside Michigan (WP-M2: line 18 uses the old
 * generic formula), city income taxes (local returns, src/local-rules/mi-city.ts: Detroit figured, other cities passed through), the home
 * heating credit MI-1040CR-7 (a separate claim; see the registry), the return itself (WP-O3).
 */
import type { FilingStatus, PersonRole, TaxYear } from '../types.js';
import type { StateComputation, StateContext, StateCredit, StateLine, StateModule, StatePanelDef, StatePayment, StateYearRulesBase } from './types.js';
import { amountTypedOnFormLine, dollars, legacyOtherStateCredit, num, panelItems, panelRows, panelSum, paymentsFromPanel, paymentsPanel, pos, stateWithholding, federalAdjustedGrossIncomeOnForm } from './common.js';
import { federalNetOperatingLossAddBack } from './net-operating-loss.js';
import { lumpSumLeftOutOfFederalIncome, lumpSumTotal } from './lump-sum-distribution.js';
import { ageAtEndOfYear } from '../household.js';

const FORMS = 'https://www.michigan.gov/taxes/-/media/Project/Websites/taxes/Forms/IIT';

/** Single and joint amounts (married filing separately uses the single amount on every Michigan form). */
interface Pair { single: number; joint: number }

export interface MiYearRules extends StateYearRulesBase {
  /** MI-1040 line 17: "Multiply line 16 by 4.25% (0.0425)". */
  rate: number;
  /** Line 9a and 9d: exemption allowance per exemption. */
  exemption: number;
  /** Line 9b: special exemption (deaf, blind, hemiplegic, paraplegic, quadriplegic, totally and permanently disabled). */
  specialExemption: number;
  /** Line 9c: qualified disabled veteran. */
  disabledVeteran: number;
  /** Line 9e: a filer who can be claimed as a dependent enters 0 on 9a and this amount. */
  dependentOfAnother: number;
  /** Form 4884 Section A / Worksheets 3.1-3.3 line 1: the private retirement maximum. */
  retirementMax: Pair;
  /**
   * Worksheet 3.3 (Section D): the share of the maximum allowed to recipients born 1946-1966; 1 from 2026, when the
   * limit applies to everyone born after 1945 regardless of year of birth (RAB 2026-1).
   */
  phaseInShare: number;
  /** True from 2026: Section D applies whatever the year of birth (no 1966 cutoff). */
  phaseInAllBirthYears: boolean;
  /** Worksheet 2 and Worksheets 3.1/3.2: Tier 2 / Tier 3 standard deduction and the SSA-exempt additions. */
  michiganStandard: Pair;
  ssaExemptAddition: number;
  /** Worksheet 2 line 8: Tier 3 reduced by taxable Social Security (not for 2026-2028, 2025 PA 24). */
  tier3ReducedBySocialSecurity: boolean;
  /** Schedule 1 line 28: dividend / interest / capital gains deduction for those born before 1946. */
  seniorInvestment: Pair;
  /** Schedule 1 line 17: Michigan 529 and MiABLE limits. */
  education529: { mesp: Pair; able: Pair; total: Pair };
  /** Line 20 (2025 on): unreimbursed live organ donation expenses, up to this amount; null before 2025. */
  organDonationMax: number | null;
  /** 2026-2028: the federal qualified tips and overtime deductions are subtracted (2025 PA 24). */
  tipsOvertimeSubtraction: boolean;
  /** Line 28 (2025 numbering): Michigan EITC as a share of the federal credit. */
  eitcShare: number;
  /** Worksheet 1 Table 1: use tax by AGI (MI-1040 line 10); above the last row, AGI times `overRate`. */
  useTax: { rate: number; table: { upTo: number; amount: number }[]; overRate: number };
  /** MI-1040CR. */
  homestead: {
    maxCredit: number; householdResourcesLimit: number; phaseOutStart: number; taxableValueLimit: number;
    rentShare: number; nonRefundableShare: number; generalShare: number;
  };
  /** Figures of this year that no published form for the year confirms (shown as a note on every return). */
  provisional: string[];
}

const USE_TAX: MiYearRules['useTax'] = {
  // Booklet p. 9 (2024 and 2025, identical): Worksheet 1 and "TABLE 1 - USE TAX".
  rate: 0.06,
  table: [
    { upTo: 10000, amount: 2 }, { upTo: 20000, amount: 6 }, { upTo: 30000, amount: 10 }, { upTo: 40000, amount: 14 },
    { upTo: 50000, amount: 18 }, { upTo: 75000, amount: 25 }, { upTo: 100000, amount: 35 },
  ],
  overRate: 0.0004, // "Above $100,000 ... Multiply AGI by 0.04% (0.0004)"
};
// Schedule 1 line 17 (booklet p. 15, 2024 and 2025): "$10,000 for a single return or $20,000 for a joint return";
// MESP and MAP combined and MiABLE each "$5,000 for a single return or $10,000 for a joint return".
const EDU_529: MiYearRules['education529'] = { mesp: { single: 5000, joint: 10000 }, able: { single: 5000, joint: 10000 }, total: { single: 10000, joint: 20000 } };
const STANDARD: Pair = { single: 20000, joint: 40000 }; // Worksheet 2 line 1 (MCL 206.30(9))

export const MI_RULES: Partial<Record<TaxYear, MiYearRules>> = {
  2024: {
    sources: [`${FORMS}/TY2024/MI-1040-Instructions.pdf`, `${FORMS}/TY2024/MI-1040.pdf`, `${FORMS}/TY2024/Schedule-1.pdf`, `${FORMS}/TY2024/4884.pdf`, `${FORMS}/TY2024/MI-1040CR.pdf`],
    rate: 0.0425,
    exemption: 5600, specialExemption: 3300, disabledVeteran: 500, dependentOfAnother: 1500, // MI-1040 2024 line 9
    retirementMax: { single: 64040, joint: 128080 }, // booklet 2024 p. 20 ("$64,040 ... $128,080")
    phaseInShare: 0.5, // Worksheet 3.3 line 4 (2024): "Multiply line 3 by 50% (0.50)"
    phaseInAllBirthYears: false,
    michiganStandard: STANDARD, ssaExemptAddition: 15000, tier3ReducedBySocialSecurity: true,
    seniorInvestment: { single: 14274, joint: 28548 }, // booklet 2024 p. 17
    education529: EDU_529,
    organDonationMax: null,
    tipsOvertimeSubtraction: false,
    eitcShare: 0.30, // MI-1040 2024 line 27: "Multiply line 27a by 30% (0.30)"
    useTax: USE_TAX,
    // MI-1040CR 2024: line 12 "Multiply line 11 by 23%", lines 38-41 "(maximum $1,800)"; booklet 2024 pp. 26-33:
    // total household resources over $69,700 get no credit, Table B from $60,700, taxable value limit $160,700.
    homestead: { maxCredit: 1800, householdResourcesLimit: 69700, phaseOutStart: 60700, taxableValueLimit: 160700, rentShare: 0.23, nonRefundableShare: 0.032, generalShare: 0.60 },
    provisional: [],
  },
  2025: {
    sources: [`${FORMS}/TY2025/MI-1040-Book.pdf`, `${FORMS}/TY2025/MI-1040.pdf`, `${FORMS}/TY2025/Schedule-1.pdf`, `${FORMS}/TY2025/4884.pdf`, `${FORMS}/TY2025/MI-1040CR.pdf`],
    rate: 0.0425,
    exemption: 5800, specialExemption: 3400, disabledVeteran: 500, dependentOfAnother: 1500, // MI-1040 2025 line 9
    retirementMax: { single: 65897, joint: 131794 }, // Form 4884 2025 line 9
    phaseInShare: 0.75, // Worksheet 3.3 line 4 (2025): "Multiply line 3 by 75% (0.75)"
    phaseInAllBirthYears: false,
    michiganStandard: STANDARD, ssaExemptAddition: 15000, tier3ReducedBySocialSecurity: true,
    seniorInvestment: { single: 14688, joint: 29376 }, // booklet 2025 p. 17
    education529: EDU_529,
    organDonationMax: 10000, // MI-1040 2025 line 20b: "the lesser of line 20a or $10,000"
    tipsOvertimeSubtraction: false, // Treasury notice 2026-01-06: "For the 2025 tax year ... will not be available"
    eitcShare: 0.30, // MI-1040 2025 line 28
    useTax: USE_TAX,
    // MI-1040CR 2025 lines 38-41 "(maximum $1,900)"; booklet 2025 p. 26: over $71,500 no credit, reduced 10% per $1,000
    // over $62,500, taxable value limit $165,400.
    homestead: { maxCredit: 1900, householdResourcesLimit: 71500, phaseOutStart: 62500, taxableValueLimit: 165400, rentShare: 0.23, nonRefundableShare: 0.032, generalShare: 0.60 },
    provisional: [],
  },
  // 2026: rate and exemption from the 2026 Withholding Guide (Form 446) and Treasury's calendar-year page; retirement
  // maximum from Form 446; Section D for all birth years and no Social Security reduction of the Tier 3 standard deduction
  // from RAB 2026-1; tips and overtime from 2025 PA 24. The special exemption, the senior investment limit and the
  // MI-1040CR thresholds are adjusted for inflation each year and are not published for 2026: the 2025 figures are
  // written here and every 2026 return says so.
  2026: {
    sources: ['https://www.michigan.gov/taxes/-/media/Project/Websites/taxes/Forms/SUW/TY2026/446_Withholding-Guide_2026.pdf',
      'https://www.michigan.gov/taxes/business-taxes/withholding/calendar-year-tax-information',
      'https://www.michigan.gov/taxes/rep-legal/rab/2026-revenue-administrative-bulletins/revenue-administrative-bulletin-2026-1',
      'https://www.michigan.gov/treasury/reference/taxpayer-notices/2026/01/06/new-deductions-for-qualified-overtime-compensation-and-qualified-tips',
      `${FORMS}/TY2025/MI-1040-Book.pdf`],
    rate: 0.0425, // Form 446 (2026): "Withholding Rate: 4.25%"
    exemption: 5900, // Form 446 (2026): "Personal Exemption Amount: $5,900"
    specialExemption: 3400, disabledVeteran: 500, dependentOfAnother: 1500,
    retirementMax: { single: 67610, joint: 135220 }, // Form 446 (2026): "$67,610 ... $135,220"
    phaseInShare: 1,
    phaseInAllBirthYears: true, // RAB 2026-1: "Tax year 2026 and each year thereafter - regardless of year of birth"
    michiganStandard: STANDARD, ssaExemptAddition: 15000,
    tier3ReducedBySocialSecurity: false, // RAB 2026-1 Issue 11: 2026 through 2028
    seniorInvestment: { single: 14688, joint: 29376 },
    education529: EDU_529,
    organDonationMax: 10000,
    tipsOvertimeSubtraction: true,
    eitcShare: 0.30,
    useTax: USE_TAX,
    homestead: { maxCredit: 1900, householdResourcesLimit: 71500, phaseOutStart: 62500, taxableValueLimit: 165400, rentShare: 0.23, nonRefundableShare: 0.032, generalShare: 0.60 },
    provisional: [
      'The 2026 MI-1040 and its booklet are not published: the special exemption ($3,400), the dividend/interest/capital gains limit for those born before 1946 and the homestead property tax credit limits (maximum $1,900, household resources $71,500, phase-out from $62,500, taxable value $165,400) are the 2025 figures.',
      'The 2026 Schedule 1 is not published: the qualified tips and overtime subtraction (2025 PA 24) is shown on its own line.',
    ],
  },
};

/** The MI-1040 filing status (line 7). Head of household and qualifying surviving spouse file as single (p. 10). */
export function miFilingStatus(status: FilingStatus): { code: 'a' | 'b' | 'c'; label: string; joint: boolean } {
  if (status === 'married_joint') return { code: 'b', label: 'Married filing jointly', joint: true };
  if (status === 'married_separate') return { code: 'c', label: 'Married filing separately', joint: false };
  return { code: 'a', label: 'Single', joint: false };
}

const pick = (p: Pair, joint: boolean) => (joint ? p.joint : p.single);

/** A birth date as year, month, day ('YYYY-MM-DD'), or null. */
function birth(dob?: string): { y: number; m: number; d: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dob || ''));
  return m ? { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) } : null;
}
/** Born on or before January 1 of `year` (the booklet's ranges end on "January 1, 1959" and "January 1, 1964"). */
const onOrBeforeJan1 = (b: { y: number; m: number; d: number }, year: number) => b.y < year || (b.y === year && b.m === 1 && b.d === 1);

/** The facts Form 4884 and Worksheet 2 need, for the key person (the older spouse on a joint return). */
export interface MiRetirementFacts {
  joint: boolean;
  /** Key person's birth date; null when unknown (no retirement subtraction or Michigan standard deduction is figured). */
  keyBirth: { y: number; m: number; d: number } | null;
  /** Age of the key person at the end of the year (turning 67 the day before the birthday). */
  keyAge: number | null;
  publicBenefits: number;
  privateBenefits: number;
  /** Schedule 1 line 11: military and Michigan National Guard retirement, taxable railroad retirement. */
  militaryRailroad: number;
  /** Schedule 1 line 14: taxable Social Security (and active-duty military pay, separately). */
  taxableSocialSecurity: number;
  militaryPay: number;
  /** MI-1040 lines 9a + 9d. */
  exemptions9a9d: number;
  /** Form 4884 line 6a: qualified fire, police or county corrections retiree. */
  publicSafety: boolean;
  /** Schedule 1 boxes 24C and 24G (SSA-exempt retirement benefits, retired by 2013 or as the booklet's questionnaire
   * describes), and 24D / 24H (born after 1952, retired as of January 1, 2013, SSA-exempt). */
  ssaExemptBoxes: number;
  ssaExemptAfter1952Boxes: number;
  /** Someone received SSA-exempt benefits and reached 62 (Section C). */
  ssaExemptAge62: boolean;
  /** The SSA-exempt recipient was retired as of January 1, 2013 (Section B). */
  ssaExemptRetiredBy2013: boolean;
}

/**
 * Form 4884 and Worksheet 2: the retirement subtraction (Schedule 1 line 27) and the Tier 2 / Tier 3 Michigan standard
 * deduction (lines 25 / 26), each as figured, and the one claimed (the more beneficial; the booklet says to claim only
 * one, p. 22). Surviving-spouse rules (Form 4884 Part 2) are not figured.
 */
export function miRetirement(f: MiRetirementFacts, r: MiYearRules): { line25: number; line26: number; line27: number; section: string; options: Record<string, number> } {
  const joint = f.joint;
  const total = f.publicBenefits + f.privateBenefits;
  const max = pick(r.retirementMax, joint);
  const afterMil = Math.max(0, max - f.militaryRailroad);
  const options: Record<string, number> = {};
  const b = f.keyBirth;
  if (!b) return { line25: 0, line26: 0, line27: 0, section: 'none', options };
  const before1946 = b.y < 1946;
  // Section A (born before 1946, or a qualified fire, police or county corrections retiree): all public benefits, and
  // private benefits up to the maximum less military / railroad and public benefits.
  if (before1946 || f.publicSafety) {
    options.A = f.publicBenefits + Math.min(f.privateBenefits, Math.max(0, afterMil - f.publicBenefits));
  }
  if (!before1946) {
    // Section D (Worksheet 3.3): born 1946-1966 (from 2026, any year of birth): share of the maximum less line 11.
    if (r.phaseInAllBirthYears || b.y <= 1966) options.D = Math.min(dollars(afterMil * r.phaseInShare), total);
    // Section B (Worksheet 3.1): SSA-exempt benefits and retired as of January 1, 2013 (questionnaire question 9).
    const sectionBEligible = f.ssaExemptBoxes > 0 && f.ssaExemptRetiredBy2013;
    const ws31 = f.publicBenefits + Math.min(f.privateBenefits, Math.max(0, afterMil - f.publicBenefits));
    if (sectionBEligible) options.B = Math.min(ws31, pick(r.michiganStandard, joint) + f.ssaExemptBoxes * r.ssaExemptAddition);
    // Section C (Worksheet 3.2): SSA-exempt benefits, born January 2, 1959 to January 1, 1964, reached 62.
    if (f.ssaExemptBoxes > 0 && f.ssaExemptAge62 && !onOrBeforeJan1(b, 1959) && onOrBeforeJan1(b, 1964)) options.C = Math.min(ws31, f.ssaExemptBoxes * r.ssaExemptAddition);
  }
  // Worksheet 2: Tier 2 (born 1946-1952) or Tier 3 (born 1953 - January 1, 1959) Michigan standard deduction, once the
  // key person reached 67.
  let line25 = 0; let line26 = 0;
  const reached67 = f.keyAge !== null && f.keyAge >= 67;
  if (!before1946 && onOrBeforeJan1(b, 1959) && reached67) {
    const tier2 = b.y <= 1952;
    const add = tier2 ? f.ssaExemptBoxes : Math.min(f.ssaExemptBoxes, f.ssaExemptAfter1952Boxes);
    const line7 = Math.max(0, pick(r.michiganStandard, joint) + add * r.ssaExemptAddition - (f.militaryPay + f.militaryRailroad));
    if (tier2 || (f.ssaExemptBoxes > 0 && f.ssaExemptAfter1952Boxes > 0)) line25 = line7;
    else line26 = Math.max(0, line7 - ((r.tier3ReducedBySocialSecurity ? f.taxableSocialSecurity : 0) + f.exemptions9a9d));
  }
  const bestSection = Object.entries(options).sort((x, y) => y[1] - x[1])[0];
  const retirement = bestSection ? bestSection[1] : 0;
  const standard = Math.max(line25, line26);
  if (standard > retirement) return { line25, line26, line27: 0, section: line25 ? 'Tier 2 standard deduction' : 'Tier 3 standard deduction', options };
  return { line25: 0, line26: 0, line27: retirement, section: bestSection ? `Form 4884 Section ${bestSection[0]}` : 'none', options };
}

/** MI-1040CR Table A (senior credit reduction) for total household resources. */
export function miSeniorShare(thr: number): number {
  if (thr <= 21000) return 1;
  if (thr <= 30000) return Math.round((1 - 0.04 * Math.ceil((thr - 21000) / 1000)) * 100) / 100;
  return 0.6;
}
/** MI-1040CR Table B (phase-out): 10% less for every $1,000 or part of $1,000 over the start. */
export function miPhaseOutShare(thr: number, start: number): number {
  if (thr <= start) return 1;
  return Math.max(0, Math.round((1 - 0.1 * Math.ceil((thr - start) / 1000)) * 100) / 100);
}
/** MI-1040CR Table 2: the share of total household resources not refundable. */
export function miNonRefundableShare(thr: number, otherClaimant: boolean, general: number): number {
  if (!otherClaimant || thr > 6000) return general;
  if (thr <= 3000) return 0;
  if (thr <= 4000) return 0.01;
  if (thr <= 5000) return 0.02;
  return 0.03;
}
/** Worksheet 1 Table 1: use tax estimated from AGI. */
export function miUseTaxTable(agi: number, t: MiYearRules['useTax']): number {
  const row = t.table.find(x => agi <= x.upTo);
  return row ? row.amount : dollars(agi * t.overRate);
}

function computeMi(ctx: StateContext, rules: MiYearRules): StateComputation {
  const fed = ctx.federal;
  const input = ctx.input;
  const status = miFilingStatus(input.filingStatus);
  const joint = status.joint;
  const notes: string[] = [];
  const S: Record<string, number> = {};
  const lines: Record<string, number> = {};
  // Line numbers as each year prints them: 2025 added line 20 (organ donation credit), so 2024 lines 20-37 are the 2025
  // lines 21-38 less one. Lines are figured with the 2025 numbers and stored under the year's.
  const L = (n: number): string => String(ctx.year === 2024 && n >= 21 ? n - 1 : n);
  const set = (n: number, v: number) => { lines[L(n)] = v; return v; };
  const get = (n: number) => lines[L(n)] || 0;
  const sources = input.otherIncome?.sources || [];
  const ownerOf = (x: { owner?: PersonRole }): PersonRole => (joint && x.owner === 'spouse' ? 'spouse' : 'taxpayer');

  // ---- Line 9: exemptions.
  const ex = panelRows(ctx, 'mi-exemptions')[0] || {};
  const dependentOfOther = !!(input.taxpayer?.canBeClaimedAsDependent || input.taxpayer?.claimedAsDependent);
  const depCount = fed.dependentsCalc.fromList ? fed.dependentsCalc.people.filter(p => p.dependent).length : pos(input.dependents?.childrenCount) + pos(input.dependents?.otherDependentsCount);
  lines['9a-count'] = dependentOfOther ? 0 : (joint ? 2 : 1) + depCount;
  lines['9a'] = lines['9a-count'] * rules.exemption;
  lines['9b'] = Math.max(0, Math.floor(num(ex.specialCount))) * rules.specialExemption;
  lines['9c'] = Math.max(0, Math.floor(num(ex.disabledVeteranCount))) * rules.disabledVeteran;
  lines['9d'] = Math.max(0, Math.floor(num(ex.stillbirthCount))) * rules.exemption;
  lines['9e'] = dependentOfOther ? rules.dependentOfAnother : 0;
  lines['9f'] = lines['9a'] + lines['9b'] + lines['9c'] + lines['9d'] + lines['9e'];

  // ---- Line 10: federal AGI.
  lines['10'] = dollars(federalAdjustedGrossIncomeOnForm(fed));

  // ---- Schedule 1 additions.
  const interestFacts = panelRows(ctx, 'mi-interest-facts')[0] || {};
  const exemptInterest = sources.reduce((s, src) => s + (src.type === '1099-INT' ? pos(src.taxExemptInterest) : 0) + (src.type === '1099-DIV' ? pos(src.exemptInterestDividends) : 0), 0);
  S['1'] = dollars(Math.max(0, exemptInterest - pos(interestFacts.michiganObligationInterest)));
  S['2'] = dollars(pos(fed.otherTaxesCalc.halfSelfEmploymentTaxDeduction) + pos(interestFacts.fteTaxDeducted));
  const typed = panelRows(ctx, 'mi-schedule-1');
  const typedLine = (line: string) => dollars(typed.filter(r => String(r.line) === line).reduce((s, r) => s + pos(r.amount), 0));
  ['3', '4', '5', '6', '7'].forEach(l => { S[l] = typedLine(l); });
  // Line 7: "Residents, enter the amount of the federal NOL deduction to the extent included in AGI" (MI-1040 book).
  S['7'] = dollars(federalNetOperatingLossAddBack(ctx));
  // Line 8: non-qualified 529 / MiABLE withdrawals and the other additions.
  const edu = panelRows(ctx, 'mi-529');
  S['8'] = dollars(edu.reduce((s, r) => s + pos(r.nonQualifiedWithdrawals), 0)) + typedLine('8');
  S['9'] = ['1', '2', '3', '4', '5', '6', '7', '8'].reduce((s, l) => s + S[l], 0);

  // ---- Schedule 1 subtractions.
  const treasury = sources.reduce((s, src) => s + (src.type === '1099-INT' ? pos(src.treasuryInterest) : 0), 0);
  S['10'] = dollars(treasury + pos(interestFacts.usObligationDividends) + pos(panelSum(ctx, 'state-treasury-subtraction')));
  // 1099-R facts: military / National Guard / railroad (line 11), public or private for Form 4884.
  const retireFacts = panelRows(ctx, 'mi-retirement');
  const distributions = fed.retirementDistributions || [];
  const factOf = (id: unknown) => retireFacts.find(r => String(r.sourceId) === String(id));
  let military = 0; let publicB = 0; let privateB = 0;
  distributions.forEach(d => {
    const kind = String(factOf(d.id)?.kind || 'private');
    const taxable = pos(d.taxable);
    if (kind === 'military' || kind === 'railroad') military += taxable;
    else if (kind === 'public') publicB += taxable;
    else if (kind === 'private') privateB += taxable;
    // 'none': not a qualifying retirement benefit (taken before retirement under the plan, and similar)
  });
  S['11'] = dollars(military);
  S['12'] = typedLine('12');
  S['13'] = 0; // income attributable to another state: nonresidents and part-year residents (WP-M1)
  const militaryPay = dollars(pos(interestFacts.activeDutyMilitaryPay));
  S['14'] = dollars(pos(fed.socialSecurity?.taxable)) + militaryPay;
  S['15'] = typedLine('15');
  // Line 16: Michigan state and city income tax refunds included in AGI (Schedule 1 of the federal return, line 1).
  S['16'] = dollars(pos(fed.recoveries?.scheduleLine1));
  // Line 17: MESP / MAP and MiABLE contributions less qualified withdrawals, each account's net, within the limits.
  let mesp = 0; let able = 0;
  edu.forEach(r => {
    const net = Math.max(0, pos(r.contributions) - pos(r.qualifiedWithdrawals));
    if (String(r.plan) === 'able') able += net; else mesp += net;
  });
  const legacy529 = panelItems(ctx, 'mi-529-deduction').reduce((s, p) => s + (p.rows && p.rows.length ? 0 : pos(p.amount)), 0);
  mesp += legacy529; // a one-amount panel saved before this module: MESP contributions
  S['17'] = dollars(Math.min(pick(rules.education529.total, joint), Math.min(mesp, pick(rules.education529.mesp, joint)) + Math.min(able, pick(rules.education529.able, joint))));
  ['18', '19', '20', '21', '22'].forEach(l => { S[l] = typedLine(l); });
  // Line 23: miscellaneous, including wagering losses deducted on a federal Schedule A (federal itemizers only) and
  // qualified 529 withdrawals included in AGI.
  const fedItemizes = fed.itemizedCalc.chosenMethod === 'itemized';
  const wagering = fedItemizes ? dollars(pos(fed.itemizedCalc.scheduleALines?.['16'])) : 0;
  S['23'] = wagering + typedLine('23');

  // Lines 24-28: retirement subtraction or Michigan standard deduction, and the senior investment deduction.
  const taxpayerBirth = birth(input.taxpayer?.dateOfBirth);
  const spouseBirth = joint ? birth(input.spouse?.dateOfBirth) : null;
  const older = [taxpayerBirth, spouseBirth].filter(Boolean).sort((a, b) => (a!.y - b!.y) || (a!.m - b!.m) || (a!.d - b!.d))[0] || null;
  const keyDob = older === taxpayerBirth ? input.taxpayer?.dateOfBirth : input.spouse?.dateOfBirth;
  const rf = panelRows(ctx, 'mi-retirement-facts')[0] || {};
  const boxes = (rf.box24C ? 1 : 0) + (joint && rf.box24G ? 1 : 0);
  const boxesAfter1952 = (rf.box24C && rf.box24D ? 1 : 0) + (joint && rf.box24G && rf.box24H ? 1 : 0);
  const ret = miRetirement({
    joint, keyBirth: older, keyAge: ageAtEndOfYear(keyDob, ctx.year), publicBenefits: dollars(publicB), privateBenefits: dollars(privateB),
    militaryRailroad: S['11'], taxableSocialSecurity: dollars(pos(fed.socialSecurity?.taxable)), militaryPay,
    exemptions9a9d: lines['9a'] + lines['9d'], publicSafety: !!rf.publicSafety, ssaExemptBoxes: boxes, ssaExemptAfter1952Boxes: boxesAfter1952,
    ssaExemptAge62: !!rf.ssaExemptAge62, ssaExemptRetiredBy2013: !!rf.retiredBy2013,
  }, rules);
  S['25'] = ret.line25;
  S['26'] = ret.line26;
  S['27'] = ret.line27;
  if ((publicB + privateB) > 0 && !older) notes.push('Enter your date of birth (and your spouse\'s): Michigan\'s retirement subtraction depends on the year of birth of the older spouse; none was figured.');
  // Line 28: born before 1946: interest, dividends and capital gains, up to the limit less lines 11, 27 and the
  // Schedule R amount on line 23.
  if (older && older.y < 1946) {
    const limit = Math.max(0, pick(rules.seniorInvestment, joint) - (S['11'] + S['27'] + dollars(pos(interestFacts.scheduleRAmount))));
    const investment = Math.max(0, num(fed.incomeLines?.['2b']) + num(fed.incomeLines?.['3b']) + num(fed.incomeLines?.['7']));
    S['28'] = Math.min(limit, dollars(investment));
  } else S['28'] = 0;
  // 2026-2028: the federal qualified tips and overtime deductions (2025 PA 24); not a printed 2025 line.
  S['tips-overtime'] = rules.tipsOvertimeSubtraction ? dollars(pos(fed.additionalDeductionsCalc?.tipsDeduction) + pos(fed.additionalDeductionsCalc?.overtimeDeduction)) : 0;
  S['29'] = ['10', '11', '12', '13', '14', '15', '16', '17', '18', '19', '20', '21', '22', '23', '25', '26', '27', '28', 'tips-overtime'].reduce((s, l) => s + S[l], 0);
  S['30'] = typedLine('30');
  S['31'] = S['29'] + S['30'];

  lines['11'] = S['9'];
  lines['12'] = lines['10'] + lines['11'];
  lines['13'] = S['31'];
  lines['14'] = Math.max(0, lines['12'] - lines['13']);
  lines['15'] = lines['9f'];
  lines['16'] = Math.max(0, lines['14'] - lines['15']);
  lines['17'] = dollars(lines['16'] * rules.rate);

  // ---- Nonrefundable credits, lines 18-20.
  const osc = legacyOtherStateCredit(ctx, lines['17'], lines['14']);
  const cr = panelRows(ctx, 'mi-credits')[0] || {};
  lines['18b'] = Math.min(lines['17'], dollars(osc.total));
  lines['19b'] = dollars(pos(cr.historicNonrefundable));
  if (rules.organDonationMax !== null) lines['20b'] = Math.min(rules.organDonationMax, dollars(pos(cr.organDonationExpenses)));
  const nonref = lines['18b'] + lines['19b'] + (lines['20b'] || 0);
  set(21, Math.max(0, lines['17'] - nonref));

  // ---- Lines 22-25: contributions, home buyer savings penalty, use tax, total tax liability.
  set(22, dollars(pos(cr.contributions)));
  set(23, dollars(pos(cr.homeBuyerPenalty)));
  const ut = panelRows(ctx, 'mi-use-tax')[0];
  let useTax = 0;
  if (ut) {
    const small = ut.useTable ? miUseTaxTable(lines['10'], rules.useTax) : pos(ut.smallPurchases) * rules.useTax.rate;
    useTax = dollars(small + pos(ut.largePurchases) * rules.useTax.rate);
  }
  set(24, useTax);
  set(25, get(21) + get(22) + get(23) + get(24));

  // ---- Line 26: homestead property tax credit (MI-1040CR).
  const H: Record<string, number> = {};
  const hp = panelRows(ctx, 'mi-homestead')[0];
  let homestead = 0;
  if (hp) {
    const h = rules.homestead;
    H['9'] = dollars(pos(hp.taxableValue));
    H['10'] = dollars(pos(hp.propertyTaxes));
    H['11'] = dollars(pos(hp.rentPaid));
    H['12'] = dollars(H['11'] * h.rentShare);
    H['13'] = H['10'] + H['12'];
    // Total household resources (lines 14-33), from the federal return where it holds the item.
    const inc = fed.incomeLines || {};
    const s1 = fed.schedule1Lines || {};
    H['14'] = dollars(pos(inc['1z']));
    H['15'] = dollars(pos(inc['2a']) + pos(inc['2b']) + pos(inc['3b']));
    H['16'] = Math.max(0, dollars(num(s1['3']) + num(s1['6'])));
    H['17'] = Math.max(0, dollars(num(s1['5'])));
    // A lump sum taxed on Form 4972 is "income specifically excluded" from federal adjusted gross income (MCL 206.510).
    H['18'] = dollars(pos(inc['4b']) + pos(inc['5b']) + lumpSumTotal(ctx, lumpSumLeftOutOfFederalIncome, 'whole'));
    H['19'] = dollars(num(inc['7']));
    // Household income is federal AGI plus what it leaves out (MCL 206.510(1)), so taxable canceled debt counts.
    H['20'] = dollars(pos(s1['2a']) + Math.max(0, pos(s1['8b']) - 300) + pos(s1['8c']) + num(s1['8z']));
    H['21'] = Math.max(0, dollars(pos(inc['6a']) - pos(hp.medicarePremiums)));
    H['22'] = dollars(pos(hp.childSupport));
    H['23'] = dollars(pos(s1['7']));
    H['24'] = dollars(pos(hp.giftsOver300));
    H['25'] = dollars(pos(hp.otherNontaxable));
    H['26'] = dollars(pos(hp.workersComp));
    H['27'] = dollars(pos(hp.mdhhs));
    H['28'] = ['14', '15', '16', '17', '18', '19', '20', '21', '22', '23', '24', '25', '26', '27'].reduce((s, k) => s + H[k], 0);
    H['30'] = dollars(pos(fed.adjustmentsCalc.result));
    H['31'] = dollars(pos(hp.healthPremiums));
    H['32'] = H['30'] + H['31'];
    H['33'] = H['28'] - H['32'];
    const ageOf = (dob?: string) => ageAtEndOfYear(dob, ctx.year);
    const senior = !!hp.senior || [ageOf(input.taxpayer?.dateOfBirth), joint ? ageOf(input.spouse?.dateOfBirth) : null].some(a => a !== null && a >= 65);
    const disabled = !!hp.disabled;
    H['34'] = Math.max(0, dollars(H['33'] * miNonRefundableShare(H['33'], senior || disabled, h.nonRefundableShare)));
    H['35'] = Math.max(0, H['13'] - H['34']);
    if (senior && !disabled) { H['37-pct'] = Math.round(miSeniorShare(H['33']) * 100); H['38'] = Math.min(h.maxCredit, dollars(H['35'] * miSeniorShare(H['33']))); H['42'] = H['38']; }
    else if (disabled) { H['39'] = Math.min(h.maxCredit, H['35']); H['42'] = H['39']; }
    else { H['41'] = Math.min(h.maxCredit, dollars(H['35'] * h.generalShare)); H['42'] = H['41']; }
    if (H['27'] > 0 && H['33'] > 0) H['42'] = dollars(H['42'] * Math.max(0, H['33'] - H['27']) / H['33']); // Worksheet 4
    H['43-pct'] = Math.round(miPhaseOutShare(H['33'], h.phaseOutStart) * 100);
    H['44'] = dollars(H['42'] * miPhaseOutShare(H['33'], h.phaseOutStart));
    const owner = String(hp.kind || 'own') !== 'rent';
    if (H['33'] > h.householdResourcesLimit) { H['44'] = 0; notes.push(`Total household resources are over $${h.householdResourcesLimit.toLocaleString('en-US')}: no homestead property tax credit.`); }
    else if (owner && H['9'] > h.taxableValueLimit) { H['44'] = 0; notes.push(`The taxable value of your homestead is over $${h.taxableValueLimit.toLocaleString('en-US')}: no homestead property tax credit.`); }
    homestead = H['44'];
    if (senior && pos(hp.rentPaid) > 0) notes.push('Renters 65 or older may get more from the Alternate Property Tax Credit (MI-1040CR Worksheet 5), which is not figured here.');
    if (status.code === 'c') notes.push('Married filing separately: the homestead credit uses both spouses\' household resources unless you kept separate homesteads (Form 5049); enter your spouse\'s income as other nontaxable income if you shared one.');
  }
  set(26, homestead);
  set(27, dollars(pos(cr.farmlandCredit)));
  // Line 28: Michigan EITC, 30% of the federal credit.
  lines['28a-fed'] = dollars(pos(fed.creditsCalc.eitc));
  set(28, dollars(lines['28a-fed'] * rules.eitcShare));
  set(29, dollars(pos(cr.historicRefundable)));
  set(30, dollars(pos(cr.fteCredit)));
  const wh = stateWithholding(ctx);
  set(31, dollars(wh.amount));
  const other = paymentsFromPanel(ctx, { estimated: L(32), priorYearOverpayment: L(32), extension: L(32) });
  set(32, dollars(other.reduce((s, p) => s + p.amount, 0)));
  set(34, [26, 27, 28, 29, 30, 31, 32].reduce((s, n) => s + get(n), 0));
  set(36, Math.max(0, get(25) - get(34)));
  set(37, Math.max(0, get(34) - get(25)));
  const forward = Math.min(get(37), dollars(pos(panelSum(ctx, 'mi-payments', 'creditForward'))));
  set(38, forward);
  set(39, get(37) - forward);

  if (lines['10'] <= lines['15'] && get(31) === 0 && homestead === 0 && get(28) === 0) notes.push('AGI is not more than your exemption allowance and no Michigan tax was withheld: an MI-1040 may not be required (booklet p. 5).');
  if (lines['9e']) notes.push('You can be claimed as a dependent: line 9a is 0 and line 9e is $1,500.');
  notes.push(`Retirement: ${ret.section === 'none' ? 'no retirement subtraction or Michigan standard deduction applies' : `${ret.section} claimed (the most beneficial)`}.`);
  rules.provisional.forEach(n => notes.push(n));

  const credits: StateCredit[] = [
    { id: 'other_states', line: '18b', label: 'Income tax imposed by government units outside Michigan (generic formula until WP-M2)', amount: lines['18b'], refundable: false },
    { id: 'historic_nonrefundable', line: '19b', label: 'Michigan Historic Preservation Tax Credit', amount: lines['19b'], refundable: false },
    { id: 'organ_donation', line: '20b', label: 'Credit for organ donation expenses', amount: lines['20b'] || 0, refundable: false },
    { id: 'homestead', line: L(26), label: 'Homestead property tax credit (MI-1040CR)', amount: homestead, refundable: true },
    { id: 'farmland', line: L(27), label: 'Farmland preservation tax credit (MI-1040CR-5)', amount: get(27), refundable: true },
    { id: 'eitc', line: L(28), label: 'Michigan earned income tax credit (30% of federal)', amount: get(28), refundable: true },
    { id: 'historic_refundable', line: L(29), label: 'Michigan Historic Preservation Tax Credit (refundable)', amount: get(29), refundable: true },
    { id: 'fte', line: L(30), label: 'Credit for tax paid by an electing flow-through entity', amount: get(30), refundable: true },
  ].filter(c => c.amount > 0);
  const payments: StatePayment[] = [];
  if (get(31)) payments.push({ id: 'withholding', line: L(31), label: 'Michigan tax withheld (Schedule W)', amount: get(31), sourceIds: wh.sourceIds });
  other.forEach(p => payments.push({ ...p, amount: dollars(p.amount) }));
  const otherTaxes: StateLine[] = [
    { line: L(22), label: 'Voluntary contributions (Form 4642)', amount: get(22) },
    { line: L(23), label: 'First-Time Home Buyer Savings penalty (Form 5792)', amount: get(23) },
    { line: L(24), label: 'Use tax', amount: get(24) },
  ].filter(l => l.amount > 0);

  const step = (line: string, label: string): StateLine => ({ line, label, amount: lines[line] || 0 });
  const steps: StateLine[] = [
    step('10', 'Adjusted gross income'), step('11', 'Additions (Schedule 1)'), step('13', 'Subtractions (Schedule 1)'),
    step('14', 'Income subject to tax'), step('15', 'Exemption allowance'), step('16', 'Taxable income'),
    step('17', `Tax (${(rules.rate * 100).toFixed(2)}%)`), step(L(21), 'Income tax after credits'), step(L(25), 'Total tax liability'),
    step(L(26), 'Homestead property tax credit'), step(L(28), 'Earned income tax credit'), step(L(31), 'Michigan tax withheld'),
    step(L(34), 'Total refundable credits and payments'), step(L(36), 'You owe'), step(L(37), 'Overpayment'), step(L(39), 'Refund'),
  ];

  return {
    filingStatus: status.code,
    filingStatusLabel: status.label,
    startingPoint: { label: 'MI-1040 line 10: federal adjusted gross income', amount: lines['10'] },
    stateIncome: lines['14'],
    deductions: 0,
    exemptions: lines['15'],
    taxableIncome: lines['16'],
    taxBeforeCredits: lines['17'],
    credits,
    otherTaxes,
    payments,
    lines: Object.assign(lines,
      Object.fromEntries(Object.entries(S).map(([k, v]) => [`S1-${k}`, v])),
      Object.fromEntries(Object.entries(H).map(([k, v]) => [`CR-${k}`, v])),
      Object.fromEntries(Object.entries(ret.options).map(([k, v]) => [`4884-${k}`, v]))),
    steps,
    notes,
    creditedStates: osc.credited,
  };
}

const SCHEDULE_1_TYPED: [string, string][] = [
  ['3', '3 Gains from the Michigan column of MI-1040D / MI-4797'], ['4', '4 Losses attributable to other states'],
  ['5', '5 Net loss from the federal column of MI-1040D / MI-4797'], ['6', '6 Oil, gas and nonferrous mineral expense (Form 5889)'],
  ['7', '7 Federal net operating loss deduction'], ['8', '8 Other additions (MET refund, 2025 PA 24 decoupling adjustments)'],
  ['12', '12 Gains from the federal column of MI-1040D / MI-4797'], ['15', '15 Renaissance Zone deduction'],
  ['18', '18 Michigan Education Trust contract'], ['19', '19 Oil, gas and nonferrous mineral income (Form 5889)'],
  ['20', '20 Resident Tribal Member income'], ['21', '21 First-Time Home Buyer Savings Program (Form 5792)'],
  ['22', '22 Expenses of a marihuana establishment licensed under the MRTMA'],
  ['23', '23 Other miscellaneous subtractions (qualified 529 withdrawals in AGI, Holocaust payments, Schedule R amount, ...)'],
  ['30', '30 Michigan NOL deduction (Form 5674)'],
];

const PANELS: StatePanelDef[] = [
  {
    key: 'mi-exemptions', section: 'adjustments', title: 'Michigan special exemptions (MI-1040 line 9)',
    officialTitle: 'MI-1040 lines 9b, 9c, 9d',
    shortExplanation: 'Your personal and dependent exemptions are counted for you. Enter the number of people (you, your spouse, your dependents) who are deaf, blind, hemiplegic, paraplegic, quadriplegic or totally and permanently disabled, qualified disabled veterans, and Certificates of Stillbirth.',
    ratingKey: 'adj-ira', size: 'sm',
    fields: [
      { key: 'specialCount', label: 'Line 9b: people who qualify for a special exemption', kind: 'number' },
      { key: 'disabledVeteranCount', label: 'Line 9c: qualified disabled veterans', kind: 'number' },
      { key: 'stillbirthCount', label: 'Line 9d: Certificates of Stillbirth from MDHHS', kind: 'number' },
    ],
  },
  {
    key: 'mi-retirement', section: 'adjustments', title: 'Michigan treatment of each 1099-R',
    officialTitle: 'Schedule 1 line 11 • Form 4884 line 8',
    shortExplanation: 'For each 1099-R: military or Michigan National Guard retirement and railroad retirement are subtracted in full; public (State of Michigan, Michigan local government, federal civil service) and private benefits go to Form 4884. A 1099-R not listed is treated as a private benefit.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add 1099-R',
    fields: [
      { key: 'sourceId', label: '1099-R (its number in the income list)', kind: 'number' },
      { key: 'kind', label: 'Michigan treatment', kind: 'select', options: [['private', 'Private retirement or IRA'], ['public', 'Public (Michigan, Michigan local, federal)'], ['military', 'Military or Michigan National Guard retirement'], ['railroad', 'Railroad retirement'], ['none', 'Not a qualifying retirement benefit']] },
    ],
  },
  {
    key: 'mi-retirement-facts', section: 'adjustments', title: 'Michigan retirement facts (Form 4884, Schedule 1 line 24)',
    officialTitle: 'Form 4884 line 6a • Schedule 1 boxes 24C, 24D, 24G, 24H',
    shortExplanation: 'The retirement subtraction depends on the year of birth of the older spouse (your dates of birth) and on these facts. Michigan figures each option and claims the most beneficial one.',
    ratingKey: 'adj-ira', size: 'lg',
    fields: [
      { key: 'publicSafety', label: 'Line 6a: retirement benefits from service as a Michigan police, fire or county corrections officer', kind: 'check' },
      { key: 'box24C', label: 'Box 24C: filer receives retirement benefits from employment not covered by Social Security (see the questionnaire)', kind: 'check' },
      { key: 'box24D', label: 'Box 24D: filer born after 1952, retired as of January 1, 2013, with such benefits', kind: 'check' },
      { key: 'box24G', label: 'Box 24G: spouse receives such benefits', kind: 'check' },
      { key: 'box24H', label: 'Box 24H: spouse born after 1952, retired as of January 1, 2013, with such benefits', kind: 'check' },
      { key: 'ssaExemptAge62', label: 'The person with such benefits has reached age 62', kind: 'check' },
      { key: 'retiredBy2013', label: 'The person with such benefits was retired as of January 1, 2013', kind: 'check' },
    ],
  },
  {
    key: 'mi-interest-facts', section: 'adjustments', title: 'Michigan interest, military pay and other Schedule 1 facts',
    officialTitle: 'Schedule 1 lines 1, 2, 10, 14, 28',
    shortExplanation: 'Michigan adds tax-exempt interest from other states\' bonds and subtracts U.S. obligation interest (both read from your 1099s). Enter the parts your forms do not show separately.',
    ratingKey: 'adj-ira', size: 'lg',
    fields: [
      { key: 'michiganObligationInterest', label: 'Line 1: part of tax-exempt interest and exempt-interest dividends from Michigan obligations', kind: 'money' },
      { key: 'fteTaxDeducted', label: 'Line 2: your share of flow-through entity tax deducted (Form 6072 line 3)', kind: 'money' },
      { key: 'usObligationDividends', label: 'Line 10: part of fund dividends paid from U.S. government obligations', kind: 'money' },
      { key: 'activeDutyMilitaryPay', label: 'Line 14: compensation for active duty in the U.S. Armed Forces included in AGI', kind: 'money' },
      { key: 'scheduleRAmount', label: 'Line 23: amount used for the federal credit for the elderly or disabled (Schedule R line 19)', kind: 'money' },
    ],
  },
  {
    key: 'mi-529', section: 'adjustments', title: 'Michigan 529 and MiABLE accounts (Schedule 1 lines 8 and 17)',
    officialTitle: 'Schedule 1 line 17 • MESP, MI 529 Advisor Plan, MiABLE',
    shortExplanation: 'One row per account: contributions less qualified withdrawals are subtracted ($5,000 / $10,000 joint for MESP and MAP together and for MiABLE); a withdrawal not used for a qualified purpose is added back.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add account',
    fields: [
      { key: 'plan', label: 'Plan', kind: 'select', options: [['mesp', 'MESP or MI 529 Advisor Plan'], ['able', 'MiABLE']] },
      { key: 'contributions', label: 'Contributions this year', kind: 'money' },
      { key: 'qualifiedWithdrawals', label: 'Qualified withdrawals and rollovers this year', kind: 'money' },
      { key: 'nonQualifiedWithdrawals', label: 'Line 8: non-qualified withdrawals not in AGI (less contributions never deducted)', kind: 'money' },
    ],
  },
  {
    key: 'mi-schedule-1', section: 'adjustments', title: 'Other Michigan additions and subtractions (Schedule 1)',
    officialTitle: 'Schedule 1 lines 3-8, 12, 15, 18-23, 30',
    shortExplanation: 'Schedule 1 items the federal return does not hold (MI-1040D gains, NOL, Renaissance Zone, MET, tribal income). One row per line.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add Schedule 1 line',
    fields: [
      { key: 'line', label: 'Schedule 1 line', kind: 'select', options: SCHEDULE_1_TYPED },
      { key: 'amount', label: 'Amount', kind: 'money' },
    ],
  },
  {
    key: 'mi-homestead', section: 'credits', title: 'Michigan homestead property tax credit (MI-1040CR)',
    officialTitle: 'MI-1040CR • MI-1040 line 26',
    shortExplanation: 'For a Michigan homestead you owned or rented. Most of your household resources are read from your federal return; enter the property taxes or rent and the nontaxable income it does not hold.',
    ratingKey: 'credits-children', size: 'lg',
    fields: [
      { key: 'kind', label: 'Homestead', kind: 'select', options: [['own', 'I own it'], ['rent', 'I rent it']] },
      { key: 'taxableValue', label: 'Line 9: taxable value of the homestead (owners)', kind: 'money' },
      { key: 'propertyTaxes', label: 'Line 10: property taxes levied for the year on the homestead', kind: 'money' },
      { key: 'rentPaid', label: 'Line 11: rent paid for the year (at most 12 months)', kind: 'money' },
      { key: 'senior', label: 'Line 5a: you or your spouse is 65 or older (or an unremarried surviving spouse of someone 65 or older)', kind: 'check' },
      { key: 'disabled', label: 'Line 5b: deaf, blind, hemiplegic, paraplegic, quadriplegic or totally and permanently disabled', kind: 'check' },
      { key: 'medicarePremiums', label: 'Line 21: Medicare premiums deducted from Social Security or railroad benefits', kind: 'money' },
      { key: 'childSupport', label: 'Line 22: child support and foster parent payments', kind: 'money' },
      { key: 'giftsOver300', label: 'Line 24: gifts and expenses paid for you, the part over $300', kind: 'money' },
      { key: 'otherNontaxable', label: 'Line 25: other nontaxable income', kind: 'money' },
      { key: 'workersComp', label: 'Line 26: workers\' compensation and veterans\' disability compensation', kind: 'money' },
      { key: 'mdhhs', label: 'Line 27: FIP and other MDHHS benefits', kind: 'money' },
      { key: 'healthPremiums', label: 'Line 31: health insurance premiums you paid (less the premium tax credit)', kind: 'money' },
    ],
  },
  {
    key: 'mi-credits', section: 'credits', title: 'Other Michigan credits and amounts',
    officialTitle: 'MI-1040 lines 19, 20, 22, 23, 27, 29, 30',
    shortExplanation: 'Credits and amounts from their own forms: historic preservation (Form 3581), organ donation expenses, voluntary contributions (Form 4642), the home buyer savings penalty (Form 5792), farmland preservation (MI-1040CR-5) and the flow-through entity credit (Form 6072).',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'historicNonrefundable', label: 'Line 19b: Historic Preservation Tax Credit (nonrefundable)', kind: 'money' },
      { key: 'organDonationExpenses', label: 'Line 20a: unreimbursed live organ donation expenses (2025 on)', kind: 'money' },
      { key: 'contributions', label: 'Line 22: voluntary contributions (Form 4642)', kind: 'money' },
      { key: 'homeBuyerPenalty', label: 'Line 23: First-Time Home Buyer Savings penalty (Form 5792)', kind: 'money' },
      { key: 'farmlandCredit', label: 'Line 27: farmland preservation tax credit (MI-1040CR-5)', kind: 'money' },
      { key: 'historicRefundable', label: 'Line 29: Historic Preservation Tax Credit (refundable)', kind: 'money' },
      { key: 'fteCredit', label: 'Line 30: credit for tax paid by an electing flow-through entity (Form 6072)', kind: 'money' },
    ],
  },
  {
    key: 'mi-use-tax', section: 'credits', title: 'Michigan use tax',
    officialTitle: 'MI-1040 line 24 • Worksheet 1',
    shortExplanation: 'Use tax (6%) on purchases where no Michigan sales tax was charged. Purchases under $1,000 can be estimated from Table 1 by your AGI; each purchase of $1,000 or more must be listed.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'useTable', label: 'Line 1: estimate purchases under $1,000 from Table 1', kind: 'check' },
      { key: 'smallPurchases', label: 'Line 1: purchases under $1,000 (if not using the table)', kind: 'money' },
      { key: 'largePurchases', label: 'Line 2: single purchases of $1,000 or more', kind: 'money' },
    ],
  },
  {
    ...paymentsPanel('MI'),
    title: 'Michigan estimated and other payments',
    officialTitle: 'MI-1040 lines 32 and 38',
    fields: [
      ...(paymentsPanel('MI').fields || []),
      { key: 'creditForward', label: 'Line 38: part of the overpayment to credit to next year', kind: 'money' },
    ],
  },
];

export const MI: StateModule<MiYearRules> = {
  code: 'MI',
  name: 'Michigan',
  forms: { resident: 'Form MI-1040', nonresident: 'Form MI-1040 (Schedule NR)' },
  years: MI_RULES,
  computeResident: computeMi,
  // Pre-M2: Michigan-source income less one exemption per filer, at the rate (the old table subtracted $5,600 per filer
  // as a "standard deduction" in every year).
  legacyNonresidentTax: (sourced, status, rules) => {
    const deduction = rules.exemption * (status === 'married_joint' ? 2 : 1);
    const taxable = Math.max(0, sourced - deduction);
    return { taxable, tax: taxable * rules.rate, deduction };
  },
  treatmentOfFederalLossAmounts: {
    // MCL 206.30(1)(m) and (n); Schedule 1 line 7 adds the federal deduction back, line 30 is the Michigan loss.
    netOperatingLoss: {
      kind: 'left_out',
      addBackLine: { formLineName: 'Schedule 1 line 7', amountTypedByFiler: contextOfReturn => amountTypedOnFormLine(contextOfReturn, 'mi-schedule-1', '7') },
      sentenceOnReturn: () => 'Michigan adds it back (Schedule 1 line 7) and allows its own loss (line 30, Form 5674).',
      ownLossOfState: { isEnteredByFiler: contextOfReturn => amountTypedOnFormLine(contextOfReturn, 'mi-schedule-1', '30') > 0, sentenceAskingForLoss: 'This app does not figure that loss: enter it under the Michigan inputs.' },
    },
    excessBusinessLoss: {
      kind: 'own_rule_not_figured', fromTaxYear: 2024,
      sentenceOnReturn: 'Michigan has its own form for a limited business loss (Form MI-461), which this app does not fill in: your federal excess business loss is kept. Check Form MI-461 before you file.',
    },
  },
  // Booklet p. 7: "Illinois, Indiana, Kentucky, Minnesota, Ohio, and Wisconsin have reciprocal agreements with Michigan."
  reciprocalWith: ['IL', 'IN', 'KY', 'MN', 'OH', 'WI'],
  panels: PANELS,
};
