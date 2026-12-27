/**
 * The amounts typed line by line on a joint federal return, divided between the spouses by the person chosen beside each
 * one, for the states that split a couple's income (DE, KY, MD, MO, VA, WV): Schedule 1 lines 2a, 8a to 8z, 19a and 24,
 * and Form 1040 lines 1b, 1d and 1h. Documents (Forms W-2, 1099 and so on) are read by each module.
 *
 * An amount with no person chosen is in neither total: the state keeps figuring it as it did before the choice existed,
 * and a note asks whose it is.
 */
import { alimonyUnderAgreements, medicaidWaiverLines, scheduleOneOtherAdjustments, scheduleOneOtherIncome, wageLineTotals } from '../schedule1-other-lines.js';
import type { PersonRole } from '../types.js';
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
  /** Each amount with no person chosen: its line and dollars. */
  withoutPerson: string[];
}

const PEOPLE: PersonRole[] = ['taxpayer', 'spouse'];
const chosenPerson = (row: { owner?: unknown }): PersonRole | null => (row.owner === 'spouse' || row.owner === 'taxpayer' ? row.owner : null);
/** The id the federal engine gives the line 8a item it figures from the losses entered by year, which name no person. */
const FIGURED_NET_OPERATING_LOSS_ID = -1;

export function typedAmountsOfEachSpouse(ctx: StateContext): TypedAmountsOfEachSpouse {
  const income = { taxpayer: 0, spouse: 0 };
  const adjustments = { taxpayer: 0, spouse: 0 };
  const netOperatingLoss = { taxpayer: 0, spouse: 0 };
  const withoutPerson: string[] = [];
  const result = { income, adjustments, netOperatingLoss, withoutPerson };
  if (ctx.input.filingStatus !== 'married_joint') return result;
  const other = ctx.input.otherIncome || {} as Partial<NonNullable<StateContext['input']['otherIncome']>>;
  const typedAdjustments = ctx.input.adjustments || {} as Partial<NonNullable<StateContext['input']['adjustments']>>;
  const put = (totals: Record<PersonRole, number>, who: PersonRole | null, line: string, amount: number) => {
    if (!amount) return;
    if (who) totals[who] += amount;
    else withoutPerson.push(`line ${line} $${Math.round(Math.abs(amount)).toLocaleString('en-US')}`);
  };

  // Line 8. Form 8889 replaces a typed line 8f; lines 8t and 8u also in box 1 of a W-2 are in that person's wages already.
  const form8889 = ctx.federal.form8889PartsIIAndIII || [];
  const items = other.otherIncomeItems || [];
  items.forEach(item => {
    if ((item.line === '8f' && form8889.length) || item.reportedInW2Box1) return;
    const amount = num(scheduleOneOtherIncome([item], true).byLine[item.line]);
    const who = chosenPerson(item);
    if (item.id === FIGURED_NET_OPERATING_LOSS_ID && !who) return;
    put(income, who, item.line, amount);
    if (item.line === '8a' && who) netOperatingLoss[who] -= amount;
  });
  form8889.forEach(f => { income[f.owner] += f.income; });
  const medicalSavings = medicalSavingsAccountIncomeOfEachSpouse(ctx);
  const medicaid = medicaidWaiverLines(PEOPLE.map(who => ({ who, info: who === 'spouse' ? ctx.input.spouse : ctx.input.taxpayer })));
  PEOPLE.forEach(who => { income[who] += medicalSavings[who] + medicaid.line1dBy[who] - medicaid.line8sBy[who]; });

  // Form 1040 lines 1b and 1h; Schedule 1 lines 2a and 19a.
  (other.wageLineItems || []).forEach(item => { const t = wageLineTotals([item], true); put(income, chosenPerson(item), item.line, t.line1b + t.line1h); });
  if (other.alimonyReceivedAgreements) other.alimonyReceivedAgreements.forEach(row => put(income, chosenPerson(row), '2a', alimonyUnderAgreements([row], false).amount));
  else put(income, null, '2a', pos(other.alimonyReceived));
  if (typedAdjustments.alimonyPaidAgreements) typedAdjustments.alimonyPaidAgreements.forEach(row => put(adjustments, chosenPerson(row), '19a', alimonyUnderAgreements([row], true).amount));
  else put(adjustments, null, '19a', pos(typedAdjustments.alimonyPaid));

  // Line 24: the typed items by person; jury duty pay given to an employer (24a) follows line 8h, and the medals of line
  // 24c follow line 8m.
  (typedAdjustments.otherAdjustmentItems || []).forEach(item => put(adjustments, chosenPerson(item), item.line, num(scheduleOneOtherAdjustments([item])[item.line])));
  const federalAdjustments = ctx.federal.schedule1AdjustmentLines || {};
  ([['24a', '8h'], ['24c', '8m']] as const).forEach(([adjustmentLine, incomeLine]) => {
    const adjustment = pos(federalAdjustments[adjustmentLine]);
    if (!adjustment) return;
    const rows = items.filter(item => item.line === incomeLine && pos(item.amount));
    const total = rows.reduce((t, item) => t + pos(item.amount), 0);
    if (!total) { put(adjustments, null, adjustmentLine, adjustment); return; }
    rows.forEach(item => { const who = chosenPerson(item); if (who) adjustments[who] += adjustment * pos(item.amount) / total; });
  });
  return result;
}

/** The note for amounts with no person chosen; `howTheyCount` ends the sentence "... are ". */
export function noteForTypedAmountsWithoutPerson(typed: TypedAmountsOfEachSpouse, howTheyCount: string): string[] {
  if (!typed.withoutPerson.length) return [];
  return [`Amounts typed on your federal return with no person chosen (${typed.withoutPerson.join(', ')}) are ${howTheyCount}. Choose whose each one is beside the amount: income of your spouse can change this state's tax.`];
}
