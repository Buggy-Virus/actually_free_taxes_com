/**
 * Nonrefundable credit forms with limits of their own (WP-F6): Form 8863 (education credits) and Form 8880 (retirement
 * savings contributions credit). The engine (src/tax-engine.ts) gathers the facts, Form 1040 line 18 and the credits
 * that come before each one in the order the forms' credit limit worksheets require; this module does the form
 * arithmetic.
 *
 * Sources, read 2026-11-29:
 * - Form 8863 and its instructions for 2024 (irs-prior/f8863--2024, i8863--2024), 2025 (irs-prior/f8863--2025,
 *   i8863--2025) and 2026 (drafts irs-dft/f8863--dft created 4/28/26, i8863--dft): Parts I-III lines 1-31, Who cannot
 *   claim a credit, line 7 (under age 24, conditions 1a-c, 2 and 3), Adjusted Qualified Education Expenses, the Credit
 *   Limit Worksheet (line 18 + line 9, limited to Form 1040 line 18 less Schedule 3 lines 1, 2, 6d and 6l), and for 2026
 *   the identification requirement (a valid SSN for the filer or one spouse on a joint return, and for a dependent
 *   student).
 * - Form 8880 for 2024 (irs-prior/f8880--2024), 2025 (irs-prior/f8880--2025) and 2026 (draft irs-dft/f8880--dft,
 *   created 3/16/26), which carry their own instructions: who cannot take the credit (born after January 1 of the year
 *   minus 17, claimed as a dependent, a student during some part of 5 calendar months), lines 1-12, the line 9 table
 *   (columns: married filing jointly; head of household; single, married filing separately or qualifying surviving
 *   spouse), the line 4 distributions (after the second year before, through the due date; both spouses' amounts in
 *   both columns on a joint return, except for a year they did not file jointly) and the Credit Limit Worksheet (line 18
 *   less Schedule 3 lines 1 through 3, 6d and 6l).
 */
import { EducationStudent, TaxYear } from './types.js';

const r2 = (n: number) => Math.round(n * 100) / 100;
const pos = (v: unknown) => Math.max(0, Number(v) || 0);

export interface EducationStudentResult {
  name: string;
  credit: 'aotc' | 'llc';
  adjustedExpenses: number;
  /** Line 30 (AOTC) or line 31 (LLC). */
  amount: number;
  /** Why the student's expenses went to line 31 or were not counted. */
  note: string;
}

export interface Form8863Input {
  year: TaxYear;
  joint: boolean;
  /** Form 8863 line 3 / 14: AGI plus the Form 2555 (and 4563, Puerto Rico) exclusions. */
  magi: number;
  students: EducationStudent[] | undefined;
  /** Returns saved before the student list: one AOTC expense amount and one LLC amount. */
  legacyAotc: number;
  legacyLlc: number;
  /** "Who cannot claim a credit": married filing separately, claimed as a dependent, nonresident alien. */
  blockedReason: string | null;
  /** 2026: the filer (or one spouse on a joint return) has an SSN valid for employment. */
  filerSsnValid: boolean;
  /** Line 7: the under-24 conditions apply, so no part of the AOTC is refundable. */
  refundRestricted: boolean;
  /** Form 8862: a past disallowance bars the AOTC this year. */
  aotcBanned: boolean;
  /** Credit Limit Worksheet lines 4 and 5: Form 1040 line 18 and Schedule 3 lines 1, 2, 6d (and 6l). */
  form1040Line18: number;
  creditsBefore: number;
}

export interface Form8863Result {
  lines: Record<string, number>;
  /** Credit Limit Worksheet lines 1-7. */
  clw: Record<string, number>;
  students: EducationStudentResult[];
  refundable: number; // line 8, Form 1040 line 29
  nonrefundable: number; // line 19, Schedule 3 line 3
  notes: string[];
}

/** Form 8863 for one return. */
export function computeForm8863(i: Form8863Input): Form8863Result {
  const notes: string[] = [];
  const students: EducationStudentResult[] = [];
  const L: Record<string, number> = {};
  const rows: EducationStudent[] = i.students || [
    ...(pos(i.legacyAotc) > 0 ? [{ id: 0, name: 'Student', credit: 'aotc' as const, qualifiedExpenses: pos(i.legacyAotc) }] : []),
    ...(pos(i.legacyLlc) > 0 ? [{ id: 1, name: 'Student', credit: 'llc' as const, qualifiedExpenses: pos(i.legacyLlc) }] : []),
  ];
  let line1 = 0;
  let line10 = 0;
  rows.forEach(s => {
    const name = s.name || 'Student';
    const adjusted = r2(Math.max(0, pos(s.qualifiedExpenses) - pos(s.taxFreeAssistance)));
    // 2026: a dependent student needs a valid SSN.
    if (i.year >= 2026 && (s.who || 'dependent') === 'dependent' && s.validSsn === false) {
      students.push({ name, credit: s.credit === 'llc' ? 'llc' : 'aotc', adjustedExpenses: adjusted, amount: 0, note: 'A dependent student must have a valid SSN for 2026.' });
      return;
    }
    const aotcFails: string[] = [];
    if (s.credit !== 'llc') {
      if ((Number(s.aotcPriorYears) || 0) >= 4) aotcFails.push('the AOTC was claimed for 4 earlier years (line 23)');
      if (s.atLeastHalfTime === false) aotcFails.push('not enrolled at least half-time in a degree program (line 24)');
      if (s.completedFirstFourYears) aotcFails.push('completed the first 4 years of postsecondary education (line 25)');
      if (s.felonyDrugConviction) aotcFails.push('a felony drug conviction (line 26)');
      if (i.aotcBanned) aotcFails.push('barred after a disallowance (Form 8862)');
    }
    if (s.credit !== 'llc' && aotcFails.length === 0) {
      const l27 = Math.min(4000, adjusted);
      const l28 = Math.max(0, l27 - 2000);
      const l29 = r2(l28 * 0.25);
      const l30 = l28 === 0 ? l27 : r2(2000 + l29);
      line1 += l30;
      students.push({ name, credit: 'aotc', adjustedExpenses: adjusted, amount: l30, note: '' });
    } else {
      line10 += adjusted;
      students.push({ name, credit: 'llc', adjustedExpenses: adjusted, amount: adjusted, note: aotcFails.length ? `Lifetime learning credit instead: ${aotcFails.join('; ')}.` : '' });
    }
  });
  const limitTop = i.joint ? 180000 : 90000;
  const span = i.joint ? 20000 : 10000;
  const blocked = i.blockedReason || (i.year >= 2026 && !i.filerSsnValid ? 'For 2026 you (or one spouse on a joint return) must have an SSN valid for employment.' : null);
  if (blocked) notes.push(blocked);
  // Lines 2-6 and 13-17: "Enter the result as a decimal (rounded to at least three places)".
  const factor = (() => {
    const l4 = limitTop - r2(i.magi);
    if (l4 <= 0) return 0;
    return l4 >= span ? 1 : Math.round((l4 / span) * 1000) / 1000;
  })();
  L['1'] = r2(line1);
  L['2'] = limitTop;
  L['3'] = r2(i.magi);
  L['4'] = Math.max(0, r2(L['2'] - L['3']));
  L['5'] = span;
  L['6'] = factor;
  L['7'] = blocked ? 0 : r2(L['1'] * factor);
  L['8'] = i.refundRestricted ? 0 : r2(L['7'] * 0.40);
  if (i.refundRestricted && L['7'] > 0) notes.push('Line 7 box: under age 24 with the conditions in the instructions, so no part of the AOTC is refundable.');
  L['9'] = r2(L['7'] - L['8']);
  L['10'] = r2(line10);
  L['11'] = Math.min(L['10'], 10000);
  L['12'] = r2(L['11'] * 0.20);
  L['17'] = factor;
  L['18'] = blocked ? 0 : r2(L['12'] * factor);
  const C: Record<string, number> = {};
  C['1'] = L['18'];
  C['2'] = L['9'];
  C['3'] = r2(C['1'] + C['2']);
  C['4'] = r2(i.form1040Line18);
  C['5'] = r2(i.creditsBefore);
  C['6'] = r2(Math.max(0, C['4'] - C['5']));
  C['7'] = Math.min(C['3'], C['6']);
  L['19'] = C['7'];
  return { lines: L, clw: C, students, refundable: L['8'], nonrefundable: L['19'], notes };
}

export interface SaverPerson {
  /** Line 1: traditional and Roth IRA contributions for the year, and ABLE contributions as the designated beneficiary. */
  line1: number;
  /** Line 2: elective deferrals and voluntary employee contributions (W-2 box 12). */
  line2: number;
  /** This year's distributions that count on line 4 (Forms 1099-R, not rollovers and the other exclusions). */
  distributionsThisYear: number;
  /** Line 4 distributions in the other years of the testing period, in years filed jointly with this spouse. */
  distributionsOtherYearsJoint: number;
  /** The same, in years not filed jointly (they stay in this person's column only). */
  distributionsOtherYearsSeparate: number;
  /** Why this person cannot take the credit (under 18, claimed as a dependent, a student), or null. */
  ineligible: string | null;
}

export interface Form8880Input {
  joint: boolean;
  people: SaverPerson[]; // you, then your spouse on a joint return
  agi: number; // line 8 (with the Pub. 590-A additions)
  /** Line 9 ceilings for the 50%, 20% and 10% rates for the filing status column. */
  thresholds: [number, number, number];
  form1040Line18: number;
  creditsBefore: number; // Schedule 3 lines 1 through 3 and 6d
}

export interface Form8880Result {
  /** Lines by number; columns (a) and (b) as 'Na' / 'Nb'. */
  lines: Record<string, number>;
  credit: number; // line 12
  notes: string[];
}

export function computeForm8880(i: Form8880Input): Form8880Result {
  const L: Record<string, number> = {};
  const notes: string[] = [];
  const cols = i.joint ? ['a', 'b'] : ['a'];
  cols.forEach((c, k) => {
    const me = i.people[k];
    const other = i.joint ? i.people[1 - k] : undefined;
    if (me.ineligible) notes.push(me.ineligible);
    L['1' + c] = me.ineligible ? 0 : r2(me.line1);
    L['2' + c] = me.ineligible ? 0 : r2(me.line2);
    L['3' + c] = r2(L['1' + c] + L['2' + c]);
    // "If married filing jointly, include both spouses' amounts in both columns", except a spouse's distributions from a
    // year the two of you did not file jointly.
    L['4' + c] = r2(me.distributionsThisYear + me.distributionsOtherYearsJoint + me.distributionsOtherYearsSeparate
      + (other ? other.distributionsThisYear + other.distributionsOtherYearsJoint : 0));
    L['5' + c] = r2(Math.max(0, L['3' + c] - L['4' + c]));
    L['6' + c] = Math.min(L['5' + c], 2000);
  });
  L['7'] = r2(cols.reduce((t, c) => t + L['6' + c], 0));
  L['8'] = r2(i.agi);
  const [t50, t20, t10] = i.thresholds;
  L['9'] = L['8'] <= t50 ? 0.5 : L['8'] <= t20 ? 0.2 : L['8'] <= t10 ? 0.1 : 0;
  L['10'] = r2(L['7'] * L['9']);
  L['11'] = r2(Math.max(0, i.form1040Line18 - i.creditsBefore));
  L['12'] = Math.min(L['10'], L['11']);
  return { lines: L, credit: L['12'], notes };
}
