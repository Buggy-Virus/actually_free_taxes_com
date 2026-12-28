/**
 * The businesses of a return for the local taxes on net profits and for state lines that ask for business income.
 *
 * A business entered as a Schedule C is in `federal.scheduleC`. A Form 1099-NEC or 1099-K linked to no business (the
 * only way before businesses could be entered) is profit on Schedule 1 line 3 without a Schedule C of its own: the one
 * typed total of business expenses is taken from those forms in entry order. A rule that reads only `federal.scheduleC`
 * misses that profit.
 */
import { form1099KBusinessPart } from '../income-docs.js';
import type { PersonRole } from '../types.js';
import { num, pos, r2 } from './common.js';
import type { StateContext } from './types.js';

export interface BusinessNetProfit {
  /** The item as in `incomeAssignments`: 'business:<id>' or, for a form linked to no business, 'source:<id>'. */
  ref: string;
  owner: PersonRole;
  netProfit: number;
  /** Schedule C line 3, gross receipts less returns. */
  receipts: number;
  /** Schedule C lines 3 and 6 together. */
  grossReceipts: number;
}

/** One Form 1099-NEC or 1099-K linked to no business, or one farm total typed as one amount. */
interface TypedBusinessAmount {
  type: '1099-NEC' | '1099-K' | 'Schedule F';
  sourceId: number;
  owner: PersonRole;
  gross: number;
  /** After its part of the typed business expenses, not below zero. */
  netProfit: number;
}

/** The amounts the typed business expenses are taken from, in entry order, as the federal return figures them. */
function typedBusinessAmounts(ctx: Pick<StateContext, 'input' | 'federal'>): TypedBusinessAmount[] {
  const businessIds = new Set((ctx.input.otherIncome?.scheduleCBusinesses || []).map(b => Number(b.id)));
  const amounts: TypedBusinessAmount[] = [];
  let expensesLeft = pos(ctx.input.otherIncome?.scheduleCExpenses);
  (ctx.input.otherIncome?.sources || []).forEach(source => {
    if (source.type !== '1099-NEC' && source.type !== '1099-K' && source.type !== 'Schedule F') return;
    const isLinked = source.businessId !== undefined && source.businessId !== '' && businessIds.has(Number(source.businessId));
    // The typed farm total is not used once the farm is entered by line.
    if (source.type === 'Schedule F' ? !!ctx.federal.scheduleF : isLinked) return;
    const gross = source.type === '1099-K' ? form1099KBusinessPart(source).business : num(source.amount);
    const expenses = Math.min(Math.max(0, gross), expensesLeft);
    expensesLeft -= expenses;
    amounts.push({ type: source.type, sourceId: source.id, owner: source.owner === 'spouse' ? 'spouse' : 'taxpayer', gross, netProfit: r2(Math.max(0, gross - expenses)) });
  });
  return amounts;
}

/** The profit of each farm total typed as one amount, by the id of its income document, after the typed business expenses. */
export function typedFarmNetProfits(ctx: Pick<StateContext, 'input' | 'federal'>): { sourceId: number; owner: PersonRole; netProfit: number }[] {
  return typedBusinessAmounts(ctx).filter(a => a.type === 'Schedule F').map(({ sourceId, owner, netProfit }) => ({ sourceId, owner, netProfit }));
}

/** Every business but a statutory employee's (that income is wages), of one person or of both. */
export function businessNetProfits(ctx: Pick<StateContext, 'input' | 'federal'>, owner?: PersonRole): BusinessNetProfit[] {
  const personOf = (row: { owner?: PersonRole | string }): PersonRole => (row.owner === 'spouse' ? 'spouse' : 'taxpayer');
  const businesses: BusinessNetProfit[] = (ctx.federal.scheduleC || []).filter(b => !b.statutoryEmployee).map(b => ({
    ref: `business:${b.id}`, owner: personOf(b), netProfit: num(b.netProfit), receipts: num(b.lines?.['3']), grossReceipts: num(b.lines?.['3']) + num(b.lines?.['6']),
  }));
  typedBusinessAmounts(ctx).filter(a => a.type !== 'Schedule F').forEach(a => {
    businesses.push({ ref: `source:${a.sourceId}`, owner: a.owner, netProfit: a.netProfit, receipts: a.gross, grossReceipts: a.gross });
  });
  return businesses.filter(b => !owner || b.owner === owner);
}
