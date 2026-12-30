/**
 * The most depreciation a year (section 179 and the special allowance included) for a passenger automobile, and the most
 * section 179 expense for a heavy sport utility vehicle. Used by Form 4562 and Form 2106.
 *
 * Sources, read 2026-12-29: Pub. 463 (2025), Depreciation Limits, the tables for cars, trucks and vans placed in service
 * before 2018 and for passenger automobiles placed in service later; Pub. 463 (2024), the table for automobiles acquired
 * before September 28, 2017; Rev. Proc. 2026-15 Tables 1 and 2 (2026); Pub. 946 (2024) and (2025), Sport Utility and
 * Certain Other Vehicles ($30,500 and $31,300); Rev. Proc. 2025-32 section 4.24 (2026: $32,000).
 */
import type { TaxYear } from './types.js';

export interface PassengerAutomobileYearLimits {
  firstYearWithSpecialAllowance: number;
  firstYearWithoutSpecialAllowance: number;
  secondYearOfUse: number;
  thirdYearOfUse: number;
  eachLaterYear: number;
}

const limitsByYearOfUse = (firstYearWithSpecialAllowance: number, firstYearWithoutSpecialAllowance: number, secondYearOfUse: number, thirdYearOfUse: number, eachLaterYear: number): PassengerAutomobileYearLimits => (
  { firstYearWithSpecialAllowance, firstYearWithoutSpecialAllowance, secondYearOfUse, thirdYearOfUse, eachLaterYear });

/** By the calendar year placed in service. From 2018 a truck or van has the limits of a car. */
const LIMITS_FOR_AUTOMOBILES_PLACED_AFTER_2017: Record<number, PassengerAutomobileYearLimits> = {
  2018: limitsByYearOfUse(18000, 10000, 16000, 9600, 5760),
  2019: limitsByYearOfUse(18100, 10100, 16100, 9700, 5760),
  2020: limitsByYearOfUse(18100, 10100, 16100, 9700, 5760),
  2021: limitsByYearOfUse(18200, 10200, 16400, 9800, 5860),
  2022: limitsByYearOfUse(19200, 11200, 18000, 10800, 6460),
  2023: limitsByYearOfUse(20200, 12200, 19500, 11700, 6960),
  2024: limitsByYearOfUse(20400, 12400, 19800, 11900, 7160),
  2025: limitsByYearOfUse(20200, 12200, 19600, 11800, 7060),
  2026: limitsByYearOfUse(20300, 12300, 19800, 11900, 7160),
};
const LIMITS_FOR_CARS_PLACED_BEFORE_2018: Record<number, PassengerAutomobileYearLimits> = {
  2004: limitsByYearOfUse(10610, 2960, 4800, 2850, 1675),
  2005: limitsByYearOfUse(2960, 2960, 4700, 2850, 1675),
  2006: limitsByYearOfUse(2960, 2960, 4800, 2850, 1775),
  2007: limitsByYearOfUse(3060, 3060, 4900, 2850, 1775),
  2008: limitsByYearOfUse(10960, 2960, 4800, 2850, 1775),
  2009: limitsByYearOfUse(10960, 2960, 4800, 2850, 1775),
  2010: limitsByYearOfUse(11060, 3060, 4900, 2950, 1775),
  2011: limitsByYearOfUse(11060, 3060, 4900, 2950, 1775),
  2012: limitsByYearOfUse(11160, 3160, 5100, 3050, 1875),
  2013: limitsByYearOfUse(11160, 3160, 5100, 3050, 1875),
  2014: limitsByYearOfUse(11160, 3160, 5100, 3050, 1875),
  2015: limitsByYearOfUse(11160, 3160, 5100, 3050, 1875),
  2016: limitsByYearOfUse(11160, 3160, 5100, 3050, 1875),
  2017: limitsByYearOfUse(11160, 3160, 5100, 3050, 1875),
};
const LIMITS_FOR_TRUCKS_AND_VANS_PLACED_BEFORE_2018: Record<number, PassengerAutomobileYearLimits> = {
  2004: limitsByYearOfUse(10910, 3260, 5300, 3150, 1875),
  2005: limitsByYearOfUse(3260, 3260, 5200, 3150, 1875),
  2006: limitsByYearOfUse(3260, 3260, 5200, 3150, 1875),
  2007: limitsByYearOfUse(3260, 3260, 5200, 3050, 1875),
  2008: limitsByYearOfUse(11160, 3160, 5100, 3050, 1875),
  2009: limitsByYearOfUse(11060, 3060, 4900, 2950, 1775),
  2010: limitsByYearOfUse(11160, 3160, 5100, 3050, 1875),
  2011: limitsByYearOfUse(11260, 3260, 5200, 3150, 1875),
  2012: limitsByYearOfUse(11360, 3360, 5300, 3150, 1875),
  2013: limitsByYearOfUse(11360, 3360, 5400, 3250, 1975),
  2014: limitsByYearOfUse(11460, 3460, 5500, 3350, 1975),
  2015: limitsByYearOfUse(11460, 3460, 5600, 3350, 1975),
  2016: limitsByYearOfUse(11560, 3560, 5700, 3350, 2075),
  2017: limitsByYearOfUse(11560, 3560, 5700, 3450, 2075),
};
/** The first year's limit with the special allowance, for an automobile acquired before September 28, 2017. */
const FIRST_YEAR_LIMIT_ACQUIRED_BEFORE_SEPTEMBER_28_2017: Record<number, number> = { 2018: 16400, 2019: 14900 };

/** Undefined for a year without a published limit here (before 2004). */
export function passengerAutomobileLimits(yearPlacedInService: number, isTruckOrVan = false, dateAutomobileAcquired = ''): PassengerAutomobileYearLimits | undefined {
  const limitsOfThatYear = LIMITS_FOR_AUTOMOBILES_PLACED_AFTER_2017[yearPlacedInService]
    || (isTruckOrVan ? LIMITS_FOR_TRUCKS_AND_VANS_PLACED_BEFORE_2018 : LIMITS_FOR_CARS_PLACED_BEFORE_2018)[yearPlacedInService];
  const olderAcquisitionLimit = dateAutomobileAcquired && dateAutomobileAcquired < '2017-09-28' ? FIRST_YEAR_LIMIT_ACQUIRED_BEFORE_SEPTEMBER_28_2017[yearPlacedInService] : undefined;
  return limitsOfThatYear && olderAcquisitionLimit ? { ...limitsOfThatYear, firstYearWithSpecialAllowance: olderAcquisitionLimit } : limitsOfThatYear;
}

/** The limit for a year of use (1 is the year placed in service). */
export function automobileLimitForYearOfUse(limitsOfOneAutomobile: PassengerAutomobileYearLimits, yearOfUse: number, takesSpecialAllowance: boolean): number {
  if (yearOfUse === 1) return takesSpecialAllowance ? limitsOfOneAutomobile.firstYearWithSpecialAllowance : limitsOfOneAutomobile.firstYearWithoutSpecialAllowance;
  return yearOfUse === 2 ? limitsOfOneAutomobile.secondYearOfUse : yearOfUse === 3 ? limitsOfOneAutomobile.thirdYearOfUse : limitsOfOneAutomobile.eachLaterYear;
}

/** The part of the cost of a sport utility vehicle over 6,000 pounds that section 179 can cover. */
export const SPORT_UTILITY_VEHICLE_SECTION_179_LIMIT: Record<TaxYear, number> = { 2024: 30500, 2025: 31300, 2026: 32000 };
