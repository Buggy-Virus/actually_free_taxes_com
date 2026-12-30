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
  /**
   * For a loss from before a couple's marriage: who had it, and this year's income of that spouse. "If you file a joint
   * return, the NOL deduction is limited to the income of that spouse" (Form 172 instructions, Change in Marital Status).
   */
  spouseWithLoss?: { personWithLoss: 'taxpayer' | 'spouse'; incomeOfPerson: number };
}

/** What one spouse's income leaves for a loss: the loss may take no more than that. */
export interface LossWithinIncomeOfSpouse {
  amountThatMayBeUsed: number;
  /** This year's income of the spouse who had the loss, and what that spouse's earlier losses took of it; undefined without such a limit. */
  incomeOfSpouse?: number;
  incomeTakenByEarlierLosses?: number;
}

/**
 * The limit to the income of the spouse who had the loss. It is one amount for each spouse, which that spouse's losses take
 * in the order given. Where the losses of one spouse come with different incomes, the smallest counts.
 */
export function lossesWithinIncomeOfEachSpouse(lossesFromEarliestYear: Pick<LossAvailableThisYear, 'amountOfLoss' | 'spouseWithLoss'>[]): LossWithinIncomeOfSpouse[] {
  const incomeTakenOfPerson = { taxpayer: 0, spouse: 0 };
  return lossesFromEarliestYear.map(({ amountOfLoss, spouseWithLoss }) => {
    if (!spouseWithLoss) return { amountThatMayBeUsed: amountOfLoss };
    const { personWithLoss } = spouseWithLoss;
    const incomeOfSpouse = Math.max(0, Math.min(...incomesStatedForPerson(lossesFromEarliestYear, personWithLoss)));
    const incomeTakenByEarlierLosses = incomeTakenOfPerson[personWithLoss];
    const amountThatMayBeUsed = roundToCents(Math.min(amountOfLoss, incomeOfSpouse - incomeTakenByEarlierLosses));
    incomeTakenOfPerson[personWithLoss] = roundToCents(incomeTakenByEarlierLosses + amountThatMayBeUsed);
    return { amountThatMayBeUsed, incomeOfSpouse, incomeTakenByEarlierLosses };
  });
}

const incomesStatedForPerson = (lossesOfReturn: Pick<LossAvailableThisYear, 'spouseWithLoss'>[], personWithLoss: 'taxpayer' | 'spouse'): number[] =>
  lossesOfReturn.reduce((incomesSoFar, { spouseWithLoss }) => (spouseWithLoss?.personWithLoss === personWithLoss ? incomesSoFar.concat(spouseWithLoss.incomeOfPerson) : incomesSoFar), [] as number[]);

/** What to do when the losses of one spouse are entered with different incomes of that spouse, one sentence for each spouse. */
export function sentencesOnDifferentIncomesOfOneSpouse(lossesOfReturn: Pick<LossAvailableThisYear, 'spouseWithLoss'>[]): string[] {
  return (['taxpayer', 'spouse'] as const).filter(person => new Set(incomesStatedForPerson(lossesOfReturn, person)).size > 1).map(person =>
    `The losses from before the marriage give different incomes for ${person === 'spouse' ? 'your spouse' : 'you'}, and the smallest is used. Enter the same income in each row, or change whose loss it is where the other spouse had it.`);
}

export interface UseOfLossesInYear {
  /** The most the limited losses may take together. */
  limitOnLosses: number;
  /** For each loss, in the order given: what a spouse's income leaves of it, what is deducted, and what of it is gone afterwards. */
  useOfEachLoss: (LossWithinIncomeOfSpouse & { deductedAmountOfLoss: number; amountUsedUp: number })[];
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
