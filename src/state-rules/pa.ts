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
 * Left to other packages: part-year and nonresident returns (WP-M1, WP-M2: the nonresident tax below is the old
 * approximation), the resident credit on Schedule G-L (WP-M2: line 22 uses the old generic formula), local taxes
 * (WP-L2: W-2 box 19 is copied, as before, and kept out of the PA refund), the return itself (WP-O3).
 */
import type { FilingStatus, IncomeSource, PersonRole, TaxYear } from '../types.js';
import type { StateComputation, StateContext, StateCredit, StateLine, StateModule, StatePanelDef, StatePayment, StateYearRulesBase } from './types.js';
import { dollars, legacyOtherStateCredit, localWithholding, num, panelItems, panelRows, panelSum, paymentsFromPanel, paymentsPanel, pos, r2, stateWithholding } from './common.js';
import { w2Box12Entries } from '../income-docs.js';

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
    provisional: [
      'The 2026 PA-40 and its schedules are not published yet: the 529 limit ($19,000), the student loan interest cap, the Schedule SP and Schedule DC tables and the use tax table are the 2025 figures.',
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

type Classes = { comp: number; ue: number; interest: number; dividends: number; business: number; gains: number; rents: number; estate: number; gambling: number };
const emptyClasses = (): Classes => ({ comp: 0, ue: 0, interest: 0, dividends: 0, business: 0, gains: 0, rents: 0, estate: 0, gambling: 0 });

/** The W-2 box 12 codes for employee deferrals that PA taxes as compensation (booklet p. 12, "Contributions"). */
const PA_TAXED_DEFERRAL_CODES = ['D', 'E', 'F', 'G', 'H', 'S'];

/**
 * PA treatment of one Form 1099-R (booklet pp. 12-14, 1099-R Filing Tips). Returns the part that is compensation
 * (line 1a), the part that is interest (Schedule A line 11), and the box 1 amount that is Schedule SP line 4 income.
 */
export function pa1099R(src: IncomeSource, facts: { paBasis?: number; eligiblePlanRetired?: boolean; paPublicSystem?: boolean }): { comp: number; interest: number; spInsurance: number; note: string } {
  const gross = pos(src.grossDistribution ?? src.amount);
  const taxableFed = pos(src.amount);
  const codes = String(src.distributionCode || '').toUpperCase().replace(/[^0-9A-Z]/g, '').split('');
  const has = (c: string) => codes.includes(c);
  const spInsurance = has('4') ? gross : 0;
  // Tip 3: SERS, PSERS, PMRS and the U.S. Civil Service disability plan are never taxable.
  if (facts.paPublicSystem) return { comp: 0, interest: 0, spInsurance, note: 'PA public retirement system: not taxable' };
  // Codes 3D, 4D and 7D, or D with any code: an annuity, taxable as interest to the extent taxable federally (tip 5).
  if (has('D')) return { comp: 0, interest: taxableFed, spInsurance, note: 'Annuity (code D): interest to the extent federally taxable' };
  // Codes G and H: rollovers, not taxable. A 60-day rollover of the whole distribution is not taxable either.
  if (has('G') || has('H')) return { comp: 0, interest: 0, spInsurance, note: 'Rollover: not taxable' };
  const rolled = pos(src.rolledOver);
  if (rolled > 0 && rolled >= gross) return { comp: 0, interest: 0, spInsurance, note: 'Rolled over in full: not taxable' };
  // Codes 3, 4, 6 and 7 (tip 11), and Q (qualified Roth distribution, age 59 1/2 or older): not taxable.
  if (has('3') || has('4') || has('6') || has('7') || has('Q')) return { comp: 0, interest: 0, spInsurance, note: 'Retirement, death or disability distribution: not taxable' };
  // Codes 1, 2, J and the rest: taxable to the extent the distribution exceeds the PA basis (cost recovery, tip 1), unless
  // code 2 from an eligible employer plan after retiring under its conditions (tip 2).
  if (has('2') && facts.eligiblePlanRetired) return { comp: 0, interest: 0, spInsurance, note: 'Eligible employer plan after retirement: not taxable' };
  const basis = facts.paBasis !== undefined ? pos(facts.paBasis) : pos(src.employeeContributions);
  const notRolled = Math.max(0, gross - rolled);
  return { comp: Math.max(0, notRolled - basis), interest: 0, spInsurance, note: `Cost recovery: ${notRolled} less PA basis ${basis}` };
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

function computePa(ctx: StateContext, rules: PaYearRules): StateComputation {
  const fedStatus = ctx.input.filingStatus;
  const joint = isJointPa(fedStatus);
  const status = paFilingStatus(fedStatus);
  const people: PersonRole[] = joint ? ['taxpayer', 'spouse'] : ['taxpayer'];
  const ownerOf = (x: { owner?: PersonRole }): PersonRole => (joint && x.owner === 'spouse' ? 'spouse' : 'taxpayer');
  const c: Record<PersonRole, Classes> = { taxpayer: emptyClasses(), spouse: emptyClasses() };
  const notes: string[] = [];
  const sp = { nontaxableInterest: 0, insurance: 0 };

  // ---- Line 1a: compensation. A W-2 with a PA state line: box 16 (booklet p. 10, "The amount your employer reports in
  // Box 16 ... usually shows your PA-taxable compensation"). A W-2 with no PA line: box 1 plus the employee deferrals
  // PA taxes (the W-2 RW reconciliation, simplified).
  (ctx.input.w2s || []).forEach(w => {
    const who = ownerOf(w);
    const paLines = (w.states || []).filter(s => (s.state || '').toUpperCase().trim() === 'PA');
    if (paLines.length) c[who].comp += paLines.reduce((s, l) => s + num(l.stateWages), 0);
    else {
      const deferrals = w2Box12Entries(w).filter(e => PA_TAXED_DEFERRAL_CODES.includes(e.code)).reduce((s, e) => s + e.amount, 0);
      c[who].comp += num(w.box1) + deferrals;
      if (num(w.box1) > 0) notes.push(`W-2 from ${w.employer || 'an employer'} has no PA wages in box 16: PA compensation taken as box 1 plus elective deferrals (complete the PA-40 W-2 RW to confirm).`);
    }
  });

  // ---- Other income documents.
  const retireFacts = panelRows(ctx, 'pa-retirement');
  const sources = ctx.input.otherIncome?.sources || [];
  let pooledExpenses = pos(ctx.input.otherIncome?.scheduleCExpenses);
  const businessIds = new Set((ctx.input.otherIncome?.scheduleCBusinesses || []).map(b => Number(b.id)));
  const useRk1Only = panelItems(ctx, 'pa-income-by-class').some(p => (p.rows || []).some(r => r.replacesFederalK1));
  sources.forEach((s, i) => {
    const who = ownerOf(s);
    const amt = num(s.amount);
    switch (s.type) {
      case '1099-INT': {
        // Box 1 less accrued interest paid and the nominee part, plus box 8 (obligations of other states are taxable:
        // booklet p. 14). Box 3 (U.S. obligations) is exempt and is Schedule SP eligibility income. The early withdrawal
        // penalty offsets only that account's interest; any excess is a Schedule D loss (booklet p. 15).
        const interest = Math.max(0, amt - pos(s.accruedInterestPaid) - pos(s.nomineeAmount)) + pos(s.taxExemptInterest);
        const penalty = pos(s.earlyWithdrawalPenalty);
        c[who].interest += Math.max(0, interest - penalty);
        if (penalty > interest) c[who].gains -= penalty - interest;
        sp.nontaxableInterest += pos(s.treasuryInterest);
        break;
      }
      case '1099-DIV':
        // Box 1a, box 2a capital gain distributions (booklet p. 15) and box 12 exempt-interest dividends (taxable unless
        // from PA obligations; Schedule SP line 2 counts "exempt-interest dividends included in Line 3 of PA Schedule B").
        c[who].dividends += Math.max(0, amt - pos(s.nomineeAmount)) + pos(s.capitalGainDistributions) + pos(s.exemptInterestDividends);
        break;
      case '1099-R': {
        const facts = retireFacts.find(r => String(r.sourceId) === String(s.id)) || {};
        const r = pa1099R(s, { paBasis: facts.paBasis === undefined || facts.paBasis === '' ? undefined : num(facts.paBasis), eligiblePlanRetired: !!facts.eligiblePlanRetired, paPublicSystem: !!facts.paPublicSystem });
        c[who].comp += r.comp;
        c[who].interest += r.interest;
        sp.insurance += r.spInsurance;
        break;
      }
      case '1099-NEC': case '1099-K': case 'Schedule F': {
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

  // Schedule C businesses (federal net profit or loss, per owner).
  (ctx.federal.scheduleC || []).forEach(b => { if (!b.statutoryEmployee) c[ownerOf(b)].business += num(b.netProfit); });
  // Sales (Form 8949 rows) and gains typed as totals: PA has no short/long distinction, no $3,000 limit, no carryover.
  (ctx.input.otherIncome?.capitalSales || []).forEach(sale => {
    c[ownerOf(sale)].gains += num(sale.proceeds) - num(sale.costBasis) + num(sale.adjustmentAmount) + pos(sale.washSaleLossDisallowed);
  });
  const cg = ctx.input.otherIncome?.capitalGains;
  if (cg) c.taxpayer.gains += num(cg.shortTerm) + num(cg.longTerm);
  // Rents: the federal Schedule E before the passive loss limit (PA reports a passive loss in full, booklet p. 19).
  if (ctx.federal.scheduleECalc && (ctx.federal.scheduleECalc.grossRents || ctx.federal.scheduleECalc.netBeforePal)) c.taxpayer.rents += num(ctx.federal.scheduleECalc.netBeforePal);
  // Gambling: winnings less the cost of wagers, never below zero for a person (Schedule T).
  const gamblingCosts = pos(ctx.input.itemizedDeductions?.gamblingLosses);
  c.taxpayer.gambling = Math.max(0, c.taxpayer.gambling - gamblingCosts);
  // PA income by class (PA Schedule RK-1 / NRK-1 amounts, estate or trust income, and other income).
  panelRows(ctx, 'pa-income-by-class').forEach(r => {
    const who: PersonRole = joint && r.owner === 'spouse' ? 'spouse' : 'taxpayer';
    const key = String(r.incomeClass || 'business') as keyof Classes;
    if (key in c[who]) c[who][key] += num(r.amount);
  });
  // Schedule UE (line 1b), per person.
  panelItems(ctx, 'pa-ue-expenses').forEach(p => {
    if (p.rows && p.rows.length) p.rows.forEach(r => { c[joint && r.owner === 'spouse' ? 'spouse' : 'taxpayer'].ue += pos(r.amount); });
    else c.taxpayer.ue += pos(p.amount);
  });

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
      if (!hsaAccounts.some(a => ownerOf(a) === p)) return;
      const f = hsaForms[idx++];
      if (f) schedO[p] += dollars(f.deduction);
    });
  } else schedO.taxpayer += dollars(pos(ctx.federal.schedule1Adjustments?.hsa?.deduction));
  panelRows(ctx, 'pa-msa').forEach(r => { schedO[joint && r.owner === 'spouse' ? 'spouse' : 'taxpayer'] += dollars(pos(r.amount)); });
  // Student loan interest (2025 on, Schedule O line 7): the amount allowed federally, up to the cap. The federal amount
  // is one figure for the return; it is the taxpayer's.
  if (rules.studentLoanInterestMax !== null) {
    schedO.taxpayer += Math.min(rules.studentLoanInterestMax, dollars(pos(ctx.federal.schedule1Adjustments?.studentLoanInterest)));
  }
  lines['10'] = people.reduce((s, p) => s + Math.min(schedO[p], per[p]['9']), 0);
  lines['11'] = lines['9'] - lines['10'];
  lines['12'] = dollars(lines['11'] * rules.rate);

  // ---- Payments, lines 13 to 18.
  const wh = stateWithholding(ctx);
  lines['13'] = dollars(wh.amount);
  const other = paymentsFromPanel(ctx, { priorYearOverpayment: '14', estimated: '15', extension: '16' });
  lines['14'] = dollars(other.find(p => p.id === 'prior_year_overpayment')?.amount || 0);
  lines['15'] = dollars(other.find(p => p.id === 'estimated')?.amount || 0);
  lines['16'] = dollars(other.find(p => p.id === 'extension')?.amount || 0);
  lines['17'] = 0; // nonresidents only (WP-M2)
  lines['18'] = lines['14'] + lines['15'] + lines['16'] + lines['17'];

  // ---- Line 22: resident credit. Until WP-M2 implements PA Schedule G-L, the old generic formula.
  const osc = legacyOtherStateCredit(ctx, lines['12'], lines['11']);
  lines['22'] = Math.min(lines['12'], dollars(osc.total));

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
  spLines['1'] = lines['9'];
  spLines['2'] = dollars(sp.nontaxableInterest + pos(spPanel.nontaxableInterestGains));
  spLines['3'] = dollars(pos(ctx.input.otherIncome?.alimonyReceived) + pos(spPanel.alimony));
  spLines['4'] = dollars(sp.insurance + pos(spPanel.insuranceInheritances));
  spLines['5'] = dollars(pos(spPanel.gifts));
  spLines['6'] = 0; // part-year and nonresidents only (WP-M1)
  spLines['7'] = dollars(pos(spPanel.nontaxableMilitary));
  spLines['8'] = dollars(pos(spPanel.residenceGainExcluded));
  spLines['9'] = dollars(pos(spPanel.educationalAssistance));
  spLines['10'] = dollars(pos(spPanel.otherSupport));
  // Married filing separately: joint eligibility income (Columns B and C), so the spouse's is added.
  const spouseEligibility = status.code === 'M' ? dollars(pos(spPanel.spouseEligibilityIncome)) : 0;
  spLines['11'] = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'].reduce((s, k) => s + spLines[k], 0) + spouseEligibility;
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

  // ---- Line 23: Schedule OC (restricted credits, typed) and Schedule DC (refundable).
  const oc = dollars(panelSum(ctx, 'pa-schedule-oc'));
  const fed9a = pos(ctx.federal.creditsCalc.form2441?.['9a']);
  const careCount = ctx.federal.dependentsCalc.careQualifyingPersons;
  const cap = careCount >= 2 ? (lines['9'] <= rules.careCreditCap.incomeLimit ? rules.careCreditCap.atOrBelow[1] : rules.careCreditCap.above[1])
    : (lines['9'] <= rules.careCreditCap.incomeLimit ? rules.careCreditCap.atOrBelow[0] : rules.careCreditCap.above[0]);
  const dc = careCount > 0 ? Math.min(dollars(fed9a), cap) : 0;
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
  lines['30'] = lines['29'] - forward;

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
    { id: 'other_states', line: '22', label: 'Resident credit (Schedule G-L; generic formula until WP-M2)', amount: lines['22'], refundable: false },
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

  const local = localWithholding(ctx);
  return {
    filingStatus: status.code,
    filingStatusLabel: status.label,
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
    localTax: local > 0 ? { liability: local, withheld: local, label: 'PA local tax (copied from W-2 box 19; local returns are WP-L2)' } : undefined,
  };
}

const PANELS: StatePanelDef[] = [
  {
    key: 'pa-income-by-class', section: 'other-income', title: 'PA income by class (RK-1, NRK-1, estate or trust, other)',
    officialTitle: 'PA-40 lines 1a-8 • PA Schedules RK-1, NRK-1, J',
    shortExplanation: 'Income the federal forms do not classify for PA: amounts from PA Schedules RK-1 / NRK-1, estate or trust income (Schedule J), and other income, each in its PA class.',
    ratingKey: 'income-1099-misc', size: 'lg', repeatable: true, addLabel: '+ Add amount',
    fields: [
      { key: 'owner', label: 'Whose', kind: 'select', options: [['taxpayer', 'Taxpayer'], ['spouse', 'Spouse']] },
      { key: 'incomeClass', label: 'PA income class', kind: 'select', options: [['comp', 'Line 1a Compensation'], ['interest', 'Line 2 Interest'], ['dividends', 'Line 3 Dividends'], ['business', 'Line 4 Business'], ['gains', 'Line 5 Gains'], ['rents', 'Line 6 Rents and royalties'], ['estate', 'Line 7 Estate or trust'], ['gambling', 'Line 8 Gambling and lottery']] },
      { key: 'amount', label: 'Amount (minus for a loss)', kind: 'signed' },
      { key: 'replacesFederalK1', label: 'These PA RK-1 amounts replace my federal K-1 amounts', kind: 'check' },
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
    ],
  },
  {
    key: 'pa-ue-expenses', section: 'adjustments', title: 'PA unreimbursed employee expenses',
    officialTitle: 'PA-40 line 1b • PA Schedule UE',
    shortExplanation: 'PA-allowable unreimbursed employee business expenses from Schedule UE, per person. They reduce only that person\'s compensation.',
    ratingKey: 'adj-ira', size: 'sm', repeatable: true, addLabel: '+ Add Schedule UE',
    fields: [
      { key: 'owner', label: 'Whose', kind: 'select', options: [['taxpayer', 'Taxpayer'], ['spouse', 'Spouse']] },
      { key: 'amount', label: 'Schedule UE total', kind: 'money' },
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
      { key: 'alimony', label: 'Line 3: alimony received (not on the federal return)', kind: 'money' },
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
    shortExplanation: 'Restricted credits approved by the Department (for example the EITC and OSTC scholarship credits). Enter the total from Schedule OC.',
    ratingKey: 'credits-other-dependents', size: 'sm',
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
];

export const PA: StateModule<PaYearRules> = {
  code: 'PA',
  name: 'Pennsylvania',
  forms: { resident: 'Form PA-40', nonresident: 'Form PA-40 Non-Resident' },
  years: PA_RULES,
  computeResident: computePa,
  // Pre-M2: PA-source income at the flat rate (no deduction), as the old table did.
  legacyNonresidentTax: (sourced, _status, rules) => {
    const taxable = Math.max(0, sourced);
    return { taxable, tax: r2(taxable * rules.rate), deduction: 0 };
  },
  // Booklet p. 11: "Pennsylvania has agreements with Indiana, Maryland, New Jersey, Ohio, Virginia, and West Virginia."
  reciprocalWith: ['IN', 'MD', 'NJ', 'OH', 'VA', 'WV'],
  panels: PANELS,
};
