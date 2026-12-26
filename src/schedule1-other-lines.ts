/**
 * Schedule 1 lines 2a-2b, 8a-8z, 19a-19c and 24a-24z, and Form 1040 lines 1b, 1d and 1h (WP-F7).
 *
 * Sources (read 2026-12-10): Instructions for Form 1040 for 2024 (irs-prior/i1040gi--2024.pdf), 2025
 * (irs-pdf/i1040gi.pdf) and the 2026 draft (irs-dft/i1040gi--dft.pdf), lines 1b, 1d, 1h, EIC Step 5, and Schedule 1
 * lines 2a, 2b, 8a-8z, 19a-19c and 24a-24z; Schedule 1 (Form 1040) 2024, 2025 and 2026; Instructions for Schedule 8812
 * (2025), Earned Income Worksheet line 4. The three years have the same rules for these lines.
 */
import {
  AlimonyAgreement, FilerInfo, MedicaidWaiverPayments, PersonRole, ScheduleOneOtherAdjustmentItem,
  ScheduleOneOtherIncomeItem, WageLineItem,
} from './types.js';

const r2 = (x: number) => Math.round(x * 100) / 100;
const positive = (v: unknown) => Math.max(0, Number(v) || 0);

/** Schedule 1 line 8 items, line by line, with 8a (net operating loss) as a negative amount, and each person's share. */
export interface ScheduleOneOtherIncomeTotals {
  byLine: Record<string, number>;
  /** The same amounts for each person (a spouse's item counts only on a joint return). */
  byLineOfPerson: Record<PersonRole, Record<string, number>>;
  /** Lines 8a-8z typed here, added together (8a subtracted); 8d and 8s are not in it, and 8b only as winnings on no Form W-2G. */
  total: number;
  /** Lines 8r, 8t and 8u for each person: earned income on the Standard Deduction Worksheet for Dependents. */
  dependentWorksheetEarnedBy: Record<PersonRole, number>;
  /** Lines 8t and 8u amounts that a W-2 entered on the return also has in box 1: taken off line 1a. */
  movedFromW2Box1: number;
}

export function scheduleOneOtherIncome(items: ScheduleOneOtherIncomeItem[] | undefined, joint: boolean): ScheduleOneOtherIncomeTotals {
  const byLine: Record<string, number> = {};
  const byLineOfPerson: Record<PersonRole, Record<string, number>> = { taxpayer: {}, spouse: {} };
  const dependentWorksheetEarnedBy: Record<PersonRole, number> = { taxpayer: 0, spouse: 0 };
  let movedFromW2Box1 = 0;
  (items || []).forEach(item => {
    if (!joint && item.owner === 'spouse') return;
    let amount = positive(item.amount);
    if (item.line === '8r' && item.degreeCandidate) amount = Math.max(0, amount - positive(item.usedForTuitionAndCourseExpenses));
    if ((item.line === '8t' || item.line === '8u') && item.reportedInW2Box1) movedFromW2Box1 += amount;
    // "Enter the amount in the preprinted parentheses (as a negative number)" (line 8a).
    const signed = item.line === '8a' ? -amount : amount;
    byLine[item.line] = r2((byLine[item.line] || 0) + signed);
    const ofPerson = byLineOfPerson[joint && item.owner === 'spouse' ? 'spouse' : 'taxpayer'];
    ofPerson[item.line] = r2((ofPerson[item.line] || 0) + signed);
    if (item.line === '8r' || item.line === '8t' || item.line === '8u') {
      dependentWorksheetEarnedBy[joint && item.owner === 'spouse' ? 'spouse' : 'taxpayer'] += amount;
    }
  });
  const total = r2(Object.values(byLine).reduce((t, v) => t + v, 0));
  return { byLine, byLineOfPerson, total, dependentWorksheetEarnedBy, movedFromW2Box1: r2(movedFromW2Box1) };
}

/** Form 1040 lines 1b and 1h, in total and for each person. */
export interface WageLineTotals {
  line1b: number;
  line1h: number;
  by: Record<PersonRole, number>;
  /** Line 1b for each person: wages for services (IRA compensation). */
  householdWagesBy: Record<PersonRole, number>;
  /** Line 1h items of the kind "excess elective deferrals" for each person, or null when none was typed. */
  typedExcessDeferralsBy: Record<PersonRole, number | null>;
}

export function wageLineTotals(items: WageLineItem[] | undefined, joint: boolean): WageLineTotals {
  const out: WageLineTotals = { line1b: 0, line1h: 0, by: { taxpayer: 0, spouse: 0 }, householdWagesBy: { taxpayer: 0, spouse: 0 }, typedExcessDeferralsBy: { taxpayer: null, spouse: null } };
  (items || []).forEach(item => {
    if (!joint && item.owner === 'spouse') return;
    const who: PersonRole = joint && item.owner === 'spouse' ? 'spouse' : 'taxpayer';
    const amount = positive(item.amount);
    if (item.line === '1b') { out.line1b += amount; out.householdWagesBy[who] += amount; } else out.line1h += amount;
    if (item.line === '1h' && item.otherEarnedIncomeKind === 'excess_elective_deferrals') out.typedExcessDeferralsBy[who] = r2((out.typedExcessDeferralsBy[who] ?? 0) + amount);
    out.by[who] += amount;
  });
  out.line1b = r2(out.line1b);
  out.line1h = r2(out.line1h);
  return out;
}

/**
 * Medicaid waiver payments. Line 1d: taxable payments not on a W-2, the payments on Forms 1099-MISC / 1099-NEC (no
 * separate business), and the nontaxable payments not in W-2 box 1 when the person chooses to include them in earned
 * income. Line 8s: the nontaxable payments included on line 1a or 1d, as a negative amount. EIC Step 5 line 2 and the
 * Schedule 8812 Earned Income Worksheet line 4: the line 8s amounts of a person who does not choose to include them.
 */
export interface MedicaidWaiverLines {
  line1d: number;
  line8s: number; // negative or zero
  excludedFromEarnedIncome: number;
  line1dBy: Record<PersonRole, number>;
  line8sBy: Record<PersonRole, number>; // positive amounts subtracted
}

export function medicaidWaiverLines(people: { who: PersonRole; info: FilerInfo | undefined }[]): MedicaidWaiverLines {
  const out: MedicaidWaiverLines = { line1d: 0, line8s: 0, excludedFromEarnedIncome: 0, line1dBy: { taxpayer: 0, spouse: 0 }, line8sBy: { taxpayer: 0, spouse: 0 } };
  people.forEach(({ who, info }) => {
    const m: MedicaidWaiverPayments = info?.medicaidWaiverPayments || {};
    const elect = !!m.includeNontaxableInEarnedIncome;
    const notInBox1 = elect ? positive(m.nontaxableNotInBox1) : 0;
    const d = positive(m.taxableNotReported) + positive(m.form1099Taxable) + positive(m.form1099Nontaxable) + notInBox1;
    const s = positive(m.nontaxableInW2Box1) + positive(m.form1099Nontaxable) + notInBox1;
    out.line1dBy[who] = r2(d);
    out.line8sBy[who] = r2(s);
    out.line1d += d;
    out.line8s -= s;
    if (!elect) out.excludedFromEarnedIncome += s;
  });
  out.line1d = r2(out.line1d);
  out.line8s = r2(out.line8s);
  out.excludedFromEarnedIncome = r2(out.excludedFromEarnedIncome);
  return out;
}

/**
 * Alimony under agreements: counted only for "a divorce or separation agreement entered into on or before December 31,
 * 2018, unless that agreement was changed after December 31, 2018, to expressly provide that alimony received isn't
 * included in your income" (lines 2a and 19a). An agreement with no date is counted, with a note asking for it.
 */
export interface AlimonyResult {
  amount: number;
  /** Line 2b / 19c: month and year (YYYY-MM) of the agreement with the most alimony counted. */
  agreementMonth: string;
  /** Line 19b: the recipient's SSN of that agreement. */
  recipientSsn: string;
  notes: string[];
}

export function alimonyUnderAgreements(rows: AlimonyAgreement[], paid: boolean): AlimonyResult {
  const notes: string[] = [];
  let amount = 0;
  let largest: AlimonyAgreement | undefined;
  rows.forEach(row => {
    const a = positive(row.amount);
    if (a === 0) return;
    const date = String(row.agreementDate || '').trim();
    if (/^\d{4}-\d{2}/.test(date) && date.slice(0, 10) > '2018-12-31') {
      notes.push(`Alimony ${paid ? 'paid' : 'received'} under the agreement of ${date.slice(0, 7)} is not ${paid ? 'deductible' : 'income'}: the agreement was entered into after December 31, 2018.`);
      return;
    }
    if (row.modifiedToExcludeFromIncome) {
      notes.push(`Alimony ${paid ? 'paid' : 'received'} under an agreement changed after 2018 to say alimony isn't income to the recipient is not ${paid ? 'deductible' : 'income'}.`);
      return;
    }
    if (!/^\d{4}-\d{2}/.test(date)) notes.push(`Enter the date of the original divorce or separation agreement for alimony ${paid ? 'paid' : 'received'} (Schedule 1 line ${paid ? '19c' : '2b'}); the amount is counted as if it was entered into before 2019.`);
    if (paid && !String(row.recipientSsn || '').trim()) notes.push('Enter the recipient\'s SSN on Schedule 1 line 19b.');
    amount += a;
    if (!largest || a > positive(largest.amount)) largest = row;
  });
  if (rows.filter(r => positive(r.amount) > 0).length > 1 && largest) notes.push(`Line ${paid ? '19c' : '2b'} shows the agreement with the most alimony; attach a statement listing the others.`);
  return {
    amount: r2(amount),
    agreementMonth: largest ? String(largest.agreementDate || '').slice(0, 7) : '',
    recipientSsn: largest ? String(largest.recipientSsn || '') : '',
    notes,
  };
}

/** Schedule 1 lines 24b and 24d-24k from the typed items; 24h and 24i limited to the related income. */
export function scheduleOneOtherAdjustments(items: ScheduleOneOtherAdjustmentItem[] | undefined): Record<string, number> {
  const byLine: Record<string, number> = {};
  (items || []).forEach(item => {
    let amount = positive(item.amount);
    if (item.line === '24h' || item.line === '24i') amount = Math.min(amount, positive(item.relatedIncomeIncluded));
    byLine[item.line] = r2((byLine[item.line] || 0) + amount);
  });
  return byLine;
}

/** Schedule 1 line 24c: the line 8m amount is nontaxable when AGI (with it) is not more than $1,000,000 ($500,000 separate). */
export const OLYMPIC_EXCLUSION_AGI_LIMIT = { other: 1000000, marriedSeparate: 500000 } as const;
