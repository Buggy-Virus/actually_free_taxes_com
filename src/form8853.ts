/**
 * Form 8853 Section A Part I, Archer MSA contributions and deduction (2024 and 2025 forms and instructions; 2026 carries
 * the 2025 form with the Rev. Proc. 2025-32 section 3.28 amounts, as no 2026 form or instructions are published).
 *
 * One Part I for each spouse with self-only coverage; with family coverage both spouses are treated as having the family
 * plan. Line 1 is employer contributions (W-2 box 12 code R): "If an employer made contributions to your Archer MSA,
 * you aren't entitled to a deduction", and with family coverage an employer contribution for either spouse stops both.
 * Line 3 is the Line 3 Limitation Chart and Worksheet: for each month the person was an eligible individual on the
 * first day and not enrolled in Medicare, 65% (self-only) or 75% (family; 37.5% married filing separately) of the
 * plan's annual deductible, which must be within the high deductible health plan range; the total is divided by 12.
 * Line 4 is compensation from the employer maintaining the plan (self-employed: earned income from the business).
 * Line 5, the smallest of lines 2, 3 and 4, goes on Schedule 1 line 23. A dependent can't deduct contributions.
 */
import { ArcherMsaAccount, PersonRole, TaxYear } from './types.js';

const r2 = (n: number) => Math.round(n * 100) / 100;
const pos = (v: unknown) => Math.max(0, Number(v) || 0);
const isBlank = (v: unknown) => v === undefined || v === null || String(v) === '';

/** High deductible health plan annual deductible range: Form 8853 instructions (2024, 2025), Rev. Proc. 2025-32 (2026). */
export const ARCHER_MSA_DEDUCTIBLE_RANGE: Record<TaxYear, { selfOnly: [number, number]; family: [number, number] }> = {
  2024: { selfOnly: [2800, 4150], family: [5550, 8350] },
  2025: { selfOnly: [2850, 4300], family: [5700, 8550] },
  2026: { selfOnly: [2900, 4400], family: [5850, 8750] },
};

export interface ArcherMsaPartI {
  owner: PersonRole;
  lines: Record<string, number>;
  notes: string[];
}

export function computeArcherMsaDeduction(input: {
  year: TaxYear;
  accounts: ArcherMsaAccount[];
  marriedFilingSeparately: boolean;
  /** Person can be claimed as someone else's dependent. */
  dependentBy: Record<PersonRole, boolean>;
  /** W-2 box 12 code R for each person. */
  employerContributionsBy: Record<PersonRole, number>;
  /** Line 4 when the account leaves it blank: the person's wages plus self-employment earned income. */
  compensationBy: Record<PersonRole, number>;
}): { parts: ArcherMsaPartI[]; deduction: number } {
  const range = ARCHER_MSA_DEDUCTIBLE_RANGE[input.year];
  const family = input.accounts.some(a => a.coverage === 'family');
  const ownerOf = (a: ArcherMsaAccount): PersonRole => (a.owner === 'spouse' ? 'spouse' : 'taxpayer');
  const line1Of = (a: ArcherMsaAccount) => (isBlank(a.employerContributions) ? r2(input.employerContributionsBy[ownerOf(a)] || 0) : pos(a.employerContributions));
  const familyEmployerContribution = family && input.accounts.some(a => line1Of(a) > 0);
  const parts = input.accounts.map(a => {
    const who = ownerOf(a);
    const notes: string[] = [];
    const L: Record<string, number> = {};
    L['1'] = line1Of(a);
    L['2'] = pos(a.contributions);
    const [low, high] = family ? range.family : range.selfOnly;
    const deductible = pos(a.annualDeductible);
    const months = Math.min(12, Math.max(0, Math.floor(Number(a.eligibleMonths) || 0)));
    if (L['1'] > 0 || familyEmployerContribution) {
      notes.push('Form 8853: an employer contributed to an Archer MSA (W-2 box 12 code R), so your own contributions are not deductible.');
      L['5'] = 0;
    } else if (input.dependentBy[who]) {
      notes.push('Form 8853: someone who can be claimed as a dependent can\'t deduct Archer MSA contributions.');
      L['5'] = 0;
    } else {
      const inRange = deductible >= low && deductible <= high;
      if (!inRange && L['2'] > 0) {
        notes.push(`Form 8853 line 3: a ${family ? 'family' : 'self-only'} plan's annual deductible must be from $${low.toLocaleString('en-US')} to $${high.toLocaleString('en-US')}; the plan entered is not a high deductible health plan.`);
      }
      const rate = family ? (input.marriedFilingSeparately ? 0.375 : 0.75) : 0.65;
      L['3'] = inRange ? r2((deductible * rate * months) / 12) : 0;
      L['4'] = isBlank(a.compensation) ? r2(Math.max(0, input.compensationBy[who] || 0)) : pos(a.compensation);
      L['5'] = Math.min(L['2'], L['3'], L['4']);
    }
    if (L['2'] > L['5']) notes.push('Form 8853: contributions over the deduction may be excess contributions, taxed at 6% on Form 5329 (not figured here) unless withdrawn by the due date.');
    return { owner: who, lines: L, notes };
  });
  return { parts, deduction: r2(parts.reduce((t, p) => t + p.lines['5'], 0)) };
}
