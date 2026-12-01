/**
 * New Jersey (WP-S1): resident Form NJ-1040 for tax years 2024, 2025 and 2026, line by line.
 *
 * Sources, read 2026-11-30 on nj.gov (treasury/taxation/pdf/...):
 * - NJ-1040 instruction booklets: other_forms/tgi-ee/2024/1040i.pdf and current/1040i.pdf (2025): filing threshold
 *   (p. 3), rounding (p. 4), exemptions lines 6-13 (pp. 6-7), income lines 15-27 (pp. 7-20) with Schedule NJ-DOP,
 *   pension exclusions lines 28a-28c and Worksheet D (pp. 20-22), deductions lines 30-39 with Worksheet F (pp. 23-25),
 *   property tax deduction / credit with Worksheets G and H (pp. 25-30), line 43 and the Tax Table (pp. 31, 54-62),
 *   Tax Rate Schedules (p. 63), use tax Worksheet K (pp. 35-36), credits and payments lines 55-80 (pp. 41-45).
 * - Form NJ-1040 for 2024 and 2025; the Tax Rate Schedules (current/njtaxratesch.pdf).
 * - 2026: the NJ-1040 is not published. The 2026 NJ-1040-ES instructions (current/1040esi.pdf, "2026 Form NJ-1040-ES")
 *   give the rate schedules and the exemptions; the other amounts are fixed in the Gross Income Tax Act as in 2025 and
 *   are listed in NJ_RULES[2026].provisional.
 *
 * New Jersey does not start from federal AGI. It adds up categories of income (wages from W-2 box 16, interest,
 * dividends, net business profits, net gains, pensions, partnership and S corporation income, rents, gambling,
 * alimony, other); a net loss in a category is reported as nothing and cannot reduce another category. Social Security,
 * unemployment, U.S. obligation interest and military pensions are not taxed.
 *
 * Part-year residents (WP-M1): NJ-1040 for the resident period, `computeNjPartYear`.
 *
 * Left to other packages: nonresident returns (WP-M2: NJ-1040NR; the nonresident tax below is the
 * old approximation), the credit for taxes paid to other jurisdictions (WP-M2: line 44 uses the old generic formula),
 * excess UI/WF/SWF, DI and FLI contributions (WP-P1: lines 59-61), the return itself (WP-O3). No NJ city taxes income.
 */
import type { FilingStatus, PersonRole, TaxYear } from '../types.js';
import type { StateComputation, StateContext, StateCredit, StateLine, StateModule, StatePanelDef, StatePayment, StateYearRulesBase } from './types.js';
import type { BracketDef } from '../types.js';
import { bracketTax, dollars, legacyOtherStateCredit, num, panelItems, panelRows, panelSum, paymentsFromPanel, paymentsPanel, pos, r2, stateWithholding } from './common.js';
import type { PartYearInfo } from './residency.js';

const TAXATION = 'https://www.nj.gov/treasury/taxation/pdf';

type NjSchedule = 'A' | 'B';
type Bands = { income: number; joint: number; single: number; mfs: number };

export interface NjYearRules extends StateYearRulesBase {
  /** Tax Rate Schedules, Table A (single, MFS) and Table B (MFJ, HOH, QSS). */
  schedules: Record<NjSchedule, BracketDef[]>;
  /** Line 43: below this taxable income the Tax Table ($50 rows) is used. */
  taxTableBelow: number;
  /** Exemptions, lines 6-12. */
  exemptions: { regular: number; senior: number; blindDisabled: number; veteran: number; dependent: number; college: number };
  /** Filing threshold (gross income over this): single / MFS, and MFJ / HOH / QSS. */
  filingThreshold: { single: number; joint: number };
  /** Line 28a chart and Worksheet D: the maximum exclusion when line 27 is $100,000 or less, and the shares above. */
  pensionExclusion: { limit: number; full: Bands; mid: { joint: number; single: number; mfs: number }; high: { joint: number; single: number; mfs: number }; midTo: number };
  /** Worksheet D line 8: earned income at most this amount. */
  otherRetirementEarnedLimit: number;
  /** Special Exclusion: joint / HOH / QSS, and single / MFS. */
  specialExclusion: { joint: number; single: number };
  /** Worksheet F: medical expenses above this share of NJ gross income. */
  medicalFloor: number;
  /** Lines 37a-37c and their gross income limit. */
  collegeAffordability: { incomeLimit: number; njbest: number; njclass: number; tuition: number };
  /** Worksheet H: deduction cap (MFS sharing a home: half) and the credit (MFS sharing a home: half). */
  propertyTax: { deductionCap: number; credit: number; rentShare: number };
  /** Line 58: share of the federal EIC, and the amount for filers who miss only the federal age test. */
  eitc: { share: number; ageException: number };
  /** Worksheet J: share of the federal child and dependent care credit by NJ taxable income (upTo, share). */
  careCredit: { upTo: number; share: number }[];
  /** Line 65: per child 5 or younger, by NJ taxable income (upTo, amount). */
  childTaxCredit: { upTo: number; amount: number }[];
  /** Worksheet K: use tax rate and the Estimated Use Tax Chart by NJ gross income. */
  useTax: { rate: number; chart: { upTo: number; amount: number }[]; overShare: number; overMax: number };
  /** Figures of this year that no published NJ-1040 for the year confirms (shown as a note on every return). */
  provisional: string[];
}

// Tax Rate Schedules (njtaxratesch.pdf, "Schedule used for 2020 and after"; the 2026 NJ-1040-ES prints the same).
const TABLE_A: BracketDef[] = [
  { rate: 0.014, min: 0, max: 20000 }, { rate: 0.0175, min: 20000, max: 35000 }, { rate: 0.035, min: 35000, max: 40000 },
  { rate: 0.05525, min: 40000, max: 75000 }, { rate: 0.0637, min: 75000, max: 500000 }, { rate: 0.0897, min: 500000, max: 1000000 },
  { rate: 0.1075, min: 1000000, max: Infinity },
];
const TABLE_B: BracketDef[] = [
  { rate: 0.014, min: 0, max: 20000 }, { rate: 0.0175, min: 20000, max: 50000 }, { rate: 0.0245, min: 50000, max: 70000 },
  { rate: 0.035, min: 70000, max: 80000 }, { rate: 0.05525, min: 80000, max: 150000 }, { rate: 0.0637, min: 150000, max: 500000 },
  { rate: 0.0897, min: 500000, max: 1000000 }, { rate: 0.1075, min: 1000000, max: Infinity },
];

const COMMON = {
  schedules: { A: TABLE_A, B: TABLE_B } as Record<NjSchedule, BracketDef[]>,
  taxTableBelow: 100000, // line 43: "If the income on line 42 is less than $100,000, use the Tax Table"
  // Lines 6-12 (2024 and 2025 booklets pp. 6-7; 2026 NJ-1040-ES): $1,000, $1,000, $1,000, $6,000, $1,500, $1,000.
  exemptions: { regular: 1000, senior: 1000, blindDisabled: 1000, veteran: 6000, dependent: 1500, college: 1000 },
  filingThreshold: { single: 10000, joint: 20000 }, // booklet p. 3
  // Line 28a chart (p. 20): $100,000 / $75,000 / $50,000 up to $100,000 of income; 50% / 37.5% / 25% to $125,000;
  // 25% / 18.75% / 12.5% to $150,000.
  pensionExclusion: {
    limit: 150000, midTo: 125000,
    full: { income: 100000, joint: 100000, single: 75000, mfs: 50000 },
    mid: { joint: 0.5, single: 0.375, mfs: 0.25 }, high: { joint: 0.25, single: 0.1875, mfs: 0.125 },
  },
  otherRetirementEarnedLimit: 3000, // Worksheet D line 8
  specialExclusion: { joint: 6000, single: 3000 }, // p. 20
  medicalFloor: 0.02, // Worksheet F line 2
  collegeAffordability: { incomeLimit: 200000, njbest: 10000, njclass: 2500, tuition: 10000 }, // p. 24
  propertyTax: { deductionCap: 15000, credit: 50, rentShare: 0.18 }, // pp. 25-29
  // Worksheet J (p. 43).
  careCredit: [{ upTo: 30000, share: 0.5 }, { upTo: 60000, share: 0.4 }, { upTo: 90000, share: 0.3 }, { upTo: 120000, share: 0.2 }, { upTo: 150000, share: 0.1 }],
  // Line 65 (p. 44): "$30,000 or less $1,000; Over $30,000 Not over $40,000 $800; ... $60,000 - $80,000 $200".
  childTaxCredit: [{ upTo: 30000, amount: 1000 }, { upTo: 40000, amount: 800 }, { upTo: 50000, amount: 600 }, { upTo: 60000, amount: 400 }, { upTo: 80000, amount: 200 }],
  // Worksheet K (pp. 35-36): 6.625%; Estimated Use Tax Chart by NJ gross income, ".0852% ... or $494, whichever is less".
  useTax: {
    rate: 0.06625,
    chart: [{ upTo: 15000, amount: 14 }, { upTo: 30000, amount: 44 }, { upTo: 50000, amount: 64 }, { upTo: 75000, amount: 84 }, { upTo: 100000, amount: 106 }, { upTo: 150000, amount: 134 }, { upTo: 200000, amount: 170 }],
    overShare: 0.000852, overMax: 494,
  },
};

export const NJ_RULES: Partial<Record<TaxYear, NjYearRules>> = {
  2024: {
    sources: [`${TAXATION}/other_forms/tgi-ee/2024/1040i.pdf`, `${TAXATION}/other_forms/tgi-ee/2024/1040.pdf`, `${TAXATION}/current/njtaxratesch.pdf`],
    ...COMMON,
    eitc: { share: 0.40, ageException: 253 }, // 2024 booklet line 58: "40% of the federal EIC"; "enter $253 on line 58"
    provisional: [],
  },
  2025: {
    sources: [`${TAXATION}/current/1040i.pdf`, `${TAXATION}/current/1040.pdf`, `${TAXATION}/current/njtaxratesch.pdf`],
    ...COMMON,
    eitc: { share: 0.40, ageException: 260 }, // 2025 booklet line 58: "enter $260 on line 58"
    provisional: [],
  },
  // 2026: rates and exemptions from the 2026 NJ-1040-ES; the rest are the Act's fixed amounts as printed for 2025, except
  // the NJEITC amount for filers who miss only the federal age test (adjusted each year; 2025 figure carried).
  2026: {
    sources: [`${TAXATION}/current/1040esi.pdf`, `${TAXATION}/current/1040i.pdf`],
    ...COMMON,
    eitc: { share: 0.40, ageException: 260 },
    provisional: [
      'The 2026 NJ-1040 is not published: the rates and exemptions are from the 2026 NJ-1040-ES; the Tax Table rule, the retirement exclusions, property tax deduction and credit, child, child care and earned income credit tables and the use tax chart are the 2025 figures. The $260 NJEITC for filers who miss only the federal age test is the 2025 amount.',
    ],
  },
};

/** NJ-1040 filing status (lines 1-5) and its rate schedule. */
export function njFilingStatus(status: FilingStatus): { code: string; label: string; schedule: NjSchedule; band: 'joint' | 'single' | 'mfs' } {
  switch (status) {
    case 'married_joint': return { code: '2', label: 'Married/CU couple, filing joint return', schedule: 'B', band: 'joint' };
    case 'married_separate': return { code: '3', label: 'Married/CU partner, filing separate return', schedule: 'A', band: 'mfs' };
    case 'head_of_household': return { code: '4', label: 'Head of household', schedule: 'B', band: 'single' };
    case 'qualifying_surviving_spouse': return { code: '5', label: 'Qualifying widow(er)/surviving CU partner', schedule: 'B', band: 'single' };
    default: return { code: '1', label: 'Single', schedule: 'A', band: 'single' };
  }
}

/**
 * Line 43: tax on NJ taxable income. Under $100,000 the Tax Table: each $50 row's tax is the rate schedule applied to
 * the middle of the row, rounded to whole dollars (checked against the booklet's rows and its Evans example: $39,850 -
 * $39,900, filing status 2, $628). At $100,000 or more, the rate schedule itself.
 */
export function njTax(taxable: number, schedule: NjSchedule, rules: NjYearRules): number {
  const ti = Math.max(0, taxable);
  if (ti < rules.taxTableBelow) return dollars(bracketTax(Math.floor(ti / 50) * 50 + 25, rules.schedules[schedule]));
  return dollars(bracketTax(ti, rules.schedules[schedule]));
}

/** Line 28a chart (and Worksheet D line 1 with `base` = line 27): the maximum exclusion for the income on line 27. */
export function njPensionExclusionMax(line27: number, base: number, band: 'joint' | 'single' | 'mfs', r: NjYearRules['pensionExclusion']): number {
  if (line27 > r.limit) return 0;
  if (line27 <= r.full.income) return r.full[band];
  return dollars(base * (line27 <= r.midTo ? r.mid[band] : r.high[band]));
}

/** Worksheet K line 2: Estimated Use Tax Chart by NJ gross income. */
export function njUseTaxChart(grossIncome: number, t: NjYearRules['useTax']): number {
  const row = t.chart.find(c => grossIncome <= c.upTo);
  return row ? row.amount : Math.min(t.overMax, dollars(grossIncome * t.overShare));
}

/**
 * WP-M1: what a part-year NJ-1040 needs besides the residency split. New Jersey has no part-year form: a part-year
 * resident files NJ-1040 for the period of residence ("Only report income you earned while a New Jersey resident") and
 * NJ-1040NR for New Jersey-source income of the nonresident period (WP-M2).
 */
interface NjPartYear {
  info: PartYearInfo;
  /** Months of residence: "15 days or more is considered a month". */
  months: number;
  /** The return figured for the entire year: "income for the entire year" (lines 27, 29) and "taxable income for the entire year" (line 42). */
  full: Record<string, number>;
}

/** Months of New Jersey residence: each month in which the periods cover 15 days or more (GIT-6: "January 27 to July 21" is six months). */
export function njResidentMonths(periods: { startDay: number; endDay: number }[], year: number): number {
  const dayNo = (m: number) => Math.round((Date.UTC(year, m, 1) - Date.UTC(year, 0, 1)) / 86400000) + 1;
  let months = 0;
  for (let m = 0; m < 12; m++) {
    const a = dayNo(m);
    const b = dayNo(m + 1) - 1;
    const days = periods.reduce((t, p) => t + Math.max(0, Math.min(b, p.endDay) - Math.max(a, p.startDay) + 1), 0);
    if (days >= 15) months++;
  }
  return months;
}

function computeNj(ctx: StateContext, rules: NjYearRules, py?: NjPartYear): StateComputation {
  const fed = ctx.federal;
  const input = ctx.input;
  const year = ctx.year;
  const status = njFilingStatus(input.filingStatus);
  const joint = input.filingStatus === 'married_joint';
  const mfs = status.band === 'mfs';
  const notes: string[] = [];
  const lines: Record<string, number> = {};
  const sources = input.otherIncome?.sources || [];
  const ownerOf = (x: { owner?: PersonRole }): PersonRole => (joint && x.owner === 'spouse' ? 'spouse' : 'taxpayer');
  const birthYear = (dob?: string) => { const m = /^(\d{4})/.exec(String(dob || '')); return m ? Number(m[1]) : null; };
  const people: PersonRole[] = joint ? ['taxpayer', 'spouse'] : ['taxpayer'];
  const dobOf = (p: PersonRole) => (p === 'spouse' ? input.spouse?.dateOfBirth : input.taxpayer?.dateOfBirth);
  const ageAtLeast = (p: PersonRole, age: number) => { const b = birthYear(dobOf(p)); return b !== null && b <= year - age; };

  // Part-year (WP-M1): the share of each federal line received while a New Jersey resident (the residency split), and the
  // proration by months of residence.
  const monthShare = py ? py.months / 12 : 1;
  const resShare = (...keys: string[]) => {
    if (!py) return 1;
    const f = keys.reduce((t, k) => t + num(py.info.lines[k]?.federal), 0);
    const r = keys.reduce((t, k) => t + num(py.info.lines[k]?.resident), 0);
    return f ? Math.min(1, Math.max(0, r / f)) : py.info.dayShare;
  };
  const itemShare = (ref: string) => {
    if (!py) return 1;
    const it = py.info.items.find(x => x.ref === ref);
    if (!it || !it.amount) return py.info.dayShare;
    return Math.min(1, Math.max(0, it.parts.filter(p => p.periodState === 'NJ').reduce((t, p) => t + p.amount, 0) / it.amount));
  };
  const daysShare = py ? py.info.dayShare : 1;
  let withheldOutside = 0;

  // ---- Lines 6-13: exemptions.
  const ex = panelRows(ctx, 'nj-exemptions')[0] || {};
  lines['6'] = (people.length + (ex.domesticPartner ? 1 : 0)) * rules.exemptions.regular;
  lines['7'] = people.filter(p => ageAtLeast(p, 65)).length * rules.exemptions.senior;
  const blindOrDisabled = (p: PersonRole) => (p === 'spouse' ? !!input.spouse?.blind || !!ex.spouseDisabled : !!input.taxpayer?.blind || !!ex.disabled);
  lines['8'] = people.filter(blindOrDisabled).length * rules.exemptions.blindDisabled;
  lines['9'] = ((ex.veteran ? 1 : 0) + (joint && ex.spouseVeteran ? 1 : 0)) * rules.exemptions.veteran;
  const deps = fed.dependentsCalc.people.filter(d => d.dependent);
  const list = input.dependents?.list || [];
  const depInfo = deps.map(d => list.find(x => x.id === d.id)).filter(Boolean) as NonNullable<typeof list>[number][];
  const depCount = fed.dependentsCalc.fromList ? deps.length : pos(input.dependents?.childrenCount) + pos(input.dependents?.otherDependentsCount);
  lines['10+11'] = depCount * rules.exemptions.dependent;
  const collegeKids = fed.dependentsCalc.fromList
    ? depInfo.filter(d => d.fullTimeStudent && (birthYear(d.dateOfBirth) ?? 0) >= year - 21).length
    : Math.floor(pos(ex.collegeDependents));
  lines['12'] = collegeKids * rules.exemptions.college;
  lines['13'] = lines['6'] + lines['7'] + lines['8'] + lines['9'] + lines['10+11'] + lines['12'];

  // ---- Lines 15-27: income by category. A category with a net loss is reported as nothing.
  const facts = panelRows(ctx, 'nj-income-facts')[0] || {};
  // Line 15: State wages (W-2 box 16) from all employment; a W-2 with no state line: box 1.
  // Part-year: "Include from each W-2 only the 'State wages, tips, etc.' (box 16) that you earned while you were a New
  // Jersey resident" (the W-2's share received in the New Jersey periods); New Jersey tax withheld follows the same share.
  lines['15'] = dollars((input.w2s || []).reduce((s, w, i) => {
    const st = w.states || [];
    const nj = st.find(x => (x.state || '').toUpperCase().trim() === 'NJ');
    const share = itemShare(`w2:${w.id ?? i}`);
    if (nj) withheldOutside += pos(nj.stateTaxWithheld) * (1 - share);
    if (nj) return s + num(nj.stateWages) * share;
    if (st.length) return s + num(st[0].stateWages) * share;
    return s + num(w.box1) * share;
  }, 0));
  // Line 16a: taxable interest (box 1 less the early withdrawal penalty, plus tax-exempt interest from other states'
  // obligations); 16b: tax-exempt interest (NJ obligations, U.S. obligations in box 3).
  let interest = pos(input.otherIncome?.interest);
  let exemptNj = 0;
  sources.filter(s => s.type === '1099-INT').forEach(s => {
    interest += Math.max(0, num(s.amount) - pos(s.accruedInterestPaid) - pos(s.nomineeAmount)) - pos(s.earlyWithdrawalPenalty) + pos(s.taxExemptInterest);
    exemptNj += pos(s.treasuryInterest);
  });
  const njMuni = Math.min(pos(facts.njObligationInterest), sources.reduce((s, x) => s + (x.type === '1099-INT' ? pos(x.taxExemptInterest) : 0), 0));
  interest -= njMuni;
  exemptNj += njMuni;
  lines['16a'] = Math.max(0, dollars(interest * resShare('2b')));
  lines['16b'] = dollars(exemptNj * resShare('2b'));
  // Line 17: dividends (box 1a) less the part paid from U.S. obligations, plus exempt-interest dividends from funds not
  // holding NJ obligations (box 12 less the NJ part). Capital gain distributions are net gains (Schedule NJ-DOP line 2).
  let dividends = 0; let exemptDivs = 0; let cgDist = 0;
  sources.filter(s => s.type === '1099-DIV').forEach(s => {
    dividends += Math.max(0, num(s.amount) - pos(s.nomineeAmount));
    exemptDivs += pos(s.exemptInterestDividends);
    cgDist += pos(s.capitalGainDistributions);
  });
  lines['17'] = Math.max(0, dollars((dividends - pos(facts.usObligationDividends) + Math.max(0, exemptDivs - pos(facts.njExemptDividends))) * resShare('3b')));
  // Typed income by NJ line (NJ K-1 amounts, estates and trusts, other income).
  const typed = panelRows(ctx, 'nj-income-by-line');
  const typedLine = (l: string) => typed.filter(r => String(r.line) === l).reduce((s, r) => s + num(r.amount), 0);
  const replaceK1 = typed.some(r => r.replacesFederalK1);
  // Line 18: net profits from business (Schedule NJ-BUS-1 Part I): Schedule C and F as figured federally.
  const s1 = fed.schedule1Lines || {};
  lines['18'] = Math.max(0, dollars((num(s1['3']) + num(s1['6'])) * resShare('s1-3', 's1-6') + typedLine('18') * daysShare));
  // Line 19: Schedule NJ-DOP: sales (no $3,000 limit, no carryover), capital gain distributions, other gains.
  let gains = cgDist;
  (input.otherIncome?.capitalSales || []).forEach(sale => { gains += num(sale.proceeds) - num(sale.costBasis) + num(sale.adjustmentAmount) + pos(sale.washSaleLossDisallowed); });
  const cg = input.otherIncome?.capitalGains;
  if (cg) gains += num(cg.shortTerm) + num(cg.longTerm);
  lines['DOP-4'] = dollars(gains * resShare('7') + typedLine('19') * daysShare);
  lines['19'] = Math.max(0, lines['DOP-4']);
  // Lines 20a / 20b: pensions, annuities and IRA withdrawals: the federally taxable amount unless the NJ amount
  // (Worksheets A-C) is entered; military pensions are not taxable.
  const retireFacts = panelRows(ctx, 'nj-retirement');
  const pension: Record<PersonRole, number> = { taxpayer: 0, spouse: 0 };
  let excludable = 0;
  (fed.retirementDistributions || []).forEach(d => {
    const f = retireFacts.find(r => String(r.sourceId) === String(d.id)) || {};
    const gross = pos(d.gross) - pos(d.rolledOver);
    let taxable = pos(d.taxable);
    if (f.military) taxable = 0;
    else if (f.njTaxable !== undefined && f.njTaxable !== '') taxable = pos(f.njTaxable);
    pension[ownerOf(d)] += taxable;
    excludable += Math.max(0, gross - taxable);
  });
  if (py) { const sh = resShare('4b', '5b'); pension.taxpayer *= sh; pension.spouse *= sh; excludable *= sh; }
  lines['20a'] = dollars(pension.taxpayer + pension.spouse);
  lines['20b'] = dollars(excludable);
  // Lines 21 and 22: partnership and S corporation income (federal K-1s go to line 21 unless NJ amounts replace them).
  const k1 = replaceK1 ? 0 : sources.filter(s => s.type === 'Schedule K-1').reduce((s, x) => s + num(x.amount), 0);
  // Part-year: "Prorate your distributive share of partnership income based on the number of days in the partnership's
  // fiscal year" you were a resident (a calendar fiscal year is read here: the days of residence).
  lines['21'] = Math.max(0, dollars((k1 + typedLine('21')) * daysShare));
  lines['22'] = Math.max(0, dollars(typedLine('22') * daysShare));
  // Line 23: rents and royalties, before the federal passive loss limit.
  const se = fed.scheduleECalc;
  lines['23'] = Math.max(0, dollars((se && (se.grossRents || se.netBeforePal) ? num(se.netBeforePal) : 0) * itemShare('rental') + typedLine('23') * daysShare));
  // Line 24: gambling winnings less losses (NJ lottery prizes of $10,000 or less are not taxable: enter them under facts).
  const gambling = sources.filter(s => s.type === 'W-2G').reduce((s, x) => s + pos(x.amount), 0) - pos(facts.njLotteryUnder10k);
  lines['24'] = Math.max(0, dollars((gambling - pos(input.itemizedDeductions?.gamblingLosses)) * resShare('s1-8b') + typedLine('24') * daysShare));
  // Line 25: alimony received (all court-ordered alimony, whatever the date of the divorce).
  lines['25'] = dollars(pos(input.otherIncome?.alimonyReceived) * resShare('s1-2a') + pos(facts.alimonyNotFederal) * daysShare);
  lines['26'] = Math.max(0, dollars(typedLine('26') * daysShare));
  lines['27'] = ['15', '16a', '17', '18', '19', '20a', '21', '22', '23', '24', '25', '26'].reduce((s, k) => s + lines[k], 0);

  // ---- Lines 28a-28c: retirement exclusions.
  const pe = rules.pensionExclusion;
  const eligible = (p: PersonRole) => ageAtLeast(p, 62) || blindOrDisabled(p);
  const lineA = dollars(people.filter(eligible).reduce((s, p) => s + pension[p], 0));
  // Part-year: "Your income for the entire year must have been $150,000 or less ... If your income for the entire year is
  // $0-$100,000, prorate the maximum exclusion amount ... based on the number of months you were a New Jersey resident".
  const entire27 = py ? num(py.full['27']) : lines['27'];
  const exclProrate = py && entire27 <= pe.full.income ? monthShare : 1;
  const lineB = dollars(njPensionExclusionMax(entire27, lines['20a'], status.band, pe) * exclProrate);
  lines['28a'] = people.some(eligible) ? Math.min(lineA, lineB) : 0;
  // Worksheet D: 62 or older, line 27 not over $150,000, earned income (lines 15, 18, 21, 22) not over $3,000.
  let wsD = 0;
  // Part-year: Worksheet E instead (the maximum prorated as above; earned income for the entire year).
  if (people.some(p => ageAtLeast(p, 62)) && entire27 <= pe.limit) {
    const unused = Math.max(0, dollars(njPensionExclusionMax(entire27, lines['27'], status.band, pe) * exclProrate) - lines['28a']);
    const src = py ? py.full : lines;
    const earned = num(src['15']) + num(src['18']) + num(src['21']) + num(src['22']);
    if (unused > 0 && earned <= rules.otherRetirementEarnedLimit) wsD = unused;
  }
  const special = facts.specialExclusion ? (status.band === 'joint' || input.filingStatus === 'head_of_household' || input.filingStatus === 'qualifying_surviving_spouse' ? rules.specialExclusion.joint : rules.specialExclusion.single) : 0;
  lines['28b'] = wsD + special;
  lines['28c'] = lines['28a'] + lines['28b'];
  lines['29'] = Math.max(0, lines['27'] - lines['28c']);
  const threshold = status.band === 'joint' || input.filingStatus === 'head_of_household' || input.filingStatus === 'qualifying_surviving_spouse' ? rules.filingThreshold.joint : rules.filingThreshold.single;

  // ---- Lines 30-39: exemptions and deductions.
  const ded = panelRows(ctx, 'nj-deductions')[0] || {};
  // Part-year: "Prorate the total on line 13 for the time you were a New Jersey resident" (months / 12).
  lines['30'] = py ? dollars(lines['13'] * monthShare) : lines['13'];
  const legacyMedical = panelItems(ctx, 'nj-medical-2pct').reduce((s, p) => s + (p.rows && p.rows.length ? 0 : pos(p.amount)), 0);
  const medical = pos(input.itemizedDeductions?.medicalExpenses) + legacyMedical;
  lines['F-3'] = Math.max(0, dollars(medical - lines['29'] * rules.medicalFloor));
  lines['31'] = lines['F-3'] + dollars(pos(ded.archerMsa)) + dollars(pos(input.adjustments?.seHealthInsurance));
  lines['32'] = dollars(pos(input.adjustments?.alimonyPaid) + pos(ded.alimonyPaidNotFederal));
  lines['33'] = dollars(pos(ded.conservation));
  lines['34'] = dollars(pos(ded.healthEnterpriseZone));
  lines['35'] = dollars(pos(ded.alternativeBusiness));
  lines['36'] = Math.min(10000, dollars(pos(ded.organDonation)));
  const ca = rules.collegeAffordability;
  const caOk = lines['29'] <= ca.incomeLimit;
  const legacy529 = panelItems(ctx, 'nj-529-deduction').reduce((s, p) => s + (p.rows && p.rows.length ? 0 : pos(p.amount)), 0);
  lines['37a'] = caOk ? Math.min(ca.njbest, dollars(pos(ded.njbest) + legacy529)) : 0;
  lines['37b'] = caOk ? Math.min(ca.njclass, dollars(pos(ded.njclass))) : 0;
  lines['37c'] = caOk ? Math.min(ca.tuition, dollars(pos(ded.tuition))) : 0;
  if (!caOk && (pos(ded.njbest) + pos(ded.njclass) + pos(ded.tuition) + legacy529) > 0) notes.push('Gross income is over $200,000: the college affordability deductions (lines 37a-37c) are not allowed.');
  lines['38'] = ['30', '31', '32', '33', '34', '35', '36', '37a', '37b', '37c'].reduce((s, k) => s + lines[k], 0);
  lines['39'] = Math.max(0, lines['29'] - lines['38']);

  // ---- Lines 40a-43: property tax deduction or credit (Worksheet H), tax.
  const pt = panelRows(ctx, 'nj-property-tax')[0];
  const legacyPt = panelItems(ctx, 'nj-property-tax-deduction').reduce((s, p) => s + (p.rows && p.rows.length ? 0 : pos(p.amount)), 0);
  const sharedMfs = mfs && !!pt?.sharedHomeWithSpouse;
  let paid = 0;
  if (pt) paid = pos(pt.propertyTaxes) + pos(pt.rentPaid) * rules.propertyTax.rentShare;
  else if (legacyPt > 0) paid = legacyPt;
  else if (pos(input.itemizedDeductions?.realEstateTax) > 0) {
    paid = pos(input.itemizedDeductions?.realEstateTax);
    notes.push('Property tax deduction: the real estate taxes on your federal Schedule A were taken as the property taxes on your New Jersey main home; enter them under "NJ property tax deduction or credit" if that is not right.');
  }
  lines['40a'] = dollars(sharedMfs ? paid / 2 : paid);
  const seniorOrDisabled = people.some(p => ageAtLeast(p, 65) || blindOrDisabled(p));
  // Part-year: the filing threshold is tested on "income for the entire year (not just your period of New Jersey residency)".
  const overThreshold = (py ? num(py.full['29']) : lines['29']) > threshold;
  const ptEligible = lines['40a'] > 0 && (overThreshold || seniorOrDisabled);
  const capDed = sharedMfs ? rules.propertyTax.deductionCap / 2 : rules.propertyTax.deductionCap;
  // Part-year: "prorate the $50 ($25 ...) based on the number of months you occupied your New Jersey residence" (read here
  // as the months of residence).
  const credit = r2((sharedMfs ? rules.propertyTax.credit / 2 : rules.propertyTax.credit) * monthShare);
  lines['H-2'] = Math.min(lines['40a'], capDed);
  const taxWith = njTax(lines['39'] - lines['H-2'], status.schedule, rules);
  const taxWithout = njTax(lines['39'], status.schedule, rules);
  lines['H-7'] = taxWithout - taxWith;
  let useDeduction = false;
  // A filer at or under the threshold (65+ or disabled) gets the credit; otherwise the deduction when it saves at least
  // the credit (Worksheet H line 8). Until WP-M2, the comparison ignores the credit for taxes paid to other jurisdictions.
  if (ptEligible) useDeduction = overThreshold && lines['H-7'] >= credit;
  lines['41'] = ptEligible && useDeduction ? lines['H-2'] : 0;
  lines['56'] = ptEligible && !useDeduction ? dollars(credit) : 0;
  lines['42'] = lines['39'] - lines['41'];
  lines['43'] = njTax(lines['42'], status.schedule, rules);
  // Gross income at or under the filing threshold: "Do not complete lines 30 through 50. Continue completing the return
  // with line 51" (booklet p. 23): no tax and no property tax deduction (65+ or disabled filers may take the credit).
  if (!overThreshold) ['30', '31', '32', '33', '34', '35', '36', '37a', '37b', '37c', '38', '39', '41', '42', '43'].forEach(k => { lines[k] = 0; });

  // ---- Lines 44-54.
  // Part-year: Schedule NJ-COJ for income of the resident period taxed elsewhere is WP-M2.
  const osc = py ? { total: 0, credited: [] } : legacyOtherStateCredit(ctx, lines['43'], lines['29']);
  lines['44'] = overThreshold ? Math.min(lines['43'], dollars(osc.total)) : 0;
  lines['45'] = lines['43'] - lines['44'];
  const cr = panelRows(ctx, 'nj-credits')[0] || {};
  lines['46'] = dollars(pos(cr.shelteredWorkshop) * monthShare); // part-year: prorated by months of residence
  lines['47'] = dollars(pos(cr.goldStar));
  lines['48'] = dollars(pos(cr.organDonorEmployer));
  if (!overThreshold) { lines['46'] = 0; lines['47'] = 0; lines['48'] = 0; }
  lines['49'] = Math.min(lines['45'], lines['46'] + lines['47'] + lines['48']);
  lines['50'] = lines['45'] - lines['49'];
  const ut = panelRows(ctx, 'nj-use-tax')[0];
  let useTax = 0;
  if (ut) {
    const small = ut.useChart ? njUseTaxChart(lines['29'], rules.useTax) : Math.max(0, pos(ut.smallPurchases) * rules.useTax.rate - pos(ut.smallOtherStateTax));
    const large = Math.max(0, pos(ut.largePurchases) * rules.useTax.rate - pos(ut.largeOtherStateTax));
    useTax = dollars(small + large);
  }
  lines['51'] = useTax;
  lines['52'] = 0; // NJ-2210 interest: not figured
  lines['53c'] = dollars(pos(cr.sharedResponsibility)); // Schedule NJ-HCC: entered
  lines['54'] = lines['50'] + lines['51'] + lines['52'] + lines['53c'];

  // ---- Lines 55-65: withholding, payments and refundable credits.
  const wh = stateWithholding(ctx);
  lines['55'] = dollars(wh.amount - withheldOutside);
  const other = paymentsFromPanel(ctx, { estimated: '57', priorYearOverpayment: '57', extension: '57' });
  lines['57'] = dollars(other.reduce((s, p) => s + p.amount, 0));
  // Line 58: NJEITC, 40% of the federal EIC; or the fixed amount for a filer who meets every federal requirement but age.
  const fedEic = pos(fed.creditsCalc.eitc);
  const mfsEicOk = !mfs || !!cr.mfsEicQualifies;
  // Part-year: "prorate your federal EIC amount by the number of months you were a New Jersey resident" (and the $260 / $253).
  if (fedEic > 0 && mfsEicOk) lines['58'] = dollars(fedEic * monthShare * rules.eitc.share);
  else if (cr.eicAgeException && fed.dependentsCalc.eicChildren === 0 && !input.taxpayer?.canBeClaimedAsDependent) lines['58'] = dollars(rules.eitc.ageException * monthShare);
  else lines['58'] = 0;
  lines['59'] = 0; lines['60'] = 0; lines['61'] = 0; // excess UI/WF/SWF, DI, FLI (Form NJ-2450): WP-P1
  lines['62'] = dollars(pos(cr.woundedWarrior));
  lines['63'] = dollars(pos(cr.baitCredit));
  // Line 64: Worksheet J.
  // Part-year (lines 64, 65): "use your taxable income for the entire year when determining your eligibility. Prorate your
  // credit based on the number of months you were a New Jersey resident."
  const entire42 = py ? num(py.full['42']) : lines['42'];
  const careRow = rules.careCredit.find(r => entire42 <= r.upTo);
  lines['J-3-pct'] = careRow ? Math.round(careRow.share * 100) : 0;
  lines['64'] = careRow && (!mfs || !!cr.mfsCareQualifies) ? dollars(pos(fed.creditsCalc.childCareCredit) * careRow.share * monthShare) : 0;
  // Line 65: child tax credit for each dependent 5 or younger at year end, NJ taxable income $80,000 or less; not MFS.
  const young = fed.dependentsCalc.fromList
    ? depInfo.filter(d => (birthYear(d.dateOfBirth) ?? 0) >= year - 5).length
    : Math.floor(pos(ex.childrenFiveOrYounger));
  const ctcRow = rules.childTaxCredit.find(r => entire42 <= r.upTo);
  lines['65-count'] = young;
  lines['65'] = !mfs && ctcRow ? dollars(young * ctcRow.amount * monthShare) : 0;
  lines['66'] = ['55', '56', '57', '58', '59', '60', '61', '62', '63', '64', '65'].reduce((s, k) => s + lines[k], 0);
  lines['67'] = Math.max(0, lines['54'] - lines['66']);
  lines['68'] = Math.max(0, lines['66'] - lines['54']);
  const pay = panelRows(ctx, 'nj-payments')[0] || {};
  lines['69'] = Math.min(lines['68'], dollars(pos(pay.creditForward)));
  lines['70-77'] = dollars(pos(pay.contributions));
  lines['78'] = lines['69'] + lines['70-77'];
  lines['79'] = lines['67'] > 0 ? lines['67'] + lines['78'] : 0;
  lines['80'] = lines['68'] > 0 ? Math.max(0, lines['68'] - lines['78']) : 0;

  if ((py ? num(py.full['29']) : lines['29']) <= threshold && lines['55'] === 0 && lines['57'] === 0 && lines['58'] === 0 && lines['56'] === 0) notes.push(`New Jersey gross income is not more than $${threshold.toLocaleString('en-US')}: a return is not required (booklet p. 3).`);
  if (lines['DOP-4'] < 0) notes.push('Net loss from the disposition of property: New Jersey reports nothing on line 19, and the loss cannot be carried to another year or category.');
  if (lines['70-77'] > 0 && lines['68'] === 0) notes.push('Charitable contributions on lines 70-77 increase your balance due.');
  rules.provisional.forEach(n => notes.push(n));
  if (py) {
    lines['PY-months'] = py.months;
    notes.unshift(`Part-year resident (New Jersey ${py.info.label}): Form NJ-1040 reports the income you received while a New Jersey resident and prorates exemptions, the pension exclusion and credits by ${py.months} month${py.months === 1 ? '' : 's'} of residence (15 days or more count as a month).`);
    if (num(py.info.lines['9']?.sourced) > 0) notes.push('Income from New Jersey sources while you were a nonresident goes on Form NJ-1040NR, which is not figured yet (WP-M2).');
    if (ctx.otherStateReturns.some(r => r.stateTaxLiability > 0)) notes.push('Credit for income taxes paid to other jurisdictions (line 44, Schedule NJ-COJ) on income of the resident period is not figured for a part-year resident yet (WP-M2).');
    notes.push('Part-year: deductions on lines 31-37 and the property taxes or rent on line 40a are what you paid while a New Jersey resident; enter only those amounts.');
    if (withheldOutside > 0.5) notes.push('New Jersey tax withheld from wages of your nonresident period is left for Form NJ-1040NR (each W-2\'s withholding follows its split of wages).');
  }

  const credits: StateCredit[] = [
    { id: 'other_states', line: '44', label: 'Credit for income taxes paid to other jurisdictions (generic formula until WP-M2)', amount: lines['44'], refundable: false },
    { id: 'nj_business_credits', line: '49', label: 'Sheltered workshop, Gold Star family counseling and organ donor employer credits', amount: lines['49'], refundable: false },
    { id: 'property_tax_credit', line: '56', label: 'Property tax credit', amount: lines['56'], refundable: true },
    { id: 'eitc', line: '58', label: 'New Jersey earned income tax credit', amount: lines['58'], refundable: true },
    { id: 'wounded_warrior', line: '62', label: 'Wounded Warrior Caregivers credit', amount: lines['62'], refundable: true },
    { id: 'bait', line: '63', label: 'Pass-Through Business Alternative Income Tax credit', amount: lines['63'], refundable: true },
    { id: 'child_care', line: '64', label: 'Child and dependent care credit', amount: lines['64'], refundable: true },
    { id: 'child_tax_credit', line: '65', label: 'New Jersey child tax credit', amount: lines['65'], refundable: true },
  ].filter(c => c.amount > 0);
  const payments: StatePayment[] = [];
  if (lines['55']) payments.push({ id: 'withholding', line: '55', label: 'New Jersey income tax withheld', amount: lines['55'], sourceIds: wh.sourceIds });
  other.forEach(p => payments.push({ ...p, amount: dollars(p.amount) }));
  const otherTaxes: StateLine[] = [
    { line: '51', label: 'Use tax', amount: lines['51'] },
    { line: '53c', label: 'Shared responsibility payment', amount: lines['53c'] },
  ].filter(l => l.amount > 0);

  const step = (line: string, label: string): StateLine => ({ line, label, amount: lines[line] || 0 });
  const steps: StateLine[] = [
    step('15', 'Wages (W-2 box 16)'), step('16a', 'Taxable interest'), step('17', 'Dividends'), step('18', 'Net profits from business'),
    step('19', 'Net gains from disposition of property'), step('20a', 'Taxable pensions, annuities and IRA withdrawals'),
    step('27', 'Total income'), step('28c', 'Retirement exclusions'), step('29', 'New Jersey gross income'),
    step('38', 'Exemptions and deductions'), step('39', 'Taxable income'), step('41', 'Property tax deduction'),
    step('42', 'New Jersey taxable income'), step('43', 'Tax'), step('50', 'Balance of tax after credits'),
    step('54', 'Total tax due'), step('66', 'Withholding, credits and payments'), step('67', 'Amount you owe'), step('68', 'Overpayment'),
  ];

  return {
    filingStatus: status.code,
    filingStatusLabel: status.label,
    startingPoint: { label: 'NJ-1040 line 27: total income (categories; not federal AGI)', amount: lines['27'] },
    stateIncome: lines['29'],
    deductions: r2(lines['38'] - lines['30'] + lines['41']),
    exemptions: lines['30'],
    taxableIncome: lines['42'],
    taxBeforeCredits: lines['43'],
    credits,
    otherTaxes,
    payments,
    lines,
    steps,
    notes,
    creditedStates: osc.credited,
  };
}

/**
 * WP-M1: NJ-1040 for a part-year resident (method 'prorated_deductions'), read 2026-12-01 in the 2024 and 2025 NJ-1040
 * instructions (p. 5 "Part-Year Residents", the part-year paragraphs of lines 15-26, 28a, 28b and Worksheet E, 30-37,
 * 40a-41 and Worksheet H, 46, 55-58, 64, 65) and GIT-6 (May 2026). The return is figured twice: for the entire year (the
 * income tests: lines 27, 29, 42) and for the resident period.
 */
function computeNjPartYear(ctx: StateContext, rules: NjYearRules): StateComputation {
  const info = ctx.partYear!;
  const full = computeNj(ctx, rules);
  return computeNj(ctx, rules, { info, months: njResidentMonths(info.periods, ctx.year), full: full.lines });
}

const PANELS: StatePanelDef[] = [
  {
    key: 'nj-exemptions', section: 'adjustments', title: 'New Jersey exemptions (NJ-1040 lines 6-12)',
    officialTitle: 'NJ-1040 lines 6-12',
    shortExplanation: 'Regular, age 65 and dependent exemptions come from your household. Enter what it does not hold: disability, veteran status, a domestic partner and, if you did not list dependents, the counts.',
    ratingKey: 'adj-ira', size: 'lg',
    fields: [
      { key: 'disabled', label: 'Line 8: I am totally and permanently disabled (blindness is read from your household)', kind: 'check' },
      { key: 'spouseDisabled', label: 'Line 8: my spouse is totally and permanently disabled', kind: 'check' },
      { key: 'veteran', label: 'Line 9: I am an honorably discharged veteran', kind: 'check' },
      { key: 'spouseVeteran', label: 'Line 9: my spouse is an honorably discharged veteran', kind: 'check' },
      { key: 'domesticPartner', label: 'Line 6: registered NJ domestic partner who does not file a NJ return', kind: 'check' },
      { key: 'collegeDependents', label: 'Line 12: dependents under 22 attending college full time (only if dependents are not listed)', kind: 'number' },
      { key: 'childrenFiveOrYounger', label: 'Line 65: dependents 5 or younger (only if dependents are not listed)', kind: 'number' },
    ],
  },
  {
    key: 'nj-income-facts', section: 'other-income', title: 'New Jersey income facts',
    officialTitle: 'NJ-1040 lines 16a-17, 24-25, 28b',
    shortExplanation: 'New Jersey taxes interest from other states\' bonds but not New Jersey or U.S. obligations. Enter the parts your 1099s do not show separately, and other facts the federal return does not hold.',
    ratingKey: 'income-1099-misc', size: 'lg',
    fields: [
      { key: 'njObligationInterest', label: 'Part of 1099-INT box 8 tax-exempt interest from New Jersey obligations', kind: 'money' },
      { key: 'njExemptDividends', label: 'Part of 1099-DIV box 12 exempt-interest dividends from New Jersey obligations', kind: 'money' },
      { key: 'usObligationDividends', label: 'Part of fund dividends paid from U.S. government obligations', kind: 'money' },
      { key: 'njLotteryUnder10k', label: 'NJ lottery prizes of $10,000 or less included in W-2G amounts', kind: 'money' },
      { key: 'alimonyNotFederal', label: 'Alimony received not reported federally (divorce after 2018)', kind: 'money' },
      { key: 'specialExclusion', label: 'Line 28b Special Exclusion: neither of us will ever be eligible for Social Security or Railroad Retirement', kind: 'check' },
    ],
  },
  {
    key: 'nj-retirement', section: 'other-income', title: 'New Jersey treatment of a 1099-R',
    officialTitle: 'NJ-1040 lines 20a / 20b • Worksheets A-C',
    shortExplanation: 'New Jersey taxes pensions and IRA withdrawals only above contributions already taxed by New Jersey, and never U.S. military pensions. Enter the NJ taxable amount from Worksheet A, B or C when it differs from the federal amount.',
    ratingKey: 'income-1099-misc', size: 'lg', repeatable: true, addLabel: '+ Add 1099-R facts',
    fields: [
      { key: 'sourceId', label: '1099-R (its number in the income list)', kind: 'number' },
      { key: 'njTaxable', label: 'NJ taxable amount (empty: the federal taxable amount)', kind: 'money' },
      { key: 'military', label: 'U.S. military pension or survivor\'s benefit (not taxable)', kind: 'check' },
    ],
  },
  {
    key: 'nj-income-by-line', section: 'other-income', title: 'New Jersey income by line (NJ K-1s, estates and trusts, other)',
    officialTitle: 'NJ-1040 lines 18-26 • Schedules NJ-BUS-1, NJ-DOP, NJK-1',
    shortExplanation: 'Income the federal forms do not classify for New Jersey: NJ K-1 amounts (partnership, S corporation), estate or trust distributions, prizes and other income, each on its NJ line.',
    ratingKey: 'income-1099-misc', size: 'lg', repeatable: true, addLabel: '+ Add amount',
    fields: [
      { key: 'line', label: 'NJ-1040 line', kind: 'select', options: [['18', '18 Net profits from business'], ['19', '19 Net gains (NJ-DOP)'], ['21', '21 Partnership income'], ['22', '22 S corporation income'], ['23', '23 Rents and royalties'], ['24', '24 Gambling'], ['26', '26 Other (estates, trusts, prizes)']] },
      { key: 'amount', label: 'Amount (minus for a loss)', kind: 'signed' },
      { key: 'replacesFederalK1', label: 'These NJ K-1 amounts replace my federal K-1 amounts', kind: 'check' },
    ],
  },
  {
    key: 'nj-deductions', section: 'adjustments', title: 'New Jersey deductions (NJ-1040 lines 31-37)',
    officialTitle: 'NJ-1040 lines 31-37c',
    shortExplanation: 'Medical expenses over 2% of NJ gross income are read from your federal Schedule A entry, and the self-employed health insurance and alimony from your adjustments. Enter the other deductions here.',
    ratingKey: 'adj-ira', size: 'lg',
    fields: [
      { key: 'archerMsa', label: 'Line 31: qualified Archer MSA contributions (Form 8853)', kind: 'money' },
      { key: 'alimonyPaidNotFederal', label: 'Line 32: court-ordered alimony paid not deducted federally', kind: 'money' },
      { key: 'conservation', label: 'Line 33: qualified conservation contribution', kind: 'money' },
      { key: 'healthEnterpriseZone', label: 'Line 34: Health Enterprise Zone deduction', kind: 'money' },
      { key: 'alternativeBusiness', label: 'Line 35: alternative business calculation adjustment (NJ-BUS-2 line 11)', kind: 'money' },
      { key: 'organDonation', label: 'Line 36: organ or bone marrow donation expenses (up to $10,000)', kind: 'money' },
      { key: 'njbest', label: 'Line 37a: NJBEST contributions (up to $10,000)', kind: 'money' },
      { key: 'njclass', label: 'Line 37b: NJCLASS loan principal and interest paid (up to $2,500)', kind: 'money' },
      { key: 'tuition', label: 'Line 37c: tuition paid to a NJ institution of higher education (up to $10,000)', kind: 'money' },
    ],
  },
  {
    key: 'nj-property-tax', section: 'credits', title: 'New Jersey property tax deduction or credit',
    officialTitle: 'NJ-1040 lines 40a, 41, 56 • Worksheets G and H',
    shortExplanation: 'For your New Jersey main home: property taxes paid (your share), or rent paid (18% counts as property tax). The return takes the deduction or the $50 credit, whichever is worth more.',
    ratingKey: 'itemized-mortgage', size: 'lg',
    fields: [
      { key: 'propertyTaxes', label: 'Property taxes paid on your main home (your share; Worksheet G)', kind: 'money' },
      { key: 'rentPaid', label: 'Rent paid for your main home (your share)', kind: 'money' },
      { key: 'sharedHomeWithSpouse', label: 'Married filing separately and my spouse lived in the same main home', kind: 'check' },
    ],
  },
  {
    key: 'nj-credits', section: 'credits', title: 'Other New Jersey credits and amounts',
    officialTitle: 'NJ-1040 lines 46-48, 53c, 58, 62-64',
    shortExplanation: 'Credits from their own schedules, and the facts some credits need.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'shelteredWorkshop', label: 'Line 46: sheltered workshop tax credit', kind: 'money' },
      { key: 'goldStar', label: 'Line 47: Gold Star family counseling credit', kind: 'money' },
      { key: 'organDonorEmployer', label: 'Line 48: credit for employer of organ / bone marrow donor', kind: 'money' },
      { key: 'sharedResponsibility', label: 'Line 53c: shared responsibility payment (Schedule NJ-HCC)', kind: 'money' },
      { key: 'eicAgeException', label: 'Line 58: no qualifying child, 18 or older, and I meet every federal EIC rule except the age test', kind: 'check' },
      { key: 'mfsEicQualifies', label: 'Line 58 (married filing separately): a qualifying child lived with me over half the year and I lived apart from my spouse the last six months', kind: 'check' },
      { key: 'mfsCareQualifies', label: 'Line 64 (married filing separately): I meet the federal exception for the child care credit', kind: 'check' },
      { key: 'woundedWarrior', label: 'Line 62: Wounded Warrior Caregivers credit (Schedule NJ-WWC)', kind: 'money' },
      { key: 'baitCredit', label: 'Line 63: Pass-Through Business Alternative Income Tax credit', kind: 'money' },
    ],
  },
  {
    key: 'nj-use-tax', section: 'credits', title: 'New Jersey use tax',
    officialTitle: 'NJ-1040 line 51 • Worksheet K',
    shortExplanation: 'Use tax (6.625%) on purchases where no New Jersey sales tax was collected. Items under $1,000 each may be estimated from the chart by your gross income; items of $1,000 or more must be listed.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'useChart', label: 'Part I: estimate purchases under $1,000 from the chart', kind: 'check' },
      { key: 'smallPurchases', label: 'Line 1a: purchases under $1,000 each (if not using the chart)', kind: 'money' },
      { key: 'smallOtherStateTax', label: 'Line 1c: sales tax collected by other states on them', kind: 'money' },
      { key: 'largePurchases', label: 'Line 3a: purchases of $1,000 or more each', kind: 'money' },
      { key: 'largeOtherStateTax', label: 'Line 3c: sales tax collected by other states on them', kind: 'money' },
    ],
  },
  {
    ...paymentsPanel('NJ'),
    title: 'New Jersey estimated and other payments',
    officialTitle: 'NJ-1040 lines 57, 69-77',
    fields: [
      ...(paymentsPanel('NJ').fields || []),
      { key: 'creditForward', label: 'Line 69: part of the overpayment to credit to next year', kind: 'money' },
      { key: 'contributions', label: 'Lines 70-77: charitable fund contributions', kind: 'money' },
    ],
  },
];

export const NJ: StateModule<NjYearRules> = {
  code: 'NJ',
  name: 'New Jersey',
  forms: { resident: 'Form NJ-1040', nonresident: 'Form NJ-1040NR' },
  years: NJ_RULES,
  computeResident: computeNj,
  // WP-M1: there is no part-year form; NJ-1040 for the resident period, exemptions and credits prorated by months.
  partYear: { method: 'prorated_deductions', form: 'Form NJ-1040 (part-year resident)', compute: computeNjPartYear },
  // Pre-M2: NJ-source income less one $1,000 exemption per filer, at the schedule rates (the old table subtracted a
  // non-existent standard deduction).
  legacyNonresidentTax: (sourced, status, rules) => {
    const s = njFilingStatus(status);
    const deduction = rules.exemptions.regular * (status === 'married_joint' ? 2 : 1);
    const taxable = Math.max(0, sourced - deduction);
    return { taxable, tax: bracketTax(taxable, rules.schedules[s.schedule]), deduction };
  },
  reciprocalWith: ['PA'], // the New Jersey - Pennsylvania Reciprocal Personal Income Tax Agreement (compensation only)
  panels: PANELS,
};
