/**
 * How losses of earlier years are used up in one year, earliest loss first: the one order that federal Form 172 and the
 * states' own loss forms share. What a loss is, how long it lasts and which income limits it are the caller's rules.
 */
const roundToCents = (amountInDollars) => Math.round(amountInDollars * 100) / 100;
/**
 * Deducts the losses in the order given and works out what each leaves to carry forward. The limited losses take at most
 * `partOfIncomeDeductible` of the income left after the other losses. A loss is used up by the income it met, which can be
 * more than was deducted from it, but not by the part of the income that the limit kept taxed.
 */
export function useLossesFromEarliestYear(factsOfYear) {
    const sumOfUnlimitedLosses = roundToCents(factsOfYear.lossesFromEarliestYear.reduce((sumSoFar, lossOfYear) => sumSoFar + (lossOfYear.isLimitedByIncome ? 0 : lossOfYear.amountOfLoss), 0));
    const incomeAfterUnlimitedLosses = Math.max(0, factsOfYear.incomeBeforeLosses - sumOfUnlimitedLosses);
    const limitOnLosses = roundToCents(incomeAfterUnlimitedLosses * factsOfYear.partOfIncomeDeductible);
    const incomeKeptByLimit = factsOfYear.leavesOutIncomeKeptByLimit === false ? 0 : incomeAfterUnlimitedLosses - incomeAfterUnlimitedLosses * factsOfYear.partOfIncomeDeductible;
    let limitStillOpen = limitOnLosses;
    let incomeStillUsingUp = Math.max(0, factsOfYear.incomeUsingUpLosses);
    let isKeptIncomeLeftOut = false;
    const useOfEachLoss = factsOfYear.lossesFromEarliestYear.map(lossOfYear => {
        let deductedAmountOfLoss = lossOfYear.amountOfLoss;
        if (lossOfYear.isLimitedByIncome) {
            deductedAmountOfLoss = roundToCents(Math.min(lossOfYear.amountOfLoss, limitStillOpen));
            limitStillOpen = roundToCents(limitStillOpen - deductedAmountOfLoss);
            if (!isKeptIncomeLeftOut) {
                incomeStillUsingUp = Math.max(0, roundToCents(incomeStillUsingUp - incomeKeptByLimit));
                isKeptIncomeLeftOut = true;
            }
        }
        const amountUsedUp = roundToCents(Math.min(lossOfYear.amountOfLoss, incomeStillUsingUp));
        incomeStillUsingUp = roundToCents(incomeStillUsingUp - amountUsedUp);
        return { deductedAmountOfLoss, amountUsedUp };
    });
    return { limitOnLosses, useOfEachLoss };
}
