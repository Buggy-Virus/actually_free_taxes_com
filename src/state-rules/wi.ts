/**
 * Wisconsin (WP-S2): resident Form 1 for tax years 2024, 2025 and 2026, line by line, with Schedules SB, AD, WD, CS,
 * WI-2441 and the Form 1 schedules 1 (itemized deduction credit) and 2 (married couple credit).
 *
 * Sources, read 2026-11-30 on revenue.wi.gov (TaxForms<year>/...):
 * - Form 1 instructions 2024, 2025 and 2026 (<year>-Form1-Inst.pdf): Who Must File (p. 3), filing status (p. 13),
 *   rounding (p. 13), line instructions (pp. 13-34), Standard Deduction Table (pp. 35-37), Tax Table (pp. 38-43), Tax
 *   Computation Worksheet (p. 44). Form 1 (<year>-Form1f.pdf). Schedule SB, AD, WD, CS and WI-2441 instructions and forms.
 * - 2026 Form 1-ES instructions: the 2026 standard deduction schedules and tax rate schedules (they match the 2026 Form 1
 *   tables row by row).
 *
 * How the printed tables were read (every printed row was checked against these rules, 2024-2026):
 * - Tax Table (taxable income under $100,000): the rate schedule at the midpoint of each $100 row (rows $0-20, $20-40 and
 *   $40-100 at the bottom), rounded half up. $100,000 or more: the Tax Computation Worksheet, which is the schedule itself.
 * - Standard Deduction Table: the statutory formula at the midpoint of each $500 row (the first row ends at a year-specific
 *   amount, the last row at the point where the married-joint deduction reaches zero), rounded half up.
 * - School property tax credit tables: 12% of the property taxes, or of 20% (heat included) or 25% (heat not included) of
 *   the rent, at the midpoint of each $25 (taxes) or $100 (rent) row, rounded half up, up to $300.
 *
 * Wisconsin starts from federal AGI (line 1), adjusts it for the Internal Revenue Code as Wisconsin adopts it (Schedule I,
 * typed), adds Schedule AD and subtracts Schedule SB to reach Wisconsin income (line 7), subtracts a sliding standard
 * deduction and $700 / $250 exemptions, and taxes the result on four brackets. Itemized deductions give a 5% credit.
 *
 * Part-year residents (WP-M1) and full-year nonresidents (WP-M2) file Form 1NPR (`figureWiPartYear`). The credit for net
 * tax paid to another state: Schedule OS (`wiScheduleOs`, WP-M2), on Form 1 line 20 (2026: 21) and Form 1NPR line 50.
 * Left to other packages: the return itself (WP-O3).
 * Wisconsin has no local income tax.
 */
import type { BracketDef, FilingStatus, PersonRole, StudentLoanCancellationReason, TaxYear } from '../types.js';
import type { OtherStateCreditHome, OtherStateCreditResult, StateComputation, StateContext, StateCredit, StateLine, StateModule, StatePanelDef, StatePayment, StateYearRulesBase } from './types.js';
import { amountTypedOnFormLine, addsFederalAmountBesideTyped, bracketTax, creditableReturns, dollars, num, otherStateBase, panelRows, panelSum, paymentsFromPanel, paymentsPanel, pos, sourcedWhileResident, stateWithholding, federalAdjustedGrossIncomeOnForm } from './common.js';
import { federalNetOperatingLossAddBack } from './net-operating-loss.js';
import { lumpSumLineForFiler, lumpSumTaxedAmount, lumpSumTotal } from './lump-sum-distribution.js';
import { Form4972ForParticipant } from '../form4972.js';
import { STUDENT_LOAN_REASONS_OF_AMERICAN_RESCUE_PLAN, canceledDebtInTypedAmountField, mainHomeDebtLeftOutOnlyAsSuch, ofBothPeople, studentLoanDebtLeftOutFederally } from './canceled-debt.js';
import { ageAtEndOfYear } from '../household.js';
import { federalExcessBusinessLoss } from './excess-business-loss.js';
import { formRatio } from './residency.js';
import type { AllocationPart, PartYearInfo } from './residency.js';

const WIDOR = 'https://www.revenue.wi.gov';
const SRC = (year: number, file: string) => `${WIDOR}/TaxForms${year}/${year}-${file}.pdf`;

/** The three Wisconsin rate schedules: single and head of household share one. */
type WiSchedule = 'single' | 'mfj' | 'mfs';
/** Standard deduction columns. */
type WiColumn = 'single' | 'mfj' | 'mfs' | 'hoh';

export interface WiYearRules extends StateYearRulesBase {
  /** Tax Rate Schedules (Form 1-ES) / Tax Computation Worksheet: 3.5%, 4.4%, 5.3%, 7.65%. */
  brackets: Record<WiSchedule, BracketDef[]>;
  /**
   * Standard deduction formula (Form 1-ES schedules): `max` at low income, reduced by `rate` of Wisconsin income over
   * `start`; head of household loses 22.515% from the single start until it meets the single amount, then follows it.
   * `firstRowTop` and `tableEnd` are the Standard Deduction Table's first row end and last row end.
   */
  standard: { max: Record<WiColumn, number>; start: Record<WiSchedule, number>; firstRowTop: number; tableEnd: number };
  /** Standard Deduction Worksheet for Dependents: earned income plus $450, at least $1,300 (2024) or $1,350. */
  dependentWorksheet: { addition: number; minimum: number };
  /** Gross income filing requirement: [under 65, one 65 or older, both 65 or older]. */
  filingThreshold: Record<WiColumn, number[]>;
  /** Schedule SB line 8: per-student limit and the phase-out (federal AGI from `start` to `end`). */
  tuition: { perStudent: number; phase: Record<WiSchedule, [number, number]> };
  /** Schedule CS: limit per beneficiary (half for married filing separately). */
  collegeSavingsPerBeneficiary: number;
  /** Schedule SB line 20: adoption expenses per child. */
  adoptionPerChild: number;
  /** Schedule SB line 16 (2025 on): retirement income subtraction for age 67 or older, credits restricted. */
  retirement67: { perPerson: number; jointBoth: number } | null;
  /** Schedule SB: Form 1 line number of the $5,000 retirement income subtraction (16 in 2024, 17 from 2025). */
  retirement5000Line: string;
  /** Standard Deduction Worksheet minimum etc. are above; Line 15 (2026 on): stillborn child credit. */
  stillbornCredit: boolean;
  /** Schedule WI-2441 line 11 decimal table: the federal Form 2441 schedule of the year Wisconsin adopted. */
  careSchedule: 'tcja' | 'obbba';
  /** Figures not yet confirmed by a published form for the year. */
  provisional: string[];
}

const SCHED_SOURCES = (y: number) => [SRC(y, 'Form1-Inst'), SRC(y, 'Form1f'), SRC(y, 'ScheduleSB-Inst'), SRC(y, 'ScheduleAD-Inst'),
  SRC(y, 'ScheduleWD-Inst'), SRC(y, 'ScheduleCS-Inst')];

const brackets = (b1: number, b2: number, b3: number): BracketDef[] => [
  { rate: 0.035, min: 0, max: b1 }, { rate: 0.044, min: b1, max: b2 }, { rate: 0.053, min: b2, max: b3 }, { rate: 0.0765, min: b3, max: Infinity },
];

export const WI_RULES: Partial<Record<TaxYear, WiYearRules>> = {
  2024: {
    sources: [...SCHED_SOURCES(2024), SRC(2024, 'ScheduleWI-2441')],
    // 2024 Tax Computation Worksheet (p. 44): 7.65% from $315,310 / $420,420 / $210,210; every Tax Table row matches.
    brackets: { single: brackets(14320, 28640, 315310), mfj: brackets(19090, 38190, 420420), mfs: brackets(9550, 19090, 210210) },
    // 2024 Standard Deduction Table (pp. 35-37): first row $0-13,000, last row ends $151,344 ("151,344 or over 0").
    standard: { max: { single: 13230, mfj: 24490, mfs: 11630, hoh: 17090 }, start: { single: 19070, mfj: 27520, mfs: 13060 }, firstRowTop: 13000, tableEnd: 151344 },
    dependentWorksheet: { addition: 450, minimum: 1300 },
    filingThreshold: { single: [13930, 14180, 14180], mfj: [25890, 26140, 26390], mfs: [12330, 12580, 12580], hoh: [17790, 18040, 18040] },
    // Schedule SB 2024 line 8: $7,333 per student; $67,760-81,320 single/HOH, $108,420-135,530 joint, $54,210-67,760 separate.
    tuition: { perStudent: 7333, phase: { single: [67760, 81320], mfj: [108420, 135530], mfs: [54210, 67760] } },
    collegeSavingsPerBeneficiary: 5000, // Schedule CS 2024: "$5,000 per beneficiary ($2,500 ... separate return)"
    adoptionPerChild: 5000, // Schedule SB 2024 line 20: "up to $5,000"
    retirement67: null,
    retirement5000Line: '16',
    stillbornCredit: false,
    careSchedule: 'tcja',
    provisional: [],
  },
  2025: {
    sources: [...SCHED_SOURCES(2025), SRC(2025, 'ScheduleWI-2441'), SRC(2025, 'Form1-ES-Inst')],
    // 2025 Tax Computation Worksheet: 5.3% subtraction $586.44 / $781.92 / $390.96, 7.65% from $323,290 / $431,060 /
    // $215,530 (2025 Act 15 widened the 4.4% bracket); every Tax Table row matches.
    brackets: { single: brackets(14680, 50480, 323290), mfj: brackets(19580, 67300, 431060), mfs: brackets(9790, 33650, 215530) },
    // 2025 Form 1-ES schedules: "less 12% of the amount over $19,550" / 19.778% over $28,210 / 19.778% over $13,390.
    standard: { max: { single: 13560, mfj: 25110, mfs: 11930, hoh: 17520 }, start: { single: 19550, mfj: 28210, mfs: 13390 }, firstRowTop: 13390, tableEnd: 155169 },
    dependentWorksheet: { addition: 450, minimum: 1350 },
    filingThreshold: { single: [14260, 14510, 14510], mfj: [26510, 26760, 27010], mfs: [12630, 12880, 12880], hoh: [18220, 18470, 18470] },
    tuition: { perStudent: 7649, phase: { single: [69480, 83370], mfj: [111160, 138960], mfs: [55580, 69480] } },
    collegeSavingsPerBeneficiary: 5130, // Schedule CS 2025: "$5130 per beneficiary ($2,560 ...)"
    adoptionPerChild: 15000, // Schedule SB 2025 line 20: "up to $15,000"
    retirement67: { perPerson: 24000, jointBoth: 48000 }, // Schedule SB 2025 line 16
    retirement5000Line: '17',
    stillbornCredit: false,
    careSchedule: 'tcja',
    provisional: [],
  },
  2026: {
    sources: [...SCHED_SOURCES(2026), SRC(2026, 'ScheduleWI-2441f'), SRC(2026, 'Form1-ES-Inst')],
    // 2026 Form 1-ES Tax Rate Schedules and the 2026 Form 1 Tax Computation Worksheet ($603.54 / $804.69 / $402.39).
    brackets: { single: brackets(15110, 51950, 332720), mfj: brackets(20150, 69260, 443630), mfs: brackets(10080, 34630, 221820) },
    // 2026 Form 1-ES schedules: over $20,120 / $29,040 / $13,780; table first row $0-13,779, last row ends $159,690.
    standard: { max: { single: 13960, mfj: 25840, mfs: 12280, hoh: 18030 }, start: { single: 20120, mfj: 29040, mfs: 13780 }, firstRowTop: 13779, tableEnd: 159690 },
    dependentWorksheet: { addition: 450, minimum: 1350 },
    filingThreshold: { single: [14660, 14910, 14910], mfj: [27240, 27490, 27740], mfs: [12980, 13230, 13230], hoh: [18730, 18980, 18980] },
    tuition: { perStudent: 8030, phase: { single: [71500, 85800], mfj: [114410, 143010], mfs: [57200, 71500] } },
    collegeSavingsPerBeneficiary: 5280, // Schedule CS 2026: "$5,280 per beneficiary ($2,640 ...)"
    adoptionPerChild: 15000,
    retirement67: { perPerson: 24000, jointBoth: 48000 },
    retirement5000Line: '17',
    stillbornCredit: true,
    // 2026 Schedule WI-2441: the decimal table starts at .50 and has separate married-joint / other columns over $43,000
    // (the federal 2026 schedule).
    careSchedule: 'obbba',
    provisional: [],
  },
};

/** The Form 1 filing status and the schedule and deduction column it uses. Qualifying surviving spouse files as HOH. */
export function wiFilingStatus(status: FilingStatus, marriedAtYearEnd: boolean): { code: string; label: string; schedule: WiSchedule; column: WiColumn; marriedHoh: boolean } {
  switch (status) {
    case 'married_joint': return { code: 'J', label: 'Married filing joint return', schedule: 'mfj', column: 'mfj', marriedHoh: false };
    case 'married_separate': return { code: 'M', label: 'Married filing separate return', schedule: 'mfs', column: 'mfs', marriedHoh: false };
    case 'head_of_household':
      return marriedAtYearEnd
        ? { code: 'HM', label: 'Head of household, married', schedule: 'single', column: 'hoh', marriedHoh: true }
        : { code: 'H', label: 'Head of household, NOT married', schedule: 'single', column: 'hoh', marriedHoh: false };
    case 'qualifying_surviving_spouse': return { code: 'H', label: 'Head of household (qualifying surviving spouse)', schedule: 'single', column: 'hoh', marriedHoh: false };
    default: return { code: 'S', label: 'Single', schedule: 'single', column: 'single', marriedHoh: false };
  }
}

/** The standard deduction formula at Wisconsin income `x` (before the table's row rule). */
export function wiStandardFormula(x: number, column: WiColumn, s: WiYearRules['standard']): number {
  const single = Math.max(0, s.max.single - Math.max(0, x - s.start.single) * 0.12);
  if (column === 'single') return single;
  if (column === 'mfj') return Math.max(0, s.max.mfj - Math.max(0, x - s.start.mfj) * 0.19778);
  if (column === 'mfs') return Math.max(0, s.max.mfs - Math.max(0, x - s.start.mfs) * 0.19778);
  return Math.max(single, s.max.hoh - Math.max(0, x - s.start.single) * 0.22515);
}

/** Standard Deduction Table (line 8): the formula at the midpoint of the $500 row that holds line 7. */
export function wiStandardDeduction(line7: number, column: WiColumn, s: WiYearRules['standard']): number {
  const x = Math.max(0, line7);
  if (x >= s.tableEnd) return 0;
  let lo: number;
  let hi: number;
  if (x < s.firstRowTop) { lo = 0; hi = s.firstRowTop; } else {
    const base = Math.floor(x / 500) * 500;
    lo = Math.max(s.firstRowTop, base);
    hi = Math.min(base + 500, s.tableEnd);
  }
  return dollars(wiStandardFormula((lo + hi) / 2, column, s));
}

/** Line 12: the Tax Table (midpoint of the row) under $100,000, the Tax Computation Worksheet from $100,000. */
export function wiTax(line11: number, schedule: WiSchedule, rules: WiYearRules): number {
  const x = Math.max(0, line11);
  if (x <= 0) return 0;
  const br = rules.brackets[schedule];
  if (x >= 100000) return dollars(bracketTax(x, br));
  const mid = x < 20 ? 10 : x < 40 ? 30 : x < 100 ? 70 : Math.floor(x / 100) * 100 + 50;
  return dollars(bracketTax(mid, br));
}

/** School property tax credit tables (lines 16a, 16b): renter credit for rent with or without heat, homeowner credit. */
export function wiRenterCredit(rent: number, heatIncluded: boolean): number {
  const r = Math.max(0, rent);
  if (r < 1) return 0;
  if (r >= 12500) return 300;
  const lo = Math.max(1, Math.floor(r / 100) * 100);
  const hi = Math.floor(r / 100) * 100 + 100;
  return Math.min(300, dollars((lo + hi) / 2 * (heatIncluded ? 0.20 : 0.25) * 0.12));
}
export function wiHomeownerCredit(taxes: number): number {
  const t = Math.max(0, taxes);
  if (t < 1) return 0;
  if (t >= 2500) return 300;
  const lo = Math.max(1, Math.floor(t / 25) * 25);
  const hi = Math.floor(t / 25) * 25 + 25;
  return Math.min(300, dollars((lo + hi) / 2 * 0.12));
}

/** Schedule WI-2441 line 11: the decimal amount for federal AGI (the federal Form 2441 table of the year). */
export function wiCareDecimal(agi: number, schedule: WiYearRules['careSchedule'], joint: boolean): number {
  if (schedule === 'obbba') {
    const first = Math.max(0.35, 0.50 - Math.ceil(Math.max(0, agi - 15000) / 2000) * 0.01);
    const start = joint ? 150000 : 75000;
    const step = joint ? 4000 : 2000;
    return Math.round(Math.max(0.20, first - Math.ceil(Math.max(0, agi - start) / step) * 0.01) * 100) / 100;
  }
  return Math.round((agi <= 15000 ? 0.35 : Math.max(0.20, 0.35 - Math.ceil((agi - 15000) / 2000) * 0.01)) * 100) / 100;
}

/** Schedule SB line 8, Tuition Expense Worksheet: the subtraction after the federal AGI phase-out (before the income cap). */
export function wiTuitionAfterPhaseout(capped: number, agi: number, phase: [number, number]): number {
  const [start, end] = phase;
  if (agi <= start) return capped;
  if (agi >= end) return 0;
  return Math.max(0, capped - capped * ((agi - start) / (end - start)));
}

/** Schedule SB lines typed directly: amounts the worksheet or a form outside the app figures. */
const SB_TYPED: [string, string][] = [
  ['6', '6 Medical care insurance (Worksheet 1, 2 or 3 result)'], ['7', '7 Long-term care insurance (worksheet result)'],
  ['9', '9 Private school tuition (Schedule PS)'], ['11', '11 Distributions of certain earnings from Wisconsin tuition programs'],
  ['18', '18 U.S. Armed Forces active duty (2026: qualified) pay'], ['19', '19 Combat zone related death'],
  ['21', '21 Contributions to ABLE accounts'], ['22', '22 Disability income exclusion'], ['23', '23 Wisconsin net operating loss'],
  ['24', '24 Farm loss carryover'], ['25', '25 Certain income received by Native Americans'],
  ['26', '26 Sale of business or farm assets to a related person'], ['27', '27 Recoveries of federal itemized deductions'],
  ['28', '28 Repayment of income previously taxed'], ['31', '31 Human organ donation'], ['32', '32 Expenses paid to related entities'],
  ['33', '33 Income from a related entity'], ['34', '34 Legislator\'s per diem'], ['35', '35 Sales of certain insurance policies'],
  ['36', '36 Physician or psychiatrist grant'], ['37', '37 Olympic and Special Olympic medals and prize money'],
  ['38', '38 AmeriCorps education awards'], ['39', '39 2024-2025: basis differences; 2026: veterinary loan repayment grant'],
  ['40', '40 2026: basis differences'], ['41', '41 Marital property (community) income differences'],
  ['42', '42 Charitable contributions from tax-option (S) corporations'], ['43', '43 Tax-option (S) corporation adjustments'],
  ['46', '46 Tax-option (S) corporation entity level tax election'], ['47', '47 Partnership, LLC, trust or estate adjustments'],
  ['48', '48 Partnership entity level tax election'], ['49', '49 Other subtractions'],
];
const wiLumpSumAddition = (form: Form4972ForParticipant) => Math.max(0, lumpSumTaxedAmount(form) - lumpSumLineForFiler(form, '18'));
const AD_TYPED: [string, string][] = [
  ['3', '3 Nonqualified Edvest / Tomorrow\'s Scholar distributions'], ['4', '4 Nonqualified ABLE distributions'],
  ['5', '5 Federal net operating loss deduction'], ['6', '6 Lump-sum distributions (federal Form 4972)'],
  ['7', '7 Excess distribution from a passive foreign investment company'], ['8', '8 Expenses with related entities'],
  ['9', '9 Expenses for moving a business out of Wisconsin'], ['10', '10 Basis differences'],
  ['12', '12 Marital property (community) income differences'], ['13', '13-27 Additions for credits (farmland preservation, research, manufacturing...)'],
  ['28', '28 Tax-option (S) corporation adjustments'], ['29', '29 Tax-option (S) corporation entity level tax election'],
  ['30', '30 Partnership, LLC, trust or estate adjustments'], ['31', '31 Partnership entity level tax election'], ['32', '32 Other additions'],
];

interface WiFigured { comp: StateComputation; net: number }

function figureWi(ctx: StateContext, rules: WiYearRules, claimRetirement67: boolean): WiFigured {
  const fed = ctx.federal;
  const input = ctx.input;
  const year = ctx.year;
  const hh = input.household || {};
  const status = wiFilingStatus(input.filingStatus, !!hh.marriedAtYearEnd);
  const joint = input.filingStatus === 'married_joint';
  const mfs = input.filingStatus === 'married_separate';
  const notes: string[] = [];
  const F: Record<string, number> = {}; // Form 1 lines, 2025 numbering
  const SB: Record<string, number> = {};
  const AD: Record<string, number> = {};
  const WD: Record<string, number> = {};
  const S1: Record<string, number> = {};
  const S2: Record<string, number> = {};
  const C: Record<string, number> = {}; // Schedule WI-2441
  const sources = input.otherIncome?.sources || [];
  const inc = fed.incomeLines || {};
  const opts = panelRows(ctx, 'wi-options')[0] || {};
  const ageOf = (who: PersonRole) => ageAtEndOfYear((who === 'spouse' ? input.spouse : input.taxpayer)?.dateOfBirth, year);
  const people: PersonRole[] = joint ? ['taxpayer', 'spouse'] : ['taxpayer'];

  // ---- Lines 1-3: federal AGI and the Schedule I adjustment (canceled debt, and typed: Wisconsin's other Internal Revenue Code differences).
  F['1'] = dollars(federalAdjustedGrossIncomeOnForm(fed));
  // Schedule I lines 1a and 1g: Wisconsin has not adopted the main home exclusion for these years, nor the federal rules
  // for student loans canceled after 2020 (from 2026 not even for death or disability). Loans canceled for a work requirement,
  // and debt also covered by insolvency or bankruptcy, stay out. A typed net amount may hold them.
  const taxedStudentLoanReasons: StudentLoanCancellationReason[] = year >= 2026 ? [...STUDENT_LOAN_REASONS_OF_AMERICAN_RESCUE_PLAN, 'deathOrDisability'] : STUDENT_LOAN_REASONS_OF_AMERICAN_RESCUE_PLAN;
  const homeDebtForScheduleI = ofBothPeople(mainHomeDebtLeftOutOnlyAsSuch(ctx));
  const studentLoansForScheduleI = ofBothPeople(studentLoanDebtLeftOutFederally(ctx, taxedStudentLoanReasons));
  const addsCanceledDebt = addsFederalAmountBesideTyped(num(opts.scheduleI), opts.canceledDebtInTypedAmount);
  if (homeDebtForScheduleI + studentLoansForScheduleI > 0) notes.push(addsCanceledDebt
    ? `Schedule I: Wisconsin taxes $${dollars(homeDebtForScheduleI + studentLoansForScheduleI).toLocaleString('en-US')} of canceled debt that your federal return leaves out (line 1a main home debt, line 1g student loans). If you received Social Security, the taxable part changes too: figure it again with this income and enter the difference in the Schedule I amount.`
    : 'Schedule I: canceled debt that Wisconsin taxes (lines 1a and 1g) is taken to be in the net adjustment you typed. If it is not, answer the question there.');
  F['I-1a'] = addsCanceledDebt ? dollars(homeDebtForScheduleI) : 0;
  F['I-1g'] = addsCanceledDebt ? dollars(studentLoansForScheduleI) : 0;
  // "The excess business loss limitation does not apply for Wisconsin" (Schedule I instructions 2024, 2025 and 2026): the
  // amount added back on federal Schedule 1 line 8p comes out. A typed net amount may hold it.
  const excessBusinessLossTakenOut = federalExcessBusinessLoss(ctx);
  const takesOutExcessBusinessLoss = addsFederalAmountBesideTyped(num(opts.scheduleI), opts.excessBusinessLossInTypedAmount);
  F['I-excess-business-loss'] = takesOutExcessBusinessLoss ? -dollars(excessBusinessLossTakenOut) || 0 : 0;
  if (excessBusinessLossTakenOut > 0) notes.push(takesOutExcessBusinessLoss
    ? `Schedule I: minus the federal excess business loss (Schedule 1 line 8p) = -$${dollars(excessBusinessLossTakenOut).toLocaleString('en-US')}.`
    : 'Schedule I: the federal excess business loss is taken to be already subtracted in the net adjustment you typed. If it is not, answer the question there.');
  F['2'] = dollars(num(opts.scheduleI)) + F['I-1a'] + F['I-1g'] + F['I-excess-business-loss'];
  F['3'] = F['1'] + F['2'];

  // ---- Schedule SB (subtractions), lines figured from federal amounts.
  const interestFacts = panelRows(ctx, 'wi-interest-facts')[0] || {};
  SB['1'] = dollars(pos(fed.recoveries?.scheduleLine1));
  const treasury = sources.reduce((s, src) => s + (src.type === '1099-INT' ? pos(src.treasuryInterest) : 0), 0);
  SB['2'] = dollars(treasury + pos(interestFacts.usObligationDividends));
  // Line 3, Unemployment Compensation Worksheet.
  const uc = dollars(pos(fed.schedule1Lines?.['7']));
  const ssTaxable = dollars(pos(fed.socialSecurity?.taxable));
  if (uc > 0) {
    const base = joint ? 18000 : mfs ? (hh.livedApartFromSpouseAllYear ? 12000 : 0) : 12000;
    const w7 = Math.max(0, F['3'] - (base + ssTaxable + SB['1']));
    const w9 = Math.min(uc, w7 / 2);
    SB['3'] = dollars(uc - w9);
  } else SB['3'] = 0;
  SB['4'] = ssTaxable;

  // Retirement lines 12-15 (1099-Rs the user marks), by person.
  const retireFacts = panelRows(ctx, 'wi-retirement');
  const distributions = fed.retirementDistributions || [];
  const exemptBy: Record<PersonRole, number> = { taxpayer: 0, spouse: 0 };
  const byKind = (kind: string) => retireFacts.filter(r => String(r.kind) === kind).reduce((s, r) => {
    const d = distributions.find(x => String(x.id) === String(r.sourceId));
    if (!d) return s;
    const amt = pos(d.taxable);
    exemptBy[joint && d.owner === 'spouse' ? 'spouse' : 'taxpayer'] += amt;
    return s + amt;
  }, 0);
  SB['12'] = dollars(byKind('military'));
  SB['13'] = dollars(byKind('local_pre1964'));
  SB['14'] = dollars(byKind('federal_pre1964'));
  SB['15'] = dollars(byKind('railroad'));
  if (retireFacts.some(r => !distributions.some(d => String(d.id) === String(r.sourceId)))) {
    notes.push('A Schedule SB retirement row names a 1099-R that is not in the income list: it was ignored.');
  }
  // Retirement income of each person (taxable IRA and pension distributions) not removed on lines 12-15.
  const retirementIncome = (who: PersonRole) => Math.max(0, distributions
    .filter(d => (d.line === 'ira' || d.line === 'pension') && (joint && d.owner === 'spouse' ? 'spouse' : 'taxpayer') === who)
    .reduce((s, d) => s + pos(d.taxable), 0) - exemptBy[who]);
  // Line 16 (2025 on): retirement income subtraction for those at least 67, credits restricted.
  const sub67By: Record<PersonRole, number> = { taxpayer: 0, spouse: 0 };
  if (rules.retirement67 && claimRetirement67) {
    const eligible = people.filter(p => (ageOf(p) ?? 0) >= 67);
    if (eligible.length === 2) {
      const tp = retirementIncome('taxpayer');
      const sp = retirementIncome('spouse');
      const total = Math.min(tp + sp, rules.retirement67.jointBoth);
      sub67By.taxpayer = tp + sp > 0 ? total * tp / (tp + sp) : 0;
      sub67By.spouse = total - sub67By.taxpayer;
    } else eligible.forEach(p => { sub67By[p] = Math.min(retirementIncome(p), rules.retirement67!.perPerson); });
    SB['16'] = dollars(sub67By.taxpayer + sub67By.spouse);
  } else if (rules.retirement67) SB['16'] = 0;
  // $5,000 retirement income subtraction (income restricted): 65 or older and federal AGI (line 3) under $15,000
  // ($30,000 joint; separate: both spouses' AGI together).
  const agiTest = joint ? F['3'] < 30000 : mfs ? (F['3'] + pos(opts.spouseAgi)) < 30000 && opts.spouseAgi !== undefined && opts.spouseAgi !== '' : F['3'] < 15000;
  let ret5000 = 0;
  if (agiTest) {
    people.forEach(p => {
      if ((ageOf(p) ?? 0) < 65) return;
      ret5000 += Math.min(5000, Math.max(0, retirementIncome(p) - sub67By[p]));
    });
  }
  SB[rules.retirement5000Line] = dollars(ret5000);

  // Line 10: Edvest / Tomorrow's Scholar contributions (Schedule CS), per beneficiary.
  const csLimit = mfs ? rules.collegeSavingsPerBeneficiary / 2 : rules.collegeSavingsPerBeneficiary;
  SB['10'] = dollars(panelRows(ctx, 'wi-college-savings').reduce((s, r) => s + Math.min(csLimit, pos(r.contributions) + pos(r.carryover)), 0));
  // Line 20: adoption expenses, per child.
  SB['20'] = dollars(panelRows(ctx, 'wi-adoption').reduce((s, r) => s + Math.min(rules.adoptionPerChild, pos(r.expenses)), 0));
  // Typed lines.
  const typedSb = panelRows(ctx, 'wi-schedule-sb');
  SB_TYPED.forEach(([l]) => { SB[l] = dollars(typedSb.filter(r => String(r.line) === l).reduce((s, r) => s + pos(r.amount), 0)); });

  // ---- Schedule AD (additions). Line 1: state and municipal interest (federal tax-exempt interest, line 2a), less
  // interest exempt for Wisconsin too.
  const exemptInterest = inc['2a'] !== undefined ? pos(inc['2a'])
    : sources.reduce((s, src) => s + (src.type === '1099-INT' ? pos(src.taxExemptInterest) : 0) + (src.type === '1099-DIV' ? pos(src.exemptInterestDividends) : 0), 0);
  AD['1'] = dollars(Math.max(0, exemptInterest - pos(interestFacts.wiExemptInterest)));
  const typedAd = panelRows(ctx, 'wi-schedule-ad');
  AD_TYPED.forEach(([l]) => { AD[l] = dollars(typedAd.filter(r => String(r.line) === l).reduce((s, r) => s + pos(r.amount), 0)); });
  // Line 6: Form 4972 lines 6 and 10; "You may reduce this amount by any federal estate tax on line 18 of Form 4972."
  F['lumpSumFigured'] = AD['6'] ? 0 : dollars(lumpSumTotal(ctx, wiLumpSumAddition, 'whole'));
  AD['6'] = AD['6'] || F['lumpSumFigured'];
  // Line 5: "Fill in the amount of the federal net operating loss deduction from line 8a of federal Schedule 1".
  AD['5'] = dollars(federalNetOperatingLossAddBack(ctx));

  // ---- Schedule WD: Wisconsin capital gain or loss (30% exclusion of net long-term gain, 60% for farm assets; loss limit
  // $3,000 / $1,500), and the Part IV adjustment against federal line 7.
  const sd = fed.scheduleD?.lines || {};
  const fedLine7 = dollars(num(inc['7'] ?? (num(sd['7']) + num(sd['15']))));
  const hasCapital = fedLine7 !== 0 || num(sd['7']) !== 0 || num(sd['15']) !== 0;
  const wdFacts = panelRows(ctx, 'wi-capital')[0] || {};
  WD['8'] = dollars(num(sd['7']));
  WD['17'] = dollars(num(sd['15']));
  if (!fed.scheduleD && fedLine7 > 0) WD['17'] = fedLine7; // capital gain distributions only
  WD['18'] = WD['8'] + WD['17'];
  let wiCapital = WD['18'];
  if (WD['18'] > 0) {
    WD['19'] = WD['17'] > 0 ? Math.min(WD['17'], WD['18']) : 0;
    WD['20'] = dollars(WD['19'] * 0.30);
    WD['21'] = dollars(pos(wdFacts.farmGain));
    WD['22'] = Math.max(WD['21'], dollars(pos(wdFacts.longTermGains) || Math.max(0, WD['17'])));
    WD['23'] = WD['21'] > 0 && WD['22'] > 0 ? Math.round(Math.min(1, WD['21'] / WD['22']) * 10000) / 10000 : 0;
    WD['24'] = dollars(WD['19'] * WD['23']);
    WD['25'] = dollars(WD['24'] * 0.30);
    WD['26'] = WD['20'] + WD['25'];
    WD['27'] = WD['18'] - WD['26'];
    wiCapital = WD['27'];
  } else if (WD['18'] < 0) {
    const sbOther = Object.keys(SB).reduce((s, k) => s + SB[k], 0);
    const adOther = Object.keys(AD).reduce((s, k) => s + AD[k], 0);
    const ordinary = F['3'] - fedLine7 + adOther - sbOther;
    const limit = mfs || (status.marriedHoh) ? 1500 : 3000;
    WD['28'] = -Math.min(-WD['18'], limit, Math.max(0, ordinary));
    wiCapital = WD['28'];
  }
  const capDiff = hasCapital ? fedLine7 - wiCapital : 0;
  SB['5'] = Math.max(0, capDiff);
  AD['2'] = Math.max(0, -capDiff);
  if (WD['18'] < 0 && -WD['18'] > -(WD['28'] || 0)) notes.push('Schedule WD: part of the capital loss is carried over to next year (Part V); Wisconsin carryovers are taken as the federal ones.');

  // ---- Line 8 (Schedule SB): tuition and fee expenses, per student, after the phase-out and the income limit.
  const sbNoTuition = Object.keys(SB).reduce((s, k) => s + SB[k], 0);
  AD['33'] = Object.keys(AD).filter(k => k !== '33').reduce((s, k) => s + AD[k], 0);
  F['4'] = AD['33'];
  F['5'] = F['3'] + F['4'];
  const tuitionPaid = panelRows(ctx, 'wi-tuition').reduce((s, r) => s + Math.min(rules.tuition.perStudent, pos(r.amount)), 0);
  const tuition = wiTuitionAfterPhaseout(tuitionPaid, F['3'], rules.tuition.phase[status.schedule]);
  SB['8'] = dollars(Math.min(tuition, Math.max(0, F['5'] - sbNoTuition)));
  SB['50'] = sbNoTuition + SB['8'];
  F['6'] = SB['50'];
  F['7'] = F['5'] - F['6'];

  // ---- Line 8: standard deduction (table; the worksheet for dependents).
  const dependentOfOther = !!(input.taxpayer?.canBeClaimedAsDependent || input.taxpayer?.claimedAsDependent);
  const spouseDependent = joint && !!(input.spouse?.canBeClaimedAsDependent || input.spouse?.claimedAsDependent);
  const table = wiStandardDeduction(F['7'], status.column, rules.standard);
  if (dependentOfOther || spouseDependent) {
    const earned = people.reduce((s, p) => s + Math.max(0, num(fed.personIncome?.[p]?.earnedIncome)), 0);
    F['8'] = Math.min(table, Math.max(rules.dependentWorksheet.minimum, dollars(earned + rules.dependentWorksheet.addition)));
  } else F['8'] = table;
  F['9'] = Math.max(0, F['7'] - F['8']);

  // ---- Line 10: exemptions. 10a: you (unless claimable), your spouse on a joint return, each dependent; 10b: $250 for
  // each of you 65 or older who has the $700 exemption.
  const depCount = fed.dependentsCalc.fromList ? fed.dependentsCalc.people.filter(p => p.dependent).length
    : pos(input.dependents?.childrenCount) + pos(input.dependents?.otherDependentsCount);
  const selfCount = (dependentOfOther ? 0 : 1) + (joint ? (spouseDependent ? 0 : 1) : 0);
  F['10a-count'] = selfCount + depCount;
  F['10a'] = F['10a-count'] * 700;
  F['10b-count'] = (!dependentOfOther && (ageOf('taxpayer') ?? 0) >= 65 ? 1 : 0) + (joint && !spouseDependent && (ageOf('spouse') ?? 0) >= 65 ? 1 : 0);
  F['10b'] = F['10b-count'] * 250;
  F['10c'] = F['10a'] + F['10b'];
  F['11'] = Math.max(0, F['9'] - F['10c']);
  F['12'] = wiTax(F['11'], status.schedule, rules);

  // ---- Nonrefundable credits, lines 13-20.
  const credits = panelRows(ctx, 'wi-credits')[0] || {};
  const restricted = !!rules.retirement67 && (SB['16'] || 0) > 0;
  // Line 13, Schedule 1: itemized deduction credit, 5% of medical, interest, charity and casualty losses from federal
  // Schedule A (as if itemized) over the Wisconsin standard deduction.
  const schA = fed.itemizedCalc.scheduleALines || {};
  const itemFacts = panelRows(ctx, 'wi-itemized')[0] || {};
  let medical = pos(schA['4']);
  if ((SB['6'] > 0 || SB['7'] > 0) && medical > 0) {
    // Worksheet for Medical Care Insurance and Long-Term Care Insurance Allowable for the Itemized Deduction Credit.
    const total = pos(schA['1']);
    const mciRatio = total > 0 ? Math.round(pos(itemFacts.mciInScheduleA) / total * 10000) / 10000 : 0;
    const ltciRatio = total > 0 ? Math.round(pos(itemFacts.ltciInScheduleA) / total * 10000) / 10000 : 0;
    const w5 = medical * mciRatio;
    const w8 = medical * ltciRatio;
    medical = Math.max(0, medical - w5 - w8) + Math.max(0, w5 - SB['6']) + Math.max(0, w8 - SB['7']);
  }
  S1['1'] = dollars(medical);
  S1['2'] = dollars(Math.max(0, pos(schA['10']) - pos(itemFacts.excludedInterest)));
  // Charity: Wisconsin uses the Internal Revenue Code as amended to December 31, 2022, so the federal 2026 floor of 0.5% of
  // AGI (P.L. 119-21) does not apply: the deduction before that floor is used.
  S1['3'] = dollars(year >= 2026 ? pos(fed.itemizedCalc.charityWorksheet?.deduction ?? schA['14']) : pos(schA['14']));
  S1['4'] = dollars(pos(schA['15']));
  S1['5'] = S1['1'] + S1['2'] + S1['3'] + S1['4'];
  S1['6'] = F['8'];
  S1['7'] = Math.max(0, S1['5'] - S1['6']);
  S1['9'] = dollars(S1['7'] * 0.05);
  F['13'] = S1['9'];

  // Line 14, Schedule WI-2441: additional child and dependent care credit.
  const careAllowed = !mfs || !!credits.mfsCareQualifies;
  C['3'] = dollars(pos(input.dependents?.childCareExpenses));
  C['4'] = dollars(pos(fed.form2441PartIII?.lines?.['28']));
  C['5'] = Math.max(0, C['3'] - C['4']);
  const carePersons = pos(fed.dependentsCalc.careQualifyingPersons);
  C['6'] = carePersons >= 2 ? Math.min(C['5'], 20000) : carePersons === 1 ? Math.min(C['5'], 10000) : 0;
  const f2441 = fed.creditsCalc.form2441 || {};
  C['7'] = dollars(pos(f2441['4']));
  C['8'] = dollars(pos(f2441['5']));
  C['9'] = Math.min(C['6'], C['7'], C['8']);
  C['10'] = F['1'];
  C['11'] = wiCareDecimal(C['10'], rules.careSchedule, joint);
  C['12'] = careAllowed ? dollars(C['9'] * C['11']) : 0;
  C['14'] = C['12'];
  F['14'] = C['14'];

  // Line 15 (2026 on): stillborn child credit; line 15 (2024-2025) blind worker transportation services credit.
  const stillbirths = pos(credits.stillbirths);
  const stillborn = rules.stillbornCredit ? Math.min(2000, joint ? (stillbirths > 0 ? 2000 : 0) : stillbirths * 1000) : 0;
  const blindExpenses = people.reduce((s, p) => s + Math.min(3000, pos(p === 'spouse' ? credits.blindWorkerSpouse : credits.blindWorkerTaxpayer)), 0);
  F['15'] = dollars(blindExpenses * 0.5);

  // Line 16: school property tax credit (not with the veterans and surviving spouses property tax credit).
  const school = panelRows(ctx, 'wi-school-property')[0] || {};
  const veterans = dollars(pos(credits.veteransCredit));
  const schoolCap = mfs || status.marriedHoh ? 150 : 300;
  if (veterans > 0) { F['16a'] = 0; F['16b'] = 0; } else {
    F['16a'] = Math.min(schoolCap, wiRenterCredit(pos(school.rentHeatIncluded), true) + wiRenterCredit(pos(school.rentHeatNotIncluded), false));
    F['16b'] = Math.min(schoolCap - F['16a'], wiHomeownerCredit(pos(school.propertyTaxes)));
  }
  // Line 17: working families tax credit: "No credit is allowable for any individual or couple filing this form".
  F['17'] = 0;
  // Line 18, Schedule 2: married couple credit, 3% of the lower earner's qualified earned income up to $16,000.
  if (joint) {
    const ira = fed.schedule1Adjustments?.ira?.persons || [];
    const sep = fed.schedule1Adjustments?.seRetirement?.plans || [];
    const col = (p: PersonRole, i: number) => {
      S2[`1${p === 'taxpayer' ? 'A' : 'B'}`] = dollars(Math.max(0, num(fed.personIncome?.[p]?.wages) - pos(p === 'taxpayer' ? credits.mccNotEarnedTaxpayer : credits.mccNotEarnedSpouse)));
      S2[`2${p === 'taxpayer' ? 'A' : 'B'}`] = dollars(num(fed.personIncome?.[p]?.selfEmploymentProfit));
      const k = p === 'taxpayer' ? 'A' : 'B';
      S2[`3${k}`] = S2[`1${k}`] + S2[`2${k}`];
      // The older single amount, with no plan entered, is the taxpayer's (as on the federal return).
      const selfEmployedPlans = !sep.length && p === 'taxpayer' ? pos(fed.schedule1Adjustments?.seRetirement?.deduction)
        : sep.filter(s => s.owner === p).reduce((s, x) => s + pos(x.deduction), 0);
      S2[`4${k}`] = dollars(pos(ira[i]?.deduction) + selfEmployedPlans);
      S2[`5${k}`] = Math.max(0, S2[`3${k}`] - S2[`4${k}`]);
    };
    col('taxpayer', 0);
    col('spouse', 1);
    S2['6'] = Math.min(S2['5A'], S2['5B'], 16000);
    S2['8'] = dollars(S2['6'] * 0.03);
    F['18'] = S2['5A'] > 0 && S2['5B'] > 0 ? S2['8'] : 0;
  } else F['18'] = 0;
  F['19'] = dollars(pos(credits.scheduleCrNonrefundable));
  // Line 20 (2026: 21): Schedule OS for a full-year resident (the part-year return calls it itself). Line 31 = Form 1
  // line 7; line 33 = Form 1 line 12 less lines 13 through 19 (2026: 13 through 20, with the stillborn child credit).
  const osHome: OtherStateCreditHome = { income: Math.max(0, F['7']), tax: Math.max(0, F['12'] - F['13'] - F['14'] - F['15'] - F['16a'] - F['16b'] - F['17'] - F['18'] - F['19'] - stillborn) };
  const osc: OtherStateCreditResult = ctx.residency === 'resident' && !restricted ? wiScheduleOs(ctx, osHome, { line7: fedLine7, excluded: WD['26'] || 0 }) : { total: 0, credited: [], lines: {}, notes: [] };
  F['20'] = dollars(osc.total);
  notes.push(...osc.notes);
  if (restricted) {
    ['13', '14', '15', '16a', '16b', '17', '18', '19', '20'].forEach(k => { F[k] = 0; });
    notes.push('The retirement income subtraction for age 67 or older (Schedule SB line 16) is claimed, so no credit on lines 13-20 and 30-35 or Schedule CR is allowed.');
  }
  const stillbornAllowed = restricted ? 0 : stillborn;
  F['21'] = F['13'] + F['14'] + F['15'] + F['16a'] + F['16b'] + F['17'] + F['18'] + F['19'] + F['20'] + stillbornAllowed;
  F['22'] = Math.max(0, F['12'] - F['21']);

  // ---- Lines 23-27: use tax, donations, penalties.
  const other = panelRows(ctx, 'wi-other-lines')[0] || {};
  const useRate = [0.05, 0.055, 0.059, 0.069, 0.079].find(r => Math.abs(r - num(other.useTaxRate)) < 1e-9) ?? 0.055;
  F['23'] = dollars(pos(other.useTaxPurchases) * useRate);
  F['24'] = dollars(pos(other.donations));
  const penaltyBase = pos(fed.otherTaxesCalc.earlyDistributionPenaltyTax) + pos(other.otherFederalPenalties);
  F['25-base'] = dollars(penaltyBase);
  F['25'] = dollars(penaltyBase * 0.33);
  F['26'] = dollars(pos(other.otherPenalties));
  F['27'] = F['22'] + F['23'] + F['24'] + F['25'] + F['26'];

  // ---- Payments and refundable credits, lines 28-35.
  const wh = stateWithholding(ctx);
  F['28'] = dollars(wh.amount);
  const paid = paymentsFromPanel(ctx, { estimated: '29', priorYearOverpayment: '29', extension: '29' });
  F['29'] = dollars(paid.reduce((s, p) => s + p.amount, 0));
  // Line 30: earned income credit, 4% / 11% / 34% of the federal credit for 1 / 2 / 3 or more qualifying children; full-year
  // resident; not married filing separately.
  const kids = Math.min(3, pos(fed.creditsCalc.eic?.childrenColumn ?? fed.dependentsCalc.eicChildren));
  const eitcRate = [0, 0.04, 0.11, 0.34][kids];
  F['30-children'] = kids;
  F['30-federal'] = dollars(pos(fed.creditsCalc.eitc));
  F['30'] = mfs ? 0 : dollars(F['30-federal'] * eitcRate);
  F['31a'] = dollars(pos(credits.farmlandFc));
  F['31b'] = dollars(pos(credits.farmlandFca));
  F['32'] = dollars(pos(credits.repaymentCredit));
  F['33'] = dollars(pos(credits.homestead));
  F['34'] = veterans;
  F['35'] = dollars(pos(credits.scheduleCrRefundable));
  if (restricted) ['30', '31a', '31b', '32', '33', '34', '35'].forEach(k => { F[k] = 0; });
  F['37'] = F['28'] + F['29'] + F['30'] + F['31a'] + F['31b'] + F['32'] + F['33'] + F['34'] + F['35'];
  F['39'] = F['37'];
  F['40'] = Math.max(0, F['39'] - F['27']);
  F['42'] = Math.min(F['40'], dollars(pos(other.applyToNextYear)));
  F['41'] = F['40'] - F['42'];
  F['43'] = Math.max(0, F['27'] - F['39']);
  F['45'] = F['43'];

  // ---- Filing requirement (p. 3): gross income reportable to Wisconsin.
  const n65 = people.filter(p => (ageOf(p) ?? 0) >= 65).length;
  const threshold = rules.filingThreshold[status.column][Math.min(2, n65)];
  const gross = pos(fed.grossIncomeCalc.result) - ssTaxable - SB['2'];
  if (gross < threshold && F['28'] + F['29'] === 0 && F['30'] === 0) notes.push(`Gross income is under $${threshold}: a Wisconsin return is not required unless another rule applies (Form 1 instructions, Who Must File).`);
  if ((ageOf('taxpayer') === null) && (F['10b-count'] === 0)) notes.push('Your date of birth is not entered: the $250 exemption for 65 or older and the retirement subtractions by age were not considered.');
  if (status.marriedHoh) notes.push('Head of household, married: the school property tax credit is limited to $150, and the married couple credit is not available.');
  rules.provisional.forEach(n => notes.push(n));

  // ---- Credits and payments for the engine (nonrefundable in form order; refundable credits).
  const cr: StateCredit[] = [
    { id: 'itemized_deduction', line: '13', label: 'Itemized deduction credit (Schedule 1)', amount: F['13'], refundable: false },
    { id: 'child_care', line: '14', label: 'Additional child and dependent care credit (Schedule WI-2441)', amount: F['14'], refundable: false },
    { id: 'stillborn', line: '15', label: 'Stillborn child credit', amount: stillbornAllowed, refundable: false },
    { id: 'blind_worker', line: rules.stillbornCredit ? '16' : '15', label: 'Blind worker transportation services credit', amount: F['15'], refundable: false },
    { id: 'school_property', line: rules.stillbornCredit ? '17' : '16', label: 'School property tax credit', amount: F['16a'] + F['16b'], refundable: false },
    { id: 'married_couple', line: rules.stillbornCredit ? '19' : '18', label: 'Married couple credit (Schedule 2)', amount: F['18'], refundable: false },
    { id: 'schedule_cr', line: rules.stillbornCredit ? '20' : '19', label: 'Nonrefundable credits (Schedule CR)', amount: F['19'], refundable: false },
    { id: 'other_states', line: rules.stillbornCredit ? '21' : '20', label: 'Net tax paid to another state (Schedule OS)', amount: F['20'], refundable: false },
    { id: 'eitc', line: rules.stillbornCredit ? '31' : '30', label: 'Wisconsin earned income credit', amount: F['30'], refundable: true },
    { id: 'farmland', line: rules.stillbornCredit ? '32' : '31', label: 'Farmland preservation credit', amount: F['31a'] + F['31b'], refundable: true },
    { id: 'repayment', line: rules.stillbornCredit ? '33' : '32', label: 'Repayment credit', amount: F['32'], refundable: true },
    { id: 'homestead', line: rules.stillbornCredit ? '34' : '33', label: 'Homestead credit (Schedule H)', amount: F['33'], refundable: true },
    { id: 'veterans_property', line: rules.stillbornCredit ? '35' : '34', label: 'Veterans and surviving spouses property tax credit', amount: F['34'], refundable: true },
    { id: 'schedule_cr_refundable', line: rules.stillbornCredit ? '36' : '35', label: 'Refundable credits (Schedule CR)', amount: F['35'], refundable: true },
  ].filter(c => c.amount > 0);
  const payments: StatePayment[] = [];
  if (F['28'] > 0) payments.push({ id: 'withholding', line: rules.stillbornCredit ? '29' : '28', label: 'Wisconsin tax withheld', amount: F['28'], sourceIds: wh.sourceIds });
  paid.forEach(p => payments.push({ ...p, amount: dollars(p.amount), line: rules.stillbornCredit ? '30' : '29' }));
  const otherTaxes: StateLine[] = [];
  const pl = (n: number) => String(rules.stillbornCredit && n >= 15 ? n + 1 : n);
  if (F['23']) otherTaxes.push({ line: pl(23), label: 'Sales and use tax on out-of-state purchases', amount: F['23'] });
  if (F['24']) otherTaxes.push({ line: pl(24), label: 'Donations (Schedule 3)', amount: F['24'] });
  if (F['25']) otherTaxes.push({ line: pl(25), label: 'Penalties on IRAs, retirement plans, MSAs (33% of federal)', amount: F['25'] });
  if (F['26']) otherTaxes.push({ line: pl(26), label: 'Other penalties', amount: F['26'] });

  // ---- Printed line numbers: 2026 adds line 15 (stillborn child credit) and shifts every later line by one.
  const lines: Record<string, number> = {};
  Object.keys(F).forEach(k => {
    const m = /^(\d+)(.*)$/.exec(k);
    const n = m ? Number(m[1]) : NaN;
    lines[m && rules.stillbornCredit && n >= 15 ? `${n + 1}${m[2]}` : k] = F[k];
  });
  if (rules.stillbornCredit) lines['15'] = stillbornAllowed;
  Object.entries(SB).forEach(([k, v]) => { lines[`SB-${k}`] = v; });
  Object.entries(AD).forEach(([k, v]) => { lines[`AD-${k}`] = v; });
  Object.entries(WD).forEach(([k, v]) => { lines[`WD-${k}`] = v; });
  Object.entries(S1).forEach(([k, v]) => { lines[`S1-${k}`] = v; });
  Object.entries(S2).forEach(([k, v]) => { lines[`S2-${k}`] = v; });
  Object.entries(C).forEach(([k, v]) => { lines[`2441-${k}`] = k === '11' ? Math.round(v * 100) : v; });

  const step = (l: string, label: string): StateLine => ({ line: l, label, amount: lines[l] ?? 0 });
  const steps: StateLine[] = [
    step('1', 'Federal adjusted gross income'), step('2', 'Schedule I adjustments'), step('4', 'Additions (Schedule AD)'),
    step('6', 'Subtractions (Schedule SB)'), step('7', 'Wisconsin income'), step('8', 'Standard deduction'),
    step('10c', 'Exemptions'), step('11', 'Taxable income'), step('12', 'Tax'),
    step(pl(21), 'Nonrefundable credits'), step(pl(22), 'Net tax'), step(pl(27), 'Total tax'),
    step(pl(37), 'Payments and refundable credits'), step(pl(41), 'Refund'), step(pl(45), 'Amount you owe'),
  ];

  Object.assign(lines, osc.lines);
  const comp: StateComputation = {
    filingStatus: status.code,
    filingStatusLabel: status.label,
    startingPoint: { label: 'Form 1 line 1: federal adjusted gross income', amount: F['1'] },
    stateIncome: F['7'],
    deductions: F['8'],
    exemptions: F['10c'],
    taxableIncome: F['11'],
    taxBeforeCredits: F['12'],
    credits: cr,
    otherTaxes,
    payments,
    lines,
    steps,
    notes,
    creditedStates: restricted ? [] : osc.credited,
    // For another state's credit: Schedule OS line 31 (Form 1 line 7) and line 33.
    creditBase: { income: osHome.income, tax: osHome.tax },
  };
  return { comp, net: F['41'] - F['45'] };
}

/** Reciprocity: no credit for the tax of these states on wages (Schedule OS instructions). */
const WI_RECIPROCAL = ['IL', 'IN', 'KY', 'MI'];
/** Schedule OS line 38: "If claiming a credit for net tax paid to Minnesota, Iowa, Illinois, or Michigan, fill in the amount from line 37". */
const WI_NO_LIMIT = ['MN', 'IA', 'IL', 'MI'];

/**
 * Schedule OS, Credit for Net Tax Paid to Another State (WP-M2), one column per state. Sources, read 2026-12-03 on
 * revenue.wi.gov: Schedule OS 2025, 2024 and 2026 and their instructions (the same lines all three years). Full-year
 * and part-year residents only, on income taxed by Wisconsin and the other state while a Wisconsin resident.
 *
 * Part II: line 19 the income taxable to both (from the residency split, at most the income the other state taxed;
 * wages taxed by Illinois, Indiana, Kentucky or Michigan are left out: reciprocity); line 20 the income the other state
 * taxed; line 21 = 19 / 20 to four places (1.0000 when line 20 is less); line 22 the other state's net tax after its
 * credits; line 23 = 21 x 22, rounded. Part IV: line 30 = line 19; line 31 (`home.income`) Form 1 line 7 or Form 1NPR
 * line 30; line 32 = 30 / 31 to four places (1.0000 when line 31 is less); line 33 (`home.tax`) the Wisconsin net income
 * tax; line 34 = 32 x 33, rounded; line 37 = line 23 (Part III, pass-through entity tax, is not modeled); line 38 = the
 * smaller of 34 and 37, or line 37 for Minnesota, Iowa, Illinois and Michigan (lines 30-34 skipped). Lines are
 * `OS-<ST>-<n>` (ratios `-x10000`).
 *
 * Line 19 is income as Wisconsin taxes it: the instructions' caution ("Wisconsin taxes only 70% of the net gain on the
 * sale of assets held more than one year (40% for net gain on the sale of farm assets)") and Example 1 (a $10,000
 * gain taxed by Illinois: "$7,000 ($10,000 less the $3,000 capital gain exclusion)"). `capital` is the return's federal
 * line 7 (Schedule WD lines 8 + 17) and its Schedule WD exclusion (line 26); the capital gain taxed by both states takes
 * the same share of the exclusion. Line 20 stays the income as the other state taxed it.
 */
export function wiScheduleOs(ctx: StateContext, home: OtherStateCreditHome, capital?: { line7: number; excluded: number }): OtherStateCreditResult {
  const out: OtherStateCreditResult = { total: 0, credited: [], lines: {}, notes: [] };
  if (ctx.residency === 'nonresident' || home.tax <= 0) return out;
  const L = out.lines;
  const ratio4 = (n: number, d: number) => (d < n || d <= 0 ? 1 : formRatio(n, d, 4));
  let recip = false;
  creditableReturns(ctx).forEach(r => {
    const base = otherStateBase(r);
    const by = sourcedWhileResident(ctx, r);
    let inc = num(by['11']);
    if (ctx.allocation && WI_RECIPROCAL.includes(r.state) && num(by['1z']) > 0) { inc -= num(by['1z']); recip = true; }
    const gain = num(by['7']);
    const excl = capital && capital.excluded > 0 && capital.line7 > 0 && gain > 0 ? dollars(capital.excluded * Math.min(1, gain / capital.line7)) : 0;
    if (excl) { inc -= excl; L[`OS-${r.state}-19-exclusion`] = excl; }
    const l20 = dollars(Math.max(0, base.income));
    const l19 = dollars(Math.max(0, Math.min(inc, l20)));
    if (l19 <= 0) return;
    const l21 = ratio4(l19, l20);
    const l22 = dollars(base.tax);
    const l23 = dollars(l21 * l22);
    const k = `OS-${r.state}-`;
    Object.assign(L, { [`${k}19`]: l19, [`${k}20`]: l20, [`${k}21-x10000`]: Math.round(l21 * 10000), [`${k}22`]: l22, [`${k}23`]: l23, [`${k}35`]: l23, [`${k}37`]: l23 });
    let l38 = l23;
    if (!WI_NO_LIMIT.includes(r.state)) {
      const l31 = dollars(home.income);
      const l32 = ratio4(l19, l31);
      const l34 = dollars(l32 * home.tax);
      l38 = Math.min(l34, l23);
      Object.assign(L, { [`${k}30`]: l19, [`${k}31`]: l31, [`${k}32-x10000`]: Math.round(l32 * 10000), [`${k}33`]: home.tax, [`${k}34`]: l34 });
    }
    L[`${k}38`] = l38;
    out.credited.push({ fromState: r.state, sourceTaxPaid: l22, homeAttributableTax: L[`${k}34`] ?? l23, creditAllowed: l38 });
    out.total += l38;
  });
  if (out.credited.length) {
    out.notes.push(`Credit for net tax paid to another state (Schedule OS line 41): ${out.credited.map(c => `${c.fromState} ${c.creditAllowed}`).join(', ')}. Line 19 is the income taxed by both states while you were a Wisconsin resident, read from the income split, with a long-term capital gain taxed by both states reduced by its share of the Schedule WD exclusion (30%, 60% for farm assets); line 22 is the other state's net tax as this app figures it. Tax paid by a pass-through entity (Part III) is not included.`);
  }
  if (recip) out.notes.push('Wages earned in Illinois, Indiana, Kentucky or Michigan are not on Schedule OS: under the reciprocity agreements those states do not tax a Wisconsin resident\'s wages. If tax was withheld, file that state\'s return for a refund.');
  return out;
}

function computeWi(ctx: StateContext, rules: WiYearRules): StateComputation {
  const choice = String((panelRows(ctx, 'wi-options')[0] || {}).retirement67 || 'auto');
  if (!rules.retirement67 || choice === 'no') return figureWi(ctx, rules, false).comp;
  if (choice === 'yes') return figureWi(ctx, rules, true).comp;
  // "auto": the subtraction gives up every credit, so figure both ways and keep the better result.
  const without = figureWi(ctx, rules, false);
  const withSub = figureWi(ctx, rules, true);
  if ((withSub.comp.lines['SB-16'] || 0) > 0 && withSub.net > without.net) {
    withSub.comp.notes.push('The age 67 retirement income subtraction gives a better result than the credits it replaces, so it is claimed.');
    return withSub.comp;
  }
  if ((withSub.comp.lines['SB-16'] || 0) > 0) without.comp.notes.push('The age 67 retirement income subtraction is not claimed: the credits it would forgo are worth more.');
  return without.comp;
}

/**
 * WP-M1: Form 1NPR for a part-year resident (2024 and 2025 Form 1NPR and instructions, 2026 Form 1NPR and instructions,
 * read 2026-12-02 on revenue.wi.gov). Column A is the federal return, column B the income received while a Wisconsin
 * resident plus Wisconsin-source income while a nonresident, with Schedule M's Wisconsin modifications (additions on line
 * 15, subtractions on line 28). Line 32 is the ratio of Wisconsin income (line 30) to federal income (line 31), four
 * places, rounded, never over 1.0000, and 1.0000 when either line is zero. The tax is figured on the larger of the two
 * incomes (line 33), less the standard deduction for the line 31 income and the full exemptions, and multiplied by the
 * ratio (line 39). The itemized deduction credit and the school property tax credit are prorated by the ratio; the child
 * care, stillborn child, working families, earned income and homestead credits are for full-year residents only.
 *
 * Line numbers below are the 2024 and 2025 form's; 2026 adds line 42 (stillborn child credit), so lines 42-45 become
 * 43-46, and the 2025 line 46 ("fill in amount from line 45") is gone. Lines 47 on keep their numbers.
 */
function figureWiPartYear(ctx: StateContext, rules: WiYearRules, py: PartYearInfo, claimRetirement67: boolean): WiFigured {
  const full = figureWi(ctx, rules, claimRetirement67);
  const R = full.comp.lines; // the resident return: Schedule SB, AD, WD and the credit inputs, on full-year amounts
  const input = ctx.input;
  const fed = ctx.federal;
  const joint = input.filingStatus === 'married_joint';
  const status = wiFilingStatus(input.filingStatus, !!(input.household || {}).marriedAtYearEnd);
  // A full-year nonresident files the same Form 1NPR: column B is Wisconsin-source income only.
  const nr = ctx.residency === 'nonresident';
  const L: Record<string, number> = {};
  const notes: string[] = [...full.comp.notes.filter(n => !/Gross income is under/.test(n))];
  const col = (k: string) => py.lines[k] || { federal: 0, resident: 0, sourced: 0, state: 0, basis: 'days' as const };
  const share = (...keys: string[]) => {
    const f = keys.reduce((t, k) => t + col(k).federal, 0);
    const s = keys.reduce((t, k) => t + col(k).state, 0);
    return f ? Math.min(1, Math.max(0, s / f)) : py.dayShare;
  };
  const sb = (k: string) => R[`SB-${k}`] || 0;
  const pl = (n: number) => String(rules.stillbornCredit && n >= 15 ? n + 1 : n); // Form 1 line of a 2025 line number
  const ad = (k: string) => R[`AD-${k}`] || 0;

  // ---- Lines 1-16: income. Column A from the federal return (with the Schedule I adjustment), column B the Wisconsin part.
  const schedI = R['2'] || 0;
  L['16A'] = dollars(col('9').federal) + schedI;
  // Schedule M additions to column B: municipal interest by the interest share, the capital gain difference by the
  // capital gain share, the rest by days of residence.
  const adShared = Object.keys(R).filter(k => /^AD-\d+$/.test(k) && k !== 'AD-33' && k !== 'AD-1' && k !== 'AD-2'
    // The federal net operating loss added back is not in column B when it is on the federal return.
    && !(k === 'AD-5' && col('s1-8a').federal)).reduce((t, k) => t + R[k], 0);
  // Schedule M line 6: "If you received a lump-sum distribution while a Wisconsin resident".
  const lumpSum = num(R['lumpSumFigured']);
  L['M-add'] = dollars(ad('1') * share('2b') + ad('2') * share('7') + (adShared - lumpSum) * py.dayShare
    + (lumpSum ? lumpSumTotal(ctx, wiLumpSumAddition, 'receivedAsResident') : 0));
  // Column B never held the federal excess business loss (residency.ts), so its subtraction in the adjustment stays in column A.
  const scheduleIForColumnB = schedI + dollars(federalExcessBusinessLoss(ctx));
  L['16B'] = dollars(col('9').state + scheduleIForColumnB * py.dayShare) + L['M-add'];

  // ---- Lines 17-29: adjustments. Column A the federal adjustments; column B their Wisconsin part plus the Schedule M
  // subtractions, each by the share of the income it subtracts.
  L['29A'] = dollars(col('adj').federal);
  const retire = ['12', '13', '14', '15', '16', '17'];
  const byLine: [string[], number][] = [
    [['1'], share('s1-1')], [['2'], share('2b')], [['3'], share('s1-7')], [['4'], share('6b')], [['5'], share('7')],
    [retire, share('4b', '5b')],
  ];
  const named = new Set(byLine.flatMap(([ks]) => ks));
  const sbOther = Object.keys(R).filter(k => /^SB-\d+$/.test(k) && k !== 'SB-50' && !named.has(k.slice(3))).reduce((t, k) => t + R[k], 0);
  L['M-sub'] = dollars(byLine.reduce((t, [ks, s]) => t + ks.reduce((u, k) => u + sb(k), 0) * s, 0) + sbOther * py.dayShare);
  L['29B'] = dollars(col('adj').state) + L['M-sub'];

  // ---- Lines 30-39: the prorated tax.
  L['30'] = Math.max(0, L['16B'] - L['29B']);
  L['31'] = Math.max(0, L['16A'] - L['29A']);
  const ratio = L['30'] === 0 || L['31'] === 0 ? 1 : formRatio(L['30'], L['31'], 4);
  L['32-x10000'] = Math.round(ratio * 10000);
  L['33'] = L['30'] <= 0 ? 0 : Math.max(L['30'], L['31']);
  // Line 34c: the Standard Deduction Table for the line 31 income; the worksheet for dependents.
  const dependent = !!(input.taxpayer?.canBeClaimedAsDependent || input.taxpayer?.claimedAsDependent)
    || (joint && !!(input.spouse?.canBeClaimedAsDependent || input.spouse?.claimedAsDependent));
  const table = wiStandardDeduction(L['31'], status.column, rules.standard);
  if (dependent) {
    const people: PersonRole[] = joint ? ['taxpayer', 'spouse'] : ['taxpayer'];
    const earned = people.reduce((s, p) => s + Math.max(0, num(fed.personIncome?.[p]?.earnedIncome)), 0);
    L['34c'] = Math.min(table, Math.max(rules.dependentWorksheet.minimum, dollars(earned + rules.dependentWorksheet.addition)));
  } else L['34c'] = table;
  L['35'] = Math.max(0, L['33'] - L['34c']);
  L['36a'] = R['10a'] || 0;
  L['36b'] = R['10b'] || 0;
  L['36c'] = L['36a'] + L['36b'];
  L['37'] = Math.max(0, L['35'] - L['36c']);
  L['38'] = wiTax(L['37'], status.schedule, rules);
  L['39'] = dollars(L['38'] * ratio);

  // ---- Lines 40-46: credits limited to the prorated tax.
  const restricted = !!rules.retirement67 && sb('16') > 0;
  // Schedule 1: 5% of the itemized deductions over the line 34c standard deduction, times the line 32 ratio.
  L['S1-5'] = R['S1-5'] || 0;
  L['S1-6'] = L['34c'];
  L['S1-7'] = Math.max(0, L['S1-5'] - L['S1-6']);
  L['S1-9'] = dollars(L['S1-7'] * 0.05);
  L['S1-11'] = dollars(L['S1-9'] * ratio);
  L['40'] = L['S1-11'];
  L['41'] = 0; // full-year residents only
  L['42'] = R[pl(15)] || 0; // blind worker, 50% of expenses, not prorated
  // School property tax credit: lines 43a and 43b (already limited to $300 / $150), times the ratio.
  const schoolA = R[`${pl(16)}a`] || 0;
  const schoolB = R[`${pl(16)}b`] || 0;
  // Nonresidents: "Nonresidents aren't eligible for the school property tax credit."
  L['43a'] = nr ? 0 : schoolA;
  L['43b'] = nr ? 0 : schoolB;
  L['43c'] = dollars((L['43a'] + L['43b']) * ratio);
  if (restricted) L['40'] = 0; // the resident return already took the other credits away
  L['44'] = L['40'] + L['41'] + L['42'] + L['43c'];
  L['45'] = Math.max(0, L['39'] - L['44']);
  L['46'] = L['45'];

  // ---- Lines 47-52: credits limited to the net tax.
  L['47'] = 0; // working families tax credit: full-year residents only
  // Schedule 2: married couple credit on each spouse's earned income in column B.
  const S2: Record<string, number> = {};
  if (joint) {
    const credits = panelRows(ctx, 'wi-credits')[0] || {};
    const w2s = input.w2s || [];
    const ownerOf = (ref: string) => { const w = w2s.find((x, i) => `w2:${x.id ?? i}` === ref); return w && w.owner === 'spouse' ? 'spouse' : 'taxpayer'; };
    const inPart = (parts: AllocationPart[]) => parts.reduce((u, p) => u + (p.periodState === py.code || p.sourceState === py.code ? p.amount : 0), 0);
    const wageItems = py.items.filter(i => i.line === '1z');
    const spouseB = wageItems.filter(i => ownerOf(i.ref) === 'spouse').reduce((t, i) => t + inPart(i.parts), 0);
    const wagesB: Record<PersonRole, number> = { taxpayer: Math.max(0, col('1z').state - spouseB), spouse: spouseB };
    const wageShare = share('1z');
    const bizShare = share('s1-3');
    const adjShare = share('adj');
    (['taxpayer', 'spouse'] as PersonRole[]).forEach(p => {
      const k = p === 'taxpayer' ? 'A' : 'B';
      const notEarned = pos(p === 'taxpayer' ? credits.mccNotEarnedTaxpayer : credits.mccNotEarnedSpouse) * wageShare;
      S2[`1${k}`] = dollars(Math.max(0, wagesB[p] - notEarned));
      S2[`2${k}`] = dollars(num(fed.personIncome?.[p]?.selfEmploymentProfit) * bizShare);
      S2[`3${k}`] = S2[`1${k}`] + S2[`2${k}`];
      S2[`4${k}`] = dollars((R[`S2-4${k}`] || 0) * adjShare);
      S2[`5${k}`] = Math.max(0, S2[`3${k}`] - S2[`4${k}`]);
    });
    S2['6'] = Math.min(S2['5A'], S2['5B'], 16000);
    S2['8'] = dollars(S2['6'] * 0.03);
    L['48'] = S2['5A'] > 0 && S2['5B'] > 0 ? S2['8'] : 0;
  } else L['48'] = 0;
  L['49'] = R[pl(19)] || 0; // Schedule CR, as entered
  if (restricted) L['48'] = 0;
  // Line 50: Schedule OS for a part-year resident (line 31 = Form 1NPR line 30; line 33 = line 46 less lines 47-49).
  const osHome: OtherStateCreditHome = { income: Math.max(0, L['30']), tax: Math.max(0, L['46'] - L['47'] - L['48'] - L['49']) };
  const osc: OtherStateCreditResult = restricted || nr ? { total: 0, credited: [], lines: {}, notes: [] } : wiScheduleOs(ctx, osHome, { line7: num(R['WD-18']), excluded: num(R['WD-26']) });
  L['50'] = dollars(osc.total);
  L['51'] = L['47'] + L['48'] + L['49'] + L['50'];
  L['52'] = Math.max(0, L['46'] - L['51']);

  // ---- Lines 53-57: use tax, donations, penalties (as on Form 1).
  L['53'] = R[pl(23)] || 0;
  L['54'] = R[pl(24)] || 0;
  L['55'] = nr ? 0 : R[pl(25)] || 0; // line 55: nonresidents do not fill it in
  L['56'] = R[pl(26)] || 0;
  L['57'] = L['52'] + L['53'] + L['54'] + L['55'] + L['56'];

  // ---- Lines 58-75: payments and refundable credits. No earned income credit or homestead credit (full-year residents).
  L['58'] = R[pl(28)] || 0;
  L['59'] = R[pl(29)] || 0;
  L['60'] = 0;
  // Line 61: "Nonresidents and part-year residents - don't fill in any amount. Only full-year Wisconsin residents are
  // eligible for farmland preservation credit." (A joint return with one full-year resident spouse may claim it.)
  const farmland = (R[pl(31) + 'a'] || 0) + (R[pl(31) + 'b'] || 0);
  L['61a'] = 0;
  L['61b'] = 0;
  L['62'] = R[pl(32)] || 0;
  L['63'] = 0;
  L['64'] = nr ? 0 : R[pl(34)] || 0; // line 64: only full-year and part-year residents are eligible
  L['65'] = R[pl(35)] || 0;
  L['67'] = L['58'] + L['59'] + L['60'] + L['61a'] + L['61b'] + L['62'] + L['63'] + L['64'] + L['65'];
  L['69'] = L['67'];
  L['70'] = Math.max(0, L['69'] - L['57']);
  L['72'] = Math.min(L['70'], R[pl(42)] || 0);
  L['71'] = L['70'] - L['72'];
  L['73'] = Math.max(0, L['57'] - L['69']);
  L['75'] = L['73'];

  // ---- Notes on what the return leaves to the user or to later packages.
  notes.push(`Form 1NPR${nr ? ' (nonresident)' : ''}: Wisconsin income ${L['30']} of federal income ${L['31']}; ratio ${(ratio).toFixed(4)} (line 32).`);
  if (nr) {
    notes.push('Wisconsin taxes a nonresident only on Wisconsin-source income (column B): wages for work in Wisconsin, business, farm and rental income from Wisconsin, gains on Wisconsin real property. Interest, dividends, alimony, pensions and Social Security of a nonresident are not Wisconsin income.');
    notes.push('Nonresidents are not eligible for the school property tax credit (line 43), the veterans and surviving spouses property tax credit (line 64) or the credit for tax paid to another state (line 50), and do not fill in line 55.');
  } else if ([...py.items].some(i => i.parts.some(p => p.how === 'days'))) {
    notes.push('Column B counts the income you received while a Wisconsin resident. Items without a W-2 state line or an assignment were split by days of residence: assign them on the "Moved during the year?" panel if you received them at other times.');
  }
  notes.push('Schedule M: the Wisconsin additions and subtractions were split like the income they adjust (the rest by days of residence); enter them on Schedule M as received while a resident.');
  if (scheduleIForColumnB) notes.push('The Schedule I adjustment was put in column A in full and in column B by days of residence.');
  if (nr && ctx.nonresident?.reciprocalWages) notes.push('Reciprocity: wages a resident of Illinois, Indiana, Kentucky or Michigan earned in Wisconsin are not Wisconsin income (column B line 1). Other Wisconsin income, such as rent or self-employment income, stays taxable.');
  else notes.push('Wages earned in Illinois, Indiana, Kentucky or Michigan while a resident of that state are not Wisconsin income (reciprocity).');
  if (farmland > 0) notes.push('Farmland preservation credit (line 61): only full-year Wisconsin residents are eligible, so it is left off. On a joint return where one spouse was a full-year resident, that spouse may claim it: enter it by hand.');
  notes.push(...osc.notes);
  notes.push('The additional child and dependent care credit, working families credit, earned income credit and homestead credit are for full-year Wisconsin residents only (1NPR lines 41, 47, 60 and 63).');
  if (joint) notes.push('On a joint return where one spouse was a full-year Wisconsin resident, that spouse may claim the child care, stillborn child and earned income credits: figure them by hand (one set of residency dates is entered for both of you).');
  if (restricted) notes.push('The age 67 retirement income subtraction is claimed, so no credit on lines 40-50 or 60-65 is allowed.');

  // ---- Printed line numbers: 2026 adds line 42 (stillborn child credit) and moves 42-45 to 43-46.
  const lines: Record<string, number> = {};
  Object.entries(L).forEach(([k, v]) => {
    const m = /^(4[2-6])(.*)$/.exec(k);
    if (rules.stillbornCredit && m) { if (k !== '46') lines[`${Number(m[1]) + 1}${m[2]}`] = v; } else lines[k] = v;
  });
  if (rules.stillbornCredit) lines['42'] = 0;
  Object.entries(S2).forEach(([k, v]) => { lines[`S2-${k}`] = v; });
  Object.assign(lines, osc.lines);
  Object.keys(R).filter(k => /^(SB|AD|WD)-/.test(k)).forEach(k => { lines[k] = R[k]; });
  const n = (l: number) => String(rules.stillbornCredit && l >= 42 && l <= 45 ? l + 1 : l);

  const cr: StateCredit[] = [
    { id: 'itemized_deduction', line: '40', label: 'Itemized deduction credit (Schedule 1, prorated)', amount: L['40'], refundable: false },
    { id: 'blind_worker', line: n(42), label: 'Blind worker transportation services credit', amount: L['42'], refundable: false },
    { id: 'school_property', line: `${n(43)}c`, label: 'School property tax credit (prorated)', amount: L['43c'], refundable: false },
    { id: 'married_couple', line: '48', label: 'Married couple credit (Schedule 2)', amount: L['48'], refundable: false },
    { id: 'schedule_cr', line: '49', label: 'Nonrefundable credits (Schedule CR)', amount: L['49'], refundable: false },
    { id: 'other_states', line: '50', label: 'Net tax paid to another state (Schedule OS)', amount: L['50'], refundable: false },
    { id: 'farmland', line: '61', label: 'Farmland preservation credit', amount: L['61a'] + L['61b'], refundable: true },
    { id: 'repayment', line: '62', label: 'Repayment credit', amount: L['62'], refundable: true },
    { id: 'veterans_property', line: '64', label: 'Veterans and surviving spouses property tax credit', amount: L['64'], refundable: true },
    { id: 'schedule_cr_refundable', line: '65', label: 'Refundable credits (Schedule CR)', amount: L['65'], refundable: true },
  ].filter(c => c.amount > 0);
  const payments: StatePayment[] = full.comp.payments.map(p => ({ ...p, line: p.id === 'withholding' ? '58' : '59' }));
  const otherTaxes: StateLine[] = [];
  if (L['53']) otherTaxes.push({ line: '53', label: 'Sales and use tax on out-of-state purchases', amount: L['53'] });
  if (L['54']) otherTaxes.push({ line: '54', label: 'Donations (Schedule 3)', amount: L['54'] });
  if (L['55']) otherTaxes.push({ line: '55', label: 'Penalties on IRAs, retirement plans, MSAs (33% of federal)', amount: L['55'] });
  if (L['56']) otherTaxes.push({ line: '56', label: 'Other penalties', amount: L['56'] });

  const step = (l: string, label: string): StateLine => ({ line: l, label, amount: lines[l] ?? 0 });
  const steps: StateLine[] = [
    step('16A', 'Total income, federal column'), step('16B', 'Total income, Wisconsin column'),
    step('29A', 'Adjustments, federal column'), step('29B', 'Adjustments and Schedule M subtractions, Wisconsin column'),
    step('30', 'Wisconsin income'), step('31', 'Federal income'), step('32-x10000', 'Ratio (x 10,000)'),
    step('33', 'Larger of Wisconsin or federal income'), step('34c', 'Standard deduction'), step('36c', 'Exemptions'),
    step('37', 'Taxable income'), step('38', 'Tax'), step('39', 'Prorated tax'), step(n(44), 'Credits'),
    step('52', 'Net tax'), step('57', 'Total tax'), step('67', 'Payments and credits'), step('71', 'Refund'), step('75', 'Amount you owe'),
  ];
  const comp: StateComputation = {
    filingStatus: full.comp.filingStatus,
    filingStatusLabel: full.comp.filingStatusLabel,
    startingPoint: { label: 'Form 1NPR line 31: federal income', amount: L['31'] },
    stateIncome: L['30'],
    deductions: L['34c'],
    exemptions: L['36c'],
    taxableIncome: L['37'],
    taxBeforeCredits: L['39'],
    credits: cr,
    otherTaxes,
    payments,
    lines,
    steps,
    notes,
    creditedStates: osc.credited,
    // For another state's credit: Schedule OS line 31 (Form 1NPR line 30) and line 33.
    creditBase: { income: osHome.income, tax: osHome.tax },
  };
  return { comp, net: L['71'] - L['75'] };
}

function computeWiPartYear(ctx: StateContext, rules: WiYearRules): StateComputation {
  const py = ctx.residency === 'nonresident' ? ctx.nonresident! : ctx.partYear!;
  const choice = String((panelRows(ctx, 'wi-options')[0] || {}).retirement67 || 'auto');
  if (!rules.retirement67 || choice === 'no') return figureWiPartYear(ctx, rules, py, false).comp;
  if (choice === 'yes') return figureWiPartYear(ctx, rules, py, true).comp;
  const without = figureWiPartYear(ctx, rules, py, false);
  const withSub = figureWiPartYear(ctx, rules, py, true);
  if ((withSub.comp.lines['SB-16'] || 0) > 0 && withSub.net > without.net) return withSub.comp;
  return without.comp;
}

const PANELS: StatePanelDef[] = [
  {
    key: 'wi-options', section: 'adjustments', title: 'Wisconsin return options',
    officialTitle: 'Form 1 line 2 • Schedule SB lines 16-17',
    shortExplanation: 'Schedule I adjustment (federal law Wisconsin has not adopted), the choice for the age-67 retirement income subtraction (it gives up all credits), and, married filing separately, your spouse\'s federal AGI for the $5,000 retirement subtraction.',
    ratingKey: 'adj-ira', size: 'lg',
    fields: [
      { key: 'scheduleI', label: 'Line 2: Schedule I line 3 net adjustment (negative to subtract)', kind: 'signed' },
      canceledDebtInTypedAmountField('that Schedule I amount'),
      { key: 'excessBusinessLossInTypedAmount', label: 'If your federal return adds back an excess business loss (Form 461): is it already subtracted in that Schedule I amount?', kind: 'select', options: [['', 'Not answered'], ['no', 'No: subtract it'], ['yes', 'Yes: do not count it again']] },
      { key: 'retirement67', label: 'Retirement income subtraction for age 67+ (2025 on)', kind: 'select', options: [['auto', 'Claim it only if it gives the better result'], ['yes', 'Claim it'], ['no', 'Do not claim it']] },
      { key: 'spouseAgi', label: 'Married filing separately: your spouse\'s federal AGI', kind: 'money' },
    ],
  },
  {
    key: 'wi-retirement', section: 'adjustments', title: 'Wisconsin-exempt retirement benefits (Schedule SB lines 12-15)',
    officialTitle: 'Schedule SB lines 12, 13, 14, 15',
    shortExplanation: 'Mark each 1099-R that Wisconsin does not tax: U.S. military or uniformed services retirement, Milwaukee or Wisconsin teachers\' systems and U.S. Civil Service benefits based on membership before 1964, railroad retirement.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add 1099-R',
    fields: [
      { key: 'sourceId', label: '1099-R (its number in the income list)', kind: 'number' },
      { key: 'kind', label: 'Wisconsin treatment', kind: 'select', options: [['military', 'Line 12: military or uniformed services retirement'], ['local_pre1964', 'Line 13: local or state system, membership before 1964'], ['federal_pre1964', 'Line 14: federal civil service, membership before 1964'], ['railroad', 'Line 15: railroad retirement']] },
    ],
  },
  {
    key: 'wi-interest-facts', section: 'adjustments', title: 'Wisconsin interest facts (Schedule AD line 1, SB line 2)',
    officialTitle: 'Schedule AD line 1 • Schedule SB line 2',
    shortExplanation: 'Wisconsin taxes tax-exempt bond interest (1099-INT box 8) except listed Wisconsin bonds, and does not tax U.S. government interest (1099-INT box 3). Enter the parts your forms do not show.',
    ratingKey: 'adj-ira', size: 'sm',
    fields: [
      { key: 'wiExemptInterest', label: 'Part of tax-exempt interest from bonds exempt for Wisconsin too (Schedule AD list)', kind: 'money' },
      { key: 'usObligationDividends', label: 'Part of fund dividends paid from U.S. government obligations', kind: 'money' },
    ],
  },
  {
    key: 'wi-capital', section: 'adjustments', title: 'Wisconsin capital gain facts (Schedule WD)',
    officialTitle: 'Schedule WD lines 21-22',
    shortExplanation: 'Wisconsin excludes 30% of net long-term gain, 60% for farm assets. Enter long-term gain from farm assets, and the total of long-term gains (not losses) if you had both gains and losses.',
    ratingKey: 'adj-ira', size: 'sm',
    fields: [
      { key: 'farmGain', label: 'Line 21: long-term gain from farm assets', kind: 'money' },
      { key: 'longTermGains', label: 'Line 22: long-term gains included in line 17 (losses not netted)', kind: 'money' },
    ],
  },
  {
    key: 'wi-tuition', section: 'adjustments', title: 'Wisconsin tuition and fee subtraction (Schedule SB line 8)',
    officialTitle: 'Schedule SB line 8',
    shortExplanation: 'Tuition and mandatory fees paid for you, your spouse and dependents at qualifying schools (in Wisconsin, or Minnesota reciprocity). Limited per student and phased out with income.',
    ratingKey: 'adj-ira', size: 'sm', repeatable: true, addLabel: '+ Add student',
    fields: [{ key: 'student', label: 'Student', kind: 'text' }, { key: 'amount', label: 'Tuition and fees paid', kind: 'money' }],
  },
  {
    key: 'wi-college-savings', section: 'adjustments', title: 'Edvest / Tomorrow\'s Scholar contributions (Schedule CS)',
    officialTitle: 'Schedule SB line 10 • Schedule CS',
    shortExplanation: 'Contributions to a Wisconsin college savings account, per beneficiary, up to the yearly limit (half if married filing separately); excess contributions from earlier years carry over.',
    ratingKey: 'adj-ira', size: 'sm', repeatable: true, addLabel: '+ Add beneficiary',
    fields: [
      { key: 'beneficiary', label: 'Beneficiary', kind: 'text' },
      { key: 'contributions', label: 'Contributions this year', kind: 'money' },
      { key: 'carryover', label: 'Excess contributions carried over from earlier years', kind: 'money' },
    ],
  },
  {
    key: 'wi-adoption', section: 'adjustments', title: 'Wisconsin adoption expenses (Schedule SB line 20)',
    officialTitle: 'Schedule SB line 20',
    shortExplanation: 'Adoption fees, court costs and legal fees for an adoption finalized this year (paid this year and the two before), per child.',
    ratingKey: 'adj-ira', size: 'sm', repeatable: true, addLabel: '+ Add child',
    fields: [{ key: 'child', label: 'Child', kind: 'text' }, { key: 'expenses', label: 'Expenses not reimbursed', kind: 'money' }],
  },
  {
    key: 'wi-schedule-sb', section: 'adjustments', title: 'Other Wisconsin subtractions (Schedule SB)',
    officialTitle: 'Schedule SB',
    shortExplanation: 'Subtractions the federal inputs do not hold, each as its worksheet figures it (medical care insurance, private school tuition, active duty pay, ABLE contributions, net operating loss, pass-through adjustments...).',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add Schedule SB line',
    fields: [{ key: 'line', label: 'Schedule SB line', kind: 'select', options: SB_TYPED }, { key: 'amount', label: 'Amount', kind: 'money' }],
  },
  {
    key: 'wi-schedule-ad', section: 'adjustments', title: 'Wisconsin additions (Schedule AD)',
    officialTitle: 'Schedule AD',
    shortExplanation: 'Additions the federal inputs do not hold (nonqualified college savings or ABLE distributions, federal NOL, pass-through and credit additions).',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add Schedule AD line',
    fields: [{ key: 'line', label: 'Schedule AD line', kind: 'select', options: AD_TYPED }, { key: 'amount', label: 'Amount', kind: 'money' }],
  },
  {
    key: 'wi-itemized', section: 'itemized', title: 'Wisconsin itemized deduction credit facts (Schedule 1)',
    officialTitle: 'Form 1 Schedule 1',
    shortExplanation: 'The credit uses your federal Schedule A entries. Enter interest Wisconsin does not allow (second home outside Wisconsin, a boat, U.S. securities) and, if you subtract insurance premiums on Schedule SB, the premiums included in Schedule A line 1.',
    ratingKey: 'itemized-mortgage', size: 'sm',
    fields: [
      { key: 'excludedInterest', label: 'Interest not allowed for Wisconsin', kind: 'money' },
      { key: 'mciInScheduleA', label: 'Medical care insurance included in Schedule A line 1', kind: 'money' },
      { key: 'ltciInScheduleA', label: 'Long-term care insurance included in Schedule A line 1', kind: 'money' },
    ],
  },
  {
    key: 'wi-school-property', section: 'credits', title: 'Wisconsin school property tax credit',
    officialTitle: 'Form 1 line 16 (2026: 17)',
    shortExplanation: 'Rent paid for your home (heat included or not) and property taxes paid on your home this year. Up to $300 ($150 married filing separately or HOH married).',
    ratingKey: 'credits-other-dependents', size: 'sm',
    fields: [
      { key: 'rentHeatIncluded', label: 'Rent paid, heat included', kind: 'money' },
      { key: 'rentHeatNotIncluded', label: 'Rent paid, heat not included', kind: 'money' },
      { key: 'propertyTaxes', label: 'Property taxes paid on your home', kind: 'money' },
    ],
  },
  {
    key: 'wi-credits', section: 'credits', title: 'Other Wisconsin credits',
    officialTitle: 'Form 1 lines 15-19, 31-35 (2026: 15-20, 32-36)',
    shortExplanation: 'Credits figured on schedules outside the app (Schedule CR, homestead, farmland preservation, veterans property tax), the blind worker transportation credit, the stillborn child credit (2026), and facts for the married couple and child care credits.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'blindWorkerTaxpayer', label: 'Blind worker transportation paid for you (up to $3,000)', kind: 'money' },
      { key: 'blindWorkerSpouse', label: 'Blind worker transportation paid for your spouse (up to $3,000)', kind: 'money' },
      { key: 'stillbirths', label: '2026: stillbirths in Wisconsin this year', kind: 'number' },
      { key: 'scheduleCrNonrefundable', label: 'Schedule CR line 34: nonrefundable credits', kind: 'money' },
      { key: 'farmlandFc', label: 'Farmland preservation credit (Schedule FC line 17)', kind: 'money' },
      { key: 'farmlandFca', label: 'Farmland preservation credit (Schedule FCA line 13)', kind: 'money' },
      { key: 'repaymentCredit', label: 'Repayment credit', kind: 'money' },
      { key: 'homestead', label: 'Homestead credit (Schedule H line 19 or H-EZ line 14)', kind: 'money' },
      { key: 'veteransCredit', label: 'Veterans and surviving spouses property tax credit', kind: 'money' },
      { key: 'scheduleCrRefundable', label: 'Schedule CR line 40: refundable credits', kind: 'money' },
      { key: 'mccNotEarnedTaxpayer', label: 'Married couple credit: your W-2 box 1 that is not earned income (deferred compensation, active duty pay subtracted)', kind: 'money' },
      { key: 'mccNotEarnedSpouse', label: 'Married couple credit: the same for your spouse', kind: 'money' },
      { key: 'mfsCareQualifies', label: 'Married filing separately: I meet the Form 2441 rules for married persons filing separately', kind: 'check' },
    ],
  },
  {
    key: 'wi-other-lines', section: 'credits', title: 'Wisconsin use tax, donations and penalties',
    officialTitle: 'Form 1 lines 23-26, 42 (2026: 24-27, 43)',
    shortExplanation: 'Use tax on untaxed out-of-state purchases, Schedule 3 donations, federal penalty taxes Wisconsin charges at 33%, other penalties, and the part of a refund to apply to next year.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'useTaxPurchases', label: 'Purchases with no sales tax charged', kind: 'money' },
      { key: 'useTaxRate', label: 'Sales and use tax rate where used', kind: 'select', options: [['0.055', '5.5% (most counties)'], ['0.05', '5% (Waukesha, Winnebago)'], ['0.059', '5.9% (Milwaukee County)'], ['0.079', '7.9% (City of Milwaukee)']] },
      { key: 'donations', label: 'Schedule 3 donations', kind: 'money' },
      { key: 'otherFederalPenalties', label: 'Other federal taxes for line 25 (Form 5329 other parts, Form 8889 line 17b, Form 8853, Form 5330)', kind: 'money' },
      { key: 'otherPenalties', label: 'Other penalties and credit repayments', kind: 'money' },
      { key: 'applyToNextYear', label: 'Part of the overpayment to apply to next year\'s estimated tax', kind: 'money' },
    ],
  },
  { ...paymentsPanel('WI'), title: 'WI estimated and other payments', officialTitle: 'Form 1 line 29 (2026: 30)' },
];

export const WI: StateModule<WiYearRules> = {
  code: 'WI',
  name: 'Wisconsin',
  forms: { resident: 'Form 1', nonresident: 'Form 1NPR' },
  years: WI_RULES,
  computeResident: computeWi,
  partYear: { method: 'income_ratio', form: 'Form 1NPR (part-year resident)', compute: computeWiPartYear },
  otherStateCredit: {
    form: 'Schedule OS',
    compute: (ctx, _rules, home) => wiScheduleOs(ctx, home),
  },
  nonresident: { method: 'income_ratio', form: 'Form 1NPR (nonresident)', compute: computeWiPartYear },
  // Not used while `nonresident` is set. Pre-M2: Wisconsin-source income less the year's maximum standard deduction for the status, on the year's schedule
  // (the old table did the same with 2024 single-derived brackets for every year).
  legacyNonresidentTax: (sourced, status, rules) => {
    const st = wiFilingStatus(status, false);
    const deduction = rules.standard.max[st.column];
    const taxable = Math.max(0, sourced - deduction);
    return { taxable, tax: bracketTax(taxable, rules.brackets[st.schedule]), deduction };
  },
  treatmentOfFederalLossAmounts: {
    // Schedule AD line 5 (Form 1NPR line 15: column A only) adds the federal deduction back; the Wisconsin loss is on
    // Schedule SB line 23 or Schedule M.
    netOperatingLoss: {
      kind: 'left_out',
      addBackLine: { formLineName: 'Schedule AD line 5', amountTypedByFiler: contextOfReturn => amountTypedOnFormLine(contextOfReturn, 'wi-schedule-ad', '5') },
      sentenceOnReturn: () => 'Wisconsin adds it back and allows its own loss (Schedule SB line 23, or Schedule M of Form 1NPR). The federal limit on business losses does not apply in Wisconsin, so an excess business loss that your federal return carried forward was already deducted in Wisconsin in the year it arose: do not count it again.',
      ownLossOfState: { isEnteredByFiler: contextOfReturn => amountTypedOnFormLine(contextOfReturn, 'wi-schedule-sb', '23') > 0, sentenceAskingForLoss: 'This app does not figure the Wisconsin loss: enter it under the Wisconsin inputs.' },
    },
    // "The excess business loss limitation does not apply for Wisconsin" (Schedule I instructions); figureWi adds the note.
    excessBusinessLoss: { kind: 'left_out' },
  },
  reciprocalWith: WI_RECIPROCAL,
  panels: PANELS,
};
