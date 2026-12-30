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
 * - Pub. 527 (2024, 2025) chapter 4, Renting Part of Property: the expenses of a home of which a part is rented are divided
 *   "as though you actually had two separate pieces of property"; Pub. 587 (2024, 2025), Rental use: the same area can't
 *   count for the business and for the rental.
 * - Pub. 936 (2025), Second home rented out and More than one second home: a rented home is a qualified home only when it
 *   is also used as a home, and only one second home counts.
 */
import { amountNotBelowZero as amount, roundToWholeCents as r2 } from './entered-amounts.js';
import type { MortgageLoanResult } from './itemized.js';
import type { ItemizedDeductionsInput, PlaceOfInterestAndTaxes } from './types.js';

/** A note for the filer about homes, with the panel it belongs to: the text alone decides nothing. */
export interface NoteOnHomes {
  /** 'deductionOfReturn': about Schedule A or the deduction taken, which concerns both panels. */
  topicOfNote: 'homeUsedForBusiness' | 'rentalProperty' | 'deductionOfReturn';
  textOfNote: string;
}

/** Whole-year amounts of one property, business and personal parts together. */
export interface HomeCostsOfYear {
  /** Interest that Schedule A would allow if the property had only personal use, and the interest over its limits. */
  interestWithinLimits: number;
  interestOverLimits: number;
  mortgageInsurancePremiums: number;
  realEstateTaxes: number;
}

/** What the loans linked to a property add to it. A rental can't deduct points at once, so its loans add none; its premiums
 * are an expense that the filer enters with the rental. */
export function costsOfLinkedLoans(loansOfReturn: MortgageLoanResult[], keyOfProperty: string, isRentalProperty = keyOfProperty.startsWith('rental:')): HomeCostsOfYear {
  const loansOnThisProperty = loansOfReturn.filter(loanOnThisProperty => loanOnThisProperty.propertySecuringLoan === keyOfProperty);
  const totalOfLoansOnProperty = (amountOfLoan: (loanOnThisProperty: MortgageLoanResult) => number) => r2(loansOnThisProperty.reduce((totalSoFar, loanOnThisProperty) => totalSoFar + amountOfLoan(loanOnThisProperty), 0));
  return {
    interestWithinLimits: totalOfLoansOnProperty(loanOnThisProperty => (isRentalProperty ? loanOnThisProperty.deductibleInterestWithoutPoints : loanOnThisProperty.deductible)),
    interestOverLimits: totalOfLoansOnProperty(loanOnThisProperty => (loanOnThisProperty.category === 'not_home_acquisition' ? 0 : isRentalProperty ? loanOnThisProperty.interest - loanOnThisProperty.deductibleInterestWithoutPoints : loanOnThisProperty.interest + loanOnThisProperty.points - loanOnThisProperty.deductible)),
    mortgageInsurancePremiums: totalOfLoansOnProperty(loanOnThisProperty => (isRentalProperty || loanOnThisProperty.category === 'not_home_acquisition' ? 0 : loanOnThisProperty.mortgageInsurancePremiums)),
    realEstateTaxes: totalOfLoansOnProperty(loanOnThisProperty => loanOnThisProperty.realEstateTaxes),
  };
}

/** One property with both uses, as Schedule A has to know it. A home used for business can also be rented: it has both shares. */
export interface PropertyWithBothUses {
  keyOfProperty: string;
  nameOfProperty: string;
  /** The rentals entered as a part of this home. */
  keysOfRentalsInHome: string[];
  /** The part of the whole year's amounts that Form 8829 takes, from 0 to 1. */
  shareInBusiness: number;
  /** The same for the interest and taxes typed with the home, which may be for the time of business use only. */
  shareOfTypedInBusiness: number;
  /** The part that Schedule E takes, from 0 to 1. */
  shareInRental: number;
  /** False for a rental that isn't used as a home, and for a second home besides the one that counts. */
  isQualifiedHome: boolean;
  /** 'notAnswered': a rental of a return saved before the question existed; nothing is moved. */
  placeOfInterestAndTaxes: PlaceOfInterestAndTaxes | 'notAnswered';
  /** Typed with the property (not from a linked loan). */
  mortgageInterestTyped: number;
  realEstateTaxesTyped: number;
  /** Taxes only for the business rooms, and the part of them for the business: less than 1 in a daycare's shared rooms. */
  directTaxesTyped: number;
  shareOfDirectInBusiness: number;
}

/** The division of one property's payments, as shown to the filer. */
export interface DividedInterestAndTaxes {
  keyOfProperty: string;
  nameOfProperty: string;
  keysOfRentalsInHome: string[];
  isQualifiedHome: boolean;
  /** Whole amounts, from the linked loans and typed with the property. */
  interestOfYear: number;
  taxesOfYear: number;
  interestInBusinessOrRental: number;
  taxesInBusinessOrRental: number;
  /** What remains: the personal part. The debt limit and the state and local tax limit come after this. */
  personalPartOfInterest: number;
  personalPartOfTaxes: number;
  percentInBusiness: number;
  percentInRental: number;
  percentInBusinessOrRental: number;
  /** Taxes only for the business rooms, and what the business takes of them. */
  directRealEstateTaxes: number;
  directTaxesInBusiness: number;
  /** Typed amounts for the time of business use only, which have a percentage of their own. */
  typedForBusinessPeriod?: { interestTypedForPeriod: number; taxesTypedForPeriod: number; percentOfTypedAmounts: number };
  /** The change the property makes to what is entered for Schedule A: plus for a personal part added, minus for a part taken off. */
  interestAddedToScheduleA: number;
  taxesAddedToScheduleA: number;
  /** The change that turns the typed real estate taxes into the whole taxes of the filer's own home, without a rented home's. */
  changeToTaxesOfMainHome: number;
}

export function divideInterestAndTaxes(propertyWithBothUses: PropertyWithBothUses, loansOfReturn: MortgageLoanResult[]): DividedInterestAndTaxes {
  const { keyOfProperty, nameOfProperty, keysOfRentalsInHome, shareInBusiness, shareOfTypedInBusiness, shareInRental, isQualifiedHome, placeOfInterestAndTaxes, mortgageInterestTyped, realEstateTaxesTyped, directTaxesTyped, shareOfDirectInBusiness } = propertyWithBothUses;
  const costsOfLoansOnProperty = costsOfLinkedLoans(loansOfReturn, keyOfProperty);
  const partOfTypedAmount = (amountTypedWithProperty: number) => r2(r2(amountTypedWithProperty * shareOfTypedInBusiness) + r2(amountTypedWithProperty * shareInRental));
  const partOfLoanAmount = (amountOfLoan: number) => r2(r2(amountOfLoan * shareInBusiness) + r2(amountOfLoan * shareInRental));
  const directTaxesInBusiness = r2(directTaxesTyped * shareOfDirectInBusiness);
  const typedInterestInBusinessOrRental = partOfTypedAmount(mortgageInterestTyped);
  const typedTaxesInBusinessOrRental = r2(directTaxesInBusiness + partOfTypedAmount(realEstateTaxesTyped));
  const typedInterestPersonal = isQualifiedHome ? r2(mortgageInterestTyped - typedInterestInBusinessOrRental) : 0;
  const wholeTaxesTyped = r2(realEstateTaxesTyped + directTaxesTyped);
  const typedTaxesPersonal = r2(wholeTaxesTyped - typedTaxesInBusinessOrRental);
  const isRentedHome = keyOfProperty.startsWith('rental:');
  // What each answer changes on Schedule A. "In full": what isn't home mortgage interest comes off with the business part.
  const changesByPlace: Record<PropertyWithBothUses['placeOfInterestAndTaxes'], { interestAdded: number; taxesAdded: number; changeForRentedHome: number; changeForOwnHome: number }> = {
    onlyHere: { interestAdded: typedInterestPersonal, taxesAdded: typedTaxesPersonal, changeForRentedHome: 0, changeForOwnHome: wholeTaxesTyped },
    wholeAmountOnScheduleA: { interestAdded: -r2(mortgageInterestTyped - typedInterestPersonal), taxesAdded: -typedTaxesInBusinessOrRental, changeForRentedHome: -wholeTaxesTyped, changeForOwnHome: 0 },
    personalPartOnScheduleA: { interestAdded: 0, taxesAdded: 0, changeForRentedHome: -typedTaxesPersonal, changeForOwnHome: typedTaxesInBusinessOrRental },
    notAnswered: { interestAdded: 0, taxesAdded: 0, changeForRentedHome: 0, changeForOwnHome: 0 },
  };
  const { interestAdded, taxesAdded, changeForRentedHome, changeForOwnHome } = changesByPlace[placeOfInterestAndTaxes];
  const interestOfLoansOnProperty = r2(costsOfLoansOnProperty.interestWithinLimits + costsOfLoansOnProperty.interestOverLimits);
  const interestOfYear = r2(mortgageInterestTyped + interestOfLoansOnProperty);
  const taxesOfYear = r2(wholeTaxesTyped + costsOfLoansOnProperty.realEstateTaxes);
  const interestInBusinessOrRental = r2(typedInterestInBusinessOrRental + partOfLoanAmount(interestOfLoansOnProperty));
  const taxesInBusinessOrRental = r2(typedTaxesInBusinessOrRental + partOfLoanAmount(costsOfLoansOnProperty.realEstateTaxes));
  const shareAsPercent = (shareOfWhole: number) => Math.round(shareOfWhole * 1e8) / 1e6;
  return {
    keyOfProperty, nameOfProperty, keysOfRentalsInHome, isQualifiedHome, interestOfYear, taxesOfYear, interestInBusinessOrRental, taxesInBusinessOrRental,
    personalPartOfInterest: r2(interestOfYear - interestInBusinessOrRental), personalPartOfTaxes: r2(taxesOfYear - taxesInBusinessOrRental),
    percentInBusiness: shareAsPercent(shareInBusiness), percentInRental: shareAsPercent(shareInRental), percentInBusinessOrRental: shareAsPercent(shareInBusiness + shareInRental),
    directRealEstateTaxes: directTaxesTyped, directTaxesInBusiness,
    ...(shareOfTypedInBusiness !== shareInBusiness ? { typedForBusinessPeriod: { interestTypedForPeriod: mortgageInterestTyped, taxesTypedForPeriod: realEstateTaxesTyped, percentOfTypedAmounts: shareAsPercent(shareOfTypedInBusiness + shareInRental) } } : {}),
    interestAddedToScheduleA: interestAdded, changeToTaxesOfMainHome: isRentedHome ? changeForRentedHome : changeForOwnHome,
    // The taxes of a linked loan are counted with all the Forms 1098, so their business part comes off again.
    taxesAddedToScheduleA: r2(taxesAdded - partOfLoanAmount(costsOfLoansOnProperty.realEstateTaxes)),
  };
}

const propertyOfLoanIn = (propertiesDividedInParts: DividedInterestAndTaxes[], keyOfPropertyOfLoan: string | undefined) =>
  propertiesDividedInParts.find(({ keyOfProperty, keysOfRentalsInHome }) => keyOfProperty === keyOfPropertyOfLoan || (!!keyOfPropertyOfLoan && keysOfRentalsInHome.includes(keyOfPropertyOfLoan)));

/**
 * The Schedule A input as a state rule should read it. Mortgage interest is only the personal part of each home, so that a
 * state that figures the interest itself (California) neither counts the business or rental part again nor misses the
 * personal part entered with the home. The typed real estate taxes are the whole taxes of the filer's own home and none of
 * a rented home's (wholeTaxesOfMainHome, below, adds those of the Forms 1098). The personal part of the taxes is on the
 * federal Schedule A.
 */
export function itemizedInputForStateRules(itemizedDeductionsEntered: ItemizedDeductionsInput | undefined, propertiesDividedInParts: DividedInterestAndTaxes[]): ItemizedDeductionsInput | undefined {
  if (propertiesDividedInParts.every(({ interestAddedToScheduleA, taxesAddedToScheduleA, percentInBusinessOrRental, isQualifiedHome, changeToTaxesOfMainHome }) => interestAddedToScheduleA === 0 && taxesAddedToScheduleA === 0 && changeToTaxesOfMainHome === 0 && percentInBusinessOrRental === 0 && isQualifiedHome)) return itemizedDeductionsEntered;
  const loansWithPersonalPart = (itemizedDeductionsEntered?.form1098s || []).flatMap(oneLoanOnHome => {
    const propertyOfLoan = propertyOfLoanIn(propertiesDividedInParts, oneLoanOnHome.propertySecuringLoan);
    if (!propertyOfLoan) return [{ ...oneLoanOnHome }];
    if (!propertyOfLoan.isQualifiedHome) return [];
    const personalPartOf = (amountOfLoan: number | undefined) => r2(amount(amountOfLoan) * (1 - propertyOfLoan.percentInBusinessOrRental / 100));
    return [{ ...oneLoanOnHome, mortgageInterest: personalPartOf(oneLoanOnHome.mortgageInterest), points: propertyOfLoan.keyOfProperty.startsWith('rental:') ? 0 : personalPartOf(oneLoanOnHome.points), mortgageInsurancePremiums: personalPartOf(oneLoanOnHome.mortgageInsurancePremiums), realEstateTaxes: personalPartOf(oneLoanOnHome.realEstateTaxes) }];
  });
  const totalAddedByProperties = (amountAdded: (onePropertyDivided: DividedInterestAndTaxes) => number) => propertiesDividedInParts.reduce((totalSoFar, onePropertyDivided) => totalSoFar + amountAdded(onePropertyDivided), 0);
  const interestTypedForScheduleA = r2(amount(itemizedDeductionsEntered?.mortgageInterest) + totalAddedByProperties(({ interestAddedToScheduleA }) => interestAddedToScheduleA));
  // What is more than the typed interest comes off the loans.
  let interestStillToTakeOff = Math.max(0, -interestTypedForScheduleA);
  loansWithPersonalPart.filter(oneLoanOnHome => !oneLoanOnHome.propertySecuringLoan).forEach(oneLoanOnHome => {
    const takenOffLoan = Math.min(interestStillToTakeOff, amount(oneLoanOnHome.mortgageInterest));
    oneLoanOnHome.mortgageInterest = r2(amount(oneLoanOnHome.mortgageInterest) - takenOffLoan);
    interestStillToTakeOff = r2(interestStillToTakeOff - takenOffLoan);
  });
  const taxesOfMainHome = r2(amount(itemizedDeductionsEntered?.realEstateTax) + totalAddedByProperties(({ changeToTaxesOfMainHome }) => changeToTaxesOfMainHome));
  return { ...itemizedDeductionsEntered!, mortgageInterest: Math.max(0, interestTypedForScheduleA), realEstateTax: Math.max(0, taxesOfMainHome), ...(itemizedDeductionsEntered?.form1098s ? { form1098s: loansWithPersonalPart } : {}) };
}

/**
 * The whole real estate taxes of the filer's own home, typed or on Forms 1098, for a state whose rule is about the taxes
 * paid on the main home and doesn't reduce them for a home office (New Jersey, Form NJ-1040 instructions, line 40a). A loan
 * on a rental isn't on the main home.
 */
export function wholeTaxesOfMainHome(itemizedDeductionsEntered: ItemizedDeductionsInput | undefined, propertiesDividedInParts: DividedInterestAndTaxes[]): number {
  const taxesNotOnForms1098 = amount(itemizedDeductionsEntered?.realEstateTax) + propertiesDividedInParts.reduce((totalSoFar, { changeToTaxesOfMainHome }) => totalSoFar + changeToTaxesOfMainHome, 0);
  const taxesOfLoans = (itemizedDeductionsEntered?.form1098s || []).filter(({ propertySecuringLoan }) => !propertyOfLoanIn(propertiesDividedInParts, propertySecuringLoan)?.keyOfProperty.startsWith('rental:'))
    .reduce((totalSoFar, { realEstateTaxes }) => totalSoFar + amount(realEstateTaxes), 0);
  return r2(Math.max(0, taxesNotOnForms1098) + taxesOfLoans);
}

/**
 * The limits of Schedule A that Form 8829 and Worksheet 5-1 apply to the business or rental part. They depend on the
 * finished return (its adjusted gross income), which depends on those forms in turn: the return is figured in rounds, each
 * with the limits of the round before, until they no longer change (figureWithDeductionSettled in src/tax-engine.ts).
 */
export interface HomeDeductionLimits {
  stateAndLocalTaxLimit: number;
  /** Schedule A line 5d: the personal state and local taxes, which use the limit first. */
  personalStateAndLocalTaxes: number;
  /** The part of the year's mortgage insurance premiums allowed for each property (2026), from 0 to 1. */
  premiumShareByProperty: Record<string, number>;
}
export const LIMITS_BEFORE_FIRST_ROUND: HomeDeductionLimits = { stateAndLocalTaxLimit: 0, personalStateAndLocalTaxes: 0, premiumShareByProperty: {} };

export const areSameHomeLimits = (limitsOfOneRound: HomeDeductionLimits, limitsOfNextRound: HomeDeductionLimits): boolean => {
  const propertiesWithPremiums = Object.keys({ ...limitsOfOneRound.premiumShareByProperty, ...limitsOfNextRound.premiumShareByProperty });
  return Math.abs(limitsOfOneRound.stateAndLocalTaxLimit - limitsOfNextRound.stateAndLocalTaxLimit) < 0.01 && Math.abs(limitsOfOneRound.personalStateAndLocalTaxes - limitsOfNextRound.personalStateAndLocalTaxes) < 0.01
    && propertiesWithPremiums.every(keyOfProperty => (limitsOfOneRound.premiumShareByProperty[keyOfProperty] || 0) === (limitsOfNextRound.premiumShareByProperty[keyOfProperty] || 0));
};
/** When the rounds don't settle: the smaller limit of two rounds, which never deducts too much. */
export const lowerHomeLimits = (limitsOfOneRound: HomeDeductionLimits, limitsOfNextRound: HomeDeductionLimits): HomeDeductionLimits => ({
  stateAndLocalTaxLimit: Math.min(limitsOfOneRound.stateAndLocalTaxLimit, limitsOfNextRound.stateAndLocalTaxLimit),
  personalStateAndLocalTaxes: Math.max(limitsOfOneRound.personalStateAndLocalTaxes, limitsOfNextRound.personalStateAndLocalTaxes),
  premiumShareByProperty: Object.fromEntries(Object.keys({ ...limitsOfOneRound.premiumShareByProperty, ...limitsOfNextRound.premiumShareByProperty })
    .map(keyOfProperty => [keyOfProperty, Math.min(limitsOfOneRound.premiumShareByProperty[keyOfProperty] || 0, limitsOfNextRound.premiumShareByProperty[keyOfProperty] || 0)])),
});

/** What is left of the state and local tax limit for the business and rental parts, and how much of it a form uses. */
export interface TaxLimitForHome {
  limitsOfScheduleA: HomeDeductionLimits;
  /** Used by the homes and rentals before this one, in the order entered. */
  limitUsedByOtherHomes: number;
}

export interface BusinessTaxesDivided {
  taxesWithinLimit: number;
  taxesOverLimit: number;
  /** The Line 11 Worksheet of Form 8829, or the line 2b worksheet of Pub. 527, whose lines from 5 on are the same. */
  taxLimitWorksheet: Record<string, number>;
}

/**
 * Form 8829 for 2025 and 2026 numbers the last lines 7a to 11, because its line 7 asks which limit applies. Form 8829 for
 * 2024 and Pub. 527 number them 7 to 10.
 */
export function divideBusinessTaxes(businessPartOfTaxes: number, { limitsOfScheduleA, limitUsedByOtherHomes }: TaxLimitForHome, isNumberedWithLine7a: boolean): BusinessTaxesDivided {
  const { stateAndLocalTaxLimit, personalStateAndLocalTaxes } = limitsOfScheduleA;
  const limitLeftForHome = r2(Math.max(0, stateAndLocalTaxLimit - personalStateAndLocalTaxes - limitUsedByOtherHomes));
  const taxesWithinLimit = Math.min(amount(businessPartOfTaxes), limitLeftForHome);
  const taxesOverLimit = r2(businessPartOfTaxes - taxesWithinLimit);
  const taxLimitWorksheet: Record<string, number> = { '5': r2(personalStateAndLocalTaxes + businessPartOfTaxes), '6': businessPartOfTaxes, ...(limitUsedByOtherHomes > 0 ? { limitUsedByOtherHomes } : {}) };
  Object.assign(taxLimitWorksheet, isNumberedWithLine7a
    ? { '7a': personalStateAndLocalTaxes, '8': stateAndLocalTaxLimit, '9': limitLeftForHome, '10': taxesWithinLimit, '11': taxesOverLimit }
    : { '7': personalStateAndLocalTaxes, stateAndLocalTaxLimit, '8': limitLeftForHome, '9': taxesWithinLimit, '10': taxesOverLimit });
  return { taxesWithinLimit, taxesOverLimit, taxLimitWorksheet };
}
