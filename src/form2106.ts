/**
 * Form 2106, Employee Business Expenses (WP-F8), for the four kinds of employee who can still use it: Armed Forces
 * reservists, qualified performing artists and fee-basis state or local government officials (Schedule 1 line 12), and
 * employees with impairment-related work expenses (Schedule A line 16; line 17j of the draft 2026 Schedule A).
 *
 * Sources, read 2026-12-25: Form 2106 and instructions for 2024 and 2025 (irs-prior/f2106--2024.pdf, i2106--2024.pdf and
 * the 2025 ones) and 2026 (final: irs-pdf/f2106.pdf, created 8/18/26, and i2106.pdf, Aug 28, 2026); Pub. 463 (2024) and
 * (2025), chapters 4 and 6. Section 67(h) (P.L. 119-21) makes the end of miscellaneous itemized deductions permanent, so
 * no other employee can use the form in 2026 either.
 *
 * - Line 8: "if line 7 is greater than line 6 in Column A, report the excess as income on Form 1040 ... line 1a".
 * - Reservists: only travel more than 100 miles from home, "limited to the regular federal per diem rate (for lodging,
 *   meals, and incidental expenses) and the standard mileage rate (for car expenses), plus any parking fees, ferry fees,
 *   and tolls".
 * - Performing artists: two employers that each paid $200 or more, expenses over 10% of the performing-arts income, and
 *   AGI of $16,000 or less before the deduction; married people need a joint return unless they lived apart all year.
 */
import { dollarsAndCents } from './amount-text.js';
import { MILEAGE_RATE } from './income-docs.js';
import { specialAllowanceRate } from './depreciable-asset-history.js';
import { macrsTablePercent } from './macrs-depreciation.js';
import { automobileLimitForYearOfUse, passengerAutomobileLimits, SPORT_UTILITY_VEHICLE_SECTION_179_LIMIT } from './passenger-automobile-limits.js';
import { EmployeeBusinessExpenseForm, EmployeeVehicle, PersonRole, TaxYear } from './types.js';

const r2 = (n: number) => Math.round(n * 100) / 100;
const positive = (v: unknown) => Math.max(0, Number(v) || 0);
const isDate = (v: unknown): v is string => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));

export const PERFORMING_ARTIST_AGI_LIMIT = 16000;
const PERFORMING_ARTIST_MINIMUM_EMPLOYERS = 2;
const PERFORMING_ARTIST_EXPENSE_SHARE_OF_INCOME = 0.1;

/** Pub. 463 Table 4-1 (Form 2106 line 33 chart), percent by calendar year of use, placed in service January to September
 * or October to December. The 200% declining balance column is Pub. 946 Table A-1 or A-5. */
const DECLINING_BALANCE_150: Record<'januaryToSeptember' | 'octoberToDecember', number[]> = {
  januaryToSeptember: [15, 25.5, 17.85, 16.66, 16.66, 8.33],
  octoberToDecember: [3.75, 28.88, 20.21, 16.4, 16.41, 14.35],
};
const STRAIGHT_LINE: Record<'januaryToSeptember' | 'octoberToDecember', number[]> = {
  januaryToSeptember: [10, 20, 20, 20, 20, 10],
  octoberToDecember: [2.5, 20, 20, 20, 20, 17.5],
};

/** Line 34, a vehicle sold in the year and placed in service October to December: the part of the year's depreciation. */
const yearOfSaleShare = (monthSold: number) => [0.125, 0.375, 0.625, 0.875][Math.floor((monthSold - 1) / 3)];

export interface Form2106VehicleResult {
  id: number;
  formId: number;
  lines: Record<string, number>;
  /** Line 22 or line 29. */
  expense: number;
  /** Business miles times the standard mileage rate, the most a reservist can deduct. */
  standardMileageAmount: number;
  notes: string[];
}

export interface Form2106Result {
  forms: Form2106ForPerson[];
  /** Schedule 1 line 12. */
  scheduleOneLine12: number;
  /** Schedule A line 16 (17j in 2026). */
  impairmentRelatedWorkExpenses: number;
  /** Line 8 column A below zero: income on Form 1040 line 1a. */
  excessReimbursement: number;
  /** A performing artist passes every test but the AGI one, so the return is figured again with that AGI. */
  needsAgiBeforePerformingArtistExpenses: boolean;
  notes: string[];
}

export interface Form2106ForPerson {
  id: number;
  owner: PersonRole;
  category: NonNullable<EmployeeBusinessExpenseForm['category']>;
  /** Lines with a column A and a column B end in A or B. */
  lines: Record<string, number>;
  vehicles: Form2106VehicleResult[];
  /** The part of line 10 that is deducted. */
  deduction: number;
}

export function enteredEmployeeBusinessExpenses(forms?: EmployeeBusinessExpenseForm[]): EmployeeBusinessExpenseForm[] {
  return (forms || []).filter(form => !!form.category);
}

/** Part II for one vehicle. */
export function computeForm2106Vehicle(vehicle: EmployeeVehicle, year: TaxYear): Form2106VehicleResult {
  const L: Record<string, number> = {};
  const notes: string[] = [];
  const rate = MILEAGE_RATE[year];
  const firstMiles = positive(vehicle.businessMiles);
  const laterMiles = year === 2026 ? positive(vehicle.businessMilesJulyToDecember) : 0;
  L['13'] = firstMiles + laterMiles;
  L['12'] = positive(vehicle.totalMiles);
  L['16'] = positive(vehicle.commutingMiles);
  L['17'] = Math.max(0, L['12'] - L['13'] - L['16']);
  const monthsShare = positive(vehicle.monthsAfterChangeToBusinessUse) > 0 ? Math.min(12, positive(vehicle.monthsAfterChangeToBusinessUse)) / 12 : 1;
  const businessShare = L['12'] > 0 ? Math.min(1, L['13'] / L['12']) * monthsShare : 0;
  L['14'] = Math.round(businessShare * 1000000) / 10000; // percent
  const standardMileageAmount = r2(firstMiles * rate.first + laterMiles * rate.second);
  const result = (expense: number): Form2106VehicleResult => ({ id: vehicle.id, formId: Number(vehicle.formId) || 0, lines: L, expense, standardMileageAmount, notes });
  if (vehicle.method !== 'actualExpenses') {
    L['22'] = standardMileageAmount;
    return result(L['22']);
  }

  if (L['12'] === 0 && L['13'] > 0) notes.push('Form 2106 line 12: enter the total miles of the vehicle; without them no part of the actual expenses is for business.');
  L['23'] = positive(vehicle.gasRepairsInsurance);
  L['24a'] = positive(vehicle.rentals);
  L['24b'] = Math.min(L['24a'], positive(vehicle.leaseInclusionAmount));
  L['24c'] = r2(L['24a'] - L['24b']);
  L['25'] = positive(vehicle.employerProvidedVehicleValue);
  L['26'] = r2(L['23'] + L['24c'] + L['25']);
  L['27'] = r2(L['26'] * businessShare);
  L['28'] = positive(vehicle.depreciationFiguredElsewhere) > 0 ? positive(vehicle.depreciationFiguredElsewhere) : depreciationOfVehicle(vehicle, year, businessShare, L, notes);
  L['29'] = r2(L['27'] + L['28']);
  return result(L['29']);
}

/** Section D, lines 30 to 38. */
function depreciationOfVehicle(vehicle: EmployeeVehicle, year: TaxYear, businessShare: number, L: Record<string, number>, notes: string[]): number {
  const cost = positive(vehicle.cost);
  if (cost === 0) return 0;
  if (!isDate(vehicle.datePlacedInService) || Number(vehicle.datePlacedInService.slice(0, 4)) > year) {
    notes.push('Form 2106 line 11: enter the date the vehicle was placed in service; no depreciation is figured without it.');
    return 0;
  }
  const yearPlaced = Number(vehicle.datePlacedInService.slice(0, 4));
  const yearOfUse = year - yearPlaced + 1;
  const isUnderLimits = !vehicle.isNotUnderPassengerAutomobileLimits;
  const limits = yearPlaced >= 2018 ? passengerAutomobileLimits(yearPlaced) : undefined;
  if (isUnderLimits && !limits) {
    notes.push('Form 2106 line 36: the limits for a car placed in service before 2018 are in Pub. 463; figure its depreciation there and enter it as line 28.');
    return 0;
  }
  const isMostlyBusiness = businessShare > 0.5;
  const isFirstYear = yearOfUse === 1;
  const isSoldInYear = isDate(vehicle.dateSold) && Number(vehicle.dateSold.slice(0, 4)) === year;
  if (isFirstYear && isSoldInYear) {
    notes.push('Form 2106 Section D: a vehicle placed in service and sold in the same year has no depreciation.');
    return 0;
  }
  const dateAcquired = isDate(vehicle.dateAcquired) ? vehicle.dateAcquired : vehicle.datePlacedInService;
  const allowanceRate = specialAllowanceRate(year, dateAcquired, false);
  // Without an allowance the lower first-year limit applies too: the higher one is for cars "acquired after September 27,
  // 2017 ... for which the section 168(k) additional first year depreciation deduction applies" (instructions, line 36).
  const takesSpecialAllowance = isFirstYear && isMostlyBusiness && !!vehicle.takesSpecialDepreciationAllowance && allowanceRate > 0;
  if (isFirstYear && isMostlyBusiness && vehicle.takesSpecialDepreciationAllowance && !takesSpecialAllowance) {
    notes.push('Form 2106 line 31: a vehicle acquired before September 28, 2017 gets no special depreciation allowance, so none is taken and the lower first-year limit applies on line 36.');
  }
  const yearLimit = !isUnderLimits || !limits ? undefined : automobileLimitForYearOfUse(limits, yearOfUse, takesSpecialAllowance);
  L['30'] = cost;
  if (yearLimit !== undefined) {
    L['36'] = yearLimit;
    L['37'] = r2(yearLimit * businessShare);
  }

  if (yearOfUse > 6) {
    // Pub. 463, Deductions in years after the recovery period: the unrecovered basis, up to the limit for later years.
    const unrecoveredBasis = positive(vehicle.unrecoveredBasis);
    if (unrecoveredBasis === 0) return 0;
    L['35'] = r2(unrecoveredBasis * businessShare);
    L['38'] = L['37'] === undefined ? L['35'] : Math.min(L['35'], L['37']);
    return L['38'];
  }

  let section179 = 0;
  let specialAllowance = 0;
  if (isFirstYear && isMostlyBusiness) {
    const most = yearLimit !== undefined ? yearLimit : vehicle.isSportUtilityVehicle ? SPORT_UTILITY_VEHICLE_SECTION_179_LIMIT[year] : Infinity;
    section179 = r2(Math.min(cost, positive(vehicle.section179CostChosen), most) * businessShare);
    if (takesSpecialAllowance) {
      specialAllowance = r2(Math.max(0, cost * businessShare - section179) * allowanceRate);
      if (L['37'] !== undefined) specialAllowance = Math.min(specialAllowance, r2(Math.max(0, L['37'] - section179)));
    }
  } else if (isFirstYear && (positive(vehicle.section179CostChosen) > 0 || vehicle.takesSpecialDepreciationAllowance)) {
    notes.push('Form 2106 line 31: with business use of 50% or less there is no section 179 deduction or special depreciation allowance.');
  }
  L['31'] = r2(section179 + specialAllowance);
  const claimedBefore = isFirstYear ? 0 : positive(vehicle.priorSection179AndSpecialAllowance);
  L['32'] = r2(Math.max(0, cost * businessShare - L['31'] - claimedBefore));

  const chosenMethod = vehicle.depreciationMethod || '200DB';
  const method = isMostlyBusiness ? chosenMethod : 'SL';
  if (!isMostlyBusiness && chosenMethod !== 'SL' && !isFirstYear) {
    notes.push('Form 2106 line 33: business use fell to 50% or less, so straight line is used. If it was more than 50% before, part of the depreciation and section 179 deduction of earlier years is income (Form 4797 Part IV), which is not figured here.');
  }
  const monthPlaced = Number(vehicle.datePlacedInService.slice(5, 7));
  const quarterColumn = monthPlaced >= 10 && !vehicle.usesJanuaryToSeptemberPercentage ? 'octoberToDecember' : 'januaryToSeptember';
  L['33'] = method === '150DB' ? DECLINING_BALANCE_150[quarterColumn][yearOfUse - 1]
    : method === 'SL' ? STRAIGHT_LINE[quarterColumn][yearOfUse - 1]
      : macrsTablePercent('5', yearOfUse, monthPlaced, quarterColumn === 'octoberToDecember' ? 'mid_quarter' : 'half_year');
  const saleShare = !isSoldInYear ? 1 : quarterColumn === 'januaryToSeptember' ? 0.5 : yearOfSaleShare(Number((vehicle.dateSold as string).slice(5, 7)));
  L['34'] = r2(L['32'] * L['33'] / 100 * saleShare);
  L['35'] = r2(L['31'] + L['34']);
  L['38'] = L['37'] === undefined ? L['35'] : Math.min(L['35'], L['37']);
  return L['38'];
}

/** Line 7, with the Reimbursement Allocation Worksheet for a payment that covers meals and other expenses together. */
export function allocateReimbursement(total: number, expensesCovered: number, mealsCovered: number): { otherThanMeals: number; meals: number } {
  if (total <= 0) return { otherThanMeals: 0, meals: 0 };
  const mealsShare = expensesCovered > 0 ? Math.min(1, Math.round(mealsCovered / expensesCovered * 1000) / 1000) : 0;
  const meals = r2(total * mealsShare);
  return { otherThanMeals: r2(total - meals), meals };
}

export function computeForm2106(input: {
  year: TaxYear;
  forms: EmployeeBusinessExpenseForm[];
  vehicles: EmployeeVehicle[];
  isJointReturn: boolean;
  /** Married, and not on a joint return. */
  isMarriedFilingSeparately: boolean;
  livedApartFromSpouseAllYear: boolean;
  /** AGI figured without the performing artist deduction; undefined in the first figuring, which leaves it out. */
  agiBeforePerformingArtistExpenses?: number;
  /** Form W-2 box 12 code L by person. */
  reimbursementsInBox12CodeL: Record<PersonRole, number>;
  /** Form 4562 depreciation of the assets used in the job, by Form 2106: part of line 4. */
  depreciationFromForm4562?: (idOfForm2106: number) => { ofVehicles: number; ofOtherAssets: number };
}): Form2106Result {
  const notes: string[] = [];
  let excessReimbursement = 0;
  const forms = input.forms.map((form): Form2106ForPerson => {
    const vehicles = input.vehicles.filter(v => (String(v.formId || '') || String(input.forms[0].id)) === String(form.id)).map(v => computeForm2106Vehicle(v, input.year));
    vehicles.forEach(v => notes.push(...v.notes));
    const split = allocateReimbursement(positive(form.reimbursementForMealsAndOthers), positive(form.expensesCoveredByThatReimbursement), positive(form.mealsCoveredByThatReimbursement));
    const mealsRate = form.isUnderHoursOfServiceLimits ? 0.8 : 0.5;
    // The cost of a vehicle is deducted in one place: here with the job's vehicles, or from Form 4562.
    const { ofVehicles = 0, ofOtherAssets = 0 } = input.depreciationFromForm4562?.(form.id) || {};
    const hasVehicleExpense = vehicles.some(v => v.expense > 0);
    if (ofVehicles > 0 && hasVehicleExpense) notes.push(`Form 2106: a vehicle is entered for this job here and also in the Depreciation and Amortization panel. Its ${dollarsAndCents(ofVehicles)} of depreciation from that panel is left out, so that one car isn't deducted twice. If it is a second car, enter it here as well.`);
    else if (ofVehicles > 0) notes.push(`Form 2106 line 4: ${dollarsAndCents(ofVehicles)} is the depreciation of a vehicle from the Depreciation and Amortization panel. The form has vehicles in Part II and on line 1: to have it there, with its gas, repairs and mileage, enter the vehicle with this job instead.`);
    const L: Record<string, number> = {};
    L['1'] = r2(vehicles.reduce((t, v) => t + v.expense, 0));
    L['2'] = positive(form.parkingTollsAndLocalTransportation);
    L['3'] = r2(positive(form.lodging) + positive(form.otherTravel));
    L['4'] = r2(positive(form.otherExpenses) + ofOtherAssets + (hasVehicleExpense ? 0 : ofVehicles));
    L['5'] = positive(form.meals);
    L['6A'] = r2(L['1'] + L['2'] + L['3'] + L['4']);
    L['6B'] = L['5'];
    L['7A'] = r2(positive(form.reimbursementOtherThanMeals) + split.otherThanMeals);
    L['7B'] = r2(positive(form.reimbursementForMeals) + split.meals);
    L['8A'] = r2(Math.max(0, L['6A'] - L['7A']));
    L['8B'] = r2(Math.max(0, L['6B'] - L['7B']));
    L['9A'] = L['8A'];
    L['9B'] = r2(L['8B'] * mealsRate);
    L['10'] = r2(L['9A'] + L['9B']);
    const excess = r2(Math.max(0, L['7A'] - L['6A']));
    if (excess > 0) {
      excessReimbursement = r2(excessReimbursement + excess);
      notes.push(`Form 2106 line 8: reimbursements are ${dollarsAndCents(excess)} more than the expenses other than meals; the excess is income on Form 1040 line 1a.`);
    }

    let deduction = L['10'];
    if (form.category === 'reservist') {
      // The expenses at the federal rates, less the same reimbursements; meals then by the 50% limit.
      const upToRate = (expense: number, rate: unknown) => (positive(rate) > 0 ? Math.min(expense, positive(rate)) : expense);
      const vehicleAtStandardRate = vehicles.reduce((t, v) => t + Math.min(v.expense, v.standardMileageAmount), 0);
      const otherThanMeals = vehicleAtStandardRate + L['2'] + upToRate(positive(form.lodging), form.federalLodgingRateForTheTravel) + positive(form.otherTravel);
      const meals = upToRate(L['5'], form.federalMealsRateForTheTravel);
      deduction = Math.min(L['10'], r2(Math.max(0, otherThanMeals - L['7A']) + r2(Math.max(0, meals - L['7B']) * mealsRate)));
      if (positive(form.lodging) + L['5'] > 0 && !(positive(form.federalLodgingRateForTheTravel) + positive(form.federalMealsRateForTheTravel) > 0)) {
        notes.push('Form 2106, reservist: enter the federal per diem (GSA.gov/perdiem) for the days away. Lodging and meals above it cannot be deducted.');
      }
      if (L['4'] > 0) notes.push('Form 2106 line 4: only travel more than 100 miles from home goes to Schedule 1 line 12 for a reservist; other expenses are not deducted.');
    }
    return { id: form.id, owner: input.isJointReturn && form.owner === 'spouse' ? 'spouse' : 'taxpayer', category: form.category as Form2106ForPerson['category'], lines: L, vehicles, deduction };
  });

  (['taxpayer', 'spouse'] as PersonRole[]).forEach(owner => {
    const ownForms = forms.filter(form => form.owner === owner);
    const reimbursements = r2(ownForms.reduce((t, form) => t + form.lines['7A'] + form.lines['7B'], 0));
    if (ownForms.length > 0 && input.reimbursementsInBox12CodeL[owner] > reimbursements) {
      notes.push(`Form 2106 line 7: Form W-2 box 12 code L shows ${dollarsAndCents(input.reimbursementsInBox12CodeL[owner])}, more than the reimbursements entered. Include it in line 7.`);
    }
  });

  // Performing artist: tests 1 to 3 for each spouse, test 4 on the return.
  let needsAgiBeforePerformingArtistExpenses = false;
  (['taxpayer', 'spouse'] as PersonRole[]).forEach(owner => {
    const artistForms = forms.filter(form => form.owner === owner && form.category === 'performingArtist');
    if (artistForms.length === 0) return;
    const facts = input.forms.filter(form => artistForms.some(f => f.id === form.id));
    const employers = facts.reduce((t, form) => t + positive(form.performingArtsEmployersPaying200OrMore), 0);
    const performingArtsIncome = facts.reduce((t, form) => t + positive(form.performingArtsIncome), 0);
    const expenses = r2(artistForms.reduce((t, form) => t + form.lines['10'], 0));
    const agi = input.agiBeforePerformingArtistExpenses;
    const failed = input.isMarriedFilingSeparately && !input.livedApartFromSpouseAllYear ? 'a married person must file a joint return unless the spouses lived apart all year'
      : employers < PERFORMING_ARTIST_MINIMUM_EMPLOYERS ? 'at least two employers must each have paid $200 or more for performing-arts work'
        : expenses <= performingArtsIncome * PERFORMING_ARTIST_EXPENSE_SHARE_OF_INCOME ? 'the expenses must be more than 10% of the performing-arts income'
          : agi !== undefined && agi > PERFORMING_ARTIST_AGI_LIMIT ? `adjusted gross income before the deduction (${dollarsAndCents(agi)}) must be $16,000 or less`
            : undefined;
    if (failed === undefined && agi === undefined) needsAgiBeforePerformingArtistExpenses = true;
    if (failed !== undefined || agi === undefined) artistForms.forEach(form => { form.deduction = 0; });
    if (failed !== undefined) notes.push(`Form 2106: not a qualified performing artist, because ${failed}. The expenses are not deducted.`);
  });

  const total = (isImpairment: boolean) => r2(forms.filter(form => (form.category === 'impairmentRelated') === isImpairment).reduce((t, form) => t + form.deduction, 0));
  const scheduleOneLine12 = total(false);
  const impairmentRelatedWorkExpenses = total(true);
  if (scheduleOneLine12 > 0) notes.push('Schedule 1 line 12: Mississippi and New Jersey do not allow this deduction; Alabama and Arkansas take the expenses from Form 2106 by their own rules; for Massachusetts and Pennsylvania (Schedule UE) enter them on the panel of that state.');
  if (impairmentRelatedWorkExpenses > 0) notes.push(`Schedule A line ${input.year >= 2026 ? '17j' : '16'}: impairment-related work expenses are in the federal itemized deductions. The states that allow them on their own itemized deduction schedule read them from here; for New York, include them on Form IT-196.`);
  return { forms, scheduleOneLine12, impairmentRelatedWorkExpenses, excessReimbursement, needsAgiBeforePerformingArtistExpenses, notes };
}
