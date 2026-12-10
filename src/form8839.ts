/**
 * Form 8839, Qualified Adoption Expenses (2024, 2025 and 2026 forms and instructions), for each eligible child.
 *
 * Part II, the adoption credit. Line 2 the maximum per child ($16,810 / $17,280 / $17,670), or the filer's share when
 * another person (other than a joint-return spouse) also paid expenses for the child; line 3 the amounts on lines 3 and
 * 6 of the last Form 8839 filed for the child; line 4 = 2 - 3; line 5 the qualified adoption expenses (for a U.S. child
 * with special needs whose adoption became final this year, the maximum less line 3, whatever was paid; a foreign
 * child's expenses count only once the adoption is final); line 6 the smaller of 4 and 5. Lines 7-10: the phase-out,
 * modified AGI over $252,150 / $259,190 / $265,080 divided by $40,000 (three decimal places, at most 1.000). From 2025
 * line 11b takes up to $5,000 / $5,120 of each child's line 11a as the refundable credit (line 13, Form 1040 line 30);
 * the rest (line 14) with the carryforward from earlier years (line 15) is the nonrefundable credit, limited by the
 * Credit Limit Worksheet (Schedule 3 line 6c). 2024 has no refundable part: line 12 is the credit before the limit.
 *
 * Part III, employer-provided adoption benefits (W-2 box 12 code T). Line 19 the maximum per child; line 20 the amounts
 * on lines 20 and 24 of the last Form 8839 filed for the child; line 21 = 19 - 20; line 22 this year's benefits for the
 * child; line 24 the smaller of 21 and 22 (for a child with special needs whose adoption became final this year, line
 * 21 when the employer has a qualified adoption assistance program; a foreign child's benefits are not excluded until
 * the adoption is final); lines 25-28 the same phase-out on the line 25 modified AGI; line 29 the excluded benefits;
 * line 31 = line 23 - line 30, which is Form 1040 line 1f (negative when more is excluded than was received).
 */
import { AdoptionChild, TaxYear } from './types.js';

const r2 = (n: number) => Math.round(n * 100) / 100;
const pos = (v: unknown) => Math.max(0, Number(v) || 0);

export interface Form8839Params {
  maxPerChild: number;
  refundableMaxPerChild: number;
  phaseoutStart: number;
}

/** Form 8839 lines 8 and 26 (the start of the phase-out); the range is $40,000 in every year. */
export const FORM_8839_PHASEOUT_START: Record<TaxYear, number> = { 2024: 252150, 2025: 259190, 2026: 265080 };
export const FORM_8839_PHASEOUT_RANGE = 40000;

export interface Form8839ChildLines {
  id: number;
  name: string;
  /** Part II lines 2-6, 10, 11a and 11b (2024: line 11 is 11a, no 11b). */
  partII: Record<string, number>;
  /** Part III lines 19-22, 24, 28 and 29. */
  partIII: Record<string, number>;
}

export interface Form8839Result {
  children: Form8839ChildLines[];
  /** Part II: line 7 (modified AGI), 8, 9 (the fraction), 11c, 12, 13, 14, 15, 16, 17, 18 (2024: lines 12-16). */
  partII: Record<string, number>;
  /** Part III: line 23, 25, 26, 27, 30 and 31. */
  partIII: Record<string, number>;
  refundableCredit: number;
  /** Credit before the Credit Limit Worksheet (2025+: line 16; 2024: line 14). */
  nonrefundableBeforeLimit: number;
  /** Form 1040 line 1f. */
  taxableBenefits: number;
  notes: string[];
}

/** Line 9 / line 27: rounded to three decimal places, at most 1.000. */
function phaseoutFraction(magi: number, start: number): { over: number; fraction: number } {
  const over = r2(Math.max(0, magi - start));
  return { over, fraction: over > 0 ? Math.min(1, Math.round((over / FORM_8839_PHASEOUT_RANGE) * 1000) / 1000) : 0 };
}

const finalBy = (c: AdoptionChild, year: number) => (Number(c.adoptionFinalYear) || 0) > 0 && Number(c.adoptionFinalYear) <= year;
const finalThisYear = (c: AdoptionChild, year: number) => Number(c.adoptionFinalYear) === year;

/** Part III only (it feeds Form 1040 line 1f, before AGI). `magi` is the line 25 worksheet amount. */
export function form8839PartIII(children: AdoptionChild[], year: TaxYear, params: Form8839Params, magi: number) {
  const p = phaseoutFraction(magi, params.phaseoutStart);
  const lines = children.map(c => {
    const L: Record<string, number> = {};
    L['19'] = c.limitShare !== undefined && c.limitShare !== null && String(c.limitShare) !== '' ? Math.min(params.maxPerChild, pos(c.limitShare)) : params.maxPerChild;
    L['20'] = pos(c.priorYearBenefits);
    L['21'] = r2(Math.max(0, L['19'] - L['20']));
    L['22'] = pos(c.employerBenefits);
    if (c.foreignChild && !finalBy(c, year)) L['24'] = 0;
    else if (c.specialNeeds && !c.foreignChild && finalThisYear(c, year) && c.employerHasQualifiedProgram) L['24'] = L['21'];
    else L['24'] = Math.min(L['21'], L['22']);
    L['28'] = r2(L['24'] * p.fraction);
    L['29'] = r2(L['24'] - L['28']);
    return L;
  });
  const line23 = r2(lines.reduce((t, L) => t + L['22'], 0));
  const line30 = r2(lines.reduce((t, L) => t + L['29'], 0));
  return { lines, partIII: { '23': line23, '25': r2(magi), '26': p.over, '27': p.fraction, '30': line30, '31': r2(line23 - line30) } };
}

export function computeForm8839(input: {
  year: TaxYear;
  children: AdoptionChild[];
  params: Form8839Params;
  /** Part II line 7: Form 1040 line 11 plus the Form 2555 exclusions. */
  creditMagi: number;
  /** Part III line 25 (the MAGI worksheet). */
  benefitsMagi: number;
  /** Line 15 (2024: line 13): the credit carried forward from earlier years. */
  carryforward: number;
}): Form8839Result {
  const { year, children, params } = input;
  const notes: string[] = [];
  const p = phaseoutFraction(input.creditMagi, params.phaseoutStart);
  const refundable = year >= 2025 ? params.refundableMaxPerChild : 0;
  const partIIIResult = form8839PartIII(children, year, params, input.benefitsMagi);
  const out: Form8839ChildLines[] = children.map((c, i) => {
    const L: Record<string, number> = {};
    L['2'] = c.limitShare !== undefined && c.limitShare !== null && String(c.limitShare) !== '' ? Math.min(params.maxPerChild, pos(c.limitShare)) : params.maxPerChild;
    L['3'] = pos(c.priorYearCreditAmounts);
    L['4'] = r2(Math.max(0, L['2'] - L['3']));
    if (c.foreignChild && !finalBy(c, year)) {
      L['5'] = 0;
      if (pos(c.qualifiedExpenses) > 0) notes.push(`Form 8839: the adoption of ${c.name || `child ${i + 1}`} (a foreign child) is not final, so the expenses can't be used this year.`);
    } else if (c.specialNeeds && !c.foreignChild && finalThisYear(c, year)) {
      L['5'] = r2(Math.max(0, params.maxPerChild - L['3']));
    } else {
      L['5'] = pos(c.qualifiedExpenses);
    }
    L['6'] = Math.min(L['4'], L['5']);
    L['10'] = r2(L['6'] * p.fraction);
    L['11a'] = r2(L['6'] - L['10']);
    if (year >= 2025) L['11b'] = Math.min(L['11a'], refundable);
    return { id: c.id, name: c.name || `Child ${i + 1}`, partII: L, partIII: partIIIResult.lines[i] };
  });
  if (children.length > 3) notes.push('Form 8839: more than three children; attach a statement or another Form 8839 with the same lines.');
  const sum = (k: string) => r2(out.reduce((t, c) => t + (c.partII[k] || 0), 0));
  const II: Record<string, number> = { '7': r2(input.creditMagi), '8': p.over, '9': p.fraction };
  let refundableCredit = 0;
  let beforeLimit: number;
  if (year >= 2025) {
    II['11c'] = sum('11b');
    II['12'] = sum('11a');
    II['13'] = II['11c'];
    II['14'] = r2(Math.max(0, II['12'] - II['13']));
    II['15'] = pos(input.carryforward);
    II['16'] = r2(II['14'] + II['15']);
    refundableCredit = II['13'];
    beforeLimit = II['16'];
  } else {
    II['12'] = sum('11a');
    II['13'] = pos(input.carryforward);
    II['14'] = r2(II['12'] + II['13']);
    beforeLimit = II['14'];
  }
  if (partIIIResult.partIII['31'] < 0) notes.push('Form 8839 line 31 is negative (a child with special needs): the excluded benefits are more than those received, and line 1f is negative.');
  return {
    children: out, partII: II, partIII: partIIIResult.partIII, refundableCredit, nonrefundableBeforeLimit: beforeLimit,
    taxableBenefits: partIIIResult.partIII['31'], notes,
  };
}
