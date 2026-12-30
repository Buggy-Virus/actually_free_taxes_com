/**
 * New Mexico (WP-S4): resident Form PIT-1 for tax years 2024, 2025 and 2026, line by line, with Schedule PIT-ADJ
 * (additions, deductions and exemptions), Schedule PIT-RC (rebates and refundable credits) and the tax rate tables.
 *
 * Sources, read 2026-11-30 on the Taxation and Revenue Department's sites (tax.newmexico.gov, its forms repository and
 * realfile.tax.newmexico.gov):
 * - 2024 Personal Income Tax Form Packet (PITbook2024.pdf): PIT-1 instructions (lines 5, 9-42, the line 10, 13, 14 and 16
 *   worksheets), PIT-ADJ instructions, PIT-RC instructions (Tables 1-4), the 2024 tax rate table (every printed cell
 *   checked against the brackets below: all match, the first row 0-60 is printed as 0).
 * - 2025 PIT Packet (2025 PIT Packet_Final.pdf), 2025pit-1-ins.pdf, 2025pit-adj-ins.pdf, 2025pit-rc-ins.pdf, 2025pit-1.pdf
 *   and 2025trt.pdf: the six-bracket schedule from 2025 (every printed table cell matches), the capital gains deduction
 *   from 2025 (up to $2,500, or 40% of up to $1,000,000 of gain from selling a New Mexico business), the school supplies
 *   deduction ($1,000 from 2025), line 16 reserved (the 2024 medical care expense deduction ended December 31, 2024).
 * - 2026: no 2026 PIT-1 packet is published. The rate schedule, the line 13 and 14 amounts, the PIT-ADJ thresholds and
 *   the $30,000 / $2,800 / $3,000 / $1,500 amounts are fixed in statute and unchanged by the 2026 session (TRD's
 *   "Recent Legislative Tax Changes" presentation, August 3, 2026, lists only business credits for personal income tax).
 *   The inflation-indexed PIT-RC tables (low income comprehensive tax rebate, child income tax credit) are the 2025
 *   ones carried forward; see `provisional`.
 *
 * New Mexico starts from federal AGI (line 9), adds back state and local taxes deducted by itemizers (line 10) and the
 * PIT-ADJ additions (line 11), subtracts the federal standard or itemized deduction (line 12), $4,000 for each
 * dependent after the first (line 13), the low- and middle-income exemption (line 14) and the PIT-ADJ deductions and
 * exemptions (line 15), and reads the tax from the rate table (line 18; $100 rows up to $100,000, a computation above).
 *
 * Part-year and first-year residents file PIT-1 with Schedule PIT-B (WP-M1, computeNmPartYear below); so do nonresidents
 * (WP-M2: the same function with the nonresident split; no PIT-RC rebates or credits and no working families tax
 * credit, which need New Mexico residence). The credit for tax paid to another state (WP-M2): PIT-1 line 20 by the "Line
 * 20. Worksheet for Computation of Allowable Credit for Taxes Paid to Other States by New Mexico Residents", `nmOtherStateCredit`
 * (2025 PIT-1 instructions, realfile.tax.newmexico.gov/2025pit-1-ins.pdf, pages PIT-1-28 and PIT-1-31, read
 * 2026-12-03; the 2024 PIT packet has the same worksheet). New Mexico has no reciprocal agreement (none in the 2025
 * PIT-1 or PIT-B instructions; a nonresident's wages for services performed in New Mexico are New Mexico income).
 * Left to other packages: the return itself (WP-O3). New Mexico has no local income tax.
 */
import { businessNetProfits } from './business-profit.js';
import type { BracketDef, FilingStatus, PersonRole, StateReturnCalculation, TaxYear } from '../types.js';
import type { OtherStateCreditHome, OtherStateCreditResult, RulesOfStateNetOperatingLosses, StateComputation, StateContext, StateCredit, StateLine, StateModule, StatePanelDef, StatePayment, StateYearRulesBase } from './types.js';
import { capitalGainsFromOtherFormsByTerm } from '../income-docs.js';
import { amountTypedOnFormLine, bracketTax, creditableReturns, dollars, num, otherStateBase, panelRows, paymentsFromPanel, paymentsPanel, pos, sourcedWhileResident, stateWithholding, federalAdjustedGrossIncomeOnForm } from './common.js';
import { federalNetOperatingLossAddBack } from './net-operating-loss.js';
import { areOwnLossesEntered, ownNetOperatingLossPanel, useOwnNetOperatingLosses } from './own-net-operating-losses.js';
import { lumpSumTaxedAmount, lumpSumTotal } from './lump-sum-distribution.js';
import { canceledDebtLeftOutExceptInBankruptcy, ofBothPeople } from './canceled-debt.js';

const REPO = 'https://klvg4oyd4j.execute-api.us-west-2.amazonaws.com/prod/PublicFiles/34821a9573ca43e7b06dfad20f5183fd';
const BOOK_2024 = `${REPO}/efeb0b3f-5393-49b4-b2a8-a5c72ef37e90/PITbook2024.pdf`;
const PACKET_2025 = `${REPO}/0558a902-6362-47ca-8e3b-7cca3bc69b9d/2025%20PIT%20Packet_Final.pdf`;
const RF = 'https://realfile.tax.newmexico.gov';

/** Rate table columns: single, married filing jointly (also head of household and surviving spouse), married filing separately. */
type NmColumn = 'S' | 'J' | 'M';
type NmKey = 'single' | 'joint' | 'mfs' | 'hoh' | 'qss';

export interface NmYearRules extends StateYearRulesBase {
  /** Rate table brackets by column, as the table's computation states them. */
  brackets: Record<NmColumn, BracketDef[]>;
  /** Above $100,000: "<base> plus <rate> of taxable income in excess of <over>", per column, in order. */
  overTable: Record<NmColumn, { upTo: number; base: number; rate: number; over: number }[]>;
  /** Line 13: deduction per dependent after the first. */
  dependentDeduction: number;
  /** Line 14 worksheet: AGI limit, the amount subtracted (line 2), the rate (line 4), $2,500 per exemption. */
  lmi: { limit: Record<'single' | 'joint' | 'mfs', number>; floor: Record<'single' | 'joint' | 'mfs', number>; rate: Record<'single' | 'joint' | 'mfs', number>; perExemption: number };
  /** PIT-ADJ line 16: the greater of 100% of net capital gain up to `flat`, or 40% of the gain (2024) / of up to $1,000,000 of New Mexico business sale gain (2025 on). */
  capitalGains: { flat: number; pct: number; businessOnly: boolean; businessCap: number };
  /** PIT-ADJ line 13 (Table 1): $8,000 up to `base`, $1,000 less for each `width` above it. */
  over65: { amount: number; base: Record<'single' | 'joint' | 'mfs', number>; width: Record<'single' | 'joint' | 'mfs', number> };
  /** PIT-ADJ line 25 (Table 2): federal AGI limit for the social security exemption. */
  ssLimit: Record<'single' | 'joint' | 'mfs', number>;
  /** PIT-ADJ line 24: armed forces retirement pay per retiree. */
  armedForcesRetirement: number;
  /** PIT-ADJ line 27 (Table 3): school supplies per qualifying teacher. */
  schoolSupplies: number;
  /** PIT-ADJ line 18 and PIT-RC line 23: medical expenses of at least `threshold` (someone 65 or older). */
  medical65: { threshold: number; exemption: number; credit: number };
  /** PIT-ADJ line 19: organ donation expenses limit. */
  organDonationCap: number;
  /** 2024 PIT-1 line 16: medical care expense deduction percentages by federal AGI (null from 2025). */
  medicalDeduction: null | Record<'joint' | 'single' | 'hoh', { upTo: number; pct: number }[]>;
  /** Line 25: working families tax credit, share of the federal EIC. */
  wftcRate: number;
  /** PIT-RC Table 4: child income tax credit per qualifying child by federal AGI. */
  citc: { upTo: number; amount: number }[];
  /** PIT-RC Table 1: low income comprehensive tax rebate by modified gross income, for 1 to 6+ exemptions. */
  lictr: { upTo: number; amounts: number[] }[];
  /** PIT-RC Table 2: maximum property tax liability by modified gross income (rebate for persons 65 or older). */
  propertyTax65: { mgiLimit: number; rentRate: number; cap: number; table: { upTo: number; liability: number }[] };
  /** PIT-RC Table 3: additional low income property tax rebate (named counties). */
  countyRebate: { mgiLimit: number; cap: number; counties: string[]; table: { upTo: number; pct: number }[] };
  /** PIT-RC Section 5: child day care credit. */
  dayCare: { mgiLimit: number; cap: number; perChild: number; perDay: number; rate: number };
  /** PIT-RC line 24: per special needs adopted child. */
  adoptedChild: number;
  provisional: string[];
}

const BR_2024: Record<NmColumn, BracketDef[]> = {
  S: [{ min: 0, max: 5500, rate: 0.017 }, { min: 5500, max: 11000, rate: 0.032 }, { min: 11000, max: 16000, rate: 0.047 }, { min: 16000, max: 210000, rate: 0.049 }, { min: 210000, max: Infinity, rate: 0.059 }],
  J: [{ min: 0, max: 8000, rate: 0.017 }, { min: 8000, max: 16000, rate: 0.032 }, { min: 16000, max: 24000, rate: 0.047 }, { min: 24000, max: 315000, rate: 0.049 }, { min: 315000, max: Infinity, rate: 0.059 }],
  M: [{ min: 0, max: 4000, rate: 0.017 }, { min: 4000, max: 8000, rate: 0.032 }, { min: 8000, max: 12000, rate: 0.047 }, { min: 12000, max: 157500, rate: 0.049 }, { min: 157500, max: Infinity, rate: 0.059 }],
};
// 2025 on (HB 252, 2024): 1.5%, 3.2%, 4.3%, 4.7%, 4.9%, 5.9%.
const BR_2025: Record<NmColumn, BracketDef[]> = {
  S: [{ min: 0, max: 5500, rate: 0.015 }, { min: 5500, max: 16500, rate: 0.032 }, { min: 16500, max: 33500, rate: 0.043 }, { min: 33500, max: 66500, rate: 0.047 }, { min: 66500, max: 210000, rate: 0.049 }, { min: 210000, max: Infinity, rate: 0.059 }],
  J: [{ min: 0, max: 8000, rate: 0.015 }, { min: 8000, max: 25000, rate: 0.032 }, { min: 25000, max: 50000, rate: 0.043 }, { min: 50000, max: 100000, rate: 0.047 }, { min: 100000, max: 315000, rate: 0.049 }, { min: 315000, max: Infinity, rate: 0.059 }],
  M: [{ min: 0, max: 4000, rate: 0.015 }, { min: 4000, max: 12500, rate: 0.032 }, { min: 12500, max: 25000, rate: 0.043 }, { min: 25000, max: 50000, rate: 0.047 }, { min: 50000, max: 157500, rate: 0.049 }, { min: 157500, max: Infinity, rate: 0.059 }],
};
// "If line 17 of Form PIT-1 (Taxable Income) is over $100,000 use the following table" (page T-7 of each year's table).
const OVER_2024: NmYearRules['overTable'] = {
  S: [{ upTo: 210000, base: 4618, rate: 0.049, over: 100000 }, { upTo: Infinity, base: 10008, rate: 0.059, over: 210000 }],
  J: [{ upTo: 315000, base: 4490, rate: 0.049, over: 100000 }, { upTo: Infinity, base: 15025, rate: 0.059, over: 315000 }],
  M: [{ upTo: 157500, base: 4694, rate: 0.049, over: 100000 }, { upTo: Infinity, base: 7512, rate: 0.059, over: 157500 }],
};
const OVER_2025: NmYearRules['overTable'] = {
  S: [{ upTo: 210000, base: 4356, rate: 0.049, over: 100000 }, { upTo: Infinity, base: 9746, rate: 0.059, over: 210000 }],
  J: [{ upTo: 315000, base: 4087, rate: 0.049, over: 100000 }, { upTo: Infinity, base: 14622, rate: 0.059, over: 315000 }],
  M: [{ upTo: 157500, base: 4492, rate: 0.049, over: 100000 }, { upTo: Infinity, base: 7310, rate: 0.059, over: 157500 }],
};

const LICTR_MGI = [1000, 1500, 2500, 7500, 8000, 9000, 10000, 11500, 13000, 14500, 16500, 18000, 19500, 21000, 23000, 24500, 26000, 27500, 29500, 31000, 32500, 34000, 36000];
const lictrRows = (amounts: number[][]): NmYearRules['lictr'] => LICTR_MGI.map((upTo, i) => ({ upTo, amounts: amounts[i] }));
// PIT-RC Table 1, 2024 instructions page RC-5.
const LICTR_2024 = lictrRows([
  [218, 291, 364, 437, 510, 583], [246, 353, 454, 566, 639, 757], [246, 353, 454, 566, 639, 791], [246, 353, 454, 566, 639, 819],
  [230, 347, 437, 555, 645, 819], [207, 319, 420, 538, 645, 785], [190, 280, 381, 476, 572, 746], [162, 235, 308, 403, 499, 673],
  [145, 207, 263, 331, 409, 538], [129, 190, 246, 308, 353, 437], [117, 173, 207, 263, 319, 375], [112, 145, 185, 235, 280, 336],
  [100, 129, 162, 201, 246, 291], [89, 117, 157, 185, 207, 258], [89, 117, 157, 185, 207, 258], [84, 112, 134, 162, 190, 218],
  [72, 100, 129, 157, 173, 201], [61, 89, 117, 145, 157, 190], [56, 84, 112, 129, 145, 173], [44, 61, 89, 112, 129, 145],
  [39, 56, 72, 89, 112, 117], [28, 44, 56, 72, 89, 100], [16, 39, 44, 61, 72, 84],
]);
// PIT-RC Table 1, 2025 instructions page RC-5.
const LICTR_2025 = lictrRows([
  [224, 298, 373, 448, 522, 597], [252, 362, 465, 580, 655, 775], [252, 362, 465, 580, 655, 810], [252, 362, 465, 580, 655, 839],
  [235, 356, 448, 568, 660, 839], [212, 327, 431, 551, 660, 804], [195, 287, 390, 488, 586, 764], [166, 241, 316, 413, 511, 689],
  [149, 212, 270, 339, 419, 551], [132, 195, 252, 316, 362, 448], [120, 178, 212, 270, 327, 385], [114, 149, 189, 241, 287, 344],
  [103, 132, 166, 206, 252, 298], [91, 120, 160, 189, 212, 264], [91, 120, 160, 189, 212, 264], [86, 114, 137, 166, 195, 224],
  [74, 103, 132, 160, 178, 206], [63, 91, 120, 149, 160, 195], [57, 86, 114, 132, 149, 178], [45, 63, 91, 114, 132, 149],
  [40, 57, 74, 91, 114, 120], [28, 45, 57, 74, 91, 103], [17, 40, 45, 63, 74, 86],
]);
const citcRows = (a: number[]): NmYearRules['citc'] => [25000, 50000, 75000, 100000, 200000, 350000, Infinity].map((upTo, i) => ({ upTo, amount: a[i] }));
// PIT-RC Table 2 (same in 2024 and 2025).
const PROPERTY_TABLE = [[1000, 20], [2000, 25], [3000, 30], [4000, 35], [5000, 40], [6000, 45], [7000, 50], [8000, 55], [9000, 60], [10000, 75],
  [11000, 90], [12000, 105], [13000, 120], [14000, 135], [15000, 150], [16000, 180]].map(([upTo, liability]) => ({ upTo, liability }));
// PIT-RC Table 3 (same in 2024 and 2025).
const COUNTY_TABLE = [[8000, 0.75], [10000, 0.70], [12000, 0.65], [14000, 0.60], [16000, 0.55], [18000, 0.50], [20000, 0.45], [22000, 0.40], [24000, 0.35]]
  .map(([upTo, pct]) => ({ upTo, pct }));

const COMMON = {
  dependentDeduction: 4000, // line 13 worksheet line 5: "by $4000"
  lmi: { // line 14 worksheet
    limit: { single: 36667, joint: 55000, mfs: 27500 },
    floor: { single: 20000, joint: 30000, mfs: 15000 },
    rate: { single: 0.15, joint: 0.10, mfs: 0.20 },
    perExemption: 2500,
  },
  over65: { amount: 8000, base: { single: 18000, joint: 30000, mfs: 15000 }, width: { single: 1500, joint: 3000, mfs: 1500 } }, // PIT-ADJ Table 1
  ssLimit: { single: 100000, joint: 150000, mfs: 75000 }, // PIT-ADJ Table 2
  armedForcesRetirement: 30000, // PIT-ADJ line 24
  medical65: { threshold: 28000, exemption: 3000, credit: 2800 }, // PIT-ADJ line 18, PIT-RC line 23
  organDonationCap: 10000, // PIT-ADJ line 19
  wftcRate: 0.25, // PIT-1 line 25
  propertyTax65: { mgiLimit: 16000, rentRate: 0.06, cap: 250, table: PROPERTY_TABLE }, // PIT-RC Section 3
  dayCare: { mgiLimit: 30160, cap: 1200, perChild: 480, perDay: 8, rate: 0.40 }, // PIT-RC Section 5 and worksheet
  adoptedChild: 1500, // PIT-RC line 24
};

export const NM_RULES: Partial<Record<TaxYear, NmYearRules>> = {
  2024: {
    sources: [BOOK_2024],
    brackets: BR_2024,
    overTable: OVER_2024,
    ...COMMON,
    capitalGains: { flat: 1000, pct: 0.40, businessOnly: false, businessCap: Infinity }, // 2024 PIT-ADJ line 16
    schoolSupplies: 500, // PIT-ADJ Table 3
    medicalDeduction: { // 2024 PIT-1 line 16 worksheet, Medical Care Expenses table
      joint: [{ upTo: 30000, pct: 0.25 }, { upTo: 70000, pct: 0.15 }, { upTo: Infinity, pct: 0.10 }],
      single: [{ upTo: 15000, pct: 0.25 }, { upTo: 35000, pct: 0.15 }, { upTo: Infinity, pct: 0.10 }],
      hoh: [{ upTo: 20000, pct: 0.25 }, { upTo: 50000, pct: 0.15 }, { upTo: Infinity, pct: 0.10 }],
    },
    citc: citcRows([622, 414, 207, 103, 77, 51, 25]), // PIT-RC Table 4, 2024
    lictr: LICTR_2024,
    countyRebate: { mgiLimit: 24000, cap: 350, counties: ['LA', 'SF', 'DA'], table: COUNTY_TABLE },
    provisional: [],
  },
  2025: {
    sources: [PACKET_2025, `${RF}/2025pit-1.pdf`, `${RF}/2025pit-adj-ins.pdf`, `${RF}/2025pit-rc-ins.pdf`, `${RF}/2025trt.pdf`],
    brackets: BR_2025,
    overTable: OVER_2025,
    ...COMMON,
    capitalGains: { flat: 2500, pct: 0.40, businessOnly: true, businessCap: 1000000 }, // 2025 PIT-ADJ line 16
    schoolSupplies: 1000,
    medicalDeduction: null, // line 16 "Reserved for Future Use"
    citc: citcRows([637, 424, 212, 106, 79, 53, 26]), // PIT-RC Table 4, 2025
    lictr: LICTR_2025,
    countyRebate: { mgiLimit: 24000, cap: 350, counties: ['LA', 'SF', 'DA', 'BL'], table: COUNTY_TABLE },
    provisional: [],
  },
  2026: {
    sources: [PACKET_2025, `${RF}/2025trt.pdf`, 'https://www.nmlegis.gov/handouts/ZFFSS%20080326%20Item%205%20TRD%20Affordability%20Tax%20Changes.pdf'],
    brackets: BR_2025, // statutory schedule, not indexed
    overTable: OVER_2025,
    ...COMMON,
    capitalGains: { flat: 2500, pct: 0.40, businessOnly: true, businessCap: 1000000 },
    schoolSupplies: 1000, // PIT-ADJ Table 3 prints $1,000 for 2026
    medicalDeduction: null,
    citc: citcRows([637, 424, 212, 106, 79, 53, 26]),
    lictr: LICTR_2025,
    countyRebate: { mgiLimit: 24000, cap: 350, counties: ['LA', 'SF', 'DA', 'BL'], table: COUNTY_TABLE },
    provisional: [
      'The 2026 New Mexico forms are not yet published: the child income tax credit and low income comprehensive tax rebate tables are the 2025 ones (both are adjusted for inflation each year).',
    ],
  },
};

/** PIT-1 filing status (line 7) and its rate table column. */
export function nmFilingStatus(status: FilingStatus): { code: string; label: string; column: NmColumn; key: NmKey; group: 'single' | 'joint' | 'mfs' } {
  switch (status) {
    case 'married_joint': return { code: '2', label: 'Married filing jointly', column: 'J', key: 'joint', group: 'joint' };
    case 'married_separate': return { code: '3', label: 'Married filing separately', column: 'M', key: 'mfs', group: 'mfs' };
    case 'head_of_household': return { code: '4', label: 'Head of household', column: 'J', key: 'hoh', group: 'joint' };
    case 'qualifying_surviving_spouse': return { code: '5', label: 'Surviving spouse with dependent child', column: 'J', key: 'qss', group: 'joint' };
    default: return { code: '1', label: 'Single', column: 'S', key: 'single', group: 'single' };
  }
}

/**
 * Line 18 from the tax rate table: up to $100,000, $100 rows ("more than / but not over"; the first rows are 0-60 and
 * 60-100) with the tax figured at the row midpoint and rounded to dollars, the first row printed as 0; over $100,000,
 * the table's "<base> plus <rate> of taxable income in excess of" computation.
 */
export function nmTax(taxable: number, column: NmColumn, rules: NmYearRules): number {
  const x = Math.max(0, dollars(taxable));
  if (x <= 60) return 0;
  if (x <= 100000) {
    const lo = x <= 100 ? 60 : Math.ceil(x / 100) * 100 - 100;
    const hi = x <= 100 ? 100 : lo + 100;
    return dollars(bracketTax((lo + hi) / 2, rules.brackets[column]));
  }
  const seg = rules.overTable[column].find(s => x <= s.upTo) as { base: number; rate: number; over: number };
  return dollars(seg.base + (x - seg.over) * seg.rate);
}

/** PIT-ADJ line 13, Table 1: the exemption for each person 65 or older or blind, by federal AGI and status group. */
export function nmOver65Exemption(agi: number, group: 'single' | 'joint' | 'mfs', rules: NmYearRules): number {
  const t = rules.over65;
  if (agi <= t.base[group]) return t.amount;
  const steps = Math.ceil((agi - t.base[group]) / t.width[group]);
  return Math.max(0, t.amount - 1000 * steps);
}

/** PIT-1 line 14 worksheet: low- and middle-income exemption. */
export function nmLowMiddleIncomeExemption(agi: number, group: 'single' | 'joint' | 'mfs', exemptions: number, rules: NmYearRules): number {
  const t = rules.lmi;
  if (agi > t.limit[group] || exemptions <= 0) return 0;
  const over = Math.max(0, agi - t.floor[group]);
  return dollars(Math.max(0, t.perExemption - over * t.rate[group]) * exemptions);
}

/** PIT-RC Table 1: low income comprehensive tax rebate for a modified gross income and number of exemptions (before the MFS halving). */
export function nmLictr(mgi: number, exemptions: number, rules: NmYearRules): number {
  if (exemptions <= 0 || mgi > 36000) return 0;
  const row = rules.lictr.find(r => mgi <= r.upTo);
  return row ? row.amounts[Math.min(6, exemptions) - 1] : 0;
}

/** PIT-RC Table 4: child income tax credit per qualifying child (negative AGI uses the first row). */
export function nmCitcPerChild(agi: number, rules: NmYearRules): number {
  return (rules.citc.find(r => agi <= r.upTo) as { amount: number }).amount;
}

function computeNm(ctx: StateContext, rules: NmYearRules): StateComputation {
  const fed = ctx.federal;
  const year = ctx.year;
  const st = nmFilingStatus(ctx.input.filingStatus);
  const joint = st.key === 'joint';
  const mfs = st.key === 'mfs';
  const notes: string[] = [];
  const lines: Record<string, number> = {};
  const ADJ: Record<string, number> = {};
  const RC: Record<string, number> = {};
  const W: Record<string, number> = {};
  const sources = ctx.input.otherIncome?.sources || [];
  const facts = panelRows(ctx, 'nm-facts')[0] || {};
  const rc = panelRows(ctx, 'nm-rebates')[0] || {};
  const people = panelRows(ctx, 'nm-person-facts');
  const typed = panelRows(ctx, 'nm-schedules');
  const typedSum = (line: string) => dollars(typed.filter(r => String(r.line) === line).reduce((s, r) => s + pos(r.amount), 0));
  const person = (who: PersonRole) => (who === 'spouse' ? ctx.input.spouse : ctx.input.taxpayer) || {};
  const claimable = (who: PersonRole) => !!person(who).canBeClaimedAsDependent;
  // 65 or older on the last day of the year, by the federal rule (born before January 2 of year - 64).
  const is65 = (who: PersonRole) => { const dob = person(who).dateOfBirth; return !!dob && dob <= `${year - 64}-01-01`; };
  const blind = (who: PersonRole) => !!person(who).blind;
  const filers: PersonRole[] = joint ? ['taxpayer', 'spouse'] : ['taxpayer'];
  const personRow = (who: PersonRole) => people.find(r => (r.owner === 'spouse' ? 'spouse' : 'taxpayer') === who) || {};
  const incomeLines = fed.incomeLines || {};
  const s1 = fed.schedule1Lines || {};

  // ---- Line 5: exemptions (worksheet): yourself unless you can be claimed as a dependent, your spouse on a joint return
  // unless claimable, and the dependents on the federal return.
  const depCalc = fed.dependentsCalc;
  const dependents = depCalc.fromList ? depCalc.people.filter(p => p.dependent).length : pos(ctx.input.dependents?.childrenCount) + pos(ctx.input.dependents?.otherDependentsCount);
  lines['5'] = (claimable('taxpayer') ? 0 : 1) + (joint && !claimable('spouse') ? 1 : 0) + dependents;

  // ---- Line 9: federal AGI.
  const agiExact = federalAdjustedGrossIncomeOnForm(fed);
  lines['9'] = dollars(agiExact);
  const agi = lines['9'];

  // ---- Line 10: state and local tax add-back for itemizers (Line 10 Worksheet).
  const itemized = fed.itemizedCalc.chosenMethod === 'itemized';
  const fedDeduction = dollars(pos((fed.deductionLines || {})['12e'] ?? fed.deductionCalc.result));
  if (itemized) {
    const sa = fed.itemizedCalc.scheduleALines || {};
    W['1'] = dollars(pos(sa['5a']));
    W['2'] = dollars(pos(sa['5d']));
    W['3'] = W['2'] > 0 ? Math.round(W['1'] / W['2'] * 10000) / 10000 : 0;
    W['4'] = dollars(pos(sa['5e']));
    W['5'] = dollars(W['4'] * W['3']);
    W['6'] = Math.min(W['4'], W['5']);
    W['7'] = dollars(pos(fed.itemizedCalc.standardDeduction));
    W['8'] = fedDeduction;
    W['9'] = Math.max(0, W['8'] - W['7']);
    W['10'] = Math.min(W['6'], W['9']);
  }
  lines['10'] = W['10'] || 0;

  // ---- PIT-ADJ lines 1-6: additions.
  const nmBondShare = pos(facts.nmBondInterest);
  ADJ['1'] = dollars(sources.reduce((s, src) => s + (src.type === '1099-INT' ? pos(src.taxExemptInterest) : 0) + (src.type === '1099-DIV' ? pos(src.exemptInterestDividends) : 0), 0) + pos(facts.otherExemptInterest));
  ADJ['2'] = dollars(federalNetOperatingLossAddBack(ctx));
  ADJ['3'] = typedSum('ADJ3');
  ADJ['4'] = typedSum('ADJ4');
  ADJ['5'] = typedSum('ADJ5');
  ADJ['6'] = ADJ['1'] + ADJ['2'] + ADJ['3'] + ADJ['4'] + ADJ['5'];
  lines['11'] = ADJ['6'];

  // ---- Line 12: the federal standard or itemized deduction (Form 1040 line 12; Schedule 1-A deductions are not part of it).
  lines['12'] = fedDeduction;
  lines['12a'] = itemized ? 1 : 0;

  // ---- Line 13: $4,000 for each dependent after the first, head of household or joint filers who are not dependents.
  lines['13'] = (joint || st.key === 'hoh') && !claimable('taxpayer') ? Math.max(0, dependents - 1) * rules.dependentDeduction : 0;

  // ---- Line 14: low- and middle-income exemption.
  lines['14'] = nmLowMiddleIncomeExemption(agi, st.group, lines['5'], rules);

  // ---- PIT-ADJ lines 7-28: deductions and exemptions.
  ADJ['7'] = dollars(nmBondShare);
  ADJ['9'] = dollars(sources.reduce((s, src) => s + (src.type === '1099-INT' ? pos(src.treasuryInterest) - pos(src.treasuryBondPremium) : 0), 0) + pos(facts.usObligationOther));
  ADJ['10'] = dollars(pos(facts.railroadRetirement));
  ADJ['11'] = typedSum('ADJ11');
  ADJ['12'] = typedSum('ADJ12');
  // Line 13: Table 1 amount for each filer who is 65 or older or blind (one per person), unless the centenarian exemption is taken.
  const over65Each = nmOver65Exemption(agi, st.group, rules);
  const qualifying65 = filers.filter(w => (is65(w) || blind(w))).length;
  ADJ['13'] = ADJ['12'] > 0 ? 0 : over65Each * qualifying65;
  ADJ['14'] = typedSum('ADJ14');
  ADJ['15'] = dollars(pos(facts.nm529Contributions));
  // Line 16: net capital gain (IRC 1222(11): net long-term gain over net short-term loss), Schedule D lines 15 and 16.
  const sd = fed.scheduleD?.lines || {};
  const netCapitalGain = Math.max(0, Math.min(num(sd['15']), num(sd['16'])));
  const half = mfs ? 0.5 : 1;
  const flat = Math.min(netCapitalGain, rules.capitalGains.flat * half);
  const pctBase = rules.capitalGains.businessOnly
    ? Math.min(pos(facts.nmBusinessSaleGain), netCapitalGain, rules.capitalGains.businessCap * half)
    : netCapitalGain;
  ADJ['16'] = dollars(Math.max(flat, pctBase * rules.capitalGains.pct));
  ADJ['17'] = dollars(people.reduce((s, r) => s + pos(r.activeDutyPay), 0));
  const medical65 = filers.some(is65) && pos(facts.medicalExpenses65) >= rules.medical65.threshold && !claimable('taxpayer');
  ADJ['18'] = medical65 ? rules.medical65.exemption : 0;
  ADJ['19'] = dollars(Math.min(rules.organDonationCap * half, pos(facts.organDonationExpenses)));
  ADJ['20'] = typedSum('ADJ20');
  ADJ['21'] = dollars(pos(fed.recoveries?.scheduleLine1));
  ADJ['22'] = 0; // nonresident U.S. Public Health Service pay: residents only file here
  ADJ['23'] = typedSum('ADJ23');
  ADJ['24'] = dollars(filers.reduce((s, w) => s + Math.min(rules.armedForcesRetirement, pos(personRow(w).armedForcesRetirement)), 0));
  const ssLimit = rules.ssLimit[st.group];
  ADJ['25'] = agi <= ssLimit ? dollars(pos(fed.socialSecurity?.taxable)) : 0;
  ADJ['26'] = typedSum('ADJ26');
  ADJ['27'] = dollars(filers.reduce((s, w) => s + Math.min(rules.schoolSupplies, pos(personRow(w).schoolSupplies)), 0));
  // Line 8: the New Mexico net operating loss, from the losses by year (RPD-41369) or as typed. Worksheet 2: PIT-1 lines 9,
  // 10 and 11 less line 12 and PIT-ADJ line 21, not below zero; no other deduction or exemption comes off first.
  const additionsToIncome = lines['10'] + lines['11'];
  const newMexicoLosses = useOwnNetOperatingLosses(ctx, {
    nameOfFormLine: 'PIT-ADJ line 8',
    incomeBeforeLosses: {
      label: 'New Mexico net income before the loss (RPD-41369 Worksheet 2 line 7)', amount: Math.max(0, lines['9'] + additionsToIncome - lines['12'] - ADJ['21']),
      formulaOfAmount: { operationOnParts: 'sub', partsOfFormula: [
        { label: 'Federal AGI and additions', amount: lines['9'] + additionsToIncome, formulaOfAmount: { operationOnParts: 'add', partsOfFormula: [{ label: 'PIT-1 line 9', amount: lines['9'] }, { label: 'PIT-1 lines 10 and 11', amount: additionsToIncome }] } },
        { label: 'Federal deduction (PIT-1 line 12)', amount: lines['12'] }, { label: 'State tax refund (PIT-ADJ line 21)', amount: ADJ['21'] }] },
    },
  });
  ADJ['8'] = newMexicoLosses.lossDeducted;
  Object.assign(lines, newMexicoLosses.linesOfLosses);
  notes.push(...newMexicoLosses.notesOfLosses);
  ADJ['28'] = ['7', '8', '9', '10', '11', '12', '13', '14', '15', '16', '17', '18', '19', '20', '21', '22', '23', '24', '25', '26', '27'].reduce((s, l) => s + ADJ[l], 0);
  lines['15'] = ADJ['28'];

  // ---- Line 16 (2024 only): medical care expense deduction, a percentage of eligible expenses by federal AGI.
  if (rules.medicalDeduction) {
    const table = rules.medicalDeduction[st.group === 'joint' ? (st.key === 'hoh' ? 'hoh' : 'joint') : 'single'];
    const pct = (table.find(r => agi <= r.upTo) as { pct: number }).pct;
    lines['16a'] = dollars(pos(facts.medicalCareExpenses2024));
    lines['16'] = dollars(lines['16a'] * pct);
  } else {
    lines['16'] = 0;
  }

  // ---- Lines 17-22.
  lines['17'] = Math.max(0, lines['9'] + lines['10'] + lines['11'] - lines['12'] - lines['13'] - lines['14'] - lines['15'] - lines['16']);
  lines['18'] = nmTax(lines['17'], st.column, rules);
  // Line 19 worksheet: tax on lump-sum distributions (federal Form 4972 amount).
  const lumpSum = pos(facts.lumpSum4972) || lumpSumTotal(ctx, lumpSumTaxedAmount, 'whole');
  if (lumpSum > 0) {
    const L19: Record<string, number> = {};
    L19['1'] = lines['17']; L19['2'] = dollars(lumpSum); L19['3'] = dollars(L19['2'] * 0.20); L19['4'] = L19['1'] + L19['3'];
    L19['5'] = nmTax(L19['4'], st.column, rules); L19['6'] = lines['18']; L19['7'] = L19['5'] - L19['6']; L19['8'] = L19['7'] * 5;
    Object.entries(L19).forEach(([k, v]) => { lines[`W19-${k}`] = v; });
    lines['19'] = L19['8'];
  } else {
    lines['19'] = 0;
  }
  // Line 20 (residents; a PIT-B return figures its own): column 1 of the worksheet is the tax on PIT-1 lines 18 and 19
  // and the taxable income of line 17.
  const osc = ctx.residency === 'resident' ? nmOtherStateCredit(ctx, rules, { tax: lines['18'] + lines['19'], income: lines['17'] }) : { total: 0, credited: [], lines: {}, notes: [] } as OtherStateCreditResult;
  osc.notes.forEach(n => notes.push(n));
  const tax = lines['18'] + lines['19'];
  lines['20'] = Math.min(dollars(osc.total), tax);
  lines['21'] = Math.min(typedSum('21'), tax - lines['20']);
  lines['22'] = Math.max(0, tax - lines['20'] - lines['21']);
  lines['23'] = lines['22'];

  // ---- Schedule PIT-RC.
  const notPresent = !!facts.notPresentSixMonths;
  const eligibleRc = !claimable('taxpayer') && !notPresent && !facts.inmate;
  // Lines 1-3: allowable household members and extra exemptions.
  RC['1'] = lines['5'];
  RC['2a'] = Math.min(RC['1'], Math.max(0, Math.round(pos(rc.nonQualifyingMembers))));
  RC['2b'] = RC['1'] - RC['2a'];
  RC['2c'] = filers.filter(blind).length;
  RC['2d'] = RC['2b'] + RC['2c'];
  RC['2e'] = is65('taxpayer') ? 2 : 0;
  RC['2f'] = joint && is65('spouse') ? 2 : 0;
  RC['2g'] = RC['2d'] + RC['2e'] + RC['2f'];
  RC['2h'] = mfs ? Math.max(0, Math.round(pos(rc.spouseExemptionsClaimed))) : 0;
  RC['3'] = Math.max(0, RC['2g'] - RC['2h']);
  // Lines 4-12: modified gross income of the household (both spouses on a separate return).
  const retire = fed.retirementDistributions || [];
  const sum = (f: (s: typeof sources[number]) => number) => sources.reduce((s, src) => s + f(src), 0);
  RC['4'] = dollars(pos(incomeLines['1z']) + pos(rc.exemptWages));
  RC['5'] = dollars(sum(s => (s.type === 'SSA-1099' ? pos(s.amount) : 0)) + retire.reduce((s, d) => s + Math.max(0, pos(d.gross) - pos(d.rolledOver)), 0) + pos(rc.railroadBenefits));
  RC['6'] = dollars(pos(s1['7']) + pos(rc.workersComp));
  RC['7'] = dollars(pos(rc.publicAssistance));
  RC['8'] = dollars(businessNetProfits(ctx).reduce((s, b) => s + Math.max(0, b.netProfit), 0) + Math.max(0, num(s1['5'])) + Math.max(0, num(s1['6'])));
  // Gains typed as totals and gains from other forms (Schedule D lines 4, 5, 11 and 12) have no sales on Form 8949.
  const gainsFromOtherForms = capitalGainsFromOtherFormsByTerm(ctx.input.otherIncome?.capitalGainsFromOtherForms);
  RC['9'] = dollars(pos(fed.scheduleD?.lines['legacyShortTerm']) + pos(fed.scheduleD?.lines['legacyLongTerm']) + (fed.scheduleD?.form8949 || []).reduce((s, r) => s + Math.max(0, num(r.gain)), 0) + pos(gainsFromOtherForms.short) + pos(gainsFromOtherForms.long) + sum(s => (s.type === '1099-DIV' ? pos(s.capitalGainDistributions) : 0)));
  RC['10'] = dollars(pos(rc.gifts));
  // "Income from discharge of indebtedness not involving bankruptcy" counts (PIT-RC line 11 list), so what Form 982 leaves
  // out for insolvency, a main home, a farm or real property business debt does too.
  RC['11'] = dollars(pos(incomeLines['2a']) + pos(incomeLines['2b']) + pos(incomeLines['3a']) + pos(s1['8b']) + pos(s1['2a']) + pos(s1['8c']) + ofBothPeople(canceledDebtLeftOutExceptInBankruptcy(ctx)) + pos(rc.otherIncome));
  const mgiSum = ['4', '5', '6', '7', '8', '9', '10', '11'].reduce((s, l) => s + RC[l], 0) + (mfs ? dollars(pos(rc.spouseIncome)) : 0);
  // "Total must equal or exceed Federal Adjusted Gross Income".
  RC['12'] = Math.max(mgiSum, agi);
  RC['13'] = RC['12'];
  RC['13a'] = RC['3'];
  const mgi = RC['13'];
  // Section 2: low income comprehensive tax rebate.
  const lictr = eligibleRc ? nmLictr(mgi, RC['13a'], rules) : 0;
  RC['14'] = mfs ? dollars(lictr / 2) : lictr;
  // Section 3: property tax rebate for persons 65 or older.
  if (eligibleRc && is65('taxpayer') && mgi <= rules.propertyTax65.mgiLimit && (pos(rc.propertyTaxBilled) > 0 || pos(rc.rentPaid) > 0)) {
    RC['15'] = dollars(pos(rc.propertyTaxBilled));
    RC['16a'] = dollars(pos(rc.rentPaid));
    RC['16c'] = dollars(RC['16a'] * rules.propertyTax65.rentRate);
    RC['17a'] = RC['15'] + RC['16c'];
    RC['17b'] = (rules.propertyTax65.table.find(r => mgi <= r.upTo) as { liability: number }).liability;
    const diff = Math.max(0, RC['17a'] - RC['17b']);
    RC['17c'] = mfs ? Math.min(rules.propertyTax65.cap / 2, dollars(diff / 2)) : Math.min(rules.propertyTax65.cap, diff);
  } else {
    RC['17c'] = 0;
  }
  // Section 4: additional low income property tax rebate (owned residence in a named county).
  const county = String(rc.county || '');
  if (eligibleRc && rules.countyRebate.counties.includes(county) && mgi <= rules.countyRebate.mgiLimit && pos(rc.countyPropertyTax) > 0) {
    RC['18a'] = dollars(pos(rc.countyPropertyTax));
    const pct = (rules.countyRebate.table.find(r => mgi <= r.upTo) as { pct: number }).pct;
    RC['18b-pct'] = Math.round(pct * 100);
    const v = RC['18a'] * pct;
    RC['18c'] = mfs ? Math.min(rules.countyRebate.cap / 2, dollars(v / 2)) : Math.min(rules.countyRebate.cap, dollars(v));
  } else {
    RC['18c'] = 0;
  }
  // Section 5: child day care credit (worksheet: per child, days x the daily amount up to $8, x 40%, at most $480).
  const care = panelRows(ctx, 'nm-day-care');
  if (care.length && mgi <= rules.dayCare.mgiLimit && !claimable('taxpayer')) {
    const byChild: Record<string, number> = {};
    care.forEach((r, i) => {
      const key = String(r.child || `child-${i + 1}`).trim().toLowerCase();
      const e = Math.max(0, Math.round(pos(r.days))) * Math.min(rules.dayCare.perDay, pos(r.dailyAmount));
      byChild[key] = (byChild[key] || 0) + dollars(e * rules.dayCare.rate);
    });
    const colG = Object.values(byChild).reduce((s, v) => s + Math.min(rules.dayCare.perChild, v), 0);
    RC['19'] = Math.min(rules.dayCare.cap, colG);
    RC['20'] = Object.keys(byChild).length;
    RC['21'] = dollars(pos((fed.creditsCalc.schedule3 || {})['2']));
    RC['22'] = Math.max(0, mfs ? dollars((RC['19'] - RC['21']) / 2) : RC['19'] - RC['21']);
  } else {
    RC['22'] = 0;
  }
  // Section 6: refundable medical care credit (65 or older, $28,000 of expenses), special needs adopted children, child
  // income tax credit (per qualifying child by federal AGI, residents who are not dependents).
  RC['23'] = medical65 ? (mfs ? rules.medical65.credit / 2 : rules.medical65.credit) : 0;
  RC['24'] = claimable('taxpayer') ? 0 : Math.max(0, Math.round(pos(rc.specialNeedsAdopted))) * (mfs ? rules.adoptedChild / 2 : rules.adoptedChild);
  const qualifyingChildren = depCalc.fromList ? depCalc.people.filter(p => p.qualifyingChild).length : pos(ctx.input.dependents?.childrenCount);
  const citcEach = nmCitcPerChild(agi, rules);
  RC['W25-2'] = citcEach;
  RC['W25-3'] = qualifyingChildren;
  RC['25'] = claimable('taxpayer') ? 0 : (mfs ? dollars(citcEach * qualifyingChildren / 2) : citcEach * qualifyingChildren);
  RC['26'] = RC['14'] + RC['17c'] + RC['18c'] + RC['22'] + RC['23'] + RC['24'] + RC['25'];
  lines['24'] = RC['26'];
  if (notPresent && (lictr > 0 || RC['1'] > 0)) notes.push('You were not physically present in New Mexico for six months: the low income comprehensive tax rebate, the property tax rebates and the other PIT-RC rebates that require it are not claimed.');

  // ---- Line 25: working families tax credit, 25% of the federal EIC (or the EIC figured under the NM expansion).
  const expansion = panelRows(ctx, 'nm-wftc-expansion')[0] || {};
  const fedEic = pos(fed.creditsCalc.eitc);
  lines['25b'] = fedEic <= 0 && pos(expansion.eicAmount) > 0 ? 1 : 0;
  lines['25a'] = dollars(fedEic > 0 ? fedEic : pos(expansion.eicAmount));
  lines['25'] = dollars(lines['25a'] * rules.wftcRate);
  lines['26'] = typedSum('26');

  // ---- Payments, lines 27-31.
  const wh = stateWithholding(ctx);
  lines['27'] = dollars(wh.amount);
  lines['28'] = typedSum('28');
  lines['29'] = typedSum('29');
  const other = paymentsFromPanel(ctx, { estimated: '30', priorYearOverpayment: '30', extension: '31' });
  lines['30'] = dollars(other.filter(p => p.id !== 'extension').reduce((s, p) => s + p.amount, 0));
  lines['31'] = dollars(other.filter(p => p.id === 'extension').reduce((s, p) => s + p.amount, 0));
  lines['32'] = ['24', '25', '26', '27', '28', '29', '30', '31'].reduce((s, l) => s + lines[l], 0);
  lines['33'] = Math.max(0, lines['23'] - lines['32']);
  lines['38'] = lines['33']; // penalty and interest (34-37) are not figured
  lines['39'] = Math.max(0, lines['32'] - lines['23']);
  const pay = panelRows(ctx, 'nm-payments')[0] || {};
  let left = lines['39'];
  const take = (v: unknown) => { const x = Math.min(left, dollars(pos(v))); left -= x; return x; };
  lines['40'] = take(pay.donations);
  lines['41'] = take(pay.applyToNextYear);
  lines['42'] = lines['39'] - lines['40'] - lines['41'];
  if (lines['40'] + lines['41'] > 0) notes.push(`Of your $${lines['39']} overpayment, $${lines['40'] + lines['41']} is donated (PIT-D) or applied to next year's estimated tax (lines 40-41); $${lines['42']} is refunded.`);
  if (lines['19'] > 0) notes.push('Line 19 uses the New Mexico averaging method for a lump-sum distribution taxed on federal Form 4972.');
  if (itemized) notes.push(`You itemized on the federal return: line 12 is your federal itemized deductions and line 10 adds back $${lines['10']} of state and local taxes.`);
  rules.provisional.forEach(n => notes.push(n));

  const nonref = (id: string, line: string, label: string, amount: number): StateCredit => ({ id, line, label, amount, refundable: false });
  const refund = (id: string, line: string, label: string, amount: number): StateCredit => ({ id, line, label, amount, refundable: true });
  const credits: StateCredit[] = [
    nonref('other_states', '20', 'Credit for taxes paid to another state (line 20 worksheet)', lines['20']),
    nonref('business_credits', '21', 'Business-related income tax credits applied (PIT-CR line A)', lines['21']),
    refund('lictr', 'RC-14', 'Low income comprehensive tax rebate', RC['14']),
    refund('property_tax_65', 'RC-17c', 'Property tax rebate for persons 65 or older', RC['17c']),
    refund('county_property_tax', 'RC-18c', 'Additional low income property tax rebate', RC['18c']),
    refund('day_care', 'RC-22', 'Child day care credit', RC['22']),
    refund('medical_65', 'RC-23', 'Refundable medical care credit for persons 65 or older', RC['23']),
    refund('adopted_child', 'RC-24', 'Special needs adopted child tax credit', RC['24']),
    refund('child_income_tax_credit', 'RC-25', `Child income tax credit (${qualifyingChildren} x $${citcEach})`, RC['25']),
    refund('wftc', '25', 'Working families tax credit (25% of the federal EIC)', lines['25']),
    refund('business_refundable', '26', 'Refundable business-related income tax credits (PIT-CR line B)', lines['26']),
  ].filter(c => c.amount > 0);
  const payments: StatePayment[] = [];
  if (lines['27'] > 0) payments.push({ id: 'withholding', line: '27', label: 'New Mexico income tax withheld', amount: lines['27'], sourceIds: wh.sourceIds });
  if (lines['28'] > 0) payments.push({ id: 'oil_gas_withholding', line: '28', label: 'Withheld from oil and gas proceeds', amount: lines['28'] });
  if (lines['29'] > 0) payments.push({ id: 'pte_withholding', line: '29', label: 'Withheld or paid by a pass-through entity', amount: lines['29'] });
  other.forEach(p => payments.push({ ...p, amount: dollars(p.amount), line: p.id === 'extension' ? '31' : '30' }));
  const otherTaxes: StateLine[] = [];

  const step = (line: string, label: string): StateLine => ({ line, label, amount: lines[line] || 0 });
  const steps: StateLine[] = [
    step('9', 'Federal adjusted gross income'), step('10', 'State and local tax add-back (itemizers)'), step('11', 'Additions (PIT-ADJ line 6)'),
    step('12', `Federal ${itemized ? 'itemized' : 'standard'} deduction`), step('13', 'Deduction for certain dependents'),
    step('14', 'Low- and middle-income exemption'), ...newMexicoLosses.stepsOfLosses, step('15', 'Deductions and exemptions (PIT-ADJ line 28)'),
    ...(rules.medicalDeduction ? [step('16', 'Medical care expense deduction')] : []),
    step('17', 'New Mexico taxable income'), step('18', 'New Mexico tax'), step('19', 'Tax on lump-sum distributions'), step('22', 'Net New Mexico income tax'),
    step('24', 'Rebates and credits (PIT-RC line 26)'), step('25', 'Working families tax credit'), step('27', 'New Mexico income tax withheld'),
    step('32', 'Total payments and credits'), step('33', 'Tax due'), step('39', 'Overpayment'), step('42', 'Refund'),
  ];

  return {
    filingStatus: st.code,
    filingStatusLabel: st.label,
    startingPoint: { label: 'PIT-1 line 9: federal adjusted gross income', amount: lines['9'] },
    stateIncome: lines['9'] + lines['10'] + lines['11'],
    deductions: lines['12'] + lines['13'] + lines['15'] + lines['16'],
    exemptions: lines['14'],
    taxableIncome: lines['17'],
    // Lines 18 + 19: line 22 subtracts the credits from both.
    taxBeforeCredits: lines['18'] + lines['19'],
    credits,
    otherTaxes,
    payments,
    lines: Object.assign(lines,
      Object.fromEntries(Object.entries(ADJ).map(([k, v]) => [`ADJ-${k}`, v])),
      Object.fromEntries(Object.entries(RC).map(([k, v]) => [`RC-${k}`, v])),
      Object.fromEntries(Object.entries(W).map(([k, v]) => [`W10-${k}`, v])),
      osc.lines),
    steps, stepsOfOwnLosses: newMexicoLosses.stepsOfLosses,
    notes,
    creditedStates: osc.credited,
    creditBase: { income: lines['9'], tax: Math.max(0, tax - lines['21']) },
  };
}

/**
 * PIT-1 line 20, "Line 20. Worksheet for Computation of Allowable Credit for Taxes Paid to Other States by New Mexico
 * Residents" (2025 PIT-1 instructions; the 2024 packet prints the same worksheet), one for each state. Column 1 is New
 * Mexico's return, column 2 the other state's: line 1 the tax due on the return; line 2 the taxable income it was figured
 * on (New Mexico: PIT-1 line 17, times PIT-B line 12 on a PIT-B return; the other state: its taxable income after its own
 * allocation and apportionment); line 3 = 1 / 2 to four decimal places; line 4 the income taxed by both states, at most
 * line 2; line 5 = 3 x 4; line 6 the smaller line 5, at most column 1 line 1. Income taxed by both is the income received
 * while a New Mexico resident (PIT-B column 2) that the engine's split sources to the other state, at most the income
 * that state taxed. The other state's taxable income is its `apportionedTaxableIncome` when its return gives one (the
 * taxable income after its percentage, New York); otherwise the taxable income its return reports, and when that is the
 * taxable income of the whole year (a state that taxes all income and then applies its percentage, and does not yet
 * report the apportioned figure), this return applies that state's share of federal AGI to it. Nonresidents get no credit ("A resident of New Mexico ..."). Lines `W20-<state>-<line>-<column>`;
 * the rates x 10,000.
 */
export function nmOtherStateCredit(ctx: StateContext, _rules: NmYearRules, home: OtherStateCreditHome): OtherStateCreditResult {
  const out: OtherStateCreditResult = { total: 0, credited: [], lines: {}, notes: [] };
  if (ctx.residency === 'nonresident') return out;
  const rate = (t: number, i: number) => (i > 0 ? Math.round((t / i) * 10000 + 1e-9) / 10000 : 0);
  const agi = num(ctx.federal.agiCalc.result);
  let room = Math.max(0, dollars(home.tax));
  let scaled = false;
  creditableReturns(ctx).forEach((r: StateReturnCalculation) => {
    const base = otherStateBase(r);
    const both = Math.max(0, Math.min(dollars(sourcedWhileResident(ctx, r)['11'] || 0), dollars(base.income)));
    if (both <= 0) return;
    let otherTaxable = dollars(num(r.apportionedTaxableIncome ?? r.stateTaxableIncome));
    if (r.apportionedTaxableIncome === undefined && otherTaxable > dollars(base.income) && agi > 0) { otherTaxable = dollars(otherTaxable * Math.min(1, base.income / agi)); scaled = true; }
    const c1 = { l1: dollars(home.tax), l2: dollars(home.income) };
    const c2 = { l1: dollars(base.tax), l2: otherTaxable };
    const r1 = rate(c1.l1, c1.l2);
    const r2 = rate(c2.l1, c2.l2);
    const l4c1 = Math.min(both, Math.max(0, c1.l2));
    const l4c2 = Math.min(both, Math.max(0, c2.l2));
    const l5c1 = dollars(r1 * l4c1);
    const l5c2 = dollars(r2 * l4c2);
    const credit = Math.min(room, Math.max(0, Math.min(l5c1, l5c2, c1.l1)));
    const p = `W20-${r.state}-`;
    Object.assign(out.lines, {
      [`${p}1-1`]: c1.l1, [`${p}1-2`]: c2.l1, [`${p}2-1`]: c1.l2, [`${p}2-2`]: c2.l2, [`${p}3-1-x10000`]: Math.round(r1 * 10000), [`${p}3-2-x10000`]: Math.round(r2 * 10000),
      [`${p}4-1`]: l4c1, [`${p}4-2`]: l4c2, [`${p}5-1`]: l5c1, [`${p}5-2`]: l5c2, [`${p}6`]: credit,
    });
    if (credit <= 0) return;
    room -= credit;
    out.total += credit;
    out.credited.push({ fromState: r.state, sourceTaxPaid: c2.l1, homeAttributableTax: l5c1, creditAllowed: credit });
  });
  if (out.credited.length) out.notes.push('Line 20 worksheet: the income taxed by both states is the income received while a New Mexico resident that the other state also taxed, at most the income it taxed; the other state\'s tax and taxable income are from its return as this app figures it. Attach the worksheet and the other state\'s return.');
  if (scaled) out.notes.push('Line 20 worksheet, column 2 line 2: the other state figures its tax on the income of the whole year and then applies its percentage; this return takes that state\'s share of your federal AGI of its taxable income. Use the taxable income after allocation and apportionment from its return if it differs.');
  return out;
}

const TYPED_LINES: [string, string][] = [
  ['ADJ2', 'PIT-ADJ line 2: federal net operating loss carryover (Schedule 1 line 8a)'],
  ['ADJ3', 'PIT-ADJ line 3: New Mexico 529 contributions refunded or rolled out (deducted earlier)'],
  ['ADJ4', 'PIT-ADJ line 4: land donation deducted federally that earned the land conservation credit'],
  ['ADJ5', 'PIT-ADJ line 5: tax withheld by a pass-through entity on distributed net income (RPD-41359)'],
  ['ADJ8', 'PIT-ADJ line 8: New Mexico net operating loss, as one amount (not with the losses by year)'],
  ['ADJ11', 'PIT-ADJ line 11: income of a member of a New Mexico tribe or pueblo earned on that land'],
  ['ADJ12', 'PIT-ADJ line 12: income of a person 100 or older'],
  ['ADJ14', 'PIT-ADJ line 14: New Mexico medical care savings account'],
  ['ADJ20', 'PIT-ADJ line 20: National Guard member life insurance reimbursement'],
  ['ADJ23', 'PIT-ADJ line 23: liquor license lessor deduction'],
  ['ADJ26', 'PIT-ADJ line 26: licensed cannabis business expenses disallowed by IRC 280E'],
  ['21', 'PIT-1 line 21: business-related credits applied (PIT-CR line A)'],
  ['26', 'PIT-1 line 26: refundable business-related credits (PIT-CR line B)'],
  ['28', 'PIT-1 line 28: New Mexico tax withheld from oil and gas proceeds'],
  ['29', 'PIT-1 line 29: New Mexico tax withheld or paid by a pass-through entity'],
];

/**
 * RPD-41369 (2025, Rev. 01/01/2026) and its instructions; NMSA 1978 7-2-2 N, O and P. Worksheet 1: the federal net
 * operating loss (IRC 172(c)) plus the U.S. interest New Mexico didn't tax that year. The loss isn't divided by where it
 * arose: PIT-B line 7 says "Do not enter a net operating loss carryforward", so on a part-year or nonresident return it
 * lowers PIT-1 line 17 and the tax on it, not the New Mexico percentage.
 */
const FIRST_YEAR_OF_19_YEAR_LOSSES = 2013;
const RULES_OF_NEW_MEXICO_LOSSES: RulesOfStateNetOperatingLosses = {
  nameOfLoss: 'New Mexico net operating loss', nameOfLossForm: 'New Mexico RPD-41369',
  explanationOnPanel: 'A business loss larger than that year\'s income, carried to this year. New Mexico counts its own amount of it, not the federal one. Add one row for each loss year.',
  questionsOnLossYear: {
    lossBeforeStateChanges: { label: 'Federal net operating loss of that year', title: 'RPD-41369 Worksheet 1 line 1, as a positive number: the loss on federal Form 172 (Form 1045 Schedule A in older years). Without a federal loss there is no New Mexico loss.' },
    changesMakingLossLarger: { label: 'U.S. bond interest that year', title: 'RPD-41369 Worksheet 1 line 2: interest on U.S. government obligations, less related expenses, that your New Mexico return of that year subtracted (Schedule PIT-ADJ).' },
  },
  lineForTypedAmount: { keyOfPanel: 'nm-schedules', keyOfLine: 'ADJ8' },
  furtherQuestionsAsked: ['lossYearReturnFiling'],
  // Counted from the first year of use, which a late return puts off: that year and four more for a loss from before 2013
  // (7-2-2 N(7)), 19 years in all for a later one (the form; the statute's text gives one more, docs/owner_actions.md B92).
  lastYearLossCounts: (yearOfLoss, firstYearOfUse) => firstYearOfUse + (yearOfLoss < FIRST_YEAR_OF_19_YEAR_LOSSES ? 5 : 19) - 1,
  // "The first tax year that begins after the date you file a return establishing the loss."
  firstYearAfterLateFiling: yearReturnWasFiled => yearReturnWasFiled + 1,
  isLossLimitedByIncome: () => true,
  partOfIncomeDeductible: 1,
  sentenceOnFiling: 'File Form RPD-41369 with your PIT-1, with one line for each loss year.',
};

const PANELS: StatePanelDef[] = [
  ownNetOperatingLossPanel('NM', RULES_OF_NEW_MEXICO_LOSSES),
  {
    key: 'nm-facts', section: 'adjustments', title: 'New Mexico facts',
    officialTitle: 'Schedule PIT-ADJ lines 1, 7, 9, 10, 15, 16, 18, 19; PIT-1 lines 16 and 19',
    shortExplanation: 'Facts the federal return does not hold. Tax-exempt interest on your 1099s (box 8, box 12) is added for you and U.S. Treasury interest (1099-INT box 3) is subtracted for you.',
    ratingKey: 'adj-ira', size: 'lg',
    fields: [
      { key: 'nmBondInterest', label: 'PIT-ADJ line 7: interest and dividends from New Mexico bonds (and Puerto Rico, Guam and other territories)', kind: 'money' },
      { key: 'otherExemptInterest', label: 'PIT-ADJ line 1: other federally tax-exempt interest not on a 1099', kind: 'money' },
      { key: 'usObligationOther', label: 'PIT-ADJ line 9: other U.S. government interest in AGI (fund dividends from Treasury interest, K-1s)', kind: 'money' },
      { key: 'railroadRetirement', label: 'PIT-ADJ line 10: taxable railroad retirement benefits and railroad sick pay', kind: 'money' },
      { key: 'nm529Contributions', label: 'PIT-ADJ line 15: contributions to New Mexico-approved 529 plans', kind: 'money' },
      { key: 'nmBusinessSaleGain', label: 'PIT-ADJ line 16 (2025 on): net capital gain from selling a business, allocated to New Mexico', kind: 'money' },
      { key: 'medicalExpenses65', label: 'PIT-ADJ line 18 / PIT-RC line 23: unreimbursed medical care expenses (you or your spouse 65 or older)', kind: 'money' },
      { key: 'organDonationExpenses', label: 'PIT-ADJ line 19: human organ donation expenses', kind: 'money' },
      { key: 'medicalCareExpenses2024', label: '2024 PIT-1 line 16a: eligible unreimbursed medical care expenses', kind: 'money' },
      { key: 'lumpSum4972', label: 'PIT-1 line 19: lump-sum distribution taxed on federal Form 4972', kind: 'money' },
      { key: 'notPresentSixMonths', label: 'You were not physically present in New Mexico for at least six months (no PIT-RC rebates)', kind: 'check' },
      { key: 'inmate', label: 'You were an inmate of a public institution for more than six months', kind: 'check' },
    ],
  },
  {
    key: 'nm-person-facts', section: 'adjustments', title: 'New Mexico military and teacher deductions',
    officialTitle: 'Schedule PIT-ADJ lines 17, 24 and 27',
    shortExplanation: 'Armed forces active duty pay is exempt; up to $30,000 of armed forces retirement pay per retiree is exempt; public school teachers deduct school supplies they bought (up to $500 for 2024, $1,000 from 2025).',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add person',
    fields: [
      { key: 'owner', label: 'Who', kind: 'select', options: [['taxpayer', 'You'], ['spouse', 'Spouse']] },
      { key: 'activeDutyPay', label: 'Armed forces active duty pay included in federal AGI', kind: 'money' },
      { key: 'armedForcesRetirement', label: 'Armed forces retirement pay included in federal AGI (retiree or surviving spouse)', kind: 'money' },
      { key: 'schoolSupplies', label: 'Public school teacher: school supplies bought for your classroom', kind: 'money' },
    ],
  },
  {
    key: 'nm-schedules', section: 'adjustments', title: 'Other New Mexico additions, deductions and credits',
    officialTitle: 'Schedule PIT-ADJ; PIT-1 lines 21, 26, 28, 29',
    shortExplanation: 'Items figured on their own forms or that the federal return does not hold, one row per line with its amount.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add line',
    fields: [
      { key: 'line', label: 'Line', kind: 'select', options: TYPED_LINES },
      { key: 'amount', label: 'Amount', kind: 'money' },
    ],
  },
  {
    key: 'nm-rebates', section: 'credits', title: 'New Mexico rebates (PIT-RC)',
    officialTitle: 'Schedule PIT-RC lines 2, 4-11, 15-18, 24',
    shortExplanation: 'Low income rebates use your household\'s modified gross income: taxable and nontaxable income. Wages, Social Security, pensions, unemployment, business profit, capital gains, interest and dividends come from your federal return; enter the rest here.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'publicAssistance', label: 'Line 7: public assistance, TANF and SSI received', kind: 'money' },
      { key: 'workersComp', label: 'Line 6: workers\' compensation benefits', kind: 'money' },
      { key: 'exemptWages', label: 'Line 4: wages not in federal AGI (e.g. tribal or nontaxable pay)', kind: 'money' },
      { key: 'railroadBenefits', label: 'Line 5: railroad retirement benefits not on an SSA-1099 or 1099-R', kind: 'money' },
      { key: 'gifts', label: 'Line 10: gifts of cash or marketable items', kind: 'money' },
      { key: 'otherIncome', label: 'Line 11: other income (child support, VA benefits, scholarships, insurance settlements, inheritances)', kind: 'money' },
      { key: 'spouseIncome', label: 'Married filing separately: your spouse\'s modified gross income', kind: 'money' },
      { key: 'nonQualifyingMembers', label: 'Line 2a: household members who do not qualify (nonresident dependents)', kind: 'number' },
      { key: 'spouseExemptionsClaimed', label: 'Line 2h (married filing separately): exemptions your spouse claimed on their PIT-RC line 2g', kind: 'number' },
      { key: 'propertyTaxBilled', label: 'Line 15: property tax billed on your principal residence (65 or older)', kind: 'money' },
      { key: 'rentPaid', label: 'Line 16a: rent paid for your principal residence (65 or older)', kind: 'money' },
      { key: 'county', label: 'Section 4: county of your owned principal residence', kind: 'select', options: [['', 'Other county'], ['LA', 'Los Alamos'], ['SF', 'Santa Fe'], ['DA', 'Doña Ana'], ['BL', 'Bernalillo (2025 on)']] },
      { key: 'countyPropertyTax', label: 'Line 18a: property tax billed on that owned residence', kind: 'money' },
      { key: 'specialNeedsAdopted', label: 'Line 24: special needs adopted children (certified)', kind: 'number' },
    ],
  },
  {
    key: 'nm-day-care', section: 'credits', title: 'New Mexico child day care credit',
    officialTitle: 'Schedule PIT-RC Section 5, Child Day Care Credit Worksheet',
    shortExplanation: 'For working parents with modified gross income of $30,160 or less: one row per child and daily rate, from each caregiver\'s Form PIT-CG (children under 15, care in New Mexico).',
    ratingKey: 'credits-other-dependents', size: 'lg', repeatable: true, addLabel: '+ Add child or rate',
    fields: [
      { key: 'child', label: 'Child (same name for a second rate)', kind: 'text' },
      { key: 'days', label: 'Days of care (column C)', kind: 'number' },
      { key: 'dailyAmount', label: 'Amount paid per day (column D; at most $8 counts)', kind: 'money' },
    ],
  },
  {
    key: 'nm-wftc-expansion', section: 'credits', title: 'New Mexico working families tax credit: NM expansion',
    officialTitle: 'PIT-1 lines 25a and 25b',
    shortExplanation: 'If you did not qualify for the federal EIC only because of your identification number or age (18 to 24), enter the EIC you would have received, figured on the federal EIC Worksheet.',
    ratingKey: 'credits-other-dependents', size: 'sm',
    fields: [
      { key: 'eicAmount', label: 'EIC figured under the NM expansion', kind: 'money' },
    ],
  },
  {
    ...paymentsPanel('NM'),
    key: 'nm-payments',
    title: 'New Mexico estimated and other payments',
    officialTitle: 'PIT-1 lines 30-31, 40-41',
    fields: [
      ...(paymentsPanel('NM').fields || []),
      { key: 'donations', label: 'Line 40: refund voluntary contributions (PIT-D)', kind: 'money' },
      { key: 'applyToNextYear', label: 'Line 41: overpayment to apply to next year\'s estimated tax', kind: 'money' },
    ],
  },
];

/** The old table's standard deduction, kept only for the pre-M2 nonresident approximation. */
const LEGACY_NR_DEDUCTION: Record<NmKey, number> = { single: 14600, joint: 29200, mfs: 14600, hoh: 21900, qss: 29200 };

/**
 * Part-year and first-year resident return (WP-M1): Form PIT-1 with Schedule PIT-B, Allocation and Apportionment of
 * Income.
 *
 * Sources, read 2026-12-02: 2025 PIT-B and its instructions (realfile.tax.newmexico.gov/2025pit-b.pdf,
 * 2025pit-b-ins.pdf), 2025 PIT-1 instructions (2025pit-1-ins.pdf) and the 2024 PIT packet (PITbook2024.pdf: the same
 * PIT-B lines and rules). PIT-1 is completed through line 17 on all income; PIT-B column 1 holds the federal income and
 * column 2 the New Mexico part (for a part-year or first-year resident, income received while a resident plus New
 * Mexico-source income received while a nonresident: Tables B-1 to B-7). Line 10, column 2 is the federal adjustments
 * times line 9, column 2 over column 1 (a percentage rounded to four decimals); line 12 is line 11, column 2 over
 * column 1 as a percentage rounded to four decimals, not below zero or above 100; line 13 is the tax on PIT-1 line 17
 * plus line 19; line 14 = line 12 x line 13 goes to PIT-1 line 18, and line 22 then subtracts lines 20 and 21 from
 * line 18 alone. The rebates and credits of Schedule PIT-RC still need six months of physical presence (the resident
 * return's check box), and the working families tax credit is allowed in full to a resident "during any part" of the year.
 */
function computeNmPartYear(ctx: StateContext, rules: NmYearRules): StateComputation {
  // A nonresident (WP-M2) files the same PIT-1 with PIT-B, with the nonresident split; `nr` marks what differs.
  const nr = ctx.residency === 'nonresident';
  const R = computeNm(ctx, rules);
  const py = nr ? ctx.nonresident : ctx.partYear;
  if (!py) return R;
  const r = R.lines;
  const notes: string[] = [];
  const B: Record<string, number> = {}; // Schedule PIT-B: column 1 'n-1', column 2 'n-2'
  const col = (k: string) => py.lines[k] || { federal: 0, resident: 0, sourced: 0, state: 0, basis: 'days' as const };
  const sumOf = (keys: string[], part: 'federal' | 'resident' | 'state') => keys.reduce((s, k) => s + col(k)[part], 0);
  // Percentages rounded to four decimals, kept as a fraction (0.266270 for 26.6270%).
  const pct4 = (a: number, b: number) => (b > 0 ? Math.max(0, Math.min(1, Math.round(a / b * 1000000) / 1000000)) : (a > 0 ? 1 : 0));
  const typed = panelRows(ctx, 'nm-schedules');
  const typedSum = (line: string) => dollars(typed.filter(t => String(t.line) === line).reduce((s, t) => s + pos(t.amount), 0));

  // ---- Lines 1-8. Interest, dividends and pensions (lines 2 and 3) are New Mexico's only when received while a
  // resident (Tables B-2 and B-3: a nonresident enters zero); the other lines take New Mexico-source income as well.
  const muni = Math.max(0, (r['ADJ-1'] || 0) - (r['ADJ-7'] || 0));
  const intFed = sumOf(['2b', '3b'], 'federal');
  const muniShare = intFed ? Math.min(1, Math.max(0, sumOf(['2b', '3b'], 'resident') / intFed)) : py.dayShare;
  const rows: [string, string[], 'resident' | 'state'][] = [
    ['1', ['1z'], 'state'], ['2', ['2b', '3b'], 'resident'], ['3', ['4b', '5b', '6b'], 'resident'], ['4', ['s1-5'], 'state'],
    ['5', ['7', 's1-4'], 'state'], ['6', [], 'state'], ['7', ['s1-1', 's1-2a', 's1-7', 's1-8b', 's1-8p', 's1-8z'], 'state'], ['8', ['s1-3', 's1-6'], 'state'],
  ];
  rows.forEach(([l, keys, part]) => { B[`${l}-1`] = dollars(sumOf(keys, 'federal')); B[`${l}-2`] = dollars(sumOf(keys, part)); });
  B['2-1'] += muni;
  B['2-2'] += dollars(muni * muniShare);
  // Line 3 includes "lump-sum distributions"; a part-year resident allocates "only the amount ... received while a resident".
  if (!pos((panelRows(ctx, 'nm-facts')[0] || {}).lumpSum4972)) {
    B['3-1'] += dollars(lumpSumTotal(ctx, lumpSumTaxedAmount, 'whole'));
    B['3-2'] += dollars(lumpSumTotal(ctx, lumpSumTaxedAmount, 'receivedAsResident'));
  }
  B['9-1'] = rows.reduce((s, [l]) => s + B[`${l}-1`], 0);
  B['9-2'] = rows.reduce((s, [l]) => s + B[`${l}-2`], 0);
  // ---- Line 10: federal adjustments; column 2 by the Line 10, Column 2 Worksheet.
  B['10-1'] = dollars(col('adj').federal);
  B['W10-5-x1000000'] = Math.round(pct4(B['9-2'], B['9-1']) * 1000000);
  B['10-2'] = dollars(B['10-1'] * B['W10-5-x1000000'] / 1000000);
  B['11-1'] = B['9-1'] - B['10-1'];
  B['11-2'] = B['9-2'] - B['10-2'];
  // ---- Lines 12-14.
  const share = pct4(B['11-2'], B['11-1']);
  B['12-x1000000'] = Math.round(share * 1000000);
  B['13'] = r['18'] + r['19'];
  B['14'] = dollars(B['13'] * share);

  // ---- PIT-1 lines 18-23 and the balance.
  const lines: Record<string, number> = { ...r };
  lines['18-rate-table'] = r['18'];
  lines['18'] = B['14'];
  // Line 20: the worksheet's column 1 is PIT-1 line 18 (PIT-B line 14) on line 17 x PIT-B line 12.
  const osc = nmOtherStateCredit(ctx, rules, { tax: lines['18'], income: dollars(r['17'] * share) });
  lines['20'] = Math.min(dollars(osc.total), lines['18']);
  lines['21'] = Math.min(typedSum('21'), lines['18'] - lines['20']);
  lines['22'] = Math.max(0, lines['18'] - lines['20'] - lines['21']);
  lines['23'] = lines['22'];
  if (nr) {
    // PIT-RC rebates and credits need New Mexico residence; the working families tax credit residence during the year.
    lines['24'] = 0;
    lines['25'] = 0;
    lines['32'] = ['24', '25', '26', '27', '28', '29', '30', '31'].reduce((s, l) => s + (lines[l] || 0), 0);
  }
  lines['33'] = Math.max(0, lines['23'] - lines['32']);
  lines['38'] = lines['33'];
  lines['39'] = Math.max(0, lines['32'] - lines['23']);
  const pay = panelRows(ctx, 'nm-payments')[0] || {};
  let left = lines['39'];
  const take = (v: unknown) => { const x = Math.min(left, dollars(pos(v))); left -= x; return x; };
  lines['40'] = take(pay.donations);
  lines['41'] = take(pay.applyToNextYear);
  lines['42'] = lines['39'] - lines['40'] - lines['41'];
  Object.entries(B).forEach(([k, v]) => { lines[`B-${k}`] = v; });
  Object.keys(lines).filter(k => k.startsWith('W20-')).forEach(k => { delete lines[k]; });
  Object.assign(lines, osc.lines);

  if (nr) {
    notes.push(`Nonresident: PIT-1 with Schedule PIT-B. The tax on all income ($${B['13']}) is multiplied by New Mexico income over total income (PIT-B line 12: ${(share * 100).toFixed(4)}%), giving line 18 ($${B['14']}).`);
    notes.push('New Mexico taxes a nonresident\'s New Mexico-source income: wages for services performed in New Mexico, New Mexico rental property and business, and items you assign to New Mexico; nonbusiness interest, dividends and pensions of a nonresident are not New Mexico income (Tables B-2 and B-3). Nonresidents get no credit for tax paid to another state, no PIT-RC rebates or credits and no working families tax credit.');
  } else {
    notes.push(`Part-year resident (${py.label}): PIT-1 with Schedule PIT-B. The tax on all income ($${B['13']}) is multiplied by New Mexico income over total income (PIT-B line 12: ${(share * 100).toFixed(4)}%), giving line 18 ($${B['14']}).`);
    notes.push('New Mexico taxes the income you received while a resident and New Mexico-source income received while a nonresident. Income without its own state was split by days of residence, which is only an approximation: assign each income item to the period it was received in for PIT-B column 2. Interest, dividends and pensions count only for the time you were a resident.');
  }
  osc.notes.forEach(n => notes.push(n));
  if (col('s1-5').federal) notes.push('Schedule 1 line 5 income is shown on PIT-B line 4 (rents and royalties); income from pass-through entities belongs on line 6 with the share the entity allocates to New Mexico.');
  if (col('s1-3').federal || col('s1-6').federal) notes.push('Business and farm income (PIT-B line 8) follows the residency split; the three-factor apportionment worksheet (PIT-B page 2) for a business in and outside New Mexico is not figured.');
  if (r['19'] > 0) notes.push('PIT-B line 13 includes the line 19 tax on the lump-sum distribution, so line 22 subtracts the credits from line 18 alone.');
  if (!nr) notes.push('The rebates and credits on Schedule PIT-RC need six months of physical presence in New Mexico during the year: if you were not present that long, mark that on the New Mexico facts panel. The working families tax credit (line 25) is allowed in full to a resident during any part of the year.');
  R.notes.filter(n => !n.startsWith('Of your $') && !(nr && /PIT-RC|rebate/.test(n))).forEach(n => notes.push(n));
  if (lines['40'] + lines['41'] > 0) notes.push(`Of your $${lines['39']} overpayment, $${lines['40'] + lines['41']} is donated (PIT-D) or applied to next year's estimated tax (lines 40-41); $${lines['42']} is refunded.`);

  const rcIds = ['lictr', 'property_tax_65', 'county_property_tax', 'day_care', 'medical_65', 'adopted_child', 'child_income_tax_credit', 'wftc'];
  const credits: StateCredit[] = R.credits
    .filter(c => c.id !== 'other_states' && !(nr && rcIds.includes(c.id)))
    .map(c => (c.id === 'business_credits' ? { ...c, amount: lines['21'] } : c))
    .filter(c => c.amount > 0);
  if (lines['20'] > 0) credits.unshift({ id: 'other_states', line: '20', label: 'Credit for taxes paid to another state (line 20 worksheet)', amount: lines['20'], refundable: false });
  const step = (line: string, label: string): StateLine => ({ line, label, amount: lines[line] || 0 });
  const steps: StateLine[] = [
    step('9', 'Federal adjusted gross income'), ...(R.stepsOfOwnLosses || []), step('17', 'New Mexico taxable income (all income)'),
    { line: 'B-11', label: 'PIT-B line 11: total income, New Mexico column', amount: B['11-2'] },
    { line: 'B-11', label: 'PIT-B line 11: total income, federal column', amount: B['11-1'] },
    { line: 'B-12', label: 'PIT-B line 12: New Mexico percentage (%)', amount: Math.round(share * 1000000) / 10000 },
    { line: 'B-13', label: 'PIT-B line 13: tax on all income', amount: B['13'] },
    step('18', 'New Mexico tax (PIT-B line 14)'), step('22', 'Net New Mexico income tax'),
    step('24', 'Rebates and credits (PIT-RC line 26)'), step('25', 'Working families tax credit'), step('27', 'New Mexico income tax withheld'),
    step('32', 'Total payments and credits'), step('33', 'Tax due'), step('39', 'Overpayment'), step('42', 'Refund'),
  ];

  return {
    ...R,
    startingPoint: { label: 'PIT-1 line 9: federal adjusted gross income', amount: r['9'] },
    taxBeforeCredits: lines['18'],
    credits,
    lines,
    steps,
    notes,
    creditedStates: osc.credited.length ? osc.credited : undefined,
    creditBase: { income: B['11-2'], tax: Math.max(0, lines['18'] - lines['21']) },
  };
}

export const NM: StateModule<NmYearRules> = {
  code: 'NM',
  name: 'New Mexico',
  forms: { resident: 'Form PIT-1', nonresident: 'Form PIT-1 (Schedule PIT-B)' },
  years: NM_RULES,
  computeResident: computeNm,
  partYear: { method: 'income_ratio', form: 'Form PIT-1 with Schedule PIT-B (part-year resident)', compute: computeNmPartYear },
  nonresident: { method: 'income_ratio', form: 'Form PIT-1 with Schedule PIT-B (nonresident)', compute: computeNmPartYear },
  otherStateCredit: { form: 'PIT-1 line 20 worksheet', compute: nmOtherStateCredit },
  // Pre-M2: New Mexico-source income less the old table's standard deduction, taxed from the year's rate table.
  legacyNonresidentTax: (sourced, status, rules) => {
    const st = nmFilingStatus(status);
    const deduction = LEGACY_NR_DEDUCTION[st.key];
    const taxable = Math.max(0, sourced - deduction);
    return { taxable, tax: nmTax(taxable, st.column, rules), deduction };
  },
  treatmentOfFederalLossAmounts: {
    // PIT-ADJ line 2 adds the federal deduction back, line 8 is the New Mexico loss. PIT-B line 7: "Do not enter a net
    // operating loss carryforward".
    netOperatingLoss: {
      kind: 'left_out',
      addBackLine: { formLineName: 'PIT-ADJ line 2', amountTypedByFiler: contextOfReturn => amountTypedOnFormLine(contextOfReturn, 'nm-schedules', 'ADJ2') },
      sentenceOnReturn: () => 'New Mexico adds it back (PIT-ADJ line 2) and allows its own loss (line 8, RPD-41369).',
      ownLossOfState: {
        isEnteredByFiler: contextOfReturn => areOwnLossesEntered(contextOfReturn, RULES_OF_NEW_MEXICO_LOSSES),
        sentenceAskingForLoss: 'To count it, add "New Mexico net operating losses of earlier years" under the New Mexico adjustments, with one row for each loss year.',
        rulesOfLosses: RULES_OF_NEW_MEXICO_LOSSES,
      },
    },
  },
  reciprocalWith: [], // New Mexico has no reciprocal agreements
  panels: PANELS,
};
