/**
 * West Virginia (WP-S4): resident Form IT-140 for tax years 2024, 2025 and 2026, line by line, with Schedule M, the
 * low-income earned income exclusion worksheet, the tax table and rate schedules, the Tax Credit Recap (Family Tax
 * Credit, child and dependent care credit), Schedule HEPTC-1 and Schedule UT.
 *
 * Sources, read 2026-11-30 on tax.wv.gov:
 * - 2024 and 2025 "Personal Income Tax Forms & Instructions" (Documents/PIT/<year>/it140.PersonalIncomeTaxFormsAndInstructions.<year>.pdf):
 *   Form IT-140 lines 1-28 and the exemption boxes (a)-(e), Schedule M (2024 lines 29-61, 2025 lines 29-59), the Tax
 *   Credit Recap, Schedule HEPTC-1, Schedule FTC-1 and the Family Tax Credit Tables, Schedule E, the low-income earned
 *   income exclusion worksheet, the tax rate schedules and the tax table (1,702 rows each year), Schedule UT.
 * - 2026: "2026 Income Tax Rate Cut" (Individuals/Pages/PersonalIncomeTaxReductionBill.aspx): SB 392, signed March 31,
 *   2026, W. Va. Code 11-21-4j, a 5% cut retroactive to January 1, 2026 (2.11% / 2.81% / 3.16% / 4.22% / 4.58%), and
 *   the March 2026 withholding tables (Documents/Withholding/it100.2a.pdf), which use the same rates; "Social Security
 *   Modification" (Individuals/SeniorCitizens/Pages/SeniorCitizenSocialSecurityModification.aspx): 35% (2024), 65%
 *   (2025), 100% (2026) of benefits above the AGI limits. The 2026 IT-140 booklet is not published: the tax table, the
 *   Family Tax Credit Tables, the HEPTC income guidelines and the Schedule M line numbers are carried from 2025 (each
 *   listed in `provisional`).
 *
 * West Virginia starts from federal AGI, adds and subtracts Schedule M modifications (subtractions per person in
 * columns A and B), subtracts the low-income earned income exclusion and $2,000 per exemption ($500 with none), and
 * reads the tax from the tax table (taxable income under $100,000, every status but married filing separately) or the
 * rate schedules (Schedule I; Schedule II for married filing separately). There is no standard deduction and no
 * itemized deduction.
 *
 * Part-year residents (WP-M1): Schedule A Parts I (tax calculation) and the schedule of income, `computeWvScheduleA`.
 *
 * Nonresidents (WP-M2): the same Schedule A with column B empty and column C the West Virginia source income
 * (`computeWvScheduleA`); residents of KY, MD, OH, PA and VA with only West Virginia wages file Schedule A Part II
 * (reciprocity: the wages are left out). Credit for tax paid to another state (WP-M2): Schedule E, `wvScheduleE`, for
 * residents and part-year residents (2024 and 2025 booklets, pp. 14 and 33, read 2026-12-03); "Nonresidents are not
 * entitled to a Schedule E credit under any circumstances".
 *
 * Left to other packages: the municipal city service fees (WP-L3; they are not income taxes and never reach the IT-140)
 * and the return itself (WP-O3).
 */
import type { BracketDef, FilingStatus, PersonRole, TaxYear } from '../types.js';
import type { OtherStateCreditResult, StateComputation, StateContext, StateCredit, StateLine, StateModule, StatePanelDef, StatePayment, StateYearRulesBase } from './types.js';
import { bracketTax, creditableReturns, dollars, num, otherStateBase, panelRows, paymentsFromPanel, paymentsPanel, pos, sourcedWhileResident, stateWithholding, federalAdjustedGrossIncomeOnForm } from './common.js';
import { lumpSumTaxedAmount, lumpSumTotal } from './lump-sum-distribution.js';
import { noteForTypedAmountsWithoutPerson, typedAmountsOfEachSpouse } from './typed-amounts-of-each-spouse.js';

const WVD = 'https://tax.wv.gov/Documents';

/** Schedule M lines whose number changed between years, by what they are. */
type MLine = 'usObligations' | 'fedLawEnforcement' | 'wvPolice' | 'military' | 'otherRetirement' | 'socialSecurity'
  | 'sCorpBank' | 'activeDuty' | 'militarySeparation' | 'refunds' | 'plan529' | 'railroad' | 'longTermCare' | 'irc1341'
  | 'autism' | 'able' | 'jumpstart' | 'pbgc' | 'qoz' | 'gambling' | 'senior' | 'survivingSpouse' | 'columnTotal'
  | 'totalSubtractions' | 'add_fedObligations' | 'add_otherStateBonds' | 'add_bondInterest' | 'add_lumpSum'
  | 'add_other' | 'add_529' | 'add_able' | 'add_jumpstart' | 'totalAdditions';

export interface WvYearRules extends StateYearRulesBase {
  /** Rate Schedule I (single, head of household, joint, widow(er)) and II (married filing separately). */
  scheduleI: BracketDef[];
  scheduleII: BracketDef[];
  /** Tax table: below `tableLimit`, rows of `width` from `from` to `to` (tax at the row midpoint, whole dollars). */
  tableLimit: number;
  tableRows: { from: number; to: number; width: number }[];
  /** Line 6: per exemption, and the amount when box (e) is zero. */
  exemption: number;
  zeroExemption: number;
  /** Line 5 worksheet: federal AGI limit and maximum exclusion (married filing separately, other statuses). */
  lowIncome: { other: number; mfs: number };
  /** Schedule M Social Security: 100% at or below the AGI limit, `pctAbove` above it. */
  socialSecurity: { limitJoint: number; limitOther: number; pctAbove: number };
  /** Schedule M other retirement (33a + 33b) per person, senior / disability / surviving spouse modification. */
  otherRetirementMax: number;
  seniorMax: number;
  /** Family Tax Credit Tables: first 100% limit for a family of 1, increase per member, row step (Table 1; Table 2 MFS). */
  familyCredit: { table1: { base: number; perMember: number; step: number }; table2: { base: number; perMember: number; step: number } };
  /** Schedule HEPTC-1: federal AGI limit for one person and per additional person, 4%, $1,000. */
  heptc: { base: number; perPerson: number; rate: number; max: number };
  /** Recap line 18: share of the federal Form 2441 credit. */
  childCareShare: number;
  /** Schedule UT line 2. */
  useTaxRate: number;
  /** Schedule M line numbers this year. */
  m: Partial<Record<MLine, string>>;
  provisional: string[];
}

const sched = (rates: number[], step: number[]): BracketDef[] => [
  { rate: rates[0], min: 0, max: step[0] },
  { rate: rates[1], min: step[0], max: step[1] },
  { rate: rates[2], min: step[1], max: step[2] },
  { rate: rates[3], min: step[2], max: step[3] },
  { rate: rates[4], min: step[3], max: Infinity },
];
const I = [10000, 25000, 40000, 60000];
const II = [5000, 12500, 20000, 30000];
const RATES_2024 = [0.0236, 0.0315, 0.0354, 0.0472, 0.0512]; // 2024 Tax Rate Schedules, page 35
const RATES_2025 = [0.0222, 0.0296, 0.0333, 0.0444, 0.0482]; // 2025 Tax Rate Schedules, page 35
const RATES_2026 = [0.0211, 0.0281, 0.0316, 0.0422, 0.0458]; // 2026 Income Tax Rate Cut page (SB 392)

/** Tax table rows as printed in 2024 and 2025 (pages 36-42): $25 rows to $100, $100 to $25,000, $60 to $40,000, $50 to $100,000. */
const TABLE_ROWS = [
  { from: 25, to: 100, width: 25 }, { from: 100, to: 25000, width: 100 },
  { from: 25000, to: 40000, width: 60 }, { from: 40000, to: 100000, width: 50 },
];

const M_2024: WvYearRules['m'] = {
  usObligations: '29', fedLawEnforcement: '30', wvPolice: '31', military: '32', otherRetirement: '33', socialSecurity: '34',
  sCorpBank: '35', activeDuty: '36', militarySeparation: '37', refunds: '38', plan529: '39', railroad: '40', longTermCare: '41',
  irc1341: '42', autism: '43', able: '44', jumpstart: '45', pbgc: '46', qoz: '47', gambling: '48', senior: '49',
  survivingSpouse: '50', columnTotal: '51', totalSubtractions: '52', add_fedObligations: '53', add_otherStateBonds: '54',
  add_bondInterest: '55', add_lumpSum: '56', add_other: '57', add_529: '58', add_able: '59', add_jumpstart: '60', totalAdditions: '61',
};
const M_2025: WvYearRules['m'] = {
  usObligations: '29', fedLawEnforcement: '30', wvPolice: '31', military: '32', otherRetirement: '33', socialSecurity: '34',
  sCorpBank: '35', activeDuty: '36', militarySeparation: '37', refunds: '38', plan529: '39', railroad: '40', longTermCare: '41',
  irc1341: '42', able: '43', jumpstart: '44', pbgc: '45', gambling: '46', senior: '47', survivingSpouse: '48',
  columnTotal: '49', totalSubtractions: '50', add_fedObligations: '51', add_otherStateBonds: '52', add_bondInterest: '53',
  add_lumpSum: '54', add_other: '55', add_529: '56', add_able: '57', add_jumpstart: '58', totalAdditions: '59',
};

const COMMON = {
  tableLimit: 100000, // Line 8: "taxable income is less than $100,000 ... Tax Table"
  tableRows: TABLE_ROWS,
  exemption: 2000, // Line 6: "x $2,000"
  zeroExemption: 500, // "If box e is zero, enter $500 on line 6"
  lowIncome: { other: 10000, mfs: 5000 }, // Low-income earned income exclusion worksheet, lines A and C
  otherRetirementMax: 2000, // Schedule M line 33: "If that sum is greater than $2,000, enter $2,000"
  seniorMax: 8000, // Schedule M senior citizen or disability deduction, "(NOT TO EXCEED $8000)"
  childCareShare: 0.5, // Important Information: "50% of the credit taken on Form 2441"
  useTaxRate: 0.06, // Schedule UT line 2
};

export const WV_RULES: Partial<Record<TaxYear, WvYearRules>> = {
  2024: {
    sources: [`${WVD}/PIT/2024/it140.PersonalIncomeTaxFormsAndInstructions.2024.pdf`, `${WVD}/PIT/2024/it140.TaxRateSchedules.2024.pdf`],
    scheduleI: sched(RATES_2024, I), scheduleII: sched(RATES_2024, II),
    ...COMMON,
    socialSecurity: { limitJoint: 100000, limitOther: 50000, pctAbove: 0.35 }, // Schedule M line 34: "Multiply 34(c) by 0.35"
    // 2024 Family Tax Credit Tables (page 12): 100% to $15,060 for one, +$5,380 a member, 10% less every $300; MFS half.
    familyCredit: { table1: { base: 15060, perMember: 5380, step: 300 }, table2: { base: 7530, perMember: 2690, step: 150 } },
    heptc: { base: 45180, perPerson: 16140, rate: 0.04, max: 1000 }, // Schedule HEPTC-1 Part I and line 9
    m: M_2024,
    provisional: [],
  },
  2025: {
    sources: [`${WVD}/PIT/2025/it140.PersonalIncomeTaxFormsAndInstructions.2025.pdf`, `${WVD}/PIT/2025/it140.TaxRateSchedules.2025.pdf`],
    scheduleI: sched(RATES_2025, I), scheduleII: sched(RATES_2025, II),
    ...COMMON,
    socialSecurity: { limitJoint: 100000, limitOther: 50000, pctAbove: 0.65 }, // Schedule M line 34: "Multiply 34(c) by 0.65"
    // 2025 Family Tax Credit Tables (page 12): 100% to $15,650 for one, +$5,500 a member, 10% less every $300; MFS half.
    familyCredit: { table1: { base: 15650, perMember: 5500, step: 300 }, table2: { base: 7825, perMember: 2750, step: 150 } },
    heptc: { base: 46950, perPerson: 16500, rate: 0.04, max: 1000 },
    m: M_2025,
    provisional: [],
  },
  2026: {
    sources: ['https://tax.wv.gov/Individuals/Pages/PersonalIncomeTaxReductionBill.aspx', `${WVD}/Withholding/it100.2a.pdf`,
      'https://tax.wv.gov/Individuals/SeniorCitizens/Pages/SeniorCitizenSocialSecurityModification.aspx'],
    scheduleI: sched(RATES_2026, I), scheduleII: sched(RATES_2026, II),
    ...COMMON,
    socialSecurity: { limitJoint: 100000, limitOther: 50000, pctAbove: 1 }, // "In Tax Year 2026, it will become a 100% decreasing modification"
    familyCredit: { table1: { base: 15650, perMember: 5500, step: 300 }, table2: { base: 7825, perMember: 2750, step: 150 } },
    heptc: { base: 46950, perPerson: 16500, rate: 0.04, max: 1000 },
    m: M_2025,
    provisional: [
      'The 2026 West Virginia booklet is not published yet: the tax table is built as in 2024 and 2025 from the 2026 rates, and the Family Tax Credit Tables, the Homestead Excess Property Tax Credit income limits and the Schedule M line numbers are the 2025 ones.',
    ],
  },
};

/** IT-140 filing status and the rate schedule. */
export function wvFilingStatus(status: FilingStatus): { code: string; label: string; mfs: boolean; joint: boolean } {
  switch (status) {
    case 'married_joint': return { code: '3', label: 'Married, filing joint', mfs: false, joint: true };
    case 'married_separate': return { code: '4', label: 'Married, filing separate', mfs: true, joint: false };
    case 'head_of_household': return { code: '2', label: 'Head of household', mfs: false, joint: false };
    case 'qualifying_surviving_spouse': return { code: '5', label: 'Widow(er) with dependent child', mfs: false, joint: false };
    default: return { code: '1', label: 'Single', mfs: false, joint: false };
  }
}

/**
 * Line 8 (residents): the tax table for taxable income under $100,000 (rows as printed, tax at the row midpoint
 * rounded to whole dollars; no row below $25, so $0), otherwise Rate Schedule I; Rate Schedule II for married filing
 * separately at any income. Every printed row of the 2024 and 2025 tables matches this rule.
 */
export function wvTax(taxable: number, mfs: boolean, rules: WvYearRules): number {
  const x = Math.max(0, taxable);
  if (mfs) return dollars(bracketTax(x, rules.scheduleII));
  if (x < rules.tableLimit) {
    const seg = rules.tableRows.find(s => x >= s.from && x < s.to);
    if (!seg) return 0;
    const lo = seg.from + Math.floor((x - seg.from) / seg.width) * seg.width;
    return dollars(bracketTax(lo + seg.width / 2, rules.scheduleI));
  }
  return dollars(bracketTax(x, rules.scheduleI));
}

/**
 * Family Tax Credit percentage (Family Tax Credit Tables): 100% when modified federal AGI is not over the family-size
 * limit, then 10 points less for each row ("greater than ... equal to or less than"), 0% after ten rows. Table 2 is for
 * married filing separately. Family size above 8 uses 8.
 */
export function wvFamilyCreditPct(modifiedAgi: number, familySize: number, mfs: boolean, rules: WvYearRules): number {
  if (familySize <= 0) return 0;
  const t = mfs ? rules.familyCredit.table2 : rules.familyCredit.table1;
  const limit = t.base + t.perMember * (Math.min(8, familySize) - 1);
  if (modifiedAgi <= limit) return 100;
  const rows = Math.ceil((modifiedAgi - limit) / t.step - 1e-9);
  return Math.max(0, 100 - 10 * rows);
}

/** Schedule M line 33 and the other per-1099-R retirement lines: kinds a 1099-R can be marked with. */
type RetireKind = 'other' | 'military' | 'wvPolice' | 'fedLawEnforcement' | 'wvPers' | 'federal' | 'railroad';

function computeWv(ctx: StateContext, rules: WvYearRules): StateComputation {
  const fed = ctx.federal;
  const year = ctx.year;
  const st = wvFilingStatus(ctx.input.filingStatus);
  const notes: string[] = [];
  const lines: Record<string, number> = {};
  const M: Record<string, number> = {};
  const m = rules.m;
  const sources = ctx.input.otherIncome?.sources || [];
  const facts = panelRows(ctx, 'wv-facts')[0] || {};
  const person = (who: PersonRole) => (who === 'spouse' ? ctx.input.spouse : ctx.input.taxpayer) || {};
  const people: PersonRole[] = st.joint ? ['taxpayer', 'spouse'] : ['taxpayer'];
  const ownerOf = (x: { owner?: unknown }): PersonRole => (st.joint && x.owner === 'spouse' ? 'spouse' : 'taxpayer');
  const claimable = (who: PersonRole) => !!(person(who).canBeClaimedAsDependent || person(who).claimedAsDependent);
  const is65 = (who: PersonRole) => { const dob = person(who).dateOfBirth; return !!dob && dob <= `${year - 64}-01-01`; };
  const personFacts = (who: PersonRole) => panelRows(ctx, 'wv-person-facts').find(r => (r.owner === 'spouse' ? 'spouse' : 'taxpayer') === who) || {};
  const typed = panelRows(ctx, 'wv-modifications');
  const typedSum = (key: string, who?: PersonRole) => dollars(typed.filter(r => String(r.line) === key && (!who || ownerOf(r) === who)).reduce((s, r) => s + pos(r.amount), 0));

  // ---- Exemptions (a)-(e).
  lines['Ea'] = claimable('taxpayer') ? 0 : 1;
  lines['Eb'] = st.joint && !claimable('spouse') ? 1 : 0;
  const depCalc = fed.dependentsCalc;
  const deps = depCalc.fromList ? depCalc.people.filter(p => p.dependent).length : pos(ctx.input.dependents?.childrenCount) + pos(ctx.input.dependents?.otherDependentsCount);
  lines['Ec'] = claimable('taxpayer') ? 0 : deps;
  const died = Math.floor(pos(facts.spouseDiedYear));
  lines['Ed'] = died >= year - 2 && died <= year - 1 && !facts.remarried ? 1 : 0;
  lines['Ee'] = lines['Ea'] + lines['Eb'] + lines['Ec'] + lines['Ed'];

  lines['1'] = dollars(federalAdjustedGrossIncomeOnForm(fed));

  // ---- Schedule M, modifications decreasing federal AGI (column A you, column B spouse).
  const col = (who: PersonRole) => (who === 'spouse' ? 'B' : 'A');
  const setM = (key: MLine, who: PersonRole, v: number) => { const n = m[key]; if (n) M[`${n}${col(who)}`] = (M[`${n}${col(who)}`] || 0) + v; };
  const getM = (key: MLine, who: PersonRole) => { const n = m[key]; return n ? M[`${n}${col(who)}`] || 0 : 0; };
  const interestFacts = panelRows(ctx, 'wv-interest-facts');
  // Line 29: U.S. obligation interest (1099-INT box 3 less its premium) and other U.S. or West Virginia obligation income.
  people.forEach(w => {
    setM('usObligations', w, dollars(sources.reduce((s, src) => s + (src.type === '1099-INT' && ownerOf(src) === w ? pos(src.treasuryInterest) - pos(src.treasuryBondPremium) : 0), 0)
      + interestFacts.filter(r => ownerOf(r) === w).reduce((s, r) => s + pos(r.usObligationOther), 0)));
  });
  // Lines 30-33 and 40: each 1099-R by payer type and person.
  const retire = panelRows(ctx, 'wv-retirement');
  const byKind: Record<RetireKind, Record<PersonRole, number>> = {
    other: { taxpayer: 0, spouse: 0 }, military: { taxpayer: 0, spouse: 0 }, wvPolice: { taxpayer: 0, spouse: 0 },
    fedLawEnforcement: { taxpayer: 0, spouse: 0 }, wvPers: { taxpayer: 0, spouse: 0 }, federal: { taxpayer: 0, spouse: 0 },
    railroad: { taxpayer: 0, spouse: 0 },
  };
  (fed.retirementDistributions || []).forEach(d => {
    if (d.line === 'none') return;
    const kind = String((retire.find(r => String(r.sourceId) === String(d.id)) || {}).kind || 'other') as RetireKind;
    if (byKind[kind]) byKind[kind][ownerOf(d)] += pos(d.taxable);
  });
  // Line 34: taxable Social Security, split between the columns by each person's share of the benefits.
  const ssGross = (w: PersonRole) => sources.reduce((s, src) => s + (src.type === 'SSA-1099' && ownerOf(src) === w ? pos(src.amount) : 0), 0);
  const ssTotal = ssGross('taxpayer') + ssGross('spouse');
  const ssTaxable = pos(fed.socialSecurity?.taxable);
  const ssLimit = st.joint ? rules.socialSecurity.limitJoint : rules.socialSecurity.limitOther;
  const ssPct = lines['1'] <= ssLimit ? 1 : rules.socialSecurity.pctAbove;
  lines['SS-pct'] = Math.round(ssPct * 100);
  people.forEach(w => {
    setM('fedLawEnforcement', w, dollars(byKind.fedLawEnforcement[w]));
    setM('wvPolice', w, dollars(byKind.wvPolice[w]));
    setM('military', w, dollars(byKind.military[w]));
    setM('otherRetirement', w, Math.min(rules.otherRetirementMax, dollars(byKind.wvPers[w] + byKind.federal[w])));
    const share = ssTotal > 0 ? ssGross(w) / ssTotal : (w === 'taxpayer' ? 1 : 0);
    M[`34c${col(w)}`] = dollars(ssTaxable * share);
    setM('socialSecurity', w, dollars(ssTaxable * share * ssPct));
    setM('railroad', w, dollars(byKind.railroad[w]));
  });
  // Line 38: state and local income tax refunds included in federal AGI (Schedule 1 line 1), the taxpayer's column.
  setM('refunds', 'taxpayer', dollars(pos(fed.recoveries?.scheduleLine1)));
  // Line 39: contributions to West Virginia's prepaid tuition / SMART529 plans.
  people.forEach(w => setM('plan529', w, dollars(pos(personFacts(w).plan529Contributions))));
  // Typed lines (35-37, 41-46 in 2025; also autism and QOZ in 2024).
  const TYPED_SUB: MLine[] = ['sCorpBank', 'activeDuty', 'militarySeparation', 'longTermCare', 'irc1341', 'autism', 'able', 'jumpstart', 'pbgc', 'qoz', 'gambling'];
  people.forEach(w => TYPED_SUB.forEach(k => { if (m[k]) setM(k, w, typedSum(k, w)); }));
  // Senior citizen or disability deduction: (c) income not on lines 35-46, at most $8,000, less (d) lines 29-34.
  const seniorPanelIncome = (w: PersonRole) => personFacts(w).income;
  const sourceIncome = (w: PersonRole) => sources.reduce((s, src) => {
    if (ownerOf(src) !== w) return s;
    if (src.type === '1099-INT') return s + pos(src.amount) + pos(src.treasuryInterest);
    if (['1099-DIV', '1099-G', '1099-MISC', 'W-2G', 'Other', 'Schedule K-1'].includes(src.type)) return s + num(src.amount);
    return s;
  }, 0);
  const totalIncome = num(fed.incomeLines?.['9'] ?? fed.grossIncomeCalc.result);
  const typedBySpouse = typedAmountsOfEachSpouse(ctx);
  const identifiable = (w: PersonRole) => typedBySpouse.income[w] + pos(fed.personIncome?.[w]?.wages) + num(fed.personIncome?.[w]?.selfEmploymentProfit) + sourceIncome(w)
    + (fed.retirementDistributions || []).filter(d => d.line !== 'none' && ownerOf(d) === w).reduce((s, d) => s + pos(d.taxable), 0) + (M[`34c${col(w)}`] || 0);
  const income = (w: PersonRole): number => {
    const typedIncome = seniorPanelIncome(w);
    if (typedIncome !== undefined && typedIncome !== '' && typedIncome !== null) return pos(typedIncome);
    if (!st.joint) return Math.max(0, totalIncome);
    return w === 'spouse' ? Math.max(0, identifiable('spouse')) : Math.max(0, totalIncome - Math.max(0, identifiable('spouse')));
  };
  const lines29to34 = (w: PersonRole) => (['usObligations', 'fedLawEnforcement', 'wvPolice', 'military', 'otherRetirement', 'socialSecurity'] as MLine[]).reduce((s, k) => s + getM(k, w), 0);
  const lines35on = (w: PersonRole) => (['sCorpBank', 'activeDuty', 'militarySeparation', 'refunds', 'plan529', 'railroad', 'longTermCare', 'irc1341', 'autism', 'able', 'jumpstart', 'pbgc', 'qoz', 'gambling'] as MLine[]).reduce((s, k) => s + getM(k, w), 0);
  people.forEach(w => {
    const eligible = is65(w) || !!personFacts(w).disabled;
    if (!eligible) return;
    const c = Math.min(rules.seniorMax, dollars(Math.max(0, income(w) - lines35on(w))));
    const d = lines29to34(w);
    M[`senior-c${col(w)}`] = c;
    M[`senior-d${col(w)}`] = d;
    setM('senior', w, Math.max(0, c - d));
  });
  if (st.joint && people.some(w => is65(w) || !!personFacts(w).disabled) && [undefined, null, ''].includes(seniorPanelIncome('spouse') as null)) {
    notes.push(...noteForTypedAmountsWithoutPerson({ ...typedBySpouse, adjustmentsWithoutPerson: [] }, 'counted as yours for the senior citizen or disability deduction'));
  }
  // Surviving spouse deduction: the year after the spouse's death, if the spouse was 65 or older or disabled, $8,000
  // less lines 29-34 and the senior line of the survivor's column (never below zero).
  if (died === year - 1 && !facts.remarried && facts.decedentSeniorOrDisabled) {
    setM('survivingSpouse', 'taxpayer', Math.max(0, rules.seniorMax - lines29to34('taxpayer') - getM('senior', 'taxpayer')));
  }
  const colTotal = (w: PersonRole) => lines29to34(w) + lines35on(w) + getM('senior', w) + getM('survivingSpouse', w);
  people.forEach(w => { M[`${m.columnTotal}${col(w)}`] = colTotal(w); });
  M[m.totalSubtractions!] = people.reduce((s, w) => s + colTotal(w), 0);

  // ---- Schedule M, modifications increasing federal AGI.
  const muni = sources.reduce((s, src) => s + (src.type === '1099-INT' ? pos(src.taxExemptInterest) - pos(src.taxExemptBondPremium) : 0) + (src.type === '1099-DIV' ? pos(src.exemptInterestDividends) : 0), 0);
  M[m.add_otherStateBonds!] = dollars(Math.max(0, muni - interestFacts.reduce((s, r) => s + pos(r.wvBondInterest), 0)) + interestFacts.reduce((s, r) => s + pos(r.otherStateInterestNotOn1099), 0));
  (['add_fedObligations', 'add_bondInterest', 'add_lumpSum', 'add_other', 'add_529', 'add_able', 'add_jumpstart'] as MLine[]).forEach(k => { M[m[k]!] = typedSum(k); });
  // "Any qualifying 402(e) lump sum distributions not included in your federal adjusted gross income that was separately
  // reported and taxed on federal Form 4972."
  lines['lumpSumFigured'] = M[m.add_lumpSum!] ? 0 : dollars(lumpSumTotal(ctx, lumpSumTaxedAmount, 'whole'));
  M[m.add_lumpSum!] = M[m.add_lumpSum!] || lines['lumpSumFigured'];
  M[m.totalAdditions!] = (['add_fedObligations', 'add_otherStateBonds', 'add_bondInterest', 'add_lumpSum', 'add_other', 'add_529', 'add_able', 'add_jumpstart'] as MLine[]).reduce((s, k) => s + (M[m[k]!] || 0), 0);

  lines['2'] = M[m.totalAdditions!];
  lines['3'] = M[m.totalSubtractions!];
  lines['4'] = lines['1'] + lines['2'] - lines['3'];

  // ---- Line 5: low-income earned income exclusion worksheet.
  const LI: Record<string, number> = {};
  LI['A'] = lines['1'];
  const cap = st.mfs ? rules.lowIncome.mfs : rules.lowIncome.other;
  if (LI['A'] <= cap) {
    LI['B'] = dollars(pos(fed.personIncome?.taxpayer?.earnedIncome) + pos(fed.personIncome?.spouse?.earnedIncome));
    LI['C'] = cap;
    LI['D'] = Math.max(0, Math.min(LI['A'], LI['B'], LI['C']));
  }
  lines['5'] = LI['D'] || 0;
  lines['6'] = lines['Ee'] > 0 ? lines['Ee'] * rules.exemption : rules.zeroExemption;
  lines['7'] = Math.max(0, lines['4'] - lines['5'] - lines['6']);
  lines['8'] = wvTax(lines['7'], st.mfs, rules);

  // ---- Tax Credit Recap.
  const FTC: Record<string, number> = {};
  const amt = pos(fed.otherTaxesCalc?.amt) > 0;
  FTC['1'] = lines['1'];
  FTC['2'] = lines['2'];
  const fedExempt = num(fed.incomeLines?.['2a'] ?? sources.reduce((s, src) => s + (src.type === '1099-INT' ? pos(src.taxExemptInterest) : 0) + (src.type === '1099-DIV' ? pos(src.exemptInterestDividends) : 0), 0));
  FTC['3'] = dollars(Math.max(0, fedExempt - M[m.add_otherStateBonds!]));
  FTC['4'] = FTC['1'] + FTC['2'] + FTC['3'];
  FTC['5'] = lines['Ea'] + lines['Eb'] + lines['Ec'];
  FTC['6'] = amt || lines['Ee'] === 0 ? 0 : wvFamilyCreditPct(FTC['4'], FTC['5'], st.mfs, rules);
  FTC['7'] = lines['8'];
  FTC['8'] = dollars(FTC['7'] * FTC['6'] / 100);
  if (amt && FTC['5'] > 0) notes.push('No Family Tax Credit: filers who pay the federal alternative minimum tax are not eligible.');
  const R: Record<string, number> = {};
  R['2'] = FTC['8'];
  // Recap line 18: 50% of the credit on federal Form 2441.
  const fed2441 = pos((fed.creditsCalc.form2441 || {})['11'] ?? fed.creditsCalc.childCareCredit);
  R['18'] = dollars(fed2441 * rules.childCareShare);
  const recapTyped = panelRows(ctx, 'wv-recap');
  const recapOther = dollars(recapTyped.reduce((s, r) => s + pos(r.amount), 0));
  R['other'] = recapOther;
  // Recap line 1 (Schedule E, WP-M2): line 9 limits it to the tax left after recap lines 2-26, so it is applied last.
  // Only a full-year resident's return figures it here; computeWvScheduleA figures the part-year one.
  let left = lines['8'];
  const takeCredit = (v: number) => { const x = Math.min(left, v); left -= x; return x; };
  const allowed2 = takeCredit(R['2']);
  const allowed18 = takeCredit(R['18']);
  const allowedOther = takeCredit(recapOther);
  const osc = ctx.residency === 'resident'
    ? wvScheduleE(ctx, rules, { tax: lines['8'], wvIncome: lines['4'], taxable: lines['7'], otherCredits: allowed2 + allowed18 + allowedOther, mfs: st.mfs, partYear: false })
    : { total: 0, credited: [], lines: {}, notes: [] } as OtherStateCreditResult;
  osc.notes.forEach(n => notes.push(n));
  R['1'] = takeCredit(dollars(osc.total));
  R['27'] = allowed2 + allowed18 + allowedOther + R['1'];
  lines['9'] = R['27'];
  lines['10'] = Math.max(0, lines['8'] - lines['9']);
  lines['11'] = 0; // amended returns only
  lines['12'] = 0; // IT-210 underpayment penalty: not figured

  // ---- Line 13: Schedule UT.
  const ut = panelRows(ctx, 'wv-use-tax');
  const UT: Record<string, number> = {};
  UT['1'] = dollars(ut.reduce((s, r) => s + pos(r.statePurchases), 0));
  UT['3'] = dollars(UT['1'] * rules.useTaxRate);
  UT['8'] = dollars(ut.reduce((s, r) => s + pos(r.municipalPurchases) * pos(r.municipalRate), 0));
  UT['11'] = UT['3'] + UT['8'];
  lines['13'] = UT['11'];
  lines['14'] = lines['10'] + lines['11'] + lines['12'] + lines['13'];

  // ---- Payments and refundable credits, lines 15-23.
  const wh = stateWithholding(ctx);
  lines['15'] = dollars(wh.amount);
  const other = paymentsFromPanel(ctx, { estimated: '16', priorYearOverpayment: '16', extension: '16' });
  lines['16'] = dollars(other.reduce((s, p) => s + p.amount, 0));
  const refundable = panelRows(ctx, 'wv-refundable')[0] || {};
  lines['17'] = dollars(pos(refundable.nonFamilyAdoption));
  lines['18'] = dollars(pos(refundable.seniorCitizenCredit));
  // Line 19: Schedule HEPTC-1.
  const H: Record<string, number> = {};
  const heptc = panelRows(ctx, 'wv-heptc')[0];
  if (heptc && pos(heptc.propertyTax) > 0) {
    const household = Math.max(1, Math.floor(pos(heptc.householdSize)) || (lines['Ea'] + lines['Eb'] + lines['Ec'] || 1));
    H['limit'] = rules.heptc.base + rules.heptc.perPerson * (household - 1);
    if (lines['1'] <= H['limit'] && !heptc.disabledVeteranCredit) {
      H['1'] = dollars(pos(heptc.propertyTax));
      H['2'] = lines['18'];
      H['3'] = Math.max(0, H['1'] - H['2']);
      H['4'] = lines['1'];
      H['4a'] = lines['2'];
      H['4b'] = dollars(fedExempt);
      H['4c'] = dollars(pos(heptc.workersComp));
      H['4d'] = dollars(Math.max(0, ssTotal - ssTaxable));
      H['4e'] = dollars(pos(heptc.otherHouseholdIncome));
      H['5'] = H['4a'] + H['4b'] + H['4c'] + H['4d'] + H['4e'];
      H['6'] = H['4'] + H['5'];
      H['7'] = dollars(H['6'] * rules.heptc.rate);
      H['9'] = H['3'] > H['7'] ? Math.min(rules.heptc.max, H['3'] - H['7']) : 0;
    } else if (!heptc.disabledVeteranCredit) {
      notes.push(`Homestead Excess Property Tax Credit: federal AGI $${lines['1']} is over the $${H['limit']} limit for a household of ${household}.`);
    }
  }
  lines['19'] = H['9'] || 0;
  lines['20'] = dollars(pos(refundable.buildWv));
  lines['21A'] = dollars(pos(refundable.motorVehicle));
  lines['21B'] = dollars(pos(refundable.disabledVeteran));
  lines['21C'] = dollars(pos(refundable.smallBusiness));
  lines['21'] = lines['21A'] + lines['21B'] + lines['21C'];
  lines['22'] = 0; // amended returns only
  lines['23'] = ['15', '16', '17', '18', '19', '20', '21', '22'].reduce((s, l) => s + lines[l], 0);
  lines['24'] = Math.max(0, lines['14'] - lines['23']);
  lines['25'] = Math.max(0, lines['23'] - lines['14']);
  const pay = panelRows(ctx, 'wv-payments')[0] || {};
  let over = lines['25'];
  const take = (v: unknown) => { const x = Math.min(over, dollars(pos(v))); over -= x; return x; };
  lines['26'] = take(pay.donations);
  lines['27'] = take(pay.applyToNextYear);
  lines['28'] = lines['25'] - lines['26'] - lines['27'];
  if (lines['26'] + lines['27'] > 0) notes.push(`Of your $${lines['25']} overpayment, $${lines['26'] + lines['27']} is donated or credited to next year's estimated tax (lines 26-27); $${lines['28']} is refunded.`);

  // ---- Filing requirement (Who Must File).
  if (lines['4'] <= lines['6'] && lines['23'] === 0) notes.push(`West Virginia AGI is not over your exemption allowance ($${lines['6']}): a return is not required unless you are due a refund or claim a property tax credit.`);
  rules.provisional.forEach(n => notes.push(n));

  const nonref = (id: string, line: string, label: string, amount: number): StateCredit => ({ id, line, label, amount, refundable: false });
  const refund = (id: string, line: string, label: string, amount: number): StateCredit => ({ id, line, label, amount, refundable: true });
  const credits: StateCredit[] = [
    nonref('family_tax_credit', 'R-2', `Family Tax Credit (${FTC['6']}% of the tax)`, allowed2),
    nonref('child_care', 'R-18', 'Child and dependent care credit (50% of the federal credit)', allowed18),
    nonref('recap_other', 'R', 'Other Tax Credit Recap credits', allowedOther),
    nonref('other_states', 'R-1', 'Credit for income tax paid to another state (Schedule E)', R['1']),
    refund('non_family_adoption', '17', 'Non-family adoption tax credit (Schedule NFA-1)', lines['17']),
    refund('senior_citizen', '18', 'Senior citizen tax credit (Form SCTC-A)', lines['18']),
    refund('heptc', '19', 'Homestead excess property tax credit (Schedule HEPTC-1)', lines['19']),
    refund('build_wv', '20', 'Build WV property value adjustment refundable credit', lines['20']),
    refund('property_tax_adjustment', '21', 'WV property tax adjustment credits (motor vehicle, disabled veteran, small business)', lines['21']),
  ].filter(c => c.amount > 0);
  const payments: StatePayment[] = [];
  if (lines['15'] > 0) payments.push({ id: 'withholding', line: '15', label: 'West Virginia income tax withheld', amount: lines['15'], sourceIds: wh.sourceIds });
  other.forEach(p => payments.push({ ...p, amount: dollars(p.amount), line: '16' }));
  const otherTaxes: StateLine[] = lines['13'] ? [{ line: '13', label: 'West Virginia use tax (Schedule UT)', amount: lines['13'] }] : [];

  const step = (line: string, label: string): StateLine => ({ line, label, amount: lines[line] || 0 });
  const steps: StateLine[] = [
    step('1', 'Federal adjusted gross income'), step('2', 'Additions (Schedule M)'), step('3', 'Subtractions (Schedule M)'),
    step('4', 'West Virginia adjusted gross income'), step('5', 'Low-income earned income exclusion'),
    step('6', `Exemptions (${lines['Ee']} x $${rules.exemption}${lines['Ee'] === 0 ? '; none claimed: $500' : ''})`),
    step('7', 'West Virginia taxable income'), step('8', `Income tax (${st.mfs ? 'Rate Schedule II' : lines['7'] < rules.tableLimit ? 'tax table' : 'Rate Schedule I'})`),
    step('9', 'Credits (Tax Credit Recap)'), step('10', 'Total income tax due'), step('13', 'Use tax'), step('14', 'Total amount due'),
    step('15', 'West Virginia income tax withheld'), step('16', 'Estimated and extension payments'), step('19', 'Homestead excess property tax credit'),
    step('23', 'Payments and refundable credits'), step('24', 'Balance due'), step('28', 'Refund'),
  ];

  return {
    filingStatus: st.code,
    filingStatusLabel: st.label,
    startingPoint: { label: 'Form IT-140 line 1: federal adjusted gross income', amount: lines['1'] },
    stateIncome: lines['4'],
    deductions: lines['5'],
    exemptions: lines['6'],
    taxableIncome: lines['7'],
    taxBeforeCredits: lines['8'],
    credits,
    otherTaxes,
    payments,
    lines: Object.assign(lines,
      Object.fromEntries(Object.entries(M).map(([k, v]) => [`M-${k}`, v])),
      Object.fromEntries(Object.entries(LI).map(([k, v]) => [`LI-${k}`, v])),
      Object.fromEntries(Object.entries(FTC).map(([k, v]) => [`FTC-${k}`, v])),
      Object.fromEntries(Object.entries(R).map(([k, v]) => [`R-${k}`, v])),
      Object.fromEntries(Object.entries(H).map(([k, v]) => [`H-${k}`, v])),
      Object.fromEntries(Object.entries(UT).map(([k, v]) => [`UT-${k}`, v])),
      osc.lines),
    steps,
    notes,
    creditedStates: osc.credited,
    // WP-M2: what another state's credit reads: West Virginia AGI and the tax after the Recap credits other than Schedule E.
    creditBase: { income: Math.max(0, lines['4']), tax: Math.max(0, lines['8'] - (R['27'] - R['1'])) },
  };
}

/** States whose wages (and unemployment) Schedule E leaves out: the reciprocal agreements (Schedule E instructions). */
export const WV_RECIPROCAL = ['KY', 'MD', 'OH', 'PA', 'VA'];

/**
 * WP-M2: Schedule E, Credit for Income Tax Paid to Another State (2024 and 2025 booklets, form p. 14, instructions
 * p. 33). One per state, lines `E-<ST>-1` to `E-<ST>-10`: line 1 the other state's tax on income also taxed by West
 * Virginia (its tax after its own credits, in the share of line 3 in its income); line 2 IT-140 line 8; line 3 the net
 * income from that state in West Virginia income (the income split's income of the resident period sourced there,
 * without wages and unemployment earned in KY, MD, OH, PA or VA, at most the income its return taxes); line 4 West
 * Virginia AGI (IT-140 line 4; part-year: Schedule A line 26); line 5 = line 2 x line 3 / line 4; line 6 IT-140 line 7
 * less line 3 (part-year: line 4 less line 3); line 7 the rate schedule on line 6; line 8 = line 2 - line 7; line 9 =
 * line 2 less Recap lines 2-26; line 10 the smallest of lines 1, 2, 5, 8 and 9. Nonresidents get none.
 */
export function wvScheduleE(ctx: StateContext, rules: WvYearRules, o: { tax: number; wvIncome: number; taxable: number; otherCredits: number; mfs: boolean; partYear: boolean }): OtherStateCreditResult {
  const out: OtherStateCreditResult = { total: 0, credited: [], lines: {}, notes: [] };
  if (ctx.residency === 'nonresident') return out;
  let recip = false;
  for (const r of creditableReturns(ctx)) {
    const base = otherStateBase(r);
    const by = sourcedWhileResident(ctx, r);
    let inc = num(by['11']);
    if (ctx.allocation && WV_RECIPROCAL.includes(r.state)) {
      const out1 = num(by['1z']) + num(by['s1-7']);
      if (out1 > 0) { inc -= out1; recip = true; }
    }
    const E: Record<string, number> = {};
    E['3'] = dollars(Math.max(0, Math.min(inc, base.income)));
    if (E['3'] <= 0) continue;
    E['1'] = dollars(base.income > E['3'] ? base.tax * E['3'] / base.income : base.tax);
    E['2'] = dollars(o.tax);
    E['4'] = dollars(Math.max(0, o.wvIncome));
    E['5'] = E['4'] > 0 ? dollars(E['2'] * Math.min(1, E['3'] / E['4'])) : 0;
    E['6'] = Math.max(0, (o.partYear ? E['4'] : dollars(o.taxable)) - E['3']);
    E['7'] = dollars(bracketTax(E['6'], o.mfs ? rules.scheduleII : rules.scheduleI));
    E['8'] = Math.max(0, E['2'] - E['7']);
    E['9'] = Math.max(0, E['2'] - dollars(o.otherCredits));
    E['10'] = Math.min(E['1'], E['2'], E['5'], E['8'], E['9']);
    Object.entries(E).forEach(([k, v]) => { out.lines[`E-${r.state}-${k}`] = v; });
    out.total += E['10'];
    out.credited.push({ fromState: r.state, sourceTaxPaid: E['1'], homeAttributableTax: Math.min(E['5'], E['8']), creditAllowed: E['10'] });
    out.notes.push(`Schedule E for ${r.state}: ${r.state} tax ${E['1']}; West Virginia tax ${E['2']} x income from ${r.state} ${E['3']} / West Virginia income ${E['4']} = ${E['5']}; West Virginia tax less the tax without that income ${E['8']}; credit ${E['10']}.`);
  }
  if (out.credited.length) out.notes.push('Schedule E takes the other state\'s tax and income from its return as figured here (its tax after its own credits, its income as its return defines it).');
  if (recip) out.notes.push('Schedule E leaves out wages and unemployment compensation earned in Kentucky, Maryland, Ohio, Pennsylvania or Virginia: the reciprocal agreements exempt them there (a Pennsylvania or Virginia resident for more than 183 days is not asked).');
  return out;
}

/**
 * Schedule A lines 1-13 and the federal lines each takes, with the lines whose column C (West Virginia source income of the
 * nonresident period) is always empty (2024 and 2025 Schedule A instructions: Social Security, refunds and alimony "Do
 * NOT enter any amount received while you were a nonresident"). Line 8 business income includes rents, royalties,
 * partnerships, estates, trusts and S corporations.
 */
const WV_SCHED_A_ROWS: [string, string[], boolean][] = [
  ['1', ['1z'], true], ['2', ['2b'], true], ['3', ['3b'], true], ['4', ['4b', '5b'], true], ['5', ['6b'], false], ['6', ['s1-1'], false],
  ['7', ['s1-2a'], false], ['8', ['s1-3', 's1-5'], true], ['9', ['7'], true], ['10', ['s1-4'], true], ['11', ['s1-6'], true],
  ['12', ['s1-7'], true], ['13', ['s1-8a', 's1-8b', 's1-8p', 's1-8z'], true],
];

/**
 * Part-year resident (WP-M1): Form IT-140 with Schedule A, an income ratio. Lines 1-7 as for a resident; Schedule A Part I:
 * line 1 tentative tax from the rate schedule (not the tax table) on IT-140 line 7, line 2 total West Virginia income
 * (Schedule A line 26: column B, received while a resident, plus column C, West Virginia source income of the nonresident
 * period, plus income taxed by West Virginia but exempt federally), line 3 federal AGI, line 4 = line 1 x (line 2 / line 3
 * rounded to four decimal places) = IT-140 line 8. The Tax Credit Recap then works on that tax (the Family Tax Credit is a
 * percentage of line 8). Sources: 2024 and 2025 IT-140 booklets (pp. 7-8 Schedule A, pp. 18 and 30-32 instructions).
 *
 * Nonresident (WP-M2): the same calculation ("Nonresidents and part-year residents must first complete lines 1 through 7
 * of Form IT-140, then complete Schedule A"): column B is empty and column C holds the West Virginia source income (the
 * income split, wages of a reciprocal-state resident already left out). Part-year residents also get Schedule E on
 * Recap line 1 (income of the resident period reported on Schedule A); nonresidents do not.
 */
function computeWvScheduleA(ctx: StateContext, rules: WvYearRules): StateComputation {
  const nonres = ctx.residency === 'nonresident';
  const py = (nonres ? ctx.nonresident : ctx.partYear)!;
  const full = computeWv(ctx, rules);
  const F = full.lines;
  const lines: Record<string, number> = { ...F };
  const st = wvFilingStatus(ctx.input.filingStatus);
  const notes = full.notes.filter(n => !/a return is not required unless/.test(n));
  const col = (k: string) => py.lines[k] || { federal: 0, resident: 0, sourced: 0, state: 0, basis: 'days' as const };
  const sum = (keys: string[], f: 'federal' | 'resident' | 'sourced') => keys.reduce((t, k) => t + col(k)[f], 0);

  // ---- Schedule A lines 1-26.
  let a14 = 0; let b14 = 0; let c14 = 0;
  WV_SCHED_A_ROWS.forEach(([line, keys, colC]) => {
    const a = dollars(sum(keys, 'federal'));
    const b = dollars(sum(keys, 'resident'));
    const c = colC ? dollars(sum(keys, 'sourced')) : 0;
    lines[`A-${line}A`] = a; lines[`A-${line}B`] = b; lines[`A-${line}C`] = c;
    a14 += a; b14 += b; c14 += c;
  });
  lines['A-14A'] = a14; lines['A-14B'] = b14; lines['A-14C'] = c14;
  // Lines 15-21 (adjustments) are carried as their total, line 22.
  lines['A-22A'] = dollars(col('adj').federal); lines['A-22B'] = dollars(col('adj').resident); lines['A-22C'] = dollars(col('adj').sourced);
  (['A', 'B', 'C'] as const).forEach(c => { lines[`A-23${c}`] = lines[`A-14${c}`] - lines[`A-22${c}`]; });
  lines['A-24'] = lines['A-23B'] + lines['A-23C'];
  // Line 25: income taxed by West Virginia but exempt from federal tax (the Schedule M additions). Interest additions
  // follow the interest received while a resident; the others go by days of residence.
  const mAdd = (k: MLine) => num(F[`M-${rules.m[k]}`]);
  const intShare = col('2b').federal ? Math.min(1, Math.max(0, col('2b').resident / col('2b').federal)) : py.dayShare;
  const intAdds = mAdd('add_fedObligations') + mAdd('add_otherStateBonds');
  const lumpSum = num(F['lumpSumFigured']);
  lines['A-25'] = dollars(intAdds * intShare + Math.max(0, num(F['2']) - intAdds - lumpSum) * py.dayShare + (lumpSum ? lumpSumTotal(ctx, lumpSumTaxedAmount, 'receivedAsResident') : 0));
  lines['A-26'] = lines['A-24'] + lines['A-25'];

  // ---- Part I.
  lines['A-I-1'] = dollars(bracketTax(F['7'], st.mfs ? rules.scheduleII : rules.scheduleI));
  lines['A-I-2'] = lines['A-26'];
  lines['A-I-3'] = F['1'];
  const ratio = lines['A-I-2'] <= 0 ? 0 : lines['A-I-3'] <= 0 ? 1 : Math.round((lines['A-I-2'] / lines['A-I-3']) * 10000 + 1e-9) / 10000;
  lines['A-I-ratio-x10000'] = Math.round(ratio * 10000);
  lines['A-I-4'] = dollars(lines['A-I-1'] * ratio);
  if (ratio > 1) notes.push('Schedule A Part I: your West Virginia income is more than your federal adjusted gross income, so the form gives more tax than a full-year resident pays on the same income. The law lets the Tax Commissioner grant relief when the result is "out of all appropriate proportion" to that income (W. Va. Code 11-21-30): ask the Tax Division before you pay.');
  lines['8'] = lines['A-I-4'];

  // ---- Tax Credit Recap on the allocated tax: Family Tax Credit (FTC-1 line 7 = IT-140 line 8), child care credit,
  // other credits, then Schedule E (line 1) for a part-year resident.
  lines['FTC-7'] = lines['8'];
  lines['FTC-8'] = dollars(lines['FTC-7'] * num(F['FTC-6']) / 100);
  lines['R-2'] = lines['FTC-8'];
  let left = lines['8'];
  const takeCredit = (v: number) => { const x = Math.min(left, v); left -= x; return x; };
  const allowed2 = takeCredit(lines['R-2']);
  const allowed18 = takeCredit(num(F['R-18']));
  const allowedOther = takeCredit(num(F['R-other']));
  const osc = nonres
    ? { total: 0, credited: [], lines: {}, notes: [] } as OtherStateCreditResult
    : wvScheduleE(ctx, rules, { tax: lines['8'], wvIncome: lines['A-26'], taxable: F['7'], otherCredits: allowed2 + allowed18 + allowedOther, mfs: st.mfs, partYear: true });
  Object.assign(lines, osc.lines);
  lines['R-1'] = takeCredit(dollars(osc.total));
  lines['R-27'] = allowed2 + allowed18 + allowedOther + lines['R-1'];
  lines['9'] = lines['R-27'];
  lines['10'] = Math.max(0, lines['8'] - lines['9']);
  lines['14'] = lines['10'] + lines['11'] + lines['12'] + lines['13'];
  lines['24'] = Math.max(0, lines['14'] - lines['23']);
  lines['25'] = Math.max(0, lines['23'] - lines['14']);
  const pay = panelRows(ctx, 'wv-payments')[0] || {};
  let over = lines['25'];
  const take = (v: unknown) => { const x = Math.min(over, dollars(pos(v))); over -= x; return x; };
  lines['26'] = take(pay.donations);
  lines['27'] = take(pay.applyToNextYear);
  lines['28'] = lines['25'] - lines['26'] - lines['27'];

  // ---- Notes.
  notes.unshift(nonres
    ? `Nonresident: the tax on all your taxable income from the rate schedule (Schedule A Part I line 1, ${lines['A-I-1'].toLocaleString('en-US')}) is multiplied by your West Virginia source income over your federal AGI (line 4, ${ratio.toFixed(4)}).`
    : `Part-year resident (West Virginia ${py.label}): the tax on your taxable income from the rate schedule (Schedule A Part I line 1, ${lines['A-I-1'].toLocaleString('en-US')}) is multiplied by your West Virginia income over your federal AGI (line 4, ${ratio.toFixed(4)}).`);
  osc.notes.forEach(n => notes.push(n));
  if (nonres && ctx.nonresident?.reciprocalWages) notes.push('Your West Virginia wages are exempt under the agreement with your home state (Schedule A Part II: residents of Kentucky, Maryland, Ohio, Pennsylvania and Virginia): they are left out of column C; other West Virginia income stays taxed. A Pennsylvania or Virginia resident who spent more than 183 days in West Virginia files as a resident (not asked).');
  if (!nonres) notes.push('West Virginia taxes income received from all sources while a resident, West Virginia source income of the nonresident period, and special accruals (IT-140 instructions). Income not assigned on the "Moved during the year?" panel is split by days of residence, which is only an approximation: assign each item to the period you received it in, and mark income earned in West Virginia while living elsewhere with the state WV. Moving out: income accrued before the move (for example an installment sale) belongs to the resident period.');
  if (lines['A-25']) notes.push('Schedule A line 25 (income exempt federally but taxed by West Virginia): your Schedule M additions are counted for the resident period, interest by the share of interest received while a resident and the others by days of residence. Check them against what you received while a resident.');
  if (lines['R-2'] || F['R-18']) notes.push('The Family Tax Credit and the child and dependent care credit are figured on the allocated tax as on a resident return; the booklet gives no separate part-year rule for them.');
  if (F['19'] || F['18']) notes.push('Senior citizen and homestead excess property tax credits are taken as on a resident return.');

  const nonref = (id: string, line: string, label: string, amount: number): StateCredit => ({ id, line, label, amount, refundable: false });
  const credits: StateCredit[] = [
    nonref('family_tax_credit', 'R-2', `Family Tax Credit (${num(F['FTC-6'])}% of the tax)`, allowed2),
    nonref('child_care', 'R-18', 'Child and dependent care credit (50% of the federal credit)', allowed18),
    nonref('recap_other', 'R', 'Other Tax Credit Recap credits', allowedOther),
    nonref('other_states', 'R-1', 'Credit for income tax paid to another state (Schedule E)', lines['R-1']),
    ...full.credits.filter(c => c.refundable),
  ].filter(c => c.amount > 0);
  const step = (line: string, label: string): StateLine => ({ line, label, amount: lines[line] || 0 });
  const steps: StateLine[] = [
    step('1', 'Federal adjusted gross income'), step('4', 'West Virginia adjusted gross income'), step('6', 'Exemptions'),
    step('7', 'West Virginia taxable income'), step('A-I-1', 'Tentative tax (rate schedule)'), step('A-I-2', 'West Virginia income (Schedule A line 26)'),
    step('A-I-ratio-x10000', 'West Virginia income / federal AGI (x 10,000)'), step('8', 'Income tax (Schedule A Part I line 4)'),
    step('9', 'Credits (Tax Credit Recap)'), step('10', 'Total income tax due'), step('13', 'Use tax'), step('14', 'Total amount due'),
    step('15', 'West Virginia income tax withheld'), step('23', 'Payments and refundable credits'), step('24', 'Balance due'), step('28', 'Refund'),
  ];
  return {
    filingStatus: full.filingStatus,
    filingStatusLabel: full.filingStatusLabel,
    startingPoint: full.startingPoint,
    stateIncome: lines['A-26'],
    deductions: full.deductions,
    exemptions: full.exemptions,
    taxableIncome: full.taxableIncome,
    taxBeforeCredits: lines['8'],
    credits,
    otherTaxes: full.otherTaxes,
    payments: full.payments,
    lines,
    steps,
    notes,
    creditedStates: osc.credited,
    // WP-M2: what another state's credit reads: West Virginia income (Schedule A line 26) and the tax after the Recap
    // credits other than Schedule E.
    creditBase: { income: Math.max(0, lines['A-26']), tax: Math.max(0, lines['8'] - (lines['R-27'] - lines['R-1'])) },
  };
}

const TYPED_LINES: [string, string][] = [
  ['sCorpBank', 'Schedule M: certain assets held by an S corporation bank'],
  ['activeDuty', 'Schedule M: certain active duty military pay'],
  ['militarySeparation', 'Schedule M: active military separation'],
  ['longTermCare', 'Schedule M: long-term care insurance premiums'],
  ['irc1341', 'Schedule M: IRC 1341 repayments'],
  ['autism', 'Schedule M (2024 only): autism modification'],
  ['able', 'Schedule M: ABLE account contributions'],
  ['jumpstart', 'Schedule M: West Virginia Jumpstart Savings Program deposits (up to $25,000)'],
  ['pbgc', 'Schedule M: PBGC modification'],
  ['qoz', 'Schedule M (2024 only): qualified opportunity zone business income'],
  ['gambling', 'Schedule M: West Virginia gambling losses (up to winnings; federal itemizers)'],
  ['add_fedObligations', 'Schedule M addition: federal obligation interest exempt from federal tax'],
  ['add_bondInterest', 'Schedule M addition: interest on money borrowed to buy exempt bonds'],
  ['add_lumpSum', 'Schedule M addition: 402(e) lump-sum distribution taxed on Form 4972'],
  ['add_other', 'Schedule M addition: other income deducted federally but taxed by West Virginia'],
  ['add_529', 'Schedule M addition: prepaid tuition / SMART529 withdrawals not used for qualified expenses'],
  ['add_able', 'Schedule M addition: ABLE withdrawals not used for qualified expenses'],
  ['add_jumpstart', 'Schedule M addition: Jumpstart withdrawals not used for qualified expenses'],
];

const PANELS: StatePanelDef[] = [
  {
    key: 'wv-retirement', section: 'adjustments', title: 'West Virginia retirement modifications (Schedule M)',
    officialTitle: 'Schedule M lines 30-33 and 40',
    shortExplanation: 'Military retirement, West Virginia police, deputy sheriff and fire pensions, federal law enforcement retirement and railroad retirement are subtracted in full; West Virginia teachers\' / PERS and federal retirement up to $2,000 a person. Mark each 1099-R; unmarked ones are taxable.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add 1099-R',
    fields: [
      { key: 'sourceId', label: '1099-R (its number in the income list)', kind: 'number' },
      { key: 'kind', label: 'Payer', kind: 'select', options: [['other', 'Other pension, 401(k), 403(b), 457 or IRA'], ['military', 'Military retirement'], ['wvPolice', 'West Virginia state or local police, deputy sheriffs\' or firemen\'s retirement'], ['fedLawEnforcement', 'Federal law enforcement or fire retirement'], ['wvPers', 'West Virginia Teachers\' or Public Employees\' Retirement System'], ['federal', 'Federal civil service retirement'], ['railroad', 'Railroad Retirement Board']] },
    ],
  },
  {
    key: 'wv-person-facts', section: 'adjustments', title: 'West Virginia facts per person',
    officialTitle: 'Schedule M lines 39 and the senior citizen or disability deduction',
    shortExplanation: 'SMART529 / prepaid tuition contributions, a physician-certified permanent and total disability (Schedule H), and, if the app\'s split is wrong, the person\'s total income for the senior citizen deduction.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add person',
    fields: [
      { key: 'owner', label: 'Who', kind: 'select', options: [['taxpayer', 'You'], ['spouse', 'Spouse']] },
      { key: 'plan529Contributions', label: 'Contributions to the WV Prepaid Tuition / SMART529 Savings Plan', kind: 'money' },
      { key: 'disabled', label: 'Certified permanently and totally disabled (Schedule H)', kind: 'check' },
      { key: 'income', label: 'Senior / disability deduction: this person\'s total income (leave empty to let the app split it)', kind: 'money' },
    ],
  },
  {
    key: 'wv-facts', section: 'adjustments', title: 'West Virginia surviving spouse',
    officialTitle: 'Exemption box (d) and Schedule M surviving spouse deduction',
    shortExplanation: 'A surviving spouse who has not remarried gets an extra exemption for the two years after the spouse\'s death, and the year after the death a deduction of up to $8,000 if the spouse was 65 or older or disabled.',
    ratingKey: 'credits-other-dependents', size: 'sm',
    fields: [
      { key: 'spouseDiedYear', label: 'Year your spouse died', kind: 'number' },
      { key: 'remarried', label: 'You remarried before the end of this year', kind: 'check' },
      { key: 'decedentSeniorOrDisabled', label: 'Your spouse was 65 or older, or certified disabled, before death', kind: 'check' },
    ],
  },
  {
    key: 'wv-interest-facts', section: 'adjustments', title: 'West Virginia interest facts',
    officialTitle: 'Schedule M lines 29 and 52',
    shortExplanation: 'West Virginia exempts U.S. government interest (1099-INT box 3 is subtracted for you) and taxes other states\' bond interest (1099-INT box 8 and 1099-DIV box 12 are added for you). Enter what your forms do not show.',
    ratingKey: 'income-1099-misc', size: 'lg', repeatable: true, addLabel: '+ Add',
    fields: [
      { key: 'owner', label: 'Whose', kind: 'select', options: [['taxpayer', 'You'], ['spouse', 'Spouse']] },
      { key: 'wvBondInterest', label: 'Part of box 8 / box 12 interest from West Virginia bonds', kind: 'money' },
      { key: 'otherStateInterestNotOn1099', label: 'Other states\' bond interest not on a 1099', kind: 'money' },
      { key: 'usObligationOther', label: 'Other U.S. or West Virginia obligation income in federal AGI (e.g. Treasury part of fund dividends)', kind: 'money' },
    ],
  },
  {
    key: 'wv-modifications', section: 'adjustments', title: 'Other West Virginia modifications',
    officialTitle: 'Schedule M',
    shortExplanation: 'Schedule M items the federal return does not hold, one row per line and person.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add line',
    fields: [
      { key: 'line', label: 'Line', kind: 'select', options: TYPED_LINES },
      { key: 'owner', label: 'Whose', kind: 'select', options: [['taxpayer', 'You'], ['spouse', 'Spouse']] },
      { key: 'amount', label: 'Amount', kind: 'money' },
    ],
  },
  {
    key: 'wv-recap', section: 'credits', title: 'Other West Virginia tax credits (Tax Credit Recap)',
    officialTitle: 'Tax Credit Recap Schedule lines 3-17, 19-26',
    shortExplanation: 'Nonrefundable credits figured on their own schedules (economic opportunity, neighborhood investment, historic rehabilitation, apprenticeship, film, volunteer firefighter, EK-1 pass-through entity credit and the rest). The Family Tax Credit and the child care credit are figured for you.',
    ratingKey: 'credits-other-dependents', size: 'lg', repeatable: true, addLabel: '+ Add credit',
    fields: [
      { key: 'name', label: 'Credit (Recap line)', kind: 'text' },
      { key: 'amount', label: 'Credit amount', kind: 'money' },
    ],
  },
  {
    key: 'wv-refundable', section: 'credits', title: 'West Virginia refundable credits',
    officialTitle: 'Form IT-140 lines 17, 18, 20 and 21',
    shortExplanation: 'Refundable credits figured on their own forms: non-family adoption (NFA-1), senior citizen tax credit (the SCTC-A mailed to you), Build WV (PVA-2) and the property tax adjustment credits.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'nonFamilyAdoption', label: 'Line 17: non-family adoption tax credit (Schedule NFA-1)', kind: 'money' },
      { key: 'seniorCitizenCredit', label: 'Line 18: senior citizen tax credit (Form SCTC-A line 2, Part III)', kind: 'money' },
      { key: 'buildWv', label: 'Line 20: Build WV property value adjustment refundable credit (Schedule PVA-2)', kind: 'money' },
      { key: 'motorVehicle', label: 'Line 21A: motor vehicle property tax adjustment credit', kind: 'money' },
      { key: 'disabledVeteran', label: 'Line 21B: disabled veteran real property tax credit', kind: 'money' },
      { key: 'smallBusiness', label: 'Line 21C: small business property tax credit', kind: 'money' },
    ],
  },
  {
    key: 'wv-heptc', section: 'credits', title: 'West Virginia Homestead Excess Property Tax Credit',
    officialTitle: 'Schedule HEPTC-1',
    shortExplanation: 'A refundable credit of up to $1,000 for low-income owners whose property tax on the home they live in is more than 4% of household income.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'propertyTax', label: 'Line 1: West Virginia property tax paid on your owner-occupied home (after discount, before interest)', kind: 'money' },
      { key: 'householdSize', label: 'Number of people living in your home (empty: you, your spouse and dependents)', kind: 'number' },
      { key: 'workersComp', label: 'Line 4c: workers\' compensation received', kind: 'money' },
      { key: 'otherHouseholdIncome', label: 'Line 4e: income of others in the household who file their own return', kind: 'money' },
      { key: 'disabledVeteranCredit', label: 'You claim the disabled veterans property tax credit (not eligible for this credit)', kind: 'check' },
    ],
  },
  {
    key: 'wv-use-tax', section: 'credits', title: 'West Virginia use tax',
    officialTitle: 'Schedule UT',
    shortExplanation: 'Use tax on items bought without West Virginia sales tax: 6% state use tax, plus municipal use tax where your city imposes one (net of tax paid to another state or city).',
    ratingKey: 'credits-other-dependents', size: 'lg', repeatable: true, addLabel: '+ Add',
    fields: [
      { key: 'statePurchases', label: 'Part I: purchases subject to the 6% state use tax', kind: 'money' },
      { key: 'city', label: 'Part II: city or town', kind: 'text' },
      { key: 'municipalPurchases', label: 'Part II: purchases subject to that city\'s use tax', kind: 'money' },
      { key: 'municipalRate', label: 'Part II: city rate as a decimal (1% = 0.01)', kind: 'number' },
    ],
  },
  {
    ...paymentsPanel('WV'),
    title: 'West Virginia estimated and other payments',
    officialTitle: 'Form IT-140 lines 16, 26 and 27',
    fields: [
      ...(paymentsPanel('WV').fields || []),
      { key: 'donations', label: 'Line 26: donations from the refund', kind: 'money' },
      { key: 'applyToNextYear', label: 'Line 27: overpayment to credit to next year\'s estimated tax', kind: 'money' },
    ],
  },
];

export const WV: StateModule<WvYearRules> = {
  code: 'WV',
  name: 'West Virginia',
  forms: { resident: 'Form IT-140', nonresident: 'Form IT-140 (Schedule A)' },
  years: WV_RULES,
  computeResident: computeWv,
  partYear: { method: 'income_ratio', form: 'Form IT-140 with Schedule A (part-year resident)', compute: computeWvScheduleA },
  // WP-M2: Schedule A Part I for a nonresident (column C West Virginia source income).
  nonresident: { method: 'income_ratio', form: 'Form IT-140 with Schedule A (nonresident)', compute: computeWvScheduleA },
  // WP-M2: Schedule E (residents and part-year residents; computeWv and computeWvScheduleA call it at Recap line 1). West
  // Virginia gives nonresidents no credit, so no reverse-credit states.
  otherStateCredit: {
    form: 'Schedule E',
    compute: (ctx, rules, home) => wvScheduleE(ctx, rules, { tax: home.tax, wvIncome: home.income, taxable: home.income, otherCredits: 0, mfs: wvFilingStatus(ctx.input.filingStatus).mfs, partYear: ctx.residency === 'part_year' }),
  },
  // Not used while `nonresident` is set. Pre-M2: West Virginia-source income less one $2,000 exemption per filer, at the year's rates (the old table used the
  // 2024 rates for every year and a $2,000 / $4,000 "standard deduction" West Virginia does not have).
  legacyNonresidentTax: (sourced, status, rules) => {
    const st = wvFilingStatus(status);
    const deduction = (st.joint ? 2 : 1) * rules.exemption;
    const taxable = Math.max(0, sourced - deduction);
    return { taxable, tax: wvTax(taxable, st.mfs, rules), deduction };
  },
  treatmentOfFederalLossAmounts: {
    // W. Va. Code 11-21-12 starts from federal adjusted gross income and names no change for the deduction.
    netOperatingLoss: { kind: 'follows_federal' },
  },
  reciprocalWith: WV_RECIPROCAL, // Schedule A Part II; wages only (Schedule E instructions: "wage and salary ... income")
  panels: PANELS,
};
