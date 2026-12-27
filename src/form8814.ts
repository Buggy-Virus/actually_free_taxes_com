/**
 * Form 8814, Parents' Election To Report Child's Interest and Dividends (WP-F8): one form per child, Part I (the child's
 * interest and dividends, the base amount, the qualified dividend and capital gain distribution shares of line 6, and
 * line 12 to Schedule 1 line 8z) and Part II (10% of the amount over the part not taxed, up to the cap, to Form 1040
 * line 16 with box 1 checked).
 *
 * Sources, read 2026-12-24: Form 8814 and its instructions for 2024 (irs-prior/f8814--2024, i8814--2024) and 2025
 * (irs-pdf/f8814, i8814), the 2026 draft form (created 4/28/26) and draft instructions (the 2025 amounts are printed
 * again for 2026), and Pub. 596 (2026) Worksheets 1 and 2 for the EIC investment income.
 *
 * Who can elect (instructions, Purpose of Form): the child was under 19 (under 24 if a full-time student) at the end of
 * the year, had only interest and dividends (capital gain distributions and Alaska Permanent Fund dividends included),
 * had gross income under $13,000 (2024) / $13,500, must file, does not file jointly, and had no estimated tax payments or
 * withholding. Which parent may elect is the filer's own answer; it is not tested here.
 *
 * Not modeled: amounts received as a nominee and the accrued interest, ABP and OID adjustments on line 1a (enter the
 * net amounts), section 1202 gain distributions, and Schedule B Part III for a child's foreign account.
 */
import type { TaxYear, Form8814Child } from './types.js';

const r2 = (n: number) => Math.round(n * 100) / 100;
const amount = (v: unknown) => Math.max(0, Number(v) || 0);
/** "Enter the result as a decimal (rounded to at least three places)": three places. */
const decimal3 = (n: number) => Math.round(n * 1000) / 1000;

/** Line 5 base amount, line 13 amount not taxed, the line 15 cap and the line 4 gross income limit, by year. */
export const FORM_8814_AMOUNTS: Record<TaxYear, { baseAmount: number; amountNotTaxed: number; maximumTax: number; grossIncomeLimit: number }> = {
  2024: { baseAmount: 2600, amountNotTaxed: 1300, maximumTax: 130, grossIncomeLimit: 13000 },
  2025: { baseAmount: 2700, amountNotTaxed: 1350, maximumTax: 135, grossIncomeLimit: 13500 },
  2026: { baseAmount: 2700, amountNotTaxed: 1350, maximumTax: 135, grossIncomeLimit: 13500 },
};

export interface Form8814ChildResult {
  id: number;
  childName: string;
  /** False when the child can't be included (the reason is in notes); such a child must file a return. */
  eligible: boolean;
  /** Lines 1a-15 ('1a', '1b', '2a', '2b', '3', '4'...'15'). */
  lines: Record<string, number>;
  /** The parts of line 10 that are unrecaptured section 1250 gain and 28% rate gain (Schedule D lines 19 and 18
   * worksheets): line 10 times the child's part of line 3 that is that gain. */
  unrecaptured1250OnLine10: number;
  collectiblesOnLine10: number;
  /** Pub. 596 Worksheet 2 line 10 (line 12 less its Alaska Permanent Fund dividend part), for EIC Worksheet 1 line 4. */
  eicInvestmentIncomeFromLine12: number;
}

export interface Form8814Result {
  children: Form8814ChildResult[];
  /** Line 9 total: on Form 1040 lines 3a and 3b. */
  qualifiedDividends: number;
  /** Line 10 total: on Schedule D line 13 (or Form 1040 line 7a). */
  capitalGainDistributions: number;
  unrecaptured1250: number;
  collectibles: number;
  /** Line 12 total: on Schedule 1 line 8z ("Form 8814"). */
  otherIncome: number;
  /** Line 15 total: added to Form 1040 line 16 with box 1 checked. */
  tax: number;
  /** Line 1b total (EIC Worksheet 1 line 2). */
  taxExemptInterest: number;
  /** EIC Worksheet 1 line 4. */
  eicInvestmentIncome: number;
  /** Form 1040 boxes: line 3c (child's dividends included), line 7b (includes child's capital gain) and line 16 box 1. */
  form1040Boxes: { line3c: boolean; line7b: boolean; line16Box1: boolean };
  notes: string[];
}

/** Age at the end of the year: a person is a year older the day before a birthday, so a January 1 birthday counts the
 * year before (the instructions: born January 1, 2007 is 19 at the end of 2025). */
function ageAtYearEnd(dateOfBirth: string | undefined, year: number): number | undefined {
  if (!dateOfBirth || !/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth)) return undefined;
  const [by, bm, bd] = dateOfBirth.split('-').map(Number);
  return year - by + (bm === 1 && bd === 1 ? 1 : 0);
}

export function computeForm8814(year: TaxYear, rows: Form8814Child[]): Form8814Result {
  const A = FORM_8814_AMOUNTS[year];
  const notes: string[] = [];
  const res: Form8814Result = { children: [], qualifiedDividends: 0, capitalGainDistributions: 0, unrecaptured1250: 0, collectibles: 0, otherIncome: 0, tax: 0, taxExemptInterest: 0, eicInvestmentIncome: 0, form1040Boxes: { line3c: false, line7b: false, line16Box1: false }, notes };
  rows.forEach((row, i) => {
    const name = String(row.childName || `child ${i + 1}`);
    const L: Record<string, number> = {};
    L['1a'] = r2(amount(row.taxableInterest));
    L['1b'] = r2(amount(row.taxExemptInterest));
    L['2a'] = r2(amount(row.ordinaryDividends));
    L['2b'] = r2(Math.min(L['2a'], amount(row.qualifiedDividends)));
    L[3] = r2(amount(row.capitalGainDistributions));
    L[4] = r2(L['1a'] + L['2a'] + L[3]);
    const child: Form8814ChildResult = { id: Number(row.id) || i + 1, childName: name, eligible: true, lines: L, unrecaptured1250OnLine10: 0, collectiblesOnLine10: 0, eicInvestmentIncomeFromLine12: 0 };
    res.children.push(child);
    const age = ageAtYearEnd(row.dateOfBirth, year);
    const reasons: string[] = [];
    if (age !== undefined && (age >= 24 || (age >= 19 && !row.fullTimeStudent))) reasons.push(`the child was ${age} at the end of the year${age < 24 ? ' and not a full-time student' : ''}`);
    if (L[4] >= A.grossIncomeLimit) reasons.push(`line 4 is ${A.grossIncomeLimit.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 0, maximumFractionDigits: 0 })} or more`);
    if (row.hadOtherIncomeWithholdingOrEstimatedPayments) reasons.push('the child had other income, withholding or estimated tax payments');
    if (reasons.length) {
      child.eligible = false;
      notes.push(`Form 8814 (${name}): the election is not available (${reasons.join('; ')}); the child must file their own return. The child's income is left off this return.`);
      return;
    }
    if (age === undefined) notes.push(`Form 8814 (${name}): no date of birth entered; the child is taken to meet the age test (under 19, or under 24 if a full-time student).`);
    // Part I. "If the total is $2,700 or less, skip lines 5 through 12 and go to line 13."
    if (L[4] > A.baseAmount) {
      L[5] = A.baseAmount;
      L[6] = r2(L[4] - L[5]);
      if (L['2b'] <= 0 && L[3] <= 0) {
        L[11] = 0;
      } else {
        L[7] = decimal3(L['2b'] / L[4]);
        L[8] = decimal3(L[3] / L[4]);
        L[9] = r2(L[6] * L[7]);
        L[10] = r2(L[6] * L[8]);
        L[11] = r2(L[9] + L[10]);
      }
      L[12] = r2(L[6] - L[11]);
    }
    // Part II.
    L[13] = A.amountNotTaxed;
    L[14] = r2(Math.max(0, L[4] - L[13]));
    L[15] = L[14] < A.amountNotTaxed ? r2(L[14] * 0.10) : A.maximumTax;
    const line10 = L[10] || 0;
    if (line10 > 0 && L[3] > 0) {
      child.unrecaptured1250OnLine10 = r2(line10 * Math.min(1, amount(row.capitalGainDistributionsUnrecaptured1250) / L[3]));
      child.collectiblesOnLine10 = r2(line10 * Math.min(1, amount(row.capitalGainDistributionsCollectibles) / L[3]));
    }
    // Pub. 596 Worksheet 2: the Alaska Permanent Fund dividend's share of line 12 is not investment income.
    const line12 = L[12] || 0;
    const apf = amount(row.alaskaPermanentFundDividend);
    if (apf > 0 && line12 > 0) {
      const base = L['2a'] - L['2b'] + L['1a'];
      const share = base > 0 ? decimal3(apf / base) : 0;
      child.eicInvestmentIncomeFromLine12 = r2(line12 - r2(share * line12));
    } else child.eicInvestmentIncomeFromLine12 = line12;
    res.qualifiedDividends = r2(res.qualifiedDividends + (L[9] || 0));
    res.capitalGainDistributions = r2(res.capitalGainDistributions + line10);
    res.unrecaptured1250 = r2(res.unrecaptured1250 + child.unrecaptured1250OnLine10);
    res.collectibles = r2(res.collectibles + child.collectiblesOnLine10);
    res.otherIncome = r2(res.otherIncome + line12);
    res.tax = r2(res.tax + L[15]);
    res.taxExemptInterest = r2(res.taxExemptInterest + L['1b']);
    res.eicInvestmentIncome = r2(res.eicInvestmentIncome + child.eicInvestmentIncomeFromLine12);
  });
  res.form1040Boxes = { line3c: res.qualifiedDividends > 0, line7b: res.capitalGainDistributions > 0, line16Box1: res.children.some(c => c.eligible) };
  return res;
}
