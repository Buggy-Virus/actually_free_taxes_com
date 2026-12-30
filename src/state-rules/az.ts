/**
 * Arizona (WP-S1): resident Form 140 for tax years 2024, 2025 and 2026, line by line, with Form 140 Schedule A
 * (itemized deduction adjustments), the standard deduction increase for charitable contributions (page 3), the
 * dependent tax credit, the family income tax credit, the increased excise tax credit and Form 140PTC.
 *
 * Sources, read 2026-11-30 on azdor.gov (sites/default/files/document/FORMS_INDIVIDUAL_<year>_...):
 * - Form 140 and its instructions for 2024 and 2025 (140_f.pdf, 140i.pdf): filing requirement (p. 1), filing status
 *   and exemption boxes (pp. 5-7), lines 12-36 (pp. 8-20), exemptions (pp. 20-21), deductions and tax (p. 21),
 *   dependent credit tables (pp. 21-22), family income tax credit (pp. 22-23), payments and refundable credits (pp.
 *   25-27), gifts and penalty (pp. 27-28), the capital gain worksheet (p. 32).
 * - Form 140 Schedule A and instructions (2025), Form 140PTC (2024, 2025), the 2026 Form 140ES worksheet, and the
 *   Individual Income Tax Highlights page (2025 changes).
 * The 2026 Form 140 is not published. 2026 uses the rate and the pension limit on the 2026 Form 140ES; the other
 * figures are the 2025 ones and are listed in AZ_RULES[2026].provisional.
 *
 * Part-year residents (WP-M1): Form 140PY, `computeAzPartYear`.
 *
 * WP-M2 (read 2026-12-03, FORMS_INDIVIDUAL_<year>_140NRi.pdf and FORMS_CREDIT_2024_309i.pdf / 2025_309_i.pdf,
 * 2025_309_f.pdf): nonresident Form 140NR (`computeAzNonresident`) and Form 309, the credit for taxes paid to another
 * state (`azForm309`, `azOtherStateCredit`). Arizona has no wage reciprocity. Its arrangement with California, Indiana,
 * Oregon and Virginia is a credit rule: an Arizona resident gets no Form 309 credit for tax paid to those states (they
 * credit Arizona tax on their nonresident returns), and a resident of those states gets a Form 309 credit on Form 140NR
 * for the tax paid at home on the Arizona-source income.
 *
 * Left to other packages: Form 140-SBI, Form 221 penalties.
 */
import type { FilingStatus, PersonRole, StateReturnCalculation, TaxYear } from '../types.js';
import type { OtherStateCreditHome, OtherStateCreditResult, StateComputation, StateContext, StateCredit, StateLine, StateModule, StatePanelDef, StatePayment, StateYearRulesBase } from './types.js';
import { amountTypedOnFormLine, creditableReturns, dollars, otherStateBase, sourcedWhileResident, twoRatioCredit, num, panelItems, panelRows, panelSum, paymentsFromPanel, paymentsPanel, pos, r2, stateWithholding, federalAdjustedGrossIncomeOnForm } from './common.js';
import { federalNetOperatingLossDeduction } from './net-operating-loss.js';
import { lumpSumOrdinaryPart, lumpSumTotal } from './lump-sum-distribution.js';
import { formRatio } from './residency.js';

const DOC = 'https://azdor.gov/sites/default/files/document';

export interface AzYearRules extends StateYearRulesBase {
  /** Line 46: "Multiply line 45 by 2.5% (.025)". */
  rate: number;
  /** Line 43 standard deduction, by Arizona filing status; also the filing requirement (gross income more than this). */
  standardDeduction: { single: number; joint: number; separate: number; hoh: number };
  /** Line 44: share of the charitable contributions that would have been allowed as itemized deductions. */
  charitableIncreaseRate: number;
  /** Lines 38-41: $ per box 8 (65 or over), box 9 (blind), box 40E (other) and box 11a (parents and grandparents). */
  exemptions: { age65: number; blind: number; other: number; parent: number };
  /** Line 29a: government pension exclusion per taxpayer. */
  pensionExclusion: number;
  /** Lines 34a / 34b: 529 and ABLE contributions per beneficiary (single; married filing joint). */
  savingsPerBeneficiary: { single: number; joint: number };
  /** Line 49: $ per dependent under 17 / 17 and over; FAGI above which it is reduced 5% per $1,000 (Table V). */
  dependentCredit: { under17: number; older: number; threshold: { joint: number; other: number }; step: number; stepRate: number };
  /** Line 50: maximum income by number of dependents (index 0 = none) per status, $ per person, maximum credit. */
  familyCredit: { joint: number[]; hoh: number[]; single: number; perPerson: number; maxJointHoh: number; maxOther: number };
  /** Line 56: FAGI limits (status 4 or 5; 6 or 7), $ per person, maximum per household. */
  exciseCredit: { limitJointHoh: number; limitOther: number; perPerson: number; max: number };
  /** Form 140PTC Schedules 1 (lived alone) and 2 (lived with others): upper end of each income row and its credit. */
  propertyTaxCredit: { alone: [number, number][]; withOthers: [number, number][] };
  /** Line 36 items D (adoption) and E (fireplace conversion) limits. */
  adoptionMax: number;
  fireplaceMax: number;
  /** Figures of this year that no published form for the year states (shown as a note on every return). */
  provisional: string[];
}

/** Form 140PTC 2024 and 2025 page 2: income rows and credits (Schedule 1 in $100 steps from $1,750, Schedule 2 in $150 steps from $2,500). */
const PTC_CREDITS = [502, 479, 457, 435, 412, 390, 368, 345, 323, 301, 279, 256, 234, 212, 189, 167, 145, 123, 100, 78, 56];
const PTC: AzYearRules['propertyTaxCredit'] = {
  alone: PTC_CREDITS.map((c, i): [number, number] => [1750 + i * 100, c]),
  withOthers: PTC_CREDITS.map((c, i): [number, number] => [2500 + i * 150, c]),
};

const COMMON = {
  rate: 0.025,
  // Lines 38-41 (2024 and 2025 instructions p. 20): $2,100, $1,500, $2,300, $10,000.
  exemptions: { age65: 2100, blind: 1500, other: 2300, parent: 10000 },
  pensionExclusion: 2500, // line 29a: "the amount you received or $2,500, whichever is less"
  savingsPerBeneficiary: { single: 2000, joint: 4000 }, // line 34: "$2,000 per beneficiary ($4,000 for a married couple filing a joint return)"
  // Line 49 and Tables III-V: $100 / $25; $200,000 / $400,000; reduced by 5% for each $1,000 (or part) over, none over $19,000.
  dependentCredit: { under17: 100, older: 25, threshold: { joint: 400000, other: 200000 }, step: 1000, stepRate: 0.05 },
  // Line 50 Tables I-III and Worksheet II (identical in 2024 and 2025).
  familyCredit: { joint: [20000, 20000, 23600, 27300, 31000], hoh: [20000, 20000, 20135, 23800, 25200, 26575], single: 10000, perPerson: 40, maxJointHoh: 240, maxOther: 120 },
  // Line 56: $25,000 (status 4 or 5) / $12,500 (6 or 7); $25 per person; "Maximum credit. $100.00".
  exciseCredit: { limitJointHoh: 25000, limitOther: 12500, perPerson: 25, max: 100 },
  propertyTaxCredit: PTC,
  adoptionMax: 40000, // line 36 item D
  fireplaceMax: 500, // line 36 item E
};

export const AZ_RULES: Partial<Record<TaxYear, AzYearRules>> = {
  2024: {
    ...COMMON,
    sources: [`${DOC}/FORMS_INDIVIDUAL_2024_140i.pdf`, `${DOC}/FORMS_INDIVIDUAL_2024_140_f.pdf`, `${DOC}/FORMS_INDIVIDUAL_2024_140PTC_f.pdf`, `${DOC}/FORMS_INDIVIDUAL_2024_140SCHA_f.pdf`],
    standardDeduction: { single: 14600, joint: 29200, separate: 14600, hoh: 21900 }, // 2024 instructions p. 21
    charitableIncreaseRate: 0.33, // 2024 instructions, line 44: "33% (.33)"
    provisional: [],
  },
  2025: {
    ...COMMON,
    sources: [`${DOC}/FORMS_INDIVIDUAL_2025_140i.pdf`, `${DOC}/FORMS_INDIVIDUAL_2025_140_f.pdf`, `${DOC}/FORMS_INDIVIDUAL_2025_140PTC_f.pdf`, `${DOC}/FORMS_INDIVIDUAL_2025_140SCHAi.pdf`],
    standardDeduction: { single: 15750, joint: 31500, separate: 15750, hoh: 23625 }, // 2025 instructions p. 21
    charitableIncreaseRate: 0.34, // 2025 instructions, line 44 and Form 140 page 3: "34% (.34)"
    provisional: [],
  },
  // 2026: the 2026 Form 140ES worksheet gives the 2.5% rate (line 19) and the $2,500 government pension limit (line 8).
  2026: {
    ...COMMON,
    sources: [`${DOC}/FORMS_INDIVIDUAL_2026_140ES_f.pdf`, `${DOC}/FORMS_INDIVIDUAL_2025_140i.pdf`],
    standardDeduction: { single: 15750, joint: 31500, separate: 15750, hoh: 23625 },
    charitableIncreaseRate: 0.34,
    provisional: [
      'The 2026 Arizona Form 140 is not published yet: the standard deduction ($15,750 / $31,500 / $23,625), the 34% charitable increase, the exemption amounts, the dependent, family income and excise credit tables and the Form 140PTC table are the 2025 figures. Arizona sets its standard deduction each year, so the 2026 amount may be higher.',
    ],
  },
};

/** Arizona filing status (Form 140 boxes 4-7; instructions p. 5): head of household also for a federal qualifying surviving spouse. */
export function azFilingStatus(status: FilingStatus): { code: '4' | '5' | '6' | '7'; label: string } {
  if (status === 'married_joint') return { code: '4', label: 'Married filing joint return' };
  if (status === 'head_of_household' || status === 'qualifying_surviving_spouse') return { code: '5', label: 'Head of household' };
  if (status === 'married_separate') return { code: '6', label: 'Married filing separate return' };
  return { code: '7', label: 'Single' };
}

/** Table V factor for the dependent tax credit: 5% less for each $1,000 (or part) of FAGI over the limit; 0 over $19,000. */
export function azDependentCreditFactor(fagi: number, joint: boolean, rules: AzYearRules): number {
  const t = rules.dependentCredit;
  const over = Math.ceil(fagi) - (joint ? t.threshold.joint : t.threshold.other);
  if (over <= 0) return 1;
  const steps = Math.ceil(over / t.step);
  return Math.max(0, Math.round((1 - steps * t.stepRate) * 100) / 100);
}

/** Form 140PTC Schedule 1 or 2: the credit for a household income. */
export function azPropertyTaxCreditTable(householdIncome: number, livedAlone: boolean, rules: AzYearRules): number {
  const rows = livedAlone ? rules.propertyTaxCredit.alone : rules.propertyTaxCredit.withOthers;
  const row = rows.find(([upTo]) => householdIncome <= upTo);
  return row ? row[1] : 0;
}

const OWNER: [string, string][] = [['taxpayer', 'Taxpayer'], ['spouse', 'Spouse']];
const ADDITIONS: [string, string][] = [
  ['16', 'Line 16: partnership income adjustment (Form 165 K-1 line 3, positive)'], ['17', 'Line 17: total federal depreciation'],
  ['A', '18A: married filing separately, community income adjustment'], ['B', '18B: fiduciary adjustment (Form 141AZ K-1 line 3, positive)'],
  ['C', '18C: ordinary income portion of lump-sum distributions'], ['D', '18D: items previously deducted for Arizona'],
  ['E', '18E-F: claim of right adjustments'], ['G', '18G: agricultural water conservation credit expenses'],
  ['H', '18H: basis adjustments for credits 338, 325, 315'], ['I', '18I: nonqualified 529 withdrawals'],
  ['J', '18J: nonprofit medical marijuana dispensary loss'], ['K', '18K: non-Arizona NOL carryforward from nonresident years'],
  ['L', '18L: non-Arizona capital loss carryforward from nonresident years'], ['M', '18M: ADA access expenditures added back'],
  ['N', '18N: child care facility amortization'], ['O', '18O: net capital loss from exchanges of legal tender'],
  ['P', '18P: entity-level income tax paid (Form 355)'], ['Q', '18Q: motion picture production costs (Form 334)'],
  ['R', '18R: other adjustments related to tax credits'], ['S', '18S: other additions'],
];
const SUBTRACTIONS: [string, string][] = [
  ['25', 'Line 25: net capital gain from investment in an Arizona qualified small business'], ['26', 'Line 26: recalculated Arizona depreciation'],
  ['27', 'Line 27: partnership income adjustment (Form 165 K-1 line 3, negative)'], ['31', 'Line 31: wages of an enrolled member earned on the tribe\'s reservation'],
  ['33', 'Line 33: net operating loss adjustment'], ['A', '36A: married filing separately, community income adjustment'],
  ['B', '36B: fiduciary adjustment (negative)'], ['C', '36C: federally taxable Arizona municipal interest'], ['D', '36D: adoption expenses (year of final order, up to $40,000)'],
  ['E', '36E: wood stove or gas fireplace conversion (up to $500)'], ['F', '36F: claim of right adjustment'], ['G', '36G: wages not deducted because of federal credits'],
  ['H', '36H: qualified state tuition program distributions'], ['I', '36I: installment sale income taxed by another state'], ['J', '36J: crops given to Arizona charities'],
  ['K', '36K: basis adjustment for property sold'], ['L', '36L: nonprofit medical marijuana dispensary income'], ['M', '36M: long-term care insurance premiums (only if not itemizing)'],
  ['N', '36N: ADA access expenditures'], ['O', '36O: exploration expenses deferred before 1990'], ['P', '36P-Q: marijuana establishment expenses'],
  ['R', '36R: net capital gain from exchanges of legal tender'], ['S', '36S-T: virtual currency airdrops, gas fees'], ['U', '36U: Arizona Families Tax Rebate'],
  ['V', '36V: other adjustments'],
];

/** Line 18K as typed: the part of the federal net operating loss deduction that Arizona does not allow. */
const typedNonArizonaLoss = (contextOfReturn: StateContext): number => amountTypedOnFormLine(contextOfReturn, 'az-additions', 'K', 'code');

function computeAz(ctx: StateContext, rules: AzYearRules): StateComputation {
  const year = ctx.year;
  const fedStatus = ctx.input.filingStatus;
  const status = azFilingStatus(fedStatus);
  const joint = status.code === '4';
  const people: PersonRole[] = joint ? ['taxpayer', 'spouse'] : ['taxpayer'];
  const ownerOf = (x: { owner?: unknown }): PersonRole => (joint && x.owner === 'spouse' ? 'spouse' : 'taxpayer');
  const fed = ctx.federal;
  const sources = ctx.input.otherIncome?.sources || [];
  const notes: string[] = [];
  const L: Record<string, number> = {};
  const dependentOfOther = !!(ctx.input.taxpayer?.canBeClaimedAsDependent || ctx.input.taxpayer?.claimedAsDependent);

  // ---- Boxes 8-11: exemptions and dependents.
  const ageOn31Dec = (dob?: string) => (/^\d{4}-\d{2}-\d{2}$/.test(dob || '') ? year - Number(dob!.slice(0, 4)) + (dob!.slice(5) === '01-01' ? 1 : 0) : null);
  const filer = (who: PersonRole) => (who === 'spouse' ? ctx.input.spouse : ctx.input.taxpayer) || {};
  let box8 = 0;
  let box9 = 0;
  people.forEach(p => {
    const f = filer(p);
    const notDependent = p === 'taxpayer' ? !dependentOfOther : !(f.canBeClaimedAsDependent || f.claimedAsDependent);
    if ((ageOn31Dec(f.dateOfBirth) ?? 0) >= 65 && notDependent) box8++;
    if (f.blind) box9++;
  });
  if (!ctx.input.taxpayer?.dateOfBirth && !ctx.input.taxpayer?.blind) {
    // No birth date: the federal line 12d boxes (a typed count) stand in for boxes 8 and 9.
    box8 = Math.min(joint ? 2 : 1, pos(fed.itemizedCalc.standardDeductionBoxes));
  }
  const ex = panelRows(ctx, 'az-exemptions')[0] || {};
  const box40E = Math.max(0, Math.round(num(ex.otherExemptions)));
  const box11a = Math.max(0, Math.round(num(ex.qualifyingParents)));
  const parentsAsDependents = Math.min(box11a, Math.max(0, Math.round(num(ex.parentsAreDependents))));
  let box10a = 0;
  let box10b = 0;
  if (fed.dependentsCalc?.fromList) {
    fed.dependentsCalc.people.filter(d => d.dependent).forEach(d => { if (d.age !== null && d.age < 17) box10a++; else box10b++; });
  } else {
    box10a = pos(ctx.input.dependents?.childrenCount);
    box10b = pos(ctx.input.dependents?.otherDependentsCount);
  }
  // A person claimed as a qualifying parent (11a) or under line 40 is not also counted for the dependent credit.
  box10b = Math.max(0, box10b - Math.max(0, Math.round(num(ex.dependentsClaimedAsParentsOrOther))));
  Object.assign(L, { '8': box8, '9': box9, '10a': box10a, '10b': box10b, '11a': box11a });

  // ---- Line 12-14: federal AGI; no small business income election (Form 140-SBI is not offered).
  L['12'] = dollars(federalAdjustedGrossIncomeOnForm(fed));
  L['13'] = 0;
  L['14'] = L['12'] - L['13'];

  // ---- Additions, lines 15-19.
  const interest = panelRows(ctx, 'az-interest-facts')[0] || {};
  const exemptInterest = sources.reduce((s, x) => s + (x.type === '1099-INT' ? pos(x.taxExemptInterest) - pos(x.taxExemptBondPremium) : 0)
    + (x.type === '1099-DIV' ? pos(x.exemptInterestDividends) : 0), 0);
  // Line 15: non-Arizona municipal interest not in FAGI (box 8 / box 12 less the Arizona bonds part), less related expenses.
  L['15'] = dollars(Math.max(0, Math.max(0, exemptInterest) - pos(interest.arizonaExemptInterest) + pos(interest.otherStateInterestNotReported) - pos(interest.relatedExpenses)));
  const adds: Record<string, number> = {};
  panelRows(ctx, 'az-additions').forEach(r => { const c = String(r.code || 'S'); adds[c] = (adds[c] || 0) + dollars(pos(r.amount)); });
  adds['K'] = dollars(typedNonArizonaLoss(ctx));
  // Line 18, item C: "Arizona law does not provide for averaging. Enter the amount of the distribution that you treated as
  // ordinary income on your federal return." Form 140PY line 31: "received while an Arizona resident".
  if (!adds['C']) adds['C'] = dollars(lumpSumTotal(ctx, lumpSumOrdinaryPart, 'receivedAsResident'));
  L['16'] = adds['16'] || 0;
  L['17'] = adds['17'] || 0;
  L['18'] = Object.entries(adds).filter(([c]) => c !== '16' && c !== '17').reduce((s, [, v]) => s + v, 0);
  L['19'] = L['14'] + L['15'] + L['16'] + L['17'] + L['18'];

  // ---- Lines 20-24: net capital gain and the 25% subtraction for long-term gain on assets acquired after 2011.
  const sd = fed.scheduleD?.lines || {};
  L['21'] = dollars(num(sd['7']));
  L['22'] = dollars(num(sd['15']));
  L['20'] = dollars(num(fed.incomeLines?.['7'] ?? (num(sd['7']) + num(sd['15']))));
  const cg = panelRows(ctx, 'az-capital-gains')[0] || {};
  // Worksheet line 1: net long-term gain or (loss) on sales whose acquisition date is after December 31, 2011 (an
  // inherited asset or a sale without a date does not qualify unless the user enters it), plus such gains entered.
  let post2011 = 0;
  (ctx.input.otherIncome?.capitalSales || []).forEach(s => {
    const acquired = (s.dateAcquired || '').trim();
    const sold = (s.dateSold || '').trim();
    const longTerm = s.term === 'long' || (!!acquired && !!sold && Number(sold.slice(0, 4)) * 372 + Number(sold.slice(5, 7)) * 31 + Number(sold.slice(8, 10)) - (Number(acquired.slice(0, 4)) * 372 + Number(acquired.slice(5, 7)) * 31 + Number(acquired.slice(8, 10))) > 372);
    if (longTerm && !s.inherited && acquired > '2011-12-31') post2011 += num(s.proceeds) - num(s.costBasis) + num(s.adjustmentAmount) + pos(s.washSaleLossDisallowed);
  });
  // Form 4797 sales of property acquired after 2011: the part of the gain on Schedule D line 11.
  (fed.form4797?.sales || []).forEach(sale => { if (sale.dateAcquired > '2011-12-31' && !sale.inherited) post2011 += sale.longTermCapitalGainPart; });
  post2011 += num(cg.post2011GainOther);
  const ws5 = dollars(post2011 + num(cg.legalTenderLossPost2011) - pos(cg.qsbGainPost2011) - pos(cg.legalTenderGainPost2011));
  L['23'] = Math.max(0, ws5);
  L['24'] = dollars(L['23'] * 0.25);

  // ---- Lines 25-34: other subtractions on page 1.
  const subs: Record<string, number> = {};
  panelRows(ctx, 'az-subtractions').forEach(r => { const c = String(r.code || 'V'); subs[c] = (subs[c] || 0) + dollars(pos(r.amount)); });
  L['25'] = subs['25'] || 0;
  L['26'] = subs['26'] || 0;
  L['27'] = subs['27'] || 0;
  // Line 28: U.S. obligation interest in FAGI (1099-INT box 3 and other).
  L['28'] = dollars(Math.max(0, sources.reduce((s, x) => s + (x.type === '1099-INT' ? pos(x.treasuryInterest) - pos(x.treasuryBondPremium) : 0), 0)) + pos(interest.usObligationOther));
  // Lines 29a / 29b: government pensions (up to $2,500 per person) and uniformed services retired pay (all), per 1099-R.
  const retire = panelRows(ctx, 'az-retirement');
  const gov: Record<PersonRole, number> = { taxpayer: 0, spouse: 0 };
  let uniformed = 0;
  (fed.retirementDistributions || []).forEach(d => {
    const facts = retire.find(r => String(r.sourceId) === String(d.id));
    if (!facts) return;
    if (facts.kind === 'uniformed') uniformed += pos(d.taxable);
    else if (facts.kind === 'government') gov[joint && d.owner === 'spouse' ? 'spouse' : 'taxpayer'] += pos(d.taxable);
  });
  L['29a'] = people.reduce((s, p) => s + Math.min(rules.pensionExclusion, dollars(gov[p])), 0);
  L['29b'] = dollars(uniformed);
  // Line 30: Social Security and railroad retirement benefits taxable federally.
  L['30'] = dollars(pos(fed.socialSecurity?.taxable));
  L['31'] = subs['31'] || 0;
  // Line 32: pay for active service in the armed forces, reserves or National Guard, per person.
  L['32'] = dollars(panelRows(ctx, 'az-military-pay').reduce((s, r) => s + pos(r.amount), 0));
  L['33'] = subs['33'] || 0;
  // Line 34: 529 and ABLE contributions per beneficiary.
  const perBen = joint ? rules.savingsPerBeneficiary.joint : rules.savingsPerBeneficiary.single;
  let s529 = 0;
  let sAble = 0;
  panelItems(ctx, 'az-529-deduction').forEach(item => {
    const rows = item.rows && item.rows.length ? item.rows : [{ contributed529: item.amount }];
    rows.forEach(r => {
      s529 += Math.min(perBen, dollars(pos(r.contributed529)));
      sAble += Math.min(perBen, dollars(pos(r.contributedAble)));
    });
  });
  L['34a'] = s529;
  L['34b'] = sAble;
  L['34c'] = s529 + sAble;
  L['35'] = L['19'] - (L['24'] + L['25'] + L['26'] + L['27'] + L['28'] + L['29a'] + L['29b'] + L['30'] + L['31'] + L['32'] + L['33'] + L['34c']);

  // ---- Line 36: other subtractions (page 6), with the limits the instructions give.
  const itemizeChoice = { itemize: false };
  const otherSub = (c: string) => subs[c] || 0;
  const l36Base = ['A', 'B', 'C', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'N', 'O', 'P', 'R', 'S', 'U', 'V'].reduce((s, c) => s + otherSub(c), 0)
    + Math.min(rules.adoptionMax, otherSub('D')) + Math.min(rules.fireplaceMax, otherSub('E'));
  const ltc = otherSub('M'); // long-term care premiums: only when not itemizing

  // ---- Lines 38-42: exemptions.
  L['38'] = box8 * rules.exemptions.age65;
  L['39'] = box9 * rules.exemptions.blind;
  L['40E'] = box40E;
  L['40'] = box40E * rules.exemptions.other;
  L['41'] = box11a * rules.exemptions.parent;

  // ---- Line 43: the larger of itemized deductions (federal Schedule A adjusted on Form 140 Schedule A) or the
  // standard deduction plus the line 44 increase for charitable contributions.
  const f = fed.itemizedCalc.scheduleALines || {};
  const adj = panelRows(ctx, 'az-itemized-adjustments')[0] || {};
  const A: Record<string, number> = {};
  A['1'] = dollars(pos(f['1'])); // medical and dental expenses
  A['2'] = dollars(pos(f['4'])); // medical allowed federally
  A['3'] = Math.max(0, A['1'] - A['2']);
  A['5'] = dollars(pos(adj.mortgageCreditCertificateInterest));
  A['6'] = dollars(pos(adj.charityClaimedForCredits));
  A['7'] = dollars(pos(adj.stateTaxClaimedForCredits));
  A['8'] = dollars(pos(adj.expensesForExemptIncome));
  A['11'] = dollars(pos(fed.itemizedCalc.totalItemized));
  A['13'] = A['11'] + A['3'] + A['5'];
  A['15'] = Math.max(0, A['13'] - (A['6'] + A['7'] + A['8']));
  const std = joint ? rules.standardDeduction.joint : status.code === '5' ? rules.standardDeduction.hoh : status.code === '6' ? rules.standardDeduction.separate : rules.standardDeduction.single;
  // Page 3: lines 1C-4C are the gifts that would be allowed if itemized (federal Schedule A line 14); 5C the part used for credits.
  const C: Record<string, number> = { '4C': dollars(pos(f['14'])), '5C': A['6'] };
  C['6C'] = Math.max(0, C['4C'] - C['5C']);
  C['7C'] = dollars(C['6C'] * rules.charitableIncreaseRate);
  const ownChoice = String(adj.deduction || '');
  itemizeChoice.itemize = ownChoice === 'itemized' ? true : ownChoice === 'standard' ? false : A['15'] > std + C['7C'];
  // Line 36 item M is allowed only to a filer who does not itemize.
  L['36'] = l36Base + (itemizeChoice.itemize ? 0 : ltc);
  L['37'] = L['35'] - L['36'];
  L['42'] = Math.max(0, L['37'] - (L['38'] + L['39'] + L['40'] + L['41']));
  L['43'] = itemizeChoice.itemize ? A['15'] : std;
  L['44'] = itemizeChoice.itemize ? 0 : C['7C'];
  L['45'] = Math.max(0, L['42'] - L['43'] - L['44']);
  L['46'] = dollars(L['45'] * rules.rate);
  L['47'] = dollars(pos(panelSum(ctx, 'az-credits-301', 'recapture')));
  L['48'] = L['46'] + L['47'];
  if (fedStatus === 'married_separate') notes.push('Married filing separately: Arizona is a community property state; each return reports half of the community income (Form 140 line 18A / 36A), and both spouses must itemize or both take the standard deduction.');

  // ---- Line 49: dependent tax credit (Tables I-V).
  const creditBefore = box10a * rules.dependentCredit.under17 + box10b * rules.dependentCredit.older;
  const factor = azDependentCreditFactor(L['12'], joint, rules);
  L['49-factor-pct'] = Math.round(factor * 100);
  L['49'] = dollars(creditBefore * factor);

  // ---- Line 50: family income tax credit (Worksheets I and II).
  const deps50 = box10a + box10b + parentsAsDependents;
  const income50 = L['42'] + L['38'] + L['39'] + L['40'] + L['41'] + L['13'];
  const maxIncome = joint ? rules.familyCredit.joint[Math.min(deps50, rules.familyCredit.joint.length - 1)]
    : status.code === '5' ? rules.familyCredit.hoh[Math.min(deps50, rules.familyCredit.hoh.length - 1)] : rules.familyCredit.single;
  L['50-income'] = income50;
  L['50'] = income50 <= maxIncome
    ? Math.min((deps50 + (joint ? 2 : 1)) * rules.familyCredit.perPerson, joint || status.code === '5' ? rules.familyCredit.maxJointHoh : rules.familyCredit.maxOther)
    : 0;

  // ---- Line 51: nonrefundable credits from Form 301 (typed total) and Form 309, the credit for taxes paid to other
  // states, which Arizona applies after every other credit, refundable ones included (Form 309 instructions, "Are You
  // Claiming Other Arizona Tax Credits?"); figured below once lines 56-58 are known.
  const form301 = dollars(pos(panelSum(ctx, 'az-credits-301', 'credits')));

  // ---- Payments and refundable credits, lines 53-59.
  const wh = stateWithholding(ctx);
  L['53'] = dollars(wh.amount);
  const other = paymentsFromPanel(ctx, { estimated: '54a', priorYearOverpayment: '54a', extension: '55' });
  L['54c'] = dollars(other.filter(p => p.id === 'estimated' || p.id === 'prior_year_overpayment').reduce((s, p) => s + p.amount, 0));
  L['55'] = dollars(other.find(p => p.id === 'extension')?.amount || 0);
  // Line 56: increased excise tax credit; line 57: property tax credit (Form 140PTC).
  const ptc = panelRows(ctx, 'az-property-tax-credit')[0];
  const tpAge = ageOn31Dec(ctx.input.taxpayer?.dateOfBirth) ?? 0;
  const ssnOk = (ctx.input.taxpayer?.idType || 'ssn') === 'ssn';
  const exciseEligible = !dependentOfOther && ssnOk && L['12'] <= (joint || status.code === '5' ? rules.exciseCredit.limitJointHoh : rules.exciseCredit.limitOther);
  L['56'] = exciseEligible ? Math.min(rules.exciseCredit.max, (box10a + box10b + parentsAsDependents + (joint ? 2 : 1)) * rules.exciseCredit.perPerson) : 0;
  L['57'] = 0;
  if (ptc && (tpAge >= 65 || ptc.ssi)) {
    const credit = azPropertyTaxCreditTable(dollars(pos(ptc.householdIncome)), !!ptc.livedAlone, rules);
    const taxes = dollars(pos(ptc.propertyTaxesPaid) + pos(ptc.rentPropertyTaxes));
    L['PTC-11'] = credit;
    L['PTC-14'] = taxes;
    L['57'] = Math.min(credit, taxes);
  }
  L['58'] = dollars(pos(panelSum(ctx, 'az-credits-301', 'refundable')));
  // Lines 49-51 together reduce the tax to no less than zero; Form 309 comes last. Its line 7 is line 46 less every
  // other credit, refundable or not; its line 9 is line 42 plus the exemptions on lines 38-41.
  let room = L['48'];
  const take = (amt: number) => { const a = Math.min(amt, room); room -= a; return a; };
  const allowed49 = take(L['49']);
  const allowed50 = take(L['50']);
  const allowed301 = take(form301);
  const home309: OtherStateCreditHome = {
    tax: Math.max(0, L['46'] - L['49'] - L['50'] - form301 - L['56'] - L['57'] - L['58']),
    income: L['42'] + L['38'] + L['39'] + L['40'] + L['41'],
  };
  const osc = ctx.residency === 'resident' ? azOtherStateCredit(ctx, rules, home309) : { total: 0, credited: [], lines: {}, notes: [] };
  Object.assign(L, osc.lines);
  osc.notes.forEach(n => notes.push(n));
  L['51-309'] = osc.total;
  const allowed309 = take(osc.total);
  L['51'] = allowed309 + allowed301;
  L['52'] = Math.max(0, L['48'] - L['49'] - L['50'] - L['51']);
  L['59'] = L['53'] + L['54c'] + L['55'] + L['56'] + L['57'] + L['58'];
  L['60'] = Math.max(0, L['52'] - L['59']);
  L['61'] = Math.max(0, L['59'] - L['52']);
  const payPanel = panelRows(ctx, 'az-payments')[0] || {};
  L['62'] = Math.min(L['61'], dollars(pos(payPanel.applyNextYear)));
  L['63'] = L['61'] - L['62'];
  L['64-74'] = dollars(pos(panelSum(ctx, 'az-gifts', 'amount')));
  L['76'] = 0; // estimated payment penalty (Form 221): not figured
  L['78'] = L['64-74'] + L['76'];
  L['79'] = Math.max(0, L['63'] - L['78']);
  L['80'] = L['60'] + Math.max(0, L['78'] - L['63']);

  // Filing requirement (instructions p. 1): gross income, less the income Arizona does not tax, more than the deduction.
  const azGross = L['12'] - L['28'] - L['29b'] - L['30'] - L['32'];
  if (azGross <= std && L['59'] === 0) notes.push(`Arizona gross income is not more than $${std.toLocaleString('en-US')}: a return is not required (instructions p. 1), except to get back tax withheld or claim a refundable credit.`);
  if (L['56'] > 0) notes.push('Increased excise tax credit: the credit is $100 at most per household; do not claim it if someone else in your household already did.');
  rules.provisional.forEach(n => notes.push(n));

  const credits: StateCredit[] = [];
  const credit = (id: string, line: string, label: string, amount: number, refundable: boolean) => { if (amount > 0) credits.push({ id, line, label, amount, refundable }); };
  credit('dependent', '49', 'Dependent tax credit', allowed49, false);
  credit('family_income', '50', 'Family income tax credit', allowed50, false);
  credit('other_states', '51', 'Credit for taxes paid to another state (Form 309)', allowed309, false);
  credit('form_301', '51', 'Nonrefundable credits from Form 301', allowed301, false);
  credit('excise', '56', 'Increased excise tax credit', L['56'], true);
  credit('property_tax', '57', 'Property tax credit (Form 140PTC)', L['57'], true);
  credit('other_refundable', '58', 'Other refundable credits (Forms 308-I, 334, 349)', L['58'], true);
  const payments: StatePayment[] = [];
  if (L['53']) payments.push({ id: 'withholding', line: '53', label: 'Arizona income tax withheld', amount: L['53'], sourceIds: wh.sourceIds });
  other.forEach(p => payments.push({ ...p, amount: dollars(p.amount) }));
  const otherTaxes: StateLine[] = [];
  if (L['47']) otherTaxes.push({ line: '47', label: 'Tax from recapture of credits (Form 301)', amount: L['47'] });
  if (L['64-74']) otherTaxes.push({ line: '64-74', label: 'Voluntary gifts', amount: L['64-74'] });

  const step = (line: string, label: string): StateLine => ({ line, label, amount: L[line] });
  const steps: StateLine[] = [
    step('12', 'Federal adjusted gross income'), step('19', 'Subtotal with additions'), step('24', 'Long-term capital gain subtraction (25%)'),
    step('28', 'U.S. obligation interest'), step('29a', 'Government pension exclusion'), step('29b', 'Uniformed services retired pay'),
    step('30', 'Social Security and railroad retirement benefits'), step('32', 'Active military pay'), step('34c', '529 and ABLE contributions'),
    step('36', 'Other subtractions'), step('37', 'Income after subtractions'), step('42', 'Arizona adjusted gross income'),
    step('43', itemizeChoice.itemize ? 'Itemized deductions' : 'Standard deduction'), step('44', 'Increase for charitable contributions'),
    step('45', 'Arizona taxable income'), step('46', 'Tax (2.5%)'), step('49', 'Dependent tax credit'), step('50', 'Family income tax credit'),
    step('51', 'Nonrefundable credits (Form 301)'), step('52', 'Balance of tax'), step('59', 'Payments and refundable credits'),
    step('60', 'Tax due'), step('61', 'Overpayment'), step('79', 'Refund'), step('80', 'Amount owed'),
  ];
  Object.assign(L, Object.fromEntries(Object.entries(A).map(([k, v]) => [`A-${k}`, v])), Object.fromEntries(Object.entries(C).map(([k, v]) => [`P3-${k}`, v])));
  return {
    filingStatus: status.code,
    filingStatusLabel: status.label,
    startingPoint: { label: 'Form 140 line 12: federal adjusted gross income', amount: L['12'] },
    stateIncome: L['42'],
    deductions: L['43'] + L['44'],
    exemptions: L['38'] + L['39'] + L['40'] + L['41'],
    taxableIncome: L['45'],
    taxBeforeCredits: L['46'],
    credits,
    otherTaxes,
    payments,
    lines: L,
    steps,
    notes,
    creditedStates: osc.credited,
    creditBase: { income: home309.income, tax: home309.tax },
  };
}

/** States whose nonresident returns give an Arizona resident no Form 309 credit (Form 309 instructions, 2024 and 2025). */
const AZ_NO_RESIDENT_CREDIT = ['AK', 'CA', 'FL', 'IN', 'NV', 'NH', 'OR', 'SD', 'TN', 'TX', 'VA', 'WA', 'WY'];
/** Residents of these states claim a Form 309 credit on Form 140NR for tax paid at home (same instructions). */
const AZ_NONRESIDENT_CREDIT_FOR = ['CA', 'IN', 'OR', 'VA'];

/**
 * Form 309 Part II, lines 7-17, for one other state: line 10 = 8 / 9 and line 15 = 13 / 14, each to four decimal
 * places and at most 1.0000; line 17 is the smaller of line 11 (7 x 10) and line 16 (12 x 15). Exported for the
 * instructions' worked examples.
 */
export function azForm309(o: { line7: number; line8: number; line9: number; line12: number; line13: number; line14: number }): Record<string, number> {
  const t = twoRatioCredit({ homeTax: o.line7, homeIncome: o.line9, doubleTaxedHome: o.line8, otherTax: o.line12, otherIncome: o.line14, doubleTaxedOther: o.line13, decimals: 4, round: dollars });
  return { '7': o.line7, '8': o.line8, '9': o.line9, '10-x10000': Math.round(t.homeRatio * 10000), '11': t.homeShare, '12': o.line12, '13': o.line13, '14': o.line14, '15-x10000': Math.round(t.otherRatio * 10000), '16': t.otherShare, '17': t.credit };
}

/**
 * Form 309 for every state it applies to. A resident or part-year resident: each other state's return that taxes income
 * received while an Arizona resident, except the states that credit Arizona tax themselves (`AZ_NO_RESIDENT_CREDIT`);
 * Part I line 6 is that income (from the income split), limited to the income the other state taxed. A nonresident who
 * lives in California, Indiana, Oregon or Virginia: the home state's tax, with line 8 the Arizona-source income and
 * line 14 the home state's income. Lines are prefixed `309-<state>-`.
 */
function azOtherStateCredit(ctx: StateContext, _rules: AzYearRules, home: OtherStateCreditHome): OtherStateCreditResult {
  const out: OtherStateCreditResult = { total: 0, credited: [], lines: {}, notes: [] };
  const add = (state: string, line8: number, line12: number, line13: number, line14: number) => {
    const f = azForm309({ line7: home.tax, line8, line9: home.income, line12, line13, line14 });
    Object.entries(f).forEach(([k, v]) => { out.lines[`309-${state}-${k}`] = v; });
    out.credited.push({ fromState: state, sourceTaxPaid: line12, homeAttributableTax: f['11'], creditAllowed: f['17'] });
    out.total += f['17'];
  };
  if (ctx.residency === 'nonresident') {
    const homes = ctx.nonresident?.homeStates || [];
    (ctx.otherStateReturns as StateReturnCalculation[]).filter(r => homes.includes(r.state) && AZ_NONRESIDENT_CREDIT_FOR.includes(r.state)).forEach(r => {
      const base = otherStateBase(r);
      const azSource = Math.max(0, dollars(ctx.nonresident?.lines['11']?.state || 0));
      const both = Math.min(azSource, Math.max(0, base.income));
      if (base.tax > 0 && both > 0) add(r.state, both, dollars(base.tax), both, dollars(base.income));
    });
    if (out.total > 0) out.notes.push(`Form 309: as a resident of ${out.credited.map(c => c.fromState).join(', ')}, you take the credit for the tax your home state charges on your Arizona-source income here; your home state gives no credit for Arizona tax. Line 12 is your home state's tax as this return figures it: check it against your filed home return.`);
    return out;
  }
  creditableReturns(ctx).forEach(r => {
    if (AZ_NO_RESIDENT_CREDIT.includes(r.state)) {
      out.notes.push(`No Form 309 credit for tax paid to ${r.state}: an Arizona resident claims it on the ${r.state} nonresident return instead (Form 309 instructions).`);
      return;
    }
    const base = otherStateBase(r);
    const both = Math.max(0, Math.min(dollars(sourcedWhileResident(ctx, r)['11'] || 0), dollars(base.income)));
    if (both > 0) add(r.state, both, dollars(base.tax), both, dollars(base.income));
  });
  if (out.credited.length) out.notes.push('Form 309: Part I line 6 is the income received while an Arizona resident that the other state also taxes, line 14 the income that state taxed; enter your own Schedule of Income Allocation figures if they differ. The credit is applied after every other credit.');
  return out;
}

/**
 * Form 140PY line 27 (2024 and 2025 instructions): line 26 / line 25 rounded to three decimal places, not over 1.000,
 * with the instructions' rules for zero and negative amounts.
 */
export function azIncomeRatio(azGross: number, fagi: number): number {
  if (azGross > 0 && fagi <= 0) return 1;
  if (azGross <= 0 && fagi > 0) return 0;
  if (azGross === 0 && fagi === 0) return 1;
  if (azGross === 0 && fagi < 0) return 0;
  if (azGross < 0 && fagi === 0) return 0;
  return formRatio(azGross, fagi, 3); // both positive, or both negative
}

/**
 * Part-year residents (WP-M1): Arizona Form 140PY, 2024 and 2025 (FORMS_INDIVIDUAL_<year>_140PY_f.pdf, 140PYi.pdf).
 *
 * Lines 15-26 have a FEDERAL column and an ARIZONA column ("that portion of your federal income received while you
 * were an Arizona resident", plus Arizona-source income while a nonresident): the residency split. Only the Arizona
 * column is taxed (line 26 Arizona gross income onward). Line 27, the Arizona income ratio (three places, at most
 * 1.000), prorates the exemptions (line 51) and the dependent tax credit (Table I line 4). The standard deduction "is not
 * prorated" (line 53 Tax Tip). Additions and subtractions count only for amounts in the Arizona column. The family
 * income tax credit and the increased excise tax credit are figured as on Form 140, from lines 51-52 and line 25.
 */
function computeAzPartYear(ctx: StateContext, rules: AzYearRules): StateComputation {
  // Form 140NR runs the same columns with the nonresident split (WP-M2); `nr` marks what differs.
  const nr = ctx.residency === 'nonresident';
  const py = (nr ? ctx.nonresident : ctx.partYear)!;
  const full = computeAz(ctx, rules);
  const F = full.lines;
  const L: Record<string, number> = {};
  const col = (k: string) => py.lines[k] || { federal: 0, resident: 0, sourced: 0, state: 0, basis: 'days' as const };
  // The Arizona part of an amount tied to an income line: the Arizona column over the federal column of that line.
  const share = (...keys: string[]) => {
    const fedT = keys.reduce((t, k) => t + col(k).federal, 0);
    return fedT ? Math.min(1, Math.max(0, keys.reduce((t, k) => t + col(k).state, 0) / fedT)) : py.dayShare;
  };
  // The Arizona part of one income item (a 1099-R), or null when the item is not on the return.
  const itemShare = (ref: string): number | null => {
    const it = py.items.find(i => i.ref === ref);
    if (!it || !it.amount) return null;
    return Math.min(1, Math.max(0, it.parts.reduce((s, p) => s + (p.periodState === 'AZ' || p.sourceState === 'AZ' ? p.amount : 0), 0) / it.amount));
  };
  const notes = full.notes.filter(n => !/a return is not required/.test(n));
  const joint = full.filingStatus === '4';

  // ---- Lines 15-26: FEDERAL and ARIZONA columns.
  const incomeMap: [string, string[]][] = [
    ['15', ['1z']], ['16', ['2b']], ['17', ['3b']], ['18', ['s1-1']], ['19', ['s1-3', 's1-6']], ['20', ['7']], ['21', ['s1-5']],
    ['22', ['4b', '5b', '6b', 's1-2a', 's1-4', 's1-7', 's1-8a', 's1-8b', 's1-8p', 's1-8z']],
  ];
  incomeMap.forEach(([line, keys]) => {
    L[`${line}-fed`] = dollars(keys.reduce((t, k) => t + col(k).federal, 0));
    L[line] = dollars(keys.reduce((t, k) => t + col(k).state, 0));
  });
  L['23-fed'] = incomeMap.reduce((t, [line]) => t + L[`${line}-fed`], 0);
  L['23'] = incomeMap.reduce((t, [line]) => t + L[line], 0);
  // Line 24: federal adjustments; the FEDERAL column is the total that makes line 25 equal federal AGI.
  L['25'] = F['12'];
  L['24-fed'] = L['23-fed'] - L['25'];
  L['24'] = dollars(col('adj').state);
  L['26'] = L['23'] - L['24'];
  const ratio = azIncomeRatio(L['26'], L['25']);
  L['27-x1000'] = Math.round(ratio * 1000);

  // ---- Lines 28-32: no small business election (Form 140PY-SBI is not offered); additions.
  L['28'] = 0;
  L['29'] = L['26'] - L['28'];
  L['30'] = F['17']; // depreciation: entered as the part included in Arizona gross income
  // Line 31: non-Arizona municipal interest "earned ... while an Arizona resident" (the 1099 amounts in the proportion
  // of the interest line), plus the other additions as entered.
  L['31A'] = dollars(F['15'] * share('2b'));
  // The Arizona column of line 22 already leaves out a loss from outside Arizona, so item K is not added to it again.
  const lossNotInColumn = federalNetOperatingLossDeduction(ctx.federal) ? dollars(typedNonArizonaLoss(ctx)) : 0;
  L['31'] = L['31A'] + F['16'] + F['18'] - lossNotInColumn;
  L['32'] = L['29'] + L['30'] + L['31'];

  // ---- Lines 33-39: capital gain subtraction on the Arizona column's gains.
  L['33'] = L['20'];
  L['36'] = Math.max(0, dollars(F['23'] * share('7')));
  L['37'] = dollars(L['36'] * 0.25);
  L['38'] = F['25'];
  L['39'] = L['32'] - L['37'] - L['38'];

  // ---- Lines 40-45: subtractions, each limited to what the Arizona column includes.
  L['40'] = F['26'];
  L['41a'] = F['34a'];
  L['41b'] = F['34b'];
  L['41c'] = F['34c'];
  L['42'] = dollars(F['28'] * share('2b'));
  L['43'] = dollars(F['30'] * share('6b'));
  // Page 6 items A and B: government pensions (the lesser of $2,500 or the amount "included on line 22 in the ARIZONA
  // column", per person) and uniformed services retired pay, from each 1099-R's Arizona part.
  const retire = panelRows(ctx, 'az-retirement');
  const gov: Record<PersonRole, number> = { taxpayer: 0, spouse: 0 };
  let uniformed = 0;
  (ctx.federal.retirementDistributions || []).forEach(d => {
    const facts = retire.find(r => String(r.sourceId) === String(d.id));
    if (!facts) return;
    const s = itemShare(`source:${d.id}`) ?? share('4b', '5b');
    if (facts.kind === 'uniformed') uniformed += pos(d.taxable) * s;
    else if (facts.kind === 'government') gov[joint && d.owner === 'spouse' ? 'spouse' : 'taxpayer'] += pos(d.taxable) * s;
  });
  L['44A'] = (joint ? (['taxpayer', 'spouse'] as PersonRole[]) : (['taxpayer'] as PersonRole[])).reduce((t, p) => t + Math.min(rules.pensionExclusion, dollars(gov[p])), 0);
  L['44B'] = dollars(uniformed);
  // Item E: active service pay "that you also included on line 15 in the ARIZONA column" (in the proportion of wages).
  L['44E'] = dollars(F['32'] * share('1z'));
  L['44'] = L['44A'] + L['44B'] + L['44E'] + F['27'] + F['31'] + F['33'] + F['36'];
  L['45'] = L['39'] - (L['40'] + L['41c'] + L['42'] + L['43'] + L['44']);

  // ---- Lines 46-52: exemptions, prorated by the Arizona income ratio.
  L['46'] = F['38'];
  L['47'] = F['39'];
  L['48E'] = F['40E'];
  L['48'] = F['40'];
  L['49'] = nr ? 0 : F['41']; // Form 140NR has no qualifying parents exemption
  L['50'] = L['46'] + L['47'] + L['48'] + L['49'];
  L['51'] = dollars(L['50'] * ratio);
  L['52'] = Math.max(0, L['45'] - L['51']);

  // ---- Lines 53-56: deduction (standard deduction in full; itemized deductions of the resident period) and tax.
  const std = joint ? rules.standardDeduction.joint : full.filingStatus === '5' ? rules.standardDeduction.hoh : full.filingStatus === '6' ? rules.standardDeduction.separate : rules.standardDeduction.single;
  // Schedule A(PY): deductions paid while a resident (and Arizona-source ones). The return has no dates for deductions,
  // so the Arizona Schedule A total is taken by days of residence; so are the gifts on page 3 (NOTE 1).
  // Form 140NR prorates both the standard deduction and the itemized deductions (Schedule A(NR)) by line 27.
  const dedShare = nr ? ratio : py.dayShare;
  const itemizedPy = dollars(num(F['A-15']) * dedShare);
  const P3: Record<string, number> = { '4C': dollars(num(F['P3-4C']) * dedShare), '5C': num(F['P3-5C']) };
  P3['6C'] = Math.max(0, P3['4C'] - P3['5C']);
  P3['7C'] = dollars(P3['6C'] * rules.charitableIncreaseRate);
  const own = String((panelRows(ctx, 'az-itemized-adjustments')[0] || {}).deduction || '');
  const itemize = own === 'itemized' ? true : own === 'standard' ? false : itemizedPy > std + P3['7C'];
  L['53'] = itemize ? itemizedPy : nr ? dollars(std * ratio) : std;
  L['54'] = itemize ? 0 : P3['7C'];
  L['55'] = Math.max(0, L['52'] - L['53'] - L['54']);
  L['56'] = dollars(L['55'] * rules.rate);
  L['57'] = F['47'];
  L['58'] = L['56'] + L['57'];

  // ---- Line 59: dependent tax credit, Table I line 5 = credit before adjustment x line 27; Tables III-V on line 25.
  const before = F['10a'] * rules.dependentCredit.under17 + F['10b'] * rules.dependentCredit.older;
  L['59-T1-5'] = r2(before * ratio);
  const factor = azDependentCreditFactor(L['25'], joint, rules);
  L['59'] = dollars(L['59-T1-5'] * factor);

  // ---- Line 60: family income tax credit, Worksheet I = line 52 + line 51 + line 28.
  const deps = F['10a'] + F['10b'] + Math.min(F['11a'], Math.max(0, Math.round(num((panelRows(ctx, 'az-exemptions')[0] || {}).parentsAreDependents))));
  const income60 = L['52'] + L['51'] + L['28'];
  const fc = rules.familyCredit;
  const maxIncome = joint ? fc.joint[Math.min(deps, fc.joint.length - 1)] : full.filingStatus === '5' ? fc.hoh[Math.min(deps, fc.hoh.length - 1)] : fc.single;
  L['60-WSI-4'] = income60;
  L['60'] = nr ? 0 : income60 <= maxIncome ? Math.min((deps + (joint ? 2 : 1)) * fc.perPerson, joint || full.filingStatus === '5' ? fc.maxJointHoh : fc.maxOther) : 0;

  // ---- Line 61: Form 301 credits, then Form 309 (taxes paid to other states), applied after every other credit. Its
  // line 7 is line 56 less the other credits, refundable ones included; its line 9 is line 52 plus line 51.
  const form301 = dollars(pos(panelSum(ctx, 'az-credits-301', 'credits')));
  let room = L['58'];
  const take = (amt: number) => { const a = Math.min(amt, room); room -= a; return a; };
  const allowed59 = take(L['59']);
  const allowed60 = take(L['60']);
  const allowed301 = take(form301);
  const home309: OtherStateCreditHome = {
    tax: Math.max(0, L['56'] - L['59'] - L['60'] - form301 - (nr ? 0 : F['56']) - F['58']),
    income: L['52'] + L['51'],
  };
  const osc = azOtherStateCredit(ctx, rules, home309);
  Object.assign(L, osc.lines);
  const allowed309 = take(osc.total);
  L['61-309'] = osc.total;
  L['61'] = allowed301 + allowed309;
  L['62'] = Math.max(0, L['58'] - L['59'] - L['60'] - L['61']);

  // ---- Lines 63-89: payments, refundable credits (no property tax credit line on Form 140PY), refund or amount owed.
  L['63'] = F['53'];
  L['64c'] = F['54c'];
  L['65'] = F['55'];
  L['66'] = nr ? 0 : F['56'];
  L['67'] = F['58'];
  L['68'] = L['63'] + L['64c'] + L['65'] + L['66'] + L['67'];
  L['69'] = Math.max(0, L['62'] - L['68']);
  L['70'] = Math.max(0, L['68'] - L['62']);
  L['71'] = Math.min(L['70'], dollars(pos((panelRows(ctx, 'az-payments')[0] || {}).applyNextYear)));
  L['72'] = L['70'] - L['71'];
  L['73-83'] = F['64-74'];
  L['85'] = 0;
  L['87'] = L['73-83'] + L['85'];
  L['88'] = Math.max(0, L['72'] - L['87']);
  L['89'] = L['69'] + Math.max(0, L['87'] - L['72']);

  notes.unshift(`Part-year resident (Arizona ${py.label}): Form 140PY taxes the income in the Arizona column (line 26, ${L['26'].toLocaleString('en-US')}) and prorates the exemptions and the dependent tax credit by the Arizona income ratio (line 27, ${ratio.toFixed(3)}). The standard deduction is not prorated.`);
  if (itemize || num(F['P3-4C'])) notes.push('Itemized deductions (Schedule A(PY)) and the charitable gifts for the standard deduction increase count only when paid while an Arizona resident; the return takes them by days of residence. Enter your own figures if you know them.');
  if (num(py.lines['9']?.sourced) > 0) notes.push('Arizona-source income of your nonresident period is in the Arizona column; Schedule A(PYN) (a share of the other itemized deductions paid while a nonresident) is not figured.');
  if (L['30'] || F['16'] || F['18'] || F['26'] || F['27'] || F['31'] || F['33'] || F['36']) notes.push('Arizona additions and subtractions you entered are taken as entered: enter only the part from your resident period and Arizona sources (Form 140PY, pages 5 and 6).');
  if (L['31A'] || L['42'] || L['43'] || L['44E'] || L['36']) notes.push('Municipal and U.S. obligation interest, Social Security, military pay and the long-term capital gain subtraction follow the share of the income line they belong to that is in the Arizona column.');
  osc.notes.forEach(n => notes.push(n));
  if (F['57']) notes.push('Property tax credit (Form 140PTC): Form 140PY has no line for it, so it is not claimed here.');
  if (L['66']) notes.push('Increased excise tax credit: count only dependents who were Arizona residents (worksheet line 1).');
  notes.push('Active duty military members who began or gave up Arizona residency (box 13) do not prorate exemptions or the dependent credit; that case is not offered.');

  const credits: StateCredit[] = [];
  const credit = (id: string, line: string, label: string, amount: number, refundable: boolean) => { if (amount > 0) credits.push({ id, line, label, amount, refundable }); };
  credit('dependent', '59', 'Dependent tax credit (prorated by line 27)', allowed59, false);
  credit('family_income', '60', 'Family income tax credit', allowed60, false);
  credit('other_states', '61', 'Credit for taxes paid to another state (Form 309)', allowed309, false);
  credit('form_301', '61', 'Nonrefundable credits from Form 301', allowed301, false);
  credit('excise', '66', 'Increased excise tax credit', L['66'], true);
  credit('other_refundable', '67', 'Other refundable credits (Forms 308-I, 334, 349)', L['67'], true);
  const lineMap: Record<string, string> = { '53': '63', '54a': '64a', '55': '65' };
  const payments: StatePayment[] = full.payments.map(p => ({ ...p, line: lineMap[p.line || ''] || p.line }));
  const otherTaxes: StateLine[] = [];
  if (L['57']) otherTaxes.push({ line: '57', label: 'Tax from recapture of credits (Form 301)', amount: L['57'] });
  if (L['73-83']) otherTaxes.push({ line: '73-83', label: 'Voluntary gifts', amount: L['73-83'] });

  const step = (line: string, label: string): StateLine => ({ line, label, amount: L[line] || 0 });
  const steps: StateLine[] = [
    step('25', 'Federal adjusted gross income'), step('26', 'Arizona gross income (Arizona column)'), step('27-x1000', 'Arizona income ratio (x 1,000)'),
    step('31', 'Other additions'), step('37', 'Long-term capital gain subtraction (25%)'), step('41c', '529 and ABLE contributions'),
    step('42', 'U.S. obligation interest'), step('43', 'Social Security and railroad retirement benefits'), step('44', 'Other subtractions'),
    step('45', 'Income after subtractions'), step('50', 'Exemptions'), step('51', 'Prorated exemptions'), step('52', 'Arizona adjusted gross income'),
    step('53', itemize ? 'Itemized deductions (resident period)' : 'Standard deduction (not prorated)'), step('54', 'Increase for charitable contributions'),
    step('55', 'Arizona taxable income'), step('56', 'Tax (2.5%)'), step('59', 'Dependent tax credit'), step('60', 'Family income tax credit'),
    step('61', 'Nonrefundable credits (Form 301)'), step('62', 'Balance of tax'), step('68', 'Payments and refundable credits'),
    step('69', 'Tax due'), step('70', 'Overpayment'), step('88', 'Refund'), step('89', 'Amount owed'),
  ];
  Object.assign(L, Object.fromEntries(Object.entries(P3).map(([k, v]) => [`P3-${k}`, v])));
  Object.assign(L, { '8': F['8'], '9': F['9'], '10a': F['10a'], '10b': F['10b'], '11a': F['11a'] });
  if (nr) return azNonresidentReturn(L, full, ratio, itemize, notes, credits, osc, home309, py.label);
  return {
    filingStatus: full.filingStatus,
    filingStatusLabel: full.filingStatusLabel,
    startingPoint: { label: 'Form 140PY line 26: Arizona gross income', amount: L['26'] },
    stateIncome: L['52'],
    deductions: L['53'] + L['54'],
    exemptions: L['51'],
    taxableIncome: L['55'],
    taxBeforeCredits: L['56'],
    credits,
    otherTaxes,
    payments,
    lines: L,
    steps,
    notes,
    creditedStates: osc.credited,
    creditBase: { income: home309.income, tax: home309.tax },
  };
}

/**
 * Form 140NR (2024 and 2025 instructions) from the columns `computeAzPartYear` figured with the nonresident split. The
 * forms share lines 1-30 and 47-59; 140NR has a separate line for the positive partnership adjustment (31, not offered),
 * so other additions move to 32 and the capital gain lines to 34-39; recalculated depreciation stays on 40, line 42 is
 * the income after the capital gain subtractions, U.S. obligation interest is 43, and every other subtraction is 45.
 * It has no qualifying parents exemption, prorates the standard deduction and itemized deductions by line 27, has no
 * family income credit, and has no increased excise tax credit; payments are lines 62-66.
 */
function azNonresidentReturn(P: Record<string, number>, full: StateComputation, ratio: number, itemize: boolean, pyNotes: string[], pyCredits: StateCredit[], osc: OtherStateCreditResult, home309: OtherStateCreditHome, label: string): StateComputation {
  const F = full.lines;
  const L: Record<string, number> = {};
  Object.entries(P).forEach(([k, v]) => { if (/^(1[5-9]|2[0-7])(-fed|-x1000)?$/.test(k) || /^(28|29|30|8|9|10a|10b|11a)$/.test(k) || /^(309-|P3-|59-T1)/.test(k)) L[k] = v; });
  L['31'] = 0;
  L['32A'] = P['31A'];
  L['32'] = P['31'];
  L['33'] = P['32'];
  L['34'] = P['33'];
  L['37'] = P['36'];
  L['38'] = P['37'];
  L['39'] = P['38'];
  L['40'] = P['40'];
  L['41'] = 0;
  L['42'] = L['33'] - L['38'] - L['39'] - L['40'] - L['41'];
  L['43'] = P['42'];
  L['44'] = 0;
  L['45'] = P['41c'] + P['43'] + P['44'];
  L['46'] = L['42'] - L['43'] - L['44'] - L['45'];
  L['47'] = P['46'];
  L['48'] = P['47'];
  L['49E'] = P['48E'];
  L['49'] = P['48'];
  L['50'] = L['47'] + L['48'] + L['49'];
  L['51'] = P['51'];
  L['52'] = P['52'];
  L['53'] = P['53'];
  L['54'] = P['54'];
  L['55'] = P['55'];
  L['56'] = P['56'];
  L['57'] = P['57'];
  L['58'] = P['58'];
  L['59'] = Math.min(P['59'], L['58']);
  L['60-309'] = P['61-309'];
  L['60'] = P['61'];
  L['61'] = P['62'];
  L['62'] = P['63'];
  L['63c'] = P['64c'];
  L['64'] = P['65'];
  L['65'] = P['67'];
  L['66'] = L['62'] + L['63c'] + L['64'] + L['65'];
  L['67'] = Math.max(0, L['61'] - L['66']);
  L['68'] = Math.max(0, L['66'] - L['61']);
  L['69'] = Math.min(L['68'], P['71']);
  L['70'] = L['68'] - L['69'];
  L['71-81'] = P['73-83'];
  L['83'] = 0;
  L['85'] = L['71-81'] + L['83'];
  L['86'] = Math.max(0, L['70'] - L['85']);
  L['87'] = L['67'] + Math.max(0, L['85'] - L['70']);

  const notes = pyNotes.filter(n => !/^Part-year resident|Schedule A\(PYN\)|resident period|count only when paid while|Increased excise tax credit|began or gave up Arizona residency/.test(n));
  notes.unshift(`Nonresident${label ? ` (${label})` : ''}: Form 140NR taxes the Arizona-source income in the Arizona column (line 26, ${L['26'].toLocaleString('en-US')}) and prorates the exemptions, the standard or itemized deduction and the dependent tax credit by the Arizona income ratio (line 27, ${ratio.toFixed(3)}).`);
  if (L['32'] || L['40'] || L['45']) notes.push('Arizona additions and subtractions you entered are taken as entered: enter only the part related to Arizona-source income (Form 140NR, pages 5 and 6).');
  if (itemize || num(F['P3-4C'])) notes.push('Itemized deductions (Schedule A(NR)) and the charitable gifts for the standard deduction increase are prorated by the Arizona income ratio.');
  if (F['10a'] || F['10b'] || F['11a']) notes.push('Form 140NR has no family income tax credit, no increased excise tax credit and no exemption for qualifying parents.');
  const lineOf: Record<string, string> = { dependent: '59', other_states: '60', form_301: '60', other_refundable: '65' };
  const credits = pyCredits.filter(c => c.id !== 'family_income' && c.id !== 'excise').map(c => ({ ...c, line: lineOf[c.id] || c.line }));
  const payLine: Record<string, string> = { '53': '62', '54a': '63a', '55': '64' };
  const payments: StatePayment[] = full.payments.map(p => ({ ...p, line: payLine[p.line || ''] || p.line }));
  const otherTaxes: StateLine[] = [];
  if (L['57']) otherTaxes.push({ line: '57', label: 'Tax from recapture of credits (Form 301)', amount: L['57'] });
  if (L['71-81']) otherTaxes.push({ line: '71-81', label: 'Voluntary gifts', amount: L['71-81'] });
  const step = (line: string, lbl: string): StateLine => ({ line, label: lbl, amount: L[line] || 0 });
  const steps: StateLine[] = [
    step('25', 'Federal adjusted gross income'), step('26', 'Arizona gross income (Arizona column)'), step('27-x1000', 'Arizona income ratio (x 1,000)'),
    step('33', 'Income with additions'), step('38', 'Long-term capital gain subtraction (25%)'), step('42', 'Income after capital gain subtractions'),
    step('43', 'U.S. obligation interest'), step('45', 'Other subtractions'), step('46', 'Income after subtractions'), step('50', 'Exemptions'),
    step('51', 'Prorated exemptions'), step('52', 'Arizona adjusted gross income'),
    step('53', itemize ? 'Itemized deductions (prorated)' : 'Standard deduction (prorated)'), step('54', 'Increase for charitable contributions'),
    step('55', 'Arizona taxable income'), step('56', 'Tax (2.5%)'), step('59', 'Dependent tax credit (prorated)'), step('60', 'Nonrefundable credits (Form 301, Form 309)'),
    step('61', 'Balance of tax'), step('66', 'Payments and refundable credits'), step('67', 'Tax due'), step('68', 'Overpayment'), step('86', 'Refund'), step('87', 'Amount owed'),
  ];
  return {
    filingStatus: full.filingStatus,
    filingStatusLabel: full.filingStatusLabel,
    startingPoint: { label: 'Form 140NR line 26: Arizona gross income', amount: L['26'] },
    stateIncome: L['52'],
    deductions: L['53'] + L['54'],
    exemptions: L['51'],
    taxableIncome: L['55'],
    taxBeforeCredits: L['56'],
    credits,
    otherTaxes,
    payments,
    lines: L,
    steps,
    notes,
    creditedStates: osc.credited,
    creditBase: { income: Math.max(0, L['46']), tax: home309.tax },
  };
}

const PANELS: StatePanelDef[] = [
  {
    key: 'az-interest-facts', section: 'other-income', title: 'Arizona: municipal and U.S. obligation interest',
    officialTitle: 'Form 140 lines 15 and 28',
    shortExplanation: 'Arizona taxes other states\' municipal interest (your 1099-INT box 8 and 1099-DIV box 12 amounts are added for you) and exempts U.S. obligation interest (1099-INT box 3 is subtracted for you).',
    ratingKey: 'income-1099-misc', size: 'lg',
    fields: [
      { key: 'arizonaExemptInterest', label: 'Part of the box 8 / box 12 tax-exempt interest from Arizona bonds', kind: 'money' },
      { key: 'otherStateInterestNotReported', label: 'Other states\' municipal interest not on a 1099', kind: 'money' },
      { key: 'relatedExpenses', label: 'Expenses to buy or carry those bonds not deducted federally', kind: 'money' },
      { key: 'usObligationOther', label: 'Other U.S. obligation interest in federal AGI (not FNMA or GNMA)', kind: 'money' },
    ],
  },
  {
    key: 'az-capital-gains', section: 'other-income', title: 'Arizona long-term capital gain subtraction facts',
    officialTitle: 'Form 140 lines 23-25 • capital gain worksheet',
    shortExplanation: 'Arizona subtracts 25% of net long-term gain on assets acquired after December 31, 2011. Sales with an acquisition date are counted for you; add gains whose date you can verify that are not on a sale (K-1s, funds).',
    ratingKey: 'income-1099-misc', size: 'lg',
    fields: [
      { key: 'post2011GainOther', label: 'Other net long-term gain (loss) on assets acquired after 2011 (K-1s, funds with dates)', kind: 'signed' },
      { key: 'qsbGainPost2011', label: 'Part of it subtracted on line 25 (qualified small business)', kind: 'money' },
      { key: 'legalTenderGainPost2011', label: 'Part of it from legal tender exchanges (page 6 item R)', kind: 'money' },
      { key: 'legalTenderLossPost2011', label: 'Net long-term loss from legal tender exchanges (page 5 item O)', kind: 'money' },
    ],
  },
  {
    key: 'az-retirement', section: 'other-income', title: 'Arizona treatment of a 1099-R',
    officialTitle: 'Form 140 lines 29a and 29b',
    shortExplanation: 'Pensions from the U.S. government or an Arizona state or local plan: up to $2,500 per person is subtracted. Retired or retainer pay of the uniformed services (and survivor payments): all of it.',
    ratingKey: 'income-1099-r', size: 'lg', repeatable: true, addLabel: '+ Add 1099-R facts',
    fields: [
      { key: 'sourceId', label: '1099-R (its number in the income list)', kind: 'number' },
      { key: 'kind', label: 'Payer', kind: 'select', options: [['government', 'U.S. government, Arizona state or local government plan (29a)'], ['uniformed', 'Uniformed services retired or retainer pay (29b)']] },
    ],
  },
  {
    key: 'az-military-pay', section: 'adjustments', title: 'Arizona active military pay',
    officialTitle: 'Form 140 line 32', shortExplanation: 'Pay for active service in the U.S. armed forces, the reserves or the National Guard (not military technicians, Public Health Service or NOAA).',
    ratingKey: 'adj-ira', size: 'sm', repeatable: true, addLabel: '+ Add person',
    fields: [
      { key: 'owner', label: 'Whose', kind: 'select', options: OWNER },
      { key: 'amount', label: 'Active service pay in federal AGI', kind: 'money' },
    ],
  },
  {
    key: 'az-529-deduction', section: 'adjustments', title: 'Arizona 529 and ABLE contributions',
    officialTitle: 'Form 140 lines 34a-34c', shortExplanation: 'Contributions to any state\'s 529 plan and to ABLE accounts, one row per beneficiary: up to $2,000 each per beneficiary ($4,000 married filing jointly).',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add beneficiary',
    fields: [
      { key: 'beneficiary', label: 'Beneficiary', kind: 'text' },
      { key: 'contributed529', label: '529 contributions this year', kind: 'money' },
      { key: 'contributedAble', label: 'ABLE (529A) contributions this year', kind: 'money' },
    ],
  },
  {
    key: 'az-additions', section: 'other-income', title: 'Arizona other additions',
    officialTitle: 'Form 140 lines 16-18 • page 5', shortExplanation: 'Additions to Arizona gross income by item.',
    ratingKey: 'income-1099-misc', size: 'lg', repeatable: true, addLabel: '+ Add addition',
    fields: [
      { key: 'code', label: 'Addition', kind: 'select', options: ADDITIONS },
      { key: 'amount', label: 'Amount', kind: 'money' },
    ],
  },
  {
    key: 'az-subtractions', section: 'adjustments', title: 'Arizona other subtractions',
    officialTitle: 'Form 140 lines 25-27, 31, 33, 36 • page 6', shortExplanation: 'Subtractions by item. U.S. interest, Social Security, pensions, military pay, 529s and capital gains are figured for you.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add subtraction',
    fields: [
      { key: 'code', label: 'Subtraction', kind: 'select', options: SUBTRACTIONS },
      { key: 'amount', label: 'Amount', kind: 'money' },
    ],
  },
  {
    key: 'az-exemptions', section: 'credits', title: 'Arizona exemptions for others',
    officialTitle: 'Form 140 boxes 11a and 40E', shortExplanation: 'Qualifying parents and grandparents ($10,000 each) and other persons 65 or over in your care or stillborn children ($2,300 each). Age 65 and blind come from your personal details.',
    ratingKey: 'credits-age-blind', size: 'lg',
    fields: [
      { key: 'qualifyingParents', label: 'Box 11a: qualifying parents and grandparents', kind: 'number' },
      { key: 'parentsAreDependents', label: 'How many of them also qualify as your federal dependents', kind: 'number' },
      { key: 'otherExemptions', label: 'Box 40E: other exemptions', kind: 'number' },
      { key: 'dependentsClaimedAsParentsOrOther', label: 'Federal dependents claimed in box 11a or 40E instead of the dependent credit', kind: 'number' },
    ],
  },
  {
    key: 'az-itemized-adjustments', section: 'itemized', title: 'Arizona itemized deduction adjustments',
    officialTitle: 'Form 140 Schedule A • line 43', shortExplanation: 'Arizona lets you itemize even if you took the federal standard deduction, allows all medical expenses, and removes amounts used for Arizona credits.',
    ratingKey: 'itemized-medical', size: 'lg',
    fields: [
      { key: 'deduction', label: 'Deduction', kind: 'select', options: [['', 'The larger (figured for you)'], ['itemized', 'Itemize'], ['standard', 'Standard deduction']] },
      { key: 'charityClaimedForCredits', label: 'Line 6 / page 3 line 5C: charitable contributions used for an Arizona credit', kind: 'money' },
      { key: 'stateTaxClaimedForCredits', label: 'Line 7: state income taxes deducted that went to a charity for an Arizona credit', kind: 'money' },
      { key: 'mortgageCreditCertificateInterest', label: 'Line 5: mortgage interest equal to the federal mortgage credit (Form 8396)', kind: 'money' },
      { key: 'expensesForExemptIncome', label: 'Line 8: itemized deductions related to income Arizona does not tax', kind: 'money' },
    ],
  },
  {
    key: 'az-property-tax-credit', section: 'credits', title: 'Arizona property tax credit (Form 140PTC)',
    officialTitle: 'Form 140 line 57 • Form 140PTC', shortExplanation: 'For residents 65 or older (or receiving SSI) with household income under $3,751 living alone or $5,501 with others, who paid property tax or rent.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'livedAlone', label: 'I lived alone', kind: 'check' },
      { key: 'ssi', label: 'I received Title 16 SSI payments', kind: 'check' },
      { key: 'householdIncome', label: 'Total household income (Form 140PTC Part 1 line J)', kind: 'money' },
      { key: 'propertyTaxesPaid', label: 'Property taxes paid on your home in the year', kind: 'money' },
      { key: 'rentPropertyTaxes', label: 'Property taxes paid by your landlord on your rent (Form 201)', kind: 'money' },
    ],
  },
  {
    key: 'az-credits-301', section: 'credits', title: 'Arizona credits from Form 301 and other credit forms',
    officialTitle: 'Form 140 lines 47, 51 and 58', shortExplanation: 'Nonrefundable credits from Form 301 Part 2 (school tuition, qualifying charitable organizations, public school fees, solar and the rest), recapture, and refundable credits from Forms 308-I, 334 and 349.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'credits', label: 'Line 51: nonrefundable credits from Form 301 (not Form 309)', kind: 'money' },
      { key: 'recapture', label: 'Line 47: tax from recapture of credits', kind: 'money' },
      { key: 'refundable', label: 'Line 58: other refundable credits', kind: 'money' },
    ],
  },
  {
    ...paymentsPanel('AZ'),
    title: 'Arizona estimated and other payments',
    officialTitle: 'Form 140 lines 54-55 and 62',
    fields: [
      ...(paymentsPanel('AZ').fields || []),
      { key: 'applyNextYear', label: 'Line 62: part of the overpayment to apply to next year', kind: 'money' },
    ],
  },
  {
    key: 'az-gifts', section: 'credits', title: 'Arizona voluntary gifts',
    officialTitle: 'Form 140 lines 64-74', shortExplanation: 'Gifts from your refund or with your payment to the funds listed on the return.',
    ratingKey: 'credits-other-dependents', size: 'sm',
    fields: [{ key: 'amount', label: 'Total voluntary gifts', kind: 'money' }],
  },
];

export const AZ: StateModule<AzYearRules> = {
  code: 'AZ',
  name: 'Arizona',
  forms: { resident: 'Form 140', nonresident: 'Form 140NR' },
  years: AZ_RULES,
  computeResident: computeAz,
  partYear: { method: 'prorated_deductions', form: 'Form 140PY (part-year resident)', compute: computeAzPartYear },
  nonresident: { method: 'prorated_deductions', form: 'Form 140NR', compute: computeAzPartYear },
  otherStateCredit: { form: 'Form 309', nonresidentCreditFor: AZ_NONRESIDENT_CREDIT_FOR, compute: azOtherStateCredit },
  // The old table's nonresident method. Not used while `nonresident` is set.
  legacyNonresidentTax: (sourced, status, rules) => {
    const s = azFilingStatus(status).code;
    const deduction = s === '4' ? rules.standardDeduction.joint : s === '5' ? rules.standardDeduction.hoh : s === '6' ? rules.standardDeduction.separate : rules.standardDeduction.single;
    const taxable = Math.max(0, sourced - deduction);
    return { taxable, tax: r2(taxable * rules.rate), deduction };
  },
  treatmentOfFederalLossAmounts: {
    // Form 140 instructions, line 18K; A.R.S. 43-1021: a loss carried from a year of nonresidence is added back as far
    // as it came from outside Arizona.
    netOperatingLoss: {
      kind: 'part_allowed',
      amountOfFederalDeductionAllowed: contextOfReturn => federalNetOperatingLossDeduction(contextOfReturn.federal) - typedNonArizonaLoss(contextOfReturn),
      isPartNotAllowedFromOutsideState: true,
      sentenceOnReturn: () => 'Arizona does not allow a loss from sources outside Arizona of a year you lived elsewhere: enter that part under the Arizona other additions, 18K.',
    },
  },
  // No wage reciprocity. The arrangement with CA, IN, OR and VA is a credit rule (Form 309 above), not reciprocity.
  reciprocalWith: [],
  panels: PANELS,
};
