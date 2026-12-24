/**
 * Form 8936, Clean Vehicle Credits, and Schedule A (Form 8936), one for each vehicle (WP-F8).
 *
 * Sources, read 2026-12-24: Form 8936 and Schedule A (2024, 2025) and the Instructions for Form 8936 (2024, 2025);
 * the 2026 Form 8936 and its instructions are drafts (form created 4/30/26), with the same lines as 2025. P.L. 119-21
 * (2025): no credit for a new, previously owned or commercial clean vehicle acquired after September 30, 2025; a
 * vehicle is "acquired" when a written binding contract is entered into and a payment has been made (2025
 * instructions, What's New). A vehicle acquired by then and placed in service later still qualifies (2026 draft
 * instructions, What's New).
 *
 * Part I: modified AGI of this year (line 2) and last year (line 4). The credit is lost only when both are over the
 * limit for that year's filing status (new: $150,000 single or separate, $225,000 head of household, $300,000 joint or
 * surviving spouse; previously owned: half of those). A credit transferred to the dealer at the time of sale is not
 * claimed again: when the vehicle qualifies the schedule stops; when the income limit is exceeded in both years, or the
 * vehicle was resold within 30 days, the amount transferred is repaid on Schedule 2 line 1b (new) or 1c (previously
 * owned) (Schedule A lines 4a, 8a, 8d, 13a, 13c).
 *
 * Parts III and IV are limited by the tax on Form 1040 line 18 less the personal credits (line 11: Schedule 3 lines
 * 1-4, 5b, 6d, 6l and 6m; line 16: the same without 6m). The engine applies those limits with `finishForm8936PartIV` and `finishForm8936PartIII`.
 * Parts II (business use of a new vehicle) and V (commercial vehicles) go to Form 3800, which is not built.
 */
import { TaxYear, FilingStatus, CleanVehicle, PriorYearReturnFacts } from './types.js';

const r2 = (n: number) => Math.round(n * 100) / 100;
const amount = (v: unknown) => Math.max(0, Number(v) || 0);

/** Last day a vehicle can be acquired for any of the three credits (P.L. 119-21). */
export const CLEAN_VEHICLE_LAST_ACQUISITION_DATE = '2025-09-30';
/** Part I chart: the modified AGI limits for Parts II/III (new vehicles) and Part IV (previously owned). */
export const CLEAN_VEHICLE_MAGI_LIMITS: Record<'new' | 'previously_owned', Record<FilingStatus, number>> = {
  new: { single: 150000, married_separate: 150000, head_of_household: 225000, married_joint: 300000, qualifying_surviving_spouse: 300000 },
  previously_owned: { single: 75000, married_separate: 75000, head_of_household: 112500, married_joint: 150000, qualifying_surviving_spouse: 150000 },
};
/** New clean vehicles: the manufacturer's suggested retail price may not be over $80,000 (vans, SUVs, pickups) or $55,000. */
export const NEW_CLEAN_VEHICLE_PRICE_LIMITS = { vanSportUtilityOrPickup: 80000, otherVehicle: 55000 };
/** Previously owned: the credit is 30% of the sales price up to $4,000, for a sales price of $25,000 or less. */
export const PREVIOUSLY_OWNED_CLEAN_VEHICLE = { rate: 0.3, maxCredit: 4000, maxSalesPrice: 25000 };

export interface CleanVehicleResult {
  id: number;
  kind: CleanVehicle['kind'];
  /** Schedule A lines by number (4a, 9-12, 14-17, 19-26). */
  lines: Record<string, number>;
  /** The amount transferred to the dealer that must be repaid (Schedule 2 line 1b or 1c). */
  repayment: number;
  notes: string[];
}

export interface Form8936Result {
  year: TaxYear;
  /** Form 8936 lines by number. Lines 10-13 and 15-18 are filled by `finishForm8936PartIII` and `finishForm8936PartIV`. */
  lines: Record<string, number>;
  vehicles: CleanVehicleResult[];
  /** Schedule 2 line 1b: transferred new vehicle credits to repay. */
  newVehicleRepayment: number;
  /** Schedule 2 line 1c: transferred previously owned vehicle credits to repay. */
  previouslyOwnedVehicleRepayment: number;
  /** Line 13, to Schedule 3 line 6f (after the finish functions). */
  newVehiclePersonalCredit: number;
  /** Line 18, to Schedule 3 line 6m (after the finish functions). */
  previouslyOwnedVehicleCredit: number;
  notes: string[];
}

/** True when any vehicle is entered. */
export function hasForm8936Facts(vehicles: CleanVehicle[] | undefined): boolean {
  return !!vehicles && vehicles.length > 0;
}

/**
 * Figures Schedule A for each vehicle and Form 8936 Part I and the lines before the tax limits. `currentModifiedAgi` is
 * line 2 (AGI plus excluded Puerto Rico income and the Form 2555 and 4563 exclusions); `filerCanBeClaimedAsDependent`
 * answers Schedule A line 13g.
 */
export function computeForm8936(input: {
  year: TaxYear;
  filingStatus: FilingStatus;
  vehicles: CleanVehicle[];
  currentModifiedAgi: number;
  priorYear: PriorYearReturnFacts | undefined;
  filerCanBeClaimedAsDependent: boolean;
}): Form8936Result {
  const { year, filingStatus } = input;
  const notes: string[] = [];
  const L: Record<string, number> = {};
  L['2'] = r2(Math.max(0, input.currentModifiedAgi));
  const priorAgiEntered = input.priorYear?.adjustedGrossIncome !== undefined && input.priorYear?.adjustedGrossIncome !== null && String(input.priorYear.adjustedGrossIncome) !== '';
  L['4'] = priorAgiEntered ? r2(amount(input.priorYear?.adjustedGrossIncome) + amount(input.priorYear?.excludedIncomeAddedBackForModifiedAgi)) : 0;
  const priorStatus: FilingStatus = input.priorYear?.filingStatus || filingStatus;
  /** Lines 8c-8d and 13b-13c: true when both years are over the limit (an unknown last year counts as over). */
  const overIncomeLimit = (kind: 'new' | 'previously_owned') => {
    const limits = CLEAN_VEHICLE_MAGI_LIMITS[kind];
    if (L['2'] <= limits[filingStatus]) return false;
    return !priorAgiEntered || L['4'] > limits[priorStatus];
  };

  const vehicles = input.vehicles.map((v): CleanVehicleResult => {
    const vn: string[] = [];
    const V: Record<string, number> = {};
    const label = (v.description || '').trim() || (v.kind === 'previously_owned' ? 'Previously owned clean vehicle' : v.kind === 'commercial' ? 'Commercial clean vehicle' : 'New clean vehicle');
    const transferred = r2(amount(v.creditTransferredToDealer));
    V['4a'] = transferred;
    const result: CleanVehicleResult = { id: v.id, kind: v.kind, lines: V, repayment: 0, notes: vn };
    const done = (message?: string) => { if (message) vn.push(`${label}: ${message}`); return result; };
    // Line 3: placed in service (possession taken) in the tax year.
    const placed = (v.placedInServiceDate || '').trim();
    if (placed && Number(placed.slice(0, 4)) !== year) return done(`placed in service in ${placed.slice(0, 4)}, not ${year}; Schedule A is filed for the year the vehicle is placed in service.`);
    // Lines 5-7: acquired (written binding contract and a payment) after 2022 and before October 1, 2025.
    const acquired = (v.acquisitionDate || '').trim() || placed || (year <= 2024 ? `${year}-01-01` : '');
    if (!acquired) return done('enter the date of the written binding contract and payment (or the date placed in service); no credit for a vehicle acquired after September 30, 2025.');
    if (acquired > CLEAN_VEHICLE_LAST_ACQUISITION_DATE) {
      return done(`acquired after September 30, 2025, so no credit (P.L. 119-21).${transferred > 0 ? ' The amount transferred to the dealer is not repaid here; ask the dealer, as the vehicle could not qualify.' : ''}`);
    }
    if (v.kind !== 'new' && acquired < '2023-01-01') return done('acquired before 2023, so no credit.');
    const notForOwnUse = !!v.isNotAcquiredForOwnUse;

    if (v.kind === 'new' || v.kind === 'previously_owned') {
      const repayIfTransferred = (why: string) => {
        result.repayment = transferred;
        return done(`${why}${transferred > 0 ? ` The ${formatDollars(transferred)} transferred to the dealer is repaid on Schedule 2 line ${v.kind === 'new' ? '1b' : '1c'}.` : ''}`);
      };
      // Lines 8a / 13a.
      if (v.wasResoldWithinThirtyDays) return repayIfTransferred('resold within 30 days of being placed in service, so no credit.');
      // Lines 8c-8d / 13b-13c.
      if (overIncomeLimit(v.kind)) {
        return repayIfTransferred(`modified AGI is over the limit for ${priorAgiEntered ? 'both this year and last year' : 'this year (last year\'s modified AGI is not entered)'}, so no credit.`);
      }
      if (transferred > 0) return done('the credit was transferred to the dealer at the time of sale and the vehicle qualifies, so nothing more is claimed or repaid.');
    }

    if (v.kind === 'new') {
      if (notForOwnUse) return done('not acquired for use or to lease to others (line 8e), so no credit.');
      // Line 9: the tentative credit on the seller's report; the price limit is checked when the MSRP is entered.
      const priceLimit = v.isVanSportUtilityOrPickup ? NEW_CLEAN_VEHICLE_PRICE_LIMITS.vanSportUtilityOrPickup : NEW_CLEAN_VEHICLE_PRICE_LIMITS.otherVehicle;
      const msrp = amount(v.manufacturerSuggestedRetailPrice);
      if (msrp > priceLimit) return done(`the manufacturer's suggested retail price (${formatDollars(msrp)}) is over ${formatDollars(priceLimit)}, so no credit.`);
      V['9'] = r2(amount(v.tentativeCreditFromSellerReport));
      const businessPercent = Math.min(100, amount(v.businessUsePercent));
      V['10'] = businessPercent;
      V['11'] = r2(V['9'] * businessPercent / 100);
      V['12'] = r2(V['9'] - V['11']);
      if (V['11'] > 0) vn.push(`${label}: the business/investment use part (${formatDollars(V['11'])}) goes on Form 3800 Part III line 1y, which is not built; enter it with the Form 3800 credit.`);
      return result;
    }

    if (v.kind === 'previously_owned') {
      if (v.claimedPreviouslyOwnedCreditInLastThreeYears) return done('a previously owned clean vehicle credit was claimed for another vehicle bought in the 3 years before (line 13d), so no credit.');
      const price = r2(amount(v.salesPrice));
      if (price > PREVIOUSLY_OWNED_CLEAN_VEHICLE.maxSalesPrice) return done(`the sales price (${formatDollars(price)}) is over $25,000 (line 13e), so no credit.`);
      if (notForOwnUse) return done('not acquired for use (line 13f), so no credit.');
      if (input.filerCanBeClaimedAsDependent) return done('you can be claimed as a dependent on another return (line 13g), so no credit.');
      V['14'] = price;
      V['15'] = r2(price * PREVIOUSLY_OWNED_CLEAN_VEHICLE.rate);
      V['16'] = PREVIOUSLY_OWNED_CLEAN_VEHICLE.maxCredit;
      V['17'] = Math.min(V['15'], V['16']);
      return result;
    }

    // Part V: qualified commercial clean vehicle (to Form 3800 line 1aa, not built).
    if (notForOwnUse) return done('not acquired for use or to lease to others (line 18c), so no credit.');
    V['19'] = r2(amount(v.costOrBasis));
    V['20'] = Math.min(V['19'], r2(amount(v.section179Deduction)));
    V['21'] = r2(V['19'] - V['20']);
    V['22'] = r2(V['21'] * (v.isAlsoPoweredByGasOrDiesel ? 0.15 : 0.3));
    V['23'] = r2(amount(v.incrementalCost));
    V['24'] = Math.min(V['22'], V['23']);
    V['25'] = amount(v.grossVehicleWeightRatingPounds) >= 14000 ? 40000 : 7500;
    V['26'] = Math.min(V['24'], V['25']);
    if (V['26'] > 0) vn.push(`${label}: the commercial clean vehicle credit (${formatDollars(V['26'])}) goes on Form 3800 Part III line 1aa, which is not built; enter it with the Form 3800 credit.`);
    return result;
  });

  const sum = (kind: CleanVehicle['kind'], line: string) => r2(vehicles.filter(v => v.kind === kind).reduce((t, v) => t + (v.lines[line] || 0), 0));
  L['6'] = sum('new', '11');
  L['8'] = L['6'];
  L['9'] = sum('new', '12');
  L['14'] = sum('previously_owned', '17');
  L['19'] = sum('commercial', '26');
  L['21'] = L['19'];
  vehicles.forEach(v => notes.push(...v.notes));
  return {
    year, lines: L, vehicles,
    newVehicleRepayment: r2(vehicles.filter(v => v.kind === 'new').reduce((t, v) => t + v.repayment, 0)),
    previouslyOwnedVehicleRepayment: r2(vehicles.filter(v => v.kind === 'previously_owned').reduce((t, v) => t + v.repayment, 0)),
    newVehiclePersonalCredit: 0, previouslyOwnedVehicleCredit: 0, notes,
  };
}

/** Part IV lines 15-18: `taxLeft` is Form 1040 line 18 less Schedule 3 lines 1-4, 5b, 6d and 6l. */
export function finishForm8936PartIV(r: Form8936Result, line18: number, taxLeft: number): void {
  r.lines['15'] = r2(line18);
  r.lines['16'] = r2(Math.max(0, line18 - taxLeft));
  r.lines['17'] = r2(Math.max(0, taxLeft));
  r.lines['18'] = Math.min(r.lines['14'], r.lines['17']);
  r.previouslyOwnedVehicleCredit = r.lines['18'];
}

/** Part III lines 10-13: `taxLeft` is Form 1040 line 18 less Schedule 3 lines 1-4, 5b, 6d, 6l and 6m. */
export function finishForm8936PartIII(r: Form8936Result, line18: number, taxLeft: number): void {
  r.lines['10'] = r2(line18);
  r.lines['11'] = r2(Math.max(0, line18 - taxLeft));
  r.lines['12'] = r2(Math.max(0, taxLeft));
  r.lines['13'] = Math.min(r.lines['9'], r.lines['12']);
  r.newVehiclePersonalCredit = r.lines['13'];
}

function formatDollars(n: number): string {
  return '$' + n.toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
}
