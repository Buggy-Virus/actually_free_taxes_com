/**
 * Colorado (WP-S2): resident Form DR 0104 for tax years 2024, 2025 and 2026, line by line, with the DR 0104AD
 * subtractions, the DR 0104CR credits that are figured from the federal return (child tax credit and family
 * affordability tax credit on the DR 0104CN, child care on the DR 0347, earned income tax credit) and the TABOR state
 * sales tax refund.
 *
 * Sources, read 2026-11-30 on tax.colorado.gov (documents/<file>.pdf):
 * - 2024 DR 0104 booklet (DR0104_book_2024.pdf: instructions, forms DR 0104, 0104AD, 0104CR, 0347, tax table) and the
 *   2025 Book 104 (Book104_2025.pdf) with the 2025 DR 0104, DR 0104AD, DR 0104CR and DR 0347.
 * - DR 0104CN 2024 and 2025 (child tax credit and family affordability tax credit tables).
 * - Income Tax Topics: State Income Tax Addback (Nov. 2025), Child Tax Credit and Family Affordability Tax Credit
 *   (Jan. 2026).
 * - 2026: no DR 0104 or booklet is published. The Individual Income Tax Guide (deduction addback $1,000 / $2,000 from
 *   2026, overtime addback from 2026), the January 2026 Tax Policy Updates page (HB 25-1296 overtime addback, HB 24-1134
 *   child care credit changes) and the CTC & EITC FAQ (EITC 25% for 2026, family affordability tax credit paused for
 *   2026) were read; the rest of 2026 is carried from 2025 and listed in `provisional`.
 *
 * Colorado starts from federal taxable income (line 1), adds back state income tax, the QBI deduction above $500,000 /
 * $1,000,000 AGI, part of the standard or itemized deduction above $300,000 AGI and (2026) the overtime deduction, then
 * subtracts the DR 0104AD items. The tax is a flat rate: from the Colorado Income Tax Table up to $50,000 (the rate at
 * the midpoint of each row, rounded; every printed 2024 and 2025 row was checked), the rate times income above.
 *
 * Left to other packages: part-year and nonresident DR 0104PN (WP-M1, WP-M2; the nonresident tax below is the old
 * approximation), the credit for tax paid to another state (DR 0104CR; WP-M2 uses the old generic formula until then),
 * the return itself (WP-O3). Colorado occupational privilege taxes are local (WP-L3).
 */
import type { FilingStatus, PersonRole, TaxYear } from '../types.js';
import type { StateComputation, StateContext, StateCredit, StateLine, StateModule, StatePanelDef, StatePayment, StateYearRulesBase } from './types.js';
import { dollars, legacyOtherStateCredit, num, panelRows, paymentsFromPanel, paymentsPanel, pos, stateWithholding } from './common.js';
import { ageAtEndOfYear } from '../household.js';

const CDOR = 'https://tax.colorado.gov/sites/default/files/documents';

/** One row of an AGI-banded per-child credit table: the amount while AGI is at most `upTo` (single / joint columns). */
interface Band { single: number; joint: number; amount: number }

export interface CoYearRules extends StateYearRulesBase {
  /** The flat rate (C.R.S. 39-22-104; 2024 temporarily 4.25% under 39-22-627). */
  rate: number;
  /** Line 4: deduction addback for federal AGI over $300,000, of the line 12e deduction above these amounts. */
  deductionAddback: { agiOver: number; single: number; joint: number };
  /** Line 8 (2026, provisional): the federal Schedule 1-A overtime deduction is added back. */
  overtimeAddback: boolean;
  /** DR 0104CR line 5: share of the federal EITC. */
  eitcRate: number;
  /** DR 0104CN Section B: regular child tax credit per child under 6, by AGI (none above the last band). */
  ctc: Band[];
  /** DR 0104CN Section C: family affordability tax credit per child, under 6 and 6 to 16 (null: not available). */
  fatc: { under6: Band[]; age6to16: Band[] } | null;
  /** DR 0347: AGI limit, share of the federal credit, low-income credit (share, cap per one / two or more children). */
  childCare: { agiLimit: number; federalShare: number; lowIncome: { agiLimit: number; share: number; cap1: number; cap2: number } | null };
  /** DR 0104AD line 3/5 (2025 on): AGI limits under which those 55-64 subtract all taxable social security. */
  socialSecurity5564Full: { single: number; joint: number } | null;
  /** DR 0104AD lines 10-11: CollegeInvest and ABLE contribution limit per beneficiary. */
  collegeLimit: { single: number; joint: number };
  /** TABOR state sales tax refund tiers by modified AGI (upper bound of each tier) and amount per filer type. */
  tabor: { upTo: number; single: number; joint: number }[] | null;
  /** Printed line numbers of the year's DR 0104 and DR 0104AD (the 2025 forms added lines). */
  form: Record<string, string>;
  ad: Record<string, string>;
  /** Federal basic standard deduction, for the pre-M2 nonresident approximation only. */
  legacyStandard: Record<'single' | 'mfj' | 'hoh', number>;
  provisional: string[];
}

const FORM_2024: Record<string, string> = {
  fti: '1', stateAddback: '2', qbi: '3', dedAddback: '4', meals: '5', college: '6', able: '7', other: '8', subtotal: '9',
  subtractions: '10', taxable: '11', tax: '12', amt: '13', recapture: '14', taxSubtotal: '15', nonrefundable: '16', zones: '17',
  netTax: '20', totalTax: '20', withheld: '21', carryPrior: '22', estimated: '23', extension: '24', otherPrepay: '25', gce: '26',
  vehicle: '27', refundable: '28', paySubtotal: '30', agi: '31', ssNontaxable: '32', bondInterest: '33', taborMagi: '34',
  tabor: '35', total: '36', overpaid: '37', carryNext: '38', refund: '39', due: '40', owe: '44',
};
const FORM_2025: Record<string, string> = {
  fti: '1', stateAddback: '2', qbi: '3', dedAddback: '4', meals: '5', college: '6', able: '7', other: '9', subtotal: '10',
  subtractions: '11', taxable: '12', tax: '13', amt: '14', recapture: '15', taxSubtotal: '16', nonrefundable: '17', zones: '18',
  netTax: '21', repayment: '22', totalTax: '23', withheld: '24', carryPrior: '25', estimated: '26', extension: '27', otherPrepay: '28',
  gce: '29', vehicle: '30', refundable: '31', paySubtotal: '33', agi: '34', ssNontaxable: '35', bondInterest: '36', taborMagi: '37',
  tabor: '38', total: '39', overpaid: '40', carryNext: '41', refund: '42', due: '43', owe: '47',
};
const AD_2024: Record<string, string> = {
  refund: '1', usInterest: '2', ss: '3', pension: '4', spouseSs: '5', spousePension: '6', military: '7', spouseMilitary: '8',
  college: '10', able: '11', charity: '12', railroad: '15', subtotal: '25',
};
const AD_2025: Record<string, string> = {
  refund: '1', usInterest: '2', ss: '3', pension: '4', spouseSs: '5', spousePension: '6', military: '7', spouseMilitary: '8',
  college: '10', able: '11', charity: '12', railroad: '15', subtotal: '22',
};

const CTC_2024: Band[] = [{ single: 25000, joint: 35000, amount: 1200 }, { single: 50000, joint: 60000, amount: 600 }, { single: 75000, joint: 85000, amount: 200 }];
const CTC_2025: Band[] = [{ single: 26000, joint: 36000, amount: 1200 }, { single: 51000, joint: 61000, amount: 600 }, { single: 77000, joint: 87000, amount: 200 }];
/** FATC tables: 16 bands of $5,000 from $15,000 (single) / the joint start. */
const fatcBands = (jointStart: number, amounts: number[]): Band[] => amounts.map((amount, i) => ({ single: 15000 + 5000 * i, joint: jointStart + 5000 * i, amount }));

export const CO_RULES: Partial<Record<TaxYear, CoYearRules>> = {
  2024: {
    sources: [`${CDOR}/DR0104_book_2024.pdf`, 'https://tax.colorado.gov/sites/tax/files/documents/DR0104CN_2024.pdf', `${CDOR}/ITT_State_Income_Tax_Addback_Nov_2025.pdf`],
    rate: 0.0425, // 2024 booklet line 12: "The income tax rate is currently 4.25%"; "2024 Colorado Income Tax Table with tax rate of 4.25%"
    deductionAddback: { agiOver: 300000, single: 12000, joint: 16000 },
    overtimeAddback: false,
    eitcRate: 0.50, // DR 0104CR 2024 line 5: "multiply line 4 by 50% (0.50)"
    ctc: CTC_2024,
    // DR 0104CN 2024 Section C tables ($15,000 or less single / $25,000 joint ... $80,001-85,000 / $90,001-95,000).
    fatc: { under6: fatcBands(25000, [3200, 2980, 2760, 2540, 2320, 2100, 1880, 1660, 1440, 1220, 1000, 780, 560, 340, 120]),
      age6to16: fatcBands(25000, [2400, 2235, 2070, 1905, 1740, 1575, 1410, 1245, 1080, 915, 750, 585, 420, 255, 90]) },
    childCare: { agiLimit: 60000, federalShare: 0.50, lowIncome: { agiLimit: 25000, share: 0.25, cap1: 500, cap2: 1000 } },
    socialSecurity5564Full: null,
    collegeLimit: { single: 22700, joint: 34000 }, // 2024 booklet lines 10-11: "Single Filers: $22,700, Joint Filers: $34,000"
    // 2024 DR 0104 line 35 table: $53,000 or less ... $302,001 or more.
    tabor: [{ upTo: 53000, single: 177, joint: 354 }, { upTo: 105000, single: 240, joint: 480 }, { upTo: 166000, single: 277, joint: 554 },
      { upTo: 233000, single: 323, joint: 646 }, { upTo: 302000, single: 350, joint: 700 }, { upTo: Infinity, single: 565, joint: 1130 }],
    form: FORM_2024,
    ad: AD_2024,
    legacyStandard: { single: 14600, mfj: 29200, hoh: 21900 },
    provisional: [],
  },
  2025: {
    sources: [`${CDOR}/Book104_2025.pdf`, `${CDOR}/DR0104_2025.pdf`, `${CDOR}/DR0104AD_2025.pdf`, `${CDOR}/DR0104CR_2025.pdf`, `${CDOR}/DR_0104CN_2025.pdf`, `${CDOR}/DR0347_2025.pdf`],
    rate: 0.044, // Book 104 2025 line 13: "The income tax rate is currently 4.4%"
    deductionAddback: { agiOver: 300000, single: 12000, joint: 16000 },
    overtimeAddback: false,
    eitcRate: 0.50, // Book 104 2025 CR line 5: "Multiply line 4 by 50% (0.50)"
    ctc: CTC_2025,
    fatc: { under6: fatcBands(26000, [3273, 3048, 2823, 2598, 2373, 2148, 1923, 1698, 1473, 1248, 1023, 798, 573, 348, 123]),
      age6to16: fatcBands(26000, [2455, 2286, 2117, 1949, 1780, 1611, 1442, 1274, 1105, 936, 767, 598, 430, 261, 92]) },
    childCare: { agiLimit: 60000, federalShare: 0.50, lowIncome: { agiLimit: 25000, share: 0.25, cap1: 500, cap2: 1000 } },
    // Book 104 2025 AD line 3: 55-64 subtract all of it if AGI is at most $75,000 single / $95,000 joint.
    socialSecurity5564Full: { single: 75000, joint: 95000 },
    collegeLimit: { single: 25400, joint: 38100 }, // Book 104 2025 lines 10-11
    tabor: [{ upTo: 52000, single: 19, joint: 38 }, { upTo: 105000, single: 25, joint: 50 }, { upTo: 168000, single: 29, joint: 58 },
      { upTo: 233000, single: 35, joint: 70 }, { upTo: 299000, single: 37, joint: 74 }, { upTo: Infinity, single: 59, joint: 118 }],
    form: FORM_2025,
    ad: AD_2025,
    legacyStandard: { single: 15750, mfj: 31500, hoh: 23625 },
    provisional: [],
  },
  2026: {
    sources: ['https://tax.colorado.gov/individual-income-tax-guide', 'https://tax.colorado.gov/january-2026-tax-policy-updates', 'https://tax.colorado.gov/ctc-eitc-faqs'],
    rate: 0.044, // statutory rate; the guide lists no 2026 rate and no temporary reduction
    deductionAddback: { agiOver: 300000, single: 1000, joint: 2000 }, // Individual Income Tax Guide: "2026 and later ... $1,000 / $2,000"
    overtimeAddback: true, // HB 25-1296
    eitcRate: 0.25, // CTC & EITC FAQ: reduced "from 50% to 25%" for tax year 2026
    ctc: CTC_2025,
    fatc: null, // "temporarily pause the Family Affordability Tax Credit for Tax Year 2026"
    childCare: { agiLimit: 60000, federalShare: 0.50, lowIncome: null }, // HB 24-1134 repeals the low-income credit for 2026
    socialSecurity5564Full: { single: 75000, joint: 95000 },
    collegeLimit: { single: 25400, joint: 38100 },
    tabor: null,
    form: { ...FORM_2025, overtime: '8' },
    ad: AD_2025,
    legacyStandard: { single: 16100, mfj: 32200, hoh: 24150 },
    provisional: [
      'Colorado has not published the 2026 DR 0104 or its booklet: line numbers follow the 2025 form (the overtime addback is shown on line 8), the rate is the statutory 4.4% (a temporary TABOR rate reduction, if any, is not known), and no TABOR sales tax refund is figured.',
      'Colorado 2026: the child tax credit table, the CollegeInvest/ABLE limits and the DR 0347 child care credit (modified by HB 24-1134) are carried from 2025 until the 2026 forms are published.',
    ],
  },
};

/** Single filer group (single, head of household, married filing separately, qualifying surviving spouse) or joint. */
const isJoint = (s: FilingStatus) => s === 'married_joint';

/** Colorado Income Tax Table up to $50,000 (rows $0-10, 10-30, 30-50, 50-75, 75-100, then $100), rate above. */
export function coTax(taxable: number, rate: number): number {
  const x = Math.max(0, taxable);
  if (x <= 0) return 0;
  if (x > 50000) return dollars(x * rate);
  const rows: [number, number][] = [[0, 10], [10, 30], [30, 50], [50, 75], [75, 100]];
  const row = x <= 100 ? rows.find(([, hi]) => x <= hi)! : [Math.ceil(x / 100) * 100 - 100, Math.ceil(x / 100) * 100];
  return dollars((row[0] + row[1]) / 2 * rate);
}

/** A per-child amount from an AGI-banded table ("$X or less", then "$X+1 to $Y"). */
export function coBand(agi: number, joint: boolean, bands: Band[]): number {
  const row = bands.find(b => agi <= (joint ? b.joint : b.single));
  return row ? row.amount : 0;
}

/** TABOR state sales tax refund for the modified AGI. */
export function coTabor(magi: number, joint: boolean, tiers: NonNullable<CoYearRules['tabor']>): number {
  const t = tiers.find(r => magi <= r.upTo) || tiers[tiers.length - 1];
  return joint ? t.joint : t.single;
}

const AD_TYPED: [string, string][] = [
  ['9', 'Colorado agricultural land capital gain (DR 1316)'], ['13', 'Qualified reservation income'], ['14', 'PERA/DPSRS subtraction'],
  ['16', 'Marijuana and natural medicine business deduction'], ['17', 'Reacquisition of Colorado residency during active duty'],
  ['18', 'Employer contribution to home savings account'], ['19', 'FAMLI benefits received'], ['20', 'Other subtractions'],
  ['21', 'Subtractions allowed under HB21-1002'],
];

function computeCo(ctx: StateContext, rules: CoYearRules): StateComputation {
  const fed = ctx.federal;
  const input = ctx.input;
  const year = ctx.year;
  const fs = input.filingStatus;
  const joint = isJoint(fs);
  const mfs = fs === 'married_separate';
  const F = rules.form;
  const A = rules.ad;
  const notes: string[] = [];
  const L: Record<string, number> = {};
  const AD: Record<string, number> = {};
  const CR: Record<string, number> = {};
  const sources = input.otherIncome?.sources || [];
  const inc = fed.incomeLines || {};
  const opts = panelRows(ctx, 'co-options')[0] || {};
  const agi = dollars(num(fed.agiCalc.result));
  const ageOf = (who: PersonRole) => ageAtEndOfYear((who === 'spouse' ? input.spouse : input.taxpayer)?.dateOfBirth, year);
  const people: PersonRole[] = joint ? ['taxpayer', 'spouse'] : ['taxpayer'];
  const owner = (o: unknown): PersonRole => (joint && o === 'spouse' ? 'spouse' : 'taxpayer');

  // ---- Line 1: federal taxable income, Form 1040 line 15 (line 11 less line 14, "If zero or less, enter -0-").
  const deductions = fed.deductionLines || {};
  L.fti = dollars(pos(fed.taxableIncomeCalc.result));

  // ---- Line 2: state income tax addback (Income Tax Topics: State Income Tax Addback worksheet), federal itemizers.
  const schA = fed.itemizedCalc.scheduleALines || {};
  const itemized = fed.itemizedCalc.chosenMethod === 'itemized';
  const salesTax = !!input.itemizedDeductions?.salesTaxElection;
  let w9 = 0;
  if (itemized && !salesTax) {
    const w5 = Math.max(0, pos(schA['5e']) - pos(opts.localIncomeTax) - pos(schA['5b']) - pos(schA['5c']));
    const standard = mfs && fed.itemizedCalc.standardDeductionRule === 'spouse_itemizes' ? 0 : pos(fed.itemizedCalc.standardDeductionAmount);
    const w8 = Math.max(0, pos(schA['17']) - standard);
    w9 = Math.min(w5, w8);
  }
  L.stateAddback = dollars(w9 + pos(opts.passThroughStateTax));
  // ---- Line 3: QBI deduction addback, AGI over $500,000 ($1,000,000 joint) unless a Schedule F is filed, or any QBI
  // with a SALT Parity Election entity.
  const scheduleF = sources.some(s => s.type === 'Schedule F');
  const qbi = pos(fed.qbiDeduction);
  L.qbi = dollars((agi > (joint ? 1000000 : 500000) && !scheduleF) || opts.saltParity ? qbi : 0);
  // ---- Line 4: standard or itemized deduction addback (AGI over $300,000).
  const d12e = pos(deductions['12e'] ?? fed.deductionCalc.result);
  L.dedAddback = agi > rules.deductionAddback.agiOver
    ? Math.max(0, dollars(d12e - (joint ? rules.deductionAddback.joint : rules.deductionAddback.single) - w9)) : 0;
  // ---- Line 8 (2026): overtime deduction addback.
  if (rules.overtimeAddback) L.overtime = dollars(pos(fed.additionalDeductionsCalc?.overtimeDeduction));
  L.meals = dollars(pos(opts.businessMeals));
  L.college = dollars(pos(opts.collegeInvestNonqualified));
  L.able = dollars(pos(opts.ableNonqualified));
  // ---- Line 9 (2024 line 8): other additions; bond interest from other states (Form 1040 line 2a less Colorado bonds).
  const exemptInterest = inc['2a'] !== undefined ? pos(inc['2a'])
    : sources.reduce((s, src) => s + (src.type === '1099-INT' ? pos(src.taxExemptInterest) : 0) + (src.type === '1099-DIV' ? pos(src.exemptInterestDividends) : 0), 0);
  const bondInterest = dollars(Math.max(0, exemptInterest - pos(opts.coloradoBondInterest)));
  L.other = bondInterest + dollars(pos(opts.otherAdditions));
  L.subtotal = L.fti + L.stateAddback + L.qbi + L.dedAddback + (L.overtime || 0) + L.meals + L.college + L.able + L.other;

  // ---- DR 0104AD subtractions.
  AD.refund = dollars(pos(fed.recoveries?.scheduleLine1));
  const treasury = sources.reduce((s, src) => s + (src.type === '1099-INT' ? pos(src.treasuryInterest) : 0), 0);
  AD.usInterest = dollars(treasury + pos(opts.usObligationDividends));
  // Social security (lines 3 and 5): the taxable amount (Form 1040 line 6b) split between spouses by benefits received.
  const ssTaxable = pos(fed.socialSecurity?.taxable);
  const ssGross: Record<PersonRole, number> = { taxpayer: 0, spouse: 0 };
  sources.filter(s => s.type === 'SSA-1099').forEach(s => { ssGross[owner(s.owner)] += pos(s.amount); });
  const ssTotal = ssGross.taxpayer + ssGross.spouse;
  const retire = panelRows(ctx, 'co-retirement');
  const flag = (who: PersonRole, f: string) => !!(panelRows(ctx, 'co-survivor')[0] || {})[`${who}${f}`];
  const ssSub: Record<PersonRole, number> = { taxpayer: 0, spouse: 0 };
  people.forEach(p => {
    const share = ssTotal > 0 ? ssTaxable * ssGross[p] / ssTotal : (p === 'taxpayer' ? ssTaxable : 0);
    const age = ageOf(p);
    if (age === null) return;
    if (age >= 65) ssSub[p] = share;
    else if (age >= 55) {
      const full = rules.socialSecurity5564Full && agi <= (joint ? rules.socialSecurity5564Full.joint : rules.socialSecurity5564Full.single);
      ssSub[p] = full ? share : Math.min(20000, share);
    } else if (flag(p, 'SurvivorSs')) ssSub[p] = Math.min(20000, share);
  });
  AD.ss = dollars(ssSub.taxpayer);
  AD.spouseSs = dollars(ssSub.spouse);
  // Pension and annuity (lines 4 and 6) and military retirement under 55 (lines 7 and 8), per person.
  const distributions = fed.retirementDistributions || [];
  const marked = (id: unknown) => retire.find(r => String(r.sourceId) === String(id));
  const pensionSub: Record<PersonRole, number> = { taxpayer: 0, spouse: 0 };
  const militarySub: Record<PersonRole, number> = { taxpayer: 0, spouse: 0 };
  const railroad = { amount: 0 };
  people.forEach(p => {
    const mine = distributions.filter(d => owner(d.owner) === p && (d.line === 'ira' || d.line === 'pension'));
    const age = ageOf(p);
    const kind = (d: { id: number }) => String(marked(d.id)?.kind || '');
    railroad.amount += mine.filter(d => kind(d) === 'railroad').reduce((s, d) => s + pos(d.taxable), 0);
    const military = mine.filter(d => kind(d) === 'military').reduce((s, d) => s + pos(d.taxable), 0);
    const other = mine.filter(d => kind(d) !== 'railroad' && kind(d) !== 'military').reduce((s, d) => s + pos(d.taxable), 0);
    if (age === null) return;
    if (age >= 55) {
      const cap = age >= 65 ? 24000 : 20000;
      pensionSub[p] = Math.min(Math.max(0, cap - ssSub[p]), other + military);
    } else {
      militarySub[p] = Math.min(15000, military);
      const beneficiary = mine.filter(d => kind(d) === 'beneficiary').reduce((s, d) => s + pos(d.taxable), 0);
      pensionSub[p] = Math.min(Math.max(0, 20000 - ssSub[p]), beneficiary);
    }
  });
  AD.pension = dollars(pensionSub.taxpayer);
  AD.spousePension = dollars(pensionSub.spouse);
  AD.military = dollars(militarySub.taxpayer);
  AD.spouseMilitary = dollars(militarySub.spouse);
  AD.railroad = dollars(railroad.amount);
  if (people.some(p => ageOf(p) === null) && (ssTaxable > 0 || distributions.some(d => pos(d.taxable) > 0))) {
    notes.push('A date of birth is missing: the Colorado social security, pension and military retirement subtractions depend on age and were not taken for that person.');
  }
  // CollegeInvest and ABLE contributions (lines 10-11): limit per beneficiary on both together.
  const limit = joint ? rules.collegeLimit.joint : rules.collegeLimit.single;
  let college = 0;
  let able = 0;
  panelRows(ctx, 'co-529').forEach(r => {
    const c = Math.min(limit, pos(r.collegeInvest));
    college += c;
    able += Math.min(limit - c, pos(r.able));
  });
  AD.college = dollars(college);
  AD.able = dollars(able);
  // Line 12: charitable contributions of a filer who did not itemize federally, less $500.
  const charityCouldDeduct = year >= 2026 ? pos(fed.itemizedCalc.charityWorksheet?.deduction ?? schA['14']) : pos(schA['14']);
  AD.charity = itemized ? 0 : Math.max(0, dollars(charityCouldDeduct) - 500);
  const typed = panelRows(ctx, 'co-subtractions');
  AD_TYPED.forEach(([l]) => { AD[`typed${l}`] = dollars(typed.filter(r => String(r.line) === l).reduce((s, r) => s + pos(r.amount), 0)); });
  AD.subtotal = Object.keys(AD).filter(k => k !== 'subtotal').reduce((s, k) => s + AD[k], 0);
  L.subtractions = AD.subtotal;
  L.taxable = L.subtotal - L.subtractions;

  // ---- Lines 13-16: tax, AMT, recapture.
  L.tax = coTax(L.taxable, rules.rate);
  L.amt = dollars(pos(opts.amt));
  L.recapture = dollars(pos(opts.recapture));
  L.taxSubtotal = L.tax + L.amt + L.recapture;

  // ---- Nonrefundable credits (DR 0104CR line 17 and lines 18-20), the credit for tax paid to other states included.
  const credits = panelRows(ctx, 'co-credits')[0] || {};
  const osc = legacyOtherStateCredit(ctx, L.tax, Math.max(0, L.taxable));
  const otherStates = dollars(osc.total);
  const crNonref = dollars(pos(credits.nonrefundable));
  const zones = dollars(pos(credits.zones));
  L.nonrefundable = Math.min(L.taxSubtotal, otherStates + crNonref);
  L.zones = Math.min(L.taxSubtotal - L.nonrefundable, zones);
  L.netTax = L.taxSubtotal - L.nonrefundable - L.zones;
  L.repayment = F.repayment ? dollars(pos(credits.repayment)) : 0;
  L.totalTax = L.netTax + L.repayment;

  // ---- Refundable credits (DR 0104CR Part I).
  // Line 1: Colorado child tax credit and family affordability tax credit (DR 0104CN), children for whom the federal
  // child tax credit is claimed, by age at year end. Nonresidents do not qualify; married filing separately is a single
  // filer here.
  const kids = (fed.dependentsCalc.people || []).filter(p => p.childTaxCredit && p.age !== null);
  const under6 = kids.filter(p => (p.age as number) < 6).length;
  const age6to16 = kids.filter(p => (p.age as number) >= 6 && (p.age as number) < 17).length;
  CR['CN-2'] = under6;
  CR['CN-3'] = coBand(agi, joint, rules.ctc);
  CR['CN-4'] = under6 * CR['CN-3'];
  CR['CN-7'] = rules.fatc ? under6 * coBand(agi, joint, rules.fatc.under6) : 0;
  CR['CN-10'] = rules.fatc ? age6to16 * coBand(agi, joint, rules.fatc.age6to16) : 0;
  CR['CN-11'] = CR['CN-4'] + CR['CN-7'] + CR['CN-10'];
  CR['1'] = CR['CN-11'];
  if (!fed.dependentsCalc.fromList && pos(input.dependents?.childrenCount) > 0) notes.push('The Colorado child tax credit needs each child\'s date of birth (dependents list): it was not figured.');
  // Line 2: child and dependent care expenses credit (DR 0347): AGI $60,000 or less, not married filing separately.
  const f2441 = fed.creditsCalc.form2441 || {};
  let childCare = 0;
  if (!mfs && agi <= rules.childCare.agiLimit) {
    const fedCredit = pos(f2441['11']);
    if (fedCredit > 0) childCare = fedCredit * rules.childCare.federalShare;
    else if (rules.childCare.lowIncome && agi <= rules.childCare.lowIncome.agiLimit) {
      const under13 = (fed.dependentsCalc.people || []).filter(p => p.careQualifyingPerson && p.age !== null && (p.age as number) < 13).length;
      const line3 = Math.min(pos(input.dependents?.childCareExpenses), pos(f2441['4']), pos(f2441['5']));
      const cap = under13 >= 2 ? rules.childCare.lowIncome.cap2 : under13 === 1 ? rules.childCare.lowIncome.cap1 : 0;
      childCare = Math.min(line3 * rules.childCare.lowIncome.share, cap);
    }
  }
  CR['2'] = dollars(childCare);
  // Lines 3-5: Colorado EITC, a share of the federal credit (Form 1040 line 27).
  CR['4'] = dollars(pos(fed.creditsCalc.eitc));
  CR['5'] = dollars(CR['4'] * rules.eitcRate);
  CR['9'] = dollars(pos(credits.itinEitc));
  CR['other'] = dollars(pos(credits.refundableOther));
  CR['26'] = CR['1'] + CR['2'] + CR['5'] + CR['9'] + CR['other'];
  L.refundable = CR['26'];

  // ---- Payments, lines 24-33.
  const wh = stateWithholding(ctx);
  L.withheld = dollars(wh.amount);
  const paid = paymentsFromPanel(ctx, { estimated: F.estimated, priorYearOverpayment: F.carryPrior, extension: F.extension });
  const paidOf = (id: string) => dollars(paid.filter(p => p.id === id).reduce((s, p) => s + p.amount, 0));
  L.carryPrior = paidOf('prior_year_overpayment');
  L.estimated = paidOf('estimated');
  L.extension = paidOf('extension');
  L.otherPrepay = dollars(pos(credits.otherPrepayments));
  L.gce = dollars(pos(credits.conservationEasement));
  L.vehicle = dollars(pos(credits.innovativeVehicle));
  L.paySubtotal = L.withheld + L.carryPrior + L.estimated + L.extension + L.otherPrepay + L.gce + L.vehicle + L.refundable;

  // ---- Lines 34-38: TABOR state sales tax refund (full-year residents, 18 or older, by modified AGI).
  L.agi = agi;
  L.ssNontaxable = dollars(Math.max(0, ssTotal - ssTaxable));
  L.bondInterest = bondInterest;
  L.taborMagi = L.agi + L.ssNontaxable + L.bondInterest;
  const tpAge = ageOf('taxpayer');
  const minor = tpAge !== null && tpAge < 18;
  const taborOk = !!rules.tabor && !opts.taborIneligible && (!minor || L.tax > 0 || L.withheld > 0);
  L.tabor = taborOk ? coTabor(L.taborMagi, joint, rules.tabor!) : 0;
  L.total = L.paySubtotal + L.tabor;
  L.overpaid = Math.max(0, L.total - L.totalTax);
  L.carryNext = Math.min(L.overpaid, dollars(pos(credits.applyToNextYear)));
  L.refund = L.overpaid - L.carryNext;
  L.due = Math.max(0, L.totalTax - L.total);
  L.owe = L.due;

  rules.provisional.forEach(n => notes.push(n));

  // ---- Map to the printed lines of the year.
  const lines: Record<string, number> = {};
  Object.entries(L).forEach(([k, v]) => { if (F[k]) lines[F[k]] = v; });
  Object.entries(AD).forEach(([k, v]) => {
    if (A[k]) lines[`AD-${A[k]}`] = v; else if (k.startsWith('typed')) lines[`AD-${k.slice(5)}`] = (lines[`AD-${k.slice(5)}`] || 0) + v;
  });
  Object.entries(CR).forEach(([k, v]) => { lines[`CR-${k}`] = v; });
  lines['AD-12-contributions'] = itemized ? 0 : dollars(charityCouldDeduct);

  const cr: StateCredit[] = [
    { id: 'other_states', line: F.nonrefundable, label: 'Credit for tax paid to other states (DR 0104CR; generic formula until WP-M2)', amount: Math.min(otherStates, L.taxSubtotal), refundable: false },
    { id: 'cr_nonrefundable', line: F.nonrefundable, label: 'Other nonrefundable credits (DR 0104CR)', amount: L.nonrefundable - Math.min(otherStates, L.taxSubtotal), refundable: false },
    { id: 'zones', line: F.zones, label: 'Enterprise zone, CHIPS zone and strategic capital credits', amount: L.zones, refundable: false },
    { id: 'child_tax_credit', line: F.refundable, label: 'Colorado child tax credit and family affordability tax credit (DR 0104CN)', amount: CR['1'], refundable: true },
    { id: 'child_care', line: F.refundable, label: 'Child and dependent care expenses credit (DR 0347)', amount: CR['2'], refundable: true },
    { id: 'eitc', line: F.refundable, label: 'Colorado earned income tax credit', amount: CR['5'], refundable: true },
    { id: 'cr_refundable_other', line: F.refundable, label: 'Other refundable credits (DR 0104CR, DR 0104TN)', amount: CR['9'] + CR['other'], refundable: true },
    { id: 'gce_vehicle', line: F.gce, label: 'Gross conservation easement and innovative vehicle credits', amount: L.gce + L.vehicle, refundable: true },
    { id: 'tabor', line: F.tabor, label: 'TABOR state sales tax refund', amount: L.tabor, refundable: true },
  ].filter(c => c.amount > 0);
  const payments: StatePayment[] = [];
  if (L.withheld > 0) payments.push({ id: 'withholding', line: F.withheld, label: 'Colorado income tax withheld', amount: L.withheld, sourceIds: wh.sourceIds });
  paid.forEach(p => payments.push({ ...p, amount: dollars(p.amount), line: p.id === 'estimated' ? F.estimated : p.id === 'extension' ? F.extension : F.carryPrior }));
  if (L.otherPrepay > 0) payments.push({ id: 'other_prepayments', line: F.otherPrepay, label: 'Other prepayments (DR 0104BEP, DR 1079)', amount: L.otherPrepay });
  const otherTaxes: StateLine[] = [];
  if (L.amt) otherTaxes.push({ line: F.amt, label: 'Colorado alternative minimum tax (DR 0104AMT)', amount: L.amt });
  if (L.recapture) otherTaxes.push({ line: F.recapture, label: 'Recapture of prior year credits', amount: L.recapture });
  if (L.repayment) otherTaxes.push({ line: F.repayment, label: 'Repayment of credit (DR 0619)', amount: L.repayment });

  const step = (k: string, label: string): StateLine => ({ line: F[k], label, amount: L[k] || 0 });
  const steps: StateLine[] = [
    step('fti', 'Federal taxable income'), step('subtotal', 'With Colorado additions'), step('subtractions', 'Subtractions (DR 0104AD)'),
    step('taxable', 'Colorado taxable income'), step('tax', `Colorado tax (${(rules.rate * 100).toFixed(2)}%)`),
    step('netTax', 'Net income tax'), step('paySubtotal', 'Payments and refundable credits'), step('tabor', 'TABOR state sales tax refund'),
    step('refund', 'Refund'), step('owe', 'Amount you owe'),
  ];

  return {
    filingStatus: joint ? 'MFJ' : fs === 'married_separate' ? 'MFS' : fs === 'head_of_household' ? 'HOH' : fs === 'qualifying_surviving_spouse' ? 'QSS' : 'S',
    filingStatusLabel: joint ? 'Married filing jointly' : fs === 'married_separate' ? 'Married filing separately' : fs === 'head_of_household' ? 'Head of household' : fs === 'qualifying_surviving_spouse' ? 'Qualifying surviving spouse' : 'Single',
    startingPoint: { label: `DR 0104 line ${F.fti}: federal taxable income`, amount: L.fti },
    stateIncome: L.subtotal - L.subtractions,
    deductions: 0,
    exemptions: 0,
    taxableIncome: L.taxable,
    taxBeforeCredits: L.tax,
    credits: cr,
    otherTaxes,
    payments,
    lines,
    steps,
    notes,
    creditedStates: osc.credited,
  };
}

const PANELS: StatePanelDef[] = [
  {
    key: 'co-options', section: 'adjustments', title: 'Colorado additions and facts (DR 0104 lines 2-9)',
    officialTitle: 'DR 0104 lines 2-9, 14-15',
    shortExplanation: 'Additions the federal inputs do not hold: state income tax deducted by a partnership or S corporation, business meals, nonqualified CollegeInvest or ABLE distributions, Colorado bond interest that is exempt, other additions, the alternative minimum tax and credit recapture.',
    ratingKey: 'adj-ira', size: 'lg',
    fields: [
      { key: 'passThroughStateTax', label: 'Line 2: state income tax deducted by a partnership or S corporation (DR 0106K line 9)', kind: 'money' },
      { key: 'localIncomeTax', label: 'Local income tax included in Schedule A line 5a', kind: 'money' },
      { key: 'saltParity', label: 'Line 3: partner or shareholder of an entity with a SALT Parity Election', kind: 'check' },
      { key: 'businessMeals', label: 'Line 5: business meals deducted', kind: 'money' },
      { key: 'collegeInvestNonqualified', label: 'Line 6: nonqualified CollegeInvest distributions', kind: 'money' },
      { key: 'ableNonqualified', label: 'Line 7: nonqualified Colorado ABLE distributions', kind: 'money' },
      { key: 'coloradoBondInterest', label: 'Part of tax-exempt interest from Colorado bonds issued on or after May 1, 1980', kind: 'money' },
      { key: 'otherAdditions', label: 'Other additions (conservation easement, partnership/fiduciary, other)', kind: 'money' },
      { key: 'usObligationDividends', label: 'Part of fund dividends paid from U.S. government obligations (DR 0104AD line 2)', kind: 'money' },
      { key: 'amt', label: 'Alternative minimum tax (DR 0104AMT line 8)', kind: 'money' },
      { key: 'recapture', label: 'Recapture of prior year credits', kind: 'money' },
      { key: 'taborIneligible', label: 'Not eligible for the TABOR refund (incarcerated 180 days or more for a felony, or filed late)', kind: 'check' },
    ],
  },
  {
    key: 'co-retirement', section: 'adjustments', title: 'Colorado retirement facts (DR 0104AD lines 4-8, 15)',
    officialTitle: 'DR 0104AD lines 4, 6, 7, 8, 15',
    shortExplanation: 'Mark 1099-Rs that are military retirement (under 55: up to $15,000), railroad retirement, or a pension you receive as a beneficiary after the earner died (under 55: up to $20,000). Other pension, annuity and IRA income counts for the $20,000 / $24,000 subtraction at 55 or older.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add 1099-R',
    fields: [
      { key: 'sourceId', label: '1099-R (its number in the income list)', kind: 'number' },
      { key: 'kind', label: 'Colorado treatment', kind: 'select', options: [['military', 'Military retirement'], ['railroad', 'Railroad retirement'], ['beneficiary', 'Received as a beneficiary (death of the earner)']] },
    ],
  },
  {
    key: 'co-survivor', section: 'adjustments', title: 'Colorado social security as a survivor (DR 0104AD lines 3, 5)',
    officialTitle: 'DR 0104AD lines 3 and 5',
    shortExplanation: 'Under 55, only social security received because of the death of the person entitled to it can be subtracted (up to $20,000).',
    ratingKey: 'adj-ira', size: 'sm',
    fields: [
      { key: 'taxpayerSurvivorSs', label: 'My benefits are survivor benefits', kind: 'check' },
      { key: 'spouseSurvivorSs', label: 'My spouse\'s benefits are survivor benefits', kind: 'check' },
    ],
  },
  {
    key: 'co-529', section: 'adjustments', title: 'CollegeInvest and Colorado ABLE contributions (DR 0104AD lines 10-11)',
    officialTitle: 'DR 0104AD lines 10 and 11',
    shortExplanation: 'Contributions per beneficiary, limited each year (both programs together).',
    ratingKey: 'adj-ira', size: 'sm', repeatable: true, addLabel: '+ Add beneficiary',
    fields: [
      { key: 'beneficiary', label: 'Beneficiary', kind: 'text' },
      { key: 'collegeInvest', label: 'CollegeInvest contributions', kind: 'money' },
      { key: 'able', label: 'Colorado ABLE contributions', kind: 'money' },
    ],
  },
  {
    key: 'co-subtractions', section: 'adjustments', title: 'Other Colorado subtractions (DR 0104AD)',
    officialTitle: 'DR 0104AD',
    shortExplanation: 'Subtractions the federal inputs do not hold (agricultural land gain, reservation income, PERA/DPSRS, marijuana business, FAMLI benefits, other).',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add subtraction',
    fields: [{ key: 'line', label: 'Subtraction (2025 line numbers)', kind: 'select', options: AD_TYPED }, { key: 'amount', label: 'Amount', kind: 'money' }],
  },
  {
    key: 'co-credits', section: 'credits', title: 'Colorado credits and prepayments',
    officialTitle: 'DR 0104 lines 17-18, 22, 28-30 • DR 0104CR',
    shortExplanation: 'Credits figured on forms outside the app (DR 0104CR nonrefundable credits, zone credits, DR 0104TN EITC, other refundable credits, conservation easement, innovative vehicles), other prepayments and the part of a refund to carry forward.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'nonrefundable', label: 'DR 0104CR nonrefundable credits (other than tax paid to other states)', kind: 'money' },
      { key: 'zones', label: 'Enterprise zone, CHIPS zone and strategic capital credits used', kind: 'money' },
      { key: 'repayment', label: 'Repayment of credit (DR 0619; 2025 on)', kind: 'money' },
      { key: 'itinEitc', label: 'DR 0104CR line 9: Colorado EITC for ITIN filers or filers under 25 (DR 0104TN)', kind: 'money' },
      { key: 'refundableOther', label: 'Other DR 0104CR refundable credits', kind: 'money' },
      { key: 'conservationEasement', label: 'Gross conservation easement credit (DR 1305G)', kind: 'money' },
      { key: 'innovativeVehicle', label: 'Innovative motor vehicle and truck credit (DR 0617)', kind: 'money' },
      { key: 'otherPrepayments', label: 'Other prepayments (estate or trust DR 0104BEP, real estate DR 1079)', kind: 'money' },
      { key: 'applyToNextYear', label: 'Part of the overpayment to carry forward to next year\'s estimated tax', kind: 'money' },
    ],
  },
  { ...paymentsPanel('CO'), title: 'CO estimated and other payments', officialTitle: 'DR 0104 lines 25-27 (2024: 22-24)' },
];

export const CO: StateModule<CoYearRules> = {
  code: 'CO',
  name: 'Colorado',
  forms: { resident: 'DR 0104', nonresident: 'DR 0104 with DR 0104PN' },
  years: CO_RULES,
  computeResident: computeCo,
  // Pre-M2: Colorado-source income less the year's federal basic standard deduction, at the year's rate (the old table
  // did the same with the 2024 deduction and 4.4% for every year).
  legacyNonresidentTax: (sourced, status, rules) => {
    const deduction = status === 'married_joint' || status === 'qualifying_surviving_spouse' ? rules.legacyStandard.mfj
      : status === 'head_of_household' ? rules.legacyStandard.hoh : rules.legacyStandard.single;
    const taxable = Math.max(0, sourced - deduction);
    return { taxable, tax: taxable * rules.rate, deduction };
  },
  reciprocalWith: [],
  panels: PANELS,
};
