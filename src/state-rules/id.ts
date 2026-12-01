/**
 * Idaho (WP-S4): resident Form 40 for tax years 2024, 2025 and 2026, line by line, with Form 39R (additions,
 * subtractions, the retirement benefits deduction, credits) and the tax worksheet.
 *
 * Sources, read 2026-11-30 on tax.idaho.gov and legislature.idaho.gov:
 * - 2024 Individual Income Tax Forms and Instructions (EIN00046_10-23-2024.pdf) and 2024 Form 40 (EFO00089_09-04-2024.pdf):
 *   rate 5.695% over $4,673 / $9,346, line numbers (line 21 repeats the tax, credits on 22-25), the grocery credit
 *   ($120, $140 at 65 or older, $10 / $11.67 a month), the retirement benefits maximums $45,864 / $68,796, the Schedule A
 *   state and local tax rule at $10,000 ($5,000 separate).
 * - 2025 Individual Income Tax Forms and Instructions (EIN00046_03-02-2026.pdf, forms and instructions in one booklet):
 *   rate 5.3% over $4,811 / $9,622, the Food Tax Credit ($155, $12.92 a month), the retirement benefits maximums
 *   $48,216 / $72,324 and the rules for retired service members, the Schedule A rule at $40,000 ($20,000 separate),
 *   the $205 child tax credit, the $10 permanent building fund tax, Form 39R.
 * - 2026: Idaho Code 63-3024 (5.3% over $2,500 / $5,000 indexed; the 2026 thresholds are not published, the 2025 ones are
 *   carried), 63-3029L (child tax credit "before January 1, 2026": none for 2026; the Tax Commission's July 31, 2026
 *   withholding notice says it has sunset), 63-3024A (food tax credit $155 for 2025 and each year after). The 2026
 *   booklet is not published: the other amounts are the 2025 ones; see `provisional`.
 *
 * Idaho starts from federal AGI (line 7), adds and subtracts Form 39R, subtracts the larger of the federal itemized
 * deductions less state and local income or sales taxes and the federal standard deduction, then the federal QBI and
 * Schedule 1-A deductions (line 18), and taxes the rest above a zero-tax amount at one rate.
 *
 * Left to other packages: part-year and nonresident returns (WP-M1, WP-M2: Form 43; the nonresident tax below is the old
 * approximation), the credit for tax paid to other states (WP-M2: Form 39R Part C, generic formula here) and the return
 * itself (WP-O3). Idaho has no local income tax.
 */
import type { FilingStatus, PersonRole, TaxYear } from '../types.js';
import type { StateComputation, StateContext, StateCredit, StateLine, StateModule, StatePanelDef, StatePayment, StateYearRulesBase } from './types.js';
import { dollars, legacyOtherStateCredit, num, panelRows, paymentsFromPanel, paymentsPanel, pos, stateWithholding } from './common.js';

const UP = 'https://tax.idaho.gov/wp-content/uploads/forms';
const STAT = 'https://legislature.idaho.gov/statutesrules/idstat/title63/t63ch30';

type IdKey = 'single' | 'joint' | 'mfs' | 'hoh' | 'qss';

/** Form 40 line numbers that moved between years. */
interface IdLineMap {
  taxCopy?: string; otherState: string; partD: string; form44: string; ctc: string; credits: string; afterCredits: string;
  fuels: string; useTax: string; recapture: string; qie: string; pbf: string; totalTax: string; donations: string; totalWithDonations: string;
  parental?: string;
}

export interface IdYearRules extends StateYearRulesBase {
  rate: number;
  /** Line 20 worksheet: no tax on this much taxable income (single and separate; joint, head of household, surviving spouse). */
  zeroBracket: { single: number; joint: number };
  /** Line 14: federal Schedule A line 5d at or below this, enter line 5a; above, line 5e less 5b and 5c. */
  saltThreshold: { single: number; mfs: number };
  /** Line 24 (2024 line 25): per qualifying child under 17; 0 when the credit has sunset. */
  childCredit: number;
  /** Line 43: food tax (grocery) credit per person, the amount at 65 or older, and the monthly amounts. */
  foodCredit: { perPerson: number; perPerson65: number; perMonth: number; perMonth65: number };
  /** Form 39R line 8a: retirement benefits deduction maximum. */
  retirementMax: { single: number; joint: number };
  /** Retired service members qualify at 62, disabled at any age, or under 62 and employed (2025 on). */
  militaryAgeRelief: boolean;
  /** Form 39R line 14: Idaho college savings contributions. */
  collegeCap: { single: number; joint: number };
  /** Form 39R line 6 worksheet: $12,000 for one or more children. */
  childCareCap: number;
  permanentBuildingFund: number;
  useTaxRate: number;
  /** Form 40 line 44: $100 per family member, at most $300. */
  maintainingHome: { perPerson: number; max: number };
  lines: IdLineMap;
  provisional: string[];
}

const LINES_2024: IdLineMap = {
  taxCopy: '21', otherState: '22', partD: '23', form44: '24', ctc: '25', credits: '26', afterCredits: '27',
  fuels: '28', useTax: '29', recapture: '30', qie: '31', pbf: '32', totalTax: '33', donations: '34-41', totalWithDonations: '42',
};
const LINES_2025: IdLineMap = {
  otherState: '21', partD: '22', form44: '23', ctc: '24', credits: '25', afterCredits: '26',
  fuels: '27', useTax: '28', recapture: '29', qie: '30', pbf: '31', totalTax: '32', donations: '33-40', totalWithDonations: '41', parental: '42',
};

const COMMON = {
  collegeCap: { single: 6000, joint: 12000 }, // Form 39R line 14
  childCareCap: 12000, // Form 39R line 6 worksheet line 2
  permanentBuildingFund: 10, // Form 40 line 31
  useTaxRate: 0.06, // line 28: "Multiply the total amount of purchases by 6%"
  maintainingHome: { perPerson: 100, max: 300 }, // line 44
};

export const ID_RULES: Partial<Record<TaxYear, IdYearRules>> = {
  2024: {
    sources: [`${UP}/EIN00046/EIN00046_10-23-2024.pdf`, `${UP}/EFO00089/EFO00089_09-04-2024.pdf`],
    rate: 0.05695,
    zeroBracket: { single: 4673, joint: 9346 },
    saltThreshold: { single: 10000, mfs: 5000 },
    childCredit: 205,
    foodCredit: { perPerson: 120, perPerson65: 140, perMonth: 10, perMonth65: 11.67 },
    retirementMax: { single: 45864, joint: 68796 },
    militaryAgeRelief: false,
    ...COMMON,
    lines: LINES_2024,
    provisional: [],
  },
  2025: {
    sources: [`${UP}/EIN00046/EIN00046_03-02-2026.pdf`],
    rate: 0.053,
    zeroBracket: { single: 4811, joint: 9622 },
    saltThreshold: { single: 40000, mfs: 20000 },
    childCredit: 205,
    foodCredit: { perPerson: 155, perPerson65: 155, perMonth: 12.92, perMonth65: 12.92 },
    retirementMax: { single: 48216, joint: 72324 },
    militaryAgeRelief: true,
    ...COMMON,
    lines: LINES_2025,
    provisional: [],
  },
  2026: {
    sources: [`${STAT}/sect63-3024/`, `${STAT}/sect63-3029l/`, `${STAT}/sect63-3024a/`, 'https://tax.idaho.gov/pressrelease/withholding-tables-updated-for-2026/'],
    rate: 0.053, // Idaho Code 63-3024(2)
    zeroBracket: { single: 4811, joint: 9622 }, // 2025 thresholds carried: the 2026 inflation factor is not published
    saltThreshold: { single: 40000, mfs: 20000 },
    childCredit: 0, // Idaho Code 63-3029L: taxable years before January 1, 2026
    foodCredit: { perPerson: 155, perPerson65: 155, perMonth: 12.92, perMonth65: 12.92 }, // 63-3024A: $155 for 2025 and after
    retirementMax: { single: 48216, joint: 72324 },
    militaryAgeRelief: true,
    ...COMMON,
    lines: LINES_2025,
    provisional: [
      'The 2026 Idaho forms are not yet published: the zero-tax amounts ($4,811 / $9,622), the retirement benefits deduction maximums and the Schedule A rule are the 2025 figures. The Idaho child tax credit ended after 2025.',
    ],
  },
};

/** Form 40 filing status. */
export function idFilingStatus(status: FilingStatus): { code: string; label: string; key: IdKey; joint: boolean } {
  switch (status) {
    case 'married_joint': return { code: '2', label: 'Married filing jointly', key: 'joint', joint: true };
    case 'married_separate': return { code: '3', label: 'Married filing separately', key: 'mfs', joint: false };
    case 'head_of_household': return { code: '4', label: 'Head of household', key: 'hoh', joint: true };
    case 'qualifying_surviving_spouse': return { code: '5', label: 'Qualifying surviving spouse', key: 'qss', joint: true };
    default: return { code: '1', label: 'Single', key: 'single', joint: false };
  }
}

/** Line 20 worksheet: (taxable income - the zero-tax amount) x the rate, whole dollars, not below zero. */
export function idTax(taxable: number, jointRates: boolean, rules: IdYearRules): number {
  const over = Math.max(0, dollars(taxable) - (jointRates ? rules.zeroBracket.joint : rules.zeroBracket.single));
  return dollars(over * rules.rate);
}

function computeId(ctx: StateContext, rules: IdYearRules): StateComputation {
  const fed = ctx.federal;
  const year = ctx.year;
  const L = rules.lines;
  const st = idFilingStatus(ctx.input.filingStatus);
  const joint = st.key === 'joint';
  const mfs = st.key === 'mfs';
  const notes: string[] = [];
  const lines: Record<string, number> = {};
  const A: Record<string, number> = {};
  const B: Record<string, number> = {};
  const sources = ctx.input.otherIncome?.sources || [];
  const facts = panelRows(ctx, 'id-facts')[0] || {};
  const typed = panelRows(ctx, 'id-39r');
  const typedSum = (key: string) => dollars(typed.filter(r => String(r.line) === key).reduce((s, r) => s + pos(r.amount), 0));
  const person = (who: PersonRole) => (who === 'spouse' ? ctx.input.spouse : ctx.input.taxpayer) || {};
  const claimable = (who: PersonRole) => !!person(who).canBeClaimedAsDependent;
  const ageAtEnd = (who: PersonRole) => { const dob = person(who).dateOfBirth; return dob ? year - Number(dob.slice(0, 4)) - (dob.slice(5) === '01-01' ? -1 : 0) : 0; };
  const is65 = (who: PersonRole) => { const dob = person(who).dateOfBirth; return !!dob && dob <= `${year - 64}-01-01`; };
  const blind = (who: PersonRole) => !!person(who).blind;
  const filers: PersonRole[] = joint ? ['taxpayer', 'spouse'] : ['taxpayer'];
  const personFacts = panelRows(ctx, 'id-person-facts');
  const pf = (who: PersonRole) => personFacts.find(r => (r.owner === 'spouse' ? 'spouse' : 'taxpayer') === who) || {};

  // ---- Line 6: household.
  const depCalc = fed.dependentsCalc;
  const dependents = depCalc.fromList ? depCalc.people.filter(p => p.dependent).length : pos(ctx.input.dependents?.childrenCount) + pos(ctx.input.dependents?.otherDependentsCount);
  lines['6a'] = claimable('taxpayer') ? 0 : 1;
  lines['6b'] = joint && !claimable('spouse') ? 1 : 0;
  lines['6c'] = dependents;
  lines['6d'] = lines['6a'] + lines['6b'] + lines['6c'];

  // ---- Line 7: federal AGI.
  lines['7'] = dollars(num(fed.agiCalc.result));

  // ---- Form 39R Part A: additions.
  A['1'] = typedSum('A1');
  A['2'] = typedSum('A2');
  const exemptInterest = sources.reduce((s, src) => s + (src.type === '1099-INT' ? pos(src.taxExemptInterest) : 0) + (src.type === '1099-DIV' ? pos(src.exemptInterestDividends) : 0), 0) + pos(facts.otherExemptInterest);
  A['3'] = dollars(Math.max(0, exemptInterest - pos(facts.idahoBondInterest)));
  A['4'] = typedSum('A4');
  A['5'] = typedSum('A5');
  A['6'] = typedSum('A6');
  A['7'] = A['1'] + A['2'] + A['3'] + A['4'] + A['5'] + A['6'];
  lines['8'] = A['7'];
  lines['9'] = lines['7'] + lines['8'];

  // ---- Form 39R Part B: subtractions.
  B['1'] = typedSum('B1');
  B['2'] = fed.itemizedCalc.chosenMethod === 'itemized' ? dollars(pos(fed.recoveries?.scheduleLine1)) : 0;
  B['3'] = dollars(sources.reduce((s, src) => s + (src.type === '1099-INT' ? pos(src.treasuryInterest) - pos(src.treasuryBondPremium) : 0), 0) + pos(facts.usObligationOther));
  B['4'] = typedSum('B4');
  B['5e'] = typedSum('B5');
  // Line 6 worksheet: smallest of the qualified expenses, $12,000 less excluded benefits, and each earned income.
  const f2441 = fed.creditsCalc.form2441 || {};
  if (pos(fed.creditsCalc.schedule3?.['2']) > 0 || pos(f2441['2']) > 0) {
    const expenses = pos(ctx.input.dependents?.childCareExpenses);
    const excluded = pos(fed.form2441PartIII?.lines?.['27'] ?? fed.form2441PartIII?.lines?.['25']);
    const cap = Math.max(0, rules.childCareCap - excluded);
    const e1 = pos(fed.personIncome?.taxpayer?.earnedIncome ?? fed.personIncome?.taxpayer?.wages);
    const e2 = joint ? pos(fed.personIncome?.spouse?.earnedIncome ?? fed.personIncome?.spouse?.wages) : e1;
    B['6'] = cap > 0 ? dollars(Math.min(expenses, cap, e1, e2)) : 0;
  } else {
    B['6'] = 0;
  }
  // Line 7: taxable Social Security (Form 1040 line 6b) and railroad benefits.
  B['7'] = dollars(pos(fed.socialSecurity?.taxable) + pos(facts.railroadBenefitsTaxable));
  // Line 8: retirement benefits deduction, for qualifying public pensions (CSRS, Idaho firefighters and police) and
  // military retirement, recipients 65 or older or 62 and disabled (retired service members: 2025 on, 62, disabled at
  // any age, or under 62 and employed); not on a separate return.
  const marks = panelRows(ctx, 'id-retirement');
  const kindOf = (id: number) => String((marks.find(r => String(r.sourceId) === String(id)) || {}).kind || 'other');
  const qualifies = (who: PersonRole, kind: string) => {
    const age = ageAtEnd(who);
    const disabled = !!pf(who).disabled;
    const general = is65(who) || (age >= 62 && disabled);
    if (kind === 'military' && rules.militaryAgeRelief) return general || disabled || age >= 62 || !!pf(who).under62Employed;
    return general;
  };
  let qualified = 0;
  (fed.retirementDistributions || []).forEach(d => {
    const kind = kindOf(d.id);
    if (d.line === 'none' || kind === 'other') return;
    const who: PersonRole = joint && d.owner === 'spouse' ? 'spouse' : 'taxpayer';
    if (qualifies(who, kind)) qualified += pos(d.taxable);
  });
  if (qualified > 0 && !mfs) {
    B['8a'] = joint ? rules.retirementMax.joint : rules.retirementMax.single;
    B['8b'] = dollars(pos(facts.railroadBenefitsReceived));
    B['8c'] = dollars(sources.reduce((s, src) => s + (src.type === 'SSA-1099' ? pos(src.amount) : 0), 0));
    B['8d'] = Math.max(0, B['8a'] - B['8b'] - B['8c']);
    B['8e'] = dollars(qualified);
    B['8f'] = Math.min(B['8d'], B['8e']);
  } else {
    B['8f'] = 0;
  }
  B['9'] = typedSum('B9');
  // Line 10: 60% of capital gain net income from qualified Idaho property (Form CG), not more than the year's gain.
  const sd = fed.scheduleD?.lines || {};
  const gainNet = Math.max(0, num(sd['16']));
  B['10'] = dollars(Math.min(pos(facts.idahoPropertyGain), gainNet) * 0.6);
  B['11'] = dollars(filers.reduce((s, w) => s + pos(pf(w).activeDutyOutsideIdaho), 0));
  B['12'] = typedSum('B12');
  B['13'] = typedSum('B13');
  B['14'] = Math.min(joint ? rules.collegeCap.joint : rules.collegeCap.single, dollars(pos(facts.idahoCollegeSavings)));
  B['15'] = typedSum('B15');
  B['16'] = typedSum('B16');
  B['17'] = typedSum('B17');
  B['19'] = typedSum('B19');
  B['20'] = typedSum('B20');
  B['21'] = typedSum('B21');
  B['22'] = typedSum('B22');
  B['23'] = typedSum('B23');

  // ---- Lines 13-16: itemized (less state and local income or sales taxes) or standard deduction.
  const itemized = fed.itemizedCalc.chosenMethod === 'itemized';
  const sa = fed.itemizedCalc.scheduleALines || {};
  if (itemized) {
    lines['13'] = dollars(pos((fed.deductionLines || {})['12e'] ?? fed.itemizedCalc.totalItemized));
    const threshold = mfs ? rules.saltThreshold.mfs : rules.saltThreshold.single;
    lines['14'] = pos(sa['5d']) <= threshold ? dollars(pos(sa['5a'])) : Math.max(0, dollars(pos(sa['5e']) - pos(sa['5b']) - pos(sa['5c'])));
    // The federal foreign tax credit is allowed as an Idaho itemized deduction.
    lines['15'] = Math.max(0, lines['13'] - lines['14']) + dollars(pos(fed.creditsCalc.schedule3?.['1']));
  } else {
    lines['13'] = 0; lines['14'] = 0; lines['15'] = 0;
  }
  lines['16'] = dollars(pos(fed.itemizedCalc.standardDeduction));
  lines['12a'] = filers.filter(is65).length;
  lines['12b'] = filers.filter(blind).length;
  lines['12c'] = claimable('taxpayer') ? 1 : 0;
  const idahoItemizes = lines['15'] > lines['16'];
  // Line 18 health insurance premiums: when Idaho itemizes, the part of the federal medical deduction applied to them
  // first is not deducted again (worksheet, lines 6 and 8).
  const premiums = pos(facts.healthInsurancePremiums);
  const fedMedicalAllowed = idahoItemizes ? pos(sa['4']) : 0;
  B['18'] = dollars(Math.max(0, premiums - Math.min(premiums, fedMedicalAllowed)));
  B['24'] = B['1'] + B['2'] + B['3'] + B['4'] + B['5e'] + B['6'] + B['7'] + B['8f']
    + ['9', '10', '11', '12', '13', '14', '15', '16', '17', '18', '19', '20', '21', '22', '23'].reduce((s, k) => s + B[k], 0);
  lines['10'] = B['24'];
  lines['11'] = lines['9'] - lines['10'];

  // ---- Lines 17-20.
  lines['17'] = Math.max(0, lines['11'] - Math.max(lines['15'], lines['16']));
  const dl = fed.deductionLines || {};
  lines['18'] = dollars(pos(dl['13a']) + pos(dl['13b']));
  lines['19'] = Math.max(0, lines['17'] - lines['18']);
  lines['20'] = idTax(lines['19'], st.joint, rules);
  if (L.taxCopy) lines[L.taxCopy] = lines['20'];

  // ---- Credits.
  const osc = legacyOtherStateCredit(ctx, lines['20'], Math.max(0, lines['11']));
  const otherState = Math.min(lines['20'], dollars(osc.total));
  const partD = typedSum('partD');
  const form44 = typedSum('form44');
  // Child tax credit worksheet: $205 per qualifying child (IRC 24(c): under 17), limited to the tax after lines 21-23.
  const ctcChildren = depCalc.fromList ? depCalc.people.filter(p => p.childTaxCredit || (p.qualifyingChild && p.age !== null && p.age < 17)).length : pos(ctx.input.dependents?.childrenCount);
  lines['W-ctc-1'] = ctcChildren;
  lines['W-ctc-2'] = ctcChildren * rules.childCredit;
  const ctc = Math.min(lines['W-ctc-2'], Math.max(0, lines['20'] - otherState - partD - form44));
  lines[L.otherState] = otherState;
  lines[L.partD] = partD;
  lines[L.form44] = form44;
  lines[L.ctc] = ctc;
  lines[L.credits] = otherState + partD + form44 + ctc;
  lines[L.afterCredits] = Math.max(0, lines['20'] - lines[L.credits]);

  // ---- Other taxes.
  lines[L.fuels] = typedSum('fuelsTax');
  lines[L.useTax] = dollars(pos(facts.untaxedPurchases) * rules.useTaxRate);
  lines[L.recapture] = typedSum('recapture');
  lines[L.qie] = typedSum('qie');
  // Permanent building fund tax: $10 if Idaho requires a return, unless blind or on Idaho public assistance at year end.
  const gross = pos(fed.grossIncomeCalc.result);
  const fedSd = pos(fed.itemizedCalc.standardDeduction);
  // Filing requirement: gross income at least the federal standard deduction for the return (the General Information
  // table: basic amount plus the 65-or-older amount); $5 on a separate return.
  const mustFile = mfs ? gross >= 5 : gross >= fedSd && gross > 0;
  lines[L.pbf] = mustFile && !filers.some(blind) && !facts.publicAssistance ? rules.permanentBuildingFund : 0;
  if (!mustFile) notes.push('Your gross income is under the filing requirement: no permanent building fund tax; file to claim a refund or the food tax credit.');
  lines[L.totalTax] = lines[L.afterCredits] + lines[L.fuels] + lines[L.useTax] + lines[L.recapture] + lines[L.qie] + lines[L.pbf];
  const donations = dollars(pos(facts.donations));
  lines[L.donations] = donations;
  lines[L.totalWithDonations] = lines[L.totalTax] + donations;

  // ---- Payments and refundable credits.
  if (L.parental) lines[L.parental] = typedSum('parental');
  // Line 43: food tax (grocery) credit for you, your spouse and your dependents, not if you can be claimed as a
  // dependent; months with food stamps or incarceration are left out.
  const food = rules.foodCredit;
  const monthsOf = (who: string) => { const r = panelRows(ctx, 'id-food-months').find(x => String(x.who) === who); return r ? Math.max(0, Math.min(12, Math.round(pos(r.months)))) : 12; };
  const foodFor = (months: number, older: boolean) => (months >= 12 ? (older ? food.perPerson65 : food.perPerson) : (older ? food.perMonth65 : food.perMonth) * months);
  let foodCredit = 0;
  if (!claimable('taxpayer')) {
    foodCredit += foodFor(monthsOf('taxpayer'), is65('taxpayer'));
    if (joint && !claimable('spouse')) foodCredit += foodFor(monthsOf('spouse'), is65('spouse'));
    const depRows = panelRows(ctx, 'id-food-months').filter(x => String(x.who) === 'dependent').slice(0, dependents);
    foodCredit += (dependents - depRows.length) * food.perPerson + depRows.reduce((s, r) => s + food.perMonth * Math.max(0, Math.min(12, Math.round(pos(r.months)))), 0);
  }
  lines['43'] = facts.donateFoodCredit ? 0 : dollars(foodCredit);
  lines['44'] = Math.min(rules.maintainingHome.max, Math.max(0, Math.round(pos(facts.familyMembersHome))) * rules.maintainingHome.perPerson);
  if (B['15'] > 0) lines['44'] = 0;
  lines['45'] = typedSum('fuelsRefund');
  const wh = stateWithholding(ctx);
  lines['46'] = dollars(wh.amount);
  const other = paymentsFromPanel(ctx, { estimated: '47', priorYearOverpayment: '47', extension: '47' });
  lines['47'] = dollars(other.reduce((s, p) => s + p.amount, 0));
  lines['48'] = typedSum('pteTax');
  lines['49'] = typedSum('taxReimbursement');
  lines['50'] = (L.parental ? lines[L.parental] : 0) + ['43', '44', '45', '46', '47', '48', '49'].reduce((s, l) => s + lines[l], 0);
  lines['51'] = Math.max(0, lines[L.totalWithDonations] - lines['50']);
  lines['52'] = 0; // penalty and interest are not figured
  lines['54'] = lines['51'] + lines['52'];
  lines['55'] = Math.max(0, lines['50'] - lines[L.totalWithDonations] - lines['52']);
  const applied = Math.min(lines['55'], dollars(pos((panelRows(ctx, 'id-payments')[0] || {}).applyToNextYear)));
  lines['56-apply'] = applied;
  lines['56'] = lines['55'] - applied;
  if (applied > 0) notes.push(`$${applied} of your overpayment is applied to next year's estimated tax; $${lines['56']} is refunded.`);
  if (rules.childCredit === 0 && ctcChildren > 0) notes.push('The Idaho child tax credit ended after 2025 (Idaho Code 63-3029L).');
  rules.provisional.forEach(n => notes.push(n));

  const nonref = (id: string, line: string, label: string, amount: number): StateCredit => ({ id, line, label, amount, refundable: false });
  const refund = (id: string, line: string, label: string, amount: number): StateCredit => ({ id, line, label, amount, refundable: true });
  const credits: StateCredit[] = [
    nonref('other_states', L.otherState, 'Income tax paid to other states (generic formula until WP-M2)', otherState),
    nonref('form39r_part_d', L.partD, 'Credits for charitable contributions and live organ donations (Form 39R Part D)', partD),
    nonref('form44', L.form44, 'Business income tax credits (Form 44)', form44),
    nonref('child_tax_credit', L.ctc, `Idaho child tax credit (${ctcChildren} x $${rules.childCredit})`, ctc),
    ...(L.parental ? [refund('parental_choice', L.parental, 'Parental Choice Tax Credit', lines[L.parental])] : []),
    refund('food_tax_credit', '43', year >= 2025 ? 'Food tax credit' : 'Grocery credit', lines['43']),
    refund('maintaining_home', '44', 'Maintaining a home for a family member 65 or older or developmentally disabled', lines['44']),
    refund('fuels_refund', '45', 'Special fuels / gasoline tax refund (Form 75)', lines['45']),
    refund('tax_reimbursement', '49', 'Tax reimbursement incentive / claim of right credit', lines['49']),
  ].filter(c => c.amount > 0);
  const payments: StatePayment[] = [];
  if (lines['46'] > 0) payments.push({ id: 'withholding', line: '46', label: 'Idaho income tax withheld', amount: lines['46'], sourceIds: wh.sourceIds });
  other.forEach(p => payments.push({ ...p, amount: dollars(p.amount), line: '47' }));
  if (lines['48'] > 0) payments.push({ id: 'pte', line: '48', label: 'Paid by entity / withheld / ABE', amount: lines['48'] });
  const otherTaxes: StateLine[] = [];
  const addTax = (line: string, label: string) => { if (lines[line] > 0) otherTaxes.push({ line, label, amount: lines[line] }); };
  addTax(L.fuels, 'Fuels use tax'); addTax(L.useTax, 'Sales/use tax on untaxed purchases'); addTax(L.recapture, 'Recapture of income tax credits');
  addTax(L.qie, 'Recapture of qualified investment exemption'); addTax(L.pbf, 'Permanent building fund tax'); addTax(L.donations, 'Donations');

  const step = (line: string, label: string): StateLine => ({ line, label, amount: lines[line] || 0 });
  const steps: StateLine[] = [
    step('7', 'Federal adjusted gross income'), step('8', 'Additions (Form 39R Part A)'), step('10', 'Subtractions (Form 39R Part B)'),
    step('11', 'Total adjusted income'), step(idahoItemizes ? '15' : '16', idahoItemizes ? 'Itemized deductions less state and local taxes' : 'Standard deduction'),
    step('18', 'QBI and Schedule 1-A deductions'), step('19', 'Idaho taxable income'), step('20', 'Tax'), step(L.credits, 'Total credits'),
    step(L.pbf, 'Permanent building fund tax'), step(L.totalTax, 'Total tax'), step('43', 'Food tax credit'), step('46', 'Idaho income tax withheld'),
    step('50', 'Total payments and other credits'), step('54', 'Total due'), step('56', 'Refund'),
  ];

  return {
    filingStatus: st.code,
    filingStatusLabel: st.label,
    startingPoint: { label: 'Form 40 line 7: federal adjusted gross income', amount: lines['7'] },
    stateIncome: lines['11'],
    deductions: Math.max(lines['15'], lines['16']) + lines['18'],
    exemptions: 0,
    taxableIncome: lines['19'],
    taxBeforeCredits: lines['20'],
    credits,
    otherTaxes,
    payments,
    lines: Object.assign(lines,
      Object.fromEntries(Object.entries(A).map(([k, v]) => [`A-${k}`, v])),
      Object.fromEntries(Object.entries(B).map(([k, v]) => [`B-${k}`, v]))),
    steps,
    notes,
    creditedStates: osc.credited,
  };
}

const TYPED_39R: [string, string][] = [
  ['A1', '39R Part A line 1: federal net operating loss deduction'], ['A2', '39R Part A line 2: capital loss carryover from before Idaho residency'],
  ['A4', '39R Part A line 4: nonqualified withdrawal from an Idaho college savings account'], ['A5', '39R Part A line 5: bonus depreciation'],
  ['A6', '39R Part A line 6: other additions'], ['B1', '39R Part B line 1: Idaho net operating loss carryover'],
  ['B4', '39R Part B line 4: energy efficiency upgrades'], ['B5', '39R Part B line 5: alternative energy device deduction'],
  ['B9', '39R Part B line 9: technological equipment donation'], ['B12', '39R Part B line 12: adoption expenses'],
  ['B13', '39R Part B line 13: Idaho medical savings account'], ['B15', '39R Part B line 15: home for the aged or developmentally disabled ($1,000 each)'],
  ['B16', '39R Part B line 16: Idaho lottery winnings under $600 a prize'], ['B17', '39R Part B line 17: income an American Indian earned on a reservation'],
  ['B19', '39R Part B line 19: long-term care insurance premiums'], ['B20', '39R Part B line 20: workers\' compensation insurance premiums'],
  ['B21', '39R Part B line 21: bonus depreciation'], ['B22', '39R Part B line 22: first-time home buyer savings account'],
  ['B23', '39R Part B line 23: other subtractions'], ['partD', 'Form 40: credits for charitable contributions and organ donations (39R Part D)'],
  ['form44', 'Form 40: business income tax credits (Form 44)'], ['fuelsTax', 'Form 40: fuels use tax (Form 75)'],
  ['recapture', 'Form 40: recapture of income tax credits (Form 44 Part II)'], ['qie', 'Form 40: recapture of QIE (Form 49ER)'],
  ['parental', 'Form 40 line 42 (2025 on): Parental Choice Tax Credit'], ['fuelsRefund', 'Form 40 line 45: fuels tax refund (Form 75)'],
  ['pteTax', 'Form 40 line 48: paid by entity / withheld / ABE (Form ID K-1)'], ['taxReimbursement', 'Form 40 line 49: tax reimbursement incentive or claim of right credit'],
];

const PANELS: StatePanelDef[] = [
  {
    key: 'id-retirement', section: 'adjustments', title: 'Idaho retirement benefits deduction',
    officialTitle: 'Form 39R Part B line 8',
    shortExplanation: 'Civil Service (CSRS, not FERS), Idaho firefighter and city police retirement and military retirement can be deducted, up to a yearly maximum less Social Security received, for recipients 65 or older or 62 and disabled (retired service members also at 62, any age if disabled, or under 62 and working from 2025). Mark each qualifying 1099-R.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add 1099-R',
    fields: [
      { key: 'sourceId', label: '1099-R (its number in the income list)', kind: 'number' },
      { key: 'kind', label: 'Kind', kind: 'select', options: [['other', 'Other pension or IRA'], ['csrs', 'Civil Service Retirement System (eligible before 1984)'], ['firefighter', 'Idaho firefighters (PERSI FRF)'], ['police', 'Idaho city police retirement fund'], ['military', 'U.S. military retirement']] },
    ],
  },
  {
    key: 'id-person-facts', section: 'adjustments', title: 'Idaho facts per person',
    officialTitle: 'Form 39R Part B lines 8 and 11',
    shortExplanation: 'Disability and work status for the retirement benefits deduction, and active-duty military pay earned outside Idaho.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add person',
    fields: [
      { key: 'owner', label: 'Who', kind: 'select', options: [['taxpayer', 'You'], ['spouse', 'Spouse']] },
      { key: 'disabled', label: 'Classified as disabled (SSA, RRB, OPM, 10%+ service-connected rating, or certified permanent disability)', kind: 'check' },
      { key: 'under62Employed', label: 'Retired service member under 62 who worked this year and had to file a federal return', kind: 'check' },
      { key: 'activeDutyOutsideIdaho', label: 'Active-duty military pay earned outside Idaho (120+ days continuous)', kind: 'money' },
    ],
  },
  {
    key: 'id-facts', section: 'adjustments', title: 'Idaho facts',
    officialTitle: 'Form 39R Part A line 3, Part B lines 3, 7, 8, 10, 14, 18; Form 40 lines 28, 31, 33-40, 43, 44',
    shortExplanation: 'Facts the federal return does not hold. Tax-exempt interest on your 1099s (box 8, box 12) is added for you and U.S. Treasury interest (1099-INT box 3) is subtracted for you.',
    ratingKey: 'adj-ira', size: 'lg',
    fields: [
      { key: 'idahoBondInterest', label: 'Part of that tax-exempt interest from Idaho bonds', kind: 'money' },
      { key: 'otherExemptInterest', label: 'Other non-Idaho bond interest exempt federally, not on a 1099', kind: 'money' },
      { key: 'usObligationOther', label: 'Other U.S. government obligation interest in AGI', kind: 'money' },
      { key: 'railroadBenefitsTaxable', label: 'Taxable railroad retirement benefits (Form 1040 lines 5b / 6b from RRB forms)', kind: 'money' },
      { key: 'railroadBenefitsReceived', label: 'Railroad retirement benefits received (39R line 8b)', kind: 'money' },
      { key: 'idahoPropertyGain', label: 'Capital gain from qualified Idaho property (Form CG: real property, business property, livestock, timber)', kind: 'money' },
      { key: 'idahoCollegeSavings', label: 'Contributions to Idaho College Savings (IDeal) accounts', kind: 'money' },
      { key: 'healthInsurancePremiums', label: 'Health insurance premiums paid with after-tax money, not deducted as self-employed', kind: 'money' },
      { key: 'untaxedPurchases', label: 'Purchases on which no Idaho sales tax was paid (use tax 6%)', kind: 'money' },
      { key: 'publicAssistance', label: 'You received Idaho public assistance at the end of the year (no building fund tax)', kind: 'check' },
      { key: 'familyMembersHome', label: 'Line 44: family members 65 or older or developmentally disabled you kept a home for', kind: 'number' },
      { key: 'donateFoodCredit', label: 'Donate the food tax credit to the Cooperative Welfare Fund', kind: 'check' },
      { key: 'donations', label: 'Lines 33-40: total of donations to Idaho funds', kind: 'money' },
    ],
  },
  {
    key: 'id-food-months', section: 'credits', title: 'Idaho food tax credit: months that do not qualify',
    officialTitle: 'Form 40 line 43 worksheet',
    shortExplanation: 'The credit is figured by month for a person who received food stamps, was incarcerated or was not a resident for part of the year. Add a row only for someone who did not qualify all year.',
    ratingKey: 'credits-other-dependents', size: 'sm', repeatable: true, addLabel: '+ Add person',
    fields: [
      { key: 'who', label: 'Who', kind: 'select', options: [['taxpayer', 'You'], ['spouse', 'Spouse'], ['dependent', 'A dependent']] },
      { key: 'months', label: 'Qualified months', kind: 'number' },
    ],
  },
  {
    key: 'id-39r', section: 'adjustments', title: 'Other Idaho additions, subtractions, credits and taxes',
    officialTitle: 'Form 39R; Form 40 lines figured on other forms',
    shortExplanation: 'Items figured on their own forms or that the federal return does not hold, one row per line with its amount.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add line',
    fields: [
      { key: 'line', label: 'Line', kind: 'select', options: TYPED_39R },
      { key: 'amount', label: 'Amount', kind: 'money' },
    ],
  },
  {
    ...paymentsPanel('ID'),
    title: 'Idaho estimated and other payments',
    officialTitle: 'Form 40 lines 47 and 56',
    fields: [
      ...(paymentsPanel('ID').fields || []),
      { key: 'applyToNextYear', label: 'Overpayment to apply to next year\'s estimated tax', kind: 'money' },
    ],
  },
];

/** The old table's standard deduction, kept only for the pre-M2 nonresident approximation. */
const LEGACY_NR_DEDUCTION: Record<IdKey, number> = { single: 14600, joint: 29200, mfs: 14600, hoh: 21900, qss: 29200 };

export const ID: StateModule<IdYearRules> = {
  code: 'ID',
  name: 'Idaho',
  forms: { resident: 'Form 40', nonresident: 'Form 43' },
  years: ID_RULES,
  computeResident: computeId,
  // Pre-M2: Idaho-source income less the old table's standard deduction, at the year's rate above the zero-tax amount.
  legacyNonresidentTax: (sourced, status, rules) => {
    const st = idFilingStatus(status);
    const deduction = LEGACY_NR_DEDUCTION[st.key];
    const taxable = Math.max(0, sourced - deduction);
    return { taxable, tax: idTax(taxable, st.joint, rules), deduction };
  },
  reciprocalWith: [], // Idaho has no reciprocal agreements
  panels: PANELS,
};
