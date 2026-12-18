const r2 = (n) => Math.round(n * 100) / 100;
/** Calendar months from text such as "1-5, 9" (January to May and September); null when empty or not readable. */
export function parseCalendarMonths(text) {
    if (typeof text !== 'string' || !text.trim())
        return null;
    const months = new Set();
    for (const part of text.split(/[,;\s]+/).filter(Boolean)) {
        const m = /^(\d{1,2})(?:-(\d{1,2}))?$/.exec(part);
        if (!m)
            return null;
        const from = Number(m[1]);
        const to = m[2] === undefined ? from : Number(m[2]);
        if (from < 1 || to > 12 || from > to)
            return null;
        for (let k = from; k <= to; k++)
            months.add(k);
    }
    return Array.from(months).sort((a, b) => a - b);
}
/** Amounts from text such as "0, 300, 120"; null when empty or not readable. */
export function parseAmountList(text) {
    if (typeof text !== 'string' || !text.trim())
        return null;
    const out = [];
    for (const part of text.split(/[,;\s]+/).filter(Boolean)) {
        const n = Number(part.replace(/[$]/g, ''));
        if (!isFinite(n))
            return null;
        out.push(Math.max(0, n));
    }
    return out;
}
/** The months a person was a student or disabled, from the household facts. */
export function studentOrDisabledMonths(info, countFallback) {
    const calendarMonths = parseCalendarMonths(info?.studentOrDisabledCalendarMonths);
    if (!calendarMonths)
        return { calendarMonths: null, count: countFallback, earningsByMonth: null };
    const amounts = parseAmountList(info?.earningsInStudentOrDisabledMonths);
    const earningsByMonth = amounts && amounts.length === calendarMonths.length
        ? new Map(calendarMonths.map((m, i) => [m, amounts[i]]))
        : null;
    return { calendarMonths, count: calendarMonths.length, earningsByMonth };
}
export function figureDeemedEarnedIncome(inp) {
    const d = inp.deemedPerMonth;
    const you = inp.monthsBy.taxpayer;
    const spouse = inp.joint ? inp.monthsBy.spouse : { calendarMonths: [], count: 0, earningsByMonth: null };
    // The amount the rule adds for a set of months: exact with monthly earnings, otherwise the larger-of fallback.
    const figure = (m, months, actual) => {
        if (m.earningsByMonth && Array.isArray(months)) {
            return r2(actual + months.reduce((t, k) => t + Math.max(0, d - (m.earningsByMonth.get(k) || 0)), 0));
        }
        const count = Array.isArray(months) ? months.length : months;
        return r2(Math.max(actual, d * count));
    };
    const both = inp.joint && !!you.calendarMonths && !!spouse.calendarMonths;
    let monthsYou = you.calendarMonths || you.count;
    let monthsSpouse = spouse.calendarMonths || spouse.count;
    if (both) {
        // Every way of giving each shared month to one spouse; the one with the larger smaller-of-the-two is used.
        const shared = you.calendarMonths.filter(m => spouse.calendarMonths.includes(m));
        let best = -1;
        for (let mask = 0; mask < 1 << shared.length; mask++) {
            const toSpouse = shared.filter((_, i) => mask & (1 << i));
            const toYou = shared.filter((_, i) => !(mask & (1 << i)));
            const y = you.calendarMonths.filter(m => !shared.includes(m) || toYou.includes(m));
            const s = spouse.calendarMonths.filter(m => !shared.includes(m) || toSpouse.includes(m));
            const smaller = Math.min(figure(you, y, inp.actualBy.taxpayer), figure(spouse, s, inp.actualBy.spouse));
            if (smaller > best) {
                best = smaller;
                monthsYou = y;
                monthsSpouse = s;
            }
        }
    }
    else if (inp.joint) {
        // Counts only: the fewest shared months the two counts allow, given to the spouse where it helps more.
        const countYou = you.count;
        const countSpouse = spouse.count;
        const overlap = Math.max(0, countYou + countSpouse - 12);
        const pair = (a, b) => Math.min(figure({ ...you, earningsByMonth: null }, a, inp.actualBy.taxpayer), figure({ ...spouse, earningsByMonth: null }, b, inp.actualBy.spouse));
        if (overlap > 0) {
            if (pair(countYou - overlap, countSpouse) > pair(countYou, countSpouse - overlap))
                monthsYou = countYou - overlap;
            else
                monthsSpouse = countSpouse - overlap;
        }
    }
    const usedBy = { taxpayer: monthsYou, spouse: monthsSpouse };
    const exactBy = {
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
