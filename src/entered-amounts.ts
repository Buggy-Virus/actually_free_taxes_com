/** Reading amounts as the filer entered them, and rounding what is figured from them. */

/** False for a field left empty, which can mean something else than 0. */
export const isAmountEntered = (enteredFieldValue: unknown): boolean => enteredFieldValue !== undefined && enteredFieldValue !== null && String(enteredFieldValue) !== '';

export const amountNotBelowZero = (enteredDollarAmount: unknown): number => Math.max(0, Number(enteredDollarAmount) || 0);

/** The small addition keeps an exact half cent, such as 363.825, from being rounded down because it is stored as 363.82499. */
export const roundToWholeCents = (unroundedDollarAmount: number): number => Math.round(unroundedDollarAmount * 100 + 1e-6) / 100;
