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
 * Part-year residents (WP-M1): DR 0104 with DR 0104PN, `computeCoPartYear`.
 *
 * Nonresidents and the credit for tax paid to another state (WP-M2): a nonresident files the same DR 0104 with DR 0104PN
 * (`computeCoPartYear` with the nonresident split; no EITC, child care or child tax credit, no TABOR refund), and a
 * resident or part-year resident takes DR 0104CR Part II (`coOtherStateCredit`), read 2026-12-03 in Book104_2025.pdf,
 * DR0104_book_2024.pdf, Income Tax Topics: Credit for Tax Paid to Another State (Jan. 2024) and Income Tax Topics:
 * Part-Year Residents & Nonresidents (Feb. 2024). Colorado has no reciprocal agreement.
 *
 * Left to other packages: the return itself (WP-O3). Colorado occupational privilege taxes are local (WP-L3).
 */
import type { FilingStatus, PersonRole, TaxYear } from '../types.js';
import type { OtherStateCreditHome, OtherStateCreditResult, StateComputation, StateContext, StateCredit, StateLine, StateModule, StatePanelDef, StatePayment, StateYearRulesBase } from './types.js';
import { creditableReturns, dollars, num, otherStateBase, panelRows, paymentsFromPanel, paymentsPanel, pos, r2, sourcedWhileResident, stateWithholding, federalAdjustedGrossIncomeOnForm } from './common.js';
import { federalNetOperatingLossDeduction } from './net-operating-loss.js';
import { ageAtEndOfYear } from '../household.js';
import { alimonyPaidAmounts } from './alimony-amounts.js';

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
  /**
   * DR 0104CR Part II printed lines: gross Colorado tax, modified Colorado AGI from the other state, total modified
   * Colorado AGI, percentage, line 1 x percentage, tax liability to the other state, allowable credit (2024: 25-31;
   * 2025: 28-34).
   */
  crOsc: [string, string, string, string, string, string, string];
  /** Federal basic standard deduction, for the pre-M2 nonresident approximation only. */
  legacyStandard: Record<'single' | 'mfj' | 'hoh', number>;
  provisional: string[];
}

const FORM_2024: Record<string, string> = {
  fti: '1', stateAddback: '2', qbi: '3', dedAddback: '4', meals: '5', college: '6', able: '7', other: '8', subtotal: '9',
  subtractions: '10', taxable: '11', tax: '12', amt: '13', recapture: '14', taxSubtotal: '15', nonrefundable: '16', zones: '17',
  netTax: '20', totalTax: '20', withheld: '21', carryPrior: '22', estimated: '23', extension: '24', otherPrepay: '25', gce: '26',
  vehicle: '27', refundable: '28', paySubtotal: '30', agi: '31', ssNontaxable: '32', bondInterest: '33', netOperatingLossAddBack: 'net-operating-loss-add-back', taborMagi: '34',
  tabor: '35', total: '36', overpaid: '37', carryNext: '38', refund: '39', due: '40', owe: '44',
};
const FORM_2025: Record<string, string> = {
  fti: '1', stateAddback: '2', qbi: '3', dedAddback: '4', meals: '5', college: '6', able: '7', other: '9', subtotal: '10',
  subtractions: '11', taxable: '12', tax: '13', amt: '14', recapture: '15', taxSubtotal: '16', nonrefundable: '17', zones: '18',
  netTax: '21', repayment: '22', totalTax: '23', withheld: '24', carryPrior: '25', estimated: '26', extension: '27', otherPrepay: '28',
  gce: '29', vehicle: '30', refundable: '31', paySubtotal: '33', agi: '34', ssNontaxable: '35', bondInterest: '36', netOperatingLossAddBack: 'net-operating-loss-add-back', taborMagi: '37',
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
    crOsc: ['25', '26', '27', '28', '29', '30', '31'], // 2024 DR 0104CR Part II lines 24-31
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
    crOsc: ['28', '29', '30', '31', '32', '33', '34'], // 2025 DR 0104CR Part II lines 27-34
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
    crOsc: ['28', '29', '30', '31', '32', '33', '34'],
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

/** The part of the federal net operating loss deduction that Colorado allows: all but the part the filer says was not Colorado's. */
function coFederalNetOperatingLossAllowed(contextOfReturn: StateContext): number {
  const factsOfReturn = panelRows(contextOfReturn, 'co-options')[0] || {};
  const federalLossDeduction = federalNetOperatingLossDeduction(contextOfReturn.federal);
  return Math.max(0, federalLossDeduction - pos(factsOfReturn.netOperatingLossNotFromColorado));
}

/** The add-back of a loss that was not Colorado's, on the screen: what it takes off an income that stops at zero comes back. */
function coLossAddBackSteps(formLineOfAddBack: string, nameOfIncome: string, incomeWithoutFloor: number, lossNotAllowed: number): StateLine[] {
  if (!lossNotAllowed) return [];
  const incomeWithLossAddedBack = pos(incomeWithoutFloor + lossNotAllowed);
  return [{
    line: formLineOfAddBack, label: 'Part of this line: net operating loss that was not Colorado\'s', amount: dollars(incomeWithLossAddedBack - pos(incomeWithoutFloor)),
    formulaOfAmount: {
      operationOnParts: 'sub',
      partsOfFormula: [
        {
          label: `${nameOfIncome} with the loss added back`, amount: incomeWithLossAddedBack,
          formulaOfAmount: { operationOnParts: 'max', partsOfFormula: [{ label: '$0', amount: 0 }, { label: `${nameOfIncome} + loss not allowed`, amount: incomeWithoutFloor + lossNotAllowed, formulaOfAmount: { operationOnParts: 'add', partsOfFormula: [{ label: nameOfIncome, amount: incomeWithoutFloor }, { label: 'loss not allowed', amount: lossNotAllowed }] } }] },
        },
        { label: nameOfIncome, amount: pos(incomeWithoutFloor), formulaOfAmount: { operationOnParts: 'max', partsOfFormula: [{ label: '$0', amount: 0 }, { label: nameOfIncome, amount: incomeWithoutFloor }] } },
      ],
    },
  }];
}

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
  const agi = dollars(federalAdjustedGrossIncomeOnForm(fed));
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
  const scheduleF = sources.some(s => s.type === 'Schedule F') || (fed.scheduleF || []).length > 0;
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
  // The federal net operating loss deduction as far as it was not allocated to Colorado in the year of the loss (C.R.S.
  // 39-22-504(1)(a)). Line 1 stops at zero, so only what the loss took off line 1 comes back.
  const lossNotAllowed = r2(federalNetOperatingLossDeduction(fed) - coFederalNetOperatingLossAllowed(ctx));
  const taxableIncomeWithoutFloor = L.fti > 0 ? L.fti : r2(agi - pos(deductions['14'] ?? r2(num(fed.deductionCalc.result) + num(fed.qbiDeduction) + num(fed.additionalDeductionsCalc?.total))));
  const lossAddBack = dollars(pos(taxableIncomeWithoutFloor + lossNotAllowed) - pos(taxableIncomeWithoutFloor));
  if (lossNotAllowed) {
    const amountAsDollars = (amountInDollars: number) => `${amountInDollars < 0 ? '-' : ''}$${Math.abs(dollars(amountInDollars)).toLocaleString('en-US')}`;
    notes.push(`Line ${F.other} holds the net operating loss that was not Colorado's: (federal taxable income + loss not allowed, not below zero) - (federal taxable income, not below zero) = (${amountAsDollars(taxableIncomeWithoutFloor)} + ${amountAsDollars(lossNotAllowed)}) - ${amountAsDollars(pos(taxableIncomeWithoutFloor))} = ${amountAsDollars(lossAddBack)}. If you already typed it under "Other additions", take it out there.`);
  }
  L.other = bondInterest + dollars(pos(opts.otherAdditions)) + lossAddBack;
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
  // Total modified Colorado AGI (Income Tax Topics: Credit for Tax Paid to Another State, Jan. 2024): federal AGI with
  // the Colorado additions and subtractions, except the state income tax, QBI and deduction addbacks (lines 2-4), the
  // conservation easement addback and the charitable contribution subtraction. The 2026 overtime addback is left out
  // too (a deduction below AGI, like line 4). The gross Colorado tax is the tax plus the AMT (lines 13 and 14).
  // The loss that is not Colorado's comes back whole here: this line starts from federal AGI, below zero if it is.
  const mcagi = agi + L.meals + L.college + L.able + L.other - lossAddBack + dollars(lossNotAllowed) - (L.subtractions - AD.charity);
  const home: OtherStateCreditHome = { tax: L.tax + L.amt, income: mcagi };
  const credits = panelRows(ctx, 'co-credits')[0] || {};
  const osc = ctx.residency === 'resident' ? coOtherStateCredit(ctx, rules, home) : { total: 0, credited: [], lines: {}, notes: [] } as OtherStateCreditResult;
  osc.notes.forEach(n => notes.push(n));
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
  L.netOperatingLossAddBack = lossAddBack;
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
  Object.assign(lines, osc.lines);

  const cr: StateCredit[] = [
    { id: 'other_states', line: F.nonrefundable, label: 'Credit for tax paid to another state (DR 0104CR Part II)', amount: Math.min(otherStates, L.taxSubtotal), refundable: false },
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
    step('fti', 'Federal taxable income'), ...coLossAddBackSteps(F.other, 'federal taxable income', taxableIncomeWithoutFloor, lossNotAllowed), step('subtotal', 'With Colorado additions'), step('subtractions', 'Subtractions (DR 0104AD)'),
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
    creditBase: { income: mcagi, tax: Math.max(0, L.netTax + Math.min(otherStates, L.taxSubtotal) - L.recapture) },
  };
}

/**
 * DR 0104CR Part II, credit for tax paid to another state (Book104_2025 lines 27-34, 2024 booklet lines 24-31; Income
 * Tax Topics: Credit for Tax Paid to Another State, Jan. 2024), one schedule per state. Line 28 is the gross Colorado
 * tax (DR 0104 lines 13 and 14, not reduced by credits; a part-year resident's apportioned tax, DR 0104PN line 36);
 * line 29 the modified Colorado AGI from sources in the other state (for a part-year resident only what relates to the
 * resident period); line 30 the total modified Colorado AGI (a part-year resident's DR 0104PN line 33); line 31 = 29 /
 * 30 as a percentage to four decimal places (exposed x 1,000,000, at most 100%); line 32 = 28 x 31; line 33 the net tax
 * accrued to the other state (its tax after its own credits; a part-year resident's prorated by the income it taxed
 * that was received while a Colorado resident over all the income it taxed); line 34 the smaller of 32 and 33. With
 * more than one state, the total credit is limited by the same lines for all states together (`CR-ALL-`). Lines are
 * prefixed `CR-<state>-` with the year's printed numbers. Nonresidents get no credit.
 */
export function coOtherStateCredit(ctx: StateContext, rules: CoYearRules, home: OtherStateCreditHome): OtherStateCreditResult {
  const out: OtherStateCreditResult = { total: 0, credited: [], lines: {}, notes: [] };
  if (ctx.residency === 'nonresident') return out;
  const [l28, l29, l30, l31, l32, l33, l34] = rules.crOsc;
  const gross = dollars(Math.max(0, home.tax));
  const total = dollars(home.income);
  const pctOf = (n: number) => (n <= 0 ? 0 : total <= 0 ? 1 : Math.min(1, Math.round((n / total) * 1000000 + 1e-9) / 1000000));
  let sum29 = 0;
  creditableReturns(ctx).forEach(r => {
    const base = otherStateBase(r);
    const line29 = dollars(sourcedWhileResident(ctx, r)['11'] || 0);
    if (line29 <= 0) return;
    const pct = pctOf(line29);
    const line32 = dollars(gross * pct);
    const otherIncome = Math.max(0, base.income);
    const line33 = ctx.residency === 'part_year'
      ? dollars(base.tax * (otherIncome > 0 ? Math.min(1, line29 / otherIncome) : 1)) : dollars(base.tax);
    const line34 = Math.max(0, Math.min(line32, line33));
    const p = `CR-${r.state}-`;
    Object.assign(out.lines, { [p + l28]: gross, [p + l29]: line29, [p + l30]: total, [`${p}${l31}-x1000000`]: Math.round(pct * 1000000), [p + l32]: line32, [p + l33]: line33, [p + l34]: line34 });
    out.credited.push({ fromState: r.state, sourceTaxPaid: line33, homeAttributableTax: line32, creditAllowed: line34 });
    out.total += line34;
    sum29 += line29;
  });
  if (out.credited.length > 1) {
    const pct = pctOf(sum29);
    const limit = dollars(gross * pct);
    const taxAll = out.credited.reduce((t, c) => t + c.sourceTaxPaid, 0);
    Object.assign(out.lines, { [`CR-ALL-${l28}`]: gross, [`CR-ALL-${l29}`]: sum29, [`CR-ALL-${l30}`]: total, [`CR-ALL-${l31}-x1000000`]: Math.round(pct * 1000000), [`CR-ALL-${l32}`]: limit, [`CR-ALL-${l33}`]: taxAll, [`CR-ALL-${l34}`]: Math.min(limit, out.total) });
    out.total = Math.min(limit, out.total);
    out.notes.push('DR 0104CR Part II for all states together limits the total credit to the Colorado tax on your income from outside Colorado; losses from a state that has no return here are not counted in that limit.');
  }
  if (out.credited.length) {
    out.notes.push(`DR 0104CR Part II: line ${l29} is the income from sources in the other state ${ctx.residency === 'part_year' ? 'received while you were a Colorado resident ' : ''}as the income split gives it (federal AGI amounts, without Colorado's additions and subtractions for that income), and line ${l33} the other state's tax as its return here figures it, after its own credits${ctx.residency === 'part_year' ? ', prorated by the income it taxed that you received while a Colorado resident' : ''}. Check both against your filed return and submit a copy of it.`);
  }
  return out;
}

/**
 * Part-year residents (WP-M1): DR 0104 with DR 0104PN, 2024 and 2025 (the PN in DR0104_book_2024.pdf and
 * DR0104PN_2025.pdf; Book104_2025.pdf; DR 0104CN; DR 0347; Income Tax Topics: Part-Year Residents & Nonresidents, Feb.
 * 2024). The tax is figured on DR 0104 lines 1-12 as for a full-year resident (line 35, the tax table on line 12) and
 * multiplied by the line 34 percentage: modified Colorado AGI (line 33) over modified AGI (line 32), "Round to the fourth
 * decimal place, i.e. xxx.xxxx" (a percentage; it may exceed 100%). The child tax credit (DR 0104CN lines 12-13), the
 * child care credit (DR 0347 Part V) and the earned income tax credit (DR 0104CR line 6) are multiplied by it, at most
 * 100%. The TABOR refund is for full-year residents only.
 */
function computeCoPartYear(ctx: StateContext, rules: CoYearRules): StateComputation {
  // A nonresident files the same DR 0104PN with the nonresident split (WP-M2; Income Tax Topics: Part-Year Residents &
  // Nonresidents): no EITC, child care or child tax credit, no TABOR refund, no credit for tax paid to another state.
  const nr = ctx.residency === 'nonresident';
  const py = (nr ? ctx.nonresident : ctx.partYear)!;
  const full = computeCo(ctx, rules);
  const FL = full.lines;
  const F = rules.form;
  const at = (k: string) => num(FL[F[k]]);
  const P: Record<string, number> = {};
  const col = (k: string) => py.lines[k] || { federal: 0, resident: 0, sourced: 0, state: 0, basis: 'days' as const };
  const share = (...keys: string[]) => {
    const fedT = keys.reduce((t, k) => t + col(k).federal, 0);
    return fedT ? Math.min(1, Math.max(0, keys.reduce((t, k) => t + col(k).state, 0) / fedT)) : py.dayShare;
  };
  const notes = full.notes.slice();

  // ---- Lines 4-21: federal and Colorado columns (federal line on the even line, Colorado on the odd one).
  const incomeMap: [string, string, string[]][] = [
    ['4', '5', ['1z']], ['6', '7', ['2b', '3b']], ['8', '9', ['s1-7']], ['10', '11', ['7', 's1-4']], ['12', '13', ['4b', '5b', '6b']],
    ['14', '15', ['s1-3', 's1-6']], ['16', '17', ['s1-5']], ['18', '19', ['s1-1', 's1-2a', 's1-8a', 's1-8b', 's1-8p', 's1-8z']],
  ];
  incomeMap.forEach(([f, c, keys]) => {
    P[f] = dollars(keys.reduce((t, k) => t + col(k).federal, 0));
    P[c] = dollars(keys.reduce((t, k) => t + col(k).state, 0));
  });
  P['20'] = incomeMap.reduce((t, [f]) => t + P[f], 0);
  P['21'] = incomeMap.reduce((t, [, c]) => t + P[c], 0);

  // ---- Lines 22-25: federal adjustments; line 23 allocates them by the topic's rules (unless the user assigned them).
  P['24'] = dollars(num(ctx.federal.agiCalc.result));
  P['22'] = P['20'] - P['24'];
  const adjAssigned = py.items.some(i => i.ref === 'adjustments' && i.parts.some(p => p.how === 'assigned'));
  if (adjAssigned) {
    P['23'] = dollars(col('adj').state);
  } else {
    // Student loan interest and alimony paid: line 21 / line 20. Early withdrawal penalty: paid while a resident (in the
    // proportion of the interest line). The rest (IRA, HSA, SE tax, SE health insurance, SEP, educator...): Colorado
    // wages and self-employment income over the total (lines 5 + 15 over lines 4 + 14).
    const studentLoan = pos(ctx.federal.schedule1Adjustments?.studentLoanInterest);
    const alimony = alimonyPaidAmounts(ctx).onFederalReturn;
    const penalty = pos(ctx.input.adjustments?.earlyWithdrawalPenalty) + (ctx.input.otherIncome?.sources || []).reduce((s, x) => s + (x.type === '1099-INT' ? pos(x.earlyWithdrawalPenalty) : 0), 0);
    const rest = Math.max(0, P['22'] - studentLoan - alimony - penalty);
    const incomeRatio = P['20'] ? Math.min(1, Math.max(0, P['21'] / P['20'])) : py.dayShare;
    const earnedFed = P['4'] + P['14'];
    const earnedRatio = earnedFed ? Math.min(1, Math.max(0, (P['5'] + P['15']) / earnedFed)) : py.dayShare;
    P['23'] = dollars((studentLoan + alimony) * incomeRatio + penalty * share('2b') + rest * earnedRatio);
  }
  P['25'] = P['21'] - P['23'];

  // ---- Lines 26-29: additions (DR 0104 lines 5 to 9, not the state tax, QBI, deduction or overtime addbacks).
  const bond = num(FL[F.bondInterest]);
  // The loss that is not Colorado's (DR 0104 line for other additions) goes back into the federal column only: it was never
  // in the Colorado one. This column starts from federal AGI (line 24, not below zero), so the add-back is figured on that.
  const lossOnTaxableIncome = num(FL[F.netOperatingLossAddBack]);
  const agiWithoutFloor = federalAdjustedGrossIncomeOnForm(ctx.federal);
  const lossNotAllowed = federalNetOperatingLossDeduction(ctx.federal) - coFederalNetOperatingLossAllowed(ctx);
  const lossOnAgi = dollars(pos(agiWithoutFloor + lossNotAllowed) - pos(agiWithoutFloor));
  P['26'] = at('meals') + at('college') + at('able') + at('other') - lossOnTaxableIncome + lossOnAgi;
  // Non-Colorado bond interest "recognized while the taxpayer was a Colorado resident" (in the proportion of interest);
  // nonqualified CollegeInvest / ABLE distributions always; business meals by Colorado business income; other additions
  // as entered.
  P['27'] = dollars(bond * share('2b', '3b')) + at('college') + at('able') + dollars(at('meals') * share('s1-3', 's1-6')) + (at('other') - bond - lossOnTaxableIncome);
  P['28'] = P['24'] + P['26'];
  P['29'] = P['25'] + P['27'];

  // ---- Lines 30-33: subtractions (DR 0104 line 11 without the charitable contribution subtraction).
  const ad = (k: string) => num(FL[`AD-${rules.ad[k]}`]);
  P['30'] = at('subtractions') - ad('charity');
  const typedSum = AD_TYPED.reduce((t, [l]) => t + num(FL[`AD-${l}`]), 0);
  P['31'] = dollars(ad('refund') * share('s1-1')) + dollars(ad('usInterest') * share('2b', '3b'))
    + dollars((ad('ss') + ad('spouseSs')) * share('6b'))
    + dollars((ad('pension') + ad('spousePension') + ad('military') + ad('spouseMilitary') + ad('railroad')) * share('4b', '5b'))
    + ad('college') + ad('able') + typedSum;
  P['32'] = P['28'] - P['30'];
  P['33'] = P['29'] - P['31'];

  // ---- Lines 34-36: the percentage and the apportioned tax.
  const pct = P['33'] <= 0 ? 0 : P['32'] <= 0 ? 1 : Math.round((P['33'] / P['32']) * 1000000 + 1e-9) / 1000000;
  P['34-x1000000'] = Math.round(pct * 1000000);
  P['35'] = at('tax');
  P['36'] = dollars(P['35'] * pct);
  const capped = Math.min(1, pct);

  // ---- DR 0104 from line 13: the apportioned tax, then credits and payments.
  const L: Record<string, number> = {};
  ['fti', 'stateAddback', 'qbi', 'dedAddback', 'overtime', 'meals', 'college', 'able', 'other', 'subtotal', 'subtractions', 'taxable', 'amt', 'recapture',
    'withheld', 'carryPrior', 'estimated', 'extension', 'otherPrepay', 'gce', 'vehicle', 'agi', 'ssNontaxable', 'bondInterest', 'netOperatingLossAddBack', 'taborMagi', 'repayment']
    .forEach(k => { if (F[k]) L[k] = at(k); });
  L.tax = P['36'];
  L.taxSubtotal = L.tax + L.amt + L.recapture;
  const typedCredits = panelRows(ctx, 'co-credits')[0] || {};
  const crNonref = dollars(pos(typedCredits.nonrefundable));
  // DR 0104CR Part II for a part-year resident: the apportioned tax and modified Colorado AGI (PN line 33).
  const osc = nr ? { total: 0, credited: [], lines: {}, notes: [] } as OtherStateCreditResult
    : coOtherStateCredit(ctx, rules, { tax: P['36'] + L.amt, income: P['33'] });
  const oscAllowed = Math.min(L.taxSubtotal, dollars(osc.total));
  L.nonrefundable = Math.min(L.taxSubtotal, oscAllowed + crNonref);
  L.zones = Math.min(L.taxSubtotal - L.nonrefundable, dollars(pos(typedCredits.zones)));
  L.netTax = L.taxSubtotal - L.nonrefundable - L.zones;
  L.totalTax = L.netTax + (L.repayment || 0);

  const CR: Record<string, number> = {};
  Object.keys(FL).filter(k => k.startsWith('CR-')).forEach(k => { CR[k.slice(3)] = FL[k]; });
  // Nonresidents may not claim the EITC, the child care credits or the child tax credit (Income Tax Topics).
  const kept = nr ? 0 : capped;
  CR['CN-12-x1000000'] = Math.round(kept * 1000000);
  CR['CN-13'] = dollars(num(CR['CN-11']) * kept);
  CR['1'] = CR['CN-13'];
  CR['0347-9-12'] = num(CR['2']);
  CR['0347-13-x1000000'] = Math.round(kept * 1000000);
  CR['0347-14'] = dollars(num(CR['2']) * kept);
  CR['2'] = CR['0347-14'];
  CR['6'] = dollars(num(CR['5']) * kept);
  CR['26'] = CR['1'] + CR['2'] + CR['6'] + num(CR['9']) + num(CR['other']);
  L.refundable = CR['26'];
  L.paySubtotal = L.withheld + L.carryPrior + L.estimated + L.extension + L.otherPrepay + L.gce + L.vehicle + L.refundable;
  L.tabor = 0;
  L.total = L.paySubtotal + L.tabor;
  L.overpaid = Math.max(0, L.total - L.totalTax);
  L.carryNext = Math.min(L.overpaid, dollars(pos(typedCredits.applyToNextYear)));
  L.refund = L.overpaid - L.carryNext;
  L.due = Math.max(0, L.totalTax - L.total);
  L.owe = L.due;

  const lines: Record<string, number> = {};
  Object.entries(FL).filter(([k]) => k.startsWith('AD-')).forEach(([k, v]) => { lines[k] = v; });
  Object.entries(L).forEach(([k, v]) => { if (F[k]) lines[F[k]] = v; });
  Object.entries(CR).forEach(([k, v]) => { lines[`CR-${k}`] = v; });
  Object.entries(P).forEach(([k, v]) => { lines[`PN-${k}`] = v; });
  Object.assign(lines, osc.lines);
  osc.notes.forEach(n => notes.push(n));

  if (nr) notes.unshift(`Nonresident (DR 0104PN, full-year nonresident): the tax on all your income as if you were a Colorado resident (line 35, ${P['35'].toLocaleString('en-US')}) is multiplied by the share of your modified AGI from Colorado sources (line 34, ${(pct * 100).toFixed(4)}%).`);
  else notes.unshift(`Part-year resident (Colorado ${py.label}): the tax on all your income as if you were a full-year resident (DR 0104PN line 35, ${P['35'].toLocaleString('en-US')}) is multiplied by the share of your modified AGI that is Colorado's (line 34, ${(pct * 100).toFixed(4)}%).`);
  if (at('tabor') > 0 || full.credits.some(c => c.id === 'tabor')) notes.push(`TABOR state sales tax refund: only full-year Colorado residents qualify, so a ${nr ? 'nonresident' : 'part-year'} return has none.`);
  if (nr && (CR['CN-11'] || CR['0347-9-12'] || CR['5'])) notes.push('Nonresidents may not claim the Colorado earned income tax credit, the child care credits or the child tax credit (Income Tax Topics: Part-Year Residents & Nonresidents).');
  else if (CR['CN-11'] || CR['0347-9-12'] || CR['5']) notes.push('The child tax credit, the child care credit and the earned income tax credit are multiplied by the line 34 percentage (at most 100%).');
  if (!adjAssigned && P['22']) notes.push('Federal adjustments (DR 0104PN line 23): student loan interest and alimony by Colorado income over total income, the early withdrawal penalty by the interest of your resident period, the others by Colorado wages and self-employment income over the total.');
  if (P['31'] || P['27']) notes.push('Colorado additions and subtractions tied to income (bond and U.S. interest, refunds, social security, pensions, military retirement) count in the Colorado column in the proportion of that income in the Colorado column; additions and subtractions you typed are taken as entered.');
  if (L.amt) notes.push('Colorado alternative minimum tax (DR 0104AMT) for a part-year resident is taken as entered.');
  if (!nr && num(py.lines['9']?.sourced) > 0) notes.push('Colorado-source income of your nonresident period is in the Colorado column (W-2 state lines and assigned items).');
  if (nr) notes.push('The Colorado column holds the income sourced to Colorado (W-2 state lines, Colorado rental property and assigned items); retirement income of a nonresident is not Colorado-source income.');

  const cr: StateCredit[] = [
    { id: 'other_states', line: F.nonrefundable, label: 'Credit for tax paid to another state (DR 0104CR Part II)', amount: oscAllowed, refundable: false },
    { id: 'cr_nonrefundable', line: F.nonrefundable, label: 'Nonrefundable credits (DR 0104CR)', amount: L.nonrefundable - oscAllowed, refundable: false },
    { id: 'zones', line: F.zones, label: 'Enterprise zone, CHIPS zone and strategic capital credits', amount: L.zones, refundable: false },
    { id: 'child_tax_credit', line: F.refundable, label: 'Colorado child tax credit, apportioned (DR 0104CN line 13)', amount: CR['1'], refundable: true },
    { id: 'child_care', line: F.refundable, label: 'Child and dependent care expenses credit, apportioned (DR 0347 line 14)', amount: CR['2'], refundable: true },
    { id: 'eitc', line: F.refundable, label: 'Colorado earned income tax credit, part-year (DR 0104CR line 6)', amount: CR['6'], refundable: true },
    { id: 'cr_refundable_other', line: F.refundable, label: 'Other refundable credits (DR 0104CR, DR 0104TN)', amount: num(CR['9']) + num(CR['other']), refundable: true },
    { id: 'gce_vehicle', line: F.gce, label: 'Gross conservation easement and innovative vehicle credits', amount: L.gce + L.vehicle, refundable: true },
  ].filter(c => c.amount > 0);
  const step = (k: string, label: string): StateLine => ({ line: `PN-${k}`, label, amount: P[k] || 0 });
  const steps: StateLine[] = [
    { line: F.taxable, label: 'Colorado taxable income (as a full-year resident)', amount: L.taxable },
    ...coLossAddBackSteps('PN-26', 'federal adjusted gross income', agiWithoutFloor, lossNotAllowed),
    step('32', 'Modified AGI (federal column)'), step('33', 'Modified Colorado AGI'), step('34-x1000000', 'Apportionment percentage (x 1,000,000)'),
    step('35', 'Tax on all income'), step('36', 'Apportioned tax'),
    { line: F.netTax, label: 'Net income tax', amount: L.netTax }, { line: F.paySubtotal, label: 'Payments and refundable credits', amount: L.paySubtotal },
    { line: F.refund, label: 'Refund', amount: L.refund }, { line: F.owe, label: 'Amount you owe', amount: L.owe },
  ];
  return {
    ...full,
    startingPoint: { label: `DR 0104 line ${F.fti}: federal taxable income`, amount: L.fti },
    stateIncome: P['33'],
    taxBeforeCredits: L.tax,
    credits: cr,
    lines,
    steps,
    notes,
    creditedStates: osc.credited.length ? osc.credited : undefined,
    creditBase: { income: P['33'], tax: Math.max(0, L.netTax + oscAllowed - L.recapture) },
  };
}

const PANELS: StatePanelDef[] = [
  {
    key: 'co-options', section: 'adjustments', title: 'Colorado additions and facts (DR 0104 lines 2-9)',
    officialTitle: 'DR 0104 lines 2-9, 14-15',
    shortExplanation: 'Additions the federal inputs do not hold: state income tax deducted by a partnership or S corporation, business meals, nonqualified CollegeInvest or ABLE distributions, Colorado bond interest that is exempt, a net operating loss that was not Colorado\'s, other additions, the alternative minimum tax and credit recapture.',
    ratingKey: 'adj-ira', size: 'lg',
    fields: [
      { key: 'passThroughStateTax', label: 'Line 2: state income tax deducted by a partnership or S corporation (DR 0106K line 9)', kind: 'money' },
      { key: 'localIncomeTax', label: 'Local income tax included in Schedule A line 5a', kind: 'money' },
      { key: 'saltParity', label: 'Line 3: partner or shareholder of an entity with a SALT Parity Election', kind: 'check' },
      { key: 'businessMeals', label: 'Line 5: business meals deducted', kind: 'money' },
      { key: 'collegeInvestNonqualified', label: 'Line 6: nonqualified CollegeInvest distributions', kind: 'money' },
      { key: 'ableNonqualified', label: 'Line 7: nonqualified Colorado ABLE distributions', kind: 'money' },
      { key: 'coloradoBondInterest', label: 'Part of tax-exempt interest from Colorado bonds issued on or after May 1, 1980', kind: 'money' },
      { key: 'netOperatingLossNotFromColorado', label: 'Part of your federal net operating loss deduction from a loss that was not Colorado\'s (from outside Colorado, in a year you lived elsewhere)', kind: 'money' },
      { key: 'otherAdditions', label: 'Other additions (conservation easement, partnership/fiduciary, other; not the net operating loss)', kind: 'money' },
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
  partYear: { method: 'income_ratio', form: 'DR 0104 with DR 0104PN (part-year resident)', compute: computeCoPartYear },
  nonresident: { method: 'income_ratio', form: 'DR 0104 with DR 0104PN (nonresident)', compute: computeCoPartYear },
  otherStateCredit: { form: 'DR 0104CR Part II', compute: coOtherStateCredit },
  // The old table's nonresident method. Not used while `nonresident` is set.
  legacyNonresidentTax: (sourced, status, rules) => {
    const deduction = status === 'married_joint' || status === 'qualifying_surviving_spouse' ? rules.legacyStandard.mfj
      : status === 'head_of_household' ? rules.legacyStandard.hoh : rules.legacyStandard.single;
    const taxable = Math.max(0, sourced - deduction);
    return { taxable, tax: taxable * rules.rate, deduction };
  },
  treatmentOfFederalLossAmounts: {
    // C.R.S. 39-22-504(1)(a): allowed as under the Internal Revenue Code, for "that portion of the federal net
    // operating loss allocated to Colorado" in the year of the loss.
    netOperatingLoss: {
      kind: 'part_allowed',
      amountOfFederalDeductionAllowed: coFederalNetOperatingLossAllowed,
      isPartNotAllowedFromOutsideState: true,
      sentenceOnReturn: () => 'Colorado does not allow a loss that was not Colorado\'s in the year it arose, such as one from outside Colorado while you lived elsewhere: enter that part under "Colorado additions and facts".',
    },
  },
  reciprocalWith: [],
  panels: PANELS,
};
