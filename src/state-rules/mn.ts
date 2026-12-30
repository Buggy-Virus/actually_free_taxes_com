/**
 * Minnesota (WP-S2): resident Form M1 for tax years 2024, 2025 and 2026, line by line, with Schedules M1M (social
 * security subtraction worksheet included), M1SA, M1CWFC (Child Tax Credit and Working Family Credit), M1CD and the
 * standard deduction and dependent exemption worksheets.
 *
 * Sources, read 2026-11-30 on revenue.state.mn.us (sites/default/files/<date>/<file>.pdf):
 * - Form M1 instructions 2024 (2026-01/m1-inst-24.pdf) and 2025 (2026-10/m1-inst-25.pdf): line instructions, Standard
 *   Deduction Table and Worksheets A/B for line 4, Worksheet for line 5, Tax Tables, Tax Rate Schedules.
 * - Form M1 2024 and 2025; Schedule M1M 2024 and 2025 (with the Worksheet for line 12); M1SA 2024 and 2025; M1CWFC 2024
 *   and 2025; M1CD 2024 and 2025.
 * - Schedule M1SA 2026 with instructions (final, Rev. 12/26, 2026-12/m1sa-26_0.pdf, read 2026-12-26; an earlier 2026-12
 *   file, m1sa-26.pdf, left the carryover out of the 1% floor and is replaced by it): new line numbers from line 1 on, and
 *   lines 19-21 take 1% of line 1 off the charitable contributions.
 * - Tax Year 2026 Tax Professional Desk Reference Chart (2026-10): 2026 brackets, standard deduction and additional
 *   amounts, dependent exemption, standard deduction / itemized phase-out thresholds, M1CD income limit, WFC maximum.
 *
 * The Tax Table (taxable income under $90,000 in 2024, $86,800 in 2025) is the rate schedule at the midpoint of each $100
 * row (the $0-20 row is 0), with each bracket's base amount rounded to cents as the schedule prints it; every printed
 * 2024 and 2025 row was checked against that rule.
 *
 * Part-year residents and full-year nonresidents: Schedule M1NR (computeMnPartYear, WP-M1 and WP-M2). The credit for
 * tax paid to other states: Schedule M1CR, and Schedule M1RCR for Wisconsin (mnScheduleM1cr, WP-M2). Left to other
 * packages: the return itself (WP-O3). Minnesota has no local income tax.
 */
import type { FilingStatus, PersonRole, TaxYear } from '../types.js';
import type { OtherStateCreditHome, OtherStateCreditResult, StateComputation, StateContext, StateCredit, StateLine, StateModule, StatePanelDef, StatePayment, StateYearRulesBase } from './types.js';
import { creditableReturns, dollars, num, otherStateBase, panelRows, paymentsFromPanel, paymentsPanel, pos, sourcedWhileResident, stateWithholding, federalAdjustedGrossIncomeOnForm, addsFederalAmountBesideTyped } from './common.js';
import { lumpSumInTypedAmountField, lumpSumForms, lumpSumTotal, shareOfLumpSumReceivedAsResident } from './lump-sum-distribution.js';
import { studentLoanDebtTaxedFederally } from './canceled-debt.js';
import { federalLossesBesideTypedAmount, federalLossesInTypedAmountField, otherFederalItemizedDeductions, personalCasualtyLossWithoutFederalLimits } from './other-federal-itemized-deductions.js';
import { ageAtEndOfYear } from '../household.js';

const MNDOR = 'https://www.revenue.state.mn.us/sites/default/files';

type MnStatus = 'single' | 'mfj' | 'mfs' | 'hoh';
const RATES = [0.0535, 0.068, 0.0785, 0.0985];

export interface MnYearRules extends StateYearRulesBase {
  /** Tax Rate Schedules: the tops of the 5.35%, 6.8% and 7.85% brackets. */
  brackets: Record<MnStatus, [number, number, number]>;
  /** Tax Table used below this taxable income; the schedules at or above it. */
  tableBelow: number;
  /** Standard Deduction Table: base amounts and the amount per 65-or-older / blind box. */
  standard: Record<MnStatus, number>;
  additional: { unmarried: number; married: number };
  /** Worksheet for Line 4 -- Dependent Standard Deduction: earned income plus `addition` when over $900, else `minimum`. */
  dependent: { addition: number; minimum: number };
  /** Worksheet A for line 4 / Worksheet A for M1SA line 26 (2026: line 28): first and second thresholds (MFS half). */
  limitation: { first: number; second: number };
  /** Worksheet for line 5: amount per dependent, phase-out start by status. */
  exemption: number;
  exemptionPhaseout: Record<MnStatus, number>;
  /** Schedule M1M Worksheet for line 12. */
  socialSecurity: { full: Record<'single' | 'mfj' | 'mfs', number>; step20: Record<'single' | 'mfj' | 'mfs', number>; step23: Record<'single' | 'mfj' | 'mfs', number> };
  /** Schedule M1CWFC. */
  cwfc: { earnedCap: number; olderChild: [number, number, number]; perChild: number; threshold: { mfj: number; other: number } };
  /** Schedule M1CD line 8: income threshold above which the credit is phased out at 5%. */
  childCareThreshold: number;
  /** Printed line numbers that changed between years (M1M total, M1REF total). */
  m1mTotal: string;
  refTotal: string;
  provisional: string[];
}

const SS_2024_25 = { step20: { mfj: 88630, single: 69250, mfs: 44315 }, step23: { mfj: 5840, single: 4560, mfs: 2920 } };

export const MN_RULES: Partial<Record<TaxYear, MnYearRules>> = {
  2024: {
    sources: [`${MNDOR}/2026-01/m1-inst-24.pdf`, `${MNDOR}/2026-01/m1-24.pdf`, `${MNDOR}/2025-11/m1m-24.pdf`, `${MNDOR}/2024-12/m1sa-24.pdf`,
      `${MNDOR}/2025-01/m1cwfc-24.pdf`, `${MNDOR}/2024-12/m1cd-24.pdf`],
    // 2024 Tax Rate Schedules (M1 instructions p. 39).
    brackets: { single: [31690, 104090, 193240], mfj: [46330, 184040, 321450], mfs: [23165, 92020, 160725], hoh: [39010, 156760, 256880] },
    tableBelow: 90000,
    standard: { single: 14575, mfj: 29150, mfs: 14575, hoh: 21900 }, // Standard Deduction Table for Line 4 (2024)
    additional: { unmarried: 1950, married: 1550 },
    dependent: { addition: 400, minimum: 1300 },
    limitation: { first: 232500, second: 321350 },
    exemption: 5050,
    exemptionPhaseout: { mfj: 348850, single: 232550, hoh: 290700, mfs: 174425 },
    socialSecurity: { full: { single: 82190, mfj: 105380, mfs: 52690 }, ...SS_2024_25 },
    cwfc: { earnedCap: 9220, olderChild: [970, 2210, 2630], perChild: 1750, threshold: { mfj: 36880, other: 31090 } },
    childCareThreshold: 62410,
    m1mTotal: '35',
    refTotal: '13',
    provisional: [],
  },
  2025: {
    sources: [`${MNDOR}/2026-10/m1-inst-25.pdf`, `${MNDOR}/2026-03/m1-25.pdf`, `${MNDOR}/2026-07/m1m-25.pdf`, `${MNDOR}/2025-12/m1sa-25_0.pdf`,
      `${MNDOR}/2026-07/m1cwfc-25.pdf`, `${MNDOR}/2026-07/m1cd-25.pdf`],
    brackets: { single: [32570, 106990, 198630], mfj: [47620, 189180, 330410], mfs: [23810, 94590, 165205], hoh: [40100, 161130, 264050] },
    tableBelow: 86800,
    standard: { single: 14950, mfj: 29900, mfs: 14950, hoh: 22500 },
    additional: { unmarried: 2000, married: 1550 },
    dependent: { addition: 350, minimum: 1250 },
    limitation: { first: 238950, second: 330300 },
    exemption: 5200,
    exemptionPhaseout: { mfj: 358550, single: 239050, hoh: 298800, mfs: 179275 },
    socialSecurity: { full: { single: 84490, mfj: 108320, mfs: 54160 }, ...SS_2024_25 },
    cwfc: { earnedCap: 9480, olderChild: [1000, 2270, 2710], perChild: 1750, threshold: { mfj: 37910, other: 31950 } },
    childCareThreshold: 64150,
    m1mTotal: '40',
    refTotal: '14',
    provisional: [],
  },
  2026: {
    sources: [`${MNDOR}/2026-10/tax-year-2026-tax-professional-desk-reference-chart-final.pdf`, `${MNDOR}/2026-12/m1sa-26_0.pdf`],
    // 2026 Desk Reference Chart: brackets, standard deduction ($15,300 / $30,600 / $23,000), additional $2,000 / $1,600,
    // dependent exemption $5,300, phase-out thresholds $244,400 / $337,800 ($122,200 / $168,900 MFS), M1CD limit $89,610.
    brackets: { single: [33310, 109430, 203150], mfj: [48700, 193480, 337930], mfs: [24350, 96740, 168965], hoh: [41010, 164800, 270060] },
    tableBelow: 86800,
    standard: { single: 15300, mfj: 30600, mfs: 15300, hoh: 23000 },
    additional: { unmarried: 2000, married: 1600 },
    dependent: { addition: 350, minimum: 1250 },
    limitation: { first: 244400, second: 337800 },
    exemption: 5300,
    // 2026 M1 instructions (final draft, 2026-12/m1-inst-26_0.pdf), Worksheet for Line 5 step 5: "$366,700",
    // "$244,500", "$305,600", "$183,350" (steps 7: $122,500 / $61,250, $2,500 / $1,250, unchanged).
    exemptionPhaseout: { mfj: 366700, single: 244500, hoh: 305600, mfs: 183350 },
    // 2026 Schedule M1M (final draft, 2026-11/m1m-26.pdf), line 14 (2025: line 12) and its worksheet: full subtraction
    // below $86,410 / $110,780 / $55,390; steps 20 and 23 unchanged ($88,630 / $69,250 / $44,315; $5,840 / $4,560 / $2,920).
    socialSecurity: { full: { single: 86410, mfj: 110780, mfs: 55390 }, ...SS_2024_25 },
    // 2026 Schedule M1CWFC (final draft, 2026-12/m1cwfc-26.pdf): line 3 $9,690, line 5 $1,020 / $2,330 / $2,770, line 8
    // $1,800 per child, line 11 $38,770 / $32,680 (line 13 9% / 12% unchanged).
    cwfc: { earnedCap: 9690, olderChild: [1020, 2330, 2770], perChild: 1800, threshold: { mfj: 38770, other: 32680 } },
    childCareThreshold: 65610, // $89,610 income limit less the $1,200 / 5% phase-out range of $24,000
    m1mTotal: '40',
    refTotal: '14',
    provisional: [
      'The 2026 Form M1, its instructions and Schedules M1M and M1CWFC are final drafts (Minnesota Department of Revenue draft forms page, read 2026-12-04): the exemption phase-out start, the social security subtraction thresholds and the Child Tax Credit / Working Family Credit amounts are from them; brackets, standard deduction and dependent exemption from the 2026 Desk Reference Chart; the tax table rule and the dependent standard deduction worksheet are carried from 2025. The 2026 Schedule M1M renumbers its lines (the social security subtraction is line 14, not 12); this return keeps the 2025 numbering.',
    ],
  },
};

/** Minnesota uses the federal filing status; a qualifying surviving spouse uses the married-joint schedule. */
export function mnStatus(fs: FilingStatus): MnStatus {
  return fs === 'married_joint' || fs === 'qualifying_surviving_spouse' ? 'mfj' : fs === 'married_separate' ? 'mfs' : fs === 'head_of_household' ? 'hoh' : 'single';
}

const cents = (n: number) => Math.round(n * 100 + 1e-6) / 100;

/** The schedule as printed: each bracket's base amount is rounded to cents, then the rate applies to income over it. */
export function mnScheduleTax(x: number, tops: [number, number, number]): number {
  if (x <= 0) return 0;
  const starts = [0, tops[0], tops[1], tops[2]];
  const bases = [0];
  for (let k = 1; k < 4; k++) bases.push(cents(bases[k - 1] + (starts[k] - starts[k - 1]) * RATES[k - 1]));
  const k = x > starts[3] ? 3 : x > starts[2] ? 2 : x > starts[1] ? 1 : 0;
  return bases[k] + (x - starts[k]) * RATES[k];
}

/** Line 10: the Tax Table (midpoint of the $100 row; $0-20 is 0) below `tableBelow`, the schedules above. */
export function mnTax(line9: number, status: MnStatus, rules: MnYearRules): number {
  const x = Math.max(0, line9);
  if (x < 20) return 0;
  if (x >= rules.tableBelow) return dollars(mnScheduleTax(x, rules.brackets[status]));
  const mid = x < 100 ? 60 : Math.floor(x / 100) * 100 + 50;
  return dollars(mnScheduleTax(mid, rules.brackets[status]));
}

/** Worksheet A / B for line 4 (and M1SA line 26, 2026: line 28): the reduction for AGI over the first threshold, at most 80% of `base`. */
export function mnLimitation(agi: number, mfs: boolean, base: number, lim: MnYearRules['limitation']): number {
  const first = mfs ? lim.first / 2 : lim.first;
  const second = mfs ? lim.second / 2 : lim.second;
  if (agi <= first) return 0;
  const s2 = agi > second ? second - first : agi - first;
  const s6 = s2 * 0.03 + Math.max(0, agi - second) * 0.10;
  return Math.min(s6, base * 0.80);
}

/** Worksheet for line 5: dependent exemptions after the phase-out (2% per $2,500 over the threshold, $1,250 MFS). */
export function mnExemptions(count: number, agi: number, status: MnStatus, rules: MnYearRules): number {
  const s3 = count * rules.exemption;
  const over = agi - rules.exemptionPhaseout[status];
  if (over <= 0) return s3;
  if (over > (status === 'mfs' ? 61250 : 122500)) return 0;
  const steps = Math.ceil(over / (status === 'mfs' ? 1250 : 2500));
  return s3 - s3 * steps * 0.02;
}

const M1M_TYPED: [string, string][] = [
  ['3', '3 Expenses attributable to income not taxed by Minnesota'], ['4', '4 Capital gain portion of a lump-sum distribution'],
  ['5', '5 Schedule M1HOME addition'], ['6', '6 Education savings account distributions used for K-12 tuition'], ['9', '9 Schedule M1NC addition'],
  ['13', '13 K-12 education expenses (subtraction)'], ['15', '15 Education savings plan contributions (Schedule M1529)'],
  ['16', '16 Age 65 or older / disabled subtraction (Schedule M1R)'], ['18', '18 Michigan / North Dakota reciprocity wages'],
  ['19', '19 Reservation income'], ['20', '20 Federal active-duty military pay'], ['21', '21 National Guard and reservists'],
  ['23', '23 Organ donor'], ['24', '24 Volunteer mileage'], ['26', '26 AmeriCorps education awards'], ['27', '27 First-time homebuyer account interest'],
  ['28', '28 Discharge of educational loans'], ['29', '29 Qualified public pension (Schedule M1QPEN)'], ['30', '30-37 Other subtractions'],
  ['39', '39 Schedule M1NC subtraction (2024: line 34)'],
];
const ADD_LINES = ['1', '2', '3', '4', '5', '6', '9'];

function computeMn(ctx: StateContext, rules: MnYearRules): StateComputation {
  const fed = ctx.federal;
  const input = ctx.input;
  const year = ctx.year;
  const fs = input.filingStatus;
  const st = mnStatus(fs);
  const joint = fs === 'married_joint';
  const mfs = st === 'mfs';
  const notes: string[] = [];
  const L: Record<string, number> = {};
  const M: Record<string, number> = {};
  const SA: Record<string, number> = {};
  const W: Record<string, number> = {};
  const C: Record<string, number> = {};
  const CD: Record<string, number> = {};
  const sources = input.otherIncome?.sources || [];
  const inc = fed.incomeLines || {};
  const facts = panelRows(ctx, 'mn-facts')[0] || {};
  const ageOf = (who: PersonRole) => ageAtEndOfYear((who === 'spouse' ? input.spouse : input.taxpayer)?.dateOfBirth, year);
  const people: PersonRole[] = joint ? ['taxpayer', 'spouse'] : ['taxpayer'];

  // ---- Line 1: federal adjusted gross income.
  L['1'] = dollars(federalAdjustedGrossIncomeOnForm(fed));
  const agi = L['1'];

  // ---- Schedule M1M additions: line 1 other-state municipal bond interest, line 2 exempt-interest dividends from funds
  // holding other states' bonds (less the Minnesota part of each, typed).
  const intExempt = sources.reduce((s, src) => s + (src.type === '1099-INT' ? pos(src.taxExemptInterest) : 0), 0);
  const divExempt = sources.reduce((s, src) => s + (src.type === '1099-DIV' ? pos(src.exemptInterestDividends) : 0), 0);
  M['1'] = dollars(Math.max(0, intExempt - pos(facts.mnBondInterest)));
  M['2'] = dollars(Math.max(0, divExempt - pos(facts.mnFundDividends)));
  const typed = panelRows(ctx, 'mn-m1m');
  const typedLine = (l: string) => dollars(typed.filter(r => String(r.line) === l).reduce((s, r) => s + pos(r.amount), 0));
  ['3', '4', '5', '6', '9'].forEach(l => { M[l] = typedLine(l); });
  // Line 4: "enter the capital gain from line 6 of federal Form 4972".
  M['4'] = M['4'] || dollars(lumpSumTotal(ctx, form => form.lines['6'] || 0, 'whole'));
  M['10'] = ADD_LINES.reduce((s, l) => s + M[l], 0);
  L['2'] = M['10'];
  L['3'] = L['1'] + L['2'];

  // ---- Line 4: standard deduction (table, dependent worksheet, Worksheet A/B) or Schedule M1SA, whichever is larger.
  const tpDep = !!(input.taxpayer?.canBeClaimedAsDependent || input.taxpayer?.claimedAsDependent);
  const spDep = joint && !!(input.spouse?.canBeClaimedAsDependent || input.spouse?.claimedAsDependent);
  const boxPeople: PersonRole[] = joint || (mfs && input.household?.spouseNoIncomeNotFiling) ? ['taxpayer', 'spouse'] : ['taxpayer'];
  const boxes = boxPeople.reduce((s, p) => {
    const info = p === 'spouse' ? input.spouse : input.taxpayer;
    return s + ((ageOf(p) ?? 0) >= 65 ? 1 : 0) + (info?.blind ? 1 : 0);
  }, 0);
  const perBox = joint || mfs || fs === 'qualifying_surviving_spouse' ? rules.additional.married : rules.additional.unmarried;
  let standard = rules.standard[st] + boxes * perBox;
  if (tpDep || spDep) {
    const earned = people.reduce((s, p) => s + Math.max(0, num(fed.personIncome?.[p]?.earnedIncome)), 0);
    const s1 = earned > 900 ? earned + rules.dependent.addition : rules.dependent.minimum;
    standard = Math.min(s1, rules.standard.single + boxes * perBox);
  }
  const spouseItemizes = mfs && (fed.itemizedCalc.standardDeductionRule === 'spouse_itemizes' || !!facts.spouseItemizesMn);
  if (spouseItemizes) standard = 0;
  W['4-table'] = dollars(standard);
  W['4-limit'] = dollars(mnLimitation(agi, mfs, W['4-table'], rules.limitation));
  const standardAllowed = W['4-table'] - W['4-limit'];
  // Schedule M1SA from the federal Schedule A entries (as if itemized): medical over 10% of line 1, real estate and
  // personal property taxes up to $10,000 ($5,000 MFS), no state income tax, interest, charity, casualty, other.
  const schA = fed.itemizedCalc.scheduleALines || {};
  const sa = panelRows(ctx, 'mn-m1sa')[0] || {};
  const isRenumbered = year >= 2026; // the 2026 schedule has the AGI on line 1 and new line numbers from there on
  const medicalExpenses = dollars(pos(schA['1']));
  const tenPercentOfAgi = dollars(Math.max(0, agi) * 0.10);
  const medicalDeduction = Math.max(0, medicalExpenses - tenPercentOfAgi);
  if (isRenumbered) { SA['1'] = Math.max(0, agi); SA['2'] = medicalExpenses; } else { SA['1'] = medicalExpenses; SA['2'] = Math.max(0, agi); }
  SA['3'] = tenPercentOfAgi;
  SA['4'] = medicalDeduction;
  SA['5'] = dollars(pos(schA['5b']));
  SA['6'] = dollars(pos(schA['5c']));
  SA['7'] = SA['5'] + SA['6'];
  SA['8'] = Math.min(SA['7'], mfs ? 5000 : 10000);
  SA['9'] = dollars(pos(sa.otherTaxes));
  SA['10'] = SA['8'] + SA['9'];
  // Lines 11 and 12 are federal lines 8a and 8b; the schedule has no line for mortgage insurance premiums (federal line 8d,
  // which has an amount from 2026).
  SA['11'] = dollars(Math.max(0, pos(schA['8e']) - pos(schA['8d'])));
  SA['13'] = dollars(pos(schA['9']));
  SA['14'] = SA['11'] + SA['13'];
  // Line 18: contributions before any floor. From 2026 lines 19-21 take off 1% of line 1 (the federal floor is 0.5%).
  SA['18'] = dollars(year >= 2026 ? pos(fed.itemizedCalc.charityWorksheet?.deduction ?? schA['14']) : pos(schA['14']));
  let charitableDeduction = SA['18'];
  if (isRenumbered) {
    SA['19'] = dollars(Math.max(0, SA['1']) * 0.01);
    charitableDeduction = Math.max(0, SA['18'] - SA['19']);
    SA['21'] = charitableDeduction;
  }
  // Schedule M1CAT: every casualty or theft loss, $100 an event, 10% of Form M1 line 1; no qualified disaster rule.
  const casualtyLoss = dollars(personalCasualtyLossWithoutFederalLimits(ctx, agi));
  const employeeExpenses = dollars(pos(sa.employeeExpenses));
  const twoPercentOfAgi = dollars(Math.max(0, agi) * 0.02);
  const employeeExpenseDeduction = Math.max(0, employeeExpenses - twoPercentOfAgi);
  // Line 24 (2026: 26), "You may deduct only these expenses": gambling losses, impairment-related work expenses and claim
  // of right repayments are listed; a casualty loss on income-producing property is not.
  const federalOther = otherFederalItemizedDeductions(ctx);
  const besideTyped = federalLossesBesideTypedAmount(dollars(federalOther.impairmentRelatedWorkExpenses + federalOther.socialSecurityRepayment), dollars(pos(sa.otherMiscellaneous)), sa.federalLossesInTypedAmount, `Schedule M1SA line ${isRenumbered ? '26' : '24'}`);
  notes.push(...besideTyped.notes);
  const otherMiscellaneousDeductions = dollars(pos(schA['16']) + pos(sa.otherMiscellaneous)) + besideTyped.amount;
  const totalBeforeLimitation = medicalDeduction + SA['10'] + SA['14'] + charitableDeduction + casualtyLoss + employeeExpenseDeduction + otherMiscellaneousDeductions;
  const limitation = dollars(mnLimitation(agi, mfs, Math.max(0, totalBeforeLimitation - medicalDeduction - SA['13'] - casualtyLoss), rules.limitation));
  const itemizedDeductions = totalBeforeLimitation - limitation;
  if (isRenumbered) {
    Object.assign(SA, {
      '22': casualtyLoss, '23': employeeExpenses, '24': twoPercentOfAgi, '25': employeeExpenseDeduction,
      '26': otherMiscellaneousDeductions, '27': totalBeforeLimitation, '28': limitation, '29': itemizedDeductions,
    });
  } else {
    Object.assign(SA, {
      '19': casualtyLoss, '20': employeeExpenses, '21': Math.max(0, agi), '22': twoPercentOfAgi, '23': employeeExpenseDeduction,
      '24': otherMiscellaneousDeductions, '25': totalBeforeLimitation, '26': limitation, '27': itemizedDeductions,
    });
  }
  const choice = String(sa.choice || 'auto');
  const itemize = choice === 'itemized' || (choice !== 'standard' && itemizedDeductions > standardAllowed) || spouseItemizes;
  L['4'] = itemize ? itemizedDeductions : standardAllowed;
  L['4-itemized'] = itemize ? 1 : 0;

  // ---- Line 5: dependent exemptions (Worksheet for line 5); none for a filer who can be claimed as a dependent.
  const depCount = fed.dependentsCalc.fromList ? fed.dependentsCalc.people.filter(p => p.dependent).length
    : pos(input.dependents?.childrenCount) + pos(input.dependents?.otherDependentsCount);
  L['5-count'] = tpDep ? 0 : depCount;
  L['5'] = dollars(mnExemptions(L['5-count'], agi, st, rules));
  // ---- Line 6: state income tax refund (federal Schedule 1 line 1).
  L['6'] = dollars(pos(fed.recoveries?.scheduleLine1));

  // ---- Schedule M1M subtractions.
  // Line 11: charitable contributions of a filer who does not file M1SA: 50% of contributions over $500.
  M['11'] = itemize ? 0 : Math.max(0, dollars((SA['18'] - 500) * 0.5));
  // Line 12: social security subtraction (Worksheet for line 12).
  const ssKey: 'single' | 'mfj' | 'mfs' = st === 'hoh' ? 'single' : st;
  const ss6b = dollars(pos(inc['6b'] ?? fed.socialSecurity?.taxable));
  const tier1 = dollars(pos(facts.tier1Railroad));
  if (ss6b > 0 && agi < rules.socialSecurity.full[ssKey]) M['12'] = ss6b;
  else if (ss6b > 0) {
    const s3 = agi - rules.socialSecurity.full[ssKey];
    const s4 = Math.min(10, Math.ceil(s3 / (mfs ? 2000 : 4000)));
    const s8 = Math.max(0, ss6b - ss6b * s4 * 0.1);
    const s15 = dollars(pos(inc['9'])) - ss6b + dollars(pos(inc['6a'])) * 0.5 + dollars(pos(inc['2a']));
    const s18 = Math.max(0, dollars(num(fed.adjustmentsCalc.result)) - dollars(pos(fed.schedule1Adjustments?.studentLoanInterest)));
    const s19 = Math.max(0, s15 - s18);
    const s24 = Math.max(0, rules.socialSecurity.step23[ssKey] - Math.max(0, s19 - rules.socialSecurity.step20[ssKey]) * 0.2);
    const s28 = Math.min(s24, Math.max(0, ss6b - tier1));
    const s29 = Math.max(0, s8 - tier1);
    M['12'] = dollars(Math.max(s28, s29));
  } else M['12'] = 0;
  // Line 14: interest on U.S. bonds (1099-INT box 3, and the part of fund dividends from U.S. bonds, typed).
  M['14'] = dollars(sources.reduce((s, src) => s + (src.type === '1099-INT' ? pos(src.treasuryInterest) : 0), 0) + pos(facts.usObligationDividends));
  // Lines 17 and 25: railroad retirement and military retirement pay (1099-Rs the user marks).
  const retire = panelRows(ctx, 'mn-retirement');
  const distributions = fed.retirementDistributions || [];
  const marked = (kind: string) => retire.filter(r => String(r.kind) === kind)
    .reduce((s, r) => s + pos(distributions.find(d => String(d.id) === String(r.sourceId))?.taxable), 0);
  M['17'] = dollars(marked('railroad') + tier1);
  M['25'] = dollars(marked('military'));
  M1M_TYPED.forEach(([l]) => { if (!ADD_LINES.includes(l)) M[l] = (M[l] || 0) + typedLine(l); });
  // Line 28: from 2026 a student loan discharge that would have qualified under section 9675 of P.L. 117-2 is subtracted
  // (Minn. Stat. 290.0132 subd. 24). That section covered private lenders too, but not a loan canceled for work for the lender.
  if (year >= 2026 && !M['28']) M['28'] = dollars(studentLoanDebtTaxedFederally(ctx));
  const subtractionLines = Object.keys(M).filter(k => Number(k) >= 11 && k !== rules.m1mTotal);
  M[rules.m1mTotal] = subtractionLines.reduce((s, k) => s + M[k], 0);
  L['7'] = M[rules.m1mTotal];
  L['8'] = L['4'] + L['5'] + L['6'] + L['7'];
  L['9'] = Math.max(0, L['3'] - L['8']);
  L['10'] = mnTax(L['9'], st, rules);
  L['11'] = dollars(pos(facts.amt));
  L['12'] = L['10'] + L['11'];
  L['13'] = L['12'];
  // Schedule M1LS: five times the tax for single persons on a fifth of Form 4972 line 19, less the same on line 22. Line 2:
  // the part of the age 65 or disabled subtraction (Schedule M1R) that the income left unused.
  const typedOtherTaxes = pos(facts.otherTaxes);
  let lumpSumTax = 0;
  if (addsFederalAmountBesideTyped(typedOtherTaxes, facts.lumpSumInTypedAmount) && ctx.residency !== 'nonresident') {
    let unusedSubtraction = L['3'] <= 0 ? num(M['16']) : L['3'] - L['8'] <= 0 ? Math.min(L['8'] - L['3'], num(M['16'])) : 0;
    lumpSumForms(ctx).filter(form => form.usesTenYearOption && shareOfLumpSumReceivedAsResident(ctx, form) > 0).forEach(form => {
      const averaged = dollars(num(form.lines['19']));
      const subtracted = Math.min(averaged, unusedSubtraction);
      unusedSubtraction -= subtracted;
      const taxOnFiveParts = (amount: number) => 5 * mnTax(dollars(amount * 0.2), 'single', rules);
      const tax = taxOnFiveParts(averaged - subtracted) - (form.lines['22'] ? taxOnFiveParts(dollars(form.lines['22'])) : 0);
      lumpSumTax += dollars(Math.max(0, tax) * form.shareOfDistribution);
    });
  }
  L['M1LS-11'] = lumpSumTax;
  L['14a'] = dollars(typedOtherTaxes) + lumpSumTax;
  L['14b'] = 0;
  L['15'] = L['13'] + L['14a'] + L['14b'];

  // ---- Line 16: nonrefundable credits (Schedule M1C), the credit for tax paid to other states (M1C line 3: Schedules
  // M1CR and M1RCR line 7) included. M1CR line 4 is Form M1 line 13 less M1C lines 1-2 and 4-9 (the typed credits);
  // line 2 is the Worksheet for Line 2: line 1 plus Schedule M1M lines 1 and 2, less M1M line 14 (U.S. bond interest).
  // Only a full-year resident takes it here: the part-year return calls the schedule itself.
  const credits = panelRows(ctx, 'mn-credits')[0] || {};
  const m1cOther = dollars(pos(credits.marriageCredit) + pos(credits.otherNonrefundable));
  const crHome: OtherStateCreditHome = { tax: Math.max(0, L['13'] - m1cOther), income: L['1'] + M['1'] + M['2'] - M['14'] };
  const osc: OtherStateCreditResult = ctx.residency === 'resident' ? mnScheduleM1cr(ctx, crHome) : { total: 0, credited: [], lines: {}, notes: [] };
  const m1c = dollars(osc.total) + m1cOther;
  L['16'] = Math.min(L['15'], m1c);
  notes.push(...osc.notes);
  L['17'] = L['15'] - L['16'];
  L['18'] = dollars(pos(credits.nongameWildlife));
  L['19'] = L['17'] + L['18'];

  // ---- Schedule M1REF line 1: child and dependent care credit (Schedule M1CD): the federal Form 2441 line 6 amount, the
  // decimal from Table 3 by federal AGI, phased out at 5% above the threshold (not married filing separately).
  const f2441 = fed.creditsCalc.form2441 || {};
  const carePersons = pos(fed.dependentsCalc.careQualifyingPersons);
  if ((!mfs || credits.mfsCareQualifies) && carePersons > 0) {
    CD['4'] = dollars(pos(f2441['6']));
    CD['5'] = agi;
    CD['6'] = Math.round((agi <= 15000 ? 0.35 : Math.max(0.20, 0.35 - Math.ceil((agi - 15000) / 2000) * 0.01)) * 100) / 100;
    CD['7'] = dollars(CD['4'] * CD['6']);
    CD['8'] = agi > rules.childCareThreshold ? Math.max(0, dollars((carePersons >= 2 ? 1200 : 600) - (agi - rules.childCareThreshold) * 0.05)) : CD['7'];
    CD['9'] = Math.min(CD['7'], CD['8']);
  } else CD['9'] = 0;
  // ---- M1REF line 2: Child Tax Credit and Working Family Credit (Schedule M1CWFC). Qualifying children (under 18) and
  // qualifying older children are taken from the federal EIC qualifying-child test (Schedule M1DQC uses it).
  const depPeople = fed.dependentsCalc.people || [];
  const ctcKids = depPeople.filter(p => p.eicQualifyingChild && p.age !== null && (p.age as number) < 18).length;
  const olderKids = depPeople.filter(p => p.eicQualifyingChild && p.age !== null && (p.age as number) >= 18).length;
  const cwfcEligible = !tpDep && (!mfs || !!credits.mfsCwfcException) && (ctcKids + olderKids > 0 || people.some(p => { const a = ageOf(p); return a === null || (a >= 19 && a <= 64); }));
  const earnedTotal = people.reduce((s, p) => s + Math.max(0, num(fed.personIncome?.[p]?.earnedIncome)), 0);
  C['1'] = agi;
  C['2'] = dollars(earnedTotal);
  C['3'] = Math.min(C['2'], rules.cwfc.earnedCap);
  C['4'] = dollars(C['3'] * 0.04);
  C['5'] = olderKids > 0 ? rules.cwfc.olderChild[Math.min(3, olderKids) - 1] : 0;
  C['6'] = C['4'] + C['5'];
  C['7'] = ctcKids;
  C['8'] = ctcKids * rules.cwfc.perChild;
  C['9'] = C['6'] + C['8'];
  C['10'] = Math.max(C['1'], C['2']);
  C['11'] = joint ? rules.cwfc.threshold.mfj : rules.cwfc.threshold.other;
  C['12'] = Math.max(0, C['10'] - C['11']);
  C['13'] = C['5'] > 0 && C['8'] === 0 ? 9 : 12;
  C['14'] = dollars(C['12'] * C['13'] / 100);
  C['15'] = cwfcEligible ? Math.max(0, C['9'] - C['14']) : 0;
  if (!fed.dependentsCalc.fromList && pos(input.dependents?.childrenCount) > 0) notes.push('The Minnesota Child Tax Credit needs each child\'s date of birth (dependents list): children entered only as a count were not counted.');
  const ref: Record<string, number> = {
    '1': CD['9'], '2': C['15'], '3': dollars(pos(credits.k12Credit)), '4': dollars(pos(credits.rentersCredit)),
    '6': dollars(osc.lines['RCR-11'] || 0), other: dollars(pos(credits.otherRefundable)),
  };
  ref.total = ref['1'] + ref['2'] + ref['3'] + ref['4'] + ref['6'] + ref.other;
  L['22'] = ref.total;

  // ---- Payments, lines 20-30.
  const wh = stateWithholding(ctx);
  L['20'] = dollars(wh.amount);
  const paid = paymentsFromPanel(ctx, { estimated: '21', priorYearOverpayment: '21', extension: '21' });
  L['21'] = dollars(paid.reduce((s, p) => s + p.amount, 0));
  L['23'] = L['20'] + L['21'] + L['22'];
  L['24'] = Math.max(0, L['23'] - L['19']);
  L['26'] = Math.max(0, L['19'] - L['23']);
  L['30'] = Math.min(L['24'], dollars(pos(credits.applyToNextYear)));
  L['29'] = L['24'] - L['30'];

  // ---- Filing requirement (instructions p. 6): gross income at least the standard deduction for the status.
  if (pos(fed.grossIncomeCalc.result) < rules.standard[st] && L['20'] + L['21'] === 0 && ref.total === 0) {
    notes.push(`Gross income is under the Minnesota standard deduction ($${rules.standard[st]}): a Minnesota return is not required unless you claim a refund or credit.`);
  }
  if (people.some(p => ageOf(p) === null)) notes.push('A date of birth is missing: the additional standard deduction for 65 or older and the working family credit age test assume under 65.');
  rules.provisional.forEach(n => notes.push(n));

  const lines: Record<string, number> = { ...L };
  Object.entries(M).forEach(([k, v]) => { lines[`M1M-${k}`] = v; });
  Object.entries(SA).forEach(([k, v]) => { lines[`SA-${k}`] = v; });
  Object.entries(W).forEach(([k, v]) => { lines[`W${k}`] = v; });
  Object.entries(C).forEach(([k, v]) => { lines[`CWFC-${k}`] = v; });
  Object.entries(CD).forEach(([k, v]) => { lines[`CD-${k}`] = k === '6' ? Math.round(v * 100) : v; });
  lines[`REF-1`] = ref['1'];
  lines[`REF-2`] = ref['2'];
  lines[`REF-6`] = ref['6'];
  lines[`REF-${rules.refTotal}`] = ref.total;
  Object.assign(lines, osc.lines);

  const cr: StateCredit[] = [
    { id: 'other_states', line: '16', label: 'Credit for tax paid to other states (Schedules M1CR and M1RCR, M1C line 3)', amount: Math.min(dollars(osc.total), L['15']), refundable: false },
    { id: 'm1c_other', line: '16', label: 'Marriage credit and other nonrefundable credits (Schedules M1MA, M1C)', amount: L['16'] - Math.min(dollars(osc.total), L['15']), refundable: false },
    { id: 'child_care', line: '22', label: 'Child and dependent care credit (Schedule M1CD)', amount: ref['1'], refundable: true },
    { id: 'cwfc', line: '22', label: 'Child Tax Credit and Working Family Credit (Schedule M1CWFC)', amount: ref['2'], refundable: true },
    { id: 'wisconsin_refundable', line: '22', label: 'Credit for tax paid to Wisconsin on wages (Schedule M1RCR line 11, M1REF line 6)', amount: ref['6'], refundable: true },
    { id: 'm1ref_other', line: '22', label: 'K-12 education, renter\'s and other refundable credits (Schedule M1REF)', amount: ref['3'] + ref['4'] + ref.other, refundable: true },
  ].filter(c => c.amount > 0);
  const payments: StatePayment[] = [];
  if (L['20'] > 0) payments.push({ id: 'withholding', line: '20', label: 'Minnesota income tax withheld', amount: L['20'], sourceIds: wh.sourceIds });
  paid.forEach(p => payments.push({ ...p, amount: dollars(p.amount), line: '21' }));
  const otherTaxes: StateLine[] = [];
  if (L['11']) otherTaxes.push({ line: '11', label: 'Alternative minimum tax (Schedule M1MT)', amount: L['11'] });
  if (L['14a']) otherTaxes.push({ line: '14a', label: 'Other taxes (recapture, lump-sum, net investment income)', amount: L['14a'] });
  if (L['18']) otherTaxes.push({ line: '18', label: 'Nongame Wildlife Fund contribution', amount: L['18'] });

  const step = (l: string, label: string): StateLine => ({ line: l, label, amount: L[l] });
  return {
    filingStatus: { single: '1', mfj: fs === 'qualifying_surviving_spouse' ? '5' : '2', mfs: '3', hoh: '4' }[st],
    filingStatusLabel: { single: 'Single', mfj: fs === 'qualifying_surviving_spouse' ? 'Qualifying surviving spouse' : 'Married filing jointly', mfs: 'Married filing separately', hoh: 'Head of household' }[st],
    startingPoint: { label: 'Form M1 line 1: federal adjusted gross income', amount: L['1'] },
    stateIncome: L['3'] - L['6'] - L['7'],
    deductions: L['4'],
    exemptions: L['5'],
    taxableIncome: L['9'],
    taxBeforeCredits: L['10'],
    credits: cr,
    otherTaxes,
    payments,
    lines,
    steps: [step('1', 'Federal adjusted gross income'), step('2', 'Additions (Schedule M1M)'), step('4', itemize ? 'Itemized deductions (Schedule M1SA)' : 'Standard deduction'),
      step('5', 'Dependent exemptions'), step('6', 'State income tax refund'), step('7', 'Subtractions (Schedule M1M)'), step('9', 'Minnesota taxable income'),
      step('10', 'Tax'), step('16', 'Nonrefundable credits'), step('19', 'Total tax'), step('23', 'Payments and refundable credits'), step('24', 'Refund'), step('26', 'Amount you owe')],
    notes,
    creditedStates: osc.credited,
    // For another state's credit: M1CR line 2 (the income Minnesota's tax is imposed on) and the tax after the M1C
    // credits other than the credit for tax paid to other states.
    creditBase: { income: crHome.income, tax: crHome.tax },
  };
}

/**
 * Part-year resident (WP-M1): Form M1 with Schedule M1NR. Sources, read 2026-12-02 on revenue.state.mn.us:
 * Schedule M1NR 2024 (2025-11/m1nr-24.pdf) and 2025 (2026-07/m1nr-25.pdf) with their instructions (same lines both
 * years); Form M1 2025 line 13 and the M1 instructions 2024, 2025 and 2026 (line 13); Schedule M1CWFC 2024 and 2025
 * (line 16, Worksheet for Line 16); Schedule M1CD 2025 (lines 10-13). 2026 uses the 2025 schedule's lines (the 2026 M1
 * instructions keep line 13 as it was; the 2026 M1NR was not read).
 *
 * Lines 1-15 and 16-27 have Column A (total) and Column B (Minnesota portion: received while a resident, plus
 * Minnesota-source income while not). Line 28 = 15B - 27B (0 below the filing threshold), line 29 = 15A - 27A, line 30
 * = 28 / 29 to five places (1.0 when 28 is more than 29, 0 when 28 is zero), line 32 = line 30 x Form M1 line 12 (the
 * tax on all income as a full-year resident) to Form M1 line 13. Refundable credits: M1CWFC line 16 = line 15 x M1NR
 * line 30; M1CD line 13 = line 9 x the Minnesota share of earned income (lines 10-12).
 *
 * Full-year nonresidents (WP-M2) file the same Schedule M1NR (2024 and 2025 instructions, read 2026-12-03): Column B is
 * Minnesota-source income, line 20 is zero in both columns ("Nonresidents: Enter zero on line 20, columns A and B"),
 * M1CWFC lines 15 and 16 are 0 ("If you are a full-year nonresident, you are not eligible"), M1CD lines 10-13 apply
 * ("If you are a part-year or nonresident, you may be eligible ... based on your percentage of earned income taxable to
 * Minnesota"), and there is no credit for tax paid to other states (M1CR: a full- or part-year resident only).
 */
function computeMnPartYear(ctx: StateContext, rules: MnYearRules): StateComputation {
  const nr = ctx.residency === 'nonresident';
  const py = nr ? ctx.nonresident! : ctx.partYear!;
  const fed = ctx.federal;
  const input = ctx.input;
  const full = computeMn(ctx, rules);
  const F = full.lines;
  const L: Record<string, number> = {};
  const NR: Record<string, number> = {};
  const notes = full.notes.slice();
  const col = (k: string) => py.lines[k] || { federal: 0, resident: 0, sourced: 0, state: 0, basis: 'days' as const };
  const share = (...keys: string[]) => {
    const fedT = keys.reduce((t, k) => t + col(k).federal, 0);
    return fedT ? Math.min(1, Math.max(0, keys.reduce((t, k) => t + col(k).state, 0) / fedT)) : py.dayShare;
  };
  const both = (line: string, keys: string[]) => {
    NR[`${line}A`] = dollars(keys.reduce((t, k) => t + col(k).federal, 0));
    NR[`${line}B`] = dollars(keys.reduce((t, k) => t + col(k).state, 0));
  };

  // ---- Lines 1-8: federal income lines.
  both('1', ['1z']);
  both('2', ['2b', '3b']);
  // Line 2, Column B: "Do not include any interest or mutual fund dividends you received from U.S. bonds" (the part of
  // Schedule M1M line 14 within the Minnesota column). Column A subtracts all of line 14 on line 25.
  const usBondB = dollars(num(F['M1M-14']) * share('2b', '3b'));
  NR['2B'] = Math.max(0, NR['2B'] - usBondB);
  both('3', ['s1-3']);
  both('4', ['7']);
  // "Do not enter a capital loss that exceeds the loss claimed in column A."
  if (NR['4A'] < 0) NR['4B'] = Math.max(NR['4A'], NR['4B']);
  both('5', ['4b', '5b']);
  both('6', ['s1-5']);
  both('7', ['s1-6']);
  both('8', ['6b', 's1-1', 's1-2a', 's1-4', 's1-7', 's1-8a', 's1-8b', 's1-8p', 's1-8z']);
  // Line 9: other states' bond interest and dividends (Schedule M1M lines 1 and 2), Column B "received while a
  // Minnesota resident": split by days of residence (the split does not carry tax-exempt interest).
  NR['9A'] = num(F['M1M-1']) + num(F['M1M-2']);
  NR['9B'] = dollars(NR['9A'] * py.dayShare);
  // Lines 10-12 (Schedule M1MB, M1REF line 10) are not modeled. Line 13: Schedule M1M line 3; line 14: Schedule M1NC
  // (the typed M1M line 9 amount). Column B by days of residence.
  ['10', '11', '12'].forEach(l => { NR[`${l}A`] = 0; NR[`${l}B`] = 0; });
  NR['13A'] = num(F['M1M-3']);
  NR['13B'] = dollars(NR['13A'] * py.dayShare);
  NR['14A'] = num(F['M1M-9']);
  NR['14B'] = dollars(NR['14A'] * py.dayShare);
  const inc = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13', '14'];
  NR['15A'] = inc.reduce((t, l) => t + NR[`${l}A`], 0);
  NR['15B'] = inc.reduce((t, l) => t + NR[`${l}B`], 0);

  // ---- Lines 16-27: adjustments. Column A is the federal Schedule 1 Part II line except line 20 (the resident part in
  // both columns) and line 25 (Schedule M1M lines 14 and 22).
  const sa = fed.schedule1Adjustments;
  let restA = dollars(num(col('adj').federal));
  const takeA = (v: number) => { const x = Math.min(Math.max(0, restA), dollars(pos(v))); restA -= x; return x; };
  const earnedShare = share('1z', 's1-3', 's1-6');
  const seShare = share('s1-3', 's1-6');
  const iraDed = (sa?.ira?.persons || []).reduce((t, p) => t + pos(p?.deduction), 0);
  const seRet = takeA(num(sa?.seRetirement?.deduction));
  const ira = takeA(iraDed);
  NR['17A'] = seRet + ira;
  // Qualified plans by the step 3 self-employment share; IRA by the Minnesota share of earned income.
  NR['17B'] = Math.min(NR['17A'], dollars(seRet * seShare + ira * earnedShare));
  NR['18A'] = takeA(num(sa?.hsa?.deduction));
  NR['18B'] = Math.min(NR['18A'], dollars(NR['18A'] * earnedShare));
  // Worksheet for line 19: Schedule SE line 3 allocable to Minnesota over the total (steps 1-5), and the self-employed
  // health insurance deduction by the same share (steps 6-10; the split has no separate health insurance basis).
  const seTax = takeA(pos(fed.otherTaxesCalc?.selfEmploymentTax) / 2);
  const seHealth = takeA(pos(input.adjustments?.seHealthInsurance));
  NR['19A'] = seTax + seHealth;
  NR['19B'] = Math.min(NR['19A'], dollars(NR['19A'] * seShare));
  // Line 20: "Part-year residents: ... enter the same total on line 20, columns A and B": student loan interest paid
  // while a Minnesota resident (by days of residence here). "Nonresidents: Enter zero on line 20, columns A and B."
  const sli = takeA(num(sa?.studentLoanInterest));
  NR['20A'] = nr ? 0 : dollars(sli * py.dayShare);
  NR['20B'] = NR['20A'];
  // Line 16 holds what is left of the federal adjustments (educator, business expenses, moving, alimony paid, penalty):
  // Column B by the line 15 ratio.
  const ratio15 = NR['15A'] > 0 ? Math.min(1, Math.max(0, NR['15B'] / NR['15A'])) : py.dayShare;
  NR['16A'] = Math.max(0, restA);
  NR['16B'] = dollars(NR['16A'] * ratio15);
  ['21', '22', '23', '24', '26'].forEach(l => { NR[`${l}A`] = 0; NR[`${l}B`] = 0; });
  // Line 25: "Net U.S. bond interest and active military pay ... (add lines 14 and 22 of Schedule M1M)"; Column B:
  // "not included in column B of lines 1 or 2. Do not subtract these amounts on line 27, column B."
  NR['25A'] = num(F['M1M-14']) + num(F['M1M-22']);
  NR['25B'] = 0;
  const adj = ['16', '17', '18', '19', '20', '21', '22', '23', '24', '25', '26'];
  NR['27A'] = adj.reduce((t, l) => t + NR[`${l}A`], 0);
  NR['27B'] = adj.reduce((t, l) => t + NR[`${l}B`], 0);

  // ---- Lines 28-32. "If your Minnesota gross income is below $14,950 [2024: $14,575] or the result is zero or less,
  // enter 0." Minnesota gross income is read here as line 15, Column B.
  const threshold = rules.standard.single;
  const belowThreshold = NR['15B'] < threshold;
  const nr28Full = Math.max(0, NR['15B'] - NR['27B']);
  NR['28'] = belowThreshold ? 0 : nr28Full;
  NR['29'] = NR['15A'] - NR['27A'];
  const ratioOf = (n: number, d: number) => (n <= 0 ? 0 : n > d ? 1 : Math.round((n / d) * 100000 + 1e-9) / 100000);
  const r30 = ratioOf(NR['28'], NR['29']);
  NR['30-x100000'] = Math.round(r30 * 100000);
  NR['31'] = F['12'];
  NR['32'] = dollars(NR['31'] * r30);

  // ---- Form M1 lines 12-19.
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'].forEach(l => { L[l] = F[l]; });
  L['13'] = NR['32'];
  L['13a'] = NR['28'];
  L['13b'] = NR['29'];
  L['14a'] = F['14a'];
  L['14b'] = F['14b'] || 0;
  L['15'] = L['13'] + L['14a'] + L['14b'];
  // Line 16: Schedule M1C. Line 3, the credit for tax paid to other states (M1CR / M1RCR, part-year residents only):
  // line 2 is M1NR lines 22B + 24B + 26B + 28 less lines 10B-14B (lines 10-12, 22, 24 and 26 are 0 here); line 4 is
  // Form M1 line 13 less M1C lines 1-2 and 4-9.
  const cr = panelRows(ctx, 'mn-credits')[0] || {};
  const m1cOther = dollars(pos(cr.marriageCredit) + pos(cr.otherNonrefundable));
  const crHome: OtherStateCreditHome = { tax: Math.max(0, L['13'] - m1cOther), income: NR['22B'] + NR['24B'] + NR['26B'] + NR['28'] - ['10', '11', '12', '13', '14'].reduce((t, l) => t + NR[`${l}B`], 0) };
  const osc: OtherStateCreditResult = nr ? { total: 0, credited: [], lines: {}, notes: [] } : mnScheduleM1cr(ctx, crHome, py);
  L['16'] = Math.min(L['15'], dollars(osc.total) + m1cOther);
  L['17'] = L['15'] - L['16'];
  L['18'] = F['18'];
  L['19'] = L['17'] + L['18'];

  // ---- Refundable credits (Schedule M1REF).
  // M1CWFC line 16: line 15 x M1NR line 30; below the filing threshold, the Worksheet for Line 16 (15B - 27B over line
  // 29, five places).
  const cwfcRatio = belowThreshold ? ratioOf(nr28Full, NR['29']) : r30;
  const C: Record<string, number> = {};
  C['15'] = num(F['CWFC-15']);
  C['16-x100000'] = Math.round(cwfcRatio * 100000);
  C['16'] = dollars(C['15'] * cwfcRatio);
  if (nr) { C['15'] = 0; C['16'] = 0; } // M1CWFC: "If you are a full-year nonresident, you are not eligible."
  // M1CD lines 10-13: earned income (both spouses if married), the part taxable to Minnesota, the ratio to five places.
  const CD: Record<string, number> = {};
  CD['9'] = num(F['CD-9']);
  const people: PersonRole[] = input.filingStatus === 'married_joint' ? ['taxpayer', 'spouse'] : ['taxpayer'];
  CD['10'] = dollars(people.reduce((t, p) => t + Math.max(0, num(fed.personIncome?.[p]?.earnedIncome)), 0));
  CD['11'] = dollars(CD['10'] * earnedShare);
  const r12 = CD['10'] > 0 ? Math.min(1, Math.round((CD['11'] / CD['10']) * 100000 + 1e-9) / 100000) : 0;
  CD['12-x100000'] = Math.round(r12 * 100000);
  CD['13'] = dollars(CD['9'] * r12);
  const k12 = dollars(pos(cr.k12Credit));
  const renter = dollars(pos(cr.rentersCredit));
  const otherRef = dollars(pos(cr.otherRefundable));
  const wiRef = dollars(osc.lines['RCR-11'] || 0);
  L['22'] = CD['13'] + C['16'] + k12 + renter + wiRef + otherRef;

  // ---- Payments.
  L['20'] = F['20'];
  L['21'] = F['21'];
  L['23'] = L['20'] + L['21'] + L['22'];
  L['24'] = Math.max(0, L['23'] - L['19']);
  L['26'] = Math.max(0, L['19'] - L['23']);
  L['30'] = Math.min(L['24'], dollars(pos(cr.applyToNextYear)));
  L['29'] = L['24'] - L['30'];

  // ---- Notes.
  if (nr) {
    notes.unshift(`Full-year nonresident: Schedule M1NR figures the tax on all your income as if you were a Minnesota resident (Form M1 line 12, ${F['12'].toLocaleString('en-US')}) and keeps the part your Minnesota-source income is of your total income (line 30, ${r30.toFixed(5)}).`);
    notes.push('Column B holds Minnesota-source income only: wages for work in Minnesota (W-2 state line), rent from Minnesota property, and items you assign to Minnesota. Interest, dividends, pensions and IRA distributions are not Minnesota income of a nonresident.');
    if (ctx.nonresident?.reciprocalWages) notes.push('Wages earned in Minnesota while a resident of Michigan or North Dakota are covered by reciprocity and left out of line 1, Column B (Form MWR). The agreement requires that you returned home at least once a month.');
    notes.push('A full-year nonresident cannot claim the Child Tax Credit and Working Family Credit (Schedule M1CWFC) or the credit for tax paid to other states (Schedule M1CR).');
  } else {
    notes.unshift(`Part-year resident (Minnesota ${py.label}): Schedule M1NR figures the tax on all your income as if you were a full-year resident (Form M1 line 12, ${F['12'].toLocaleString('en-US')}) and keeps the part your Minnesota income is of your total income (line 30, ${r30.toFixed(5)}).`);
    notes.push('Minnesota taxes income received while you were a Minnesota resident (Schedule M1NR, Column B). Items without a W-2 state line were split by days of residence: assign interest, dividends, gains and other items to the period in which you received them.');
  }
  if (belowThreshold) notes.push(`Your Minnesota income (Schedule M1NR line 15, Column B, read here as Minnesota gross income) is under $${threshold.toLocaleString('en-US')}: line 28 is 0, so no Minnesota tax; the Child and Working Family Credits use the Worksheet for Line 16.`);
  if (NR['9A'] || NR['13A'] || NR['14A']) notes.push('Schedule M1NR lines 9, 13 and 14 (other states\' bond interest, M1M line 3, M1NC) are split to Column B by days of residence: enter the part received while a Minnesota resident if it differs.');
  if (NR['16A']) notes.push('Schedule M1NR line 16 holds the federal adjustments without a line of their own here (educator and business expenses, moving, alimony paid, early withdrawal penalty): their Minnesota part is figured by the line 15 ratio. Alimony paid and the early withdrawal penalty belong to the resident period only (lines 20 and 21): adjust if that applies.');
  if (NR['20A']) notes.push('Schedule M1NR line 20: student loan interest paid while a Minnesota resident is figured by days of residence, in both columns.');
  if (usBondB) notes.push('U.S. bond interest (Schedule M1M line 14) is left out of Schedule M1NR line 2, Column B, and subtracted in Column A on line 25.');
  if (C['15']) notes.push(`Child and Working Family Credits: Schedule M1CWFC line 15 (${C['15'].toLocaleString('en-US')}) times the Minnesota ratio is line 16 (${C['16'].toLocaleString('en-US')}).`);
  if (CD['9']) notes.push('Child and dependent care credit: Schedule M1CD line 11 (earned income taxable to Minnesota) is your earned income times the Minnesota share of wages and self-employment income.');
  if (k12 || renter) notes.push(`K-12 education credit and renter's credit are taken as entered: enter the amounts figured for a ${nr ? 'nonresident' : 'part-year resident'} on Schedules M1ED and M1RENT.`);
  notes.push(...osc.notes);

  const lines: Record<string, number> = { ...F, ...L };
  Object.entries(NR).forEach(([k, v]) => { lines[`NR-${k}`] = v; });
  Object.entries(C).forEach(([k, v]) => { lines[`CWFC-${k}`] = v; });
  Object.entries(CD).forEach(([k, v]) => { lines[`CD-${k}`] = v; });
  Object.assign(lines, osc.lines);
  lines['REF-1'] = CD['13'];
  lines['REF-2'] = C['16'];
  lines['REF-6'] = wiRef;
  lines[`REF-${rules.refTotal}`] = L['22'];

  const oscAllowed = Math.min(dollars(osc.total), L['16']);
  const credits: StateCredit[] = [
    { id: 'other_states', line: '16', label: 'Credit for tax paid to other states (Schedules M1CR and M1RCR, part-year, M1C line 3)', amount: oscAllowed, refundable: false },
    { id: 'm1c_other', line: '16', label: 'Marriage credit and other nonrefundable credits (Schedules M1MA, M1C)', amount: L['16'] - oscAllowed, refundable: false },
    { id: 'child_care', line: '22', label: `Child and dependent care credit (Schedule M1CD line 13, ${nr ? 'nonresident' : 'part-year'})`, amount: CD['13'], refundable: true },
    { id: 'cwfc', line: '22', label: 'Child Tax Credit and Working Family Credit (Schedule M1CWFC line 16, part-year)', amount: C['16'], refundable: true },
    { id: 'wisconsin_refundable', line: '22', label: 'Credit for tax paid to Wisconsin on wages (Schedule M1RCR line 11, M1REF line 6)', amount: wiRef, refundable: true },
    { id: 'm1ref_other', line: '22', label: 'K-12 education, renter\'s and other refundable credits (Schedule M1REF)', amount: k12 + renter + otherRef, refundable: true },
  ].filter(c => c.amount > 0);
  const otherTaxes: StateLine[] = [];
  if (L['14a']) otherTaxes.push({ line: '14a', label: 'Other taxes (recapture, lump-sum, net investment income)', amount: L['14a'] });
  if (L['18']) otherTaxes.push({ line: '18', label: 'Nongame Wildlife Fund contribution', amount: L['18'] });
  const step = (l: string, label: string): StateLine => ({ line: l, label, amount: lines[l] || 0 });
  return {
    filingStatus: full.filingStatus,
    filingStatusLabel: full.filingStatusLabel,
    startingPoint: full.startingPoint,
    stateIncome: NR['28'],
    deductions: full.deductions,
    exemptions: full.exemptions,
    taxableIncome: L['9'],
    taxBeforeCredits: L['13'],
    credits,
    otherTaxes,
    payments: full.payments,
    lines,
    steps: [step('1', 'Federal adjusted gross income'), step('9', 'Minnesota taxable income (all income)'), step('12', 'Tax on all income'),
      step('NR-15B', 'Schedule M1NR line 15, Minnesota portion'), step('NR-28', 'Minnesota income (M1NR line 28)'), step('NR-29', 'Total income (M1NR line 29)'),
      step('NR-30-x100000', 'Minnesota ratio (x 100,000)'), step('13', 'Minnesota tax (M1NR line 32)'), step('16', 'Nonrefundable credits'),
      step('19', 'Total tax'), step('23', 'Payments and refundable credits'), step('24', 'Refund'), step('26', 'Amount you owe')],
    notes,
    creditedStates: osc.credited,
    // For another state's credit: the Minnesota income (M1CR line 2 as a part-year return defines it) and the tax after
    // the M1C credits other than the credit for tax paid to other states.
    creditBase: { income: crHome.income, tax: crHome.tax },
  };
}

const MN_RECIPROCAL = ['MI', 'ND'];
const ratio5 = (n: number, d: number) => (n <= 0 || d <= 0 ? 0 : n >= d ? 1 : Math.round((n / d) * 100000 + 1e-9) / 100000);

/**
 * WP-M2: Schedule M1CR, Credit for Income Tax Paid to Another State, one per state, and Schedule M1RCR, Credit for Tax
 * Paid to Wisconsin (2024, 2025 and 2026 schedules and instructions, read 2026-12-03 on revenue.state.mn.us; the three
 * years have the same lines). `home.tax` is line 4 (Form M1 line 13 less M1C lines 1-2 and 4-9), `home.income` line 2.
 *
 * Line 1: AGI received while a Minnesota resident and taxed by the other state (the residency split's income sourced to
 * that state during the Minnesota period, at most the income that state taxed; wages earned in Michigan or North
 * Dakota are left out: reciprocity). Line 3 = 1 / 2 to five places (1.00000 when line 1 is more). Line 5 = line 4 x
 * line 3. Line 6: the other state's tax before withholding. Full-year residents: line 7 = the smaller of 5 and 6.
 * Part-year residents: line 8 the income the other state taxed, line 9 = 1 / 8 to five places, line 10 = 6 x 9,
 * line 11 = the smaller of 5 and 10. Lines are `CR-<ST>-<n>` (ratios `CR-<ST>-3-x100000`).
 *
 * Wisconsin (M1RCR, lines `RCR-<n>`): lines 1-6 as M1CR (line 6 from Form 1NPR), line 7 = the smaller of 5 and 6
 * (part-year: the Worksheet for Line 7, the smaller of line 5 and line 6 x line 1 / Wisconsin income); line 8 = 6 - 7;
 * line 9 the wages in line 1; line 10 = 9 / 1 to five places; line 11 = 8 x 10, refundable on M1REF line 6 (part-year:
 * the Worksheet for Line 11, line 6 x line 9 / Wisconsin income, less line 7). Line 7 of every schedule goes on M1C
 * line 3.
 */
export function mnScheduleM1cr(ctx: StateContext, home: OtherStateCreditHome, py?: { label: string }): OtherStateCreditResult {
  const out: OtherStateCreditResult = { total: 0, credited: [], lines: {}, notes: [] };
  if (ctx.residency === 'nonresident' || home.tax <= 0) return out; // line 4: "If the result is zero or less, STOP HERE."
  const L = out.lines;
  const line2 = dollars(home.income);
  let recip = false;
  creditableReturns(ctx).forEach(r => {
    const base = otherStateBase(r);
    const by = sourcedWhileResident(ctx, r);
    let inc = num(by['11']);
    if (ctx.allocation && MN_RECIPROCAL.includes(r.state) && num(by['1z']) > 0) { inc -= num(by['1z']); recip = true; }
    const l1 = dollars(Math.max(0, Math.min(inc, base.income)));
    if (l1 <= 0) return;
    const l3 = ratio5(l1, line2);
    const l5 = dollars(home.tax * l3);
    const l6 = dollars(base.tax);
    const otherIncome = dollars(base.income);
    if (r.state === 'WI') {
      const k = 'RCR-';
      let l7: number;
      let l11: number;
      const l9 = dollars(Math.max(0, Math.min(l1, num(by['1z']))));
      if (py) {
        // Worksheets for Lines 7 and 11 (part-year residents): shares of the Wisconsin tax by Form 1NPR Wisconsin income.
        l7 = Math.max(0, Math.min(l5, otherIncome > 0 ? dollars(l6 * Math.min(1, l1 / otherIncome)) : l6));
        l11 = Math.max(0, (otherIncome > 0 ? dollars(l6 * Math.min(1, l9 / otherIncome)) : 0) - l7);
      } else {
        l7 = Math.min(l5, l6);
        l11 = dollars((l6 - l7) * ratio5(l9, l1));
      }
      Object.assign(L, { [`${k}1`]: l1, [`${k}2`]: line2, [`${k}3-x100000`]: Math.round(l3 * 100000), [`${k}4`]: home.tax, [`${k}5`]: l5, [`${k}6`]: l6, [`${k}7`]: l7, [`${k}8`]: l6 - l7, [`${k}9`]: l9, [`${k}10-x100000`]: Math.round(ratio5(l9, l1) * 100000), [`${k}11`]: l11 });
      out.credited.push({ fromState: r.state, sourceTaxPaid: l6, homeAttributableTax: l5, creditAllowed: l7 });
      out.total += l7;
      out.notes.push(`Credit for tax paid to Wisconsin (Schedule M1RCR): ${l7} on M1C line 3${l11 ? `, and ${l11} refundable on Schedule M1REF line 6 for the Wisconsin tax on wages above the Minnesota limit` : ''}.`);
      return;
    }
    const k = `CR-${r.state}-`;
    Object.assign(L, { [`${k}1`]: l1, [`${k}2`]: line2, [`${k}3-x100000`]: Math.round(l3 * 100000), [`${k}4`]: home.tax, [`${k}5`]: l5, [`${k}6`]: l6 });
    let allowed: number;
    if (py) {
      const l9 = ratio5(l1, otherIncome);
      const l10 = dollars(l6 * l9);
      allowed = Math.min(l5, l10);
      Object.assign(L, { [`${k}8`]: otherIncome, [`${k}9-x100000`]: Math.round(l9 * 100000), [`${k}10`]: l10, [`${k}11`]: allowed });
    } else {
      allowed = Math.min(l5, l6);
      L[`${k}7`] = allowed;
    }
    out.credited.push({ fromState: r.state, sourceTaxPaid: l6, homeAttributableTax: l5, creditAllowed: allowed });
    out.total += allowed;
  });
  const others = out.credited.filter(c => c.fromState !== 'WI');
  if (others.length) out.notes.push(`Credit for tax paid to other states (Schedule M1CR, one per state): ${others.map(c => `${c.fromState} ${c.creditAllowed}`).join(', ')}. Line 1 is the income of your Minnesota resident period sourced to and taxed by that state, and line 6 that state's tax as this app figures it: check them against your filed returns.`);
  if (recip) out.notes.push('Schedule M1CR line 1 leaves out wages earned in Michigan or North Dakota: under reciprocity those states refund their tax on them.');
  return out;
}

const PANELS: StatePanelDef[] = [
  {
    key: 'mn-facts', section: 'adjustments', title: 'Minnesota income facts',
    officialTitle: 'Form M1 lines 11, 14a • Schedule M1M lines 1, 2, 12, 14, 17',
    shortExplanation: 'Parts of your interest and dividends that Minnesota treats differently (Minnesota bonds are not added back; U.S. bond fund dividends are subtracted), Tier 1 railroad retirement benefits, the alternative minimum tax and other taxes figured on their own schedules.',
    ratingKey: 'adj-ira', size: 'lg',
    fields: [
      { key: 'mnBondInterest', label: 'Part of tax-exempt interest from Minnesota bonds', kind: 'money' },
      { key: 'mnFundDividends', label: 'Part of exempt-interest dividends from Minnesota bonds', kind: 'money' },
      { key: 'usObligationDividends', label: 'Part of fund dividends from U.S. bonds', kind: 'money' },
      { key: 'tier1Railroad', label: 'Tier 1 railroad retirement benefits included in taxable social security', kind: 'money' },
      { key: 'amt', label: 'Line 11: alternative minimum tax (Schedule M1MT)', kind: 'money' },
      { key: 'otherTaxes', label: 'Line 14a: other taxes (M1HOME, M1529, M1LS recapture; Schedule NIIT)', kind: 'money' },
      lumpSumInTypedAmountField('the other taxes you typed for line 14a'),
      { key: 'spouseItemizesMn', label: 'Married filing separately: my spouse itemizes on Schedule M1SA', kind: 'check' },
    ],
  },
  {
    key: 'mn-retirement', section: 'adjustments', title: 'Minnesota retirement subtractions (Schedule M1M lines 17, 25)',
    officialTitle: 'Schedule M1M lines 17 and 25',
    shortExplanation: 'Mark each 1099-R that is military retirement pay (subtracted in full) or railroad retirement (Railroad Retirement Board benefits are not taxed).',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add 1099-R',
    fields: [
      { key: 'sourceId', label: '1099-R (its number in the income list)', kind: 'number' },
      { key: 'kind', label: 'Minnesota treatment', kind: 'select', options: [['military', 'Military retirement pay'], ['railroad', 'Railroad retirement']] },
    ],
  },
  {
    key: 'mn-m1m', section: 'adjustments', title: 'Other Minnesota additions and subtractions (Schedule M1M)',
    officialTitle: 'Schedule M1M',
    shortExplanation: 'Lines the federal inputs do not hold, each as its schedule figures it (K-12 education expenses, 529 contributions, Schedule M1R, active-duty military pay, reciprocity wages, public pension, other).',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add Schedule M1M line',
    fields: [{ key: 'line', label: 'Schedule M1M line (2025 numbers)', kind: 'select', options: M1M_TYPED }, { key: 'amount', label: 'Amount', kind: 'money' }],
  },
  {
    key: 'mn-m1sa', section: 'itemized', title: 'Minnesota itemized deductions (Schedule M1SA)',
    officialTitle: 'Form M1 line 4 • Schedule M1SA',
    shortExplanation: 'Minnesota itemized deductions are figured from your federal Schedule A entries (medical over 10% of AGI, real estate and personal property taxes up to $10,000, no state income tax). Enter what the federal inputs do not hold.',
    ratingKey: 'itemized-mortgage', size: 'sm',
    fields: [
      { key: 'choice', label: 'Deduction', kind: 'select', options: [['auto', 'The larger one'], ['standard', 'Minnesota standard deduction'], ['itemized', 'Minnesota itemized deductions']] },
      { key: 'otherTaxes', label: 'Line 9: other taxes', kind: 'money' },
      { key: 'employeeExpenses', label: 'Line 20 (2026: line 23): unreimbursed employee expenses (Schedule M1UE)', kind: 'money' },
      { key: 'otherMiscellaneous', label: 'Line 24 (2026: line 26): other miscellaneous deductions (not gambling losses)', kind: 'money' },
      federalLossesInTypedAmountField('the other miscellaneous deductions'),
    ],
  },
  {
    key: 'mn-credits', section: 'credits', title: 'Minnesota credits',
    officialTitle: 'Form M1 lines 16, 18, 22, 30 • Schedules M1C, M1MA, M1REF',
    shortExplanation: 'Credits figured on schedules outside the app (marriage credit M1MA, other M1C credits, K-12 education credit M1ED, renter\'s credit M1RENT, other M1REF credits), the Nongame Wildlife Fund, and the part of a refund to apply to next year.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'marriageCredit', label: 'Marriage credit (Schedule M1MA)', kind: 'money' },
      { key: 'otherNonrefundable', label: 'Other nonrefundable credits (Schedule M1C)', kind: 'money' },
      { key: 'k12Credit', label: 'K-12 education credit (Schedule M1ED)', kind: 'money' },
      { key: 'rentersCredit', label: 'Renter\'s credit (Schedule M1RENT)', kind: 'money' },
      { key: 'otherRefundable', label: 'Other refundable credits (Schedule M1REF)', kind: 'money' },
      { key: 'mfsCareQualifies', label: 'Married filing separately: I meet the M1CD rules for married persons filing separately', kind: 'check' },
      { key: 'mfsCwfcException', label: 'Married filing separately: I meet the M1CWFC exception', kind: 'check' },
      { key: 'nongameWildlife', label: 'Line 18: Nongame Wildlife Fund contribution', kind: 'money' },
      { key: 'applyToNextYear', label: 'Line 30: part of the refund to apply to next year\'s estimated tax', kind: 'money' },
    ],
  },
  { ...paymentsPanel('MN'), title: 'MN estimated and other payments', officialTitle: 'Form M1 line 21' },
];

export const MN: StateModule<MnYearRules> = {
  code: 'MN',
  name: 'Minnesota',
  forms: { resident: 'Form M1', nonresident: 'Form M1 with Schedule M1NR' },
  years: MN_RULES,
  computeResident: computeMn,
  partYear: { method: 'income_ratio', form: 'Form M1 with Schedule M1NR (part-year resident)', compute: computeMnPartYear },
  nonresident: { method: 'income_ratio', form: 'Form M1 with Schedule M1NR (nonresident)', compute: computeMnPartYear },
  otherStateCredit: { form: 'Schedule M1CR (Schedule M1RCR for Wisconsin)', compute: (ctx, _rules, home) => mnScheduleM1cr(ctx, home, ctx.residency === 'part_year' ? ctx.partYear : undefined) },
  // Not used while `nonresident` is set. Pre-M2: Minnesota-source income less the year's standard deduction for the
  // status, on the year's schedule (the old table did the same with 2024 single-derived brackets for every year).
  legacyNonresidentTax: (sourced, status, rules) => {
    const st = mnStatus(status);
    const deduction = rules.standard[st];
    const taxable = Math.max(0, sourced - deduction);
    return { taxable, tax: Math.max(0, mnScheduleTax(taxable, rules.brackets[st])), deduction };
  },
  // 2024 and 2025 Form M1 instructions and Schedule M1NR instructions: "Minnesota has reciprocity agreements with
  // Michigan and North Dakota"; M1CR: no credit for Michigan or North Dakota tax on personal service income.
  treatmentOfFederalLossAmounts: {
    // Minn. Stat. 290.0131: the only change to the deduction is for 2018 to 2020 losses under the CARES Act; 290.095
    // is for corporations.
    netOperatingLoss: { kind: 'follows_federal' },
  },
  reciprocalWith: MN_RECIPROCAL,
  panels: PANELS,
};
