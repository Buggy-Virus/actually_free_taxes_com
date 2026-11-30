const r2 = (n) => Math.round(n * 100) / 100;
const pos = (v) => Math.max(0, Number(v) || 0);
/** Form 8863 for one return. */
export function computeForm8863(i) {
    const notes = [];
    const students = [];
    const L = {};
    const rows = i.students || [
        ...(pos(i.legacyAotc) > 0 ? [{ id: 0, name: 'Student', credit: 'aotc', qualifiedExpenses: pos(i.legacyAotc) }] : []),
        ...(pos(i.legacyLlc) > 0 ? [{ id: 1, name: 'Student', credit: 'llc', qualifiedExpenses: pos(i.legacyLlc) }] : []),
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
        const aotcFails = [];
        if (s.credit !== 'llc') {
            if ((Number(s.aotcPriorYears) || 0) >= 4)
                aotcFails.push('the AOTC was claimed for 4 earlier years (line 23)');
            if (s.atLeastHalfTime === false)
                aotcFails.push('not enrolled at least half-time in a degree program (line 24)');
            if (s.completedFirstFourYears)
                aotcFails.push('completed the first 4 years of postsecondary education (line 25)');
            if (s.felonyDrugConviction)
                aotcFails.push('a felony drug conviction (line 26)');
            if (i.aotcBanned)
                aotcFails.push('barred after a disallowance (Form 8862)');
        }
        if (s.credit !== 'llc' && aotcFails.length === 0) {
            const l27 = Math.min(4000, adjusted);
            const l28 = Math.max(0, l27 - 2000);
            const l29 = r2(l28 * 0.25);
            const l30 = l28 === 0 ? l27 : r2(2000 + l29);
            line1 += l30;
            students.push({ name, credit: 'aotc', adjustedExpenses: adjusted, amount: l30, note: '' });
        }
        else {
            line10 += adjusted;
            students.push({ name, credit: 'llc', adjustedExpenses: adjusted, amount: adjusted, note: aotcFails.length ? `Lifetime learning credit instead: ${aotcFails.join('; ')}.` : '' });
        }
    });
    const limitTop = i.joint ? 180000 : 90000;
    const span = i.joint ? 20000 : 10000;
    const blocked = i.blockedReason || (i.year >= 2026 && !i.filerSsnValid ? 'For 2026 you (or one spouse on a joint return) must have an SSN valid for employment.' : null);
    if (blocked)
        notes.push(blocked);
    // Lines 2-6 and 13-17: "Enter the result as a decimal (rounded to at least three places)".
    const factor = (() => {
        const l4 = limitTop - r2(i.magi);
        if (l4 <= 0)
            return 0;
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
    if (i.refundRestricted && L['7'] > 0)
        notes.push('Line 7 box: under age 24 with the conditions in the instructions, so no part of the AOTC is refundable.');
    L['9'] = r2(L['7'] - L['8']);
    L['10'] = r2(line10);
    L['11'] = Math.min(L['10'], 10000);
    L['12'] = r2(L['11'] * 0.20);
    L['17'] = factor;
    L['18'] = blocked ? 0 : r2(L['12'] * factor);
    const C = {};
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
export function computeForm8880(i) {
    const L = {};
    const notes = [];
    const cols = i.joint ? ['a', 'b'] : ['a'];
    cols.forEach((c, k) => {
        const me = i.people[k];
        const other = i.joint ? i.people[1 - k] : undefined;
        if (me.ineligible)
            notes.push(me.ineligible);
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
