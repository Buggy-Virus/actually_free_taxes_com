/**
 * Form IT-230, Separate Tax on Lump-Sum Distributions (WP-F8 part 15): the New York State and New York City columns.
 * Sources, read 2026-12-28: Form IT-230-I for 2024 and 2025 (www.tax.ny.gov/pdf/2025/inc/it230i_2025.pdf), with the same
 * rates and schedules in both years; Form IT-230 for 2026 (its instructions are not out).
 */
import { Form4972ForParticipant } from '../form4972.js';
import { num, panelRows } from './common.js';
import { lumpSumAveragingTax, lumpSumForms, taxByRateSchedule } from './lump-sum-distribution.js';
import { StateContext } from './types.js';

const RATES: Record<'state' | 'city', { onCapitalGain: number; schedule: [number, number, number][] }> = {
  state: {
    onCapitalGain: 0.054,
    schedule: [[0, 0, 0.02], [1000, 20, 0.03], [3000, 80, 0.04], [5000, 160, 0.05], [7000, 260, 0.06], [9000, 380, 0.07], [11000, 520, 0.08],
      [13500, 720, 0.09], [16000, 945, 0.10], [18500, 1195, 0.11], [21000, 1470, 0.12], [23500, 1770, 0.13], [26000, 2095, 0.135]],
  },
  city: {
    onCapitalGain: 0.0172,
    schedule: [[0, 0, 0.009], [1000, 9, 0.014], [3000, 37, 0.018], [5000, 73, 0.02], [7000, 113, 0.023], [9000, 159, 0.025], [11000, 209, 0.027],
      [13000, 263, 0.029], [15000, 321, 0.031], [17000, 383, 0.033], [19000, 449, 0.035], [21000, 519, 0.038], [23000, 595, 0.04], [25000, 675, 0.043]],
  },
};

/**
 * Line 2 (the 20% election: a rate on Form 4972 line 6) and line 24 (the 10-year option) of all forms, each times the
 * part received while living in the state or the city. A pension of New York State, its localities or the United States
 * is reported without tax.
 */
export function nyLumpSumTaxes(ctx: Pick<StateContext, 'federal' | 'panels'>, column: 'state' | 'city', shareReceivedThere: (form: Form4972ForParticipant) => number): { onCapitalGain: number; averaged: number } {
  const facts = panelRows(ctx as StateContext, 'ny-retirement-facts');
  const isGovernmentPension = (form: Form4972ForParticipant) => facts.some(row => !!row.governmentPension && form.sourceIds.some(id => String(id) === String(row.sourceId)));
  const rates = RATES[column];
  return lumpSumForms(ctx as StateContext).filter(form => !isGovernmentPension(form)).reduce((total, form) => {
    const share = shareReceivedThere(form);
    const averaged = form.usesTenYearOption ? lumpSumAveragingTax({
      taxableAmount: num(form.lines['10']), annuityValue: num(form.lines['11']), hasMinimumDistributionAllowance: true,
      federalEstateTax: num(form.lines['18']), taxOnEqualPart: taxByRateSchedule(rates.schedule),
    }) * form.shareOfDistribution : 0;
    return { onCapitalGain: total.onCapitalGain + num(form.lines['6']) * rates.onCapitalGain * share, averaged: total.averaged + averaged * share };
  }, { onCapitalGain: 0, averaged: 0 });
}
