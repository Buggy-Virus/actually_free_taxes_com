/**
 * What each kind of depreciable property has of its own: its recovery periods, whether it can have the section 179
 * deduction and the special allowance, its line of Form 4562, and the facts that apply to it. The screen shows only the
 * facts that apply, and the rules read only those (`depreciableAssetWithItsOwnFacts`), so an answer left from another kind
 * never changes the tax. A new kind is a row in RULES_OF_PROPERTY_KIND.
 *
 * Sources, read 2026-12-29 and 2026-12-30: Pub. 946 (2025) chapters 2 to 5 (qualified section 179 real property, sport
 * utility vehicles, listed property, recovery periods under GDS and ADS) and Pub. 463 (2025) chapter 4 (automobiles).
 */
import { amountNotBelowZero, isAmountEntered } from './entered-amounts.js';
import type { DepreciableAssetRow } from './types.js';

export type PropertyKindForDepreciation = NonNullable<DepreciableAssetRow['propertyKindForDepreciation']>;
type RecoveryPeriodUnderGds = NonNullable<DepreciableAssetRow['recoveryPeriod']>;
type FactOfDepreciableAsset = keyof DepreciableAssetRow;

export interface RulesOfPropertyKind {
  /** macrs; straight line over 36 months; or typed by the filer, for line 15 or 16. */
  depreciationSystem: 'macrs' | 'softwareMonths' | 'typedByFiler';
  /** The only recovery period of the kind; without one, the filer chooses it. */
  onlyRecoveryPeriod?: RecoveryPeriodUnderGds;
  /** For property placed in service before 2018, where it was another. */
  recoveryPeriodBefore2018?: RecoveryPeriodUnderGds;
  /** Years under ADS, when they aren't those of the property class. */
  alternativeSystemYears?: number;
  usesStraightLineOnly?: boolean;
  isListedProperty?: boolean;
  isVehicle?: boolean;
  /** byPropertyClass: 3- to 10-year property, and a farm's 15-year property. */
  section179Rule: 'byPropertyClass' | 'allowed' | 'notAllowed';
  section179Cap?: 'automobileYearlyLimit' | 'heavySportUtilityVehicle';
  /** byPropertyClass: every class of 20 years or less. */
  specialAllowanceRule: 'byPropertyClass' | 'allowed' | 'whenPlantedOrInService' | 'designatedBasis' | 'notAllowed';
  /** 15 or 16; without one, by property class, or the lines of listed property. */
  onlyFormLine?: '15' | '16';
  factsThatApply: FactOfDepreciableAsset[];
}

const FACTS_OF_EVERY_ASSET: FactOfDepreciableAsset[] = ['id', 'description', 'usedIn', 'propertyKindForDepreciation'];
const FACTS_OF_FIGURED_ASSETS: FactOfDepreciableAsset[] = [...FACTS_OF_EVERY_ASSET, 'datePlacedInService', 'dateAcquired', 'cost', 'businessUsePercent', 'adjustedBasisAtStart', 'basisChangesBeforeThisYear', 'basisChangeThisYear'];
const FACTS_OF_MACRS_PROPERTY: FactOfDepreciableAsset[] = [...FACTS_OF_FIGURED_ASSETS, 'depreciationMethodChosen', 'recoveryYearsLeftAtStart'];
const FACTS_OF_ALLOWANCES: FactOfDepreciableAsset[] = ['section179Elected', 'electOutOfSpecialAllowance', 'electFortyPercentSpecialAllowance', 'priorSection179', 'priorSpecialAllowance'];
const FACTS_OF_VEHICLES: FactOfDepreciableAsset[] = [...FACTS_OF_MACRS_PROPERTY, ...FACTS_OF_ALLOWANCES, 'convention', 'investmentUsePercent'];

const RULES_OF_PROPERTY_KIND: Record<PropertyKindForDepreciation, RulesOfPropertyKind> = {
  '': {
    depreciationSystem: 'macrs', section179Rule: 'byPropertyClass', specialAllowanceRule: 'byPropertyClass',
    factsThatApply: [...FACTS_OF_MACRS_PROPERTY, ...FACTS_OF_ALLOWANCES, 'convention', 'recoveryPeriod', 'alternativeRecoveryYears', 'isLongProductionProperty', 'isIndianReservationProperty', 'isNotListedProperty'],
  },
  passengerCar: {
    depreciationSystem: 'macrs', onlyRecoveryPeriod: '5', alternativeSystemYears: 5, isListedProperty: true, isVehicle: true, section179Rule: 'allowed', section179Cap: 'automobileYearlyLimit', specialAllowanceRule: 'allowed',
    factsThatApply: [...FACTS_OF_VEHICLES, 'unrecoveredBasisAtStart'],
  },
  lightTruckOrVan: {
    depreciationSystem: 'macrs', onlyRecoveryPeriod: '5', alternativeSystemYears: 5, isListedProperty: true, isVehicle: true, section179Rule: 'allowed', section179Cap: 'automobileYearlyLimit', specialAllowanceRule: 'allowed',
    factsThatApply: [...FACTS_OF_VEHICLES, 'unrecoveredBasisAtStart'],
  },
  heavySportUtilityVehicle: {
    depreciationSystem: 'macrs', onlyRecoveryPeriod: '5', alternativeSystemYears: 5, isListedProperty: true, isVehicle: true, section179Rule: 'allowed', section179Cap: 'heavySportUtilityVehicle', specialAllowanceRule: 'allowed',
    factsThatApply: FACTS_OF_VEHICLES,
  },
  otherListedProperty: {
    depreciationSystem: 'macrs', isListedProperty: true, section179Rule: 'byPropertyClass', specialAllowanceRule: 'byPropertyClass',
    factsThatApply: [...FACTS_OF_VEHICLES, 'recoveryPeriod', 'alternativeRecoveryYears', 'isLongProductionProperty'],
  },
  qualifiedImprovementProperty: {
    depreciationSystem: 'macrs', onlyRecoveryPeriod: '15', recoveryPeriodBefore2018: '39', alternativeSystemYears: 20, usesStraightLineOnly: true, section179Rule: 'allowed', specialAllowanceRule: 'byPropertyClass',
    factsThatApply: [...FACTS_OF_MACRS_PROPERTY, ...FACTS_OF_ALLOWANCES, 'convention'],
  },
  buildingSystemOrRoof: {
    depreciationSystem: 'macrs', onlyRecoveryPeriod: '39', section179Rule: 'allowed', specialAllowanceRule: 'notAllowed',
    factsThatApply: [...FACTS_OF_MACRS_PROPERTY, 'section179Elected', 'priorSection179', 'isIndianReservationProperty'],
  },
  fruitOrNutTreeOrVine: {
    depreciationSystem: 'macrs', onlyRecoveryPeriod: '10', alternativeSystemYears: 20, usesStraightLineOnly: true, section179Rule: 'byPropertyClass', specialAllowanceRule: 'whenPlantedOrInService',
    factsThatApply: [...FACTS_OF_MACRS_PROPERTY, ...FACTS_OF_ALLOWANCES, 'convention', 'electSpecialAllowanceWhenPlanted'],
  },
  computerSoftware: {
    depreciationSystem: 'softwareMonths', onlyRecoveryPeriod: '3', usesStraightLineOnly: true, section179Rule: 'allowed', specialAllowanceRule: 'allowed', onlyFormLine: '16',
    factsThatApply: [...FACTS_OF_FIGURED_ASSETS, ...FACTS_OF_ALLOWANCES],
  },
  qualifiedProductionProperty: {
    depreciationSystem: 'macrs', onlyRecoveryPeriod: '39', section179Rule: 'notAllowed', specialAllowanceRule: 'designatedBasis',
    factsThatApply: [...FACTS_OF_MACRS_PROPERTY, 'designatedProductionBasis', 'priorSpecialAllowance'],
  },
  methodNotBasedOnYears: {
    depreciationSystem: 'typedByFiler', section179Rule: 'notAllowed', specialAllowanceRule: 'notAllowed', onlyFormLine: '15',
    factsThatApply: [...FACTS_OF_EVERY_ASSET, 'depreciationFiguredElsewhere'],
  },
  otherDepreciation: {
    depreciationSystem: 'typedByFiler', section179Rule: 'notAllowed', specialAllowanceRule: 'notAllowed', onlyFormLine: '16',
    factsThatApply: [...FACTS_OF_EVERY_ASSET, 'depreciationFiguredElsewhere'],
  },
};
export const EVERY_KIND_OF_DEPRECIABLE_PROPERTY = Object.keys(RULES_OF_PROPERTY_KIND) as PropertyKindForDepreciation[];

export const rulesOfPropertyKind = (depreciableAssetRow: DepreciableAssetRow): RulesOfPropertyKind => RULES_OF_PROPERTY_KIND[depreciableAssetRow.propertyKindForDepreciation || ''] || RULES_OF_PROPERTY_KIND[''];

const usesAlternativeSystemByChoice = (depreciableAssetRow: DepreciableAssetRow) => depreciableAssetRow.depreciationMethodChosen === 'alternativeElected' || depreciableAssetRow.depreciationMethodChosen === 'alternativeRequired';

/** Whether a fact counts for this asset, and so is asked. */
export function isFactAskedForAsset(depreciableAssetRow: DepreciableAssetRow, factOfAsset: FactOfDepreciableAsset): boolean {
  const rulesOfThisKind = rulesOfPropertyKind(depreciableAssetRow);
  if (!rulesOfThisKind.factsThatApply.includes(factOfAsset)) return false;
  // Listed property needs the ADS years too, for the year in which its business use is 50% or less.
  return factOfAsset !== 'alternativeRecoveryYears' || !!rulesOfThisKind.isListedProperty || usesAlternativeSystemByChoice(depreciableAssetRow);
}

/** The asset with only the facts that are asked for its kind: what the forms are figured from. */
export function depreciableAssetWithItsOwnFacts(depreciableAssetRow: DepreciableAssetRow): DepreciableAssetRow {
  const factsAskedForAsset = Object.entries(depreciableAssetRow).filter(([factOfAsset]) => isFactAskedForAsset(depreciableAssetRow, factOfAsset as FactOfDepreciableAsset));
  return Object.fromEntries(factsAskedForAsset) as unknown as DepreciableAssetRow;
}

/** Listed property (IRC 280F(d)(4)): vehicles, and property used for entertainment, recreation or amusement. */
export const isListedProperty = (depreciableAssetRow: DepreciableAssetRow): boolean => !!rulesOfPropertyKind(depreciableAssetRow).isListedProperty;
/** Listed property with a limit on each year's depreciation: a car, truck or van of 6,000 pounds or less. */
export const isPassengerAutomobile = (depreciableAssetRow: DepreciableAssetRow): boolean => rulesOfPropertyKind(depreciableAssetRow).section179Cap === 'automobileYearlyLimit';
/** Its depreciation isn't MACRS: the filer types it, for line 15 or 16. */
export const isDepreciationTypedForAsset = (depreciableAssetRow: DepreciableAssetRow): boolean => rulesOfPropertyKind(depreciableAssetRow).depreciationSystem === 'typedByFiler';
/** Straight line over months, not MACRS. */
export const isComputerSoftware = (depreciableAssetRow: DepreciableAssetRow): boolean => rulesOfPropertyKind(depreciableAssetRow).depreciationSystem === 'softwareMonths';

/** The parts of an asset's use, in percent. `ofBusinessOrIncome` is what depreciation is figured on. */
export function percentsOfUse(depreciableAssetRow: DepreciableAssetRow): { percentInBusiness: number; ofBusinessOrIncome: number } {
  const percentOfInvestmentUse = isListedProperty(depreciableAssetRow) ? Math.min(100, amountNotBelowZero(depreciableAssetRow.investmentUsePercent)) : 0;
  const percentInBusiness = isAmountEntered(depreciableAssetRow.businessUsePercent) ? Math.min(100, amountNotBelowZero(depreciableAssetRow.businessUsePercent)) : 100 - percentOfInvestmentUse;
  return { percentInBusiness, ofBusinessOrIncome: Math.min(100, percentInBusiness + percentOfInvestmentUse) };
}
/** Listed property used 50% or less in a business: straight line over the ADS period, no section 179 and no allowance. */
export const isListedAndNotMostlyBusiness = (depreciableAssetRow: DepreciableAssetRow): boolean => isListedProperty(depreciableAssetRow) && percentsOfUse(depreciableAssetRow).percentInBusiness <= 50;
