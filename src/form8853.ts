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
import { ArcherMsaAccount, LongTermCarePaymentsRow, MsaDistributionRow, PersonRole, TaxYear } from './types.js';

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

/**
 * Form 8853 Section A Part II (Archer MSA distributions, lines 6a-9b) and Section B (Medicare Advantage MSA
 * distributions, lines 10-13b), 2024, 2025 and 2026 forms and the 2025 instructions (WP-F7).
 *
 * Line 6a is all distributions of both spouses (Form 1099-SA box 1), 6b rollovers and excess contributions withdrawn by
 * the due date, 7 the distributions used for qualified medical expenses, 8 = 6c - 7 (Schedule 1 line 8e). Line 9b is 20%
 * of the line 8 amount that doesn't meet an exception (made after the account holder died, became disabled or turned 65;
 * Schedule 2 line 17e). Each account holder's share of line 8 is that person's own distributions less their rollovers
 * and medical expenses, and the part entered as meeting an exception is left out of it.
 * Section B is figured for each spouse and added: line 12 = 10 - 11 (Schedule 1 line 8e); line 13b is the Additional
 * 50% Tax Worksheet: the line 12 amount not meeting an exception (death or disability), less the prior year-end balance
 * over 60% of the plan's deductible when there was an account then, times one-half (Schedule 2 line 17f).
 */
export function computeForm8853PartII(rows: MsaDistributionRow[] | undefined, joint: boolean): { lines: Record<string, number>; notes: string[] } {
  const notes: string[] = [];
  const kept = (rows || []).filter(r => joint || r.owner !== 'spouse');
  const archer = kept.filter(r => r.accountType !== 'medicare_advantage');
  const advantage = kept.filter(r => r.accountType === 'medicare_advantage');
  const L: Record<string, number> = {};
  L['6a'] = r2(archer.reduce((t, r) => t + pos(r.distributions), 0));
  L['6b'] = r2(archer.reduce((t, r) => t + pos(r.rolledOverOrExcessWithdrawn), 0));
  L['6c'] = r2(Math.max(0, L['6a'] - L['6b']));
  L['7'] = r2(archer.reduce((t, r) => t + pos(r.qualifiedMedicalExpenses), 0));
  L['8'] = r2(Math.max(0, L['6c'] - L['7']));
  const subject = archer.reduce((t, r) => t + Math.max(0, pos(r.distributions) - pos(r.rolledOverOrExcessWithdrawn) - pos(r.qualifiedMedicalExpenses) - pos(r.amountMeetingException)), 0);
  L['9b'] = r2(Math.min(L['8'], subject) * 0.20);
  if (archer.some(r => pos(r.amountMeetingException) > 0)) notes.push('Form 8853 line 9a: an exception to the additional 20% tax applies to part of the distributions.');
  const people: PersonRole[] = joint ? ['taxpayer', 'spouse'] : ['taxpayer'];
  L['10'] = 0; L['11'] = 0; L['12'] = 0; L['13b'] = 0;
  people.forEach(who => {
    const mine = advantage.filter(r => (r.owner === 'spouse' ? 'spouse' : 'taxpayer') === who);
    if (mine.length === 0) return;
    const line10 = r2(mine.reduce((t, r) => t + pos(r.distributions), 0));
    const line11 = r2(mine.reduce((t, r) => t + pos(r.qualifiedMedicalExpenses), 0));
    const line12 = r2(Math.max(0, line10 - line11));
    const worksheet1 = r2(Math.max(0, line12 - mine.reduce((t, r) => t + pos(r.amountMeetingException), 0)));
    const hadAccount = mine.some(r => !!r.hadAccountAtPriorYearEnd);
    const balance = mine.reduce((t, r) => t + pos(r.priorYearEndBalance), 0);
    const deductible = Math.max(0, ...mine.map(r => pos(r.annualDeductible)));
    const worksheet5 = hadAccount ? r2(Math.max(0, balance - deductible * 0.60)) : 0;
    const line13b = r2(Math.max(0, worksheet1 - worksheet5) / 2);
    L['10'] = r2(L['10'] + line10); L['11'] = r2(L['11'] + line11); L['12'] = r2(L['12'] + line12); L['13b'] = r2(L['13b'] + line13b);
  });
  return { lines: L, notes };
}

/** Form 8853 line 21, the amount for each day: 2024 ($410), 2025 ($420) and 2026 ($430) forms, read 2026-12-28. */
export const LONG_TERM_CARE_PER_DIEM_LIMIT: Record<number, number> = { 2024: 410, 2025: 420, 2026: 430 };

export interface LongTermCareSection { insuredName: string; lines: Record<string, number> }

/**
 * Form 8853 Section C (Form 1099-LTC): one row for each insured person and LTC period, because "you must separately
 * calculate the taxable amount of the payments received during each LTC period". Line 26 = line 20 - line 25, not below
 * zero, so an unused limit in one period does not cover another. When other people were paid for the same insured (line 15),
 * lines 21 to 25 are for everyone together and the limitation goes "first to the insured to the extent of the total
 * payments the insured received", then to the others by their payments (2024 and 2025 instructions, Multiple Payees).
 */
export function computeForm8853SectionC(year: number, rows: LongTermCarePaymentsRow[] | undefined): { sections: LongTermCareSection[]; taxable: number; notes: string[] } {
  const notes: string[] = [];
  const perDay = LONG_TERM_CARE_PER_DIEM_LIMIT[year];
  const daysInYear = year % 4 === 0 ? 366 : 365;
  const sections = (rows || []).map(row => {
    const insuredName = row.insuredName || 'the insured person';
    const L: Record<string, number> = {};
    if (row.onlyPaidBecauseTerminallyIll) {
      L['26'] = 0;
      return { insuredName, lines: L };
    }
    L['17'] = r2(pos(row.perDiemPayments));
    const notQualified = Math.min(L['17'], pos(row.paymentsFromContractsNotQualified));
    L['18'] = r2(L['17'] - notQualified);
    if (notQualified > 0) notes.push(`Form 8853 Section C: ${Math.round(notQualified).toLocaleString('en-US')} for ${insuredName} is from a contract that isn't a qualified long-term care contract and is not counted. If it isn't excludable (for example as accident or health insurance for injury or sickness), enter it on Schedule 1 line 8e.`);
    L['19'] = r2(pos(row.acceleratedDeathBenefitsForChronicIllness));
    L['20'] = r2(L['18'] + L['19']);
    const days = Math.min(daysInYear, pos(row.daysInPeriod));
    if (L['20'] > 0 && days === 0) notes.push(`Form 8853 line 21: enter the number of days in the long-term care period of ${insuredName}; without it the whole payment is taxed.`);
    const line21 = r2(perDay * days);
    const line22 = r2(pos(row.costsOfCare));
    const line23 = Math.max(line21, line22);
    const line24 = r2(pos(row.reimbursements));
    const limitation = r2(Math.max(0, line23 - line24));
    const paidToOthers = pos(row.paymentsToOtherPeople);
    const paidToInsured = row.youAreTheInsured ? 0 : pos(row.paymentsToTheInsured);
    if (paidToOthers + paidToInsured > 0) {
      // "Leave lines 21 through 24 blank": they are on the statement for everyone.
      const leftAfterInsured = Math.max(0, limitation - paidToInsured);
      L['25'] = r2(row.youAreTheInsured ? Math.min(limitation, L['20']) : L['20'] > 0 ? leftAfterInsured * L['20'] / (L['20'] + paidToOthers) : 0);
      Object.assign(L, { statement20: r2(L['20'] + paidToOthers + paidToInsured), statement21: line21, statement22: line22, statement23: line23, statement24: line24, statement25: limitation });
      notes.push(`Form 8853 Section C: attach a statement with lines 18 to 26 for everyone who was paid for ${insuredName}. All must use the same long-term care period.`);
    } else {
      Object.assign(L, { 21: line21, 22: line22, 23: line23, 24: line24, 25: limitation });
    }
    L['26'] = r2(Math.max(0, L['20'] - L['25']));
    return { insuredName, lines: L };
  });
  return { sections, taxable: r2(sections.reduce((t, s) => t + s.lines['26'], 0)), notes };
}
