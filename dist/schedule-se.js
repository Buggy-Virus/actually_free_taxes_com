const r2 = (n) => Math.round(n * 100) / 100;
const positive = (v) => Math.max(0, Number(v) || 0);
/** Part II amounts by year: line 14 (the most the optional methods can report), the gross farm income test and the net
 * profit test (Schedule SE 2024, 2025, 2026). */
export const SCHEDULE_SE_OPTIONAL_METHOD_LIMITS = {
    2024: { maxOptionalEarnings: 6920, maxGrossFarmIncome: 10380, netProfitBelow: 7493 },
    2025: { maxOptionalEarnings: 7240, maxGrossFarmIncome: 10860, netProfitBelow: 7840 },
    2026: { maxOptionalEarnings: 7560, maxGrossFarmIncome: 11340, netProfitBelow: 8186 },
};
export function computeScheduleSEPerson(inp) {
    const f = inp.facts || {};
    const L = {};
    const notes = [];
    const reasonText = {
        notary_public: 'EN', foreign_social_security_agreement: 'EAS', community_income_of_other_spouse: 'ECI',
    };
    const otherExemptions = Array.from(new Set(inp.exemptReasons.filter(r => reasonText[r]).map(r => reasonText[r])));
    const ministerExempt = inp.exemptReasons.includes('minister_form_4361') || (!!f.form4361Approved && positive(f.ministerialEarnings) > 0);
    const boxes = { form4361: false, form4029: !!f.form4029Approved, otherExemptions };
    const empty = () => ({ lines: L, scheduleTwoBoxes: boxes, tax: 0, netEarnings: 0, notes });
    if (f.form4029Approved) {
        if (inp.farmProfit !== 0 || inp.nonfarmProfit !== 0 || inp.exemptProfit !== 0)
            notes.push('Schedule SE: Form 4029 is approved, so no self-employment tax is figured (Schedule 2 line 4 box 2).');
        return empty();
    }
    const limits = SCHEDULE_SE_OPTIONAL_METHOD_LIMITS[inp.year];
    L['1a'] = r2(inp.farmProfit);
    const crp = positive(f.conservationReservePaymentsWithSocialSecurity);
    L['1b'] = crp > 0 ? -r2(crp) : 0;
    // A minister's pay not on a Schedule C is included on line 2 unless Form 4361 is approved.
    L['2'] = r2(inp.nonfarmProfit + (f.form4361Approved ? 0 : positive(f.ministerialEarnings)));
    // Part II. Net farm profits are line 1a less what line 1b would be; net nonfarm profits are line 2.
    const netFarmProfits = r2(L['1a'] + L['1b']);
    let useFarm = false;
    if (f.useFarmOptionalMethod) {
        const gross = positive(f.grossFarmIncome);
        useFarm = gross <= limits.maxGrossFarmIncome || netFarmProfits < limits.netProfitBelow;
        if (!useFarm)
            notes.push(`Schedule SE Part II: the farm optional method needs gross farm income of $${limits.maxGrossFarmIncome.toLocaleString('en-US')} or less or net farm profits under $${limits.netProfitBelow.toLocaleString('en-US')}; it is not used.`);
    }
    let useNonfarm = false;
    if (f.useNonfarmOptionalMethod) {
        const grossNonfarm = r2(inp.grossNonfarmIncome + positive(f.partnershipGrossNonfarmIncome));
        const reasons = [];
        if (!(L['2'] < limits.netProfitBelow))
            reasons.push(`net nonfarm profits must be under $${limits.netProfitBelow.toLocaleString('en-US')}`);
        if (!(L['2'] < r2(grossNonfarm * 0.72189)))
            reasons.push('net nonfarm profits must be less than 72.189% of gross nonfarm income');
        if (!f.regularlySelfEmployedInPriorYears)
            reasons.push('net earnings must have been $400 or more in 2 of the 3 prior years');
        if ((Number(f.nonfarmOptionalMethodYearsUsedBefore) || 0) >= 5)
            reasons.push('it can be used no more than five times');
        useNonfarm = reasons.length === 0;
        if (!useNonfarm)
            notes.push(`Schedule SE Part II: the nonfarm optional method is not used: ${reasons.join('; ')}.`);
        if (useNonfarm)
            L.grossNonfarmIncome = grossNonfarm;
    }
    if (useFarm || useNonfarm) {
        L['14'] = limits.maxOptionalEarnings;
        L['15'] = useFarm ? Math.min(r2(positive(f.grossFarmIncome) * 2 / 3), limits.maxOptionalEarnings) : 0;
        L['16'] = r2(L['14'] - L['15']);
        L['17'] = useNonfarm ? Math.min(r2(positive(L.grossNonfarmIncome) * 2 / 3), L['16']) : 0;
    }
    const bankruptcyEstateNetProfit = r2(Number(f.chapterElevenBankruptcyNetProfit) || 0);
    if (bankruptcyEstateNetProfit !== 0)
        L['3 Chap. 11 bankruptcy income'] = bankruptcyEstateNetProfit;
    L['3'] = r2((useFarm ? 0 : L['1a'] + L['1b']) + (useNonfarm ? 0 : L['2']) + bankruptcyEstateNetProfit);
    L['4a'] = L['3'] > 0 ? r2(L['3'] * 0.9235) : L['3'];
    L['4b'] = r2((L['15'] || 0) + (L['17'] || 0));
    L['4c'] = r2(L['4a'] + L['4b']);
    const church = positive(f.churchEmployeeIncome);
    L['5a'] = r2(church);
    const line5b = r2(church * 0.9235);
    L['5b'] = line5b < 100 ? 0 : line5b;
    if (ministerExempt) {
        // Line A checkbox with $400 or more of other earnings; otherwise Schedule 2 line 4 box 1 and no Schedule SE.
        if (L['4c'] >= 400)
            L.lineA = 1;
        else if (L['5b'] === 0)
            boxes.form4361 = true;
    }
    if (L['4c'] < 400) {
        if (L['5b'] > 0)
            L['4c'] = 0;
        else {
            if (crp > 0 && L['4a'] < 400 && r2(L['1a'] + L['2']) >= 434)
                notes.push('Schedule SE: lines 4a and 4c are under $400 because of Conservation Reserve Program payments, but lines 1a and 2 total $434 or more, so file Schedule SE through line 4c and enter -0- on Schedule 2 line 4.');
            return empty();
        }
    }
    L['6'] = r2(L['4c'] + L['5b']);
    L['7'] = inp.ssWageLimit;
    L['8a'] = r2(inp.line8a);
    L['8b'] = r2(inp.line8b);
    L['8c'] = r2(inp.line8c);
    L['8d'] = r2(L['8a'] + L['8b'] + L['8c']);
    L['9'] = r2(Math.max(0, L['7'] - L['8d']));
    L['10'] = r2(Math.min(L['6'], L['9']) * 0.124);
    L['11'] = r2(L['6'] * 0.029);
    L['12'] = r2(L['10'] + L['11']);
    L['13'] = r2(L['12'] * 0.5);
    return { lines: L, scheduleTwoBoxes: boxes, tax: L['12'], netEarnings: L['6'], notes };
}
