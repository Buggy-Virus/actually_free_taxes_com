/**
 * Form 2441 lines 4, 5, 18 and 19: earned income of a person who was a full-time student or disabled (WP-F7).
 * Instructions for Form 2441 for 2024, 2025 and 2026 (irs-prior/i2441--2024.pdf, irs-prior/i2441--2025.pdf,
 * irs-pdf/i2441.pdf; read 2026-12-18), "If You or Your Spouse Was a Student or Disabled":
 * - "For each month or part of a month your spouse was a student or was disabled, they are considered to have worked and
 *   earned income. Their earned income for each month is considered to be at least $250 ($500 if you had two or more
 *   qualifying persons ...). ... If your spouse also worked during that month, use the higher of $250 (or $500) or
 *   their actual earned income for that month."
 * - "For any month that your spouse wasn't a student or disabled, use your spouse's actual earned income".
 * - "These rules ... also apply to you if you were a student or disabled."
 * - "If, in the same month, both you and your spouse were either students or disabled, only one of you can be treated as
 *   having earned income in that month under these rules."
 *
 * So for the months a person is treated under the rule, earned income is the actual earned income for the year plus, for
 * each such month, the amount by which $250 ($500) is more than what the person actually earned that month. With the
 * calendar months and the earnings in each, this is exact, and a month both spouses share goes to whichever spouse gives
 * the larger smaller-of-the-two (Form 2441 line 6, and line 20 for benefits). With only a count of months, the larger of
 * the deemed total or actual earnings is used, and the shared months are the fewest the two counts allow.
 */
import { FilerInfo, PersonRole } from './types.js';

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Calendar months from text such as "1-5, 9" (January to May and September); null when empty or not readable. */
export function parseCalendarMonths(text: unknown): number[] | null {
  if (typeof text !== 'string' || !text.trim()) return null;
  const months = new Set<number>();
  for (const part of text.split(/[,;\s]+/).filter(Boolean)) {
    const m = /^(\d{1,2})(?:-(\d{1,2}))?$/.exec(part);
    if (!m) return null;
    const from = Number(m[1]);
    const to = m[2] === undefined ? from : Number(m[2]);
    if (from < 1 || to > 12 || from > to) return null;
    for (let k = from; k <= to; k++) months.add(k);
  }
  return Array.from(months).sort((a, b) => a - b);
}

/** Amounts from text such as "0, 300, 120"; null when empty or not readable. */
export function parseAmountList(text: unknown): number[] | null {
  if (typeof text !== 'string' || !text.trim()) return null;
  const out: number[] = [];
  for (const part of text.split(/[,;\s]+/).filter(Boolean)) {
    const n = Number(part.replace(/[$]/g, ''));
    if (!isFinite(n)) return null;
    out.push(Math.max(0, n));
  }
  return out;
}

export interface StudentOrDisabledMonths {
  /** Calendar months the person was a student or disabled, when entered. */
  calendarMonths: number[] | null;
  /** Number of such months (the calendar months entered, or the count). */
  count: number;
  /** Actual earned income in each calendar month above, in the same order, when entered for every month. */
  earningsByMonth: Map<number, number> | null;
}

/** The months a person was a student or disabled, from the household facts. */
export function studentOrDisabledMonths(info: FilerInfo | undefined, countFallback: number): StudentOrDisabledMonths {
  const calendarMonths = parseCalendarMonths(info?.studentOrDisabledCalendarMonths);
  if (!calendarMonths) return { calendarMonths: null, count: countFallback, earningsByMonth: null };
  const amounts = parseAmountList(info?.earningsInStudentOrDisabledMonths);
  const earningsByMonth = amounts && amounts.length === calendarMonths.length
    ? new Map(calendarMonths.map((m, i) => [m, amounts[i]] as [number, number]))
    : null;
  return { calendarMonths, count: calendarMonths.length, earningsByMonth };
}

export interface DeemedEarnedIncome {
  /** Earned income for line 4 / 18 (taxpayer) or 5 / 19 (spouse), given the person's actual earned income. */
  earnedIncome: (who: PersonRole, actual: number) => number;
  /** Months each person is treated under the rule after shared months are given to one spouse. */
  monthsUsed: Record<PersonRole, number>;
  /** The exact month-by-month method was used for the person. */
  exactBy: Record<PersonRole, boolean>;
}

export function figureDeemedEarnedIncome(inp: {
  joint: boolean;
  deemedPerMonth: number;
  actualBy: Record<PersonRole, number>;
  monthsBy: Record<PersonRole, StudentOrDisabledMonths>;
}): DeemedEarnedIncome {
  const d = inp.deemedPerMonth;
  const you = inp.monthsBy.taxpayer;
  const spouse = inp.joint ? inp.monthsBy.spouse : { calendarMonths: [], count: 0, earningsByMonth: null };
  // The amount the rule adds for a set of months: exact with monthly earnings, otherwise the larger-of fallback.
  const figure = (m: StudentOrDisabledMonths, months: number[] | number, actual: number): number => {
    if (m.earningsByMonth && Array.isArray(months)) {
      return r2(actual + months.reduce((t, k) => t + Math.max(0, d - (m.earningsByMonth!.get(k) || 0)), 0));
    }
    const count = Array.isArray(months) ? months.length : months;
    return r2(Math.max(actual, d * count));
  };
  const both = inp.joint && !!you.calendarMonths && !!spouse.calendarMonths;
  let monthsYou: number[] | number = you.calendarMonths || you.count;
  let monthsSpouse: number[] | number = spouse.calendarMonths || spouse.count;
  if (both) {
    // Every way of giving each shared month to one spouse; the one with the larger smaller-of-the-two is used.
    const shared = you.calendarMonths!.filter(m => spouse.calendarMonths!.includes(m));
    let best = -1;
    for (let mask = 0; mask < 1 << shared.length; mask++) {
      const toSpouse = shared.filter((_, i) => mask & (1 << i));
      const toYou = shared.filter((_, i) => !(mask & (1 << i)));
      const y = you.calendarMonths!.filter(m => !shared.includes(m) || toYou.includes(m));
      const s = spouse.calendarMonths!.filter(m => !shared.includes(m) || toSpouse.includes(m));
      const smaller = Math.min(figure(you, y, inp.actualBy.taxpayer), figure(spouse, s, inp.actualBy.spouse));
      if (smaller > best) { best = smaller; monthsYou = y; monthsSpouse = s; }
    }
  } else if (inp.joint) {
    // Counts only: the fewest shared months the two counts allow, given to the spouse where it helps more.
    const countYou = you.count;
    const countSpouse = spouse.count;
    const overlap = Math.max(0, countYou + countSpouse - 12);
    const pair = (a: number, b: number) => Math.min(figure({ ...you, earningsByMonth: null }, a, inp.actualBy.taxpayer), figure({ ...spouse, earningsByMonth: null }, b, inp.actualBy.spouse));
    if (overlap > 0) {
      if (pair(countYou - overlap, countSpouse) > pair(countYou, countSpouse - overlap)) monthsYou = countYou - overlap;
      else monthsSpouse = countSpouse - overlap;
    }
  }
  const usedBy: Record<PersonRole, number[] | number> = { taxpayer: monthsYou, spouse: monthsSpouse };
  const exactBy: Record<PersonRole, boolean> = {
    taxpayer: !!you.earningsByMonth && Array.isArray(monthsYou),
    spouse: !!spouse.earningsByMonth && Array.isArray(monthsSpouse),
  };
  return {
    earnedIncome: (who, actual) => figure(who === 'spouse' ? spouse : you, usedBy[who], actual),
    monthsUsed: {
      taxpayer: Array.isArray(monthsYou) ? monthsYou.length : monthsYou,
      spouse: Array.isArray(monthsSpouse) ? monthsSpouse.length : monthsSpouse,
    },
    exactBy,
  };
}
