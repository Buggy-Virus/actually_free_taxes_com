/**
 * Form 6251 lines 4 to 7 with Part III (Tax Computation Using Maximum Capital Gains Rates): the exemption, and the
 * tentative minimum tax before the foreign tax credit. Used for this year's return, and to refigure an earlier year's
 * AMT when an itemized deduction of that year is refunded (src/itemized-deduction-recoveries.ts).
 *
 * Sources: Form 6251 and its instructions for 2024, 2025 and 2026, and for 2021, 2022 and 2023 (irs-prior, read
 * 2026-12-29): the same lines in every year, with that year's amounts.
 */
import type { Line16Result } from './tax-engine.js';

export interface MinimumTaxRules {
  exemption: Record<MinimumTaxStatus, number>;
  phaseoutStart: Record<MinimumTaxStatus, number>;
  phaseoutRate: number;
  rate28Breakpoint: number;
  rate28BreakpointMfs: number;
}
export type MinimumTaxStatus = 'single' | 'married_joint' | 'married_separate' | 'head_of_household';

export interface Form6251Input {
  /** Lines 1 through 3 combined, before the amount added on line 4 for married filing separately. */
  combinedLines1To3: number;
  filingStatus: MinimumTaxStatus;
  minimumTaxRules: MinimumTaxRules;
  /** The regular tax worksheet (Form 1040 line 16), for Part III lines 13-15, 20 and 27. */
  regularTax: Line16Result;
  unrecaptured1250Gain: number;
  /** Where the 0% and the 15% capital gain rates end (lines 19 and 25). */
  zeroRateTop: number;
  fifteenRateTop: number;
}

export interface Form6251Lines4To7 {
  lines: Record<string, number>;
  partIII?: Record<string, number>;
  /** Line 6 above which the rate is 28%. */
  rate28Breakpoint: number;
}

const roundToWholeCents = (unroundedDollarAmount: number) => Math.round(unroundedDollarAmount * 100) / 100;

export function figureForm6251Lines4To7(factsForMinimumTax: Form6251Input): Form6251Lines4To7 {
  const { filingStatus, minimumTaxRules, regularTax } = factsForMinimumTax;
  const fullExemptionAmount = minimumTaxRules.exemption[filingStatus];
  const phaseoutStartAmount = minimumTaxRules.phaseoutStart[filingStatus];
  let taxableMinimumIncome = factsForMinimumTax.combinedLines1To3;
  // Line 4, married filing separately: above the point where the exemption is gone, add 25% (50% from 2026) of the
  // excess, up to the exemption ($900,350 and $68,500 for 2025; $875,950 and $66,650 for 2024; $640,200 and $70,100 for
  // 2026; $831,150 and $63,250 for 2023).
  if (filingStatus === 'married_separate') {
    const exemptionGonePoint = phaseoutStartAmount + fullExemptionAmount / minimumTaxRules.phaseoutRate;
    if (taxableMinimumIncome > exemptionGonePoint) taxableMinimumIncome = roundToWholeCents(taxableMinimumIncome + Math.min(fullExemptionAmount, (taxableMinimumIncome - exemptionGonePoint) * minimumTaxRules.phaseoutRate));
  }
  const form6251LineAmounts: Record<string, number> = { '4': taxableMinimumIncome };
  // Line 5, Exemption Worksheet: the exemption less 25% (50% from 2026) of line 4 over the phase-out start.
  form6251LineAmounts['5'] = roundToWholeCents(Math.max(0, fullExemptionAmount - Math.max(0, (taxableMinimumIncome - phaseoutStartAmount) * minimumTaxRules.phaseoutRate)));
  form6251LineAmounts['6'] = roundToWholeCents(Math.max(0, taxableMinimumIncome - form6251LineAmounts['5']));
  const incomeTaxedAt26Percent = filingStatus === 'married_separate' ? minimumTaxRules.rate28BreakpointMfs : minimumTaxRules.rate28Breakpoint;
  // Line 7: 26% up to the breakpoint, otherwise 28% less 2% of the breakpoint ($4,782 / $2,391 for 2025; $4,652 for
  // 2024; $4,890 for 2026, as printed).
  const taxAtMinimumRates = (x: number) => roundToWholeCents(x <= incomeTaxedAt26Percent ? x * 0.26 : x * 0.28 - incomeTaxedAt26Percent * 0.02);
  // Part III when the regular tax used the Qualified Dividends and Capital Gain Tax Worksheet or the Schedule D Tax
  // Worksheet (qualified dividends, capital gain distributions, or a gain on Schedule D lines 15 and 16). Lines 13-15,
  // 20 and 27 are those worksheets' lines as figured for the regular tax (no AMT basis differences are entered).
  let partThreeLinesFigured: Record<string, number> | undefined;
  if (form6251LineAmounts['6'] > 0 && (regularTax.method === 'qdcg_worksheet' || regularTax.method === 'schedule_d_worksheet')) {
    const regularTaxWorksheetLines = regularTax.lines;
    const usedScheduleDWorksheet = regularTax.method === 'schedule_d_worksheet';
    const partThreeLines: Record<string, number> = {};
    partThreeLines['12'] = form6251LineAmounts['6'];
    partThreeLines['13'] = usedScheduleDWorksheet ? regularTaxWorksheetLines[13] : regularTaxWorksheetLines[4];
    partThreeLines['14'] = usedScheduleDWorksheet ? factsForMinimumTax.unrecaptured1250Gain : 0;
    partThreeLines['15'] = usedScheduleDWorksheet ? Math.min(roundToWholeCents(partThreeLines['13'] + partThreeLines['14']), regularTaxWorksheetLines[10]) : partThreeLines['13'];
    partThreeLines['16'] = Math.min(partThreeLines['12'], partThreeLines['15']);
    partThreeLines['17'] = roundToWholeCents(partThreeLines['12'] - partThreeLines['16']);
    partThreeLines['18'] = taxAtMinimumRates(partThreeLines['17']);
    partThreeLines['19'] = factsForMinimumTax.zeroRateTop;
    partThreeLines['20'] = usedScheduleDWorksheet ? regularTaxWorksheetLines[14] : regularTaxWorksheetLines[5];
    partThreeLines['21'] = roundToWholeCents(Math.max(0, partThreeLines['19'] - partThreeLines['20']));
    partThreeLines['22'] = Math.min(partThreeLines['12'], partThreeLines['13']);
    partThreeLines['23'] = Math.min(partThreeLines['21'], partThreeLines['22']);
    partThreeLines['24'] = roundToWholeCents(partThreeLines['22'] - partThreeLines['23']);
    partThreeLines['25'] = factsForMinimumTax.fifteenRateTop;
    partThreeLines['26'] = partThreeLines['21'];
    partThreeLines['27'] = usedScheduleDWorksheet ? regularTaxWorksheetLines[21] : regularTaxWorksheetLines[5];
    partThreeLines['28'] = roundToWholeCents(partThreeLines['26'] + partThreeLines['27']);
    partThreeLines['29'] = roundToWholeCents(Math.max(0, partThreeLines['25'] - partThreeLines['28']));
    partThreeLines['30'] = Math.min(partThreeLines['24'], partThreeLines['29']);
    partThreeLines['31'] = roundToWholeCents(partThreeLines['30'] * 0.15);
    partThreeLines['32'] = roundToWholeCents(partThreeLines['23'] + partThreeLines['30']);
    partThreeLines['34'] = 0;
    partThreeLines['37'] = 0;
    if (partThreeLines['32'] !== partThreeLines['12']) {
      partThreeLines['33'] = roundToWholeCents(partThreeLines['22'] - partThreeLines['32']);
      partThreeLines['34'] = roundToWholeCents(partThreeLines['33'] * 0.20);
      if (partThreeLines['14'] > 0) {
        partThreeLines['35'] = roundToWholeCents(partThreeLines['17'] + partThreeLines['32'] + partThreeLines['33']);
        partThreeLines['36'] = roundToWholeCents(partThreeLines['12'] - partThreeLines['35']);
        partThreeLines['37'] = roundToWholeCents(partThreeLines['36'] * 0.25);
      }
    }
    partThreeLines['38'] = roundToWholeCents(partThreeLines['18'] + partThreeLines['31'] + partThreeLines['34'] + partThreeLines['37']);
    partThreeLines['39'] = taxAtMinimumRates(partThreeLines['12']);
    partThreeLines['40'] = Math.min(partThreeLines['38'], partThreeLines['39']);
    partThreeLinesFigured = partThreeLines;
  }
  form6251LineAmounts['7'] = form6251LineAmounts['6'] > 0 ? (partThreeLinesFigured ? partThreeLinesFigured['40'] : taxAtMinimumRates(form6251LineAmounts['6'])) : 0;
  return { lines: form6251LineAmounts, partIII: partThreeLinesFigured, rate28Breakpoint: incomeTaxedAt26Percent };
}
