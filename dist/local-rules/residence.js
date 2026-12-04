import { periodsLabel } from '../state-rules/residency.js';
const norm = (s) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
/**
 * The locality code of a typed or selected locality: a code of `localities`, 'OTHER', or null when empty. "Name (code)"
 * (the searchable inputs) resolves to the code; a code of the form of one of `patterns` (WP-L2: a PSD code or SD number
 * whose table is not loaded yet) is kept as it is.
 */
export function resolveLocality(text, localities, patterns = []) {
    const raw = String(text || '').trim();
    const t = norm(raw);
    if (!t)
        return null;
    if (t === 'OTHER' || t === 'NONE')
        return 'OTHER';
    const inParens = /\(([^()]+)\)\s*$/.exec(raw);
    const code = inParens ? inParens[1].trim().toUpperCase() : raw.toUpperCase();
    if (localities.some(l => l.code === code) || patterns.some(p => p.test(code)))
        return code;
    for (const l of localities) {
        if ([l.code, l.name, ...(l.aliases || [])].some(a => norm(a) === t))
            return l.code;
    }
    return 'OTHER';
}
/**
 * Where the filer lived in `state` during the year, by locality (and, WP-L2, by school district when `districts` is
 * given). `patterns` are the forms of locality codes kept as typed before their table loads.
 */
export function localResidence(input, plan, state, localities, patterns = [], districts) {
    const yearDays = plan.yearDays;
    const own = plan.periods.filter(p => p.state === state).sort((a, b) => a.startDay - b.startDay);
    const yearEnd = resolveLocality(input.residentLocality, localities, patterns);
    const sd = (text) => districts ? resolveLocality(text, districts.list, districts.patterns) : null;
    const yearEndSd = sd(input.residentSchoolDistrict);
    const isYearEndState = plan.residentState === state;
    if (!plan.partYear) {
        if (!isYearEndState)
            return { state, yearDays, periods: [], fullYearState: false };
        if (!own.length)
            return { state, yearDays, periods: [{ startDay: 1, endDay: yearDays, days: yearDays, locality: yearEnd, schoolDistrict: yearEndSd }], fullYearState: true };
    }
    const periods = own.map((p, i) => {
        const mine = resolveLocality(p.locality, localities, patterns);
        const mineSd = sd(p.schoolDistrict);
        const last = isYearEndState && i === own.length - 1;
        return { startDay: p.startDay, endDay: p.endDay, days: p.days, locality: mine ?? (last ? yearEnd : null), schoolDistrict: mineSd ?? (last ? yearEndSd : null) };
    });
    return { state, yearDays, periods, fullYearState: !plan.partYear && isYearEndState };
}
/** WP-L2: days of residence in school district `sd`. */
export function daysInDistrict(res, sd) {
    return res.periods.filter(p => p.schoolDistrict === sd).reduce((s, p) => s + p.days, 0);
}
/** WP-L2: true when a period of residence in the state has no school district answer. */
export function districtUnanswered(res) {
    return res.periods.some(p => p.schoolDistrict === null);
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
