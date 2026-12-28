/**
 * The businesses of a return for the local taxes on net profits and for state lines that ask for business income.
 *
 * A business entered as a Schedule C is in `federal.scheduleC`. A Form 1099-NEC or 1099-K linked to no business (the
 * only way before businesses could be entered) is profit on Schedule 1 line 3 without a Schedule C of its own: the one
 * typed total of business expenses is taken from those forms in entry order. A rule that reads only `federal.scheduleC`
 * misses that profit.
 */
import { form1099KBusinessPart } from '../income-docs.js';
import { num, pos, r2 } from './common.js';
/** Every business but a statutory employee's (that income is wages), of one person or of both. */
export function businessNetProfits(ctx, owner) {
    const personOf = (row) => (row.owner === 'spouse' ? 'spouse' : 'taxpayer');
    const businesses = (ctx.federal.scheduleC || []).filter(b => !b.statutoryEmployee).map(b => ({
        ref: `business:${b.id}`, owner: personOf(b), netProfit: num(b.netProfit), receipts: num(b.lines?.['3']), grossReceipts: num(b.lines?.['3']) + num(b.lines?.['6']),
    }));
    // As the federal return figures them, farm totals typed as one amount included in the order.
    const businessIds = new Set((ctx.input.otherIncome?.scheduleCBusinesses || []).map(b => Number(b.id)));
    let expensesLeft = pos(ctx.input.otherIncome?.scheduleCExpenses);
    (ctx.input.otherIncome?.sources || []).forEach(source => {
        const isBusinessForm = source.type === '1099-NEC' || source.type === '1099-K';
        const isLinked = source.businessId !== undefined && source.businessId !== '' && businessIds.has(Number(source.businessId));
        if (isBusinessForm ? isLinked : source.type !== 'Schedule F' || !!ctx.federal.scheduleF)
            return;
        const gross = source.type === '1099-K' ? form1099KBusinessPart(source).business : num(source.amount);
        const expenses = Math.min(Math.max(0, gross), expensesLeft);
        expensesLeft -= expenses;
        if (!isBusinessForm)
            return;
        businesses.push({ ref: `source:${source.id}`, owner: personOf(source), netProfit: r2(Math.max(0, gross - expenses)), receipts: gross, grossReceipts: gross });
    });
    return businesses.filter(b => !owner || b.owner === owner);
}
