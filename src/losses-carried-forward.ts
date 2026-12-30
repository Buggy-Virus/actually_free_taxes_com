/**
 * How losses of earlier years are used up in one year, earliest loss first: the one order that federal Form 172 and the
 * states' own loss forms share. What a loss is, how long it lasts and which income limits it are the caller's rules.
 */
const roundToCents = (amountInDollars: number): number => Math.round(amountInDollars * 100) / 100;

/** One loss that may be used this year. */
export interface LossAvailableThisYear {
  /** What may be used of it before any limit that depends on the year's income, as a positive number. */
  amountOfLoss: number;
  /** Whether the losses it belongs to may take only a part of the year's income. The others are deducted in full. */
  isLimitedByIncome: boolean;
}

export interface UseOfLossesInYear {
  /** The most the limited losses may take together. */
  limitOnLosses: number;
  /** For each loss, in the order given: what is deducted, and what of it is gone afterwards. */
  useOfEachLoss: { deductedAmountOfLoss: number; amountUsedUp: number }[];
}

/**
 * Deducts the losses in the order given and works out what each leaves to carry forward. The limited losses take at most
 * `partOfIncomeDeductible` of the income left after the other losses. A loss is used up by the income it met, which can be
 * more than was deducted from it, but not by the part of the income that the limit kept taxed.
 */
export function useLossesFromEarliestYear(factsOfYear: {
  lossesFromEarliestYear: LossAvailableThisYear[];
  incomeBeforeLosses: number;
  /** 0.8 where losses may take 80% of the income, 1 where they may take all of it. */
  partOfIncomeDeductible: number;
  /** The income that uses losses up; can differ from the income they are deducted from. */
  incomeUsingUpLosses: number;
  /** False where a form takes that income in full, without leaving out the part the limit kept taxed. */
  leavesOutIncomeKeptByLimit?: boolean;
}): UseOfLossesInYear {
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
