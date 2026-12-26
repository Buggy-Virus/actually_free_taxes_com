const r2 = (x) => Math.round(x * 100) / 100;
const positive = (v) => Math.max(0, Number(v) || 0);
export function scheduleOneOtherIncome(items, joint) {
    const byLine = {};
    const byLineOfPerson = { taxpayer: {}, spouse: {} };
    const dependentWorksheetEarnedBy = { taxpayer: 0, spouse: 0 };
    let movedFromW2Box1 = 0;
    (items || []).forEach(item => {
        if (!joint && item.owner === 'spouse')
            return;
        let amount = positive(item.amount);
        if (item.line === '8r' && item.degreeCandidate)
            amount = Math.max(0, amount - positive(item.usedForTuitionAndCourseExpenses));
        if ((item.line === '8t' || item.line === '8u') && item.reportedInW2Box1)
            movedFromW2Box1 += amount;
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
export function wageLineTotals(items, joint) {
    const out = { line1b: 0, line1h: 0, by: { taxpayer: 0, spouse: 0 }, householdWagesBy: { taxpayer: 0, spouse: 0 }, typedExcessDeferralsBy: { taxpayer: null, spouse: null } };
    (items || []).forEach(item => {
        if (!joint && item.owner === 'spouse')
            return;
        const who = joint && item.owner === 'spouse' ? 'spouse' : 'taxpayer';
        const amount = positive(item.amount);
        if (item.line === '1b') {
            out.line1b += amount;
            out.householdWagesBy[who] += amount;
        }
        else
            out.line1h += amount;
        if (item.line === '1h' && item.otherEarnedIncomeKind === 'excess_elective_deferrals')
            out.typedExcessDeferralsBy[who] = r2((out.typedExcessDeferralsBy[who] ?? 0) + amount);
        out.by[who] += amount;
    });
    out.line1b = r2(out.line1b);
    out.line1h = r2(out.line1h);
    return out;
}
export function medicaidWaiverLines(people) {
    const out = { line1d: 0, line8s: 0, excludedFromEarnedIncome: 0, line1dBy: { taxpayer: 0, spouse: 0 }, line8sBy: { taxpayer: 0, spouse: 0 } };
    people.forEach(({ who, info }) => {
        const m = info?.medicaidWaiverPayments || {};
        const elect = !!m.includeNontaxableInEarnedIncome;
        const notInBox1 = elect ? positive(m.nontaxableNotInBox1) : 0;
        const d = positive(m.taxableNotReported) + positive(m.form1099Taxable) + positive(m.form1099Nontaxable) + notInBox1;
        const s = positive(m.nontaxableInW2Box1) + positive(m.form1099Nontaxable) + notInBox1;
        out.line1dBy[who] = r2(d);
        out.line8sBy[who] = r2(s);
        out.line1d += d;
        out.line8s -= s;
        if (!elect)
            out.excludedFromEarnedIncome += s;
    });
    out.line1d = r2(out.line1d);
    out.line8s = r2(out.line8s);
    out.excludedFromEarnedIncome = r2(out.excludedFromEarnedIncome);
    return out;
}
export function alimonyUnderAgreements(rows, paid) {
    const notes = [];
    let amount = 0;
    let largest;
    rows.forEach(row => {
        const a = positive(row.amount);
        if (a === 0)
            return;
        const date = String(row.agreementDate || '').trim();
        if (/^\d{4}-\d{2}/.test(date) && date.slice(0, 10) > '2018-12-31') {
            notes.push(`Alimony ${paid ? 'paid' : 'received'} under the agreement of ${date.slice(0, 7)} is not ${paid ? 'deductible' : 'income'}: the agreement was entered into after December 31, 2018.`);
            return;
        }
        if (row.modifiedToExcludeFromIncome) {
            notes.push(`Alimony ${paid ? 'paid' : 'received'} under an agreement changed after 2018 to say alimony isn't income to the recipient is not ${paid ? 'deductible' : 'income'}.`);
            return;
        }
        if (!/^\d{4}-\d{2}/.test(date))
            notes.push(`Enter the date of the original divorce or separation agreement for alimony ${paid ? 'paid' : 'received'} (Schedule 1 line ${paid ? '19c' : '2b'}); the amount is counted as if it was entered into before 2019.`);
        if (paid && !String(row.recipientSsn || '').trim())
            notes.push('Enter the recipient\'s SSN on Schedule 1 line 19b.');
        amount += a;
        if (!largest || a > positive(largest.amount))
            largest = row;
    });
    if (rows.filter(r => positive(r.amount) > 0).length > 1 && largest)
        notes.push(`Line ${paid ? '19c' : '2b'} shows the agreement with the most alimony; attach a statement listing the others.`);
    return {
        amount: r2(amount),
        agreementMonth: largest ? String(largest.agreementDate || '').slice(0, 7) : '',
        recipientSsn: largest ? String(largest.recipientSsn || '') : '',
        notes,
    };
}
/** Schedule 1 lines 24b and 24d-24k from the typed items; 24h and 24i limited to the related income. */
export function scheduleOneOtherAdjustments(items) {
    const byLine = {};
    (items || []).forEach(item => {
        let amount = positive(item.amount);
        if (item.line === '24h' || item.line === '24i')
            amount = Math.min(amount, positive(item.relatedIncomeIncluded));
        byLine[item.line] = r2((byLine[item.line] || 0) + amount);
    });
    return byLine;
}
/** Schedule 1 line 24c: the line 8m amount is nontaxable when AGI (with it) is not more than $1,000,000 ($500,000 separate). */
export const OLYMPIC_EXCLUSION_AGI_LIMIT = { other: 1000000, marriedSeparate: 500000 };
