const r2 = (n) => Math.round(n * 100) / 100;
const positive = (v) => Math.max(0, Number(v) || 0);
export function earnedIncomeFromSelfEmployment(inp) {
    const { facts } = inp;
    const notes = [];
    if (facts.form4029Approved || !inp.scheduleSE) {
        return { addedToWages: 0, addedToWagesOnSchedule8812Worksheet: 0, ministerHousingAndMeals: 0, usesOptionalMethod: false, isMinisterOrChurchEmployee: false, isMinisterWithPayOnLine1z: false, notes };
    }
    const L = inp.scheduleSE.lines;
    const filesScheduleSE = L['13'] !== undefined;
    const optionalFarm = positive(L['15']);
    const usesOptionalMethod = optionalFarm > 0 || positive(L['17']) > 0;
    const halfOfTax = L['13'] || 0;
    // Schedule 8812 worksheet: the profits themselves (line 2e: the smaller of a farm profit and Schedule SE line 15).
    const farmOnWorksheet = optionalFarm > 0 && inp.farmProfit > 0 ? Math.min(inp.farmProfit, optionalFarm) : inp.farmProfit;
    const addedToWagesOnSchedule8812Worksheet = r2(inp.nonfarmProfit + farmOnWorksheet - halfOfTax);
    if (!filesScheduleSE) {
        return { addedToWages: r2(inp.farmProfit + inp.nonfarmProfit), addedToWagesOnSchedule8812Worksheet, ministerHousingAndMeals: 0, usesOptionalMethod: false, isMinisterOrChurchEmployee: false, isMinisterWithPayOnLine1z: false, notes };
    }
    const ministerialPay = facts.form4361Approved ? 0 : positive(facts.ministerialEarnings);
    let ministerialPayInWages = 0;
    if (ministerialPay > 0) {
        if (facts.ministerialPayInWages === undefined || String(facts.ministerialPayInWages) === '') {
            ministerialPayInWages = Math.min(ministerialPay, positive(inp.wages));
            if (ministerialPayInWages > 0)
                notes.push(`Earned income of a minister: ${inp.personName}'s pay on Schedule SE line 2 is taken to include their W-2 wages (${Math.round(ministerialPayInWages).toLocaleString('en-US')}), so those are counted once. Enter how much of that pay is in W-2 box 1, under self-employment tax, if this is wrong.`);
        }
        else
            ministerialPayInWages = Math.min(positive(facts.ministerialPayInWages), positive(inp.wages));
    }
    const churchEmployeeIncome = positive(L['5a']);
    return {
        addedToWages: r2((L['3'] || 0) + positive(L['4b']) + churchEmployeeIncome - halfOfTax - ministerialPayInWages - Math.min(churchEmployeeIncome, positive(inp.wages))),
        addedToWagesOnSchedule8812Worksheet,
        ministerHousingAndMeals: ministerialPay > 0 ? Math.min(ministerialPay, positive(facts.ministerialHousingAndMealsNotTaxed)) : 0,
        usesOptionalMethod,
        isMinisterOrChurchEmployee: ministerialPay > 0 || churchEmployeeIncome > 0,
        isMinisterWithPayOnLine1z: ministerialPayInWages > 0,
        notes,
    };
}
