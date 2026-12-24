/**
 * Form 5695, Residential Energy Credits (WP-F8): Part I, the residential clean energy credit (IRC 25D), with the
 * carryforward, and Part II, the energy efficient home improvement credit (IRC 25C).
 *
 * Sources, read 2026-12-24: Form 5695 (2024, 2025) and its instructions; Form 5695 (2026), "Carryforward of Residential
 * Energy Credit", and its instructions (final, Aug 27, 2026). P.L. 119-21 (2025) ends both credits: "You can't claim
 * residential clean energy credits for expenditures made after December 31, 2025. You can't claim energy efficient home
 * improvement credits for expenditures or property placed in service after December 31, 2025" (2025 and 2026
 * instructions, What's New). For 2026 the form keeps only the Part I carryforward from 2025 (lines 1-4).
 *
 * Lines are kept with the numbers of the year's form. 2024 and 2025 have the same Part I. Part II differs: 2025 asks
 * for the most expensive item of each class apart (to report its qualified manufacturer identification number, QMID),
 * so 2025 lines 19c, 19h, 20d, 22d, 23d, 24d, 25e and 29h are 2024 lines 19b, 19e, 20b, 22b, 23b, 24b, 25b and 29e.
 * The caps are the same: each class is capped on its total (central air conditioners $600 together, and so on), the
 * most expensive door at $250 and all doors at $500.
 *
 * The tax-liability limits (Part I line 14, Part II line 31, 2026 line 2) are applied by the engine at the place of
 * lines 5a and 5b in the Schedule 3 order; see `finishForm5695`.
 */
import { TaxYear, Form5695Facts } from './types.js';

const r2 = (n: number) => Math.round(n * 100) / 100;
const amount = (v: unknown) => Math.max(0, Number(v) || 0);
const thirtyPercent = (v: number) => r2(v * 0.3);

/** Per-class caps of Part II (2024 and 2025). */
export const FORM_5695_PART_II_CAPS = {
  insulationAndAirSealing: 1200,
  mostExpensiveDoor: 250,
  allDoors: 500,
  windowsAndSkylights: 600,
  centralAirConditioners: 600,
  waterHeaters: 600,
  furnacesAndBoilers: 600,
  enablingProperty: 600,
  homeEnergyAudits: 150,
  totalBeforeHeatPumps: 1200,
  heatPumpsAndBiomass: 2000,
};
/** Line 10: the fuel cell limit, $1,000 a kilowatt of capacity, counted in half-kilowatt steps. */
export const FUEL_CELL_LIMIT_PER_KILOWATT = 1000;

export interface Form5695Result {
  year: TaxYear;
  /** Lines with the numbers of the year's form (2026: lines 1-4). */
  lines: Record<string, number>;
  /** Part I before the tax limit: line 13 (2026: line 1). */
  residentialCleanEnergyBeforeLimit: number;
  /** Part II before the tax limit: line 30 (0 for 2026). */
  homeImprovementBeforeLimit: number;
  /** After `finishForm5695`: line 15 (2026: line 3), to Schedule 3 line 5a. */
  residentialCleanEnergyCredit: number;
  /** After `finishForm5695`: line 32, to Schedule 3 line 5b. */
  homeImprovementCredit: number;
  /** After `finishForm5695`: line 16 (2026: line 4), carried to next year. */
  carryforwardToNextYear: number;
  notes: string[];
}

const COST_KEYS: (keyof Form5695Facts)[] = [
  'solarElectricCosts', 'solarWaterHeatingCosts', 'smallWindCosts', 'geothermalHeatPumpCosts', 'batteryStorageCosts', 'fuelCellCosts',
  'residentialCleanEnergyCarryforwardFromLastYear', 'insulationAndAirSealingCosts', 'mostExpensiveExteriorDoorCost', 'otherExteriorDoorsCost',
  'windowsAndSkylightsCost', 'centralAirConditionerCosts', 'gasPropaneOilWaterHeaterCosts', 'gasPropaneOilFurnaceOrBoilerCosts',
  'enablingPropertyCosts', 'homeEnergyAuditCosts', 'heatPumpCosts', 'heatPumpWaterHeaterCosts', 'biomassStoveOrBoilerCosts',
];

/** True when any Form 5695 cost or the carryforward from last year is entered. */
export function hasForm5695Facts(f: Form5695Facts | undefined): boolean {
  return !!f && COST_KEYS.some(k => amount(f[k]) > 0);
}

/** Figures Form 5695 up to the tax-liability limits. */
export function computeForm5695(year: TaxYear, f: Form5695Facts): Form5695Result {
  const notes: string[] = [];
  const L: Record<string, number> = {};
  const a = (k: keyof Form5695Facts) => r2(amount(f[k]));
  const carryIn = a('residentialCleanEnergyCarryforwardFromLastYear');
  const currentYearCostKeys = COST_KEYS.filter(k => k !== 'residentialCleanEnergyCarryforwardFromLastYear');

  if (year >= 2026) {
    // 2026 Form 5695: only the carryforward of the residential clean energy credit from 2025 (line 16).
    if (currentYearCostKeys.some(k => amount(f[k]) > 0)) {
      notes.push('Form 5695 (2026): costs paid after December 31, 2025 get no credit (P.L. 119-21); only the carryforward from your 2025 Form 5695 line 16 is used.');
    }
    L['1'] = carryIn;
    return { year, lines: L, residentialCleanEnergyBeforeLimit: L['1'], homeImprovementBeforeLimit: 0, residentialCleanEnergyCredit: 0, homeImprovementCredit: 0, carryforwardToNextYear: 0, notes };
  }

  // Part I: lines 1-5b, 30% on line 6b.
  L['1'] = a('solarElectricCosts');
  L['2'] = a('solarWaterHeatingCosts');
  L['3'] = a('smallWindCosts');
  L['4'] = a('geothermalHeatPumpCosts');
  const batteryQualifies = !f.batteryStorageIsUnderThreeKilowattHours;
  L['5b'] = batteryQualifies ? a('batteryStorageCosts') : 0;
  if (!batteryQualifies && a('batteryStorageCosts') > 0) notes.push('Form 5695 line 5a: battery storage under 3 kilowatt hours gets no credit.');
  L['6a'] = r2(L['1'] + L['2'] + L['3'] + L['4'] + L['5b']);
  L['6b'] = thirtyPercent(L['6a']);
  // Lines 7a-11: fuel cells on the main home in the United States, limited to $1,000 a kilowatt in half-kilowatt steps.
  const fuelCellQualifies = !f.fuelCellIsNotOnMainHomeInUnitedStates;
  if (!fuelCellQualifies && a('fuelCellCosts') > 0) notes.push('Form 5695 line 7a: fuel cell property that is not on your main home in the United States gets no credit.');
  L['8'] = fuelCellQualifies ? a('fuelCellCosts') : 0;
  L['9'] = thirtyPercent(L['8']);
  const halfKilowattSteps = Math.floor(amount(f.fuelCellKilowattCapacity) * 2 + 1e-9);
  L['10'] = L['8'] > 0 ? r2(halfKilowattSteps / 2 * FUEL_CELL_LIMIT_PER_KILOWATT) : 0;
  if (L['8'] > 0 && halfKilowattSteps === 0) notes.push('Form 5695 line 10: the fuel cell capacity is under 0.5 kilowatt (or not entered), so no fuel cell credit.');
  L['11'] = Math.min(L['9'], L['10']);
  L['12'] = carryIn;
  L['13'] = r2(L['6b'] + L['11'] + L['12']);

  // Part II, Section A (lines 17a-c): main home in the United States, original user, expected to last 5 years.
  const late = year >= 2025;
  const sectionAQualifies = !f.improvementsAreNotOnMainHomeInUnitedStates && !f.isNotOriginalUserOfImprovements && !f.componentsAreNotExpectedToLastFiveYears;
  // Section B (lines 21a-b): a United States home used as a residence, placed in service by you.
  const sectionBQualifies = !f.energyPropertyIsNotOnUnitedStatesResidence && !f.energyPropertyWasNotOriginallyPlacedInServiceByYou;
  // 2025: no credit for specified property without its QMID (insulation and audits need none).
  const hasManufacturerIds = !(late && f.isMissingQualifiedManufacturerIds);
  const sectionACosts = a('insulationAndAirSealingCosts') + a('mostExpensiveExteriorDoorCost') + a('otherExteriorDoorsCost') + a('windowsAndSkylightsCost');
  if (!sectionAQualifies && sectionACosts > 0) notes.push('Form 5695 line 17: insulation, doors and windows get no credit unless they are on your main home in the United States, you are the original user, and they should last at least 5 years.');
  const sectionBCostKeys: (keyof Form5695Facts)[] = ['centralAirConditionerCosts', 'gasPropaneOilWaterHeaterCosts', 'gasPropaneOilFurnaceOrBoilerCosts', 'enablingPropertyCosts', 'heatPumpCosts', 'heatPumpWaterHeaterCosts', 'biomassStoveOrBoilerCosts'];
  if (!sectionBQualifies && sectionBCostKeys.some(k => amount(f[k]) > 0)) notes.push('Form 5695 line 21: energy property gets no credit unless it is on a home in the United States you use as a residence and you placed it in service.');
  if (!hasManufacturerIds && (sectionACosts - a('insulationAndAirSealingCosts') > 0 || sectionBCostKeys.some(k => amount(f[k]) > 0))) {
    notes.push('Form 5695 (2025): doors, windows and energy property get no credit without the qualified manufacturer identification number (QMID) of each item; insulation, air sealing and audits still count.');
  }
  const specifiedA = sectionAQualifies && hasManufacturerIds;
  const specifiedB = sectionBQualifies && hasManufacturerIds;
  const caps = FORM_5695_PART_II_CAPS;
  L['18a'] = sectionAQualifies ? a('insulationAndAirSealingCosts') : 0;
  L['18b'] = Math.min(caps.insulationAndAirSealing, thirtyPercent(L['18a']));
  const door1 = specifiedA ? a('mostExpensiveExteriorDoorCost') : 0;
  const doorsOther = specifiedA ? a('otherExteriorDoorsCost') : 0;
  const windows = specifiedA ? a('windowsAndSkylightsCost') : 0;
  const air = specifiedB ? a('centralAirConditionerCosts') : 0;
  const waterHeaters = specifiedB ? a('gasPropaneOilWaterHeaterCosts') : 0;
  const furnaces = specifiedB ? a('gasPropaneOilFurnaceOrBoilerCosts') : 0;
  // 2025 line 25a: the enabling property and the property it enables must both be installed this year.
  const enablingQualifies = specifiedB && !(late && f.enablingPropertyIsNotInstalledWithEnabledPropertyThisYear);
  if (specifiedB && late && f.enablingPropertyIsNotInstalledWithEnabledPropertyThisYear && a('enablingPropertyCosts') > 0) notes.push('Form 5695 line 25a: panelboards, branch circuits and feeders get no credit unless the property they enable is installed the same year.');
  const enabling = enablingQualifies ? a('enablingPropertyCosts') : 0;
  // Line 26a: an audit of the main home in the United States with a written report by a qualified home energy auditor.
  const auditQualifies = !f.homeEnergyAuditDoesNotMeetRequirements;
  if (!auditQualifies && a('homeEnergyAuditCosts') > 0) notes.push('Form 5695 line 26a: the home energy audit does not meet the requirements, so it gets no credit.');
  const audit = auditQualifies ? a('homeEnergyAuditCosts') : 0;
  const heatPumps = specifiedB ? r2(a('heatPumpCosts') + a('heatPumpWaterHeaterCosts') + a('biomassStoveOrBoilerCosts')) : 0;
  const doorCredit1 = Math.min(caps.mostExpensiveDoor, thirtyPercent(door1));
  const doorCreditAll = Math.min(caps.allDoors, r2(doorCredit1 + thirtyPercent(doorsOther)));
  const windowCredit = Math.min(caps.windowsAndSkylights, thirtyPercent(windows));
  const airCredit = Math.min(caps.centralAirConditioners, thirtyPercent(air));
  const waterHeaterCredit = Math.min(caps.waterHeaters, thirtyPercent(waterHeaters));
  const furnaceCredit = Math.min(caps.furnacesAndBoilers, thirtyPercent(furnaces));
  const enablingCredit = Math.min(caps.enablingProperty, thirtyPercent(enabling));
  const heatPumpCredit = Math.min(caps.heatPumpsAndBiomass, thirtyPercent(heatPumps));
  if (late) {
    L['19a'] = door1; L['19c'] = doorCredit1; L['19f'] = doorsOther; L['19g'] = thirtyPercent(doorsOther); L['19h'] = doorCreditAll;
    L['20c'] = windows; L['20d'] = windowCredit;
    L['22c'] = air; L['22d'] = airCredit;
    L['23c'] = waterHeaters; L['23d'] = waterHeaterCredit;
    L['24c'] = furnaces; L['24d'] = furnaceCredit;
    L['25c'] = enabling; L['25e'] = enablingCredit;
    L['29g'] = heatPumps; L['29h'] = heatPumpCredit;
  } else {
    L['19a'] = door1; L['19b'] = doorCredit1; L['19c'] = doorsOther; L['19d'] = thirtyPercent(doorsOther); L['19e'] = doorCreditAll;
    L['20a'] = windows; L['20b'] = windowCredit;
    L['22a'] = air; L['22b'] = airCredit;
    L['23a'] = waterHeaters; L['23b'] = waterHeaterCredit;
    L['24a'] = furnaces; L['24b'] = furnaceCredit;
    L['25a'] = enabling; L['25b'] = enablingCredit;
    L['29d'] = heatPumps; L['29e'] = heatPumpCredit;
  }
  L['26b'] = audit;
  L['26c'] = Math.min(caps.homeEnergyAudits, thirtyPercent(audit));
  L['27'] = r2(L['18b'] + doorCreditAll + windowCredit + airCredit + waterHeaterCredit + furnaceCredit + enablingCredit + L['26c']);
  L['28'] = Math.min(L['27'], caps.totalBeforeHeatPumps);
  L['30'] = r2(L['28'] + heatPumpCredit);
  return { year, lines: L, residentialCleanEnergyBeforeLimit: L['13'], homeImprovementBeforeLimit: L['30'], residentialCleanEnergyCredit: 0, homeImprovementCredit: 0, carryforwardToNextYear: 0, notes };
}

/** Applies Part II's tax limit: `homeImprovementLimit` is line 31, the tax left after Schedule 3 lines 1-4 and 6d. Fills lines 31-32. */
export function finishForm5695Part2(r: Form5695Result, homeImprovementLimit: number): void {
  if (r.year >= 2026) return;
  r.lines['31'] = r2(Math.max(0, homeImprovementLimit));
  r.lines['32'] = Math.min(r.lines['30'], r.lines['31']);
  r.homeImprovementCredit = r.lines['32'];
}

/** Applies Part I's tax limit: `residentialCleanEnergyLimit` is line 14 (2026: line 2), the tax left when Schedule 3 line 5a is reached. Fills lines 14-16 (2026: 2-4). */
export function finishForm5695Part1(r: Form5695Result, residentialCleanEnergyLimit: number): void {
  const [limitLine, creditLine, carryLine] = r.year >= 2026 ? ['2', '3', '4'] : ['14', '15', '16'];
  const before = r.residentialCleanEnergyBeforeLimit;
  r.lines[limitLine] = r2(Math.max(0, residentialCleanEnergyLimit));
  r.lines[creditLine] = Math.min(before, r.lines[limitLine]);
  r.lines[carryLine] = r2(before - r.lines[creditLine]);
  r.residentialCleanEnergyCredit = r.lines[creditLine];
  r.carryforwardToNextYear = r.lines[carryLine];
}
