const r2 = (n) => Math.round(n * 100) / 100;
export const QBI_RULES = {
    2024: { threshold: 191950, thresholdMfs: 191950, thresholdJoint: 383900, range: 50000, rangeJoint: 100000, minimum: null },
    2025: { threshold: 197300, thresholdMfs: 197300, thresholdJoint: 394600, range: 50000, rangeJoint: 100000, minimum: null },
    2026: { threshold: 201750, thresholdMfs: 201775, thresholdJoint: 403500, range: 75000, rangeJoint: 150000, minimum: { minActiveQbi: 1000, minDeduction: 400 } },
};
export function computeQbiDeduction(i) {
    const R = QBI_RULES[i.year];
    const threshold = i.status === 'joint' ? R.thresholdJoint : (i.status === 'mfs' ? R.thresholdMfs : R.threshold);
    const range = i.status === 'joint' ? R.rangeJoint : R.range;
    const ti = r2(Math.max(0, i.taxableIncomeBeforeQbi));
    const notes = [];
    const L = {};
    const activeQbi = r2(i.businesses.filter(b => b.active).reduce((t, b) => t + b.qbi, 0));
    const minimum = R.minimum && activeQbi >= R.minimum.minActiveQbi ? R.minimum.minDeduction : 0;
    if (ti <= threshold) {
        // Form 8995.
        L['2'] = r2(i.businesses.reduce((t, b) => t + b.qbi, 0));
        L['3'] = -r2(Math.max(0, i.priorQbiLoss));
        L['4'] = r2(Math.max(0, L['2'] + L['3']));
        L['5'] = r2(L['4'] * 0.20);
        L['6'] = r2(i.reitPtp);
        L['7'] = -r2(Math.max(0, i.priorReitPtpLoss));
        L['8'] = r2(Math.max(0, L['6'] + L['7']));
        L['9'] = r2(L['8'] * 0.20);
        L['10'] = r2(L['5'] + L['9']);
        L['11'] = ti;
        L['12'] = r2(Math.max(0, i.netCapitalGainPlusQd));
        L['13'] = r2(Math.max(0, L['11'] - L['12']));
        L['14'] = r2(L['13'] * 0.20);
        L['15'] = Math.min(L['10'], L['14']);
        let deduction = L['15'];
        if (R.minimum) {
            L['16'] = minimum;
            L['17'] = Math.max(L['15'], L['16']);
            deduction = L['17'];
        }
        const qbiCarry = Math.min(0, r2(L['2'] + L['3']));
        const reitCarry = Math.min(0, r2(L['6'] + L['7']));
        return { form: '8995', lines: L, businesses: i.businesses.map(b => ({ ...b, lines: {} })), deduction, qbiLossCarryforward: -qbiCarry, reitPtpLossCarryforward: -reitCarry, notes };
    }
    // Form 8995-A. Schedule A: an SSTB counts only at the applicable percentage, and not at all above the range.
    const overRange = ti >= threshold + range;
    const applicable = Math.max(0, 1 - (ti - threshold) / range);
    const rows = i.businesses.map(b => {
        if (!b.sstb)
            return { ...b };
        if (overRange)
            notes.push(`${b.name}: a specified service trade or business above the phase-in range gives no deduction.`);
        const pct = overRange ? 0 : applicable;
        return { ...b, qbi: r2(b.qbi * pct), w2Wages: r2(b.w2Wages * pct), ubia: r2(b.ubia * pct) };
    });
    // Schedule C: losses (and the prior-year carryforward) apportioned to the businesses with QBI, in proportion to it.
    const positive = rows.filter(b => b.qbi > 0);
    const posTotal = r2(positive.reduce((t, b) => t + b.qbi, 0));
    const lossTotal = r2(rows.filter(b => b.qbi < 0).reduce((t, b) => t - b.qbi, 0) + Math.max(0, i.priorQbiLoss));
    const net = r2(posTotal - lossTotal);
    const businesses = rows.map(b => {
        const adjusted = b.qbi <= 0 ? 0 : (net <= 0 ? 0 : r2(b.qbi - lossTotal * b.qbi / posTotal));
        const P = {};
        P['2'] = adjusted;
        P['3'] = r2(adjusted * 0.20);
        const wages = adjusted > 0 ? b.w2Wages : 0;
        const ubia = adjusted > 0 ? b.ubia : 0;
        P['4'] = wages;
        P['5'] = r2(wages * 0.50);
        P['6'] = r2(wages * 0.25);
        P['7'] = ubia;
        P['8'] = r2(ubia * 0.025);
        P['9'] = r2(P['6'] + P['8']);
        P['10'] = Math.max(P['5'], P['9']);
        P['11'] = Math.min(P['3'], P['10']);
        P['12'] = 0;
        // Part III, the phased-in reduction, within the range when line 10 is less than line 3.
        if (!overRange && P['10'] < P['3']) {
            P['17'] = P['3'];
            P['18'] = P['10'];
            P['19'] = r2(P['17'] - P['18']);
            P['20'] = ti;
            P['21'] = threshold;
            P['22'] = r2(P['20'] - P['21']);
            P['23'] = range;
            P['24'] = P['22'] / P['23'];
            P['25'] = r2(P['19'] * P['24']);
            P['26'] = r2(P['17'] - P['25']);
            P['12'] = P['26'];
        }
        P['13'] = Math.max(P['11'], P['12']);
        P['15'] = P['13'];
        return { ...b, lines: P };
    });
    L['16'] = r2(businesses.reduce((t, b) => t + b.lines['15'], 0));
    L['27'] = L['16'];
    L['28'] = r2(i.reitPtp);
    L['29'] = -r2(Math.max(0, i.priorReitPtpLoss));
    L['30'] = r2(Math.max(0, L['28'] + L['29']));
    L['31'] = r2(L['30'] * 0.20);
    L['32'] = r2(L['27'] + L['31']);
    L['33'] = ti;
    L['34'] = r2(Math.max(0, i.netCapitalGainPlusQd));
    L['35'] = r2(Math.max(0, L['33'] - L['34']));
    L['36'] = r2(L['35'] * 0.20);
    L['37'] = Math.min(L['32'], L['36']);
    L['39'] = L['37'];
    let deduction = L['39'];
    if (R.minimum) {
        L['40'] = minimum;
        L['41'] = Math.max(L['39'], L['40']);
        deduction = L['41'];
    }
    if (net < 0)
        notes.push(`A qualified business net loss of ${(-net).toLocaleString('en-US')} carries forward to next year.`);
    return { form: '8995-A', lines: L, businesses, deduction, qbiLossCarryforward: net < 0 ? -net : 0, reitPtpLossCarryforward: -Math.min(0, r2(L['28'] + L['29'])), notes };
}
