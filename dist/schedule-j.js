const r2 = (n) => Math.round(n * 100) / 100;
const positive = (v) => Math.max(0, Number(v) || 0);
const isBlank = (v) => v === undefined || v === null || String(v) === '';
/**
 * Tax Rate Schedules and capital gain amounts of the base years before the app's own tax years. 2018 to 2020 are for refunds
 * of those years only (src/itemized-deduction-recoveries.ts); read 2026-12-29 in the Form 1040 and Schedule D instructions
 * of each year (irs-prior/i1040gi, i1040sd).
 */
export const BASE_YEAR_TAX_RATES = {
    2018: {
        single: { bracketStarts: [9525, 38700, 82500, 157500, 200000, 500000], gainRateStarts: [38600, 425800] },
        married_joint: { bracketStarts: [19050, 77400, 165000, 315000, 400000, 600000], gainRateStarts: [77200, 479000] },
        married_separate: { bracketStarts: [9525, 38700, 82500, 157500, 200000, 300000], gainRateStarts: [38600, 239500] },
        head_of_household: { bracketStarts: [13600, 51800, 82500, 157500, 200000, 500000], gainRateStarts: [51700, 452400] },
    },
    2019: {
        single: { bracketStarts: [9700, 39475, 84200, 160725, 204100, 510300], gainRateStarts: [39375, 434550] },
        married_joint: { bracketStarts: [19400, 78950, 168400, 321450, 408200, 612350], gainRateStarts: [78750, 488850] },
        married_separate: { bracketStarts: [9700, 39475, 84200, 160725, 204100, 306175], gainRateStarts: [39375, 244425] },
        head_of_household: { bracketStarts: [13850, 52850, 84200, 160700, 204100, 510300], gainRateStarts: [52750, 461700] },
    },
    2020: {
        single: { bracketStarts: [9875, 40125, 85525, 163300, 207350, 518400], gainRateStarts: [40000, 441450] },
        married_joint: { bracketStarts: [19750, 80250, 171050, 326600, 414700, 622050], gainRateStarts: [80000, 496600] },
        married_separate: { bracketStarts: [9875, 40125, 85525, 163300, 207350, 311025], gainRateStarts: [40000, 248300] },
        head_of_household: { bracketStarts: [14100, 53700, 85500, 163300, 207350, 518400], gainRateStarts: [53600, 469050] },
    },
    2021: {
        single: { bracketStarts: [9950, 40525, 86375, 164925, 209425, 523600], gainRateStarts: [40400, 445850] },
        married_joint: { bracketStarts: [19900, 81050, 172750, 329850, 418850, 628300], gainRateStarts: [80800, 501600] },
        married_separate: { bracketStarts: [9950, 40525, 86375, 164925, 209425, 314150], gainRateStarts: [40400, 250800] },
        head_of_household: { bracketStarts: [14200, 54200, 86350, 164900, 209400, 523600], gainRateStarts: [54100, 473750] },
    },
    2022: {
        single: { bracketStarts: [10275, 41775, 89075, 170050, 215950, 539900], gainRateStarts: [41675, 459750] },
        married_joint: { bracketStarts: [20550, 83550, 178150, 340100, 431900, 647850], gainRateStarts: [83350, 517200] },
        married_separate: { bracketStarts: [10275, 41775, 89075, 170050, 215950, 323925], gainRateStarts: [41675, 258600] },
        head_of_household: { bracketStarts: [14650, 55900, 89050, 170050, 215950, 539900], gainRateStarts: [55800, 488500] },
    },
    2023: {
        single: { bracketStarts: [11000, 44725, 95375, 182100, 231250, 578125], gainRateStarts: [44625, 492300] },
        married_joint: { bracketStarts: [22000, 89450, 190750, 364200, 462500, 693750], gainRateStarts: [89250, 553850] },
        married_separate: { bracketStarts: [11000, 44725, 95375, 182100, 231250, 346875], gainRateStarts: [44625, 276900] },
        head_of_household: { bracketStarts: [15700, 59850, 95350, 182100, 231250, 578100], gainRateStarts: [59750, 523050] },
    },
};
/** The bands of a base year in the shape the engine's worksheets read, or undefined for a year not in the table. */
export function baseYearRateBands(year, status) {
    const rates = BASE_YEAR_TAX_RATES[year]?.[status];
    if (!rates)
        return undefined;
    const bands = (percents, starts) => percents.map((rate, i) => ({ rate, min: starts[i], max: starts[i + 1] ?? Infinity }));
    return {
        brackets: bands([0.10, 0.12, 0.22, 0.24, 0.32, 0.35, 0.37], [0, ...rates.bracketStarts]),
        ltcgBrackets: bands([0, 0.15, 0.20], [0, ...rates.gainRateStarts]),
    };
}
/** The lines to copy for a base year, in the order the form gives them: an earlier Schedule J comes before the return. */
export function scheduleJBaseYearSources(year, baseYear) {
    const from = (lines, fallback) => `${lines.map(([scheduleJYear, line]) => `${scheduleJYear} Schedule J line ${line} if you used it`).join('; otherwise ')}; otherwise ${baseYear} Form 1040 line ${fallback}`;
    const yearsBefore = year - baseYear;
    const incomeLines = [[year - 1, '11'], [year - 2, '15'], [year - 3, '3']];
    const taxLines = [[year - 1, '12'], [year - 2, '16'], [year - 3, '4']];
    const forYear = (lines) => (yearsBefore === 3 ? lines : yearsBefore === 2 ? [[year - 1, lines[1][1]], [year - 2, lines[2][1]]] : [[year - 1, lines[2][1]]]);
    return { incomeLabel: `Taxable income: ${from(forYear(incomeLines), '15')}`, taxLabel: `Tax: ${from(forYear(taxLines), '16')}` };
}
export function hasScheduleJFacts(facts) {
    return positive(facts?.electedFarmIncome) > 0;
}
/** The base years for which the taxable income or the tax is not entered; the form can't be figured without them. */
export function missingScheduleJBaseYears(year, facts) {
    return [year - 3, year - 2, year - 1].filter(baseYear => {
        const row = (facts.baseYears || []).find(b => Number(b.year) === baseYear);
        return !row || isBlank(row.tax) || (isBlank(row.taxableIncome) && !(positive(row.amountBelowZero) > 0));
    });
}
/** Taxable Income Worksheet, lines 1 to 5: the negative amount of a base year with no taxable income. */
function taxableIncomeWorksheet(row) {
    const W = {};
    W['1'] = positive(row.amountBelowZero);
    const deductedLoss = positive(row.capitalLossDeducted);
    W['2'] = deductedLoss > 0 ? r2(Math.max(0, deductedLoss + positive(row.capitalLossCarriedToNextYear) - positive(row.scheduleDLine16Loss))) : 0;
    W['3'] = positive(row.netOperatingLoss);
    W['4'] = r2(W['2'] + W['3']);
    W['5'] = r2(Math.max(0, W['1'] - W['4']));
    return W;
}
/** Lines 1 to 23. Call only when missingScheduleJBaseYears is empty. */
export function computeScheduleJ(input) {
    const { year, facts, thisYear } = input;
    const L = {};
    const taxableIncomeWorksheets = {};
    L['1'] = thisYear.taxableIncome;
    L['2a'] = r2(Math.min(positive(facts.electedFarmIncome), L['1']));
    L['2b'] = r2(Math.min(positive(facts.electedNetCapitalGain), thisYear.netCapitalGain, L['2a']));
    L['2c'] = r2(Math.min(positive(facts.electedUnrecaptured1250Gain), thisYear.unrecaptured1250Gain, L['2b']));
    L['3'] = r2(L['1'] - L['2a']);
    L['4'] = L['3'] > 0 ? input.taxThisYear({
        taxableIncome: L['3'], qualifiedDividends: thisYear.qualifiedDividends,
        // The elected gain has left line 3, so it is not among the gains taxed here.
        netCapitalGain: r2(thisYear.netCapitalGain - L['2b']),
        rate28Gain: Math.min(thisYear.rate28Gain, r2(thisYear.netCapitalGain - L['2b'])),
        unrecaptured1250Gain: r2(thisYear.unrecaptured1250Gain - L['2c']),
    }) : 0;
    L['6'] = r2(L['2a'] / 3);
    const gainShare = r2(L['2b'] / 3);
    const unrecaptured1250Share = r2(L['2c'] / 3);
    // [base year, line of its taxable income, line of the amount from line 6, combined line, tax line, line of its own tax]
    const baseYearLines = [
        [year - 3, '5', '6', '7', '8', '19'], [year - 2, '9', '10', '11', '12', '20'], [year - 1, '13', '14', '15', '16', '21']
    ];
    baseYearLines.forEach(([baseYear, incomeLine, shareLine, combinedLine, taxLine, ownTaxLine]) => {
        const row = (facts.baseYears || []).find(b => Number(b.year) === baseYear);
        const typed = Number(row.taxableIncome) || 0;
        L[incomeLine] = typed;
        if (typed === 0 && positive(row.amountBelowZero) > 0) {
            taxableIncomeWorksheets[incomeLine] = taxableIncomeWorksheet(row);
            L[incomeLine] = taxableIncomeWorksheets[incomeLine]['5'] === 0 ? 0 : -taxableIncomeWorksheets[incomeLine]['5'];
        }
        L[shareLine] = L['6'];
        const combined = r2(L[incomeLine] + L['6']);
        // Line 7: "If zero or less, enter -0-". Lines 11 and 15 stay negative.
        L[combinedLine] = combinedLine === '7' ? Math.max(0, combined) : combined;
        L[taxLine] = L[combinedLine] > 0 ? r2(input.taxInBaseYear(baseYear, row.filingStatus || input.filingStatus, {
            taxableIncome: L[combinedLine], qualifiedDividends: positive(row.qualifiedDividends),
            netCapitalGain: r2(positive(row.netCapitalGain) + gainShare), rate28Gain: positive(row.rate28Gain),
            unrecaptured1250Gain: r2(positive(row.unrecaptured1250Gain) + unrecaptured1250Share),
        })) : 0;
        L[ownTaxLine] = positive(row.tax);
    });
    L['17'] = r2(L['4'] + L['8'] + L['12'] + L['16']);
    L['18'] = L['17'];
    L['22'] = r2(L['19'] + L['20'] + L['21']);
    L['23'] = r2(Math.max(0, L['18'] - L['22']));
    return { lines: L, taxableIncomeWorksheets, tax: L['23'] };
}
