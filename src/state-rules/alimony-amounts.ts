/**
 * Alimony for the state and local rules, from one place: the federal lines (Schedule 1 lines 2a and 19a), and the
 * agreement rows the federal return does not count.
 *
 * The screen keeps alimony as one row for each agreement (`alimonyReceivedAgreements`, `alimonyPaidAgreements`) and sets
 * the older single amounts `alimonyReceived` and `alimonyPaid` to 0; a return saved before the rows has only the single
 * amount. State and local rules must not read any of these fields themselves: they would miss one of the two.
 *
 * The federal lines count only agreements entered into before 2019 and not changed since to say that alimony is not
 * income to the recipient. Most states follow them. Arkansas, California, New Jersey, New York and Pennsylvania have rules
 * of their own, so the rows left out federally are here too, by the reason.
 */
import { alimonyUnderAgreements } from '../schedule1-other-lines.js';
import type { PersonRole } from '../types.js';
import { chosenPerson, lineAndDollars } from './adjustments-of-each-spouse.js';
import { pos } from './common.js';
import type { StateContext } from './types.js';

export interface AlimonyAmounts {
  /** Schedule 1 line 2a (received) or 19a (paid). */
  onFederalReturn: number;
  /** The federal amount by person. An amount with no person chosen is the taxpayer's, and in `withoutPerson`. */
  onFederalReturnBy: Record<PersonRole, number>;
  /** Not on the federal return: agreements entered into after December 31, 2018. */
  underLaterAgreementsBy: Record<PersonRole, number>;
  /** Not on the federal return: agreements changed after 2018 to say that alimony is not income to the recipient. */
  underAgreementsChangedToExcludeBy: Record<PersonRole, number>;
  /** The part of `underLaterAgreementsBy` under agreements entered into after December 31, 2025 (California follows the federal rule for these). */
  underAgreementsAfter2025: number;
  /** Joint return: line and dollars of the federal amount with no person chosen; for noteForTypedAmountsWithoutPerson. */
  withoutPerson: string[];
}

function alimonyAmounts(ctx: Pick<StateContext, 'input' | 'federal'>, paid: boolean): AlimonyAmounts {
  const line = paid ? '19a' : '2a';
  const onFederalReturn = pos((paid ? ctx.federal.schedule1AdjustmentLines : ctx.federal.schedule1Lines)?.[line]);
  const joint = ctx.input.filingStatus === 'married_joint';
  const rows = (paid ? ctx.input.adjustments?.alimonyPaidAgreements : ctx.input.otherIncome?.alimonyReceivedAgreements) || [];
  const out: AlimonyAmounts = {
    onFederalReturn,
    onFederalReturnBy: { taxpayer: 0, spouse: 0 },
    underLaterAgreementsBy: { taxpayer: 0, spouse: 0 },
    underAgreementsChangedToExcludeBy: { taxpayer: 0, spouse: 0 },
    underAgreementsAfter2025: 0,
    withoutPerson: [],
  };
  let withPerson = 0;
  // A spouse's row counts only on a joint return, as on the federal return.
  rows.filter(row => joint || row.owner !== 'spouse').forEach(row => {
    const who: PersonRole = row.owner === 'spouse' ? 'spouse' : 'taxpayer';
    const countedFederally = alimonyUnderAgreements([row], paid).amount;
    if (countedFederally > 0) {
      if (who === 'spouse') out.onFederalReturnBy.spouse += countedFederally;
      if (chosenPerson(row)) withPerson += countedFederally;
    } else if (row.modifiedToExcludeFromIncome) out.underAgreementsChangedToExcludeBy[who] += pos(row.amount);
    else {
      out.underLaterAgreementsBy[who] += pos(row.amount);
      if (String(row.agreementDate || '').trim().slice(0, 10) > '2025-12-31') out.underAgreementsAfter2025 += pos(row.amount);
    }
  });
  out.onFederalReturnBy.taxpayer = Math.max(0, onFederalReturn - out.onFederalReturnBy.spouse);
  if (joint && onFederalReturn - withPerson >= 0.5) out.withoutPerson.push(lineAndDollars(line, onFederalReturn - withPerson));
  return out;
}

export const alimonyReceivedAmounts = (ctx: Pick<StateContext, 'input' | 'federal'>): AlimonyAmounts => alimonyAmounts(ctx, false);
export const alimonyPaidAmounts = (ctx: Pick<StateContext, 'input' | 'federal'>): AlimonyAmounts => alimonyAmounts(ctx, true);

/** All alimony of both people under agreements the federal return does not count. */
export const alimonyNotOnFederalReturn = (amounts: AlimonyAmounts): number => (
  (['taxpayer', 'spouse'] as PersonRole[]).reduce((t, who) => t + amounts.underLaterAgreementsBy[who] + amounts.underAgreementsChangedToExcludeBy[who], 0));

/**
 * A state whose own panel also asks for alimony that is not on the federal return: the agreement rows left out federally,
 * or the amount typed on the panel (kept from before the rows, or entered twice), whichever is larger, never both.
 */
export function alimonyNotOnFederalReturnOrTyped(amounts: AlimonyAmounts, typedOnStatePanel: unknown, what: string, underAgreements = alimonyNotOnFederalReturn(amounts)): { amount: number; notes: string[] } {
  const typed = pos(typedOnStatePanel);
  const dollars = (amount: number) => `$${Math.round(amount).toLocaleString('en-US')}`;
  return {
    amount: Math.max(underAgreements, typed),
    notes: underAgreements > 0 && typed > 0
      ? [`${what}: ${dollars(underAgreements)} is entered under agreements on the federal alimony panel and ${dollars(typed)} on the state panel. Only the larger is counted, in case they are the same alimony. Enter every agreement on the federal panel and clear the state amount.`] : [],
  };
}
