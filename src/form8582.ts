/**
 * Form 8582, Passive Activity Loss Limitations (WP-F8), for an individual.
 *
 * Sources, read for each year: Form 8582 (2024, 2026; the 2025 form has the same lines) and its instructions (2024,
 * 2025, and 2026 with its draft): Part I lines 1a-3, Part II lines 4-9 (the $25,000 special allowance, $12,500 and
 * $75,000 for a separate return of spouses who lived apart all year, none if they lived together at any time), Part
 * III lines 10-11, Part IV and V columns (a)-(e), Part VI (the special allowance shared by each loss's ratio), Part VII
 * (unallowed losses shared by ratio of line 3 less line 9), Part VIII (allowed loss = column (b) + (c) losses less the
 * unallowed loss), and Disposition of an Entire Interest. Pub. 925 (2024, 2026) gives the worked examples used as cases.
 *
 * The amounts in the law ($25,000, $100,000, $150,000) are not indexed, so the three years figure alike. Commercial
 * revitalization deductions (Part I line 3 and the line 9 worksheet) are not modeled: none can arise after 2009.
 */
import { dollarsAndCents } from './amount-text.js';

const r2 = (n: number) => Math.round(n * 100) / 100;

/** The special allowance for rental real estate with active participation (IRC 469(i)). */
export const PASSIVE_LOSS_SPECIAL_ALLOWANCE = { other: 25000, separateLivedApart: 12500 };
/** Form 8582 line 5. */
export const PASSIVE_LOSS_PHASEOUT_END = { other: 150000, separateLivedApart: 75000 };

/** One passive activity: a row of Part IV (rental real estate with active participation) or Part V (all others). */
export interface PassiveActivity {
  key: string;
  name: string;
  part: 'IV' | 'V';
  netIncome: number; // column (a)
  netLoss: number; // column (b), positive
  priorYearUnallowedLoss: number; // column (c), positive
}

export interface Form8582Input {
  activities: PassiveActivity[];
  /** Line 6 modified adjusted gross income (the caller leaves out the passive activity amounts). */
  modifiedAgi: number;
  marriedFilingSeparately: boolean;
  livedApartFromSpouseAllYear: boolean;
}

export interface Form8582ActivityResult {
  key: string;
  name: string;
  part: 'IV' | 'V';
  overallGain: number; // column (d)
  overallLoss: number; // column (e)
  /** Part VI column (c). */
  specialAllowance: number;
  /** Part VII column (c) and Part VIII column (b): carried to next year. */
  unallowedLoss: number;
  /** Part VIII column (c), or all of columns (b) and (c) when the losses are allowed in full. */
  allowedLoss: number;
}

export interface Form8582Result {
  lines: Record<string, number>;
  activities: Form8582ActivityResult[];
  /** Line 3 is zero or more: every loss, prior years' included, is allowed. */
  allLossesAllowed: boolean;
  totalUnallowedLoss: number;
  notes: string[];
}

/**
 * Part IX: the unallowed loss of an activity whose losses are reported on more than one form or part, shared by each
 * one's net loss (column (b): the loss less any income of the activity on the same form or part).
 */
export function form8582PartIXUnallowedLosses(unallowedLoss: number, netLosses: number[]): number[] {
  const total = netLosses.reduce((t, loss) => t + Math.max(0, loss), 0);
  if (total <= 0 || unallowedLoss <= 0) return netLosses.map(() => 0);
  const shares = netLosses.map(loss => r2(unallowedLoss * Math.max(0, loss) / total));
  const difference = r2(unallowedLoss - shares.reduce((t, v) => t + v, 0));
  const largest = shares.indexOf(Math.max(...shares));
  shares[largest] = r2(shares[largest] + difference);
  return shares;
}

/** Figures Form 8582 Parts I-VIII. Losses are positive amounts, as the form enters them in Parts II and IV-VIII. */
export function computeForm8582(input: Form8582Input): Form8582Result {
  const notes: string[] = [];
  const separateLivingTogether = input.marriedFilingSeparately && !input.livedApartFromSpouseAllYear;
  // Spouses filing separately who lived together at any time use Part V instead of Part IV (Form 8582 instructions).
  const activities = input.activities.map(a => ({ ...a, part: separateLivingTogether ? 'V' as const : a.part }));
  if (separateLivingTogether && input.activities.some(a => a.part === 'IV')) {
    notes.push('Form 8582: married filing separately and living with your spouse at some time in the year, so the rental real estate goes in Part V without the special allowance.');
  }
  const sum = (part: 'IV' | 'V', pick: (a: PassiveActivity) => number) => r2(activities.filter(a => a.part === part).reduce((t, a) => t + pick(a), 0));
  const lines: Record<string, number> = {};
  lines['1a'] = sum('IV', a => a.netIncome);
  lines['1b'] = sum('IV', a => a.netLoss);
  lines['1c'] = sum('IV', a => a.priorYearUnallowedLoss);
  lines['1d'] = r2(lines['1a'] - lines['1b'] - lines['1c']);
  lines['2a'] = sum('V', a => a.netIncome);
  lines['2b'] = sum('V', a => a.netLoss);
  lines['2c'] = sum('V', a => a.priorYearUnallowedLoss);
  lines['2d'] = r2(lines['2a'] - lines['2b'] - lines['2c']);
  lines['3'] = r2(lines['1d'] + lines['2d']);

  const results: Form8582ActivityResult[] = activities.map(a => {
    const overall = r2(a.netIncome - a.netLoss - a.priorYearUnallowedLoss);
    return {
      key: a.key, name: a.name, part: a.part, overallGain: Math.max(0, overall), overallLoss: Math.max(0, -overall),
      specialAllowance: 0, unallowedLoss: 0, allowedLoss: r2(a.netLoss + a.priorYearUnallowedLoss),
    };
  });

  if (lines['3'] >= 0) {
    lines['10'] = r2(lines['1a'] + lines['2a']);
    return { lines, activities: results, allLossesAllowed: true, totalUnallowedLoss: 0, notes };
  }

  // Part II, only when line 1d is a loss and the special allowance can apply.
  if (lines['1d'] < 0 && !separateLivingTogether) {
    const separate = input.marriedFilingSeparately;
    lines['4'] = Math.min(-lines['1d'], -lines['3']);
    lines['5'] = separate ? PASSIVE_LOSS_PHASEOUT_END.separateLivedApart : PASSIVE_LOSS_PHASEOUT_END.other;
    lines['6'] = r2(Math.max(0, input.modifiedAgi));
    if (lines['6'] >= lines['5']) {
      lines['9'] = 0;
    } else {
      lines['7'] = r2(lines['5'] - lines['6']);
      lines['8'] = Math.min(r2(lines['7'] * 0.5), separate ? PASSIVE_LOSS_SPECIAL_ALLOWANCE.separateLivedApart : PASSIVE_LOSS_SPECIAL_ALLOWANCE.other);
      lines['9'] = Math.min(lines['4'], lines['8']);
    }
  } else {
    lines['9'] = 0;
  }
  lines['10'] = r2(lines['1a'] + lines['2a']);
  lines['11'] = r2(lines['9'] + lines['10']);

  // Part VI: the special allowance shared among the Part IV activities with an overall loss.
  const partFourLosses = results.filter(a => a.part === 'IV' && a.overallLoss > 0);
  const partFourTotal = partFourLosses.reduce((t, a) => t + a.overallLoss, 0);
  const remaining: Record<string, number> = {};
  results.forEach(a => { if (a.overallLoss > 0) remaining[a.key] = a.overallLoss; });
  if (lines['9'] > 0 && partFourTotal > 0) {
    partFourLosses.forEach(a => {
      a.specialAllowance = r2(a.overallLoss / partFourTotal * lines['9']);
      remaining[a.key] = r2(a.overallLoss - a.specialAllowance);
    });
  }
  // Part VII: the unallowed loss (line 3 less line 9) shared among the losses left.
  const unallowedTotal = r2(-lines['3'] - lines['9']);
  const partSevenTotal = Object.values(remaining).reduce((t, v) => t + v, 0);
  if (unallowedTotal > 0 && partSevenTotal > 0) {
    results.forEach(a => {
      const left = remaining[a.key] || 0;
      if (left <= 0) return;
      a.unallowedLoss = r2(left / partSevenTotal * unallowedTotal);
    });
    // The column (c) total must equal line C: a cent of rounding goes to the largest share.
    const shared = results.filter(a => a.unallowedLoss > 0);
    const difference = r2(unallowedTotal - shared.reduce((t, a) => t + a.unallowedLoss, 0));
    if (difference !== 0 && shared.length) {
      const largest = shared.reduce((m, a) => (a.unallowedLoss > m.unallowedLoss ? a : m));
      largest.unallowedLoss = r2(largest.unallowedLoss + difference);
    }
  }
  // Part VIII: the allowed loss of each activity.
  results.forEach(a => {
    const activity = activities.find(x => x.key === a.key)!;
    a.allowedLoss = r2(activity.netLoss + activity.priorYearUnallowedLoss - a.unallowedLoss);
  });
  const totalUnallowedLoss = r2(results.reduce((t, a) => t + a.unallowedLoss, 0));
  notes.push(`Form 8582: passive losses allowed ${dollarsAndCents(lines['11'])} (line 11); ${dollarsAndCents(totalUnallowedLoss)} is not allowed this year and carries to next year (Part VIII column (b)).`);
  return { lines, activities: results, allLossesAllowed: false, totalUnallowedLoss, notes };
}
