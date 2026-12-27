/**
 * Form 8815, Exclusion of Interest From Series EE and I U.S. Savings Bonds Issued After 1989 (WP-F8).
 *
 * Sources, read 2026-12-25: Form 8815 with its instructions (2024, 2025 and the final 2026 form created 5/7/26, which has
 * the form pages only; the 2025 instructions are used for 2026), Pub. 970 (2024, 2025) "Education Savings Bond Program",
 * Pub. 550 (2025) chapter 1.
 *
 * Line 9, the modified AGI, is the AGI figured without this exclusion and without the student loan interest deduction,
 * plus the Form 2555, Form 4563, Puerto Rico and adoption benefit exclusions. The taxable social security, IRA deduction
 * and passive losses in it add the exclusion back in their own worksheets, so they are the same with and without it.
 *
 * Not modeled: the dummy Form 4952 for royalty interest expense, and the Form 8818 record of the bonds.
 */
import { dollarsAndCents } from './amount-text.js';
import { FilingStatus, SavingsBondFacts, TaxYear } from './types.js';

const r2 = (n: number) => Math.round(n * 100) / 100;
const positive = (v: unknown) => Math.max(0, Number(v) || 0);

/** Line 10, where the phase-out begins; it ends $15,000 later ($30,000 on a joint return). */
export const FORM_8815_PHASEOUT_START: Record<TaxYear, { joint: number; other: number }> = {
  2024: { joint: 145200, other: 96800 },
  2025: { joint: 149250, other: 99500 },
  2026: { joint: 152650, other: 101800 },
};

export interface Form8815Result {
  lines: Record<string, number>;
  /** Line 14: to Schedule B line 3. */
  exclusion: number;
  notes: string[];
}

export function hasSavingsBondFacts(facts: SavingsBondFacts | undefined): boolean {
  return !!facts && (positive(facts.qualifiedExpenses) > 0 || positive(facts.bondProceeds) > 0);
}

export function computeForm8815(input: {
  year: TaxYear;
  filingStatus: FilingStatus;
  facts: SavingsBondFacts;
  /** Line 9. */
  modifiedAgi: number;
  /** Schedule B line 2: the bond interest must be in it. */
  taxableInterestBeforeExclusion: number;
}): Form8815Result {
  const { year, facts } = input;
  const notes: string[] = [];
  const L: Record<string, number> = {};
  const stop = (note: string): Form8815Result => { L['14'] = 0; notes.push(`Form 8815: ${note}`); return { lines: L, exclusion: 0, notes }; };
  if (input.filingStatus === 'married_separate') return stop('the savings bond interest exclusion is not allowed when married filing separately.');
  if (facts.bondsQualify === 'no') return stop('no exclusion, because the bonds were not issued after 1989 in your or your spouse\'s name after the owner turned 24.');
  L['2'] = positive(facts.qualifiedExpenses);
  L['3'] = positive(facts.nontaxableBenefits);
  L['4'] = r2(L['2'] - L['3']);
  if (L['4'] <= 0) return stop('no exclusion, because tax-free educational benefits cover the expenses.');
  L['5'] = positive(facts.bondProceeds);
  if (L['5'] <= 0) return stop('enter the proceeds of the bonds you cashed (line 5).');
  if (positive(facts.bondInterest) > 0) {
    L['6'] = positive(facts.bondInterest);
  } else { // Line 6 Worksheet
    const paidForBonds = r2(positive(facts.paperEEFaceValue) * 0.5 + positive(facts.electronicEEAndIFaceValue));
    if (paidForBonds <= 0) return stop('enter the interest on the bonds, or their face value (line 6).');
    L['6'] = r2(Math.max(0, L['5'] - paidForBonds - positive(facts.interestReportedInEarlierYears)));
  }
  if (L['6'] > L['5']) return stop('the interest (line 6) is more than the proceeds (line 5); check both.');
  L['7'] = L['4'] >= L['5'] ? 1 : Math.round((L['4'] / L['5']) * 1000000) / 1000000;
  L['8'] = r2(L['6'] * L['7']);
  L['9'] = r2(input.modifiedAgi);
  const joint = input.filingStatus === 'married_joint';
  const range = joint ? 30000 : 15000;
  L['10'] = FORM_8815_PHASEOUT_START[year][joint ? 'joint' : 'other'];
  if (L['9'] >= L['10'] + range) return stop(`no exclusion, because modified AGI of ${dollarsAndCents(L['9'])} is ${dollarsAndCents(L['10'] + range)} or more.`);
  L['11'] = r2(Math.max(0, L['9'] - L['10']));
  L['12'] = Math.round((L['11'] / range) * 1000000) / 1000000;
  L['13'] = r2(L['8'] * L['12']);
  L['14'] = r2(L['8'] - L['13']);
  if (L['6'] > input.taxableInterestBeforeExclusion) {
    notes.push('Form 8815: the bond interest is more than the taxable interest on this return. Enter the Form 1099-INT for the bonds too (box 3); the exclusion is limited to the interest reported.');
  }
  notes.push('Form 8815: do not count expenses used for an education credit or a tax-free Coverdell ESA or 529 plan distribution, and reduce educator expenses by the excluded interest.');
  return { lines: L, exclusion: Math.min(L['14'], r2(Math.max(0, input.taxableInterestBeforeExclusion))), notes };
}
