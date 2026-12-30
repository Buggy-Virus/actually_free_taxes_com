/**
 * Form 172, Net Operating Losses (NOLs) (WP-F8), for an individual: the deduction for losses of earlier years (Schedule 1
 * line 8a), what is left of them to carry forward (Part II with the line 9 change for the 80% limit), and this year's own
 * net operating loss (Part I).
 *
 * Sources, read 2026-12-25: Form 172 and instructions (Rev. December 2024; irs-pdf/f172, irs-pdf/i172), the draft
 * instructions Rev. December 2026 (irs-dft/i172, September 29, 2026), Pub. 536 (2023, the last one), Form 6251 instructions
 * (lines 2e and 2f), Form 8960 instructions (section 1411 NOL), and 26 U.S.C. 151(d)(5)(C) and 172.
 *
 * - The deduction is "the NOLs carried to the year from tax years beginning before 2018; plus the lesser of" the later NOLs
 *   or "80% of the excess (if any) of taxable income computed without regard to deductions for NOLs, or QBI, or section 250
 *   deductions over the NOLs carried to the year from tax years beginning before 2018".
 * - The carryover is the NOL less modified taxable income: no deduction for this or a later NOL, for a net capital loss, for
 *   the section 1202 exclusion, for QBI or for exemptions, with the items that depend on AGI figured again. "First, deduct
 *   the NOL from the earliest year, then the NOL from the next earliest year". Line 9 is then lowered by 20% of the excess
 *   above, "so that NOLs unused due to the 80% limitation may be carried forward".
 * - The deduction for seniors is in section 151, so it is an exemption here, as it is on Form 6251 line 1a.
 */
import { dollarsAndCents } from './amount-text.js';
import { lossesWithinIncomeOfEachSpouse, sentencesOnDifferentIncomesOfOneSpouse, useLossesFromEarliestYear } from './losses-carried-forward.js';
import { Form172Facts, NetOperatingLossRow, PersonRole, TaxCalculationSummary, TaxYear } from './types.js';

const r2 = (n: number) => Math.round(n * 100) / 100;
const positive = (v: unknown) => Math.max(0, Number(v) || 0);

/** Losses of tax years beginning before this year are deducted in full and expire after 20 years. */
export const FIRST_YEAR_OF_80_PERCENT_LIMIT_LOSSES = 2018;
export const CARRYFORWARD_YEARS_OF_LOSSES_BEFORE_2018 = 20;
/** The losses of 2018 and later may take at most this part of the income left after the older ones. */
export const PART_OF_INCOME_DEDUCTIBLE_BY_LATER_LOSSES = 0.8;

/** One earlier year's loss on this year's return. */
export interface NetOperatingLossCarriedToYear {
  lossYear: number;
  /** The spouse whose loss it is, on a joint return where one was chosen. */
  owner?: PersonRole;
  /** What was left of the loss at the start of this year. */
  amount: number;
  /** Its part of Schedule 1 line 8a. */
  deducted: number;
  /** What this year uses up: Form 172 Part II line 1 less line 10. */
  absorbed: number;
  carriedForward: number;
  /** The loss for the alternative minimum tax. */
  alternativeTaxAmount: number;
  /** The part of `deducted` that also lowers net investment income (Form 8960 line 7). */
  netInvestmentIncomeDeduction: number;
  /** The part of `deducted` that is an excess business loss of an earlier year, which lowers qualified business income. */
  qualifiedBusinessLossDeducted: number;
}

export interface NetOperatingLossDeduction {
  losses: NetOperatingLossCarriedToYear[];
  /** Schedule 1 line 8a, as a positive number. */
  deduction: number;
  lossesBefore2018: number;
  lossesAfter2017: number;
  /** Taxable income without the NOL and QBI deductions. */
  taxableIncomeBeforeDeduction: number;
  /** 80% of taxable income over the losses from before 2018. */
  eightyPercentLimit: number;
  modifiedTaxableIncome: number;
  carriedForward: number;
  notes: string[];
}

/** Form 172 Part I and what this year's loss leaves to carry to next year. */
export interface NetOperatingLossOfYear {
  lines: Record<string, number>;
  /** Line 24 as a positive number. */
  netOperatingLoss: number;
  excessBusinessLoss: number;
  /** The part that may be carried back two years, unless waived. */
  farmingLoss: number;
  carriedForward: number;
  notes: string[];
}

export interface Form172Result {
  /** Undefined when no loss of an earlier year is entered. */
  carriedToYear?: NetOperatingLossDeduction;
  ofYear?: NetOperatingLossOfYear;
}

export function enteredNetOperatingLosses(rows?: NetOperatingLossRow[]): NetOperatingLossRow[] {
  return (rows || []).filter(row => positive(row.amount) > 0);
}

export function hasForm172Facts(facts?: Form172Facts): boolean {
  return !!facts && Object.values(facts).some(v => (typeof v === 'number' ? v !== 0 : !!v));
}

export function computeNetOperatingLossDeduction(input: {
  year: TaxYear;
  rows: NetOperatingLossRow[];
  /** Taxable income figured without the NOL and QBI deductions; can be negative. */
  taxableIncomeBeforeDeduction: number;
  /** The same with no net capital loss, section 1202 exclusion or exemption deducted; can be negative. */
  modifiedTaxableIncome: number;
}): NetOperatingLossDeduction {
  const notes: string[] = [];
  const usable = input.rows.filter(row => {
    const lossYear = Number(row.lossYear) || 0;
    if (lossYear < 1900 || lossYear >= input.year) {
      notes.push(`Net operating loss of ${dollarsAndCents(positive(row.amount))}: enter the earlier year it comes from; it is not deducted until then.`);
      return false;
    }
    if (lossYear < FIRST_YEAR_OF_80_PERCENT_LIMIT_LOSSES && lossYear + CARRYFORWARD_YEARS_OF_LOSSES_BEFORE_2018 < input.year) {
      notes.push(`The net operating loss from ${lossYear} is not deducted: losses from before 2018 can be carried forward only 20 years.`);
      return false;
    }
    return true;
  }).sort((a, b) => Number(a.lossYear) - Number(b.lossYear));
  // "The NOL deduction is limited to the income of that spouse" (Change in Marital Status): one income for all of that
  // spouse's losses. A loss with nobody chosen counts as the taxpayer's, as everywhere on the return.
  const isAmountGiven = (amountInRow?: number) => amountInRow !== undefined && amountInRow !== null && String(amountInRow) !== '';
  const spouseWithLossOfRow = (rowOfLoss: NetOperatingLossRow) => (!isAmountGiven(rowOfLoss.incomeOfSpouseWithLoss) ? {}
    : { spouseWithLoss: { personWithLoss: rowOfLoss.owner === 'spouse' ? 'spouse' as const : 'taxpayer' as const, incomeOfPerson: positive(rowOfLoss.incomeOfSpouseWithLoss) } });
  const isBefore2018 = (row: NetOperatingLossRow) => Number(row.lossYear) < FIRST_YEAR_OF_80_PERCENT_LIMIT_LOSSES;
  const { limitOnLosses: eightyPercentLimit, useOfEachLoss } = useLossesFromEarliestYear({
    lossesFromEarliestYear: usable.map(row => ({ amountOfLoss: r2(positive(row.amount)), isLimitedByIncome: !isBefore2018(row), ...spouseWithLossOfRow(row) })),
    incomeBeforeLosses: input.taxableIncomeBeforeDeduction, partOfIncomeDeductible: PART_OF_INCOME_DEDUCTIBLE_BY_LATER_LOSSES,
    incomeUsingUpLosses: input.modifiedTaxableIncome,
  });
  const sumOfLossesThatMayBeUsed = (isOfOlderYears: boolean) => r2(usable.reduce((sumSoFar, rowOfLoss, i) => sumSoFar + (isBefore2018(rowOfLoss) === isOfOlderYears ? useOfEachLoss[i].amountThatMayBeUsed : 0), 0));
  const lossesBefore2018 = sumOfLossesThatMayBeUsed(true);
  const lossesAfter2017 = sumOfLossesThatMayBeUsed(false);
  notes.push(...sentencesOnDifferentIncomesOfOneSpouse(usable.map(spouseWithLossOfRow)));
  const alternativeTaxLosses = lossesWithinIncomeOfEachSpouse(usable.map(rowOfLoss => ({
    amountOfLoss: isAmountGiven(rowOfLoss.alternativeTaxAmount) ? positive(rowOfLoss.alternativeTaxAmount) : r2(positive(rowOfLoss.amount)), ...spouseWithLossOfRow(rowOfLoss),
  })));
  const losses = usable.map((row, i): NetOperatingLossCarriedToYear => {
    const amount = r2(positive(row.amount));
    const { deductedAmountOfLoss: deducted, amountUsedUp: absorbed } = useOfEachLoss[i];
    const expires = isBefore2018(row) && Number(row.lossYear) + CARRYFORWARD_YEARS_OF_LOSSES_BEFORE_2018 <= input.year;
    const unused = r2(amount - absorbed);
    if (expires && unused > 0) notes.push(`${dollarsAndCents(unused)} of the net operating loss from ${row.lossYear} expires with this return: its 20 years are over.`);
    return {
      lossYear: Number(row.lossYear), ...(row.owner === 'taxpayer' || row.owner === 'spouse' ? { owner: row.owner } : {}), amount, deducted, absorbed, carriedForward: expires ? 0 : unused,
      alternativeTaxAmount: r2(alternativeTaxLosses[i].amountThatMayBeUsed),
      netInvestmentIncomeDeduction: r2(deducted * Math.min(100, positive(row.netInvestmentIncomePercent)) / 100),
      qualifiedBusinessLossDeducted: r2(deducted * Math.min(1, positive(row.excessBusinessLossPart) / amount)),
    };
  });
  const deduction = r2(losses.reduce((t, loss) => t + loss.deducted, 0));
  const carriedForward = r2(losses.reduce((t, loss) => t + loss.carriedForward, 0));
  if (lossesAfter2017 > eightyPercentLimit) {
    notes.push(`Losses from 2018 and later are limited to 80% of taxable income (${dollarsAndCents(eightyPercentLimit)}).`);
  }
  if (carriedForward > 0) {
    notes.push(`To carry to next year: ${losses.filter(loss => loss.carriedForward > 0).map(loss => `${dollarsAndCents(loss.carriedForward)} of the ${loss.lossYear} loss`).join(', ')}.`);
  }
  return {
    losses, deduction, lossesBefore2018, lossesAfter2017, taxableIncomeBeforeDeduction: r2(input.taxableIncomeBeforeDeduction),
    eightyPercentLimit, modifiedTaxableIncome: r2(Math.max(0, input.modifiedTaxableIncome)), carriedForward, notes,
  };
}

/** AGI as the forms add it, without the return's floor at zero. */
export function adjustedGrossIncomeWithoutFloor(result: Pick<TaxCalculationSummary, 'incomeLines' | 'schedule1AdjustmentLines'>): number {
  return r2((result.incomeLines?.['9'] || 0) - (result.schedule1AdjustmentLines?.['26'] || 0));
}

/** Schedule 1 line 24 adjustments that don't come from a trade, a business or a job. */
const NONBUSINESS_LINE_24_ADJUSTMENTS = ['24b', '24f', '24g', '24i', '24k'];

/**
 * Part I on a finished return. Wages, unemployment compensation, self-employment, rental and farm income and losses are
 * business items; interest, dividends, retirement income, social security, alimony and gambling winnings are not.
 */
export function computeNetOperatingLossOfYear(input: { result: TaxCalculationSummary; facts?: Form172Facts; nonbusinessK1Amounts: number[]; filesSeparately: boolean }): NetOperatingLossOfYear | undefined {
  const { result, facts } = input;
  const income = result.incomeLines || {};
  const scheduleOne = result.schedule1Lines || {};
  const adjustments = result.schedule1AdjustmentLines || {};
  const itemized = result.itemizedCalc.scheduleALines || {};
  const isItemizing = result.itemizedCalc.chosenMethod === 'itemized';
  const deduction = result.itemizedCalc.chosenDeduction;
  const L: Record<string, number> = {};
  L['1'] = r2(adjustedGrossIncomeWithoutFloor(result) - deduction);

  const section1202Exclusion = positive(facts?.section1202Exclusion);
  const scheduleDNet = result.scheduleD?.lines['16'] ?? income['7'] ?? 0;
  L['11'] = r2(positive(facts?.businessCapitalLosses));
  L['12'] = r2(Math.max(0, result.form4797?.longTermCapitalGain || 0) + positive(facts?.businessCapitalGainsNotOnForm4797));
  const nonbusinessCapitalNet = r2(scheduleDNet + section1202Exclusion - L['12'] + L['11']);
  L['2'] = Math.max(0, -nonbusinessCapitalNet);
  L['3'] = Math.max(0, nonbusinessCapitalNet);
  L['4'] = r2(Math.max(0, L['2'] - L['3']));
  L['5'] = r2(Math.max(0, L['3'] - L['2']));

  // Casualty losses, and the itemized deductions entered as business ones, are not on line 6.
  const disasterLoss = isItemizing ? 0 : positive(result.itemizedCalc.netQualifiedDisasterLossInStandardDeduction);
  const businessItemized = isItemizing
    ? positive(itemized['15']) + positive(itemized['line16_disaster']) + positive(itemized['line16_income_producing_casualty']) + positive(itemized['line16_impairment_related_work_expenses']) + positive(facts?.businessPartOfItemizedDeductions) : disasterLoss;
  const nonbusinessAdjustments = ['13', '16', '18', '19a', '20', '21', '23', ...NONBUSINESS_LINE_24_ADJUSTMENTS].reduce((t, line) => t + positive(adjustments[line]), 0);
  const nonbusinessK1 = (sign: 1 | -1) => input.nonbusinessK1Amounts.reduce((t, v) => t + Math.max(0, v * sign), 0);
  L['6'] = r2(nonbusinessAdjustments + Math.max(0, deduction - businessItemized) + nonbusinessK1(-1) + positive(facts?.otherNonbusinessDeductions));
  L['7'] = r2(['2b', '3b', '4b', '5b', '6b'].reduce((t, line) => t + positive(income[line]), 0) + positive(scheduleOne['2a']) + positive(scheduleOne['8b'])
    + nonbusinessK1(1) + positive(facts?.otherNonbusinessIncome));
  L['8'] = r2(L['5'] + L['7']);
  L['9'] = r2(Math.max(0, L['6'] - L['8']));
  L['10'] = r2(Math.min(L['5'], Math.max(0, L['8'] - L['6'])));
  L['13'] = r2(L['10'] + L['12']);
  L['14'] = r2(Math.max(0, L['11'] - L['13']));
  L['15'] = r2(L['4'] + L['14']);
  L['16'] = Math.max(0, r2(-scheduleDNet));
  L['17'] = section1202Exclusion;
  L['21'] = 0;
  if (L['16'] > 0 || L['17'] > 0) {
    L['18'] = r2(Math.max(0, L['16'] - L['17']));
    L['19'] = Math.min(L['16'], input.filesSeparately ? 1500 : 3000);
    L['20'] = r2(Math.max(0, L['18'] - L['19']));
    L['21'] = r2(Math.max(0, L['19'] - L['18']));
    L['22'] = r2(Math.max(0, L['15'] - L['20']));
  } else {
    L['22'] = L['15'];
  }
  L['23'] = positive(-(scheduleOne['8a'] || 0));
  const line24 = r2(L['1'] + L['9'] + L['17'] + L['21'] + L['22'] + L['23']);
  L['24'] = Math.min(0, line24);
  const netOperatingLoss = Math.max(0, -line24);
  const excessBusinessLoss = positive(scheduleOne['8p']);
  if (!(netOperatingLoss > 0) && !(excessBusinessLoss > 0)) return undefined;

  // Farming loss: the smaller of the loss from farming alone and the NOL. The Form 461 threshold goes first to farming.
  const farmNetLoss = positive(-(scheduleOne['6'] || 0));
  const farmLossWithinThreshold = excessBusinessLoss > 0 ? Math.min(farmNetLoss, result.form461?.threshold ?? farmNetLoss) : farmNetLoss;
  const farmingLoss = r2(Math.min(farmLossWithinThreshold, netOperatingLoss));
  const carriedBackAndUsed = facts?.waivesFarmingLossCarryback ? 0 : Math.min(farmingLoss, positive(facts?.farmingLossCarriedBackAndUsed));
  const carriedForward = r2(netOperatingLoss - carriedBackAndUsed + excessBusinessLoss);
  const notes: string[] = [`This year's net operating loss (Form 172) is ${dollarsAndCents(netOperatingLoss)}${excessBusinessLoss > 0 ? `, and the excess business loss of ${dollarsAndCents(excessBusinessLoss)} is added to it` : ''}. To carry to next year: ${dollarsAndCents(carriedForward)}.`];
  if (farmingLoss > 0 && facts?.waivesFarmingLossCarryback) {
    notes.push('To give up the 2-year carryback of the farming loss, attach a statement to a return filed on time (with extensions) that says you waive the carryback period under section 172(b).');
  } else if (farmingLoss > 0) {
    notes.push(`${dollarsAndCents(farmingLoss)} of it is a farming loss, which must first be carried back two years, unless you waive that. The app does not prepare Form 1045 or the amended return; enter the part used in those years.`);
  }
  return { lines: L, netOperatingLoss: r2(netOperatingLoss), excessBusinessLoss: r2(excessBusinessLoss), farmingLoss, carriedForward, notes };
}

/** Federal AGI as the form adds it: below zero when losses are larger than the income, where the engine's AGI is zero. */
export const federalAdjustedGrossIncomeOnForm = (federalReturnSummary: Pick<TaxCalculationSummary, 'agiCalc' | 'incomeLines' | 'schedule1AdjustmentLines'>): number =>
  (Number(federalReturnSummary.agiCalc?.result) || 0) || Math.min(0, adjustedGrossIncomeWithoutFloor(federalReturnSummary));
