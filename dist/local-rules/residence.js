import { periodsLabel } from '../state-rules/residency.js';
const norm = (s) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
/** The locality code of a typed or selected locality: a code of `localities`, 'OTHER', or null when empty. */
export function resolveLocality(text, localities) {
    const t = norm(text || '');
    if (!t)
        return null;
    if (t === 'OTHER' || t === 'NONE')
        return 'OTHER';
    for (const l of localities) {
        if ([l.code, l.name, ...(l.aliases || [])].some(a => norm(a) === t))
            return l.code;
    }
    return 'OTHER';
}
/** Where the filer lived in `state` during the year, by locality. */
export function localResidence(input, plan, state, localities) {
    const yearDays = plan.yearDays;
    const own = plan.periods.filter(p => p.state === state).sort((a, b) => a.startDay - b.startDay);
    const yearEnd = resolveLocality(input.residentLocality, localities);
    const isYearEndState = plan.residentState === state;
    if (!plan.partYear) {
        if (!isYearEndState)
            return { state, yearDays, periods: [], fullYearState: false };
        if (!own.length)
            return { state, yearDays, periods: [{ startDay: 1, endDay: yearDays, days: yearDays, locality: yearEnd }], fullYearState: true };
    }
    const periods = own.map((p, i) => {
        const mine = resolveLocality(p.locality, localities);
        const last = isYearEndState && i === own.length - 1;
        return { startDay: p.startDay, endDay: p.endDay, days: p.days, locality: mine ?? (last ? yearEnd : null) };
    });
    return { state, yearDays, periods, fullYearState: !plan.partYear && isYearEndState };
}
/** Periods in which the filer lived in `locality`. */
export function periodsIn(res, locality) {
    return res.periods.filter(p => p.locality === locality);
}
/** Days of residence in `locality`. */
export function daysIn(res, locality) {
    return periodsIn(res, locality).reduce((s, p) => s + p.days, 0);
}
/** True when the filer lived in `locality` the whole year. */
export function fullYearIn(res, locality) {
    return res.fullYearState && res.periods.length > 0 && res.periods.every(p => p.locality === locality);
}
/** 'resident' (all year), 'part_year' (some days) or 'non_resident' (none) of `locality`. */
export function statusIn(res, locality) {
    if (fullYearIn(res, locality))
        return 'resident';
    return periodsIn(res, locality).length ? 'part_year' : 'non_resident';
}
/** True when a period of residence in the state has no locality answer. */
export function unanswered(res) {
    return res.periods.some(p => p.locality === null);
}
/** The locality of the last period of residence in the state (null when not answered or never resident). */
export function lastLocality(res) {
    return res.periods.length ? res.periods[res.periods.length - 1].locality : null;
}
/** "Jan 1 – Jun 30, 2025" for the periods in `locality`. */
export function localityLabel(res, locality, year) {
    return periodsLabel(periodsIn(res, locality), year);
}
