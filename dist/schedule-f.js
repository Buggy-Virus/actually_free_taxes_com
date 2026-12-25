import { MILEAGE_RATE } from './income-docs.js';
const r2 = (n) => Math.round(n * 100) / 100;
const positive = (v) => Math.max(0, Number(v) || 0);
/** Part II line of each expense (line 10, the interest lines, 12, 14 and the prepaid limit are figured separately). */
const PLAIN_EXPENSE_LINES = [
    ['11', 'chemicals'], ['13', 'customHire'], ['15', 'employeeBenefits'], ['16', 'feed'], ['17', 'fertilizersLime'],
    ['18', 'freightTrucking'], ['19', 'fuel'], ['20', 'insurance'], ['21a', 'mortgageInterest'], ['22', 'laborHired'],
    ['23', 'pensionPlans'], ['24a', 'rentVehiclesMachinery'], ['24b', 'rentOther'], ['25', 'repairs'], ['26', 'seedsPlants'],
    ['27', 'storage'], ['28', 'supplies'], ['29', 'taxes'], ['30', 'utilities'], ['31', 'veterinary'], ['32a', 'otherExpenses'],
];
/** The lines prepaid farm supplies are on, in the order the part over the 50% limit is taken off them. */
const PREPAID_SUPPLY_LINES = ['16', '26', '17', '28', '32a'];
/** Whether a farm row holds any amount (a name, an owner or a checkbox alone does not count). */
export function hasScheduleFFacts(farm) {
    if (!farm)
        return false;
    const { expenses, ...rest } = farm;
    return Object.values(expenses || {}).some(v => (Number(v) || 0) !== 0)
        || Object.entries(rest).some(([key, v]) => key !== 'id' && typeof v !== 'boolean' && (Number(v) || 0) !== 0);
}
/** Part I lines 1a-9 of one farm. */
function farmIncomeLines(farm, notes) {
    const L = {};
    L['1a'] = r2(positive(farm.salesOfPurchasedItems));
    L['1b'] = r2(positive(farm.costOfPurchasedItemsSold));
    L['1c'] = r2(L['1a'] - L['1b']);
    L['2'] = r2(positive(farm.salesOfRaisedProducts));
    L['3a'] = r2(positive(farm.cooperativeDistributions));
    L['3b'] = r2(Math.max(0, L['3a'] - positive(farm.cooperativeDistributionsNotTaxable)));
    L['4a'] = r2(positive(farm.agriculturalProgramPayments));
    L['4b'] = r2(Math.max(0, L['4a'] - positive(farm.agriculturalProgramPaymentsNotTaxable)));
    L['5a'] = r2(positive(farm.cccLoansReportedAsIncome));
    L['5b'] = r2(positive(farm.cccLoansForfeited));
    const electionMade = !!farm.cccLoanElectionMade || L['5a'] > 0;
    L['5c'] = electionMade ? r2(positive(farm.cccForfeitedTaxableAmount)) : L['5b'];
    L['6a'] = r2(positive(farm.cropInsuranceReceived));
    const deferred = r2(Math.min(L['6a'], positive(farm.cropInsuranceDeferredToNextYear)));
    L['6b'] = r2(L['6a'] - deferred);
    L['6d'] = r2(positive(farm.cropInsuranceDeferredFromLastYear));
    if (deferred > 0) {
        L['6c'] = 1; // the election box
        notes.push(`line 6c: ${deferred.toFixed(2)} of crop insurance is put off to next year. Attach the statement Pub. 225 chapter 3 describes; every eligible payment of this farm must be put off, and it goes on line 6d of next year's return.`);
    }
    L['7'] = r2(positive(farm.customHireIncome));
    L['8'] = r2(Number(farm.otherFarmIncome) || 0);
    L['9'] = r2(L['1c'] + L['2'] + L['3b'] + L['4b'] + L['5a'] + L['5c'] + L['6b'] + L['6d'] + L['7'] + L['8']);
    return L;
}
/** Figures Schedule F for every farm entered. The 25% conservation limit is applied to each owner's farms together. */
export function computeScheduleFs(farms, options) {
    const { year } = options;
    const started = farms.map(farm => {
        const notes = [];
        return { farm, owner: options.ownerOf(farm), notes, L: farmIncomeLines(farm, notes) };
    });
    const conservationLimitLeft = { taxpayer: 0, spouse: 0 };
    started.forEach(s => { conservationLimitLeft[s.owner] += s.L['9'] + positive(s.farm.breedingLivestockGainsForConservationLimit); });
    ['taxpayer', 'spouse'].forEach(who => { conservationLimitLeft[who] = r2(Math.max(0, conservationLimitLeft[who]) * 0.25); });
    return started.map(({ farm, owner, notes, L }) => {
        const e = farm.expenses || {};
        const name = (farm.principalCropOrActivity || '').trim() || `Farm ${farm.id}`;
        const rate = MILEAGE_RATE[year];
        const mileage = r2(positive(farm.farmMiles) * rate.first + (year === 2026 ? positive(farm.farmMilesJulyToDecember) * rate.second : 0));
        L['10'] = r2(mileage + positive(farm.parkingAndTolls) + positive(e.carTruckActual));
        if (mileage > 0 && positive(e.carTruckActual) > 0)
            notes.push('line 10 has both standard mileage and actual car expenses; use one method for each vehicle.');
        PLAIN_EXPENSE_LINES.forEach(([line, key]) => { L[line] = r2(positive(e[key])); });
        if (year >= 2026) {
            L['21b'] = r2(positive(e.vehicleLoanInterest));
            L['21c'] = r2(positive(e.otherInterest));
        }
        else {
            L['21b'] = r2(positive(e.vehicleLoanInterest) + positive(e.otherInterest));
        }
        const conservation = r2(positive(e.conservation) + positive(farm.conservationExpenseCarryover));
        L['12'] = Math.min(conservation, conservationLimitLeft[owner]);
        conservationLimitLeft[owner] = r2(conservationLimitLeft[owner] - L['12']);
        const conservationCarryover = r2(conservation - L['12']);
        if (conservationCarryover > 0)
            notes.push(`line 12: conservation expenses are limited to 25% of gross income from farming; ${conservationCarryover.toFixed(2)} is carried to next year.`);
        const figuredDepreciation = options.depreciationFromForm4562(farm.id);
        const typedDepreciation = r2(positive(e.depreciation));
        if (figuredDepreciation !== undefined) {
            L['14'] = r2(figuredDepreciation);
            if (typedDepreciation > 0)
                notes.push(`line 14: the depreciation typed (${typedDepreciation.toFixed(2)}) is ignored; Form 4562 figures ${L['14'].toFixed(2)} from the assets entered.`);
        }
        else {
            L['14'] = typedDepreciation;
            if (typedDepreciation > 0)
                notes.push('line 14: depreciation is the amount typed; enter the assets on Form 4562 to have it figured.');
        }
        const expenseLines = ['10', '12', '14', '21b', ...(year >= 2026 ? ['21c'] : []), ...PLAIN_EXPENSE_LINES.map(([line]) => line)];
        const expenseTotal = () => r2(expenseLines.reduce((t, line) => t + L[line], 0));
        L['32f'] = -r2(positive(farm.capitalizedPreproductiveExpenses)) || 0;
        // Prepaid farm supplies over 50% of the other deductible farm expenses wait for the year they are used.
        const prepaidOnLines = PREPAID_SUPPLY_LINES.reduce((t, line) => t + L[line], 0);
        const prepaid = r2(Math.min(positive(farm.prepaidFarmSupplies), prepaidOnLines));
        if (prepaid > 0 && !farm.prepaidFarmSuppliesLimitExceptionApplies) {
            const limit = r2(Math.max(0, expenseTotal() + L['32f'] - prepaid) * 0.5);
            let excess = r2(Math.max(0, prepaid - limit));
            if (excess > 0) {
                notes.push(`prepaid farm supplies are limited to 50% of the other farm expenses; ${excess.toFixed(2)} is taken off lines 16, 26, 17, 28 and 32a (in that order) and is deductible in the year the supplies are used.`);
                L.prepaidFarmSuppliesNotDeducted = excess;
                PREPAID_SUPPLY_LINES.forEach(line => {
                    const off = Math.min(excess, L[line]);
                    L[line] = r2(L[line] - off);
                    excess = r2(excess - off);
                });
            }
        }
        L['33'] = r2(expenseTotal() + L['32f']);
        // Line 34: the at-risk limit first, then Form 8582 for a farm without material participation.
        const beforeLimits = r2(L['9'] - L['33']);
        let afterAtRisk = beforeLimits;
        if (beforeLimits < 0) {
            if (farm.someInvestmentNotAtRisk) {
                L['36b'] = 1;
                afterAtRisk = -r2(Math.min(-beforeLimits, positive(farm.lossAllowedOnForm6198))) || 0;
                const notAllowed = r2(afterAtRisk - beforeLimits);
                if (notAllowed > 0)
                    notes.push(`line 36b: some investment is not at risk, so the loss is limited to the amount Form 6198 allows (${(-afterAtRisk).toFixed(2)} entered); ${notAllowed.toFixed(2)} is a deduction of this farm next year.`);
            }
            else {
                L['36a'] = 1;
            }
        }
        const isPassive = !!farm.didNotMateriallyParticipate;
        const priorUnallowed = isPassive ? r2(positive(farm.priorYearUnallowedPassiveLoss)) : 0;
        let netProfit = afterAtRisk;
        if (isPassive) {
            const allowed = options.passiveLossAllowed?.[farm.id] ?? 0;
            netProfit = r2(Math.max(0, afterAtRisk) - allowed);
            const unallowed = r2(Math.max(0, -afterAtRisk) + priorUnallowed - allowed);
            if (options.passiveLossAllowed && unallowed > 0)
                notes.push(`you did not materially participate: Form 8582 allows ${allowed.toFixed(2)} of the farm's losses this year; ${unallowed.toFixed(2)} is carried to next year.`);
        }
        L['34'] = netProfit;
        if (netProfit < -250000)
            notes.push('a loss this large may be limited by Form 461 (excess business losses), which is not figured.');
        return {
            id: farm.id, name, owner, lines: L, netProfit, isPassive,
            passiveNetIncome: isPassive ? Math.max(0, afterAtRisk) : 0, passiveNetLoss: isPassive ? Math.max(0, -afterAtRisk) : 0,
            priorYearUnallowedPassiveLoss: priorUnallowed, conservationExpenseCarryoverToNextYear: conservationCarryover,
            notes: notes.map(n => `Schedule F, ${name}, ${n}`),
        };
    });
}
