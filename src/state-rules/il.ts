/**
 * Illinois (WP-S1): resident Form IL-1040 for tax years 2024, 2025 and 2026, line by line.
 *
 * Sources, read 2026-11-29 / 2026-11-30 on tax.illinois.gov:
 * - 2025: Form IL-1040 (R-12/25) and its instructions, Schedule M and instructions, Schedule IL-E/EITC and instructions,
 *   Schedule ICR and instructions, the Line 10a Exemption Allowance Chart, IL-1040-ES 2026 (content/dam/soi/en/web/tax/
 *   forms/incometax/documents/currentyear/individual/).
 * - 2024: the same forms in the IDOR Tax Archive Library (taxarchive.illinois.gov/content/dam/soi/en/web/taxarchive/
 *   forms/income-tax/2024/individual/).
 * - Publication 120, Retirement Income (R-12/25): what Line 5 subtracts.
 * - Taxpayer Answer Center, "What is the Illinois personal exemption allowance?" (questionsandanswers/answer.851):
 *   $2,850 for 2025 and $2,925 for 2026 per exemption, the extra $1,000 for age 65 and blindness, the AGI cutoffs.
 * The 2026 IL-1040 and schedules are not published yet; 2026 uses the exemption IDOR has announced and the 2026
 * IL-1040-ES rate, and carries the other figures (see IL_RULES[2026].provisional).
 *
 * Illinois starts from federal AGI (Line 1), adds federally exempt interest and dividends (Line 2) and Schedule M
 * additions, subtracts retirement income and Social Security (Line 5), the Illinois refund (Line 6) and Schedule M
 * subtractions, then subtracts the exemption allowance (Line 10). There is no standard or itemized deduction. One rate
 * applies to every filing status.
 *
 * Part-year residents (WP-M1): Schedule NR, read 2026-12-01 for 2024 (taxarchive) and 2025 (currentyear): Lines 1-10 as
 * a full-year resident, Column B the Illinois portion of each federal line (income received while a resident plus
 * Illinois-source income while not), Line 48 the ratio of Illinois base income (3 decimals), Line 50 the exemption
 * allowance times it, Line 52 the tax; Schedule IL-E/EITC Line 8 takes the Line 48 decimal. `ilScheduleNr` below.
 *
 * Nonresidents (WP-M2): the same IL-1040 with Schedule NR (2024 and 2025 Schedule NR and instructions, read 2026-12-03),
 * Column B the Illinois-source part of each federal line, with the nonresident instructions for Steps 3 and 4
 * (`ilScheduleNr` with `nr`). Wages of a resident of Iowa, Kentucky, Michigan or Wisconsin are not Illinois income
 * (Schedule NR Line 5); other Illinois income of theirs is.
 *
 * Credit for tax paid to other states (WP-M2): Schedule CR (2024 and 2025 form and instructions, Publication 111, read
 * 2026-12-03), one schedule for all states together (`ilScheduleCr`): Column B the non-Illinois portion of base income
 * by Illinois' sourcing rules, Line 43 the decimal, Line 51 the tax paid to all other states, Line 55 the lesser of
 * Line 51 and Line 52 x Line 43. Residents and part-year residents (Step 5); never a nonresident.
 *
 * Left to other packages: the return itself (WP-O3). Illinois has no local income taxes.
 */
import type { FilingStatus, TaxYear } from '../types.js';
import type { OtherStateCreditHome, OtherStateCreditResult, StateComputation, StateContext, StateCredit, StateLine, StateModule, StatePanelDef, StatePayment, StateYearRulesBase } from './types.js';
import { alimonyPaidAmounts } from './alimony-amounts.js';
import type { PartYearInfo } from './residency.js';
import { incomeTaxedByHomeAndSourceState } from './income-with-state-loss-rules.js';
import { ALLOCATION_LINES, formRatio } from './residency.js';
import { creditableReturns, dollars, num, otherStateBase, panelRows, panelSum, paymentsFromPanel, paymentsPanel, pos, r2, sourceStateOf, sourcedWhileResident, stateWithholding, federalAdjustedGrossIncomeOnForm } from './common.js';
import { federalNetOperatingLossUse } from './net-operating-loss.js';
import { studentLoanDebtTaxedFederally } from './canceled-debt.js';
import { computeEic, type EicResult } from '../family-credits.js';
import { TAX_CONSTANTS } from '../tax-engine.js';

const CUR = 'https://tax.illinois.gov/content/dam/soi/en/web/tax/forms/incometax/documents/currentyear/individual';
const ARCHIVE_2024 = 'https://taxarchive.illinois.gov/content/dam/soi/en/web/taxarchive/forms/income-tax/2024/individual';
const PUB_120 = 'https://tax.illinois.gov/content/dam/soi/en/web/tax/research/publications/pubs/documents/pub-120.pdf';
const EXEMPTION_QA = 'https://tax.illinois.gov/questionsandanswers/answer.851.html';

export interface IlYearRules extends StateYearRulesBase {
  /** Line 12: "Multiply Line 11 by 4.95% (.0495)". */
  rate: number;
  /** Line 10a chart and Schedule IL-E/EITC Step 2 line 1: the amount per exemption. */
  exemption: number;
  /** Lines 10b and 10c: "# of checkboxes x $1,000". */
  ageBlindExemption: number;
  /**
   * Line 10 "Income Exceptions" (and Schedule ICR's limit for the property tax and K-12 credits): no allowance when
   * federal AGI is greater than this, by federal filing status.
   */
  agiLimit: { joint: number; other: number };
  /** Schedule IL-E/EITC line 7: "Multiply the amount on Line 6 by 20% (0.2)". */
  eitcRate: number;
  /** Schedule IL-E/EITC line 12: the Child Tax Credit as a share of the Illinois EITC (20% for 2024, 40% from 2025). */
  childTaxCreditRate: number;
  /** Schedule M lines 13 and 20: "the lesser amount ... or $10,000 ($20,000 if married filing a joint return)". */
  collegeSavingsCap: { joint: number; other: number };
  /** Schedule ICR: Line 4g (5%), Lines 7b-7d (first $250, 25%, $750), Line 10c ($500 per person awarded). */
  icr: { propertyRate: number; k12Floor: number; k12Rate: number; k12Max: number; volunteerCredit: number };
  /** Line 21: UT Worksheet rates and the UT Table (by IL-1040 Line 1; above the last row, AGI x 0.05%). */
  useTax: { generalRate: number; foodRate: number; table: { upTo: number; tax: number }[]; overRate: number };
  /** Schedule M line 18 (medical debt relief): on the form from 2025. */
  medicalDebtReliefLine: boolean;
  /** Figures no published form for the year confirms yet (shown as a note on every return). */
  provisional: string[];
}

const USE_TAX: IlYearRules['useTax'] = {
  // 2024 and 2025 booklets, Line 21: UT Worksheet lines 1b (6.25%) and 2b (1%); the UT Table, identical in both years.
  generalRate: 0.0625, foodRate: 0.01,
  table: [
    { upTo: 10000, tax: 3 }, { upTo: 20000, tax: 8 }, { upTo: 30000, tax: 13 }, { upTo: 40000, tax: 18 },
    { upTo: 50000, tax: 23 }, { upTo: 75000, tax: 31 }, { upTo: 100000, tax: 44 },
  ],
  overRate: 0.0005, // "Above $100,000: Multiply AGI by 0.05% (0.0005)"
};
const ICR: IlYearRules['icr'] = { propertyRate: 0.05, k12Floor: 250, k12Rate: 0.25, k12Max: 750, volunteerCredit: 500 };
const AGI_LIMIT = { joint: 500000, other: 250000 };
const CAP_529 = { joint: 20000, other: 10000 };

export const IL_RULES: Partial<Record<TaxYear, IlYearRules>> = {
  2024: {
    sources: [`${ARCHIVE_2024}/il-1040.pdf`, `${ARCHIVE_2024}/il-1040-instr.pdf`, `${ARCHIVE_2024}/il-1040-schedule-m.pdf`,
      `${ARCHIVE_2024}/il-1040-schedule-il-e-eic.pdf`, `${ARCHIVE_2024}/il-1040-schedule-icr.pdf`, `${ARCHIVE_2024}/il-1040-exemption-allowance-chart.pdf`],
    rate: 0.0495, // 2024 booklet p. 1: "The Illinois income tax rate is 4.95 percent (.0495)."
    exemption: 2775, // 2024 booklet p. 1: "The personal exemption amount for tax year 2024 is $2,775."
    ageBlindExemption: 1000,
    agiLimit: AGI_LIMIT,
    eitcRate: 0.2,
    childTaxCreditRate: 0.2, // 2024 Schedule IL-E/EITC line 12: "Multiply the amount on Line 11 by 20% (0.2)"
    collegeSavingsCap: CAP_529,
    icr: ICR,
    useTax: USE_TAX,
    medicalDebtReliefLine: false, // 2024 Schedule M line 18: "RESERVED"
    provisional: [],
  },
  2025: {
    sources: [`${CUR}/il-1040.pdf`, `${CUR}/il-1040-instr.pdf`, `${CUR}/il-1040-schedule-m.pdf`, `${CUR}/il-1040-schedule-il-e-eic.pdf`,
      `${CUR}/il-1040-schedule-icr.pdf`, `${CUR}/il-1040-exemption-allowance-chart.pdf`, PUB_120],
    rate: 0.0495, // 2025 booklet p. 1
    exemption: 2850, // 2025 booklet p. 1: "The personal exemption amount for tax year 2025 is $2,850."
    ageBlindExemption: 1000,
    agiLimit: AGI_LIMIT,
    eitcRate: 0.2,
    childTaxCreditRate: 0.4, // 2025 Schedule IL-E/EITC line 12: "Multiply the amount on Line 11 by 40% (0.4)"
    collegeSavingsCap: CAP_529,
    icr: ICR,
    useTax: USE_TAX,
    medicalDebtReliefLine: true, // 2025 What's New: "Step 3, Line 18 - medical debt relief subtraction was added."
    provisional: [],
  },
  // 2026: the IL-1040, its booklet and schedules are not published (the current-year folder still holds the 2025
  // forms on 2026-11-30). The exemption is IDOR's published 2026 amount (answer.851: "For tax year beginning January
  // 1, 2026, it is $2,925 per exemption"); the rate is the 2026 IL-1040-ES worksheet line 4 ("Multiply Line 3 by 4.95%").
  // The other figures are the 2025 ones written out as 2026 data, and every 2026 return says so in a note.
  2026: {
    sources: [EXEMPTION_QA, `${CUR}/il-1040-es.pdf`, `${CUR}/il-1040-instr.pdf`],
    rate: 0.0495,
    exemption: 2925,
    ageBlindExemption: 1000, // answer.851: "an additional $1,000"
    agiLimit: AGI_LIMIT, // answer.851: "$500,000 ... married filing jointly, or $250,000 for all other returns"
    eitcRate: 0.2,
    childTaxCreditRate: 0.4,
    collegeSavingsCap: CAP_529,
    icr: ICR,
    useTax: USE_TAX,
    medicalDebtReliefLine: true,
    provisional: [
      'The 2026 IL-1040 and its schedules are not published yet: the EITC (20%) and Child Tax Credit (40%) rates, the Schedule M $10,000 / $20,000 limits, the Schedule ICR amounts and the use tax table are the 2025 figures.',
    ],
  },
};

/** IL-1040 Step 1 Line B. Qualifying surviving spouse files "Widowed" (booklet, Line B). */
export function ilFilingStatus(status: FilingStatus): { code: string; label: string } {
  switch (status) {
    case 'married_joint': return { code: 'married_joint', label: 'Married filing jointly' };
    case 'married_separate': return { code: 'married_separate', label: 'Married filing separately' };
    case 'head_of_household': return { code: 'head_of_household', label: 'Head of household' };
    case 'qualifying_surviving_spouse': return { code: 'widowed', label: 'Widowed' };
    default: return { code: 'single', label: 'Single' };
  }
}

/** Birth year from a YYYY-MM-DD date, or null. */
const birthYear = (dob: string | undefined): number | null => {
  const m = /^(\d{4})-\d{2}-\d{2}$/.exec((dob || '').trim());
  return m ? Number(m[1]) : null;
};

/**
 * Line 10a, the Exemption Allowance Chart: by filing status, whether Step 1 Line C is checked (someone can claim you,
 * or your spouse on a joint return, as a dependent), and base income (Line 9).
 */
export function ilExemption10a(joint: boolean, claimable: number, baseIncome: number, perExemption: number): number {
  if (!joint) return claimable === 0 || baseIncome <= perExemption ? perExemption : 0;
  if (claimable === 0) return 2 * perExemption;
  if (claimable === 1) return baseIncome <= perExemption ? 2 * perExemption : perExemption;
  return baseIncome <= 2 * perExemption ? 2 * perExemption : 0;
}

/** UT Table (Line 21): the estimate by IL-1040 Line 1. */
export function ilUseTaxTable(agi: number, t: IlYearRules['useTax']): number {
  const a = Math.max(0, agi);
  const row = t.table.find(r => a <= r.upTo);
  return row ? row.tax : dollars(a * t.overRate);
}

/** Schedule ICR Step 2 (lines 1-13): the property tax, K-12 and volunteer emergency worker credits, each limited in turn. */
export function ilScheduleIcr(i: { tax: number; otherStateCredit: number; propertyTax: number; businessPortion: number; k12Expenses: number; volunteers: number; overAgiLimit: boolean }, r: IlYearRules['icr']): Record<string, number> {
  const L: Record<string, number> = {};
  L['1'] = i.tax;
  L['2'] = i.otherStateCredit;
  L['3'] = Math.max(0, L['1'] - L['2']);
  L['4a'] = i.overAgiLimit ? 0 : dollars(i.propertyTax);
  L['4e'] = i.overAgiLimit ? 0 : Math.min(L['4a'], dollars(i.businessPortion));
  L['4f'] = L['4a'] - L['4e'];
  L['4g'] = dollars(L['4f'] * r.propertyRate);
  L['5'] = Math.min(L['3'], L['4g']);
  L['6'] = L['3'] - L['5'];
  L['7a'] = i.overAgiLimit ? 0 : dollars(i.k12Expenses);
  L['7b'] = r.k12Floor;
  L['7c'] = Math.max(0, L['7a'] - L['7b']);
  L['7d'] = Math.min(r.k12Max, dollars(L['7c'] * r.k12Rate));
  L['8'] = Math.min(L['6'], L['7d']);
  L['9'] = L['6'] - L['8'];
  L['10c'] = r.volunteerCredit * Math.max(0, Math.min(2, i.volunteers));
  L['11'] = Math.min(L['9'], L['10c']);
  L['12'] = L['9'] - L['11'];
  L['13'] = L['5'] + L['8'] + L['11'];
  return L;
}

/**
 * Schedule IL-E/EITC Step 4 line 5 and the Illinois Expanded EITC Worksheet. Schedule IL-E/EITC instructions ("Do I
 * qualify"): "You may now be able to claim the Illinois EITC if you meet all of the federal qualifications, except that
 * you (or your spouse, if married) file using an IRS-issued Individual Taxpayer Identification Number (ITIN) and/or were
 * age 18-24 or 65 and older as of the last day of the tax year and had no qualifying child(ren)", and a qualifying child
 * "must have a valid SSN or ITIN". So the federal credit is figured again (Steps 1-6 of the federal instructions, as the
 * worksheet's Parts 1-6 do) with those three tests relaxed, from the federal figures.
 */
export function ilExpandedEitc(ctx: StateContext): { credit: number; box: '' | '5a' | '5b' | '5c' | '5d'; result: EicResult | null } {
  const fed = ctx.federal;
  const eic = fed.creditsCalc.eic;
  const params = TAX_CONSTANTS[ctx.year]?.eitc;
  if (!eic || !params) return { credit: 0, box: '', result: null };
  const input = ctx.input;
  const status = input.filingStatus;
  const joint = status === 'married_joint';
  const tp = input.taxpayer || {};
  const sp = input.spouse || {};
  const hh = input.household || {};
  const idOk = (id: string | undefined) => !id || id === 'ssn' || id === 'itin';
  const filerOk = idOk(tp.idType) && (!joint || idOk(sp.idType));
  const filerItin = tp.idType === 'itin' || (joint && sp.idType === 'itin');
  const list = input.dependents?.list;
  const people = fed.dependentsCalc.people;
  const qualifying = fed.dependentsCalc.fromList ? people.filter(p => p.eicQualifyingChild) : [];
  const itinChildren = qualifying.filter(p => !p.eicChildHasValidSsn && list?.find(d => d.id === p.id)?.idType === 'itin').length;
  const childCount = fed.dependentsCalc.fromList ? qualifying.filter(p => p.eicChildHasValidSsn).length + itinChildren : fed.dependentsCalc.eicChildren;
  const hasChild = fed.dependentsCalc.fromList ? qualifying.length > 0 : fed.dependentsCalc.eicChildren > 0;
  // Age: 18 or older at the end of the year (the federal 25-64 test, with the expansion to 18-24 and 65 and older).
  const dobs = joint ? [tp.dateOfBirth, sp.dateOfBirth] : [tp.dateOfBirth];
  const years = dobs.map(birthYear);
  const ageTest = years.some(y => y !== null && ctx.year - y >= 18) ? true : years.every(y => y !== null) ? false : null;
  const combat = fed.w2Summary?.combatPay || { taxpayer: 0, spouse: 0 };
  const nonresident = !!tp.nonresidentAlienPartOfYear || (joint && !!sp.nonresidentAlienPartOfYear);
  const result = computeEic({
    year: ctx.year,
    joint,
    marriedNotJoint: status === 'married_separate' || (status === 'head_of_household' && hh.marriedAtYearEnd === true),
    params,
    agi: fed.agiCalc.result,
    // The federal earned income before the combat pay election (wages plus net self-employment), as the federal figured it.
    wages: eic.earnedIncome - eic.combatPayElected,
    selfEmployment: 0,
    selfEmployed: eic.worksheet === 'B',
    combatPay: joint ? [combat.taxpayer, combat.spouse] : [combat.taxpayer],
    investmentIncome: eic.investmentIncome,
    hasQualifyingChild: hasChild,
    childrenWithSsn: childCount,
    filerSsnOk: filerOk,
    files2555: pos(input.otherIncome?.foreignEarnedIncomeExclusion) > 0,
    nonresidentAlien: nonresident && !(joint && hh.residentElection),
    separatedSpouseRule: !!hh.livedApartFromSpouseLast6Months || !!hh.separationAgreementApartAtYearEnd,
    qualifyingChildOfAnother: !!tp.qualifyingChildOfAnotherPerson,
    canBeClaimedAsDependent: !!tp.canBeClaimedAsDependent,
    ageTest,
    mainHomeInUnitedStates: hh.mainHomeInUnitedStates !== false,
    disallowance: hh.eicDisallowance || 'none',
  });
  const federalCredit = pos(fed.creditsCalc.eitc);
  if (result.credit <= federalCredit) return { credit: 0, box: '', result };
  let box: '' | '5a' | '5b' | '5c' | '5d' = '';
  if (federalCredit > 0) box = '5d';
  else if (filerItin) box = '5a';
  else if (itinChildren > 0) box = '5c';
  else box = '5b';
  return { credit: result.credit, box, result };
}

/** Notes for amounts entered in panels Illinois no longer reads (the generic panels used before this module). */
function unusedPanelNotes(ctx: StateContext, keys: string[]): string[] {
  const out: string[] = [];
  ctx.panels.forEach(p => {
    if (!keys.includes(p.itemKey) && (num(p.amount) || (p.rows || []).length)) {
      out.push(`An amount entered under "${p.itemKey}" before Illinois had its own inputs is not used: enter it again under the Illinois input it belongs to.`);
    }
  });
  const legacy = ctx.input.stateSpecific?.[ctx.code];
  if (legacy && (num(legacy.otherIncome) || num(legacy.adjustments) || num(legacy.credits) || num(legacy.itemizedDeductions))) {
    out.push('Illinois amounts typed in the old one-line state fields are not used: enter them under the Illinois inputs.');
  }
  return out;
}

const SCHEDULE_M_ADDITIONS: [string, string][] = [
  ['1', 'Line 1: child\'s federally tax-exempt interest and dividends (Form 8814)'],
  ['2', 'Line 2: additions from Schedule K-1-P or K-1-T (Column A)'],
  ['3', 'Line 3: Lloyd\'s plan of operation loss'],
  ['4', 'Line 4: earnings from a non-Illinois 529 or ABLE program not in AGI'],
  ['5', 'Line 5: special depreciation addition (Form IL-4562)'],
  ['7', 'Line 7: recapture: Illinois 529 / ABLE transferred to an out-of-state plan'],
  ['8', 'Line 8: Student-Assistance Contribution Credit taken on Schedule 1299-C'],
  ['9', 'Line 9: recapture: 529 / ABLE nonqualified withdrawal or refund'],
  ['11', 'Line 11: other income'],
];
const SCHEDULE_M_SUBTRACTIONS: [string, string][] = [
  ['14', 'Line 14: subtractions from Schedule K-1-P or K-1-T (Column A)'],
  ['15', 'Line 15: restoration of amounts held under claim of right (IRC 1341)'],
  ['16', 'Line 16: contributions to a job training project'],
  ['17', 'Line 17: expenses related to federal credits or federally tax-exempt income'],
  ['18', 'Line 18: medical debt relief (Medical Debt Relief Act; 2025 on)'],
  ['19', 'Line 19: special depreciation subtraction (Form IL-4562)'],
  ['23', 'Line 23: August 1, 1969, valuation limitation (Schedule F)'],
  ['24', 'Line 24: river edge zone and high impact business dividends (Schedule 1299-C)'],
  ['26', 'Line 26: ridesharing money and other benefits'],
  ['27', 'Line 27: life insurance, endowment or annuity benefits paid early for a terminal illness'],
  ['28', 'Line 28: Lloyd\'s plan of operation income'],
  ['29', 'Line 29: income from Illinois pre-need funeral, burial and cemetery trusts'],
  ['30', 'Line 30: educational loan repayments for health care providers in shortage areas'],
  ['31', 'Line 31: reparations received as a victim of persecution by Nazi Germany'],
  ['34', 'Line 34: interest on the Illinois state and local obligations listed on Schedule M'],
  ['35', 'Line 35: interest on bonds of Guam, Puerto Rico, the Virgin Islands, American Samoa, the Northern Mariana Islands, mutual mortgage insurance fund'],
  ['36', 'Line 36: child\'s U.S. or exempt-obligation interest reported on Form 8814'],
  ['37', 'Line 37: railroad sick pay and railroad unemployment'],
  ['38', 'Line 38: unjust imprisonment compensation'],
  ['39', 'Line 39: Bright Start / Bright Directions / College Illinois distributions taxed because of an AOTC or LLC'],
  ['40', 'Line 40: deductions disallowed under IRC 280E (cannabis)'],
  ['41', 'Line 41: fertility fraud judgment or settlement'],
];

/**
 * The part of the federal net operating loss deduction Illinois takes (booklet, Line 1): "your loss is limited to the
 * amount used in this tax year to reduce your federal taxable income". Schedule NR and Schedule CR Column A leave out the
 * rest too ("should not include any net operating loss (NOL) carryforward to this year that is available to carry
 * forward to next year").
 */
const shareOfFederalNetOperatingLossUsed = (fed: StateContext['federal']): number => {
  const loss = federalNetOperatingLossUse(fed);
  return loss.lossDeductionAmount ? loss.partThatWasUsed / loss.lossDeductionAmount : 1;
};

/**
 * Schedule NR for a part-year resident (WP-M1), Steps 3 to 5. `il` holds Form IL-1040 Lines 1-10 figured as a full-year
 * resident. Column A is the federal amount, Column B the Illinois portion from the residency split (income received
 * while an Illinois resident plus Illinois-source income while not). Returns the lines with the prefix 'NR-'.
 */
export function ilScheduleNr(py: PartYearInfo, il: Record<string, number>, fed: StateContext['federal'], input: StateContext['input'], rate: number, nr?: { m: Record<string, number> }): Record<string, number> {
  const L: Record<string, number> = {};
  const lossShare = shareOfFederalNetOperatingLossUsed(fed);
  const col = (k: string) => {
    const line = py.lines[k] || { federal: 0, state: 0, resident: 0, sourced: 0, basis: 'days' as const };
    // The Illinois part already holds only what Illinois allows (`treatmentOfFederalLossAmounts`); the federal column is cut here.
    return k === 's1-8a' ? { ...line, federal: line.federal * lossShare } : line;
  };
  // Step 3, Lines 5-19: federal Form 1040 / Schedule 1 lines, as the schedule lists them.
  const map: [string, string[]][] = [
    ['5', ['1z']], ['6', ['2b']], ['7', ['3b']], ['8', ['s1-1']], ['9', ['s1-2a']], ['10', ['s1-3']], ['11', ['7']],
    ['12', ['s1-4']], ['13', ['4b']], ['14', ['5b']], ['15', ['s1-5']], ['16', ['s1-6']], ['17', ['s1-7']], ['18', ['6b']],
    ['19', ['s1-8a', 's1-8b', 's1-8p', 's1-8z']],
  ];
  map.forEach(([line, keys]) => {
    L[`NR-${line}A`] = dollars(keys.reduce((t, k) => t + col(k).federal, 0));
    L[`NR-${line}`] = dollars(keys.reduce((t, k) => t + col(k).state, 0));
  });
  L['NR-20'] = map.reduce((t, [line]) => t + L[`NR-${line}`], 0);
  L['NR-21'] = L['NR-20'];
  // Lines 22-35, Column B. Line 32 (student loan interest) and Line 30 (alimony paid): the Column A amount. Line 31 (IRA):
  // Column A times wages, alimony and earned income in Column B over the same from all sources. The other adjustments
  // follow the residency split of the adjustments (by days unless assigned).
  const adjA = Math.max(0, col('adj').federal);
  const student = Math.min(adjA, pos(fed.schedule1Adjustments?.studentLoanInterest));
  const alimony = Math.min(adjA - student, alimonyPaidAmounts({ input, federal: fed }).onFederalReturn);
  const ira = Math.min(adjA - student - alimony, pos(fed.schedule1Adjustments?.ira?.deduction));
  const earnedKeys = ['1z', 's1-2a', 's1-3', 's1-6'];
  const earnedA = earnedKeys.reduce((t, k) => t + col(k).federal, 0);
  const earnedB = earnedKeys.reduce((t, k) => t + col(k).state, 0);
  const iraB = earnedA > 0 ? ira * Math.min(1, Math.max(0, earnedB / earnedA)) : 0;
  const rest = Math.max(0, adjA - student - alimony - ira);
  const restShare = col('adj').federal ? col('adj').state / col('adj').federal : py.dayShare;
  L['NR-31'] = dollars(iraB);
  L['NR-36A'] = dollars(adjA);
  if (nr) {
    // Nonresident instructions: Line 24 (HSA), 30 (alimony paid), 32 (student loan interest) and 34 (Archer MSA) are
    // the Column A amount; Lines 26-28 (self-employment) are Column A times the ISE decimal (self-employment income in
    // Column B over Schedule SE income). The app holds the other adjustments as one total, so the rest (mostly the
    // self-employment lines) takes the ISE decimal.
    const hsa = Math.min(Math.max(0, adjA - student - alimony - ira), pos(fed.schedule1Adjustments?.hsa?.deduction));
    const seA = col('s1-3').federal + col('s1-6').federal;
    const seB = col('s1-3').state + col('s1-6').state;
    const ise = seA > 0 ? Math.min(1, Math.max(0, seB / seA)) : 0;
    const restNr = Math.max(0, adjA - student - alimony - ira - hsa);
    L['NR-24'] = dollars(hsa);
    L['NR-36'] = dollars(student + alimony + hsa + iraB + restNr * ise);
  } else {
    L['NR-36'] = dollars(student + alimony + iraB + rest * restShare);
  }
  L['NR-37'] = il['1'];
  L['NR-38'] = L['NR-21'] - L['NR-36'];
  const m = nr ? nr.m : {};
  const mv = (k: string) => pos(m[k]);
  // Step 4. Line 39: tax-exempt interest received as an Illinois resident (in the proportion of the interest line).
  // Nonresidents: "Interest and dividends, except from a business, are not taxed by Illinois."
  const interest = col('2b');
  const residentInterestShare = interest.federal ? interest.resident / interest.federal : py.dayShare;
  L['NR-39'] = nr ? 0 : dollars(il['2'] * residentInterestShare);
  // Line 40 / 44: the Schedule M items received while a resident; the app holds them as totals, so by days of residence.
  // Nonresidents (Line 40): the recapture of Illinois 529 and ABLE deductions (Schedule M Lines 7 and 9). Additions from
  // Schedules K-1-P and K-1-T and the Form IL-4562 amounts count only in the Illinois share the schedules report,
  // which the app does not hold: they are left out (a note says so).
  L['NR-40'] = nr ? mv('7') + mv('9') : dollars(il['3'] * py.dayShare);
  L['NR-41'] = L['NR-38'] + L['NR-39'] + L['NR-40'];
  // Line 42: "For most taxpayers, this is the total of Column B, Lines 13, 14, and 18", up to IL-1040 Line 5.
  // Nonresidents: "Do not enter an amount on this line."
  L['NR-42'] = nr ? 0 : Math.min(il['5'], Math.max(0, L['NR-13'] + L['NR-14'] + L['NR-18']));
  // Line 43: the Illinois overpayment included in Column B, Line 8.
  L['NR-43'] = Math.min(il['6'], Math.max(0, L['NR-8']));
  // Nonresidents (Line 44): Bright Start / Bright Directions / College Illinois contributions (M-13), claim of right
  // (M-15), job training (M-16), Illinois ABLE contributions (M-20) in full; military pay (M-21) to the extent it is in
  // Column B, Line 5. The other subtractions count only when their income is in Column B: left out.
  L['NR-44'] = nr ? mv('13') + mv('15') + mv('16') + mv('20') + Math.min(mv('21'), Math.max(0, L['NR-5'])) : dollars(il['7'] * py.dayShare);
  L['NR-45'] = L['NR-42'] + L['NR-43'] + L['NR-44'];
  // Step 5.
  L['NR-46'] = Math.max(0, L['NR-41'] - L['NR-45']);
  L['NR-47'] = il['9'];
  // Line 48: "Divide Line 46 by Line 47 (round to three decimal places) ... If Line 46 is greater than Line 47, enter 1.000."
  // Line 46 of zero: skip Lines 47-51 and enter 0 on Line 52.
  L['NR-48'] = L['NR-46'] === 0 ? 0 : L['NR-46'] > L['NR-47'] ? 1 : formRatio(L['NR-46'], L['NR-47'], 3);
  L['NR-48-x1000'] = Math.round(L['NR-48'] * 1000); // the decimal as a whole number, for cases
  L['NR-49'] = il['10'];
  L['NR-50'] = dollars(L['NR-49'] * L['NR-48']);
  L['NR-51'] = Math.max(0, L['NR-46'] - L['NR-50']);
  L['NR-52'] = Math.max(0, dollars(L['NR-51'] * rate));
  return L;
}

/** Schedule CR Lines 1-15 with the federal line (allocation key) each one takes. */
const CR_INCOME: [string, string[]][] = [
  ['1', ['1z']], ['2', ['2b']], ['3', ['3b']], ['4', ['s1-1']], ['5', ['s1-2a']], ['6', ['s1-3']], ['7', ['7']], ['8', ['s1-4']],
  ['9', ['4b']], ['10', ['5b']], ['11', ['s1-5']], ['12', ['s1-6']], ['13', ['s1-7']], ['14', ['6b']], ['15', ['s1-8a', 's1-8b', 's1-8p', 's1-8z']],
];
/**
 * Column B lines that can hold income (instructions): wages not shown as Illinois wages (Line 1), business, capital
 * gains on property outside Illinois, other gains, rents and royalties from outside Illinois, farm income (Lines 6-8,
 * 11, 12), unemployment from another state (Line 13), a loss carryforward of a business outside Illinois and other
 * states' gambling winnings (Line 15). Lines 2-5, 9, 10 and 14
 * (nonbusiness interest and dividends, refunds, alimony, IRA, pensions, Social Security): "Do not enter an amount" or
 * not non-Illinois income for a resident.
 */
const CR_B_KEYS = ['1z', 's1-3', '7', 's1-4', 's1-5', 's1-6', 's1-7', 's1-8a', 's1-8b', 's1-8p'];
/** Schedule CR, Line 1 Column B: "do not include any wages you received for working in Iowa, Kentucky, Michigan, or Wisconsin". */
const IL_RECIPROCAL = ['IA', 'KY', 'MI', 'WI'];

/**
 * Schedule CR (2024 and 2025 have the same lines), one schedule for every other state together. `il` holds the IL-1040
 * lines (and the Schedule NR lines of a part-year resident), `m` the Schedule M lines. Column A is base income: the
 * federal lines for a resident, the resident period's part of the Schedule NR lines for a part-year resident
 * (Publication 111). Column B is the part of Column A received while an Illinois resident and sourced to another state by
 * the income split, on the lines that can hold it. Line 43 = B / A to three places (1.000 when B is more); a part-year
 * resident's Step 5 (Lines 44-49) gives the tax Line 52 takes. Line 51 is the tax of every other state's return (a
 * part-year resident: the share on income of the Illinois resident period). Line 55 = the lesser of Line 51 and Line 54.
 * Lines prefixed `CR-`, with `A` and `B` for the columns.
 */
export function ilScheduleCr(ctx: StateContext, rules: IlYearRules, il: Record<string, number>, m: Record<string, number>, py?: PartYearInfo): OtherStateCreditResult {
  const out: OtherStateCreditResult = { total: 0, credited: [], lines: {}, notes: [] };
  if (ctx.residency === 'nonresident') return out; // "A nonresident may not take a credit on Illinois Schedule CR."
  const returns = creditableReturns(ctx);
  if (!returns.length) return out;
  const L = out.lines;
  const fed = ctx.federal;
  const v = (k: string) => num(il[k]);
  const fedLine = (k: string) => num(ALLOCATION_LINES.find(l => l.key === k)?.federal(fed));
  const colA = (k: string) => (py ? num(py.lines[k]?.resident) : fedLine(k) * (k === 's1-8a' ? shareOfFederalNetOperatingLossUsed(fed) : 1));
  // Column B by allocation line: income of the Illinois resident period sourced to another state.
  const b: Record<string, number> = {};
  const items = ctx.allocation?.items;
  if (items) {
    const others = new Set<string>();
    items.forEach(i => i.parts.forEach(p => { if (p.periodState === 'IL' && p.sourceState && p.sourceState !== 'IL') others.add(p.sourceState); }));
    others.forEach(s => {
      const by = incomeTaxedByHomeAndSourceState(ctx, 'IL', s);
      CR_B_KEYS.forEach(k => { if (!(k === '1z' && IL_RECIPROCAL.includes(s))) b[k] = (b[k] || 0) + num(by[k]); });
    });
  } else {
    b['1z'] = returns.reduce((t, r) => t + otherStateBase(r).income, 0);
  }
  // Step 2, Lines 1-17.
  CR_INCOME.forEach(([line, keys]) => {
    L[`CR-${line}A`] = dollars(keys.reduce((t, k) => t + colA(k), 0));
    L[`CR-${line}B`] = dollars(keys.reduce((t, k) => t + num(b[k]), 0));
  });
  L['CR-16A'] = CR_INCOME.reduce((t, [line]) => t + L[`CR-${line}A`], 0);
  L['CR-16B'] = CR_INCOME.reduce((t, [line]) => t + L[`CR-${line}B`], 0);
  L['CR-17A'] = L['CR-16A'];
  L['CR-17B'] = L['CR-16B'];
  // Lines 18-32. Column B (instructions): HSA (Line 20), alimony paid (26), student loan interest (28) and Archer MSA (30)
  // are the Column A amount; the IRA deduction (27) is Column A times non-Illinois earned income over earned income from
  // all sources; the self-employment lines (22-24) Column A times the NSE decimal. The app holds the other adjustments as
  // one total, so that rest takes the NSE decimal.
  const adjFed = Math.max(0, num(fed.incomeLines?.['9']) - num(fed.agiCalc.result));
  L['CR-32A'] = dollars(py ? Math.max(0, num(py.lines['adj']?.resident)) : adjFed);
  const scale = adjFed > 0 ? L['CR-32A'] / adjFed : 0;
  const student = Math.min(adjFed, pos(fed.schedule1Adjustments?.studentLoanInterest));
  const alimony = Math.min(adjFed - student, alimonyPaidAmounts(ctx).onFederalReturn);
  const ira = Math.min(adjFed - student - alimony, pos(fed.schedule1Adjustments?.ira?.deduction));
  const hsa = Math.min(adjFed - student - alimony - ira, pos(fed.schedule1Adjustments?.hsa?.deduction));
  const rest = Math.max(0, adjFed - student - alimony - ira - hsa);
  const earnedA = colA('1z') + colA('s1-2a') + colA('s1-3') + colA('s1-6');
  const earnedB = num(b['1z']) + num(b['s1-3']) + num(b['s1-6']);
  const seA = colA('s1-3') + colA('s1-6');
  const nse = seA > 0 ? Math.min(1, Math.max(0, (num(b['s1-3']) + num(b['s1-6'])) / seA)) : 0;
  const iraShare = earnedA > 0 ? Math.min(1, Math.max(0, earnedB / earnedA)) : 0;
  L['CR-32B'] = Math.min(L['CR-32A'], dollars(scale * (student + alimony + hsa + ira * iraShare + rest * nse)));
  L['CR-33A'] = L['CR-17A'] - L['CR-32A'];
  L['CR-33B'] = L['CR-17B'] - L['CR-32B'];
  // Step 3. Column A from the IL-1040 (part-year: Schedule NR Lines 39, 40, 42, 43, 44). Column B: Lines 34, 35, 37, 38
  // hold business or pass-through amounts only, none of which the app sources outside Illinois; Line 39 takes the
  // Bright Start / College Illinois (M-13), job training (M-16) and ABLE (M-20) subtractions, and military pay (M-21) to
  // the extent it is in Column B, Line 1 (a part-year resident: the resident period's share by days).
  const share = py ? py.dayShare : 1;
  L['CR-34A'] = py ? v('NR-39') : v('2');
  L['CR-35A'] = py ? v('NR-40') : v('3');
  L['CR-34B'] = 0;
  L['CR-35B'] = 0;
  L['CR-36A'] = L['CR-33A'] + L['CR-34A'] + L['CR-35A'];
  L['CR-36B'] = L['CR-33B'];
  L['CR-37A'] = py ? v('NR-42') : v('5');
  L['CR-38A'] = py ? v('NR-43') : v('6');
  L['CR-39A'] = py ? v('NR-44') : v('7');
  L['CR-37B'] = 0;
  L['CR-38B'] = 0;
  const mv = (k: string) => pos(m[k]);
  L['CR-39B'] = Math.min(L['CR-39A'], dollars(share * (mv('13') + mv('16') + mv('20'))) + Math.min(dollars(share * mv('21')), Math.max(0, L['CR-1B'])));
  L['CR-40A'] = L['CR-37A'] + L['CR-38A'] + L['CR-39A'];
  L['CR-40B'] = L['CR-37B'] + L['CR-38B'] + L['CR-39B'];
  L['CR-41A'] = Math.max(0, L['CR-36A'] - L['CR-40A']);
  L['CR-41B'] = Math.max(0, L['CR-36B'] - L['CR-40B']);
  // Step 4: "Divide Column B, Line 42 by Column A, Line 42 (round to three decimal places) ... If Column B, Line 42 is
  // greater than Column A, Line 42, enter 1.000."
  L['CR-42A'] = L['CR-41A'];
  L['CR-42B'] = L['CR-41B'];
  const d43 = L['CR-42B'] <= 0 ? 0 : L['CR-42B'] >= L['CR-42A'] ? 1 : formRatio(L['CR-42B'], L['CR-42A'], 3);
  L['CR-43-x1000'] = Math.round(d43 * 1000);
  // Step 5, part-year residents: Lines 44-49.
  let tax52 = v('12');
  if (py) {
    L['CR-44'] = v('9');
    const d45 = L['CR-42A'] <= 0 ? 0 : L['CR-42A'] >= L['CR-44'] ? 1 : formRatio(L['CR-42A'], L['CR-44'], 3);
    L['CR-45-x1000'] = Math.round(d45 * 1000);
    L['CR-46'] = v('10');
    L['CR-47'] = dollars(d45 * L['CR-46']);
    L['CR-48'] = L['CR-42A'] - L['CR-47'];
    L['CR-49'] = Math.max(0, dollars(L['CR-48'] * rules.rate));
    tax52 = L['CR-49'];
  }
  // Step 6. Line 51: "the total tax you paid to all other states ... minus all credits allowed"; a part-year resident
  // includes "only the tax on income earned or received while an Illinois resident" (the instructions' example: tax x
  // income of the Illinois resident period / the income the other state taxed).
  const paid = returns.map(r => {
    const base = otherStateBase(r);
    let tax = dollars(base.tax);
    if (py) {
      const inc = Math.max(0, num(sourcedWhileResident(ctx, r)['11']));
      tax = base.income > 0 ? dollars(base.tax * Math.min(1, inc / base.income)) : tax;
    }
    L[`CR-51-${r.state}`] = tax;
    return { state: r.state, tax };
  }).filter(p => p.tax > 0);
  L['CR-51'] = paid.reduce((t, p) => t + p.tax, 0);
  L['CR-52'] = tax52;
  L['CR-54'] = dollars(L['CR-52'] * d43);
  L['CR-55'] = Math.max(0, Math.min(L['CR-51'], L['CR-54']));
  out.total = L['CR-55'];
  // One schedule for all states: the credit is shown by state in proportion to each state's Line 51 tax.
  paid.forEach(p => {
    const part = L['CR-51'] > 0 ? p.tax / L['CR-51'] : 0;
    out.credited.push({ fromState: p.state, sourceTaxPaid: p.tax, homeAttributableTax: r2(L['CR-54'] * part), creditAllowed: r2(L['CR-55'] * part) });
  });
  if (out.total > 0 || L['CR-51'] > 0) {
    out.notes.push(`Schedule CR: Column B is the income ${py ? 'of your Illinois resident period ' : ''}that Illinois sources to other states (wages for work done there, except in Iowa, Kentucky, Michigan and Wisconsin; business, rent and gains from property there; unemployment from another state); interest, dividends, retirement income and Social Security stay Illinois income. Line 51 is the other states' tax as this app figures their returns: check it against the returns you file. Adjustments other than the IRA, HSA, student loan and alimony deductions take the share of self-employment income sourced outside Illinois.`);
  }
  return out;
}

function computeIl(ctx: StateContext, rules: IlYearRules): StateComputation {
  const input = ctx.input;
  const fed = ctx.federal;
  const fedStatus = input.filingStatus;
  const joint = fedStatus === 'married_joint';
  const status = ilFilingStatus(fedStatus);
  const notes: string[] = unusedPanelNotes(ctx, PANELS.map(p => p.key));
  const lines: Record<string, number> = {};
  const M: Record<string, number> = {};
  const federalLoss = federalNetOperatingLossUse(fed);
  const agi = r2(federalAdjustedGrossIncomeOnForm(fed) + federalLoss.partNotUsed);
  const fedLines = fed.incomeLines || {};
  const overAgiLimit = agi > (joint ? rules.agiLimit.joint : rules.agiLimit.other);

  // ---- Step 2: income. Line 1 is federal AGI (Form 1040 line 11, 11a from 2025); a federal NOL may make it negative.
  lines['1'] = dollars(agi);
  // Line 2: "federally tax-exempt interest and dividend income ... from your federal Form 1040 or 1040-SR, Line 2a".
  lines['2'] = dollars(pos(fedLines['2a']));
  // Line 3: Schedule M Step 2, from the facts entered by line.
  SCHEDULE_M_ADDITIONS.forEach(([k]) => { M[k] = 0; });
  panelRows(ctx, 'il-additions').forEach(r => {
    const k = String(r.line || '11');
    if (k in M) M[k] += pos(r.amount);
  });
  SCHEDULE_M_ADDITIONS.forEach(([k]) => { M[k] = dollars(M[k]); });
  M['12'] = SCHEDULE_M_ADDITIONS.reduce((s, [k]) => s + M[k], 0);
  lines['3'] = M['12'];
  lines['4'] = lines['1'] + lines['2'] + lines['3'];

  // ---- Step 3: base income.
  // Line 5 (booklet; Publication 120): the federally taxed part of qualified plan, IRA (including Roth conversions),
  // SEP, government plan and governmental 457 distributions (Form 1040 lines 4b and 5b), Social Security and railroad
  // retirement (line 6b), and the items reported elsewhere that Pub. 120 lists. Not subtracted: income that is not from a
  // qualified plan (a nonqualified annuity, code D; non-government deferred compensation or disability plans; third-party
  // sick pay) and ordinary income taxed with Form 4972 10-year averaging.
  const retireFacts = panelRows(ctx, 'il-retirement');
  let line5 = pos(fedLines['6b']);
  const notQualified: string[] = [];
  (fed.retirementDistributions || []).forEach(d => {
    if (d.line === 'none' || !(d.taxable > 0)) return;
    const facts = retireFacts.find(r => String(r.sourceId) === String(d.id)) || {};
    const nonqualifiedAnnuity = d.codes.includes('D') && !facts.qualifiedPlan;
    if (facts.notQualified || facts.form4972 || nonqualifiedAnnuity) {
      notQualified.push(`${d.payer || '1099-R'} ($${Math.round(d.taxable).toLocaleString('en-US')})`);
      return;
    }
    line5 += d.taxable;
  });
  if (notQualified.length) notes.push(`Not subtracted on Line 5 (not from a qualified plan, a nonqualified annuity with code D, or taxed with Form 4972): ${notQualified.join(', ')}.`);
  panelRows(ctx, 'il-retirement-other').forEach(r => { line5 += pos(r.amount); });
  lines['5'] = dollars(line5);
  // Line 6: the Illinois income tax refund included in Schedule 1 line 1. Schedule 1 line 1 is the taxable part of all
  // 1099-G box 2 refunds; the Illinois share of it is taken in proportion to the Illinois refunds. The rest, and other
  // recoveries of itemized deductions, are Schedule M line 25.
  const refunds = (input.otherIncome?.sources || []).filter(s => s.type === '1099-G' && pos(s.stateRefund) > 0);
  const totalRefunds = refunds.reduce((s, x) => s + pos(x.stateRefund), 0);
  const ilRefunds = refunds.filter(x => sourceStateOf(x, input.residentState || 'IL') === 'IL').reduce((s, x) => s + pos(x.stateRefund), 0);
  const sch1Line1 = pos(fed.recoveries?.scheduleLine1);
  const ilShare = totalRefunds > 0 ? r2(sch1Line1 * ilRefunds / totalRefunds) : 0;
  lines['6'] = dollars(ilShare);
  // Line 7: Schedule M Step 3.
  // Line 13: Bright Start, Bright Directions and College Illinois contributions (Table 13), limited to $10,000 / $20,000.
  const cap = joint ? rules.collegeSavingsCap.joint : rules.collegeSavingsCap.other;
  M['13a'] = dollars(panelSum(ctx, 'il-529-deduction'));
  M['13'] = Math.min(M['13a'], cap);
  ['14', '15', '16', '17', '18', '19', '23', '24', '26', '27', '28', '29', '30', '31', '34', '35', '36', '37', '38', '39', '40', '41'].forEach(k => { M[k] = 0; });
  panelRows(ctx, 'il-subtractions').forEach(r => {
    const k = String(r.line || '');
    if (k === '18' && !rules.medicalDebtReliefLine) return;
    if (k in M) M[k] += pos(r.amount);
  });
  // 35 ILCS 5/203(a)(2)(II), for 2021 through 2025: student loan forgiveness that is in federal AGI. Schedule M names no line
  // for it (docs/owner_actions.md B75), so it has a key of its own in the total.
  M['studentLoanForgiveness'] = ctx.year <= 2025 ? dollars(studentLoanDebtTaxedFederally(ctx)) : 0;
  if (M['studentLoanForgiveness'] > 0) notes.push(`Illinois subtracts canceled student loans that are in your federal income: $${M['studentLoanForgiveness'].toLocaleString('en-US')} (35 ILCS 5/203(a)(2)(II)). The 2024 and 2025 Schedule M do not name a line for it: ask the Department of Revenue where to enter it.`);
  // Line 20: Illinois ABLE contributions (Table 20), limited to $10,000 / $20,000.
  M['20a'] = dollars(panelSum(ctx, 'il-able-deduction'));
  M['20'] = Math.min(M['20a'], cap);
  // Line 21: military pay (only if included in Line 1).
  M['21'] = dollars(panelSum(ctx, 'il-military-pay'));
  // Line 22: U.S. Treasury and agency interest included in AGI: 1099-INT box 3 less box 12 bond premium, plus the
  // U.S. government share of mutual fund dividends and other U.S. obligation income entered.
  const treasury = (input.otherIncome?.sources || []).filter(s => s.type === '1099-INT')
    .reduce((s, x) => s + Math.max(0, pos(x.treasuryInterest) - pos(x.treasuryBondPremium)), 0);
  M['22'] = dollars(treasury + panelSum(ctx, 'il-us-obligations'));
  // Line 25: recoveries of items deducted on a prior Schedule A (refunds of other states' and local income taxes, and
  // the other recoveries on Schedule 1 line 8z).
  M['25'] = dollars(Math.max(0, sch1Line1 - ilShare) + pos(fed.recoveries?.scheduleLine8z));
  ['14', '15', '16', '17', '18', '19', '23', '24', '26', '27', '28', '29', '30', '31', '34', '35', '36', '37', '38', '39', '40', '41'].forEach(k => { M[k] = dollars(M[k]); });
  M['32'] = ['13', '14', '15', '16', '17', '18', '19', '20', '21', '22', '23', '24', '25', '26', '27', '28', '29', '30', '31'].reduce((s, k) => s + M[k], 0);
  M['33'] = M['32'] + M['studentLoanForgiveness'];
  M['42'] = M['33'] + ['34', '35', '36', '37', '38', '39', '40', '41'].reduce((s, k) => s + M[k], 0);
  lines['7'] = M['42'];
  lines['8'] = lines['5'] + lines['6'] + lines['7'];
  // Line 9: "This line may not be less than zero."
  lines['9'] = Math.max(0, lines['4'] - lines['8']);

  // ---- Step 4: exemptions.
  const tp = input.taxpayer || {};
  const sp = input.spouse || {};
  const claimable = (tp.canBeClaimedAsDependent ? 1 : 0) + (joint && sp.canBeClaimedAsDependent ? 1 : 0);
  lines['10a'] = ilExemption10a(joint, claimable, lines['9'], rules.exemption);
  // Lines 10b and 10c: 65 or older ("If you turned 65 at any point during the tax year", answer.851) and legally blind,
  // for you and, on a joint return, your spouse. Without a birth date the federal Line 12d box count is used.
  const filers = joint ? [tp, sp] : [tp];
  if (tp.dateOfBirth) {
    lines['10b'] = rules.ageBlindExemption * filers.filter(f => { const y = birthYear(f.dateOfBirth); return y !== null && ctx.year - y >= 65; }).length;
    lines['10c'] = rules.ageBlindExemption * filers.filter(f => !!f.blind).length;
  } else {
    const boxes = Math.max(0, Math.min(joint ? 4 : 2, Math.round(num(input.dependents?.age65OrBlindCount))));
    lines['10b'] = rules.ageBlindExemption * boxes;
    lines['10c'] = 0;
    if (boxes) notes.push('No birth date entered: the age 65 and blind boxes typed for the federal return are used for IL-1040 Lines 10b and 10c.');
  }
  // Line 10d: Schedule IL-E/EITC Step 2 line 1, the number of dependents claimed times the exemption amount.
  const dependents = fed.dependentsCalc.fromList
    ? fed.dependentsCalc.people.filter(p => p.dependent).length
    : Math.max(0, Math.round(num(input.dependents?.childrenCount) + num(input.dependents?.otherDependentsCount)));
  lines['E-1'] = dependents * rules.exemption;
  lines['10d'] = lines['E-1'];
  lines['10'] = overAgiLimit ? 0 : lines['10a'] + lines['10b'] + lines['10c'] + lines['10d'];
  if (overAgiLimit) notes.push(`Federal AGI is over $${(joint ? rules.agiLimit.joint : rules.agiLimit.other).toLocaleString('en-US')}: no Illinois exemption allowance, property tax credit or K-12 education expense credit.`);

  // ---- Schedule NR (WP-M1): a part-year resident completes Lines 1-10 as a full-year resident (above), then Schedule NR
  // gives Lines 11 and 12: the Illinois portion of base income less the exemption allowance prorated by Line 48.
  // WP-M2: a nonresident files the same Schedule NR with the nonresident instructions (Illinois-source income only).
  const nr = ctx.residency === 'nonresident';
  const py = ctx.residency === 'part_year' ? ctx.partYear : nr ? ctx.nonresident : undefined;
  if (py) {
    Object.assign(lines, ilScheduleNr(py, lines, fed, input, rules.rate, nr ? { m: M } : undefined));
    if (nr) {
      const reciprocal = !!ctx.nonresident?.reciprocalWages;
      notes.push(`Nonresident: Schedule NR taxes only Illinois-source income (wages for work in Illinois, business and farm income from Illinois, rent and gains from property in Illinois, Illinois lottery and gambling winnings); interest, dividends, retirement income and Social Security are not taxed by Illinois. Your exemption allowance is prorated by Line 48 (${lines['NR-48'].toFixed(3)}).${reciprocal ? ' Your wages are left out under the reciprocal agreement with your home state (Schedule NR, Line 5): it covers wages only, not other Illinois income.' : ''}`);
      if (['2', '3', '5', '8', '11'].some(k => pos(M[k]) > 0)) notes.push('Schedule M additions from Schedules K-1-P or K-1-T, Form IL-4562 and other income count on Schedule NR Line 40 only in the Illinois share those schedules report: they are left out of Line 40 here.');
      if (['14', '17', '19', '22', '23', '24', '26', '27', '28', '29', '30', '31', '34', '35', '36', '37', '38', '39', '40', '41'].some(k => pos(M[k]) > 0)) notes.push('Schedule M subtractions other than college savings, ABLE, job training, claim of right and military pay count on Schedule NR Line 44 only when their income is in Column B: they are left out here.');
    } else {
      notes.push(`Part-year resident (Illinois ${py.label}): Schedule NR figures the Illinois portion of your income (Column B) and prorates your exemption allowance by Line 48 (${lines['NR-48'].toFixed(3)}).`);
    }
  }

  // ---- Step 5: net income and tax.
  lines['11'] = py ? lines['NR-51'] : Math.max(0, lines['9'] - lines['10']);
  lines['12'] = py ? lines['NR-52'] : Math.max(0, dollars(lines['11'] * rules.rate));
  const other = panelRows(ctx, 'il-other-taxes')[0] || {};
  lines['13'] = dollars(pos(other.recapture));
  lines['14'] = Math.max(0, lines['12'] + lines['13']);

  // ---- Step 6: nonrefundable credits, in the order Schedule ICR and the form apply them; Line 18 cannot exceed Line 14.
  // Line 15: Schedule CR, for residents and part-year residents (Step 5 for the resident period); never a nonresident.
  const osc = nr ? { total: 0, credited: [], lines: {}, notes: [] } as OtherStateCreditResult
    : ilScheduleCr(ctx, rules, lines, M, ctx.residency === 'part_year' ? py : undefined);
  Object.assign(lines, osc.lines);
  osc.notes.forEach(n => notes.push(n));
  lines['15'] = Math.min(lines['14'], dollars(osc.total));
  const prop = panelRows(ctx, 'il-property-tax');
  const propertyTax = prop.reduce((s, r) => s + pos(r.propertyTax), 0);
  const businessPortion = prop.reduce((s, r) => s + pos(r.businessPortion), 0);
  const students = panelRows(ctx, 'il-k12-expenses');
  const eligibleStudents = students.filter(r => r.eligible !== false && r.eligible !== 'false' && r.eligible !== '');
  const k12 = eligibleStudents.reduce((s, r) => s + pos(r.expenses), 0);
  if (students.length > eligibleStudents.length) notes.push('K-12 education expenses for a student not marked as meeting the Schedule ICR conditions (full-time, under 21, Illinois K-12 school, Illinois residents) are left out.');
  const vew = panelRows(ctx, 'il-volunteer-emergency-worker')[0] || {};
  const volunteers = (vew.taxpayerAwarded ? 1 : 0) + (joint && vew.spouseAwarded ? 1 : 0);
  const icr = ilScheduleIcr({ tax: lines['14'], otherStateCredit: lines['15'], propertyTax, businessPortion, k12Expenses: k12, volunteers, overAgiLimit }, rules.icr);
  lines['16'] = icr['13'];
  if (!prop.length && pos(input.itemizedDeductions?.realEstateTax) > 0 && !overAgiLimit) {
    notes.push('Real estate taxes are entered for the federal return: if they include Illinois property tax paid on your principal residence, enter it under "IL property tax credit" to claim the 5% credit (Schedule ICR).');
  }
  if (fedStatus === 'married_separate' && icr['5'] > 0) notes.push('Married filing separately: you and your spouse together may not claim more than 5% of the property tax on the residence (Schedule ICR instructions).');
  const c1299 = dollars(panelSum(ctx, 'il-schedule-1299c'));
  lines['17'] = Math.min(c1299, Math.max(0, lines['14'] - lines['15'] - lines['16']));
  lines['18'] = Math.min(lines['14'], lines['15'] + lines['16'] + lines['17']);
  lines['19'] = lines['14'] - lines['18'];

  // ---- Step 7: other taxes.
  lines['20'] = dollars(pos(other.householdEmployment));
  const ut = panelRows(ctx, 'il-use-tax')[0];
  if (ut) {
    if (ut.useTable) {
      lines['21'] = ilUseTaxTable(lines['1'], rules.useTax);
    } else {
      lines['UT-1b'] = dollars(pos(ut.generalMerchandise) * rules.useTax.generalRate);
      lines['UT-2b'] = dollars(pos(ut.foodDrugs) * rules.useTax.foodRate);
      lines['UT-3'] = lines['UT-1b'] + lines['UT-2b'];
      lines['UT-4'] = dollars(pos(ut.salesTaxPaid));
      lines['21'] = Math.max(0, lines['UT-3'] - lines['UT-4']);
    }
    if (lines['21'] > (joint ? 1200 : 600)) notes.push(`Use tax over $${joint ? '1,200' : '600'}: Illinois requires it to be filed on Form ST-44 instead of Line 21.`);
  } else lines['21'] = 0;
  lines['22'] = dollars(pos(other.surcharge));
  lines['23'] = lines['19'] + lines['20'] + lines['21'] + lines['22'];
  lines['24'] = lines['23'];

  // ---- Step 8: payments and refundable credits.
  const wh = stateWithholding(ctx);
  lines['25'] = dollars(wh.amount);
  // Line 26: IL-1040-ES and IL-505-I payments, including last year's overpayment applied.
  const pay = paymentsFromPanel(ctx, { estimated: '26', priorYearOverpayment: '26', extension: '26' });
  lines['26'] = dollars(pay.reduce((s, p) => s + p.amount, 0));
  const ptRows = panelRows(ctx, 'il-pass-through');
  lines['27'] = dollars(ptRows.reduce((s, r) => s + pos(r.withholding), 0));
  lines['28'] = dollars(ptRows.reduce((s, r) => s + pos(r.pteCredit), 0));
  // Lines 29 and 30: Schedule IL-E/EITC Steps 4 and 5.
  const fedEitc = pos(fed.creditsCalc.eitc);
  const expanded = ilExpandedEitc(ctx);
  lines['E-6'] = Math.max(fedEitc, expanded.credit);
  lines['E-7'] = dollars(lines['E-6'] * rules.eitcRate);
  // Line 8: residents 1.0; "Nonresidents and part-year residents: Enter the decimal from Schedule NR, Line 48."
  lines['E-8'] = py ? lines['NR-48'] : 1;
  lines['E-9'] = py ? dollars(lines['E-7'] * lines['E-8']) : lines['E-7'];
  lines['29'] = lines['E-9'];
  if (expanded.box) notes.push(`Illinois Expanded EITC (Schedule IL-E/EITC line ${expanded.box}): the federal credit figured with the Illinois rules for ITIN filers, ITIN children and filers age 18-24 or 65 and older is $${expanded.credit.toLocaleString('en-US')}.`);
  // Step 5: at least one child who is your dependent and under 12 on the last day of the year.
  const list = input.dependents?.list || [];
  const childUnder12 = fed.dependentsCalc.people.some(p => {
    if (!p.dependent) return false;
    const y = birthYear(list.find(d => d.id === p.id)?.dateOfBirth);
    return y !== null && ctx.year - y < 12;
  });
  lines['E-10'] = childUnder12 ? 1 : 0;
  lines['E-11'] = childUnder12 ? lines['E-9'] : 0;
  lines['E-12'] = dollars(lines['E-11'] * rules.childTaxCreditRate);
  lines['30'] = lines['E-12'];
  if (lines['29'] > 0 && !childUnder12 && !fed.dependentsCalc.fromList && pos(input.dependents?.childrenCount) > 0) {
    notes.push('Illinois Child Tax Credit: enter your dependents with their birth dates; it needs a dependent child under 12 at the end of the year.');
  }
  lines['31'] = lines['25'] + lines['26'] + lines['27'] + lines['28'] + lines['29'] + lines['30'];

  // ---- Steps 9 to 11.
  lines['32'] = Math.max(0, lines['31'] - lines['24']);
  lines['33'] = Math.max(0, lines['24'] - lines['31']);
  lines['34'] = 0; // late-payment penalty for underpayment of estimated tax: IDOR figures it and bills you
  lines['35'] = dollars(panelSum(ctx, 'il-donations'));
  lines['36'] = lines['34'] + lines['35'];
  lines['37'] = lines['32'] > lines['36'] ? lines['32'] - lines['36'] : 0;
  const forward = Math.min(lines['37'], dollars(panelSum(ctx, 'il-payments', 'creditForward')));
  lines['40'] = forward;
  lines['38'] = lines['37'] - forward;
  lines['41'] = lines['33'] > 0 ? lines['33'] + lines['36'] : lines['32'] < lines['36'] ? lines['36'] - lines['32'] : 0;

  rules.provisional.forEach(n => notes.push(n));
  if (lines['9'] <= lines['10'] && lines['25'] === 0 && lines['26'] === 0 && lines['29'] === 0) {
    notes.push('Illinois base income is not more than your exemption allowance: you need to file Form IL-1040 only if you must file a federal return, or to claim a refund or credit (booklet, "Who must file").');
  }
  if (lines['33'] - lines['25'] > 1000) notes.push('More than $1,000 owed after withholding: Illinois may charge a late-payment penalty for underpayment of estimated tax (Line 34, Form IL-2210). IDOR figures it and bills you.');

  // ---- For the shared engine.
  const credits: StateCredit[] = [
    { id: 'other_states', line: '15', label: 'Credit for tax paid to other states (Schedule CR)', amount: lines['15'], refundable: false },
    { id: 'property_tax', line: '16', label: 'Property tax credit (Schedule ICR Section A)', amount: icr['5'], refundable: false },
    { id: 'k12_education', line: '16', label: 'K-12 education expense credit (Schedule ICR Section B)', amount: icr['8'], refundable: false },
    { id: 'volunteer_emergency_worker', line: '16', label: 'Volunteer emergency worker credit (Schedule ICR Section C)', amount: icr['11'], refundable: false },
    { id: 'schedule_1299c', line: '17', label: 'Schedule 1299-C credits', amount: lines['17'], refundable: false },
    { id: 'pte_credit', line: '28', label: 'Pass-through entity tax credit (Schedule K-1-P / K-1-T)', amount: lines['28'], refundable: true },
    { id: 'eitc', line: '29', label: 'Illinois Earned Income Tax Credit (Schedule IL-E/EITC)', amount: lines['29'], refundable: true },
    { id: 'child_tax_credit', line: '30', label: 'Illinois Child Tax Credit (Schedule IL-E/EITC Step 5)', amount: lines['30'], refundable: true },
  ].filter(c => c.amount > 0);
  const payments: StatePayment[] = [];
  if (lines['25']) payments.push({ id: 'withholding', line: '25', label: 'Illinois income tax withheld', amount: lines['25'], sourceIds: wh.sourceIds });
  pay.forEach(p => payments.push({ ...p, line: '26', amount: dollars(p.amount) }));
  if (lines['27']) payments.push({ id: 'pass_through_withholding', line: '27', label: 'Pass-through withholding (Schedule K-1-P / K-1-T)', amount: lines['27'] });
  const otherTaxes: StateLine[] = [];
  if (lines['20']) otherTaxes.push({ line: '20', label: 'Household employment tax', amount: lines['20'] });
  if (lines['21']) otherTaxes.push({ line: '21', label: 'Use tax', amount: lines['21'] });
  if (lines['22']) otherTaxes.push({ line: '22', label: 'Medical cannabis and gaming licensee surcharges', amount: lines['22'] });
  // Line 35 is not a tax, but it comes out of the overpayment (Line 37) or adds to the amount owed (Line 41).
  if (lines['35']) otherTaxes.push({ line: '35', label: 'Voluntary charitable donations (Schedule G)', amount: lines['35'] });

  const step = (line: string, label: string): StateLine => ({ line, label, amount: lines[line] });
  const steps: StateLine[] = [
    step('1', 'Federal adjusted gross income'), step('2', 'Federally tax-exempt interest and dividends'), step('3', 'Other additions (Schedule M)'),
    step('4', 'Total income'), step('5', 'Social Security and retirement income'), step('6', 'Illinois income tax overpayment'),
    step('7', 'Other subtractions (Schedule M)'), step('9', 'Illinois base income'), step('10', 'Exemption allowance'),
    step('11', 'Net income (taxable income)'), step('12', 'Tax (4.95%)'), step('14', 'Income tax'),
    step('15', 'Credit for tax paid to other states'), step('16', 'Schedule ICR credits'), step('17', 'Schedule 1299-C credits'),
    step('19', 'Tax after nonrefundable credits'), step('21', 'Use tax'), step('24', 'Total tax'),
    step('25', 'Illinois income tax withheld'), step('26', 'Estimated and extension payments'), step('29', 'Illinois EITC'),
    step('30', 'Illinois Child Tax Credit'), step('31', 'Total payments and refundable credits'),
    step('37', 'Overpayment'), step('41', 'Amount you owe'),
  ];

  return {
    filingStatus: status.code,
    filingStatusLabel: status.label,
    startingPoint: { label: 'IL-1040 Line 1: federal adjusted gross income', amount: lines['1'] },
    stateIncome: lines['9'],
    deductions: 0, // Illinois has no standard or itemized deduction
    exemptions: lines['10'],
    taxableIncome: lines['11'],
    taxBeforeCredits: lines['14'],
    credits,
    otherTaxes,
    payments,
    lines: Object.assign(lines, Object.fromEntries(Object.entries(M).map(([k, v]) => [`M-${k}`, v])),
      Object.fromEntries(Object.entries(icr).map(([k, v]) => [`ICR-${k}`, v]))),
    steps,
    notes,
    creditedStates: osc.credited,
    // What another state's credit reads from this return: Illinois base income (Schedule NR Line 46 for a part-year
    // resident or nonresident) and the income tax after the Schedule ICR and 1299-C credits.
    creditBase: { income: py ? lines['NR-46'] : lines['9'], tax: Math.max(0, lines['14'] - lines['16'] - lines['17']) },
  };
}

const owner: [string, string][] = [['taxpayer', 'Taxpayer'], ['spouse', 'Spouse']];

const PANELS: StatePanelDef[] = [
  {
    key: 'il-additions', section: 'other-income', title: 'IL additions (Schedule M Step 2)',
    officialTitle: 'IL-1040 Line 3 • Schedule M Lines 1-11',
    shortExplanation: 'Income Illinois taxes that is not in federal AGI: additions from Schedules K-1-P and K-1-T, earnings from a non-Illinois 529 plan, recapture of earlier 529 or ABLE deductions, and the other Schedule M additions, each on its line.',
    ratingKey: 'other-interest', size: 'lg', repeatable: true, addLabel: '+ Add addition',
    fields: [
      { key: 'line', label: 'Schedule M line', kind: 'select', options: SCHEDULE_M_ADDITIONS },
      { key: 'description', label: 'Description', kind: 'text' },
      { key: 'amount', label: 'Amount', kind: 'money' },
    ],
  },
  {
    key: 'il-retirement', section: 'adjustments', title: 'IL: a 1099-R that is not from a qualified plan',
    officialTitle: 'IL-1040 Line 5 • Publication 120',
    shortExplanation: 'Illinois subtracts the taxable part of every 1099-R from a qualified plan, IRA, SEP, government plan or governmental 457 plan. Mark here a 1099-R that is not (a commercial annuity, a non-government deferred compensation or disability plan, third-party sick pay), or that you taxed with Form 4972.',
    ratingKey: 'income-1099-r', size: 'lg', repeatable: true, addLabel: '+ Add 1099-R facts',
    fields: [
      { key: 'sourceId', label: '1099-R (its number in the income list)', kind: 'number' },
      { key: 'notQualified', label: 'Not from a qualified plan, IRA, government plan or governmental 457 plan', kind: 'check' },
      { key: 'form4972', label: 'Ordinary income taxed with Form 4972 10-year averaging', kind: 'check' },
      { key: 'qualifiedPlan', label: 'Code D, but paid by a qualified plan (subtract it)', kind: 'check' },
    ],
  },
  {
    key: 'il-retirement-other', section: 'adjustments', title: 'IL: retirement income reported outside lines 4b, 5b and 6b',
    officialTitle: 'IL-1040 Line 5 • Publication 120',
    shortExplanation: 'Retirement income Illinois subtracts that the federal return shows elsewhere: government retirement or disability pay and governmental 457 pay included in wages, net unrealized appreciation on employer securities, U.S. retirement bond interest, group-term life premiums paid by a retirement plan.',
    ratingKey: 'income-1099-r', size: 'lg', repeatable: true, addLabel: '+ Add amount',
    fields: [
      { key: 'kind', label: 'Kind', kind: 'select', options: [['gov_wages', 'Government retirement or disability pay in wages (line 1z)'], ['gov_457', 'Governmental 457 plan pay in wages (line 1z)'], ['nua', 'Gain on employer securities (net unrealized appreciation, line 7a)'], ['retirement_bonds', 'Interest on redeemed U.S. retirement bonds (line 2b)'], ['group_term_life', 'Group-term life premiums paid by a retirement plan (in wages)']] },
      { key: 'amount', label: 'Amount included in federal AGI', kind: 'money' },
    ],
  },
  {
    key: 'il-529-deduction', section: 'adjustments', title: 'IL Bright Start, Bright Directions and College Illinois contributions',
    officialTitle: 'Schedule M Line 13 • limit $10,000 ($20,000 joint)',
    shortExplanation: 'Contributions made during the year to Bright Start, Bright Directions or College Illinois, one row per account (not rollovers). The total subtracted is limited to $10,000, or $20,000 on a joint return.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add account',
    fields: [
      { key: 'account', label: 'Account number', kind: 'text' },
      { key: 'amount', label: 'Contributed this year', kind: 'money' },
      { key: 'gift', label: 'Contribution was a gift', kind: 'check' },
    ],
  },
  {
    key: 'il-able-deduction', section: 'adjustments', title: 'IL ABLE account contributions',
    officialTitle: 'Schedule M Line 20 • limit $10,000 ($20,000 joint)',
    shortExplanation: 'Contributions made during the year to an Illinois ABLE account, one row per account. The total subtracted is limited to $10,000, or $20,000 on a joint return.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add account',
    fields: [
      { key: 'account', label: 'Account number', kind: 'text' },
      { key: 'amount', label: 'Contributed this year', kind: 'money' },
      { key: 'gift', label: 'Contribution was a gift', kind: 'check' },
    ],
  },
  {
    key: 'il-military-pay', section: 'adjustments', title: 'IL military pay',
    officialTitle: 'Schedule M Line 21',
    shortExplanation: 'Pay from the U.S. Armed Forces or any state\'s National Guard (or as a dual status military technician) included in federal AGI. Not: pay as a civilian, Voluntary Separation Incentive pay, Ready Reserve insurance, Public Health Service pay.',
    ratingKey: 'adj-ira', size: 'sm', repeatable: true, addLabel: '+ Add military W-2',
    fields: [
      { key: 'owner', label: 'Whose', kind: 'select', options: owner },
      { key: 'amount', label: 'Military pay in federal wages', kind: 'money' },
    ],
  },
  {
    key: 'il-us-obligations', section: 'adjustments', title: 'IL: U.S. government interest not in 1099-INT box 3',
    officialTitle: 'Schedule M Line 22 • Publication 101',
    shortExplanation: 'U.S. Treasury and agency interest included in federal AGI that is not in box 3 of a 1099-INT: the U.S. government share of mutual fund dividends (from the fund\'s statement) and other obligations listed in Publication 101. Box 3 interest is subtracted for you.',
    ratingKey: 'other-interest', size: 'sm', repeatable: true, addLabel: '+ Add amount',
    fields: [
      { key: 'description', label: 'Fund or obligation', kind: 'text' },
      { key: 'amount', label: 'U.S. government interest or dividends included in AGI', kind: 'money' },
    ],
  },
  {
    key: 'il-subtractions', section: 'adjustments', title: 'IL other subtractions (Schedule M Step 3)',
    officialTitle: 'IL-1040 Line 7 • Schedule M Lines 14-41',
    shortExplanation: 'Other Schedule M subtractions, each on its line: K-1-P and K-1-T subtractions, Illinois bond interest, railroad sick pay and unemployment, and the rest. The 529, ABLE, military pay, U.S. interest and refund subtractions have their own inputs.',
    ratingKey: 'adj-student-loan', size: 'lg', repeatable: true, addLabel: '+ Add subtraction',
    fields: [
      { key: 'line', label: 'Schedule M line', kind: 'select', options: SCHEDULE_M_SUBTRACTIONS },
      { key: 'description', label: 'Description', kind: 'text' },
      { key: 'amount', label: 'Amount', kind: 'money' },
    ],
  },
  {
    key: 'il-property-tax', section: 'credits', title: 'IL property tax credit',
    officialTitle: 'IL-1040 Line 16 • Schedule ICR Section A',
    shortExplanation: 'Illinois property tax you paid this year on the principal residence you own and lived in (with adjoining lots), not a vacation home, rental, vacant lot or farmland. The credit is 5%, not allowed when federal AGI is over $250,000 ($500,000 joint).',
    ratingKey: 'itemized-salt', size: 'lg', repeatable: true, addLabel: '+ Add residence',
    fields: [
      { key: 'county', label: 'County', kind: 'text' },
      { key: 'propertyNumber', label: 'Property index number', kind: 'text' },
      { key: 'propertyTax', label: 'Property tax paid this year (your share for the time you owned and lived there)', kind: 'money' },
      { key: 'businessPortion', label: 'Part deductible as a business expense', kind: 'money' },
    ],
  },
  {
    key: 'il-k12-expenses', section: 'credits', title: 'IL K-12 education expense credit',
    officialTitle: 'IL-1040 Line 16 • Schedule ICR Section B',
    shortExplanation: 'Tuition, book fees and lab fees paid to an Illinois K-12 school (or for home school) for a full-time student under 21, one row per student and school. The credit is 25% of the total over $250, at most $750.',
    ratingKey: 'credits-aotc', size: 'lg', repeatable: true, addLabel: '+ Add student',
    fields: [
      { key: 'student', label: 'Student', kind: 'text' },
      { key: 'grade', label: 'Grade (K-12)', kind: 'text' },
      { key: 'schoolType', label: 'School type', kind: 'select', options: [['P', 'Public'], ['N', 'Non-public'], ['H', 'Home school']] },
      { key: 'expenses', label: 'Tuition, book and lab fees paid', kind: 'money' },
      { key: 'eligible', label: 'Full-time student under 21, Illinois school, and we were Illinois residents when paid', kind: 'check' },
    ],
  },
  {
    key: 'il-volunteer-emergency-worker', section: 'credits', title: 'IL volunteer emergency worker credit',
    officialTitle: 'IL-1040 Line 16 • Schedule ICR Section C',
    shortExplanation: '$500 for each of you awarded a Volunteer Emergency Worker Credit Certificate by IDOR for the year.',
    ratingKey: 'credits-other-dependents', size: 'sm',
    fields: [
      { key: 'taxpayerAwarded', label: 'Taxpayer was awarded a certificate', kind: 'check' },
      { key: 'taxpayerCertificate', label: 'Taxpayer certificate number', kind: 'text' },
      { key: 'spouseAwarded', label: 'Spouse was awarded a certificate (joint return)', kind: 'check' },
      { key: 'spouseCertificate', label: 'Spouse certificate number', kind: 'text' },
    ],
  },
  {
    key: 'il-schedule-1299c', section: 'credits', title: 'IL Schedule 1299-C credits',
    officialTitle: 'IL-1040 Line 17 • Schedule 1299-C',
    shortExplanation: 'Income tax credits figured on Schedule 1299-C (business incentive credits and carryforwards, for example Invest in Kids carryforwards). Enter the Schedule 1299-C total.',
    ratingKey: 'credits-other-dependents', size: 'sm',
  },
  {
    key: 'il-pass-through', section: 'credits', title: 'IL pass-through withholding and PTE tax credit',
    officialTitle: 'IL-1040 Lines 27 and 28 • Schedules K-1-P and K-1-T',
    shortExplanation: 'Illinois tax paid for you by a partnership, S corporation or trust, and your share of its pass-through entity tax credit, from each Schedule K-1-P or K-1-T.',
    ratingKey: 'credits-other-dependents', size: 'lg', repeatable: true, addLabel: '+ Add K-1-P / K-1-T',
    fields: [
      { key: 'entity', label: 'Partnership, S corporation or trust', kind: 'text' },
      { key: 'withholding', label: 'Pass-through withholding (Line 27)', kind: 'money' },
      { key: 'pteCredit', label: 'Pass-through entity tax credit (Line 28)', kind: 'money' },
    ],
  },
  {
    key: 'il-other-taxes', section: 'credits', title: 'IL recapture, household employment tax, surcharges',
    officialTitle: 'IL-1040 Lines 13, 20 and 22',
    shortExplanation: 'Recapture of investment tax credits (Schedule 4255), Illinois tax you withheld from a household employee, and the medical cannabis or gaming licensee surcharges (Surcharge Worksheet).',
    ratingKey: 'credits-other-dependents', size: 'sm',
    fields: [
      { key: 'recapture', label: 'Line 13: recapture of investment tax credits', kind: 'money' },
      { key: 'householdEmployment', label: 'Line 20: household employment tax', kind: 'money' },
      { key: 'surcharge', label: 'Line 22: surcharges (Surcharge Worksheet line 3)', kind: 'money' },
    ],
  },
  {
    key: 'il-use-tax', section: 'credits', title: 'IL use tax',
    officialTitle: 'IL-1040 Line 21 • UT Worksheet or UT Table',
    shortExplanation: 'Use tax on internet, mail order and out-of-state purchases on which Illinois tax was not charged. Without receipts and with no major purchases, the UT Table estimates it from your AGI.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'generalMerchandise', label: 'Line 1a: general merchandise bought without Illinois tax', kind: 'money' },
      { key: 'foodDrugs', label: 'Line 2a: qualifying food, non-prescription drugs and medical appliances', kind: 'money' },
      { key: 'salesTaxPaid', label: 'Line 4: sales tax paid to another state on those items', kind: 'money' },
      { key: 'useTable', label: 'No receipts and no major purchases: use the UT Table instead', kind: 'check' },
    ],
  },
  {
    key: 'il-donations', section: 'credits', title: 'IL voluntary charitable donations',
    officialTitle: 'IL-1040 Line 35 • Schedule G',
    shortExplanation: 'The total of the Schedule G donations, taken from your overpayment or added to what you owe.',
    ratingKey: 'credits-other-dependents', size: 'sm',
  },
  {
    ...paymentsPanel('IL'),
    title: 'IL estimated and other payments',
    officialTitle: 'IL-1040 Lines 26 and 40 • IL-1040-ES, IL-505-I',
    fields: [
      ...(paymentsPanel('IL').fields || []),
      { key: 'creditForward', label: 'Line 40: part of the overpayment to credit to next year', kind: 'money' },
    ],
  },
];

export const IL: StateModule<IlYearRules> = {
  code: 'IL',
  name: 'Illinois',
  forms: { resident: 'Form IL-1040', nonresident: 'Form IL-1040 Schedule NR' },
  years: IL_RULES,
  computeResident: computeIl,
  // WP-M1: the part-year return is Form IL-1040 with Schedule NR (computeIl reads ctx.partYear).
  partYear: { method: 'prorated_deductions', form: 'Form IL-1040 with Schedule NR (part-year resident)', compute: computeIl },
  // WP-M2: nonresidents file the same IL-1040 with Schedule NR (computeIl reads ctx.nonresident).
  nonresident: { method: 'prorated_deductions', form: 'Form IL-1040 with Schedule NR (nonresident)', compute: computeIl },
  // Schedule CR: computeIl calls ilScheduleCr at Line 15 with the IL-1040 lines. Called alone (the engine never does),
  // the hook takes `home` as Line 9 and Line 12.
  otherStateCredit: { form: 'Schedule CR', compute: (ctx, rules, home: OtherStateCreditHome) => ilScheduleCr(ctx, rules, { '9': home.income, '12': home.tax }, {}) },
  // The old table's nonresident approximation. Not used while `nonresident` is set.
  legacyNonresidentTax: (sourced, status, rules) => {
    const deduction = status === 'married_joint' || status === 'qualifying_surviving_spouse' ? 5550 : 2775;
    const taxable = Math.max(0, sourced - deduction);
    return { taxable, tax: r2(taxable * rules.rate), deduction };
  },
  treatmentOfFederalLossAmounts: {
    // Form IL-1040 instructions, Line 1: "your loss is limited to the amount used in this tax year to reduce your
    // federal taxable income". Schedules NR and CR have the same limit.
    netOperatingLoss: {
      kind: 'part_allowed',
      amountOfFederalDeductionAllowed: contextOfReturn => federalNetOperatingLossUse(contextOfReturn.federal).partThatWasUsed,
      sentenceOnReturn: () => 'Illinois takes only the part that lowered your federal taxable income this year. The rest carries to next year.',
    },
  },
  // Booklet, "Who must file", and Schedule NR Lines 3 and 5 (2024, 2025): reciprocal agreements with Iowa, Kentucky,
  // Michigan and Wisconsin cover wages, salaries, tips and other employee compensation only.
  reciprocalWith: ['IA', 'KY', 'MI', 'WI'],
  panels: PANELS,
};

