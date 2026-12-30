/**
 * Mississippi (WP-S3): resident Form 80-105 for tax years 2024, 2025 and 2026, line by line, with Form 80-108
 * (Schedule A, Schedule B, Schedule N), Form 80-401 and the Schedule of Tax Computation.
 *
 * Sources, read 2026-11-30 on dor.ms.gov (sites/default/files/tax-forms/individual/):
 * - 2024 and 2025 Resident, Non-Resident and Part-Year Resident Income Tax Instructions (80100241.pdf, Form
 *   80-100-24; "80100251 2.pdf", Form 80-100-25-1-1-000 Rev. 12/25): legislative changes (HB 531 of 2022: excess of
 *   $10,000 at 4.7% for 2024, 4.4% for 2025, 4% for 2026), who must file (p. 4), filing status and exemptions (pp.
 *   5-6), deductions (p. 7), tax and credits (pp. 7-8), payments and refund lines 24-37 (pp. 8-10), income lines 38-49
 *   (pp. 10-12), adjustments lines 50-66 (pp. 12-14), Form 80-108 Schedules A, B and N (pp. 15-16), income tax credits
 *   (pp. 17-20), rounding (p. 22), Schedule of Tax Computation (p. 27).
 * - Forms 80-105 (2024, 2025: "80105248.pdf", "80105258 1.pdf"), 80-108, 80-401.
 * - Individual Income Tax page (www.dor.ms.gov/individual/tax-rates): exemption and standard deduction charts, "Tax
 *   Year 2026 Excess of $10,000 of Taxable Income is taxed @ 4%", and the worked example (John, single, taxable income
 *   $23,000: $572 for 2025; John and Mary combined, $23,000 and $40,000: $1,892).
 *
 * Mississippi builds its own adjusted gross income (page 2, lines 38-66) from the federal income figures: Social
 * Security, Railroad Retirement and qualified retirement income are exempt in total, U.S. and Mississippi obligation
 * interest is exempt, Mississippi casino winnings are not income, there is no student loan interest adjustment, and
 * National Guard pay (up to $15,000) and Mississippi college savings contributions are subtracted. Exemptions and the
 * standard (or Mississippi itemized) deduction come off, and taxable income over $10,000 is taxed at one rate. Married
 * couples with two incomes file one combined return with two columns, each with its own $10,000 at 0%, and divide the
 * exemptions and deductions "in any manner they choose"; this module divides them to give the least tax.
 *
 * Part-year residents (WP-M1): Form 80-205 with the Mississippi column and prorated deduction and exemptions,
 * `computeMsPartYear`.
 *
 * Nonresidents (WP-M2, read 2026-12-04): the same Form 80-205 (`computeMsPartYear` with the engine's nonresident
 * split): the 2024 and 2025 booklets ("Non-Residents and Part-Year Residents", p. 14: lines 13-15 prorate the deduction
 * and exemptions "in the ratio that income from sources within Mississippi bears to the total net income from all
 * sources"; "Only the Mississippi income is taxable") and Form 80-205 2025 ("80205258 1.pdf").
 *
 * Credit for tax paid to another state (WP-M2, read 2026-12-04): Form 80-160 2024 ("80160248.pdf", 4.7%) and 2025
 * ("80160258 1.pdf", 4.4%), `msOtherStateCredit`, for residents filing Form 80-105 only: line 18 is "not applicable
 * on the Non-Resident Return", which part-year residents also file.
 *
 * Left to other packages: the interest on underestimated tax (Form 80-320), and the return itself (WP-O3).
 */
import type { FilingStatus, PersonRole, TaxYear } from '../types.js';
import type { OtherStateCreditHome, OtherStateCreditResult, StateComputation, StateContext, StateCredit, StateLine, StateModule, StatePanelDef, StatePayment, StateYearRulesBase } from './types.js';
import { capitalGainsFromOtherFormsByTerm } from '../income-docs.js';
import { retirementDistributionsWithCorrective, form4797Amounts, creditableReturns, dollars, num, otherStateBase, panelRows, paymentsFromPanel, paymentsPanel, pos, selfEmployedHealthInsuranceDeductionBy, sourceStateOf, sourcedWhileResident, typedOtherIncomeOfPerson } from './common.js';
import { debtLeftOutForInsolvencyOrBusiness, mainHomeDebtLeftOutOnlyAsSuch, ofBothPeople, shareOfDebtNotOnFederalReturn, studentLoanDebtLeftOutExceptInBankruptcy } from './canceled-debt.js';
import { otherFederalItemizedDeductions, sumOfOtherFederalItemizedDeductions } from './other-federal-itemized-deductions.js';
import { alimonyPaidAmounts, alimonyReceivedAmounts } from './alimony-amounts.js';
import { formRatio } from './residency.js';
import { noteForTypedAmountsWithoutPerson } from './typed-amounts-of-each-spouse.js';
import { allocationLinesWithoutOtherIncomeItems, federalOtherIncomeInTypedAmountField, otherIncomeOnStateLines, type OtherIncomeOnStateLines, type StateLineOfOtherIncome } from './schedule-one-other-income.js';

const MSDOR = 'https://www.dor.ms.gov/sites/default/files/tax-forms/individual';

export interface MsYearRules extends StateYearRulesBase {
  /** Schedule of Tax Computation: 0% on the first `zeroBand` of each column's taxable income, `rate` on the rest. */
  zeroBand: number;
  rate: number;
  /** Line 11 filing status exemptions (married filing separate: line 11 is the joint amount, halved on line 15). */
  exemption: { married: number; headOfFamily: number; single: number };
  /** Line 10: per dependent and per age 65 / blind box. */
  additionalExemption: number;
  /** Line 14 standard deduction by status. */
  standardDeduction: { married: number; separate: number; headOfFamily: number; single: number };
  /** Who must file: gross income over these plus `additionalExemption` per dependent. */
  filingThreshold: { single: number; married: number };
  /** Line 55: National Guard or Reserve pay excluded per taxpayer. */
  nationalGuardCap: number;
  /** Line 57: MACS contributions deductible per year (joint / other). */
  macsCap: { joint: number; other: number };
  /** Credit code 44: 25% of the federal dependent care credit, federal AGI not over $50,000. */
  dependentCare: { rate: number; agiLimit: number };
  /** Credit code 27: 25% of long-term care premiums, not over $500 per policy. */
  longTermCare: { rate: number; perPolicy: number };
  /** Line 21 consumer use tax rate; line 22 catastrophe savings tax rate. */
  useTaxRate: number;
  catastropheTaxRate: number;
  provisional: string[];
}

// Booklet p. 6 (2024 and 2025) and the DOR exemption and deduction charts: exemption $12,000 married / $8,000 head of
// family / $6,000 single, $1,500 per dependent and per age 65 or blind box; standard deduction $4,600 / $2,300 /
// $3,400 / $2,300. Who must file (p. 4): $8,300 single, $16,600 married, plus $1,500 per dependent.
const BASE = {
  zeroBand: 10000,
  exemption: { married: 12000, headOfFamily: 8000, single: 6000 },
  additionalExemption: 1500,
  standardDeduction: { married: 4600, separate: 2300, headOfFamily: 3400, single: 2300 },
  filingThreshold: { single: 8300, married: 16600 },
  nationalGuardCap: 15000, // p. 13 line 55: "the $15,000 statutory exclusion per taxpayer"
  macsCap: { joint: 20000, other: 10000 }, // p. 13 lines 56-57
  dependentCare: { rate: 0.25, agiLimit: 50000 }, // p. 20: 25% of the federal credit, federal AGI not more than $50,000
  longTermCare: { rate: 0.25, perPolicy: 500 }, // p. 17: 25% of premiums not to exceed $500 per policy
  useTaxRate: 0.07, // p. 8 line 21
  catastropheTaxRate: 0.025, // p. 8 line 22: "taxed an additional 2.5%"
};

export const MS_RULES: Partial<Record<TaxYear, MsYearRules>> = {
  2024: { ...BASE, sources: [`${MSDOR}/80100241.pdf`, `${MSDOR}/80105248.pdf`, `${MSDOR}/80108248.pdf`], rate: 0.047, provisional: [] }, // p. 22: "4.7% on taxable income in excess of $10,000"
  2025: { ...BASE, sources: [`${MSDOR}/80100251%202.pdf`, `${MSDOR}/80105258%201.pdf`, `${MSDOR}/80108258%201.pdf`], rate: 0.044, provisional: [] }, // p. 22: "4.4%"
  // 2026: HB 531 (2022), printed in the 2024 and 2025 booklets, and the DOR tax rates page: "Tax Year 2026 Excess of
  // $10,000 of Taxable Income is taxed @ 4%". The exemptions and standard deduction are fixed in statute (DOR charts).
  2026: {
    ...BASE, sources: [`${MSDOR}/80100251%202.pdf`, 'https://www.dor.ms.gov/individual/tax-rates'], rate: 0.04,
    provisional: ['The 2026 Form 80-105 is not published yet: the 4% rate is from HB 531 (2022) and the Department\'s tax rates page; the exemptions, standard deduction and credits are the statutory amounts on the 2025 forms.'],
  },
};

/** Form 80-105 filing status (lines 1-5). */
const STATUS_LABEL: Record<string, string> = {
  '1': 'Married filing joint or combined return', '2': 'Married, spouse died in the tax year', '3': 'Married filing separate returns',
  '4': 'Head of family', '5': 'Single',
};
type MsCode = '1' | '2' | '3' | '4' | '5';

/** The Form 80-105 status for the federal status (booklet pp. 5-6). A qualifying surviving spouse is a head of family. */
export function msFilingStatus(status: FilingStatus): MsCode {
  if (status === 'married_joint') return '1';
  if (status === 'married_separate') return '3';
  if (status === 'head_of_household' || status === 'qualifying_surviving_spouse') return '4';
  return '5';
}

/** Schedule of Tax Computation: tax on each column's taxable income (booklet p. 27), rounded to whole dollars. */
export function msTax(taxableA: number, taxableB: number, rules: MsYearRules): number {
  // A positive and a negative column are combined and figured in column A (booklet p. 7, line 17).
  let a = taxableA;
  let b = taxableB;
  if ((a < 0 && b > 0) || (b < 0 && a > 0)) { a = a + b; b = 0; }
  const excess = Math.max(0, a - rules.zeroBand) + Math.max(0, b - rules.zeroBand);
  return dollars(excess * rules.rate);
}

/**
 * Divide the exemptions and the deduction between the columns of a combined return ("in any manner they choose", p.
 * 6) to give the least tax: first against each column's income over the $10,000 band, then down to zero; any rest stays
 * in column A. Returns the part for column A.
 */
export function msAllocate(total: number, agiA: number, agiB: number, zeroBand: number): number {
  let left = Math.max(0, total);
  let a = 0;
  const takeA1 = Math.min(left, Math.max(0, agiA - zeroBand)); a += takeA1; left -= takeA1;
  const takeB1 = Math.min(left, Math.max(0, agiB - zeroBand)); left -= takeB1;
  const takeA2 = Math.min(left, Math.max(0, Math.min(zeroBand, agiA))); a += takeA2; left -= takeA2;
  const takeB2 = Math.min(left, Math.max(0, Math.min(zeroBand, agiB))); left -= takeB2;
  return a + left;
}

type Who = PersonRole;
const WHO: Who[] = ['taxpayer', 'spouse'];
type ByWho = Record<Who, number>;
const both = (): ByWho => ({ taxpayer: 0, spouse: 0 });

/** "A person is 65 years of age on the day before his 65th birthday" (p. 6), status on the last day of the year. */
function is65(dateOfBirth: string | undefined, year: number): boolean {
  return !!dateOfBirth && dateOfBirth <= `${year - 64}-01-01`;
}

const INCOME_LINES = ['38', '39', '40', '41', '42', '43', '44', '45', '46', '47', '48'];
const ADJ_LINES = ['50', '51', '52', '53', '54', '55', '56', '57', '58', '59', '60', '61', '62', '63', '64'];

/** Lines 38-48 and 50-64 by person (the spouse's part only on a joint return). */
interface MsFacts { joint: boolean; L: Record<string, ByWho>; notes: string[]; msWinnings: number; allWinnings: number }

/**
 * Schedule N (line 48) and the federal Schedule 1 amounts. Miss. Code 27-7-15(1): gross income is "income derived from
 * any source whatever", "in the taxable year in which received by the taxpayer". 27-7-15(4)(r), (aa) and (ii) name what
 * is withdrawn from medical savings, health savings and ABLE accounts for other purposes as gross income. No paragraph
 * of 27-7-15(4) leaves out canceled debt (but for 2020 and 2021 relief laws), prizes or taxable scholarships.
 */
/**
 * Canceled debt left out federally that is Mississippi income (Schedule N): "we do not follow federal provisions for
 * cancellation of debt. All COD is included in gross income ... with the exception of debt discharged through bankruptcy"
 * (Department of Revenue Notice 80-19-001, January 28, 2019). Main home debt is not added: Miss. Code 27-7-15(4)(mm),
 * which is newer, may exempt it (docs/owner_actions.md B75).
 */
function msCanceledDebtLeftOutFederally(ctx: StateContext): Record<PersonRole, number> {
  const typed = panelRows(ctx, 'ms-schedule-n').filter(r => String(r.kind || 'add') !== 'subtract' && pos(r.amount) > 0);
  if (typed.length && !typed.some(r => r.federalOtherIncomeInTypedAmount === 'no')) return { taxpayer: 0, spouse: 0 };
  const debts = debtLeftOutForInsolvencyOrBusiness(ctx);
  const loans = studentLoanDebtLeftOutExceptInBankruptcy(ctx);
  return { taxpayer: debts.taxpayer + loans.taxpayer, spouse: debts.spouse + loans.spouse };
}
const MS_NOT_RECEIVED_INCOME = 'Mississippi taxes income "for the taxable year in which received" (Miss. Code 27-7-15(1)), and an inclusion under section 951 or 951A is not a payment you received. If Mississippi taxes it in your case, enter it on Schedule N.';
const MS_SCHEDULE_N = { line: '48' };
const MS_LINE_OF_OTHER_INCOME: StateLineOfOtherIncome = {
  '8c': MS_SCHEDULE_N, '8e medical savings account': MS_SCHEDULE_N, '8e typed': MS_SCHEDULE_N, '8f': MS_SCHEDULE_N, '8g': MS_SCHEDULE_N,
  '8h': MS_SCHEDULE_N, '8i': MS_SCHEDULE_N, '8j': MS_SCHEDULE_N, '8k': MS_SCHEDULE_N, '8l': MS_SCHEDULE_N, '8m': MS_SCHEDULE_N,
  '8n': { leftOut: MS_NOT_RECEIVED_INCOME }, '8o': { leftOut: MS_NOT_RECEIVED_INCOME }, '8q': MS_SCHEDULE_N, '8r': MS_SCHEDULE_N,
  '8t': { leftOut: 'Mississippi exempts retirement income, but taxes deferred compensation received before you met the plan\'s retirement age or service requirement (instructions, taxable pensions and annuities). If that is your case, enter it on Schedule N.' },
  '8u': MS_SCHEDULE_N, '8v': MS_SCHEDULE_N,
};
const msOtherIncomeOnScheduleN = (ctx: StateContext): OtherIncomeOnStateLines =>
  otherIncomeOnStateLines(ctx, 'MS', MS_LINE_OF_OTHER_INCOME, () => panelRows(ctx, 'ms-schedule-n').filter(r => String(r.kind || 'add') !== 'subtract'), () => 'Other income (Schedule N)');

function gatherFacts(ctx: StateContext, rules: MsYearRules): MsFacts {
  const fed = ctx.federal;
  const input = ctx.input;
  const joint = input.filingStatus === 'married_joint';
  const ownerOf = (x: { owner?: unknown }): Who => (joint && x.owner === 'spouse' ? 'spouse' : 'taxpayer');
  const sources = input.otherIncome?.sources || [];
  const incomeLines = fed.incomeLines || {};
  const s1 = fed.schedule1Lines || {};
  const notes: string[] = [];
  const L: Record<string, ByWho> = {};
  INCOME_LINES.concat(ADJ_LINES).forEach(l => { L[l] = both(); });
  const split = (line: string, total: number, shares: ByWho) => {
    const sum = shares.taxpayer + shares.spouse;
    const sp = joint && sum !== 0 ? total * shares.spouse / sum : 0;
    L[line].spouse += sp;
    L[line].taxpayer += total - sp;
  };

  // Line 38: wages (W-2 box 1).
  WHO.forEach(w => { L['38'][w] = pos(fed.personIncome?.[w]?.wages); });
  // Line 39: business income (Schedule C); line 42: farm (Schedule F); split by each person's self-employment profit.
  const se: ByWho = { taxpayer: num(fed.personIncome?.taxpayer?.selfEmploymentProfit), spouse: num(fed.personIncome?.spouse?.selfEmploymentProfit) };
  split('39', num(s1['3']), se);
  split('42', num(s1['6']), se);
  // Line 40: capital gain or loss as on the federal return (Form 1040 line 7), less the exclusion for Mississippi
  // business interests; the spouse's part from the spouse's own sales.
  const capFacts = panelRows(ctx, 'ms-income-facts');
  const fedCap = num(incomeLines['7']);
  let spouseCap = 0;
  if (joint) {
    (input.otherIncome?.capitalSales || []).forEach(s => { if (s.owner === 'spouse') spouseCap += num(s.proceeds) - num(s.costBasis) + num(s.adjustmentAmount); });
    sources.forEach(s => { if (s.owner === 'spouse' && s.type === '1099-DIV') spouseCap += pos(s.capitalGainDistributions); });
    const spouseGainsFromOtherForms = capitalGainsFromOtherFormsByTerm(input.otherIncome?.capitalGainsFromOtherForms, 'spouse');
    spouseCap += form4797Amounts(input, fed, { owner: 'spouse' }).capital + spouseGainsFromOtherForms.short + spouseGainsFromOtherForms.long;
    spouseCap = fedCap >= 0 ? Math.max(0, Math.min(spouseCap, fedCap)) : Math.min(0, Math.max(spouseCap, fedCap));
  }
  L['40'].spouse += spouseCap;
  L['40'].taxpayer += fedCap - spouseCap;
  capFacts.forEach(r => { L['40'][ownerOf(r)] -= pos(r.msBusinessGainExclusion); });
  // Line 41: rents, royalties, partnerships (Schedule E); K-1s by owner, the rest the taxpayer's.
  const k1Spouse = joint ? sources.filter(s => s.type === 'Schedule K-1' && s.owner === 'spouse').reduce((a, s) => a + num(s.amount), 0) : 0;
  L['41'].spouse += k1Spouse;
  L['41'].taxpayer += num(s1['5']) - k1Spouse;
  // Line 43: Schedule B interest (federal line 2b) less U.S. and Mississippi obligation interest, plus other states'
  // bond interest ("Interest on obligations of other ... states ... outside of Mississippi is taxable", p. 11).
  const intShare = both();
  const usInt = both();
  const muni = both();
  sources.forEach(s => {
    const w = ownerOf(s);
    if (s.type === '1099-INT') {
      intShare[w] += pos(s.amount) + pos(s.treasuryInterest);
      usInt[w] += Math.max(0, pos(s.treasuryInterest) - pos(s.treasuryBondPremium));
      muni[w] += Math.max(0, pos(s.taxExemptInterest) - pos(s.taxExemptBondPremium));
    }
    if (s.type === '1099-DIV') muni[w] += pos(s.exemptInterestDividends);
  });
  const divNontax = both();
  capFacts.forEach(r => {
    const w = ownerOf(r);
    usInt[w] += pos(r.usObligationOther);
    muni[w] = Math.max(0, muni[w] - pos(r.mississippiBondInterest)) + pos(r.otherStateInterestNotOn1099);
    divNontax[w] += pos(r.nontaxableDividends);
  });
  split('43', num(incomeLines['2b']), intShare);
  WHO.forEach(w => { L['43'][w] += muni[w] - usInt[w]; });
  // Line 44: Schedule B dividends (federal line 3b) less the Mississippi nontaxable part.
  const divShare = both();
  sources.forEach(s => { if (s.type === '1099-DIV') divShare[ownerOf(s)] += pos(s.amount); });
  split('44', num(incomeLines['3b']), divShare);
  WHO.forEach(w => { L['44'][w] -= divNontax[w]; });
  // Line 45: alimony received, by the person on each agreement. Taxed, and on line 53 deducted, as on the federal return
  // ("to the extent allowable for federal"; not under agreements made or changed after December 31, 2018).
  const alimonyReceived = alimonyReceivedAmounts(ctx);
  WHO.forEach(w => { L['45'][w] += alimonyReceived.onFederalReturnBy[w]; });
  // Line 46: pensions and annuities that are not exempt retirement income: those taxed as early distributions (the
  // federal 10% additional tax applies) and those the user marks (separation pay, deferred compensation before
  // retirement age). Social Security and Railroad Retirement are not income.
  const retire = panelRows(ctx, 'ms-retirement');
  retirementDistributionsWithCorrective(fed).forEach(d => {
    if (d.line === 'none') return;
    const w: Who = joint && d.owner === 'spouse' ? 'spouse' : 'taxpayer';
    const row = retire.find(r => String(r.sourceId) === String(d.id)) || {};
    const kind = String(row.kind || 'auto');
    const taxable = pos(d.taxable);
    // "Pensions and annuities that are taxable as early or excess distributions ... do not qualify for exemption".
    const isExcess = (fed.correctiveDistributions || []).some(c => c.id === d.id);
    if (kind === 'taxable' || (kind === 'auto' && (isExcess || pos(d.additionalTax) > 0))) L['46'][w] += taxable;
  });
  // Line 47: unemployment (1099-G box 1).
  const ui = both();
  sources.forEach(s => { if (s.type === '1099-G') ui[ownerOf(s)] += pos(s.amount); });
  split('47', num(s1['7']), ui);
  // Line 48 (Schedule N): other income as on federal Schedule 1 lines 8b, 8d and 8z, without Mississippi casino
  // winnings (Miss. Code Ann. 27-7-901: not Mississippi income), plus the typed Schedule N items.
  let msWinnings = 0;
  let allWinnings = 0;
  const gamb = both();
  sources.forEach(s => {
    if (s.type !== 'W-2G') return;
    allWinnings += pos(s.amount);
    if (sourceStateOf(s, 'MS') === 'MS') msWinnings += pos(s.amount);
    else gamb[ownerOf(s)] += pos(s.amount);
  });
  // Winnings on no Form W-2G: the 3% casino tax is only on winnings reported on a Form W-2G or 1099, so these stay income.
  const typedOtherIncome = typedOtherIncomeOfPerson(ctx);
  WHO.forEach(w => { gamb[w] += pos(typedOtherIncome[w]['8b']); allWinnings += pos(typedOtherIncome[w]['8b']); });
  const other = both();
  sources.forEach(s => { if (s.type === 'Other' || s.type === '1099-MISC') other[ownerOf(s)] += num(s.amount); });
  const nonMsGamb = Math.max(0, num(s1['8b']) - msWinnings);
  split('48', nonMsGamb, gamb);
  split('48', num(s1['8z']), other);
  // Form 4797 (federal Schedule 1 line 4): the booklet names no line for it; Schedule N takes "other types of income
  // (loss)".
  WHO.forEach(w => { L['48'][w] += joint || w === 'taxpayer' ? form4797Amounts(input, fed, joint ? { owner: w } : {}).ordinary : 0; });
  L['48'].taxpayer += num(s1['8d']);
  // Schedule 1 lines 8c, 8e to 8o and 8q to 8v.
  const otherIncome = msOtherIncomeOnScheduleN(ctx);
  otherIncome.counted.forEach(a => { L['48'][a.owner] += a.amount; });
  notes.push(...otherIncome.notes);
  const debtTaxedByMississippiOnly = msCanceledDebtLeftOutFederally(ctx);
  WHO.forEach(w => { L['48'][w] += debtTaxedByMississippiOnly[w]; });
  if (ofBothPeople(debtTaxedByMississippiOnly) > 0) notes.push(`Mississippi does not follow the federal rules for canceled debt: only debt canceled in bankruptcy is left out. $${dollars(ofBothPeople(debtTaxedByMississippiOnly)).toLocaleString('en-US')} that your federal return leaves out is added on Schedule N.`);
  if (ofBothPeople(mainHomeDebtLeftOutOnlyAsSuch(ctx)) > 0) notes.push('Canceled main home debt: the Department of Revenue said in 2019 that all canceled debt except in bankruptcy is income, but a later law exempts canceled debt "provided for under" the Consolidated Appropriations Act of 2021, which is the act that extended the federal exclusion. It is left out here. Ask the Department before you file.');
  panelRows(ctx, 'ms-schedule-n').forEach(r => { L['48'][ownerOf(r)] += String(r.kind || 'add') === 'subtract' ? -pos(r.amount) : pos(r.amount); });

  // Adjustments, lines 50-64.
  const sa = fed.schedule1Adjustments;
  (sa?.ira?.persons || []).forEach((p, i) => { L['50'][joint && i === 1 ? 'spouse' : 'taxpayer'] += pos(p.deduction); });
  if (!(sa?.ira?.persons || []).length) L['50'].taxpayer += pos(sa?.ira?.deduction);
  (sa?.seRetirement?.plans || []).forEach(p => { L['51'][joint && p.owner === 'spouse' ? 'spouse' : 'taxpayer'] += pos(p.deduction); });
  if (!(sa?.seRetirement?.plans || []).length) L['51'].taxpayer += pos(sa?.seRetirement?.deduction);
  const adjIn = input.adjustments || {};
  sources.forEach(s => { if (s.type === '1099-INT') L['52'][ownerOf(s)] += pos(s.earlyWithdrawalPenalty); });
  L['52'][ownerOf({ owner: adjIn.earlyWithdrawalPenaltyOwner })] += pos(adjIn.earlyWithdrawalPenalty);
  const alimonyPaid = alimonyPaidAmounts(ctx);
  WHO.forEach(w => { L['53'][w] += alimonyPaid.onFederalReturnBy[w]; });
  notes.push(...noteForTypedAmountsWithoutPerson({ incomeWithoutPerson: alimonyReceived.withoutPerson, adjustmentsWithoutPerson: alimonyPaid.withoutPerson }, 'counted in the taxpayer\'s column'));
  // Line 54: moving expenses "to the extent allowable for federal income tax purposes" (attach Form 3903): Schedule 1 line
  // 14, which holds Form 3903 line 5 when the form is entered and the typed amount otherwise.
  L['54'][ownerOf({ owner: adjIn.movingExpensesOwner })] += pos(fed.schedule1AdjustmentLines?.['14']);
  // Line 58: "the Self-Employed Health Insurance Deduction you claimed on your federal income tax return", in the column of
  // the spouse whose business it is.
  const healthInsurance = selfEmployedHealthInsuranceDeductionBy(fed);
  WHO.forEach(w => { L['58'][joint ? w : 'taxpayer'] += healthInsurance[w]; });
  (sa?.hsa?.forms || []).forEach(f => { L['59'][ownerOf(f)] += pos(f.deduction); });
  // Line 61: the deductible part of each spouse's own self-employment tax.
  WHO.forEach(w => { L['61'][joint ? w : 'taxpayer'] += pos(fed.otherTaxesCalc?.scheduleSEBy?.[w]?.tax) / 2; });
  // Typed adjustments: National Guard pay ($15,000 per taxpayer), MPACT, MACS (cap per return), catastrophe savings,
  // first-time home buyer, agricultural disaster, ABLE.
  let macs = 0;
  panelRows(ctx, 'ms-adjustments').forEach(r => {
    const line = String(r.line || '');
    const w = ownerOf(r);
    const amt = pos(r.amount);
    if (line === '55') L['55'][w] += amt;
    else if (line === '57') macs += amt;
    else if (['56', '60', '62', '63', '64'].includes(line)) L[line][w] += amt;
  });
  WHO.forEach(w => { L['55'][w] = Math.min(rules.nationalGuardCap, L['55'][w]); });
  const macsCap = joint ? rules.macsCap.joint : rules.macsCap.other;
  L['57'].taxpayer += Math.min(macsCap, macs);
  if (macs > macsCap) notes.push(`Line 57: MACS contributions are deductible up to $${macsCap} a year; $${dollars(macs - macsCap)} is not deducted.`);

  Object.keys(L).forEach(l => { L[l].taxpayer = dollars(L[l].taxpayer); L[l].spouse = dollars(L[l].spouse); });
  return { joint, L, notes, msWinnings, allWinnings };
}

function computeMs(ctx: StateContext, rules: MsYearRules): StateComputation {
  const fed = ctx.federal;
  const input = ctx.input;
  const year = ctx.year;
  const facts = gatherFacts(ctx, rules);
  const notes: string[] = [...facts.notes];
  const lines: Record<string, number> = {};
  const filing = panelRows(ctx, 'ms-filing')[0] || {};
  let code = msFilingStatus(input.filingStatus);
  if (code === '1' && filing.spouseDied) code = '2';
  const depCalc = fed.dependentsCalc;
  const dependents = depCalc.fromList ? depCalc.people.filter(p => p.dependent).length
    : pos(input.dependents?.childrenCount) + pos(input.dependents?.otherDependentsCount);
  if (code === '4' && dependents === 0) {
    notes.push('Head of family needs a dependent living with you all year (booklet p. 6): with none listed, the return uses the single status.');
    code = '5';
  }
  const married = code === '1' || code === '2' || code === '3';

  // ---- Page 2: income and adjustments by column. Column B only on a combined return (both spouses had income).
  const tot = (l: string) => facts.L[l].taxpayer + facts.L[l].spouse;
  const agiOf = (w: Who) => INCOME_LINES.reduce((s, l) => s + facts.L[l][w], 0) - ADJ_LINES.reduce((s, l) => s + facts.L[l][w], 0);
  const spouseIncome = INCOME_LINES.reduce((s, l) => s + facts.L[l].spouse, 0);
  const combined = (code === '1' || code === '2') && facts.joint && spouseIncome > 0 && String(filing.method || 'auto') !== 'joint';
  const colB = (l: string) => (combined ? facts.L[l].spouse : 0);
  const colA = (l: string) => (combined ? facts.L[l].taxpayer : tot(l));
  INCOME_LINES.concat(ADJ_LINES).forEach(l => { lines[l] = colA(l); if (combined) lines[`${l}-B`] = colB(l); });
  lines['49'] = INCOME_LINES.reduce((s, l) => s + colA(l), 0);
  lines['65'] = ADJ_LINES.reduce((s, l) => s + colA(l), 0);
  lines['66'] = lines['49'] - lines['65'];
  if (combined) {
    lines['49-B'] = INCOME_LINES.reduce((s, l) => s + colB(l), 0);
    lines['65-B'] = ADJ_LINES.reduce((s, l) => s + colB(l), 0);
    lines['66-B'] = lines['49-B'] - lines['65-B'];
  }
  const agiA = combined ? agiOf('taxpayer') : lines['66'];
  const agiB = combined ? agiOf('spouse') : 0;
  lines['13'] = agiA;
  if (combined) lines['13-B'] = agiB;

  // ---- Exemptions, lines 6-12 and 15.
  const info = (w: Who) => (w === 'spouse' ? input.spouse : input.taxpayer) || {};
  const people: Who[] = married ? ['taxpayer', 'spouse'] : ['taxpayer'];
  let boxes = 0;
  people.forEach(w => { if (is65(info(w).dateOfBirth, year)) boxes += 1; if (info(w).blind) boxes += 1; });
  lines['7'] = dependents;
  lines['8'] = boxes;
  lines['9'] = dependents + boxes;
  lines['10'] = lines['9'] * rules.additionalExemption;
  lines['11'] = married ? rules.exemption.married : code === '4' ? rules.exemption.headOfFamily : rules.exemption.single;
  lines['12'] = lines['10'] + lines['11'];
  const exemptions = code === '3' ? dollars(lines['12'] / 2) : lines['12'];

  // ---- Line 14: standard deduction or Form 80-108 Schedule A.
  const ded = panelRows(ctx, 'ms-deduction')[0] || {};
  const sa = fed.itemizedCalc.scheduleALines || {};
  const A: Record<string, number> = {};
  A['1'] = dollars(num(fed.agiCalc.result));
  A['2a'] = dollars(pos(sa['1']));
  A['2b'] = dollars(Math.max(0, A['1']) * 0.075);
  A['2c'] = Math.max(0, A['2a'] - A['2b']);
  // Line 3: taxes as allowed federally (Schedule A line 7) less state income taxes or the taxes in lieu of them; read as
  // the real estate and personal property taxes within the federal limit.
  A['3a'] = dollars(pos(sa['7']));
  A['3c'] = Math.min(A['3a'], dollars(pos(sa['5b']) + pos(sa['5c'])));
  A['3b'] = A['3a'] - A['3c'];
  A['4'] = dollars(pos(sa['10']));
  A['5'] = dollars(pos(sa['14']));
  A['6'] = dollars(pos(sa['15']));
  // Line 7a: "Refer to federal instructions ... Enter the amount from Federal Form 1040, Schedule A": all of federal line 16.
  const gamblingLosses = dollars(pos(sa['16']));
  A['7a'] = dollars(pos(sa['16']) + sumOfOtherFederalItemizedDeductions(otherFederalItemizedDeductions(ctx)));
  // Line 7b: Mississippi gaming losses are not deductible; without the user's figure, the share of the federal gambling
  // losses that matches the share of winnings from Mississippi casinos.
  const typedMsLoss = ded.msGamingLosses;
  A['7b'] = typedMsLoss !== undefined && String(typedMsLoss) !== '' ? Math.min(gamblingLosses, dollars(pos(typedMsLoss)))
    : facts.allWinnings > 0 ? dollars(gamblingLosses * facts.msWinnings / facts.allWinnings) : 0;
  A['7c'] = A['7a'] - A['7b'];
  A['8'] = A['2c'] + A['3c'] + A['4'] + A['5'] + A['6'] + A['7c'];
  const sd = rules.standardDeduction;
  const standard = married ? (code === '3' ? sd.separate : sd.married) : code === '4' ? sd.headOfFamily : sd.single;
  const choice = String(ded.choice || 'auto');
  const mustItemize = code === '3' && !!ded.spouseItemizes;
  const itemize = mustItemize || choice === 'itemized' || (choice !== 'standard' && A['8'] > standard);
  const deduction = itemize ? A['8'] : standard;
  lines['14-itemized'] = itemize ? 1 : 0;
  if (mustItemize && A['8'] < standard) notes.push('Your spouse itemizes, so you must itemize too (booklet p. 7).');

  // ---- Lines 14-17 by column: a combined return divides the deduction and exemptions to give the least tax.
  let d14A = deduction;
  let d15A = exemptions;
  if (combined) {
    const allocA = msAllocate(deduction + exemptions, agiA, agiB, rules.zeroBand);
    d14A = Math.min(deduction, allocA);
    d15A = allocA - d14A;
  }
  lines['14'] = d14A;
  lines['15'] = d15A;
  lines['16'] = agiA - d14A - d15A;
  if (combined) {
    lines['14-B'] = deduction - d14A;
    lines['15-B'] = exemptions - d15A;
    lines['16-B'] = agiB - lines['14-B'] - lines['15-B'];
  }
  lines['17'] = msTax(lines['16'], combined ? lines['16-B'] : 0, rules);

  // ---- Lines 18-23: credits and other taxes.
  const osc = msOtherStateCredit(ctx, rules, { tax: lines['17'], income: Math.max(0, agiA + agiB) });
  lines['18'] = dollars(osc.total);
  Object.assign(lines, osc.lines);
  notes.push(...osc.notes);
  const cr = panelRows(ctx, 'ms-credits')[0] || {};
  const C: Record<string, number> = {};
  // Code 44: 25% of the federal dependent care credit claimed (Form 2441 line 11), federal AGI not over $50,000.
  const fed2441 = pos((fed.creditsCalc.form2441 || {})['11']);
  C['44'] = num(fed.agiCalc.result) <= rules.dependentCare.agiLimit ? dollars(fed2441 * rules.dependentCare.rate) : 0;
  // Code 27: 25% of each long-term care policy's premiums, not over $500 a policy.
  C['27'] = panelRows(ctx, 'ms-long-term-care').reduce((s, r) => s + Math.min(rules.longTermCare.perPolicy, dollars(pos(r.premiums) * rules.longTermCare.rate)), 0);
  C['25'] = dollars(pos(cr.adoption));
  C['other'] = dollars(pos(cr.otherCredits));
  lines['19'] = C['44'] + C['27'] + C['25'] + C['other'];
  Object.entries(C).forEach(([k, v]) => { lines[`401-${k}`] = v; });
  lines['20'] = Math.max(0, lines['17'] - lines['18'] - lines['19']);
  const other = panelRows(ctx, 'ms-other-taxes')[0] || {};
  lines['21'] = dollars(pos(other.useTaxPurchases) * rules.useTaxRate);
  lines['22'] = dollars(pos(other.catastropheNonqualified) * rules.catastropheTaxRate);
  lines['23'] = lines['20'] + lines['21'] + lines['22'];

  // ---- Payments, lines 24-37. Mississippi gaming withholding (W-2G) is not a payment (p. 8).
  const wdocs = ctx.documents.filter(d => d.stateTaxWithheld > 0 && d.kind !== 'W-2G');
  lines['24'] = dollars(wdocs.reduce((s, d) => s + d.stateTaxWithheld, 0));
  const paid = paymentsFromPanel(ctx, { estimated: '25', priorYearOverpayment: '25', extension: '25' });
  lines['25'] = dollars(paid.reduce((s, p) => s + p.amount, 0));
  lines['26'] = dollars(pos(cr.pteCredit));
  lines['28'] = lines['24'] + lines['25'] + lines['26'];
  lines['29'] = Math.max(0, lines['28'] - lines['23']);
  lines['31'] = lines['29'];
  const pay = panelRows(ctx, 'ms-payments')[0] || {};
  let left = lines['31'];
  const take = (v: unknown) => { const x = Math.min(left, dollars(pos(v))); left -= x; return x; };
  lines['32'] = take(pay.creditForward);
  lines['33'] = take(pay.contributions);
  lines['34'] = lines['31'] - lines['32'] - lines['33'];
  lines['35'] = Math.max(0, lines['23'] - lines['28']);
  lines['37'] = lines['35'];
  if (lines['32'] + lines['33'] > 0) notes.push(`Of your $${lines['31']} overpayment, $${lines['32'] + lines['33']} goes to next year's estimated tax (line 32) or voluntary contributions (line 33); $${lines['34']} is refunded.`);
  if (lines['23'] > 200 && lines['24'] < dollars(lines['23'] * 0.8) && lines['25'] === 0) notes.push('Less than 80% of the tax was withheld and the tax is over $200: interest on underestimated tax may apply (Form 80-320, line 30), not figured here.');

  // ---- Notes: filing requirement (p. 4), combined return, gambling.
  const threshold = (married ? rules.filingThreshold.married : rules.filingThreshold.single) + rules.additionalExemption * dependents;
  if (agiA + agiB <= threshold && lines['24'] === 0) notes.push(`Gross income is not over $${threshold}: a Mississippi return is not required unless tax was withheld (booklet p. 4).`);
  if (combined) notes.push(`Combined return: each spouse's income is in its own column, each with $${rules.zeroBand} taxed at 0%; the deduction and exemptions are divided between the columns to give the least tax (booklet p. 6).`);
  if (facts.msWinnings > 0) notes.push(`Mississippi casino winnings ($${dollars(facts.msWinnings)}) are not Mississippi income and the 3% casino withholding is not a payment (booklet p. 15).`);
  rules.provisional.forEach(n => notes.push(n));

  const nonref = (id: string, line: string, label: string, amount: number): StateCredit => ({ id, line, label, amount, refundable: false });
  const credits: StateCredit[] = [
    nonref('other_states', '18', 'Credit for tax paid to another state (Form 80-160)', lines['18']),
    nonref('dependent_care', '19', 'Dependent care credit (code 44: 25% of the federal credit)', C['44']),
    nonref('long_term_care', '19', 'Long-term care insurance credit (code 27)', C['27']),
    nonref('adoption', '19', 'Child adoption credit (code 25)', C['25']),
    nonref('other_credits', '19', 'Other Form 80-401 credits', C['other']),
  ].filter(c => c.amount > 0);
  const otherTaxes: StateLine[] = [];
  if (lines['21']) otherTaxes.push({ line: '21', label: 'Consumer use tax (7%)', amount: lines['21'] });
  if (lines['22']) otherTaxes.push({ line: '22', label: 'Catastrophe savings tax (2.5%)', amount: lines['22'] });
  const payments: StatePayment[] = [];
  if (lines['24'] > 0) payments.push({ id: 'withholding', line: '24', label: 'Mississippi income tax withheld (Form 80-107)', amount: lines['24'], sourceIds: wdocs.map(d => d.sourceId) });
  paid.forEach(p => payments.push({ ...p, amount: dollars(p.amount), line: '25' }));
  if (lines['26'] > 0) payments.push({ id: 'pte_credit', line: '26', label: 'Credit for tax paid by an electing pass-through entity (Form 80-161)', amount: lines['26'] });

  const step = (line: string, label: string): StateLine => ({ line, label, amount: lines[line] + (combined && lines[`${line}-B`] !== undefined ? lines[`${line}-B`] : 0) });
  const steps: StateLine[] = [
    step('38', 'Wages'), step('39', 'Business income'), step('40', 'Capital gain or loss'), step('41', 'Rents, partnerships, S corporations'),
    step('43', 'Interest (Schedule B)'), step('44', 'Dividends'), step('46', 'Taxable pensions and annuities'), step('47', 'Unemployment'),
    step('48', 'Other income (Schedule N)'), step('49', 'Total income'), step('65', 'Total adjustments'), step('13', 'Mississippi adjusted gross income'),
    step('14', itemize ? 'Itemized deductions (Form 80-108)' : 'Standard deduction'), step('15', 'Exemptions'),
    step('16', 'Mississippi taxable income'), step('17', `Income tax (0% on $${rules.zeroBand}, ${(rules.rate * 100).toFixed(2).replace(/0$/, '')}% above)`),
    step('18', 'Credit for tax paid to another state'), step('19', 'Other credits (Form 80-401)'), step('20', 'Net income tax'),
    step('21', 'Consumer use tax'), step('23', 'Total Mississippi income tax'), step('28', 'Total payments'), step('34', 'Refund'), step('37', 'Total due'),
  ];

  return {
    filingStatus: code,
    filingStatusLabel: STATUS_LABEL[code] + (combined ? ' (combined: two columns)' : ''),
    startingPoint: { label: 'Form 80-105 line 49: total income (built from the federal income lines)', amount: lines['49'] + (combined ? lines['49-B'] : 0) },
    stateIncome: agiA + agiB,
    deductions: deduction,
    exemptions,
    taxableIncome: Math.max(0, lines['16'] + (combined ? lines['16-B'] : 0)),
    taxBeforeCredits: lines['17'],
    credits,
    otherTaxes,
    payments,
    lines: Object.assign(lines, Object.fromEntries(Object.entries(A).map(([k, v]) => [`A-${k}`, v]))),
    steps,
    notes,
    creditedStates: osc.credited,
    // What another state's credit reads: Mississippi AGI and the tax after the Form 80-401 credits.
    creditBase: { income: Math.max(0, agiA + agiB), tax: Math.max(0, lines['17'] - lines['19']) },
  };
}

/**
 * Form 80-160, Tax Credit for Income Tax Paid to One or More Other States (2024 and 2025 forms and their line
 * instructions; same lines both years, the rate 4.7% / 4.4%). Residents only (Form 80-105 line 18). Per other state:
 * line 1 the income earned in that state, lines 2 and 3 the deduction and exemptions claimed on its return, line 4 its
 * taxable income; column 6 the total of line 4. Line 5 = each state's line 4 / column 6 (the form's field: a percent to
 * two decimals). Lines 6-7: the first $10,000 of column 6 at 0% and the rest at the Mississippi rate (column B), times
 * line 5 for each state; line 8 = lines 6 + 7; line 9 the income tax due the other state (its credits are not tax paid);
 * line 10 the lesser of 8 and 9, totalled in column 6; line 11 Form 80-105 line 17; line 12 the lesser of 10 and 11.
 */
export function msOtherStateCredit(ctx: StateContext, rules: MsYearRules, home: OtherStateCreditHome): OtherStateCreditResult {
  const out: OtherStateCreditResult = { total: 0, credited: [], lines: {}, notes: [] };
  if (ctx.residency !== 'resident') return out;
  const rows: { state: string; l1: number; l4: number; l9: number }[] = [];
  creditableReturns(ctx).forEach(r => {
    // Only income "earned therein and taxed by Mississippi": the state must hold income received while a resident.
    if (dollars(sourcedWhileResident(ctx, r)['11'] || 0) <= 0) return;
    const base = otherStateBase(r);
    const l1 = Math.max(0, dollars(base.income));
    const taxable = Math.max(0, dollars(r.stateTaxableIncome > 0 ? r.stateTaxableIncome : base.income));
    rows.push({ state: r.state, l1, l4: l1 > 0 ? Math.min(l1, taxable) : taxable, l9: dollars(base.tax) });
  });
  if (!rows.length) return out;
  const W: Record<string, number> = {};
  W['160-4-6'] = rows.reduce((t, x) => t + x.l4, 0);
  W['160-6A'] = Math.min(rules.zeroBand, W['160-4-6']);
  W['160-7A'] = Math.max(0, W['160-4-6'] - rules.zeroBand);
  W['160-7B'] = dollars(W['160-7A'] * rules.rate);
  let total10 = 0;
  const per = rows.map(x => {
    const ratio = formRatio(x.l4, W['160-4-6'], 4);
    const l8 = dollars(W['160-7B'] * ratio); // line 6 is $0 in each state's column
    const l10 = Math.min(l8, x.l9);
    total10 += l10;
    W[`160-${x.state}-1`] = x.l1;
    W[`160-${x.state}-2+3`] = x.l1 - x.l4;
    W[`160-${x.state}-4`] = x.l4;
    W[`160-${x.state}-5-x10000`] = Math.round(ratio * 10000);
    W[`160-${x.state}-7`] = l8;
    W[`160-${x.state}-8`] = l8;
    W[`160-${x.state}-9`] = x.l9;
    W[`160-${x.state}-10`] = l10;
    return { ...x, l8, l10 };
  });
  W['160-10-6'] = total10;
  W['160-11'] = Math.max(0, home.tax);
  W['160-12'] = Math.min(W['160-10-6'], W['160-11']);
  out.total = W['160-12'];
  out.lines = W;
  let left = out.total;
  per.forEach((x, i) => {
    const allowed = i === per.length - 1 ? left : Math.min(left, x.l10);
    left -= allowed;
    out.credited.push({ fromState: x.state, sourceTaxPaid: x.l9, homeAttributableTax: x.l8, creditAllowed: allowed });
  });
  out.notes.push(`Form 80-160: line 4 is each other state's taxable income and line 9 its tax as this app figures that return; the credit is limited to the Mississippi tax on that income (0% on the first $${rules.zeroBand}) and to the Mississippi tax on line 17. Attach a copy of each other state's return and proof of payment (a W-2 is not proof).`);
  if (rows.length > 3) out.notes.push('Form 80-160 has three state columns: use a second form for the other states.');
  return out;
}

/**
 * WP-M1: part-year resident return, Form 80-205. Read 2026-12-02: the 2024 and 2025 Resident, Non-Resident and
 * Part-Year Resident Income Tax Instructions (80100241.pdf; "80100251 2.pdf", pp. 4, 12-14 and 27) and Form 80-205
 * (2024 "80205248.pdf", 2025 "80205258 1.pdf"; the two years have the same lines).
 *
 * A part-year resident is "taxed only on income earned while a resident of Mississippi and you will prorate your
 * deductions and exemptions" (p. 4). Page 2 has two columns, "Total Income From All Sources" and "Mississippi Income
 * ONLY" (lines 39-67, the 80-105 lines 38-66 one lower): the Mississippi column of each income line is the line times
 * the Mississippi part of the federal line it is built from (the residency split). Adjustments are prorated "in the ratio
 * that income from sources within Mississippi (Line 50, Mississippi Only Income) bears to the total income from all
 * sources (line 50, Total Income From All Sources)" (the booklet's example: moving expense $2,000 x 20,000 / 50,000 =
 * $800); National Guard and Reserve pay (line 56) carries no proration note and is excluded in full, up to the
 * Mississippi wages. Line 13c = line 13a (Mississippi AGI, line 67) / line 13b (AGI from all sources), at most 100%; the
 * form's field holds the percentage to six decimals. Lines 14b and 15b: the deduction and exemptions times line 13c.
 * Lines 16-19 in columns A and B (line 68 splits Mississippi AGI between the spouses of a combined return; the deduction
 * and exemptions are divided as on the resident return), line 20 from the Schedule of Tax Computation, line 21 Form
 * 80-401 credits. The credit for tax paid to another state is "not applicable on the Non-Resident Return".
 */
function computeMsPartYear(ctx: StateContext, rules: MsYearRules): StateComputation {
  // WP-M2: a nonresident files the same Form 80-205, its Mississippi column the income from Mississippi sources.
  const nonres = ctx.residency === 'nonresident';
  const py = (nonres ? ctx.nonresident : ctx.partYear)!;
  const full = computeMs(ctx, rules);
  const F = full.lines;
  const facts = gatherFacts(ctx, rules);
  const L: Record<string, number> = {};
  const notes = full.notes.filter(n => !/^Combined return|overpayment, \$|underestimated tax/.test(n));
  const col = (k: string) => py.lines[k] || { federal: 0, resident: 0, sourced: 0, state: 0, basis: 'days' as const };
  const share = (...keys: string[]) => {
    const f = keys.reduce((t, k) => t + col(k).federal, 0);
    return f ? Math.min(1, Math.max(0, keys.reduce((t, k) => t + col(k).state, 0) / f)) : py.dayShare;
  };
  const combined = /combined/.test(full.filingStatusLabel);
  ['7', '8', '9', '10', '11', '12'].forEach(k => { L[k] = F[k]; });

  // ---- Page 2, lines 39-50: both columns (80-105 line n is 80-205 line n + 1).
  const incomeMap: [string, string[]][] = [
    ['38', ['1z']], ['39', ['s1-3']], ['40', ['7']], ['41', ['s1-5']], ['42', ['s1-6']], ['43', ['2b']], ['44', ['3b']],
    ['45', ['s1-2a']], ['46', ['4b', '5b']], ['47', ['s1-7']], ['48', ['s1-8b', 's1-8z']],
  ];
  const nr = (l: string) => String(Number(l) + 1);
  const msSpouse: Record<string, number> = {};
  incomeMap.forEach(([l, keys]) => {
    const s = share(...keys);
    L[nr(l)] = facts.L[l].taxpayer + facts.L[l].spouse;
    L[`MS-${nr(l)}`] = dollars(L[nr(l)] * s);
    msSpouse[nr(l)] = dollars(facts.L[l].spouse * s);
  });
  // Schedule N: each Schedule 1 amount of its own item follows that item; the rest follows lines 8b, 8d and 8z.
  const otherIncome = msOtherIncomeOnScheduleN(ctx).counted;
  const debtTaxedByMississippiOnly = msCanceledDebtLeftOutFederally(ctx);
  if (otherIncome.length || ofBothPeople(debtTaxedByMississippiOnly)) {
    const debtShare = shareOfDebtNotOnFederalReturn(ctx);
    const rest = allocationLinesWithoutOtherIncomeItems(ctx, 'MS', ['s1-8b', 's1-8z']);
    const restShare = rest.federal ? Math.min(1, Math.max(0, rest.state / rest.federal)) : py.dayShare;
    const sum = (amounts: typeof otherIncome, field: 'amount' | 'stateAmount') => amounts.reduce((t, a) => t + a[field], 0);
    const spouses = otherIncome.filter(a => a.owner === 'spouse');
    L['MS-49'] = dollars((L['49'] - sum(otherIncome, 'amount') - ofBothPeople(debtTaxedByMississippiOnly)) * restShare + sum(otherIncome, 'stateAmount') + ofBothPeople(debtTaxedByMississippiOnly) * debtShare);
    msSpouse['49'] = dollars((facts.L['48'].spouse - sum(spouses, 'amount') - debtTaxedByMississippiOnly.spouse) * restShare + sum(spouses, 'stateAmount') + debtTaxedByMississippiOnly.spouse * debtShare);
  }
  // The spouse's Mississippi wages from the spouse's own W-2s (each W-2 is its own item in the split).
  if (combined) {
    let sp = 0;
    (ctx.input.w2s || []).forEach((w, i) => {
      if (w.owner !== 'spouse') return;
      const it = py.items.find(x => x.ref === `w2:${w.id ?? i}`);
      if (it && it.amount) sp += it.parts.reduce((t, p) => t + (p.periodState === 'MS' || p.sourceState === 'MS' ? p.amount : 0), 0);
    });
    const fedWages = col('1z').federal;
    msSpouse['39'] = Math.min(L['MS-39'], dollars(fedWages ? sp * (L['39'] / fedWages) : sp));
  }
  L['50'] = incomeMap.reduce((t, [l]) => t + L[nr(l)], 0);
  L['MS-50'] = incomeMap.reduce((t, [l]) => t + L[`MS-${nr(l)}`], 0);
  const msSpouseIncome = incomeMap.reduce((t, [l]) => t + msSpouse[nr(l)], 0);

  // ---- Lines 51-67: adjustments prorated by the line 50 ratio (not rounded on the form).
  const adjRatio = L['50'] > 0 ? Math.min(1, Math.max(0, L['MS-50'] / L['50'])) : py.dayShare;
  let msSpouseAdj = 0;
  ADJ_LINES.forEach(l => {
    const total = facts.L[l].taxpayer + facts.L[l].spouse;
    L[nr(l)] = total;
    if (l === '55') {
      // National Guard or Reserve pay: no proration note; excluded in full when it is in the Mississippi wages.
      L[`MS-${nr(l)}`] = Math.min(total, Math.max(0, L['MS-39']));
      msSpouseAdj += Math.min(facts.L[l].spouse, Math.max(0, msSpouse['39']));
    } else {
      L[`MS-${nr(l)}`] = dollars(total * adjRatio);
      msSpouseAdj += dollars(facts.L[l].spouse * adjRatio);
    }
  });
  L['66'] = ADJ_LINES.reduce((t, l) => t + L[nr(l)], 0);
  L['MS-66'] = ADJ_LINES.reduce((t, l) => t + L[`MS-${nr(l)}`], 0);
  L['67'] = L['50'] - L['66'];
  L['MS-67'] = L['MS-50'] - L['MS-66'];
  // Line 68: a combined return splits Mississippi AGI between taxpayer and spouse by ownership.
  const msB = combined ? msSpouseIncome - msSpouseAdj : 0;
  const msA = L['MS-67'] - msB;
  if (combined) { L['68-T'] = msA; L['68-S'] = msB; }

  // ---- Lines 13-15: proration.
  L['13a'] = L['MS-67'];
  L['13b'] = L['67'];
  const ratio = formRatio(L['13a'], L['13b'], 8);
  L['13c-x100000000'] = Math.round(ratio * 1e8);
  L['14a'] = full.deductions;
  L['14b'] = dollars(L['14a'] * ratio);
  L['15a'] = full.exemptions;
  L['15b'] = dollars(L['15a'] * ratio);

  // ---- Lines 16-20 by column.
  let d17A = L['14b'];
  let d18A = L['15b'];
  if (combined) {
    const allocA = msAllocate(L['14b'] + L['15b'], msA, msB, rules.zeroBand);
    d17A = Math.min(L['14b'], allocA);
    d18A = allocA - d17A;
  }
  L['16A'] = msA; L['17A'] = d17A; L['18A'] = d18A; L['19A'] = msA - d17A - d18A;
  if (combined) {
    L['16B'] = msB; L['17B'] = L['14b'] - d17A; L['18B'] = L['15b'] - d18A; L['19B'] = msB - L['17B'] - L['18B'];
  }
  L['20'] = msTax(L['19A'], combined ? L['19B'] : 0, rules);

  // ---- Lines 21-38.
  L['21'] = F['19'];
  L['22'] = Math.max(0, L['20'] - L['21']);
  L['23'] = F['21'];
  L['24'] = F['22'];
  L['25'] = L['22'] + L['23'] + L['24'];
  L['26'] = F['24'];
  L['27'] = F['25'];
  L['28'] = F['26'];
  L['30'] = L['26'] + L['27'] + L['28'];
  L['31'] = Math.max(0, L['30'] - L['25']);
  L['33'] = L['31']; // interest and penalty (line 32, Form 80-320) not figured
  const pay = panelRows(ctx, 'ms-payments')[0] || {};
  L['34'] = Math.min(L['33'], dollars(pos(pay.creditForward)));
  L['35'] = L['33'] - L['34'];
  L['36'] = Math.max(0, L['25'] - L['30']);
  L['38'] = L['36'];
  Object.entries(F).forEach(([k, v]) => { if (k.startsWith('A-') || k.startsWith('401-') || k === '14-itemized') L[k] = v; });

  // ---- Notes.
  if (nonres) {
    notes.unshift(`Nonresident: Form 80-205 taxes only the income from Mississippi sources (Mississippi AGI ${L['13a'].toLocaleString('en-US')}); the ${F['14-itemized'] ? 'itemized' : 'standard'} deduction and the exemptions are multiplied by line 13c (${(ratio * 100).toFixed(6)}%), the ratio of Mississippi income to income from all sources (booklet p. 14).`);
    notes.push('The Mississippi column of each income line is the line times the part of the federal income it is built from that is sourced to Mississippi (wages for work in Mississippi, Mississippi property and business); adjustments are prorated by the line 50 ratio (booklet p. 12).');
  } else {
    notes.unshift(`Part-year resident (Mississippi ${py.label}): Form 80-205 taxes the income earned while a Mississippi resident (Mississippi AGI ${L['13a'].toLocaleString('en-US')}); the ${F['14-itemized'] ? 'itemized' : 'standard'} deduction and the exemptions are multiplied by line 13c (${(ratio * 100).toFixed(6)}%).`);
    notes.push('Mississippi taxes a part-year resident on the income earned while a Mississippi resident. Income items not assigned to a residency period were split by days of residence: assign interest, dividends, gains and other income to the period in which you received them.');
    notes.push('The Mississippi column of each income line is the line times the Mississippi part of the federal income it is built from; adjustments are prorated by the line 50 ratio (booklet p. 12). Check the Mississippi column against what you received while a resident.');
  }
  if (!nonres && F['14-itemized']) notes.push('Part-year residents may claim only the itemized deduction expenses incurred while a Mississippi resident (booklet p. 14); this return prorates the full-year Form 80-108 total by line 13c. Enter only the Mississippi-period expenses if they are lower.');
  if (combined) notes.push(`Combined return: Mississippi AGI is split between you and your spouse by ownership (line 68), each column with $${rules.zeroBand} taxed at 0%; the prorated deduction and exemptions are divided to give the least tax.`);
  if (L['21'] > 0) notes.push('Form 80-401 credits (line 21) are taken in full: the instructions give no part-year rule for them.');
  if (F['18'] || ctx.otherStateReturns.some(r => r.stateTaxLiability > 0)) notes.push('The credit for income tax paid to another state is "not applicable on the Non-Resident Return" (Form 80-205): income taxed by another state while you lived there belongs in its column, not Mississippi\'s.');
  if (pos(pay.contributions) > 0) notes.push('Form 80-205 has no line for voluntary contributions from the overpayment; they are not taken out of the refund.');
  if (L['25'] > 200 && L['26'] < dollars(L['25'] * 0.8) && L['27'] === 0) notes.push('Less than 80% of the tax was withheld and the tax is over $200: interest on underestimated tax may apply (Form 80-320), not figured here.');

  const lineMap: Record<string, string> = { '19': '21', '21': '23', '22': '24', '24': '26', '25': '27', '26': '28' };
  const credits = full.credits.filter(c => c.id !== 'other_states').map(c => ({ ...c, line: lineMap[c.line || ''] || c.line }));
  const otherTaxes = full.otherTaxes.map(t => ({ ...t, line: lineMap[t.line] || t.line }));
  const payments = full.payments.map(p => ({ ...p, line: lineMap[p.line || ''] || p.line }));
  const steps: StateLine[] = [
    { line: '50', label: 'Total income from all sources', amount: L['50'] },
    { line: '13b', label: 'Adjusted gross income from all sources', amount: L['13b'] },
    { line: '13a', label: 'Mississippi adjusted gross income (Mississippi income only)', amount: L['13a'] },
    { line: '13c', label: 'Mississippi AGI / AGI from all sources', amount: ratio },
    { line: '14b', label: 'Mississippi deduction (line 14a x 13c)', amount: L['14b'] },
    { line: '15b', label: 'Mississippi exemption (line 15a x 13c)', amount: L['15b'] },
    { line: '19', label: 'Mississippi taxable income', amount: L['19A'] + (combined ? L['19B'] : 0) },
    { line: '20', label: `Income tax (0% on $${rules.zeroBand}, ${(rules.rate * 100).toFixed(2).replace(/0$/, '')}% above)`, amount: L['20'] },
    { line: '21', label: 'Other credits (Form 80-401)', amount: L['21'] },
    { line: '25', label: 'Total Mississippi income tax', amount: L['25'] },
    { line: '30', label: 'Total payments', amount: L['30'] },
    { line: '35', label: 'Refund', amount: L['35'] },
    { line: '38', label: 'Total due', amount: L['38'] },
  ];
  return {
    ...full,
    startingPoint: { label: 'Form 80-205 line 13a: Mississippi adjusted gross income (Mississippi income only)', amount: L['13a'] },
    stateIncome: L['13a'],
    deductions: L['14b'],
    exemptions: L['15b'],
    taxableIncome: Math.max(0, L['19A'] + (combined ? L['19B'] : 0)),
    taxBeforeCredits: L['20'],
    credits,
    otherTaxes,
    payments,
    lines: L,
    steps,
    notes,
    creditedStates: [],
    // What another state's credit reads: Mississippi AGI (line 13a) and the tax after the Form 80-401 credits.
    creditBase: { income: Math.max(0, L['13a']), tax: L['22'] },
  };
}

const OWNER: [string, string][] = [['taxpayer', 'You'], ['spouse', 'Spouse']];

const PANELS: StatePanelDef[] = [
  {
    key: 'ms-filing', section: 'adjustments', title: 'Mississippi filing choices',
    officialTitle: 'Form 80-105 lines 1-5',
    shortExplanation: 'Married couples with two incomes file one combined return: each spouse\'s income is taxed in its own column with its own $10,000 at 0%. The deduction and exemptions are divided between you to give the least tax.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'method', label: 'Married filing jointly: Mississippi method', kind: 'select', options: [['auto', 'Combined return when both had income'], ['joint', 'Joint return (all income in column A)']] },
      { key: 'spouseDied', label: 'My spouse died during the tax year (line 2)', kind: 'check' },
    ],
  },
  {
    key: 'ms-retirement', section: 'adjustments', title: 'Mississippi retirement income (line 46)',
    officialTitle: 'Form 80-105 line 46',
    shortExplanation: 'Retirement income from federal, state and private retirement systems is exempt in total, as are Social Security and Railroad Retirement. Distributions taxed as early distributions (10% federal additional tax) are taxable. Mark separation pay or deferred compensation taken before retirement age as taxable.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add 1099-R',
    fields: [
      { key: 'sourceId', label: '1099-R (its number in the income list)', kind: 'number' },
      { key: 'kind', label: 'Mississippi treatment', kind: 'select', options: [['auto', 'By the form (taxable only if the federal early distribution tax applies, or for an excess contribution paid back, code 8 or P)'], ['taxable', 'Not retirement income: taxable on line 46'], ['exempt', 'Retirement income: exempt']] },
    ],
  },
  {
    key: 'ms-income-facts', section: 'adjustments', title: 'Mississippi interest, dividend and gain facts',
    officialTitle: 'Form 80-108 Schedule B; Form 80-105 line 40',
    shortExplanation: 'Interest on U.S. and Mississippi obligations is exempt (1099-INT box 3 is left out for you); interest on other states\' bonds is taxable (1099-INT box 8 and 1099-DIV box 12 are added for you).',
    ratingKey: 'income-1099-misc', size: 'lg', repeatable: true, addLabel: '+ Add',
    fields: [
      { key: 'owner', label: 'Whose', kind: 'select', options: OWNER },
      { key: 'mississippiBondInterest', label: 'Part of box 8 / box 12 interest from Mississippi bonds', kind: 'money' },
      { key: 'otherStateInterestNotOn1099', label: 'Other states\' bond interest not on a 1099', kind: 'money' },
      { key: 'usObligationOther', label: 'Other U.S. obligation interest included in 1099-INT box 1', kind: 'money' },
      { key: 'nontaxableDividends', label: 'Dividends not taxable in Mississippi (e.g. U.S. obligation interest in fund dividends)', kind: 'money' },
      { key: 'msBusinessGainExclusion', label: 'Gain excluded on the sale of stock or a partnership / LLC interest in a Mississippi business held over a year', kind: 'money' },
    ],
  },
  {
    key: 'ms-schedule-n', section: 'adjustments', title: 'Mississippi other income (Schedule N)',
    officialTitle: 'Form 80-108 Part V, Schedule N',
    shortExplanation: 'Gambling winnings from outside Mississippi and the other income on federal Schedule 1 (such as canceled debt, HSA distributions, prizes, jury duty pay and digital assets) are included for you (Mississippi casino winnings are left out). Enter other Schedule N items: differences between federal and state income, net operating loss, organ donation costs (up to $10,000), withdrawals from catastrophe or first-time home buyer accounts.',
    ratingKey: 'income-1099-misc', size: 'lg', repeatable: true, addLabel: '+ Add Schedule N item',
    fields: [
      { key: 'owner', label: 'Whose', kind: 'select', options: OWNER },
      { key: 'kind', label: 'Addition or deduction', kind: 'select', options: [['add', 'Income (addition)'], ['subtract', 'Deduction or loss']] },
      { key: 'description', label: 'Description', kind: 'text' },
      { key: 'amount', label: 'Amount', kind: 'money' },
      federalOtherIncomeInTypedAmountField('this Schedule N amount'),
    ],
  },
  {
    key: 'ms-adjustments', section: 'adjustments', title: 'Mississippi adjustments (lines 55-64)',
    officialTitle: 'Form 80-105 lines 55-64',
    shortExplanation: 'IRA, self-employed plans, early withdrawal penalties, alimony paid, moving, self-employed health insurance, HSA and the self-employment tax deduction are taken from your federal entries. Enter the Mississippi-only adjustments here.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add adjustment',
    fields: [
      { key: 'line', label: 'Line', kind: 'select', options: [['55', '55 National Guard or Reserve pay (up to $15,000 each)'], ['56', '56 MPACT prepaid tuition payments'], ['57', '57 MACS college savings contributions ($10,000 / $20,000 joint)'], ['60', '60 Catastrophe savings account deposits'], ['62', '62 First-time home buyer savings account deposits'], ['63', '63 Agricultural disaster program compensation'], ['64', '64 ABLE account deposits']] },
      { key: 'owner', label: 'Whose', kind: 'select', options: OWNER },
      { key: 'amount', label: 'Amount', kind: 'money' },
    ],
  },
  {
    key: 'ms-deduction', section: 'itemized', title: 'Mississippi standard or itemized deduction (Form 80-108 Schedule A)',
    officialTitle: 'Form 80-105 line 14 • Form 80-108 Part I',
    shortExplanation: 'Mississippi itemized deductions are your federal Schedule A entries less state income taxes and Mississippi gaming losses.',
    ratingKey: 'itemized-mortgage', size: 'lg',
    fields: [
      { key: 'choice', label: 'Deduction', kind: 'select', options: [['auto', 'The larger one'], ['standard', 'Standard deduction'], ['itemized', 'Mississippi itemized deductions']] },
      { key: 'msGamingLosses', label: 'Line 7b: gambling losses at Mississippi casinos (leave empty to estimate from your W-2Gs)', kind: 'money' },
      { key: 'spouseItemizes', label: 'Married filing separate returns: my spouse itemizes', kind: 'check' },
    ],
  },
  {
    key: 'ms-long-term-care', section: 'credits', title: 'Mississippi long-term care insurance credit (code 27)',
    officialTitle: 'Form 80-401 code 27',
    shortExplanation: '25% of the premiums paid for each qualified long-term care insurance policy, up to $500 a policy.',
    ratingKey: 'credits-other-dependents', size: 'sm', repeatable: true, addLabel: '+ Add policy',
    fields: [{ key: 'premiums', label: 'Premiums paid this year for the policy', kind: 'money' }],
  },
  {
    key: 'ms-credits', section: 'credits', title: 'Mississippi other credits (Form 80-401)',
    officialTitle: 'Form 80-401; Form 80-105 line 26',
    shortExplanation: 'The dependent care credit (25% of the federal credit when federal AGI is $50,000 or less) is figured for you. Enter the adoption credit, approved charitable contribution credits and business credits from your certificates.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'adoption', label: 'Code 25: child adoption credit (up to $5,000 / $10,000 per child, with carryforward)', kind: 'money' },
      { key: 'otherCredits', label: 'Other credits (charitable contribution credits approved by DOR, business credits)', kind: 'money' },
      { key: 'pteCredit', label: 'Line 26: tax paid by an electing pass-through entity (Form 80-161 line 3D)', kind: 'money' },
    ],
  },
  {
    key: 'ms-other-taxes', section: 'credits', title: 'Mississippi use tax and catastrophe savings tax',
    officialTitle: 'Form 80-105 lines 21 and 22',
    shortExplanation: 'Consumer use tax is 7% of out-of-state purchases used in Mississippi without sales tax. A non-qualified withdrawal from a catastrophe savings account is taxed an additional 2.5%.',
    ratingKey: 'credits-other-dependents', size: 'sm',
    fields: [
      { key: 'useTaxPurchases', label: 'Purchases subject to use tax', kind: 'money' },
      { key: 'catastropheNonqualified', label: 'Non-qualified catastrophe savings account withdrawals', kind: 'money' },
    ],
  },
  {
    ...paymentsPanel('MS'),
    title: 'Mississippi estimated and other payments',
    officialTitle: 'Form 80-105 lines 25, 32, 33',
    fields: [
      ...(paymentsPanel('MS').fields || []),
      { key: 'creditForward', label: 'Line 32: part of the overpayment to apply to next year\'s estimated tax', kind: 'money' },
      { key: 'contributions', label: 'Line 33: voluntary contributions from the overpayment (Form 80-108 Part III)', kind: 'money' },
    ],
  },
];

export const MS: StateModule<MsYearRules> = {
  code: 'MS',
  name: 'Mississippi',
  forms: { resident: 'Form 80-105', nonresident: 'Form 80-205' },
  years: MS_RULES,
  computeResident: computeMs,
  // WP-M1: Form 80-205, the Mississippi column taxed with the deduction and exemptions times line 13c.
  partYear: { method: 'prorated_deductions', form: 'Form 80-205 (part-year resident)', compute: computeMsPartYear },
  // WP-M2: Form 80-205 for a nonresident, the Mississippi-source column with the same line 13c proration.
  nonresident: { method: 'prorated_deductions', form: 'Form 80-205 (nonresident)', compute: computeMsPartYear },
  otherStateCredit: { form: 'Form 80-160', compute: msOtherStateCredit },
  // Pre-M2: Mississippi-source income less the standard deduction for the status (no exemptions, as the old table),
  // 0% on the first $10,000 and the year's rate above.
  legacyNonresidentTax: (sourced, status, rules) => {
    const sd = rules.standardDeduction;
    const deduction = status === 'married_joint' ? sd.married : status === 'married_separate' ? sd.separate : status === 'head_of_household' ? sd.headOfFamily : sd.single;
    const taxable = Math.max(0, sourced - deduction);
    return { taxable, tax: Math.max(0, taxable - rules.zeroBand) * rules.rate, deduction };
  },
  treatmentOfFederalLossAmounts: {
    // Miss. Code 27-7-17(1)(l): Mississippi figures its own loss (back 2 years, forward 20). Form 80-105 adds up its
    // own income lines.
    netOperatingLoss: {
      kind: 'left_out',
      sentenceOnReturn: () => 'Mississippi allows its own loss from an earlier year.',
      ownLossOfState: {
        // A Schedule N row does not say what it is, so any deduction there may be the loss.
        isEnteredByFiler: contextOfReturn => panelRows(contextOfReturn, 'ms-schedule-n').some(mississippiScheduleRow => String(mississippiScheduleRow.kind) === 'subtract' && pos(mississippiScheduleRow.amount) > 0),
        sentenceAskingForLoss: 'This app does not figure that loss: enter it as a deduction under "Mississippi other income (Schedule N)".',
      },
    },
  },
  // No reciprocal agreements: Pub 89-700-25 (Income Tax Withholding Instructions, section 5) subjects a nonresident's
  // wages for services in Mississippi to withholding with no exception for any state; the booklets name none.
  reciprocalWith: [],
  panels: PANELS,
};
