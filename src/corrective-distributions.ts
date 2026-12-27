/**
 * Form 1040 line 1h: corrective distributions of excess elective deferrals and excess contributions from an employer plan,
 * Form 1099-R box 7 codes 8 and P, with or without code B (WP-F8).
 *
 * Sources, read 2026-12-25: Form 1040 instructions, line 1h, 2024, 2025 and the 2026 draft ("Corrective distributions from
 * a retirement plan shown on Form 1099-R of excess elective deferrals and excess contributions (plus earnings). But don't
 * include distributions from an IRA on line 1h"); Pub. 525 (2024) and (2025), Excess Deferrals and Excess Contributions;
 * Instructions for Forms 1099-R and 5498 (2024, 2025, 2026), Corrective Distributions; Form 1099-R box 7 codes (code 8:
 * taxable in the year of the form; code P: taxable in the year before, or an earlier one).
 *
 * - An excess deferral is income "for the year of the deferral". Paid back "by April 15 of the following year, don't
 *   include it in income again in the year you receive it. If you receive it later, you must include it in income in both".
 * - "Any income on the excess deferral taken out is taxable in the tax year in which you take it out" (code 8).
 * - Codes B and 8: box 2a leaves the designated Roth contributions out, so only box 2a counts.
 * - Excess contributions are income in the year of the distribution (code 8).
 * - None of them "is subject to the additional tax on early distributions", and none can be rolled over.
 * - A loss is a negative amount on Schedule 1 line 8z in the year of the distribution.
 *
 * The excess deferral of this year is already on line 1h from W-2 box 12 (src/excess-elective-deferrals.ts), so the part
 * of a code 8 form that pays it back is taken off here.
 */
import { dollarsAndCents } from './amount-text.js';
import { CorrectiveDistribution, IncomeSource, PersonRole } from './types.js';

const r2 = (n: number) => Math.round(n * 100) / 100;
const positive = (v: unknown) => Math.max(0, Number(v) || 0);
const codesOf = (source: IncomeSource) => String(source.distributionCode || '').toUpperCase().replace(/[^0-9A-Z]/g, '').split('');

/** Codes 8 and P from an employer plan. IRA distributions (the IRA box, or Roth IRA codes) stay on lines 4a and 4b. */
export function isCorrectiveDistribution(source: IncomeSource): boolean {
  if (source.type !== '1099-R' || source.iraSepSimple) return false;
  const codes = codesOf(source);
  return codes.some(code => code === '8' || code === 'P') && !codes.some(code => code === 'J' || code === 'Q' || code === 'T');
}

export function figureCorrectiveDistributions(input: {
  sources: { source: IncomeSource; owner: PersonRole }[];
  /** This year's excess deferral already on line 1h, by person. */
  excessDeferralOnLine1h: Record<PersonRole, number>;
}): { distributions: CorrectiveDistribution[]; notes: string[] } {
  const notes: string[] = [];
  const excessLeft = { ...input.excessDeferralOnLine1h };
  const paysBackPreTaxExcess = (source: IncomeSource) => codesOf(source).includes('8') && !codesOf(source).includes('B');
  // Nothing said about what a form contains: it is taken to pay back the whole excess when it is large enough to.
  const isUnanswered = (source: IncomeSource) => positive(source.correctiveExcessDeferralOfThisYear) === 0 && !source.correctiveHasNoExcessDeferralOfThisYear;
  const unansweredTotal = (owner: PersonRole) => r2(input.sources.filter(s => s.owner === owner && paysBackPreTaxExcess(s.source) && isUnanswered(s.source))
    .reduce((t, s) => t + positive(s.source.amount) + positive(s.source.correctiveDistributionLoss), 0));
  const answered = (owner: PersonRole) => r2(input.sources.filter(s => s.owner === owner && paysBackPreTaxExcess(s.source))
    .reduce((t, s) => t + positive(s.source.correctiveExcessDeferralOfThisYear), 0));
  const paysWholeExcess: Record<PersonRole, boolean> = { taxpayer: false, spouse: false };
  (['taxpayer', 'spouse'] as PersonRole[]).forEach(owner => {
    const excess = r2(excessLeft[owner] - answered(owner));
    const total = unansweredTotal(owner);
    paysWholeExcess[owner] = excess > 0 && total >= excess;
    if (excess > 0 && total > 0 && total < excess) {
      notes.push(`Form 1040 line 1h: ${owner === 'spouse' ? 'your spouse has' : 'you have'} an excess elective deferral of ${dollarsAndCents(input.excessDeferralOnLine1h[owner])} on line 1h and a Form 1099-R with code 8 for less. If the form pays back part of that excess, enter that part on the form, so it is not taxed twice.`);
    }
  });

  // Forms with an answer first, so that an unanswered one takes only what they leave.
  const ordered = [...input.sources].sort((a, b) => Number(isUnanswered(a.source)) - Number(isUnanswered(b.source)));
  const figured = new Map<number, CorrectiveDistribution>();
  ordered.forEach(({ source, owner }) => {
    const codes = codesOf(source);
    const taxableOnForm = positive(source.amount);
    const payer = source.payer || 'Payer';
    let line1h = taxableOnForm;
    let excessAlreadyOnLine1h = 0;
    if (codes.includes('P')) {
      if (!source.correctiveReceivedAfterApril15) {
        line1h = 0;
        if (taxableOnForm > 0) notes.push(`Form 1040 line 1h, Form 1099-R from ${payer}, code P: ${dollarsAndCents(taxableOnForm)} belongs on the return for the year of the deferral (last year's, or an earlier one), not on this one. If it was not in income there, amend that return with Form 1040-X. If you received it after April 15, check that box on the form: it is then taxed this year too.`);
      }
    } else if (paysBackPreTaxExcess(source)) {
      const wanted = positive(source.correctiveExcessDeferralOfThisYear) || (isUnanswered(source) && paysWholeExcess[owner] ? excessLeft[owner] : 0);
      excessAlreadyOnLine1h = r2(Math.min(wanted, taxableOnForm, excessLeft[owner]));
      excessLeft[owner] = r2(excessLeft[owner] - excessAlreadyOnLine1h);
      line1h = r2(taxableOnForm - excessAlreadyOnLine1h);
      if (excessAlreadyOnLine1h > 0) notes.push(`Form 1040 line 1h, Form 1099-R from ${payer}, code 8: ${dollarsAndCents(excessAlreadyOnLine1h)} pays back this year's excess elective deferral, which is already on line 1h from W-2 box 12, so only the other ${dollarsAndCents(line1h)} is added.`);
    }
    if (positive(source.rolledOver) > 0) notes.push(`Form 1040 line 1h, Form 1099-R from ${payer}: a corrective distribution can't be rolled over; the rollover entered is not used.`);
    figured.set(source.id, { id: source.id, payer, owner, codes, taxableOnForm, excessAlreadyOnLine1h, line1h, loss: positive(source.correctiveDistributionLoss) });
  });
  return { distributions: input.sources.map(s => figured.get(s.source.id) as CorrectiveDistribution), notes };
}
