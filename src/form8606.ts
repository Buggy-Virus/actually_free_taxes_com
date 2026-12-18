/**
 * Form 8606, Nondeductible IRAs (WP-F8): Part I (nondeductible contributions and distributions from traditional IRAs),
 * Part II (conversions to Roth IRAs) and Part III (distributions from Roth IRAs), one form for each spouse.
 *
 * Sources read 2026-12-18:
 * - Form 8606 for 2024 (https://www.irs.gov/pub/irs-prior/f8606--2024.pdf), 2025 (irs-prior/f8606--2025.pdf) and the
 *   final 2026 form (https://www.irs.gov/pub/irs-pdf/f8606.pdf, created 4/21/26): the same lines 1 to 25c each year.
 * - Instructions for Form 8606 for 2024 (irs-prior/i8606--2024.pdf), 2025 (irs-prior/i8606--2025.pdf) and the 2026 draft
 *   (https://www.irs.gov/pub/irs-dft/i8606--dft.pdf, Sep 21, 2026): lines 1, 2, 4, 6, 7, 8, 14, 16, 17, 19, 20, 22 and 24.
 * - Pub. 590-B for 2024 (irs-prior/p590b--2024.pdf) and 2025 (irs-pdf/p590b.pdf), Worksheet 1-1 and "Reporting your
 *   nontaxable distribution on Form 8606" (steps 1 to 8), with the Rose Green example.
 *
 * Line 1 is the IRA deduction worksheet's nondeductible amount (Pub. 590-A Worksheet 1-2 line 8: the smaller of the
 * contributions and the compensation limit, less the deduction), so a contribution is entered once, on the IRA row.
 *
 * When the person made traditional IRA contributions for the year that may not be fully deductible (a phase-out range
 * applies) and also took a distribution or converted, the Form 8606 line 7 caution sends the return to Pub. 590-B
 * Worksheet 1-1 first: its taxable amount (line 9) is the one in modified AGI for the IRA deduction. Then, after the
 * deduction gives line 1, step 4 completes Form 8606 lines 6 to 15c when line 5 is less than worksheet line 8, and
 * otherwise steps 6 to 8 carry the worksheet's figures (lines 13, 14, 15a, 17 and 18).
 */
import type { TaxYear, PersonRole, Form8606Facts } from './types.js';

const r2 = (n: number) => Math.round(n * 100) / 100;
const pos = (v: unknown) => Math.max(0, Number(v) || 0);
/** Lines 10 and Worksheet 1-1 line 7: "a decimal rounded to at least 3 places", not more than 1.000. Three places used. */
const ratio = (numerator: number, denominator: number) => denominator > 0 ? Math.min(1, Math.round(numerator / denominator * 1000) / 1000) : 1;

/** Line 20: "Do not enter more than $10,000 reduced by the total of all your prior qualified first-time homebuyer distributions". */
export const FIRST_TIME_HOMEBUYER_LIMIT = 10000;

/** One Form 1099-R's share of lines 7, 8 and 19. */
export interface Form8606DistributionRow {
  id: number;
  /** Line 7: traditional IRA distributions not rolled over, not converted and not QCDs. */
  traditional: number;
  /** Line 8: the part converted to a Roth IRA. */
  converted: number;
  /** Line 19: nonqualified Roth IRA distributions not rolled over. */
  roth: number;
}

export interface Form8606Input {
  year: TaxYear;
  owner: PersonRole;
  facts?: Form8606Facts;
  /** Line 1. */
  nondeductibleContributions: number;
  /** Worksheet 1-1 line 2: all traditional IRA contributions for the year, deductible or not. */
  traditionalContributionsThisYear: number;
  /** Added to line 22: this year's regular Roth IRA contributions. */
  rothContributionsThisYear: number;
  /** The person's IRA deduction has a phase-out range (covered by a plan, or the spouse is). */
  phaseoutApplies: boolean;
  /** QCDs from the person's traditional IRAs this year (Worksheet 1-1 line 5 includes them). */
  qualifiedCharitableDistributions: number;
  rows: Form8606DistributionRow[];
}

export interface Form8606Result {
  owner: PersonRole;
  lines: Record<string, number>;
  /** Pub. 590-B Worksheet 1-1 lines 1 to 11, when it was used. */
  worksheet11?: Record<string, number>;
  /** Line 15c, Form 1040 line 4b. */
  traditionalTaxable: number;
  /** Line 18, Form 1040 line 4b. */
  conversionTaxable: number;
  /** Line 25c, Form 1040 line 4b. */
  rothTaxable: number;
  /** The taxable traditional IRA amount in modified AGI for the IRA deduction (Worksheet 1-1 line 9 when used). */
  taxableForIraModifiedAgi: number;
  /** Whether Part I and II replace the Forms 1099-R box 2a amounts (they need line 6), and Part III likewise. */
  figuresTraditional: boolean;
  figuresRoth: boolean;
  /** The taxable amount of each Form 1099-R in lines 7, 8 and 19, by its id (the lines' taxable totals shared in proportion). */
  rowTaxable: Record<number, number>;
  /** The same for modified AGI for the IRA deduction: Worksheet 1-1 lines 11 and 10 shared when the worksheet was used. */
  modifiedAgiRowTaxable: Record<number, number>;
  notes: string[];
}

/** Shares `total` over the rows in proportion to `part`, the last row taking the cents left over. */
function share(total: number, rows: Form8606DistributionRow[], part: (r: Form8606DistributionRow) => number, into: Record<number, number>) {
  const base = rows.reduce((t, r) => t + part(r), 0);
  const used = rows.filter(r => part(r) > 0);
  let left = r2(total);
  used.forEach((r, i) => {
    const amount = i === used.length - 1 ? left : r2(total * part(r) / base);
    into[r.id] = r2((into[r.id] || 0) + amount);
    left = r2(left - amount);
  });
}

export function computeForm8606(input: Form8606Input): Form8606Result {
  const L: Record<string, number> = {};
  const notes: string[] = [];
  const facts = input.facts;
  const line7 = r2(input.rows.reduce((t, r) => t + r.traditional, 0));
  const line8 = r2(input.rows.reduce((t, r) => t + r.converted, 0));
  const line19 = r2(input.rows.reduce((t, r) => t + r.roth, 0));
  const hasTraditionalOut = line7 > 0 || line8 > 0;

  // Part I.
  L['1'] = r2(pos(input.nondeductibleContributions));
  L['2'] = r2(pos(facts?.traditionalBasisBeforeThisYear));
  L['3'] = r2(L['1'] + L['2']);
  let figuresTraditional = false;
  let worksheet11: Record<string, number> | undefined;
  let taxableForIraModifiedAgi = 0;
  if (!hasTraditionalOut) {
    // "In 2025, did you take a distribution ... or make a Roth IRA conversion? No: Enter the amount from line 3 on line 14."
    L['14'] = L['3'];
  } else if (!facts) {
    notes.push('Form 8606: the traditional IRA distributions keep their Form 1099-R box 2a amounts. Enter the year-end value of your traditional IRAs (line 6) in the Form 8606 panel to figure the nontaxable part.');
  } else {
    figuresTraditional = true;
    L['4'] = r2(Math.min(L['1'], pos(facts.nondeductibleContributionsMadeNextYear)));
    L['5'] = r2(L['3'] - L['4']);
    const value = r2(pos(facts.traditionalIraValueAtYearEnd));
    const useWorksheet = input.phaseoutApplies && input.traditionalContributionsThisYear > 0;
    if (useWorksheet && input.qualifiedCharitableDistributions > 0) {
      notes.push('Pub. 590-B Worksheet 1-1 with a qualified charitable distribution in the same year is not built: Form 8606 lines 6 to 15c are used.');
    }
    if (useWorksheet && input.qualifiedCharitableDistributions === 0) {
      const W: Record<string, number> = {};
      W['1'] = L['2'];
      W['2'] = r2(pos(input.traditionalContributionsThisYear));
      W['3'] = r2(W['1'] + W['2']);
      W['4'] = value;
      W['5'] = r2(line7 + line8);
      W['6'] = r2(W['4'] + W['5']);
      W['7'] = ratio(W['3'], W['6']);
      W['8'] = r2(W['5'] * W['7']);
      W['9'] = r2(W['5'] - W['8']);
      // Note under the worksheet: line 10 is line 9 times the converted amount divided by line 5.
      W['10'] = line8 > 0 ? r2(W['9'] * line8 / W['5']) : 0;
      W['11'] = r2(W['9'] - W['10']);
      worksheet11 = W;
      taxableForIraModifiedAgi = W['9'];
    }
    if (worksheet11 && L['5'] >= worksheet11['8']) {
      // Steps 5 to 8: lines 6 to 12 are left blank; line 13 is worksheet line 8, line 15a worksheet line 11 (line 9
      // without a conversion), and line 18 worksheet line 10, so line 17 is line 16 less worksheet line 10.
      const W = worksheet11;
      L['13'] = W['8'];
      L['14'] = r2(L['3'] - L['13']);
      L['15a'] = W['11'];
      if (line8 > 0) {
        L['16'] = line8;
        L['18'] = W['10'];
        L['17'] = r2(L['16'] - L['18']);
      }
    } else {
      L['6'] = value;
      L['7'] = line7;
      L['8'] = line8;
      L['9'] = r2(L['6'] + L['7'] + L['8']);
      L['10'] = ratio(L['5'], L['9']);
      L['11'] = r2(L['8'] * L['10']);
      L['12'] = r2(L['7'] * L['10']);
      L['13'] = r2(L['11'] + L['12']);
      L['14'] = r2(L['3'] - L['13']);
      L['15a'] = r2(L['7'] - L['12']);
      if (line8 > 0) {
        L['16'] = L['8'];
        L['17'] = L['11'];
        L['18'] = r2(Math.max(0, L['16'] - L['17']));
      }
      if (!worksheet11) taxableForIraModifiedAgi = r2(L['15a'] + (L['18'] || 0));
    }
    // Line 15b (qualified disaster distributions, Form 8915-F) is not built; the Line 15c Worksheet repayments neither.
    L['15b'] = 0;
    L['15c'] = r2(Math.max(0, L['15a'] - L['15b']));
  }

  // Part III.
  let figuresRoth = false;
  if (line19 > 0 && !facts) {
    notes.push('Form 8606 Part III: the Roth IRA distributions keep their Form 1099-R box 2a amounts. Enter your Roth IRA basis in the Form 8606 panel to figure the taxable part.');
  } else if (line19 > 0 && facts) {
    figuresRoth = true;
    L['19'] = line19;
    L['20'] = r2(Math.min(pos(facts.firstTimeHomebuyerExpenses), Math.max(0, FIRST_TIME_HOMEBUYER_LIMIT - pos(facts.priorFirstTimeHomebuyerDistributions))));
    L['21'] = r2(Math.max(0, L['19'] - L['20']));
    L['22'] = r2(pos(facts.rothContributionBasisBeforeThisYear) + pos(input.rothContributionsThisYear));
    if (L['21'] > 0) {
      L['23'] = r2(Math.max(0, L['21'] - L['22']));
      if (L['23'] > 0) {
        // Line 24: earlier conversions and rollovers, plus this year's line 16 ("line 16 of your 2001 through 2025 Forms 8606").
        L['24'] = r2(pos(facts.rothConversionBasisBeforeThisYear) + (L['16'] || line8));
        L['25a'] = r2(Math.max(0, L['23'] - L['24']));
        L['25b'] = 0;
        L['25c'] = L['25a'];
      }
    }
  }

  const rowTaxable: Record<number, number> = {};
  if (figuresTraditional) {
    share(L['15c'], input.rows, r => r.traditional, rowTaxable);
    share(L['18'] || 0, input.rows, r => r.converted, rowTaxable);
  }
  if (figuresRoth) share(L['25c'] || 0, input.rows, r => r.roth, rowTaxable);
  let modifiedAgiRowTaxable = rowTaxable;
  if (worksheet11) {
    modifiedAgiRowTaxable = {};
    share(worksheet11['11'], input.rows, r => r.traditional, modifiedAgiRowTaxable);
    share(worksheet11['10'], input.rows, r => r.converted, modifiedAgiRowTaxable);
    if (figuresRoth) share(L['25c'] || 0, input.rows, r => r.roth, modifiedAgiRowTaxable);
  }

  return {
    owner: input.owner,
    lines: L,
    worksheet11,
    traditionalTaxable: figuresTraditional ? L['15c'] : 0,
    conversionTaxable: figuresTraditional ? (L['18'] || 0) : 0,
    rothTaxable: figuresRoth ? (L['25c'] || 0) : 0,
    taxableForIraModifiedAgi,
    figuresTraditional,
    figuresRoth,
    rowTaxable,
    modifiedAgiRowTaxable,
    notes,
  };
}
