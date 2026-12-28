/**
 * The adjustments to income of a joint federal return (Schedule 1 Part II), divided between the spouses for the states
 * that split a couple's income. Each state's worksheet has a column for each spouse's own adjustments: Delaware PIT-RES
 * line 1 worksheet line 16, Missouri's combined return worksheet line 10, Virginia's separate VAGI worksheet line 10; and
 * 103 KAR 17:020 section 3 (Kentucky) figures each spouse's adjusted gross income separately.
 *
 * The person comes from the federal form where it names one: Form 2106, 8889, 7206 and 8853, Schedule SE, the IRA
 * deduction worksheet, a retirement plan's owner, or the owner of a Form 1099-INT. Moving expenses, a typed early
 * withdrawal penalty and student loan interest have a question of their own. An amount kept as one figure from an older
 * saved return, or with the question not answered, is in neither total and is listed in `withoutPerson`.
 *
 * Student loan interest is one deduction for the couple, limited together. It is divided in proportion to the interest
 * each spouse paid: no state's instructions name a rule.
 */
import { alimonyUnderAgreements, scheduleOneOtherAdjustments } from '../schedule1-other-lines.js';
import type { PersonRole } from '../types.js';
import { num, pos, selfEmployedHealthInsuranceDeductionBy } from './common.js';
import type { StateContext } from './types.js';

export interface AdjustmentsOfEachSpouse {
  /** Positive amounts, by the person whose adjustment each is. */
  adjustments: Record<PersonRole, number>;
  /** Each adjustment with no person known: its line and dollars. */
  withoutPerson: string[];
}

export const chosenPerson = (row: { owner?: unknown }): PersonRole | null => (row.owner === 'spouse' || row.owner === 'taxpayer' ? row.owner : null);
export const lineAndDollars = (line: string, amount: number): string => `line ${line} $${Math.round(Math.abs(amount)).toLocaleString('en-US')}`;
/** Whether the filer gave an answer: 0 is one, a blank field is not. */
export const isAnswered = (value: unknown): boolean => value !== undefined && value !== null && String(value) !== '';

/**
 * The student loan interest the spouse paid, from the question on the federal screen (0 is an answer), and at most the
 * interest typed there. Null when the question was not answered: Arkansas and Pennsylvania then use the amount saved on
 * their own panels, from when only those panels asked.
 */
export function studentLoanInterestPaidBySpouse(ctx: { input: StateContext['input'] }): number | null {
  const typed = ctx.input.adjustments;
  return isAnswered(typed?.studentLoanInterestPaidBySpouse) ? Math.min(pos(typed?.studentLoan), pos(typed?.studentLoanInterestPaidBySpouse)) : null;
}

/** The note for a return that answered only the state panel. */
export const studentLoanInterestFromSavedStatePanelNote = (amount: number, where: string): string =>
  `Student loan interest of your spouse: $${Math.round(amount).toLocaleString('en-US')} comes from the ${where} saved with this return, which the app no longer asks for. Enter the part your spouse paid beside the student loan interest on the federal screen; that answer is then used instead.`;

export function adjustmentsOfEachSpouse(ctx: StateContext): AdjustmentsOfEachSpouse {
  const adjustments = { taxpayer: 0, spouse: 0 };
  const withoutPerson: string[] = [];
  const result = { adjustments, withoutPerson };
  if (ctx.input.filingStatus !== 'married_joint') return result;
  const fed = ctx.federal;
  const typed = ctx.input.adjustments || {} as Partial<NonNullable<StateContext['input']['adjustments']>>;
  const lines = fed.schedule1AdjustmentLines || {};
  const details = fed.schedule1Adjustments;
  const put = (who: PersonRole | null, line: string, amount: number) => {
    if (!amount) return;
    if (who) adjustments[who] += amount;
    else withoutPerson.push(lineAndDollars(line, amount));
  };
  /** A document or row that names no person is the taxpayer's, as on the rest of the return. */
  const ownerOf = (row: { owner?: unknown }): PersonRole => (row.owner === 'spouse' ? 'spouse' : 'taxpayer');

  // Line 11: each educator's expenses, limited as the federal return limits them.
  const educators = details?.educatorExpensesBy;
  if (educators) (['taxpayer', 'spouse'] as PersonRole[]).forEach(who => put(who, '11', pos(educators[who])));
  else put(null, '11', pos(lines['11']));
  // Line 12: Form 2106 by employee (impairment-related work expenses are on Schedule A).
  (fed.form2106?.forms || []).filter(form => form.category !== 'impairmentRelated').forEach(form => put(form.owner, '12', pos(form.deduction)));
  // Line 13: Form 8889 by account holder.
  if (typed.hsaAccounts) (details?.hsa?.forms || []).forEach(form => put(form.owner, '13', pos(form.deduction)));
  else put(null, '13', pos(lines['13']));
  put(chosenPerson({ owner: typed.movingExpensesOwner }), '14', pos(lines['14']));
  // Line 15: half of each person's own Schedule SE tax.
  (['taxpayer', 'spouse'] as PersonRole[]).forEach(who => put(who, '15', pos(fed.otherTaxesCalc?.scheduleSEBy?.[who]?.tax) / 2));
  if (typed.seRetirementPlans) (details?.seRetirement?.plans || []).forEach(plan => put(plan.owner, '16', pos(plan.deduction)));
  else put(null, '16', pos(lines['16']));
  const healthInsurance = selfEmployedHealthInsuranceDeductionBy(fed);
  put('taxpayer', '17', pos(healthInsurance.taxpayer));
  put('spouse', '17', pos(healthInsurance.spouse));
  // Line 18: box 2 of each Form 1099-INT, and the typed amount.
  (ctx.input.otherIncome?.sources || []).filter(source => source.type === '1099-INT').forEach(source => put(ownerOf(source), '18', pos(source.earlyWithdrawalPenalty)));
  put(chosenPerson({ owner: typed.earlyWithdrawalPenaltyOwner }), '18', pos(typed.earlyWithdrawalPenalty));
  if (typed.alimonyPaidAgreements) typed.alimonyPaidAgreements.forEach(row => put(chosenPerson(row), '19a', alimonyUnderAgreements([row], true).amount));
  else put(null, '19a', pos(lines['19a']));
  // Line 20: the deduction worksheet has the taxpayer first, then the spouse.
  if (typed.iraContributions) (details?.ira?.persons || []).forEach((person, i) => put(i === 1 ? 'spouse' : 'taxpayer', '20', pos(person.deduction)));
  else put(null, '20', pos(lines['20']));
  const studentLoanDeduction = pos(lines['21']);
  const studentLoanInterestPaid = pos(typed.studentLoan);
  const interestPaidBySpouse = studentLoanInterestPaidBySpouse(ctx);
  if (interestPaidBySpouse !== null && studentLoanInterestPaid) {
    const spousePart = studentLoanDeduction * interestPaidBySpouse / studentLoanInterestPaid;
    put('spouse', '21', spousePart);
    put('taxpayer', '21', studentLoanDeduction - spousePart);
  } else put(null, '21', studentLoanDeduction);
  (fed.form8853PartI || []).forEach(part => put(part.owner, '23', pos(part.lines['5'])));

  // Line 24: the typed items by person; jury duty pay given to an employer (24a) follows line 8h, and the medals of line
  // 24c follow line 8m.
  (typed.otherAdjustmentItems || []).forEach(item => put(chosenPerson(item), item.line, num(scheduleOneOtherAdjustments([item])[item.line])));
  ([['24a', '8h'], ['24c', '8m']] as const).forEach(([adjustmentLine, incomeLine]) => {
    const adjustment = pos(lines[adjustmentLine]);
    if (!adjustment) return;
    const rows = (ctx.input.otherIncome?.otherIncomeItems || []).filter(item => item.line === incomeLine && pos(item.amount));
    const total = rows.reduce((t, item) => t + pos(item.amount), 0);
    if (!total) { put(null, adjustmentLine, adjustment); return; }
    // An income item with no person chosen is already in the note for the income.
    rows.forEach(item => { const who = chosenPerson(item); if (who) adjustments[who] += adjustment * pos(item.amount) / total; });
  });
  return result;
}
