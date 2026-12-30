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
    const loansOnThisProperty = loansOfReturn.filter(loanOnThisProperty => loanOnThisProperty.propertySecuringLoan === keyOfProperty);
    const isRentalProperty = keyOfProperty.startsWith('rental:');
    const totalOfLoansOnProperty = (amountOfLoan) => r2(loansOnThisProperty.reduce((totalSoFar, loanOnThisProperty) => totalSoFar + amountOfLoan(loanOnThisProperty), 0));
    return {
        interestWithinLimits: totalOfLoansOnProperty(loanOnThisProperty => (isRentalProperty ? loanOnThisProperty.deductibleInterest : loanOnThisProperty.deductible)),
        interestOverLimits: totalOfLoansOnProperty(loanOnThisProperty => (loanOnThisProperty.category === 'not_home_acquisition' ? 0 : isRentalProperty ? loanOnThisProperty.interest - loanOnThisProperty.deductibleInterest : loanOnThisProperty.interest + loanOnThisProperty.points - loanOnThisProperty.deductible)),
        mortgageInsurancePremiums: totalOfLoansOnProperty(loanOnThisProperty => (isRentalProperty || loanOnThisProperty.category === 'not_home_acquisition' ? 0 : loanOnThisProperty.mortgageInsurancePremiums)),
        realEstateTaxes: totalOfLoansOnProperty(loanOnThisProperty => loanOnThisProperty.realEstateTaxes),
    };
}
export function divideInterestAndTaxes(propertyWithBothUses, loansOfReturn) {
    const { keyOfProperty, nameOfProperty, shareInBusinessOrRental, isQualifiedHome, placeOfInterestAndTaxes, interestTyped, directInterestTyped, taxesTyped, directTaxesTyped } = propertyWithBothUses;
    const costsOfLoansOnProperty = costsOfLinkedLoans(loansOfReturn, keyOfProperty);
    const typedInterestInBusiness = r2(directInterestTyped + interestTyped * shareInBusinessOrRental);
    const typedTaxesInBusiness = r2(directTaxesTyped + taxesTyped * shareInBusinessOrRental);
    const typedInterestPersonal = isQualifiedHome ? r2(interestTyped + directInterestTyped - typedInterestInBusiness) : 0;
    const interestAddedByPlace = {
        onlyHere: typedInterestPersonal,
        // On Schedule A in full: what isn't home mortgage interest comes off with the business part.
        wholeAmountOnScheduleA: -r2(interestTyped + directInterestTyped - typedInterestPersonal),
        personalPartOnScheduleA: 0,
    };
    const taxesAddedByPlace = { onlyHere: r2(taxesTyped + directTaxesTyped - typedTaxesInBusiness), wholeAmountOnScheduleA: -typedTaxesInBusiness, personalPartOnScheduleA: 0 };
    const wholeTaxesTyped = r2(taxesTyped + directTaxesTyped);
    const changeForOwnHome = { onlyHere: wholeTaxesTyped, wholeAmountOnScheduleA: 0, personalPartOnScheduleA: typedTaxesInBusiness };
    const changeForRentedHome = { onlyHere: 0, wholeAmountOnScheduleA: -wholeTaxesTyped, personalPartOnScheduleA: 0 };
    const interestOfLoansOnProperty = r2(costsOfLoansOnProperty.interestWithinLimits + costsOfLoansOnProperty.interestOverLimits);
    const interestOfYear = r2(interestTyped + directInterestTyped + interestOfLoansOnProperty);
    const taxesOfYear = r2(taxesTyped + directTaxesTyped + costsOfLoansOnProperty.realEstateTaxes);
    const interestInBusinessOrRental = r2(typedInterestInBusiness + interestOfLoansOnProperty * shareInBusinessOrRental);
    const taxesInBusinessOrRental = r2(typedTaxesInBusiness + costsOfLoansOnProperty.realEstateTaxes * shareInBusinessOrRental);
    return {
        keyOfProperty, nameOfProperty, isQualifiedHome, interestOfYear, taxesOfYear, interestInBusinessOrRental, taxesInBusinessOrRental,
        personalInterest: r2(interestOfYear - interestInBusinessOrRental), personalTaxes: r2(taxesOfYear - taxesInBusinessOrRental),
        percentInBusinessOrRental: Math.round(shareInBusinessOrRental * 1e8) / 1e6, directMortgageInterest: directInterestTyped, directRealEstateTaxes: directTaxesTyped,
        interestAddedToScheduleA: interestAddedByPlace[placeOfInterestAndTaxes],
        changeToTaxesOfMainHome: (keyOfProperty.startsWith('rental:') ? changeForRentedHome : changeForOwnHome)[placeOfInterestAndTaxes],
        // The taxes of a linked loan are counted with all the Forms 1098, so their business part comes off again.
        taxesAddedToScheduleA: r2(taxesAddedByPlace[placeOfInterestAndTaxes] - r2(costsOfLoansOnProperty.realEstateTaxes * shareInBusinessOrRental)),
    };
}
/**
 * The Schedule A input as a state rule should read it. Mortgage interest is only the personal part of each home, so that a
 * state that figures the interest itself (California) neither counts the business or rental part again nor misses the
 * personal part entered with the home. The typed real estate taxes are the whole taxes of the filer's own home and none of
 * a rented home's, because New Jersey reads them as the taxes paid on the main home and doesn't reduce them for a home
 * office (Form NJ-1040 instructions, line 40a). The personal part of the taxes is on the federal Schedule A.
 */
export function itemizedInputForStateRules(itemizedDeductionsEntered, propertiesDividedInParts) {
    if (propertiesDividedInParts.every(({ interestAddedToScheduleA, taxesAddedToScheduleA, percentInBusinessOrRental, isQualifiedHome }) => interestAddedToScheduleA === 0 && taxesAddedToScheduleA === 0 && percentInBusinessOrRental === 0 && isQualifiedHome))
        return itemizedDeductionsEntered;
    const loansWithPersonalPart = (itemizedDeductionsEntered?.form1098s || []).flatMap(oneLoanOnHome => {
        const propertyOfLoan = propertiesDividedInParts.find(({ keyOfProperty }) => keyOfProperty === oneLoanOnHome.propertySecuringLoan);
        if (!propertyOfLoan)
            return [{ ...oneLoanOnHome }];
        if (!propertyOfLoan.isQualifiedHome)
            return [];
        const personalPartOf = (amountOfLoan) => r2(amount(amountOfLoan) * (1 - propertyOfLoan.percentInBusinessOrRental / 100));
        return [{ ...oneLoanOnHome, mortgageInterest: personalPartOf(oneLoanOnHome.mortgageInterest), points: propertyOfLoan.keyOfProperty.startsWith('rental:') ? 0 : personalPartOf(oneLoanOnHome.points), mortgageInsurancePremiums: personalPartOf(oneLoanOnHome.mortgageInsurancePremiums), realEstateTaxes: personalPartOf(oneLoanOnHome.realEstateTaxes) }];
    });
    const totalAddedByProperties = (amountAdded) => propertiesDividedInParts.reduce((totalSoFar, onePropertyDivided) => totalSoFar + amountAdded(onePropertyDivided), 0);
    const interestTypedForScheduleA = r2(amount(itemizedDeductionsEntered?.mortgageInterest) + totalAddedByProperties(({ interestAddedToScheduleA }) => interestAddedToScheduleA));
    // What is more than the typed interest comes off the loans.
    let interestStillToTakeOff = Math.max(0, -interestTypedForScheduleA);
    loansWithPersonalPart.filter(oneLoanOnHome => !oneLoanOnHome.propertySecuringLoan).forEach(oneLoanOnHome => {
        const takenOffLoan = Math.min(interestStillToTakeOff, amount(oneLoanOnHome.mortgageInterest));
        oneLoanOnHome.mortgageInterest = r2(amount(oneLoanOnHome.mortgageInterest) - takenOffLoan);
        interestStillToTakeOff = r2(interestStillToTakeOff - takenOffLoan);
    });
    const taxesOfMainHome = r2(amount(itemizedDeductionsEntered?.realEstateTax) + totalAddedByProperties(({ changeToTaxesOfMainHome }) => changeToTaxesOfMainHome));
    return { ...itemizedDeductionsEntered, mortgageInterest: Math.max(0, interestTypedForScheduleA), realEstateTax: Math.max(0, taxesOfMainHome), ...(itemizedDeductionsEntered?.form1098s ? { form1098s: loansWithPersonalPart } : {}) };
}
export const LIMITS_BEFORE_FIRST_ROUND = { stateAndLocalTaxLimit: 0, personalStateAndLocalTaxes: 0, premiumShareByProperty: {} };
export const areSameHomeLimits = (limitsOfOneRound, limitsOfNextRound) => {
    const propertiesWithPremiums = Object.keys({ ...limitsOfOneRound.premiumShareByProperty, ...limitsOfNextRound.premiumShareByProperty });
    return Math.abs(limitsOfOneRound.stateAndLocalTaxLimit - limitsOfNextRound.stateAndLocalTaxLimit) < 0.01 && Math.abs(limitsOfOneRound.personalStateAndLocalTaxes - limitsOfNextRound.personalStateAndLocalTaxes) < 0.01
        && propertiesWithPremiums.every(keyOfProperty => (limitsOfOneRound.premiumShareByProperty[keyOfProperty] || 0) === (limitsOfNextRound.premiumShareByProperty[keyOfProperty] || 0));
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
