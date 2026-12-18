/**
 * Form 5329, Additional Taxes on Qualified Plans (Including IRAs) and Other Tax-Favored Accounts (WP-F8), one form for
 * each spouse who owes a tax.
 *
 * Sources read 2026-12-18:
 * - Form 5329 for 2024 (https://www.irs.gov/pub/irs-prior/f5329--2024.pdf), 2025 (irs-prior/f5329--2025.pdf) and 2026
 *   (https://www.irs.gov/pub/irs-pdf/f5329.pdf), and the instructions for 2024 (irs-prior/i5329--2024.pdf), 2025
 *   (irs-prior/i5329--2025.pdf) and 2026 (irs-pdf/i5329.pdf, final). Parts I-IX are the same each year; 2026 adds
 *   exception 24 (qualified long-term care distributions), Part X (excess contributions to Trump accounts) and Part XI
 *   (earnings on excess contributions distributed from them), and sends Parts I, II and XI to Schedule 2 line 5 and
 *   Parts III-X to line 18 (2024 and 2025: everything on line 8).
 * - Notice 2024-55 (emergency personal expense distributions: the lesser of $1,000 a year or the balance over $1,000;
 *   domestic abuse victim distributions: the lesser of $10,000 indexed or 50% of the vested balance), Notice 2024-80
 *   (2025: $10,300; the long-term care limit $2,600 for distributions after December 29, 2025), Notice 2025-67 (2026:
 *   $10,500; long-term care $2,600), Notice 2026-33 (long-term care: the lesser of the premiums, 10% of the vested
 *   balance and $2,600).
 *
 * Part I takes line 1 from the person's Forms 1099-R with code 1, J or S (the taxable amount, which for code J is the
 * Form 8606 line 25c share) plus the Form 8606 line 20 first-time homebuyer amount (also on line 2 as exception 09), and
 * line 2 from the exception number and amount entered on each Form 1099-R, checked against the conditions and limits
 * below. Code S is a SIMPLE IRA distribution in the first two years: 25% instead of 10%. Parts II to XI need the
 * person's Form 5329 row; without it an excess contribution is only noted.
 */
import type { TaxYear, PersonRole, Form5329Facts } from './types.js';

const r2 = (n: number) => Math.round(n * 100) / 100;
const pos = (v: unknown) => Math.max(0, Number(v) || 0);

/** Line 2 exception numbers for each year (2026 adds 24). */
export const EARLY_DISTRIBUTION_EXCEPTIONS: Record<TaxYear, string[]> = {
  2024: Array.from({ length: 23 }, (_, i) => String(i + 1).padStart(2, '0')),
  2025: Array.from({ length: 23 }, (_, i) => String(i + 1).padStart(2, '0')),
  2026: Array.from({ length: 24 }, (_, i) => String(i + 1).padStart(2, '0')),
};
/** "Doesn't apply to IRAs": 01 (separation from service at 55), 06 (QDRO), 24 (long-term care, defined contribution plans). */
const NOT_FOR_IRAS = ['01', '06', '24'];
/** IRA distributions only: 07 (health insurance while unemployed), 08 (higher education), 09 (first home). */
const IRAS_ONLY = ['07', '08', '09'];
/** Exception 09: "up to $10,000" over a lifetime (IRC 72(t)(8)). */
export const FIRST_HOME_LIFETIME_LIMIT = 10000;
/** Exception 19: up to $5,000 for each birth or adoption. */
export const BIRTH_OR_ADOPTION_LIMIT = 5000;
/** Exception 23: $1,000 a calendar year, not indexed (Notice 2024-55). */
export const EMERGENCY_EXPENSE_LIMIT = 1000;
/** Exception 22: $10,000 indexed (Notices 2024-55, 2024-80, 2025-67). */
export const DOMESTIC_ABUSE_LIMIT: Record<TaxYear, number> = { 2024: 10000, 2025: 10300, 2026: 10500 };
/** Exception 24 (2026): $2,600 (Notices 2025-67 and 2026-33). */
export const LONG_TERM_CARE_LIMIT = 2600;

export interface Form5329DistributionRow {
  id: number;
  payer: string;
  isIra: boolean;
  codes: string[];
  /** The taxable amount on Form 1040 line 4b or 5b. */
  taxable: number;
  exceptionNumber?: string;
  exceptionAmount?: number;
  /** Vested balance (IRA: total interest) when the distribution was made, for the 22, 23 and 24 limits. */
  planBalance?: number;
  /** Exception 24: long-term care premiums paid this year. */
  longTermCarePremiums?: number;
}

export interface Form5329Input {
  year: TaxYear;
  owner: PersonRole;
  facts?: Form5329Facts;
  rows: Form5329DistributionRow[];
  /** Form 8606 line 20 (qualified first-time homebuyer distribution from a Roth IRA). */
  rothFirstTimeHomebuyer: number;
  /** Exception 09 room left: $10,000 less earlier first-time homebuyer distributions. */
  firstHomeRoom: number;
  /** Exception 05: unreimbursed medical expenses less 7.5% of AGI (for the whole return). */
  medicalExpenseRoom: number;
  /** Line 10 / 19 contribution limit for traditional IRAs: the smaller of compensation and $7,000 ($8,000 at 50; 2026 $7,500 / $8,600). */
  iraContributionLimit: number;
  traditionalContributions: number;
  rothContributions: number;
  /** Line 11: traditional IRA distributions included in income. */
  traditionalTaxableDistributions: number;
  /** Line 20: Form 8606 line 19 plus qualified Roth IRA distributions. */
  rothDistributions: number;
  /** Line 36: Form 8853 line 8. */
  archerMsaDistributions: number;
  /** Form 8889 lines 2 and 12 and the excess (line 2 over line 13), when the person has an HSA row. */
  hsa?: { contributions: number; limit: number; excess: number };
  /** Line 44: Form 8889 line 16. */
  hsaTaxableDistributions: number;
}

export interface Form5329Result {
  owner: PersonRole;
  lines: Record<string, number>;
  /** Line 2's exception number: the one used, or 99 for more than one. */
  exceptionNumber?: string;
  /** Lines 4, 8, 17, 25, 33, 41, 49, 51, 55, 61 and 63 added: Schedule 2 line 8 (2024, 2025). */
  total: number;
  /** 2026 Schedule 2 line 5 (Parts I, II and XI) and line 18 (Parts III to X). */
  scheduleTwoLine5For2026: number;
  scheduleTwoLine18For2026: number;
  /** Only code 1 forms with no exception: the 10% may go straight on Schedule 2 without Form 5329. */
  formRequired: boolean;
  /** Exception 05 room not used here (the medical expense limit is for the whole return). */
  medicalExpenseRoomLeft: number;
  notes: string[];
}

export function computeForm5329(input: Form5329Input): Form5329Result | null {
  const L: Record<string, number> = {};
  const notes: string[] = [];
  const f = input.facts;
  const year = input.year;
  const allowed = EARLY_DISTRIBUTION_EXCEPTIONS[year];

  // Part I.
  const early = input.rows.filter(r => r.codes.includes('1') || r.codes.includes('J') || r.codes.includes('S'));
  const extraLine1 = r2(pos(f?.otherEarlyDistributions) + pos(f?.rothRecaptureAmount));
  const line1 = r2(early.reduce((t, r) => t + r.taxable, 0) + input.rothFirstTimeHomebuyer + extraLine1);
  const numbersUsed = new Set<string>();
  let line2 = 0;
  let simpleSubject = 0;
  let firstHomeRoom = Math.max(0, input.firstHomeRoom);
  let medicalRoom = Math.max(0, input.medicalExpenseRoom);
  let domesticAbuseRoom = DOMESTIC_ABUSE_LIMIT[year];
  let emergencyRoom = EMERGENCY_EXPENSE_LIMIT;
  let longTermCareRoom = LONG_TERM_CARE_LIMIT;
  if (input.rothFirstTimeHomebuyer > 0) {
    // Instructions, Distributions from Roth IRAs: the Form 8606 line 20 amount goes on lines 1 and 2, exception 09.
    const excepted = Math.min(input.rothFirstTimeHomebuyer, firstHomeRoom);
    firstHomeRoom -= excepted;
    line2 += excepted;
    numbersUsed.add('09');
  }
  early.forEach(r => {
    const number = String(r.exceptionNumber || '').padStart(2, '0');
    let excepted = Math.min(pos(r.exceptionAmount), r.taxable);
    if (excepted > 0 && !allowed.includes(number)) {
      notes.push(`${r.payer}: exception ${r.exceptionNumber || '(none)'} is not on the ${year} list; no exception is taken.`);
      excepted = 0;
    } else if (excepted > 0 && r.isIra && NOT_FOR_IRAS.includes(number)) {
      notes.push(`${r.payer}: exception ${number} doesn't apply to IRA distributions.`);
      excepted = 0;
    } else if (excepted > 0 && !r.isIra && IRAS_ONLY.includes(number)) {
      notes.push(`${r.payer}: exception ${number} applies only to IRA distributions.`);
      excepted = 0;
    } else if (excepted > 0) {
      const wanted = excepted;
      const balance = r.planBalance !== undefined && r.planBalance !== null && Number(r.planBalance) > 0 ? Number(r.planBalance) : null;
      if (number === '09') { excepted = Math.min(excepted, firstHomeRoom); firstHomeRoom -= excepted; }
      if (number === '05') { excepted = Math.min(excepted, medicalRoom); medicalRoom -= excepted; }
      if (number === '19') excepted = Math.min(excepted, BIRTH_OR_ADOPTION_LIMIT);
      if (number === '22') {
        excepted = Math.min(excepted, domesticAbuseRoom, balance !== null ? balance * 0.5 : Infinity);
        domesticAbuseRoom -= excepted;
      }
      if (number === '23') {
        excepted = Math.min(excepted, emergencyRoom, balance !== null ? Math.max(0, balance - EMERGENCY_EXPENSE_LIMIT) : Infinity);
        emergencyRoom -= excepted;
      }
      if (number === '24') {
        excepted = Math.min(excepted, longTermCareRoom, balance !== null ? balance * 0.10 : Infinity,
          r.longTermCarePremiums !== undefined ? pos(r.longTermCarePremiums) : Infinity);
        longTermCareRoom -= excepted;
      }
      excepted = r2(Math.max(0, excepted));
      if (excepted < wanted) notes.push(`${r.payer}: exception ${number} limited to ${excepted.toLocaleString('en-US')}.`);
    }
    if (excepted > 0) numbersUsed.add(number);
    line2 += excepted;
    if (r.codes.includes('S')) simpleSubject += r.taxable - excepted;
  });
  if (line1 > 0) {
    L['1'] = line1;
    L['2'] = r2(line2);
    L['3'] = r2(Math.max(0, L['1'] - L['2']));
    // Line 4: 10%, and 25% of the part of line 3 from a SIMPLE IRA in the first two years (code S).
    const simple = r2(Math.min(L['3'], Math.max(0, simpleSubject)));
    L['4'] = r2((L['3'] - simple) * 0.10 + simple * 0.25);
  }
  const exceptionNumber = numbersUsed.size === 0 ? undefined : numbersUsed.size === 1 ? [...numbersUsed][0] : '99';
  const formRequired = !!f || numbersUsed.size > 0 || early.some(r => !r.codes.includes('1')) || extraLine1 > 0 || input.rothFirstTimeHomebuyer > 0;

  // Excess contributions this year, without a Form 5329 row: noted only.
  const traditionalExcess = r2(Math.max(0, input.traditionalContributions - input.iraContributionLimit));
  const rothLimit = Math.max(0, input.iraContributionLimit - input.traditionalContributions - pos(f?.rothIncomeLimitReduction));
  const rothExcess = r2(Math.max(0, input.rothContributions - rothLimit));
  if (!f) {
    if (traditionalExcess > 0 || rothExcess > 0 || (input.hsa?.excess || 0) > 0) {
      notes.push('Excess contributions this year (traditional IRA ' + traditionalExcess.toLocaleString('en-US') + ', Roth IRA ' + rothExcess.toLocaleString('en-US') + ', HSA ' + (input.hsa?.excess || 0).toLocaleString('en-US') + '): withdraw them with their earnings by the due date, or add a Form 5329 row to figure the 6% tax.');
    }
  } else {
    // Part II.
    L['5'] = r2(pos(f.educationAbleDistributionsIncluded));
    L['6'] = r2(Math.min(L['5'], pos(f.educationAbleDistributionsExcepted)));
    L['7'] = r2(L['5'] - L['6']);
    L['8'] = r2(L['7'] * 0.10);
    const sixPercent = (excess: number, value: unknown) => r2(Math.min(excess, value === undefined || value === null || value === '' ? excess : pos(value)) * 0.06);
    // Part III. Lines 10-14 only with a carried excess ("If zero, go to line 15").
    L['9'] = r2(pos(f.traditionalExcessFromLastYear));
    if (L['9'] > 0) {
      L['10'] = r2(Math.max(0, input.iraContributionLimit - input.traditionalContributions - input.rothContributions));
      L['11'] = r2(input.traditionalTaxableDistributions);
      L['12'] = r2(pos(f.traditionalExcessReturnedFromPriorYears));
      L['13'] = r2(L['10'] + L['11'] + L['12']);
      L['14'] = r2(Math.max(0, L['9'] - L['13']));
    } else L['14'] = 0;
    L['15'] = r2(Math.max(0, traditionalExcess - pos(f.traditionalExcessWithdrawnByDueDate)));
    L['16'] = r2(L['14'] + L['15']);
    L['17'] = sixPercent(L['16'], f.traditionalIraValueAtYearEnd);
    // Part IV.
    L['18'] = r2(pos(f.rothExcessFromLastYear));
    if (L['18'] > 0) {
      L['19'] = r2(Math.max(0, rothLimit - input.rothContributions));
      L['20'] = r2(input.rothDistributions);
      L['21'] = r2(L['19'] + L['20']);
      L['22'] = r2(Math.max(0, L['18'] - L['21']));
    } else L['22'] = 0;
    L['23'] = r2(Math.max(0, rothExcess - pos(f.rothExcessWithdrawnByDueDate)));
    L['24'] = r2(L['22'] + L['23']);
    L['25'] = sixPercent(L['24'], f.rothIraValueAtYearEnd);
    // Part V.
    L['26'] = r2(pos(f.coverdellExcessFromLastYear));
    if (L['26'] > 0) {
      L['27'] = r2(pos(f.coverdellContributionRoomThisYear));
      L['28'] = r2(pos(f.coverdellDistributions));
      L['29'] = r2(L['27'] + L['28']);
      L['30'] = r2(Math.max(0, L['26'] - L['29']));
    } else L['30'] = 0;
    L['31'] = r2(pos(f.coverdellExcessThisYear));
    L['32'] = r2(L['30'] + L['31']);
    L['33'] = sixPercent(L['32'], f.coverdellValueAtYearEnd);
    // Part VI.
    L['34'] = r2(pos(f.archerMsaExcessFromLastYear));
    if (L['34'] > 0) {
      L['35'] = r2(pos(f.archerMsaContributionRoomThisYear));
      L['36'] = r2(input.archerMsaDistributions);
      L['37'] = r2(L['35'] + L['36']);
      L['38'] = r2(Math.max(0, L['34'] - L['37']));
    } else L['38'] = 0;
    L['39'] = r2(pos(f.archerMsaExcessThisYear));
    L['40'] = r2(L['38'] + L['39']);
    L['41'] = sixPercent(L['40'], f.archerMsaValueAtYearEnd);
    // Part VII: lines 43, 44 and 47 from Form 8889.
    L['42'] = r2(pos(f.hsaExcessFromLastYear));
    if (L['42'] > 0) {
      L['43'] = input.hsa && input.hsa.contributions < input.hsa.limit ? r2(input.hsa.limit - input.hsa.contributions) : 0;
      L['44'] = r2(input.hsaTaxableDistributions);
      L['45'] = r2(L['43'] + L['44']);
      L['46'] = r2(Math.max(0, L['42'] - L['45']));
      if (L['43'] > 0) notes.push('Form 5329 line 43: the smaller of line 43 and line 42 less line 44 may also be deducted on Form 8889 line 13 (not added there automatically).');
    } else L['46'] = 0;
    L['47'] = r2(Math.max(0, (input.hsa?.excess || 0) - pos(f.hsaExcessWithdrawnByDueDate)));
    L['48'] = r2(L['46'] + L['47']);
    L['49'] = sixPercent(L['48'], f.hsaValueAtYearEnd);
    // Part VIII.
    L['50'] = r2(pos(f.ableExcessThisYear));
    L['51'] = sixPercent(L['50'], f.ableValueAtYearEnd);
    // Part IX: 10% for plans whose shortfall was fully distributed in the correction window, 25% for the rest; a
    // waiver requested for reasonable cause ("RC") is subtracted from the shortfall.
    L['52a'] = r2(pos(f.requiredDistributionCorrectedInWindow));
    L['52b'] = r2(pos(f.requiredDistributionOtherPlans));
    L['53a'] = r2(pos(f.distributedCorrectedInWindow));
    L['53b'] = r2(pos(f.distributedOtherPlans));
    L['54a'] = r2(Math.max(0, L['52a'] - L['53a'] - pos(f.shortfallWaiverRequestedCorrectedInWindow)) * 0.10);
    L['54b'] = r2(Math.max(0, L['52b'] - L['53b'] - pos(f.shortfallWaiverRequestedOtherPlans)) * 0.25);
    L['55'] = r2(L['54a'] + L['54b']);
    if (year >= 2026) {
      // Part X: "For 2026, this amount [line 56] is zero because there were no Trump accounts in 2025."
      L['56'] = 0;
      L['57'] = r2(pos(f.trumpAccountExcessThisYear));
      L['58'] = r2(L['56'] + L['57']);
      L['59'] = r2(Math.min(L['58'], pos(f.trumpAccountExcessDistributed)));
      L['60'] = r2(Math.max(0, L['58'] - L['59']));
      L['61'] = sixPercent(L['60'], f.trumpAccountValueAtYearEnd);
      // Part XI: 100% of the earnings distributed with the excess (Form 1099-R box 7d).
      L['62'] = r2(pos(f.trumpAccountExcessEarningsDistributed));
      L['63'] = L['62'];
    }
  }

  const sum = (keys: string[]) => r2(keys.reduce((t, k) => t + (L[k] || 0), 0));
  const line5For2026 = sum(['4', '8', '63']);
  const line18For2026 = sum(['17', '25', '33', '41', '49', '51', '55', '61']);
  const total = r2(line5For2026 + line18For2026);
  if (Object.keys(L).length === 0 && notes.length === 0) return null;
  return { owner: input.owner, lines: L, exceptionNumber, total, scheduleTwoLine5For2026: line5For2026, scheduleTwoLine18For2026: line18For2026, formRequired, medicalExpenseRoomLeft: r2(medicalRoom), notes };
}
