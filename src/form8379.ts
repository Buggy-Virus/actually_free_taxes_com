/**
 * Form 8379, Injured Spouse Allocation (WP-F8): the questions of Part I and the allocation of Part III. The IRS, not the
 * filer, figures the injured spouse's refund from it, so this app shows no refund amount.
 *
 * Sources, read 2026-12-28: Form 8379 and its instructions (Rev. December 2026), a continuous-use form.
 */
import type { InjuredSpouseFacts, PersonRole } from './types.js';

const cents = (n: number) => Math.round(n * 100) / 100;
const isTyped = (v: unknown) => v !== undefined && v !== null && String(v).trim() !== '' && Number.isFinite(Number(v));

export const FORM_8379_ALLOCATION_LINES = ['13a', '13b', '14', '15', '16', '17', '18', '19', '20'] as const;
export type Form8379AllocationLine = typeof FORM_8379_ALLOCATION_LINES[number];

/** Line 5, with the revenue ruling the instructions name for each state. */
const COMMUNITY_PROPERTY_STATE_RULINGS: Record<string, string> = {
  AZ: 'Rev. Rul. 2004-71', WI: 'Rev. Rul. 2004-71', CA: 'Rev. Rul. 2004-72', ID: 'Rev. Rul. 2004-72', LA: 'Rev. Rul. 2004-72',
  NV: 'Rev. Rul. 2004-73', NM: 'Rev. Rul. 2004-73', WA: 'Rev. Rul. 2004-73', TX: 'Rev. Rul. 2004-74',
};

export type Form8379Outcome =
  | 'not_a_joint_return' | 'debt_is_not_only_the_other_spouses' | 'injured_spouse_owes_the_debt' | 'no_income_payments_or_credits'
  | 'questions_not_answered' | 'file_form';

export interface Form8379Row { line: Form8379AllocationLine; onJointReturn: number; injuredSpouse?: number; otherSpouse?: number }

export interface Form8379Result {
  outcome: Form8379Outcome;
  communityPropertyStates: string[];
  rows: Form8379Row[];
  /** The Part III lines the couple still has to divide, for example "16, 20"; empty when none. */
  linesNotAllocated: string;
  notes: string[];
}

export function hasInjuredSpouseFacts(facts: InjuredSpouseFacts | undefined): boolean {
  if (!facts) return false;
  const { allocatedToInjuredSpouse, ...others } = facts;
  return Object.values(others).some(v => v !== undefined && v !== null && v !== '' && v !== false)
    || Object.values(allocatedToInjuredSpouse || {}).some(v => isTyped(v));
}

export function computeForm8379(input: {
  facts: InjuredSpouseFacts;
  isJointReturn: boolean;
  /** Column (a). */
  onJointReturn: Record<Form8379AllocationLine, number>;
  /** What the return shows as belonging to one spouse. A line is missing where only the couple can divide it. */
  knownBySpouse: Partial<Record<Form8379AllocationLine, Record<PersonRole, number>>>;
  /** States lived in during the year. */
  statesOfResidence: string[];
  claimsEarnedIncomeOrAdditionalChildCredit: boolean;
  hasRefundableCredits: boolean;
  overpayment: number;
}): Form8379Result {
  const { facts, onJointReturn } = input;
  const injured: PersonRole = facts.injuredSpouse === 'spouse' ? 'spouse' : 'taxpayer';
  const communityPropertyStates = [...new Set(input.statesOfResidence.map(s => s.toUpperCase()))].filter(s => COMMUNITY_PROPERTY_STATE_RULINGS[s]);
  const notes: string[] = [];
  const linesNotAllocated: string[] = [];
  const rows = FORM_8379_ALLOCATION_LINES.map((line): Form8379Row => {
    const total = cents(onJointReturn[line]);
    const typed = facts.allocatedToInjuredSpouse?.[line];
    const known = input.knownBySpouse[line]?.[injured];
    const share = isTyped(typed) ? cents(Number(typed)) : known !== undefined ? cents(known) : total === 0 ? 0 : undefined;
    if (share === undefined) { linesNotAllocated.push(line); return { line, onJointReturn: total }; }
    return { line, onJointReturn: total, injuredSpouse: share, otherSpouse: cents(total - share) };
  });
  const result = (outcome: Form8379Outcome): Form8379Result => ({ outcome, communityPropertyStates, rows, linesNotAllocated: linesNotAllocated.join(', '), notes });

  if (!input.isJointReturn) {
    notes.push('Form 8379 line 2: only a spouse on a joint return can be an injured spouse. Do not file this form.');
    return result('not_a_joint_return');
  }
  if (facts.debtIsOwedOnlyByOtherSpouse === 'no') {
    notes.push('Form 8379 line 3: the form is only for past-due debts of your spouse alone. For federal tax you both owe, see Form 8857 (innocent spouse relief).');
    return result('debt_is_not_only_the_other_spouses');
  }
  if (facts.injuredSpouseLegallyOwesDebt === 'yes') {
    notes.push('Form 8379 line 4: you are legally obligated to pay the debt, so you are not an injured spouse. For federal tax you both owe, see Form 8857 (innocent spouse relief).');
    return result('injured_spouse_owes_the_debt');
  }

  const shareOf = (line: Form8379AllocationLine) => rows.find(r => r.line === line)?.injuredSpouse || 0;
  if (communityPropertyStates.length === 0) {
    const madePayments = facts.injuredSpouseMadePayments ? facts.injuredSpouseMadePayments === 'yes' : shareOf('19') > 0 || shareOf('20') > 0;
    const hadEarnedIncome = facts.injuredSpouseHadEarnedIncome ? facts.injuredSpouseHadEarnedIncome === 'yes' : shareOf('13a') > 0;
    // Lines 6 to 9.
    if (!madePayments && !(hadEarnedIncome && input.claimsEarnedIncomeOrAdditionalChildCredit) && !input.hasRefundableCredits) {
      notes.push('Form 8379 lines 6 to 9: the injured spouse made no payments, and the return has no refundable credit that counts. Do not file this form.');
      return result('no_income_payments_or_credits');
    }
  } else {
    notes.push(`Form 8379 line 5: you lived in a community property state (${communityPropertyStates.map(s => `${s}, ${COMMUNITY_PROPERTY_STATE_RULINGS[s]}`).join('; ')}). There the IRS decides by state law how much of the refund it can take. For debts other than federal tax that is generally 50% of the joint overpayment, not counting any earned income credit; for federal tax debts it can be more. Allocate the items below as in any other state.`);
  }
  for (const row of rows) {
    if (row.injuredSpouse !== undefined && row.onJointReturn >= 0 && (row.injuredSpouse < 0 || (row.otherSpouse ?? 0) < 0) && row.line !== '13b') {
      notes.push(`Form 8379 line ${row.line}: the injured spouse's part is more than the amount on the joint return, or less than zero. Check it.`);
    }
  }
  if (linesNotAllocated.length) {
    notes.push(`Form 8379: enter the injured spouse's part of ${linesNotAllocated.length > 1 ? 'lines' : 'line'} ${linesNotAllocated.join(', ')}. Give each item to the spouse who would have it on a separate return; divide equally what belongs to neither.`);
  }
  if (Math.max(0, input.overpayment) === 0) notes.push('Form 8379: this return shows no overpayment, so there is no refund that could be taken for a debt.');
  notes.push('Form 8379: the IRS figures the injured spouse\'s refund, and divides any earned income credit itself. Check first that a debt will be taken from the refund (Bureau of the Fiscal Service, 800-304-3107, for debts other than federal tax); without one, the form only delays the refund. File within 3 years of the due date of the return or 2 years of paying the tax. Write "Injured Spouse" at the top left of page 1 when you file it with the return. This app does not send it.');
  if (!facts.debtIsOwedOnlyByOtherSpouse || !facts.injuredSpouseLegallyOwesDebt) {
    notes.push('Form 8379: answer lines 3 and 4 to see whether you can file it.');
    return result('questions_not_answered');
  }
  return result('file_form');
}
