/**
 * North Dakota (WP-S4): resident Form ND-1 for tax years 2024, 2025 and 2026, line by line, with Schedule ND-1SA, the
 * net long-term capital gain exclusion worksheet and the marriage penalty credit worksheet.
 *
 * Sources, read 2026-11-30 on tax.nd.gov (sites/www/files/documents/forms/individual/):
 * - 2024 and 2025 Individual Income Tax booklets (<year>-iit/<year>-individual-income-tax-booklet.pdf): who must file
 *   (p. 4), Form ND-1 line instructions (pp. 11-16), the capital gain worksheet (p. 13), the marriage penalty credit
 *   worksheet and qualified income (pp. 14-15), the Tax Table (pp. 20-26, $50 rows to $100,000; every printed row of
 *   both years is the rate schedule at the row midpoint, rounded) and the Tax Rate Schedules (p. 27).
 * - Form ND-1 (28702-form-nd-1-<year>.pdf) and Schedule ND-1SA (28710-schedule-nd-1sa-<year>.pdf): stillborn child
 *   deduction $5,088 (2024), $5,241 (2025); organ donor expenses up to $10,000.
 * - 2026: Form ND-1ES 2026 (2025-iit/28709-form-nd-1es-2026.pdf): the 2026 Tax Rate Schedules. The 2026 Tax Table, the
 *   marriage penalty credit figures and the stillborn child deduction are not published; the 2025 ones are used (see
 *   provisional).
 * - Guidelines for Substitute and Reproduced Tax Forms (software-developer/2025-oct-sub-form-guide.pdf) and the 2D
 *   barcode specification: currency fields are rounded to the nearest whole dollar, so every line here is.
 *
 * North Dakota starts from federal taxable income (line 1b, Form 1040 line 15, entered as a negative number when the
 * federal figure is below zero). It "perpetually conforms" to federal taxable income (2025 booklet p. 2), so the federal
 * standard or itemized deduction, the QBI deduction and the Schedule 1-A deductions all reach the North Dakota return
 * through line 1b; there is no North Dakota standard deduction or exemption. Lines 2-16 add and subtract the North
 * Dakota adjustments, line 20 is the tax from the Tax Table (under $100,000) or the rate schedules, and lines 21-23 are
 * the credits.
 *
 * Left to other packages: part-year and nonresident returns (WP-M1, WP-M2: Schedule ND-1NR, line 10; the nonresident tax
 * below is the old approximation), the credit for tax paid to other states (WP-M2: line 21 uses the old generic
 * formula), Schedule ND-1FA farm income averaging and Schedule ND-1CS, the ND-1TC credits beyond a typed total,
 * Schedule ND-1UT interest (line 37), late filing penalty and interest (line 34) and the return itself (WP-O3).
 */
import type { FilingStatus, PersonRole, TaxYear } from '../types.js';
import type { StateComputation, StateContext, StateCredit, StateLine, StateModule, StatePanelDef, StatePayment, StateYearRulesBase } from './types.js';
import { dollars, legacyOtherStateCredit, num, panelRows, paymentsFromPanel, paymentsPanel, pos, stateWithholding } from './common.js';

const NDT = 'https://www.tax.nd.gov/sites/www/files/documents/forms/individual';

/** The schedule a status uses: a qualifying surviving spouse uses the married filing jointly schedule. */
type NdSchedule = 'single' | 'joint' | 'separate' | 'hoh';
type NdStatus = NdSchedule | 'qss';

/** One rate schedule: 0% to `zeroTo`, 1.95% to `midTo`, then `base` (as printed) plus 2.5% of the excess. */
export interface NdBrackets { zeroTo: number; midTo: number; base: number }

export interface NdYearRules extends StateYearRulesBase {
  schedules: Record<NdSchedule, NdBrackets>;
  rates: { mid: number; top: number };
  /** The Tax Table is used below this taxable income; its rows are this wide. */
  table: { below: number; row: number };
  /** Marriage penalty credit worksheet: line 2 threshold, line 5 test, the preprinted line 5 amount, line 13 maximum. */
  marriagePenalty: { taxableOver: number; qualifiedOver: number; line5: number; maxCredit: number };
  capitalGainPct: number;
  qualifiedDividendPct: number;
  /** College SAVE contribution deduction cap (line 12). */
  collegeSave: { other: number; joint: number };
  /** Schedule ND-1SA line 6 cap and line 8a amount per stillborn child. */
  organDonorCap: number;
  stillbornDeduction: number;
  /** Line 29 and line 33: an overpayment or tax due under this is entered as 0. */
  minimumAmount: number;
  provisional: string[];
}

const BASE = {
  rates: { mid: 0.0195, top: 0.025 }, // Tax Rate Schedules: 1.95% and 2.50%
  table: { below: 100000, row: 50 }, // line 20: Tax Table under $100,000 ("If ... $100,000 or more, use the tax rate schedule")
  capitalGainPct: 0.40, // capital gain worksheet line 8: "Multiply line 7 by 40%"
  qualifiedDividendPct: 0.40, // line 13: "multiply the qualified dividends ... by 40 percent"
  collegeSave: { other: 5000, joint: 10000 }, // line 12: "up to a maximum of $5,000 ($10,000, if married filing jointly)"
  organDonorCap: 10000, // Schedule ND-1SA line 6: "up to $10,000 of qualified expenses"
  minimumAmount: 5, // lines 29 and 33: "If less than $5.00, enter 0"
};

export const ND_RULES: Partial<Record<TaxYear, NdYearRules>> = {
  2024: {
    ...BASE,
    sources: [`${NDT}/2024-iit/2024-individual-income-tax-booklet.pdf`, `${NDT}/2024-iit/28702-form-nd-1-2024.pdf`, `${NDT}/2024-iit/28710-schedule-nd-1sa-2024.pdf`],
    // 2024 booklet p. 27, 2024 Tax Rate Schedules.
    schedules: {
      single: { zeroTo: 47150, midTo: 238200, base: 3725.48 },
      joint: { zeroTo: 78775, midTo: 289975, base: 4118.40 },
      separate: { zeroTo: 39375, midTo: 144975, base: 2059.20 },
      hoh: { zeroTo: 63175, midTo: 264100, base: 3918.04 },
    },
    // 2024 booklet p. 14: taxable income over $78,836, lower qualified income over $46,275, line 5 $14,600, line 13 $303.
    marriagePenalty: { taxableOver: 78836, qualifiedOver: 46275, line5: 14600, maxCredit: 303 },
    stillbornDeduction: 5088, // 2024 Schedule ND-1SA: "enter $5,088 on line 8a"
    provisional: [],
  },
  2025: {
    ...BASE,
    sources: [`${NDT}/2025-iit/2025-individual-income-tax-booklet.pdf`, `${NDT}/2025-iit/28702-form-nd-1-2025.pdf`, `${NDT}/2025-iit/28710-schedule-nd-1sa-2025.pdf`],
    // 2025 booklet p. 27, 2025 Tax Rate Schedules.
    schedules: {
      single: { zeroTo: 48475, midTo: 244825, base: 3828.83 },
      joint: { zeroTo: 80975, midTo: 298075, base: 4233.45 },
      separate: { zeroTo: 40475, midTo: 149025, base: 2116.73 },
      hoh: { zeroTo: 64950, midTo: 271450, base: 4026.75 },
    },
    // 2025 booklet p. 14: taxable income over $81,036, lower qualified income over $47,550, line 5 $15,750, line 13 $312.
    marriagePenalty: { taxableOver: 81036, qualifiedOver: 47550, line5: 15750, maxCredit: 312 },
    stillbornDeduction: 5241, // 2025 Schedule ND-1SA: "enter $5,241 on line 8a"
    provisional: [],
  },
  2026: {
    ...BASE,
    sources: [`${NDT}/2025-iit/28709-form-nd-1es-2026.pdf`, `${NDT}/2025-iit/2025-individual-income-tax-booklet.pdf`],
    // 2026 Form ND-1ES, page 2: 2026 Forms ND-1 and ND-EZ Tax Rate Schedules.
    schedules: {
      single: { zeroTo: 49575, midTo: 250400, base: 3916.09 },
      joint: { zeroTo: 82800, midTo: 304850, base: 4329.98 },
      separate: { zeroTo: 41400, midTo: 152425, base: 2164.99 },
      hoh: { zeroTo: 66400, midTo: 277600, base: 4118.40 },
    },
    marriagePenalty: { taxableOver: 81036, qualifiedOver: 47550, line5: 15750, maxCredit: 312 },
    stillbornDeduction: 5241,
    provisional: [
      'The 2026 Form ND-1 booklet is not published yet: the rate schedules are the 2026 ones from Form ND-1ES; the Tax Table below $100,000 is figured the way the 2024 and 2025 tables are (the schedule at the midpoint of each $50 row), and the marriage penalty credit figures and the stillborn child deduction are the 2025 ones.',
    ],
  },
};

/** The ND-1 filing status: the one used on the federal return (Item A). */
export function ndFilingStatus(status: FilingStatus): NdStatus {
  if (status === 'married_joint') return 'joint';
  if (status === 'married_separate') return 'separate';
  if (status === 'head_of_household') return 'hoh';
  if (status === 'qualifying_surviving_spouse') return 'qss';
  return 'single';
}

const scheduleOf = (s: NdStatus): NdSchedule => (s === 'qss' ? 'joint' : s);

/** The Tax Rate Schedule (unrounded), with the printed base of the 2.5% bracket. */
export function ndScheduleTax(taxable: number, schedule: NdSchedule, rules: NdYearRules): number {
  const b = rules.schedules[schedule];
  if (taxable <= b.zeroTo) return 0;
  if (taxable <= b.midTo) return (taxable - b.zeroTo) * rules.rates.mid;
  return b.base + (taxable - b.midTo) * rules.rates.top;
}

/**
 * Line 20: the Tax Table below $100,000 ("At least / But less than" rows of $50; the tax is the schedule at the row's
 * midpoint, rounded: all 2,416 printed rows of 2024 and 2025 match), the Tax Rate Schedule from $100,000.
 */
export function ndTax(taxable: number, schedule: NdSchedule, rules: NdYearRules): number {
  const x = Math.max(0, Math.round(taxable));
  if (x >= rules.table.below) return dollars(ndScheduleTax(x, schedule, rules));
  const lo = Math.floor(x / rules.table.row) * rules.table.row;
  return dollars(ndScheduleTax(lo + rules.table.row / 2, schedule, rules));
}

/**
 * Marriage penalty credit worksheet (line 22). Lines 7, 9 and 10 use the rate schedules (not the table); each is
 * rounded to whole dollars like the form's other amounts.
 */
export function ndMarriagePenaltyCredit(taxable: number, qualified: [number, number], rules: NdYearRules): Record<string, number> {
  const mp = rules.marriagePenalty;
  const W: Record<string, number> = { '1': taxable, '3a': qualified[0], '3b': qualified[1] };
  W['4'] = Math.min(W['3a'], W['3b']);
  W['14'] = 0;
  if (W['1'] <= mp.taxableOver || W['4'] <= mp.qualifiedOver) return W;
  W['5'] = mp.line5;
  W['6'] = W['4'] - W['5'];
  W['7'] = dollars(ndScheduleTax(W['6'], 'single', rules));
  W['8'] = W['1'] - W['6'];
  W['9'] = dollars(ndScheduleTax(W['8'], 'single', rules));
  W['10'] = dollars(ndScheduleTax(W['1'], 'joint', rules));
  W['11'] = W['7'] + W['9'];
  W['12'] = W['10'] - W['11'];
  W['13'] = mp.maxCredit;
  W['14'] = W['12'] > 0 ? Math.min(W['12'], W['13']) : 0;
  return W;
}

const STATUS_LABEL: Record<NdStatus, string> = {
  single: 'Single', joint: 'Married filing jointly', separate: 'Married filing separately', hoh: 'Head of household', qss: 'Qualifying surviving spouse',
};

function computeNd(ctx: StateContext, rules: NdYearRules): StateComputation {
  const fed = ctx.federal;
  const input = ctx.input;
  const status = ndFilingStatus(input.filingStatus);
  const joint = status === 'joint';
  const notes: string[] = [];
  const lines: Record<string, number> = {};
  const sources = input.otherIncome?.sources || [];
  const facts = panelRows(ctx, 'nd-income-facts')[0] || {};
  const sa = panelRows(ctx, 'nd-adjustments')[0] || {};
  const retire = panelRows(ctx, 'nd-retirement');

  // ---- Lines 1a, 1b: federal AGI and federal taxable income (Form 1040 line 15, negative when it figures below zero).
  const agi = num(fed.agiCalc.result);
  lines['1a'] = dollars(Math.max(0, agi));
  const fedDeductions = fed.deductionLines?.['14'];
  lines['1b'] = fedDeductions !== undefined ? dollars(agi - num(fedDeductions)) : dollars(num(fed.taxableIncomeCalc.result));

  // ---- Additions: line 2 (Schedules ND-1PG / ND-1QEC), line 3 (Schedule ND-1SA lines 1-3).
  lines['2'] = dollars(pos(sa.plannedGiftAdjustment));
  const SA: Record<string, number> = {};
  SA['1'] = dollars(pos(sa.lumpSum4972));
  SA['2'] = dollars(pos(sa.sCorpLoss));
  SA['3'] = SA['1'] + SA['2'];
  lines['3'] = SA['3'];
  lines['4a'] = lines['2'] + lines['3'];
  lines['4b'] = lines['1b'] + lines['4a'];

  // ---- Subtractions.
  // Line 5: U.S. obligation interest (1099-INT box 3 less its bond premium) and other exempt U.S. interest typed.
  let usInt = 0;
  sources.forEach(s => { if (s.type === '1099-INT') usInt += Math.max(0, pos(s.treasuryInterest) - pos(s.treasuryBondPremium)); });
  lines['5'] = dollars(usInt + pos(facts.usObligationOther));
  // Line 6: worksheet; Schedule D lines 15 and 16 (capital gain distributions alone reach both lines in the federal
  // result), less the part entered on lines 7 or 16, times 40%.
  const sd = fed.scheduleD?.lines || {};
  const CG: Record<string, number> = {};
  CG['1'] = dollars(num(sd['15']));
  CG['2'] = dollars(num(sd['16']));
  CG['3'] = CG['1'] > 0 && CG['2'] > 0 ? Math.min(CG['1'], CG['2']) : 0;
  CG['5'] = CG['3'];
  CG['6'] = Math.min(CG['5'], dollars(pos(facts.capitalGainInLines7or16)));
  CG['7'] = CG['5'] - CG['6'];
  CG['8'] = dollars(CG['7'] * rules.capitalGainPct);
  lines['6'] = CG['8'];
  lines['7'] = dollars(pos(facts.nativeAmericanIncome));
  // Lines 8, 9, 14: 1099-Rs the user marks (Railroad Retirement Board, licensed peace officer, military retirement).
  const markedBy = (kind: string, who?: PersonRole) => (fed.retirementDistributions || []).reduce((s, d) => {
    if (d.line === 'none' || (who && d.owner !== who)) return s;
    const row = retire.find(r => String(r.sourceId) === String(d.id));
    return row && String(row.kind || 'taxable') === kind ? s + pos(d.taxable) : s;
  }, 0);
  // Line 15 / line 8: taxable Social Security (Form 1040 line 6b) split by the gross RRB-1099 tier 1 benefits over all
  // benefits entered (booklet: "multiplying the amount from ... line 6b, by a ratio equal to the gross amount of each
  // type of benefit divided by the gross amount of both benefits combined").
  const ssTaxable = pos(fed.socialSecurity?.taxable);
  const ssGross = sources.filter(s => s.type === 'SSA-1099').reduce((t, s) => t + pos(s.amount), 0);
  const tier1Gross = Math.min(ssGross, pos(facts.rrbTier1Benefits));
  const tier1Taxable = ssGross > 0 ? ssTaxable * tier1Gross / ssGross : 0;
  lines['8'] = dollars(markedBy('rrb') + tier1Taxable + pos(facts.rrbOtherTaxable));
  lines['9'] = dollars(markedBy('peace_officer'));
  lines['10'] = 0; // nonresident only (Servicemembers Civil Relief Act)
  lines['11'] = dollars(pos(facts.militaryPay));
  lines['12'] = dollars(Math.min(pos(facts.collegeSaveContributions), joint ? rules.collegeSave.joint : rules.collegeSave.other));
  lines['13'] = dollars(pos((fed.incomeLines || {})['3a']) * rules.qualifiedDividendPct);
  lines['14'] = dollars(markedBy('military'));
  lines['15'] = dollars(ssTaxable - tier1Taxable);
  // Line 16: Schedule ND-1SA lines 4-11.
  SA['4'] = dollars(pos(sa.renaissanceZone));
  SA['5'] = dollars(pos(sa.newBusiness));
  SA['6'] = dollars(Math.min(rules.organDonorCap, pos(sa.organDonorExpenses)));
  SA['7'] = dollars(pos(sa.workforceRecruitment));
  SA['8a'] = Math.floor(pos(sa.stillbornChildren)) * rules.stillbornDeduction;
  SA['9'] = dollars(pos(sa.collegeReimbursement));
  SA['10'] = dollars(pos(sa.sCorpIncome));
  SA['11'] = SA['4'] + SA['5'] + SA['6'] + SA['7'] + SA['8a'] + SA['9'] + SA['10'];
  lines['16'] = SA['11'];
  lines['17'] = ['5', '6', '7', '8', '9', '10', '11', '12', '13', '14', '15', '16'].reduce((s, l) => s + lines[l], 0);
  lines['18'] = Math.max(0, lines['4b'] - lines['17']);
  lines['19'] = lines['18'];

  // ---- Line 20: tax.
  lines['20'] = ndTax(lines['19'], scheduleOf(status), rules);

  // ---- Credits.
  const osc = legacyOtherStateCredit(ctx, lines['20'], Math.max(0, lines['1a']));
  lines['21'] = Math.min(lines['20'], dollars(osc.total));
  // Line 22: qualified income of each spouse: wages (Form 1040 line 1z), net self-employment income (Schedule SE line 3)
  // less the deduction for half of self-employment tax, taxable IRAs, pensions and Social Security (lines 4b, 5b, 6b),
  // reduced by the amounts on ND-1 lines 8 and 15. The Social Security part and its line 8 / 15 reduction cancel, so it
  // is left out; the Railroad Retirement 1099-Rs on line 8 are taken off their owner's income.
  let MP: Record<string, number> = {};
  if (joint) {
    const se = fed.otherTaxesCalc.scheduleSE || {};
    const qualified = (who: PersonRole) => {
      const sch = se[who] || {};
      const ret = (fed.retirementDistributions || []).filter(d => d.owner === who && d.line !== 'none').reduce((s, d) => s + pos(d.taxable), 0);
      return dollars(pos(fed.personIncome?.[who]?.wages) + num(sch['3']) - num(sch['13']) + ret - markedBy('rrb', who));
    };
    MP = ndMarriagePenaltyCredit(lines['18'], [qualified('taxpayer'), qualified('spouse')], rules);
  }
  lines['22'] = MP['14'] || 0;
  const cr = panelRows(ctx, 'nd-credits')[0] || {};
  lines['23'] = dollars(pos(cr.otherCredits));
  lines['24'] = lines['21'] + lines['22'] + lines['23'];
  lines['25'] = Math.max(0, lines['20'] - lines['24']);

  // ---- Payments and the bottom line.
  const wh = stateWithholding(ctx);
  lines['26'] = dollars(wh.amount);
  const paid = paymentsFromPanel(ctx, { estimated: '27', priorYearOverpayment: '27', extension: '27' });
  lines['27'] = dollars(paid.reduce((s, p) => s + p.amount, 0));
  lines['28'] = lines['26'] + lines['27'];
  const over = Math.max(0, lines['28'] - lines['25']);
  const due = Math.max(0, lines['25'] - lines['28']);
  lines['29'] = over < rules.minimumAmount ? 0 : over;
  const pay = panelRows(ctx, 'nd-payments')[0] || {};
  let left = lines['29'];
  const take = (v: unknown) => { const x = Math.min(left, dollars(pos(v))); left -= x; return x; };
  lines['30'] = take(pay.creditForward);
  lines['31'] = take(pay.contributions);
  const refund = lines['29'] - lines['30'] - lines['31'];
  lines['32'] = refund < rules.minimumAmount ? 0 : refund;
  lines['33'] = due < rules.minimumAmount ? 0 : due;
  lines['35'] = lines['33'] > 0 ? dollars(pos(pay.contributionsWithTaxDue)) : 0;
  lines['36'] = lines['33'] + lines['35'];
  if (over > 0 && over < rules.minimumAmount) notes.push('An overpayment under $5 is not refunded (Form ND-1 line 29).');
  if (due > 0 && due < rules.minimumAmount) notes.push('A tax due under $5 does not have to be paid (Form ND-1 line 33).');
  if (lines['25'] - lines['26'] >= 1000) notes.push('Your North Dakota tax less withholding is $1,000 or more: interest on underpaid estimated tax may apply (Schedule ND-1UT, line 37), not figured here.');

  // ---- Notes.
  if (lines['1b'] < 0) notes.push('Federal taxable income figures below zero: Form ND-1 line 1b takes the negative number (booklet, line 1b).');
  if (input.filingStatus === 'qualifying_surviving_spouse') notes.push('Qualifying surviving spouse uses the married filing jointly tax table and rate schedule (booklet p. 27).');
  if (num(fed.taxableIncomeCalc.result) <= 0 && lines['26'] === 0) notes.push('A North Dakota resident must file only if a federal return is required (booklet p. 4).');
  if (pos(sa.farmIncomeAveraging)) notes.push('Farm income averaging (Schedule ND-1FA) may lower the line 20 tax; it is not figured here.');
  rules.provisional.forEach(n => notes.push(n));

  const nonref = (id: string, line: string, label: string, amount: number): StateCredit => ({ id, line, label, amount, refundable: false });
  const credits: StateCredit[] = [
    nonref('other_states', '21', 'Credit for income tax paid to another state (generic formula until WP-M2)', lines['21']),
    nonref('marriage_penalty', '22', 'Marriage penalty credit', lines['22']),
    nonref('other_credits', '23', 'Other credits (Schedule ND-1TC)', lines['23']),
  ].filter(c => c.amount > 0);
  const payments: StatePayment[] = [];
  if (lines['26'] > 0) payments.push({ id: 'withholding', line: '26', label: 'North Dakota income tax withheld', amount: lines['26'], sourceIds: wh.sourceIds });
  paid.forEach(p => payments.push({ ...p, amount: dollars(p.amount) }));

  const step = (line: string, label: string): StateLine => ({ line, label, amount: lines[line] || 0 });
  const steps: StateLine[] = [
    step('1a', 'Federal adjusted gross income'), step('1b', 'Federal taxable income'), step('4a', 'Total additions'),
    step('5', 'Interest from U.S. obligations'), step('6', 'Net long-term capital gain exclusion'), step('8', 'Railroad Retirement Board benefits'),
    step('11', 'Military pay exclusion'), step('12', 'College SAVE deduction'), step('13', 'Qualified dividend exclusion'),
    step('14', 'Military retirement benefit exclusion'), step('15', 'Social Security benefit exclusion'), step('16', 'Other subtractions (Schedule ND-1SA)'),
    step('17', 'Total subtractions'), step('18', 'North Dakota taxable income'), step('20', 'Tax'),
    step('21', 'Credit for tax paid to another state'), step('22', 'Marriage penalty credit'), step('23', 'Other credits'),
    step('25', 'Net tax liability'), step('28', 'Total payments'), step('32', 'Refund'), step('36', 'Balance due'),
  ];

  const prefix = (p: string, o: Record<string, number>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [`${p}-${k}`, v]));
  return {
    filingStatus: status,
    filingStatusLabel: STATUS_LABEL[status],
    startingPoint: { label: 'ND-1 line 1b: federal taxable income', amount: lines['1b'] },
    stateIncome: lines['4b'] - lines['17'],
    deductions: 0,
    exemptions: 0,
    taxableIncome: lines['18'],
    taxBeforeCredits: lines['20'],
    credits,
    otherTaxes: [],
    payments,
    lines: Object.assign(lines, prefix('SA', SA), prefix('CG', CG), prefix('MP', MP)),
    steps,
    notes,
    creditedStates: osc.credited,
  };
}

const PANELS: StatePanelDef[] = [
  {
    key: 'nd-retirement', section: 'adjustments', title: 'North Dakota retirement exclusions',
    officialTitle: 'Form ND-1 lines 8, 9 and 14',
    shortExplanation: 'North Dakota subtracts taxable military retirement pay, Railroad Retirement Board benefits and the retirement benefits of a licensed peace officer (20 years of service or retired disabled). Other pensions and IRAs stay taxable. Mark each 1099-R that qualifies.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add 1099-R',
    fields: [
      { key: 'sourceId', label: '1099-R (its number in the income list)', kind: 'number' },
      { key: 'kind', label: 'North Dakota treatment', kind: 'select', options: [['taxable', 'Taxable'], ['military', 'Military retirement (line 14)'], ['rrb', 'U.S. Railroad Retirement Board (line 8)'], ['peace_officer', 'Licensed peace officer retirement (line 9)']] },
    ],
  },
  {
    key: 'nd-income-facts', section: 'adjustments', title: 'North Dakota income facts',
    officialTitle: 'Form ND-1 lines 5-15',
    shortExplanation: 'U.S. Treasury interest (1099-INT box 3), 40% of long-term capital gains and qualified dividends, and taxable Social Security are subtracted for you. Enter the facts below only when they apply.',
    ratingKey: 'income-1099-misc', size: 'lg',
    fields: [
      { key: 'usObligationOther', label: 'Line 5: other U.S. obligation interest in federal income (e.g. fund dividends from Treasuries)', kind: 'money' },
      { key: 'militaryPay', label: 'Line 11: military pay (active, reserve, National Guard) in federal taxable income', kind: 'money' },
      { key: 'collegeSaveContributions', label: 'Line 12: contributions to a North Dakota College SAVE account this year', kind: 'money' },
      { key: 'rrbTier1Benefits', label: 'Line 8: gross RRB-1099 tier 1 benefits included in your Social Security entries', kind: 'money' },
      { key: 'rrbOtherTaxable', label: 'Line 8: taxable Railroad Retirement Board unemployment or sick pay', kind: 'money' },
      { key: 'nativeAmericanIncome', label: 'Line 7: income of an enrolled tribal member from sources on a North Dakota reservation', kind: 'money' },
      { key: 'capitalGainInLines7or16', label: 'Capital gain worksheet line 6: long-term gain included on line 7 or 16', kind: 'money' },
    ],
  },
  {
    key: 'nd-adjustments', section: 'adjustments', title: 'North Dakota statutory adjustments (Schedule ND-1SA)',
    officialTitle: 'Form ND-1 lines 2, 3 and 16 • Schedule ND-1SA',
    shortExplanation: 'Additions: the lump sum distribution taxed on federal Form 4972 and S corporation adjustments. Subtractions: renaissance zone and new business exemptions, organ donor expenses up to $10,000, the stillborn child deduction and others.',
    ratingKey: 'adj-ira', size: 'lg',
    fields: [
      { key: 'plannedGiftAdjustment', label: 'Line 2: planned gift or endowment credit adjustment (Schedule ND-1PG line 15 / ND-1QEC line 16)', kind: 'money' },
      { key: 'lumpSum4972', label: 'ND-1SA line 1: lump sum distribution (Form 4972 line 6 plus line 10)', kind: 'money' },
      { key: 'sCorpLoss', label: 'ND-1SA line 2: loss from an S corporation taxed as a C corporation', kind: 'money' },
      { key: 'renaissanceZone', label: 'ND-1SA line 4: renaissance zone income exemption (Schedule RZ)', kind: 'money' },
      { key: 'newBusiness', label: 'ND-1SA line 5: new or expanding business income exemption', kind: 'money' },
      { key: 'organDonorExpenses', label: 'ND-1SA line 6: human organ donor expenses', kind: 'money' },
      { key: 'workforceRecruitment', label: 'ND-1SA line 7: employee workforce recruitment exclusion', kind: 'money' },
      { key: 'stillbornChildren', label: 'ND-1SA line 8: stillborn children with a North Dakota fetal death record', kind: 'number' },
      { key: 'collegeReimbursement', label: 'ND-1SA line 9: employer reimbursement of college expenses in W-2 box 1', kind: 'money' },
      { key: 'sCorpIncome', label: 'ND-1SA line 10: income from an S corporation taxed as a C corporation', kind: 'money' },
      { key: 'farmIncomeAveraging', label: 'You have farm income averaged on federal Schedule J', kind: 'check' },
    ],
  },
  {
    key: 'nd-credits', section: 'credits', title: 'North Dakota other credits (Schedule ND-1TC)',
    officialTitle: 'Form ND-1 line 23',
    shortExplanation: 'The marriage penalty credit is figured for you. Enter the total credits from Schedule ND-1TC (planned gift, endowment, private school, family member care, adoption and others).',
    ratingKey: 'credits-other-dependents', size: 'sm',
    fields: [{ key: 'otherCredits', label: 'Total credits from Schedule ND-1TC', kind: 'money' }],
  },
  {
    ...paymentsPanel('ND'),
    key: 'nd-payments',
    title: 'North Dakota estimated and other payments',
    officialTitle: 'Form ND-1 lines 27, 30, 31 and 35',
    fields: [
      ...(paymentsPanel('ND').fields || []),
      { key: 'creditForward', label: 'Line 30: part of the overpayment to apply to 2026 estimated tax', kind: 'money' },
      { key: 'contributions', label: 'Line 31: voluntary contributions from the overpayment', kind: 'money' },
      { key: 'contributionsWithTaxDue', label: 'Line 35: voluntary contributions paid with a balance due', kind: 'money' },
    ],
  },
];

export const ND: StateModule<NdYearRules> = {
  code: 'ND',
  name: 'North Dakota',
  forms: { resident: 'Form ND-1', nonresident: 'Form ND-1 (Schedule ND-1NR)' },
  years: ND_RULES,
  computeResident: computeNd,
  // Pre-M2: North Dakota-source income less the old table's fixed standard deduction, on the year's rate schedule.
  legacyNonresidentTax: (sourced, status, rules) => {
    const s = scheduleOf(ndFilingStatus(status));
    const deduction = { single: 14600, joint: 29200, separate: 14600, hoh: 21900 }[s];
    const taxable = Math.max(0, sourced - deduction);
    return { taxable, tax: ndScheduleTax(taxable, s, rules), deduction };
  },
  // Reciprocal agreements with Minnesota and Montana (Form NDW-R).
  reciprocalWith: ['MN', 'MT'],
  panels: PANELS,
};
