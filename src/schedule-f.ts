/**
 * Schedule F (Form 1040), Profit or Loss From Farming (WP-F8), cash method: Part I (lines 1a-9), Part II (lines 10-33)
 * and lines 34 and 36.
 *
 * Sources, read 2026-12-25: Schedule F 2024 and 2025 (irs-prior/f1040sf--2024, --2025) and the final 2026 form (irs-pdf/
 * f1040sf, created 4/24/26); Instructions for Schedule F 2024, 2025 (irs-prior/i1040sf--2024, --2025) and the final 2026
 * instructions (irs-pdf/i1040sf); Pub. 225 for 2026 (irs-pdf/p225, November 27, 2026): chapter 3 (income), chapter 4
 * (prepaid farm supplies) and chapter 5 (conservation expenses), whose examples are cases.
 *
 * - Line 5c: "If you didn't elect to report the loan proceeds as income, also include the forfeited amount on line 5c."
 * - Lines 6a-6d: all proceeds received on line 6a, 6b without the part put off to next year, 6d the part put off last year.
 * - Line 10: 67 cents a mile (2024), 70 cents (2025), 72.5 cents to June 30 and 76 cents from July 1 (2026).
 * - Line 12: "Your deduction can't exceed 25% of your gross income from farming (excluding certain gains from selling assets
 *   such as farm machinery and land)"; gains on draft, breeding or dairy livestock count; the excess is carried forward.
 * - Prepaid farm supplies: deductible in the year paid up to 50% of the other deductible farm expenses ("all Schedule F
 *   deductions, including depreciation and amortization expenses, except prepaid farm supplies"), with two exceptions.
 * - Line 21b is vehicle loan interest from 2026 on, and other interest is line 21c; before that both are on line 21b.
 * - Line 34: a loss only after the at-risk rules (line 36b, Form 6198) and then the passive loss rules (line E "No", Form
 *   8582); with a profit, earlier years' unallowed passive losses may be used up to what Form 8582 allows.
 *
 * Not modeled: the accrual method (Part III), Form 4835 (a landowner who does not materially participate), Schedule J, Form
 * 6198 itself (its result is entered), business use of the home (enter the Pub. 587 result on line 32) and the
 * weather-related livestock deferral (leave the deferred sale out of line 1a or 2).
 */
import { dollarsAndCents } from './amount-text.js';
import { PersonRole, ScheduleFExpenseKey, ScheduleFFarm, TaxYear } from './types.js';
import { MILEAGE_RATE } from './income-docs.js';

const r2 = (n: number) => Math.round(n * 100) / 100;
const positive = (v: unknown) => Math.max(0, Number(v) || 0);

/** Part II line of each expense (line 10, the interest lines, 12, 14 and the prepaid limit are figured separately). */
const PLAIN_EXPENSE_LINES: [string, ScheduleFExpenseKey][] = [
  ['11', 'chemicals'], ['13', 'customHire'], ['15', 'employeeBenefits'], ['16', 'feed'], ['17', 'fertilizersLime'],
  ['18', 'freightTrucking'], ['19', 'fuel'], ['20', 'insurance'], ['21a', 'mortgageInterest'], ['22', 'laborHired'],
  ['23', 'pensionPlans'], ['24a', 'rentVehiclesMachinery'], ['24b', 'rentOther'], ['25', 'repairs'], ['26', 'seedsPlants'],
  ['27', 'storage'], ['28', 'supplies'], ['29', 'taxes'], ['30', 'utilities'], ['31', 'veterinary'], ['32a', 'otherExpenses'],
];
/** The lines prepaid farm supplies are on, in the order the part over the 50% limit is taken off them. */
const PREPAID_SUPPLY_LINES = ['16', '26', '17', '28', '32a'];

export interface ScheduleFResult {
  id: number;
  name: string;
  owner: PersonRole;
  /** Lines 1a to 34 as figured. */
  lines: Record<string, number>;
  /** Line 34: to Schedule 1 line 6 and Schedule SE line 1a. */
  netProfit: number;
  isPassive: boolean;
  /** For Form 8582 Part V: this year's income or loss after the at-risk limit, and earlier years' unallowed losses. */
  passiveNetIncome: number;
  passiveNetLoss: number;
  priorYearUnallowedPassiveLoss: number;
  /** Conservation expenses over the 25% limit, carried to next year. */
  conservationExpenseCarryoverToNextYear: number;
  notes: string[];
}

/** Whether a farm row holds any amount (a name, an owner or a checkbox alone does not count). */
export function hasScheduleFFacts(farm: ScheduleFFarm | undefined): boolean {
  if (!farm) return false;
  const { expenses, ...rest } = farm;
  return Object.values(expenses || {}).some(v => (Number(v) || 0) !== 0)
    || Object.entries(rest).some(([key, v]) => key !== 'id' && typeof v !== 'boolean' && (Number(v) || 0) !== 0);
}

/** Part I lines 1a-9 of one farm. */
function farmIncomeLines(farm: ScheduleFFarm, notes: string[]): Record<string, number> {
  const L: Record<string, number> = {};
  L['1a'] = r2(positive(farm.salesOfPurchasedItems));
  L['1b'] = r2(positive(farm.costOfPurchasedItemsSold));
  L['1c'] = r2(L['1a'] - L['1b']);
  L['2'] = r2(positive(farm.salesOfRaisedProducts));
  L['3a'] = r2(positive(farm.cooperativeDistributions));
  L['3b'] = r2(Math.max(0, L['3a'] - positive(farm.cooperativeDistributionsNotTaxable)));
  L['4a'] = r2(positive(farm.agriculturalProgramPayments));
  L['4b'] = r2(Math.max(0, L['4a'] - positive(farm.agriculturalProgramPaymentsNotTaxable)));
  L['5a'] = r2(positive(farm.cccLoansReportedAsIncome));
  L['5b'] = r2(positive(farm.cccLoansForfeited));
  const electionMade = !!farm.cccLoanElectionMade || L['5a'] > 0;
  L['5c'] = electionMade ? r2(positive(farm.cccForfeitedTaxableAmount)) : L['5b'];
  L['6a'] = r2(positive(farm.cropInsuranceReceived));
  const deferred = r2(Math.min(L['6a'], positive(farm.cropInsuranceDeferredToNextYear)));
  L['6b'] = r2(L['6a'] - deferred);
  L['6d'] = r2(positive(farm.cropInsuranceDeferredFromLastYear));
  if (deferred > 0) {
    L['6c'] = 1; // the election box
    notes.push(`line 6c: ${dollarsAndCents(deferred)} of crop insurance is put off to next year. Attach the statement Pub. 225 chapter 3 describes; every eligible payment of this farm must be put off, and it goes on line 6d of next year's return.`);
  }
  L['7'] = r2(positive(farm.customHireIncome));
  L['8'] = r2(Number(farm.otherFarmIncome) || 0);
  L['9'] = r2(L['1c'] + L['2'] + L['3b'] + L['4b'] + L['5a'] + L['5c'] + L['6b'] + L['6d'] + L['7'] + L['8']);
  return L;
}

export interface ScheduleFOptions {
  year: TaxYear;
  ownerOf: (farm: ScheduleFFarm) => PersonRole;
  /** Form 4562 line 22 for the farm's assets; undefined when it has none (the typed line 14 is then used). */
  depreciationFromForm4562: (farmId: number) => number | undefined;
  /** Amortization of the farm's costs, on line 32 with the other expenses. */
  amortizationOfFarm?: (idOfTheFarm: number) => number;
  /** Losses Form 8582 allows for each passive farm (this year's and earlier years'); undefined on the first figuring. */
  passiveLossAllowed?: Record<number, number>;
}

/** Figures Schedule F for every farm entered. The 25% conservation limit is applied to each owner's farms together. */
export function computeScheduleFs(farms: ScheduleFFarm[], options: ScheduleFOptions): ScheduleFResult[] {
  const { year } = options;
  const started = farms.map(farm => {
    const notes: string[] = [];
    return { farm, owner: options.ownerOf(farm), notes, L: farmIncomeLines(farm, notes) };
  });
  const conservationLimitLeft: Record<PersonRole, number> = { taxpayer: 0, spouse: 0 };
  started.forEach(s => { conservationLimitLeft[s.owner] += s.L['9'] + positive(s.farm.breedingLivestockGainsForConservationLimit); });
  (['taxpayer', 'spouse'] as PersonRole[]).forEach(who => { conservationLimitLeft[who] = r2(Math.max(0, conservationLimitLeft[who]) * 0.25); });

  return started.map(({ farm, owner, notes, L }) => {
    const e = farm.expenses || {};
    const name = (farm.principalCropOrActivity || '').trim() || `Farm ${farm.id}`;
    const rate = MILEAGE_RATE[year];
    const mileage = r2(positive(farm.farmMiles) * rate.first + (year === 2026 ? positive(farm.farmMilesJulyToDecember) * rate.second : 0));
    L['10'] = r2(mileage + positive(farm.parkingAndTolls) + positive(e.carTruckActual));
    if (mileage > 0 && positive(e.carTruckActual) > 0) notes.push('line 10 has both standard mileage and actual car expenses; use one method for each vehicle.');
    PLAIN_EXPENSE_LINES.forEach(([line, key]) => { L[line] = r2(positive(e[key])); });
    const amortizationThisYear = options.amortizationOfFarm?.(farm.id) || 0;
    if (amortizationThisYear > 0) {
      L['32a'] = r2(L['32a'] + amortizationThisYear);
      notes.push(`line 32: ${dollarsAndCents(amortizationThisYear)} of amortization is added to the other expenses.`);
    }
    if (year >= 2026) {
      L['21b'] = r2(positive(e.vehicleLoanInterest));
      L['21c'] = r2(positive(e.otherInterest));
    } else {
      L['21b'] = r2(positive(e.vehicleLoanInterest) + positive(e.otherInterest));
    }
    const conservation = r2(positive(e.conservation) + positive(farm.conservationExpenseCarryover));
    L['12'] = Math.min(conservation, conservationLimitLeft[owner]);
    conservationLimitLeft[owner] = r2(conservationLimitLeft[owner] - L['12']);
    const conservationCarryover = r2(conservation - L['12']);
    if (conservationCarryover > 0) notes.push(`line 12: conservation expenses are limited to 25% of gross income from farming; ${dollarsAndCents(conservationCarryover)} is carried to next year.`);
    const figuredDepreciation = options.depreciationFromForm4562(farm.id);
    const typedDepreciation = r2(positive(e.depreciation));
    if (figuredDepreciation !== undefined) {
      L['14'] = r2(figuredDepreciation);
      if (typedDepreciation > 0) notes.push(`line 14: the depreciation typed (${dollarsAndCents(typedDepreciation)}) is ignored; Form 4562 figures ${dollarsAndCents(L['14'])} from the assets entered.`);
    } else {
      L['14'] = typedDepreciation;
      if (typedDepreciation > 0) notes.push('line 14: depreciation is the amount typed; enter the assets on Form 4562 to have it figured.');
    }
    const expenseLines = ['10', '12', '14', '21b', ...(year >= 2026 ? ['21c'] : []), ...PLAIN_EXPENSE_LINES.map(([line]) => line)];
    const expenseTotal = () => r2(expenseLines.reduce((t, line) => t + L[line], 0));
    L['32f'] = -r2(positive(farm.capitalizedPreproductiveExpenses)) || 0;

    // Prepaid farm supplies over 50% of the other deductible farm expenses wait for the year they are used.
    const prepaidOnLines = PREPAID_SUPPLY_LINES.reduce((t, line) => t + L[line], 0);
    const prepaid = r2(Math.min(positive(farm.prepaidFarmSupplies), prepaidOnLines));
    if (prepaid > 0 && !farm.prepaidFarmSuppliesLimitExceptionApplies) {
      const limit = r2(Math.max(0, expenseTotal() + L['32f'] - prepaid) * 0.5);
      let excess = r2(Math.max(0, prepaid - limit));
      if (excess > 0) {
        notes.push(`prepaid farm supplies are limited to 50% of the other farm expenses; ${dollarsAndCents(excess)} is taken off lines 16, 26, 17, 28 and 32a (in that order) and is deductible in the year the supplies are used.`);
        L.prepaidFarmSuppliesNotDeducted = excess;
        PREPAID_SUPPLY_LINES.forEach(line => {
          const off = Math.min(excess, L[line]);
          L[line] = r2(L[line] - off);
          excess = r2(excess - off);
        });
      }
    }
    L['33'] = r2(expenseTotal() + L['32f']);

    // Line 34: the at-risk limit first, then Form 8582 for a farm without material participation.
    const beforeLimits = r2(L['9'] - L['33']);
    let afterAtRisk = beforeLimits;
    if (beforeLimits < 0) {
      if (farm.someInvestmentNotAtRisk) {
        L['36b'] = 1;
        afterAtRisk = -r2(Math.min(-beforeLimits, positive(farm.lossAllowedOnForm6198))) || 0;
        const notAllowed = r2(afterAtRisk - beforeLimits);
        if (notAllowed > 0) notes.push(`line 36b: some investment is not at risk, so the loss is limited to the amount Form 6198 allows (${dollarsAndCents(-afterAtRisk)} entered); ${dollarsAndCents(notAllowed)} is a deduction of this farm next year.`);
      } else {
        L['36a'] = 1;
      }
    }
    const isPassive = !!farm.didNotMateriallyParticipate;
    const priorUnallowed = isPassive ? r2(positive(farm.priorYearUnallowedPassiveLoss)) : 0;
    let netProfit = afterAtRisk;
    if (isPassive) {
      const allowed = options.passiveLossAllowed?.[farm.id] ?? 0;
      netProfit = r2(Math.max(0, afterAtRisk) - allowed);
      const unallowed = r2(Math.max(0, -afterAtRisk) + priorUnallowed - allowed);
      if (options.passiveLossAllowed && unallowed > 0) notes.push(`you did not materially participate: Form 8582 allows ${dollarsAndCents(allowed)} of the farm's losses this year; ${dollarsAndCents(unallowed)} is carried to next year.`);
    }
    L['34'] = netProfit;
    return {
      id: farm.id, name, owner, lines: L, netProfit, isPassive,
      passiveNetIncome: isPassive ? Math.max(0, afterAtRisk) : 0, passiveNetLoss: isPassive ? Math.max(0, -afterAtRisk) : 0,
      priorYearUnallowedPassiveLoss: priorUnallowed, conservationExpenseCarryoverToNextYear: conservationCarryover,
      notes: notes.map(n => `Schedule F, ${name}, ${n}`),
    };
  });
}
