const r2 = (n) => Math.round(n * 100) / 100;
const pos = (n) => Math.max(0, n);
const amount = (v) => Math.max(0, Number(v) || 0);
/** "Enter the result as a decimal (rounded to at least three places)": three places, as the line 12b example (0.333). */
const decimal3 = (n) => Math.round(n * 1000) / 1000;
/** Line 2 amount (and Who Must File condition 1) and the itemizer's base amount, by year. */
export const FORM_8615_THRESHOLDS = {
    2024: { threshold: 2600, itemizerBase: 1300 },
    2025: { threshold: 2700, itemizerBase: 1350 },
    2026: { threshold: 2700, itemizerBase: 1350 },
};
export function hasForm8615ParentFacts(f) {
    return !!f && (f.parentTaxableIncome !== undefined && String(f.parentTaxableIncome) !== '');
}
/**
 * The tax of a child who files Form 8615. `taxAt` figures the tax on an amount at a filing status with the worksheet the
 * amounts call for (Tax Table / Tax Computation Worksheet, Qualified Dividends and Capital Gain Tax Worksheet, Schedule D
 * Tax Worksheet).
 */
export function computeForm8615(child, facts, taxAt) {
    const { year } = child;
    const amounts = FORM_8615_THRESHOLDS[year];
    const notes = [];
    const L = {};
    // Line 1. No earned income: AGI. Otherwise the Child's Unearned Income Worksheet (line 9 less earned income and the
    // early withdrawal penalty), or the Alternate Worksheet when there is a net self-employment loss, an NOL deduction or a
    // foreign exclusion (line 9 plus those, less earned income and the penalty).
    let line1Method;
    if (child.earnedIncome <= 0 && child.alternateWorksheetAddBack <= 0) {
        line1Method = 'agi';
        L[1] = r2(child.adjustedGrossIncome);
    }
    else if (child.alternateWorksheetAddBack > 0) {
        line1Method = 'alternate';
        L[1] = r2(child.totalIncome + child.alternateWorksheetAddBack - (child.earnedIncome + child.earlyWithdrawalPenalty));
    }
    else {
        line1Method = 'child_unearned_income';
        L[1] = r2(child.totalIncome - (child.earnedIncome + child.earlyWithdrawalPenalty));
    }
    // Line 2: $2,700 ($2,600 for 2024); an itemizer enters the larger of $1,350 ($1,300) plus the Schedule A deductions
    // directly connected with the unearned income, or $2,700.
    const directlyConnected = amount(facts.directlyConnectedItemizedDeductions);
    L[2] = child.itemizes ? Math.max(amounts.itemizerBase + directlyConnected, amounts.threshold) : amounts.threshold;
    L[3] = r2(L[1] - L[2]);
    L[4] = r2(child.taxableIncome);
    L[5] = r2(pos(Math.min(L[3], L[4])));
    const included = {
        line5QualifiedDividends: 0, line5NetCapitalGain: 0,
        line8QualifiedDividends: 0, line8NetCapitalGain: 0, line8Rate28Gain: 0, line8Unrecaptured1250Gain: 0,
        line14QualifiedDividends: 0, line14NetCapitalGain: 0,
    };
    const result = {
        year, lines: L, line1Method, included, methods: { line17: child.regularTaxMethod }, applies: false,
        tax: r2(child.regularTax), notes,
    };
    if (L[3] <= 0 || L[5] <= 0) {
        notes.push(`Form 8615: line ${L[3] <= 0 ? '3' : '5'} is zero or less, so the form stops there (attach it) and the tax is figured the normal way.`);
        return result;
    }
    result.applies = true;
    // Line 5 Worksheets: the qualified dividends and net capital gain included on line 5.
    const qd = pos(child.qualifiedDividends), ncg = pos(child.netCapitalGain);
    let qd5 = 0, ncg5 = 0;
    if (qd > 0 || ncg > 0) {
        const W = {};
        W[1] = qd;
        W[2] = ncg;
        if (L[5] < L[3]) {
            result.line5Worksheet = 3;
            W[3] = W[1] + W[2];
            W[4] = decimal3(W[1] / W[3]);
            W[5] = child.itemizes ? amount(facts.itemizedDeductionsForDividendsAndGains) : 0;
            W[6] = r2(W[4] * W[5]);
            W[7] = r2(W[5] - W[6]);
            W[8] = r2(W[2] - W[7]);
            W[9] = r2(W[1] - W[6]);
            W[10] = 0;
            W[11] = r2(child.itemizes ? pos(child.deduction - W[5]) : child.deduction);
            W[12] = W[10] + W[11];
            W[13] = r2(child.adjustedGrossIncome);
            W[14] = W[13] > 0 ? Math.min(1, decimal3(W[3] / W[13])) : 1;
            W[15] = r2(W[12] * W[14]);
            W[16] = r2(W[15] * W[4]);
            W[17] = r2(W[15] - W[16]);
            W[18] = qd5 = r2(Math.min(L[5], pos(W[9] - W[16])));
            W[19] = ncg5 = r2(Math.min(L[5] - W[18], pos(W[8] - W[17])));
        }
        else if (L[2] === amounts.threshold) {
            result.line5Worksheet = 1;
            W[3] = L[1];
            W[4] = Math.min(1, decimal3(W[1] / W[3]));
            W[5] = Math.min(1, decimal3(W[2] / W[3]));
            W[6] = r2(amounts.threshold * W[4]);
            W[7] = r2(amounts.threshold * W[5]);
            W[8] = qd5 = r2(Math.min(L[5], pos(W[1] - W[6])));
            W[9] = ncg5 = r2(Math.min(L[5] - W[8], pos(W[2] - W[7])));
        }
        else {
            result.line5Worksheet = 2;
            W[3] = W[1] + W[2];
            W[4] = decimal3(W[1] / W[3]);
            W[5] = amount(facts.itemizedDeductionsForDividendsAndGains);
            W[6] = r2(W[4] * W[5]);
            W[7] = r2(W[5] - W[6]);
            W[8] = r2(W[2] - W[7]);
            W[9] = r2(W[1] - W[6]);
            W[10] = L[1];
            W[11] = Math.min(1, decimal3(W[1] / W[10]));
            W[12] = Math.min(1 - W[11], decimal3(W[2] / W[10]));
            W[13] = r2(amounts.itemizerBase * W[11]);
            W[14] = r2(amounts.itemizerBase * W[12]);
            W[15] = qd5 = r2(Math.min(L[5], pos(W[9] - W[13])));
            W[16] = ncg5 = r2(Math.min(L[5] - W[15], pos(W[8] - W[14])));
        }
        result.line5WorksheetLines = W;
    }
    included.line5QualifiedDividends = qd5;
    included.line5NetCapitalGain = ncg5;
    // Worksheets 1 and 2 for line 11 of the Schedule D Tax Worksheet: the child's part of its 28% rate gain and unrecaptured
    // section 1250 gain is its Schedule D amount times (net capital gain on line 5 / net capital gain).
    const share = ncg > 0 ? ncg5 / ncg : 0;
    const child28On5 = r2(pos(child.rate28Gain) * share);
    const child1250On5 = r2(pos(child.unrecaptured1250Gain) * share);
    // Part II.
    const parentStatus = facts.parentFilingStatus || 'married_joint';
    if (!facts.parentFilingStatus)
        notes.push('Form 8615 line C: the parent\'s filing status is not entered; married filing jointly is used.');
    L[6] = r2(pos(Number(facts.parentTaxableIncome) || 0));
    L[7] = r2(amount(facts.otherChildrenNetUnearnedIncome));
    L[8] = r2(L[5] + L[6] + L[7]);
    included.line8QualifiedDividends = r2(amount(facts.parentQualifiedDividends) + qd5 + amount(facts.otherChildrenQualifiedDividends));
    included.line8NetCapitalGain = r2(amount(facts.parentNetCapitalGain) + ncg5 + amount(facts.otherChildrenNetCapitalGain));
    included.line8Rate28Gain = r2(amount(facts.parentRate28Gain) + child28On5 + amount(facts.otherChildrenRate28Gain));
    included.line8Unrecaptured1250Gain = r2(amount(facts.parentUnrecaptured1250Gain) + child1250On5 + amount(facts.otherChildrenUnrecaptured1250Gain));
    // Line 35 of the line 9 Schedule D Tax Worksheet: the Schedule D line 19 amounts of the child, the parent and the other
    // children, in full.
    const line19Total = pos(child.unrecaptured1250Gain) + amount(facts.parentUnrecaptured1250Gain) + amount(facts.otherChildrenUnrecaptured1250Gain);
    // "Use Schedule J to figure the line 9 tax on Form 8615 if Schedule J is used to figure the tax on the parent's return":
    // a worksheet Schedule J with line 8 on line 1 and the parent's lines 2a-2c, 5-16 and 19-22.
    const parentElected = Math.min(amount(facts.parentScheduleJElectedFarmIncome), L[8]);
    const parentElectedGain = parentElected > 0 ? Math.min(amount(facts.parentScheduleJElectedNetCapitalGain), included.line8NetCapitalGain, parentElected) : 0;
    const parentElected1250 = Math.min(amount(facts.parentScheduleJElectedUnrecaptured1250Gain), parentElectedGain);
    const line9 = taxAt(parentStatus, {
        taxableIncome: r2(L[8] - parentElected), qualifiedDividends: included.line8QualifiedDividends, netCapitalGain: r2(included.line8NetCapitalGain - parentElectedGain),
        rate28Gain: included.line8Rate28Gain, unrecaptured1250Gain: r2(pos(included.line8Unrecaptured1250Gain - parentElected1250)), scheduleDLine19ForLine35: r2(pos(line19Total - parentElected1250)),
    }, '9');
    L[9] = r2(line9.tax);
    result.methods.line9 = line9.method;
    if (parentElected > 0) {
        L[9] = r2(pos(line9.tax + amount(facts.parentScheduleJBaseYearTaxes) - amount(facts.parentScheduleJLine22)));
        result.methods.line9 = 'schedule_j';
        notes.push('Form 8615 line 9: figured on a worksheet Schedule J with the parent\'s elected farm income and base-year amounts; check the box on line 9.');
    }
    L[10] = r2(amount(facts.parentTax));
    L[11] = r2(L[9] - L[10]);
    if (L[7] > 0) {
        L['12a'] = r2(L[5] + L[7]);
        L['12b'] = decimal3(L[5] / L['12a']);
        L[13] = r2(L[11] * L['12b']);
    }
    else {
        L[13] = L[11];
    }
    // Part III. Line 14 and its qualified dividends and net capital gain: the child's amounts less those on line 5.
    if (L[4] === L[5]) {
        L[14] = 0;
        L[15] = 0;
    }
    else {
        L[14] = r2(L[4] - L[5]);
        included.line14QualifiedDividends = r2(qd - qd5);
        included.line14NetCapitalGain = r2(ncg - ncg5);
        const line15 = taxAt(child.childFilingStatus, {
            taxableIncome: L[14], qualifiedDividends: included.line14QualifiedDividends, netCapitalGain: included.line14NetCapitalGain,
            rate28Gain: r2(pos(child.rate28Gain) - child28On5), unrecaptured1250Gain: r2(pos(child.unrecaptured1250Gain) - child1250On5),
            scheduleDLine19ForLine35: pos(child.unrecaptured1250Gain),
        }, '15');
        L[15] = r2(line15.tax);
        result.methods.line15 = line15.method;
    }
    L[16] = r2(L[13] + L[15]);
    L[17] = r2(child.regularTax);
    L[18] = Math.max(L[16], L[17]);
    result.tax = L[18];
    notes.push(`Form 8615: line 18 (Form 1040 line 16) is ${L[18] === L[17] && L[16] < L[17] ? 'line 17, the tax on all the child\'s taxable income at the child\'s rate' : 'line 16, the parent\'s rate on net unearned income plus the child\'s rate on the rest'}.`);
    return result;
}
