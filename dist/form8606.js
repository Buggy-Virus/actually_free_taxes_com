const r2 = (n) => Math.round(n * 100) / 100;
const pos = (v) => Math.max(0, Number(v) || 0);
/** Lines 10 and Worksheet 1-1 line 7: "a decimal rounded to at least 3 places", not more than 1.000. Three places used. */
const ratio = (numerator, denominator) => denominator > 0 ? Math.min(1, Math.round(numerator / denominator * 1000) / 1000) : 1;
/** Line 20: "Do not enter more than $10,000 reduced by the total of all your prior qualified first-time homebuyer distributions". */
export const FIRST_TIME_HOMEBUYER_LIMIT = 10000;
/** Shares `total` over the rows in proportion to `part`, the last row taking the cents left over. */
function share(total, rows, part, into) {
    const base = rows.reduce((t, r) => t + part(r), 0);
    const used = rows.filter(r => part(r) > 0);
    let left = r2(total);
    used.forEach((r, i) => {
        const amount = i === used.length - 1 ? left : r2(total * part(r) / base);
        into[r.id] = r2((into[r.id] || 0) + amount);
        left = r2(left - amount);
    });
}
export function computeForm8606(input) {
    const L = {};
    const notes = [];
    const facts = input.facts;
    const line7 = r2(input.rows.reduce((t, r) => t + r.traditional, 0));
    const line8 = r2(input.rows.reduce((t, r) => t + r.converted, 0));
    const line19 = r2(input.rows.reduce((t, r) => t + r.roth, 0));
    const hasTraditionalOut = line7 > 0 || line8 > 0;
    // Part I.
    L['1'] = r2(pos(input.nondeductibleContributions));
    L['2'] = r2(pos(facts?.traditionalBasisBeforeThisYear));
    L['3'] = r2(L['1'] + L['2']);
    let figuresTraditional = false;
    let worksheet11;
    let taxableForIraModifiedAgi = 0;
    if (!hasTraditionalOut) {
        // "In 2025, did you take a distribution ... or make a Roth IRA conversion? No: Enter the amount from line 3 on line 14."
        L['14'] = L['3'];
    }
    else if (!facts) {
        notes.push('Form 8606: the traditional IRA distributions keep their Form 1099-R box 2a amounts. Enter the year-end value of your traditional IRAs (line 6) in the Form 8606 panel to figure the nontaxable part.');
    }
    else {
        figuresTraditional = true;
        L['4'] = r2(Math.min(L['1'], pos(facts.nondeductibleContributionsMadeNextYear)));
        L['5'] = r2(L['3'] - L['4']);
        const value = r2(pos(facts.traditionalIraValueAtYearEnd));
        const useWorksheet = input.phaseoutApplies && input.traditionalContributionsThisYear > 0;
        if (useWorksheet && input.qualifiedCharitableDistributions > 0) {
            notes.push('Pub. 590-B Worksheet 1-1 with a qualified charitable distribution in the same year is not built: Form 8606 lines 6 to 15c are used.');
        }
        if (useWorksheet && input.qualifiedCharitableDistributions === 0) {
            const W = {};
            W['1'] = L['2'];
            W['2'] = r2(pos(input.traditionalContributionsThisYear));
            W['3'] = r2(W['1'] + W['2']);
            W['4'] = value;
            W['5'] = r2(line7 + line8);
            W['6'] = r2(W['4'] + W['5']);
            W['7'] = ratio(W['3'], W['6']);
            W['8'] = r2(W['5'] * W['7']);
            W['9'] = r2(W['5'] - W['8']);
            // Note under the worksheet: line 10 is line 9 times the converted amount divided by line 5.
            W['10'] = line8 > 0 ? r2(W['9'] * line8 / W['5']) : 0;
            W['11'] = r2(W['9'] - W['10']);
            worksheet11 = W;
            taxableForIraModifiedAgi = W['9'];
        }
        if (worksheet11 && L['5'] >= worksheet11['8']) {
            // Steps 5 to 8: lines 6 to 12 are left blank; line 13 is worksheet line 8, line 15a worksheet line 11 (line 9
            // without a conversion), and line 18 worksheet line 10, so line 17 is line 16 less worksheet line 10.
            const W = worksheet11;
            L['13'] = W['8'];
            L['14'] = r2(L['3'] - L['13']);
            L['15a'] = W['11'];
            if (line8 > 0) {
                L['16'] = line8;
                L['18'] = W['10'];
                L['17'] = r2(L['16'] - L['18']);
            }
        }
        else {
            L['6'] = value;
            L['7'] = line7;
            L['8'] = line8;
            L['9'] = r2(L['6'] + L['7'] + L['8']);
            L['10'] = ratio(L['5'], L['9']);
            L['11'] = r2(L['8'] * L['10']);
            L['12'] = r2(L['7'] * L['10']);
            L['13'] = r2(L['11'] + L['12']);
            L['14'] = r2(L['3'] - L['13']);
            L['15a'] = r2(L['7'] - L['12']);
            if (line8 > 0) {
                L['16'] = L['8'];
                L['17'] = L['11'];
                L['18'] = r2(Math.max(0, L['16'] - L['17']));
            }
            if (!worksheet11)
                taxableForIraModifiedAgi = r2(L['15a'] + (L['18'] || 0));
        }
        // Line 15b (qualified disaster distributions, Form 8915-F) is not built; the Line 15c Worksheet repayments neither.
        L['15b'] = 0;
        L['15c'] = r2(Math.max(0, L['15a'] - L['15b']));
    }
    // Part III.
    let figuresRoth = false;
    if (line19 > 0 && !facts) {
        notes.push('Form 8606 Part III: the Roth IRA distributions keep their Form 1099-R box 2a amounts. Enter your Roth IRA basis in the Form 8606 panel to figure the taxable part.');
    }
    else if (line19 > 0 && facts) {
        figuresRoth = true;
        L['19'] = line19;
        L['20'] = r2(Math.min(pos(facts.firstTimeHomebuyerExpenses), Math.max(0, FIRST_TIME_HOMEBUYER_LIMIT - pos(facts.priorFirstTimeHomebuyerDistributions))));
        L['21'] = r2(Math.max(0, L['19'] - L['20']));
        L['22'] = r2(pos(facts.rothContributionBasisBeforeThisYear) + pos(input.rothContributionsThisYear));
        if (L['21'] > 0) {
            L['23'] = r2(Math.max(0, L['21'] - L['22']));
            if (L['23'] > 0) {
                // Line 24: earlier conversions and rollovers, plus this year's line 16 ("line 16 of your 2001 through 2025 Forms 8606").
                L['24'] = r2(pos(facts.rothConversionBasisBeforeThisYear) + (L['16'] || line8));
                L['25a'] = r2(Math.max(0, L['23'] - L['24']));
                L['25b'] = 0;
                L['25c'] = L['25a'];
            }
        }
    }
    const rowTaxable = {};
    if (figuresTraditional) {
        share(L['15c'], input.rows, r => r.traditional, rowTaxable);
        share(L['18'] || 0, input.rows, r => r.converted, rowTaxable);
    }
    if (figuresRoth)
        share(L['25c'] || 0, input.rows, r => r.roth, rowTaxable);
    let modifiedAgiRowTaxable = rowTaxable;
    if (worksheet11) {
        modifiedAgiRowTaxable = {};
        share(worksheet11['11'], input.rows, r => r.traditional, modifiedAgiRowTaxable);
        share(worksheet11['10'], input.rows, r => r.converted, modifiedAgiRowTaxable);
        if (figuresRoth)
            share(L['25c'] || 0, input.rows, r => r.roth, modifiedAgiRowTaxable);
    }
    return {
        owner: input.owner,
        lines: L,
        worksheet11,
        traditionalTaxable: figuresTraditional ? L['15c'] : 0,
        conversionTaxable: figuresTraditional ? (L['18'] || 0) : 0,
        rothTaxable: figuresRoth ? (L['25c'] || 0) : 0,
        taxableForIraModifiedAgi,
        figuresTraditional,
        figuresRoth,
        rowTaxable,
        modifiedAgiRowTaxable,
        notes,
    };
}
