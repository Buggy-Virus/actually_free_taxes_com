/**
 * Iowa (WP-S3): resident Form IA 1040 for tax years 2024, 2025 and 2026, line by line, with IA 1040 Schedule 1, the
 * low-income exemption, the Alternate Tax Worksheet (41-145), the Income Tax Reduction Worksheet (41-146), the exemption
 * credits, the tuition and textbook, volunteer, child and dependent care / early childhood and earned income credits.
 *
 * Sources, read 2026-11-30 on revenue.iowa.gov (media/<id>/download):
 * - 2024 IA 1040 Expanded Instructions (media/4152) and 2025 IA 1040 Expanded Instructions (media/4435): What's New, Who
 *   Must File, filing status, Step 3 exemption credits, lines 1a-37, Schedule 1 lines 1-21.
 * - 2025 IA 1040 (media/4400, 41-001 a-f): the line numbers (2024 is the same except line 1f and Schedule 1 lines 14 and
 *   18, "reserved" in 2024, the 529 deduction then being line 19 code "g").
 * - 2024 Tax Calculation Worksheet (41-026, media/4093): the 2024 schedules and their two examples.
 * - Alternate Tax Worksheet 41-145 for 2024 (media/4098) and 2025 (media/4386); Income Tax Reduction Worksheet 41-146
 *   for 2024 (media/4099) and 2025 (media/4387).
 * - 2026: only the 2026 IA 1040ES instructions (45-009, media/2725) are published: rate 3.8%, the low-income exemption
 *   thresholds and the credits named. The other 2026 amounts (alternate tax rate, exemption credits, 529 limit, care
 *   percentages, EITC rate) carry the 2025 figures and are listed in `provisional`.
 *
 * Iowa starts from federal taxable income (line 2, which may be negative), adds the Schedule 1 modifications to reach
 * Iowa taxable income (line 4), taxes it (2024 graduated, 2025 on 3.8%; the alternate tax for statuses 2-5), and
 * subtracts the exemption and other credits. Amounts are kept to the cent: Iowa allows whole-dollar rounding but
 * computes adjustments to the cent.
 *
 * Left to other packages: the school district and EMS surtaxes (line 19; WP-L3), part-year and nonresident IA 126
 * (WP-M1, WP-M2; the nonresident tax below is the old approximation), the out-of-state credit IA 130 (WP-M2 uses the
 * old generic formula until then), the return itself (WP-O3).
 */
import type { BracketDef, FilingStatus, PersonRole, TaxYear } from '../types.js';
import type { StateComputation, StateContext, StateCredit, StateLine, StateModule, StatePanelDef, StatePayment, StateYearRulesBase } from './types.js';
import { bracketTax, legacyOtherStateCredit, num, panelRows, paymentsFromPanel, paymentsPanel, pos, r2, stateWithholding } from './common.js';
import { ageAtEndOfYear } from '../household.js';

const IADOR = 'https://revenue.iowa.gov/media';
const MEDIA = (id: number) => `${IADOR}/${id}/download?inline`;

export interface IaYearRules extends StateYearRulesBase {
  /** Line 5: the rate schedule for non-joint (statuses 1, 3, 4, 5) and joint (status 2) filers. */
  brackets: { nonJoint: BracketDef[]; joint: BracketDef[] };
  /** Alternate Tax Worksheet line 4 rate, and line 2 amounts (under 65 / 65 or older). */
  alternate: { rate: number; under65: number; age65: number };
  /** Low-income exemption: single and separate / other statuses, under 65 and 65 or older; a dependent filer below. */
  lowIncome: { single: number; single65: number; other: number; other65: number; dependentBelow: number };
  /** Step 3: personal, 65-or-blind and dependent credit amounts. */
  exemptionCredit: { personal: number; age65Blind: number; dependent: number };
  /** Whether the Schedule 1-A senior deduction is added back (line 1f, from 2025). */
  seniorAddBack: boolean;
  /** Schedule 1: 529 deduction per beneficiary, and its line ('14' from 2025, '19' code g in 2024). */
  college529: { perBeneficiary: number; line: string };
  /** Line 25: share of the federal earned income credit. */
  eitcRate: number;
  /** Line 24: child and dependent care percentages by Iowa taxable income ([less than, percent]); 0 at $90,000 and over. */
  careTable: [number, number][];
  /** Figures carried from the year before because the year's instructions are not published. */
  provisional: string[];
}

const flat = (rate: number): BracketDef[] => [{ rate, min: 0, max: Infinity }];
const CARE: [number, number][] = [[10000, 0.75], [20000, 0.65], [25000, 0.55], [35000, 0.50], [40000, 0.40], [90000, 0.30]];

export const IA_RULES: Partial<Record<TaxYear, IaYearRules>> = {
  2024: {
    sources: [MEDIA(4152), MEDIA(4093), MEDIA(4098), MEDIA(4099)],
    // 2024 Tax Calculation Worksheet: 4.40% / 4.82% / 5.70%, non-joint over $6,210 and $31,050, joint $12,420 / $62,100.
    brackets: {
      nonJoint: [{ rate: 0.044, min: 0, max: 6210 }, { rate: 0.0482, min: 6210, max: 31050 }, { rate: 0.057, min: 31050, max: Infinity }],
      joint: [{ rate: 0.044, min: 0, max: 12420 }, { rate: 0.0482, min: 12420, max: 62100 }, { rate: 0.057, min: 62100, max: Infinity }],
    },
    alternate: { rate: 0.057, under65: 13500, age65: 32000 }, // 2024 41-145 line 4: "Multiply line 3 by 5.7% (.057)"
    lowIncome: { single: 9000, single65: 24000, other: 13500, other65: 32000, dependentBelow: 5000 },
    exemptionCredit: { personal: 40, age65Blind: 20, dependent: 40 },
    seniorAddBack: false,
    college529: { perBeneficiary: 5500, line: '19' }, // What's New 2024: "$5,500 per beneficiary ... Schedule 1, line 19, using code g"
    eitcRate: 0.15,
    careTable: CARE,
    provisional: [],
  },
  2025: {
    sources: [MEDIA(4435), MEDIA(4400), MEDIA(4386), MEDIA(4387)],
    brackets: { nonJoint: flat(0.038), joint: flat(0.038) }, // line 5: "Iowa now has a flat tax rate of 3.8%"
    alternate: { rate: 0.043, under65: 13500, age65: 32000 },
    lowIncome: { single: 9000, single65: 24000, other: 13500, other65: 32000, dependentBelow: 5000 },
    exemptionCredit: { personal: 40, age65Blind: 20, dependent: 40 },
    seniorAddBack: true,
    college529: { perBeneficiary: 5800, line: '14' },
    eitcRate: 0.15,
    careTable: CARE,
    provisional: [],
  },
  2026: {
    sources: [MEDIA(2725), MEDIA(4435)],
    brackets: { nonJoint: flat(0.038), joint: flat(0.038) }, // 2026 IA 1040ES worksheet line 4: "Multiply line 3 by 3.8%"
    alternate: { rate: 0.043, under65: 13500, age65: 32000 },
    lowIncome: { single: 9000, single65: 24000, other: 13500, other65: 32000, dependentBelow: 5000 }, // 2026 IA 1040ES
    exemptionCredit: { personal: 40, age65Blind: 20, dependent: 40 },
    seniorAddBack: true,
    college529: { perBeneficiary: 5800, line: '14' },
    eitcRate: 0.15,
    careTable: CARE,
    provisional: ['Iowa 2026: the 2026 IA 1040 instructions are not published. The rate (3.8%) and the low-income exemption amounts are from the 2026 IA 1040ES; the alternate tax rate, exemption credits, the 529 limit ($5,800), the care credit percentages and the 15% EITC are the 2025 figures.'],
  },
};

/** IA 1040 Step 2 filing status (the federal status). */
export function iaFilingStatus(status: FilingStatus): { code: string; label: string; joint: boolean } {
  switch (status) {
    case 'married_joint': return { code: '2', label: 'Married filing jointly', joint: true };
    case 'married_separate': return { code: '3', label: 'Married filing separately', joint: false };
    case 'head_of_household': return { code: '4', label: 'Head of household', joint: false };
    case 'qualifying_surviving_spouse': return { code: '5', label: 'Qualifying surviving spouse', joint: false };
    default: return { code: '1', label: 'Single', joint: false };
  }
}

/** Line 5 by the tax rate: the year's schedule (2024 Tax Calculation Worksheet) or the flat rate, to the cent. */
export function iaRateTax(taxable: number, joint: boolean, rules: IaYearRules): number {
  return r2(bracketTax(Math.max(0, taxable), joint ? rules.brackets.joint : rules.brackets.nonJoint));
}

/** Child and dependent care credit percentage for Iowa taxable income (line 24 worksheet line 2). */
export function iaCarePercent(line4: number, rules: IaYearRules): number {
  const row = rules.careTable.find(([below]) => line4 < below);
  return row ? row[1] : 0;
}

/** Volunteer firefighter / EMS / reserve peace officer credit by months of service (the instructions' table). */
export const IA_VOLUNTEER_TABLE = [0, 21, 42, 63, 83, 104, 125, 146, 167, 188, 208, 229, 250];

/** Schedule 1 lines typed as amounts: [key, label, column]. */
const TYPED: [string, string][] = [
  ['3A', '3 Partnership, S corporation, fiduciary modifications (addition)'], ['3B', '3 Partnership, S corporation, fiduciary modifications (subtraction)'],
  ['6B', '6 Active duty military pay'], ['8B', '8 Railroad unemployment income'],
  ['9A', '9 Bonus depreciation / section 179 (addition, IA 4562A/B)'], ['9B', '9 Bonus depreciation / section 179 (subtraction, IA 4562A/B)'],
  ['10A', '10 Federal net operating loss prior to 1/1/23 (IA 124)'], ['11A', '11 Other income (addition)'], ['11B', '11 Other income (subtraction)'],
  ['15', '15 Health insurance deduction (age 65+, eligible post-tax premiums)'], ['16', '16 Iowa capital gains deduction (IA 100)'],
  ['17', '17 Iowa net operating loss prior to 1/1/23 (IA 124)'], ['18', '18 Farm tenancy income exclusion (2025 on, IA 125)'], ['19', '19 Other adjustments'],
];

function computeIa(ctx: StateContext, rules: IaYearRules): StateComputation {
  const fed = ctx.federal;
  const input = ctx.input;
  const year = ctx.year;
  const st = iaFilingStatus(input.filingStatus);
  const joint = st.joint;
  const notes: string[] = [];
  const L: Record<string, number> = {};
  const S: Record<string, number> = {}; // Schedule 1: '1A', '1B', ... '13', '14' ... '21'
  const sources = input.otherIncome?.sources || [];
  const facts = panelRows(ctx, 'ia-facts')[0] || {};
  const typed = panelRows(ctx, 'ia-schedule-1');
  const typedLine = (k: string) => r2(typed.filter(r => String(r.line) === k).reduce((s, r) => s + pos(r.amount), 0));
  const people: PersonRole[] = joint ? ['taxpayer', 'spouse'] : ['taxpayer'];
  const dob = (who: PersonRole) => String((who === 'spouse' ? input.spouse : input.taxpayer)?.dateOfBirth || '');
  const birthYear = (who: PersonRole) => { const m = /^(\d{4})-/.exec(dob(who)); return m ? Number(m[1]) : null; };
  // "65 or older on 12/31" (exemption, alternate tax, reduction); "65 or older on or before January 1" (credit, line b).
  const is65Dec31 = (who: PersonRole) => { const y = birthYear(who); return y !== null && y <= year - 65; };
  const is65Credit = (who: PersonRole) => (ageAtEndOfYear(dob(who), year) ?? 0) >= 65;
  const anyone65 = people.some(is65Dec31);
  const dependentFiler = !!(input.taxpayer?.canBeClaimedAsDependent || facts.claimedOnIowaReturn);

  // ---- Step 4 lines 1a-2.
  const dl = fed.deductionLines || {};
  L['1c'] = r2(num(fed.agiCalc.result));
  L['1d'] = r2(pos(dl['12e'] ?? fed.deductionCalc.result));
  L['1e'] = r2(pos(fed.qbiDeduction));
  L['1f'] = rules.seniorAddBack ? r2(pos(fed.additionalDeductionsCalc?.seniorDeduction)) : 0;
  const federalTaxable = r2(num(fed.taxableIncomeCalc.result));
  // Line 2: federal taxable income; when it is zero, line 1c less the deductions of federal lines 12e-13b (may be negative).
  const belowAgi = Object.keys(dl).length ? Object.keys(dl).filter(k => k !== '14').reduce((s, k) => s + pos(dl[k]), 0) : L['1d'] + L['1e'];
  L['2'] = federalTaxable > 0 ? federalTaxable : r2(L['1c'] - belowAgi);

  // ---- Schedule 1: modifications to federal total income (column A additions, column B subtractions).
  const box8 = sources.reduce((s, x) => s + (x.type === '1099-INT' ? pos(x.taxExemptInterest) : 0), 0);
  const box12 = sources.reduce((s, x) => s + (x.type === '1099-DIV' ? pos(x.exemptInterestDividends) : 0), 0);
  S['1A'] = r2(Math.max(0, box8 - pos(facts.iowaExemptInterest)));
  S['1B'] = r2(sources.reduce((s, x) => s + (x.type === '1099-INT' ? pos(x.treasuryInterest) : 0), 0));
  S['2A'] = r2(Math.max(0, box12 - pos(facts.iowaExemptDividends)));
  S['2B'] = r2(pos(facts.federalSecuritiesDividends));
  S['3A'] = typedLine('3A'); S['3B'] = typedLine('3B');
  // Retirement: military (line 4) and railroad at any age; other pensions and IRAs (line 7) for a recipient 55 or older on
  // December 31, disabled, or a qualifying survivor; nonqualified annuities (1099-R code D) do not qualify.
  const marks = panelRows(ctx, 'ia-retirement');
  const markOf = (id: number) => String((marks.find(r => String(r.sourceId) === String(id)) || {}).kind || '');
  const distributions = fed.retirementDistributions || [];
  const ownerOf = (o: PersonRole): PersonRole => (joint && o === 'spouse' ? 'spouse' : 'taxpayer');
  const qualifies = (who: PersonRole) => {
    const y = birthYear(who);
    return (y !== null && y <= year - 55) || !!(who === 'spouse' ? facts.spouseDisabled : facts.taxpayerDisabled) || !!(who === 'spouse' ? facts.spouseSurvivor : facts.taxpayerSurvivor);
  };
  S['4B'] = r2(distributions.filter(d => markOf(d.id) === 'military').reduce((s, d) => s + pos(d.taxable), 0));
  S['5B'] = r2(pos(fed.socialSecurity?.taxable));
  S['6B'] = typedLine('6B');
  S['7B'] = r2(distributions.filter(d => d.line !== 'none' && markOf(d.id) !== 'military').reduce((s, d) => {
    if (markOf(d.id) === 'railroad') return s + pos(d.taxable);
    if ((d.codes || []).some(c => String(c).toUpperCase() === 'D')) return s;
    return qualifies(ownerOf(d.owner)) ? s + pos(d.taxable) : s;
  }, 0));
  S['8B'] = typedLine('8B');
  S['9A'] = typedLine('9A'); S['9B'] = typedLine('9B');
  S['10A'] = typedLine('10A');
  S['11A'] = typedLine('11A'); S['11B'] = typedLine('11B');
  S['12A'] = r2(S['1A'] + S['2A'] + S['3A'] + S['9A'] + S['10A'] + S['11A']);
  S['12B'] = r2(S['1B'] + S['2B'] + S['3B'] + S['4B'] + S['5B'] + S['6B'] + S['7B'] + S['8B'] + S['9B'] + S['11B']);
  S['13'] = r2(S['12A'] - S['12B']);
  // Modifications to federal taxable income (lines 14-19, subtractions). 529: per beneficiary per participant.
  const c529 = panelRows(ctx, 'ia-529').reduce((s, r) => s + Math.min(rules.college529.perBeneficiary, pos(r.contributions)), 0);
  S['14'] = rules.college529.line === '14' ? r2(c529) : 0;
  S['16'] = typedLine('16'); S['17'] = typedLine('17');
  S['18'] = year >= 2025 ? typedLine('18') : 0;
  S['19'] = r2(typedLine('19') + (rules.college529.line === '19' ? c529 : 0));
  // Line 15: health insurance deduction, 65 or older and the Health Insurance Taxable Income Worksheet under $100,000.
  const healthTyped = typedLine('15');
  const preHealth = r2(L['2'] + S['13'] - S['14'] - S['16'] - S['17'] - S['18'] - S['19']);
  L['HI-3'] = r2(preHealth + Math.min(L['1d'], Math.max(0, L['1c'])) + L['1f'] + L['1e'] + S['5B'] + S['4B'] + S['7B']);
  S['15'] = healthTyped > 0 && people.some(is65Dec31) && L['HI-3'] < 100000 ? healthTyped : 0;
  if (healthTyped > 0 && S['15'] === 0) notes.push('Iowa health insurance deduction: not allowed (no one is 65 or older, or the Health Insurance Taxable Income Worksheet is $100,000 or more).');
  S['20'] = -r2(S['14'] + S['15'] + S['16'] + S['17'] + S['18'] + S['19']);
  S['21'] = r2(S['13'] + S['20']);
  L['3'] = S['21'];
  L['4'] = r2(L['2'] + L['3']);

  // ---- Low-income exemption, alternate tax and tax reduction: line 4 plus the deduction (not more than federal AGI), the
  // senior deduction, QBI, lump-sum distributions and the pre-2023 NOL carryover.
  const lump = r2(pos(facts.lumpSumTaxable));
  L['ALT-1g'] = r2(L['4'] + Math.min(L['1d'], Math.max(0, L['1c'])) + L['1f'] + L['1e'] + S['17'] + lump);
  const mfs = input.filingStatus === 'married_separate';
  const spouseTotal = r2(num(facts.spouseIowaNetIncome));
  const spouseGiven = facts.spouseIowaNetIncome !== undefined && facts.spouseIowaNetIncome !== '';
  let exempt = false;
  if (input.filingStatus === 'single') {
    exempt = dependentFiler ? L['4'] < rules.lowIncome.dependentBelow : L['ALT-1g'] <= (is65Dec31('taxpayer') ? rules.lowIncome.single65 : rules.lowIncome.single);
  } else if (mfs) {
    exempt = !dependentFiler && spouseGiven && L['ALT-1g'] <= rules.lowIncome.single && L['ALT-1g'] + spouseTotal <= rules.lowIncome.other;
  } else {
    exempt = !dependentFiler && L['ALT-1g'] <= (anyone65 ? rules.lowIncome.other65 : rules.lowIncome.other);
  }
  L['exempt'] = exempt ? 1 : 0;

  // ---- Line 5: tax by the rate, or the alternate tax (statuses 2-5).
  const rateTax = iaRateTax(L['4'], joint, rules);
  L['5-rate'] = rateTax;
  let tax = rateTax;
  if (input.filingStatus !== 'single' && !(mfs && !spouseGiven)) {
    const total = mfs ? r2(L['ALT-1g'] + spouseTotal) : L['ALT-1g'];
    const spouse65 = mfs && !!facts.spouse65;
    L['ALT-2'] = anyone65 || spouse65 ? rules.alternate.age65 : rules.alternate.under65;
    L['ALT-3'] = Math.max(0, r2(total - L['ALT-2']));
    L['ALT-4'] = r2(L['ALT-3'] * rules.alternate.rate);
    L['ALT-5'] = mfs ? r2(rateTax + iaRateTax(num(facts.spouseIowaTaxableIncome), false, rules)) : rateTax;
    L['ALT-6'] = Math.min(L['ALT-4'], L['ALT-5']);
    if (L['ALT-4'] < L['ALT-5']) {
      if (mfs) {
        const share = total > 0 ? Math.round(L['ALT-1g'] / total * 1000) / 1000 : 0;
        L['ALT-9-permille'] = Math.round(share * 1000);
        tax = r2(L['ALT-6'] * share);
      } else tax = L['ALT-6'];
      notes.push('Iowa alternate tax calculation used (line 5): it is lower than the tax by the rate.');
    }
  }
  L['5'] = exempt ? 0 : Math.max(0, tax);
  L['6'] = r2(pos(facts.lumpSumTax));
  L['7'] = r2(L['5'] + L['6']);

  // ---- Lines 8-12: exemption credits, tuition and textbook, volunteer credit.
  const depCount = fed.dependentsCalc.fromList ? fed.dependentsCalc.people.filter(p => p.dependent).length
    : pos(input.dependents?.childrenCount) + pos(input.dependents?.otherDependentsCount);
  L['3a'] = joint || input.filingStatus === 'head_of_household' ? 2 : 1;
  L['3b'] = people.filter(is65Credit).length + people.filter(p => !!(p === 'spouse' ? input.spouse?.blind : input.taxpayer?.blind)).length;
  L['3c'] = depCount;
  L['3d'] = L['3a'] * rules.exemptionCredit.personal + L['3b'] * rules.exemptionCredit.age65Blind + L['3c'] * rules.exemptionCredit.dependent;
  L['8'] = L['3d'];
  L['9'] = r2(panelRows(ctx, 'ia-tuition').reduce((s, r) => s + Math.min(2000, pos(r.expenses)) * 0.25, 0));
  const months = (k: string) => IA_VOLUNTEER_TABLE[Math.max(0, Math.min(12, Math.round(pos(facts[k]))))];
  L['10'] = months('volunteerMonthsTaxpayer') + (joint ? months('volunteerMonthsSpouse') : 0);
  L['11'] = r2(L['8'] + L['9'] + L['10']);
  L['12'] = Math.max(0, r2(L['7'] - L['11']));
  // Income Tax Reduction Worksheet (single, not a dependent).
  if (input.filingStatus === 'single' && !dependentFiler && !exempt) {
    L['RED-1'] = L['ALT-1g'];
    L['RED-2'] = is65Dec31('taxpayer') ? rules.lowIncome.single65 : rules.lowIncome.single;
    L['RED-3'] = Math.max(0, r2(L['RED-1'] - L['RED-2']));
    L['RED-4'] = L['12'];
    if (L['RED-3'] < L['RED-4']) { L['12'] = L['RED-3']; notes.push('Iowa income tax reduction worksheet used (line 12).'); }
  }
  // Lines 13-18.
  L['13'] = 0; // nonresident / part-year credit (IA 126): residents only here
  L['14'] = L['12'];
  const osc = legacyOtherStateCredit(ctx, L['14'], Math.max(0, L['4']));
  L['15'] = Math.min(L['14'], r2(osc.total));
  L['16'] = r2(L['14'] - L['15']);
  L['17'] = Math.min(L['16'], r2(pos(facts.ia148Nonrefundable)));
  L['18'] = r2(L['16'] - L['17']);
  // Line 19: school district / EMS surtax, left to the local packages.
  L['19'] = 0;
  if (L['18'] > 0) notes.push('Iowa school district and EMS surtax (line 19) is not figured yet: it will be added with the local tax packages. Your Iowa total may be understated by the surtax rate of your school district times line 18.');
  L['20'] = r2(L['18'] + L['19']);
  L['21'] = r2(pos(facts.contributions));
  L['22'] = r2(L['20'] + L['21']);

  // ---- Step 6: refundable credits and payments.
  L['23'] = r2(pos(facts.fuelTaxCredit));
  // Line 24: child and dependent care credit (federal Form 2441 line 9c x percentage), or early childhood development
  // credit (25% of the first $1,000 per child aged 3-5); only one; Iowa taxable income under $90,000.
  const f2441 = fed.creditsCalc.form2441 || {};
  L['24-care-pct'] = Math.round(iaCarePercent(L['4'], rules) * 100);
  L['24-care'] = r2(pos(f2441['9c']) * iaCarePercent(L['4'], rules));
  L['24-ecd'] = L['4'] < 90000 ? r2(panelRows(ctx, 'ia-early-childhood').reduce((s, r) => s + Math.min(1000, pos(r.expenses)) * 0.25, 0)) : 0;
  L['24'] = Math.max(L['24-care'], L['24-ecd']);
  L['25-federal'] = r2(pos(fed.creditsCalc.eitc));
  L['25'] = r2(L['25-federal'] * rules.eitcRate);
  L['26'] = r2(pos(facts.ia148Refundable));
  L['27'] = r2(pos(facts.compositePtetCredit));
  const wh = stateWithholding(ctx);
  L['28'] = r2(wh.amount);
  const paid = paymentsFromPanel(ctx, { estimated: '29', priorYearOverpayment: '29', extension: '29' });
  L['29'] = r2(paid.reduce((s, p) => s + p.amount, 0));
  L['30'] = r2(L['23'] + L['24'] + L['25'] + L['26'] + L['27'] + L['28'] + L['29']);
  L['31a'] = Math.max(0, r2(L['30'] - L['22']));
  L['33'] = Math.min(L['31a'], r2(pos(facts.applyToNextYear)));
  L['32'] = r2(L['31a'] - L['33']);
  L['34'] = Math.max(0, r2(L['22'] - L['30']));
  if (L['33'] > 0) notes.push('Part of the overpayment is applied to next year (line 33); the refund shown is the whole of line 31a.');
  if (exempt) notes.push('Iowa low-income exemption: no Iowa tax is due (Iowa taxable income with the add-backs is not over the threshold).');
  if (mfs && !spouseGiven) notes.push('Married filing separately: enter your spouse\'s Iowa net income (Alternate Tax Worksheet line 1g) to use the low-income exemption or the alternate tax.');
  rules.provisional.forEach(n => notes.push(n));

  // ---- Engine credits and payments.
  const cr: StateCredit[] = [
    { id: 'exemption', line: '8', label: 'Exemption credits (Step 3)', amount: L['8'], refundable: false },
    { id: 'tuition', line: '9', label: 'Tuition and textbook credit', amount: L['9'], refundable: false },
    { id: 'volunteer', line: '10', label: 'Volunteer firefighter / EMS / reserve peace officer credit', amount: L['10'], refundable: false },
    { id: 'tax_reduction', line: '12', label: 'Income tax reduction (worksheet 41-146)', amount: r2(Math.max(0, L['7'] - L['11']) - L['12']), refundable: false },
    { id: 'other_states', line: '15', label: 'Out-of-state tax credit (IA 130; generic formula until WP-M2)', amount: L['15'], refundable: false },
    { id: 'ia148', line: '17', label: 'Other nonrefundable Iowa credits (IA 148)', amount: L['17'], refundable: false },
    { id: 'fuel', line: '23', label: 'Iowa fuel tax credit (IA 4136)', amount: L['23'], refundable: true },
    { id: 'child_care', line: '24', label: L['24-ecd'] > L['24-care'] ? 'Early childhood development credit' : 'Child and dependent care credit', amount: L['24'], refundable: true },
    { id: 'eitc', line: '25', label: 'Iowa earned income tax credit', amount: L['25'], refundable: true },
    { id: 'ia148_refundable', line: '26', label: 'Other refundable credits (IA 148)', amount: L['26'], refundable: true },
    { id: 'composite_ptet', line: '27', label: 'Composite and PTET credit (IA Schedule CC)', amount: L['27'], refundable: true },
  ].filter(c => c.amount > 0);
  const payments: StatePayment[] = [];
  if (L['28'] > 0) payments.push({ id: 'withholding', line: '28', label: 'Iowa income tax withheld', amount: L['28'], sourceIds: wh.sourceIds });
  paid.forEach(p => payments.push({ ...p, amount: r2(p.amount) }));
  const otherTaxes: StateLine[] = [];
  if (L['21']) otherTaxes.push({ line: '21', label: 'Contributions (Fish/Wildlife, Child Abuse Prevention)', amount: L['21'] });

  const lines: Record<string, number> = { ...L };
  Object.entries(S).forEach(([k, v]) => { lines[`S1-${k}`] = v; });
  const step = (k: string, label: string): StateLine => ({ line: k, label, amount: L[k] ?? 0 });
  const steps: StateLine[] = [
    step('1c', 'Federal adjusted gross income'), step('2', 'Federal taxable income'), step('3', 'Net Iowa modifications (Schedule 1)'),
    step('4', 'Iowa taxable income'), step('5', 'Iowa tax'), step('8', 'Exemption credits'), step('12', 'Balance'),
    step('15', 'Out-of-state tax credit'), step('18', 'Iowa tax after credits'), step('22', 'Total state tax, local tax and contributions'),
    step('30', 'Refundable credits and payments'), step('31a', 'Overpayment'), step('34', 'Amount due'),
  ];

  return {
    filingStatus: st.code,
    filingStatusLabel: st.label,
    startingPoint: { label: 'IA 1040 line 2: federal taxable income', amount: L['2'] },
    stateIncome: L['4'],
    deductions: 0,
    exemptions: L['8'],
    taxableIncome: L['4'],
    taxBeforeCredits: L['7'],
    credits: cr,
    otherTaxes,
    payments,
    lines,
    steps,
    notes,
    creditedStates: osc.credited,
  };
}

const PANELS: StatePanelDef[] = [
  {
    key: 'ia-facts', section: 'credits', title: 'Iowa return facts',
    officialTitle: 'IA 1040 Steps 2-6, Schedule 1',
    shortExplanation: 'Facts for Iowa lines your federal inputs do not hold: interest exempt in Iowa, disability or survivor status for the retirement exclusion, your spouse\'s income when filing separately, credits figured on other forms, contributions.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'iowaExemptInterest', label: 'Part of 1099-INT box 8 from Iowa bonds that are exempt in Iowa', kind: 'money' },
      { key: 'iowaExemptDividends', label: 'Part of 1099-DIV box 12 exempt in Iowa', kind: 'money' },
      { key: 'federalSecuritiesDividends', label: 'Fund dividends from direct federal securities (Schedule 1 line 2B)', kind: 'money' },
      { key: 'taxpayerDisabled', label: 'You are disabled (retirement income exclusion)', kind: 'check' },
      { key: 'spouseDisabled', label: 'Your spouse is disabled (retirement income exclusion)', kind: 'check' },
      { key: 'taxpayerSurvivor', label: 'You receive the retirement income as a qualifying surviving spouse or survivor', kind: 'check' },
      { key: 'spouseSurvivor', label: 'Your spouse receives retirement income as a qualifying survivor', kind: 'check' },
      { key: 'claimedOnIowaReturn', label: 'You are claimed as a dependent on another person\'s Iowa return', kind: 'check' },
      { key: 'spouseIowaNetIncome', label: 'Married filing separately: spouse\'s Iowa net income (Alternate Tax Worksheet line 1g)', kind: 'money' },
      { key: 'spouseIowaTaxableIncome', label: 'Married filing separately: spouse\'s Iowa taxable income (IA 1040 line 4)', kind: 'money' },
      { key: 'spouse65', label: 'Married filing separately: spouse was 65 or older on December 31', kind: 'check' },
      { key: 'lumpSumTaxable', label: 'Lump-sum distribution taxable income on federal Form 4972 line 8', kind: 'money' },
      { key: 'lumpSumTax', label: 'Line 6: Iowa lump-sum tax (25% of the federal Form 4972 tax; not for 55+ or disabled)', kind: 'money' },
      { key: 'volunteerMonthsTaxpayer', label: 'Months you served as a volunteer firefighter / EMS / reserve peace officer', kind: 'number' },
      { key: 'volunteerMonthsSpouse', label: 'Months your spouse served (joint return)', kind: 'number' },
      { key: 'ia148Nonrefundable', label: 'Line 17: nonrefundable credits from IA 148', kind: 'money' },
      { key: 'fuelTaxCredit', label: 'Line 23: fuel tax credit (IA 4136)', kind: 'money' },
      { key: 'ia148Refundable', label: 'Line 26: refundable credits from IA 148 (adoption and others)', kind: 'money' },
      { key: 'compositePtetCredit', label: 'Line 27: composite and PTET credit (IA Schedule CC)', kind: 'money' },
      { key: 'contributions', label: 'Line 21: Fish/Wildlife and Child Abuse Prevention contributions', kind: 'money' },
      { key: 'applyToNextYear', label: 'Line 33: overpayment to apply to next year', kind: 'money' },
    ],
  },
  {
    key: 'ia-retirement', section: 'adjustments', title: 'Iowa retirement benefits (military, railroad)',
    officialTitle: 'IA 1040 Schedule 1 lines 4 and 7',
    shortExplanation: 'Mark each 1099-R that is military retirement (excluded at any age, line 4) or railroad retirement (excluded at any age, line 7). Other pensions and IRAs are excluded automatically for a recipient 55 or older, disabled, or a qualifying survivor.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add 1099-R',
    fields: [
      { key: 'sourceId', label: '1099-R (its number in the income list)', kind: 'number' },
      { key: 'kind', label: 'Iowa treatment', kind: 'select', options: [['military', 'Line 4: military retirement'], ['railroad', 'Line 7: railroad retirement']] },
    ],
  },
  {
    key: 'ia-529', section: 'adjustments', title: 'Iowa 529 contributions (Schedule 1)',
    officialTitle: 'IA 1040 Schedule 1 line 14 (2024: line 19 code g)',
    shortExplanation: 'Contributions to Iowa 529 or Iowa Advisor 529 plans, one row per account (participant and beneficiary), each up to the yearly limit per beneficiary.',
    ratingKey: 'adj-ira', size: 'sm', repeatable: true, addLabel: '+ Add account',
    fields: [{ key: 'beneficiary', label: 'Beneficiary', kind: 'text' }, { key: 'participant', label: 'Participant (you or spouse)', kind: 'text' }, { key: 'contributions', label: 'Contributions', kind: 'money' }],
  },
  {
    key: 'ia-schedule-1', section: 'adjustments', title: 'Other Iowa modifications (Schedule 1)',
    officialTitle: 'IA 1040 Schedule 1',
    shortExplanation: 'Modifications the federal inputs do not hold, by line (pass-through modifications, active duty pay, depreciation, NOLs, health insurance, capital gains deduction, farm tenancy, other).',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add Schedule 1 line',
    fields: [{ key: 'line', label: 'Schedule 1 line', kind: 'select', options: TYPED }, { key: 'amount', label: 'Amount', kind: 'money' }],
  },
  {
    key: 'ia-tuition', section: 'credits', title: 'Iowa tuition and textbook credit',
    officialTitle: 'IA 1040 line 9',
    shortExplanation: 'Tuition and textbooks paid for each dependent in kindergarten through grade 12 at an accredited Iowa school or in private instruction (not paid with Students First ESA funds). 25% of the first $2,000 per dependent.',
    ratingKey: 'credits-other-dependents', size: 'sm', repeatable: true, addLabel: '+ Add student',
    fields: [{ key: 'student', label: 'Dependent', kind: 'text' }, { key: 'expenses', label: 'Qualifying expenses paid', kind: 'money' }],
  },
  {
    key: 'ia-early-childhood', section: 'credits', title: 'Iowa early childhood development credit',
    officialTitle: 'IA 1040 line 24',
    shortExplanation: 'Preschool, books and educational activities for each dependent aged 3 through 5. 25% of the first $1,000 per child; claimed instead of the child and dependent care credit when larger.',
    ratingKey: 'credits-other-dependents', size: 'sm', repeatable: true, addLabel: '+ Add child',
    fields: [{ key: 'child', label: 'Child', kind: 'text' }, { key: 'expenses', label: 'Qualifying expenses', kind: 'money' }],
  },
  { ...paymentsPanel('IA'), title: 'IA estimated and other payments', officialTitle: 'IA 1040 line 29' },
];

export const IA: StateModule<IaYearRules> = {
  code: 'IA',
  name: 'Iowa',
  forms: { resident: 'Form IA 1040', nonresident: 'Form IA 1040 with IA 126' },
  years: IA_RULES,
  computeResident: computeIa,
  // Pre-M2: the year's schedule on the income sourced to Iowa, no deduction or credits (the old table taxed it less a
  // standard deduction Iowa no longer has, on the 2024 schedule).
  legacyNonresidentTax: (sourced, status, rules) => {
    const taxable = Math.max(0, sourced);
    return { taxable, tax: iaRateTax(taxable, status === 'married_joint', rules), deduction: 0 };
  },
  reciprocalWith: ['IL'],
  panels: PANELS,
};
