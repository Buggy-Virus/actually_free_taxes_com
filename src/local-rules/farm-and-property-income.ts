/**
 * Farm profit (Schedule F) and gains on business property (Form 4797) for the local taxes on business income (WP-F8).
 *
 * Each module decides from its own form which part it takes (the ordinary part, or the whole gain with the part that is
 * long-term capital gain) and whether a farm outside the locality counts. A farm is never taken to be inside a locality:
 * the modules ask.
 *
 * Panels saved before these amounts were read may have them inside a typed "other business income" amount. So a typed
 * amount wins until the filer answers `farmAndGainsInTypedAmount`.
 */
import type { PersonRole } from '../types.js';
import { form4797Amounts, num, pos, r2 } from '../state-rules/common.js';
import type { LocalContext } from './types.js';

type PanelField = { key: string; label: string; kind: 'select'; options: [string, string][] };

const ownerOf = (row: { owner?: PersonRole | string }): PersonRole => (row.owner === 'spouse' ? 'spouse' : 'taxpayer');

/** Schedule F line 34 of a person's farms, or of both spouses' (the typed total when no farm is entered by line). */
export function farmNetProfit(ctx: LocalContext, owner?: PersonRole): number {
  const byLine = ctx.federal.scheduleF;
  if (byLine) return r2(byLine.filter(f => !owner || f.owner === owner).reduce((sum, f) => sum + num(f.netProfit), 0));
  return r2((ctx.input.otherIncome?.sources || []).filter(s => s.type === 'Schedule F' && (!owner || ownerOf(s) === owner)).reduce((sum, s) => sum + num(s.amount), 0));
}

/** Schedule F line 9, gross farm income (a typed farm total has only its profit). */
export function farmGrossIncome(ctx: LocalContext, owner?: PersonRole): number {
  const byLine = ctx.federal.scheduleF;
  if (byLine) return r2(byLine.filter(f => !owner || f.owner === owner).reduce((sum, f) => sum + pos(f.lines['9']), 0));
  return pos(farmNetProfit(ctx, owner));
}

/** Gain or loss on property of one kind of activity on Form 4797, casualties included. */
export function propertyGain(ctx: LocalContext, activity: 'business' | 'farm' | 'rental', owner?: PersonRole): { ordinary: number; capital: number; wholeGain: number } {
  return form4797Amounts(ctx.input, ctx.federal, { activity, ...(owner ? { owner } : {}) });
}

/** The part of `propertyGain(...).wholeGain` from sales of land and buildings. */
export function realPropertyGain(ctx: LocalContext, activity: 'business' | 'farm', owner?: PersonRole): number {
  const owned = new Set([
    ...(ctx.input.otherIncome?.scheduleCBusinesses || []).filter(b => !owner || ownerOf(b) === owner).map(b => `business:${b.id}`),
    ...(ctx.input.otherIncome?.scheduleFFarms || []).filter(f => !owner || ownerOf(f) === owner).map(f => `farm:${f.id}`),
  ]);
  return r2((ctx.federal.form4797?.sales || [])
    .filter(s => s.usedIn.startsWith(`${activity}:`) && owned.has(s.usedIn) && (s.propertyType === 'section1250' || s.propertyType === 'land'))
    .reduce((sum, s) => sum + s.section1231Amount + s.ordinaryRecapture + s.ordinaryGainOrLoss, 0));
}

/** The panel question that says whether a typed amount already holds the farm profit and the property gains. */
export const farmAndGainsInTypedAmountField = (typedAmountName: string): PanelField => ({
  key: 'farmAndGainsInTypedAmount', kind: 'select',
  label: `Are farm profit (Schedule F) and gains on business property (Form 4797) already in the ${typedAmountName}?`,
  options: [['', 'Not answered'], ['no', 'No: add them from my federal return'], ['yes', 'Yes: do not add them']],
});

/** Whether the federal farm profit and property gains are added beside a typed amount. */
export function addsFarmAndPropertyGains(typedAmount: number, answer: unknown): boolean {
  if (answer === 'no') return true;
  return answer !== 'yes' && !typedAmount;
}

/** The note when a typed amount is used instead of the federal farm profit and property gains. */
export const typedAmountUsedNote = (typedAmount: number, amountLeftOut: number): string =>
  `Farm profit and gains on business property on your federal return (${amountLeftOut.toLocaleString('en-US')}) are not added, because you typed ${typedAmount.toLocaleString('en-US')} of other business income, which may already include them. Answer the question beside that amount: "No" adds them.`;

/** A sale on Form 4797 that is not linked to a business, farm or rental property is left out: the note that says so. */
export function unlinkedSaleNotes(ctx: LocalContext): string[] {
  const unlinked = (ctx.federal.form4797?.sales || []).filter(s => !s.usedIn);
  return unlinked.length ? [`Not linked to a business, farm or rental property, so not counted here: ${unlinked.map(s => s.description).join(', ')} (Form 4797). Link the sale if it was business property.`] : [];
}
