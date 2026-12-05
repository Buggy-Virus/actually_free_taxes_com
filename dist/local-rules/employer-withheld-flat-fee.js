import { pos, r2 } from '../state-rules/common.js';
const panelRows = (ctx, key) => ctx.panels.find(p => p.itemKey === key)?.rows || [];
const entered = (v) => v !== undefined && v !== null && String(v).trim() !== '';
const money = (n) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const cityKey = (v) => String(v || '').trim().toUpperCase();
/** A local module for a flat fee withheld by employers (see the file header). */
export function employerWithheldFlatFeeModule(spec) {
    const selfEmployedKey = `${spec.panelPrefix}-self-employed`;
    const refundKey = `${spec.panelPrefix}-refund`;
    const feeDocs = (ctx) => ctx.documents.filter(d => d.localTaxWithheld > 0);
    const rulesOf = (ctx) => spec.years[ctx.year];
    const amountPerPeriod = (ctx, row) => {
        if (entered(row.amountPerPeriod))
            return pos(row.amountPerPeriod);
        return rulesOf(ctx)?.selfEmployedAmountByCity[cityKey(row.city)] || 0;
    };
    const selfEmployedRows = (ctx) => panelRows(ctx, selfEmployedKey).filter(r => pos(r.periods) > 0);
    const refundRows = (ctx) => spec.refund ? panelRows(ctx, refundKey).filter(r => pos(r.amount) > 0) : [];
    function compute(ctx) {
        const rules = rulesOf(ctx);
        const lines = {};
        const steps = [];
        const notes = [];
        const docs = feeDocs(ctx);
        let withheld = 0;
        docs.forEach((d, i) => {
            lines[`J${i + 1}-withheld`] = r2(d.localTaxWithheld);
            withheld += d.localTaxWithheld;
            steps.push({ line: `J${i + 1}`, label: `${d.localityName || 'city not named in box 20'}: ${spec.name} withheld (final)`, amount: r2(d.localTaxWithheld), sourceIds: [d.sourceId] });
        });
        withheld = r2(withheld);
        let selfEmployedFee = 0;
        let prepaid = 0;
        const missingAmount = [];
        selfEmployedRows(ctx).forEach((row, i) => {
            const n = i + 1;
            const city = String(row.city || '').trim() || 'city not named';
            const perPeriod = amountPerPeriod(ctx, row);
            if (!perPeriod)
                missingAmount.push(city);
            lines[`S${n}-periods`] = pos(row.periods);
            lines[`S${n}-amount-per-${spec.periodWord}`] = perPeriod;
            lines[`S${n}-fee`] = r2(pos(row.periods) * perPeriod);
            lines[`S${n}-paid`] = r2(pos(row.prepayments));
            selfEmployedFee += lines[`S${n}-fee`];
            prepaid += lines[`S${n}-paid`];
            steps.push({ line: `S${n}`, label: `${city}: ${pos(row.periods)} ${spec.periodWord}s x ${money(perPeriod)} (self-employed)`, amount: lines[`S${n}-fee`], sourceIds: [] });
        });
        selfEmployedFee = r2(selfEmployedFee);
        prepaid = r2(prepaid);
        let refund = 0;
        refundRows(ctx).forEach((row, i) => {
            const n = i + 1;
            lines[`R${n}-refund`] = r2(Math.min(pos(row.amount), withheld - refund));
            refund += lines[`R${n}-refund`];
            steps.push({ line: `R${n}`, label: `${String(row.city || '').trim() || 'city not named'}: refund claimed of the fee withheld in error`, amount: lines[`R${n}-refund`], sourceIds: [] });
        });
        refund = r2(refund);
        lines.withheld = withheld;
        lines.refund = refund;
        lines['self-employed-fee'] = selfEmployedFee;
        lines.prepayments = prepaid;
        lines.tax = r2(withheld - refund + selfEmployedFee);
        if (withheld > 0)
            notes.push(spec.finalWithholdingNote);
        if (refund > 0 && spec.refund)
            notes.push(spec.refund.note);
        if (selfEmployedFee > 0 || missingAmount.length)
            notes.push(spec.selfEmployedNote);
        if (missingAmount.length)
            notes.push(`Enter the amount per ${spec.periodWord} for ${missingAmount.join(', ')}: it is on the city's own return or page.`);
        const cityNames = Array.from(new Set([...docs.map(d => d.localityName), ...selfEmployedRows(ctx).map(r => String(r.city || '').trim())].filter(Boolean)));
        if (spec.extraNotes)
            notes.push(...spec.extraNotes(ctx, cityNames));
        if (rules.carriedFrom)
            notes.push(`No ${ctx.year} amounts are published separately: the ${rules.carriedFrom} amounts are used. Check the city's page.`);
        return {
            locality: '',
            localityName: cityNames.join(', '),
            residentStatus: ctx.stateReturn?.residentStatus === 'non_resident' ? 'non_resident' : ctx.stateReturn?.residentStatus === 'part_year' ? 'part_year' : 'resident',
            formName: selfEmployedFee > 0 ? `${spec.form}: the city's return for the self-employed`
                : refund > 0 ? `${spec.form}: refund claim` : 'No return: employer withholding is final',
            base: { label: `${spec.periodWord === 'month' ? 'Months' : 'Weeks'} worked in the city (self-employed)`, amount: selfEmployedRows(ctx).reduce((s, r) => s + pos(r.periods), 0) },
            taxBeforeCredits: lines.tax,
            credits: [],
            otherTaxes: [],
            payments: [
                ...(withheld > 0 ? [{ id: 'withholding', line: 'box 19', label: `${spec.name} withheld (W-2 box 19)`, amount: withheld, sourceIds: docs.map(d => d.sourceId) }] : []),
                ...(prepaid > 0 ? [{ id: 'prepayments', line: 'paid', label: 'Paid to the city during the year (self-employed)', amount: prepaid }] : []),
            ],
            lines,
            steps,
            notes,
        };
    }
    const panels = [{
            key: selfEmployedKey, section: 'credits', title: `${spec.name}: self-employed`,
            officialTitle: `${spec.name} return (self-employed)`,
            shortExplanation: spec.selfEmployedExplanation,
            ratingKey: 'credits-other-dependents', size: 'lg', repeatable: true, addLabel: 'Add a city',
            fields: [
                { key: 'city', label: 'City', kind: 'text' },
                { key: 'periods', label: `${spec.periodWord === 'month' ? 'Months' : 'Weeks'} you worked in the city`, kind: 'number' },
                { key: 'amountPerPeriod', label: `Amount per ${spec.periodWord} (blank = the city's amount, where known)`, kind: 'money' },
                { key: 'prepayments', label: 'Already paid to the city for the year', kind: 'money' },
            ],
        }];
    if (spec.refund) {
        panels.push({
            key: refundKey, section: 'credits', title: `${spec.name}: withheld in error`,
            officialTitle: `${spec.name} refund claim`,
            shortExplanation: spec.refund.explanation,
            ratingKey: 'credits-other-dependents', size: 'lg', repeatable: true, addLabel: 'Add a claim',
            fields: [
                { key: 'city', label: 'City', kind: 'text' },
                { key: 'amount', label: 'Fee withheld in error (refund claimed)', kind: 'money' },
            ],
        });
    }
    return {
        regime: spec.regime,
        id: spec.id,
        state: spec.state,
        name: spec.name,
        form: spec.form,
        filedWith: 'own_return',
        localities: [],
        years: spec.years,
        applies(ctx) {
            const sr = ctx.stateReturn;
            if (!sr || sr.supported === false || sr.engine !== 'module')
                return false;
            if (!rulesOf(ctx))
                return false;
            return feeDocs(ctx).length > 0 || selfEmployedRows(ctx).length > 0;
        },
        compute,
        panels,
    };
}
/** Whether a box 20 name or typed city is the given city (upper case, spaces ignored). */
export const isCity = (name, city) => cityKey(name).replace(/\s+/g, '').includes(city.replace(/\s+/g, ''));
