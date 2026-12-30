/**
 * Pennsylvania (WP-S0 pilot): resident Form PA-40 for tax years 2024, 2025 and 2026, line by line.
 *
 * Sources, read 2026-11-29 on pa.gov (documents/formsandpublications/formsforindividuals/pit/documents/<year>/):
 * - PA-40 and its instruction booklet (2024_pa-40in.pdf, 2025_pa-40in.pdf): lines 1a-36, rounding (booklet p. 4),
 *   income classes (pp. 8-20), Line 10 (p. 20-21), payments (p. 21), credits (pp. 22-23), use tax (pp. 22-23).
 * - PA-40 Schedule SP (tax forgiveness), Schedule O (other deductions), Schedule DC (child and dependent care
 *   enhancement credit), with their instructions, for 2024 and 2025.
 * The 2026 PA-40 is not published yet; 2026 uses the figures the law fixes (see PA_RULES[2026]).
 *
 * Pennsylvania does not start from federal AGI. It taxes eight classes of income; a loss in one class cannot reduce
 * another, and spouses cannot offset each other's income and losses (booklet p. 15), so every class is figured per
 * person and the lines of a joint return are built from each spouse's net amounts.
 *
 * Part-year residents (WP-M1): the same PA-40, with only the PA part of each class (paPartYearShare).
 * WP-M2 (read 2026-12-03, PA-40 booklets 2024 and 2025 and PA Schedule G-L with instructions, rev. 03-24): nonresidents
 * file the same PA-40 with only PA-source income (computePa with the nonresident split; wages of a resident of a
 * reciprocal state left out), and the resident credit is Schedule G-L (`paOtherStateCredit`, line 22). Local taxes are
 * their own returns (WP-L2): the Act 32 earned income tax (src/local-rules/pa-act32-eit.ts) reads each person's lines
 * 1a, 1b and 4 from this return (`taxpayer-1a`, ...); the Philadelphia taxes (src/local-rules/pa-philadelphia.ts) read
 * Schedule SP line 15 (`SP-15`); the local services tax is src/local-rules/pa-lst.ts. Left to other packages: the return
 * itself (WP-O3).
 */
import type { FilingStatus, IncomeSource, PersonRole, TaxYear } from '../types.js';
import type { OtherStateCreditHome, OtherStateCreditResult, StateComputation, StateContext, StateCredit, StateLine, StateModule, StatePanelDef, StatePayment, StateYearRulesBase } from './types.js';
import { form4797Amounts, creditableReturns, dollars, otherStateBase, sourcedWhileResident, num, panelItems, panelRows, panelSum, paymentsFromPanel, paymentsPanel, pos, r2, stateWithholding, typedOtherIncomeOfPerson } from './common.js';
import { capitalGainsFromOtherFormsByTerm, w2Box12Entries } from '../income-docs.js';
import { studentLoanInterestFromSavedStatePanelNote, studentLoanInterestPaidBySpouse } from './adjustments-of-each-spouse.js';
import { alimonyNotOnFederalReturnOrTyped, alimonyReceivedAmounts } from './alimony-amounts.js';
import { rentBeforeLossLimitOfState, type PartYearInfo } from './residency.js';
import { federalOtherIncomeInTypedAmountField, otherIncomeOnStateLines, type OtherIncomeOnStateLines, type StateLineOfOtherIncome } from './schedule-one-other-income.js';

const DOCS = 'https://www.pa.gov/content/dam/copapwp-pagov/en/revenue/documents/formsandpublications/formsforindividuals/pit/documents';

export interface PaYearRules extends StateYearRulesBase {
  /** Line 12: "Multiply Line 11 by 3.07 percent (0.0307)". */
  rate: number;
  /** Schedule O Section I: IRC 529 contributions deductible per beneficiary, per taxpayer (and per spouse). */
  limit529PerBeneficiary: number;
  /** Schedule O Section II: the annual federal gift tax exclusion that limits PA ABLE contributions. */
  ableLimit: number;
  /** Schedule O line 7: student loan interest deduction cap, or null in a year with no such deduction. */
  studentLoanInterestMax: number | null;
  /** Schedule SP Eligibility Income Tables 1 and 2: the 100% limit, the amount added per dependent child, the step. */
  forgiveness: { unmarried: number; married: number; perDependent: number; step: number };
  /** Schedule DC chart: the most credit allowed, by PA taxable income and number of qualifying persons. */
  careCreditCap: { incomeLimit: number; atOrBelow: [number, number]; above: [number, number] };
  /** Use Tax Worksheet line 4 rates and Table 1 (estimated use tax by PA-40 line 9). */
  useTax: {
    rates: { state: number; allegheny: number; philadelphia: number };
    table: { upTo: number; state: number; allegheny: number; philadelphia: number }[];
    over: { state: [number, number]; allegheny: [number, number]; philadelphia: [number, number] };
  };
  /** Gross PA taxable income above which a return is required (booklet p. 4). */
  filingThreshold: number;
  /**
   * Working Pennsylvanians Tax Credit: a share of the federal EITC, refundable, figured by the Department (no PA-40
   * line). null for a year without it. max null: no published cap beyond the share itself.
   */
  wptc: { rate: number; max: number | null } | null;
  /**
   * Schedule UE line 6: the federal standard mileage rate for business use. Schedule UE instructions (2025, p. 3): "If
   * the IRS has changed the federal mileage allowance during the tax year, use the higher allowance."
   */
  mileageRate: number;
  /** Figures of this year that no published form for the year confirms yet (shown as a note on every return). */
  provisional: string[];
}

/** Use tax Table 1 as printed in the 2024 and 2025 booklets (p. 22): identical in both years. */
const USE_TAX_TABLE: PaYearRules['useTax'] = {
  rates: { state: 0.06, allegheny: 0.07, philadelphia: 0.08 },
  table: [
    { upTo: 15000, philadelphia: 8, allegheny: 7, state: 6 },
    { upTo: 30000, philadelphia: 17, allegheny: 14, state: 12 },
    { upTo: 50000, philadelphia: 22, allegheny: 19, state: 17 },
    { upTo: 75000, philadelphia: 30, allegheny: 26, state: 23 },
    { upTo: 100000, philadelphia: 43, allegheny: 37, state: 32 },
    { upTo: 150000, philadelphia: 59, allegheny: 52, state: 44 },
    { upTo: 200000, philadelphia: 76, allegheny: 66, state: 57 },
  ],
  // "> $200,000: .03% (0.0003) of PA-40 Line 9 ... for PA or $75 whichever amount is smaller, .035% for Allegheny
  // County or $88 ..., .04% for Philadelphia County or $100".
  over: { state: [0.0003, 75], allegheny: [0.00035, 88], philadelphia: [0.0004, 100] },
};

const FORGIVENESS = { unmarried: 6500, married: 13000, perDependent: 9500, step: 250 };
const CARE_CAP: PaYearRules['careCreditCap'] = { incomeLimit: 43000, atOrBelow: [1050, 2100], above: [600, 1200] };

export const PA_RULES: Partial<Record<TaxYear, PaYearRules>> = {
  2024: {
    sources: [`${DOCS}/2024/2024_pa-40in.pdf`, `${DOCS}/2024/2024_pa-40sp.pdf`, `${DOCS}/2024/2024_pa-40o.pdf`, `${DOCS}/2024/2024_pa-40dc.pdf`],
    rate: 0.0307,
    // Booklet p. 20: "Pennsylvania allows a maximum deduction of $18,000 per beneficiary"; ABLE: "$18,000".
    limit529PerBeneficiary: 18000,
    ableLimit: 18000,
    // Booklet p. 20: "PA law allows four deductions" (MSA, HSA, 529, ABLE): no student loan interest in 2024.
    studentLoanInterestMax: null,
    forgiveness: FORGIVENESS,
    careCreditCap: CARE_CAP,
    useTax: USE_TAX_TABLE,
    filingThreshold: 33,
    wptc: null, // created by the 2025-26 budget, starting with tax year 2025
    mileageRate: 0.67, // irs.gov Standard mileage rates: 2024 business 67 cents (IR-2023-239)
    provisional: [],
  },
  2025: {
    sources: [`${DOCS}/2025/2025_pa-40in.pdf`, `${DOCS}/2025/2025_pa-40sp.pdf`, `${DOCS}/2025/2025_pa-40o.pdf`, `${DOCS}/2025/2025_pa-40dc.pdf`],
    rate: 0.0307,
    // Booklet p. 20: "$19,000 per beneficiary, per taxpayer"; Schedule O: "Limit $19,000 per beneficiary".
    limit529PerBeneficiary: 19000,
    ableLimit: 19000,
    // Booklet p. 20 and Schedule O line 7: "Student Loan Interest, up to $2,500, may be claimed as a deduction."
    studentLoanInterestMax: 2500,
    forgiveness: FORGIVENESS,
    careCreditCap: CARE_CAP,
    useTax: USE_TAX_TABLE,
    filingThreshold: 33,
    // pa.gov WPTC page: "The state credit equals 10 percent of your federal credit." "The maximum state credit is
    // $805." "This is a refundable tax credit" and "The Department of Revenue will automatically calculate your WPTC."
    wptc: { rate: 0.10, max: 805 },
    mileageRate: 0.70, // irs.gov Standard mileage rates: 2025 business 70 cents (IR-2024-312)
    provisional: [],
  },
  // 2026: the PA-40, its booklet and schedules are not published (2026_pa-40in.pdf, 2026_pa-40.pdf, 2026_pa-40sp.pdf
  // and 2026_pa-40o.pdf returned 404 on 2026-11-29). The rate is read from the 2026 REV-413 (I) estimated-tax
  // worksheet; the ABLE limit from Rev. Proc. 2025-32 section 4.42(1) (the 2026 gift tax exclusion, "$19,000"). The
  // other figures are the 2025 ones written out as 2026 data (the law sets them; no 2026 form confirms them yet), and
  // every 2026 return says so in a note.
  2026: {
    sources: [`${DOCS}/2026/2026_rev-413i.pdf`, 'https://www.irs.gov/pub/irs-drop/rp-25-32.pdf', `${DOCS}/2025/2025_pa-40in.pdf`],
    rate: 0.0307, // REV-413 (I) 2026, worksheet: "Multiply Line 1 by 3.07 percent (0.0307)"
    limit529PerBeneficiary: 19000,
    ableLimit: 19000,
    studentLoanInterestMax: 2500,
    forgiveness: FORGIVENESS,
    careCreditCap: CARE_CAP,
    useTax: USE_TAX_TABLE,
    filingThreshold: 33,
    wptc: { rate: 0.10, max: null },
    // irs.gov Standard mileage rates: 2026 business 72.5 cents Jan. 1 - June 30 (IR-2025-128), 76 cents July 1 - Dec. 31
    // (IR-2026-29). The higher one, by the 2025 Schedule UE instruction (no 2026 Schedule UE yet).
    mileageRate: 0.76,
    provisional: [
      'The 2026 PA-40 and its schedules are not published yet: the 529 limit ($19,000), the student loan interest cap, the Schedule SP and Schedule DC tables, the use tax table and the Schedule UE "higher mileage allowance" rule are the 2025 ones.',
      'Working Pennsylvanians Tax Credit 2026: 10% of the federal EITC; the Department has not published a 2026 maximum.',
    ],
  },
};

const isJointPa = (status: FilingStatus) => status === 'married_joint';

/** PA filing status (PA-40 header; booklet p. 7): S, J or M. Head of household and qualifying surviving spouse file S. */
export function paFilingStatus(status: FilingStatus): { code: 'S' | 'J' | 'M'; label: string } {
  if (status === 'married_joint') return { code: 'J', label: 'Married, Filing Jointly' };
  if (status === 'married_separate') return { code: 'M', label: 'Married, Filing Separately' };
  return { code: 'S', label: 'Single' };
}

export type Classes = { comp: number; ue: number; interest: number; dividends: number; business: number; gains: number; rents: number; estate: number; gambling: number };
const emptyClasses = (): Classes => ({ comp: 0, ue: 0, interest: 0, dividends: 0, business: 0, gains: 0, rents: 0, estate: 0, gambling: 0 });

/** The W-2 box 12 codes for employee deferrals that PA taxes as compensation (booklet p. 12, "Contributions"). */
const PA_TAXED_DEFERRAL_CODES = ['D', 'E', 'F', 'G', 'H', 'S'];

/**
 * PA treatment of one Form 1099-R (booklet pp. 12-14, 1099-R Filing Tips). Returns the part that is compensation
 * (line 1a), the part that is interest (Schedule A line 11), and the box 1 amount that is Schedule SP line 4 income.
 */
export function pa1099R(src: IncomeSource, facts: { paBasis?: number; eligiblePlanRetired?: boolean; paPublicSystem?: boolean; purchasedAnnuity?: boolean; under59HalfAllYear?: boolean }): { comp: number; interest: number; spInsurance: number; note: string } {
  const gross = pos(src.grossDistribution ?? src.amount);
  const taxableFed = pos(src.amount);
  const codes = String(src.distributionCode || '').toUpperCase().replace(/[^0-9A-Z]/g, '').split('');
  const has = (c: string) => codes.includes(c);
  const ira = !!src.iraSepSimple;
  const spInsurance = has('4') ? gross : 0;
  // Tip 3: SERS, PSERS, PMRS and the U.S. Civil Service disability plan are never taxable.
  if (facts.paPublicSystem) return { comp: 0, interest: 0, spInsurance, note: 'PA public retirement system: not taxable' };
  // Codes 3D, 4D and 7D, or D with any code: an annuity, taxable as interest to the extent taxable federally (tip 5).
  if (has('D')) return { comp: 0, interest: taxableFed, spInsurance, note: 'Annuity (code D): interest to the extent federally taxable' };
  // Codes G and H: rollovers, not taxable. A 60-day rollover of the whole distribution is not taxable either.
  if (has('G') || has('H')) return { comp: 0, interest: 0, spInsurance, note: 'Rollover: not taxable' };
  const rolled = pos(src.rolledOver);
  if (rolled > 0 && rolled >= gross) return { comp: 0, interest: 0, spInsurance, note: 'Rolled over in full: not taxable' };
  // Codes 8 and P (booklet p. 13): earnings on, and excess employer, contributions returned are compensation (line 1a)
  // to the extent federally taxable.
  if (has('8') || has('P')) return { comp: taxableFed, interest: 0, spInsurance, note: 'Excess contributions returned (code 8 / P): compensation' };
  // Tip 11 excludes "Code 7 from annuities or endowment contracts purchased by you from insurance companies or
  // charitable gift annuities": those are interest (PA Schedule A lines 11-12) to the extent federally taxable.
  if (has('7') && facts.purchasedAnnuity) return { comp: 0, interest: taxableFed, spInsurance, note: 'Purchased or charitable gift annuity (code 7): interest to the extent federally taxable' };
  // Booklet p. 12: IRA distributions are not taxable when "Received ... on or after reaching the age of 59 1/2". A code 7
  // from an IRA for a person who was under 59 1/2 all year is taxed on a cost recovery basis like codes 1 and 2.
  const iraUnderAge = ira && has('7') && !!facts.under59HalfAllYear;
  // Codes 3, 4, 6 and 7 (tip 11), and Q (qualified Roth distribution, age 59 1/2 or older): not taxable.
  if (!iraUnderAge && (has('3') || has('4') || has('6') || has('7') || has('Q'))) return { comp: 0, interest: 0, spInsurance, note: 'Retirement, death or disability distribution: not taxable' };
  // Codes 1, 2, J and the rest: taxable to the extent the distribution exceeds the PA basis (cost recovery, tip 1), unless
  // code 2 from an eligible employer plan after retiring under its conditions (tip 2). An IRA is never such a plan:
  // "Distributions you receive after retiring but before age 59 1/2 are taxable even if you receive substantially equal
  // payments" (booklet p. 12).
  if (has('2') && facts.eligiblePlanRetired && !ira) return { comp: 0, interest: 0, spInsurance, note: 'Eligible employer plan after retirement: not taxable' };
  const basis = facts.paBasis !== undefined ? pos(facts.paBasis) : pos(src.employeeContributions);
  const notRolled = Math.max(0, gross - rolled);
  return { comp: Math.max(0, notRolled - basis), interest: 0, spInsurance, note: `Cost recovery: ${notRolled} less PA basis ${basis}` };
}

/** True when a person born on `dob` (YYYY-MM-DD) is under 59 1/2 on Dec. 31 of `year` (reaches it after the year ends). */
export function under59HalfAllYear(dob: string | undefined, year: number): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dob || '');
  if (!m) return false;
  // 59 1/2 is reached on the date 59 years and 6 months after birth.
  let y = Number(m[1]) + 59;
  let mo = Number(m[2]) + 6;
  if (mo > 12) { mo -= 12; y += 1; }
  return y > year;
}

/**
 * PA Schedule UE for one job (2025 schedule, Sections I-VII and Lines A-J). `r` is a row of the Schedule UE panel.
 * Returns the lines; J > 0 goes on PA-40 line 1b, J < 0 (reimbursements over expenses) is added to line 1a. A row
 * saved before WP-S1 with only `amount` is taken as Line H.
 */
export function paScheduleUE(r: Record<string, unknown>, mileageRate: number): Record<string, number> {
  const d = (k: string) => dollars(pos(r[k]));
  const L: Record<string, number> = {};
  const detailed = Object.keys(r).some(k => !['id', 'owner', 'employer', 'amount'].includes(k) && (r[k] === true || num(r[k]) !== 0));
  if (!detailed) {
    L.H = d('amount');
    L.I = 0;
    L.J = L.H;
    return L;
  }
  L['5'] = d('unionDues') + d('workClothes') + d('tools') + d('licenses');
  L['6'] = dollars(pos(r.businessMiles) * mileageRate);
  // Line 7c: "Divide Line 7b by Line 7a and enter the result rounded to six decimal places."
  L['7c'] = pos(r.totalMiles) > 0 ? Math.round(Math.min(1, pos(r.actualBusinessMiles) / pos(r.totalMiles)) * 1e6) / 1e6 : 0;
  L['9'] = d('vehicleExpenses') + d('vehicleDepreciation');
  L['10'] = dollars(L['9'] * L['7c']);
  // Line 15: "Add Lines 6 or 10, and Lines 11, 12, 13, and 14" (one vehicle method; meals and entertainment 100%).
  L['15'] = (L['6'] > 0 ? L['6'] : L['10']) + d('parkingTolls') + d('travelLodging') + d('meals') + d('entertainment');
  L['16'] = d('miscellaneous');
  // Section IV: only when all three questions D1-D3 are answered yes. Line j: square footage ratio rounded to 2 places.
  const pct = pos(r.totalSqft) > 0 ? Math.round(Math.min(1, pos(r.workAreaSqft) / pos(r.totalSqft)) * 100) / 100 : 0;
  L['17'] = r.officeTestsMet ? dollars(pos(r.officeExpenses) * pct) + d('officeSupplies') : 0;
  // Section V: distance test E3 = E1 - E2 must be 35 miles or more.
  const e3 = pos(r.milesOldHomeNewWork) - pos(r.milesOldHomeOldWork);
  L['20'] = e3 >= 35 ? d('movingTransport') + d('movingTravel') : 0;
  // Section VI: F1 yes, F2 and F3 no.
  L['24'] = r.educationRequired && !r.educationMinimumOrNewTrade ? d('tuition') + d('courseMaterials') + d('educationTravel') : 0;
  L['25'] = d('depreciation'); // Section VII: PA allows no bonus depreciation; Section 179 as allowed by the IRC
  L.H = L['5'] + L['15'] + L['16'] + L['17'] + L['20'] + L['24'] + L['25'];
  L.I = d('reimbursements');
  L.J = L.H - L.I;
  return L;
}

/** The Schedule SP forgiveness decimal (Eligibility Income Tables 1 and 2). */
export function paForgivenessDecimal(eligibilityIncome: number, married: boolean, dependents: number, t: PaYearRules['forgiveness']): number {
  const limit = (married ? t.married : t.unmarried) + dependents * t.perDependent;
  if (eligibilityIncome <= limit) return 1;
  const steps = Math.ceil((eligibilityIncome - limit) / t.step);
  return steps >= 10 ? 0 : Math.round((1 - steps * 0.1) * 10) / 10;
}

/** Use Tax Table 1 (booklet p. 22) for PA-40 line 9 and the area's rate. */
export function paUseTaxTable(line9: number, area: 'state' | 'allegheny' | 'philadelphia', t: PaYearRules['useTax']): number {
  const row = t.table.find(r => line9 <= r.upTo);
  if (row) return row[area];
  const [rate, max] = t.over[area];
  return Math.min(max, dollars(line9 * rate));
}

/** A person died during the tax year (FilerInfo.dateOfDeath in the year). */
const diedInYear = (dod: string | undefined, year: number): boolean => /^\d{4}-\d{2}-\d{2}$/.test(dod || '') && Number(String(dod).slice(0, 4)) === year;

/** Days from Jan. 1 to the date of death, both counted (Schedule SP annualization). */
function daysLived(dod: string, year: number): number {
  const start = Date.UTC(year, 0, 1);
  const [y, m, d] = dod.split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - start) / 86400000) + 1;
}

/** WP-M1: the part of one income item (a residency-split reference such as 'w2:3') that belongs to Pennsylvania. */
function paItemShare(py: PartYearInfo, ref: string): number {
  const it = py.items.find(i => i.ref === ref);
  if (!it || !it.amount) return py.dayShare;
  const pa = it.parts.filter(p => p.periodState === 'PA' || p.sourceState === 'PA').reduce((t, p) => t + p.amount, 0);
  return pa / it.amount;
}

/** The share of federal lines that belongs to Pennsylvania (by days when the lines are empty). */
function paLineShare(py: PartYearInfo, keys: string[]): number {
  const fed = keys.reduce((t, k) => t + (py.lines[k]?.federal || 0), 0);
  const st = keys.reduce((t, k) => t + (py.lines[k]?.state || 0), 0);
  return fed ? st / fed : py.dayShare;
}

/** Positive classes added, as line 9 adds them (for Schedule SP line 6). */
function classTotal(x: Classes): number {
  return Math.max(0, x.comp - x.ue) + Math.max(0, x.interest) + Math.max(0, x.dividends) + Math.max(0, x.business)
    + Math.max(0, x.gains) + Math.max(0, x.rents) + Math.max(0, x.estate) + Math.max(0, x.gambling);
}

/**
 * WP-M1: a part-year resident's classes. W-2 compensation is already the PA part (`w2Comp`); other compensation follows
 * the retirement lines, unreimbursed expenses follow compensation, and each other class the federal lines it comes from.
 * This module's reading: the PA classes are not the federal lines, so the federal split is used as the share.
 */
export function paPartYearShare(x: Classes, w2Comp: number, py: PartYearInfo): void {
  const otherComp = x.comp - w2Comp;
  x.comp = w2Comp + otherComp * paLineShare(py, ['4b', '5b']);
  x.ue = x.ue * paLineShare(py, ['1z']);
  x.interest *= paLineShare(py, ['2b']);
  x.dividends *= paLineShare(py, ['3b']);
  x.business *= paLineShare(py, ['s1-3', 's1-6']);
  x.gains *= paLineShare(py, ['7', 's1-4']);
  x.rents *= paLineShare(py, ['s1-5']);
  x.estate *= paLineShare(py, ['s1-5']);
  x.gambling *= paLineShare(py, ['s1-8b']);
}

/**
 * PA class of each federal Schedule 1 amount. PA-40 booklet (2024, 2025): "Jury fees (Line 1a)"; PA Schedule A takes "any
 * amount paid out of an Archer Medical Savings Account or Health Savings Account that is includable in the gross income
 * ... for federal income tax purposes". PIT Guide: stock options when exercised and nonqualified deferred compensation
 * are compensation, and income for the use of tangible property is rent. PA has only its eight classes of income.
 */
const PA_ENTER_BY_CLASS = 'enter it under "PA income by class" in the class it belongs to.';
const PA_NO_CLASS_KNOWN = `Pennsylvania taxes only its eight classes of income, and the federal line does not say which one this is: if it is in one of them, ${PA_ENTER_BY_CLASS}`;
const PA_CLASS_OF_OTHER_INCOME: StateLineOfOtherIncome = {
  '8c': { leftOut: `Pennsylvania does not tax a canceled personal debt. A canceled business or rental debt belongs in the class of that activity: ${PA_ENTER_BY_CLASS}` },
  '8e medical savings account': { line: 'interest' },
  '8e typed': { leftOut: `Payments from a long-term care contract are not PA income unless the contract refunds its reserves: then ${PA_ENTER_BY_CLASS}` },
  '8f': { line: 'interest' }, '8g': { leftOut: PA_NO_CLASS_KNOWN }, '8h': { line: 'comp' }, '8i': { leftOut: PA_NO_CLASS_KNOWN },
  '8j': { leftOut: PA_NO_CLASS_KNOWN }, '8k': { line: 'comp' }, '8l': { line: 'rents' }, '8m': { leftOut: PA_NO_CLASS_KNOWN },
  '8n': { leftOut: PA_NO_CLASS_KNOWN }, '8o': { leftOut: PA_NO_CLASS_KNOWN }, '8q': { line: 'interest' },
  '8r': { leftOut: `Pennsylvania does not tax a scholarship or fellowship given for need or academic achievement. If you worked for it, it is compensation: ${PA_ENTER_BY_CLASS}` },
  '8t': { line: 'comp' }, '8u': { line: 'comp' }, '8v': { leftOut: PA_NO_CLASS_KNOWN },
};
const PA_CLASS_LINE_NAMES: Record<string, string> = { comp: 'Compensation (line 1a)', interest: 'Interest (line 2)', rents: 'Rents and royalties (line 6)' };
/** The amounts by class; `peopleOnReturn` leaves out a spouse who files their own PA-40. */
function paOtherIncomeByClass(ctx: StateContext, peopleOnReturn: PersonRole[]): OtherIncomeOnStateLines {
  const ownItems = peopleOnReturn.length > 1 ? ctx.input : {
    ...ctx.input,
    otherIncome: { ...ctx.input.otherIncome, otherIncomeItems: (ctx.input.otherIncome?.otherIncomeItems || []).filter(i => i.owner !== 'spouse') },
    adjustments: { ...ctx.input.adjustments, msaDistributions: (ctx.input.adjustments?.msaDistributions || []).filter(d => d.owner !== 'spouse') },
  };
  const ownForms = (ctx.federal.form8889PartsIIAndIII || []).filter(f => peopleOnReturn.includes(f.owner));
  const own: StateContext = { ...ctx, input: ownItems, federal: { ...ctx.federal, form8889PartsIIAndIII: ownForms } };
  const out = otherIncomeOnStateLines(own, 'PA', PA_CLASS_OF_OTHER_INCOME, cls => panelRows(ctx, 'pa-income-by-class').filter(r => String(r.incomeClass || 'business') === cls && !r.replacesFederalK1 && (peopleOnReturn.length > 1 || r.owner !== 'spouse')), cls => PA_CLASS_LINE_NAMES[cls]);
  const typedLine8z = peopleOnReturn.reduce((t, p) => t + pos(typedOtherIncomeOfPerson(own)[p]['8z']), 0);
  if (typedLine8z) out.notes.push(`Not added: $${dollars(typedLine8z).toLocaleString('en-US')} of other income (Schedule 1 line 8z). ${PA_NO_CLASS_KNOWN}`);
  return out;
}

function computePa(ctx: StateContext, rules: PaYearRules): StateComputation {
  const fedStatus = ctx.input.filingStatus;
  const filing = panelRows(ctx, 'pa-filing')[0] || {};
  // Booklet p. 7: spouses must file separately (M) when either is individually liable for child or spousal support, a
  // DHS liability or a court-ordered criminal obligation, or when their tax years end differently. Then this return
  // is the taxpayer's alone and the spouse's documents are left out.
  const forcedSeparate = isJointPa(fedStatus) && !!filing.mustFileSeparately;
  const joint = isJointPa(fedStatus) && !forcedSeparate;
  const status = forcedSeparate ? { code: 'M' as const, label: 'Married, Filing Separately' } : paFilingStatus(fedStatus);
  const people: PersonRole[] = joint ? ['taxpayer', 'spouse'] : ['taxpayer'];
  const ownerOf = (x: { owner?: PersonRole }): PersonRole => (joint && x.owner === 'spouse' ? 'spouse' : 'taxpayer');
  /** Left out of a separate return that the federal return files jointly: the spouse's own items. */
  const spouseOnly = (x: { owner?: unknown }): boolean => forcedSeparate && x.owner === 'spouse';
  const c: Record<PersonRole, Classes> = { taxpayer: emptyClasses(), spouse: emptyClasses() };
  const notes: string[] = [];
  const sp = { nontaxableInterest: 0, insurance: 0, residenceGain: 0 };
  if (forcedSeparate) notes.push('PA requires separate returns (support, DHS or court-ordered liability, or different tax years): this PA-40 has only the taxpayer\'s income; your spouse files their own PA-40.');
  const year = ctx.year;
  const dob = (p: PersonRole) => (p === 'spouse' ? ctx.input.spouse?.dateOfBirth : ctx.input.taxpayer?.dateOfBirth);
  const dod = (p: PersonRole) => (p === 'spouse' ? ctx.input.spouse?.dateOfDeath : ctx.input.taxpayer?.dateOfDeath);
  const deceased = people.filter(p => diedInYear(dod(p), year));
  // PA-specific facts about federal documents, keyed by the document's number in the income list.
  const factsFor = (key: string, id: unknown) => panelRows(ctx, key).find(r => String(r.sourceId) === String(id)) || {};

  // WP-M1, part-year resident: "all income from all sources while a PA resident, and all income (loss) earned, received,
  // and realized from PA sources when not a resident" (PA-40 booklet p. 6 and p. 42, 2024 and 2025). Each class keeps
  // the PA part of the federal lines it comes from (paPartYearShare); a W-2 with a PA state line is PA wages as reported.
  // WP-M2, nonresident: "all income (loss) earned, received, and realized from PA sources" (booklet p. 6), with the same
  // class shares from the nonresident split. Compensation of a resident of a reciprocal state is not PA income.
  const nr = ctx.residency === 'nonresident';
  const py = ctx.residency === 'part_year' ? ctx.partYear : nr ? ctx.nonresident : undefined;
  // The wages a reciprocal agreement with the home state exempts, as the engine hands them over (the W-2s with a PA line).
  const reciprocalExempt = nr ? num(ctx.nonresident?.reciprocalExemptWages) : 0;
  const reciprocalWages = reciprocalExempt > 0;
  const w2Comp: Record<PersonRole, number> = { taxpayer: 0, spouse: 0 };
  let w2LeftOut = 0; // part-year: W-2 compensation left out of PA income (Schedule SP line 6)

  // ---- Line 1a: compensation. A W-2 with a PA state line: box 16 (booklet p. 10, "The amount your employer reports in
  // Box 16 ... usually shows your PA-taxable compensation"). A W-2 with no PA line: box 1 plus the employee deferrals
  // PA taxes (the W-2 RW reconciliation, simplified).
  (ctx.input.w2s || []).forEach((w, wi) => {
    if (spouseOnly(w)) return;
    const who = ownerOf(w);
    const paLines = (w.states || []).filter(s => (s.state || '').toUpperCase().trim() === 'PA');
    if (paLines.length && reciprocalWages) { w2LeftOut += num(w.box1); return; }
    if (paLines.length) { const v = paLines.reduce((s, l) => s + num(l.stateWages), 0); c[who].comp += v; w2Comp[who] += v; }
    else {
      const deferrals = w2Box12Entries(w).filter(e => PA_TAXED_DEFERRAL_CODES.includes(e.code)).reduce((s, e) => s + e.amount, 0);
      // Part-year: only the part of this W-2 received while a PA resident or earned in PA (its residency split).
      const v = (num(w.box1) + deferrals) * (py ? paItemShare(py, `w2:${w.id ?? wi}`) : 1);
      w2LeftOut += num(w.box1) + deferrals - v;
      c[who].comp += v;
      w2Comp[who] += v;
      if (py && num(w.box1) > 0) return;
      if (num(w.box1) > 0) notes.push(`W-2 from ${w.employer || 'an employer'} has no PA wages in box 16: PA compensation taken as box 1 plus elective deferrals (complete the PA-40 W-2 RW to confirm).`);
    }
  });

  // ---- Other income documents.
  const retireFacts = panelRows(ctx, 'pa-retirement');
  const sources = ctx.input.otherIncome?.sources || [];
  let pooledExpenses = pos(ctx.input.otherIncome?.scheduleCExpenses);
  const businessIds = new Set((ctx.input.otherIncome?.scheduleCBusinesses || []).map(b => Number(b.id)));
  const useRk1Only = panelItems(ctx, 'pa-income-by-class').some(p => (p.rows || []).some(r => r.replacesFederalK1));
  const docClass = panelRows(ctx, 'pa-doc-class');
  sources.forEach((s, i) => {
    if (spouseOnly(s)) return;
    const who = ownerOf(s);
    const amt = num(s.amount);
    // A document the user put in a PA class (a 1099-MISC, an "Other" item): that class, in place of the default.
    const cls = docClass.find(r => String(r.sourceId) === String(s.id));
    if (cls && ['1099-MISC', 'Other'].includes(s.type)) {
      // 'none': not PA-taxable (booklet p. 8 list), left out.
      const key = String(cls.incomeClass || '');
      if (key !== 'ue' && key in c[who]) c[who][key as keyof Classes] += amt;
      return;
    }
    const inv = factsFor('pa-investment-facts', s.id);
    switch (s.type) {
      case '1099-INT': {
        // Box 1 less accrued interest paid and the nominee part, plus box 8 (obligations of other states are taxable:
        // booklet p. 14). Box 3 (U.S. obligations) is exempt and is Schedule SP eligibility income. The early withdrawal
        // penalty offsets only that account's interest; any excess is a Schedule D loss (booklet p. 15). The part of box 8
        // from Pennsylvania obligations is exempt (Schedule A line 6) and is Schedule SP line 2 income.
        const paExempt = Math.min(pos(s.taxExemptInterest), pos(inv.paObligations));
        const interest = Math.max(0, amt - pos(s.accruedInterestPaid) - pos(s.nomineeAmount)) + pos(s.taxExemptInterest) - paExempt;
        const penalty = pos(s.earlyWithdrawalPenalty);
        c[who].interest += Math.max(0, interest - penalty);
        if (penalty > interest) c[who].gains -= penalty - interest;
        sp.nontaxableInterest += pos(s.treasuryInterest) + paExempt;
        break;
      }
      case '1099-DIV': {
        // Box 1a, box 2a capital gain distributions (booklet p. 15) and box 12 exempt-interest dividends (taxable unless
        // from PA obligations; Schedule SP line 2 counts "exempt-interest dividends included in Line 3 of PA Schedule B").
        // Schedule B line 3: dividends from PA or U.S. obligations are exempt, and are Schedule SP line 2 income.
        const ordinary = Math.max(0, amt - pos(s.nomineeAmount));
        const exemptGov = Math.min(ordinary, pos(inv.usObligations));
        const paExempt = Math.min(pos(s.exemptInterestDividends), pos(inv.paObligations));
        c[who].dividends += ordinary - exemptGov + pos(s.capitalGainDistributions) + pos(s.exemptInterestDividends) - paExempt;
        sp.nontaxableInterest += exemptGov + paExempt;
        break;
      }
      case '1099-R': {
        const facts = retireFacts.find(r => String(r.sourceId) === String(s.id)) || {};
        // Codes 8 and P: "to the extent federally taxable"; the excess deferral itself is in the W-2 state wages already.
        const corrective = (ctx.federal.correctiveDistributions || []).find(d => d.id === s.id);
        const r = pa1099R(corrective ? { ...s, amount: corrective.line1h } : s, {
          paBasis: facts.paBasis === undefined || facts.paBasis === '' ? undefined : num(facts.paBasis),
          eligiblePlanRetired: !!facts.eligiblePlanRetired, paPublicSystem: !!facts.paPublicSystem, purchasedAnnuity: !!facts.purchasedAnnuity,
          under59HalfAllYear: under59HalfAllYear(dob(who), year),
        });
        if (s.iraSepSimple && String(s.distributionCode || '').includes('7') && !dob(who)) notes.push(`IRA distribution from ${s.payer || 'a payer'} (code 7) is taken as received at age 59 1/2 or older; enter the date of birth to check it.`);
        c[who].comp += r.comp;
        c[who].interest += r.interest;
        sp.insurance += r.spInsurance;
        break;
      }
      case '1099-NEC': case '1099-K': case 'Schedule F': {
        if (s.type === 'Schedule F' && ctx.federal.scheduleF) break; // the farm is entered by line (below)
        const linkedTo = s.businessId === undefined || s.businessId === '' ? NaN : Number(s.businessId);
        if ((s.type === '1099-NEC' || s.type === '1099-K') && businessIds.has(linkedTo)) break; // in its Schedule C
        const used = Math.min(Math.max(0, amt), pooledExpenses);
        pooledExpenses -= used;
        c[who].business += Math.max(0, amt - used);
        break;
      }
      case 'Schedule K-1':
        if (!useRk1Only) c[who].business += amt; // a federal K-1 is business income unless PA RK-1 amounts replace it
        break;
      case 'W-2G':
        c[who].gambling += amt;
        break;
      case '1099-G': case 'SSA-1099':
        break; // unemployment compensation and Social Security are not PA-taxable (booklet p. 8)
      default:
        if (amt) notes.push(`${s.type} from ${s.payer || 'a payer'} (${amt}) is not classified for PA: enter it under "PA income by class" in the class it belongs to.`);
    }
    void i;
  });
  if (num(ctx.input.otherIncome?.interest)) c.taxpayer.interest += pos(ctx.input.otherIncome?.interest);

  // Schedule C businesses (federal net profit or loss, per owner). PA Schedule C: "PA law does not allow any federal
  // bonus depreciation and follows the amount allowable by the IRC Section 179" (Schedule UE Section VII states the same
  // rule). When the PA depreciation is entered for a business it replaces the federal line 13 depreciation.
  const bizFacts = panelRows(ctx, 'pa-business-facts');
  (ctx.federal.scheduleC || []).forEach(b => {
    if (b.statutoryEmployee || spouseOnly(b)) return;
    const f = bizFacts.find(r => String(r.businessId) === String(b.id));
    const fedDep = pos((ctx.input.otherIncome?.scheduleCBusinesses || []).find(x => Number(x.id) === Number(b.id))?.expenses?.depreciation);
    const paDep = f && f.paDepreciation !== undefined && f.paDepreciation !== '' ? pos(f.paDepreciation) : fedDep;
    c[ownerOf(b)].business += num(b.netProfit) + fedDep - paDep;
  });
  // Farms entered by line on Schedule F: the profit or loss before the federal passive loss limit, as for rents.
  (ctx.federal.scheduleF || []).forEach(f => {
    if (spouseOnly(f)) return;
    c[ownerOf(f)].business += f.isPassive ? num(f.passiveNetIncome) - num(f.passiveNetLoss) : num(f.netProfit);
  });
  // Sales (Form 8949 rows) and gains typed as totals: PA has no short/long distinction, no $3,000 limit, no carryover.
  // A sale's PA basis replaces the federal basis when entered. A qualifying sale of a principal residence (owned and used
  // 2 of the last 5 years) is excluded: no gain, and "Do not report a loss on ... a qualifying sale of your principal
  // residence" (booklet p. 18); the excluded gain is Schedule SP line 8 income.
  const saleFacts = panelRows(ctx, 'pa-sale-facts');
  (ctx.input.otherIncome?.capitalSales || []).forEach(sale => {
    if (spouseOnly(sale)) return;
    const f = saleFacts.find(r => String(r.saleId) === String(sale.id)) || {};
    const basis = f.paBasis !== undefined && f.paBasis !== '' ? num(f.paBasis) : num(sale.costBasis);
    const gain = num(sale.proceeds) - basis + num(sale.adjustmentAmount) + pos(sale.washSaleLossDisallowed);
    if (f.principalResidence) { sp.residenceGain += Math.max(0, num(sale.proceeds) - basis); return; }
    c[ownerOf(sale)].gains += gain;
  });
  people.forEach(p => {
    if (!joint && p === 'spouse') return;
    const gainsFromOtherForms = capitalGainsFromOtherFormsByTerm(ctx.input.otherIncome?.capitalGainsFromOtherForms, joint ? p : undefined);
    c[p].gains += gainsFromOtherForms.short + gainsFromOtherForms.long;
  });
  if ((ctx.input.otherIncome?.capitalGainsFromOtherForms || []).length) notes.push('Gains from Forms 2439, 6252, 6781 and 8824 and federal Schedules K-1 are on PA Schedule D with the federal amount. Pennsylvania limits the installment method and does not follow like-kind exchanges before 2023, and a PA Schedule RK-1 or NRK-1 gives its own amounts: enter a difference under "PA income by class".');
  const cg = ctx.input.otherIncome?.capitalGains;
  if (cg) c.taxpayer.gains += num(cg.shortTerm) + num(cg.longTerm);
  // Sales of business, farm and rental property (federal Form 4797): PA Schedule D, the whole gain or loss, without the
  // federal split into ordinary income and capital gain and before the federal passive loss limit.
  if (ctx.federal.form4797) {
    people.forEach(p => {
      const amounts = form4797Amounts(ctx.input, ctx.federal, joint || p === 'spouse' ? { owner: p } : {});
      c[p].gains += amounts.wholeGain + amounts.casualtyLosses; // "PA law does not ... have provisions relating to casualty losses"
    });
    notes.push('Form 4797 sales are on PA Schedule D with the federal gain. The PA gain differs when special depreciation was deducted (PA allows none); and a sale of operational assets in the normal course of the business belongs in business income (Line 4). Enter the difference under "PA income by class".');
  }
  if (ctx.federal.form4684) notes.push('Form 4684: Pennsylvania has no casualty loss deduction, so losses are left out. Insurance over your basis in personal-use property is not added: enter a taxable gain under "PA income by class".');
  // Rents: the federal Schedule E before the passive loss limit (PA reports a passive loss in full, booklet p. 19).
  if (ctx.federal.scheduleECalc && (ctx.federal.scheduleECalc.grossRents || ctx.federal.scheduleECalc.netBeforePal)) c.taxpayer.rents += num(ctx.federal.scheduleECalc.netBeforePal);
  // Winnings on no Form W-2G (typed on Schedule 1 line 8b) are in the same class.
  const typedOtherIncome = typedOtherIncomeOfPerson(ctx);
  c.taxpayer.gambling += pos(typedOtherIncome.taxpayer['8b']);
  if (joint) c.spouse.gambling += pos(typedOtherIncome.spouse['8b']);
  // Gambling: each person's winnings less that person's own cost of wagers, never below zero (Schedule T). Booklet: "Spouses
  // must report their winnings separately" (line 8) and "may not use each other's expenses to reduce income". The federal
  // Schedule A holds one amount for the couple: the spouse's part is asked, and the rest is the taxpayer's.
  const gamblingCosts = pos(ctx.input.itemizedDeductions?.gamblingLosses);
  const typedSpouseCosts = (panelRows(ctx, 'pa-gambling-costs')[0] || {}).costsOfSpouse;
  const spouseCostsAnswered = typedSpouseCosts !== undefined && typedSpouseCosts !== null && String(typedSpouseCosts) !== '';
  const costsOfSpouse = isJointPa(fedStatus) ? Math.min(gamblingCosts, pos(typedSpouseCosts)) : 0;
  if (joint && gamblingCosts && c.spouse.gambling > 0 && !spouseCostsAnswered) notes.push(`Line 8: your $${dollars(gamblingCosts).toLocaleString('en-US')} of gambling losses is taken off your own winnings only, because spouses may not use each other's costs. Enter your spouse's part under "PA gambling costs of each spouse" to take it off your spouse's winnings.`);
  if (joint && pos(typedSpouseCosts) > gamblingCosts) notes.push(`Line 8: your spouse's gambling costs are limited to the $${dollars(gamblingCosts).toLocaleString('en-US')} of gambling losses typed with your itemized deductions. Enter the losses of both of you there.`);
  c.taxpayer.gambling = Math.max(0, c.taxpayer.gambling - (gamblingCosts - costsOfSpouse));
  c.spouse.gambling = Math.max(0, c.spouse.gambling - costsOfSpouse);
  // PA income by class (PA Schedule RK-1 / NRK-1 amounts, estate or trust income, and other income).
  panelRows(ctx, 'pa-income-by-class').forEach(r => {
    if (spouseOnly(r)) return;
    const who: PersonRole = joint && r.owner === 'spouse' ? 'spouse' : 'taxpayer';
    const key = String(r.incomeClass || 'business') as keyof Classes;
    if (key in c[who]) c[who][key] += num(r.amount);
  });
  // Schedule 1 lines 8c, 8e to 8o and 8q to 8v, by class. They follow their own items in the residency split, not the class.
  const otherIncome = paOtherIncomeByClass(ctx, people);
  notes.push(...otherIncome.notes);
  const withOtherIncome = (p: PersonRole, field: 'amount' | 'stateAmount'): Classes => {
    const x = { ...c[p] };
    otherIncome.counted.filter(a => a.owner === p).forEach(a => {
      if (a.line === 'comp' && reciprocalWages && field === 'stateAmount') return; // a reciprocal state's resident: not PA compensation
      x[a.line as keyof Classes] += a[field];
    });
    return x;
  };
  // Schedule UE (line 1b), one per job and person: Line J over zero is line 1b; a negative Line J (reimbursements over
  // the expenses) is "the excess on Line 1a".
  const ueLines: Record<string, number> = {};
  let ueCount = 0;
  panelItems(ctx, 'pa-ue-expenses').forEach(p => {
    const rows: Record<string, unknown>[] = p.rows && p.rows.length ? p.rows : [{ amount: p.amount }];
    rows.forEach(r => {
      if (spouseOnly(r)) return;
      const who: PersonRole = joint && r.owner === 'spouse' ? 'spouse' : 'taxpayer';
      const ue = paScheduleUE(r, rules.mileageRate);
      if (ue.J >= 0) c[who].ue += ue.J; else c[who].comp += -ue.J;
      ueCount += 1;
      Object.entries(ue).forEach(([line, v]) => { ueLines[`UE${ueCount}-${line}`] = v; });
    });
  });

  // Part-year: each class but W-2 compensation keeps the PA part of its federal lines. Schedule SP line 6 is the rest.
  let nonPaIncome = 0;
  if (py) {
    const full = people.reduce((t, p) => t + classTotal(withOtherIncome(p, 'amount')), 0);
    // Schedule E rent is in the taxpayer's column; properties in several states count by the state of each one.
    const rentOfPennsylvaniaProperties = rentBeforeLossLimitOfState(ctx.input, ctx.federal, py);
    const rentNotOnScheduleE = c.taxpayer.rents - num(ctx.federal.scheduleECalc?.netBeforePal);
    people.forEach(p => {
      paPartYearShare(c[p], w2Comp[p], py);
      if (p === 'taxpayer' && rentOfPennsylvaniaProperties !== null) c.taxpayer.rents = rentOfPennsylvaniaProperties + rentNotOnScheduleE * paLineShare(py, ['s1-5']);
      c[p] = withOtherIncome(p, 'stateAmount');
    });
    nonPaIncome = Math.max(0, dollars(full + w2LeftOut - people.reduce((t, p) => t + classTotal(c[p]), 0)));
    if (nr) notes.push(`Nonresident: only PA-source income is taxed (compensation for work in Pennsylvania, business, rents and gains from property in Pennsylvania, PA gambling winnings); interest and dividends are not PA income of a nonresident unless from a PA business. Each class keeps the PA-source part of the matching federal lines; assign items to Pennsylvania to change it.${reciprocalWages ? ` Compensation ($${Math.round(reciprocalExempt).toLocaleString('en-US')}) is left out under the reciprocal agreement with your home state (booklet p. 11): it covers compensation only, not other income.` : ''}`);
    else notes.push(`Part-year resident (Pennsylvania ${py.label}): only income received while a PA resident, and PA-source income while not, is taxed. Interest, dividends, gains, business, rents, estate and gambling income keep the PA part of the matching federal lines (by the residency split); assign items to a period to change it.`);
  }

  if (!py) people.forEach(p => { c[p] = withOtherIncome(p, 'amount'); });

  // ---- Lines 1 to 9, per person then on the return (booklet p. 15: each spouse's net amount; only positives add).
  const per: Record<PersonRole, Record<string, number>> = { taxpayer: {}, spouse: {} };
  people.forEach(p => {
    const x = c[p];
    const l = per[p];
    l['1a'] = dollars(Math.max(0, x.comp));
    l['1b'] = dollars(Math.min(x.ue, l['1a']));
    l['1c'] = l['1a'] - l['1b'];
    l['2'] = dollars(Math.max(0, x.interest));
    l['3'] = dollars(Math.max(0, x.dividends));
    l['4'] = dollars(x.business);
    l['5'] = dollars(x.gains);
    l['6'] = dollars(x.rents);
    l['7'] = dollars(Math.max(0, x.estate)); // a beneficiary cannot report a loss (booklet p. 19)
    l['8'] = dollars(Math.max(0, x.gambling));
    l['9'] = ['1c', '2', '3', '4', '5', '6', '7', '8'].reduce((s, k) => s + Math.max(0, l[k]), 0);
  });
  const lines: Record<string, number> = {};
  ['1a', '1b', '1c', '2', '3', '7', '8'].forEach(k => { lines[k] = people.reduce((s, p) => s + per[p][k], 0); });
  // Lines 4-6: add the positive nets; when every spouse has a loss, add the losses (booklet p. 15, rules 1-3).
  ['4', '5', '6'].forEach(k => {
    const vals = people.map(p => per[p][k]);
    lines[k] = vals.some(v => v > 0) ? vals.filter(v => v > 0).reduce((s, v) => s + v, 0) : vals.reduce((s, v) => s + v, 0);
  });
  lines['9'] = ['1c', '2', '3', '4', '5', '6', '7', '8'].reduce((s, k) => s + Math.max(0, lines[k]), 0);

  // ---- Line 10: Schedule O, per person, each person's total no more than that person's line 9.
  const schedO: Record<PersonRole, number> = { taxpayer: 0, spouse: 0 };
  const lim529 = rules.limit529PerBeneficiary;
  panelItems(ctx, 'pa-529-deduction').forEach(p => {
    if (p.rows && p.rows.length) p.rows.forEach(r => {
      schedO.taxpayer += Math.min(lim529, dollars(pos(r.taxpayer ?? r.amount))); // amount: a one-amount panel saved before WP-S0
      if (joint) schedO.spouse += Math.min(lim529, dollars(pos(r.spouse)));
    });
    else schedO.taxpayer += Math.min(lim529, dollars(pos(p.amount))); // one amount (saved before WP-S0): one beneficiary
  });
  // ABLE: each contributor's total and each account's total are limited to the gift tax exclusion.
  const ableByPerson: Record<PersonRole, number> = { taxpayer: 0, spouse: 0 };
  panelRows(ctx, 'pa-able-deduction').forEach(r => {
    let t = dollars(pos(r.taxpayer));
    let s = joint ? dollars(pos(r.spouse)) : 0;
    const over = t + s - rules.ableLimit;
    if (over > 0) { const cut = Math.min(s, over); s -= cut; t -= over - cut; }
    ableByPerson.taxpayer += t;
    ableByPerson.spouse += s;
  });
  people.forEach(p => { schedO[p] += Math.min(rules.ableLimit, ableByPerson[p]); });
  // MSA and HSA contributions allowed federally (Schedule O lines 5 and 6), per account holder.
  const hsaForms = ctx.federal.schedule1Adjustments?.hsa?.forms || [];
  const hsaAccounts = ctx.input.adjustments?.hsaAccounts;
  if (hsaAccounts) {
    let idx = 0;
    people.forEach(p => {
      if (!hsaAccounts.some(a => (joint || forcedSeparate ? (a.owner === 'spouse' ? 'spouse' : 'taxpayer') : 'taxpayer') === p)) return;
      const f = hsaForms[idx++];
      if (f) schedO[p] += dollars(f.deduction);
    });
  } else schedO.taxpayer += dollars(pos(ctx.federal.schedule1Adjustments?.hsa?.deduction));
  panelRows(ctx, 'pa-msa').forEach(r => { if (!spouseOnly(r)) schedO[joint && r.owner === 'spouse' ? 'spouse' : 'taxpayer'] += dollars(pos(r.amount)); });
  // Student loan interest (2025 on, Schedule O line 7): "the amount of Student Loan Interest Deduction for the taxpayer
  // and/or spouse allowed for federal income tax purposes ... may not exceed $2,500 per taxable year". The federal
  // deduction is one figure for the return; it is divided by the interest each spouse paid (the question on the federal
  // screen). A return saved before that question was used here has the spouse's part of the deduction on a panel.
  if (rules.studentLoanInterestMax !== null) {
    const total = Math.min(rules.studentLoanInterestMax, dollars(pos(ctx.federal.schedule1Adjustments?.studentLoanInterest)));
    const interestPaid = pos(ctx.input.adjustments?.studentLoan);
    const interestPaidBySpouse = studentLoanInterestPaidBySpouse(ctx);
    const spousePartOnSavedPanel = Math.min(total, dollars(panelSum(ctx, 'pa-schedule-o-split', 'spouseStudentLoanInterest')));
    const spouseShare = !isJointPa(fedStatus) ? 0
      : interestPaidBySpouse === null ? spousePartOnSavedPanel
        : interestPaid ? dollars(total * interestPaidBySpouse / interestPaid) : 0;
    if (isJointPa(fedStatus) && interestPaidBySpouse === null && spousePartOnSavedPanel > 0) notes.push(studentLoanInterestFromSavedStatePanelNote(spousePartOnSavedPanel, 'panel "PA Schedule O: spouse\'s share"'));
    schedO.taxpayer += total - spouseShare;
    if (joint) schedO.spouse += spouseShare;
  }
  lines['10'] = people.reduce((s, p) => s + Math.min(schedO[p], per[p]['9']), 0);
  lines['11'] = lines['9'] - lines['10'];
  lines['12'] = dollars(lines['11'] * rules.rate);

  // ---- Payments, lines 13 to 18.
  const wh = forcedSeparate
    ? (() => { const docs = ctx.documents.filter(d => d.stateTaxWithheld > 0 && d.owner !== 'spouse'); return { amount: r2(docs.reduce((s, d) => s + d.stateTaxWithheld, 0)), sourceIds: docs.map(d => d.sourceId) }; })()
    : stateWithholding(ctx);
  lines['13'] = dollars(wh.amount);
  const other = paymentsFromPanel(ctx, { priorYearOverpayment: '14', estimated: '15', extension: '16' });
  lines['14'] = dollars(other.find(p => p.id === 'prior_year_overpayment')?.amount || 0);
  lines['15'] = dollars(other.find(p => p.id === 'estimated')?.amount || 0);
  lines['16'] = dollars(other.find(p => p.id === 'extension')?.amount || 0);
  lines['17'] = 0; // nonresident tax withheld from PA Schedule(s) NRK-1: not offered
  lines['18'] = lines['14'] + lines['15'] + lines['16'] + lines['17'];

  // ---- Line 22: resident credit, Schedule G-L (residents and part-year residents; never a nonresident).
  const paClasses: Record<string, number> = {};
  people.forEach(p => {
    paClasses.comp = (paClasses.comp || 0) + Math.max(0, per[p]['1c'] ?? 0);
  });
  ['4', '5', '6', '7', '8'].forEach(k => { paClasses[k] = Math.max(0, lines[k] || 0); });
  if (!paClasses.comp) paClasses.comp = Math.max(0, lines['1c'] || 0);
  const osc = nr ? { total: 0, credited: [], lines: {}, notes: [] } : paOtherStateCredit(ctx, rules, { tax: lines['12'], income: lines['11'] }, paClasses);
  Object.assign(lines, osc.lines);
  osc.notes.forEach(n => notes.push(n));
  lines['22'] = Math.min(lines['12'], osc.total);

  // ---- Lines 19a to 21: Schedule SP.
  const spPanel = panelRows(ctx, 'pa-tax-forgiveness')[0] || {};
  const married = status.code !== 'S';
  const kids = (() => {
    const list = ctx.input.dependents?.list;
    if (!list) return pos(ctx.input.dependents?.childrenCount);
    const childRel = ['son_daughter', 'stepchild', 'foster_child', 'grandchild'];
    return ctx.federal.dependentsCalc.people.filter(d => d.dependent && childRel.includes(String(list.find(x => x.id === d.id)?.relationship))).length;
  })();
  const spLines: Record<string, number> = {};
  // Annualization for a person who died during the year (booklet p. 37, "Annualization of Income"): income realized,
  // divided by the days lived, times the days in the year, less the income realized, goes on Section III line 2. "One
  // time transactions, such as those from the sale of stock or real property, need not be included" (gains and
  // gambling are left out). On a joint return the example annualizes only the decedent's compensation; a separate
  // return annualizes "the interest and dividend classes of income in addition to the annualized compensation income".
  // Which other classes recur (business, rents, estate) is this module's reading.
  let annualized = 0;
  deceased.forEach(p => {
    const days = daysLived(String(dod(p)), year);
    const inYear = (year % 4 === 0 ? 366 : 365);
    if (days <= 0 || days >= inYear) return;
    const l = per[p];
    const realized = joint ? Math.max(0, l['1c']) : ['1c', '2', '3', '4', '6', '7'].reduce((s, k) => s + Math.max(0, l[k]), 0);
    annualized += dollars(realized / days * inYear - realized);
  });
  if (deceased.length) notes.push('A filer died during the year: Schedule SP eligibility income includes the decedent\'s income annualized to a full year (Section III line 2).');
  spLines['1'] = lines['9'];
  spLines['2'] = dollars(sp.nontaxableInterest + pos(spPanel.nontaxableInterestGains)) + annualized;
  spLines['2-annualized'] = annualized;
  // Line 3: "the amount of alimony that you receive", whatever the date of the agreement.
  const alimonyReceived = alimonyReceivedAmounts(ctx);
  const alimonyNotFederal = alimonyNotOnFederalReturnOrTyped(alimonyReceived, spPanel.alimony, 'Alimony that is not on your federal return (Schedule SP line 3)');
  notes.push(...alimonyNotFederal.notes);
  spLines['3'] = dollars(alimonyReceived.onFederalReturn + alimonyNotFederal.amount);
  spLines['4'] = dollars(sp.insurance + pos(spPanel.insuranceInheritances));
  spLines['5'] = dollars(pos(spPanel.gifts));
  // Line 6, "Non-PA income. Part-year residents and nonresidents must complete this line ... all income ... earned,
  // received or realized while residing outside Pennsylvania": the income the part-year split left out.
  spLines['6'] = nonPaIncome;
  spLines['7'] = dollars(pos(spPanel.nontaxableMilitary));
  spLines['8'] = dollars(sp.residenceGain + pos(spPanel.residenceGainExcluded));
  spLines['9'] = dollars(pos(spPanel.educationalAssistance));
  spLines['10'] = dollars(pos(spPanel.otherSupport));
  // Married filing separately: joint eligibility income (Columns B and C), so the spouse's is added.
  const spouseEligibility = status.code === 'M' ? dollars(pos(spPanel.spouseEligibilityIncome)) : 0;
  spLines['11'] = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'].reduce((s, k) => s + spLines[k], 0) + spouseEligibility;
  spLines['11-spouse'] = spouseEligibility;
  const dependentOfOther = !!(ctx.input.taxpayer?.canBeClaimedAsDependent || ctx.input.taxpayer?.claimedAsDependent);
  const spEligible = !dependentOfOther || !!spPanel.claimantQualifies;
  spLines['12'] = lines['12'];
  spLines['13'] = lines['22'];
  spLines['14'] = spLines['12'] - spLines['13'];
  const decimal = spEligible ? paForgivenessDecimal(spLines['11'], married, kids, rules.forgiveness) : 0;
  spLines['15'] = decimal;
  spLines['15-pct'] = Math.round(decimal * 100); // the percentage, for cases (case values are whole numbers)
  spLines['16'] = dollars(spLines['14'] * decimal);
  if (kids > 9) notes.push('More than nine dependent children: Schedule SP sends you to the PA Personal Income Tax Guide; the tables were extended at $9,500 per child.');
  if (status.code === 'M' && !spPanel.spouseEligibilityIncome) notes.push('Married filing separately: Schedule SP uses both spouses\' eligibility income; enter your spouse\'s under PA tax forgiveness.');
  if (dependentOfOther && !spPanel.claimantQualifies) notes.push('You can be claimed as a dependent: tax forgiveness applies only if the person who claims you qualifies for it (Schedule SP eligibility question 2).');
  lines['19b'] = kids;
  lines['20'] = spLines['11'];
  lines['21'] = spLines['16'];

  // ---- Line 23: Schedule OC and Schedule DC (refundable).
  // Schedule OC (2025 redesign): one row per award, each with its credit type and award source, "11. Total PA Other
  // Credits. Add all lines". The claim amount is the amount the awarding agency approved (a certificate figure, not
  // something the return computes). A panel saved before WP-S1 holds one total.
  const ocRows = panelItems(ctx, 'pa-schedule-oc').reduce((acc, p) => acc.concat(p.rows && p.rows.length ? p.rows : [{ creditType: 'TOTAL', amount: p.amount }]), [] as Record<string, unknown>[]);
  const oc = ocRows.reduce((s, r) => s + dollars(pos(r.amount)), 0);
  ocRows.forEach((r, k) => { if (pos(r.amount)) lines[`OC-${k + 1}`] = dollars(pos(r.amount)); });
  lines['OC-11'] = oc;
  const fed9a = pos(ctx.federal.creditsCalc.form2441?.['9a']);
  const careCount = ctx.federal.dependentsCalc.careQualifyingPersons;
  const cap = careCount >= 2 ? (lines['9'] <= rules.careCreditCap.incomeLimit ? rules.careCreditCap.atOrBelow[1] : rules.careCreditCap.above[1])
    : (lines['9'] <= rules.careCreditCap.incomeLimit ? rules.careCreditCap.atOrBelow[0] : rules.careCreditCap.above[0]);
  // Schedule DC p. 3: "If a taxpayer is married at the close of the tax year, the child and dependent care credit is
  // allowed only if the taxpayer and spouse file a joint return" (the federal living-apart exception is decided on
  // Form 2441, so a federal separate return with a credit qualifies; a PA separate return forced from a federal joint
  // one does not).
  const dc = careCount > 0 && !forcedSeparate ? Math.min(dollars(fed9a), cap) : 0;
  if (forcedSeparate && fed9a > 0) notes.push('Schedule DC is allowed only on a joint PA return: no child and dependent care credit on this separate PA-40.');
  // Restricted credits cannot exceed the tax left after the resident credit and forgiveness.
  const ocAllowed = Math.min(oc, Math.max(0, lines['12'] - lines['22'] - lines['21']));
  lines['23'] = ocAllowed + dc;
  lines['24'] = lines['13'] + lines['18'] + lines['21'] + lines['22'] + lines['23'];

  // ---- Line 25: use tax (Use Tax Worksheet, booklet p. 22).
  const ut = panelRows(ctx, 'pa-use-tax')[0];
  let useTax = 0;
  if (ut) {
    const area = (['allegheny', 'philadelphia'].includes(String(ut.area)) ? ut.area : 'state') as 'state' | 'allegheny' | 'philadelphia';
    const purchases = pos(ut.taxableItems) + pos(ut.taxableServices);
    const est = ut.useTable1 ? paUseTaxTable(lines['9'], area, rules.useTax) : 0;
    useTax = Math.max(0, dollars(purchases * rules.useTax.rates[area]) + est - dollars(pos(ut.salesTaxPaid)));
  }
  lines['25'] = useTax;
  const owed = lines['12'] + lines['25'] - lines['24'];
  lines['26'] = Math.max(0, owed);
  lines['27'] = 0; // penalties and interest: not figured
  lines['28'] = lines['26'] + lines['27'];
  lines['29'] = Math.max(0, -owed - lines['27']);
  const forward = Math.min(lines['29'], dollars(panelSum(ctx, `pa-payments`, 'creditForward')));
  lines['31'] = forward;
  // Lines 32-36: refund donations, up to five, each a code and an amount (booklet p. 25). "The total of Lines 30 through
  // 36 must equal Line 29", so the donations come out of the refund; they are given in the order entered while the
  // overpayment lasts.
  let left = lines['29'] - forward;
  const donationLines = ['32', '33', '34', '35', '36'];
  let donated = 0;
  panelRows(ctx, 'pa-donations').slice(0, 5).forEach((r, k) => {
    const amt = Math.min(left, dollars(pos(r.amount)));
    lines[donationLines[k]] = amt;
    left -= amt;
    donated += amt;
  });
  if (panelRows(ctx, 'pa-donations').length > 5) notes.push('PA allows at most five refund donations (lines 32-36); the others were left out.');
  lines['30'] = left;
  if (donated > 0 || forward > 0) notes.push(`Of the $${lines['29']} overpayment, $${forward + donated} is credited forward or donated (lines 31-36); the refund check (line 30) is $${lines['30']}.`);

  // ---- Working Pennsylvanians Tax Credit (2025 on): figured by the Department from the federal EITC and added to the
  // refund; it has no PA-40 line, so it is kept out of lines 24-30 and shown as WPTC.
  const fedEitc = pos(ctx.federal.creditsCalc.eitc);
  const wptc = rules.wptc && fedEitc > 0 ? dollars(Math.min(rules.wptc.max ?? Infinity, fedEitc * rules.wptc.rate)) : 0;
  lines['WPTC'] = wptc;
  if (wptc) notes.push(`Working Pennsylvanians Tax Credit $${wptc}: the Department figures it from your federal EITC and adds it to your refund; it is not entered on the PA-40.`);
  rules.provisional.forEach(n => notes.push(n));

  if (lines['9'] <= rules.filingThreshold && !['4', '5', '6'].some(k => lines[k] < 0) && lines['13'] === 0) {
    notes.push(`PA gross taxable income is $${rules.filingThreshold} or less and there is no loss: a PA-40 is not required (booklet p. 4).`);
  }

  // ---- Credits and payments for the shared engine. Forgiveness, the resident credit and Schedule OC are
  // nonrefundable (each is limited to the tax by its schedule); Schedule DC is refundable.
  const credits: StateCredit[] = [
    { id: 'other_states', line: '22', label: 'Resident credit (Schedule G-L)', amount: lines['22'], refundable: false },
    { id: 'tax_forgiveness', line: '21', label: `Tax forgiveness (Schedule SP, ${Math.round(decimal * 100)}%)`, amount: lines['21'], refundable: false },
    { id: 'schedule_oc', line: '23', label: 'Schedule OC restricted credits', amount: ocAllowed, refundable: false },
    { id: 'child_care', line: '23', label: 'Child and dependent care enhancement credit (Schedule DC)', amount: dc, refundable: true },
    { id: 'wptc', label: 'Working Pennsylvanians Tax Credit (figured by the Department; not on the PA-40)', amount: wptc, refundable: true },
  ].filter(x => x.amount > 0);
  const payments: StatePayment[] = [];
  if (lines['13']) payments.push({ id: 'withholding', line: '13', label: 'PA tax withheld', amount: lines['13'], sourceIds: wh.sourceIds });
  other.forEach(p => payments.push({ ...p, amount: dollars(p.amount) }));
  const otherTaxes: StateLine[] = useTax ? [{ line: '25', label: 'Use tax', amount: useTax }] : [];

  const step = (line: string, label: string): StateLine => ({ line, label, amount: lines[line] });
  const steps: StateLine[] = [
    step('1a', 'Gross compensation'), step('1b', 'Unreimbursed employee business expenses'), step('1c', 'Net compensation'),
    step('2', 'Interest income'), step('3', 'Dividends and capital gains distributions'), step('4', 'Net income or loss from a business'),
    step('5', 'Net gain or loss from sale of property'), step('6', 'Net income or loss from rents and royalties'),
    step('7', 'Estate or trust income'), step('8', 'Gambling and lottery winnings'),
    step('9', 'Total PA taxable income (positive classes only)'), step('10', 'Other deductions (Schedule O)'),
    step('11', 'Adjusted PA taxable income'), step('12', 'PA tax liability (3.07%)'),
    step('13', 'Total PA tax withheld'), step('18', 'Estimated payments and credits'),
    step('20', 'Eligibility income (Schedule SP)'), step('21', 'Tax forgiveness credit'), step('22', 'Resident credit'),
    step('23', 'Other credits (Schedules OC and DC)'), step('24', 'Total payments and credits'), step('25', 'Use tax'),
    step('26', 'Tax due'), step('29', 'Overpayment'),
  ];

  // Filing status ovals besides S, J and M (booklet p. 7): (D) Deceased when the taxpayer, the spouse or both died in the
  // year, with the dates of death; (F) Final Return when the filer moved away for good or will have no PA-taxable income
  // next year.
  lines['status-D'] = deceased.length ? 1 : 0;
  lines['status-F'] = filing.finalReturn ? 1 : 0;
  const statusLabel = status.label + (deceased.length ? `, Deceased (${deceased.map(p => `${p} ${dod(p)}`).join(', ')})` : '') + (filing.finalReturn ? ', Final Return' : '');
  Object.assign(lines, ueLines);

  return {
    filingStatus: status.code,
    filingStatusLabel: statusLabel,
    startingPoint: { label: 'PA-40 line 9: total PA taxable income (eight classes; not federal AGI)', amount: lines['9'] },
    stateIncome: lines['9'],
    deductions: lines['10'],
    exemptions: 0,
    taxableIncome: lines['11'],
    taxBeforeCredits: lines['12'],
    credits,
    otherTaxes,
    payments,
    lines: Object.assign(lines, Object.fromEntries(Object.entries(spLines).map(([k, v]) => [`SP-${k}`, v])),
      Object.fromEntries(people.flatMap(p => Object.entries(per[p]).map(([k, v]) => [`${p}-${k}`, v]))),
      Object.fromEntries(people.map(p => [`O-${p}`, Math.min(schedO[p], per[p]['9'])]))),
    steps,
    notes,
    creditedStates: osc.credited,
    creditBase: { income: lines['11'], tax: Math.max(0, lines['12'] - lines['21'] - ocAllowed) },
  };
}

const PANELS: StatePanelDef[] = [
  {
    key: 'pa-income-by-class', section: 'other-income', title: 'PA income by class (RK-1, NRK-1, estate or trust, other)',
    officialTitle: 'PA-40 lines 1a-8 • PA Schedules RK-1, NRK-1, J',
    shortExplanation: 'Income the federal forms do not classify for PA: amounts from PA Schedules RK-1 / NRK-1, estate or trust income (Schedule J), and other income, each in its PA class. Jury duty pay, stock options, HSA, MSA and ABLE distributions and other lines of federal Schedule 1 that PA puts in one class are included for you.',
    ratingKey: 'income-1099-misc', size: 'lg', repeatable: true, addLabel: '+ Add amount',
    fields: [
      { key: 'owner', label: 'Whose', kind: 'select', options: [['taxpayer', 'Taxpayer'], ['spouse', 'Spouse']] },
      { key: 'incomeClass', label: 'PA income class', kind: 'select', options: [['comp', 'Line 1a Compensation'], ['interest', 'Line 2 Interest'], ['dividends', 'Line 3 Dividends'], ['business', 'Line 4 Business'], ['gains', 'Line 5 Gains'], ['rents', 'Line 6 Rents and royalties'], ['estate', 'Line 7 Estate or trust'], ['gambling', 'Line 8 Gambling and lottery']] },
      { key: 'amount', label: 'Amount (minus for a loss)', kind: 'signed' },
      { key: 'replacesFederalK1', label: 'These PA RK-1 amounts replace my federal K-1 amounts', kind: 'check' },
      federalOtherIncomeInTypedAmountField('this amount'),
    ],
  },
  {
    key: 'pa-retirement', section: 'other-income', title: 'PA treatment of a 1099-R',
    officialTitle: 'PA-40 line 1a • 1099-R Filing Tips (booklet pp. 12-14)',
    shortExplanation: 'PA taxes an early distribution only above your PA basis (your contributions), and never taxes one from an eligible employer plan after you retired under its conditions, or from SERS, PSERS or PMRS.',
    ratingKey: 'income-1099-misc', size: 'lg', repeatable: true, addLabel: '+ Add 1099-R facts',
    fields: [
      { key: 'sourceId', label: '1099-R (its number in the income list)', kind: 'number' },
      { key: 'paBasis', label: 'PA basis: contributions not yet recovered (empty: box 5)', kind: 'money' },
      { key: 'eligiblePlanRetired', label: 'PA-eligible employer plan, and I retired after meeting its age or service conditions', kind: 'check' },
      { key: 'paPublicSystem', label: 'From SERS, PSERS, PMRS or the U.S. Civil Service disability plan', kind: 'check' },
      { key: 'purchasedAnnuity', label: 'Code 7 from an annuity or endowment I bought from an insurance company, or a charitable gift annuity', kind: 'check' },
    ],
  },
  {
    key: 'pa-doc-class', section: 'other-income', title: 'PA class of a 1099-MISC or other income item',
    officialTitle: 'PA-40 lines 1a-8 • booklet pp. 8-20',
    shortExplanation: 'The PA income class of a Form 1099-MISC or an "Other" income item already in your income list (for example rents in box 1 go to line 6, a prize to line 8), or "not taxable in PA".',
    ratingKey: 'income-1099-misc', size: 'sm', repeatable: true, addLabel: '+ Add document',
    fields: [
      { key: 'sourceId', label: 'Document (its number in the income list)', kind: 'number' },
      { key: 'incomeClass', label: 'PA income class', kind: 'select', options: [['comp', 'Line 1a Compensation'], ['interest', 'Line 2 Interest'], ['dividends', 'Line 3 Dividends'], ['business', 'Line 4 Business'], ['gains', 'Line 5 Gains'], ['rents', 'Line 6 Rents and royalties'], ['estate', 'Line 7 Estate or trust'], ['gambling', 'Line 8 Gambling, lottery and prizes'], ['none', 'Not taxable in PA']] },
    ],
  },
  {
    key: 'pa-investment-facts', section: 'other-income', title: 'PA-exempt interest and dividends',
    officialTitle: 'PA Schedule A line 6 • PA Schedule B line 3',
    shortExplanation: 'Interest on obligations of Pennsylvania and its political subdivisions is exempt, as are fund dividends from PA or U.S. obligations. Enter the exempt part of a 1099-INT or 1099-DIV.',
    ratingKey: 'income-1099-misc', size: 'sm', repeatable: true, addLabel: '+ Add 1099 facts',
    fields: [
      { key: 'sourceId', label: '1099-INT or 1099-DIV (its number in the income list)', kind: 'number' },
      { key: 'paObligations', label: 'Part of box 8 (1099-INT) or box 12 (1099-DIV) from Pennsylvania obligations', kind: 'money' },
      { key: 'usObligations', label: '1099-DIV: part of box 1a from U.S. government obligations', kind: 'money' },
    ],
  },
  {
    key: 'pa-sale-facts', section: 'other-income', title: 'PA facts about a sale',
    officialTitle: 'PA-40 line 5 • PA Schedule D',
    shortExplanation: 'Where PA differs from your federal Form 8949: a different PA basis, or a qualifying sale of your principal residence (owned and used as your home 2 of the last 5 years), which PA excludes.',
    ratingKey: 'income-1099-misc', size: 'sm', repeatable: true, addLabel: '+ Add sale facts',
    fields: [
      { key: 'saleId', label: 'Sale (its number in the sales list)', kind: 'number' },
      { key: 'paBasis', label: 'PA basis, when different from the federal basis', kind: 'money' },
      { key: 'principalResidence', label: 'Qualifying sale of my principal residence', kind: 'check' },
    ],
  },
  {
    key: 'pa-business-facts', section: 'other-income', title: 'PA depreciation of a business',
    officialTitle: 'PA-40 line 4 • PA Schedule C',
    shortExplanation: 'PA allows no federal bonus depreciation (Section 179 follows the IRC). Enter the depreciation figured the PA way for a Schedule C business; it replaces the federal line 13 amount.',
    ratingKey: 'income-1099-misc', size: 'sm', repeatable: true, addLabel: '+ Add business',
    fields: [
      { key: 'businessId', label: 'Business (its number in the Schedule C list)', kind: 'number' },
      { key: 'paDepreciation', label: 'PA depreciation and Section 179 (no bonus depreciation)', kind: 'money' },
    ],
  },
  {
    key: 'pa-ue-expenses', section: 'adjustments', title: 'PA Schedule UE (employee business expenses)',
    officialTitle: 'PA-40 line 1b • PA Schedule UE',
    shortExplanation: 'One Schedule UE per job and per person. Net expenses reduce that person\'s compensation (line 1b); reimbursements above the expenses are added to it (line 1a).',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add Schedule UE',
    fields: [
      { key: 'owner', label: 'Whose', kind: 'select', options: [['taxpayer', 'Taxpayer'], ['spouse', 'Spouse']] },
      { key: 'employer', label: 'Employer', kind: 'text' },
      { key: 'unionDues', label: 'Line 1: union dues', kind: 'money' },
      { key: 'workClothes', label: 'Line 2: work clothes and uniforms', kind: 'money' },
      { key: 'tools', label: 'Line 3: small tools and supplies', kind: 'money' },
      { key: 'licenses', label: 'Line 4: license fees, malpractice insurance, bond premiums', kind: 'money' },
      { key: 'businessMiles', label: 'Line 6: business miles (standard mileage rate)', kind: 'number' },
      { key: 'totalMiles', label: 'Line 7a: total vehicle miles (actual expense method)', kind: 'number' },
      { key: 'actualBusinessMiles', label: 'Line 7b: business miles (actual expense method)', kind: 'number' },
      { key: 'vehicleExpenses', label: 'Line 8a: gasoline, oil, repairs, insurance, rentals', kind: 'money' },
      { key: 'vehicleDepreciation', label: 'Line 8b: vehicle depreciation', kind: 'money' },
      { key: 'parkingTolls', label: 'Line 11: parking, tolls, transportation', kind: 'money' },
      { key: 'travelLodging', label: 'Line 12: travel away from home overnight', kind: 'money' },
      { key: 'meals', label: 'Line 13: meals (actual, while traveling overnight)', kind: 'money' },
      { key: 'entertainment', label: 'Line 14: business entertainment (actual)', kind: 'money' },
      { key: 'miscellaneous', label: 'Line 16: miscellaneous allowable expenses', kind: 'money' },
      { key: 'officeTestsMet', label: 'Section IV: employer requires the work area, it is my principal place of work, used regularly and only for work', kind: 'check' },
      { key: 'officeExpenses', label: 'Section IV line i: home expenses for the year (lines a-h)', kind: 'money' },
      { key: 'workAreaSqft', label: 'Section IV: square feet of the work area', kind: 'number' },
      { key: 'totalSqft', label: 'Section IV: square feet of the whole property', kind: 'number' },
      { key: 'officeSupplies', label: 'Section IV line l: office supplies', kind: 'money' },
      { key: 'milesOldHomeNewWork', label: 'Section V E1: miles from old home to new workplace', kind: 'number' },
      { key: 'milesOldHomeOldWork', label: 'Section V E2: miles from old home to old workplace', kind: 'number' },
      { key: 'movingTransport', label: 'Line 18: moving household goods', kind: 'money' },
      { key: 'movingTravel', label: 'Line 19: travel, meals and lodging during the move', kind: 'money' },
      { key: 'educationRequired', label: 'Section VI F1: employer or law requires the education to keep my job', kind: 'check' },
      { key: 'educationMinimumOrNewTrade', label: 'Section VI F2/F3: needed for the job\'s minimum requirements, or qualifies me for a new trade', kind: 'check' },
      { key: 'tuition', label: 'Line 21: tuition and fees', kind: 'money' },
      { key: 'courseMaterials', label: 'Line 22: course materials', kind: 'money' },
      { key: 'educationTravel', label: 'Line 23: education travel', kind: 'money' },
      { key: 'depreciation', label: 'Line 25: depreciation and Section 179 (no bonus depreciation)', kind: 'money' },
      { key: 'reimbursements', label: 'Line I: reimbursements not included in your W-2 compensation', kind: 'money' },
      { key: 'amount', label: 'Or: Schedule UE Line H total (saved before the detailed lines)', kind: 'money' },
    ],
  },
  {
    key: 'pa-529-deduction', section: 'adjustments', title: 'PA 529 contributions (Schedule O)',
    officialTitle: 'PA-40 line 10 • Schedule O Section I',
    shortExplanation: 'Contributions to any IRC 529 plan during the year, one row per beneficiary. Each of you may deduct up to the year\'s limit per beneficiary.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add beneficiary',
    fields: [
      { key: 'beneficiary', label: 'Beneficiary', kind: 'text' },
      { key: 'taxpayer', label: 'Contributed by taxpayer', kind: 'money' },
      { key: 'spouse', label: 'Contributed by spouse', kind: 'money' },
    ],
  },
  {
    key: 'pa-able-deduction', section: 'adjustments', title: 'PA ABLE contributions (Schedule O)',
    officialTitle: 'PA-40 line 10 • Schedule O Section II',
    shortExplanation: 'Contributions to a Pennsylvania ABLE account, one row per account. Each account and each contributor is limited to the federal gift tax exclusion.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add ABLE account',
    fields: [
      { key: 'beneficiary', label: 'Beneficiary', kind: 'text' },
      { key: 'taxpayer', label: 'Contributed by taxpayer', kind: 'money' },
      { key: 'spouse', label: 'Contributed by spouse', kind: 'money' },
    ],
  },
  {
    key: 'pa-msa', section: 'adjustments', title: 'PA Archer MSA contributions (Schedule O)',
    officialTitle: 'PA-40 line 10 • Schedule O line 5',
    shortExplanation: 'Medical Savings Account contributions allowed for federal purposes (HSA contributions come from your federal Form 8889).',
    ratingKey: 'adj-ira', size: 'sm', repeatable: true, addLabel: '+ Add MSA',
    fields: [
      { key: 'owner', label: 'Whose', kind: 'select', options: [['taxpayer', 'Taxpayer'], ['spouse', 'Spouse']] },
      { key: 'amount', label: 'MSA contributions allowed federally', kind: 'money' },
    ],
  },
  {
    key: 'pa-tax-forgiveness', section: 'credits', title: 'PA tax forgiveness (Schedule SP) facts',
    officialTitle: 'PA-40 lines 19-21 • Schedule SP Section III',
    shortExplanation: 'Nontaxable income Schedule SP counts as eligibility income, and the facts it asks for. PA taxable income, U.S. obligation interest, 1099-R code 4 amounts and alimony are added for you.',
    ratingKey: 'credits-children', size: 'lg',
    fields: [
      { key: 'nontaxableInterestGains', label: 'Line 2: other nontaxable interest, dividends and gains (e.g. PA-exempt municipal interest)', kind: 'money' },
      { key: 'alimony', label: 'Line 3: alimony received, not on the federal return (leave blank if you entered the agreement under federal alimony received)', kind: 'money' },
      { key: 'insuranceInheritances', label: 'Line 4: insurance proceeds and inheritances', kind: 'money' },
      { key: 'gifts', label: 'Line 5: gifts, awards and prizes', kind: 'money' },
      { key: 'nontaxableMilitary', label: 'Line 7: nontaxable military income (not combat pay)', kind: 'money' },
      { key: 'residenceGainExcluded', label: 'Line 8: gain excluded from the sale of a residence', kind: 'money' },
      { key: 'educationalAssistance', label: 'Line 9: nontaxable scholarships, grants and tuition reductions', kind: 'money' },
      { key: 'otherSupport', label: 'Line 10: foster care payments, support and cash received for personal use', kind: 'money' },
      { key: 'spouseEligibilityIncome', label: 'Married filing separately: your spouse\'s total eligibility income (Column C)', kind: 'money' },
      { key: 'claimantQualifies', label: 'I can be claimed as a dependent, and the person who claims me qualifies for tax forgiveness', kind: 'check' },
    ],
  },
  {
    key: 'pa-schedule-oc', section: 'credits', title: 'PA Schedule OC credits',
    officialTitle: 'PA-40 line 23 • PA Schedule OC',
    shortExplanation: 'Restricted credits awarded or approved for you (Educational Improvement, Opportunity Scholarship, Neighborhood Assistance and others), one row per award, with the claim amount on the award.',
    ratingKey: 'credits-other-dependents', size: 'lg', repeatable: true, addLabel: '+ Add credit',
    fields: [
      { key: 'creditType', label: 'Credit type', kind: 'select', options: [['EITC', 'EITC Educational Improvement'], ['OSTC', 'OSTC Opportunity Scholarship'], ['NAPC', 'NAPC Neighborhood Assistance'], ['KIZC', 'KIZC Keystone Innovation Zone'], ['KSDZ', 'KSDZ Keystone Special Development Zone'], ['JCTC', 'JCTC Job Creation'], ['RDTC', 'RDTC Research and Development'], ['FPTC', 'FPTC Film Production'], ['REAP', 'REAP Resource Enhancement and Protection'], ['HPTC', 'HPTC Historic Preservation'], ['OBMD', 'OBMD Organ and Bone Marrow Donor'], ['CRER', 'CRER Coal Refuse Energy'], ['MDTC', 'MDTC Mixed-Use Development'], ['EEEP', 'EEEP Entertainment Economic Enhancement'], ['VGPC', 'VGPC Video Game Production'], ['WDTC', 'WDTC Waterfront Development'], ['MITC', 'MITC Manufacturing and Investment'], ['RMTC', 'RMTC Resource Manufacturing'], ['BFTC', 'BFTC Beginning Farmer'], ['ALDP', 'ALDP Airport Land Development'], ['HOTC', 'HOTC Housing'], ['ECTC', 'ECTC Employer Childcare'], ['SAAB', 'SAAB 529 / ABLE Employer Matching']] },
      { key: 'awardSource', label: 'Award source', kind: 'select', options: [['CY', 'CY Current year'], ['PT', 'PT Pass-through'], ['PA', 'PA Purchased or assigned'], ['CO', 'CO Carried over']] },
      { key: 'awardNumber', label: 'Award number', kind: 'text' },
      { key: 'amount', label: 'Claim amount', kind: 'money' },
    ],
  },
  {
    ...paymentsPanel('PA'),
    title: 'PA estimated and other payments',
    officialTitle: 'PA-40 lines 14-16 and 31',
    fields: [
      ...(paymentsPanel('PA').fields || []),
      { key: 'creditForward', label: 'Line 31: part of the overpayment to credit to next year', kind: 'money' },
    ],
  },
  {
    key: 'pa-use-tax', section: 'credits', title: 'PA use tax',
    officialTitle: 'PA-40 line 25 • Use Tax Worksheet',
    shortExplanation: 'Use tax on purchases where no PA sales tax was charged (internet, mail order, out of state).',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'taxableItems', label: 'Line 1: taxable purchases, including shipping', kind: 'money' },
      { key: 'taxableServices', label: 'Line 2: taxable services', kind: 'money' },
      { key: 'area', label: 'Where used', kind: 'select', options: [['state', 'Rest of PA (6%)'], ['allegheny', 'Allegheny County (7%)'], ['philadelphia', 'Philadelphia (8%)']] },
      { key: 'useTable1', label: 'Line 6: add the Table 1 estimate for purchases under $1,000 without receipts', kind: 'check' },
      { key: 'salesTaxPaid', label: 'Line 7: sales tax already paid on those purchases', kind: 'money' },
    ],
  },
  {
    key: 'pa-donations', section: 'credits', title: 'PA refund donations',
    officialTitle: 'PA-40 lines 32-36',
    shortExplanation: 'Give part of your refund to up to five funds. Each comes out of your refund.',
    ratingKey: 'credits-other-dependents', size: 'sm', repeatable: true, addLabel: '+ Add donation',
    fields: [
      { key: 'code', label: 'Fund', kind: 'select', options: [['A', 'A Breast and Cervical Cancer Research'], ['B', 'B Wild Resource Conservation'], ['C', 'C Military Family Relief Assistance'], ['D', 'D Organ and Tissue Donation Awareness'], ['E', 'E Juvenile (Type 1) Diabetes Cure Research'], ['F', 'F PA Children\'s Trust Fund'], ['G', 'G American Red Cross'], ['H', 'H PA 529 College and Career Savings (Schedule P)'], ['I', 'I Pediatric Cancer Research'], ['J', 'J Veterans\' Trust Fund']] },
      { key: 'amount', label: 'Amount', kind: 'money' },
    ],
  },
  {
    key: 'pa-gambling-costs', section: 'itemized', title: 'PA gambling costs of each spouse',
    officialTitle: 'PA Schedule T; PA-40 line 8',
    shortExplanation: 'Each spouse takes only their own cost of wagers off their own winnings. The gambling losses in your itemized deductions are for both of you.',
    ratingKey: 'credits-other-dependents', size: 'sm',
    fields: [
      { key: 'costsOfSpouse', label: 'Your spouse\'s part of the gambling losses typed with your itemized deductions (0 if none)', kind: 'money' },
    ],
  },
  {
    key: 'pa-filing', section: 'credits', title: 'PA filing status facts',
    officialTitle: 'PA-40 filing status (booklet pp. 6-8)',
    shortExplanation: 'Facts that change the PA filing status. Dates of death come from the household section (Deceased status).',
    ratingKey: 'credits-other-dependents', size: 'sm',
    fields: [
      { key: 'mustFileSeparately', label: 'Married, and either of us is individually liable for child or spousal support, a DHS liability or a court-ordered criminal obligation, or our tax years end differently', kind: 'check' },
      { key: 'finalReturn', label: 'Final Return: I moved out of PA for good, or will have no PA-taxable income next year', kind: 'check' },
      { key: 'finalReason', label: 'Reason for the final return', kind: 'text' },
    ],
  },
];

/** Schedule G-L Section I line 2 classes and the residency split's lines they come from. */
const GL_CLASSES: [string, string, string[]][] = [
  ['2c', 'comp', ['1z']], ['2f', '4', ['s1-3', 's1-6']], ['2g', '5', ['7', 's1-4']], ['2h', '6', ['s1-5']], ['2j', '8', ['s1-8b']],
];

/**
 * PA Schedule G-L (rev. 03-24, used for 2024 and 2025), one per other state, lines prefixed `GL-<state>-`. Section I
 * line 2, per class: column A the PA amount of the income the other state taxed (the income split's part of that class
 * received while a PA resident and sourced to the other state, at most the class on the PA-40), column B the same
 * income as the other state taxed it, column C the lesser (a loss counts as zero). Interest and dividends get no credit
 * (no commercial domicile rule is offered). Compensation the other state exempts under a reciprocal agreement (the
 * engine's `reciprocalExemptWages` on its return) is left out of line 2c: that state did not tax it. Line 3 = total of column C; line 4c the other state's tax; Section III when
 * column B (at least the income that state taxed) is more than line 3: 4d = 4c x (1 - line 3 / column B, six places);
 * line 5 = line 3 x 3.07%; line 6 the lesser of 4e and 5.
 */
function paOtherStateCredit(ctx: StateContext, rules: PaYearRules, _home: OtherStateCreditHome, paClasses: Record<string, number> = {}): OtherStateCreditResult {
  const out: OtherStateCreditResult = { total: 0, credited: [], lines: {}, notes: [] };
  if (ctx.residency === 'nonresident') return out;
  creditableReturns(ctx).forEach(r => {
    const base = otherStateBase(r);
    const src = { ...sourcedWhileResident(ctx, r) };
    const exempt = num(r.reciprocalExemptWages);
    if (exempt > 0 && src['1z']) src['1z'] = Math.max(0, src['1z'] - exempt);
    const k = `GL-${r.state}-`;
    let l3 = 0;
    let colB = 0;
    GL_CLASSES.forEach(([line, cls, keys]) => {
      const b = dollars(keys.reduce((t, key) => t + (src[key] || 0), 0));
      if (!b) return;
      const a = Math.min(b, dollars(paClasses[cls] ?? b));
      const cc = a > 0 && b > 0 ? Math.min(a, b) : 0;
      Object.assign(out.lines, { [`${k}${line}A`]: a, [`${k}${line}B`]: b, [`${k}${line}C`]: cc });
      l3 += cc;
      colB += b;
    });
    if (l3 <= 0) return;
    const l4c = dollars(base.tax);
    const sumB = Math.max(colB, dollars(base.income));
    const ratio = sumB > l3 ? Math.round((l3 / sumB) * 1e6) / 1e6 : 1;
    const l4d = ratio < 1 ? dollars(l4c * (1 - ratio)) : 0;
    const l4e = Math.max(0, l4c - l4d);
    const l5 = dollars(l3 * rules.rate);
    const l6 = Math.min(l4e, l5);
    Object.assign(out.lines, { [`${k}3`]: l3, [`${k}4c`]: l4c, [`${k}III-2`]: sumB, [`${k}III-3-x1000000`]: Math.round(ratio * 1e6), [`${k}4d`]: l4d, [`${k}4e`]: l4e, [`${k}5`]: l5, [`${k}6`]: l6 });
    out.credited.push({ fromState: r.state, sourceTaxPaid: l4c, homeAttributableTax: l5, creditAllowed: l6 });
    out.total += l6;
  });
  if (out.credited.length) {
    out.notes.push('Resident credit (Schedule G-L): column B is the income of your PA resident period that the income split sources to the other state, by class; line 4 is that state\'s tax as this app figures it (tax due, taken as paid). Check them against your filed returns.');
    if (isJointPa(ctx.input.filingStatus)) out.notes.push('Schedule G-L is figured for the joint return as a whole; Pennsylvania asks for a separate Schedule G-L for each spouse with that spouse\'s income and share of the other state\'s tax.');
  }
  return out;
}

export const PA: StateModule<PaYearRules> = {
  code: 'PA',
  name: 'Pennsylvania',
  forms: { resident: 'Form PA-40', nonresident: 'Form PA-40 Non-Resident' },
  years: PA_RULES,
  computeResident: computePa,
  // WP-M1: part-year residents file the same PA-40 with only the PA part of each class (computePa reads ctx.partYear).
  partYear: { method: 'separate_schedule', form: 'Form PA-40 (part-year resident, P)', compute: computePa },
  // WP-M2: nonresidents file the same PA-40 with PA-source income only; Schedule G-L is the resident credit.
  nonresident: { method: 'separate_schedule', form: 'Form PA-40 (nonresident, N)', compute: computePa },
  otherStateCredit: { form: 'Schedule G-L', compute: (ctx, rules, home) => paOtherStateCredit(ctx, rules, home) },
  // The old table's nonresident approximation. Not used while `nonresident` is set.
  legacyNonresidentTax: (sourced, _status, rules) => {
    const taxable = Math.max(0, sourced);
    return { taxable, tax: r2(taxable * rules.rate), deduction: 0 };
  },
  // Booklet p. 11: "Pennsylvania has agreements with Indiana, Maryland, New Jersey, Ohio, Virginia, and West Virginia."
  treatmentOfFederalLossAmounts: {
    // PA-40 instructions: "You cannot carry forward or carry back gains or losses to other tax years."
    netOperatingLoss: {
      kind: 'left_out',
      sentenceOnReturn: () => 'Pennsylvania allows no carryover of losses.',
    },
  },
  reciprocalWith: ['IN', 'MD', 'NJ', 'OH', 'VA', 'WV'],
  panels: PANELS,
};
