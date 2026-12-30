/**
 * Mortgage interest, mortgage insurance premiums and real estate taxes of a home that also serves a business or is also
 * rented. One payment is divided here once, between Schedule A (the personal part) and Form 8829 or Schedule E (the rest),
 * so that the parts never add up to more than was paid.
 *
 * Sources, read 2026-12-30:
 * - Instructions for Form 8829 (2024, 2025, 2026), lines 10, 11, 16 and 17: the limits of Schedule A are applied to the
 *   whole amount as if all of it were personal; what passes goes on lines 10 and 11, the rest on lines 16 and 17, and
 *   Schedule A gets only the personal part. With the standard deduction everything goes on lines 16 and 17.
 * - Pub. 527 (2024, 2025) chapter 5 and Worksheet 5-1 lines 2a, 2b, 4b and 4c: the same rule for a rented home.
 * - Pub. 936 (2025), Second home rented out and More than one second home: a rented home is a qualified home only when it
 *   is also used as a home, and only one second home counts.
 */
import { amountNotBelowZero as amount, roundToWholeCents as r2 } from './entered-amounts.js';
/** What the loans linked to a property add to it. A rental can't deduct points at once, so its loans add none; its premiums
 * are an expense that the filer enters with the rental. */
export function costsOfLinkedLoans(loansOfReturn, keyOfProperty) {
    const linkedLoans = loansOfReturn.filter(linkedLoan => linkedLoan.propertySecuringLoan === keyOfProperty);
    const isRentalProperty = keyOfProperty.startsWith('rental:');
    const totalOf = (amountOfLoan) => r2(linkedLoans.reduce((totalSoFar, linkedLoan) => totalSoFar + amountOfLoan(linkedLoan), 0));
    return {
        interestWithinLimits: totalOf(linkedLoan => (isRentalProperty ? linkedLoan.deductibleInterest : linkedLoan.deductible)),
        interestOverLimits: totalOf(linkedLoan => (linkedLoan.category === 'not_home_acquisition' ? 0 : isRentalProperty ? linkedLoan.interest - linkedLoan.deductibleInterest : linkedLoan.interest + linkedLoan.points - linkedLoan.deductible)),
        mortgageInsurancePremiums: totalOf(linkedLoan => (isRentalProperty || linkedLoan.category === 'not_home_acquisition' ? 0 : linkedLoan.mortgageInsurancePremiums)),
        realEstateTaxes: totalOf(linkedLoan => linkedLoan.realEstateTaxes),
    };
}
export function divideInterestAndTaxes(propertyWithBothUses, loansOfReturn) {
    const { keyOfProperty, nameOfProperty, shareInBusinessOrRental, isQualifiedHome, placeOfInterestAndTaxes, interestTyped, directInterestTyped, taxesTyped, directTaxesTyped } = propertyWithBothUses;
    const linkedCosts = costsOfLinkedLoans(loansOfReturn, keyOfProperty);
    const typedInterestInBusiness = r2(directInterestTyped + interestTyped * shareInBusinessOrRental);
    const typedTaxesInBusiness = r2(directTaxesTyped + taxesTyped * shareInBusinessOrRental);
    const typedInterestPersonal = isQualifiedHome ? r2(interestTyped + directInterestTyped - typedInterestInBusiness) : 0;
    const interestPlaces = {
        onlyHere: typedInterestPersonal,
        // On Schedule A in full: what isn't home mortgage interest comes off with the business part.
        wholeAmountOnScheduleA: -r2(interestTyped + directInterestTyped - typedInterestPersonal),
        personalPartOnScheduleA: 0,
    };
    const taxPlaces = { onlyHere: r2(taxesTyped + directTaxesTyped - typedTaxesInBusiness), wholeAmountOnScheduleA: -typedTaxesInBusiness, personalPartOnScheduleA: 0 };
    const linkedInterest = r2(linkedCosts.interestWithinLimits + linkedCosts.interestOverLimits);
    const interestOfYear = r2(interestTyped + directInterestTyped + linkedInterest);
    const taxesOfYear = r2(taxesTyped + directTaxesTyped + linkedCosts.realEstateTaxes);
    const interestInBusinessOrRental = r2(typedInterestInBusiness + linkedInterest * shareInBusinessOrRental);
    const taxesInBusinessOrRental = r2(typedTaxesInBusiness + linkedCosts.realEstateTaxes * shareInBusinessOrRental);
    return {
        keyOfProperty, nameOfProperty, isQualifiedHome, interestOfYear, taxesOfYear, interestInBusinessOrRental, taxesInBusinessOrRental,
        personalInterest: r2(interestOfYear - interestInBusinessOrRental), personalTaxes: r2(taxesOfYear - taxesInBusinessOrRental),
        percentInBusinessOrRental: Math.round(shareInBusinessOrRental * 1e8) / 1e6, directInterest: directInterestTyped, directTaxes: directTaxesTyped,
        interestAddedToScheduleA: interestPlaces[placeOfInterestAndTaxes],
        // The taxes of a linked loan are counted with all the Forms 1098, so their business part comes off again.
        taxesAddedToScheduleA: r2(taxPlaces[placeOfInterestAndTaxes] - r2(linkedCosts.realEstateTaxes * shareInBusinessOrRental)),
    };
}
export const LIMITS_BEFORE_FIRST_ROUND = { stateAndLocalTaxLimit: 0, personalStateAndLocalTaxes: 0, premiumShareByProperty: {} };
export const areSameHomeLimits = (limitsOfOneRound, limitsOfNextRound) => {
    const premiumKeys = Object.keys({ ...limitsOfOneRound.premiumShareByProperty, ...limitsOfNextRound.premiumShareByProperty });
    return Math.abs(limitsOfOneRound.stateAndLocalTaxLimit - limitsOfNextRound.stateAndLocalTaxLimit) < 0.01 && Math.abs(limitsOfOneRound.personalStateAndLocalTaxes - limitsOfNextRound.personalStateAndLocalTaxes) < 0.01
        && premiumKeys.every(keyOfProperty => (limitsOfOneRound.premiumShareByProperty[keyOfProperty] || 0) === (limitsOfNextRound.premiumShareByProperty[keyOfProperty] || 0));
};
/** When the rounds don't settle: the smaller limit of two rounds, which never deducts too much. */
export const lowerHomeLimits = (limitsOfOneRound, limitsOfNextRound) => ({
    stateAndLocalTaxLimit: Math.min(limitsOfOneRound.stateAndLocalTaxLimit, limitsOfNextRound.stateAndLocalTaxLimit),
    personalStateAndLocalTaxes: Math.max(limitsOfOneRound.personalStateAndLocalTaxes, limitsOfNextRound.personalStateAndLocalTaxes),
    premiumShareByProperty: Object.fromEntries(Object.keys({ ...limitsOfOneRound.premiumShareByProperty, ...limitsOfNextRound.premiumShareByProperty })
        .map(keyOfProperty => [keyOfProperty, Math.min(limitsOfOneRound.premiumShareByProperty[keyOfProperty] || 0, limitsOfNextRound.premiumShareByProperty[keyOfProperty] || 0)])),
});
/**
 * Form 8829 for 2025 and 2026 numbers the last lines 7a to 11, because its line 7 asks which limit applies. Form 8829 for
 * 2024 and Pub. 527 number them 7 to 10.
 */
export function divideBusinessTaxes(businessPartOfTaxes, { limitsOfScheduleA, limitUsedByOtherHomes }, isNumberedWithLine7a) {
    const { stateAndLocalTaxLimit, personalStateAndLocalTaxes } = limitsOfScheduleA;
    const limitLeftForHome = r2(Math.max(0, stateAndLocalTaxLimit - personalStateAndLocalTaxes - limitUsedByOtherHomes));
    const taxesWithinLimit = Math.min(amount(businessPartOfTaxes), limitLeftForHome);
    const taxesOverLimit = r2(businessPartOfTaxes - taxesWithinLimit);
    const taxLimitWorksheet = { '5': r2(personalStateAndLocalTaxes + businessPartOfTaxes), '6': businessPartOfTaxes, ...(limitUsedByOtherHomes > 0 ? { limitUsedByOtherHomes } : {}) };
    Object.assign(taxLimitWorksheet, isNumberedWithLine7a
        ? { '7a': personalStateAndLocalTaxes, '8': stateAndLocalTaxLimit, '9': limitLeftForHome, '10': taxesWithinLimit, '11': taxesOverLimit }
        : { '7': personalStateAndLocalTaxes, stateAndLocalTaxLimit, '8': limitLeftForHome, '9': taxesWithinLimit, '10': taxesOverLimit });
    return { taxesWithinLimit, taxesOverLimit, taxLimitWorksheet };
}
