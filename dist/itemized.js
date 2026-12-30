const r2 = (n) => Math.round(n * 100) / 100;
const pos = (v) => Math.max(0, Number(v) || 0);
/**
 * Schedule A line 5e. For 2024 the limit is $10,000 ($5,000 married filing separately). For 2025 and 2026 the State and
 * Local Tax Deduction Worksheet: the $40,000 ($40,400) limit less 30% of modified AGI over $500,000 ($505,000), not
 * below $10,000, then half of that if married filing separately. The married-separate threshold is half, and so is the
 * result, so a separate filer's limit falls by 15% of the excess, not 30%.
 */
export function saltLimitWorksheet(rules, isMfs, magi, line5d) {
    const L = {};
    L['1'] = rules.cap;
    L['4'] = r2(magi);
    L['5'] = isMfs ? rules.phaseoutStartMfs : rules.phaseoutStart;
    L['6'] = Number.isFinite(L['5']) ? r2(Math.max(0, L['4'] - L['5'])) : 0;
    L['7'] = r2(L['6'] * rules.phaseoutRate);
    L['8'] = r2(L['1'] - L['7']);
    L['9'] = Math.max(L['8'], rules.floor);
    const limit = r2(isMfs ? L['9'] / 2 : L['9']);
    L['10'] = r2(Math.min(limit, pos(line5d)));
    return { lines: L, limit, deduction: L['10'] };
}
const NO_HOMES_WITH_BOTH_USES = { keysOfPropertiesNotQualified: [], shareInBusinessOrRentalByKey: {} };
export const MORTGAGE_INSURANCE_RULES = {
    2024: null,
    2025: null,
    // Pub. 936 (2026 draft): limited above $100,000 ($50,000), none above $109,000 ($54,500); steps from the 2021 worksheet.
    2026: { threshold: 100000, thresholdMfs: 50000, step: 1000, stepMfs: 500, span: 10000, spanMfs: 5000 },
};
function categoryFromDate(date) {
    if (!date || !/^\d{4}-\d{2}-\d{2}/.test(date))
        return null;
    if (date <= '1987-10-13')
        return 'grandfathered';
    if (date <= '2017-12-15')
        return 'before_dec_16_2017';
    return 'after_dec_15_2017';
}
/**
 * Schedule A lines 8a-8e. Each Form 1098 (or loan without one) is a row: box 1 interest and box 6 points, the average
 * balance for the year (box 2, the principal at the start of the year, unless an average is entered; Pub. 936 allows
 * the highest balance), and the Table 1 category from box 3 unless one is chosen. When every qualified loan has a
 * balance and their total is above the qualified loan limit, Table 1 line 14 limits interest and points alike. Interest
 * on debt not used to buy, build or improve the home is left out. `typedInterest` (an amount typed before Forms 1098
 * had a list) is added to line 8b as entered.
 */
export function computeHomeMortgageInterest(year, isMfs, agi, forms, typedInterest, homesWithBothUses = NO_HOMES_WITH_BOTH_USES) {
    const { loans, table1, proceedsNotAllUsedForHome, notes } = figureMortgageLoans(isMfs, forms, homesWithBothUses.keysOfPropertiesNotQualified);
    const personalShareOf = (oneHomeLoan) => 1 - (homesWithBothUses.shareInBusinessOrRentalByKey[oneHomeLoan.propertySecuringLoan] || 0);
    // Points on a rented home are spread over the loan (Pub. 936, Points), so none are deducted here.
    const personalInterestOf = (oneHomeLoan) => r2((oneHomeLoan.propertySecuringLoan.startsWith('rental:') ? oneHomeLoan.deductibleInterestWithoutPoints : oneHomeLoan.deductible) * personalShareOf(oneHomeLoan));
    const line8a = r2(loans.filter(l => l.onForm1098).reduce((t, l) => t + personalInterestOf(l), 0));
    const line8b = r2(loans.filter(l => !l.onForm1098).reduce((t, l) => t + personalInterestOf(l), 0) + pos(typedInterest));
    // Line 8d (2026): premiums on home acquisition debt, reduced by the AGI phase-out.
    const premiums = r2(loans.filter(l => isLoanForQualifiedHome(l, homesWithBothUses.keysOfPropertiesNotQualified)).reduce((t, l) => t + r2(l.mortgageInsurancePremiums * personalShareOf(l)), 0));
    const { line8d, mortgageInsuranceWorksheet } = figureMortgageInsurancePremiums(year, isMfs, agi, premiums);
    if (!MORTGAGE_INSURANCE_RULES[year] && premiums > 0)
        notes.push(`Mortgage insurance premiums (box 5) are not deductible for ${year} (Schedule A line 8d is reserved).`);
    return { line8a, line8b, line8d, line8e: r2(line8a + line8b + line8d), table1, loans, proceedsNotAllUsedForHome, mortgageInsuranceWorksheet, notes };
}
/** The Mortgage Insurance Premiums Deduction Worksheet (2026). */
export function figureMortgageInsurancePremiums(year, isMfs, agi, insurancePremiumsPaid) {
    const mip = MORTGAGE_INSURANCE_RULES[year];
    if (!mip || insurancePremiumsPaid <= 0)
        return { line8d: 0, mortgageInsuranceWorksheet: null };
    const W = { '1': insurancePremiumsPaid, '2': r2(agi), '3': isMfs ? mip.thresholdMfs : mip.threshold };
    if (W['2'] > W['3']) {
        const step = isMfs ? mip.stepMfs : mip.step;
        W['4'] = Math.ceil(r2(W['2'] - W['3']) / step) * step;
        W['5'] = Math.min(1, W['4'] / (isMfs ? mip.spanMfs : mip.span));
        W['6'] = r2(W['1'] * W['5']);
        W['7'] = r2(W['1'] - W['6']);
    }
    else {
        W['7'] = W['1'];
    }
    return { line8d: W['7'], mortgageInsuranceWorksheet: W };
}
export const arePremiumsTreatedAsInterest = (year) => !!MORTGAGE_INSURANCE_RULES[year];
/** The part of a year's premiums that Schedule A allows at this income, from 0 to 1. */
export const premiumShareAllowed = (year, isMfs, agi) => {
    const { mortgageInsuranceWorksheet } = figureMortgageInsurancePremiums(year, isMfs, agi, 1);
    return mortgageInsuranceWorksheet ? 1 - (mortgageInsuranceWorksheet['5'] || 0) : 0;
};
const isLoanForQualifiedHome = (oneHomeLoan, keysOfPropertiesNotQualified) => oneHomeLoan.category !== 'not_home_acquisition' && !keysOfPropertiesNotQualified.includes(oneHomeLoan.propertySecuringLoan);
/**
 * Each loan with the part of its interest within the debt limit (Pub. 936 Table 1), as if every home had only personal
 * use. Form 8829 and Schedule E need it before adjusted gross income is known; nothing here depends on that.
 */
export function figureMortgageLoans(isMfs, forms, keysOfPropertiesNotQualified) {
    const notes = [];
    const loans = (forms || []).map(f => {
        const chosen = f.debtCategory && f.debtCategory !== 'auto' ? f.debtCategory : null;
        const dated = categoryFromDate(f.originationDate);
        const category = chosen || dated || 'after_dec_15_2017';
        const avgTyped = Number(f.averageBalance);
        const averageBalance = avgTyped > 0 ? avgTyped : (pos(f.outstandingPrincipal) > 0 ? pos(f.outstandingPrincipal) : null);
        return {
            lender: f.lender || 'Lender',
            category,
            categoryFromDate: !chosen,
            undated: !chosen && !dated,
            averageBalance,
            interest: pos(f.mortgageInterest),
            points: pos(f.points),
            onForm1098: !f.notOnForm1098,
            deductible: 0,
            deductibleInterestWithoutPoints: 0,
            mortgageInsurancePremiums: pos(f.mortgageInsurancePremiums),
            realEstateTaxes: pos(f.realEstateTaxes),
            propertySecuringLoan: f.propertySecuringLoan || '',
        };
    });
    const qualified = loans.filter(l => isLoanForQualifiedHome(l, keysOfPropertiesNotQualified));
    const proceedsNotAllUsedForHome = loans.some(l => l.category === 'not_home_acquisition');
    if (proceedsNotAllUsedForHome)
        notes.push('Interest on a loan not used to buy, build or substantially improve the home is not home mortgage interest (it may be deductible elsewhere if the money went to a business or investment; Pub. 936 line 16).');
    if (qualified.some(l => l.undated)) {
        notes.push('A loan without a box 3 origination date is treated as debt taken out after December 15, 2017 (the $750,000 limit).');
    }
    let table1 = null;
    let ratio = 1;
    const allHaveBalance = qualified.length > 0 && qualified.every(l => l.averageBalance !== null);
    if (qualified.length > 0 && !allHaveBalance) {
        notes.push('Enter box 2 (or the average balance) for every mortgage to apply the $750,000 / $1,000,000 debt limit; without it the interest is deducted in full.');
    }
    if (allHaveBalance) {
        const sum = (c) => r2(qualified.filter(l => l.category === c).reduce((t, l) => t + (l.averageBalance || 0), 0));
        const T = {};
        T['1'] = sum('grandfathered');
        T['2'] = sum('before_dec_16_2017');
        T['3'] = isMfs ? 500000 : 1000000;
        T['4'] = Math.max(T['1'], T['3']);
        T['5'] = r2(T['1'] + T['2']);
        T['6'] = Math.min(T['4'], T['5']);
        const post = sum('after_dec_15_2017');
        const limit750 = isMfs ? 375000 : 750000;
        if (post === 0 || T['6'] >= limit750) {
            T['11'] = T['6'];
        }
        else {
            T['7'] = post;
            T['8'] = limit750;
            T['9'] = Math.max(T['6'], T['8']);
            T['10'] = r2(T['6'] + T['7']);
            T['11'] = Math.min(T['9'], T['10']);
        }
        T['12'] = r2(T['1'] + T['2'] + post);
        if (T['11'] < T['12']) {
            T['13'] = r2(qualified.reduce((t, l) => t + l.interest, 0));
            // Line 14: "Enter the result as a decimal amount (rounded to three places)".
            T['14'] = Math.round((T['11'] / T['12']) * 1000) / 1000;
            T['15'] = r2(T['13'] * T['14']);
            T['16'] = r2(T['13'] - T['15']);
            ratio = T['14'];
            table1 = T;
            notes.push(`Mortgage balances of ${T['12'].toLocaleString('en-US')} are above the qualified loan limit of ${T['11'].toLocaleString('en-US')}: ${Math.round(ratio * 1000) / 10}% of the interest and points is deductible (Pub. 936 Table 1).`);
        }
    }
    qualified.forEach(l => { l.deductible = r2((l.interest + l.points) * ratio); l.deductibleInterestWithoutPoints = r2(l.interest * ratio); });
    return { loans, table1, proceedsNotAllUsedForHome, notes };
}
const CATEGORIES = ['cash60', 'noncash50', 'capitalGain30', 'other30', 'capitalGain20'];
/** The contributions of the year by Worksheet 2 category; a return saved before WP-F6 has one amount, cash to 50% limit organizations. */
export function charityContributions(inp) {
    return {
        cash60: pos(inp?.charity),
        noncash50: pos(inp?.charityNoncash50),
        capitalGain30: pos(inp?.charityCapitalGain50),
        other30: pos(inp?.charityOther30),
        capitalGain20: pos(inp?.charityCapitalGain20),
    };
}
/**
 * Pub. 526 Worksheet 2. Carryovers from earlier years are added to the category they had in the year of the gift
 * ("contributions you carry over are subject to the same percentage limits"); in each category this year's gifts are
 * deducted first. Because a carryover to a 50% limit organization sits in lines 8-10, it is used before this year's
 * gifts to other organizations (Pub. 526 Carryovers, Example 2). Qualified conservation contributions (lines 1-2) have
 * no input.
 */
export function charityWorksheet2(agi, current, carryover) {
    const carry = { cash60: pos(carryover?.cash60), noncash50: pos(carryover?.noncash50), capitalGain30: pos(carryover?.capitalGain30), other30: pos(carryover?.other30), capitalGain20: pos(carryover?.capitalGain20) };
    const tot = (k) => r2(current[k] + carry[k]);
    const L = {};
    const z = (n) => r2(Math.max(0, n));
    L['4'] = tot('capitalGain20'); // lines 4 and 6
    L['5'] = tot('other30'); // lines 5 and 7
    L['8'] = tot('capitalGain30');
    L['9'] = tot('noncash50');
    L['10'] = tot('cash60');
    L['11'] = z(agi);
    L['12'] = r2(L['11'] * 0.6);
    L['13'] = L['10'] > 0 ? Math.min(L['10'], L['12']) : 0;
    L['14'] = z(L['10'] - L['13']);
    L['15'] = r2(L['11'] * 0.5);
    L['16'] = z(L['15'] - L['13']);
    L['17'] = L['9'] > 0 ? Math.min(L['9'], L['16']) : 0;
    L['18'] = z(L['9'] - L['17']);
    L['19'] = r2(L['11'] * 0.5);
    L['20'] = r2(L['8'] + L['9'] + L['10']);
    L['21'] = z(L['19'] - L['20']);
    L['22'] = r2(L['11'] * 0.3);
    L['23'] = L['5'];
    L['24'] = L['23'] > 0 ? Math.min(L['21'], L['22'], L['23']) : 0;
    L['25'] = z(L['23'] - L['24']);
    L['26'] = r2(L['11'] * 0.5);
    L['27'] = r2(L['9'] + L['10']);
    L['28'] = z(L['26'] - L['27']);
    L['29'] = r2(L['11'] * 0.3);
    L['30'] = L['8'] > 0 ? Math.min(L['8'], L['28'], L['29']) : 0;
    L['31'] = z(L['8'] - L['30']);
    L['32'] = r2(L['11'] * 0.5);
    L['33'] = r2(L['13'] + L['17'] + L['24'] + L['30']);
    L['34'] = z(L['32'] - L['33']);
    L['35'] = r2(L['11'] * 0.3);
    L['36'] = z(L['35'] - L['24']);
    L['37'] = z(L['35'] - L['30']);
    L['38'] = r2(L['11'] * 0.2);
    L['39'] = L['4'];
    L['40'] = L['39'] > 0 ? Math.min(L['34'], L['36'], L['37'], L['38'], L['39']) : 0;
    L['41'] = z(L['39'] - L['40']);
    L['52'] = r2(L['13'] + L['17'] + L['24'] + L['30'] + L['40']);
    const deductibleBy = { cash60: L['13'], noncash50: L['17'], capitalGain30: L['30'], other30: L['24'], capitalGain20: L['40'] };
    const carryoverOut = {};
    let carryoverDeducted = 0;
    CATEGORIES.forEach(k => {
        carryoverDeducted += Math.max(0, deductibleBy[k] - current[k]);
        carryoverOut[k] = z(tot(k) - deductibleBy[k]);
    });
    const carryoverOutTotal = r2(CATEGORIES.reduce((t, k) => t + carryoverOut[k], 0));
    return { lines: L, deduction: L['52'], carryoverDeducted: r2(carryoverDeducted), carryoverOut, carryoverOutTotal };
}
