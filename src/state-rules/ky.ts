/**
 * Kentucky (WP-S1/S3): resident Form 740 for tax years 2024, 2025 and 2026, line by line, with Schedule M, Schedule P,
 * Schedule A, Schedule ITC (Sections A-C) and Form 8863-K.
 *
 * Sources, read 2026-11-30 on revenue.ky.gov:
 * - 2025 Form 740 instructions packet (Forms/740 Packet Instructions.pdf, 42A740(PKT) (10-25)): What's New (standard
 *   deduction $3,270, rate 4%, family size thresholds), filing requirements Charts A and B (p. 9), filing statuses
 *   (pp. 10-11), lines 5-41 (pp. 11-16), Schedule ITC (pp. 19-24, Worksheet A for the credit for tax paid to another
 *   state, MGI worksheet, family size examples), Schedule M (pp. 25-27, Pension Income Exclusion Worksheet), Schedule A
 *   (pp. 29-31), Form 8863-K (p. 34), use tax table and worksheet (p. 13), Federal/Kentucky differences chart (p. 7).
 * - Form 740 (2024) and (2025), Schedule ITC (2024) and (2025) with the Family Size Tax Credit Table, Schedule M (2024)
 *   and (2025) with instructions, Schedule P (2024) and (2025), 740 Schedule A (2024) and (2025), Form 8863-K (2024) and
 *   (2025): Forms/<name> (<year>).pdf.
 * - 2024 Form 740-NP instructions packet (Forms/740-NP instructions packet (2024).pdf): What's New for 2024 (standard
 *   deduction $3,160, rate 4%, family size thresholds $15,060 / $20,440 / $25,820 / $31,200) and the use tax table.
 * - 2026: no Form 740 or instructions are published (404 on 2026-11-30). The rate (3.5%) and the standard deduction
 *   ($3,360) are read from the 2026 Kentucky Withholding Tax Formula (Forms/2026 Withholding Formula.pdf, 42A003(TCF)
 *   (10-2025)); the family size thresholds for 2026 are not published and the 2025 table is carried (see provisional).
 *
 * Kentucky starts from federal AGI (line 5), adds and subtracts the Schedule M items to reach Kentucky AGI (line 9),
 * subtracts the standard deduction or Kentucky itemized deductions, and taxes the rest at one flat rate. Married
 * couples choose a joint return (status 3) or separate columns on one combined return (status 2), each spouse with
 * their own income, deduction and personal credits; this module figures both for a federal joint return and keeps the
 * smaller tax unless the user picks one.
 *
 * Left to other packages: part-year and nonresident returns (WP-M1, WP-M2: Form 740-NP; the nonresident tax below is
 * the old approximation), the credit for tax paid to another state (WP-M2: Schedule ITC line 6 uses the old generic
 * formula, put in column B), local occupational license taxes (the local return in src/local-rules/ky-occupational.ts), and the
 * return itself (WP-O3).
 */
import type { FilingStatus, PersonRole, TaxYear } from '../types.js';
import type { StateComputation, StateContext, StateCredit, StateLine, StateModule, StatePanelDef, StatePayment, StateYearRulesBase } from './types.js';
import { capitalGainsFromOtherFormsByTerm } from '../income-docs.js';
import { amountTypedOnFormLine, form4797Amounts, dollars, legacyOtherStateCredit, num, panelRows, paymentsFromPanel, paymentsPanel, pos, stateWithholding, federalAdjustedGrossIncomeOnForm } from './common.js';
import { federalNetOperatingLossAddBack } from './net-operating-loss.js';
import { lumpSumForms, lumpSumTaxedAmount, lumpSumTotal } from './lump-sum-distribution.js';
import { noteForTypedAmountsWithoutPerson, typedAmountsOfEachSpouse } from './typed-amounts-of-each-spouse.js';

const KYDOR = 'https://revenue.ky.gov/Forms';

/** One row of the Family Size Tax Credit Table: the credit percentage when MGI is not over `notOver`. */
export interface KyFamilyRow { notOver: number; pct: number }

export interface KyYearRules extends StateYearRulesBase {
  /** Form 740 line 12: "Multiply line 11 by 4% (.04)". */
  rate: number;
  /** Form 740 line 10: the standard deduction, one per return column. */
  standardDeduction: number;
  /**
   * Schedule ITC Section C, Family Size Tax Credit Table, as printed: for family sizes 1-4, the percentage for MGI not
   * over each bound (over the last bound the credit is 0).
   */
  familySizeTable: [KyFamilyRow[], KyFamilyRow[], KyFamilyRow[], KyFamilyRow[]];
  /** Schedule M line 9 / Schedule P line 3: the pension income exclusion per taxpayer. */
  pensionExclusion: number;
  /** Schedule ITC Section B: 65 or over, blind (each), Kentucky National Guard; at most 100 per person. */
  personalCredit: { age65: number; blind: number; guard: number; perPersonCap: number };
  /** Chart B (filing requirement): KY AGI greater than [none, one, two] of 65-or-over / blind; null when not read. */
  chartB: [number, number, number] | null;
  /** Optional Use Tax Table (line 27): KY AGI not over `upTo` -> tax; above the last row, KY AGI x overRate. */
  useTaxTable: { rows: { upTo: number; tax: number }[]; overRate: number };
  /** Use tax rate on actual purchases (KRS 139.330: 6 percent). */
  useTaxRate: number;
  /** Figures of this year not confirmed by a published Form 740 for the year (shown as notes). */
  provisional: string[];
}

/** Build the printed table from its columns of bounds (100%, 90%, ... 10%). */
const fam = (bounds: number[]): KyFamilyRow[] => bounds.map((notOver, i) => ({ notOver, pct: 100 - 10 * i }));

// Schedule ITC (2024), Family Size Tax Credit Table, "Tax Year 2024" (each column's "is not over" bounds).
const FAMILY_2024: KyYearRules['familySizeTable'] = [
  fam([15060, 15662, 16265, 16867, 17470, 18072, 18674, 19126, 19578, 20030]),
  fam([20440, 21258, 22075, 22893, 23710, 24528, 25346, 25959, 26572, 27185]),
  fam([25820, 26853, 27886, 28918, 29951, 30984, 32017, 32791, 33566, 34341]),
  fam([31200, 32448, 33696, 34944, 36192, 37440, 38688, 39624, 40560, 41496]),
];
// Schedule ITC (2025), Family Size Tax Credit Table, "Tax Year 2025".
const FAMILY_2025: KyYearRules['familySizeTable'] = [
  fam([15650, 16276, 16902, 17528, 18154, 18780, 19406, 19876, 20345, 20815]),
  fam([21150, 21996, 22842, 23688, 24534, 25380, 26226, 26861, 27495, 28130]),
  fam([26650, 27716, 28782, 29848, 30914, 31980, 33046, 33846, 34645, 35445]),
  fam([32150, 33436, 34722, 36008, 37294, 38580, 39866, 40831, 41795, 42760]),
];

/** Optional Use Tax Table, printed identically in the 2024 740-NP and 2025 740 packets. */
const USE_TAX: KyYearRules['useTaxTable'] = {
  rows: [[10000, 5], [20000, 15], [30000, 20], [40000, 30], [50000, 40], [75000, 60], [100000, 80]].map(([upTo, tax]) => ({ upTo, tax })),
  overRate: 0.0008, // "Above $100,000 ... Multiply AGI by 0.08% (0.0008)"
};

// Schedule ITC Section B (2024, 2025): "enter 40" for 65 or over and for blind, "enter 20" for the National Guard;
// lines 9-11 "(Not to exceed 100)".
const PERSONAL = { age65: 40, blind: 40, guard: 20, perPersonCap: 100 };

export const KY_RULES: Partial<Record<TaxYear, KyYearRules>> = {
  2024: {
    sources: [`${KYDOR}/740%20(2024).pdf`, `${KYDOR}/Schedule%20ITC%20(2024).pdf`, `${KYDOR}/Schedule%20M%20(2024).pdf`,
      `${KYDOR}/Schedule%20P%20(2024).pdf`, `${KYDOR}/740%20Schedule%20A%20(2024).pdf`, `${KYDOR}/8863-K%20(2024).pdf`,
      `${KYDOR}/740-NP%20instructions%20packet%20(2024).pdf`],
    rate: 0.04, // Form 740 (2024) line 12: "Multiply line 11 by 4% (.04)"
    standardDeduction: 3160, // Form 740 (2024) line 10: "Nonitemizers: Enter $3,160"
    familySizeTable: FAMILY_2024,
    pensionExclusion: 31110, // Schedule M (2024) line 9 instructions: "$31,110"
    personalCredit: PERSONAL,
    chartB: null, // the 2024 Form 740 packet could not be opened (404); Chart B is not printed in the 740-NP packet
    useTaxTable: USE_TAX,
    useTaxRate: 0.06,
    provisional: [],
  },
  2025: {
    sources: [`${KYDOR}/740%20Packet%20Instructions.pdf`, `${KYDOR}/740%20(2025).pdf`, `${KYDOR}/Schedule%20ITC%20(2025).pdf`,
      `${KYDOR}/Schedule%20M%20(2025).pdf`, `${KYDOR}/Schedule%20P%20(2025).pdf`, `${KYDOR}/740%20Schedule%20A%20(2025).pdf`,
      `${KYDOR}/8863-K%20(2025).pdf`],
    rate: 0.04, // packet p. 2: "For 2025, the tax rate for individual income tax is 4%"
    standardDeduction: 3270, // packet p. 2: "For 2025, the standard deduction is $3,270"
    familySizeTable: FAMILY_2025,
    pensionExclusion: 31110, // Schedule M (2025) line 9: "$31,110"
    personalCredit: PERSONAL,
    chartB: [3270, 4270, 5270], // packet p. 9, Chart B: under 65 / 65 or over or blind / 65 or over and blind
    useTaxTable: USE_TAX,
    useTaxRate: 0.06,
    provisional: [],
  },
  // 2026: the rate and standard deduction are from the 2026 Withholding Tax Formula ("2026 Kentucky Standard Deduction:
  // $3,360", "2026 Kentucky Tax Rate: 3.5%"). The family size thresholds follow the 2026 federal poverty level and are not
  // published by the Department yet: the 2025 table is carried. The $31,110 exclusion and the personal credits are fixed
  // amounts that did not change from 2024 to 2025 and are carried.
  2026: {
    sources: [`${KYDOR}/2026%20Withholding%20Formula.pdf`, 'https://revenue.ky.gov/News/Pages/Kentucky-DOR-Announces-2026-Standard-Deduction.aspx'],
    rate: 0.035,
    standardDeduction: 3360,
    familySizeTable: FAMILY_2025,
    pensionExclusion: 31110,
    personalCredit: PERSONAL,
    chartB: null,
    useTaxTable: USE_TAX,
    useTaxRate: 0.06,
    provisional: [
      'The 2026 Form 740 is not published yet: the rate (3.5%) and the standard deduction ($3,360) are from the 2026 Kentucky withholding formula; the family size credit table, the $31,110 pension exclusion and the personal tax credits are the 2025 figures.',
    ],
  },
};

/** The Form 740 status for a status choice ('1'-'4'). */
const STATUS_LABEL: Record<string, string> = {
  '1': 'Single', '2': 'Married, filing separately on this combined return', '3': 'Married, filing joint return', '4': 'Married, filing separate returns',
};

/**
 * Form 740 filing status (packet pp. 10-11): single for a federal single, head of household or qualifying surviving
 * spouse; a federal joint return may use status 3 (joint) or status 2 (separately on one combined return, if both had
 * income); a federal separate return is status 4.
 */
export function kyFilingStatus(status: FilingStatus): { code: '1' | '3' | '4'; label: string; married: boolean } {
  if (status === 'married_joint') return { code: '3', label: STATUS_LABEL['3'], married: true };
  if (status === 'married_separate') return { code: '4', label: STATUS_LABEL['4'], married: true };
  return { code: '1', label: STATUS_LABEL['1'], married: false };
}

/** Family Size Tax Credit percentage (Schedule ITC Section C) for a family size (1-4+) and modified gross income. */
export function kyFamilySizePercent(familySize: number, mgi: number, rules: KyYearRules): number {
  if (familySize < 1) return 0;
  const rows = rules.familySizeTable[Math.min(4, familySize) - 1];
  const row = rows.find(r => mgi <= r.notOver);
  return row ? row.pct : 0;
}

/** Optional Use Tax Table amount for a KY AGI (packet p. 13). */
export function kyUseTaxFromTable(kyAgi: number, rules: KyYearRules): number {
  const t = rules.useTaxTable;
  const row = t.rows.find(r => kyAgi <= r.upTo);
  return row ? row.tax : dollars(kyAgi * t.overRate);
}

/**
 * Schedule P / Pension Income Exclusion Worksheet for one person: the exempt government (pre-1998 service) and Tier 2
 * railroad part (Part I line 1(c)) plus the lesser of the other retirement income (Part II line 2) and the exclusion
 * amount (Part III line 3).
 */
export function kyPensionExclusion(exemptPart: number, otherRetirement: number, rules: KyYearRules): { line1c: number; line2: number; line3: number; line4: number } {
  const line1c = dollars(pos(exemptPart));
  const line2 = dollars(pos(otherRetirement));
  const line3 = Math.min(line2, rules.pensionExclusion);
  return { line1c, line2, line3, line4: line1c + line3 };
}

type Col = 'A' | 'B';
const COLS: Col[] = ['A', 'B'];
const per = (): Record<Col, number> => ({ A: 0, B: 0 });

/** "If you were 65 on or before 12/31/<year>" (Schedule ITC Section B). */
function is65(dateOfBirth: string | undefined, year: number): boolean {
  return !!dateOfBirth && dateOfBirth <= `${year - 65}-12-31`;
}

/** Everything the return needs that does not depend on the status choice. */
interface KyFacts {
  agi: number;
  /** The spouse's share of federal AGI (column A of a combined return). */
  spouseAgi: number;
  spouseAgiEstimated: boolean;
  /** Schedule M lines by person (taxpayer -> column B, spouse -> column A on a combined return). */
  M: Record<string, Record<PersonRole, number>>;
  /** Schedule P line 1(c), 2 and 4 by person. */
  P: Record<PersonRole, { line1c: number; line2: number; line3: number; line4: number }>;
  muniInterest: number;
  itcA: Record<PersonRole, number>;
  itcByLine: Record<string, number>;
  line13: Record<PersonRole, number>;
}

const M_TYPED_ADD = ['2', '3', '4', '5'];
const M_TYPED_SUB = ['11', '12', '14', '16'];

function gatherFacts(ctx: StateContext, rules: KyYearRules): KyFacts {
  const fed = ctx.federal;
  const joint = ctx.input.filingStatus === 'married_joint';
  const sources = ctx.input.otherIncome?.sources || [];
  const ownerOf = (x: { owner?: unknown }): PersonRole => (joint && x.owner === 'spouse' ? 'spouse' : 'taxpayer');
  const both = (): Record<PersonRole, number> => ({ taxpayer: 0, spouse: 0 });
  const M: Record<string, Record<PersonRole, number>> = {};
  ['1', '2', '3', '4', '5', '7', '8', '9', '10', '11', '12', '13', '14', '16'].forEach(l => { M[l] = both(); });
  const agi = dollars(federalAdjustedGrossIncomeOnForm(fed));

  // Line 1: interest from other states' bonds (1099-INT box 8, 1099-DIV box 12) less the Kentucky part, plus any not on
  // a 1099 (Schedule M instructions, line 1).
  const interestFacts = panelRows(ctx, 'ky-interest-facts');
  let muni = 0;
  sources.forEach(s => {
    const x = (s.type === '1099-INT' ? pos(s.taxExemptInterest) : 0) + (s.type === '1099-DIV' ? pos(s.exemptInterestDividends) : 0);
    M['1'][ownerOf(s)] += x;
    muni += x;
  });
  interestFacts.forEach(r => {
    const who = ownerOf(r);
    M['1'][who] = Math.max(0, M['1'][who] - pos(r.kentuckyObligationInterest) + pos(r.otherStateInterestNotOn1099));
    muni = Math.max(0, muni - pos(r.kentuckyObligationInterest) + pos(r.otherStateInterestNotOn1099));
  });

  // Line 7: state income tax refund in federal AGI (Schedule 1 line 1), on the taxpayer's column.
  M['7'].taxpayer = pos(fed.recoveries?.scheduleLine1);
  // Line 8: interest from U.S. government bonds and securities (1099-INT box 3), plus what the forms do not show.
  sources.forEach(s => { if (s.type === '1099-INT') M['8'][ownerOf(s)] += pos(s.treasuryInterest) - pos(s.treasuryBondPremium); });
  interestFacts.forEach(r => { M['8'][ownerOf(r)] += pos(r.usObligationIncomeOther); });
  // Line 10: taxable Social Security and railroad retirement equivalent (Form 1040 line 6b), split by benefits.
  const ss = sources.filter(s => s.type === 'SSA-1099');
  const ssAll = ss.reduce((a, s) => a + pos(s.amount), 0);
  const ssSpouse = ss.filter(s => ownerOf(s) === 'spouse').reduce((a, s) => a + pos(s.amount), 0);
  const ssTaxable = pos(fed.socialSecurity?.taxable);
  M['10'].spouse = ssAll > 0 ? ssTaxable * ssSpouse / ssAll : 0;
  M['10'].taxpayer = ssTaxable - M['10'].spouse;

  // Line 9: pension income exclusion by person (Schedule M line 9 worksheet; Schedule P).
  const retire = panelRows(ctx, 'ky-retirement');
  const persons = panelRows(ctx, 'ky-person-facts');
  const exempt = both();
  const other = both();
  (fed.retirementDistributions || []).forEach(d => {
    if (d.line === 'none') return;
    const who: PersonRole = joint && d.owner === 'spouse' ? 'spouse' : 'taxpayer';
    const facts = retire.find(r => String(r.sourceId) === String(d.id)) || {};
    const kind = String(facts.kind || 'other');
    const taxable = pos(d.taxable);
    let ex = 0;
    if (kind === 'gov_pre1998' || kind === 'rrb_tier2') ex = taxable;
    else if (kind === 'gov_post1997') ex = taxable * Math.min(100, pos(facts.exemptPercent)) / 100;
    exempt[who] += ex;
    other[who] += taxable - ex;
  });
  persons.forEach(r => { other[ownerOf(r)] += pos(r.disabilityRetirementInWages) + pos(r.deferredCompInWages); });
  const P = {
    taxpayer: kyPensionExclusion(exempt.taxpayer, other.taxpayer, rules),
    spouse: kyPensionExclusion(exempt.spouse, other.spouse, rules),
  };
  M['9'].taxpayer = P.taxpayer.line4;
  M['9'].spouse = P.spouse.line4;
  // Line 13: active duty military pay included in federal AGI.
  persons.forEach(r => { M['13'][ownerOf(r)] += pos(r.activeDutyMilitaryPay); });

  // Lines typed per line (K-1 adjustments, depreciation, NOL, other additions and subtractions, KNOL).
  panelRows(ctx, 'ky-schedule-m').forEach(r => {
    const line = String(r.line || '');
    if (M_TYPED_ADD.concat(M_TYPED_SUB).includes(line)) M[line][ownerOf(r)] += pos(r.amount);
  });
  // Line 4: "Enter federal net operating loss reported on Schedule 1, line 8" (Schedule M), in the column of the spouse whose
  // loss it is; a loss with no person chosen is the taxpayer's, like the rest of the AGI not marked as the spouse's.
  if (!(M['4'].taxpayer + M['4'].spouse)) {
    const lossAddBack = federalNetOperatingLossAddBack(ctx);
    M['4'].spouse = Math.min(lossAddBack, typedAmountsOfEachSpouse(ctx).netOperatingLoss.spouse);
    M['4'].taxpayer = lossAddBack - M['4'].spouse;
  }
  Object.keys(M).forEach(l => { M[l].taxpayer = dollars(M[l].taxpayer); M[l].spouse = dollars(M[l].spouse); });

  // Schedule ITC Section A (business incentive and other credits), typed per line and person; line 13 taxes.
  const itcA = both();
  const itcByLine: Record<string, number> = {};
  const line13 = both();
  panelRows(ctx, 'ky-credits').forEach(r => {
    const line = String(r.line || '');
    const amt = dollars(pos(r.amount));
    if (line === 'tax13') line13[ownerOf(r)] += amt;
    else if (/^\d+$/.test(line) && line !== '6') { itcA[ownerOf(r)] += amt; itcByLine[line] = (itcByLine[line] || 0) + amt; }
  });

  // The spouse's share of federal AGI for column A of a combined return: the panel's amount, or an estimate from the
  // documents marked as the spouse's.
  const filing = panelRows(ctx, 'ky-filing')[0] || {};
  const typedSpouseAgi = filing.spouseFederalAgi;
  const hasTyped = typedSpouseAgi !== undefined && typedSpouseAgi !== null && String(typedSpouseAgi) !== '';
  const spouseAgi = joint ? (hasTyped ? dollars(num(typedSpouseAgi)) : kyEstimateSpouseAgi(ctx)) : 0;

  return { agi, spouseAgi, spouseAgiEstimated: joint && !hasTyped, M, P, muniInterest: dollars(muni), itcA, itcByLine, line13 };
}

/**
 * The spouse's part of federal AGI, from the documents marked as the spouse's: W-2 wages, self-employment profit,
 * interest, dividends, retirement distributions, unemployment, other income, the spouse's share of taxable Social
 * Security, the spouse's sales of property, and the amounts typed on the federal return as the spouse's, less the spouse's
 * own adjustments to income. An adjustment with no person chosen stays with the taxpayer. Packet p. 11: "Each
 * spouse must claim his or her own income and deductions"; the user can enter the exact figure instead.
 */
export function kyEstimateSpouseAgi(ctx: StateContext): number {
  const fed = ctx.federal;
  const sources = ctx.input.otherIncome?.sources || [];
  const isSpouse = (x: { owner?: unknown }) => x.owner === 'spouse';
  let t = pos(fed.personIncome?.spouse?.wages) + num(fed.personIncome?.spouse?.selfEmploymentProfit);
  sources.filter(isSpouse).forEach(s => {
    if (s.type === '1099-INT') t += pos(s.amount) + pos(s.treasuryInterest);
    else if (s.type === '1099-DIV') t += pos(s.amount) + pos(s.capitalGainDistributions);
    else if (s.type === '1099-G') t += pos(s.amount);
    else if (s.type === 'W-2G' || s.type === '1099-MISC' || s.type === 'Other' || s.type === 'Schedule K-1') t += num(s.amount);
  });
  (fed.retirementDistributions || []).forEach(d => { if (d.owner === 'spouse') t += pos(d.taxable); });
  const ss = sources.filter(s => s.type === 'SSA-1099');
  const ssAll = ss.reduce((a, s) => a + pos(s.amount), 0);
  const ssSpouse = ss.filter(isSpouse).reduce((a, s) => a + pos(s.amount), 0);
  if (ssAll > 0) t += pos(fed.socialSecurity?.taxable) * ssSpouse / ssAll;
  (ctx.input.otherIncome?.capitalSales || []).forEach(sale => {
    if (isSpouse(sale)) t += num(sale.proceeds) - num(sale.costBasis) + num(sale.adjustmentAmount);
  });
  const spouseGainsFromOtherForms = capitalGainsFromOtherFormsByTerm(ctx.input.otherIncome?.capitalGainsFromOtherForms, 'spouse');
  t += spouseGainsFromOtherForms.short + spouseGainsFromOtherForms.long;
  const spouseForm4797 = form4797Amounts(ctx.input, fed, { owner: 'spouse' });
  t += spouseForm4797.ordinary + spouseForm4797.capital;
  const typed = typedAmountsOfEachSpouse(ctx);
  t += typed.income.spouse - typed.adjustments.spouse;
  // At most the couple's AGI, taken before the taxpayer's own adjustments and federal net operating loss (Schedule M line 4
  // adds the loss back in the taxpayer's column): they do not lower the spouse's own income.
  const lossOfTaxpayer = Math.max(0, pos(-num(fed.schedule1Lines?.['8a'])) - typed.netOperatingLoss.spouse);
  return Math.min(dollars(t), dollars(federalAdjustedGrossIncomeOnForm(fed) + lossOfTaxpayer + typed.adjustments.taxpayer));
}

/** One complete Form 740 for a given status. */
interface KyFigured { comp: StateComputation; liability: number; bothHadIncome: boolean }

function figureKy(ctx: StateContext, rules: KyYearRules, facts: KyFacts, code: '1' | '2' | '3' | '4'): KyFigured {
  const fed = ctx.federal;
  const year = ctx.year;
  const notes: string[] = [];
  const lines: Record<string, number> = {};
  const combined = code === '2';
  const married = code !== '1';
  const colOf = (who: PersonRole): Col => (combined && who === 'spouse' ? 'A' : 'B');
  const cols: Col[] = combined ? COLS : ['B'];
  const setCol = (line: string, v: Record<Col, number>) => {
    lines[line] = v.B;
    if (combined) lines[`${line}-A`] = v.A;
  };
  const filing = panelRows(ctx, 'ky-filing')[0] || {};

  // ---- Line 5: federal AGI (column B, or split between the columns on a combined return).
  const L5 = per();
  if (combined) { L5.A = facts.spouseAgi; L5.B = facts.agi - facts.spouseAgi; } else L5.B = facts.agi;
  setCol('5', L5);

  // ---- Schedule M by column.
  const M: Record<string, Record<Col, number>> = {};
  Object.keys(facts.M).forEach(l => {
    M[l] = per();
    M[l][colOf('taxpayer')] += facts.M[l].taxpayer;
    M[l][colOf('spouse')] += facts.M[l].spouse;
  });
  const M6 = per();
  const M15 = per();
  const M17 = per();
  cols.forEach(c => {
    M6[c] = ['1', '2', '3', '4', '5'].reduce((s, l) => s + M[l][c], 0);
    M15[c] = ['7', '8', '9', '10', '11', '12', '13', '14'].reduce((s, l) => s + M[l][c], 0);
    M17[c] = M15[c] + M['16'][c];
  });
  Object.keys(M).forEach(l => setCol(`M-${l}`, M[l]));
  setCol('M-6', M6);
  setCol('M-15', M15);
  setCol('M-17', M17);
  (['taxpayer', 'spouse'] as PersonRole[]).forEach(who => {
    const p = facts.P[who];
    if (p.line4 === 0 && p.line2 === 0) return;
    const sfx = who === 'spouse' ? '-A' : '';
    lines[`P-1c${sfx}`] = p.line1c; lines[`P-2${sfx}`] = p.line2; lines[`P-3${sfx}`] = p.line3; lines[`P-4${sfx}`] = p.line4;
  });

  const L6 = M6;
  const L7 = per();
  const L8 = M17;
  const L9 = per();
  cols.forEach(c => { L7[c] = L5[c] + L6[c]; L9[c] = L7[c] - L8[c]; });
  setCol('6', L6); setCol('7', L7); setCol('8', L8); setCol('9', L9);
  const kyAgi = L9.A + L9.B;

  // ---- Line 10: standard deduction or Kentucky itemized deductions (Schedule A).
  const ded = panelRows(ctx, 'ky-deduction')[0] || {};
  const sa = fed.itemizedCalc.scheduleALines || {};
  const A: Record<string, number> = {};
  A['1'] = dollars(pos(sa['8a']));
  A['2'] = dollars(pos(sa['8b']));
  A['3'] = 0; // points not on Form 1098: part of line 2 in the federal inputs
  A['5'] = dollars(pos(sa['9']));
  A['6'] = A['1'] + A['2'] + A['3'] + A['5'];
  A['10'] = dollars(pos(sa['13']));
  A['7'] = Math.max(0, dollars(pos(sa['14'])) - A['10']); // cash and property gifts as allowed on federal Schedule A
  A['9'] = dollars(pos(ded.artisticContributions));
  A['11'] = A['7'] + A['9'] + A['10'];
  A['12'] = dollars(pos(sa['16']));
  A['13'] = dollars(pos(ded.otherMiscellaneous));
  A['14'] = A['12'] + A['13'];
  A['15'] = A['6'] + A['11'] + A['14'];
  const standardEach = rules.standardDeduction;
  const choice = String(ded.choice || 'auto');
  const mustItemize = code === '4' && !!ded.spouseItemizes;
  const standardTotal = standardEach * cols.length;
  const itemize = mustItemize || choice === 'itemized' || (choice !== 'standard' && A['15'] > standardTotal);
  const L10 = per();
  if (itemize) {
    if (combined) {
      // Lines 16-20: divide the deductions by each spouse's share of KY AGI (line 9).
      const share = kyAgi > 0 ? Math.max(0, Math.min(1, L9.A / kyAgi)) : 0.5;
      A['17'] = Math.round(share * 10000) / 100;
      A['18'] = Math.round((1 - share) * 10000) / 100;
      A['19'] = dollars(A['15'] * share);
      A['20'] = A['15'] - A['19'];
      L10.A = A['19']; L10.B = A['20'];
    } else L10.B = A['15'];
  } else cols.forEach(c => { L10[c] = standardEach; });
  setCol('10', L10);
  lines['10-itemized'] = itemize ? 1 : 0;
  if (mustItemize && A['15'] < standardEach) notes.push('Your spouse itemizes, so you must itemize too (Schedule A instructions).');

  // ---- Lines 11-18 by column. A negative line 11 is taxed as zero.
  const L11 = per(); const L12 = per(); const L13 = per(); const L14 = per(); const L15 = per();
  const L16 = per(); const L17 = per(); const L18 = per();
  cols.forEach(c => {
    L11[c] = L9[c] - L10[c];
    L12[c] = Math.max(0, dollars(Math.max(0, L11[c]) * rules.rate));
  });
  L13[colOf('taxpayer')] += facts.line13.taxpayer;
  L13[colOf('spouse')] += facts.line13.spouse;
  cols.forEach(c => { L14[c] = L12[c] + L13[c]; });
  // Line 15: Schedule ITC Section A. Line 6 (tax paid to another state) uses the old generic formula until WP-M2, in
  // column B.
  const osc = legacyOtherStateCredit(ctx, L14.A + L14.B, Math.max(0, kyAgi));
  L15[colOf('taxpayer')] += facts.itcA.taxpayer;
  L15[colOf('spouse')] += facts.itcA.spouse;
  L15.B += dollars(osc.total);
  const itc6 = dollars(osc.total);
  // Line 17: Schedule ITC Section B personal tax credits.
  const person = (who: PersonRole) => (who === 'spouse' ? ctx.input.spouse : ctx.input.taxpayer) || {};
  const guard = (who: PersonRole) => panelRows(ctx, 'ky-person-facts').some(r => (r.owner === 'spouse' ? 'spouse' : 'taxpayer') === who && !!r.kentuckyNationalGuard);
  const pc = rules.personalCredit;
  const personal = (who: PersonRole) => (is65(person(who).dateOfBirth, year) ? pc.age65 : 0) + (person(who).blind ? pc.blind : 0) + (guard(who) ? pc.guard : 0);
  lines['ITC-B4'] = Math.min(pc.perPersonCap, personal('taxpayer'));
  lines['ITC-B8'] = married && code !== '4' ? Math.min(pc.perPersonCap, personal('spouse')) : 0;
  const L17raw = per();
  if (combined) { L17raw.B = lines['ITC-B4']; L17raw.A = lines['ITC-B8']; } else L17raw.B = lines['ITC-B4'] + lines['ITC-B8'];
  cols.forEach(c => {
    L15[c] = dollars(L15[c]);
    L16[c] = Math.max(0, L14[c] - L15[c]);
    L17[c] = L17raw[c];
    L18[c] = Math.max(0, L16[c] - L17[c]);
  });
  ['11', '12', '13', '14', '15', '16', '17', '18'].forEach((l, i) => setCol(l, [L11, L12, L13, L14, L15, L16, L17, L18][i]));
  lines['ITC-A6'] = itc6;
  lines['19'] = L18.A + L18.B;

  // ---- Lines 20-21: Family Size Tax Credit (Schedule ITC Section C). Family size: yourself, your spouse if married and
  // living in the same household, and qualifying children (IRC 152(c)), at most 4.
  const livedApart = !!filing.livedApartFromSpouse;
  const spouseCounted = married && !(code === '4' && livedApart);
  const depCalc = fed.dependentsCalc;
  const kids = (depCalc.fromList ? depCalc.people.filter(p => p.qualifyingChild).length : pos(ctx.input.dependents?.childrenCount)) + pos(filing.otherQualifyingChildren);
  const familySize = Math.min(4, 1 + (spouseCounted ? 1 : 0) + kids);
  // MGI worksheet (a)-(j).
  const mfsTogether = code === '4' && !livedApart;
  // "Lump-sum pension distributions taxed under the special transition rules" are in modified gross income (KRS 141.010).
  const lump = dollars(pos(filing.lumpSumNotInAgi) || lumpSumTotal(ctx, lumpSumTaxedAmount, 'whole'));
  if (lumpSumForms(ctx).length > 0) notes.push('Form 740 line 13: you used federal Form 4972 for a lump sum, and Kentucky has its own Form 4972-K for the tax on it. The app does not figure that form. Fill it in and enter the tax under the Kentucky inputs (line 13).');
  lines['MGI-a'] = Math.max(0, facts.agi);
  lines['MGI-b'] = mfsTogether ? Math.max(0, dollars(num(filing.spouseFederalAgiMfs))) : 0;
  lines['MGI-c'] = facts.muniInterest;
  lines['MGI-d'] = lump;
  lines['MGI-e'] = lines['MGI-a'] + lines['MGI-b'] + lines['MGI-c'] + lines['MGI-d'];
  lines['MGI-f'] = Math.max(0, kyAgi);
  lines['MGI-g'] = mfsTogether ? Math.max(0, dollars(num(filing.spouseKyAgiMfs))) : 0;
  lines['MGI-h'] = lump;
  lines['MGI-i'] = lines['MGI-f'] + lines['MGI-g'] + lines['MGI-h'];
  lines['MGI-j'] = Math.max(lines['MGI-e'], lines['MGI-i']);
  const pct = kyFamilySizePercent(familySize, lines['MGI-j'], rules);
  lines['20'] = familySize;
  lines['21-pct'] = pct;
  lines['21'] = dollars(lines['19'] * pct / 100);
  lines['22'] = lines['19'] - lines['21'];
  if (mfsTogether && lines['MGI-b'] === 0) notes.push('Married filing separate returns and living together: the family size credit counts your spouse\'s income too. Enter it under "Kentucky filing facts" if your spouse had income.');

  // ---- Line 23: Education Tuition Tax Credit (Form 8863-K): 25% of the federal credit for undergraduate expenses at
  // Kentucky institutions; not for married filing separate returns.
  const K: Record<string, number> = {};
  const f8863 = fed.creditsCalc.form8863;
  const students = ctx.input.dependents?.educationStudents || [];
  const kyEdu = panelRows(ctx, 'ky-education');
  let aotc = 0;
  let llc = 0;
  if (f8863 && code !== '4') {
    students.forEach((s, i) => {
      const facts8863 = kyEdu.find(r => String(r.studentId) === String(s.id));
      const res = f8863.students[i];
      if (!facts8863 || !res || !facts8863.kentuckyInstitution || !facts8863.undergraduate) return;
      if (res.credit === 'aotc') aotc += res.amount; else llc += res.amount;
    });
  }
  const fl = f8863?.lines || {};
  K['2'] = Math.round(aotc * 100) / 100;
  K['3'] = num(fl['6']);
  K['4'] = Math.min(Math.round(K['2'] * K['3'] * 100) / 100, pos(fl['7']));
  K['6'] = Math.round(llc * 100) / 100;
  K['7'] = Math.min(K['6'], 10000);
  K['8'] = Math.round(K['7'] * 0.20 * 100) / 100;
  K['9'] = num(fl['17']);
  K['10'] = Math.min(Math.round(K['8'] * K['9'] * 100) / 100, pos(fl['18']));
  K['11'] = K['4'] + K['10'];
  K['12'] = dollars(K['11'] * 0.25);
  K['13'] = lines['22'];
  const credits = panelRows(ctx, 'ky-credits-other')[0] || {};
  K['14'] = code === '4' ? 0 : Math.min(K['13'], dollars(pos(credits.educationCarryforward)));
  K['15'] = K['13'] - K['14'];
  K['16'] = Math.min(K['15'], K['12']);
  K['17'] = K['14'] + K['16'];
  K['18'] = Math.max(0, K['12'] - K['15']);
  lines['23'] = K['17'];
  if (K['18'] > 0) notes.push(`Form 8863-K: $${K['18']} of education tuition credit is carried forward to next year.`);

  // ---- Line 24: Child and Dependent Care Credit, 20% of federal Form 2441 line 11.
  const f2441 = fed.creditsCalc.form2441 || {};
  lines['24-federal'] = dollars(pos(f2441['11']));
  const L24raw = dollars(lines['24-federal'] * 0.20);
  lines['24'] = Math.min(L24raw, Math.max(0, lines['22'] - lines['23']));
  lines['25'] = 0; // reserved
  lines['26'] = Math.max(0, lines['22'] - lines['23'] - lines['24'] - lines['25']);

  // ---- Line 27: Kentucky use tax (packet p. 13).
  const ut = panelRows(ctx, 'ky-use-tax')[0];
  let useTax = 0;
  if (ut) {
    const method = String(ut.method || 'none');
    const small = method === 'table' ? kyUseTaxFromTable(Math.max(0, kyAgi), rules) : method === 'worksheet' ? pos(ut.purchasesUnder1000) * rules.useTaxRate : 0;
    const large = method === 'none' ? 0 : pos(ut.purchases1000OrMore) * rules.useTaxRate;
    useTax = method === 'none' ? 0 : Math.max(0, dollars(small + large - pos(ut.otherStateSalesTax)));
  }
  lines['27'] = useTax;
  lines['28'] = lines['26'] + lines['27'];
  lines['29'] = 0; // amended returns only
  lines['30'] = lines['28'] + lines['29'];

  // ---- Payments, lines 31-41.
  const wh = stateWithholding(ctx);
  lines['31a'] = dollars(wh.amount);
  const other = paymentsFromPanel(ctx, { estimated: '31b', priorYearOverpayment: '31b', extension: '31b' });
  lines['31b'] = dollars(other.reduce((s, p) => s + p.amount, 0));
  const refundables: [string, string, string][] = [
    ['31c', 'rehabilitation', 'Refundable certified rehabilitation credit'], ['31d', 'entertainment', 'Refundable entertainment incentive tax credit'],
    ['31e', 'developmentArea', 'Refundable development area tax credit'], ['31f', 'decontamination', 'Refundable decontamination tax credit'],
    ['31g', 'pteCredit', 'Refundable pass-through entity tax credit (Form PTET-CR line 9)'],
  ];
  refundables.forEach(([l, key]) => { lines[l] = dollars(pos(credits[key])); });
  lines['31h'] = 0;
  lines['32'] = ['31a', '31b', '31c', '31d', '31e', '31f', '31g', '31h'].reduce((s, l) => s + lines[l], 0);
  lines['33'] = Math.max(0, lines['30'] - lines['32']);
  lines['36'] = lines['33']; // penalties and interest (34a-35) are not figured
  lines['37'] = Math.max(0, lines['32'] - lines['30']);
  const pay = panelRows(ctx, 'ky-payments')[0] || {};
  let left = lines['37'];
  const take = (v: unknown) => { const x = Math.min(left, dollars(pos(v))); left -= x; return x; };
  lines['39'] = take(pay.fundContributions);
  lines['40'] = take(pay.creditForward);
  lines['41'] = lines['37'] - lines['39'] - lines['40'];
  if (lines['39'] + lines['40'] > 0) notes.push(`Of your $${lines['37']} overpayment, $${lines['39'] + lines['40']} goes to fund contributions (line 39) or next year's estimated tax (line 40); $${lines['41']} is refunded.`);

  // ---- Filing requirement (packet p. 9): MGI over Chart A (the family size threshold) and KY AGI over Chart B.
  if (rules.chartB) {
    const chartA = rules.familySizeTable[familySize - 1][0].notOver;
    // Chart B rows: single by "age 65 or over" and "blind"; taxpayer and spouse by how many are 65 or over.
    const idx = code === '2' || code === '3'
      ? (is65(person('taxpayer').dateOfBirth, year) ? 1 : 0) + (is65(person('spouse').dateOfBirth, year) ? 1 : 0)
      : (is65(person('taxpayer').dateOfBirth, year) ? 1 : 0) + (person('taxpayer').blind ? 1 : 0);
    const chartB = rules.chartB[idx];
    if (!(lines['MGI-j'] > chartA && kyAgi > chartB) && lines['32'] === 0) notes.push(`Modified gross income is not over $${chartA} (Chart A) or Kentucky AGI is not over $${chartB} (Chart B): a Form 740 may not be required unless you had self-employment income (packet p. 9).`);
  }
  if (combined && facts.spouseAgiEstimated) notes.push(`Filing status 2 splits federal AGI between the columns: your spouse's part ($${L5.A}) was figured from the documents, amounts and adjustments marked as your spouse's. Enter the exact figure under "Kentucky filing facts" if it is different.`);
  if (combined && facts.spouseAgiEstimated) notes.push(...noteForTypedAmountsWithoutPerson(typedAmountsOfEachSpouse(ctx), 'counted as yours (column B)'));
  rules.provisional.forEach(n => notes.push(n));

  // ---- Credits for the engine, in the order of the form (each already limited as the form limits it).
  const nonref = (id: string, line: string, label: string, amount: number): StateCredit => ({ id, line, label, amount, refundable: false });
  const allowed15 = cols.reduce((s, c) => s + Math.min(L15[c], L14[c]), 0);
  const osc15 = Math.min(itc6, Math.min(L15.B, L14.B));
  const allowed17 = cols.reduce((s, c) => s + Math.min(L17[c], L16[c]), 0);
  const creditList: StateCredit[] = [
    nonref('other_states', '15', 'Credit for tax paid to another state (Schedule ITC line 6; generic formula until WP-M2)', osc15),
    nonref('itc_section_a', '15', 'Business incentive and other credits (Schedule ITC Section A)', allowed15 - osc15),
    nonref('personal', '17', 'Personal tax credits (Schedule ITC Section B)', allowed17),
    nonref('family_size', '21', `Family size tax credit (${pct}%)`, lines['21']),
    nonref('education', '23', 'Education tuition tax credit (Form 8863-K)', lines['23']),
    nonref('child_care', '24', 'Child and dependent care credit (20% of federal)', lines['24']),
    ...refundables.map(([l, key, label]) => ({ id: key, line: l, label, amount: lines[l], refundable: true })),
  ].filter(c => c.amount > 0);
  const payments: StatePayment[] = [];
  if (lines['31a'] > 0) payments.push({ id: 'withholding', line: '31a', label: 'Kentucky income tax withheld (Schedule KW-2)', amount: lines['31a'], sourceIds: wh.sourceIds });
  other.forEach(p => payments.push({ ...p, amount: dollars(p.amount), line: '31b' }));
  const otherTaxes: StateLine[] = useTax ? [{ line: '27', label: 'Kentucky use tax', amount: useTax }] : [];

  const step = (line: string, label: string): StateLine => ({ line, label, amount: lines[line] + (combined && lines[`${line}-A`] !== undefined ? lines[`${line}-A`] : 0) });
  const steps: StateLine[] = [
    step('5', 'Federal adjusted gross income'), step('6', 'Additions (Schedule M)'), step('8', 'Subtractions (Schedule M)'),
    step('9', 'Kentucky adjusted gross income'), step('10', itemize ? 'Kentucky itemized deductions (Schedule A)' : 'Standard deduction'),
    step('11', 'Taxable income'), step('12', `Tax (${(rules.rate * 100).toFixed(1)}%)`), step('15', 'Schedule ITC Section A credits'),
    step('17', 'Personal tax credits'), step('19', 'Tax'), step('21', `Family size tax credit (family of ${familySize}, ${pct}%)`),
    step('23', 'Education tuition tax credit'), step('24', 'Child and dependent care credit'), step('26', 'Income tax liability'),
    step('27', 'Use tax'), step('28', 'Total tax liability'), step('32', 'Payments and refundable credits'), step('36', 'Amount you owe'),
    step('37', 'Amount overpaid'), step('41', 'Refund'),
  ];

  const comp: StateComputation = {
    filingStatus: code,
    filingStatusLabel: STATUS_LABEL[code],
    startingPoint: { label: 'Form 740 line 5: federal adjusted gross income', amount: facts.agi },
    stateIncome: kyAgi,
    deductions: L10.A + L10.B,
    exemptions: 0,
    taxableIncome: Math.max(0, L11.A) + Math.max(0, L11.B),
    taxBeforeCredits: L14.A + L14.B,
    credits: creditList,
    otherTaxes,
    payments,
    lines: Object.assign(lines,
      Object.fromEntries(Object.entries(A).map(([k, v]) => [`A-${k}`, v])),
      Object.fromEntries(Object.entries(K).map(([k, v]) => [`K-${k}`, v]))),
    steps,
    notes,
    creditedStates: osc.credited,
  };
  return { comp, liability: lines['28'], bothHadIncome: L5.A + M['4'].A > 0 && L5.B + M['4'].B > 0 };
}

function computeKy(ctx: StateContext, rules: KyYearRules): StateComputation {
  const facts = gatherFacts(ctx, rules);
  const base = kyFilingStatus(ctx.input.filingStatus);
  if (base.code !== '3') return figureKy(ctx, rules, facts, base.code).comp;
  // A federal joint return: status 3, or status 2 when both spouses had income (packet p. 10: "This filing status
  // usually results in a lower tax than Filing Status 3"). 'auto' keeps the smaller total tax liability (line 28).
  const choice = String((panelRows(ctx, 'ky-filing')[0] || {}).status || 'auto');
  const joint = figureKy(ctx, rules, facts, '3');
  if (choice === '3') return joint.comp;
  const combined = figureKy(ctx, rules, facts, '2');
  if (choice === '2') {
    if (!combined.bothHadIncome) combined.comp.notes.push('Filing status 2 is for spouses who both had income (Form 740, status 2).');
    return combined.comp;
  }
  if (combined.bothHadIncome && combined.liability < joint.liability) {
    combined.comp.notes.push(`Filing separately on a combined return (status 2) gives a total tax of $${combined.liability} against $${joint.liability} on a joint return (status 3).`);
    return combined.comp;
  }
  return joint.comp;
}

const OWNER: [string, string][] = [['taxpayer', 'You'], ['spouse', 'Spouse']];
const ITC_LINES: [string, string][] = [
  ['1', '1 Nonrefundable limited liability entity tax credit (Worksheet C)'], ['2', '2 Kentucky small business'], ['3', '3 Kentucky selling farmers'],
  ['4', '4 Skills training investment'], ['5', '5 Certified rehabilitation (nonrefundable)'], ['7', '7 Unemployment'],
  ['8', '8 Recycling / composting equipment'], ['9', '9 Kentucky investment fund'], ['10', '10 Qualified research facility'],
  ['11', '11 GED incentive'], ['12', '12 Voluntary environmental remediation'], ['13', '13 Biodiesel and renewable diesel'],
  ['14', '14 Clean coal incentive'], ['15', '15 Ethanol'], ['16', '16 Cellulosic ethanol'], ['17', '17 Railroad maintenance and improvement'],
  ['18', '18 Endow Kentucky'], ['19', '19 New markets development program'], ['20', '20 Distilled spirits'], ['21', '21 Angel investor'],
  ['22', '22 Inventory'], ['23', '23 Renewable chemical production'], ['24', '24 Qualified broadband investment'],
  ['tax13', 'Form 740 line 13: tax from Form 4972-K, Schedule RC-R, Schedule DS-R or angel investor recapture'],
];

const PANELS: StatePanelDef[] = [
  {
    key: 'ky-filing', section: 'adjustments', title: 'Kentucky filing facts',
    officialTitle: 'Form 740 filing status; Schedule ITC Section C',
    shortExplanation: 'Married filing jointly: Kentucky lets spouses who both had income file separately on one combined return (status 2), usually for less tax; the larger of the two is never chosen for you. Family size counts you, your spouse if you live together, and qualifying children.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'status', label: 'Married filing jointly: Kentucky status', kind: 'select', options: [['auto', 'Whichever gives less tax'], ['3', '3: joint return'], ['2', '2: separately on a combined return']] },
      { key: 'spouseFederalAgi', label: 'Status 2: your spouse\'s part of federal AGI (leave empty to figure it from the documents)', kind: 'signed' },
      { key: 'livedApartFromSpouse', label: 'Married filing separate returns: you lived apart from your spouse all year', kind: 'check' },
      { key: 'spouseFederalAgiMfs', label: 'Married filing separate returns, living together: your spouse\'s federal AGI', kind: 'money' },
      { key: 'spouseKyAgiMfs', label: 'Married filing separate returns, living together: your spouse\'s Kentucky AGI', kind: 'money' },
      { key: 'otherQualifyingChildren', label: 'Qualifying children living with you that another parent claims (IRC 152(e))', kind: 'number' },
      { key: 'lumpSumNotInAgi', label: 'Lump-sum distributions taxed on Form 4972 / 4972-K (not in AGI)', kind: 'money' },
    ],
  },
  {
    key: 'ky-retirement', section: 'adjustments', title: 'Kentucky pension exclusion (Schedule M line 9, Schedule P)',
    officialTitle: 'Schedule M line 9 • Schedule P',
    shortExplanation: 'Each person may exclude up to $31,110 of taxable pensions, annuities and IRA distributions. Pensions from the federal government, Kentucky or a Kentucky local government for service before 1998, and Tier 2 railroad benefits, are exempt in full on top of that. Mark each 1099-R that is one of those; others count toward the $31,110.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add 1099-R',
    fields: [
      { key: 'sourceId', label: '1099-R (its number in the income list)', kind: 'number' },
      { key: 'kind', label: 'Kentucky treatment', kind: 'select', options: [['other', 'Other pension, annuity or IRA (counts toward $31,110)'], ['gov_pre1998', 'Federal / Kentucky / KY local government pension, retired before 1998'], ['gov_post1997', 'Federal / Kentucky / KY local government pension, retired after 1997'], ['rrb_tier2', 'Supplemental (Tier 2) Railroad Retirement Board benefits']] },
      { key: 'exemptPercent', label: 'Retired after 1997: exempt percentage (service before 1998 / total service, Schedule P worksheet)', kind: 'number' },
    ],
  },
  {
    key: 'ky-person-facts', section: 'adjustments', title: 'Kentucky facts about you and your spouse',
    officialTitle: 'Schedule M lines 9 and 13; Schedule ITC Section B',
    shortExplanation: 'Disability retirement and deferred compensation reported as wages count toward the pension exclusion; active duty military pay is exempt; members of the Kentucky National Guard get a $20 credit. Age 65 and blindness come from your personal details.',
    ratingKey: 'credits-age-blind', size: 'lg', repeatable: true, addLabel: '+ Add person',
    fields: [
      { key: 'owner', label: 'Who', kind: 'select', options: OWNER },
      { key: 'disabilityRetirementInWages', label: 'Disability retirement benefits in wages (Form 1040 line 1)', kind: 'money' },
      { key: 'deferredCompInWages', label: 'Deferred compensation in wages (Form 1040 line 1)', kind: 'money' },
      { key: 'activeDutyMilitaryPay', label: 'Active duty military pay included in federal AGI', kind: 'money' },
      { key: 'kentuckyNationalGuard', label: 'Member of the Kentucky National Guard on December 31', kind: 'check' },
    ],
  },
  {
    key: 'ky-interest-facts', section: 'adjustments', title: 'Kentucky interest facts (Schedule M lines 1 and 8)',
    officialTitle: 'Schedule M lines 1 and 8',
    shortExplanation: 'Kentucky taxes interest on other states\' bonds (1099-INT box 8, 1099-DIV box 12 are added for you) and exempts U.S. government interest (1099-INT box 3 is subtracted for you). Enter what your forms do not show.',
    ratingKey: 'income-1099-misc', size: 'lg', repeatable: true, addLabel: '+ Add',
    fields: [
      { key: 'owner', label: 'Whose', kind: 'select', options: OWNER },
      { key: 'kentuckyObligationInterest', label: 'Part of box 8 / box 12 interest from Kentucky bonds', kind: 'money' },
      { key: 'otherStateInterestNotOn1099', label: 'Other states\' bond interest not on a 1099', kind: 'money' },
      { key: 'usObligationIncomeOther', label: 'Other U.S. government interest in federal AGI (e.g. the Treasury part of fund dividends)', kind: 'money' },
    ],
  },
  {
    key: 'ky-schedule-m', section: 'adjustments', title: 'Other Kentucky additions and subtractions (Schedule M)',
    officialTitle: 'Schedule M lines 2-5, 11, 12, 14, 16',
    shortExplanation: 'Schedule M items the federal return does not hold: Kentucky K-1 adjustments, depreciation differences, net operating losses, election worker pay, gains on property taken by eminent domain.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add Schedule M line',
    fields: [
      { key: 'line', label: 'Schedule M line', kind: 'select', options: [['2', '2 Resident adjustment from K-1 (addition)'], ['3', '3 Federal depreciation from Form 4562'], ['4', '4 Federal net operating loss'], ['5', '5 Other additions'], ['11', '11 Resident adjustment from K-1 (subtraction)'], ['12', '12 Kentucky depreciation'], ['14', '14 Other subtractions (election workers, eminent domain gains, ...)'], ['16', '16 Kentucky net operating loss deduction (Schedule KNOL)']] },
      { key: 'owner', label: 'Whose', kind: 'select', options: OWNER },
      { key: 'amount', label: 'Amount', kind: 'money' },
    ],
  },
  {
    key: 'ky-deduction', section: 'itemized', title: 'Kentucky standard or itemized deduction (Schedule A)',
    officialTitle: 'Form 740 line 10 • Kentucky Schedule A',
    shortExplanation: 'Kentucky itemized deductions are mortgage and investment interest, charitable gifts and gambling losses from your federal Schedule A entries (no taxes, no medical). You may itemize for Kentucky even if you take the federal standard deduction.',
    ratingKey: 'itemized-mortgage', size: 'lg',
    fields: [
      { key: 'choice', label: 'Deduction', kind: 'select', options: [['auto', 'The larger one'], ['standard', 'Standard deduction'], ['itemized', 'Kentucky itemized deductions']] },
      { key: 'artisticContributions', label: 'Line 9: artistic charitable contributions (appraised)', kind: 'money' },
      { key: 'otherMiscellaneous', label: 'Line 13: other deductions (estate tax on IRD, claim of right over $3,000, unrecovered pension investment)', kind: 'money' },
      { key: 'spouseItemizes', label: 'Married filing separate returns: my spouse itemizes for Kentucky', kind: 'check' },
    ],
  },
  {
    key: 'ky-credits', section: 'credits', title: 'Kentucky business incentive credits (Schedule ITC Section A)',
    officialTitle: 'Schedule ITC Section A lines 1-24 • Form 740 line 13',
    shortExplanation: 'Approved business incentive credits, from your certificates or Kentucky Schedule K-1. The credit for tax paid to another state is figured for you.',
    ratingKey: 'credits-other-dependents', size: 'lg', repeatable: true, addLabel: '+ Add credit',
    fields: [
      { key: 'line', label: 'Line', kind: 'select', options: ITC_LINES },
      { key: 'owner', label: 'Whose', kind: 'select', options: OWNER },
      { key: 'amount', label: 'Amount', kind: 'money' },
    ],
  },
  {
    key: 'ky-education', section: 'credits', title: 'Kentucky education tuition tax credit (Form 8863-K)',
    officialTitle: 'Form 8863-K',
    shortExplanation: 'Kentucky gives 25% of your federal education credit for undergraduate study at a Kentucky institution. Mark each student from your federal education list that qualifies.',
    ratingKey: 'credits-other-dependents', size: 'lg', repeatable: true, addLabel: '+ Add student',
    fields: [
      { key: 'studentId', label: 'Student (number in the federal education list)', kind: 'number' },
      { key: 'kentuckyInstitution', label: 'Institution located in Kentucky', kind: 'check' },
      { key: 'undergraduate', label: 'Expenses are for undergraduate study', kind: 'check' },
    ],
  },
  {
    key: 'ky-credits-other', section: 'credits', title: 'Kentucky refundable credits and carryforwards',
    officialTitle: 'Form 740 lines 31(c)-31(g) • Form 8863-K Part V',
    shortExplanation: 'Approved refundable credits from your certificates or Form PTET-CR, and education credit carried forward from earlier years.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'rehabilitation', label: '31(c) Refundable certified rehabilitation credit', kind: 'money' },
      { key: 'entertainment', label: '31(d) Refundable entertainment incentive tax credit', kind: 'money' },
      { key: 'developmentArea', label: '31(e) Refundable development area tax credit', kind: 'money' },
      { key: 'decontamination', label: '31(f) Refundable decontamination tax credit', kind: 'money' },
      { key: 'pteCredit', label: '31(g) Refundable pass-through entity tax credit (Form PTET-CR line 9)', kind: 'money' },
      { key: 'educationCarryforward', label: 'Form 8863-K Part V: education credit carried forward from earlier years', kind: 'money' },
    ],
  },
  {
    key: 'ky-use-tax', section: 'credits', title: 'Kentucky use tax',
    officialTitle: 'Form 740 line 27',
    shortExplanation: 'Use tax (6%) on items bought from out-of-state sellers without Kentucky sales tax. Purchases under $1,000 may be estimated from the table; purchases of $1,000 or more must be reported.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'method', label: 'How', kind: 'select', options: [['none', 'No use tax is due'], ['table', 'Purchases under $1,000 from the table'], ['worksheet', 'Purchases under $1,000 from my records']] },
      { key: 'purchasesUnder1000', label: 'Worksheet line 1: purchases of $0 to $1,000', kind: 'money' },
      { key: 'purchases1000OrMore', label: 'Worksheet line 2: purchases of $1,000 or more', kind: 'money' },
      { key: 'otherStateSalesTax', label: 'State sales tax paid to another state on those purchases', kind: 'money' },
    ],
  },
  {
    ...paymentsPanel('KY'),
    title: 'Kentucky estimated and other payments',
    officialTitle: 'Form 740 lines 31(b), 38-40',
    fields: [
      ...(paymentsPanel('KY').fields || []),
      { key: 'fundContributions', label: 'Lines 38(a)-(k): contributions to Kentucky trust funds from the overpayment', kind: 'money' },
      { key: 'creditForward', label: 'Line 40: part of the overpayment to credit to next year\'s estimated tax', kind: 'money' },
    ],
  },
];

export const KY: StateModule<KyYearRules> = {
  code: 'KY',
  name: 'Kentucky',
  forms: { resident: 'Form 740', nonresident: 'Form 740-NP' },
  years: KY_RULES,
  computeResident: computeKy,
  // Pre-M2: Kentucky-source income less one standard deduction, at the year's rate (the old table used $3,160 and 4%
  // for every year and $6,320 for joint filers).
  legacyNonresidentTax: (sourced, _status, rules) => {
    const deduction = rules.standardDeduction;
    const taxable = Math.max(0, sourced - deduction);
    return { taxable, tax: taxable * rules.rate, deduction };
  },
  treatmentOfFederalLossAmounts: {
    // KRS 141.019; Schedule M line 4 adds the federal deduction back, line 16 is the Kentucky loss.
    netOperatingLoss: {
      kind: 'left_out',
      addBackLine: { formLineName: 'Schedule M line 4', amountTypedByFiler: contextOfReturn => amountTypedOnFormLine(contextOfReturn, 'ky-schedule-m', '4') },
      sentenceOnReturn: () => 'Kentucky adds it back (Schedule M line 4) and allows its own loss (line 16, Schedule KNOL).',
      ownLossOfState: { isEnteredByFiler: contextOfReturn => amountTypedOnFormLine(contextOfReturn, 'ky-schedule-m', '16') > 0, sentenceAskingForLoss: 'This app does not figure that loss: enter it under the Kentucky inputs.' },
    },
    excessBusinessLoss: {
      kind: 'own_rule_not_figured', fromTaxYear: 2024,
      sentenceOnReturn: 'Kentucky figures its own limit on business losses on Form 461-K, which this app does not fill in: your federal excess business loss is kept. If Kentucky depreciation differs from yours on the federal return, figure Form 461-K and enter the difference on Schedule M.',
    },
  },
  // Schedule ITC instructions, Reciprocal States: Illinois, Indiana, Michigan, Ohio, Virginia, West Virginia, Wisconsin.
  reciprocalWith: ['IL', 'IN', 'MI', 'OH', 'VA', 'WI', 'WV'],
  panels: PANELS,
};
