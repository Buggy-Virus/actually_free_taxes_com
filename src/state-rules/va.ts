/**
 * Virginia (WP-S1): resident Form 760 for tax years 2024, 2025 and 2026, line by line, with Schedule ADJ (additions,
 * subtractions, deductions, the Credit for Low-Income Individuals and the Virginia Earned Income Credit), Virginia
 * Schedule A, the Age Deduction Worksheet and the Spouse Tax Adjustment Worksheet.
 *
 * Sources, read 2026-11-29 on tax.virginia.gov:
 * - 2024 and 2025 Form 760 Resident Individual Income Tax Booklets (vatax-pdf/2024-760-instructions.pdf,
 *   2025-760-instructions.pdf): filing threshold (p. 3), filing status, exemptions and rounding (p. 9), lines 1-9 and
 *   the age deduction (pp. 9-11), deductions (pp. 11-13), Spouse Tax Adjustment (pp. 12-13), payments and credits
 *   (pp. 13-14), use tax (pp. 14-15), Schedule ADJ (pp. 17-26), Tax Rate Schedule (p. 35).
 * - 2024 and 2025 Form 760 and Schedule ADJ (taxforms/individual-income-tax/<year>/760-<year>.pdf,
 *   schedule-adj-<year>.pdf), 2024 and 2025 Virginia Schedule A and its instructions, the 2025 tax table
 *   (vatax-pdf/tax-table-2025.pdf), the 2026 Form 760ES (taxforms/.../2025/760es-2026-2025.pdf), and the filing status
 *   and exemptions pages (www.tax.virginia.gov/filing-status, /exemptions).
 * 2026 uses what the 2026 Form 760ES and the 2025 booklet state for 2026, and the final 2026 Virginia Schedule A (Rev.
 * 10/26, taxforms/.../2026/schedule-2026.pdf) with its instructions (Rev. 11/26, vatax-pdf/2026-sch-a-instructions.pdf),
 * read 2026-12-26. The final 2026 Form 760 booklet (Rev. 12/26, vatax-pdf/2026-760-instructions.pdf), the 760PY and 763
 * instructions (2026-760py-instructions.pdf, 2026-763-instructions.pdf) and the 2026 Forms 760, 760PY and 763, Schedules
 * ADJ, 760PY ADJ, 763 ADJ, OSC and Schedule of Income were compared with the 2025 ones on 2026-12-26: the line numbers
 * and the Ratio Schedule are the same; the Poverty Guideline Table and deduction codes 118 and 119 changed.
 *
 * Choices the booklet leaves to the filer: the Credit for Low-Income Individuals and the Virginia EIC cannot be claimed
 * with the age deduction, the age 65 / blind exemptions or subtraction codes 28, 38 and 39 ("Claim the deduction or
 * subtraction that gives you the greatest tax benefit"), so the return is figured both ways and the smaller net tax
 * is used. The tax is figured from the Tax Rate Schedule (allowed for every income); the tax table gives the tax at the
 * midpoint of each row, so the two can differ by a dollar or two inside a row.
 *
 * Part-year residents (WP-M1): Form 760PY with the Virginia Schedule of Income, figured by the same function with
 * `ctx.partYear` (the branch marked "760PY") and renumbered to the 760PY lines by `vaPartYearLines`. Sources, read
 * 2026-12-02: 2024 and 2025 Form 760PY instructions (vatax-pdf/<year>-760py-instructions.pdf: lines 1-36, Standard
 * Deductions Worksheet, Schedule of Income, Schedule 760PY ADJ, Age Deduction, Ratio Schedule p. 39), the 2024 and 2025
 * Forms 760PY and Schedules of Income (taxforms/.../<year>/760py-<year>.pdf, 760py-schedule-income-<year>.pdf).
 *
 * Nonresidents and the credit for tax paid to another state (WP-M2), read 2026-12-03: 2024 and 2025 Form 763 instructions
 * (vatax-pdf/<year>-763-instructions.pdf: "Exceptions for Certain Nonresidents", lines 1-18, Nonresident Allocation
 * Percentage, Schedule 763 ADJ, Credit For Taxes Paid To Another State and Schedule OSC line instructions), the 2024 and
 * 2025 Forms 763 and Schedules OSC and the 2025 Schedule 763 ADJ (taxforms/.../<year>/), and the 2024 and 2025 Form 760
 * booklets ("Credit for Taxes Paid to Another State", Schedule OSC line instructions). Form 763 is figured by figureVa
 * with `ctx.nonresident` (the branch marked "763"): lines 1-15 as a resident, line 16 the allocation percentage, line
 * 17 the nonresident taxable income, line 18 the tax on it. Schedule OSC is `vaScheduleOsc`: the resident and 760PY
 * credit, and on Form 763 the credit for residents of Arizona, California, the District of Columbia and Oregon.
 *
 * Left to other packages: Form 760C/760F additions to tax and penalties (not figured), Schedule CR credits (typed
 * total), the return itself (WP-O3).
 */
import type { BracketDef, FilingStatus, PersonRole, StateReturnCalculation, TaxYear } from '../types.js';
import type { OtherStateCreditResult, StateComputation, StateContext, StateCredit, StateLine, StateModule, StatePanelDef, StatePayment, StateYearRulesBase } from './types.js';
import { capitalGainsFromOtherFormsByTerm } from '../income-docs.js';
import { form4797Amounts, bracketTax, creditableReturns, dollars, num, otherStateBase, panelItems, panelRows, panelSum, paymentsFromPanel, paymentsPanel, pos, r2, sourcedWhileResident, stateWithholding, federalAdjustedGrossIncomeOnForm } from './common.js';
import { lumpSumLineForFiler, lumpSumTaxedAmount, lumpSumTotal } from './lump-sum-distribution.js';
import { Form4972ForParticipant } from '../form4972.js';
import { noteForTypedAmountsWithoutPerson, typedAmountsOfEachSpouse } from './typed-amounts-of-each-spouse.js';
import { ALLOCATION_LINES, daysInYear, formRatio } from './residency.js';
import type { NonresidentInfo } from './residency.js';

const PDF = 'https://www.tax.virginia.gov/sites/default/files/vatax-pdf';
const FORMS = 'https://www.tax.virginia.gov/sites/default/files/taxforms/individual-income-tax';

export interface VaYearRules extends StateYearRulesBase {
  /** Tax Rate Schedule (booklet p. 35): one schedule for every filing status. */
  brackets: BracketDef[];
  /** Line 11, by Virginia filing status 1, 2, 3. */
  standardDeduction: { single: number; joint: number; separate: number };
  /** Exemption Section A ($ per you, spouse, dependent) and Section B ($ per 65-or-over and blind box). */
  exemption: number;
  ageBlindExemption: number;
  /** "Do you need to file?": VAGI below which the tax is $0 (Filing Status 1 and 3; Filing Status 2). */
  filingThreshold: { single: number; joint: number };
  /** Age Deduction Worksheet: amount per person, income limits, and the birth date on or before which it is not income-tested. */
  ageDeduction: { amount: number; singleLimit: number; marriedLimit: number; fullIfBornOnOrBefore: string };
  /** Spouse Tax Adjustment Worksheet: the most the adjustment can be, and the line 5 shortcut. */
  sta: { max: number; shortcutEach: number; shortcutJoint: number };
  /** Schedule ADJ lines 14-17. nonrefundableEicRate null: no nonrefundable EIC line (2025 on, lines 15 and 16a reserved). */
  eic: { refundableRate: number; nonrefundableEicRate: number | null; nonrefundableAfterOsc: boolean };
  /** Credit for Low-Income Individuals: $ per exemption, Poverty Guideline Table for 1 to 8 people, $ per extra person. */
  lowIncome: { perExemption: number; poverty: number[]; perAdditional: number };
  /** Subtraction code 60, per person. */
  militaryBenefitsMax: number;
  /** Subtraction code 38: full to $15,000 of basic pay, reduced $1 per $1 over it. */
  militaryBasicPayMax: number;
  /** Subtraction code 28: the most for 39 days of Virginia National Guard pay (rank O6 and below). */
  nationalGuardMax: number;
  /** Schedule ADJ line 5: disability income, per person. */
  disabilityMax: number;
  /** Subtraction code 39: federal or state employees earning this or less from all employment. */
  publicEmployeeMax: number;
  /** Deduction codes 104 and 115: per account per year (owner under 70), 102 per foster child. */
  savers529Max: number;
  ableMax: number;
  fosterChild: number;
  /** Deduction code 109: 20% of the sales tax paid, up to these amounts; code 110: organ donor expenses up to these. */
  energySalesTax: { rate: number; max: number; maxJoint: number };
  organDonor: { max: number; maxJoint: number };
  /** Deduction code 118: classroom expenses of each eligible educator, up to this; 0 in a year without the deduction. */
  educatorExpensesMax: number;
  /** Deduction code 105: share of the unreimbursed teacher tuition; code 116: share of the federally disallowed business interest. */
  teacherEducationRate: number;
  businessInterestRate: number;
  /** Virginia Schedule A: medical floor (line 3), and the Limited Itemized Deduction Worksheet thresholds by federal status. */
  medicalFloor: number;
  itemizedLimit: { joint: number; hoh: number; single: number; separate: number; rate: number; maxShare: number };
  /** Figures of this year that no published form for the year states (shown as a note on every return). */
  provisional: string[];
}

const BRACKETS: BracketDef[] = [
  { rate: 0.02, min: 0, max: 3000 },
  { rate: 0.03, min: 3000, max: 5000 },
  { rate: 0.05, min: 5000, max: 17000 },
  { rate: 0.0575, min: 17000, max: Infinity },
];

/** Figures the 2024 and 2025 booklets give alike (statutory amounts). */
const COMMON = {
  brackets: BRACKETS, // booklet p. 35 (2024 and 2025); 2026 Form 760ES Tax Rate Schedule
  exemption: 930, // booklet p. 9: "Multiply the sum of exemptions ... by $930"
  ageBlindExemption: 800, // booklet p. 9: "Multiply the sum of exemptions claimed for '65 or older' and 'Blind' by $800"
  filingThreshold: { single: 11950, joint: 23900 }, // booklet p. 3 and Form 760 line 9 note
  // Booklet pp. 10-11: up to $12,000 each; $50,000 single, $75,000 married; born on or before January 1, 1939: $12,000.
  ageDeduction: { amount: 12000, singleLimit: 50000, marriedLimit: 75000, fullIfBornOnOrBefore: '1939-01-01' },
  // STA Worksheet line 5: "If this amount is larger than $17,000 and Line 4 is larger than $34,000 ... enter $259".
  sta: { max: 259, shortcutEach: 17000, shortcutJoint: 34000 },
  disabilityMax: 20000, // Schedule ADJ line 5: "up to $20,000 of disability income"
  militaryBasicPayMax: 15000, // code 38
  nationalGuardMax: 5500, // code 28: "39 days or $5,500, whichever is less"
  publicEmployeeMax: 15000, // code 39
  savers529Max: 4000, // code 104
  ableMax: 2000, // code 115
  fosterChild: 1000, // code 102
  energySalesTax: { rate: 0.20, max: 500, maxJoint: 1000 }, // code 109
  organDonor: { max: 5000, maxJoint: 10000 }, // code 110
  teacherEducationRate: 0.20, // code 105
  medicalFloor: 0.10, // Virginia Schedule A line 3: "Multiply Line 2 by 10% (0.10)"
};

export const VA_RULES: Partial<Record<TaxYear, VaYearRules>> = {
  2024: {
    ...COMMON,
    sources: [`${PDF}/2024-760-instructions.pdf`, `${FORMS}/2024/760-2024.pdf`, `${FORMS}/2024/schedule-adj-2024.pdf`, `${PDF}/2024-schedule-a-instructions.pdf`, `${FORMS}/2024/schedule-2024.pdf`],
    standardDeduction: { single: 8500, joint: 17000, separate: 8500 }, // booklet p. 13: "Filing Status 1 Enter $8,500 ..."
    // Schedule ADJ 2024 lines 15, 16a, 16b: 20% nonrefundable (or the low-income credit) or 15% refundable; line 17 limits
    // the nonrefundable credit to Form 760 line 18.
    eic: { refundableRate: 0.15, nonrefundableEicRate: 0.20, nonrefundableAfterOsc: false },
    // Booklet p. 25 Poverty Guideline Table (2024).
    lowIncome: { perExemption: 300, poverty: [15060, 20440, 25820, 31200, 36580, 41960, 47340, 52720], perAdditional: 5380 },
    militaryBenefitsMax: 30000, // code 60: "$30,000 for Taxable Year 2024"
    educatorExpensesMax: 500, // code 118: "on and after January 1, 2022, but before January 1, 2025 ... up to $500"
    businessInterestRate: 0.50, // code 116: "50% of business interest disallowed"
    // 2024 Schedule A instructions, Total Itemized Deductions.
    itemizedLimit: { joint: 388400, hoh: 356000, single: 323650, separate: 194200, rate: 0.03, maxShare: 0.80 },
    provisional: [],
  },
  2025: {
    ...COMMON,
    sources: [`${PDF}/2025-760-instructions.pdf`, `${FORMS}/2025/760-2025.pdf`, `${FORMS}/2025/schedule-adj-2025.pdf`, `${PDF}/2025-sch-a-instructions.pdf`, `${FORMS}/2025/schedule-2025.pdf`, `${PDF}/tax-table-2025.pdf`],
    standardDeduction: { single: 8750, joint: 17500, separate: 8750 }, // booklet p. 11
    // Schedule ADJ 2025: lines 15 and 16a reserved; line 16b 20% refundable; line 17 nonrefundable = lesser of line 13
    // or Form 760 line 18 reduced by the credit for tax paid to another state.
    eic: { refundableRate: 0.20, nonrefundableEicRate: null, nonrefundableAfterOsc: true },
    lowIncome: { perExemption: 300, poverty: [15650, 21150, 26650, 32150, 37650, 43150, 48650, 54150], perAdditional: 5500 }, // booklet p. 25
    militaryBenefitsMax: 40000, // code 60: "$40,000 for Taxable Year 2025 and after"
    educatorExpensesMax: 0, // 2026 booklet p. 1: "This deduction was not available during Taxable Year 2025"
    businessInterestRate: 0.20, // code 116 and What's New: "reduced to 20% for Taxable Year 2025"
    itemizedLimit: { joint: 399200, hoh: 365950, single: 332700, separate: 199600, rate: 0.03, maxShare: 0.80 }, // 2025 Schedule A line 17
    provisional: [],
  },
  // 2026: every figure is in the final 2026 Form 760 booklet (Rev. 12/26).
  2026: {
    ...COMMON,
    sources: [`${PDF}/2026-760-instructions.pdf`, `${FORMS}/2026/760-2026.pdf`, `${FORMS}/2026/schedule-adj-2026.pdf`, `${FORMS}/2026/schedule-2026.pdf`, `${PDF}/2026-sch-a-instructions.pdf`],
    standardDeduction: { single: 8750, joint: 17500, separate: 8750 },
    eic: { refundableRate: 0.20, nonrefundableEicRate: null, nonrefundableAfterOsc: true },
    lowIncome: { perExemption: 300, poverty: [15960, 21640, 27320, 33000, 38680, 44360, 50040, 55720], perAdditional: 5680 }, // booklet p. 26
    militaryBenefitsMax: 40000,
    educatorExpensesMax: 500, // code 118: "for taxable years beginning on and after January 1, 2026 ... up to $500"
    businessInterestRate: 0.20, // booklet p. 1: "reduced to 20% for taxable years beginning on or after January 1, 2025"
    itemizedLimit: { joint: 408900, hoh: 374800, single: 340750, separate: 204450, rate: 0.03, maxShare: 0.80 }, // 2026 Schedule A line 17
    provisional: [],
  },
};

/** Virginia filing status (booklet p. 9; tax.virginia.gov/filing-status): 1 Single (also head of household and QSS), 2 Joint, 3 Separate. */
export function vaFilingStatus(status: FilingStatus): { code: '1' | '2' | '3'; label: string } {
  if (status === 'married_joint') return { code: '2', label: 'Married, filing jointly' };
  if (status === 'married_separate') return { code: '3', label: 'Married, filing separately' };
  return { code: '1', label: status === 'head_of_household' ? 'Single (federal head of household)' : 'Single' };
}

/** Line 16: tax from the Tax Rate Schedule, rounded to whole dollars. */
export function vaTax(taxable: number, rules: VaYearRules): number {
  return taxable <= 0 ? 0 : dollars(bracketTax(taxable, rules.brackets));
}

/** Age deduction eligibility from a birth date: 'full' (born on or before January 1, 1939), 'income' (income-tested), or none. */
export function vaAgeClass(dateOfBirth: string | undefined, year: number, rules: VaYearRules): 'full' | 'income' | 'none' | 'unknown' {
  const dob = (dateOfBirth || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) return 'unknown';
  // Booklet p. 9: for 2025, "born on or before January 1, 1961" (65 on or before January 1 of the next year).
  if (dob > `${year - 64}-01-01`) return 'none';
  return dob <= rules.ageDeduction.fullIfBornOnOrBefore ? 'full' : 'income';
}

/**
 * Age 65 and Older Deduction Worksheet (booklet p. 10). `afagi` is worksheet line 8 (combined for married taxpayers);
 * `incomeTested` is line 1 (people claiming an income-based deduction). Returns line 14 (or 10), split per person.
 */
export function vaIncomeBasedAgeDeduction(afagi: number, incomeTested: number, married: boolean, rules: VaYearRules): { total: number; each: number; lines: Record<string, number> } {
  const lines: Record<string, number> = { '1': incomeTested, '8': dollars(afagi) };
  if (incomeTested <= 0) return { total: 0, each: 0, lines };
  lines['9'] = married ? rules.ageDeduction.marriedLimit : rules.ageDeduction.singleLimit;
  lines['12'] = incomeTested * rules.ageDeduction.amount;
  let total: number;
  if (lines['8'] < lines['9']) total = lines['12']; // line 10
  else {
    lines['11'] = lines['8'] - lines['9'];
    total = lines['11'] >= lines['12'] ? 0 : lines['12'] - lines['11']; // lines 13 and 14
  }
  lines['14'] = total;
  const each = incomeTested === 2 ? dollars(total / 2) : total; // line 15
  return { total, each, lines };
}

/**
 * Spouse Tax Adjustment Worksheet (booklet p. 12), Part 2. `separate` is Part 1 line 3 for each spouse (separate VAGI
 * less each one's own exemptions); `line4` is Form 760 line 15 and `line11` Form 760 line 16.
 */
export function vaSpouseTaxAdjustment(separate: [number, number], line4: number, line11: number, rules: VaYearRules): { sta: number; lines: Record<string, number> } {
  const lines: Record<string, number> = { '4': line4, '11': line11 };
  if (separate[0] <= 0 || separate[1] <= 0 || line4 <= 0) return { sta: 0, lines };
  lines['5'] = Math.min(separate[0], separate[1]);
  if (lines['5'] > rules.sta.shortcutEach && line4 > rules.sta.shortcutJoint) {
    lines['12'] = rules.sta.max;
    return { sta: rules.sta.max, lines };
  }
  lines['6'] = Math.max(0, line4 - lines['5']);
  lines['7'] = r2(line4 / 2);
  lines['8'] = vaTax(Math.min(lines['5'], lines['7']), rules);
  lines['9'] = vaTax(Math.max(lines['6'], lines['7']), rules);
  lines['10'] = lines['8'] + lines['9'];
  lines['12'] = Math.max(0, Math.min(rules.sta.max, line11 - lines['10']));
  return { sta: lines['12'], lines };
}

/** Credit for Low-Income Individuals, Poverty Guideline Table (Schedule ADJ line 11 instructions). */
export function vaPovertyGuideline(familySize: number, rules: VaYearRules): number {
  const t = rules.lowIncome;
  if (familySize <= 0) return 0;
  if (familySize <= t.poverty.length) return t.poverty[familySize - 1];
  return t.poverty[t.poverty.length - 1] + (familySize - t.poverty.length) * t.perAdditional;
}

/**
 * Limited Itemized Deduction Worksheet (Virginia Schedule A, Part A and Part B). `items` is Part A line 1, `exempt`
 * line 2, `fagi` line 5, `incomeTax` line 13 (Schedule A line 5a, already within the Virginia SALT cap).
 */
export function vaItemizedLimitation(items: number, exempt: number, fagi: number, threshold: number, incomeTax: number, rules: VaYearRules): { line17: number; line18: number; lines: Record<string, number> } {
  const lines: Record<string, number> = { '1': items, '2': exempt, '3': Math.max(0, items - exempt), '5': fagi, '6': threshold };
  lines['7'] = fagi - threshold;
  if (lines['3'] <= 0 || lines['7'] <= 0) return { line17: items, line18: incomeTax, lines };
  lines['4'] = dollars(lines['3'] * rules.itemizedLimit.maxShare);
  lines['8'] = dollars(lines['7'] * rules.itemizedLimit.rate);
  lines['9'] = Math.min(lines['4'], lines['8']);
  lines['10'] = lines['3'];
  const ratio = Math.round((lines['9'] / lines['10']) * 1000) / 1000; // line 11: "to 3 decimal places"
  lines['11-pct'] = Math.round(ratio * 1000) / 10;
  lines['12a'] = items - lines['9'];
  lines['13'] = incomeTax;
  lines['14'] = dollars(incomeTax * ratio);
  lines['15'] = incomeTax - lines['14'];
  return { line17: lines['12a'], line18: lines['15'], lines };
}

const vaLumpSumAddition = (form: Form4972ForParticipant): number =>
  Math.max(0, lumpSumTaxedAmount(form) - lumpSumLineForFiler(form, '16') - lumpSumLineForFiler(form, '18'));

/** Schedule ADJ addition codes (lines 2b-2c) and subtraction codes (lines 6b-6d) the user can enter by code. */
const ADDITION_CODES: [string, string][] = [
  ['conformity', '2a Conformity addition (bonus depreciation and other conformity items)'],
  ['10', '10 Interest on federally exempt U.S. obligations'], ['11', '11 Accumulation distribution income'],
  ['12', '12 Lump-sum distribution income (Form 4972)'], ['14', '14 Income from dealer disposition of property'],
  ['17', '17 First-time home buyer savings account loss'], ['18', '18 Food donation'],
  ['19', '19 Federal partnership income addition'], ['20', '20 Pass-through entity tax add back'], ['99', '99 Other'],
];
const SUBTRACTION_CODES: [string, string][] = [
  ['conformity', '6a Conformity subtraction (bonus depreciation and other conformity items)'],
  ['20', '20 Income from Virginia obligations'], ['21', '21 Federal Work Opportunity Tax Credit wages'],
  ['22', '22 Tier 2 and other railroad retirement and railroad unemployment benefits'], ['24', '24 Virginia Lottery prizes under $600'],
  ['30', '30 Military pay in a combat zone or qualified hazardous duty area'], ['31', '31 Retirement income previously taxed by another state'],
  ['34', '34 Commonwealth Savers distribution or refund (death, disability, scholarship)'], ['40', '40 Income received by Holocaust victims'],
  ['44', '44 Congressional Medal of Honor recipients'], ['49', '49 Certain death benefit payments'], ['51', '51 Gains from land preservation'],
  ['52', '52 Certain long-term capital gains'], ['53', '53 Historic rehabilitation'], ['54', '54 First-time home buyer savings accounts'],
  ['55', '55 Discharge of student loans (death)'], ['58', '58 Gain from eminent domain'], ['59', '59 Federal partnership income subtraction'],
  ['99', '99 Other'],
];
const DEDUCTION_CODES: [string, string][] = [
  ['103', '103 Bone marrow screening fee'], ['105', '105 Continuing teacher education (enter the unreimbursed tuition; 20% is deducted)'],
  ['106', '106 Long-term health care premiums (none claimed federally)'], ['107', '107 Virginia Public School Construction Grants Program'],
  ['108', '108 Tobacco quota buyout'], ['109', '109 Sales tax on energy efficient equipment (enter the sales tax paid; 20% is deducted)'],
  ['110', '110 Organ and tissue donor expenses'], ['111', '111 Charitable mileage'], ['112', '112 Virginia bank franchise tax (minus for a loss)'],
  ['113', '113 Income from dealer disposition of property'], ['114', '114 Prepaid funeral, medical or dental insurance premiums'],
  ['116', '116 Business interest disallowed federally (enter the disallowed interest; the Virginia share is deducted)'],
  ['117', '117 Business interest deduction recovery (enter as a positive amount)'], ['118', '118 Eligible educator expenses (2024 and 2026; one row for each educator, up to $500 each)'],
  ['119', '119 Utility interconnect triggering project expense (2026 on)'], ['199', '199 Other'],
];
const OWNER: [string, string][] = [['taxpayer', 'Taxpayer'], ['spouse', 'Spouse']];

/** What one way of filling in the return gives: the form lines, the credits, and the net tax used to pick the better way. */
/**
 * Form 760PY Ratio Schedule (instructions p. 39, the same table in 2024 and 2025): the factor for the date moved into or
 * out of Virginia. It is the days of Virginia residence (the day of the move counted: July 1 in gives .504, 184 / 365;
 * October 19 out gives .800, 292 / 365) over 365, three places. The schedule is a 365-day calendar with no February 29,
 * so a leap day of residence is not counted.
 */
export function vaRatioFactor(periods: { startDay: number; endDay: number; days: number }[], year: number): number {
  const leapDay = daysInYear(year) === 366 ? 60 : 0;
  const days = periods.reduce((s, p) => s + p.days - (leapDay && p.startDay <= leapDay && p.endDay >= leapDay ? 1 : 0), 0);
  return formRatio(days, 365, 3);
}

/** Schedule 760PY ADJ line 15, 2024 and 2025: "Multiply Line 14 by 20% (.20)" (nonrefundable; 760PY has no refundable EIC). */
const VA_PY_EIC_RATE = 0.20;

/**
 * Form 760 line keys (as figureVa builds them) to Form 760PY lines: 760PY inserts line 7 (income of the period of
 * residence outside Virginia) and has no Spouse Tax Adjustment, so lines 7-16 move down one and lines 18-36 match.
 */
function vaPartYearLines(lines: Record<string, number>): Record<string, number> {
  const move: Record<string, string> = {
    '4-you': '4a', '4-spouse': '4b', '7': '8', '8': '9', '9': '10', '10': '11', '11': '12', '12': '13', '12-A': '13-A', '12-B': '13-B',
    '13': '14', '14': '15', '15': '16', '16': '17', 'PY-7': '7',
  };
  const out: Record<string, number> = {};
  Object.entries(lines).forEach(([k, v]) => { if (k === '17' || k in move) return; out[k] = v; });
  Object.entries(move).forEach(([from, to]) => { if (from in lines) out[to] = lines[from]; });
  return out;
}

interface VaFigured { comp: StateComputation; net: number }

function figureVa(ctx: StateContext, rules: VaYearRules, creditPath: boolean): VaFigured {
  const year = ctx.year;
  const fedStatus = ctx.input.filingStatus;
  const status = vaFilingStatus(fedStatus);
  const joint = status.code === '2';
  const separate = status.code === '3';
  const married = status.code !== '1';
  const people: PersonRole[] = joint ? ['taxpayer', 'spouse'] : ['taxpayer'];
  const ownerOf = (x: { owner?: unknown }): PersonRole => (joint && x.owner === 'spouse' ? 'spouse' : 'taxpayer');
  const notes: string[] = [];
  const lines: Record<string, number> = {};
  const fed = ctx.federal;
  const sources = ctx.input.otherIncome?.sources || [];
  const sepSpouse = panelRows(ctx, 'va-separate-spouse')[0] || {};
  const dependentOfOther = !!(ctx.input.taxpayer?.canBeClaimedAsDependent || ctx.input.taxpayer?.claimedAsDependent);

  // Amounts by person, for the age deduction, the STA worksheet and the per-person limits.
  const addBy: Record<PersonRole, number> = { taxpayer: 0, spouse: 0 };
  const subBy: Record<PersonRole, number> = { taxpayer: 0, spouse: 0 };

  // ---- Line 1: federal adjusted gross income.
  lines['1'] = dollars(federalAdjustedGrossIncomeOnForm(fed));

  // ---- 760PY: Virginia Schedule of Income, Part 1. Column 1 the federal amount, Column 2 the part "attributable to your
  // period of residence in Virginia", Column 3 the balance (Form 760PY line 7). Income sourced to Virginia while living
  // elsewhere is not in Column 2: it goes on a Form 763 (instructions p. 7), which is WP-M2.
  const py = ctx.residency === 'part_year' ? ctx.partYear : undefined;
  const soi: Record<string, number> = {};
  // The Virginia-period share of a line (its resident part over its federal amount; days of residence when it is zero).
  const resShare = (...keys: string[]) => {
    if (!py) return 1;
    const f = keys.reduce((t, k) => t + num(py.lines[k]?.federal), 0);
    return f ? Math.min(1, Math.max(0, keys.reduce((t, k) => t + num(py.lines[k]?.resident), 0) / f)) : py.dayShare;
  };
  // Amounts the 760PY limits to the resident period, kept whole for the low-income credit worksheet ("The income,
  // additions and subtractions entered on the worksheet must be shown for the entire taxable year").
  let wholeYearBack = 0;
  if (py) {
    const col = (keys: string[], f: 'federal' | 'resident') => dollars(keys.reduce((t, k) => t + num(py.lines[k]?.[f]), 0));
    const other = ALLOCATION_LINES.map(l => l.key).filter(k => !['1z', '2b', '3b'].includes(k));
    soi['1-1'] = col(['1z'], 'federal'); soi['1-2'] = col(['1z'], 'resident');
    soi['2-1'] = col(['2b', '3b'], 'federal'); soi['2-2'] = col(['2b', '3b'], 'resident');
    soi['6-1'] = col(['adj'], 'federal'); soi['6-2'] = col(['adj'], 'resident');
    // Line 3 column 1 takes the rounding, so that line 7 column 1 is federal AGI.
    soi['3-1'] = lines['1'] + soi['6-1'] - soi['1-1'] - soi['2-1'];
    soi['3-2'] = col(other, 'resident');
    ['1', '2', '3', '6'].forEach(l => { soi[`${l}-3`] = soi[`${l}-1`] - soi[`${l}-2`]; });
    ['1', '2', '3'].forEach(c => { soi[`4-${c}`] = soi[`1-${c}`] + soi[`2-${c}`] + soi[`3-${c}`]; });
    ['1', '2', '3'].forEach(c => { soi[`7-${c}`] = soi[`4-${c}`] - soi[`6-${c}`]; });
    if (py.items.some(i => i.parts.some(p => p.periodState !== 'VA' && p.sourceState === 'VA' && p.amount))) {
      notes.push('Income sourced to Virginia while you lived in another state is not on Form 760PY: it is reported on a second Virginia return, Form 763 (760PY instructions, "Which Form to File"), which this app does not figure next to the 760PY (one return per state for a part-year resident).');
    }
  }

  // ---- Line 2: Schedule ADJ additions.
  const interestFacts = panelRows(ctx, 'va-interest-facts')[0] || {};
  const exemptInterest = sources.reduce((s, x) => s + (x.type === '1099-INT' ? pos(x.taxExemptInterest) - pos(x.taxExemptBondPremium) : 0)
    + (x.type === '1099-DIV' ? pos(x.exemptInterestDividends) : 0), 0);
  // ADJ line 1: interest on obligations of other states, not in FAGI: the 1099-INT box 8 and 1099-DIV box 12 amounts less
  // the part from Virginia obligations (and U.S. possessions, which Virginia does not tax), plus other such interest.
  const adj: Record<string, number> = {};
  adj['1'] = dollars(Math.max(0, Math.max(0, exemptInterest) - pos(interestFacts.virginiaExemptInterest) + pos(interestFacts.otherStateInterestNotReported) - pos(interestFacts.relatedExpenses)));
  // 760PY: "the interest earned while a Virginia resident", read as the Virginia-period share of taxable interest.
  if (py) { const whole = adj['1']; adj['1'] = dollars(whole * resShare('2b')); wholeYearBack += whole - adj['1']; }
  addBy.taxpayer += adj['1'];
  let conformityAdd = 0;
  let otherAdd = 0;
  panelRows(ctx, 'va-additions').forEach(r => {
    const amt = dollars(pos(r.amount));
    if (String(r.code) === 'conformity') conformityAdd += amt; else otherAdd += amt;
    addBy[ownerOf(r)] += amt;
  });
  // Code 12: the distribution "subject to federal tax (ordinary income and capital gain)" less the federal minimum
  // distribution allowance, death benefit exclusion and estate tax. Form 760PY: received "while you were a Virginia resident".
  if (!panelRows(ctx, 'va-additions').some(r => String(r.code) === '12' && pos(r.amount) > 0)) {
    (['taxpayer', 'spouse'] as PersonRole[]).forEach(person => {
      const amount = dollars(lumpSumTotal(ctx, vaLumpSumAddition, ctx.residency === 'nonresident' ? 'whole' : 'receivedAsResident', person));
      otherAdd += amount;
      addBy[person] += amount;
    });
  }
  adj['2a'] = conformityAdd;
  adj['2b'] = otherAdd;
  adj['3'] = adj['1'] + adj['2a'] + adj['2b'];
  lines['2'] = adj['3'];
  lines['3'] = lines['1'] + lines['2'];

  // ---- Subtractions that do not depend on the age deduction (Schedule ADJ lines 4-6, Form 760 lines 5-6).
  // Line 5: taxable Social Security and Tier 1 Railroad Retirement benefits (federal Form 1040 line 6b).
  const ssTaxable = dollars(pos(fed.socialSecurity?.taxable));
  // 760PY line 5: the benefits "attributable to your period of residence in Virginia".
  lines['5'] = py ? dollars(ssTaxable * resShare('6b')) : ssTaxable;
  wholeYearBack -= ssTaxable - lines['5'];
  const ssGross = (who: PersonRole) => sources.filter(s => s.type === 'SSA-1099' && ownerOf(s) === who).reduce((t, s) => t + pos(s.amount), 0);
  const ssTotal = ssGross('taxpayer') + ssGross('spouse');
  const ssShare = (who: PersonRole) => (ssTotal > 0 ? dollars(lines['5'] * ssGross(who) / ssTotal) : (who === 'taxpayer' ? lines['5'] : 0));
  people.forEach(p => { subBy[p] += joint ? ssShare(p) : lines['5']; });
  // Line 6: state income tax refund reported as income on the federal return (Schedule 1 line 1); 760PY: "received
  // while a Virginia resident".
  const refundWhole = dollars(pos(fed.recoveries?.scheduleLine1));
  lines['6'] = py ? dollars(refundWhole * resShare('s1-1')) : refundWhole;
  wholeYearBack -= refundWhole - lines['6'];
  subBy.taxpayer += lines['6'];

  // ADJ line 4: income from U.S. obligations in FAGI (1099-INT box 3, Treasury and savings bond interest, and other).
  const treasuryBy: Record<PersonRole, number> = { taxpayer: 0, spouse: 0 };
  sources.forEach(s => { if (s.type === '1099-INT') treasuryBy[ownerOf(s)] += pos(s.treasuryInterest) - pos(s.treasuryBondPremium); });
  adj['4'] = dollars(Math.max(0, treasuryBy.taxpayer + treasuryBy.spouse) + pos(interestFacts.usObligationIncomeOther));
  people.forEach(p => { subBy[p] += dollars(Math.max(0, treasuryBy[p])); });
  subBy.taxpayer += dollars(pos(interestFacts.usObligationIncomeOther));
  // 760PY: U.S. obligation interest of the Virginia period (share of taxable interest and dividends).
  if (py) { const whole = adj['4']; adj['4'] = dollars(whole * resShare('2b', '3b')); wholeYearBack -= whole - adj['4']; }

  // ADJ line 6: unemployment compensation (code 37) from Forms 1099-G box 1 (760PY: the Virginia-period share).
  const ui: Record<PersonRole, number> = { taxpayer: 0, spouse: 0 };
  sources.forEach(s => { if (s.type === '1099-G') ui[ownerOf(s)] += pos(s.amount) * resShare('s1-7'); });
  if (py) wholeYearBack -= sources.reduce((t, s) => t + (s.type === '1099-G' ? pos(s.amount) : 0), 0) * (1 - resShare('s1-7'));
  // Military (codes 60, 38, 28) and federal / state employees (code 39), per person.
  const mil = { benefits: { taxpayer: 0, spouse: 0 }, basicPay: { taxpayer: 0, spouse: 0 }, guard: { taxpayer: 0, spouse: 0 } } as Record<'benefits' | 'basicPay' | 'guard', Record<PersonRole, number>>;
  panelRows(ctx, 'va-military').forEach(r => {
    const who = ownerOf(r);
    const amt = pos(r.amount);
    if (r.kind === 'basicPay') mil.basicPay[who] += amt;
    else if (r.kind === 'guard') mil.guard[who] += r.aboveO6 ? amt : Math.min(rules.nationalGuardMax, amt);
    else mil.benefits[who] += amt;
  });
  const code: Record<string, number> = {};
  const addCode = (c: string, who: PersonRole, amt: number) => { const a = dollars(amt); if (!a) return; code[c] = (code[c] || 0) + a; subBy[who] += a; };
  people.forEach(p => {
    addCode('37', p, ui[p]);
    addCode('60', p, Math.min(rules.militaryBenefitsMax, mil.benefits[p]));
    if (!creditPath) {
      // Code 38: "If the basic military pay is over $15,000, then the subtraction is reduced by the amount exceeding $15,000."
      const pay = mil.basicPay[p];
      addCode('38', p, pay <= rules.militaryBasicPayMax ? pay : Math.max(0, 2 * rules.militaryBasicPayMax - pay));
      addCode('28', p, mil.guard[p]);
    }
  });
  if (!creditPath) {
    // Code 39: salary from a federal or state job, if the person's salary from all employment is $15,000 or less.
    panelRows(ctx, 'va-public-employee').forEach(r => {
      const who = ownerOf(r);
      const allWages = pos(fed.personIncome?.[who]?.wages);
      if (allWages <= rules.publicEmployeeMax) addCode('39', who, Math.min(rules.publicEmployeeMax, pos(r.salary), allWages || pos(r.salary)));
    });
  }
  let conformitySub = 0;
  panelRows(ctx, 'va-subtractions').forEach(r => {
    const c = String(r.code || '99');
    const amt = dollars(pos(r.amount));
    if (c === 'conformity') { conformitySub += amt; subBy[ownerOf(r)] += amt; } else addCode(c, ownerOf(r), amt);
  });
  adj['6a'] = conformitySub;
  adj['6b'] = Object.values(code).reduce((s, v) => s + v, 0);
  Object.entries(code).forEach(([c, v]) => { adj[`code-${c}`] = v; });

  // ---- Line 4: age deduction, and ADJ line 5: disability income (a person takes one or the other: the larger).
  const tpClass = vaAgeClass(ctx.input.taxpayer?.dateOfBirth, year, rules);
  const spClass = married ? vaAgeClass(ctx.input.spouse?.dateOfBirth, year, rules) : 'none';
  const disability: Record<PersonRole, number> = { taxpayer: 0, spouse: 0 };
  panelRows(ctx, 'va-disability').forEach(r => { disability[ownerOf(r)] += pos(r.amount); });
  people.forEach(p => { disability[p] = dollars(Math.min(rules.disabilityMax, disability[p])); });
  const age: Record<PersonRole, number> = { taxpayer: 0, spouse: 0 };
  const ageLines: Record<string, number> = {};
  if (!creditPath) {
    // Separate returns: the spouse is income-tested on the same joint AFAGI, if the spouse claims the deduction too.
    const spouseOnOwnReturn = separate && !!sepSpouse.spouseClaimsAgeDeduction;
    const classes: { who: PersonRole | 'other'; cls: string }[] = [{ who: 'taxpayer', cls: tpClass }];
    if (joint) classes.push({ who: 'spouse', cls: spClass });
    if (spouseOnOwnReturn) classes.push({ who: 'other', cls: spClass === 'unknown' ? 'income' : spClass });
    // A person with disability income larger than the most age deduction they could get takes the subtraction instead.
    const wantsAge = (c: { who: PersonRole | 'other'; cls: string }) => c.cls === 'full' || c.cls === 'income';
    const tested = classes.filter(c => c.cls === 'income' && !(c.who !== 'other' && disability[c.who] >= rules.ageDeduction.amount));
    // Worksheet lines 2-8: FAGI (combined for married taxpayers), conformity adjustments, less taxable benefits.
    const spouseFagi = separate ? num(sepSpouse.spouseFagi) : 0;
    const spouseSs = separate ? pos(sepSpouse.spouseTaxableSs) : 0;
    const afagi = lines['1'] + spouseFagi + conformityAdd - conformitySub - ssTaxable - spouseSs;
    const w = vaIncomeBasedAgeDeduction(afagi, tested.length, married, rules);
    Object.entries(w.lines).forEach(([k, v]) => { ageLines[k] = v; });
    classes.forEach(c => {
      if (c.who === 'other' || !wantsAge(c)) return;
      const amount = c.cls === 'full' ? rules.ageDeduction.amount : (tested.includes(c) ? w.each : 0);
      // The deduction or the disability subtraction, whichever is larger.
      if (amount >= disability[c.who] && amount > 0) { age[c.who] = amount; disability[c.who] = 0; }
    });
    if (separate && married && spClass === 'unknown' && sepSpouse.spouseFagi === undefined && tpClass === 'income') {
      notes.push('Married filing separately: the income-based age deduction uses both spouses\' income. Enter your spouse\'s federal AGI under "Virginia: your spouse (separate returns)".');
    }
    if (tpClass === 'unknown' && (ctx.input.dependents?.age65OrBlindCount || 0) > 0) {
      notes.push('Enter your date of birth: the Virginia age deduction and the age 65 exemption are figured from it.');
    }
  } else {
    // The low-income credit and the Virginia EIC cannot be claimed with the age deduction; the disability subtraction stays.
  }
  // 760PY: "Multiply the age deduction by the ratio amount from the Ratio Schedule" (Age Deduction Worksheet column B).
  const ratio = py ? vaRatioFactor(py.periods, year) : 1;
  if (py) people.forEach(p => { if (age[p]) { ageLines[`${p === 'spouse' ? 'spouse' : 'you'}-A`] = age[p]; age[p] = dollars(age[p] * ratio); } });
  people.forEach(p => { subBy[p] += age[p] + disability[p]; });
  lines['4-you'] = age.taxpayer;
  lines['4-spouse'] = age.spouse;
  lines['4'] = age.taxpayer + age.spouse;
  adj['5a'] = disability.taxpayer;
  adj['5b'] = disability.spouse;
  adj['7'] = adj['4'] + adj['5a'] + adj['5b'] + adj['6a'] + adj['6b'];
  lines['7'] = adj['7'];
  if (py) {
    // Schedule of Income lines 8-9: the conformity modifications (Schedule 760PY ADJ lines 2a and 6a, entered for the
    // Virginia period) all in Column 2; line 9 Column 3 is 760PY line 7.
    soi['8-1'] = conformityAdd - conformitySub; soi['8-2'] = soi['8-1']; soi['8-3'] = 0;
    ['1', '2', '3'].forEach(c => { soi[`9-${c}`] = soi[`7-${c}`] + soi[`8-${c}`]; });
    lines['PY-7'] = soi['9-3'];
  }
  lines['8'] = lines['4'] + lines['5'] + lines['6'] + lines['7'] + (lines['PY-7'] || 0);
  lines['9'] = lines['3'] - lines['8'];

  // ---- Line 10 or 11: Virginia Schedule A (if itemized federally) or the standard deduction.
  const itemized = fed.itemizedCalc.chosenMethod === 'itemized';
  const A: Record<string, number> = {};
  let limitLines: Record<string, number> = {};
  if (itemized) {
    const fAll = fed.itemizedCalc.scheduleALines || {};
    const salesTax = !!ctx.input.itemizedDeductions?.salesTaxElection;
    const saltCap = pos(fed.itemizedCalc.saltCap) || Infinity;
    // 760PY line 11: "expenses for which payment was made while you were a Virginia resident", and a limitation "based
    // only upon your income attributable to your period of Virginia residence" (Schedule of Income line 9 column 2).
    // The app has no payment dates, so each Schedule A amount is taken in proportion to the days of residence.
    const conformityFagi = py ? soi['9-2'] : lines['1'] + conformityAdd - conformitySub; // Conformity Worksheet line 5
    const f: Record<string, number> = py ? Object.fromEntries(Object.entries(fAll).map(([k, v]) => [k, num(v) * py.dayShare])) : fAll;
    if (py) notes.push('Virginia Schedule A (760PY line 11): each itemized deduction is taken in proportion to your days of Virginia residence, because the app does not know when each expense was paid. Only expenses paid while a Virginia resident count; check them against your records.');
    A['1'] = dollars(pos(f['1']));
    A['2'] = Math.max(0, conformityFagi);
    A['3'] = dollars(A['2'] * rules.medicalFloor);
    A['4'] = Math.max(0, A['1'] - A['3']);
    // Line 5a: income taxes, or general sales taxes no more than the Virginia SALT cap (the federal cap for the year).
    A['5a'] = dollars(salesTax ? Math.min(pos(f['5a']), saltCap) : pos(f['5a']));
    A['5b'] = dollars(pos(f['5b'])); // real estate taxes: no cap for Virginia
    A['5c'] = dollars(pos(f['5c'])); // personal property taxes: no cap
    A['6'] = 0;
    A['7'] = A['5a'] + A['5b'] + A['5c'] + A['6'];
    // Lines 8a-8c and, from 2026, line 8d "Mortgage insurance premiums" (reserved on the 2024 and 2025 schedules).
    A['8e'] = dollars(pos(f['8e']) - (ctx.year >= 2026 ? 0 : pos(f['8d'])));
    A['9'] = dollars(pos(f['9']));
    A['10'] = A['8e'] + A['9'];
    A['14'] = dollars(pos(f['14'])); // charity, the amount limited under federal law
    A['15'] = dollars(pos(f['15']));
    // Line 16a gambling losses, 16b the other deductions of federal line 16 ("line items on Virginia Schedule A are defined
    // in federal law"); the limitation worksheet spares only line 16a.
    A['16a'] = dollars(pos(f['16']));
    A['16b'] = dollars(pos(f['line16_1341']) + pos(f['line16_disaster']) + pos(f['line16_income_producing_casualty']) + pos(f['line16_impairment_related_work_expenses']));
    A['16c'] = A['16a'] + A['16b'];
    const total = A['4'] + A['7'] + A['10'] + A['14'] + A['15'] + A['16c'];
    const lim = rules.itemizedLimit;
    const threshold = fedStatus === 'married_joint' || fedStatus === 'qualifying_surviving_spouse' ? lim.joint
      : fedStatus === 'head_of_household' ? lim.hoh : fedStatus === 'married_separate' ? lim.separate : lim.single;
    // Worksheet lines 1 and 13: line 5a no more than the Virginia SALT cap.
    const cappedIncomeTax = salesTax ? 0 : Math.min(A['5a'], saltCap);
    const items = total - A['5a'] + Math.min(A['5a'], saltCap);
    const exempt = A['4'] + A['9'] + A['15'] + A['16a'];
    const l = vaItemizedLimitation(items, exempt, conformityFagi, threshold, dollars(cappedIncomeTax), rules);
    limitLines = l.lines;
    const limited = l.lines['9'] !== undefined && l.lines['9'] > 0;
    A['17'] = limited ? l.line17 : total;
    A['18'] = salesTax ? 0 : (limited ? l.line18 : A['5a'] + A['6']);
    A['19'] = Math.max(0, A['17'] - A['18']);
    lines['10'] = A['19'];
    lines['11'] = 0;
  } else {
    const std = joint ? rules.standardDeduction.joint : separate ? rules.standardDeduction.separate : rules.standardDeduction.single;
    // "If you can be claimed as a dependent ... your standard deduction is limited to the amount of your earned income."
    const earned = people.reduce((s, p) => s + Math.max(0, num(fed.personIncome?.[p]?.earnedIncome)), 0);
    lines['10'] = 0;
    lines['11'] = dependentOfOther ? Math.min(std, dollars(earned)) : std;
    if (py) {
      // 760PY Standard Deductions Worksheet: line 3 = Virginia-period income / federal AGI (Schedule of Income line 9,
      // Columns 2 and 1), "report as a percentage, not to exceed 100%. Example: 0.3163 becomes 31.6%"; line 5 = line 4 x line 3.
      lines['SD-1'] = soi['9-1'];
      lines['SD-2'] = soi['9-2'];
      const pct = soi['9-1'] <= 0 ? (soi['9-2'] > 0 ? 1 : 0) : formRatio(soi['9-2'], soi['9-1'], 3);
      lines['SD-3-x1000'] = Math.round(pct * 1000);
      lines['SD-4'] = lines['11'];
      lines['11'] = dollars(lines['11'] * pct);
      lines['SD-5'] = lines['11'];
    }
  }

  // ---- Line 12: exemptions. Section A: you, your spouse (Filing Status 2), dependents. Section B: 65 or over, blind.
  const dependents = fed.dependentsCalc?.fromList
    ? fed.dependentsCalc.people.filter(d => d.dependent).length
    : pos(ctx.input.dependents?.childrenCount) + pos(ctx.input.dependents?.otherDependentsCount);
  const sectionA = 1 + (joint ? 1 : 0) + dependents;
  const boxesFor = (who: PersonRole) => {
    const info = who === 'spouse' ? ctx.input.spouse : ctx.input.taxpayer;
    const cls = vaAgeClass(info?.dateOfBirth, year, rules);
    return (cls === 'full' || cls === 'income' ? 1 : 0) + (info?.blind ? 1 : 0);
  };
  let boxes: Record<PersonRole, number> = { taxpayer: boxesFor('taxpayer'), spouse: joint ? boxesFor('spouse') : 0 };
  if (tpClass === 'unknown' && !ctx.input.taxpayer?.blind) {
    // No birth date: the federal line 12d boxes (typed count) stand in for the 65-or-over boxes.
    const typed = pos(fed.itemizedCalc.standardDeductionBoxes);
    boxes = { taxpayer: Math.min(typed, 2), spouse: joint ? Math.max(0, Math.min(2, typed - 2)) : 0 };
  }
  // The 65-or-over and blind exemptions cannot be claimed with the low-income credit or the Virginia EIC.
  if (creditPath) boxes = { taxpayer: 0, spouse: 0 };
  const sectionB = boxes.taxpayer + boxes.spouse;
  lines['12-A'] = sectionA;
  lines['12-B'] = sectionB;
  lines['12'] = sectionA * rules.exemption + sectionB * rules.ageBlindExemption;
  if (py) {
    // Schedule of Income Part 2 (Prorated Exemptions Worksheet): line 9 (all exemptions, $930 and $800 ones) x line 10,
    // the Ratio Schedule factor; rounded to whole dollars ("$468.72 ... round to $469.00"). "If 100% of your federal
    // adjusted gross income was earned while you were a Virginia resident, you do not have to prorate."
    const prorate = soi['9-3'] > 0;
    lines['PE-9'] = lines['12'];
    lines['PE-10-x1000'] = prorate ? Math.round(ratio * 1000) : 1000;
    lines['12'] = prorate ? dollars(lines['12'] * ratio) : lines['12'];
    lines['PE-11'] = lines['12'];
  }

  // ---- Line 13: Schedule ADJ deductions.
  const ded: Record<string, number> = {};
  const addDed = (c: string, amt: number) => { if (amt) ded[c] = (ded[c] || 0) + amt; };
  // Code 101: the expenses the federal child and dependent care credit is figured on (Form 2441 line 6).
  addDed('101', dollars(pos(fed.creditsCalc?.form2441?.['6'])));
  addDed('102', dollars(pos(panelSum(ctx, 'va-foster-care', 'children')) * rules.fosterChild));
  const ageOf = (who: PersonRole) => {
    const dob = (who === 'spouse' ? ctx.input.spouse : ctx.input.taxpayer)?.dateOfBirth || '';
    return /^\d{4}/.test(dob) ? year - Number(dob.slice(0, 4)) : 0; // age on December 31
  };
  // Codes 104 and 115: per account, the lesser of the yearly limit or this year's contributions plus amounts carried
  // forward; an owner (contributor) 70 or older by December 31 deducts the whole amount.
  const carryNotes: string[] = [];
  const perAccount = (key: string, c: string, max: number, label: string) => {
    panelItems(ctx, key).forEach(item => {
      const rows = item.rows && item.rows.length ? item.rows : [{ contributed: item.amount, owner: 'taxpayer' }];
      rows.forEach(r => {
        const who: PersonRole = r.owner === 'spouse' && married ? 'spouse' : 'taxpayer';
        const total = pos(r.contributed) + pos(r.carryforward);
        const allowed = ageOf(who) >= 70 ? total : Math.min(max, total);
        addDed(c, dollars(allowed));
        if (total > allowed) carryNotes.push(`${label}${r.account ? ` (${String(r.account)})` : ''}: $${dollars(total - allowed)} carries forward to next year.`);
      });
    });
  };
  perAccount('va-529-deduction', '104', rules.savers529Max, 'Commonwealth Savers account');
  perAccount('va-able-deduction', '115', rules.ableMax, 'ABLEnow account');
  panelRows(ctx, 'va-deductions').forEach(r => {
    const c = String(r.code || '199');
    const amt = num(r.amount);
    if (c === '105') addDed(c, dollars(pos(amt) * rules.teacherEducationRate));
    else if (c === '109') addDed(c, Math.min(joint ? rules.energySalesTax.maxJoint : rules.energySalesTax.max, dollars(pos(amt) * rules.energySalesTax.rate)));
    else if (c === '110') addDed(c, Math.min(joint ? rules.organDonor.maxJoint : rules.organDonor.max, dollars(pos(amt))));
    else if (c === '116') addDed(c, dollars(pos(amt) * rules.businessInterestRate));
    else if (c === '118') {
      addDed(c, Math.min(rules.educatorExpensesMax, dollars(pos(amt))));
      if (!rules.educatorExpensesMax && pos(amt)) carryNotes.push(`Deduction code 118 (eligible educators) does not exist for ${year}: the $${dollars(pos(amt))} entered is not deducted.`);
    } else if (c === '119' && year < 2026) {
      if (pos(amt)) carryNotes.push(`Deduction code 119 starts in 2026: the $${dollars(pos(amt))} entered is not deducted.`);
    } else if (c === '117') addDed(c, -dollars(Math.abs(amt)));
    else if (c === '112') addDed(c, dollars(amt));
    else addDed(c, dollars(pos(amt)));
  });
  // Codes 109 and 110 are limited per return above; the yearly totals are capped again in case of several rows.
  if (ded['109']) ded['109'] = Math.min(ded['109'], joint ? rules.energySalesTax.maxJoint : rules.energySalesTax.max);
  if (ded['110']) ded['110'] = Math.min(ded['110'], joint ? rules.organDonor.maxJoint : rules.organDonor.max);
  if (ded['118']) ded['118'] = Math.min(ded['118'], (joint ? 2 : 1) * rules.educatorExpensesMax);
  Object.entries(ded).forEach(([c, v]) => { adj[`ded-${c}`] = v; });
  adj['9'] = Object.values(ded).reduce((s, v) => s + v, 0);
  lines['13'] = adj['9'];
  lines['14'] = lines['10'] + lines['11'] + lines['12'] + lines['13'];
  lines['15'] = lines['9'] - lines['14'];

  // ---- Line 16: tax. Below the filing threshold the tax is $0.
  const threshold = joint ? rules.filingThreshold.joint : rules.filingThreshold.single;
  const belowThreshold = lines['9'] < threshold;
  // 763 (WP-M2): lines 1-15 are figured as a resident; line 16 is the Nonresident Allocation Percentage (one decimal),
  // line 17 the nonresident taxable income (line 15 x line 16), line 18 the tax on line 17. No Spouse Tax Adjustment.
  const nr = ctx.residency === 'nonresident' ? ctx.nonresident : undefined;
  let alloc: Record<string, number> = {};
  if (nr) {
    alloc = vaNonresidentAllocation(nr, adj['1'], panelRows(ctx, 'va-additions').some(r => String(r.code) === '12' && pos(r.amount) > 0)
      ? 0 : dollars(lumpSumTotal(ctx, vaLumpSumAddition, 'whole')));
    lines['16-x10'] = alloc['15-x10'];
    lines['17'] = dollars(Math.max(0, lines['15']) * alloc['15-x10'] / 1000);
    lines['16'] = belowThreshold ? 0 : vaTax(lines['17'], rules);
  } else lines['16'] = belowThreshold ? 0 : vaTax(lines['15'], rules);

  // ---- Line 17: Spouse Tax Adjustment (Filing Status 2).
  let staLines: Record<string, number> = {};
  if (!nr) lines['17'] = 0;
  // 760PY has no Spouse Tax Adjustment (a married couple may file the combined return, Filing Status 4, instead).
  if (joint && lines['16'] > 0 && !py && !nr) {
    // Separate VAGI (worksheet at the bottom of p. 12): the spouse's share of FAGI, entered or estimated from the
    // documents each spouse owns, plus the spouse's additions, less the spouse's subtractions.
    const sta = panelRows(ctx, 'va-sta')[0] || {};
    const entered = sta.spouseFagi !== undefined && sta.spouseFagi !== '' && sta.spouseFagi !== null;
    const spouseFagi = entered ? num(sta.spouseFagi) : estimateSpouseFagi(ctx);
    if (!entered && num(fed.adjustmentsCalc?.result) > 0) {
      notes.push('Spouse Tax Adjustment: the spouse\'s share of federal AGI was estimated from the documents and amounts marked as the spouse\'s, less the adjustments to income that belong to the spouse. Enter the spouse\'s share under "Virginia Spouse Tax Adjustment" to make it exact.');
    }
    if (!entered) notes.push(...noteForTypedAmountsWithoutPerson(typedAmountsOfEachSpouse(ctx), 'counted as yours on the Spouse Tax Adjustment worksheet'));
    const spouseVagi = dollars(spouseFagi + addBy.spouse - subBy.spouse);
    const youVagi = lines['9'] - spouseVagi;
    const ownExemption = (who: PersonRole) => rules.exemption + boxes[who] * rules.ageBlindExemption;
    staLines = { '1-you': youVagi, '1-spouse': spouseVagi, '2-you': ownExemption('taxpayer'), '2-spouse': ownExemption('spouse') };
    staLines['3-you'] = youVagi - staLines['2-you'];
    staLines['3-spouse'] = spouseVagi - staLines['2-spouse'];
    const r = vaSpouseTaxAdjustment([staLines['3-you'], staLines['3-spouse']], lines['15'], lines['16'], rules);
    Object.entries(r.lines).forEach(([k, v]) => { staLines[k] = v; });
    lines['17'] = r.sta;
    lines['17-spouse-vagi'] = spouseVagi;
  }
  // 763: line 18 is the tax on line 17 (kept on '16' above while the 760 lines are figured); 763 has no line 16 amount.
  if (nr) { lines['18'] = lines['16']; delete lines['16']; } else lines['18'] = Math.max(0, lines['16'] - lines['17']);

  // ---- Payments: lines 19a to 22.
  const wh = stateWithholding(ctx);
  const whBy: Record<PersonRole, number> = { taxpayer: 0, spouse: 0 };
  ctx.documents.forEach(d => { whBy[joint && d.owner === 'spouse' ? 'spouse' : 'taxpayer'] += d.stateTaxWithheld; });
  lines['19a'] = dollars(whBy.taxpayer);
  lines['19b'] = dollars(whBy.spouse);
  const other = paymentsFromPanel(ctx, { estimated: '20', priorYearOverpayment: '21', extension: '22' });
  lines['20'] = dollars(other.find(p => p.id === 'estimated')?.amount || 0);
  lines['21'] = dollars(other.find(p => p.id === 'prior_year_overpayment')?.amount || 0);
  lines['22'] = dollars(other.find(p => p.id === 'extension')?.amount || 0);

  // ---- Line 24: Schedule OSC (WP-M2). Form 760 and 760PY: line 4 is Virginia taxable income (760 line 15, 760PY line
  // 16), line 7 the tax (line 18). Form 763: the credit for residents of AZ, CA, DC and OR (line 4 = 763 line 17).
  const osc = vaScheduleOsc(ctx, { taxable: nr ? lines['17'] : lines['15'], tax: lines['18'] });
  osc.notes.forEach(n => notes.push(n));
  lines['24'] = Math.min(lines['18'], dollars(osc.total));

  // ---- Line 23: Credit for Low-Income Individuals or Virginia EIC (Schedule ADJ lines 10-17).
  let credit23 = 0;
  let credit23Refundable = false;
  if (creditPath) {
    const lic = panelRows(ctx, 'va-low-income')[0] || {};
    // 760PY: the worksheet shows the whole year's income, additions and subtractions (before the Virginia-period limits).
    const familyVagi = lines['9'] + (py ? (lines['PY-7'] || 0) + dollars(wholeYearBack) : 0) + (separate ? num(sepSpouse.spouseVagi) : 0) + num(lic.dependentsVagi);
    const family = 1 + (married ? 1 : 0) + dependents + (separate ? Math.max(0, Math.round(num(lic.otherDependents))) : 0);
    adj['10'] = dollars(familyVagi);
    adj['11'] = family;
    const qualifiesLic = adj['10'] <= vaPovertyGuideline(family, rules);
    adj['12'] = qualifiesLic ? sectionA : 0;
    adj['13'] = adj['12'] * rules.lowIncome.perExemption;
    adj['14'] = dollars(pos(fed.creditsCalc?.eitc));
    // 760PY and Schedule 763 ADJ line 15: 20% of the federal EIC, nonrefundable.
    const nonrefRate = py || nr ? VA_PY_EIC_RATE : rules.eic.nonrefundableEicRate;
    const nonrefEic = nonrefRate === null ? 0 : dollars(adj['14'] * nonrefRate);
    if (nonrefRate !== null) { adj['15'] = nonrefEic; adj['16a'] = Math.max(adj['13'], nonrefEic); }
    // 760PY: line 16 is the greater of lines 13 and 15, line 17 the lower of it and the tax: no refundable credit.
    adj['16b'] = py || nr ? 0 : dollars(adj['14'] * rules.eic.refundableRate);
    const nonrefBase = nonrefRate === null ? adj['13'] : adj['16a'];
    // Schedule 763 ADJ line 17: the lesser of line 16 and Form 763 line 18 reduced by the Schedule OSC credit.
    const room = rules.eic.nonrefundableAfterOsc || nr ? Math.max(0, lines['18'] - lines['24']) : lines['18'];
    const nonref = Math.min(nonrefBase, room);
    // Line 17: the option that benefits the filer most (a nonrefundable credit is worth only the tax it removes).
    const effectiveNonref = Math.min(nonref, Math.max(0, lines['18'] - lines['24']));
    if (adj['16b'] > 0 && adj['16b'] >= effectiveNonref) { credit23 = adj['16b']; credit23Refundable = true; }
    else credit23 = nonref;
    adj['17'] = credit23;
    if (separate && !sepSpouse.spouseVagi && sepSpouse.spouseVagi !== 0) notes.push('Married filing separately: the low-income credit uses your spouse\'s VAGI too; enter it under "Virginia: your spouse (separate returns)".');
  }
  lines['23'] = credit23;

  // ---- Line 25: Schedule CR credits (typed total, nonrefundable).
  const cr = dollars(pos(panelSum(ctx, 'va-schedule-cr')));
  lines['25'] = cr;

  // ---- Lines 26 to 36. Nonrefundable credits together cannot exceed line 18.
  let room = lines['18'];
  const take = (amt: number) => { const a = Math.min(amt, room); room -= a; return a; };
  const order = rules.eic.nonrefundableAfterOsc || nr ? ['24', '23', '25'] : ['23', '24', '25'];
  const allowed: Record<string, number> = {};
  order.forEach(l => { allowed[l] = l === '23' && credit23Refundable ? credit23 : take(lines[l]); });
  lines['23'] = allowed['23'];
  lines['24'] = allowed['24'];
  lines['25'] = allowed['25'];
  lines['26'] = lines['19a'] + lines['19b'] + lines['20'] + lines['21'] + lines['22'] + lines['23'] + lines['24'] + lines['25'];
  lines['27'] = Math.max(0, lines['18'] - lines['26']);
  lines['28'] = Math.max(0, lines['26'] - lines['18']);
  const vac = panelRows(ctx, 'va-contributions')[0] || {};
  lines['29'] = Math.min(lines['28'], dollars(panelSum(ctx, 'va-payments', 'creditForward')));
  lines['30'] = dollars(pos(vac.commonwealthSavers));
  lines['31'] = dollars(pos(vac.other));
  lines['32'] = 0; // addition to tax, penalty and interest (Form 760C / 760F): not figured
  // Line 33: consumer's use tax (Sales and Use Tax Worksheet, booklet p. 15).
  const ut = panelRows(ctx, 'va-use-tax')[0];
  lines['33'] = ut ? dollars(pos(ut.generalPurchases) * (num(ut.rate) || 0.053) + pos(ut.foodPurchases) * 0.01) : 0;
  lines['34'] = lines['29'] + lines['30'] + lines['31'] + lines['32'] + lines['33'];
  lines['35'] = lines['27'] > 0 ? lines['27'] + lines['34'] : Math.max(0, lines['34'] - lines['28']);
  lines['36'] = Math.max(0, lines['28'] - lines['34']);

  if (belowThreshold) notes.push(`Virginia adjusted gross income is under $${threshold.toLocaleString('en-US')}: your Virginia tax is $0 and you need not file, except to get back tax withheld or paid (booklet p. 3).`);
  if (creditPath && (tpClass === 'full' || tpClass === 'income' || spClass === 'full' || spClass === 'income' || Object.values(mil.basicPay).some(v => v > 0) || Object.values(mil.guard).some(v => v > 0) || panelRows(ctx, 'va-public-employee').length)) {
    notes.push('The low-income credit or Virginia Earned Income Credit gives the lower tax, so the age deduction, the age 65 / blind exemptions and subtraction codes 28, 38 and 39 are not claimed (Schedule ADJ eligibility requirements).');
  }
  if (lines['23'] && credit23Refundable) notes.push(`Refundable Virginia Earned Income Credit: ${Math.round(rules.eic.refundableRate * 100)}% of your federal EIC.`);
  carryNotes.forEach(n => notes.push(n));
  if (ded['106']) notes.push('Long-term health care premiums (code 106) are not deductible in Virginia if you deducted any of these premiums on your federal return.');
  rules.provisional.forEach(n => notes.push(n));

  // ---- Credits and payments for the shared engine, in the order the form limits them.
  const credits: StateCredit[] = [];
  const credit = (id: string, line: string, label: string, amount: number, refundable: boolean) => { if (amount > 0) credits.push({ id, line, label, amount, refundable }); };
  order.forEach(l => {
    if (l === '23') credit(credit23Refundable ? 'va_eic_refundable' : 'low_income_or_eic', '23', credit23Refundable ? 'Refundable Virginia Earned Income Credit' : (adj['13'] && adj['13'] >= (adj['15'] || 0) ? 'Credit for Low-Income Individuals' : 'Virginia Earned Income Credit'), lines['23'], credit23Refundable);
    if (l === '24') credit('other_states', '24', nr ? 'Credit for tax paid to your home state (Schedule OSC, Form 763)' : 'Credit for tax paid to another state (Schedule OSC)', lines['24'], false);
    if (l === '25') credit('schedule_cr', '25', 'Schedule CR credits', lines['25'], false);
  });
  const payments: StatePayment[] = [];
  if (lines['19a'] + lines['19b']) payments.push({ id: 'withholding', line: '19a', label: 'Virginia income tax withheld', amount: lines['19a'] + lines['19b'], sourceIds: wh.sourceIds });
  other.forEach(p => payments.push({ ...p, amount: dollars(p.amount) }));
  const otherTaxes: StateLine[] = [];
  if (lines['33']) otherTaxes.push({ line: '33', label: 'Consumer\'s use tax', amount: lines['33'] });
  if (lines['30']) otherTaxes.push({ line: '30', label: 'Commonwealth Savers contributions from your refund (Schedule VAC)', amount: lines['30'] });
  if (lines['31']) otherTaxes.push({ line: '31', label: 'Voluntary contributions (Schedule VAC)', amount: lines['31'] });

  const prefixed = (prefix: string, rec: Record<string, number>) => Object.fromEntries(Object.entries(rec).map(([k, v]) => [`${prefix}-${k}`, v]));
  Object.assign(lines, prefixed('ADJ', adj), prefixed('A', A), prefixed('ALW', limitLines), prefixed('AGE', ageLines), prefixed('STA', staLines), prefixed('AL', alloc), osc.lines);
  // 760PY: the lines under their 760PY numbers, with the Schedule of Income (SOI-<line>-<column>).
  const out = py ? { ...vaPartYearLines(lines), ...prefixed('SOI', soi) } : lines;
  if (py) {
    notes.unshift(`Part-year resident (Virginia ${py.label}): Form 760PY taxes the income of your Virginia period. Line 7 subtracts the income of your period outside Virginia (${out['7'].toLocaleString('en-US')}); the standard deduction is prorated by the Virginia share of your income (${(out['SD-3-x1000'] === undefined ? 0 : out['SD-3-x1000'] / 10).toFixed(1)}%) and the exemptions${out['4'] ? ' and the age deduction' : ''} by the Ratio Schedule factor for your days of residence (${ratio.toFixed(3)}).`);
    if (married) notes.push('Married couples: Form 760PY lets each spouse prorate by his or her own period of residence, and offers the combined return (Filing Status 4) instead of the Spouse Tax Adjustment. This return uses one period for both spouses and Filing Status 2; Filing Status 4 is not figured.');
  }
  if (nr) {
    notes.unshift(`Nonresident: Form 763 figures your Virginia taxable income as if you were a resident (line 15, ${lines['15'].toLocaleString('en-US')}), keeps the Virginia share of your income (Nonresident Allocation Percentage ${(alloc['15-x10'] / 10).toFixed(1)}%: line 17, ${lines['17'].toLocaleString('en-US')}) and figures the tax on it (line 18).`);
    if (nr.reciprocalWages) notes.push('Your Virginia wages are exempt under the agreement with your home state (Form 763 instructions, "Exceptions for Certain Nonresidents"): they are left out of Column B; other Virginia income stays taxed. For Kentucky and District of Columbia residents the exception needs daily commuting and no place of abode in Virginia (not asked).');
  }

  const step = (line: string, label: string): StateLine => ({ line, label, amount: out[line] });
  const steps: StateLine[] = nr ? [
    step('1', 'Federal adjusted gross income'), step('2', 'Additions (Schedule 763 ADJ)'), step('7', 'Subtractions (Schedule 763 ADJ)'),
    step('9', 'Virginia adjusted gross income'), step(itemized ? '10' : '11', itemized ? 'Itemized deductions (Virginia Schedule A)' : 'Standard deduction'),
    step('12', 'Exemptions'), step('15', 'Virginia taxable income computed as a resident'), step('16-x10', 'Nonresident allocation percentage (x10)'),
    step('17', 'Nonresident taxable income'), step('18', 'Income tax'), step('23', 'Low-income credit or Virginia Earned Income Credit'),
    step('24', 'Credit for tax paid to your home state (Schedule OSC)'), step('25', 'Schedule CR credits'), step('26', 'Total payments and credits'),
    step('27', 'Tax you owe'), step('28', 'Overpayment'), step('35', 'Amount you owe'), step('36', 'Your refund'),
  ] : py ? [
    step('1', 'Federal adjusted gross income'), step('2', 'Additions (Schedule 760PY ADJ)'), step('4', 'Age deduction (prorated)'),
    step('5', 'Social Security of the Virginia period'), step('6', 'State income tax refund received while a resident'),
    step('7', 'Income of the period outside Virginia (Schedule of Income)'), step('8', 'Subtractions (Schedule 760PY ADJ)'),
    step('10', 'Virginia adjusted gross income'),
    step(itemized ? '11' : '12', itemized ? 'Itemized deductions paid while a resident' : 'Standard deduction (prorated)'),
    step('13', 'Prorated exemptions'), step('14', 'Deductions (Schedule 760PY ADJ)'), step('16', 'Virginia taxable income'),
    step('17', 'Tax'), step('18', 'Total tax'), step('23', 'Low-income credit or Virginia Earned Income Credit'),
    step('25', 'Schedule CR credits'), step('26', 'Total payments and credits'), step('27', 'Tax you owe'),
    step('28', 'Overpayment'), step('34', 'Credited forward, contributions and use tax'), step('35', 'Amount you owe'),
    step('36', 'Your refund'),
  ] : [
    step('1', 'Federal adjusted gross income'), step('2', 'Additions (Schedule ADJ)'), step('4', 'Age deduction'),
    step('5', 'Social Security and Tier 1 Railroad Retirement benefits'), step('6', 'State income tax refund'),
    step('7', 'Subtractions (Schedule ADJ)'), step('9', 'Virginia adjusted gross income'),
    step(itemized ? '10' : '11', itemized ? 'Itemized deductions (Virginia Schedule A)' : 'Standard deduction'),
    step('12', 'Exemptions'), step('13', 'Deductions (Schedule ADJ)'), step('15', 'Virginia taxable income'),
    step('16', 'Tax (Tax Rate Schedule)'), step('17', 'Spouse Tax Adjustment'), step('18', 'Net amount of tax'),
    step('23', 'Low-income credit or Virginia Earned Income Credit'), step('24', 'Credit for tax paid to another state'),
    step('25', 'Schedule CR credits'), step('26', 'Total payments and credits'), step('27', 'Tax you owe'),
    step('28', 'Overpayment'), step('34', 'Credited forward, contributions and use tax'), step('35', 'Amount you owe'),
    step('36', 'Your refund'),
  ];

  const refundable = credits.filter(c => c.refundable).reduce((s, c) => s + c.amount, 0);
  const net = lines['18'] - (lines['23'] && !credit23Refundable ? lines['23'] : 0) - lines['24'] - lines['25'] - refundable;
  return {
    net,
    comp: {
      filingStatus: status.code,
      filingStatusLabel: status.label,
      startingPoint: { label: `Form ${nr ? '763' : py ? '760PY' : '760'} line 1: federal adjusted gross income`, amount: lines['1'] },
      stateIncome: lines['9'],
      deductions: lines['10'] + lines['11'] + lines['13'],
      exemptions: lines['12'],
      taxableIncome: nr ? lines['17'] : lines['15'],
      taxBeforeCredits: lines['18'],
      credits,
      otherTaxes,
      payments,
      lines: out,
      steps,
      notes,
      creditedStates: osc.credited,
      // For another state's credit: Virginia AGI (Form 763: the Virginia-source income, allocation line 14 column B) and
      // the tax less the nonrefundable credits other than Schedule OSC.
      creditBase: { income: nr ? Math.max(0, alloc['14-B']) : Math.max(0, lines['9']), tax: Math.max(0, lines['18'] - (credit23Refundable ? 0 : lines['23']) - lines['25']) },
    },
  };
}

/**
 * The spouse's share of federal AGI for the STA worksheet (Step 1), from the documents marked as the spouse's: wages,
 * self-employment profit, interest, dividends, retirement distributions, unemployment, gambling and other income,
 * Social Security (the taxable part in proportion to the spouse's benefits) and the spouse's sales of property.
 * The amounts typed on the federal return count for the person chosen beside them, and each adjustment to income for the
 * person it belongs to (worksheet line 10); one with no person chosen stays with the taxpayer.
 */
export function estimateSpouseFagi(ctx: StateContext): number {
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
  return dollars(t);
}

/** Schedule OSC: residents claim no credit for these states' tax (AZ, CA, OR credit it on their nonresident return; DC refunds it). On Form 763 Virginia credits residents of these states. */
export const VA_OSC_NONRESIDENT = ['AZ', 'CA', 'DC', 'OR'];
/** Border State Computation (760 booklet, Special Circumstances). */
export const VA_BORDER_STATES = ['KY', 'MD', 'NC', 'WV'];
/** States whose residents' Virginia wages, and whose tax on a Virginia resident's wages, the exceptions cover. */
export const VA_RECIPROCAL = ['DC', 'KY', 'MD', 'PA', 'WV'];
/** Schedule OSC line 3 categories: earned or business income and capital gains (wages, business, farm, gains). */
const VA_OSC_QUALIFYING = ['1z', 's1-3', 's1-6', '7', 's1-4'];

/** A percentage to one decimal place, as a whole number of tenths, between 0.1% and 100% (Schedule OSC line 8). */
function vaPctX10(n: number, d: number): number {
  if (d <= 0) return 1000;
  return Math.min(1000, Math.max(1, Math.round((n / d) * 1000 + 1e-9)));
}

/**
 * WP-M2: Form 763 Nonresident Allocation Percentage (2024 and 2025 instructions). Column A lines 1-11 the federal income
 * by type (not reduced by adjustments), line 12 Schedule 763 ADJ line 1; Column B the Virginia-source part from the
 * income split (reciprocal wages already out). Line 15 = line 14 B / line 14 A to one decimal place, 0% to 100%, as
 * tenths (`15-x10`). Federal Social Security and state tax refunds are not on the table.
 */
export function vaNonresidentAllocation(nr: NonresidentInfo, otherStateInterest: number, lumpSumDistributions = 0): Record<string, number> {
  const rows: [string, string[]][] = [['1', ['1z']], ['2', ['2b']], ['3', ['3b']], ['4', ['s1-2a']], ['5', ['s1-3']], ['6', ['7']], ['7', ['s1-4']],
    ['8', ['4b', '5b']], ['9', ['s1-5']], ['10', ['s1-6']], ['11', ['s1-7', 's1-8a', 's1-8b', 's1-8p', 's1-8z']]];
  const L: Record<string, number> = {};
  rows.forEach(([ln, keys]) => {
    L[`${ln}-A`] = dollars(keys.reduce((t, k) => t + num(nr.lines[k]?.federal), 0));
    L[`${ln}-B`] = dollars(keys.reduce((t, k) => t + num(nr.lines[k]?.state), 0));
  });
  L['12-A'] = dollars(otherStateInterest);
  L['12-B'] = 0;
  L['13-A'] = lumpSumDistributions; // a nonresident's pension is not Virginia-source income
  L['14-A'] = rows.reduce((t, [ln]) => t + L[`${ln}-A`], 0) + L['12-A'] + L['13-A'];
  L['14-B'] = rows.reduce((t, [ln]) => t + L[`${ln}-B`], 0);
  L['15-x10'] = L['14-B'] <= 0 ? 0 : L['14-A'] <= 0 ? 1000 : Math.min(1000, Math.round((L['14-B'] / L['14-A']) * 1000 + 1e-9));
  return L;
}

/**
 * WP-M2: Schedule OSC, Credit for Tax Paid to Another State (2024 and 2025 schedules; 760 booklet and 763 instructions).
 * One computation per state, lines `OSC-<ST>-3` to `OSC-<ST>-10` (line 8 as tenths of a percent, `OSC-<ST>-8-x10`).
 * Form 760 / 760PY: no credit for AZ, CA, OR or DC tax; line 3 is the income of the Virginia resident period the income
 * split sources to that state, limited to earned or business income and capital gains (wages of a KY, MD, PA, WV or DC
 * job left out: exempt there), at most the income that state's return taxes; line 5 that state's tax after its own
 * credits, in the share of line 3 in its income (only tax on qualifying income); line 8 = line 3 / line 4 (the Border
 * State Computation's 100% when the only other state is KY, MD, NC or WV, the income is wages or business income and
 * Virginia taxable income is at least line 3); line 9 = line 7 x line 8; line 10 = lesser of lines 5 and 9. Form 763:
 * the home return of a resident of AZ, CA, DC or OR; line 3 its taxable income, line 4 Form 763 line 17, line 8 = line 4
 * / line 3, line 9 = line 5 x line 8, line 10 = lesser of lines 7 and 9.
 */
export function vaScheduleOsc(ctx: StateContext, home: { taxable: number; tax: number }): OtherStateCreditResult {
  const out: OtherStateCreditResult = { total: 0, credited: [], lines: {}, notes: [] };
  const nonresident = ctx.residency === 'nonresident';
  const put = (st: string, k: string, v: number) => { out.lines[`OSC-${st}-${k}`] = v; };
  if (nonresident) {
    const homes = ctx.nonresident?.homeStates || [];
    const returns = (ctx.otherStateReturns as StateReturnCalculation[]).filter(r => VA_OSC_NONRESIDENT.includes(r.state) && homes.includes(r.state) && r.hasIncomeTax && otherStateBase(r).tax > 0);
    for (const r of returns) {
      const base = otherStateBase(r);
      const o3 = dollars(Math.max(0, r.stateTaxableIncome > 0 ? r.stateTaxableIncome : base.income));
      const o4 = dollars(Math.max(0, home.taxable));
      const o5 = dollars(base.tax);
      const o7 = dollars(Math.max(0, home.tax));
      const pct = o4 <= 0 ? 0 : vaPctX10(o4, o3);
      const o9 = dollars(o5 * pct / 1000);
      const o10 = Math.min(o7, o9);
      [['3', o3], ['4', o4], ['5', o5], ['7', o7], ['8-x10', pct], ['9', o9], ['10', o10]].forEach(([k, v]) => put(r.state, k as string, v as number));
      out.total += o10;
      out.credited.push({ fromState: r.state, sourceTaxPaid: o5, homeAttributableTax: o9, creditAllowed: o10 });
      out.notes.push(`Schedule OSC (Form 763): Virginia credits the ${r.state} tax on the income both tax: ${r.state} tax ${o5} x ${(pct / 10).toFixed(1)}% (Virginia taxable income ${o4} / ${r.state} taxable income ${o3}) = ${o9}; credit ${o10}.`);
    }
    return out;
  }
  const all = creditableReturns(ctx);
  const skipped = all.filter(r => VA_OSC_NONRESIDENT.includes(r.state)).map(r => r.state);
  const returns = all.filter(r => !VA_OSC_NONRESIDENT.includes(r.state));
  let nonQualifying = false;
  for (const r of returns) {
    const base = otherStateBase(r);
    const by = sourcedWhileResident(ctx, r);
    const wages = VA_RECIPROCAL.includes(r.state) ? 0 : num(by['1z']);
    const other = VA_OSC_QUALIFYING.filter(k => k !== '1z').reduce((t, k) => t + num(by[k]), 0);
    const qual = Math.max(0, wages + other);
    if (num(by['11']) > qual + 0.5) nonQualifying = true;
    const o3 = dollars(Math.min(qual, base.income));
    if (o3 <= 0) continue;
    const o4 = dollars(Math.max(0, home.taxable));
    const o5 = dollars(base.income > o3 ? base.tax * o3 / base.income : base.tax);
    const o7 = dollars(Math.max(0, home.tax));
    const earnedOrBusiness = wages + num(by['s1-3']);
    const border = returns.length === 1 && VA_BORDER_STATES.includes(r.state) && Math.abs(qual - earnedOrBusiness) < 0.5 && o4 >= o3;
    const pct = border ? 1000 : vaPctX10(o3, o4);
    const o9 = dollars(o7 * pct / 1000);
    const o10 = Math.min(o5, o9);
    [['3', o3], ['4', o4], ['5', o5], ['7', o7], ['8-x10', pct], ['9', o9], ['10', o10]].forEach(([k, v]) => put(r.state, k as string, v as number));
    if (border) put(r.state, 'border', 1);
    out.total += o10;
    out.credited.push({ fromState: r.state, sourceTaxPaid: o5, homeAttributableTax: o9, creditAllowed: o10 });
    out.notes.push(`Schedule OSC for ${r.state}: qualifying income ${o3} of Virginia taxable income ${o4} (${(pct / 10).toFixed(1)}%${border ? ', Border State Computation' : ''}) x Virginia tax ${o7} = ${o9}; ${r.state} tax ${o5}; credit ${o10}.`);
  }
  if (skipped.length) out.notes.push(`No Virginia credit for tax paid to ${skipped.join(', ')}: claim it on that state's nonresident return (Arizona, California, Oregon) or get the District of Columbia withholding refunded (760 booklet, "Exceptions").`);
  if (nonQualifying) out.notes.push('Schedule OSC counts only earned or business income and capital gains taxed by both states: rent, interest, dividends, pensions and other income taxed by the other state get no Virginia credit (rent and K-1 income that is business income are not told apart: both are left out).');
  if (out.credited.length) out.notes.push('Schedule OSC takes the other state\'s income and tax from its return as figured here (its tax after its own credits, its income as its return defines it, not its taxable income after deductions).');
  return out;
}

function computeVa(ctx: StateContext, rules: VaYearRules): StateComputation {
  const base = figureVa(ctx, rules, false);
  const dependentOfOther = !!(ctx.input.taxpayer?.canBeClaimedAsDependent || ctx.input.taxpayer?.claimedAsDependent);
  if (dependentOfOther) return base.comp;
  const withCredit = figureVa(ctx, rules, true);
  // "Claim the deduction or subtraction that gives you the greatest tax benefit": the way with the smaller net tax.
  return withCredit.comp.lines['23'] > 0 && withCredit.net < base.net ? withCredit.comp : base.comp;
}

const PANELS: StatePanelDef[] = [
  {
    key: 'va-interest-facts', section: 'other-income', title: 'Virginia: tax-exempt and U.S. obligation interest',
    officialTitle: 'Schedule ADJ lines 1 and 4',
    shortExplanation: 'Virginia taxes other states\' municipal interest (your 1099-INT box 8 and 1099-DIV box 12 amounts are added for you) and exempts U.S. Treasury and savings bond interest (1099-INT box 3 is subtracted for you). Enter the facts the forms do not show.',
    ratingKey: 'income-1099-misc', size: 'lg',
    fields: [
      { key: 'virginiaExemptInterest', label: 'Part of the box 8 / box 12 tax-exempt interest from Virginia or U.S. possession obligations', kind: 'money' },
      { key: 'otherStateInterestNotReported', label: 'Other states\' bond interest not on a 1099', kind: 'money' },
      { key: 'relatedExpenses', label: 'Expenses related to that interest', kind: 'money' },
      { key: 'usObligationIncomeOther', label: 'Other income from U.S. obligations in federal AGI (e.g. the Treasury part of fund dividends)', kind: 'money' },
    ],
  },
  {
    key: 'va-additions', section: 'other-income', title: 'Virginia additions (Schedule ADJ)',
    officialTitle: 'Schedule ADJ lines 2a-2c', shortExplanation: 'Additions to federal AGI by code, including conformity additions such as bonus depreciation.',
    ratingKey: 'income-1099-misc', size: 'lg', repeatable: true, addLabel: '+ Add addition',
    fields: [
      { key: 'code', label: 'Addition', kind: 'select', options: ADDITION_CODES },
      { key: 'owner', label: 'Whose', kind: 'select', options: OWNER },
      { key: 'amount', label: 'Amount', kind: 'money' },
    ],
  },
  {
    key: 'va-military', section: 'adjustments', title: 'Virginia military subtractions',
    officialTitle: 'Schedule ADJ codes 60, 38, 28',
    shortExplanation: 'Military retirement and survivor benefits (code 60), basic pay on extended active duty over 90 days (code 38, phased out from $15,000 to $30,000) and Virginia National Guard pay (code 28), per person.',
    ratingKey: 'income-1099-r', size: 'lg', repeatable: true, addLabel: '+ Add military income',
    fields: [
      { key: 'owner', label: 'Whose', kind: 'select', options: OWNER },
      { key: 'kind', label: 'Kind', kind: 'select', options: [['benefits', 'Code 60: military retirement, SBP or other military benefits'], ['basicPay', 'Code 38: military basic pay (active duty over 90 days)'], ['guard', 'Code 28: Virginia National Guard pay (up to 39 days)']] },
      { key: 'amount', label: 'Amount included in federal AGI', kind: 'money' },
      { key: 'aboveO6', label: 'National Guard rank above O6 (no $5,500 limit)', kind: 'check' },
    ],
  },
  {
    key: 'va-disability', section: 'adjustments', title: 'Virginia disability income subtraction',
    officialTitle: 'Schedule ADJ line 5', shortExplanation: 'Disability income reported as wages for permanent and total disability, up to $20,000 per person. A person takes this or the age deduction, whichever is larger.',
    ratingKey: 'adj-ira', size: 'sm', repeatable: true, addLabel: '+ Add person',
    fields: [
      { key: 'owner', label: 'Whose', kind: 'select', options: OWNER },
      { key: 'amount', label: 'Disability income in federal AGI', kind: 'money' },
    ],
  },
  {
    key: 'va-public-employee', section: 'adjustments', title: 'Virginia federal or state employee subtraction',
    officialTitle: 'Schedule ADJ code 39', shortExplanation: 'If your salary from all employment was $15,000 or less, the salary from a federal or state job (up to $15,000).',
    ratingKey: 'adj-ira', size: 'sm', repeatable: true, addLabel: '+ Add person',
    fields: [
      { key: 'owner', label: 'Whose', kind: 'select', options: OWNER },
      { key: 'salary', label: 'Salary from the federal or state job', kind: 'money' },
    ],
  },
  {
    key: 'va-subtractions', section: 'adjustments', title: 'Virginia other subtractions (Schedule ADJ)',
    officialTitle: 'Schedule ADJ lines 6a-6d', shortExplanation: 'Other subtractions by code. Social Security, state refunds, unemployment, U.S. obligation interest and the age deduction are figured for you.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add subtraction',
    fields: [
      { key: 'code', label: 'Subtraction', kind: 'select', options: SUBTRACTION_CODES },
      { key: 'owner', label: 'Whose', kind: 'select', options: OWNER },
      { key: 'amount', label: 'Amount included in federal AGI', kind: 'money' },
    ],
  },
  {
    key: 'va-529-deduction', section: 'adjustments', title: 'Virginia Commonwealth Savers (529) contributions',
    officialTitle: 'Schedule ADJ code 104', shortExplanation: 'Contributions to each Commonwealth Savers account you own (Invest529, Prepaid529, CollegeAmerica, CollegeWealth): up to $4,000 per account per year, the rest carried forward; all of it at age 70 or older.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add account',
    fields: [
      { key: 'account', label: 'Account or beneficiary', kind: 'text' },
      { key: 'owner', label: 'Owner of record', kind: 'select', options: OWNER },
      { key: 'contributed', label: 'Contributed this year', kind: 'money' },
      { key: 'carryforward', label: 'Undeducted contributions carried forward from earlier years', kind: 'money' },
    ],
  },
  {
    key: 'va-able-deduction', section: 'adjustments', title: 'Virginia ABLEnow contributions',
    officialTitle: 'Schedule ADJ code 115', shortExplanation: 'Contributions to an ABLEnow account not deducted federally: up to $2,000 per account per year, the rest carried forward; all of it at age 70 or older.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add account',
    fields: [
      { key: 'account', label: 'Account or beneficiary', kind: 'text' },
      { key: 'owner', label: 'Contributor', kind: 'select', options: OWNER },
      { key: 'contributed', label: 'Contributed this year', kind: 'money' },
      { key: 'carryforward', label: 'Undeducted contributions carried forward from earlier years', kind: 'money' },
    ],
  },
  {
    key: 'va-foster-care', section: 'adjustments', title: 'Virginia foster care deduction',
    officialTitle: 'Schedule ADJ code 102', shortExplanation: '$1,000 for each child in your home under permanent foster care whom you claim as a dependent.',
    ratingKey: 'credits-children', size: 'sm',
    fields: [{ key: 'children', label: 'Children under permanent foster care claimed as dependents', kind: 'number' }],
  },
  {
    key: 'va-deductions', section: 'adjustments', title: 'Virginia other deductions (Schedule ADJ)',
    officialTitle: 'Schedule ADJ lines 8a-8c', shortExplanation: 'Other deductions from Virginia AGI by code. The child and dependent care deduction comes from your federal Form 2441.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add deduction',
    fields: [
      { key: 'code', label: 'Deduction', kind: 'select', options: DEDUCTION_CODES },
      { key: 'amount', label: 'Amount', kind: 'signed' },
    ],
  },
  {
    key: 'va-separate-spouse', section: 'credits', title: 'Virginia: your spouse (separate returns)',
    officialTitle: 'Age Deduction Worksheet lines 2 and 7 • Schedule ADJ line 10',
    shortExplanation: 'Married filing separately: the income-based age deduction and the low-income credit use both spouses\' income.',
    ratingKey: 'credits-age-blind', size: 'lg',
    fields: [
      { key: 'spouseFagi', label: 'Your spouse\'s federal adjusted gross income', kind: 'signed' },
      { key: 'spouseTaxableSs', label: 'Your spouse\'s taxable Social Security benefits', kind: 'money' },
      { key: 'spouseVagi', label: 'Your spouse\'s Virginia adjusted gross income', kind: 'signed' },
      { key: 'spouseClaimsAgeDeduction', label: 'My spouse also claims an income-based age deduction', kind: 'check' },
    ],
  },
  {
    key: 'va-sta', section: 'credits', title: 'Virginia Spouse Tax Adjustment',
    officialTitle: 'Form 760 line 17 • STA Worksheet', shortExplanation: 'Joint returns: the spouse\'s share of federal AGI (Step 1 line 11 of the worksheet). Leave empty to estimate it from the documents marked as the spouse\'s.',
    ratingKey: 'credits-other-dependents', size: 'sm',
    fields: [{ key: 'spouseFagi', label: 'Spouse\'s share of federal AGI', kind: 'signed' }],
  },
  {
    key: 'va-low-income', section: 'credits', title: 'Virginia low-income credit: family income',
    officialTitle: 'Schedule ADJ line 10', shortExplanation: 'Family VAGI includes the VAGI of each dependent with income (and, on a separate return, dependents your spouse claims).',
    ratingKey: 'credits-children', size: 'sm',
    fields: [
      { key: 'dependentsVagi', label: 'Total VAGI of your dependents', kind: 'money' },
      { key: 'otherDependents', label: 'Separate returns: dependents not claimed on your return', kind: 'number' },
    ],
  },
  {
    key: 'va-schedule-cr', section: 'credits', title: 'Virginia Schedule CR credits',
    officialTitle: 'Form 760 line 25 • Schedule CR Section 5 Part 1 line 1A', shortExplanation: 'Credits from Schedule CR (for example land preservation, political contributions, pass-through entity tax). Enter the total from line 1A.',
    ratingKey: 'credits-other-dependents', size: 'sm',
  },
  {
    ...paymentsPanel('VA'),
    title: 'Virginia estimated and other payments',
    officialTitle: 'Form 760 lines 20-22 and 29',
    fields: [
      ...(paymentsPanel('VA').fields || []),
      { key: 'creditForward', label: 'Line 29: part of the overpayment to credit to next year', kind: 'money' },
    ],
  },
  {
    key: 'va-contributions', section: 'credits', title: 'Virginia contributions from your refund',
    officialTitle: 'Form 760 lines 30-31 • Schedule VAC', shortExplanation: 'Commonwealth Savers contributions and other voluntary contributions made with the return.',
    ratingKey: 'credits-other-dependents', size: 'sm',
    fields: [
      { key: 'commonwealthSavers', label: 'Line 30: Commonwealth Savers contributions', kind: 'money' },
      { key: 'other', label: 'Line 31: other voluntary contributions', kind: 'money' },
    ],
  },
  {
    key: 'va-use-tax', section: 'credits', title: 'Virginia consumer\'s use tax',
    officialTitle: 'Form 760 line 33 • Sales and Use Tax Worksheet', shortExplanation: 'Sales tax on purchases from retailers that did not charge Virginia sales tax.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'generalPurchases', label: 'General merchandise purchased without sales tax', kind: 'money' },
      { key: 'rate', label: 'Rate where delivered', kind: 'select', options: [['0.053', '5.3% (most of Virginia)'], ['0.06', '6% (Northern Virginia, Hampton Roads, Central Virginia)'], ['0.063', '6.3% (localities with the additional local option tax)'], ['0.07', '7% (Historic Triangle)']] },
      { key: 'foodPurchases', label: 'Food for home consumption and personal hygiene products (1%)', kind: 'money' },
    ],
  },
];

export const VA: StateModule<VaYearRules> = {
  code: 'VA',
  name: 'Virginia',
  forms: { resident: 'Form 760', nonresident: 'Form 763' },
  years: VA_RULES,
  computeResident: computeVa,
  // WP-M1: Form 760PY with the Virginia Schedule of Income: figureVa reads ctx.partYear (the "760PY" branches).
  partYear: { method: 'prorated_deductions', form: 'Form 760PY (part-year resident)', compute: computeVa },
  // WP-M2: Form 763, figureVa reads ctx.nonresident (the "763" branches): tax on line 15 times the allocation percentage.
  nonresident: { method: 'income_ratio', form: 'Form 763 (nonresident)', compute: computeVa },
  // WP-M2: Schedule OSC; figureVa calls vaScheduleOsc at line 24. On Form 763 Virginia credits the tax residents of these
  // states pay at home (763 instructions, "Credit For Taxes Paid To Another State").
  otherStateCredit: { form: 'Schedule OSC', nonresidentCreditFor: VA_OSC_NONRESIDENT, compute: (ctx, _rules, home) => vaScheduleOsc(ctx, { taxable: home.income, tax: home.tax }) },
  // Not used while `nonresident` is set. Pre-M2: the old table's nonresident method (income sourced to Virginia less the whole standard deduction), with
  // this year's standard deduction and the one rate schedule for every status.
  legacyNonresidentTax: (sourced, status, rules) => {
    const s = vaFilingStatus(status).code;
    const deduction = s === '2' ? rules.standardDeduction.joint : s === '3' ? rules.standardDeduction.separate : rules.standardDeduction.single;
    const taxable = Math.max(0, sourced - deduction);
    return { taxable, tax: r2(bracketTax(taxable, rules.brackets)), deduction };
  },
  // Form 763 instructions, "Exceptions for Certain Nonresidents" (2024 and 2025): salaries and wages of residents of KY
  // and DC (daily commuters without a Virginia abode) and of MD, PA and WV (taxed at home) are exempt. Wages only.
  treatmentOfFederalLossAmounts: {
    // 23VAC10-110-81: there is no separate Virginia net operating loss.
    netOperatingLoss: { kind: 'follows_federal' },
  },
  reciprocalWith: ['DC', 'KY', 'MD', 'PA', 'WV'],
  panels: PANELS,
};
