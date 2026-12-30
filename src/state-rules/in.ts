/**
 * Indiana (WP-S2): resident Form IT-40 for tax years 2024, 2025 and 2026, line by line, with Schedules 1 (add-backs),
 * 2 (deductions), 3 and IN-DEP (exemptions), 4 (other taxes), 5 (credits), 6 (offset credits), IN-EIC, IN-529,
 * IN-ABLE and CC-40.
 *
 * Sources, read 2026-11-30 on in.gov / forms.in.gov:
 * - IT-40 Booklet 2024 (forms.in.gov/Download.aspx?id=16379) and 2025 (id=16915): rounding (p. 5), filing requirement
 *   and married filing rules (pp. 5-6), Schedule 1 (pp. 12-16), Schedule 2 with the unemployment worksheet and the
 *   other deductions (pp. 16-23), Schedule 3 and IN-DEP (pp. 24-27), Schedule 4 (p. 29), Schedule 5 with the unified
 *   tax credit for the elderly tables, Lake County worksheets and adoption credit (pp. 29-34), IN-DONATE (p. 35),
 *   Schedule 6 (pp. 36-47).
 * - Form IT-40 and Schedules 1, 2, 3, 5, 6, IN-DEP for 2024 (ids 16344, 16352-16357, 16368) and 2025 (ids 16914,
 *   16932-16940, 16958); Schedule IN-EIC (2024 id 16341, 2025 id 16909); IN-529 (16340, 16907); IN-ABLE (16378, 16956);
 *   CC-40 (16336, 16899).
 * - 2026: no IT-40 is published. The rate (2.95%) is from DOR "Rates, Fees & Penalties" and the DOR Tax Chapter for the
 *   2026 filing year (www.in.gov/dor/files/tax-chapter.pdf, revised October 2026), which also gives the 2026-only
 *   deductions for qualified overtime (code 647), passenger vehicle loan interest (648) and tips (649), limited to the
 *   federal deduction, and the end of the wagering tax add-back. Every other 2026 amount is carried from 2025.
 *
 * Indiana starts from federal AGI (line 1), adds Schedule 1 and subtracts Schedule 2 and the Schedule 3 exemptions, and
 * taxes Indiana AGI (line 7) at one flat rate (line 8). Indiana has no standard or itemized deduction.
 *
 * County tax (Schedule CT-40 / CT-40PNR, IT-40 line 9), the county tax withheld (Schedule 5 line 2), the credit for
 * local taxes paid outside Indiana (Schedule 6 line 1) and Form IT-40RNR are the local return IN.county
 * (src/local-rules/in-county.ts, WP-L2), which reads line 7 and Schedule D line 9 of this return; W-2 box 19 is counted
 * there. Penalties and interest (lines 20, 24, 25) are not figured.
 *
 * WP-M2 (read 2026-12-03: IT-40PNR booklets 2024 id 16380 and 2025 id 16921, IT-40 booklets 2024 id 16379 and 2025 id
 * 16915, Information Bulletin #28 of December 2024): full-year nonresidents file the same IT-40PNR (`computeIn` with
 * `ctx.nonresident`): Schedule A Column B is Indiana-source income only (not interest, dividends, unemployment or gains
 * on securities; not wages earned as a resident of Kentucky, Michigan, Ohio, Pennsylvania or Wisconsin). The credit for
 * taxes paid to other states (IT-40 Schedule 6 line 5, IT-40PNR Schedule G line 5) is the Group A Worksheet for each
 * state, the least of the tax paid, the double-taxed income times the Indiana rate and the Indiana tax
 * (`inOtherStateCredit`); Arizona, Oregon and the District of Columbia (Group C) give the credit themselves, and
 * Indiana gives it to their residents on the IT-40PNR (reverse credit).
 *
 * Part-year residents (WP-M1): Form IT-40PNR, `inScheduleA` and the `py` branch of `computeIn`. The IT-40PNR line numbers
 * on the front match the IT-40; its Schedules B, C, D, F and G are the IT-40 Schedules 1, 2, 3, 5 and 6 (kept under
 * the S1-S6 keys), with Schedule A (SA-*) and the prorated exemptions (D-7 to D-9) and earned income credit (F-6A).
 */
import type { FilingStatus, PersonRole, TaxYear } from '../types.js';
import type { OtherStateCreditHome, OtherStateCreditResult, StateComputation, StateContext, StateCredit, StateLine, StateModule, StatePanelDef, StatePayment, StateYearRulesBase } from './types.js';
import type { StateReturnCalculation } from '../types.js';
import { amountTypedOnFormLine, addsFederalAmountBesideTyped, creditableReturns, dollars, otherStateBase, sourcedWhileResident, num, panelItems, panelRows, panelSum, paymentsFromPanel, paymentsPanel, pos, stateWithholding, federalAdjustedGrossIncomeOnForm } from './common.js';
import { federalNetOperatingLossAddBack } from './net-operating-loss.js';
import { STUDENT_LOAN_REASONS_OF_AMERICAN_RESCUE_PLAN, canceledDebtInTypedAmountField, ofBothPeople, shareOfDebtNotOnFederalReturn, studentLoanDebtLeftOutFederally } from './canceled-debt.js';
import { federalExcessBusinessLoss } from './excess-business-loss.js';
import { formRatio } from './residency.js';
import type { PartYearInfo } from './residency.js';

const FORMS = 'https://forms.in.gov/Download.aspx?id=';

/** One step of a credit table: the credit when IT-40 line 1 is less than `lessThan`. */
interface CreditStep { lessThan: number; amount: number }

export interface InYearRules extends StateYearRulesBase {
  /** IT-40 line 8: "multiply line 7 by 3% (.03)" (2025); 3.05% (2024); 2.95% (2026). */
  rate: number;
  /** Schedule 2 line 1: lesser of rent paid or $3,000 ($1,500 MFS). */
  renterMax: { other: number; mfs: number };
  /** Schedule 2 line 2: lesser of Indiana property tax paid or $2,500 ($1,250 MFS). */
  homeownerMax: { other: number; mfs: number };
  /** Unemployment Compensation Worksheet line 3: $12,000 single, $18,000 joint; MFS $12,000 if apart all year, else 0. */
  unemploymentBase: { single: number; joint: number; mfsApart: number };
  /** Schedule 3 amounts (IC 6-3-1-3.5 as the schedule prints them). */
  exemptions: {
    filer: number; joint: number; dependent: number; dependentChild: number; firstYearChildExtra: number;
    adoptedChild: number; age65OrBlind: number; age65Low: number; age65LowLimit: number; age65LowLimitMfs: number;
  };
  /** Schedule 2 line 8: $1,000 per qualifying child with private school / homeschool expenditures. */
  privateSchoolPerChild: number;
  /** Other deduction 601: lesser of the taxable civil service annuity or $16,000, less Social Security / RRB received. */
  civilServiceMax: number;
  /** Other deduction 602: up to $5,200 per qualifying individual (Schedule IT-2440). */
  disabilityRetirementMax: number;
  /** 2026 only: codes 647 (overtime), 648 (vehicle loan interest), 649 (tips), each limited to the federal deduction. */
  obbbaDeductions: boolean;
  /** Schedule IN-EIC: 10% of the federal EIC when IT-40 line 1 is less than `incomeLimit`. */
  eic: { rate: number; incomeLimit: number };
  /** Schedule 5 line 5: unified tax credit for the elderly, Table A (both 65+) and Table B (one person 65+). */
  elderly: { incomeLimit: number; tableA: CreditStep[]; tableB: CreditStep[] };
  /** Schedule 5 line 7: Lake County residential income tax credit worksheets A-D. */
  lakeCounty: { full: number; fullBelow: number; zeroAt: number; mfsFull: number; mfsFullBelow: number; mfsZeroAt: number; phaseRate: number };
  /** Schedule 5 line 11: 20% of the federal adoption credit per child, at most $2,500 per child. */
  adoption: { rate: number; maxPerChild: number };
  /** Schedule IN-529: 20% of contributions, at most $1,500 ($750 MFS). */
  in529: { rate: number; max: number; maxMfs: number };
  /** Schedule IN-ABLE: 20% of contributions, at most $500. */
  able: { rate: number; max: number };
  /** Schedule CC-40: 50% of contributions, at most $100 ($200 joint). */
  college: { rate: number; max: number; maxJoint: number };
  /** Schedule 4 line 1: use tax rate. */
  useTaxRate: number;
  /** Figures of this year that no published IT-40 for the year confirms yet (shown as a note on every return). */
  provisional: string[];
}

const RENTER = { other: 3000, mfs: 1500 }; // Schedule 2 line 1 (2024, 2025)
const HOMEOWNER = { other: 2500, mfs: 1250 }; // Schedule 2 line 2 (2024, 2025)
const UNEMPLOYMENT = { single: 12000, joint: 18000, mfsApart: 12000 }; // Unemployment Compensation Worksheet (2024, 2025)
// Schedule 3 lines 1-6 and IN-DEP (2024, 2025): "$2000 if you are married filing jointly; otherwise, enter $1000",
// "x $1000", "x $1500", "$3,000 instead of $1,500 for one tax year", "x $1000" (65 / blind), "x $500" (65 with line 1
// under $40,000, $20,000 MFS), "x $3000" (adopted).
const EXEMPTIONS: InYearRules['exemptions'] = {
  filer: 1000, joint: 2000, dependent: 1000, dependentChild: 1500, firstYearChildExtra: 1500, adoptedChild: 3000,
  age65OrBlind: 1000, age65Low: 500, age65LowLimit: 40000, age65LowLimitMfs: 20000,
};
// Schedule 5 line 5 (booklet 2024 and 2025 p. 31): Table A "less than $1,000 ... $140; between $1,000 and $2,999 ... $90;
// between $3,000 and $9,999 ... $80"; Table B $100, $50, $40.
const ELDERLY: InYearRules['elderly'] = {
  incomeLimit: 10000,
  tableA: [{ lessThan: 1000, amount: 140 }, { lessThan: 3000, amount: 90 }, { lessThan: 10000, amount: 80 }],
  tableB: [{ lessThan: 1000, amount: 100 }, { lessThan: 3000, amount: 50 }, { lessThan: 10000, amount: 40 }],
};
// Schedule 5 line 7 worksheets A-D (2024, 2025): $300 below $18,000; between $18,000 and $18,599, (18,600 - modified AGI)
// x 0.5; MFS $150 below $9,000, (9,300 - modified AGI) x 0.5 up to $9,299.
const LAKE: InYearRules['lakeCounty'] = { full: 300, fullBelow: 18000, zeroAt: 18600, mfsFull: 150, mfsFullBelow: 9000, mfsZeroAt: 9300, phaseRate: 0.5 };
const COMMON = {
  renterMax: RENTER, homeownerMax: HOMEOWNER, unemploymentBase: UNEMPLOYMENT, exemptions: EXEMPTIONS,
  privateSchoolPerChild: 1000, civilServiceMax: 16000, disabilityRetirementMax: 5200,
  elderly: ELDERLY, lakeCounty: LAKE,
  adoption: { rate: 0.2, maxPerChild: 2500 }, // Schedule 5 line 11: "20% of the federal credit allowed per child, or $2,500"
  in529: { rate: 0.2, max: 1500, maxMfs: 750 }, // IN-529 lines 13-14
  able: { rate: 0.2, max: 500 }, // IN-ABLE lines 11-12
  college: { rate: 0.5, max: 100, maxJoint: 200 }, // CC-40 Part 2 lines 2-3
  useTaxRate: 0.07, // Schedule 4 line 1: "figured at 7% (.07)"
};

export const IN_RULES: Partial<Record<TaxYear, InYearRules>> = {
  2024: {
    sources: [`${FORMS}16379`, `${FORMS}16344`, `${FORMS}16352`, `${FORMS}16353`, `${FORMS}16354`, `${FORMS}16356`, `${FORMS}16357`,
      `${FORMS}16368`, `${FORMS}16341`, `${FORMS}16340`, `${FORMS}16378`, `${FORMS}16336`],
    rate: 0.0305, // IT-40 2024 line 8: "multiply line 7 by 3.05% (.0305)"
    ...COMMON,
    obbbaDeductions: false,
    eic: { rate: 0.10, incomeLimit: 66819 }, // IN-EIC 2024 and booklet p. 31: "must be less than $66,819"
    provisional: [],
  },
  2025: {
    sources: [`${FORMS}16915`, `${FORMS}16914`, `${FORMS}16932`, `${FORMS}16933`, `${FORMS}16936`, `${FORMS}16939`, `${FORMS}16940`,
      `${FORMS}16958`, `${FORMS}16909`, `${FORMS}16907`, `${FORMS}16956`, `${FORMS}16899`],
    rate: 0.03, // IT-40 2025 line 8: "multiply line 7 by 3% (.03)"
    ...COMMON,
    obbbaDeductions: false,
    // Schedule IN-EIC 2025 instructions: "must be less than $68,675" (the booklet p. 31 prints $68,650; see the registry).
    eic: { rate: 0.10, incomeLimit: 68675 },
    provisional: [],
  },
  2026: {
    sources: ['https://www.in.gov/dor/resources/tax-rates-and-reports/rates-fees-and-penalties/', 'https://www.in.gov/dor/files/tax-chapter.pdf'],
    rate: 0.0295, // DOR rates page: "The Indiana Individual adjusted gross income tax rate for 2026 is 2.95%"
    ...COMMON,
    obbbaDeductions: true, // Tax Chapter (Oct. 2026): codes 647, 648, 649, "For 2026 only"
    eic: { rate: 0.10, incomeLimit: 68675 },
    provisional: [
      'The 2026 IT-40 and its booklet are not published yet: the rate (2.95%) is from the Department of Revenue; exemption, deduction and credit amounts and the earned income credit income limit are carried from 2025.',
    ],
  },
};

/** The IT-40 filing status. Indiana follows the federal status (booklet p. 5); there is one rate for all. */
export function inFilingStatus(status: FilingStatus): { code: string; label: string } {
  switch (status) {
    case 'married_joint': return { code: 'MFJ', label: 'Married filing jointly' };
    case 'married_separate': return { code: 'MFS', label: 'Married filing separately' };
    case 'head_of_household': return { code: 'HOH', label: 'Head of household' };
    case 'qualifying_surviving_spouse': return { code: 'QSS', label: 'Qualifying surviving spouse' };
    default: return { code: 'S', label: 'Single' };
  }
}

/** Age by December 31 of the year (Indiana's "age 65 or older by Dec. 31"), or null without a date of birth. */
export function inAgeByYearEnd(dateOfBirth: string | undefined, year: number): number | null {
  const m = /^(\d{4})-\d{2}-\d{2}$/.exec((dateOfBirth || '').trim());
  if (!m) return null;
  const y = Number(m[1]);
  return y > year ? null : year - y;
}

/** Unemployment Compensation Worksheet (booklet p. 19): the nontaxable part, Schedule 2 line 10. */
export function inUnemploymentDeduction(unemployment: number, agi: number, base: number): { lines: Record<string, number>; deduction: number } {
  const l: Record<string, number> = {};
  l['1'] = dollars(pos(unemployment));
  l['2'] = dollars(agi);
  l['3'] = base;
  l['4'] = Math.max(0, l['2'] - l['3']);
  l['5'] = dollars(l['4'] / 2);
  l['6'] = Math.min(l['1'], l['5']);
  l['7'] = l['1'] - l['6'];
  return { lines: l, deduction: l['7'] };
}

/** Civil service annuity deduction (code 601) for one annuitant: lesser of the taxable annuity or $16,000, less benefits. */
export function inCivilServiceDeduction(taxableAnnuity: number, socialSecurityAndRrb: number, max: number): number {
  return Math.max(0, Math.min(dollars(pos(taxableAnnuity)), max) - dollars(pos(socialSecurityAndRrb)));
}

/** Unified tax credit for the elderly (Schedule 5 line 5): Table A or B by IT-40 line 1. */
export function inElderlyCredit(line1: number, both65: boolean, t: InYearRules['elderly']): number {
  if (line1 >= t.incomeLimit) return 0;
  const row = (both65 ? t.tableA : t.tableB).find(r => line1 < r.lessThan);
  return row ? row.amount : 0;
}

/** Lake County residential income tax credit (worksheets A-D): by modified Indiana AGI, limited to the property tax. */
export function inLakeCountyCredit(modifiedAgi: number, propertyTax: number, mfs: boolean, t: InYearRules['lakeCounty']): number {
  const full = mfs ? t.mfsFull : t.full;
  const fullBelow = mfs ? t.mfsFullBelow : t.fullBelow;
  const zeroAt = mfs ? t.mfsZeroAt : t.zeroAt;
  const paid = dollars(pos(propertyTax));
  if (modifiedAgi < fullBelow) return Math.min(paid, full);
  const b3 = zeroAt - modifiedAgi;
  if (b3 <= 0) return 0;
  return Math.min(paid, dollars(b3 * t.phaseRate));
}

/** Relationships that make a dependent a "dependent child" for the additional exemption (Schedule 3 line 3). */
const CHILD_RELATIONSHIPS = ['son_daughter', 'stepchild', 'foster_child'];

interface InExemptionDetail {
  dependents: number;
  children: number;
  firstYear: number;
  adopted: number;
  notes: string[];
}

/** Schedule IN-DEP boxes 5 and 6 and IN-DEP-A box 6 from the federal dependents and the Indiana dependent facts. */
function inDependents(ctx: StateContext): InExemptionDetail {
  const fed = ctx.federal;
  const notes: string[] = [];
  const facts = panelRows(ctx, 'in-dependents');
  const factOf = (id: number) => facts.find(r => Number(r.dependentId) === id) || {};
  if (!fed.dependentsCalc.fromList) {
    // Returns that only hold the legacy counts: children for the child tax credit (under 17) are dependent children.
    const children = pos(ctx.input.dependents?.childrenCount);
    const others = pos(ctx.input.dependents?.otherDependentsCount);
    if (children + others > 0) notes.push('Indiana exemptions use the dependent counts; list each dependent in the Dependents section so the additional child exemptions are tested person by person.');
    return { dependents: children + others, children, firstYear: 0, adopted: 0, notes };
  }
  const list = ctx.input.dependents?.list || [];
  let dependents = 0;
  let children = 0;
  let firstYear = 0;
  let adopted = 0;
  for (const det of fed.dependentsCalc.people) {
    if (!det.dependent) continue;
    dependents += 1;
    const person = list.find(p => p.id === det.id);
    const f = factOf(det.id) as Record<string, unknown>;
    const age = inAgeByYearEnd(person?.dateOfBirth, ctx.year);
    const ageOk = age !== null && (age < 19 || (age < 24 && !!person?.fullTimeStudent));
    const fosterAllYear = person?.relationship !== 'foster_child' || pos(person?.monthsLivedWithYou) >= 12;
    const relOk = (!!person && CHILD_RELATIONSHIPS.includes(person.relationship) && fosterAllYear) || !!f.legalGuardian;
    if (!(ageOk && relOk)) continue;
    children += 1;
    // First year the additional exemption is allowable: a child born this year, or a child the user marks.
    const bornThisYear = age === 0;
    if (bornThisYear || !!f.firstYear) firstYear += 1;
    if (f.adopted) adopted += 1;
  }
  if (facts.some(r => !fed.dependentsCalc.people.some(d => d.dependent && d.id === Number(r.dependentId)))) {
    notes.push('An Indiana dependent row names someone who is not a dependent on the federal return: it was ignored.');
  }
  return { dependents, children, firstYear, adopted, notes };
}

/** The Schedule 1 and 2 lines a user may enter directly (business and rare items the federal inputs do not hold). */
const TYPED_LINES: [string, string][] = [
  ['S1-1', 'Schedule 1 line 1: taxes based on income deducted on Schedules C, E, F (incl. pass-through entity tax)'],
  ['S1-2', 'Schedule 1 line 2: net operating loss deduction on federal Schedule 1 line 8a'],
  ['S1-4', 'Schedule 1 line 4: bonus depreciation add-back (may be negative)'],
  ['S1-5', 'Schedule 1 line 5: section 179 expense over the $25,000 ceiling'],
  ['S1-6', 'Schedule 1 line 6: other add-back (codes 113-157, e.g. 148 employer student loan payments, 150 student loan discharge through 2025; code 151 is figured unless you type it)'],
  ['S2-9', 'Schedule 2 line 9: Indiana net operating loss deduction (Schedule IT-40NOL)'],
  ['S2-11', 'Schedule 2 line 11: other deduction (codes 601-649 not asked elsewhere, e.g. 603 enterprise zone, 605 human services, 630 repayment)'],
];

/**
 * WP-M1: IT-40PNR Schedule A for a part-year resident, read 2026-12-02 in the 2024 and 2025 IT-40PNR booklets
 * (forms.in.gov ids 16380 and 16921, "Schedule A Sections 1, 2 and 3", pp. 12-16) and forms (ids 16346, 16919).
 * Column A is the federal amount, Column B "income received while you were an Indiana resident, and/or income from
 * Indiana sources received while you were not an Indiana resident" (the residency split's state column). Box 21D is
 * line 21B / line 21A rounded to three decimals (0 when 21B is a loss, 1 when 21A is a loss and 21B is positive).
 */
function inScheduleA(ctx: StateContext, py: PartYearInfo): { A: Record<string, number>; ratio: number; share: (...keys: string[]) => number } {
  const col = (k: string) => py.lines[k] || { federal: 0, resident: 0, sourced: 0, state: 0, basis: 'days' as const };
  const fedOf = (...keys: string[]) => keys.reduce((t, k) => t + col(k).federal, 0);
  const stateOf = (...keys: string[]) => keys.reduce((t, k) => t + col(k).state, 0);
  const share = (...keys: string[]) => { const f = fedOf(...keys); return f ? Math.min(1, Math.max(0, stateOf(...keys) / f)) : py.dayShare; };
  const inPart = (it: { parts: { periodState: string; sourceState: string; amount: number }[] }) =>
    it.parts.reduce((u, p) => u + (p.periodState === py.code || p.sourceState === py.code ? p.amount : 0), 0);
  const A: Record<string, number> = {};
  const both = (line: string, fed: number, st: number) => { A[`${line}A`] = dollars(fed); A[`${line}B`] = dollars(st); };
  // Lines 1 and 2: wages of the taxpayer and of the spouse (by W-2 owner); wages no W-2 carries stay on line 1.
  const w2s = ctx.input.w2s || [];
  const owner = (ref: string) => { const w = w2s.find((x, i) => `w2:${x.id ?? i}` === ref); return w && w.owner === 'spouse' && ctx.input.filingStatus === 'married_joint' ? 'spouse' : 'taxpayer'; };
  const w2Items = py.items.filter(i => i.line === '1z');
  const spouseItems = w2Items.filter(i => owner(i.ref) === 'spouse');
  const spFed = spouseItems.reduce((t, i) => t + i.amount, 0);
  const spIn = spouseItems.reduce((t, i) => t + inPart(i), 0);
  both('2', spFed, spIn);
  both('1', fedOf('1z') - A['2A'], stateOf('1z') - A['2B']);
  both('3', fedOf('2b'), stateOf('2b'));
  both('4', fedOf('3b'), stateOf('3b'));
  both('5', fedOf('s1-1'), stateOf('s1-1'));
  both('6', fedOf('s1-2a'), stateOf('s1-2a'));
  both('7', fedOf('s1-3'), stateOf('s1-3'));
  both('8', fedOf('7'), stateOf('7'));
  both('9', fedOf('s1-4'), stateOf('s1-4'));
  both('10', fedOf('4b'), stateOf('4b'));
  both('11', fedOf('5b'), stateOf('5b'));
  // Line 12: rents and royalties (the Schedule E rental); lines 13-15: partnership, trust and S corporation income (K-1s).
  const rental = py.items.filter(i => i.line === 's1-5' && !i.ref.startsWith('source:'));
  const rentFed = rental.reduce((t, i) => t + i.amount, 0);
  const rentIn = rental.reduce((t, i) => t + inPart(i), 0);
  both('12', rentFed, rentIn);
  both('13', fedOf('s1-5') - A['12A'], stateOf('s1-5') - A['12B']);
  both('16', fedOf('s1-6'), stateOf('s1-6'));
  both('17', fedOf('s1-7'), stateOf('s1-7'));
  both('18', fedOf('6b'), stateOf('6b'));
  both('20', fedOf('s1-8a', 's1-8b', 's1-8p', 's1-8z'), stateOf('s1-8b', 's1-8p', 's1-8z'));
  const sec1 = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13', '16', '17', '18', '20'];
  A['21A'] = sec1.reduce((t, k) => t + A[`${k}A`], 0);
  A['21B'] = sec1.reduce((t, k) => t + A[`${k}B`], 0);
  // Proration section, Box 21D.
  const ratio = A['21B'] <= 0 ? 0 : A['21A'] <= 0 ? 1 : formRatio(A['21B'], A['21A'], 3);
  A['21D-x1000'] = Math.round(ratio * 1000);
  // Section 2: adjustments (lines 22-34), total line 35; Section 3 line 36 = line 21 - line 35.
  both('35', fedOf('adj'), stateOf('adj'));
  A['36A'] = A['21A'] - A['35A'];
  A['36B'] = A['21B'] - A['35B'];
  return { A, ratio, share };
}

/** Group C, "Reverse Credit (Credit taken on nonresident return)": IT-40 and IT-40PNR booklets 2024 and 2025, IB #28. */
const IN_REVERSE_CREDIT = ['AZ', 'OR', 'DC'];

/**
 * The credit for taxes paid to other states, IT-40 Schedule 6 line 5 / IT-40PNR Schedule G line 5, by the Group A
 * Worksheet for each state: A the tax figured on the other state's return (not the withholding), B the income from the
 * other state that Indiana also taxes times the Indiana rate (3.05% for 2024, 3% for 2025), C the Indiana tax (line 8);
 * the credit is the least of the three. `home.tax` is line 8 and `home.income` line 1 (Schedule A line 36B on the
 * IT-40PNR). A resident or part-year resident: every other state's return except reciprocal wages (left off by the
 * engine) and Group C, with B's income the income of the Indiana resident period sourced to that state. A nonresident
 * who lives in a Group C state: the home state's tax "for the Indiana source income" (IB #28), with B's income the
 * Indiana-source income the home state also taxed. Lines are `S6-5-<state>-A`, `-B`, `-C` and `-5`.
 */
export function inOtherStateCredit(ctx: StateContext, rules: InYearRules, home: OtherStateCreditHome): OtherStateCreditResult {
  const out: OtherStateCreditResult = { total: 0, credited: [], lines: {}, notes: [] };
  const C = Math.max(0, dollars(home.tax));
  const add = (state: string, a: number, income: number) => {
    const b = dollars(income * rules.rate);
    const credit = Math.max(0, Math.min(a, b, C));
    Object.assign(out.lines, { [`S6-5-${state}-A`]: a, [`S6-5-${state}-income`]: income, [`S6-5-${state}-B`]: b, [`S6-5-${state}-C`]: C, [`S6-5-${state}-5`]: credit });
    out.credited.push({ fromState: state, sourceTaxPaid: a, homeAttributableTax: Math.min(b, C), creditAllowed: credit });
    out.total += credit;
  };
  if (ctx.residency === 'nonresident') {
    const homes = ctx.nonresident?.homeStates || [];
    (ctx.otherStateReturns as StateReturnCalculation[]).filter(r => homes.includes(r.state) && IN_REVERSE_CREDIT.includes(r.state)).forEach(r => {
      const base = otherStateBase(r);
      const both = Math.max(0, Math.min(dollars(home.income), dollars(base.income)));
      if (base.tax <= 0 || both <= 0) return;
      // A: the home state's tax on the Indiana-source income, its tax in the share that income is of the income it taxed.
      add(r.state, dollars(base.tax * Math.min(1, both / Math.max(1, base.income))), both);
    });
    if (out.total > 0) out.notes.push(`Credit for taxes paid to other states (Schedule G line 5): as a resident of ${out.credited.map(c => c.fromState).join(', ')} (a reverse credit state), you take the credit here for the tax your home state charges on your Indiana-source income: the home tax in the share your Indiana income is of the income it taxed, as this app figures your home return. Enclose a copy of your home state's return.`);
    return out;
  }
  creditableReturns(ctx).forEach(r => {
    if (IN_REVERSE_CREDIT.includes(r.state)) {
      out.notes.push(`No Indiana credit for tax paid to ${r.state}: it is a reverse credit state, where you claim a credit for the Indiana tax on your ${r.state} nonresident return instead (booklet, Group C).`);
      return;
    }
    const base = otherStateBase(r);
    const income = Math.max(0, Math.min(dollars(sourcedWhileResident(ctx, r)['11'] || 0), dollars(base.income)));
    if (income <= 0) return;
    add(r.state, dollars(base.tax), income);
  });
  if (out.credited.length) out.notes.push('Credit for taxes paid to other states (Group A Worksheet): A is each state\'s tax as this app figures its return, B the income of your Indiana residence that state also taxed times the Indiana rate. Enclose a copy of each state\'s return (IB #28 lists what to send when no return is filed).');
  return out;
}

function computeIn(ctx: StateContext, rules: InYearRules, py?: PartYearInfo): StateComputation {
  const fed = ctx.federal;
  const year = ctx.year;
  const fs = ctx.input.filingStatus;
  const status = inFilingStatus(fs);
  const joint = fs === 'married_joint';
  const mfs = fs === 'married_separate';
  const notes: string[] = [];
  const lines: Record<string, number> = {};
  const S1: Record<string, number> = {};
  const S2: Record<string, number> = {};
  const S3: Record<string, number> = {};
  const S4: Record<string, number> = {};
  const S5: Record<string, number> = {};
  const S6: Record<string, number> = {};
  const sources = ctx.input.otherIncome?.sources || [];
  const ded = panelRows(ctx, 'in-deductions')[0] || {};
  const typed = panelRows(ctx, 'in-schedule-lines');
  const typedLine = (line: string, signed = false) => dollars(typed.filter(r => String(r.line) === line).reduce((s, r) => s + (signed ? num(r.amount) : pos(r.amount)), 0));
  const mfsApart = mfs && !!ded.mfsLivedApart;

  // ---- Line 1: federal adjusted gross income (booklet p. 8), whole dollars (p. 5). Part-year (IT-40PNR): Schedule A
  // line 36B, the Indiana income; the federal AGI (line 36A) still sets the income tests.
  const fedAgi = dollars(federalAdjustedGrossIncomeOnForm(fed));
  const SA = py ? inScheduleA(ctx, py) : null;
  const share = SA ? SA.share : () => 1;
  const ratio = SA ? SA.ratio : 1;
  const dayShare = py ? py.dayShare : 1;
  lines['1'] = SA ? SA.A['36B'] : fedAgi;

  // ---- Schedule 1: add-backs.
  S1['1'] = typedLine('S1-1');
  // Part-year: line 2 adds back the federal net operating loss, which Schedule A line 20 column B does not hold.
  S1['2'] = py && num(py.lines['s1-8a']?.federal) ? 0
    : dollars(federalNetOperatingLossAddBack(ctx));
  // Line 3: interest on obligations of other states acquired after 2011 (not in federal AGI): 1099-INT box 8 and
  // 1099-DIV box 12, less the part from Indiana obligations or obligations acquired before 2012.
  const exemptInterest = sources.reduce((s, src) => s + (src.type === '1099-INT' ? pos(src.taxExemptInterest) : 0) + (src.type === '1099-DIV' ? pos(src.exemptInterestDividends) : 0), 0);
  // Part-year: only interest received while an Indiana resident (the share of interest the split gives Indiana).
  S1['3'] = dollars(Math.max(0, exemptInterest - pos(ded.exemptInterestNotAddedBack)) * share('2b', '3b'));
  S1['4'] = typedLine('S1-4', true);
  S1['5'] = typedLine('S1-5');
  // Line 6, code 150 (2024 and 2025; ended for 2026 by SEA 243 of 2026): student loans left out federally, except the
  // programs the instructions name, death and disability, and insolvency.
  const studentLoansLeftOut = year <= 2025 ? ofBothPeople(studentLoanDebtLeftOutFederally(ctx, STUDENT_LOAN_REASONS_OF_AMERICAN_RESCUE_PLAN)) * shareOfDebtNotOnFederalReturn(ctx) : 0;
  const typedLine6 = typedLine('S1-6', true);
  const addsStudentLoans = addsFederalAmountBesideTyped(typedLine6, (typed.find(r => String(r.line) === 'S1-6' && r.canceledDebtInTypedAmount) || {}).canceledDebtInTypedAmount);
  if (studentLoansLeftOut > 0) notes.push(addsStudentLoans
    ? `Schedule 1 line 6, code 150: Indiana adds back $${dollars(studentLoansLeftOut).toLocaleString('en-US')} of canceled student loans that your federal return leaves out.`
    : 'Schedule 1 line 6, code 150: your canceled student loan is taken to be in the add-back you typed. If it is not, answer the question there.');
  // Line 6, code 151 (instructions 2023 on): with a current-year excess business loss, "report the lesser of these add-backs
  // required for Indiana purposes or the IRC section 461(l) disallowance (Form 1040, Schedule 1, Line 8p) as a Code 151
  // deduction". The add-backs are the business deductions on lines 1, 4 and 5; a negative line 4 is a catch-up for an earlier
  // year's depreciation, which is not counted. IT-40PNR: the part of line 8p from Indiana sources.
  const excessBusinessLossOfIndiana = SA ? Math.max(0, num(py!.lines['s1-8p']?.state)) : federalExcessBusinessLoss(ctx);
  const businessAddBacks = S1['1'] + Math.max(0, S1['4']) + S1['5'];
  const code151IsTyped = typed.some(r => String(r.line) === 'S1-6' && String(r.code ?? '').trim() === '151');
  S1['6-code151'] = code151IsTyped ? 0 : -dollars(Math.min(businessAddBacks, excessBusinessLossOfIndiana)) || 0;
  if (S1['6-code151']) notes.push(`Schedule 1 line 6, code 151: the lesser of the add-backs on lines 1, 4 and 5 and the federal excess business loss (Schedule 1 line 8p) is deducted, because the federal limit already kept that much of your loss out: the lesser of $${businessAddBacks.toLocaleString('en-US')} and $${dollars(excessBusinessLossOfIndiana).toLocaleString('en-US')} = $${(-S1['6-code151']).toLocaleString('en-US')}. If you typed another code's add-back for a deduction of this year's business, type a code 151 row with the whole amount instead (as a negative).`);
  S1['6'] = typedLine6 + (addsStudentLoans ? dollars(studentLoansLeftOut) : 0) + S1['6-code151'];
  S1['7'] = S1['1'] + S1['2'] + S1['3'] + S1['4'] + S1['5'] + S1['6'];
  lines['2'] = S1['7'];
  lines['3'] = lines['1'] + lines['2'];

  // ---- Schedule 2: deductions.
  // Line 1: renter's deduction, lesser of rent paid on the Indiana principal residence or $3,000 ($1,500 MFS).
  const rentRows = panelItems(ctx, 'in-renters-deduction');
  const rentPaid = rentRows.reduce((s, p) => s + (p.rows && p.rows.length ? p.rows.reduce((t, r) => t + pos(r.rentPaid), 0) : pos(p.amount)), 0);
  S2['1'] = Math.min(dollars(rentPaid), mfs ? rules.renterMax.mfs : rules.renterMax.other);
  // Line 2: homeowner's residential property tax deduction, less any part deducted on Schedules C, E or F.
  const home = panelRows(ctx, 'in-homeowner')[0] || {};
  const homeTax = dollars(Math.max(0, pos(home.propertyTaxPaid) - pos(home.deductedOnBusiness)));
  S2['2'] = Math.min(homeTax, mfs ? rules.homeownerMax.mfs : rules.homeownerMax.other);
  // Line 3: state tax refund reported on federal Schedule 1 line 1.
  S2['3'] = SA ? Math.min(dollars(pos(fed.recoveries?.scheduleLine1)), Math.max(0, SA.A['5B'])) : dollars(pos(fed.recoveries?.scheduleLine1));
  // Line 4: interest on U.S. government obligations in federal AGI: 1099-INT box 3 and the fund part of dividends.
  const treasury = sources.reduce((s, src) => s + (src.type === '1099-INT' ? pos(src.treasuryInterest) : 0), 0);
  S2['4'] = dollars((treasury + pos(ded.usObligationDividends) + pos(panelSum(ctx, 'state-treasury-subtraction'))) * share('2b', '3b'));
  // Line 5: taxable Social Security (Form 1040 line 6b). Line 6: railroad retirement on line 5b (1099-Rs marked below).
  const retire = panelRows(ctx, 'in-retirement');
  const distributions = fed.retirementDistributions || [];
  const distOf = (sourceId: unknown) => distributions.find(d => String(d.id) === String(sourceId));
  const byKind = (kind: string, who?: PersonRole) => retire.filter(r => String(r.kind) === kind)
    .reduce((s, r) => { const d = distOf(r.sourceId); return s + (d && (!who || d.owner === who) ? pos(d.taxable) : 0); }, 0);
  // Part-year: the amounts in Schedule A line 18 Column B (Schedule C lines 5 and 6).
  S2['5'] = SA ? Math.max(0, SA.A['18B']) : dollars(pos(fed.socialSecurity?.taxable));
  S2['6'] = dollars(byKind('railroad') * share('4b', '5b'));
  // Line 7: active duty military pay included in federal AGI (full amount from 2024).
  S2['7'] = dollars((pos(ded.activeMilitaryPay) + (joint ? pos(ded.spouseActiveMilitaryPay) : 0)) * share('1z'));
  // Line 8: $1,000 per dependent child with private school / homeschool expenditures (at most the dependents claimed).
  const deps = inDependents(ctx);
  const schoolKids = Math.min(Math.floor(pos(ded.privateSchoolChildren)), deps.dependents);
  S2['8'] = schoolKids * rules.privateSchoolPerChild;
  S2['9'] = typedLine('S2-9');
  // Line 10: Unemployment Compensation Worksheet (booklet p. 19).
  const unempBase = joint ? rules.unemploymentBase.joint : mfs ? (mfsApart ? rules.unemploymentBase.mfsApart : 0) : rules.unemploymentBase.single;
  // Worksheet line 1: unemployment in Schedule A line 17B (part-year); line 2: federal AGI.
  const unemp = inUnemploymentDeduction(SA ? Math.max(0, SA.A['17B']) : pos(fed.schedule1Lines?.['7']), fedAgi, unempBase);
  S2['10'] = unemp.deduction;
  // Line 11: other deductions.
  const other: { code: string; label: string; amount: number }[] = [];
  const addOther = (code: string, label: string, amount: number) => { if (amount > 0) other.push({ code, label, amount: dollars(amount) }); };
  // 601 civil service annuity: per annuitant age 62 by year end or a surviving spouse.
  const ssReceived = (who: PersonRole) => sources.filter(s => s.type === 'SSA-1099' && (s.owner === 'spouse' ? 'spouse' : 'taxpayer') === who).reduce((t, s) => t + pos(s.amount), 0);
  const rrbReceived = (who: PersonRole) => retire.filter(r => String(r.kind) === 'railroad').reduce((t, r) => { const d = distOf(r.sourceId); return t + (d && d.owner === who ? pos(d.gross) : 0); }, 0);
  const people: PersonRole[] = joint ? ['taxpayer', 'spouse'] : ['taxpayer'];
  let civil = 0;
  for (const who of people) {
    const annuity = byKind('civil_service', who);
    if (annuity <= 0) continue;
    const info = who === 'spouse' ? ctx.input.spouse : ctx.input.taxpayer;
    const age = inAgeByYearEnd(info?.dateOfBirth, year);
    const survivor = retire.some(r => String(r.kind) === 'civil_service' && !!r.survivor && distOf(r.sourceId)?.owner === who);
    if (!survivor && (age === null || age < 62)) {
      notes.push(`Civil service annuity deduction: the ${who === 'spouse' ? 'spouse' : 'taxpayer'} must be 62 by December 31 or a surviving spouse${age === null ? ' (enter a date of birth)' : ''}; none taken.`);
      continue;
    }
    civil += inCivilServiceDeduction(annuity, ssReceived(who) + rrbReceived(who), rules.civilServiceMax);
  }
  // Part-year: 601 is multiplied by the ratio of the annuity taxable to Indiana (booklet code 601); the others follow
  // the Indiana share of the income they relate to, or the days of residence.
  addOther('601', 'Civil service annuity deduction', civil * share('4b', '5b'));
  addOther('602', 'Disability retirement deduction (Schedule IT-2440)', Math.min(pos(ded.disabilityRetirement), rules.disabilityRetirementMax * people.length) * share('4b', '5b'));
  addOther('608', 'Indiana partnership long-term care policy premiums', pos(ded.ltcPremiums) * dayShare);
  addOther('621', 'National Guard and reserve component members deduction', pos(ded.guardReservePay) * share('1z'));
  addOther('632', 'Military retirement income and survivor\'s benefits deduction', byKind('military') * share('4b', '5b'));
  if (rules.obbbaDeductions) {
    const add = fed.additionalDeductionsCalc;
    if (!mfs) addOther('647', 'Qualified overtime compensation deduction', pos(add?.overtimeDeduction) * share('1z'));
    addOther('648', 'Qualified passenger vehicle loan interest deduction', pos(add?.carLoanInterestDeduction) * dayShare);
    addOther('649', 'Qualified tips deduction', pos(add?.tipsDeduction) * share('1z'));
  }
  const typedOther = typedLine('S2-11');
  if (typedOther > 0) other.push({ code: 'other', label: 'Other deductions entered', amount: typedOther });
  S2['11'] = other.reduce((s, o) => s + o.amount, 0);
  other.forEach(o => { S2[`11-${o.code}`] = o.amount; });

  // ---- Schedule 3: exemptions.
  S3['1'] = joint ? rules.exemptions.joint : rules.exemptions.filer;
  S3['2'] = deps.dependents * rules.exemptions.dependent;
  S3['3'] = deps.children * rules.exemptions.dependentChild + deps.firstYear * rules.exemptions.firstYearChildExtra;
  const tpAge = inAgeByYearEnd(ctx.input.taxpayer?.dateOfBirth, year);
  const spAge = joint ? inAgeByYearEnd(ctx.input.spouse?.dateOfBirth, year) : null;
  const tp65 = tpAge !== null && tpAge >= 65;
  const sp65 = spAge !== null && spAge >= 65;
  let boxes = (tp65 ? 1 : 0) + (ctx.input.taxpayer?.blind ? 1 : 0) + (joint ? (sp65 ? 1 : 0) + (ctx.input.spouse?.blind ? 1 : 0) : 0);
  if (tpAge === null && (!joint || spAge === null) && boxes === 0 && pos(ctx.input.dependents?.age65OrBlindCount) > 0) {
    boxes = Math.min(joint ? 4 : 2, pos(ctx.input.dependents?.age65OrBlindCount));
    notes.push('Schedule 3 line 4 uses the federal age 65 / blind box count; enter dates of birth for the line 5 exemption.');
  }
  S3['4'] = boxes * rules.exemptions.age65OrBlind;
  const lowLimit = mfs ? rules.exemptions.age65LowLimitMfs : rules.exemptions.age65LowLimit;
  S3['5'] = fedAgi < lowLimit ? ((tp65 ? 1 : 0) + (joint && sp65 ? 1 : 0)) * rules.exemptions.age65Low : 0;
  S3['6'] = deps.adopted * rules.exemptions.adoptedChild;
  S3['7'] = S3['1'] + S3['2'] + S3['3'] + S3['4'] + S3['5'] + S3['6'];
  // Part-year (IT-40PNR Schedule D lines 7-9): the total times Box 21D.
  if (SA) {
    lines['D-7'] = S3['7'];
    lines['D-8-x1000'] = SA.A['21D-x1000'];
    lines['D-9'] = dollars(S3['7'] * ratio);
  }
  deps.notes.forEach(n => notes.push(n));

  // Lake County residential income tax credit replaces the homeowner's deduction (booklet p. 31, Final Step).
  const lake = !!home.lakeCounty;
  S2['12'] = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11'].reduce((s, k) => s + S2[k], 0);
  lines['4'] = S2['12'];
  lines['5'] = lines['3'] - lines['4'];
  lines['6'] = SA ? lines['D-9'] : S3['7'];
  lines['7'] = lines['5'] - lines['6'];
  let lakeCredit = 0;
  if (lake) {
    const modified = lines['7'] + S2['2'];
    lakeCredit = inLakeCountyCredit(modified, homeTax + pos(home.deductedOnBusiness), mfs, rules.lakeCounty);
    if (lakeCredit > 0 && S2['2'] > 0) {
      // Claiming the credit: remove the homeowner's deduction.
      lines['4'] -= S2['2'];
      S2['12'] -= S2['2'];
      S2['2'] = 0;
      lines['5'] = lines['3'] - lines['4'];
      lines['7'] = lines['5'] - lines['6'];
      notes.push('Lake County residential income tax credit claimed, so the homeowner\'s property tax deduction is removed (booklet, Final Step).');
    }
  }

  // ---- Line 8: state adjusted gross income tax.
  lines['8'] = Math.max(0, dollars(lines['7'] * rules.rate));
  // ---- Line 9: county tax (Schedule CT-40) is the local return IN.county (src/local-rules/in-county.ts).
  lines['9'] = 0;

  // ---- Schedule 4: other taxes.
  const ot = panelRows(ctx, 'in-other-taxes')[0] || {};
  const purchases = pos(ot.useTaxPurchases);
  const useTax = purchases * rules.useTaxRate;
  S4['1'] = dollars(Math.max(0, useTax - Math.min(useTax, pos(ot.otherStateSalesTax))));
  S4['2'] = dollars(pos(ot.householdEmploymentTax));
  S4['3'] = dollars(pos(ot.recapture));
  S4['4'] = S4['1'] + S4['2'] + S4['3'];
  lines['10'] = S4['4'];
  lines['11'] = lines['8'] + lines['9'] + lines['10'];

  // ---- Schedule 5: credits (refundable).
  const wh = stateWithholding(ctx);
  S5['1'] = dollars(wh.amount);
  S5['2'] = 0; // county withholding: on the IN.county local return
  const oc = panelRows(ctx, 'in-other-credits')[0] || {};
  S5['3'] = dollars(pos(oc.ptetCredit));
  const pays = paymentsFromPanel(ctx, { estimated: 'S5-4', priorYearOverpayment: 'S5-4', extension: 'S5-4' });
  S5['4'] = dollars(pays.reduce((s, p) => s + p.amount, 0));
  // Line 5: unified tax credit for the elderly. Married and living together must file jointly; MFS only if apart.
  // Part-year: an Indiana resident for at least six months (read as half the year's days).
  const sixMonths = !py || py.residentDays * 2 >= py.yearDays;
  const elderlyOk = (tp65 || sp65) && (!mfs || mfsApart) && !ded.notEligibleElderly && sixMonths;
  S5['5'] = elderlyOk ? inElderlyCredit(fedAgi, joint && tp65 && sp65, rules.elderly) : 0;
  if ((tp65 || sp65) && !sixMonths) notes.push('Unified tax credit for the elderly: you must have been an Indiana resident for at least six months of the year (IT-40PNR Schedule F line 5).');
  // Line 6: Indiana EIC, 10% of the federal EIC when line 1 is under the limit (Schedule IN-EIC A-1 to A-3).
  const fedEic = pos(fed.creditsCalc.eitc);
  S5['6'] = fedEic > 0 && fedAgi < rules.eic.incomeLimit ? dollars(fedEic * rules.eic.rate) : 0;
  // Part-year (IT-40PNR Schedule F line 6): Box A is 10% of the federal credit, line 6 Box A times Box 21D.
  if (SA) { lines['F-6A'] = S5['6']; S5['6'] = dollars(S5['6'] * ratio); }
  S5['7'] = lakeCredit;
  S5['8'] = dollars(pos(oc.businessRefundable)); // lines 8-10: EDGE, EDGE-R, headquarters relocation (refundable part)
  // Line 11: adoption credit, per child the lesser of 20% of the federal credit or $2,500 less earlier Indiana credits.
  S5['11'] = panelRows(ctx, 'in-adoption').reduce((s, r) => s + Math.min(dollars(pos(r.federalCredit) * rules.adoption.rate), Math.max(0, rules.adoption.maxPerChild - pos(r.priorIndianaCredit))), 0);
  S5['13'] = S5['1'] + S5['2'] + S5['3'] + S5['4'] + S5['5'] + S5['6'] + S5['7'] + S5['8'] + S5['11'];
  lines['12'] = S5['13'];

  // ---- Schedule 6: offset credits (nonrefundable). Lines 4-7 together cannot exceed line 8 (Combined Limitation).
  let room = lines['8'];
  const cap = (v: number) => { const x = Math.min(room, Math.max(0, v)); room -= x; return x; };
  const ed = panelRows(ctx, 'in-529-credit');
  const legacy529 = panelItems(ctx, 'in-529-credit').reduce((s, p) => s + (p.rows && p.rows.length ? 0 : pos(p.amount)), 0);
  const contrib529 = ed.reduce((s, r) => s + pos(r.indiana529), 0) + legacy529;
  const contribAble = ed.reduce((s, r) => s + pos(r.able), 0);
  const contribCollege = ed.reduce((s, r) => s + pos(r.college), 0);
  S6['4'] = cap(Math.min(dollars(contribCollege * rules.college.rate), joint ? rules.college.maxJoint : rules.college.max));
  // Line 5 (Schedule G line 5 on the IT-40PNR): the Group A Worksheet for each state (residents and part-year residents),
  // or the reverse credit for a nonresident who lives in Arizona, Oregon or the District of Columbia.
  const osc = inOtherStateCredit(ctx, rules, { tax: lines['8'], income: Math.max(0, lines['1']) });
  Object.assign(lines, osc.lines);
  S6['5'] = cap(dollars(osc.total));
  S6['6-837'] = cap(Math.min(dollars(contrib529 * rules.in529.rate), mfs ? rules.in529.maxMfs : rules.in529.max));
  S6['6-872'] = cap(Math.min(dollars(contribAble * rules.able.rate), rules.able.max));
  S6['6-other'] = cap(dollars(pos(oc.otherOffset) + pos(panelSum(ctx, 'state-credit-general'))));
  S6['6'] = S6['6-837'] + S6['6-872'] + S6['6-other'];
  S6['7'] = cap(dollars(pos(oc.inOcc)));
  S6['8'] = S6['4'] + S6['5'] + S6['6'] + S6['7'];
  lines['13'] = S6['8'];
  lines['14'] = lines['12'] + lines['13'];
  lines['15'] = lines['11'];
  lines['16'] = Math.max(0, lines['14'] - lines['15']);
  // Lines 17-21: donations (pro rata when more than the overpayment), then the part applied to 2027 estimated tax.
  const dn = panelRows(ctx, 'in-payments')[0] || {};
  const donations = dollars(pos(dn.wildlife) + pos(dn.militaryFamily) + pos(dn.k12));
  lines['17'] = Math.min(donations, lines['16']);
  lines['18'] = lines['16'] - lines['17'];
  lines['19d'] = Math.min(dollars(pos(dn.applyToNextYear)), lines['18']);
  lines['21'] = lines['18'] - lines['19d'];
  lines['23'] = Math.max(0, lines['15'] - lines['14']);
  lines['26'] = lines['23'];
  if (lines['17'] + lines['19d'] > 0) notes.push(`Of your $${lines['16']} overpayment, $${lines['17']} is donated (Schedule IN-DONATE) and $${lines['19d']} applied to next year's estimated tax; $${lines['21']} is refunded.`);

  // ---- Filing requirement (booklet p. 5): gross income more than $1,000 per person and per dependent.
  const threshold = (joint ? 2 : 1) * 1000 + deps.dependents * 1000;
  if (pos(fed.grossIncomeCalc.result) < threshold && S5['13'] === 0) notes.push(`Gross income is less than your exemptions for the filing requirement ($${threshold}): an IT-40 is not required, but you may file to get a refund or a refundable credit.`);
  if (mfs && !ded.mfsLivedApart && pos(fed.schedule1Lines?.['7']) > 0) notes.push('Married filing separately: the unemployment worksheet uses $0 on line 3 unless you lived apart from your spouse all year (mark it on the Indiana deductions panel).');
  if (fedEic > 0 && S5['6'] === 0) notes.push(`Indiana's earned income credit requires IT-40 line 1 under $${rules.eic.incomeLimit}.`);
  if (retire.some(r => !distOf(r.sourceId))) notes.push('An Indiana retirement row names a 1099-R that is not in the income list: it was ignored.');
  rules.provisional.forEach(n => notes.push(n));
  const nonres = ctx.residency === 'nonresident';
  if (SA && py && nonres) {
    notes.unshift(`Full-year nonresident: Form IT-40PNR taxes only Indiana-source income in Schedule A Column B (wages for work in Indiana, business, rent and gains from property in Indiana, Indiana lottery and riverboat winnings; not interest, dividends, unemployment or gains on stocks and bonds) and prorates exemptions and the earned income credit by the Box 21D ratio (${ratio.toFixed(3)}).${ctx.nonresident?.reciprocalWages ? ' Your wages are left out of Column B under the reciprocal agreement with your home state (booklet p. 9): it covers wages, salaries, tips and commissions only. Indiana county tax on those wages is still due (Form IT-40RNR or Schedule CT-40PNR Section 2), figured on the county tax return.' : ''}`);
    notes.push('IT-40PNR Schedule A Section 2: each adjustment\'s Column B is the part the residency split gives Indiana; the booklet figures some by their own ratios (IRA by Indiana compensation, self-employment tax and health insurance by Indiana self-employment income). The 30-day nonresident employee wage deduction (code 644) and the nonresident military spouse deduction (code 625) are not offered.');
  } else if (SA && py) {
    notes.unshift(`Part-year resident (Indiana ${py.label}): Form IT-40PNR taxes the income in Schedule A Column B (received while an Indiana resident, or from Indiana sources) and prorates exemptions and the earned income credit by the Box 21D ratio (${ratio.toFixed(3)}).`);
    notes.push('IT-40PNR Schedule A Section 2: each adjustment\'s Column B is the part the residency split gives Indiana; the booklet figures some by their own ratios (IRA by Indiana compensation, self-employment tax and health insurance by Indiana self-employment income). Schedule C deductions other than those tied to an income line are counted by days of residence.');
    if (num(py.lines['9']?.sourced) > 0) notes.push('Indiana-source income of your nonresident period is in Column B; wages earned while a resident of a reciprocal state (Kentucky, Michigan, Ohio, Pennsylvania, Wisconsin) do not belong there, and the app does not take them out of a part-year return: assign them to the other state.');
  }
  osc.notes.forEach(n => notes.push(n));
  if (SA) Object.entries(SA.A).forEach(([k, v]) => { lines[`SA-${k}`] = v; });

  const otherCredits: StateCredit[] = [
    { id: 'college', line: 'S6-4', label: 'College credit (Schedule CC-40)', amount: S6['4'], refundable: false },
    { id: 'other_states', line: 'S6-5', label: 'Credit for taxes paid to other states (Group A Worksheet)', amount: S6['5'], refundable: false },
    { id: 'in529', line: 'S6-6', label: 'Indiana529 education savings plan credit (code 837)', amount: S6['6-837'], refundable: false },
    { id: 'able', line: 'S6-6', label: 'ABLE 529A account credit (code 872)', amount: S6['6-872'], refundable: false },
    { id: 'other_offset', line: 'S6-6', label: 'Other offset credits', amount: S6['6-other'], refundable: false },
    { id: 'in_occ', line: 'S6-7', label: 'Credits from Schedule IN-OCC', amount: S6['7'], refundable: false },
    { id: 'ptet', line: 'S5-3', label: 'Pass through entity tax credit', amount: S5['3'], refundable: true },
    { id: 'elderly', line: 'S5-5', label: 'Unified tax credit for the elderly', amount: S5['5'], refundable: true },
    { id: 'eic', line: 'S5-6', label: 'Indiana earned income credit (10% of federal)', amount: S5['6'], refundable: true },
    { id: 'lake_county', line: 'S5-7', label: 'Lake County residential income tax credit', amount: S5['7'], refundable: true },
    { id: 'business_refundable', line: 'S5-8', label: 'EDGE, EDGE-R and headquarters relocation credits (refundable part)', amount: S5['8'], refundable: true },
    { id: 'adoption', line: 'S5-11', label: 'Adoption credit', amount: S5['11'], refundable: true },
  ].filter(c => c.amount > 0);
  const payments: StatePayment[] = [];
  if (S5['1'] > 0) payments.push({ id: 'withholding', line: 'S5-1', label: 'Indiana state tax withheld', amount: S5['1'], sourceIds: wh.sourceIds });
  pays.forEach(p => payments.push({ ...p, amount: dollars(p.amount), line: 'S5-4' }));
  const otherTaxes: StateLine[] = lines['10'] ? [{ line: '10', label: 'Other taxes (Schedule 4: use tax, household employment, recapture)', amount: lines['10'] }] : [];

  const step = (line: string, label: string): StateLine => ({ line, label, amount: lines[line] });
  const steps: StateLine[] = [
    step('1', 'Federal adjusted gross income'), step('2', 'Indiana add-backs (Schedule 1)'), step('3', 'Lines 1 + 2'),
    step('4', 'Indiana deductions (Schedule 2)'), step('5', 'Line 3 - line 4'), step('6', 'Indiana exemptions (Schedule 3)'),
    step('7', 'Indiana adjusted gross income'), step('8', `State adjusted gross income tax (${(rules.rate * 100).toFixed(2)}%)`),
    step('10', 'Other taxes (Schedule 4)'), step('11', 'Indiana taxes'), step('12', 'Credits and payments (Schedule 5)'),
    step('13', 'Offset credits (Schedule 6)'), step('16', 'Overpayment'), step('21', 'Refund'), step('23', 'Amount due'),
  ];

  const prefixed = (p: string, m: Record<string, number>) => Object.fromEntries(Object.entries(m).map(([k, v]) => [`${p}-${k}`, v]));
  return {
    filingStatus: status.code,
    filingStatusLabel: status.label,
    startingPoint: SA ? { label: 'IT-40PNR line 1: Indiana income (Schedule A line 36B)', amount: lines['1'] } : { label: 'IT-40 line 1: federal adjusted gross income', amount: lines['1'] },
    stateIncome: lines['5'],
    deductions: lines['4'],
    exemptions: lines['6'],
    taxableIncome: lines['7'],
    taxBeforeCredits: lines['8'],
    credits: otherCredits,
    otherTaxes,
    payments,
    lines: Object.assign(lines, prefixed('S1', S1), prefixed('S2', S2), prefixed('S3', S3), prefixed('S4', S4), prefixed('S5', S5),
      prefixed('S6', S6), prefixed('UC', unemp.lines)),
    steps,
    notes,
    creditedStates: osc.credited,
    // What another state's credit reads from this return: Indiana income (line 1; Schedule A line 36B on the IT-40PNR)
    // and the state tax after the offset credits other than the credit for taxes paid to other states.
    creditBase: { income: Math.max(0, lines['1']), tax: Math.max(0, lines['8'] - S6['4'] - S6['6'] - S6['7']) },
  };
}

/** WP-M1: Form IT-40PNR for a part-year resident (method 'prorated_deductions'). */
function computeInPartYear(ctx: StateContext, rules: InYearRules): StateComputation {
  return computeIn(ctx, rules, ctx.partYear!);
}

const PANELS: StatePanelDef[] = [
  {
    key: 'in-retirement', section: 'adjustments', title: 'IN retirement deductions (Schedule 2)',
    officialTitle: 'IT-40 Schedule 2 line 6 and codes 601, 632',
    shortExplanation: 'Mark each 1099-R Indiana treats specially: a federal civil service annuity (deduction up to $16,000 less Social Security and railroad benefits, age 62 or a surviving spouse), military retirement or survivor benefits (fully deducted), or Tier 2 railroad retirement (fully deducted).',
    ratingKey: 'income-1099-r', size: 'lg', repeatable: true, addLabel: '+ Add 1099-R',
    fields: [
      { key: 'sourceId', label: '1099-R (its number in the income list)', kind: 'number' },
      { key: 'kind', label: 'Indiana treatment', kind: 'select', options: [['civil_service', 'Code 601: federal civil service annuity'], ['military', 'Code 632: military retirement or survivor\'s benefits'], ['railroad', 'Line 6: railroad retirement (RRB)']] },
      { key: 'survivor', label: 'Civil service annuity received as a surviving spouse', kind: 'check' },
    ],
  },
  {
    key: 'in-deductions', section: 'adjustments', title: 'IN add-backs and deductions (Schedules 1 and 2)',
    officialTitle: 'IT-40 Schedule 1 line 3; Schedule 2 lines 4, 7, 8, 10, 11',
    shortExplanation: 'Facts the federal return does not hold: military pay, private school children, tax-exempt interest Indiana does not tax, fund dividends from U.S. obligations, long-term care partnership premiums.',
    ratingKey: 'adj-ira', size: 'lg',
    fields: [
      { key: 'activeMilitaryPay', label: 'Line 7: your active duty military pay in federal AGI', kind: 'money' },
      { key: 'spouseActiveMilitaryPay', label: 'Line 7: spouse\'s active duty military pay (joint return)', kind: 'money' },
      { key: 'guardReservePay', label: 'Code 621: National Guard and reserve component pay', kind: 'money' },
      { key: 'privateSchoolChildren', label: 'Line 8: dependent children with private school or homeschool expenses', kind: 'number' },
      { key: 'usObligationDividends', label: 'Line 4: part of fund dividends paid from U.S. government obligations', kind: 'money' },
      { key: 'exemptInterestNotAddedBack', label: 'Schedule 1 line 3: part of tax-exempt interest from Indiana bonds or bonds acquired before 2012', kind: 'money' },
      { key: 'ltcPremiums', label: 'Code 608: Indiana partnership long-term care premiums (not deducted federally)', kind: 'money' },
      { key: 'disabilityRetirement', label: 'Code 602: disability retirement deduction (Schedule IT-2440)', kind: 'money' },
      { key: 'mfsLivedApart', label: 'Married filing separately: we lived apart all year', kind: 'check' },
      { key: 'notEligibleElderly', label: 'Not eligible for the elderly credit (in prison 180 days or more, or under 6 months in Indiana)', kind: 'check' },
    ],
  },
  {
    key: 'in-schedule-lines', section: 'adjustments', title: 'Other IN add-backs and deductions',
    officialTitle: 'IT-40 Schedule 1 lines 1-6; Schedule 2 lines 9 and 11',
    shortExplanation: 'Business and rare items, one row per line, the amount as the line instructions figure it.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add line',
    fields: [
      { key: 'line', label: 'Line', kind: 'select', options: TYPED_LINES },
      { key: 'code', label: '3-digit code (lines 6 and 11)', kind: 'text' },
      { key: 'amount', label: 'Amount', kind: 'signed' },
      canceledDebtInTypedAmountField('this add-back (line 6, code 150)'),
    ],
  },
  {
    key: 'in-renters-deduction', section: 'itemized', title: 'IN renter\'s deduction',
    officialTitle: 'IT-40 Schedule 2 line 1 (max $3,000; $1,500 MFS)',
    shortExplanation: 'Rent paid on your Indiana principal residence, if the property was subject to Indiana property tax (not student, government or nonprofit housing). One row per place rented.',
    ratingKey: 'itemized-mortgage', size: 'sm', repeatable: true, addLabel: '+ Add rental',
    fields: [
      { key: 'rentPaid', label: 'Rent paid', kind: 'money' },
      { key: 'months', label: 'Months rented', kind: 'number' },
    ],
  },
  {
    key: 'in-homeowner', section: 'itemized', title: 'IN homeowner\'s property tax deduction / Lake County credit',
    officialTitle: 'IT-40 Schedule 2 line 2 (max $2,500; $1,250 MFS); Schedule 5 line 7',
    shortExplanation: 'Indiana property tax paid on your principal residence this year. Lake County homeowners with modified Indiana AGI under $18,600 can take a credit of up to $300 instead.',
    ratingKey: 'itemized-salt', size: 'sm',
    fields: [
      { key: 'propertyTaxPaid', label: 'Indiana property tax paid on your principal residence', kind: 'money' },
      { key: 'deductedOnBusiness', label: 'Part of it deducted on federal Schedule C, E or F', kind: 'money' },
      { key: 'lakeCounty', label: 'The residence is in Lake County: claim the Lake County credit instead', kind: 'check' },
    ],
  },
  {
    key: 'in-dependents', section: 'credits', title: 'IN dependent child facts (Schedule IN-DEP)',
    officialTitle: 'Schedule IN-DEP boxes E and F; Schedule IN-DEP-A',
    shortExplanation: 'Dependent children (your child, stepchild, or foster child, under 19 or a student under 24) get an extra $1,500, or $3,000 in the first year it is allowable. Mark a child you are legal guardian of, a child claimed for the first time (other than one born this year), and an adopted child ($3,000 more).',
    ratingKey: 'credits-children', size: 'lg', repeatable: true, addLabel: '+ Add dependent',
    fields: [
      { key: 'dependentId', label: 'Dependent (number in the Dependents list)', kind: 'number' },
      { key: 'legalGuardian', label: 'I am the child\'s court-appointed legal guardian', kind: 'check' },
      { key: 'firstYear', label: 'First year the additional child exemption is allowable for this child', kind: 'check' },
      { key: 'adopted', label: 'Adopted child (adoption final by December 31)', kind: 'check' },
    ],
  },
  {
    key: 'in-529-credit', section: 'credits', title: 'IN 529, ABLE and college credits',
    officialTitle: 'Schedules IN-529, IN-ABLE, CC-40',
    shortExplanation: 'Contributions this year to an Indiana529 plan (20% credit, up to $1,500), an Indiana ABLE account (20%, up to $500), and gifts to Indiana colleges (50%, up to $100 / $200 joint).',
    ratingKey: 'credits-aotc', size: 'sm',
    fields: [
      { key: 'indiana529', label: 'Contributions to Indiana529 accounts', kind: 'money' },
      { key: 'able', label: 'Contributions to InvestABLE Indiana accounts', kind: 'money' },
      { key: 'college', label: 'Contributions to eligible Indiana colleges and universities', kind: 'money' },
    ],
  },
  {
    key: 'in-adoption', section: 'credits', title: 'IN adoption credit',
    officialTitle: 'IT-40 Schedule 5 line 11',
    shortExplanation: 'For each child with a federal adoption credit: 20% of the federal credit allowed for the child, at most $2,500 per child over all years.',
    ratingKey: 'credits-children', size: 'sm', repeatable: true, addLabel: '+ Add child',
    fields: [
      { key: 'federalCredit', label: 'Federal adoption credit allowed for the child this year (Adoption Credit Worksheet line 42)', kind: 'money' },
      { key: 'priorIndianaCredit', label: 'Indiana adoption credits claimed for the child in earlier years', kind: 'money' },
    ],
  },
  {
    key: 'in-other-credits', section: 'credits', title: 'IN business and pass-through credits',
    officialTitle: 'IT-40 Schedule 5 lines 3, 8-10; Schedule 6 lines 6-7',
    shortExplanation: 'Credits from Schedule IN K-1 or IEDC agreements: pass through entity tax credited to you, the refundable EDGE / EDGE-R / headquarters relocation credits, and nonrefundable credits from Schedule IN-OCC.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'ptetCredit', label: 'Schedule 5 line 3: pass through entity tax credit (IN K-1)', kind: 'money' },
      { key: 'businessRefundable', label: 'Schedule 5 lines 8-10: EDGE, EDGE-R, headquarters relocation (refundable)', kind: 'money' },
      { key: 'inOcc', label: 'Schedule 6 line 7: credits from Schedule IN-OCC', kind: 'money' },
      { key: 'otherOffset', label: 'Schedule 6 line 6: other offset credits not listed above', kind: 'money' },
    ],
  },
  {
    key: 'in-other-taxes', section: 'credits', title: 'IN use tax and other taxes (Schedule 4)',
    officialTitle: 'IT-40 Schedule 4 lines 1-3',
    shortExplanation: 'Use tax (7%) on purchases from out-of-state or online sellers that charged no Indiana sales tax, household employee withholding, and credit recapture (Schedule IN-CR).',
    ratingKey: 'credits-other-dependents', size: 'sm',
    fields: [
      { key: 'useTaxPurchases', label: 'Line 1: purchases without Indiana sales tax', kind: 'money' },
      { key: 'otherStateSalesTax', label: 'Line 1: sales tax paid to another state on those purchases', kind: 'money' },
      { key: 'householdEmploymentTax', label: 'Line 2: household employment taxes (Schedule IN-H)', kind: 'money' },
      { key: 'recapture', label: 'Line 3: recapture of credits (Schedule IN-CR)', kind: 'money' },
    ],
  },
  {
    ...paymentsPanel('IN'),
    key: 'in-payments',
    title: 'IN estimated payments and refund choices',
    officialTitle: 'IT-40 Schedule 5 line 4; lines 17 and 19',
    fields: [
      ...(paymentsPanel('IN').fields || []),
      { key: 'applyToNextYear', label: 'Line 19: part of the overpayment to apply to next year\'s estimated tax', kind: 'money' },
      { key: 'wildlife', label: 'IN-DONATE: Indiana Nongame Wildlife Fund', kind: 'money' },
      { key: 'militaryFamily', label: 'IN-DONATE: Military Family Relief Fund', kind: 'money' },
      { key: 'k12', label: 'IN-DONATE: Public K through 12 Education Fund', kind: 'money' },
    ],
  },
];

export const IN: StateModule<InYearRules> = {
  code: 'IN',
  name: 'Indiana',
  forms: { resident: 'Form IT-40', nonresident: 'Form IT-40PNR' },
  years: IN_RULES,
  computeResident: computeIn,
  partYear: { method: 'prorated_deductions', form: 'Form IT-40PNR (part-year resident)', compute: computeInPartYear },
  // WP-M2: full-year nonresidents file the same IT-40PNR with Indiana-source income in Schedule A Column B.
  nonresident: { method: 'prorated_deductions', form: 'Form IT-40PNR (full-year nonresident)', compute: (ctx, rules) => computeIn(ctx, rules, ctx.nonresident!) },
  // Schedule 6 line 5 / Schedule G line 5; Group C states get the credit on the IT-40PNR (reverse credit).
  otherStateCredit: { form: 'Schedule 6 line 5 (Group A Worksheet)', nonresidentCreditFor: IN_REVERSE_CREDIT, compute: inOtherStateCredit },
  // The old table's nonresident approximation. Not used while `nonresident` is set.
  legacyNonresidentTax: (sourced, status, rules) => {
    const deduction = status === 'married_joint' ? 2000 : 1000;
    const taxable = Math.max(0, sourced - deduction);
    return { taxable, tax: taxable * rules.rate, deduction };
  },
  treatmentOfFederalLossAmounts: {
    // IT-40 booklet, Schedule 1 line 2; IT-40PNR line 20: the deduction is "a negative amount in Column A only".
    netOperatingLoss: {
      kind: 'left_out',
      addBackLine: { formLineName: 'Schedule 1 line 2', amountTypedByFiler: contextOfReturn => amountTypedOnFormLine(contextOfReturn, 'in-schedule-lines', 'S1-2') },
      sentenceOnReturn: () => 'Indiana adds it back and allows its own loss (Schedule IT-40NOL; Schedule 2 line 9, or Schedule C line 11 of Form IT-40PNR).',
      ownLossOfState: { isEnteredByFiler: contextOfReturn => amountTypedOnFormLine(contextOfReturn, 'in-schedule-lines', 'S2-9') > 0, sentenceAskingForLoss: 'This app does not figure that loss: enter it under the Indiana inputs.' },
    },
  },
  // IT-40 and IT-40PNR booklets 2024 and 2025, Group B, and IB #28: wages, salaries, tips and commissions only (Indiana
  // riverboat and lottery winnings and every other kind of income stay taxed); county tax is still due on the wages.
  reciprocalWith: ['KY', 'MI', 'OH', 'PA', 'WI'],
  panels: PANELS,
};
