/**
 * The amounts typed line by line on a joint federal return, divided between the spouses by the person chosen beside each
 * one, for the states that split a couple's income (DE, KY, MD, MO, VA, WV): Schedule 1 lines 2a and 8a to 8z, Form 1040
 * lines 1b, 1d and 1h, and every adjustment to income (adjustments-of-each-spouse.ts). Documents (Forms W-2, 1099 and so
 * on) are read by each module.
 *
 * An amount with no person chosen is in neither total: the state keeps figuring it as it did before the choice existed,
 * and a note asks whose it is.
 */
import { alimonyUnderAgreements, medicaidWaiverLines, scheduleOneOtherIncome, wageLineTotals } from '../schedule1-other-lines.js';
import type { PersonRole } from '../types.js';
import { adjustmentsOfEachSpouse, chosenPerson, lineAndDollars } from './adjustments-of-each-spouse.js';
import { num, pos } from './common.js';
import { medicalSavingsAccountIncomeOfEachSpouse } from './schedule-one-other-income.js';
import type { StateContext } from './types.js';

export interface TypedAmountsOfEachSpouse {
  /** Income; a net operating loss (line 8a) is in it as a negative amount. */
  income: Record<PersonRole, number>;
  /** Adjustments to income, as positive amounts. */
  adjustments: Record<PersonRole, number>;
  /** The part of line 8a, as a positive amount. */
  netOperatingLoss: Record<PersonRole, number>;
  /** Each income amount, and each adjustment, with no person chosen: its line and dollars. */
  incomeWithoutPerson: string[];
  adjustmentsWithoutPerson: string[];
}

const PEOPLE: PersonRole[] = ['taxpayer', 'spouse'];

export function typedAmountsOfEachSpouse(ctx: StateContext): TypedAmountsOfEachSpouse {
  const income = { taxpayer: 0, spouse: 0 };
  const netOperatingLoss = { taxpayer: 0, spouse: 0 };
  const incomeWithoutPerson: string[] = [];
  const { adjustments, withoutPerson: adjustmentsWithoutPerson } = adjustmentsOfEachSpouse(ctx);
  const result = { income, adjustments, netOperatingLoss, incomeWithoutPerson, adjustmentsWithoutPerson };
  if (ctx.input.filingStatus !== 'married_joint') return result;
  const other = ctx.input.otherIncome || {} as Partial<NonNullable<StateContext['input']['otherIncome']>>;
  const put = (who: PersonRole | null, line: string, amount: number) => {
    if (!amount) return;
    if (who) income[who] += amount;
    else incomeWithoutPerson.push(lineAndDollars(line, amount));
  };
  const putNetOperatingLoss = (who: PersonRole | null, amount: number) => {
    put(who, '8a', -amount);
    if (who) netOperatingLoss[who] += amount;
  };

  // Line 8a: the losses entered by year (Form 172) take the place of a typed amount.
  const lossesByYear = ctx.federal.form172?.carriedToYear?.losses;
  (lossesByYear || []).forEach(loss => putNetOperatingLoss(chosenPerson(loss), loss.deducted));
  // The rest of line 8. Form 8889 replaces a typed line 8f; lines 8t and 8u also in box 1 of a W-2 are in that person's wages already.
  const form8889 = ctx.federal.form8889PartsIIAndIII || [];
  const items = other.otherIncomeItems || [];
  items.forEach(item => {
    if ((item.line === '8f' && form8889.length) || (item.line === '8a' && lossesByYear) || item.reportedInW2Box1) return;
    const amount = num(scheduleOneOtherIncome([item], true).byLine[item.line]);
    if (item.line === '8a') putNetOperatingLoss(chosenPerson(item), -amount);
    else put(chosenPerson(item), item.line, amount);
  });
  form8889.forEach(f => { income[f.owner] += f.income; });
  const medicalSavings = medicalSavingsAccountIncomeOfEachSpouse(ctx);
  const medicaid = medicaidWaiverLines(PEOPLE.map(who => ({ who, info: who === 'spouse' ? ctx.input.spouse : ctx.input.taxpayer })));
  PEOPLE.forEach(who => { income[who] += medicalSavings[who] + medicaid.line1dBy[who] - medicaid.line8sBy[who]; });

  // Form 1040 lines 1b and 1h; Schedule 1 line 2a.
  (other.wageLineItems || []).forEach(item => { const t = wageLineTotals([item], true); put(chosenPerson(item), item.line, t.line1b + t.line1h); });
  if (other.alimonyReceivedAgreements) other.alimonyReceivedAgreements.forEach(row => put(chosenPerson(row), '2a', alimonyUnderAgreements([row], false).amount));
  else put(null, '2a', pos(ctx.federal.schedule1Lines?.['2a']));
  return result;
}

/**
 * The notes for amounts with no person chosen; `howIncomeCounts` and `howAdjustmentsCount` end the sentence "... are ".
 * Leave out `howAdjustmentsCount` where the adjustments count the same way.
 */
export function noteForTypedAmountsWithoutPerson(typed: Pick<TypedAmountsOfEachSpouse, 'incomeWithoutPerson' | 'adjustmentsWithoutPerson'>, howIncomeCounts: string, howAdjustmentsCount = howIncomeCounts): string[] {
  const note = (amounts: string[], howTheyCount: string) => (amounts.length
    ? [`Amounts on your federal return with no person chosen (${amounts.join(', ')}) are ${howTheyCount}. Choose whose each one is beside the amount, or enter it by person where its panel has rows: an amount of your spouse can change this state's tax.`] : []);
  return howAdjustmentsCount === howIncomeCounts
    ? note([...typed.incomeWithoutPerson, ...typed.adjustmentsWithoutPerson], howIncomeCounts)
    : [...note(typed.incomeWithoutPerson, howIncomeCounts), ...note(typed.adjustmentsWithoutPerson, howAdjustmentsCount)];
}
