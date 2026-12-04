/**
 * Local framework (WP-L1): where the filer lived, by locality, from the residency inputs.
 *
 * - With no residency periods (or periods in one state covering the year) the filer lived all year in the year-end state;
 *   the locality is the period's own `locality`, or `residentLocality` for the last period (or for the whole year when
 *   there are no periods).
 * - A part-year resident has the periods of the state, each with its `locality`; the last period in the year-end state
 *   falls back to `residentLocality` when its own is empty.
 *
 * Locality text is matched against the codes, names and other names of the state's local modules; anything else typed
 * means a place none of them covers ('OTHER'). Nothing here reads W-2 box 20.
 */
import type { TaxAppState } from '../types.js';
import { periodsLabel, type ResidencyPlan } from '../state-rules/residency.js';
import type { LocalityDef, LocalResidence, LocalResidencePeriod } from './types.js';

const norm = (s: string): string => s.toUpperCase().replace(/[^A-Z0-9]/g, '');

/** The locality code of a typed or selected locality: a code of `localities`, 'OTHER', or null when empty. */
export function resolveLocality(text: string | undefined, localities: LocalityDef[]): string | null {
  const t = norm(text || '');
  if (!t) return null;
  if (t === 'OTHER' || t === 'NONE') return 'OTHER';
  for (const l of localities) {
    if ([l.code, l.name, ...(l.aliases || [])].some(a => norm(a) === t)) return l.code;
  }
  return 'OTHER';
}

/** Where the filer lived in `state` during the year, by locality. */
export function localResidence(input: TaxAppState, plan: ResidencyPlan, state: string, localities: LocalityDef[]): LocalResidence {
  const yearDays = plan.yearDays;
  const own = plan.periods.filter(p => p.state === state).sort((a, b) => a.startDay - b.startDay);
  const yearEnd = resolveLocality(input.residentLocality, localities);
  const isYearEndState = plan.residentState === state;
  if (!plan.partYear) {
    if (!isYearEndState) return { state, yearDays, periods: [], fullYearState: false };
    if (!own.length) return { state, yearDays, periods: [{ startDay: 1, endDay: yearDays, days: yearDays, locality: yearEnd }], fullYearState: true };
  }
  const periods: LocalResidencePeriod[] = own.map((p, i) => {
    const mine = resolveLocality(p.locality, localities);
    const last = isYearEndState && i === own.length - 1;
    return { startDay: p.startDay, endDay: p.endDay, days: p.days, locality: mine ?? (last ? yearEnd : null) };
  });
  return { state, yearDays, periods, fullYearState: !plan.partYear && isYearEndState };
}

/** Periods in which the filer lived in `locality`. */
export function periodsIn(res: LocalResidence, locality: string): LocalResidencePeriod[] {
  return res.periods.filter(p => p.locality === locality);
}

/** Days of residence in `locality`. */
export function daysIn(res: LocalResidence, locality: string): number {
  return periodsIn(res, locality).reduce((s, p) => s + p.days, 0);
}

/** True when the filer lived in `locality` the whole year. */
export function fullYearIn(res: LocalResidence, locality: string): boolean {
  return res.fullYearState && res.periods.length > 0 && res.periods.every(p => p.locality === locality);
}

/** 'resident' (all year), 'part_year' (some days) or 'non_resident' (none) of `locality`. */
export function statusIn(res: LocalResidence, locality: string): 'resident' | 'part_year' | 'non_resident' {
  if (fullYearIn(res, locality)) return 'resident';
  return periodsIn(res, locality).length ? 'part_year' : 'non_resident';
}

/** True when a period of residence in the state has no locality answer. */
export function unanswered(res: LocalResidence): boolean {
  return res.periods.some(p => p.locality === null);
}

/** The locality of the last period of residence in the state (null when not answered or never resident). */
export function lastLocality(res: LocalResidence): string | null {
  return res.periods.length ? res.periods[res.periods.length - 1].locality : null;
}

/** "Jan 1 – Jun 30, 2025" for the periods in `locality`. */
export function localityLabel(res: LocalResidence, locality: string, year: number): string {
  return periodsLabel(periodsIn(res, locality), year);
}
