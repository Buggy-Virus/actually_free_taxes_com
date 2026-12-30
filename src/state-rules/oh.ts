/**
 * Ohio (WP-S1): resident Ohio IT 1040 for tax years 2024, 2025 and 2026, line by line, with the Schedule of
 * Adjustments, the Schedule of Business Income and the Schedule of Credits.
 *
 * Sources, read 2026-11-30 on tax.ohio.gov (files at dam.assets.ohio.gov/image/upload/tax.ohio.gov/forms/
 * ohio_individual/individual/<year>/):
 * - 2024 and 2025 "Instructions for Filing Original and Amended Individual Income Tax (IT 1040) / School District
 *   Income Tax (SD 100)" (it1040-booklet.pdf): line instructions, the exemption table (p. 17), the tax brackets (p. 18),
 *   the Schedule of Adjustments (pp. 19-26), the Schedule of Business Income (pp. 26-27), the Schedule of Credits
 *   (pp. 28-35), the MAGI, medical, lump sum, child care, displaced worker and use tax worksheets (pp. 40-46).
 * - The 2024 and 2025 IT 1040 form bundles (1040-bundle-original-fi.pdf): the line numbers, which differ between the
 *   years (2025 added Schedule of Adjustments line 25 and Schedule of Credits line 24, and dropped IT 1040 line 17).
 * - Ohio Revised Code 5747.02(A)(3) and 5747.025 on codes.ohio.gov (as amended by H.B. 96, effective September 30,
 *   2025): the 2026 rate ("For taxable years beginning in 2026 and thereafter, $332.00 plus 2.75% of the amount in
 *   excess of $26,050") and the $500,000 MAGI cutoff of the exemption from 2026.
 * The 2026 IT 1040 and booklet are not published; 2026 uses the statute for the tax and carries the rest from 2025
 * (see OH_RULES[2026].provisional).
 *
 * Part-year residents (WP-M1): the IT 1040 on all income with the nonresident credit of Schedule IT NRC (`ohItNrc`).
 *
 * WP-M2, read 2026-12-03 in the 2024 and 2025 IT 1040 booklets ("IT NRC - Ohio Nonresident Credit Calculation",
 * pp. 35-40 of 2025; "IT RC - Ohio Resident Credit Calculation", p. 40; Schedule of Credits lines 38 and 39, 2024: 37
 * and 38; "Who Must File", p. 13) and the 2024 and 2025 IT NRC and IT RC forms (itnrc.pdf, itrc.pdf):
 * - Full-year nonresidents file the same IT 1040 on all income and take the nonresident credit of IT NRC, completing
 *   Part A and Part C only ("Only Ohio part-year residents must complete Part B"); `ohItNrc` with `nonres` set.
 * - The resident credit (IT RC, `ohItRc`): Column A by state is the part of Ohio AGI included on that state's return,
 *   Column B its tax; line 4 = line 1 / Ohio AGI carried to four digits without rounding (at most 1); line 7 = the
 *   lesser of line 2 and line 4 x (Schedule of Credits line 37 - line 38). Full-year nonresidents do not take it.
 * - Reciprocity: wages earned in Indiana, Kentucky, Michigan, Pennsylvania or West Virginia by an Ohio resident are not
 *   entered on IT RC, and a full-year nonresident of those states whose only Ohio income is wages does not file.
 *
 * Local taxes are their own returns (WP-L2): the school district income tax is the SD 100 (src/local-rules/oh-school-
 * district.ts), which reads lines 3 and 4 and MAGI from this return; the municipal income tax copies W-2 box 19 as before
 * (src/local-rules/oh-municipal.ts). Left to other packages: the IT/SD 2210 interest penalty and the return itself (WP-O3).
 */
import type { FilingStatus, PersonRole, TaxYear } from '../types.js';
import type { OtherStateCreditHome, OtherStateCreditResult, StateComputation, StateContext, StateCredit, StateLine, StateModule, StatePanelDef, StatePayment, StateYearRulesBase } from './types.js';
import { bracketTax, creditableReturns, dollars, num, panelItems, panelRows, panelSum, paymentsFromPanel, paymentsPanel, pos, r2, otherStateBase, sourcedWhileResident, stateWithholding, federalAdjustedGrossIncomeOnForm } from './common.js';
import { federalNetOperatingLossDeduction, netOperatingLossOfThisYear } from './net-operating-loss.js';
import type { PartYearInfo } from './residency.js';

const DOCS = 'https://dam.assets.ohio.gov/image/upload/tax.ohio.gov/forms/ohio_individual/individual';
const ORC_02 = 'https://codes.ohio.gov/ohio-revised-code/section-5747.02';
const ORC_025 = 'https://codes.ohio.gov/ohio-revised-code/section-5747.025';

export interface OhYearRules extends StateYearRulesBase {
  /** IT 1040 line 8a: the nonbusiness income tax brackets as printed (base amount plus rate over the threshold). */
  brackets: { over: number; base: number; rate: number }[];
  /** IT 1040 line 4: exemption per person by MAGI (MAGI at or below `upTo`), and the MAGI at which it is zero. */
  exemption: { tiers: { upTo: number; amount: number }[]; zeroAtOrAbove: number | null };
  /** Schedule of Business Income line 12 and line 16. */
  businessDeduction: { other: number; separate: number }; businessRate: number;
  /** Schedule of Adjustments: 529 and STABLE per beneficiary, educator expenses per educator, MSA per taxpayer. */
  limit529: number; limitStable: number; educatorMax: number; msaMax: number;
  /** Schedule of Adjustments line 25 (2025): pregnancy resource center contributions, per contributor; null before. */
  pregnancyCenterMax: number | null;
  /** Schedule of Credits: retirement income Table 2, senior $50, $20 exemption credit under $30,000, joint filing table. */
  retirementCreditTable: { upTo: number; credit: number }[];
  creditIncomeLimit: number; seniorCredit: number; exemptionCredit: { perExemption: number; below: number };
  jointFiling: { tiers: { upTo: number; pct: number }[]; max: number; magiBelow: number | null };
  eicRate: number;
  /** Home school credit: $250 per return (2024) or per qualifying student (2025). */
  homeSchool: { max: number; perStudent: boolean };
  scholarshipMax: number; nonpublicTuition: { below50k: number; above: number };
  /** Campaign contribution credit ($50 / $100 joint), or null in a year without it. */
  campaignCredit: { single: number; joint: number } | null;
  displacedWorker: { rate: number; max: number };
  childCare: { full: number; partial: number; partialRate: number };
  /** Use Tax Worksheet county rates (percent), as of October 1 of the year. */
  useTaxRates: Record<string, number>;
  /** Line numbering: 2024 forms lack Schedule of Adjustments line 25, Schedule of Credits line 24 and keep IT 1040 line 17. */
  numbering: 2024 | 2025;
  provisional: string[];
}

/** Use Tax Worksheet county rates in percent, as printed (2024 booklet: rates on October 1, 2024; 2025: October 1, 2025). */
const USE_TAX_2024: Record<string, number> = { 'Adams': 7.25, 'Allen': 6.85, 'Ashland': 7.00, 'Ashtabula': 6.75, 'Athens': 7.25, 'Auglaize': 7.25, 'Belmont': 7.25, 'Brown': 7.25, 'Butler': 6.50, 'Carroll': 6.75, 'Champaign': 7.25, 'Clark': 7.25, 'Clermont': 6.75, 'Clinton': 7.25, 'Columbiana': 7.25, 'Coshocton': 7.75, 'Crawford': 7.25, 'Cuyahoga': 8.00, 'Darke': 7.25, 'Defiance': 6.75, 'Delaware': 7.00, 'Delaware (COTA)': 7.50, 'Erie': 6.75, 'Fairfield': 6.75, 'Fairfield (COTA)': 7.25, 'Fayette': 7.25, 'Franklin': 7.50, 'Fulton': 7.25, 'Gallia': 7.25, 'Geauga': 6.75, 'Greene': 6.75, 'Guernsey': 7.25, 'Hamilton': 7.80, 'Hancock': 6.75, 'Hardin': 7.25, 'Harrison': 7.25, 'Henry': 7.25, 'Highland': 7.25, 'Hocking': 7.25, 'Holmes': 7.00, 'Huron': 7.25, 'Jackson': 7.25, 'Jefferson': 7.25, 'Knox': 7.25, 'Lake': 7.00, 'Lawrence': 7.25, 'Licking': 7.25, 'Licking (COTA)': 7.75, 'Logan': 7.25, 'Lorain': 6.50, 'Lucas': 7.75, 'Madison': 7.00, 'Mahoning': 7.50, 'Marion': 7.25, 'Medina': 6.75, 'Meigs': 7.25, 'Mercer': 7.25, 'Miami': 7.00, 'Monroe': 7.25, 'Montgomery': 7.50, 'Morgan': 7.25, 'Morrow': 7.25, 'Muskingum': 7.25, 'Noble': 7.25, 'Ottawa': 7.00, 'Paulding': 7.25, 'Perry': 7.25, 'Pickaway': 7.25, 'Pike': 7.25, 'Portage': 7.00, 'Preble': 7.25, 'Putnam': 7.00, 'Richland': 7.00, 'Ross': 7.25, 'Sandusky': 7.25, 'Scioto': 7.25, 'Seneca': 7.25, 'Shelby': 7.25, 'Stark': 6.50, 'Summit': 6.75, 'Trumbull': 6.75, 'Tuscarawas': 6.75, 'Union': 7.00, 'Union (COTA)': 7.50, 'Van Wert': 7.25, 'Vinton': 7.25, 'Warren': 6.75, 'Washington': 7.25, 'Wayne': 6.50, 'Williams': 7.25, 'Wood': 6.75, 'Wood (TARTA)': 7.25, 'Wyandot': 7.25 };
const USE_TAX_2025: Record<string, number> = { 'Adams': 7.25, 'Allen': 6.85, 'Ashland': 7.00, 'Ashtabula': 6.75, 'Athens': 7.25, 'Auglaize': 7.25, 'Belmont': 7.25, 'Brown': 7.00, 'Butler': 6.50, 'Carroll': 6.75, 'Champaign': 7.25, 'Clark': 7.25, 'Clermont': 6.75, 'Clinton': 7.25, 'Columbiana': 7.25, 'Coshocton': 7.75, 'Crawford': 7.25, 'Cuyahoga': 8.00, 'Darke': 7.25, 'Defiance': 6.75, 'Delaware': 7.00, 'Delaware (COTA)': 8.00, 'Erie': 6.75, 'Fairfield': 6.75, 'Fairfield (COTA)': 7.75, 'Fayette': 7.25, 'Franklin': 8.00, 'Fulton': 7.25, 'Gallia': 7.25, 'Geauga': 6.75, 'Greene': 6.75, 'Guernsey': 7.25, 'Hamilton': 7.80, 'Hancock': 6.75, 'Hardin': 7.25, 'Harrison': 7.25, 'Henry': 7.25, 'Highland': 7.25, 'Hocking': 7.25, 'Holmes': 7.00, 'Huron': 7.25, 'Jackson': 7.25, 'Jefferson': 7.25, 'Knox': 7.25, 'Lake': 7.25, 'Lawrence': 7.25, 'Licking': 7.25, 'Licking (COTA)': 8.25, 'Logan': 7.25, 'Lorain': 6.50, 'Lucas': 7.75, 'Madison': 7.00, 'Mahoning': 7.50, 'Marion': 7.25, 'Medina': 6.75, 'Meigs': 7.25, 'Mercer': 7.25, 'Miami': 7.00, 'Monroe': 7.25, 'Montgomery': 7.50, 'Morgan': 7.25, 'Morrow': 7.25, 'Muskingum': 7.25, 'Noble': 7.25, 'Ottawa': 7.00, 'Paulding': 7.25, 'Perry': 7.25, 'Pickaway': 7.25, 'Pike': 7.25, 'Portage': 7.00, 'Preble': 7.25, 'Putnam': 7.00, 'Richland': 7.00, 'Ross': 7.25, 'Sandusky': 7.25, 'Scioto': 7.25, 'Seneca': 7.25, 'Shelby': 7.25, 'Stark': 6.50, 'Summit': 6.75, 'Trumbull': 6.75, 'Tuscarawas': 6.75, 'Union': 7.00, 'Union (COTA)': 8.00, 'Van Wert': 7.25, 'Vinton': 7.25, 'Warren': 6.75, 'Washington': 7.25, 'Wayne': 6.50, 'Williams': 7.25, 'Wood': 6.75, 'Wood (TARTA)': 7.25, 'Wyandot': 7.25 };

/** Lump sum worksheets, Table 1: the multiple by age at the end of the year (2024 and 2025 booklets, p. 44). */
const LUMP_SUM_MULTIPLE: Record<number, number> = {
  46: 36.8, 47: 35.9, 48: 34.9, 49: 34.0, 50: 33.1, 51: 32.2, 52: 31.3, 53: 30.4, 54: 29.5, 55: 28.6,
  56: 27.7, 57: 26.8, 58: 25.9, 59: 25.0, 60: 24.2, 61: 23.3, 62: 22.5, 63: 21.6, 64: 20.8, 65: 20.0,
  66: 19.2, 67: 18.4, 68: 17.6, 69: 16.8, 70: 16.0, 71: 15.3, 72: 14.6, 73: 13.9, 74: 13.2, 75: 12.5,
  76: 11.9, 77: 11.2, 78: 10.6, 79: 10.0, 80: 9.5, 81: 8.9, 82: 8.4, 83: 7.9, 84: 7.4, 85: 6.9,
  86: 6.5, 87: 6.1, 88: 5.7, 89: 5.3, 90: 5.0, 91: 4.7, 92: 4.4, 93: 4.1, 94: 3.9, 95: 3.7,
  96: 3.4, 97: 3.2, 98: 3.0, 99: 2.8, 100: 2.7, 101: 2.5, 102: 2.3, 103: 2.1, 104: 1.9, 105: 1.8,
};
/** Table 2: retirement income credit by retirement income included in Ohio AGI (same in both years). */
const RETIREMENT_TABLE = [{ upTo: 500, credit: 0 }, { upTo: 1500, credit: 25 }, { upTo: 3000, credit: 50 }, { upTo: 5000, credit: 80 }, { upTo: 8000, credit: 130 }, { upTo: Infinity, credit: 200 }];
const JOINT_TIERS = [{ upTo: 25000, pct: 0.20 }, { upTo: 50000, pct: 0.15 }, { upTo: 75000, pct: 0.10 }, { upTo: Infinity, pct: 0.05 }];
const EXEMPTION_TIERS = [{ upTo: 40000, amount: 2400 }, { upTo: 80000, amount: 2150 }, { upTo: Infinity, amount: 1900 }];
const COMMON = {
  businessDeduction: { other: 250000, separate: 125000 }, businessRate: 0.03,
  limit529: 4000, limitStable: 4000,
  retirementCreditTable: RETIREMENT_TABLE, creditIncomeLimit: 100000, seniorCredit: 50,
  exemptionCredit: { perExemption: 20, below: 30000 }, eicRate: 0.30, scholarshipMax: 750,
  nonpublicTuition: { below50k: 1000, above: 1500 }, displacedWorker: { rate: 0.5, max: 500 },
  childCare: { full: 20000, partial: 40000, partialRate: 0.25 },
};

export const OH_RULES: Partial<Record<TaxYear, OhYearRules>> = {
  2024: {
    sources: [`${DOCS}/2024/it1040-booklet.pdf`, `${DOCS}/2024/1040-bundle-original-fi.pdf`],
    ...COMMON,
    // Booklet p. 18: "$360.69 plus 2.75% of the amount in excess of $26,050", "$2,394.32 plus 3.50% ... $100,000".
    brackets: [{ over: 0, base: 0, rate: 0 }, { over: 26050, base: 360.69, rate: 0.0275 }, { over: 100000, base: 2394.32, rate: 0.035 }],
    // Booklet p. 17: $2,400 / $2,150 / "More than $80,000" $1,900 (no upper cutoff in 2024).
    exemption: { tiers: EXEMPTION_TIERS, zeroAtOrAbove: null },
    educatorMax: 250, // line 38: "limited to $250 per qualifying Ohio educator"
    msaMax: 5846, // line 44: "For 2024, the maximum deduction for contributions is $5,846 per taxpayer"
    pregnancyCenterMax: null,
    jointFiling: { tiers: JOINT_TIERS, max: 650, magiBelow: null },
    homeSchool: { max: 250, perStudent: false }, // "Only one credit can be claimed per return"
    campaignCredit: { single: 50, joint: 100 },
    useTaxRates: USE_TAX_2024,
    numbering: 2024,
    provisional: [],
  },
  2025: {
    sources: [`${DOCS}/2025/it1040-booklet.pdf`, `${DOCS}/2025/1040-bundle-original-fi.pdf`],
    ...COMMON,
    // Booklet p. 18: "$342.00 plus 2.750% ... $26,050", "$2,394.32 plus 3.125% ... $100,000".
    brackets: [{ over: 0, base: 0, rate: 0 }, { over: 26050, base: 342, rate: 0.0275 }, { over: 100000, base: 2394.32, rate: 0.03125 }],
    // Booklet p. 17: $2,400 / $2,150 / $1,900 ($80,001 - $749,999); "$750,000 or greater" $0.
    exemption: { tiers: EXEMPTION_TIERS, zeroAtOrAbove: 750000 },
    educatorMax: 300,
    msaMax: 6003,
    pregnancyCenterMax: 750,
    jointFiling: { tiers: JOINT_TIERS, max: 650, magiBelow: 750000 },
    homeSchool: { max: 250, perStudent: true },
    campaignCredit: { single: 50, joint: 100 }, // "This credit will no longer be available after tax year 2025."
    useTaxRates: USE_TAX_2025,
    numbering: 2025,
    provisional: [],
  },
  // 2026: no IT 1040 or booklet yet (404 on 2026-11-30). The tax is the statute's (ORC 5747.02(A)(3)(c)), and
  // tax.ohio.gov "What's New for tax year 2026" prints the same brackets ("More than $26,050: $332.00 plus 2.750%"); the exemption
  // cutoff is ORC 5747.025(A) ("five hundred thousand dollars for taxable years beginning in 2026"). The exemption
  // amounts are the 2025 ones: the commissioner's indexing for 2026 is not published. The campaign contribution credit
  // is gone (2025 booklet: "no longer be available after tax year 2025"). Every other figure is the 2025 one.
  2026: {
    sources: [ORC_02, ORC_025, 'https://tax.ohio.gov/wps/portal/gov/tax/individual/who-must-file/whats-new', `${DOCS}/2025/it1040-booklet.pdf`],
    ...COMMON,
    brackets: [{ over: 0, base: 0, rate: 0 }, { over: 26050, base: 332, rate: 0.0275 }],
    exemption: { tiers: EXEMPTION_TIERS, zeroAtOrAbove: 500000 },
    educatorMax: 300,
    msaMax: 6003,
    pregnancyCenterMax: 750,
    jointFiling: { tiers: JOINT_TIERS, max: 650, magiBelow: 750000 },
    homeSchool: { max: 250, perStudent: true },
    campaignCredit: null,
    useTaxRates: USE_TAX_2025,
    numbering: 2025,
    provisional: [
      'The 2026 Ohio IT 1040 is not published yet: the tax uses the 2026 brackets ($332 plus 2.75% over $26,050); the exemption amounts ($2,400 / $2,150 / $1,900), the credit tables and limits, the MSA limit and the county use tax rates are the 2025 ones, and the line numbers are the 2025 ones although the 2026 schedules add lines.',
    ],
  },
};

/** Ohio filing status (IT 1040 header): single, head of household and qualifying surviving spouse check one box. */
export function ohFilingStatus(status: FilingStatus): { code: 'single' | 'married_joint' | 'married_separate'; label: string } {
  if (status === 'married_joint') return { code: 'married_joint', label: 'Married filing jointly' };
  if (status === 'married_separate') return { code: 'married_separate', label: 'Married filing separately' };
  return { code: 'single', label: 'Single, head of household or qualifying surviving spouse' };
}

/** IT 1040 line 8a: tax on taxable nonbusiness income from the year's printed brackets. */
export function ohNonbusinessTax(income: number, brackets: OhYearRules['brackets']): number {
  if (income <= 0) return 0;
  let row = brackets[0];
  for (const b of brackets) if (income > b.over) row = b;
  return dollars(row.base + row.rate * (income - row.over));
}

/** IT 1040 line 4: the exemption amount per person for a MAGI. */
export function ohExemptionAmount(magi: number, e: OhYearRules['exemption']): number {
  if (e.zeroAtOrAbove !== null && magi >= e.zeroAtOrAbove) return 0;
  return (e.tiers.find(t => magi <= t.upTo) || e.tiers[e.tiers.length - 1]).amount;
}

/** Schedule of Credits line 2, Table 2. */
export function ohRetirementCredit(retirementIncome: number, table: OhYearRules['retirementCreditTable']): number {
  const x = Math.max(0, dollars(retirementIncome));
  return (table.find(t => x <= t.upTo) || table[table.length - 1]).credit;
}

/** Schedule of Credits line 12: the joint filing credit percentage for MAGI less exemptions. */
export function ohJointFilingPct(magiLessExemptions: number, tiers: OhYearRules['jointFiling']['tiers']): number {
  return (tiers.find(t => magiLessExemptions <= t.upTo) || tiers[tiers.length - 1]).pct;
}

/** The printed line number of a 2025-numbered line for the year's forms. */
function lineNo(numbering: 2024 | 2025, form: 'IT' | 'SA' | 'C', line2025: string): string | null {
  if (numbering === 2025) return line2025;
  const n = parseInt(line2025, 10);
  const suffix = line2025.replace(/^\d+/, '');
  if (form === 'SA') return n === 25 ? null : n > 25 ? `${n - 1}${suffix}` : line2025;
  if (form === 'C') return n === 24 ? null : n > 24 ? `${n - 1}${suffix}` : line2025;
  // IT 1040: 2024 has line 17 (amended: amount previously paid), so lines 17-26 of 2025 are 18-27 of 2024.
  return n >= 17 ? `${n + 1}${suffix}` : line2025;
}

const ageAtYearEnd = (dob: string | undefined, year: number): number | null => {
  const m = /^(\d{4})-\d{2}-\d{2}$/.exec((dob || '').trim());
  return m ? year - Number(m[1]) : null;
};

/** Notes for amounts entered in panels Ohio no longer reads (the generic panels used before this module). */
function unusedPanelNotes(ctx: StateContext, keys: string[]): string[] {
  const out: string[] = [];
  ctx.panels.forEach(p => {
    if (!keys.includes(p.itemKey) && p.itemKey !== 'oh-bid' && (num(p.amount) || (p.rows || []).length)) {
      out.push(`An amount entered under "${p.itemKey}" before Ohio had its own inputs is not used: enter it again under the Ohio input it belongs to.`);
    }
  });
  const legacy = ctx.input.stateSpecific?.[ctx.code];
  if (legacy && (num(legacy.otherIncome) || num(legacy.adjustments) || num(legacy.credits) || num(legacy.itemizedDeductions))) {
    out.push('Ohio amounts typed in the old one-line state fields are not used: enter them under the Ohio inputs.');
  }
  return out;
}

const ADDITION_LINES: [string, string][] = [
  ['2', 'Line 2: Ohio pass-through entity tax excluded from federal AGI (IT K-1 lines 3a / 4a)'],
  ['3', 'Line 3: other-state pass-through entity tax (IRS Notice 2020-75; IT K-1 lines 3b / 4b)'],
  ['4', 'Line 4: 529 funds used for non-qualified expenses (deducted earlier)'],
  ['5', 'Line 5: losses from sale of Ohio public obligations'],
  ['6', 'Line 6: nonmedical withdrawals from a medical savings account'],
  ['7', 'Line 7: reimbursement of expenses deducted on an earlier Ohio return'],
  ['8', 'Line 8: ineligible withdrawals from an Ohio Homebuyer Plus account'],
  ['9', 'Line 9: IRC 168(k) and 179 depreciation add-back'],
  ['10', 'Line 10: federally exempt U.S. interest and dividends taxable by Ohio'],
  ['11', 'Line 11: federal conformity additions'],
  ['VCA', '2026: venture capital operating company capital gains add-back (new line 9)'],
];
const DEDUCTION_LINES: [string, string][] = [
  ['14', 'Line 14: wages earned in Ohio while a resident of IN, KY, MI, PA or WV'],
  ['17', 'Line 17: railroad benefits not in line 16 (if not a 1099-R marked railroad)'],
  ['18', 'Line 18: interest and gains from Ohio public obligations (included in AGI)'],
  ['19', 'Line 19: contributions to a county individual development account program'],
  ['21', 'Line 21: nonresident income from Ohio disaster work'],
  ['22', 'Line 22: payments related to the East Palestine train derailment'],
  ['23', 'Line 23: Ohio adoption grant payments'],
  ['24', 'Line 24: Ohio Homebuyer Plus contributions and interest'],
  ['25', 'Line 25 (2025): contributions to a pregnancy resource center'],
  ['27', 'Line 27: prior-year 168(k) and 179 depreciation add-backs'],
  ['29', 'Line 29: repayment of income reported in a prior year (IRC 1341)'],
  ['30', 'Line 30: wage expense not deducted (federal work opportunity credit)'],
  ['31', 'Line 31: federal conformity deductions'],
  ['32', 'Line 32: military pay received while stationed outside Ohio'],
  ['35', 'Line 35: military injury relief fund grants and disability severance pay'],
  ['36', 'Line 36: Ohio National Guard reimbursements and death benefits'],
  ['38', 'Line 38: Pell / Ohio College Opportunity grants used for room and board'],
  ['40', 'Line 40: rural practice incentive program loan repayments'],
  ['41', 'Line 41: grant payments for adopted students'],
  ['42', 'Line 42: disability benefits not on a 1099-R marked as such'],
  ['43', 'Line 43: survivor benefits not on a 1099-R marked as such'],
  ['46', 'Line 46: qualified organ donor expenses (up to $10,000 per taxpayer)'],
  ['QCG', '2026: qualifying capital gains deduction (new line 14; part of MAGI)'],
  ['VCG', '2026: venture capital operating company capital gains (new line 15)'],
];
/** Certificate and carryforward credits of the Schedule of Credits (2025 numbering), typed from the certificate. */
const CERTIFICATE_CREDITS: [string, string][] = [
  ['17', 'Line 17: work-based learning experiences'], ['18', 'Line 18: Ohio adoption credit carryforward'],
  ['19', 'Line 19: nonrefundable job retention credit'], ['20', 'Line 20: new employees in an enterprise zone'],
  ['21', 'Line 21: beginning farmers financial management program'], ['22', 'Line 22: commercial vehicle operator training'],
  ['23', 'Line 23: Welcome Home Ohio'], ['24', 'Line 24 (2025): transformational mixed-use development'],
  ['25', 'Line 25: sale or rental of agricultural assets to beginning farmers'], ['26', 'Line 26: grape production'],
  ['27', 'Line 27: InvestOhio'], ['28', 'Line 28: lead abatement'], ['29', 'Line 29: opportunity zone investment'],
  ['30', 'Line 30: technology investment carryforward'], ['31', 'Line 31: enterprise zone day care and training'],
  ['32', 'Line 32: research and development'], ['33', 'Line 33: nonrefundable Ohio historic preservation'],
  ['34', 'Line 34: Ohio low-income housing'], ['35', 'Line 35: affordable single-family housing'],
];
const REFUNDABLE_CREDITS: [string, string][] = [
  ['41', 'Line 41: refundable Ohio historic preservation credit'], ['42', 'Line 42: refundable job creation / job retention credit'],
  ['43', 'Line 43: pass-through entity credit (Ohio IT K-1)'], ['44', 'Line 44: motion picture and Broadway theatrical production'],
  ['45', 'Line 45: film and theater capital improvements'], ['46', 'Line 46: venture capital credit'],
];

type Treatment = 'auto' | 'retirement' | 'not_retirement' | 'uniformed' | 'disability' | 'survivor' | 'railroad';

function computeOh(ctx: StateContext, rules: OhYearRules, py?: PartYearInfo): StateComputation {
  const input = ctx.input;
  const fed = ctx.federal;
  const fedStatus = input.filingStatus;
  const joint = fedStatus === 'married_joint';
  const status = ohFilingStatus(fedStatus);
  const num25 = rules.numbering;
  const notes: string[] = unusedPanelNotes(ctx, PANELS.map(p => p.key));
  const L: Record<string, number> = {}; // IT 1040, 2025 numbering
  const A: Record<string, number> = {}; // Schedule of Adjustments, 2025 numbering
  const B: Record<string, number> = {}; // Schedule of Business Income
  const C: Record<string, number> = {}; // Schedule of Credits, 2025 numbering
  const agi = federalAdjustedGrossIncomeOnForm(fed);
  const fedLines = fed.incomeLines || {};
  const sch1 = fed.schedule1Lines || {};
  const ownerOf = (x: { owner?: PersonRole }): PersonRole => (joint && x.owner === 'spouse' ? 'spouse' : 'taxpayer');
  const sources = input.otherIncome?.sources || [];

  // ---- Schedule of Business Income Part 1 (p. 26-27): Schedule C and F net (spouses' businesses netted), federal K-1
  // income (pass-through income is generally business income, p. 11), and the facts entered by line.
  const bizRows = panelRows(ctx, 'oh-business-income');
  const replaceAuto = bizRows.some(r => r.replaceAutomatic);
  ['1', '2', '3', '4', '5', '6', '7', '8', '9'].forEach(k => { B[k] = 0; });
  if (!replaceAuto) {
    B['2'] = dollars(num(sch1['3']));
    B['6'] = dollars(num(sch1['6']));
    B['4'] = dollars(sources.filter(s => s.type === 'Schedule K-1').reduce((s, x) => s + num(x.amount), 0));
  }
  bizRows.forEach(r => { const k = String(r.line || '9'); if (k in B) B[k] += dollars(num(r.amount)); });
  const legacyBid = panelItems(ctx, 'oh-bid').filter(p => !p.rows || !p.rows.length).reduce((s, p) => s + pos(p.amount), 0);
  B['10'] = ['1', '2', '3', '4', '5', '6', '7', '8', '9'].reduce((s, k) => s + B[k], 0);
  if (legacyBid > 0 && !bizRows.length) {
    B['10'] = dollars(legacyBid);
    notes.push('The business income typed under the old "OH Business Income Deduction" input is used as Schedule of Business Income line 10; enter it under "Ohio business income" to have it classified.');
  }
  L['1'] = dollars(agi);
  B['11'] = Math.max(0, Math.min(B['10'], L['1']));
  B['12'] = fedStatus === 'married_separate' ? rules.businessDeduction.separate : rules.businessDeduction.other;
  B['13'] = Math.min(B['11'], B['12']);

  // ---- Schedule of Adjustments: additions.
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', 'VCA'].forEach(k => { A[k] = 0; });
  // Line 1: interest and dividends from non-Ohio state and local obligations: federal line 2a less the Ohio part.
  const ohioExempt = panelSum(ctx, 'oh-exempt-interest', 'ohioPortion');
  A['1'] = dollars(Math.max(0, pos(fedLines['2a']) - ohioExempt));
  // 2026 adds Schedule of Adjustments lines (tax.ohio.gov "What's New for tax year 2026"); until the 2026 form is
  // published they are kept under their own keys (SA-VCA, SA-QCG, SA-VCG) and the other lines keep the 2025 numbers.
  const is2026 = ctx.year >= 2026;
  panelRows(ctx, 'oh-additions').forEach(r => { const k = String(r.line || '11'); if (k in A && (k !== 'VCA' || is2026)) A[k] += dollars(pos(r.amount)); });
  A['12'] = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', 'VCA'].reduce((s, k) => s + A[k], 0);

  // ---- Schedule of Adjustments: deductions.
  for (let i = 13; i <= 46; i++) A[String(i)] = 0;
  A['QCG'] = 0;
  A['VCG'] = 0;
  A['13'] = B['13'];
  // Line 15: Schedule 1 line 1 (every state's and locality's refund). Line 16: Form 1040 line 6b. Line 28: Schedule 1
  // line 8z recoveries of itemized deductions.
  A['15'] = dollars(pos(fed.recoveries?.scheduleLine1));
  A['16'] = dollars(pos(fedLines['6b']));
  A['28'] = dollars(pos(fed.recoveries?.scheduleLine8z));
  // 1099-Rs: each taxable amount is retirement income on account of retirement (codes 7 and 2), a disability benefit
  // (code 3, line 42) or a survivor benefit (code 4, line 43) unless the facts entered say otherwise; uniformed services
  // retirement is line 34 (the military share of a civil service pension, booklet's Joe example); railroad line 17.
  const facts = panelRows(ctx, 'oh-retirement');
  const retirementBy: Record<PersonRole, number> = { taxpayer: 0, spouse: 0 };
  const qualifyingBy: Record<PersonRole, number> = { taxpayer: 0, spouse: 0 };
  (fed.retirementDistributions || []).forEach(d => {
    if (d.line === 'none' || !(d.taxable > 0)) return;
    const f = facts.find(r => String(r.sourceId) === String(d.id)) || {};
    let t = String(f.treatment || 'auto') as Treatment;
    if (t === 'auto') t = d.codes.includes('3') ? 'disability' : d.codes.includes('4') ? 'survivor' : (d.codes.includes('7') || d.codes.includes('2')) ? 'retirement' : 'not_retirement';
    const who = ownerOf(d);
    if (t === 'disability') A['42'] += d.taxable;
    else if (t === 'survivor') A['43'] += d.taxable;
    else if (t === 'railroad') A['17'] += d.taxable;
    else if (t === 'uniformed') {
      const mil = pos(f.militaryYears);
      const total = pos(f.totalServiceYears);
      const share = mil > 0 && total > 0 ? Math.min(1, mil / total) : 1;
      const ded = d.taxable * share;
      A['34'] += ded;
      if (d.taxable - ded > 0) { retirementBy[who] += d.taxable - ded; qualifyingBy[who] += d.taxable - ded; }
    } else {
      if (t === 'retirement') retirementBy[who] += d.taxable;
      qualifyingBy[who] += d.taxable;
    }
  });
  // Line 26: U.S. obligation interest included in AGI (1099-INT box 3 net of box 12) and other entries.
  A['26'] = (sources.filter(s => s.type === '1099-INT').reduce((s, x) => s + Math.max(0, pos(x.treasuryInterest) - pos(x.treasuryBondPremium)), 0))
    + panelSum(ctx, 'oh-us-obligations');
  // Line 20 STABLE and line 37 529: per beneficiary, this year's contributions plus unused earlier ones, up to $4,000.
  const perBeneficiary = (key: string, cap: number): { deduction: number; carry: number } => {
    let deduction = 0;
    let carry = 0;
    panelItems(ctx, key).forEach(p => {
      if (p.rows && p.rows.length) p.rows.forEach(r => {
        const avail = pos(r.contributed ?? r.amount) + pos(r.carryforward);
        const d = Math.min(cap, avail);
        deduction += d;
        carry += avail - d;
      });
      else { const d = Math.min(cap, pos(p.amount)); deduction += d; carry += pos(p.amount) - d; }
    });
    return { deduction: dollars(deduction), carry: dollars(carry) };
  };
  const stable = perBeneficiary('oh-stable', rules.limitStable);
  const c529 = perBeneficiary('oh-529', rules.limit529);
  A['20'] = stable.deduction;
  A['37'] = c529.deduction + dollars(panelSum(ctx, 'oh-529-income'));
  if (c529.carry > 0) notes.push(`Ohio 529 contributions of $${c529.carry.toLocaleString('en-US')} above the $${rules.limit529.toLocaleString('en-US')} per-beneficiary limit carry forward to later years (Schedule of Adjustments line ${lineNo(num25, 'SA', '37')}).`);
  if (stable.carry > 0) notes.push(`STABLE contributions of $${stable.carry.toLocaleString('en-US')} above the limit carry forward to later years.`);
  // Line 39: Ohio educator expenses not deducted federally, up to the limit per educator.
  A['39'] = dollars(panelRows(ctx, 'oh-educator').reduce((s, r) => s + Math.min(rules.educatorMax, pos(r.amount)), 0));
  // Line 44: Unreimbursed Medical Care Expenses Worksheet (p. 41).
  const med = panelRows(ctx, 'oh-medical')[0];
  const W: Record<string, number> = {};
  if (med) {
    W['1'] = Math.max(0, pos(med.premiumsNotEligible) - pos(input.adjustments?.seHealthInsurance));
    W['2'] = pos(med.longTermCare);
    W['3'] = pos(med.premiumsEligible);
    W['4'] = pos(med.medicalCare);
    W['5'] = W['3'] + W['4'];
    W['6'] = Math.max(0, L['1']);
    W['7'] = r2(W['6'] * 0.075);
    W['8'] = Math.max(0, r2(W['5'] - W['7']));
    W['9'] = dollars(W['1'] + W['2'] + W['8']);
    A['44'] = W['9'];
  } else if (pos(input.itemizedDeductions?.medicalExpenses) > 0) {
    notes.push('Medical expenses are entered for the federal return: Ohio deducts unreimbursed health insurance premiums and medical care over 7.5% of federal AGI on the Schedule of Adjustments; enter them under "Ohio medical and health care expenses".');
  }
  // Line 45: MSA contributions up to the limit per taxpayer.
  A['45'] = dollars(panelRows(ctx, 'oh-msa').reduce((s, r) => s + Math.min(rules.msaMax, pos(r.contributions)) + pos(r.earnings), 0));
  // Line 25 (2025): pregnancy resource center contributions, per contributor.
  if (rules.pregnancyCenterMax !== null) {
    const pc = panelRows(ctx, 'oh-pregnancy-center')[0] || {};
    A['25'] = Math.min(rules.pregnancyCenterMax, dollars(pos(pc.taxpayer))) + (joint ? Math.min(rules.pregnancyCenterMax, dollars(pos(pc.spouse))) : 0);
  }
  panelRows(ctx, 'oh-deductions').forEach(r => {
    const k = String(r.line || '');
    if (!(k in A) || (k === '25' && rules.pregnancyCenterMax === null) || ((k === 'QCG' || k === 'VCG') && !is2026)) return;
    A[k] += k === '46' ? Math.min(10000, pos(r.amount)) : pos(r.amount);
  });
  // Line 27: Ohio's deduction of earlier depreciation add-backs "cannot be claimed in any tax year with a federal NOL, NOL
  // carryback, or NOL carryforward" and is "carried forward to the next year" without one (2024 and 2025 booklets, Schedule
  // IT NOL). R.C. 5747.01(A)(18)(c) says so only "to the extent" the depreciation makes the loss; the booklet is followed
  // (agent's reading, 2026-12-29).
  const netOperatingLossOfYear = netOperatingLossOfThisYear(ctx);
  const isYearWithNetOperatingLoss = federalNetOperatingLossDeduction(fed) > 0 || netOperatingLossOfYear > 0 || pos(fed.form172?.carriedToYear?.carriedForward) > 0;
  let depreciationDeductionNotAllowed = 0;
  if (A['27'] && isYearWithNetOperatingLoss) {
    notes.push(`Schedule of Adjustments line ${lineNo(num25, 'SA', '27')}: Ohio does not allow the deduction of earlier depreciation add-backs in a year with a federal net operating loss or loss carryforward, so the $${dollars(A['27']).toLocaleString('en-US')} you entered is not deducted. Carry it to the next year without one.`);
    depreciationDeductionNotAllowed = dollars(A['27']);
    A['27'] = 0;
  }
  if (A['9'] && netOperatingLossOfYear) notes.push(`Schedule of Adjustments line ${lineNo(num25, 'SA', '9')}: in a year whose federal net operating loss comes from bonus or section 179 depreciation, Ohio adds back all of that depreciation, not five-sixths or two-thirds of it. Check the amount you entered.`);
  // Line 14, reciprocity wages (WP-M2): a full-year nonresident living in Indiana, Kentucky, Michigan, Pennsylvania or
  // West Virginia deducts "compensation amounts earned in Ohio" while a resident there: the W-2 wages the income split
  // sources to Ohio. An amount entered above is kept when larger.
  if (ctx.residency === 'nonresident' && ctx.nonresident?.reciprocalWages && ctx.allocation) {
    const recip = ctx.allocation.items.filter(i => i.line === '1z').reduce((t, i) => t + i.parts.reduce((u, p) =>
      u + (p.sourceState === 'OH' && OH_RECIPROCAL.includes(p.periodState) ? p.amount : 0), 0), 0);
    if (recip > A['14']) {
      A['14'] = recip;
      notes.push('Schedule of Adjustments line 14 (reciprocity wages): your Ohio wages are deducted because you live in a state with a reciprocal agreement with Ohio (not for compensation from a pass-through entity you own 20% or more of; enter line 14 yourself if that applies).');
    }
  }
  for (let i = 14; i <= 46; i++) A[String(i)] = dollars(A[String(i)]);
  A['QCG'] = dollars(A['QCG']);
  A['VCG'] = dollars(A['VCG']);
  A['47'] = Array.from({ length: 34 }, (_, i) => A[String(13 + i)]).reduce((s, v) => s + v, 0) + A['QCG'] + A['VCG'];

  // ---- IT 1040 lines 2a to 7.
  L['2a'] = A['12'];
  L['2b'] = A['47'];
  L['3'] = L['1'] + L['2a'] - L['2b'];
  // MAGI (booklet p. 8, worksheet p. 40): Ohio AGI plus the business income deduction; from 2026 also the
  // qualifying capital gains deduction.
  const magi = L['3'] + B['13'] + A['QCG'];
  const tp = input.taxpayer || {};
  const sp = input.spouse || {};
  const dependents = fed.dependentsCalc.fromList
    ? fed.dependentsCalc.people.filter(p => p.dependent).length
    : Math.max(0, Math.round(num(input.dependents?.childrenCount) + num(input.dependents?.otherDependentsCount)));
  const exemptions = (tp.canBeClaimedAsDependent ? 0 : 1) + (joint && !sp.canBeClaimedAsDependent ? 1 : 0) + dependents;
  const perExemption = ohExemptionAmount(magi, rules.exemption);
  L['4-count'] = exemptions;
  L['4'] = exemptions * perExemption;
  L['5'] = Math.max(0, L['3'] - L['4']);
  // Schedule of Business Income Part 3: none when line 5 is zero.
  B['14'] = L['5'] > 0 ? B['11'] - B['13'] : 0;
  B['15'] = Math.min(B['14'], L['5']);
  B['16'] = dollars(B['15'] * rules.businessRate);
  L['6'] = B['15'];
  L['7'] = Math.max(0, L['5'] - L['6']);
  L['8a'] = ohNonbusinessTax(L['7'], rules.brackets);
  L['8b'] = B['16'];
  L['8c'] = L['8a'] + L['8b'];

  // ---- Schedule of Credits.
  const magiLessExemptions = magi - L['4'];
  const underCreditLimit = magiLessExemptions < rules.creditIncomeLimit;
  C['1'] = L['8c'];
  const people: PersonRole[] = joint ? ['taxpayer', 'spouse'] : ['taxpayer'];
  const ages: Record<PersonRole, number | null> = { taxpayer: ageAtYearEnd(tp.dateOfBirth, ctx.year), spouse: ageAtYearEnd(sp.dateOfBirth, ctx.year) };
  const lump = panelRows(ctx, 'oh-lump-sum')[0] || {};
  // Line 3: lump sum retirement credit (worksheet p. 43), for each person who elects it; it replaces line 2.
  C['3'] = 0;
  const lumpRetirePeople = people.filter(p => !!lump[`${p}RetirementCredit`]);
  if (lumpRetirePeople.length && (ctx.federal.form4972?.forms || []).some(form => form.usesTenYearOption)) notes.push('Lump sum retirement credit: only for a distribution that is in your Ohio adjusted gross income. One taxed with the 10-year option on federal Form 4972 is not, so it gives no credit.');
  if (underCreditLimit) lumpRetirePeople.forEach(p => {
    const age = ages[p];
    const multiple = age !== null ? LUMP_SUM_MULTIPLE[Math.min(105, Math.max(46, age))] : 0;
    if (!multiple) return;
    const per = ohRetirementCredit(retirementBy[p] / multiple, rules.retirementCreditTable);
    C['3'] += dollars(multiple * per);
  });
  // Line 2: retirement income credit, Table 2 on the total of both spouses' retirement income (none with line 3).
  const totalRetirement = people.reduce((s, p) => s + retirementBy[p], 0);
  C['2'] = underCreditLimit && !lumpRetirePeople.length && !lump.priorLumpSumRetirement ? ohRetirementCredit(totalRetirement, rules.retirementCreditTable) : 0;
  // Line 5: lump sum distribution credit (65 or older, Table 1 multiple x $50); line 4: senior citizen credit, $50 per
  // return for a filer 65 or older, unless the lump sum distribution credit was ever taken.
  const lumpDistPeople = people.filter(p => !!lump[`${p}DistributionCredit`] && (ages[p] ?? 0) >= 65);
  C['5'] = underCreditLimit ? lumpDistPeople.reduce((s, p) => s + dollars(LUMP_SUM_MULTIPLE[Math.min(105, ages[p] as number)] * rules.seniorCredit), 0) : 0;
  const anySenior = people.some(p => (ages[p] ?? 0) >= 65);
  C['4'] = underCreditLimit && anySenior && !lumpDistPeople.length && !lump.priorLumpSumDistribution ? rules.seniorCredit : 0;
  if (!tp.dateOfBirth && num(input.dependents?.age65OrBlindCount) > 0) notes.push('No birth date entered: the Ohio senior citizen credit needs the filer\'s age at the end of the year.');
  // Line 6: Child and Dependent Care Credit Worksheet (p. 45).
  const f2441 = fed.creditsCalc.form2441 || {};
  C['6'] = magi < rules.childCare.full ? dollars(pos(f2441['9c'])) : magi < rules.childCare.partial ? dollars(pos(f2441['11']) * rules.childCare.partialRate) : 0;
  // Line 7: displaced worker training credit, per person.
  const dw = panelRows(ctx, 'oh-displaced-worker');
  C['7'] = dollars(dw.filter(r => joint || r.owner !== 'spouse').reduce((s, r) => s + Math.max(0, Math.min(rules.displacedWorker.max, pos(r.paid) * rules.displacedWorker.rate) - pos(r.priorYearCredit)), 0));
  // Line 8: campaign contribution credit (through 2025).
  const misc = panelRows(ctx, 'oh-credits')[0] || {};
  C['8'] = rules.campaignCredit ? Math.min(joint ? rules.campaignCredit.joint : rules.campaignCredit.single, dollars(pos(misc.campaignContributions))) : 0;
  // Line 9: exemption credit, $20 per exemption when MAGI less exemptions is under $30,000.
  C['9'] = magiLessExemptions < rules.exemptionCredit.below ? exemptions * rules.exemptionCredit.perExemption : 0;
  C['10'] = ['2', '3', '4', '5', '6', '7', '8', '9'].reduce((s, k) => s + C[k], 0);
  C['11'] = Math.max(0, C['1'] - C['10']);
  // Line 12: joint filing credit. Each spouse needs $500 of qualifying income (Ohio AGI other than interest,
  // dividends, capital gains, rents and royalties, and not deducted on the Schedule of Adjustments): wages, retirement
  // income not deducted and unemployment by owner, less military pay deducted, unless the amounts are entered.
  C['12'] = 0;
  if (joint) {
    const military: Record<PersonRole, number> = { taxpayer: 0, spouse: 0 };
    panelRows(ctx, 'oh-deductions').filter(r => String(r.line) === '32').forEach(r => { military[r.owner === 'spouse' ? 'spouse' : 'taxpayer'] += pos(r.amount); });
    sources.filter(s => s.type === '1099-G').forEach(s => { qualifyingBy[ownerOf(s)] += pos(s.amount); });
    const jf = panelRows(ctx, 'oh-joint-filing')[0];
    const qi = (p: PersonRole) => jf && jf[`${p}Qualifying`] !== undefined && jf[`${p}Qualifying`] !== ''
      ? pos(jf[`${p}Qualifying`]) : Math.max(0, num(fed.personIncome?.[p]?.wages) - military[p]) + qualifyingBy[p];
    L['JF-taxpayer'] = dollars(qi('taxpayer'));
    L['JF-spouse'] = dollars(qi('spouse'));
    const magiOk = rules.jointFiling.magiBelow === null || magi < rules.jointFiling.magiBelow;
    if (L['JF-taxpayer'] >= 500 && L['JF-spouse'] >= 500 && magiOk) {
      C['12'] = Math.min(rules.jointFiling.max, dollars(C['11'] * ohJointFilingPct(magiLessExemptions, rules.jointFiling.tiers)));
    }
  }
  // Line 13: earned income credit, 30% of the federal EIC (nonrefundable).
  C['13'] = dollars(pos(fed.creditsCalc.eitc) * rules.eicRate);
  // Lines 14-16: home school, scholarship donation, nonchartered nonpublic school tuition.
  const hs = panelRows(ctx, 'oh-home-school');
  C['14'] = rules.homeSchool.perStudent
    ? dollars(hs.reduce((s, r) => s + Math.min(rules.homeSchool.max, pos(r.expenses)), 0))
    : Math.min(rules.homeSchool.max, dollars(hs.reduce((s, r) => s + pos(r.expenses), 0)));
  C['15'] = Math.min(rules.scholarshipMax, dollars(pos(misc.scholarshipTaxpayer))) + (joint ? Math.min(rules.scholarshipMax, dollars(pos(misc.scholarshipSpouse))) : 0);
  const tuition = dollars(pos(misc.nonpublicTuition));
  C['16'] = Math.min(tuition, agi < 50000 ? rules.nonpublicTuition.below50k : rules.nonpublicTuition.above);
  for (let i = 17; i <= 35; i++) C[String(i)] = 0;
  panelRows(ctx, 'oh-certificate-credits').forEach(r => {
    const k = String(r.line || '');
    if (!(k in C) || (k === '24' && num25 === 2024)) return;
    C[k] += dollars(pos(r.amount));
  });
  C['36'] = Array.from({ length: 24 }, (_, i) => C[String(12 + i)]).reduce((s, v) => s + v, 0);
  C['37'] = Math.max(0, C['11'] - C['36']);
  // Line 38: nonresident credit, IT NRC line 20 (part-year residents and full-year nonresidents).
  // Line 39: resident credit, IT RC line 7 (full-year and part-year residents only).
  const nonres = ctx.residency === 'nonresident';
  const N = py ? ohItNrc(py, L, A, B, C['37'], notes, nonres) : null;
  C['38'] = N ? Math.min(C['37'], N['20']) : 0;
  const rcHome: OtherStateCreditHome = { tax: Math.max(0, C['37'] - C['38']), income: L['3'] };
  const osc = ohItRc(ctx, rcHome, ctx.residency === 'part_year' ? py : undefined);
  C['39'] = Math.min(rcHome.tax, osc.total);
  C['40'] = C['10'] + C['36'] + C['38'] + C['39'];
  // Refundable credits, lines 41-46.
  for (let i = 41; i <= 46; i++) C[String(i)] = 0;
  panelRows(ctx, 'oh-refundable-credits').forEach(r => { const k = String(r.line || '43'); if (k in C) C[k] += dollars(pos(r.amount)); });
  C['47'] = ['41', '42', '43', '44', '45', '46'].reduce((s, k) => s + C[k], 0);

  // ---- IT 1040 lines 9 to 26.
  L['9'] = C['40'];
  L['10'] = Math.max(0, L['8c'] - L['9']);
  L['11'] = 0; // interest penalty on underpayment of estimated tax (IT/SD 2210): not figured
  const ut = panelRows(ctx, 'oh-use-tax')[0];
  L['12'] = 0;
  if (ut) {
    const rate = rules.useTaxRates[String(ut.county || '')];
    if (rate !== undefined) L['12'] = dollars(pos(ut.purchases) * rate / 100);
    else if (pos(ut.purchases) > 0) notes.push('Ohio use tax: choose the county where the items were used to apply its rate.');
  }
  L['13'] = L['10'] + L['11'] + L['12'];
  const wh = stateWithholding(ctx);
  L['14'] = dollars(wh.amount);
  const pay = paymentsFromPanel(ctx, { estimated: lineNo(num25, 'IT', '15') || '15', priorYearOverpayment: '15', extension: '15' });
  L['15'] = dollars(pay.reduce((s, p) => s + p.amount, 0));
  L['16'] = C['47'];
  L['17'] = L['14'] + L['15'] + L['16'];
  L['19'] = L['17'];
  L['20'] = Math.max(0, L['13'] - L['19']);
  L['22'] = L['20'];
  L['23'] = Math.max(0, L['19'] - L['13']);
  const forward = Math.min(L['23'], dollars(panelSum(ctx, 'oh-payments', 'creditForward')));
  L['24'] = forward;
  L['25g'] = Math.min(L['23'] - forward, dollars(panelSum(ctx, 'oh-payments', 'donations')));
  L['26'] = L['23'] - L['24'] - L['25g'];

  rules.provisional.forEach(n => notes.push(n));
  if (L['3'] <= 0 || L['4'] >= L['3']) notes.push('Ohio AGI is zero or less, or not more than your exemptions: an Ohio IT 1040 is not required unless you owe school district tax or want a refund (booklet, "Who Must File").');
  if (L['20'] - L['14'] > 0 && L['15'] === 0) notes.push('Tax due with no estimated payments: Ohio may charge an interest penalty (IT/SD 2210); it is not figured here.');

  // ---- For the shared engine. Nonrefundable credits in Schedule of Credits order; the engine's limit to the tax is the
  // form's floors at lines 11, 37 and IT 1040 line 10.
  const cl = (k: string) => lineNo(num25, 'C', k) || k;
  const nr: [string, string, string][] = [
    ['2', 'retirement_income', 'Retirement income credit'], ['3', 'lump_sum_retirement', 'Lump sum retirement credit'],
    ['4', 'senior_citizen', 'Senior citizen credit'], ['5', 'lump_sum_distribution', 'Lump sum distribution credit'],
    ['6', 'child_care', 'Child and dependent care credit'], ['7', 'displaced_worker', 'Displaced worker training credit'],
    ['8', 'campaign', 'Campaign contribution credit'], ['9', 'exemption_credit', 'Exemption credit'],
    ['12', 'joint_filing', 'Joint filing credit'], ['13', 'eic', 'Ohio earned income credit (30% of federal)'],
    ['14', 'home_school', 'Home school expenses credit'], ['15', 'scholarship', 'Scholarship donation credit'],
    ['16', 'nonpublic_tuition', 'Nonchartered, nonpublic school tuition credit'],
  ];
  const credits: StateCredit[] = nr.map(([k, id, label]) => ({ id, line: `C-${cl(k)}`, label, amount: C[k], refundable: false }));
  for (let i = 17; i <= 35; i++) if (C[String(i)]) credits.push({ id: `certificate_${i}`, line: `C-${cl(String(i))}`, label: (CERTIFICATE_CREDITS.find(c => c[0] === String(i)) || ['', `Line ${i}`])[1], amount: C[String(i)], refundable: false });
  if (C['38']) credits.push({ id: 'nonresident_credit', line: `C-${cl('38')}`, label: 'Nonresident credit (IT NRC line 20)', amount: C['38'], refundable: false });
  credits.push({ id: 'other_states', line: `C-${cl('39')}`, label: 'Resident credit (IT RC line 7)', amount: C['39'], refundable: false });
  for (let i = 41; i <= 46; i++) if (C[String(i)]) credits.push({ id: i === 43 ? 'pte_credit' : `refundable_${i}`, line: `C-${cl(String(i))}`, label: (REFUNDABLE_CREDITS.find(c => c[0] === String(i)) || ['', `Line ${i}`])[1], amount: C[String(i)], refundable: true });
  const payments: StatePayment[] = [];
  if (L['14']) payments.push({ id: 'withholding', line: '14', label: 'Ohio income tax withheld', amount: L['14'], sourceIds: wh.sourceIds });
  pay.forEach(p => payments.push({ ...p, line: '15', amount: dollars(p.amount) }));
  const otherTaxes: StateLine[] = [];
  if (L['12']) otherTaxes.push({ line: '12', label: 'Unpaid use tax', amount: L['12'] });
  // Donations come out of the overpayment (IT 1040 line 25g), so they reduce the refund.
  if (L['25g']) otherTaxes.push({ line: lineNo(num25, 'IT', '25g') || '25g', label: 'Donations from the refund', amount: L['25g'] });

  // ---- The lines with each year's numbers.
  const lines: Record<string, number> = {};
  Object.entries(L).forEach(([k, v]) => { const n = /^\d/.test(k) ? lineNo(num25, 'IT', k) : k; if (n) lines[n] = v; });
  if (num25 === 2024) { lines['17'] = 0; lines['18'] = L['17']; }
  Object.entries(A).forEach(([k, v]) => { const n = lineNo(num25, 'SA', k); if (n) lines[`SA-${n}`] = v; });
  Object.entries(B).forEach(([k, v]) => { lines[`SBI-${k}`] = v; });
  Object.entries(C).forEach(([k, v]) => { const n = lineNo(num25, 'C', k); if (n) lines[`C-${n}`] = v; });
  Object.entries(W).forEach(([k, v]) => { lines[`MED-${k}`] = v; });
  lines['MAGI'] = magi;
  lines['MAGI-less-exemptions'] = magiLessExemptions;
  if (N) Object.entries(N).forEach(([k, v]) => { lines[`NRC-${k}`] = v; });
  Object.entries(osc.lines).forEach(([k, v]) => { lines[k] = v; });
  osc.notes.forEach(n => notes.push(n));
  if (nonres) {
    notes.unshift(`Full-year nonresident: Form IT 1040 reports all of your income; the nonresident credit (Schedule IT NRC, Parts A and C) removes the tax on the part of Ohio AGI not earned or received in Ohio (Schedule of Credits line ${cl('38')}). A full-year nonresident does not take the resident credit.`);
    notes.push('Ohio municipal income taxes on Ohio work are separate returns, shown as their own local returns.');
  } else if (py) {
    notes.unshift(`Part-year resident (Ohio ${py.label}): Form IT 1040 reports all of your income; the nonresident credit (Schedule IT NRC) removes the tax on the part of Ohio AGI not earned or received in Ohio (Schedule of Credits line ${cl('38')}).`);
    notes.push('School district income tax (SD 100) of a part-year resident covers only the income received while living in the district; it is figured on its own return (Ohio SD 100), as are Ohio municipal income taxes.');
  }

  const it = (k: string) => lineNo(num25, 'IT', k) || k;
  const step = (k: string, label: string): StateLine => ({ line: it(k), label, amount: L[k] });
  const lossYearSteps: StateLine[] = depreciationDeductionNotAllowed ? [{
    line: `SA-${lineNo(num25, 'SA', '27')}`, label: 'Deduction of earlier depreciation add-backs (Schedule of Adjustments)', amount: 0,
    formulaOfAmount: { operationOnParts: 'sub', partsOfFormula: [{ label: 'Amount you entered', amount: depreciationDeductionNotAllowed }, { label: 'Not allowed in a year with a federal loss or loss carryforward', amount: depreciationDeductionNotAllowed }] },
  }] : [];
  const steps: StateLine[] = [
    step('1', 'Federal adjusted gross income'), step('2a', 'Additions (Schedule of Adjustments)'),
    ...lossYearSteps, step('2b', 'Deductions (Schedule of Adjustments)'),
    step('3', 'Ohio adjusted gross income'), step('4', 'Exemptions'), step('5', 'Ohio income tax base'),
    step('6', 'Taxable business income'), step('7', 'Taxable nonbusiness income (taxable income)'),
    step('8a', 'Nonbusiness income tax'), step('8b', 'Business income tax (3%)'), step('8c', 'Tax before credits'),
    step('9', 'Nonrefundable credits'), step('10', 'Tax after nonrefundable credits'), step('12', 'Unpaid use tax'),
    step('13', 'Total Ohio tax'), step('14', 'Ohio tax withheld'), step('15', 'Estimated and extension payments'),
    step('16', 'Refundable credits'), step('20', 'Tax due'), step('23', 'Overpayment'), step('26', 'Refund'),
  ];

  return {
    filingStatus: status.code,
    filingStatusLabel: status.label,
    startingPoint: { label: 'IT 1040 line 1: federal adjusted gross income', amount: L['1'] },
    stateIncome: L['3'],
    deductions: 0, // Ohio has no standard or itemized deduction
    exemptions: L['4'],
    taxableIncome: L['5'],
    taxBeforeCredits: L['8c'],
    credits: credits.filter(c => c.amount > 0),
    otherTaxes,
    payments,
    lines,
    steps,
    notes,
    creditedStates: osc.credited,
    // For another state's credit: the income Ohio taxes (IT NRC line 17 when the nonresident credit applies) and the tax
    // after the nonrefundable and nonresident credits, before the resident credit.
    creditBase: { income: N ? N['17'] : L['3'], tax: rcHome.tax },
  };
}

/** IT NRC line 19: "Carry to 4 digits without rounding. If greater than 1, enter 1." */
function truncRatio4(numerator: number, denominator: number): number {
  if (denominator <= 0) return 0;
  return Math.min(1, Math.max(0, Math.floor((numerator / denominator) * 10000 + 1e-7) / 10000));
}

/**
 * WP-M1: Schedule IT NRC, Ohio Nonresident Credit Calculation, for a part-year resident (method 'income_ratio'), read
 * 2026-12-02 in the 2024 and 2025 IT NRC forms (itnrc.pdf) and the IT 1040 booklets ("IT NRC - Ohio Nonresident Credit
 * Calculation", pp. 35-40 of 2025; Schedule of Credits line 38 (2024: 37); "Residency Status", p. 13). The IT 1040 is the
 * full-year return on all income; Column B of Section I is the income "earned or received in Ohio": received while an
 * Ohio resident, or Ohio-source income of the nonresident period (the residency split's state column). Line 19 is
 * line 18 / line 16 carried to four digits without rounding (at most 1); line 20 = line 19 x Schedule of Credits
 * line 37 (2024: 36). Keys use the 2025 Schedule of Adjustments numbers (the 2024 lists are the same lines).
 */
function ohItNrc(py: PartYearInfo, L: Record<string, number>, A: Record<string, number>, B: Record<string, number>, taxAfterCredits: number, notes: string[], nonres = false): Record<string, number> {
  const col = (k: string) => py.lines[k] || { federal: 0, resident: 0, sourced: 0, state: 0, basis: 'days' as const };
  const fedOf = (...keys: string[]) => keys.reduce((t, k) => t + col(k).federal, 0);
  const stateOf = (...keys: string[]) => keys.reduce((t, k) => t + col(k).state, 0);
  // The Ohio share of a group of federal lines (for an adjustment that follows the income it relates to).
  const share = (...keys: string[]) => { const f = fedOf(...keys); return f ? Math.min(1, Math.max(0, stateOf(...keys) / f)) : py.dayShare; };
  // An item's Ohio part (resident period, or sourced to Ohio).
  const itemOhio = (pred: (ref: string) => boolean) => py.items.filter(i => i.line === 's1-5' && pred(i.ref))
    .reduce((t, i) => t + i.parts.reduce((u, p) => u + (p.periodState === py.code || p.sourceState === py.code ? p.amount : 0), 0), 0);
  const itemFed = (pred: (ref: string) => boolean) => py.items.filter(i => i.line === 's1-5' && pred(i.ref)).reduce((t, i) => t + i.amount, 0);
  const isK1 = (ref: string) => ref.startsWith('source:');
  const N: Record<string, number> = {};
  const both = (line: string, fed: number, oh: number) => { N[`${line}A`] = dollars(fed); N[line] = dollars(oh); };

  // Part A. Line 1: compensation, without amounts deducted on Schedule of Adjustments lines 14, 21, 32, 33, 38.
  const compDeducted = A['14'] + A['21'] + A['32'] + A['33'] + A['38'];
  // A nonresident of a reciprocal state: the split's Ohio column already leaves out the line 14 wages.
  const colBDeducted = nonres && 'reciprocalWages' in py && py.reciprocalWages ? compDeducted - A['14'] : compDeducted;
  both('1', fedOf('1z') - compDeducted, Math.max(0, stateOf('1z') - colBDeducted * share('1z')));
  // Line 2: nonbusiness capital gains (Schedule D and Form 4797).
  both('2', fedOf('7', 's1-4'), stateOf('7', 's1-4'));
  // Line 3: nonbusiness rents and royalties (the Schedule E rental; K-1 income is business income, Schedule of Business
  // Income line 4).
  both('3', itemFed(r => !isK1(r)), itemOhio(r => !isK1(r)));
  // Line 4: lottery, casino and sports gaming winnings.
  both('4', fedOf('s1-8b'), stateOf('s1-8b'));
  // Line 5: business income, Section II line 22 Column C (Ohio apportioned income). Section III apportionment is not
  // figured: the Schedule of Business Income line 10 total is taken in the share of the business lines (Schedule C,
  // Schedule F, K-1s) that the residency split gives Ohio.
  const k1Fed = itemFed(isK1);
  const bizFed = fedOf('s1-3', 's1-6') + k1Fed;
  const bizShare = bizFed ? Math.min(1, Math.max(0, (stateOf('s1-3', 's1-6') + itemOhio(isK1)) / bizFed)) : py.dayShare;
  // The excess business loss adjustment takes back part of the same losses. A nonresident has no Part B, so the net
  // operating loss deduction assigned to Ohio is on this line (line 14 for a part-year resident).
  const lossOnLine5 = (of: typeof fedOf) => of('s1-8p') + (nonres ? of('s1-8a') : 0);
  both('5', B['10'] + lossOnLine5(fedOf), B['10'] * bizShare + lossOnLine5(stateOf));
  if (B['10']) notes.push('IT NRC line 5: Ohio business income is apportioned by Section III (property, payroll and sales); here it follows the residency split of the business income. Enter the apportioned amount if it differs.');
  // Line 6: net apportioned depreciation adjustment (Schedule of Adjustments line 9 less line 27), same share.
  N['6'] = dollars((A['9'] - A['27']) * bizShare);
  // Line 7: net additions other than line 9, the part paid or accrued while a resident or related to Ohio: interest
  // additions (lines 1 and 10) follow interest and dividends, the others the days of residence.
  const addInterest = A['1'] + A['10'];
  const addOther = A['12'] - addInterest - A['9'];
  both('7', A['12'] - A['9'], addInterest * share('2b', '3b') + addOther * py.dayShare);
  // Line 8: Schedule of Adjustments lines 18, 19, 20, 30, 31, 37, 39, 44, 45 and 46 (2024: 18, 19, 20, 29, 30, 36, 38,
  // 43, 44, 45) paid or accrued while a resident: line 18 (Ohio public obligation interest) follows interest, the rest
  // the days of residence.
  const dedOther = ['19', '20', '30', '31', '37', '39', '44', '45', '46'].reduce((t, k) => t + A[k], 0);
  both('8', A['18'] + dedOther, A['18'] * share('2b', '3b', '7') + dedOther * py.dayShare);
  if ((addOther || dedOther) && !nonres) notes.push('IT NRC lines 7 and 8: Schedule of Adjustments amounts not tied to an income line are counted for the share of the year you lived in Ohio.');
  if ((addOther || dedOther) && nonres) notes.push('IT NRC lines 7 and 8: Schedule of Adjustments amounts not tied to an income line are not counted as related to Ohio activities. Enter any that are on the Ohio return yourself.');
  N['9'] = N['1'] + N['2'] + N['3'] + N['4'] + N['5'] + N['6'] + N['7'] - N['8'];

  // Part B (part-year residents). Line 10: interest and dividends, without lines 18, 26 and 45 (2024: 18, 25, 44).
  const intShare = share('2b', '3b');
  both('10', fedOf('2b', '3b') - A['26'], Math.max(0, stateOf('2b', '3b') - A['26'] * intShare));
  // Line 11: pensions, annuities and IRAs, without lines 16, 17, 34, 42, 43 (2024: 16, 17, 33, 41, 42). Line 16 is
  // Social Security, which is not on this line.
  const penDeducted = A['17'] + A['34'] + A['42'] + A['43'];
  both('11', fedOf('4b', '5b') - penDeducted, Math.max(0, stateOf('4b', '5b') - penDeducted * share('4b', '5b')));
  // Line 12: unemployment compensation.
  both('12', fedOf('s1-7'), stateOf('s1-7'));
  // Line 13: other nonbusiness income (refunds, alimony, Social Security, other income), without lines 15, 18, 28 and
  // 29 (2024: 15, 18, 27, 28): the refunds (line 15) and Social Security (line 16) are deducted in full.
  const otherFed = fedOf('s1-2a', 's1-8z') - A['28'] - A['29'];
  both('13', otherFed, stateOf('s1-2a', 's1-8z') - A['28'] * share('s1-8z') - A['29'] * py.dayShare);
  // Line 14: federal adjustments (Schedule 1 Part II) paid or accrued while a resident.
  // The net operating loss deduction is in federal AGI too.
  both('14', fedOf('adj') - fedOf('s1-8a'), stateOf('adj') - stateOf('s1-8a'));
  N['15'] = N['10'] + N['11'] + N['12'] + N['13'] - N['14'];
  // "Only Ohio part-year residents must complete Part B": a full-year nonresident leaves lines 10-15 blank (that income is
  // not Ohio income for a nonresident, R.C. 5747.20(B)(6)).
  if (nonres) for (let i = 10; i <= 15; i++) { N[String(i)] = 0; delete N[`${i}A`]; }

  // Part C.
  N['16'] = L['3'];
  N['17'] = Math.max(0, N['9'] + N['15']);
  N['18'] = Math.max(0, N['16'] - N['17']);
  N['19-x10000'] = Math.round(truncRatio4(N['18'], N['16']) * 10000);
  N['20'] = dollars(taxAfterCredits * N['19-x10000'] / 10000);
  return N;
}

/** The states whose wages an Ohio resident does not enter on IT RC ("agreements they have with Ohio"). */
export const OH_RECIPROCAL = ['IN', 'KY', 'MI', 'PA', 'WV'];

/**
 * WP-M2: Schedule IT RC, Ohio Resident Credit Calculation (2024 and 2025 forms and booklets). `home.tax` is Schedule of
 * Credits line 37 minus line 38 (2024: 36 minus 37), `home.income` Ohio AGI (IT 1040 line 3). Column A by state: the
 * Ohio AGI of the Ohio resident period sourced to that state, without wages of a reciprocal state, at most the income
 * that state taxed; Column B: its tax after its credits (a part-year resident: the share of that tax on Column A
 * income, a reading of "Income earned while a nonresident of Ohio is not eligible"). Lines: `RC-<ST>-A`, `RC-<ST>-B`,
 * `RC-1` to `RC-7` (line 4 as `RC-4-x10000`).
 */
export function ohItRc(ctx: StateContext, home: OtherStateCreditHome, py?: PartYearInfo): OtherStateCreditResult {
  const out: OtherStateCreditResult = { total: 0, credited: [], lines: {}, notes: [] };
  if (ctx.residency === 'nonresident') return out; // "Full-year nonresidents are not entitled to this credit."
  const returns = creditableReturns(ctx);
  if (!returns.length) return out;
  const L = out.lines;
  let recipLeftOut = false;
  const rows = returns.map(r => {
    const base = otherStateBase(r);
    const by = sourcedWhileResident(ctx, r);
    let inc = num(by['11']);
    if (ctx.allocation && OH_RECIPROCAL.includes(r.state) && num(by['1z']) > 0) { inc -= num(by['1z']); recipLeftOut = true; }
    const a = dollars(Math.max(0, Math.min(inc, base.income)));
    const b = dollars(py && base.income > 0 ? base.tax * Math.min(1, a / base.income) : base.tax);
    L[`RC-${r.state}-A`] = a;
    L[`RC-${r.state}-B`] = b;
    return { state: r.state, a, b, tax: base.tax };
  }).filter(x => x.a > 0 && x.b > 0); // "Do not list any income in Column A if you do not have tax paid in Column B."
  L['RC-1'] = rows.reduce((t, x) => t + x.a, 0);
  L['RC-2'] = rows.reduce((t, x) => t + x.b, 0);
  L['RC-3'] = dollars(home.income);
  const ratio = truncRatio4(L['RC-1'], L['RC-3']);
  L['RC-4-x10000'] = Math.round(ratio * 10000);
  L['RC-5'] = dollars(Math.max(0, home.tax));
  L['RC-6'] = dollars(L['RC-5'] * L['RC-4-x10000'] / 10000);
  L['RC-7'] = Math.min(L['RC-2'], L['RC-6']);
  out.total = L['RC-7'];
  // The form's credit is one total; it is shown by state in the share of each state's own limit.
  const lim = rows.map(x => Math.min(x.b, L['RC-3'] > 0 ? L['RC-5'] * x.a / L['RC-3'] : 0));
  const limSum = lim.reduce((t, v) => t + v, 0);
  let left = out.total;
  rows.forEach((x, i) => {
    const allowed = i === rows.length - 1 ? left : Math.min(left, dollars(limSum > 0 ? out.total * lim[i] / limSum : 0));
    left -= allowed;
    out.credited.push({ fromState: x.state, sourceTaxPaid: x.tax, homeAttributableTax: dollars(lim[i]), creditAllowed: allowed });
  });
  if (rows.length) out.notes.push(`Resident credit (Schedule IT RC): ${rows.map(x => x.state).join(', ')} income ${L['RC-1']} of Ohio AGI ${L['RC-3']} (ratio ${(ratio).toFixed(4)}), credit the lesser of the tax paid (${L['RC-2']}) and ${L['RC-6']}.`);
  if (recipLeftOut) out.notes.push('IT RC Column A leaves out wages earned in Indiana, Kentucky, Michigan, Pennsylvania or West Virginia: those states do not tax them under their agreements with Ohio.');
  return out;
}

/** WP-M1: IT 1040 with Schedule IT NRC for a part-year resident. */
function computeOhPartYear(ctx: StateContext, rules: OhYearRules): StateComputation {
  return computeOh(ctx, rules, ctx.partYear!);
}

const owner: [string, string][] = [['taxpayer', 'Taxpayer'], ['spouse', 'Spouse']];

const PANELS: StatePanelDef[] = [
  {
    key: 'oh-business-income', section: 'other-income', title: 'Ohio business income',
    officialTitle: 'Schedule of Business Income lines 1-9 • business income deduction and 3% rate',
    shortExplanation: 'Schedule C and F income and federal K-1 income are counted as business income for you. Add other business income by line (interest, gains or rents from a business; guaranteed payments or wages from a pass-through entity you own 20% or more of; Form 4797), and amounts that are not business income as negative entries.',
    ratingKey: 'income-1099-nec', size: 'lg', repeatable: true, addLabel: '+ Add business income',
    fields: [
      { key: 'line', label: 'Schedule of Business Income line', kind: 'select', options: [['1', 'Line 1: Schedule B business interest and dividends'], ['2', 'Line 2: Schedule C adjustment'], ['3', 'Line 3: Schedule D business gains'], ['4', 'Line 4: Schedule E business income (e.g. a rental run as a business)'], ['5', 'Line 5: guaranteed payments / wages from a 20%+ owned pass-through'], ['6', 'Line 6: Schedule F adjustment'], ['7', 'Line 7: electing pass-through entity tax add-back'], ['8', 'Line 8: IRS Notice 2020-75 tax add-back'], ['9', 'Line 9: other business income (Form 4797)']] },
      { key: 'description', label: 'Description', kind: 'text' },
      { key: 'amount', label: 'Amount (minus for a loss or a correction)', kind: 'signed' },
      { key: 'replaceAutomatic', label: 'Use only these amounts (ignore the Schedule C, F and K-1 figures)', kind: 'check' },
    ],
  },
  {
    key: 'oh-exempt-interest', section: 'other-income', title: 'Ohio: tax-exempt interest from Ohio obligations',
    officialTitle: 'Schedule of Adjustments line 1',
    shortExplanation: 'Ohio adds back tax-exempt interest and exempt-interest dividends (federal line 2a) except the part from Ohio and Ohio local government obligations. Enter that Ohio part.',
    ratingKey: 'other-interest', size: 'sm',
    fields: [{ key: 'ohioPortion', label: 'Part of federal tax-exempt interest from Ohio obligations', kind: 'money' }],
  },
  {
    key: 'oh-additions', section: 'other-income', title: 'Ohio other additions',
    officialTitle: 'Schedule of Adjustments lines 2-11',
    shortExplanation: 'The other additions to federal AGI, each on its line: pass-through entity taxes, 529 non-qualified withdrawals, depreciation add-back, and the rest.',
    ratingKey: 'other-interest', size: 'lg', repeatable: true, addLabel: '+ Add addition',
    fields: [
      { key: 'line', label: 'Schedule of Adjustments line', kind: 'select', options: ADDITION_LINES },
      { key: 'description', label: 'Description', kind: 'text' },
      { key: 'amount', label: 'Amount', kind: 'money' },
    ],
  },
  {
    key: 'oh-retirement', section: 'adjustments', title: 'Ohio treatment of a 1099-R',
    officialTitle: 'Schedule of Adjustments lines 17, 34, 42, 43 • Schedule of Credits line 2',
    shortExplanation: 'By default a 1099-R with code 7 or 2 is retirement income (for the retirement income credit), code 3 a disability benefit and code 4 a survivor benefit (both deducted). Change it here, for example for uniformed services retirement pay or railroad retirement.',
    ratingKey: 'income-1099-r', size: 'lg', repeatable: true, addLabel: '+ Add 1099-R facts',
    fields: [
      { key: 'sourceId', label: '1099-R (its number in the income list)', kind: 'number' },
      { key: 'treatment', label: 'Ohio treatment', kind: 'select', options: [['auto', 'From the distribution code'], ['retirement', 'Retirement income received on account of retirement'], ['not_retirement', 'Not received on account of retirement'], ['uniformed', 'Uniformed services retirement or survivor benefit plan (line 34)'], ['disability', 'Disability benefit (line 42)'], ['survivor', 'Survivor benefit (line 43)'], ['railroad', 'Railroad retirement (line 17)']] },
      { key: 'militaryYears', label: 'Civil service pension: years of military service', kind: 'number' },
      { key: 'totalServiceYears', label: 'Civil service pension: total years of federal service', kind: 'number' },
    ],
  },
  {
    key: 'oh-us-obligations', section: 'adjustments', title: 'Ohio: U.S. government interest not in 1099-INT box 3',
    officialTitle: 'Schedule of Adjustments line 26',
    shortExplanation: 'Interest and dividends from U.S. obligations included in federal AGI that are not in 1099-INT box 3 (for example the U.S. government share of mutual fund dividends). Box 3 interest is deducted for you.',
    ratingKey: 'other-interest', size: 'sm', repeatable: true, addLabel: '+ Add amount',
    fields: [{ key: 'description', label: 'Fund or obligation', kind: 'text' }, { key: 'amount', label: 'Amount included in AGI', kind: 'money' }],
  },
  {
    key: 'oh-529', section: 'adjustments', title: 'Ohio 529 plan contributions',
    officialTitle: 'Schedule of Adjustments line 37 (2024: line 36) • $4,000 per beneficiary',
    shortExplanation: 'Your contributions to a 529 savings plan, one row per beneficiary, with any amount above the limit from earlier years. Up to $4,000 per beneficiary per year is deducted; the rest carries forward.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add beneficiary',
    fields: [
      { key: 'beneficiary', label: 'Beneficiary', kind: 'text' },
      { key: 'contributed', label: 'Contributed this year', kind: 'money' },
      { key: 'carryforward', label: 'Earlier contributions not yet deducted', kind: 'money' },
    ],
  },
  {
    key: 'oh-529-income', section: 'adjustments', title: 'Ohio: 529 income included in federal AGI',
    officialTitle: 'Schedule of Adjustments line 37',
    shortExplanation: 'Income from a 529 savings plan included in federal AGI, and negative 1099-Q box 2 amounts not deducted federally.',
    ratingKey: 'adj-ira', size: 'sm',
  },
  {
    key: 'oh-stable', section: 'adjustments', title: 'Ohio STABLE (ABLE) contributions',
    officialTitle: 'Schedule of Adjustments line 20 • $4,000 per beneficiary',
    shortExplanation: 'Your contributions to a STABLE account, one row per beneficiary, with any amount above the limit from earlier years.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add beneficiary',
    fields: [
      { key: 'beneficiary', label: 'Beneficiary', kind: 'text' },
      { key: 'contributed', label: 'Contributed this year', kind: 'money' },
      { key: 'carryforward', label: 'Earlier contributions not yet deducted', kind: 'money' },
    ],
  },
  {
    key: 'oh-educator', section: 'adjustments', title: 'Ohio educator expenses',
    officialTitle: 'Schedule of Adjustments line 39 (2024: line 38)',
    shortExplanation: 'Classroom expenses of a K-12 Ohio teacher, counselor, principal or aide who worked at least 900 hours, not already deducted federally: $250 per educator for 2024, $300 from 2025.',
    ratingKey: 'adj-educator', size: 'sm', repeatable: true, addLabel: '+ Add educator',
    fields: [{ key: 'owner', label: 'Whose', kind: 'select', options: owner }, { key: 'amount', label: 'Expenses not deducted federally', kind: 'money' }],
  },
  {
    key: 'oh-medical', section: 'adjustments', title: 'Ohio medical and health care expenses',
    officialTitle: 'Schedule of Adjustments line 44 • Unreimbursed Medical Care Expenses Worksheet',
    shortExplanation: 'Health insurance premiums and medical care paid with after-tax money, not reimbursed. Premiums while not eligible for Medicare or employer coverage and long-term care premiums are deducted in full; other premiums and medical care above 7.5% of federal AGI.',
    ratingKey: 'itemized-medical', size: 'lg',
    fields: [
      { key: 'premiumsNotEligible', label: 'Line 1: dental, vision and health premiums while not eligible for Medicare or employer-paid coverage', kind: 'money' },
      { key: 'longTermCare', label: 'Line 2: long-term care insurance premiums', kind: 'money' },
      { key: 'premiumsEligible', label: 'Line 3: dental, vision and health premiums while eligible for Medicare or employer coverage', kind: 'money' },
      { key: 'medicalCare', label: 'Line 4: medical care (prescriptions, copays, doctor visits)', kind: 'money' },
    ],
  },
  {
    key: 'oh-msa', section: 'adjustments', title: 'Ohio medical savings account',
    officialTitle: 'Schedule of Adjustments line 45 (2024: line 44)',
    shortExplanation: 'Deposits into an Ohio medical savings account (not an HSA), up to the year\'s limit per taxpayer, and its earnings included in AGI.',
    ratingKey: 'adj-hsa', size: 'sm', repeatable: true, addLabel: '+ Add account',
    fields: [{ key: 'owner', label: 'Whose', kind: 'select', options: owner }, { key: 'contributions', label: 'Deposits', kind: 'money' }, { key: 'earnings', label: 'Earnings included in AGI', kind: 'money' }],
  },
  {
    key: 'oh-pregnancy-center', section: 'adjustments', title: 'Ohio pregnancy resource center contributions',
    officialTitle: 'Schedule of Adjustments line 25 (2025 on)',
    shortExplanation: 'Contributions to a qualifying pregnancy resource center (2025: made on or after September 30, 2025), up to $750 per contributor.',
    ratingKey: 'itemized-charity', size: 'sm',
    fields: [{ key: 'taxpayer', label: 'Contributed by taxpayer', kind: 'money' }, { key: 'spouse', label: 'Contributed by spouse', kind: 'money' }],
  },
  {
    key: 'oh-deductions', section: 'adjustments', title: 'Ohio other deductions',
    officialTitle: 'Schedule of Adjustments lines 14-46',
    shortExplanation: 'The other deductions from federal AGI, each on its line: military pay while stationed outside Ohio, Ohio public obligation interest, depreciation, and the rest. Social Security, refunds, U.S. interest and 1099-R benefits are deducted for you.',
    ratingKey: 'adj-student-loan', size: 'lg', repeatable: true, addLabel: '+ Add deduction',
    fields: [
      { key: 'line', label: 'Schedule of Adjustments line (2025 numbering)', kind: 'select', options: DEDUCTION_LINES },
      { key: 'owner', label: 'Whose (military pay)', kind: 'select', options: owner },
      { key: 'description', label: 'Description', kind: 'text' },
      { key: 'amount', label: 'Amount', kind: 'money' },
    ],
  },
  {
    key: 'oh-lump-sum', section: 'credits', title: 'Ohio lump sum credits',
    officialTitle: 'Schedule of Credits lines 3 and 5',
    shortExplanation: 'One-time credits for a total lump-sum distribution from a qualified plan. Taking the lump sum retirement credit ends the retirement income credit for this and later years; taking the lump sum distribution credit (65 or older) ends the senior citizen credit.',
    ratingKey: 'credits-age-blind', size: 'lg',
    fields: [
      { key: 'taxpayerRetirementCredit', label: 'Taxpayer: claim the lump sum retirement credit', kind: 'check' },
      { key: 'spouseRetirementCredit', label: 'Spouse: claim the lump sum retirement credit', kind: 'check' },
      { key: 'taxpayerDistributionCredit', label: 'Taxpayer (65+): claim the lump sum distribution credit', kind: 'check' },
      { key: 'spouseDistributionCredit', label: 'Spouse (65+): claim the lump sum distribution credit', kind: 'check' },
      { key: 'priorLumpSumRetirement', label: 'A lump sum retirement credit was taken in an earlier year', kind: 'check' },
      { key: 'priorLumpSumDistribution', label: 'A lump sum distribution credit was taken in an earlier year', kind: 'check' },
    ],
  },
  {
    key: 'oh-displaced-worker', section: 'credits', title: 'Ohio displaced worker training credit',
    officialTitle: 'Schedule of Credits line 7',
    shortExplanation: 'Job training paid in the 12 months after losing a job to a closing, move or abolished position, while working no more than 20 hours a week: 50% of the cost, up to $500 over the 12 months.',
    ratingKey: 'credits-aotc', size: 'sm', repeatable: true, addLabel: '+ Add person',
    fields: [
      { key: 'owner', label: 'Whose', kind: 'select', options: owner },
      { key: 'paid', label: 'Training paid this year, less reimbursements', kind: 'money' },
      { key: 'priorYearCredit', label: 'Credit taken last year for the same 12 months', kind: 'money' },
    ],
  },
  {
    key: 'oh-home-school', section: 'credits', title: 'Ohio home school expenses credit',
    officialTitle: 'Schedule of Credits line 14',
    shortExplanation: 'Books, supplies and software for a student home-schooled in Ohio (exempt from compulsory attendance): up to $250 per return for 2024, per student from 2025.',
    ratingKey: 'credits-children', size: 'sm', repeatable: true, addLabel: '+ Add student',
    fields: [{ key: 'student', label: 'Student', kind: 'text' }, { key: 'expenses', label: 'Educational expenses paid', kind: 'money' }],
  },
  {
    key: 'oh-credits', section: 'credits', title: 'Ohio donation and tuition credits',
    officialTitle: 'Schedule of Credits lines 8, 15, 16',
    shortExplanation: 'Campaign contributions to Ohio statewide or General Assembly candidates (through 2025), donations to scholarship granting organizations, and tuition paid to a chartered-exempt nonpublic K-12 school.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'campaignContributions', label: 'Line 8: contributions to Ohio candidates', kind: 'money' },
      { key: 'scholarshipTaxpayer', label: 'Line 15: scholarship granting organization donations by taxpayer', kind: 'money' },
      { key: 'scholarshipSpouse', label: 'Line 15: donations by spouse', kind: 'money' },
      { key: 'nonpublicTuition', label: 'Line 16: tuition paid to an eligible nonchartered, nonpublic school', kind: 'money' },
    ],
  },
  {
    key: 'oh-joint-filing', section: 'credits', title: 'Ohio joint filing credit: qualifying income',
    officialTitle: 'Schedule of Credits line 12',
    shortExplanation: 'Each spouse needs $500 of income other than interest, dividends, capital gains, rents and amounts deducted on the Schedule of Adjustments. It is figured from wages, retirement income and unemployment; enter the amounts to override.',
    ratingKey: 'credits-other-dependents', size: 'sm',
    fields: [{ key: 'taxpayerQualifying', label: 'Taxpayer qualifying income', kind: 'money' }, { key: 'spouseQualifying', label: 'Spouse qualifying income', kind: 'money' }],
  },
  {
    key: 'oh-certificate-credits', section: 'credits', title: 'Ohio certificate and carryforward credits',
    officialTitle: 'Schedule of Credits lines 17-35',
    shortExplanation: 'Nonrefundable credits granted by certificate or carried forward, each on its line, as the certificate or carryforward worksheet shows.',
    ratingKey: 'credits-other-dependents', size: 'lg', repeatable: true, addLabel: '+ Add credit',
    fields: [{ key: 'line', label: 'Schedule of Credits line (2025 numbering)', kind: 'select', options: CERTIFICATE_CREDITS }, { key: 'amount', label: 'Credit', kind: 'money' }],
  },
  {
    key: 'oh-refundable-credits', section: 'credits', title: 'Ohio refundable credits',
    officialTitle: 'Schedule of Credits lines 41-46',
    shortExplanation: 'Refundable credits: the pass-through entity credit from your Ohio IT K-1s, and the certificate credits.',
    ratingKey: 'credits-other-dependents', size: 'lg', repeatable: true, addLabel: '+ Add credit',
    fields: [{ key: 'line', label: 'Schedule of Credits line (2025 numbering)', kind: 'select', options: REFUNDABLE_CREDITS }, { key: 'amount', label: 'Credit', kind: 'money' }],
  },
  {
    key: 'oh-use-tax', section: 'credits', title: 'Ohio unpaid use tax',
    officialTitle: 'IT 1040 line 12 • Use Tax Worksheet',
    shortExplanation: 'Purchases on which Ohio sales tax was not collected (internet, catalog, out of state), at your county\'s rate.',
    ratingKey: 'credits-other-dependents', size: 'sm',
    fields: [
      { key: 'purchases', label: 'Purchases on which you owe use tax', kind: 'money' },
      { key: 'county', label: 'County', kind: 'select', options: Object.keys(USE_TAX_2025).map(c => [c, c] as [string, string]) },
    ],
  },
  {
    ...paymentsPanel('OH'),
    title: 'Ohio estimated and other payments',
    officialTitle: 'IT 1040 lines 15, 24 and 25 (2024: 15, 25 and 26)',
    fields: [
      ...(paymentsPanel('OH').fields || []),
      { key: 'creditForward', label: 'Part of the overpayment to carry forward to next year', kind: 'money' },
      { key: 'donations', label: 'Part of the overpayment to donate', kind: 'money' },
    ],
  },
];

export const OH: StateModule<OhYearRules> = {
  code: 'OH',
  name: 'Ohio',
  forms: { resident: 'Form IT 1040', nonresident: 'Form IT 1040 (Schedule IT NRC)' },
  years: OH_RULES,
  computeResident: computeOh,
  partYear: { method: 'income_ratio', form: 'Form IT 1040 with Schedule IT NRC (part-year resident)', compute: computeOhPartYear },
  nonresident: { method: 'income_ratio', form: 'Form IT 1040 with Schedule IT NRC (nonresident)', compute: (ctx, rules) => computeOh(ctx, rules, ctx.nonresident!) },
  otherStateCredit: { form: 'Schedule IT RC', compute: (ctx, _rules, home) => ohItRc(ctx, home) },
  // Not used while `nonresident` is set. The old table's nonresident tax: income sourced to
  // Ohio less $2,400 ($4,800 joint and qualifying surviving spouse), on 0% to $26,050, 2.75% to $100,000, 3.5% above
  // (head of household thresholds x 1.4), with no base amount.
  legacyNonresidentTax: (sourced, status, _rules) => {
    const deduction = status === 'married_joint' || status === 'qualifying_surviving_spouse' ? 4800 : 2400;
    const taxable = Math.max(0, sourced - deduction);
    const m = status === 'head_of_household' ? 1.4 : 1;
    const brackets = [
      { rate: 0, min: 0, max: Math.round(26050 * m) },
      { rate: 0.0275, min: Math.round(26050 * m), max: Math.round(100000 * m) },
      { rate: 0.035, min: Math.round(100000 * m), max: Infinity },
    ];
    return { taxable, tax: r2(bracketTax(taxable, brackets)), deduction };
  },
  treatmentOfFederalLossAmounts: {
    // R.C. 5747.01(A) starts from federal adjusted gross income; booklet: "Ohio does not have its own net operating
    // loss (NOL)". Schedule IT NOL is for carrybacks.
    netOperatingLoss: { kind: 'follows_federal' },
  },
  // Booklet, "Who Must File" (2024 and 2025): "A full-year nonresident living in Indiana, Kentucky, Michigan,
  // Pennsylvania, or West Virginia does not have to file if the nonresident's only Ohio-sourced income is wages"; IT RC:
  // an Ohio resident's wages earned in those states are not taxed there. Wages only.
  reciprocalWith: ['IN', 'KY', 'MI', 'PA', 'WV'],
  panels: PANELS,
};
