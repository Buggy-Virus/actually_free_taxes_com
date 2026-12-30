/**
 * Utah (WP-S3): resident Form TC-40 for tax years 2024, 2025 and 2026, line by line, with TC-40A (additions,
 * subtractions, credits), the taxpayer tax credit and the qualified exempt taxpayer worksheet.
 *
 * Sources, read 2026-11-30 on files.tax.utah.gov (tax/forms/<year>/...):
 * - TC-40 instructions 2024 (forms/2024/tc-40inst.pdf) and 2025 (forms/current/tc-40inst.pdf): What's New (p. 2), Who
 *   Must File, rounding to whole dollars (p. 3), lines 1-44 (pp. 7-12), TC-40A Parts 1-6 with the credit worksheets
 *   (pp. 16-27): retirement, Social Security, military retirement, earned income, child tax, health benefit plan, my529,
 *   capital gain transactions; the use tax worksheet (p. 11).
 * - TC-40 2024 and 2025 forms (lines 1-44, the same numbering both years).
 * - 2026: the draft TC-40 instructions (forms/drafts/tc-40inst.pdf, "DRAFT 11/17/26") and draft TC-40 (forms/drafts/
 *   tc-40.pdf): rate 4.45% (SB 60, 2026), exemption $2,167, phase-out bases $18,696 / $37,392 / $28,045, the qualified
 *   exempt test on Utah taxable income (HB 60, 2025), new line numbers (the page 1 lines move up two, the page 2 lines
 *   three). TC-150 Credits, Recaptures and Use Tax Worksheets 2026 ("FINAL 11/24/26"): the credit worksheets, including
 *   the child tax credit thresholds raised by HB 290 (2026).
 *
 * Utah starts from federal AGI (line 4), adds and subtracts the TC-40A items to reach Utah taxable income (line 9), taxes
 * it at one flat rate (line 10), and subtracts the taxpayer tax credit: 6% of the personal exemptions and the federal
 * standard or itemized deduction (less state income tax itemized), reduced by 1.3% of income over a base amount. A filer
 * whose income is under the federal standard deduction owes nothing (line 21). Lines here use the 2024-2025 numbering;
 * the 2026 lines are renumbered as printed when the module returns them.
 *
 * Part-year residents (WP-M1): TC-40 with Schedule TC-40B, `computeUtPartYear` (TC-40B, 2024 and 2025 forms and the 2025
 * and draft 2026 instructions, read 2026-12-02).
 *
 * Nonresidents and the credit for tax paid to another state (WP-M2): a nonresident files TC-40 with TC-40B
 * (`computeUtPartYear` with the nonresident split), and a resident or part-year resident takes TC-40S, TC-40A Part 4
 * code 17 (`utOtherStateCredit`), read 2026-12-03 (forms/2024 and forms/2025 tc-40s.pdf, tc-40b.pdf, tc-40inst.pdf; the
 * draft 2026 instructions say the same). Utah has no reciprocal agreement.
 *
 * Left to other packages: the return itself (WP-O3). Utah has no local income tax.
 */
import type { FilingStatus, PersonRole, TaxYear } from '../types.js';
import type { OtherStateCreditHome, OtherStateCreditResult, StateComputation, StateContext, StateCredit, StateLine, StateModule, StatePanelDef, StatePayment, StateYearRulesBase } from './types.js';
import { creditableReturns, dollars, num, otherStateBase, panelItems, panelRows, paymentsFromPanel, paymentsPanel, pos, sourcedWhileResident, stateWithholding, federalAdjustedGrossIncomeOnForm } from './common.js';
import { lumpSumTaxedAmount, lumpSumTotal } from './lump-sum-distribution.js';

const UTFORMS = 'https://files.tax.utah.gov/tax/forms';

/** TC-40 filing status codes: 1 single, 2 married filing jointly, 3 married filing separately, 4 head of household, 5 QSS. */
export type UtStatus = 'single' | 'mfj' | 'mfs' | 'hoh' | 'qss';

export interface UtYearRules extends StateYearRulesBase {
  /** Line 10: the flat rate (also the rate of the credits figured "at the tax rate"). */
  rate: number;
  /** Line 11: personal exemption per qualifying dependent. */
  exemption: number;
  /** Line 17: base phase-out amount by filing status. */
  phaseOutBase: Record<UtStatus, number>;
  /** Line 21 worksheet: standard deduction without the age / blind amounts (married filing separately when the spouse does not itemize). */
  exemptStandard: Record<UtStatus, number>;
  /** Line 21 worksheet: what is compared (federal AGI before 2026, Utah taxable income from 2026) and whether the senior deduction is added. */
  exemptTest: { on: 'federal_agi' | 'utah_taxable_income'; addSeniorDeduction: boolean };
  /** Social Security benefits credit: threshold by status, the income used for MAGI, and whether benefits in the Native American / railroad subtractions are removed. */
  socialSecurity: { threshold: Record<UtStatus, number>; magiFrom: 'total_income' | 'utah_taxable_income'; removeSubtracted: boolean };
  /** Retirement credit (born on or before Dec. 31, 1952): $450 per person, 2.5% over the threshold. */
  retirement: { perPerson: number; bornBy: string; threshold: Record<UtStatus, number> };
  /** Child tax credit: $1,000 per child of an age range at year end, 10% of MAGI over the threshold. */
  childCredit: { minAge: number; maxAge: number; threshold: Record<UtStatus, number> };
  /** The draft or provisional status of the year's figures (shown as notes). */
  provisional: string[];
}

const SRC = (year: number | 'current' | 'drafts', file: string) => `${UTFORMS}/${year}/${file}`;

export const UT_RULES: Partial<Record<TaxYear, UtYearRules>> = {
  2024: {
    sources: [SRC(2024, 'tc-40inst.pdf'), SRC(2024, 'tc-40.pdf'), SRC(2024, 'tc-40a.pdf')],
    rate: 0.0455, // 2024 line 10: "Multiply line 9 by 4.55 percent (.0455)"
    exemption: 2046, // line 11: "$2,046 per dependent"
    phaseOutBase: { single: 17652, mfj: 35304, mfs: 17652, hoh: 26478, qss: 35304 }, // line 17
    exemptStandard: { single: 14600, mfj: 29200, mfs: 14600, hoh: 21900, qss: 29200 }, // line 21 worksheet
    exemptTest: { on: 'federal_agi', addSeniorDeduction: false },
    // Social Security credit worksheet 2024: 4.55% of line 6b, MAGI = total income less code 57 plus line 2a, 2.5% over
    // $37,500 MFS / $75,000 MFJ / $45,000 single / $75,000 QSS or HOH.
    socialSecurity: { threshold: { mfs: 37500, mfj: 75000, single: 45000, qss: 75000, hoh: 75000 }, magiFrom: 'total_income', removeSubtracted: false },
    retirement: { perPerson: 450, bornBy: '1952-12-31', threshold: { mfs: 16000, mfj: 32000, single: 25000, qss: 32000, hoh: 32000 } },
    // Child tax credit 2024: ages 1 to 3; $27,000 MFS, $54,000 MFJ, $43,000 single, $43,000 QSS or HOH.
    childCredit: { minAge: 1, maxAge: 3, threshold: { mfs: 27000, mfj: 54000, single: 43000, qss: 43000, hoh: 43000 } },
    provisional: [],
  },
  2025: {
    sources: [SRC('current', 'tc-40inst.pdf'), SRC('current', 'tc-40.pdf'), SRC('current', 'tc-40a.pdf')],
    rate: 0.045, // HB 106: 4.5%
    exemption: 2111,
    phaseOutBase: { single: 18213, mfj: 36426, mfs: 18213, hoh: 27320, qss: 36426 },
    exemptStandard: { single: 15750, mfj: 31500, mfs: 15750, hoh: 23625, qss: 31500 },
    exemptTest: { on: 'federal_agi', addSeniorDeduction: true }, // worksheet line 3: Schedule 1-A line 37
    // 2025: 4.5% of line 6b less benefits in codes 77 / 78; MAGI = Utah taxable income (line 9) less code 57 plus 2a;
    // $45,000 MFS / $90,000 MFJ / $54,000 single / $90,000 QSS or HOH.
    socialSecurity: { threshold: { mfs: 45000, mfj: 90000, single: 54000, qss: 90000, hoh: 90000 }, magiFrom: 'utah_taxable_income', removeSubtracted: true },
    retirement: { perPerson: 450, bornBy: '1952-12-31', threshold: { mfs: 16000, mfj: 32000, single: 25000, qss: 32000, hoh: 32000 } },
    // 2025 (HB 106): five or younger; $27,000 MFS, $54,000 MFJ, $43,000 single and HOH, $54,000 QSS.
    childCredit: { minAge: 0, maxAge: 5, threshold: { mfs: 27000, mfj: 54000, single: 43000, hoh: 43000, qss: 54000 } },
    provisional: [],
  },
  2026: {
    sources: [SRC('drafts', 'tc-40inst.pdf'), SRC('drafts', 'tc-40.pdf'), SRC('drafts', 'tc-150.pdf')],
    rate: 0.0445, // draft line 8: "Multiply line 7 by 4.45 percent (.0445)" (SB 60, 2026)
    exemption: 2167, // draft line 9
    phaseOutBase: { single: 18696, mfj: 37392, mfs: 18696, hoh: 28045, qss: 37392 }, // draft line 15
    exemptStandard: { single: 16100, mfj: 32200, mfs: 16100, hoh: 24150, qss: 32200 }, // draft line 19 worksheet
    exemptTest: { on: 'utah_taxable_income', addSeniorDeduction: true }, // HB 60 (2025): Utah taxable income
    // TC-150 (final 11/24/26): 4.45% of line 6b less benefits in SU002PT / SU003PT / SU028PT; MAGI = total income (line 4)
    // less AD007PT plus 2a; thresholds unchanged.
    socialSecurity: { threshold: { mfs: 45000, mfj: 90000, single: 54000, qss: 90000, hoh: 90000 }, magiFrom: 'total_income', removeSubtracted: true },
    retirement: { perPerson: 450, bornBy: '1952-12-31', threshold: { mfs: 16000, mfj: 32000, single: 25000, qss: 32000, hoh: 32000 } },
    // TC-150 child tax credit (HB 290, 2026): $30,500 MFS, $61,000 MFJ, $49,000 single and HOH, $61,000 QSS.
    childCredit: { minAge: 0, maxAge: 5, threshold: { mfs: 30500, mfj: 61000, single: 49000, hoh: 49000, qss: 61000 } },
    provisional: ['Utah 2026: the rate (4.45%), the $2,167 exemption and the phase-out bases are from the draft 2026 TC-40 instructions (11/17/26); check them against the final instructions.'],
  },
};

/** The TC-40 filing status. */
export function utFilingStatus(status: FilingStatus): { code: string; label: string; key: UtStatus } {
  switch (status) {
    case 'married_joint': return { code: '2', label: 'Married filing jointly', key: 'mfj' };
    case 'married_separate': return { code: '3', label: 'Married filing separately', key: 'mfs' };
    case 'head_of_household': return { code: '4', label: 'Head of household', key: 'hoh' };
    case 'qualifying_surviving_spouse': return { code: '5', label: 'Qualifying surviving spouse', key: 'qss' };
    default: return { code: '1', label: 'Single', key: 'single' };
  }
}

/** Lines 16-20: the taxpayer tax credit. */
export function utTaxpayerCredit(line9: number, line15: number, status: UtStatus, rules: UtYearRules): Record<string, number> {
  const L: Record<string, number> = {};
  L['16'] = dollars(Math.max(0, line15) * 0.06);
  L['17'] = rules.phaseOutBase[status];
  L['18'] = Math.max(0, line9 - L['17']);
  L['19'] = dollars(L['18'] * 0.013);
  L['20'] = Math.max(0, L['16'] - L['19']);
  return L;
}

/** A TC-40 line key in the year's printed numbering (2026 renumbers the form). Worksheet keys pass through. */
export function utLineKey(key: string, year: number): string | null {
  if (year < 2026) return key;
  const m = /^(\d+)([a-d]?)$/.exec(key);
  if (!m) return key;
  const n = Number(m[1]);
  if (n === 2) return m[2] === 'd' ? '1' : `1${m[2]}`;
  if (n >= 4 && n <= 22) return `${n - 2}${m[2]}`;
  if (n === 23) return null; // 2026 has no "tax from page 1" line
  if (n >= 24) return `${n - 3}${m[2]}`;
  return key;
}

/** TC-40A lines typed as amounts: additions and subtractions the federal inputs do not hold. */
const TYPED: [string, string][] = [
  ['51', 'Addition 51: lump sum distribution (federal Form 4972)'], ['53', 'Addition 53: medical care savings account addback (TC-675M)'],
  ['54', 'Addition 54: my529 addback (TC-675H)'], ['56', 'Addition 56: child\'s income excluded from your return (Form 8814 worksheet)'],
  ['60', 'Addition 60: untaxed income of a resident trust'], ['61', 'Addition 61: untaxed income of a nonresident trust'],
  ['67', 'Addition 67: tax paid on your behalf by a pass-through entity'], ['68', 'Addition 68: PPP grant or loan addback'],
  ['69', 'Addition 69: equitable adjustments'],
  ['71-utah-muni', 'Subtraction 71: Utah municipal bond interest included in federal AGI'],
  ['77', 'Subtraction 77: Native American income'], ['79', 'Subtraction 79: equitable adjustments'],
  ['82', 'Subtraction 82: nonresident active duty military pay'], ['85', 'Subtraction 85: state tax refund distributed by a resident trust'],
  ['88', 'Subtraction 88: nonresident military spouse income'], ['89', 'Subtraction 89: FDIC premiums'],
  ['90', 'Subtraction 90: previously taxed retirement income'], ['91-ss-repayment', 'Subtraction (2026, SU014PT): Social Security repayment'],
];
const ADDITION_CODES = ['51', '53', '54', '56', '57', '60', '61', '67', '68', '69'];

function computeUt(ctx: StateContext, rules: UtYearRules): StateComputation {
  const fed = ctx.federal;
  const input = ctx.input;
  const year = ctx.year;
  const st = utFilingStatus(input.filingStatus);
  const joint = input.filingStatus === 'married_joint';
  const notes: string[] = [];
  const L: Record<string, number> = {};
  const A: Record<string, number> = {}; // TC-40A codes
  const sources = input.otherIncome?.sources || [];
  const facts = panelRows(ctx, 'ut-facts')[0] || {};
  const typed = panelRows(ctx, 'ut-tc40a');
  const typedCode = (c: string) => dollars(typed.filter(r => String(r.code) === c).reduce((s, r) => s + pos(r.amount), 0));

  // ---- Line 2: qualifying dependents (those for whom a federal child tax credit or credit for other dependents is allowed).
  const list = input.dependents?.list || [];
  const birthYear = (id: number) => {
    const d = list.find(x => x.id === id);
    const m = /^(\d{4})-/.exec(String(d?.dateOfBirth || ''));
    return m ? Number(m[1]) : null;
  };
  const people = fed.dependentsCalc.fromList ? fed.dependentsCalc.people.filter(p => p.childTaxCredit || p.otherDependentCredit) : [];
  const ageAt = (p: { id: number; age: number | null }) => { const by = birthYear(p.id); return by !== null ? year - by : p.age; };
  if (fed.dependentsCalc.fromList) {
    L['2a'] = people.filter(p => { const a = ageAt(p); return a !== null && a <= 16; }).length;
    L['2b'] = people.length - L['2a'];
    L['2c'] = people.filter(p => birthYear(p.id) === year).length;
  } else {
    L['2a'] = pos(fed.dependentsCalc.ctcChildren);
    L['2b'] = pos(fed.dependentsCalc.odcDependents);
    L['2c'] = 0;
  }
  L['2d'] = L['2a'] + L['2b'] + L['2c'];

  // ---- Line 4: federal AGI; line 5 additions (TC-40A Part 1).
  L['4'] = dollars(federalAdjustedGrossIncomeOnForm(fed));
  const box8 = sources.reduce((s, x) => s + (x.type === '1099-INT' ? pos(x.taxExemptInterest) : 0) + (x.type === '1099-DIV' ? pos(x.exemptInterestDividends) : 0), 0);
  A['57'] = dollars(Math.max(0, box8 - pos(facts.utahExemptInterest)));
  ADDITION_CODES.filter(c => c !== '57').forEach(c => { A[c] = typedCode(c); });
  // Code 51: Form 4972 "Part II, line 6 and ... Part III, line 10", line 10 times the box 9a percentage.
  A['51-figured'] = A['51'] ? 0 : dollars(lumpSumTotal(ctx, lumpSumTaxedAmount, 'whole'));
  A['51'] = A['51'] || A['51-figured'];
  L['5'] = ADDITION_CODES.reduce((s, c) => s + A[c], 0);
  L['6'] = L['4'] + L['5'];
  // Line 7: state tax refund on federal Schedule 1 line 1 (taxable only after itemizing last year).
  L['7'] = dollars(pos(fed.schedule1Lines?.['1']));
  // Line 8: subtractions (TC-40A Part 2). Code 71: U.S. government interest (1099-INT box 3) plus Utah municipal interest in
  // federal AGI. Code 78: railroad retirement on Form 1040 lines 5b and 6b.
  A['71'] = dollars(sources.reduce((s, x) => s + (x.type === '1099-INT' ? pos(x.treasuryInterest) : 0), 0) + pos(facts.usObligationDividends)) + typedCode('71-utah-muni');
  const marks = panelRows(ctx, 'ut-retirement');
  const distributions = fed.retirementDistributions || [];
  const markOf = (id: number) => String((marks.find(r => String(r.sourceId) === String(id)) || {}).kind || '');
  const railroadSs = dollars(pos(facts.railroadSocialSecurity));
  A['78'] = dollars(distributions.filter(d => markOf(d.id) === 'railroad').reduce((s, d) => s + pos(d.taxable), 0)) + railroadSs;
  ['77', '79', '82', '85', '88', '89', '90'].forEach(c => { A[c] = typedCode(c); });
  A['ss-repayment'] = year >= 2026 ? typedCode('91-ss-repayment') : 0;
  L['8'] = A['71'] + A['77'] + A['78'] + A['79'] + A['82'] + A['85'] + A['88'] + A['89'] + A['90'] + A['ss-repayment'];
  L['9'] = L['6'] - L['7'] - L['8'];

  // ---- Lines 10-22: tax, taxpayer tax credit, qualified exempt taxpayer.
  L['10'] = Math.max(0, dollars(L['9'] * rules.rate));
  L['11'] = L['2d'] * rules.exemption;
  const deductionLines = fed.deductionLines || {};
  L['12'] = dollars(pos(deductionLines['12e'] ?? fed.deductionCalc.result));
  const ic = fed.itemizedCalc;
  const schA = ic.scheduleALines || {};
  const itemized = ic.chosenMethod === 'itemized';
  const salesTax = !!(input.itemizedDeductions as { salesTaxElection?: boolean } | undefined)?.salesTaxElection;
  L['13'] = L['11'] + L['12'];
  L['14'] = itemized && !salesTax ? dollars(Math.max(0, pos(schA['5e']) - pos(schA['5b']) - pos(schA['5c']))) : 0;
  L['15'] = L['13'] - L['14'];
  Object.assign(L, utTaxpayerCredit(L['9'], L['15'], st.key, rules));
  // Line 21: qualified exempt taxpayer worksheet.
  const stdRule = ic.standardDeductionRule || 'regular';
  L['QE-1'] = rules.exemptTest.on === 'federal_agi' ? L['4'] : L['9'];
  L['QE-2'] = stdRule === 'spouse_itemizes' ? 0 : stdRule === 'dependent' ? dollars(pos(ic.basicStandardDeduction)) : rules.exemptStandard[st.key];
  L['QE-3'] = rules.exemptTest.addSeniorDeduction ? dollars(pos(fed.additionalDeductionsCalc?.seniorDeduction)) : 0;
  L['QE-4'] = L['QE-2'] + L['QE-3'];
  L['QE-5'] = Math.max(0, L['QE-1'] - L['QE-4']);
  L['21'] = L['QE-5'] === 0 ? 1 : 0;
  L['22'] = L['21'] ? 0 : Math.max(0, L['10'] - L['20']);
  L['23'] = L['22'];

  // ---- TC-40A Part 3: apportionable nonrefundable credits (line 24).
  const sixB = dollars(pos(fed.socialSecurity?.taxable));
  const twoA = dollars(pos(fed.incomeLines?.['2a'] ?? box8));
  const magiFromTotal = L['6'] - A['57'] + twoA;
  const ageOk = (who: PersonRole) => {
    const dob = String((who === 'spouse' ? input.spouse : input.taxpayer)?.dateOfBirth || '');
    return /^\d{4}-\d{2}-\d{2}$/.test(dob) && dob <= rules.retirement.bornBy;
  };
  // Social Security benefits credit (AH).
  const SS: Record<string, number> = {};
  SS['1'] = sixB;
  SS['2'] = rules.socialSecurity.removeSubtracted ? Math.min(SS['1'], railroadSs + dollars(pos(facts.socialSecurityInOtherSubtractions))) : 0;
  SS['3'] = SS['1'] - SS['2'];
  SS['4'] = dollars(SS['3'] * rules.rate);
  SS['magi'] = (rules.socialSecurity.magiFrom === 'total_income' ? L['6'] : L['9']) - A['57'] + twoA;
  SS['over'] = Math.max(0, SS['magi'] - rules.socialSecurity.threshold[st.key]);
  SS['phase'] = dollars(SS['over'] * 0.025);
  SS['credit'] = Math.max(0, SS['4'] - SS['phase']);
  // Military retirement credit (AJ): the year's rate times taxable military retirement pay, per person.
  const military = distributions.filter(d => markOf(d.id) === 'military');
  const MIL = { credit: military.reduce((s, d) => s + dollars(pos(d.taxable) * rules.rate), 0) };
  // Retirement credit (18): born on or before Dec. 31, 1952; cannot be combined with AH or AJ.
  const RET: Record<string, number> = {};
  const eligible = (joint ? ['taxpayer', 'spouse'] as PersonRole[] : ['taxpayer'] as PersonRole[]).filter(ageOk).length;
  RET['1'] = eligible * rules.retirement.perPerson;
  RET['6'] = magiFromTotal;
  RET['8'] = Math.max(0, RET['6'] - rules.retirement.threshold[st.key]);
  RET['9'] = dollars(RET['8'] * 0.025);
  RET['10'] = Math.max(0, RET['1'] - RET['9']);
  const choice = String(facts.retirementChoice || 'auto');
  const useRetirement = choice === 'retirement' || (choice === 'auto' && RET['10'] > SS['credit'] + MIL.credit);
  A['18'] = useRetirement ? RET['10'] : 0;
  A['AH'] = useRetirement ? 0 : SS['credit'];
  A['AJ'] = useRetirement ? 0 : MIL.credit;
  if (RET['10'] > 0 && !useRetirement) notes.push('The retirement credit (code 18) is not claimed: the Social Security and military retirement credits are worth more, and the two cannot be combined.');
  // Earned income tax credit (AM): 20% of the federal credit, not more than Utah wages on W-2s (box 16).
  const utWages = ctx.documents.filter(d => d.kind === 'W-2').reduce((s, d) => s + pos(d.stateIncome), 0);
  A['AM-1'] = dollars(pos(fed.creditsCalc.eitc));
  A['AM'] = Math.min(dollars(A['AM-1'] * 0.2), dollars(utWages));
  // Child tax credit (AT).
  const kids = fed.dependentsCalc.fromList
    ? fed.dependentsCalc.people.filter(p => p.childTaxCredit).filter(p => { const a = ageAt(p); return a !== null && a >= rules.childCredit.minAge && a <= rules.childCredit.maxAge; }).length
    : pos(facts.youngChildren);
  A['AT-1'] = kids;
  A['AT-2'] = kids * 1000;
  A['AT-7'] = magiFromTotal;
  A['AT-9'] = Math.max(0, A['AT-7'] - rules.childCredit.threshold[st.key]);
  A['AT-10'] = dollars(A['AT-9'] * 0.10);
  A['AT'] = Math.max(0, A['AT-2'] - A['AT-10']);
  // my529 credit (20): the credit on TC-675H box 1A (box 1B married filing jointly).
  A['20'] = dollars(pos(joint ? facts.my529Box1B : facts.my529Box1A));
  if (panelItems(ctx, 'ut-my529-credit').some(p => pos(p.amount) > 0)) notes.push('my529: enter the credit from form TC-675H (box 1A, or 1B filing jointly) in the Utah facts; the old contribution amount is no longer used.');
  // Health benefit plan credit (23): the year's rate times net premiums (worksheet line 7), at most $300 / $600 / $900.
  const healthCap = L['2d'] > 0 ? 900 : joint ? 600 : 300;
  A['23'] = Math.min(healthCap, dollars(pos(facts.healthPremiumsNet) * rules.rate));
  // Capital gain transactions credit (04) and gold and silver coin sale credit (26): the year's rate times the eligible gain.
  A['04'] = dollars(pos(facts.utahSmallBusinessGain) * rules.rate);
  A['26'] = dollars(pos(facts.goldSilverGain) * rules.rate);
  A['part3-other'] = dollars(pos(facts.otherApportionableCredits));
  const part3: [string, string, number][] = [
    ['04', 'Capital gain transactions credit', A['04']], ['18', 'Retirement credit', A['18']], ['20', 'my529 credit', A['20']],
    ['23', 'Health benefit plan credit', A['23']], ['26', 'Gold and silver coin sale credit', A['26']],
    ['AH', 'Social Security benefits credit', A['AH']], ['AJ', 'Military retirement credit', A['AJ']],
    ['AM', 'Earned income tax credit', A['AM']], ['AT', 'Child tax credit', A['AT']],
    ['other', 'Other apportionable nonrefundable credits (adoption, childcare)', A['part3-other']],
  ];
  L['24'] = part3.reduce((s, c) => s + c[2], 0);
  L['25'] = Math.max(0, L['23'] - L['24']);
  // Part 4: nonapportionable nonrefundable credits (line 26): the credit for tax paid to another state (TC-40S, code 17;
  // residents only here, the part-year return takes its own), plus the others typed.
  const osc: OtherStateCreditResult = ctx.residency === 'resident' ? utOtherStateCredit(ctx, rules, { tax: L['22'], income: L['4'] }) : { total: 0, credited: [], lines: {}, notes: [] };
  osc.notes.forEach(n => notes.push(n));
  A['17'] = dollars(osc.total);
  A['part4-other'] = dollars(pos(facts.otherNonapportionableCredits));
  L['26'] = A['17'] + A['part4-other'];
  L['27'] = Math.max(0, L['25'] - L['26']);

  // ---- Lines 28-32: contributions, recapture, use tax.
  L['28'] = dollars(pos(facts.voluntaryContributions));
  L['30'] = dollars(pos(facts.lowIncomeHousingRecapture));
  const useRows = panelRows(ctx, 'ut-use-tax');
  L['31'] = dollars(useRows.reduce((s, r) => s + Math.max(0, pos(r.purchases) * Math.min(0.2, pos(r.rate)) + pos(r.grocery) * 0.03 - pos(r.taxPaidElsewhere)), 0));
  L['32'] = L['27'] + L['28'] + L['30'] + L['31'];

  // ---- Payments and refundable credits, lines 33-38.
  const wh = stateWithholding(ctx);
  L['33'] = dollars(wh.amount);
  const paid = paymentsFromPanel(ctx, { estimated: '34', priorYearOverpayment: '34', extension: '34' });
  L['34'] = dollars(paid.reduce((s, p) => s + p.amount, 0));
  L['36'] = dollars(pos(facts.nonapportionableRefundable));
  L['37'] = dollars(pos(facts.apportionableRefundable));
  L['38'] = L['33'] + L['34'] + L['36'] + L['37'];
  L['39'] = Math.max(0, L['32'] - L['38']);
  L['42'] = Math.max(0, L['38'] - L['32']);
  L['43'] = Math.min(L['42'], dollars(pos(facts.my529Deposit) + pos(facts.applyToNextYear)));
  if (L['43'] > 0) notes.push('Part of the refund goes to my529 or next year\'s tax (line 43); the refund shown is the whole of line 42.');

  // ---- Notes.
  if (L['21']) notes.push('Qualified exempt taxpayer: income is not over the federal standard deduction, so no Utah income tax is due (line 21).');
  if (!fed.dependentsCalc.fromList && pos(facts.youngChildren) === 0 && L['2a'] > 0) notes.push('Utah child tax credit: enter the dependents with dates of birth so the credit can count children of the right age.');
  rules.provisional.forEach(n => notes.push(n));

  // ---- Credits and payments for the engine.
  const cr: StateCredit[] = part3.filter(c => c[2] > 0).map(c => ({ id: `tc40a_${c[0].toLowerCase()}`, line: '24', label: `${c[1]} (TC-40A Part 3${c[0] === 'other' ? '' : `, code ${c[0]}`})`, amount: c[2], refundable: false }));
  if (A['17'] > 0) cr.push({ id: 'other_states', line: '26', label: 'Credit for income tax paid to another state (TC-40S, code 17)', amount: A['17'], refundable: false });
  if (A['part4-other'] > 0) cr.push({ id: 'tc40a_part4', line: '26', label: 'Other nonapportionable nonrefundable credits (TC-40A Part 4)', amount: A['part4-other'], refundable: false });
  if (L['36'] > 0) cr.push({ id: 'tc40a_part5', line: '36', label: 'Nonapportionable refundable credits (TC-40A Part 5)', amount: L['36'], refundable: true });
  if (L['37'] > 0) cr.push({ id: 'tc40a_part6', line: '37', label: 'Apportionable refundable credits (TC-40A Part 6)', amount: L['37'], refundable: true });
  const payments: StatePayment[] = [];
  if (L['33'] > 0) payments.push({ id: 'withholding', line: utLineKey('33', year) || '33', label: 'Utah income tax withheld (TC-40W)', amount: L['33'], sourceIds: wh.sourceIds });
  paid.forEach(p => payments.push({ ...p, amount: dollars(p.amount), line: utLineKey('34', year) || '34' }));
  const otherTaxes: StateLine[] = [];
  if (L['28']) otherTaxes.push({ line: utLineKey('28', year) || '28', label: 'Voluntary contributions', amount: L['28'] });
  if (L['30']) otherTaxes.push({ line: utLineKey('30', year) || '30', label: 'Recapture of low-income housing credit', amount: L['30'] });
  if (L['31']) otherTaxes.push({ line: utLineKey('31', year) || '31', label: 'Utah use tax', amount: L['31'] });

  // ---- Lines in the year's printed numbering, with the worksheets.
  const lines: Record<string, number> = {};
  Object.keys(L).forEach(k => { const key = utLineKey(k, year); if (key) lines[key] = L[k]; });
  Object.entries(A).forEach(([k, v]) => { lines[`A-${k}`] = v; });
  Object.entries(SS).forEach(([k, v]) => { lines[`SS-${k}`] = v; });
  Object.entries(RET).forEach(([k, v]) => { lines[`RET-${k}`] = v; });
  Object.assign(lines, osc.lines);
  const step = (k: string, label: string): StateLine => ({ line: utLineKey(k, year) || '', label, amount: L[k] ?? 0 });
  const steps: StateLine[] = [
    step('4', 'Federal adjusted gross income'), step('5', 'Additions (TC-40A Part 1)'), step('7', 'State tax refund'),
    step('8', 'Subtractions (TC-40A Part 2)'), step('9', 'Utah taxable income'), step('10', 'Utah tax'),
    step('20', 'Taxpayer tax credit'), step('22', 'Utah income tax'), step('24', 'Apportionable nonrefundable credits'),
    step('26', 'Nonapportionable nonrefundable credits'), step('32', 'Total tax, use tax and additions'),
    step('38', 'Withholding and refundable credits'), step('42', 'Refund'), step('39', 'Tax due'),
  ];

  return {
    filingStatus: st.code,
    filingStatusLabel: st.label,
    startingPoint: { label: 'Form TC-40: federal adjusted gross income', amount: L['4'] },
    stateIncome: L['9'],
    deductions: 0,
    exemptions: 0,
    taxableIncome: L['9'],
    taxBeforeCredits: L['22'],
    credits: cr,
    otherTaxes,
    payments,
    lines,
    steps,
    notes,
    creditedStates: osc.credited,
    creditBase: { income: L['9'], tax: Math.max(0, L['25'] - A['part4-other']) },
  };
}

/**
 * TC-40S, Credit for Income Tax Paid to Another State (2024 and 2025 forms; TC-40 instructions, TC-40A Part 4 code 17),
 * for each state: line 1 federal AGI taxed by both Utah and the other state (the income received while a Utah resident
 * that the income split sources to it, at most the income it taxed); line 2 federal AGI (TC-40 line 4); line 3 = 1 / 2
 * to four decimal places, not over 1.0000 (exposed x 10,000); line 4 Utah income tax, TC-40 line 22 (as printed for
 * part-year residents too: the instructions add nothing for that line); line 5 = 4 x 3; line 6 the tax paid to the other
 * state (its tax after its own credits; a part-year resident prorates it to the income on line 1); line 7 the lesser of
 * 5 and 6. Lines are prefixed `S-<state>-`. Nonresidents do not qualify.
 */
export function utOtherStateCredit(ctx: StateContext, _rules: UtYearRules, home: OtherStateCreditHome): OtherStateCreditResult {
  const out: OtherStateCreditResult = { total: 0, credited: [], lines: {}, notes: [] };
  if (ctx.residency === 'nonresident') return out;
  const line2 = dollars(home.income);
  const line4 = dollars(Math.max(0, home.tax));
  creditableReturns(ctx).forEach(r => {
    const base = otherStateBase(r);
    const otherIncome = dollars(Math.max(0, base.income));
    const line1 = Math.max(0, Math.min(dollars(sourcedWhileResident(ctx, r)['11'] || 0), otherIncome));
    if (line1 <= 0) return;
    const line3 = line2 <= 0 ? 1 : Math.min(1, Math.round((line1 / line2) * 10000 + 1e-9) / 10000);
    const line5 = dollars(line4 * line3);
    const line6 = ctx.residency === 'part_year' && otherIncome > 0 ? dollars(base.tax * Math.min(1, line1 / otherIncome)) : dollars(base.tax);
    const line7 = Math.max(0, Math.min(line5, line6));
    const p = `S-${r.state}-`;
    Object.assign(out.lines, { [p + '1']: line1, [p + '2']: line2, [p + '3-x10000']: Math.round(line3 * 10000), [p + '4']: line4, [p + '5']: line5, [p + '6']: line6, [p + '7']: line7 });
    out.credited.push({ fromState: r.state, sourceTaxPaid: line6, homeAttributableTax: line5, creditAllowed: line7 });
    out.total += line7;
  });
  if (out.credited.length) out.notes.push(`TC-40S: line 1 is the federal AGI received while a Utah resident that the other state also taxes, as the income split gives it; line 6 is the other state's tax as its return here figures it, after its own credits${ctx.residency === 'part_year' ? ', prorated to the income on line 1' : ''} (not the W-2 withholding). Keep a signed copy of the other state's return.`);
  return out;
}

/** TC-40B line 39: column A over column B, four decimal places, between 0 and 1; 0 when either column is zero. */
export function utIncomeRatio(utah: number, total: number): number {
  if (!utah || !total) return 0;
  return Math.min(1, Math.max(0, Math.round((utah / total) * 10000 + 1e-9) / 10000));
}

/**
 * Part-year resident (WP-M1): TC-40 through line 24 as a full-year resident, then Schedule TC-40B (column A Utah income:
 * all income of the resident period plus Utah-source income of the nonresident period; column B total income), the tax
 * of line 23 less the apportionable credits of line 24 times the line 39 decimal (line 41, to TC-40 line 25), then the
 * rest of TC-40 with the apportionable refundable credits (TC-40A Part 6) apportioned too. The lines here use the
 * 2024-2025 numbering; the 2026 TC-40 lines are renumbered as the module prints them (the TC-40B lines do not change).
 */
function computeUtPartYear(ctx: StateContext, rules: UtYearRules): StateComputation {
  // A nonresident files the same TC-40B with the nonresident split (WP-M2): column A holds only Utah-source income, and
  // there is no credit for tax paid to another state.
  const nr = ctx.residency === 'nonresident';
  const py = (nr ? ctx.nonresident : ctx.partYear)!;
  const year = ctx.year;
  const full = computeUt(ctx, rules);
  const FL = full.lines;
  const at = (k: string) => num(FL[utLineKey(k, year) || '']);
  const A = (k: string) => num(FL[`A-${k}`]);
  const facts = panelRows(ctx, 'ut-facts')[0] || {};
  const col = (k: string) => py.lines[k] || { federal: 0, resident: 0, sourced: 0, state: 0, basis: 'days' as const };
  const share = (...keys: string[]) => {
    const fedT = keys.reduce((t, k) => t + col(k).federal, 0);
    return fedT ? Math.min(1, Math.max(0, keys.reduce((t, k) => t + col(k).state, 0) / fedT)) : py.dayShare;
  };
  const notes = full.notes.slice();
  const B: Record<string, number> = {};

  // ---- Lines 1-14: Utah (A) and total (B) income, from the residency split.
  const incomeMap: [string, string[]][] = [
    ['1', ['1z']], ['2', ['2b']], ['3', ['3b']], ['4', ['4b', '5b']], ['5', ['6b']], ['6', ['s1-1']], ['7', ['s1-2a']],
    ['8', ['s1-3']], ['9', ['7']], ['10', ['s1-4']], ['11', ['s1-5']], ['12', ['s1-6']], ['13', ['s1-7']], ['14', ['s1-8a', 's1-8b', 's1-8p', 's1-8z']],
  ];
  incomeMap.forEach(([l, keys]) => {
    B[`${l}A`] = dollars(keys.reduce((t, k) => t + col(k).state, 0));
    B[`${l}B`] = dollars(keys.reduce((t, k) => t + col(k).federal, 0));
  });
  // Line 15: additions (TC-40A Part 1). Non-Utah municipal interest (code 57) in the proportion of the interest and
  // dividends of the Utah column; the additions typed by code as entered.
  B['15B'] = at('5');
  B['15A'] = dollars(A('57') * share('2b', '3b')) + (at('5') - A('57') - A('51-figured'))
    + (A('51-figured') ? dollars(lumpSumTotal(ctx, lumpSumTaxedAmount, 'receivedAsResident')) : 0);
  const sumCol = (from: number, to: number, side: 'A' | 'B') => {
    let t = 0;
    for (let i = from; i <= to; i++) t += num(B[`${i}${side}`]);
    return t;
  };
  B['18A'] = sumCol(1, 15, 'A');
  B['18B'] = sumCol(1, 15, 'B');

  // ---- Lines 19-36: adjustments. Column B: the federal adjustments (HSA 21, SEP 24, IRA 28 and student loan interest 29
  // as figured; the others together, lines 19-20, 22-23, 25-27 and 36). Column A: the adjustments of the Utah column, in
  // the proportion of the residency split of the adjustments (by days unless assigned).
  const sa = ctx.federal.schedule1Adjustments;
  const adjTotal = B['1B'] + B['2B'] + B['3B'] + B['4B'] + B['5B'] + B['6B'] + B['7B'] + B['8B'] + B['9B'] + B['10B'] + B['11B'] + B['12B'] + B['13B'] + B['14B'] - at('4');
  const adjShare = col('adj').federal ? Math.min(1, Math.max(0, col('adj').state / col('adj').federal)) : py.dayShare;
  B['21B'] = dollars(pos(sa?.hsa?.deduction));
  B['24B'] = dollars(pos(sa?.seRetirement?.deduction));
  B['28B'] = dollars(pos(sa?.ira?.deduction));
  B['29B'] = dollars(pos(sa?.studentLoanInterest));
  B['other-adjB'] = adjTotal - B['21B'] - B['24B'] - B['28B'] - B['29B'];
  ['21', '24', '28', '29', 'other-adj'].forEach(l => { B[`${l}A`] = dollars(B[`${l}B`] * adjShare); });
  // Line 32: the state tax refund, in the Utah column in the proportion it is in the Utah column of line 6.
  B['32B'] = at('7');
  B['32A'] = dollars(B['32B'] * share('s1-1'));
  // Line 33: subtractions (TC-40A Part 2). U.S. government interest (code 71) by the interest and dividends of the Utah
  // column, railroad retirement (code 78) by the pensions and Social Security of the Utah column; the rest as entered.
  B['33B'] = at('8');
  B['33A'] = dollars(A('71') * share('2b', '3b')) + dollars(A('78') * share('4b', '5b', '6b')) + (at('8') - A('71') - A('78'));
  B['37A'] = B['21A'] + B['24A'] + B['28A'] + B['29A'] + B['other-adjA'] + B['32A'] + B['33A'];
  B['37B'] = B['21B'] + B['24B'] + B['28B'] + B['29B'] + B['other-adjB'] + B['32B'] + B['33B'];
  B['38A'] = B['18A'] - B['37A'];
  B['38B'] = B['18B'] - B['37B'];

  // ---- Lines 39-41: the decimal and the Utah tax.
  const ratio = utIncomeRatio(B['38A'], B['38B']);
  B['39-x10000'] = Math.round(ratio * 10000);
  B['40'] = Math.max(0, at('22') - at('24'));
  B['41'] = dollars(B['40'] * ratio);

  // ---- TC-40 from line 25.
  const L: Record<string, number> = {};
  L['25'] = B['41'];
  // Line 26: nonapportionable nonrefundable credits: the credit for tax paid to another state (TC-40S, part-year
  // residents only) and the others typed.
  const osc: OtherStateCreditResult = nr ? { total: 0, credited: [], lines: {}, notes: [] } : utOtherStateCredit(ctx, rules, { tax: at('22'), income: at('4') });
  const allowed17 = Math.min(L['25'], dollars(osc.total));
  const part4 = Math.min(L['25'] - allowed17, A('part4-other'));
  L['26'] = allowed17 + part4;
  L['27'] = Math.max(0, L['25'] - L['26']);
  ['28', '30', '31', '33', '34', '36'].forEach(k => { L[k] = at(k); });
  L['32'] = L['27'] + L['28'] + L['30'] + L['31'];
  L['37-full'] = at('37');
  L['37'] = dollars(L['37-full'] * ratio);
  L['38'] = L['33'] + L['34'] + L['36'] + L['37'];
  L['39'] = Math.max(0, L['32'] - L['38']);
  L['42'] = Math.max(0, L['38'] - L['32']);
  L['43'] = Math.min(L['42'], dollars(pos(facts.my529Deposit) + pos(facts.applyToNextYear)));

  const lines: Record<string, number> = { ...FL };
  Object.entries(L).forEach(([k, v]) => {
    if (k === '37-full') { lines['A-part6-before-apportionment'] = v; return; }
    const key = utLineKey(k, year); if (key) lines[key] = v;
  });
  lines['A-17'] = dollars(osc.total);
  Object.entries(B).forEach(([k, v]) => { lines[`B-${k}`] = v; });
  Object.assign(lines, osc.lines);
  osc.notes.forEach(n => notes.push(n));

  if (nr) notes.unshift(`Nonresident (TC-40B): the tax as a full-year resident less the apportionable nonrefundable credits (line 40, ${B['40'].toLocaleString('en-US')}) is multiplied by Utah-source income over total income (line 39, ${ratio.toFixed(4)}).`);
  else notes.unshift(`Part-year resident (Utah ${py.label}): the tax as a full-year resident less the apportionable nonrefundable credits (TC-40B line 40, ${B['40'].toLocaleString('en-US')}) is multiplied by Utah income over total income (line 39, ${ratio.toFixed(4)}).`);
  if (L['37-full']) notes.push('Apportionable refundable credits (TC-40A Part 6) are multiplied by the TC-40B line 39 decimal.');
  if (B['37B'] - B['32B'] - B['33B']) notes.push('Adjustments (TC-40B lines 19-36): column A takes each adjustment in the proportion of your adjustments that belong to the Utah period (by days unless you assigned them). Moving expenses into Utah of the armed forces belong in column A in full: assign them to the Utah period.');
  if (at('5') - A('57') || at('8') - A('71') - A('78')) notes.push('TC-40A additions and subtractions you typed by code are in the Utah column as entered; enter only the Utah part of each.');
  if (!nr && num(py.lines['9']?.sourced) > 0) notes.push('Utah-source income of your nonresident period is in the Utah column (W-2 state lines and assigned items).');
  if (nr) notes.push('Column A holds the income sourced to Utah (W-2 state lines, Utah rental property and assigned items). A nonresident who worked in Utah 20 days or less with no other Utah income, living in a state that does not tax nonresident wages, need not file; that test is not applied here.');

  const cr: StateCredit[] = [];
  if (allowed17 > 0) cr.push({ id: 'other_states', line: utLineKey('26', year) || '26', label: 'Credit for income tax paid to another state (TC-40S, code 17)', amount: allowed17, refundable: false });
  if (part4 > 0) cr.push({ id: 'tc40a_part4', line: utLineKey('26', year) || '26', label: 'Other nonapportionable nonrefundable credits (TC-40A Part 4)', amount: part4, refundable: false });
  if (L['36'] > 0) cr.push({ id: 'tc40a_part5', line: utLineKey('36', year) || '36', label: 'Nonapportionable refundable credits (TC-40A Part 5)', amount: L['36'], refundable: true });
  if (L['37'] > 0) cr.push({ id: 'tc40a_part6', line: utLineKey('37', year) || '37', label: 'Apportionable refundable credits (TC-40A Part 6), apportioned', amount: L['37'], refundable: true });
  const step = (k: string, label: string): StateLine => ({ line: `B-${k}`, label, amount: B[k] ?? 0 });
  const tc = (k: string, label: string): StateLine => ({ line: utLineKey(k, year) || '', label, amount: L[k] ?? 0 });
  const steps: StateLine[] = [
    { line: utLineKey('9', year) || '9', label: 'Utah taxable income (as a full-year resident)', amount: at('9') },
    step('38A', 'Utah income (TC-40B line 38, column A)'), step('38B', 'Total income (TC-40B line 38, column B)'),
    step('39-x10000', 'Utah decimal (x 10,000)'), step('40', 'Net tax as a full-year resident'), step('41', 'Utah tax'),
    tc('26', 'Nonapportionable nonrefundable credits'), tc('32', 'Total tax, use tax and additions'),
    tc('38', 'Withholding and refundable credits'), tc('42', 'Refund'), tc('39', 'Tax due'),
  ];
  return {
    ...full,
    stateIncome: B['38A'],
    taxBeforeCredits: B['41'],
    credits: cr,
    lines,
    steps,
    notes,
    creditedStates: osc.credited.length ? osc.credited : undefined,
    creditBase: { income: B['38A'], tax: Math.max(0, L['25'] - part4) },
  };
}

const PANELS: StatePanelDef[] = [
  {
    key: 'ut-facts', section: 'credits', title: 'Utah return facts',
    officialTitle: 'Form TC-40 and TC-40A',
    shortExplanation: 'Facts for Utah lines and credits your federal inputs do not hold: interest exempt in Utah, railroad Social Security, the my529 credit from TC-675H, health insurance premiums, credits figured on other forms, contributions and refund choices.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'utahExemptInterest', label: 'Part of tax-exempt interest (1099-INT box 8, 1099-DIV box 12) from Utah bonds, issuers that do not tax Utah bonds, or bonds bought before 2003', kind: 'money' },
      { key: 'usObligationDividends', label: 'Fund dividends paid from U.S. government obligations (code 71)', kind: 'money' },
      { key: 'railroadSocialSecurity', label: 'Railroad retirement benefits included in Form 1040 line 6b (RRB-1099, code 78)', kind: 'money' },
      { key: 'socialSecurityInOtherSubtractions', label: 'Social Security benefits included in the Native American subtraction (code 77)', kind: 'money' },
      { key: 'retirementChoice', label: 'Born before 1953: retirement credit or Social Security / military credits', kind: 'select', options: [['auto', 'Take whichever is larger'], ['retirement', 'Retirement credit (code 18)'], ['social_security', 'Social Security and military retirement credits']] },
      { key: 'youngChildren', label: 'Child tax credit children of the qualifying age (only when dependents are entered as counts)', kind: 'number' },
      { key: 'my529Box1A', label: 'my529 credit: TC-675H box 1A (single, HOH, MFS, QSS)', kind: 'money' },
      { key: 'my529Box1B', label: 'my529 credit: TC-675H box 1B (married filing jointly)', kind: 'money' },
      { key: 'healthPremiumsNet', label: 'Health benefit plan premiums after the exclusions (worksheet line 7)', kind: 'money' },
      { key: 'utahSmallBusinessGain', label: 'Capital gain reinvested in a qualified Utah small business (code 04)', kind: 'money' },
      { key: 'goldSilverGain', label: 'Net gain on gold and silver coins, not more than Schedule D line 16 (code 26)', kind: 'money' },
      { key: 'otherApportionableCredits', label: 'Other TC-40A Part 3 credits (adoption, employer childcare)', kind: 'money' },
      { key: 'otherNonapportionableCredits', label: 'TC-40A Part 4 credits other than tax paid to another state', kind: 'money' },
      { key: 'nonapportionableRefundable', label: 'TC-40A Part 5 refundable credits', kind: 'money' },
      { key: 'apportionableRefundable', label: 'TC-40A Part 6 refundable credits (refundable adoption)', kind: 'money' },
      { key: 'voluntaryContributions', label: 'Voluntary contributions (TC-40 page 3, Part 4)', kind: 'money' },
      { key: 'lowIncomeHousingRecapture', label: 'Recapture of low-income housing credit', kind: 'money' },
      { key: 'my529Deposit', label: 'Part of the refund to deposit into my529', kind: 'money' },
      { key: 'applyToNextYear', label: 'Part of the refund to apply to next year', kind: 'money' },
    ],
  },
  {
    key: 'ut-retirement', section: 'adjustments', title: 'Utah retirement benefits (railroad, military)',
    officialTitle: 'TC-40A code 78 • code AJ',
    shortExplanation: 'Mark each 1099-R that is railroad retirement (subtracted, code 78) or military retirement pay (military retirement credit, code AJ).',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add 1099-R',
    fields: [
      { key: 'sourceId', label: '1099-R (its number in the income list)', kind: 'number' },
      { key: 'kind', label: 'Utah treatment', kind: 'select', options: [['railroad', 'Railroad retirement (code 78)'], ['military', 'Military retirement pay (code AJ)']] },
    ],
  },
  {
    key: 'ut-tc40a', section: 'adjustments', title: 'Other Utah additions and subtractions (TC-40A Parts 1-2)',
    officialTitle: 'TC-40A Parts 1 and 2',
    shortExplanation: 'Additions and subtractions the federal inputs do not hold, each by its code.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add TC-40A item',
    fields: [{ key: 'code', label: 'Code', kind: 'select', options: TYPED }, { key: 'amount', label: 'Amount', kind: 'money' }],
  },
  {
    key: 'ut-use-tax', section: 'credits', title: 'Utah use tax',
    officialTitle: 'TC-40 line 31 (2026: line 28)',
    shortExplanation: 'Purchases used in Utah on which no sales tax was charged: the amount, the rate where delivered (Use Tax Rate Chart), grocery food at 3%, and sales tax paid to another state.',
    ratingKey: 'credits-other-dependents', size: 'sm', repeatable: true, addLabel: '+ Add location',
    fields: [
      { key: 'purchases', label: 'Purchases (except grocery food)', kind: 'money' },
      { key: 'rate', label: 'Use tax rate (decimal, e.g. 0.0725)', kind: 'number' },
      { key: 'grocery', label: 'Grocery food purchases', kind: 'money' },
      { key: 'taxPaidElsewhere', label: 'Sales tax paid to another state on these purchases', kind: 'money' },
    ],
  },
  { ...paymentsPanel('UT'), title: 'UT prepayments', officialTitle: 'TC-40 line 34 (2026: line 31)' },
];

export const UT: StateModule<UtYearRules> = {
  code: 'UT',
  name: 'Utah',
  forms: { resident: 'Form TC-40', nonresident: 'Form TC-40 with TC-40B' },
  years: UT_RULES,
  computeResident: computeUt,
  partYear: { method: 'income_ratio', form: 'Form TC-40 with TC-40B (part-year resident)', compute: computeUtPartYear },
  nonresident: { method: 'income_ratio', form: 'Form TC-40 with TC-40B (nonresident)', compute: computeUtPartYear },
  otherStateCredit: { form: 'TC-40S', compute: utOtherStateCredit },
  // The old table's nonresident method. Not used while `nonresident` is set.
  legacyNonresidentTax: (sourced, _status, rules) => {
    const taxable = Math.max(0, sourced);
    return { taxable, tax: taxable * rules.rate, deduction: 0 };
  },
  treatmentOfFederalLossAmounts: {
    // TC-40 instructions: "treat federal net operating losses on your Utah return in the same manner as" on the
    // federal one.
    netOperatingLoss: { kind: 'follows_federal' },
  },
  reciprocalWith: [],
  panels: PANELS,
};
