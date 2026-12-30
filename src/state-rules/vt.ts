/**
 * Vermont (WP-S4): resident Form IN-111 for tax years 2024, 2025 and 2026, line by line, with Schedule IN-112 (Part I
 * modifications, Part II refundable credits), Schedule IN-153 (capital gains exclusion) and Schedule IN-119.
 *
 * Sources, read 2026-11-30 on tax.vermont.gov (sites/tax/files/documents/):
 * - IN-111 instructions 2024 and 2025 (IN-111-Instr-<year>.pdf): requirement to file (p. 3), filing status (p. 6), lines
 *   1-32 (pp. 6-10), the standard deduction chart and $1,250 ($1,200) per federal standard deduction box (p. 7), the
 *   $5,300 ($5,100) personal exemption, the minimum tax of 3% of AGI over $150,000 (line 8), the charitable contribution
 *   credit (lines 11-13), the child care contribution worksheet (line 21), the use tax worksheet (line 22), and the Tax
 *   Tables (pp. 14-18: $100 rows under $75,000; every printed row of both years is the rate schedule at the row midpoint
 *   with the printed bases, rounded, except the 0-100 row which is 0).
 * - Forms IN-111 2024 and 2025; Tax Rate Schedules (RateSched-2024.pdf, TaxRateSched-2025.pdf).
 * - Schedule IN-112 2024 and 2025 and instructions: Part I lines and worksheets (retirement income exemption, medical
 *   deduction, military retirement exemption from 2025), Part II (72% of the federal child care credit, $1,000 child tax
 *   credit with its table over $125,000, the earned income credit, the 2025 veteran credit).
 * - Schedule IN-153 2025 and instructions; Schedule IN-119 2025 and IN-119 instructions 2024 and 2025 (24% of certain
 *   federal taxes and credits; Vermont Higher Education Investment Plan credit, 10% of the first $2,500 per beneficiary,
 *   $5,000 on a joint return).
 * - 2026: Form IN-114 instructions 2026 (IN-114-Instr-2026.pdf): the 2026 preliminary tax rate schedules. The 2026
 *   standard deduction, personal exemption, tax table and every other 2026 figure are not published; the 2025 ones are
 *   used (see provisional).
 *
 * Vermont starts from federal AGI (line 1), adds and subtracts the IN-112 modifications (line 2), subtracts its own
 * standard deduction and personal exemptions (lines 4-6), taxes the rest from the tax table (under $75,000) or the rate
 * schedule, with a minimum tax of 3% of AGI less U.S. obligation interest when AGI is over $150,000 (line 8), then
 * applies IN-119 adjustments, the charitable credit, nonrefundable credits, the child care contribution and use tax, and
 * the refundable credits of IN-112 Part II as payments (line 26c).
 *
 * Part-year residents (WP-M1): Schedule IN-113 percentage on line 15 and the IN-112 Part II part-year lines,
 * `computeVtPartYear`.
 *
 * WP-M2, read 2026-12-03 on tax.vermont.gov (sites/tax/files/documents/): Schedule IN-117 2024 and 2025 and its
 * instructions (IN-117-<year>.pdf, IN-117-Instr-<year>.pdf; the 2026 schedule is not published), Schedule IN-113 2025 and
 * the IN-113 instructions 2024 and 2025 (nonresidents complete Parts I and II; a part-year resident may take both the
 * IN-113 percentage and IN-117 for tax on income earned while a Vermont resident, IN-117 line 2 at most IN-113 line 27),
 * IN-111 instructions 2025 (lines 15-17; the refundable credits of line 26c are for full-year and part-year residents).
 * Nonresidents file Form IN-111 with Schedule IN-113 (`computeVtPartYear`, column B the Vermont-source income); line 17
 * is Schedule IN-117 for each state (`vtOtherStateCredit`). Vermont has no reciprocal agreement.
 *
 * Left to other packages: the homestead declaration, property tax credit and renter credit (separate claims, not on
 * IN-111), IN-152 underpayment interest (line 31) and the return itself (WP-O3).
 */
import type { FilingStatus, TaxYear } from '../types.js';
import type { OtherStateCreditHome, OtherStateCreditResult, StateComputation, StateContext, StateCredit, StateLine, StateModule, StatePanelDef, StatePayment, StateYearRulesBase } from './types.js';
import { creditableReturns, dollars, num, otherStateBase, panelRows, paymentsFromPanel, paymentsPanel, pos, sourcedWhileResident, stateWithholding, lumpSumFigure, federalAdjustedGrossIncomeOnForm } from './common.js';

const VTD = 'https://tax.vermont.gov/sites/tax/files/documents';

type VtStatus = 'single' | 'joint' | 'separate' | 'hoh' | 'qw';
type VtSchedule = 'single' | 'joint' | 'separate' | 'hoh';

/** One row of a printed rate schedule: over `over`, `base` plus `rate` of the excess. */
export interface VtSegment { over: number; base: number; rate: number }

/** IN-112 Part I line numbers (2025 added line 13, military retirement). */
interface VtIn112Lines { military: string | null; railroad: string; bond: string; slA: string; slB: string; slC: string; total: string; net: string; creditTotal: string }

export interface VtYearRules extends StateYearRulesBase {
  schedules: Record<VtSchedule, VtSegment[]>;
  /** The tax table is used below this taxable income, in rows this wide; the first row is 0. */
  table: { below: number; row: number } | null;
  standardDeduction: Record<VtSchedule, number>;
  /** Added for each federal standard deduction box (65 or older, blind). */
  perBox: number;
  exemption: number;
  minimumTax: { agiOver: number; rate: number };
  charity: { rate: number; contributionCap: number };
  /** Retirement income exemption worksheet: AGI under `full` for a full exemption, phased out to `limit`. */
  retirement: { full: Record<'joint' | 'other', number>; limit: Record<'joint' | 'other', number>; otherCap: number };
  /** Military retirement exemption (2025 on): full to `full`, none from `limit`. */
  military: { full: number; limit: number } | null;
  studentLoanAgiLimit: { joint: number; other: number };
  childCareRate: number;
  ctc: { perChild: number; maxAge: number; phaseStart: number; perThousand: number };
  /** Vermont EITC: share of the federal credit with qualifying children, and without (2025: 100%). */
  eitc: { withChildren: number; noChildren: number };
  veteran: { amount: number; agiFloor: number; perHundred: number } | null;
  in119Rate: number;
  vheip: { rate: number; cap: number; capJoint: number };
  /** Child care contribution on self-employment income, and the part of the year it applies to (2024: 0.5). */
  childCareContribution: { rate: number; share: number };
  lines: VtIn112Lines;
  provisional: string[];
}

const LINES_2024: VtIn112Lines = { military: null, railroad: '13', bond: '14', slA: '15a', slB: '15b', slC: '15c', total: '17', net: '18', creditTotal: '8' };
const LINES_2025: VtIn112Lines = { military: '13', railroad: '14', bond: '15', slA: '16a', slB: '16b', slC: '16c', total: '18', net: '19', creditTotal: '13' };

const seg = (rows: [number, number, number][]): VtSegment[] => rows.map(([over, base, rate]) => ({ over, base, rate }));

const BASE = {
  table: { below: 75000, row: 100 }, // "TAXABLE INCOME UNDER $75,000 USE THE TAX TABLES"
  minimumTax: { agiOver: 150000, rate: 0.03 }, // line 8: AGI over $150,000, 3% of AGI less U.S. obligation interest
  charity: { rate: 0.05, contributionCap: 20000 }, // lines 11-13: 5% of the first $20,000 (at most $1,000)
  studentLoanAgiLimit: { joint: 200000, other: 120000 }, // IN-112 line 16c (2024: 15c)
  childCareRate: 0.72, // IN-112 Part II line 2: "MULTIPLY Line 1 by 72%"
  // IN-112 line 4 and its table: $1,000 per child born in the year or the 6 years before; over $125,000 the credit per
  // child is $20 less for each $1,000 (or part) of AGI (125,001-126,000: $980; 174,001 and over: 0).
  ctc: { perChild: 1000, maxAge: 6, phaseStart: 125000, perThousand: 20 },
  in119Rate: 0.24, // IN-119 lines 5 and 12: 24%
  vheip: { rate: 0.10, cap: 2500, capJoint: 5000 }, // IN-119 instructions, line 1: 10% of the first $2,500 ($5,000 joint) per beneficiary
};

// 2025 Tax Rate Schedules (TaxRateSched-2025.pdf), rows as printed.
const SCHED_2025: Record<VtSchedule, VtSegment[]> = {
  single: seg([[0, 0, 0.0335], [49400, 1655, 0.066], [75000, 3345, 0.066], [119700, 6295, 0.076], [249700, 16175, 0.0875]]),
  joint: seg([[0, 0, 0.0335], [75000, 2513, 0.0335], [82500, 2764, 0.066], [199450, 10482, 0.076], [304000, 18428, 0.0875]]),
  separate: seg([[0, 0, 0.0335], [41250, 1382, 0.066], [75000, 3609, 0.066], [99725, 5241, 0.076], [152000, 9214, 0.0875]]),
  hoh: seg([[0, 0, 0.0335], [66200, 2218, 0.066], [75000, 2799, 0.066], [171000, 9135, 0.076], [276850, 17179, 0.0875]]),
};
const STD_2025 = { single: 7650, joint: 15300, separate: 7650, hoh: 11450 }; // IN-111 2025 filing status section
const RETIRE_2025 = { full: { joint: 70000, other: 55000 }, limit: { joint: 80000, other: 65000 }, otherCap: 10000 };

export const VT_RULES: Partial<Record<TaxYear, VtYearRules>> = {
  2024: {
    ...BASE,
    sources: [`${VTD}/IN-111-Instr-2024.pdf`, `${VTD}/IN-111-2024.pdf`, `${VTD}/RateSched-2024.pdf`, `${VTD}/IN-112-Instr-2024.pdf`, `${VTD}/IN-119-Instr-2024.pdf`],
    // 2024 Tax Rate Schedules (RateSched-2024.pdf).
    schedules: {
      single: seg([[0, 0, 0.0335], [47900, 1605, 0.066], [75000, 3393, 0.066], [116000, 6099, 0.076], [242000, 15675, 0.0875]]),
      joint: seg([[0, 0, 0.0335], [75000, 2513, 0.0335], [79950, 2678, 0.066], [193300, 10159, 0.076], [294600, 17858, 0.0875]]),
      separate: seg([[0, 0, 0.0335], [39975, 1339, 0.066], [75000, 3651, 0.066], [96650, 5080, 0.076], [147300, 8929, 0.0875]]),
      hoh: seg([[0, 0, 0.0335], [64200, 2151, 0.066], [75000, 2864, 0.066], [165700, 8850, 0.076], [268300, 16647, 0.0875]]),
    },
    standardDeduction: { single: 7400, joint: 14850, separate: 7400, hoh: 11100 }, // 2024 IN-111 line 4 chart
    perBox: 1200,
    exemption: 5100, // 2024 IN-111 line 5e
    // 2024 IN-112 retirement income exemption worksheet: full under $50,000 ($65,000 joint), none from $60,000 ($75,000).
    retirement: { full: { joint: 65000, other: 50000 }, limit: { joint: 75000, other: 60000 }, otherCap: 10000 },
    military: null,
    eitc: { withChildren: 0.38, noChildren: 0.38 }, // 2024 IN-112 line 7: "MULTIPLY Line 6 by 38%"
    veteran: null,
    childCareContribution: { rate: 0.0011, share: 0.5 }, // 2024 worksheet: income before July 1, 2024 (half) excluded
    lines: LINES_2024,
    provisional: [],
  },
  2025: {
    ...BASE,
    sources: [`${VTD}/IN-111-Instr-2025.pdf`, `${VTD}/IN-111-2025.pdf`, `${VTD}/TaxRateSched-2025.pdf`, `${VTD}/IN-112-Instr-2025.pdf`, `${VTD}/IN-153-Instr-2025.pdf`, `${VTD}/IN-119-Instr-2025.pdf`],
    schedules: SCHED_2025,
    standardDeduction: STD_2025,
    perBox: 1250,
    exemption: 5300,
    retirement: RETIRE_2025,
    military: { full: 125000, limit: 175000 }, // 2025 IN-112 line 13 (Act 71)
    eitc: { withChildren: 0.38, noChildren: 1.0 }, // 2025 IN-112 line 7: 38%, or the whole federal credit with no qualifying child
    veteran: { amount: 250, agiFloor: 25000, perHundred: 5 }, // 2025 IN-112 lines 8-12
    childCareContribution: { rate: 0.0011, share: 1 },
    lines: LINES_2025,
    provisional: [],
  },
  2026: {
    ...BASE,
    sources: [`${VTD}/IN-114-Instr-2026.pdf`, `${VTD}/IN-111-Instr-2025.pdf`],
    // 2026 Preliminary Vermont Tax Rates (IN-114 instructions, page 2). No $75,000 row is printed.
    schedules: {
      single: seg([[0, 0, 0.0335], [50750, 1700, 0.066], [122850, 6459, 0.076], [256300, 16601, 0.0875]]),
      joint: seg([[0, 0, 0.0335], [84700, 2837, 0.066], [204750, 10761, 0.076], [312050, 18916, 0.0875]]),
      separate: seg([[0, 0, 0.0335], [42350, 1419, 0.066], [102375, 5380, 0.076], [156025, 9458, 0.0875]]),
      hoh: seg([[0, 0, 0.0335], [68000, 2278, 0.066], [175500, 9373, 0.076], [284150, 17630, 0.0875]]),
    },
    standardDeduction: STD_2025,
    perBox: 1250,
    exemption: 5300,
    retirement: RETIRE_2025,
    military: { full: 125000, limit: 175000 },
    eitc: { withChildren: 0.38, noChildren: 1.0 },
    veteran: { amount: 250, agiFloor: 25000, perHundred: 5 },
    childCareContribution: { rate: 0.0011, share: 1 },
    lines: LINES_2025,
    provisional: [
      'The 2026 Vermont forms are not published yet: the rate schedules are the 2026 preliminary ones from the IN-114 instructions; the tax table below $75,000 is figured the way the 2024 and 2025 tables are (the schedule at each $100 row midpoint), and the standard deduction, personal exemption, retirement and credit figures are the 2025 ones.',
    ],
  },
};

/** The IN-111 status: the federal one (a civil union files as married). */
export function vtFilingStatus(status: FilingStatus): VtStatus {
  if (status === 'married_joint') return 'joint';
  if (status === 'married_separate') return 'separate';
  if (status === 'head_of_household') return 'hoh';
  if (status === 'qualifying_surviving_spouse') return 'qw';
  return 'single';
}
const scheduleOf = (s: VtStatus): VtSchedule => (s === 'qw' ? 'joint' : s);

/** The Tax Rate Schedule (unrounded) with the printed bases. */
export function vtScheduleTax(taxable: number, schedule: VtSchedule, rules: VtYearRules): number {
  if (taxable <= 0) return 0;
  const rows = rules.schedules[schedule];
  let row = rows[0];
  rows.forEach(r => { if (taxable > r.over) row = r; });
  return row.base + (taxable - row.over) * row.rate;
}

/** Line 8 before the minimum tax: the tax table under $75,000 ($100 rows, tax at the midpoint; 0-100 is 0), else the schedule. */
export function vtTax(taxable: number, schedule: VtSchedule, rules: VtYearRules): number {
  const x = Math.max(0, Math.round(taxable));
  const t = rules.table;
  if (!t || x >= t.below) return dollars(vtScheduleTax(x, schedule, rules));
  if (x < t.row) return 0;
  const lo = Math.floor(x / t.row) * t.row;
  return dollars(vtScheduleTax(lo + t.row / 2, schedule, rules));
}

/** IN-112 line 4: the child tax credit per child (the table over $125,000). */
export function vtChildTaxCreditPerChild(agi: number, rules: VtYearRules): number {
  const c = rules.ctc;
  if (agi <= c.phaseStart) return c.perChild;
  return Math.max(0, c.perChild - c.perThousand * Math.ceil((agi - c.phaseStart) / 1000));
}

/** Round to two decimals the way the IN-112 worksheets say (".481 would round to .48"). */
const ratio2 = (x: number) => Math.round(x * 100 + 1e-9) / 100;

function is65(dob: string | undefined, year: number): boolean { return !!dob && dob <= `${year - 64}-01-01`; }

const STATUS_LABEL: Record<VtStatus, string> = {
  single: 'Single', joint: 'Married/CU filing jointly', separate: 'Married/CU filing separately', hoh: 'Head of household', qw: 'Qualifying widow(er)',
};

function computeVt(ctx: StateContext, rules: VtYearRules): StateComputation {
  const fed = ctx.federal;
  const input = ctx.input;
  const year = ctx.year;
  const L = rules.lines;
  const status = vtFilingStatus(input.filingStatus);
  const sched = scheduleOf(status);
  const joint = status === 'joint';
  const notes: string[] = [];
  const lines: Record<string, number> = {};
  const P: Record<string, number> = {}; // IN-112
  const sources = input.otherIncome?.sources || [];
  const facts = panelRows(ctx, 'vt-income-facts')[0] || {};
  const retire = panelRows(ctx, 'vt-retirement');
  const cr = panelRows(ctx, 'vt-credits')[0] || {};

  // ---- Line 1: federal AGI (may be negative).
  const agi = federalAdjustedGrossIncomeOnForm(fed);
  lines['1'] = dollars(agi);

  // ---- Schedule IN-112 Part I. Additions.
  let muni = 0;
  let usInt = 0;
  sources.forEach(s => {
    if (s.type === '1099-INT') {
      muni += Math.max(0, pos(s.taxExemptInterest) - pos(s.taxExemptBondPremium));
      usInt += Math.max(0, pos(s.treasuryInterest) - pos(s.treasuryBondPremium));
    }
    if (s.type === '1099-DIV') muni += pos(s.exemptInterestDividends);
  });
  P['1'] = dollars(muni);
  P['2'] = Math.min(P['1'], dollars(pos(facts.vermontBondInterest)));
  P['3'] = P['1'] - P['2'];
  P['4'] = dollars(pos(facts.bonusDepreciationAddBack));
  P['6'] = P['3'] + P['4'];
  // Subtractions.
  P['7'] = dollars(usInt + pos(facts.usObligationOther));
  // Line 8: Schedule IN-153.
  const sd = fed.scheduleD?.lines || {};
  const fedTaxable = num(fed.taxableIncomeCalc.result);
  const G: Record<string, number> = {};
  G['1'] = dollars(Math.min(num(sd['15']), num(sd['16'])));
  G['3'] = dollars(pos(sd['18']) + pos(sd['19']));
  G['4'] = G['1'] - G['3'];
  G['7'] = dollars(pos(facts.form4952Line7));
  G['8'] = Math.max(0, G['4'] - G['7']);
  G['9'] = Math.min(G['8'], 5000);
  G['15'] = Math.max(0, Math.min(Math.max(0, G['4']), dollars(pos(facts.eligibleGainOver3Years))));
  G['17'] = Math.max(0, G['15'] - G['7']);
  G['18'] = Math.min(dollars(G['17'] * 0.40), 350000);
  G['19'] = Math.max(G['9'], G['18']);
  G['20'] = dollars(Math.max(0, fedTaxable) * 0.40);
  // "If your federal return shows a capital loss, you are not eligible": no exclusion when line 1 is zero or less.
  G['21'] = G['1'] > 0 ? Math.max(0, Math.min(G['19'], G['20'])) : 0;
  P['8'] = G['21'];
  P['9'] = dollars(pos(facts.priorBonusDepreciation));
  P['10'] = dollars(pos((fed.schedule1Lines || {})['1']));
  // Line 11: medical deduction worksheet (federal Schedule A line 4 less non-allowable fees less IN-111 line 6).
  const sa = fed.itemizedCalc.scheduleALines || {};
  const medical1c = Math.max(0, dollars(pos(sa['4'])) - dollars(pos(facts.medicalNonAllowable)));

  // ---- IN-111 lines 4-6 (needed by the medical worksheet).
  const info = (w: 'taxpayer' | 'spouse') => (w === 'spouse' ? input.spouse : input.taxpayer) || {};
  const persons: ('taxpayer' | 'spouse')[] = joint ? ['taxpayer', 'spouse'] : ['taxpayer'];
  let boxes = 0;
  persons.forEach(w => { if (is65(info(w).dateOfBirth, year)) boxes += 1; if (info(w).blind) boxes += 1; });
  lines['4-boxes'] = boxes;
  lines['4'] = rules.standardDeduction[sched] + boxes * rules.perBox;
  const depCalc = fed.dependentsCalc;
  const dependents = depCalc.fromList ? depCalc.people.filter(p => p.dependent).length
    : pos(input.dependents?.childrenCount) + pos(input.dependents?.otherDependentsCount);
  lines['5a'] = input.taxpayer?.canBeClaimedAsDependent ? 0 : 1;
  lines['5b'] = joint && !input.spouse?.canBeClaimedAsDependent ? 1 : 0;
  lines['5c'] = input.taxpayer?.canBeClaimedAsDependent ? 0 : Math.floor(dependents);
  lines['5d'] = lines['5a'] + lines['5b'] + lines['5c'];
  lines['5e'] = lines['5d'] * rules.exemption;
  lines['6'] = lines['4'] + lines['5e'];
  P['11'] = Math.max(0, medical1c - lines['6']);

  // Line 12: retirement income exemption (Social Security or another eligible plan, one per year).
  const ssTaxable = pos(fed.socialSecurity?.taxable);
  const ssGross = sources.filter(s => s.type === 'SSA-1099').reduce((t, s) => t + pos(s.amount), 0);
  const tier1Gross = Math.min(ssGross, pos(facts.rrbTier1Benefits));
  const tier1Taxable = ssGross > 0 ? ssTaxable * tier1Gross / ssGross : 0;
  const markedBy = (kind: string) => (fed.retirementDistributions || []).reduce((s, d) => {
    if (d.line === 'none') return s;
    const row = retire.find(r => String(r.sourceId) === String(d.id));
    return row && String(row.kind || 'taxable') === kind ? s + pos(d.taxable) : s;
  }, 0);
  const militaryRet = markedBy('military');
  const grp = joint ? 'joint' : 'other';
  const R: Record<string, number> = {};
  const ssBase = dollars(ssTaxable - tier1Taxable);
  // Eligible "other" plan income: public pensions not covered by Social Security (CSRS, state plans); in 2024 military
  // retirement too (from 2025 it has its own line).
  const otherBase = Math.min(rules.retirement.otherCap, dollars(markedBy('public_pension') + (rules.military ? 0 : militaryRet)));
  if (lines['1'] < rules.retirement.limit[grp] && (ssBase > 0 || otherBase > 0)) {
    R['8'] = lines['1'] < rules.retirement.full[grp] ? 1
      : Math.min(1, ratio2(Math.max(0, rules.retirement.limit[grp] - lines['1']) / 10000));
    const elect = String(facts.retirementElection || 'auto');
    const useSs = elect === 'social_security' || (elect === 'auto' && ssBase >= otherBase);
    R['8-pct'] = Math.round(R['8'] * 100);
    R['base'] = useSs ? ssBase : otherBase;
    R['exempt'] = dollars(R['base'] * R['8']);
    R['ss'] = useSs ? 1 : 0;
  }
  P['12'] = R['exempt'] || 0;
  // Line 13 (2025 on): military retirement and survivor benefits.
  if (L.military && rules.military) {
    const m = rules.military;
    const share = lines['1'] <= m.full ? 1 : lines['1'] >= m.limit ? 0 : Math.min(1, ratio2((m.limit - lines['1']) / (m.limit - m.full)));
    P[L.military] = dollars(militaryRet * share);
  }
  // Railroad Retirement tier 1 (its share of Form 1040 line 6b) and tier 2 / supplemental annuity (marked 1099-Rs).
  P[L.railroad] = dollars(tier1Taxable + markedBy('rrb'));
  P[L.bond] = dollars(pos(facts.exemptBondNoteInterest));
  // Student loan interest paid beyond the federal deduction, residents only, AGI limits.
  P[L.slA] = dollars(pos(input.adjustments?.studentLoan));
  P[L.slB] = dollars(pos(fed.schedule1Adjustments?.studentLoanInterest));
  const slLimit = joint ? rules.studentLoanAgiLimit.joint : rules.studentLoanAgiLimit.other;
  P[L.slC] = lines['1'] > slLimit ? 0 : Math.max(0, P[L.slA] - P[L.slB]);
  const subLines = ['7', '8', '9', '10', '11', '12', ...(L.military ? [L.military] : []), L.railroad, L.bond];
  P[L.total] = subLines.reduce((s, l) => s + (P[l] || 0), 0) + P[L.slC];
  P[L.net] = P['6'] - P[L.total];
  lines['2'] = P[L.net];
  lines['3'] = lines['1'] + lines['2'];
  lines['7'] = Math.max(0, lines['3'] - lines['6']);

  // ---- Line 8: tax (minimum tax when AGI is over $150,000: the schedule, not the table).
  const scheduleTax = lines['1'] > rules.minimumTax.agiOver ? dollars(vtScheduleTax(lines['7'], sched, rules)) : vtTax(lines['7'], sched, rules);
  lines['8-schedule'] = scheduleTax;
  lines['8-minimum'] = lines['1'] > rules.minimumTax.agiOver ? dollars((lines['1'] - P['7']) * rules.minimumTax.rate) : 0;
  lines['8'] = Math.max(scheduleTax, lines['8-minimum']);

  // ---- Line 9: Schedule IN-119 Part I.
  const adj = panelRows(ctx, 'vt-adjustments')[0] || {};
  const T: Record<string, number> = {};
  // The federal 10% additional tax on each 1099-R (Schedule 2 line 8) plus HSA / MSA additional taxes typed.
  T['1'] = dollars((fed.retirementDistributions || []).reduce((s, d) => s + pos(d.additionalTax), 0) + pos(adj.otherQualifiedPlanTax));
  T['2'] = dollars(pos(adj.itcRecapture));
  T['3'] = dollars(lumpSumFigure(adj.lumpSumTax, fed, 'tax'));
  T['4'] = T['1'] + T['2'] + T['3'];
  T['5'] = dollars(T['4'] * rules.in119Rate);
  T['6'] = dollars(pos(adj.vermontCreditRecapture));
  T['7'] = T['5'] + T['6'];
  T['8'] = dollars(pos(adj.elderlyCredit));
  T['9'] = dollars(pos(adj.investmentTaxCredit));
  T['10'] = dollars(pos(adj.farmAveragingCredit));
  T['11'] = T['8'] + T['9'] + T['10'];
  T['12'] = dollars(T['11'] * rules.in119Rate);
  T['13'] = dollars(pos(adj.solarCarryforward));
  T['14'] = T['12'] + T['13'];
  T['15'] = T['7'] - T['14'];
  lines['9'] = T['15'];
  lines['10'] = Math.max(0, lines['8'] + lines['9']);

  // ---- Lines 11-13: charitable contribution credit (5% of the first $20,000, all filers).
  const itm = input.itemizedDeductions;
  const contributed = pos(itm?.charity) + pos(itm?.charityNoncash50) + pos(itm?.charityCapitalGain50) + pos(itm?.charityOther30) + pos(itm?.charityCapitalGain20);
  lines['11'] = dollars(contributed);
  lines['12'] = dollars(lines['11'] * rules.charity.rate);
  lines['13'] = Math.min(lines['12'], dollars(rules.charity.contributionCap * rules.charity.rate));
  lines['14'] = Math.max(0, lines['10'] - lines['13']);
  lines['15'] = 100; // percent: full-year residents (Schedule IN-113 for part-year and nonresidents)
  lines['16'] = lines['14'];

  // ---- Lines 17-20: credits. Line 17: Schedule IN-117, one for each state (residents here; part-year residents in
  // computeVtPartYear, nonresidents none). Lines 10-17 of IN-117 are the same on every schedule.
  Object.assign(lines, vtIn117VermontLines(lines['1'], P));
  const osc = ctx.residency === 'resident'
    ? vtOtherStateCredit(ctx, rules, { tax: lines['14'], income: lines['IN117-17'] })
    : { total: 0, credited: [], lines: {}, notes: [] } as OtherStateCreditResult;
  Object.assign(lines, osc.lines);
  osc.notes.forEach(n => notes.push(n));
  lines['17'] = Math.min(lines['16'], osc.total);
  // IN-119 Part II line 1: Vermont Higher Education Investment Plan, 10% of the first $2,500 ($5,000 joint) per beneficiary.
  const cap529 = joint ? rules.vheip.capJoint : rules.vheip.cap;
  const vheip = dollars(panelRows(ctx, 'vt-529').reduce((s, r) => s + Math.min(cap529, pos(r.contributions)), 0) * rules.vheip.rate);
  lines['IN119-II-1'] = vheip;
  lines['IN119-II-other'] = dollars(pos(cr.otherCredits));
  lines['18'] = vheip + lines['IN119-II-other'];
  lines['19'] = lines['17'] + lines['18'];
  lines['20'] = Math.max(0, lines['16'] - lines['19']);

  // ---- Line 21: child care contribution on self-employment income earned for work in Vermont.
  const se = fed.otherTaxesCalc.scheduleSE || {};
  const se6 = (['taxpayer', 'spouse'] as const).reduce((s, w) => s + pos((se[w] || {})['6']), 0);
  const C: Record<string, number> = {};
  C['1'] = dollars(se6);
  C['2'] = Math.min(C['1'], dollars(pos(facts.seIncomeOutsideVermont)));
  C['3'] = C['1'] - C['2'];
  // 2024 worksheet line 4: the half earned before July 1, 2024; line 5 = line 3 - line 4.
  C['4'] = dollars(C['3'] * (1 - rules.childCareContribution.share));
  C['5'] = C['3'] - C['4'];
  lines['21'] = dollars(C['5'] * rules.childCareContribution.rate);
  // ---- Line 22: use tax (estimate table, or 6% of purchases recorded).
  const use = panelRows(ctx, 'vt-use-tax')[0] || {};
  const useMethod = String(use.method || 'none');
  let useTax = 0;
  if (useMethod === 'estimate') {
    const a = lines['1'];
    useTax = a <= 20000 ? 0 : a > 100000 ? Math.min(150, a * 0.0005) : 10 + 5 * (Math.ceil(a / 10000) - 3);
  } else if (useMethod === 'records') useTax = pos(use.purchasesUnder1000) * 0.06;
  if (useMethod !== 'none') useTax += pos(use.purchasesOver1000) * 0.06 - pos(use.otherStateSalesTax);
  lines['22'] = dollars(Math.max(0, useTax));
  if (useMethod === 'none') notes.push('Use tax (line 22): check the box to certify no use tax is due, or enter your out-of-state purchases in the Vermont use tax panel.');
  lines['23'] = lines['20'] + lines['21'] + lines['22'];
  const pay = panelRows(ctx, 'vt-payments')[0] || {};
  lines['24e'] = dollars(pos(pay.contributions));
  lines['25'] = lines['23'] + lines['24e'];

  // ---- IN-112 Part II: refundable credits.
  P['II-1'] = dollars(pos((fed.creditsCalc.form2441 || {})['11']));
  P['II-2'] = dollars(P['II-1'] * rules.childCareRate);
  const dobOf = (id: number) => (input.dependents?.list || []).find(d => d.id === id)?.dateOfBirth || '';
  const young = depCalc.fromList ? depCalc.people.filter(p => p.dependent && p.qualifyingChild && Number(dobOf(p.id).slice(0, 4)) >= year - rules.ctc.maxAge).length
    : pos(facts.childrenUnder6);
  P['II-3'] = young;
  P['II-4'] = young * vtChildTaxCreditPerChild(lines['1'], rules);
  P['II-5'] = depCalc.fromList ? depCalc.people.filter(p => p.eicQualifyingChild).length : pos(input.dependents?.childrenCount);
  P['II-6'] = dollars(pos(fed.creditsCalc.eitc));
  P['II-7'] = dollars(P['II-6'] * (P['II-5'] > 0 ? rules.eitc.withChildren : rules.eitc.noChildren));
  let veteran = 0;
  if (rules.veteran && facts.veteran) {
    const v = rules.veteran;
    P['II-8'] = lines['1'];
    P['II-9'] = lines['1'] <= v.agiFloor ? 0 : lines['1'] - v.agiFloor;
    P['II-10'] = Math.floor(P['II-9'] / 100);
    P['II-11'] = P['II-10'] * v.perHundred;
    P['II-12'] = Math.max(0, P['II-9'] === 0 ? v.amount : v.amount - P['II-11']);
    veteran = P['II-12'];
  }
  P[`II-${L.creditTotal}`] = P['II-2'] + P['II-4'] + P['II-7'] + veteran;
  lines['26c'] = P[`II-${L.creditTotal}`];

  // ---- Payments.
  const wh = stateWithholding(ctx);
  lines['26a'] = dollars(wh.amount);
  const paid = paymentsFromPanel(ctx, { estimated: '26b', priorYearOverpayment: '26b', extension: '26b' });
  lines['26b'] = dollars(paid.reduce((s, p) => s + p.amount, 0));
  lines['26d'] = dollars(pos(pay.realEstateWithholding));
  lines['26e'] = 0; // nonresident estimated payments by an entity (Schedule K-1VT): not a resident line
  lines['26f'] = lines['26a'] + lines['26b'] + lines['26c'] + lines['26d'] + lines['26e'];
  lines['27'] = Math.max(0, lines['26f'] - lines['25']);
  let left = lines['27'];
  const take = (v: unknown) => { const x = Math.min(left, dollars(pos(v))); left -= x; return x; };
  lines['28a'] = take(pay.creditForward);
  lines['28b'] = take(pay.propertyTaxCredit);
  lines['29'] = lines['27'] - lines['28a'] - lines['28b'];
  lines['30'] = Math.max(0, lines['25'] - lines['26f']);
  lines['32'] = lines['30'];
  if (lines['23'] - lines['26a'] >= 500) notes.push('Your Vermont tax less withholding is $500 or more: interest and penalty for underpaid estimated tax may apply (Worksheet IN-152, line 31), not figured here.');

  // ---- Notes.
  if (lines['1'] > rules.minimumTax.agiOver && lines['8-minimum'] > scheduleTax) notes.push('Federal AGI is over $150,000: line 8 is the minimum tax of 3% of AGI less U.S. obligation interest, which is more than the rate schedule tax.');
  if (lines['3'] <= lines['6'] && lines['26a'] === 0 && lines['26c'] === 0) notes.push('A Vermont return is required only if a federal return is and you had more than $100 of Vermont income (IN-111 instructions p. 3).');
  if (input.taxpayer?.canBeClaimedAsDependent) notes.push('You can be claimed as a dependent: no personal exemption for yourself and no dependents on line 5 (IN-111 line 5a).');
  if (input.filingStatus === 'qualifying_surviving_spouse') notes.push('Qualifying widow(er) uses the married filing jointly standard deduction and Schedule Y-1.');
  notes.push('The homestead declaration, property tax credit and renter credit are separate Vermont claims (Forms HS-122, HI-144, PR-141) and are not on this return.');
  rules.provisional.forEach(n => notes.push(n));

  const nonref = (id: string, line: string, label: string, amount: number): StateCredit => ({ id, line, label, amount, refundable: false });
  const credits: StateCredit[] = [
    nonref('charitable', '13', 'Charitable contribution credit (5% of up to $20,000)', lines['13']),
    nonref('other_states', '17', 'Credit for income tax paid to another state or Canadian province (Schedule IN-117)', lines['17']),
    nonref('vt_credits', '18', 'Vermont tax credits (Schedule IN-119 Part II)', lines['18']),
    { id: 'child_care', line: 'IN-112 II-2', label: 'Child and dependent care credit (72% of federal)', amount: P['II-2'], refundable: true },
    { id: 'child_tax_credit', line: 'IN-112 II-4', label: 'Vermont child tax credit', amount: P['II-4'], refundable: true },
    { id: 'eitc', line: 'IN-112 II-7', label: 'Vermont earned income tax credit', amount: P['II-7'], refundable: true },
    { id: 'veteran', line: 'IN-112 II-12', label: 'Veteran tax credit', amount: veteran, refundable: true },
  ].filter(c => c.amount > 0);
  const otherTaxes: StateLine[] = [];
  if (lines['21'] > 0) otherTaxes.push({ line: '21', label: 'Child care contribution on self-employment income', amount: lines['21'] });
  if (lines['22'] > 0) otherTaxes.push({ line: '22', label: 'Use tax', amount: lines['22'] });
  const payments: StatePayment[] = [];
  if (lines['26a'] > 0) payments.push({ id: 'withholding', line: '26a', label: 'Vermont income tax withheld', amount: lines['26a'], sourceIds: wh.sourceIds });
  paid.forEach(p => payments.push({ ...p, amount: dollars(p.amount) }));
  if (lines['26d'] > 0) payments.push({ id: 'real_estate_withholding', line: '26d', label: 'Vermont real estate withholding (Form RW-171)', amount: lines['26d'] });

  const step = (line: string, label: string): StateLine => ({ line, label, amount: lines[line] || 0 });
  const steps: StateLine[] = [
    step('1', 'Federal adjusted gross income'), step('2', 'Net modifications (Schedule IN-112)'), step('3', 'Federal AGI with modifications'),
    step('4', 'Vermont standard deduction'), step('5e', 'Personal exemptions'), step('7', 'Vermont taxable income'), step('8', 'Vermont income tax'),
    step('9', 'Net adjustment (Schedule IN-119)'), step('13', 'Charitable contribution credit'), step('16', 'Adjusted Vermont income tax'),
    step('17', 'Credit for tax paid to other states'), step('18', 'Vermont tax credits'), step('20', 'Vermont income tax after credits'),
    step('21', 'Child care contribution'), step('22', 'Use tax'), step('25', 'Total Vermont taxes and contributions'),
    step('26c', 'Refundable credits (Schedule IN-112)'), step('26f', 'Total payments and credits'), step('29', 'Refund'), step('32', 'Amount due'),
  ];

  const prefix = (p: string, o: Record<string, number>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [`${p}-${k}`, v]));
  return {
    filingStatus: status,
    filingStatusLabel: STATUS_LABEL[status],
    startingPoint: { label: 'IN-111 line 1: federal adjusted gross income', amount: lines['1'] },
    stateIncome: lines['3'],
    deductions: lines['4'],
    exemptions: lines['5e'],
    taxableIncome: lines['7'],
    taxBeforeCredits: lines['10'],
    credits,
    otherTaxes,
    payments,
    lines: Object.assign(lines, prefix('IN112', P), prefix('IN153', G), prefix('IN119', T), prefix('RET', R), prefix('CCC', C)),
    steps,
    notes,
    creditedStates: osc.credited,
    creditBase: { income: lines['3'], tax: lines['20'] },
  };
}

/** Schedule IN-117 lines 10-17, the Vermont side (2024 and 2025: IN-112 Part I lines 3, 4, 7 and 9 in both years). */
function vtIn117VermontLines(line1: number, P: Record<string, number>): Record<string, number> {
  const o: Record<string, number> = {};
  o['IN117-10'] = Math.max(0, line1);
  o['IN117-11'] = num(P['3']);
  o['IN117-12'] = num(P['4']);
  o['IN117-13'] = o['IN117-10'] + o['IN117-11'] + o['IN117-12'];
  o['IN117-14'] = num(P['7']);
  o['IN117-15'] = num(P['9']);
  o['IN117-16'] = o['IN117-14'] + o['IN117-15'];
  o['IN117-17'] = Math.max(0, o['IN117-13'] - o['IN117-16']);
  return o;
}

/**
 * WP-M2: Schedule IN-117, Vermont credit for income tax paid to another state or Canadian province (2024 and 2025
 * schedules and instructions), one per state, for residents and part-year residents (nonresidents none). Per state:
 * line 2 the AGI taxed by the other state and by Vermont (the income sourced to that state, received while a Vermont
 * resident; at most IN-111 line 1 and, for a part-year resident, IN-113 line 27), lines 3-4 and 6-7 (bonus depreciation,
 * other states' obligations and U.S. interest the other state treats differently) 0, line 9 = 5 - 8; line 17 the Vermont
 * modified AGI (`home.income`), line 18 = IN-111 line 14 (`home.tax`), line 19 = line 9 / line 17 x line 18 (at most line
 * 18; the ratio is not rounded, this session's reading: the schedule prints no rounding), line 20 the other state's tax on
 * the line 9 income, line 21 the smaller. Line 17 of IN-111 is the total of lines 21 (at most IN-111 line 16, applied by
 * the caller).
 */
function vtOtherStateCredit(ctx: StateContext, _rules: VtYearRules, home: OtherStateCreditHome): OtherStateCreditResult {
  const out: OtherStateCreditResult = { total: 0, credited: [], lines: {}, notes: [] };
  if (ctx.residency === 'nonresident') return out;
  const py = ctx.residency === 'part_year';
  const agi = Math.max(0, dollars(num(ctx.federal.agiCalc.result)));
  let left = agi; // the total of line 2 on all schedules is at most IN-111 line 1
  creditableReturns(ctx).forEach(r => {
    const base = otherStateBase(r);
    const L2 = Math.max(0, Math.min(dollars(sourcedWhileResident(ctx, r)['11'] || 0), left));
    if (L2 <= 0 || home.income <= 0) return;
    left -= L2;
    const L9 = L2;
    const L19 = dollars(home.tax * Math.min(1, L9 / home.income));
    // Line 20: the tax paid to the other state on the line 9 income (all of it when that state taxed no more than line 9).
    const L20 = base.income > L9 ? dollars(base.tax * L9 / base.income) : dollars(base.tax);
    const L21 = Math.max(0, Math.min(L19, L20));
    const k = `IN117-${r.state}-`;
    Object.assign(out.lines, { [`${k}2`]: L2, [`${k}5`]: L2, [`${k}8`]: 0, [`${k}9`]: L9, [`${k}17`]: home.income, [`${k}18`]: home.tax, [`${k}19`]: L19, [`${k}20`]: L20, [`${k}21`]: L21 });
    out.credited.push({ fromState: r.state, sourceTaxPaid: L20, homeAttributableTax: L19, creditAllowed: L21 });
    out.total += L21;
  });
  if (out.credited.length) {
    out.lines['IN117-total'] = out.total;
    out.notes.push(`Schedule IN-117: line 2 is the income ${py ? 'you received while a Vermont resident that is ' : ''}sourced to and taxed by the other state (wages where you worked, property where it is), and line 20 is that state's tax as this app figures it${py ? ', in proportion when it taxed more than the line 9 income' : ''}. Bonus depreciation, other states' obligations and U.S. interest the other state treats differently (lines 3-4, 6-7) are not figured; city and county taxes do not count, and Canadian provinces are not figured. Check the figures against the returns you file.`);
  }
  return out;
}

/**
 * Schedule IN-113 Part I lines 1-13 and the federal lines each takes (2024 and 2025 IN-113 and instructions: line 4 IRAs,
 * pensions and annuities; line 9 capital gain; line 10 rents, partnerships, S corporations and trusts; line 13 other gains
 * and losses and other income of Schedule 1).
 */
const VT_IN113_ROWS: [string, string[]][] = [
  ['1', ['1z']], ['2', ['2b']], ['3', ['3b']], ['4', ['4b', '5b']], ['5', ['6b']], ['6', ['s1-1']], ['7', ['s1-2a']], ['8', ['s1-3']],
  ['9', ['7']], ['10', ['s1-5']], ['11', ['s1-6']], ['12', ['s1-7']], ['13', ['s1-4', 's1-8a', 's1-8b', 's1-8p', 's1-8z']],
];

/**
 * A Vermont percentage "carried out to four decimal places" (XX.XXXX%), as a ratio, with the IN-113 line 35 rules for
 * negatives: a negative denominator with a positive numerator is 100%, a negative numerator is 0%.
 */
export function vtPercent(numerator: number, denominator: number): number {
  if (numerator <= 0) return 0;
  if (denominator <= 0) return 1;
  return Math.round((numerator / denominator) * 1000000 + 1e-9) / 1000000;
}

/**
 * Part-year resident (WP-M1): Form IN-111 with Schedule IN-113, an income ratio. Lines 1-14 are figured as for a resident
 * (deductions, exemptions, IN-112 Part I, the minimum tax and the charitable credit in full); line 15 is the IN-113 line 35
 * income adjustment percentage (Vermont portion of federal AGI over federal AGI, four decimals of a percent) and line 16 =
 * line 14 x line 15. The refundable credits of IN-112 Part II are multiplied by the Vermont portion of total income over
 * total income (IN-112 lines 14-17; 2024: 9-12). Sources: 2024 and 2025 Schedule IN-113 and instructions, IN-111
 * instructions (lines 15-16, 26c), IN-112 and instructions (Part II part-year lines).
 *
 * WP-M2: the same return for a nonresident (IN-113 instructions: nonresidents complete Parts I and II; column B the
 * Vermont-source income), with no refundable credits (IN-111 line 26c: full-year and part-year residents) and no
 * IN-117; line 17 for a part-year resident is Schedule IN-117 on the income of the Vermont residency period
 * (`vtOtherStateCredit`, line 18 the IN-111 line 14 tax), at most line 16.
 */
function computeVtPartYear(ctx: StateContext, rules: VtYearRules): StateComputation {
  const nr = ctx.residency === 'nonresident';
  const py = (nr ? ctx.nonresident : ctx.partYear)!;
  const full = computeVt(ctx, rules);
  const F = full.lines;
  const lines: Record<string, number> = { ...F };
  if (nr) Object.keys(lines).forEach(k => { if (k.startsWith('IN117-') || k.startsWith('IN112-II-')) delete lines[k]; });
  const notes = full.notes.filter(n => !/A Vermont return is required only/.test(n));
  const col = (k: string) => py.lines[k] || { federal: 0, resident: 0, sourced: 0, state: 0, basis: 'days' as const };

  // ---- Schedule IN-113 Part I: column A federal, column B the Vermont portion (received while a resident or from
  // Vermont sources). Lines 15-25 (adjustments) are carried as their total, line 26.
  let a14 = 0; let b14 = 0;
  VT_IN113_ROWS.forEach(([line, keys]) => {
    const a = dollars(keys.reduce((t, k) => t + col(k).federal, 0));
    const b = dollars(keys.reduce((t, k) => t + col(k).state, 0));
    lines[`IN113-${line}A`] = a; lines[`IN113-${line}B`] = b;
    a14 += a; b14 += b;
  });
  lines['IN113-14A'] = a14; lines['IN113-14B'] = b14;
  lines['IN113-26A'] = dollars(col('adj').federal);
  lines['IN113-26B'] = dollars(col('adj').state);
  lines['IN113-27'] = a14 - lines['IN113-26A'];
  lines['IN113-28'] = b14 - lines['IN113-26B'];
  lines['IN113-29'] = lines['IN113-27'] - lines['IN113-28'];
  // Part II. Line 32 (exempt military pay) is not modeled.
  lines['IN113-30'] = lines['IN113-27'];
  lines['IN113-31'] = lines['IN113-29'];
  lines['IN113-32'] = 0;
  lines['IN113-33'] = lines['IN113-31'] + lines['IN113-32'];
  lines['IN113-34'] = lines['IN113-30'] - lines['IN113-33'];
  const pct = vtPercent(lines['IN113-34'], lines['IN113-30']);
  lines['IN113-35-pct-x10000'] = Math.round(pct * 1000000); // the percentage with four decimals, x 10,000 (721371 = 72.1371%)

  // ---- IN-111 lines 15-20.
  lines['15'] = Math.round(pct * 1000000) / 10000; // percent, four decimals
  lines['16'] = dollars(F['14'] * pct);
  // Line 17: Schedule IN-117 for a part-year resident (line 2 at most IN-113 line 27); none for a nonresident.
  const osc = nr ? { total: 0, credited: [], lines: {}, notes: [] } as OtherStateCreditResult
    : vtOtherStateCredit(ctx, rules, { tax: F['14'], income: F['IN117-17'] });
  Object.assign(lines, osc.lines);
  lines['17'] = Math.min(lines['16'], osc.total);
  lines['19'] = lines['17'] + lines['18'];
  lines['20'] = Math.max(0, lines['16'] - lines['19']);
  lines['23'] = lines['20'] + lines['21'] + lines['22'];
  lines['25'] = lines['23'] + lines['24e'];

  // ---- IN-112 Part II for part-year residents: the total refundable credits times IN-113 line 14B / line 14A. None for
  // a nonresident (IN-111 line 26c: full-year and part-year residents).
  const n = Number(rules.lines.creditTotal);
  const ln = (k: number) => `IN112-II-${n + k}`;
  const credPct = vtPercent(b14, a14);
  if (nr) lines['26c'] = 0;
  else {
    lines[ln(1)] = b14;
    lines[ln(2)] = a14;
    lines[`${ln(3)}-pct-x10000`] = Math.round(credPct * 1000000);
    lines[ln(4)] = dollars(num(F[`IN112-II-${n}`]) * credPct);
    lines['26c'] = lines[ln(4)];
  }
  lines['26f'] = lines['26a'] + lines['26b'] + lines['26c'] + lines['26d'] + lines['26e'];
  lines['27'] = Math.max(0, lines['26f'] - lines['25']);
  const pay = panelRows(ctx, 'vt-payments')[0] || {};
  let left = lines['27'];
  const take = (v: unknown) => { const x = Math.min(left, dollars(pos(v))); left -= x; return x; };
  lines['28a'] = take(pay.creditForward);
  lines['28b'] = take(pay.propertyTaxCredit);
  lines['29'] = lines['27'] - lines['28a'] - lines['28b'];
  lines['30'] = Math.max(0, lines['25'] - lines['26f']);
  lines['32'] = lines['30'];

  // ---- Notes.
  if (nr) notes.unshift(`Nonresident: Form IN-111 figures the tax on all your income as a resident would (line 14, ${F['14'].toLocaleString('en-US')}) and keeps the Schedule IN-113 income adjustment percentage (line 15, ${lines['15'].toFixed(4)}%): your Vermont-source income over your federal AGI.`);
  else notes.unshift(`Part-year resident (Vermont ${py.label}): Form IN-111 figures the tax on all your income as a resident would (line 14, ${F['14'].toLocaleString('en-US')}) and keeps the Schedule IN-113 income adjustment percentage (line 15, ${lines['15'].toFixed(4)}%): the Vermont portion of your federal AGI over your federal AGI.`);
  if (nr) {
    notes.push('Vermont taxes a nonresident on income from Vermont sources (Schedule IN-113 column B): wages for work done in Vermont (W-2 box 16 for VT), Vermont business, rental and real estate income, gains on Vermont property; interest and dividends generally are not Vermont income for a nonresident (32 V.S.A. § 5823(b)). Enter the Vermont wages on each W-2 state line; days worked in and out of Vermont are not asked for.');
    if (num(F[`IN112-II-${n}`])) notes.push('The Vermont child care, child tax, earned income and veteran credits (IN-112 Part II, line 26c) are for full-year and part-year residents: a nonresident gets none.');
    notes.push('A nonresident takes no Vermont credit for tax paid to another state (Schedule IN-117 is for residents and part-year residents); your home state may give a credit for the Vermont tax.');
  } else notes.push('Vermont counts the income you received while a Vermont resident plus income from Vermont sources while a nonresident (Schedule IN-113 instructions). Income not assigned on the "Moved during the year?" panel is split by days of residence, which is only an approximation: assign each item to the period you received it in, and mark income earned in Vermont while living elsewhere with the state VT. Adjustments (IN-113 lines 15-25) count for the part paid or incurred while a resident, split the same way.');
  if (!nr && num(F[`IN112-II-${n}`])) notes.push(`Refundable credits (IN-112 Part II): the total ${num(F[`IN112-II-${n}`]).toLocaleString('en-US')} is multiplied by the Vermont portion of total income (line ${n + 3}, ${(credPct * 100).toFixed(4)}%).`);
  osc.notes.forEach(x => notes.push(x));
  if (lines['18']) notes.push('Vermont tax credits (IN-119 Part II, line 18) are taken in full; the part-year rule for each credit was not read.');
  notes.push('Exempt military pay (Schedule IN-113 line 32) is not figured: if you had active-duty pay outside Vermont, it lowers the line 15 percentage.');

  const nonref = (id: string, line: string, label: string, amount: number): StateCredit => ({ id, line, label, amount, refundable: false });
  const credits: StateCredit[] = [
    nonref('other_states', '17', 'Credit for income tax paid to another state or Canadian province (Schedule IN-117)', lines['17']),
    nonref('vt_credits', '18', 'Vermont tax credits (Schedule IN-119 Part II)', lines['18']),
    { id: 'refundable_part_year', line: ln(4), label: 'Vermont refundable credits adjusted for a part-year resident (Schedule IN-112 Part II)', amount: lines['26c'], refundable: true },
  ].filter(c => c.amount > 0);
  const step = (line: string, label: string): StateLine => ({ line, label, amount: lines[line] || 0 });
  const steps: StateLine[] = [
    step('1', 'Federal adjusted gross income'), step('2', 'Net modifications (Schedule IN-112)'), step('3', 'Federal AGI with modifications'),
    step('4', 'Vermont standard deduction'), step('5e', 'Personal exemptions'), step('7', 'Vermont taxable income'), step('8', 'Vermont income tax'),
    step('13', 'Charitable contribution credit'), step('14', 'Vermont tax before the income adjustment'), step('IN113-27', 'Federal AGI (Schedule IN-113 line 27)'),
    step('IN113-34', 'Vermont income (Schedule IN-113 line 34)'), step('15', 'Income adjustment percentage'), step('16', 'Adjusted Vermont income tax'),
    ...(nr ? [] : [step('17', 'Credit for tax paid to other states (Schedule IN-117)')]), step('18', 'Vermont tax credits'), step('20', 'Vermont income tax after credits'), step('21', 'Child care contribution'), step('22', 'Use tax'),
    step('25', 'Total Vermont taxes and contributions'), ...(nr ? [] : [step('26c', 'Refundable credits, part-year (Schedule IN-112)')]), step('26f', 'Total payments and credits'),
    step('29', 'Refund'), step('32', 'Amount due'),
  ];
  return {
    filingStatus: full.filingStatus,
    filingStatusLabel: full.filingStatusLabel,
    startingPoint: full.startingPoint,
    stateIncome: lines['IN113-34'],
    deductions: full.deductions,
    exemptions: full.exemptions,
    taxableIncome: full.taxableIncome,
    // Line 16: the tax after the charitable credit (line 14), times line 15.
    taxBeforeCredits: lines['16'],
    credits,
    otherTaxes: full.otherTaxes,
    payments: full.payments,
    lines,
    steps,
    notes,
    creditedStates: osc.credited,
    creditBase: { income: lines['IN113-34'], tax: lines['20'] },
  };
}

const PANELS: StatePanelDef[] = [
  {
    key: 'vt-retirement', section: 'adjustments', title: 'Vermont retirement exemptions (Schedule IN-112)',
    officialTitle: 'Schedule IN-112 lines 12-14',
    shortExplanation: 'Vermont exempts military retirement and survivor benefits (from 2025, phased out between $125,000 and $175,000 of AGI) and Railroad Retirement. Under its income limits it also exempts either taxable Social Security or up to $10,000 of a public pension not covered by Social Security (CSRS, state plans). Mark each 1099-R that qualifies.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add 1099-R',
    fields: [
      { key: 'sourceId', label: '1099-R (its number in the income list)', kind: 'number' },
      { key: 'kind', label: 'Vermont treatment', kind: 'select', options: [['taxable', 'Taxable'], ['military', 'Military retirement or survivor benefit (DFAS)'], ['rrb', 'Railroad Retirement tier 2 / supplemental annuity'], ['public_pension', 'Public pension not covered by Social Security (CSRS, state plan)']] },
    ],
  },
  {
    key: 'vt-income-facts', section: 'adjustments', title: 'Vermont income facts (Schedules IN-112 and IN-153)',
    officialTitle: 'Schedule IN-112 Part I • Schedule IN-153 • Part II facts',
    shortExplanation: 'Other states\' bond interest (1099-INT box 8, 1099-DIV box 12) is added and U.S. Treasury interest (1099-INT box 3) subtracted for you. Enter the facts below only when they apply.',
    ratingKey: 'income-1099-misc', size: 'lg',
    fields: [
      { key: 'vermontBondInterest', label: 'IN-112 line 2: part of the tax-exempt interest from Vermont state and local bonds', kind: 'money' },
      { key: 'usObligationOther', label: 'IN-112 line 7: other U.S. obligation interest in federal AGI', kind: 'money' },
      { key: 'bonusDepreciationAddBack', label: 'IN-112 line 4: federal bonus depreciation to add back (TB-44)', kind: 'money' },
      { key: 'priorBonusDepreciation', label: 'IN-112 line 9: prior years\' bonus depreciation adjustment', kind: 'money' },
      { key: 'exemptBondNoteInterest', label: 'IN-112: interest from VSAC, Build America, Vermont Telecom or VPPSA bonds in AGI', kind: 'money' },
      { key: 'medicalNonAllowable', label: 'Medical worksheet line 1b: retirement community fees included in Schedule A medical', kind: 'money' },
      { key: 'retirementElection', label: 'Retirement income exemption', kind: 'select', options: [['auto', 'The larger one'], ['social_security', 'Social Security'], ['other', 'Public pension (up to $10,000)']] },
      { key: 'rrbTier1Benefits', label: 'Gross RRB-1099 tier 1 benefits included in your Social Security entries', kind: 'money' },
      { key: 'eligibleGainOver3Years', label: 'IN-153 line 15: net gain from eligible assets held over 3 years (not homes, depreciable property or traded securities)', kind: 'money' },
      { key: 'form4952Line7', label: 'IN-153 line 7: capital gain elected as investment income on Form 4952 (lines 5-7)', kind: 'money' },
      { key: 'seIncomeOutsideVermont', label: 'Child care contribution: self-employment income for work outside Vermont', kind: 'money' },
      { key: 'veteran', label: 'You have a discharge record verifying service in the uniformed services (veteran credit, 2025 on)', kind: 'check' },
      { key: 'childrenUnder6', label: 'Without a dependents list: children born in the year or the 6 years before (child tax credit)', kind: 'number' },
    ],
  },
  {
    key: 'vt-adjustments', section: 'credits', title: 'Vermont tax adjustments (Schedule IN-119 Part I)',
    officialTitle: 'Schedule IN-119 Part I • Form IN-111 line 9',
    shortExplanation: 'Vermont adds 24% of the federal tax on early retirement plan distributions (figured for you), on HSA / MSA distributions and on lump-sum distributions, and subtracts 24% of the federal credit for the elderly or disabled and certain other credits.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'otherQualifiedPlanTax', label: 'Federal additional tax on HSA, MSA or other tax-favored accounts', kind: 'money' },
      { key: 'itcRecapture', label: 'Recapture of federal investment tax credit (Form 4255)', kind: 'money' },
      { key: 'lumpSumTax', label: 'Federal tax on a lump-sum distribution (Form 4972; blank: from the federal form)', kind: 'money' },
      { key: 'vermontCreditRecapture', label: 'Recapture of Vermont credits', kind: 'money' },
      { key: 'elderlyCredit', label: 'Federal credit for the elderly or the disabled (Schedule R)', kind: 'money' },
      { key: 'investmentTaxCredit', label: 'Investment tax credit, Vermont-based portion', kind: 'money' },
      { key: 'farmAveragingCredit', label: 'Vermont farm income averaging credit', kind: 'money' },
      { key: 'solarCarryforward', label: 'Vermont-based solar energy credit carryforward', kind: 'money' },
    ],
  },
  {
    key: 'vt-529', section: 'credits', title: 'Vermont 529 (VHEIP) contributions',
    officialTitle: 'Schedule IN-119 Part II line 1',
    shortExplanation: 'Contributions to the Vermont Higher Education Investment Plan earn a credit of 10% of the first $2,500 per beneficiary ($5,000 on a joint return). Add one row per beneficiary.',
    ratingKey: 'credits-other-dependents', size: 'sm', repeatable: true, addLabel: '+ Add beneficiary',
    fields: [{ key: 'contributions', label: 'Contributions this year for this beneficiary', kind: 'money' }],
  },
  {
    key: 'vt-credits', section: 'credits', title: 'Other Vermont credits (Schedule IN-119 Part II)',
    officialTitle: 'Schedule IN-119 Part II lines 2-8',
    shortExplanation: 'The charitable credit, the child care, child tax, earned income and veteran credits are figured for you. Enter business credits from Schedule IN-119 Part II (charitable housing, research and development, historic rehabilitation and others).',
    ratingKey: 'credits-other-dependents', size: 'sm',
    fields: [{ key: 'otherCredits', label: 'Schedule IN-119 Part II credits other than the 529 credit', kind: 'money' }],
  },
  {
    key: 'vt-use-tax', section: 'credits', title: 'Vermont use tax',
    officialTitle: 'Form IN-111 line 22 • Use Tax Worksheet',
    shortExplanation: 'Use tax is 6% of taxable items bought without Vermont sales tax (online, by mail or out of state). Use the estimate table if you kept no records.',
    ratingKey: 'credits-other-dependents', size: 'sm',
    fields: [
      { key: 'method', label: 'Use tax', kind: 'select', options: [['none', 'No use tax is due'], ['estimate', 'Estimate from the table (no records)'], ['records', 'From my records']] },
      { key: 'purchasesUnder1000', label: 'Purchases of items under $1,000 each (records)', kind: 'money' },
      { key: 'purchasesOver1000', label: 'Purchases of items of $1,000 or more each', kind: 'money' },
      { key: 'otherStateSalesTax', label: 'Sales tax paid to another state on those purchases', kind: 'money' },
    ],
  },
  {
    ...paymentsPanel('VT'),
    title: 'Vermont estimated and other payments',
    officialTitle: 'Form IN-111 lines 24, 26b, 26d, 28a and 28b',
    fields: [
      ...(paymentsPanel('VT').fields || []),
      { key: 'realEstateWithholding', label: 'Line 26d: Vermont real estate withholding (Form RW-171)', kind: 'money' },
      { key: 'creditForward', label: 'Line 28a: part of the refund to credit to next year\'s estimated tax', kind: 'money' },
      { key: 'propertyTaxCredit', label: 'Line 28b: part of the refund to credit to your homestead property tax bill', kind: 'money' },
      { key: 'contributions', label: 'Line 24: voluntary contributions (Veterans Fund, Green Up, Nongame Wildlife, Children\'s Trust)', kind: 'money' },
    ],
  },
];

export const VT: StateModule<VtYearRules> = {
  code: 'VT',
  name: 'Vermont',
  forms: { resident: 'Form IN-111', nonresident: 'Form IN-111 with Schedule IN-113 (nonresident)' },
  years: VT_RULES,
  computeResident: computeVt,
  partYear: { method: 'income_ratio', form: 'Form IN-111 with Schedule IN-113 (part-year resident)', compute: computeVtPartYear },
  nonresident: { method: 'income_ratio', form: 'Form IN-111 with Schedule IN-113 (nonresident)', compute: computeVtPartYear },
  otherStateCredit: { form: 'Schedule IN-117 (Form IN-111)', compute: vtOtherStateCredit },
  // Pre-M2: Vermont-source income less the year's standard deduction (no exemptions, as the old table), on the schedule.
  legacyNonresidentTax: (sourced, status, rules) => {
    const s = scheduleOf(vtFilingStatus(status));
    const deduction = rules.standardDeduction[s];
    const taxable = Math.max(0, sourced - deduction);
    return { taxable, tax: vtScheduleTax(taxable, s, rules), deduction };
  },
  treatmentOfFederalLossAmounts: {
    // 32 V.S.A. 5811(21)(A)(iii) and (iv): the part of the loss that came from bonus depreciation or section 174A is
    // added back.
    netOperatingLoss: {
      kind: 'follows_federal',
      sentenceOnReturn: () => 'Vermont adds back the part of the loss that came from federal bonus depreciation (Schedule IN-112 line 4) or, for a larger business, from research costs: enter that part under the Vermont inputs.',
    },
  },
  // Vermont has no reciprocal agreements.
  reciprocalWith: [],
  panels: PANELS,
};
