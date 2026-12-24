// Schedule R (Form 1040), Credit for the Elderly or the Disabled (WP-F8). The 2024, 2025 and 2026 forms and
// instructions print the same amounts: line 10 $5,000 (boxes 1, 2, 4, 7), $7,500 (boxes 3, 5, 6), $3,750 (boxes 8, 9);
// line 15 $7,500 (boxes 1, 2), $10,000 (boxes 3-7), $5,000 (boxes 8, 9); line 20 is 15% of line 19; line 21 is the
// Credit Limit Worksheet (Form 1040 line 18 less Schedule 3 lines 1, 2 and 6l). Ages and dates come from the return;
// the disability facts come from the Schedule R row.

import type { FilingStatus, ScheduleRFacts } from './types.js';

export const SCHEDULE_R_INITIAL_AMOUNTS = { boxes1247: 5000, boxes356: 7500, boxes89: 3750 } as const;
export const SCHEDULE_R_AGI_AMOUNTS = { boxes12: 7500, boxes34567: 10000, boxes89: 5000 } as const;
export const SCHEDULE_R_RATE = 0.15;

/** One spouse (or the single filer) as Schedule R sees them. */
export interface ScheduleRPerson {
  /** 65 or older at the end of the year (or at death), from the date of birth; null when no date of birth. */
  age65OrOlder: boolean | null;
  retiredOnPermanentAndTotalDisability: boolean;
  /** Reached the employer's mandatory retirement age before January 1 of this year. */
  reachedMandatoryRetirementAgeBeforeYear: boolean;
  taxableDisabilityIncome: number;
  /** A nonresident alien for part of the year, without the joint return election to be treated as a resident. */
  nonresidentAlienWithoutElection: boolean;
}

export interface ScheduleRInput {
  filingStatus: FilingStatus;
  livedApartFromSpouseAllYear: boolean;
  taxpayer: ScheduleRPerson;
  spouse: ScheduleRPerson | null;
  /** Form 1040 lines 6a less 6b: the nontaxable part of social security and equivalent railroad retirement benefits. */
  nontaxableSocialSecurity: number;
  facts: ScheduleRFacts;
  /** Form 1040 line 11 (2024) / 11a (2025) / 11b (2026 draft label): adjusted gross income. */
  adjustedGrossIncome: number;
  /** Credit Limit Worksheet line 3: Form 1040 line 18 less Schedule 3 lines 1, 2 and 6l. */
  taxLiabilityLimit: number;
}

export interface ScheduleRResult {
  /** Part I box 1-9, or null when nobody is a qualified individual. */
  box: number | null;
  lines: Record<string, number>;
  /** Line 22: the credit, to Schedule 3 line 6d. */
  credit: number;
  notes: string[];
}

const r2 = (x: number) => Math.round(x * 100) / 100;
const amount = (x: unknown) => Math.max(0, Number(x) || 0);

/** Under 65 qualifies only when retired on permanent and total disability, not yet at mandatory retirement age on
 * January 1, and with taxable disability income this year. */
function disabledQualifies(p: ScheduleRPerson): boolean {
  return p.age65OrOlder !== true && p.retiredOnPermanentAndTotalDisability
    && !p.reachedMandatoryRetirementAgeBeforeYear && p.taxableDisabilityIncome > 0;
}

/** Whether the Schedule R row holds anything: the form is figured only then (a saved return keeps its typed amount). */
export function hasScheduleRFacts(facts: ScheduleRFacts | undefined | null): boolean {
  if (!facts) return false;
  return Object.values(facts).some(v => v !== undefined && v !== null && v !== '');
}

export function computeScheduleR(i: ScheduleRInput): ScheduleRResult {
  const notes: string[] = [];
  const lines: Record<string, number> = {};
  const none = (why: string): ScheduleRResult => { notes.push(why); return { box: null, lines, credit: 0, notes }; };
  const status = i.filingStatus;
  const tp = i.taxpayer;
  const sp = i.spouse;

  if (status === 'married_separate' && !i.livedApartFromSpouseAllYear) {
    return none('Schedule R: married filing separately and living with your spouse at some time during the year, so no credit for the elderly or the disabled.');
  }
  if (tp.nonresidentAlienWithoutElection || (status === 'married_joint' && sp?.nonresidentAlienWithoutElection)) {
    return none('Schedule R: a nonresident alien for part of the year (without the joint return election to be treated as a resident), so no credit for the elderly or the disabled.');
  }
  if (tp.age65OrOlder === null) notes.push('Schedule R: no date of birth for you, so you are taken as under 65.');
  if (status === 'married_joint' && sp && sp.age65OrOlder === null) notes.push('Schedule R: no date of birth for your spouse, so your spouse is taken as under 65.');
  for (const [who, p] of [['you', tp], ['your spouse', sp]] as const) {
    if (!p || (who === 'your spouse' && status !== 'married_joint')) continue;
    if (p.age65OrOlder !== true && p.retiredOnPermanentAndTotalDisability && !disabledQualifies(p)) {
      notes.push(p.reachedMandatoryRetirementAgeBeforeYear
        ? `Schedule R: ${who} reached mandatory retirement age before this year, so ${who === 'you' ? 'you are' : 'your spouse is'} not a qualified individual on the disability test.`
        : `Schedule R: ${who} had no taxable disability income this year, so ${who === 'you' ? 'you are' : 'your spouse is'} not a qualified individual on the disability test.`);
    }
  }

  // Part I.
  const tp65 = tp.age65OrOlder === true;
  const tpDisabled = disabledQualifies(tp);
  let box: number | null = null;
  if (status === 'married_joint' && sp) {
    const sp65 = sp.age65OrOlder === true;
    const spDisabled = disabledQualifies(sp);
    if (tp65 && sp65) box = 3;
    else if ((tp65 && spDisabled) || (sp65 && tpDisabled)) box = 6;
    else if (tp65 || sp65) box = 7;
    else if (tpDisabled && spDisabled) box = 5;
    else if (tpDisabled || spDisabled) box = 4;
  } else if (status === 'married_separate') {
    box = tp65 ? 8 : tpDisabled ? 9 : null;
  } else {
    box = tp65 ? 1 : tpDisabled ? 2 : null;
  }
  if (box === null) return none('Schedule R: nobody on the return was 65 or older, or under 65 and retired on permanent and total disability with taxable disability income, so no credit.');

  // Part III.
  lines['10'] = [1, 2, 4, 7].includes(box) ? SCHEDULE_R_INITIAL_AMOUNTS.boxes1247
    : [3, 5, 6].includes(box) ? SCHEDULE_R_INITIAL_AMOUNTS.boxes356 : SCHEDULE_R_INITIAL_AMOUNTS.boxes89;
  if ([2, 4, 5, 6, 9].includes(box)) {
    const tpIncome = tpDisabled ? tp.taxableDisabilityIncome : 0;
    const spIncome = sp && disabledQualifies(sp) ? sp.taxableDisabilityIncome : 0;
    // Box 6: $5,000 plus the taxable disability income of the spouse under 65. Box 4: the disabled spouse's income.
    lines['11'] = r2(box === 6 ? 5000 + tpIncome + spIncome : tpIncome + spIncome);
    lines['12'] = Math.min(lines['10'], lines['11']);
  } else {
    lines['12'] = lines['10'];
  }
  lines['13a'] = r2(amount(i.nontaxableSocialSecurity) + amount(i.facts.workersCompensationTreatedAsSocialSecurity)
    + amount(i.facts.otherNontaxableSocialSecurity));
  lines['13b'] = r2(amount(i.facts.nontaxableVeteransAndOtherPensions));
  lines['13c'] = r2(lines['13a'] + lines['13b']);
  lines['14'] = r2(amount(i.adjustedGrossIncome));
  lines['15'] = [1, 2].includes(box) ? SCHEDULE_R_AGI_AMOUNTS.boxes12
    : [8, 9].includes(box) ? SCHEDULE_R_AGI_AMOUNTS.boxes89 : SCHEDULE_R_AGI_AMOUNTS.boxes34567;
  lines['16'] = r2(Math.max(0, lines['14'] - lines['15']));
  lines['17'] = r2(lines['16'] / 2);
  lines['18'] = r2(lines['13c'] + lines['17']);
  lines['19'] = r2(lines['12'] - lines['18']);
  if (lines['19'] <= 0) {
    notes.push(`Schedule R: line 19 is zero or less (line 12 ${lines['12']} less line 18 ${lines['18']}), so no credit.`);
    return { box, lines, credit: 0, notes };
  }
  lines['20'] = r2(lines['19'] * SCHEDULE_R_RATE);
  lines['21'] = r2(Math.max(0, i.taxLiabilityLimit));
  lines['22'] = Math.min(lines['20'], lines['21']);
  if (lines['21'] <= 0) notes.push('Schedule R: the Credit Limit Worksheet leaves no tax, so no credit.');
  return { box, lines, credit: lines['22'], notes };
}
