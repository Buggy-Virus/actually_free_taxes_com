/**
 * How losses of earlier years are used up in one year, earliest loss first: the one order that federal Form 172 and the
 * states' own loss forms share. What a loss is, how long it lasts and which income limits it are the caller's rules.
 */
const roundToCents = (amountInDollars) => Math.round(amountInDollars * 100) / 100;
/**
 * The limit to the income of the spouse who had the loss. It is one amount for each spouse, which that spouse's losses take
 * in the order given. Where the losses of one spouse come with different incomes, the smallest counts.
 */
export function lossesWithinIncomeOfEachSpouse(lossesFromEarliestYear) {
    const incomeTakenOfPerson = { taxpayer: 0, spouse: 0 };
    return lossesFromEarliestYear.map(({ amountOfLoss, spouseWithLoss }) => {
        if (!spouseWithLoss)
            return { amountThatMayBeUsed: amountOfLoss };
        const { personWithLoss } = spouseWithLoss;
        const incomeOfSpouse = Math.max(0, Math.min(...incomesStatedForPerson(lossesFromEarliestYear, personWithLoss)));
        const incomeTakenByEarlierLosses = incomeTakenOfPerson[personWithLoss];
        const amountThatMayBeUsed = roundToCents(Math.min(amountOfLoss, incomeOfSpouse - incomeTakenByEarlierLosses));
        incomeTakenOfPerson[personWithLoss] = roundToCents(incomeTakenByEarlierLosses + amountThatMayBeUsed);
        return { amountThatMayBeUsed, incomeOfSpouse, incomeTakenByEarlierLosses };
    });
}
const incomesStatedForPerson = (lossesOfReturn, personWithLoss) => lossesOfReturn.reduce((incomesSoFar, { spouseWithLoss }) => (spouseWithLoss?.personWithLoss === personWithLoss ? incomesSoFar.concat(spouseWithLoss.incomeOfPerson) : incomesSoFar), []);
/** What to do when the losses of one spouse are entered with different incomes of that spouse, one sentence for each spouse. */
export function sentencesOnDifferentIncomesOfOneSpouse(lossesOfReturn) {
    return ['taxpayer', 'spouse'].filter(person => new Set(incomesStatedForPerson(lossesOfReturn, person)).size > 1).map(person => `The losses from before the marriage give different incomes for ${person === 'spouse' ? 'your spouse' : 'you'}, and the smallest is used. Enter the same income in each row, or change whose loss it is where the other spouse had it.`);
}
/**
 * Deducts the losses in the order given and works out what each leaves to carry forward. The limited losses take at most
 * `partOfIncomeDeductible` of the income left after the other losses. A loss is used up by the income it met, which can be
 * more than was deducted from it, but not by the part of the income that the limit kept taxed.
 */
export function useLossesFromEarliestYear(factsOfYear) {
    const lossesWithinSpouseIncome = lossesWithinIncomeOfEachSpouse(factsOfYear.lossesFromEarliestYear);
    const sumOfUnlimitedLosses = roundToCents(factsOfYear.lossesFromEarliestYear.reduce((sumSoFar, lossOfYear, i) => sumSoFar + (lossOfYear.isLimitedByIncome ? 0 : lossesWithinSpouseIncome[i].amountThatMayBeUsed), 0));
    const incomeAfterUnlimitedLosses = Math.max(0, factsOfYear.incomeBeforeLosses - sumOfUnlimitedLosses);
    const limitOnLosses = roundToCents(incomeAfterUnlimitedLosses * factsOfYear.partOfIncomeDeductible);
    const incomeKeptByLimit = factsOfYear.leavesOutIncomeKeptByLimit === false ? 0 : incomeAfterUnlimitedLosses - incomeAfterUnlimitedLosses * factsOfYear.partOfIncomeDeductible;
    let limitStillOpen = limitOnLosses;
    let incomeStillUsingUp = Math.max(0, factsOfYear.incomeUsingUpLosses);
    let isKeptIncomeLeftOut = false;
    const useOfEachLoss = factsOfYear.lossesFromEarliestYear.map((lossOfYear, i) => {
        const { amountThatMayBeUsed } = lossesWithinSpouseIncome[i];
        let deductedAmountOfLoss = amountThatMayBeUsed;
        if (lossOfYear.isLimitedByIncome) {
            deductedAmountOfLoss = roundToCents(Math.min(amountThatMayBeUsed, limitStillOpen));
            limitStillOpen = roundToCents(limitStillOpen - deductedAmountOfLoss);
            if (!isKeptIncomeLeftOut) {
                incomeStillUsingUp = Math.max(0, roundToCents(incomeStillUsingUp - incomeKeptByLimit));
                isKeptIncomeLeftOut = true;
            }
        }
        const amountUsedUp = roundToCents(Math.min(amountThatMayBeUsed, incomeStillUsingUp));
        incomeStillUsingUp = roundToCents(incomeStillUsingUp - amountUsedUp);
        return { ...lossesWithinSpouseIncome[i], deductedAmountOfLoss, amountUsedUp };
    });
    return { limitOnLosses, useOfEachLoss };
}
