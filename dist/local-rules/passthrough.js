import { r2 } from '../state-rules/common.js';
/** The box 19 amounts a passthrough regime claims. */
function claimed(ctx, spec) {
    const docs = ctx.documents.filter(d => d.localTaxWithheld > 0 && spec.claims(d, ctx));
    return { amount: r2(docs.reduce((s, d) => s + d.localTaxWithheld, 0)), docs };
}
/** A local module that copies the regime's W-2 box 19 amounts as its liability and payment (not figured). */
export function passthroughModule(spec) {
    const years = {};
    spec.years.forEach(y => { years[y] = { sources: [] }; });
    return {
        regime: spec.regime,
        id: spec.id,
        state: spec.state,
        name: spec.name,
        form: spec.form,
        filedWith: 'own_return',
        localities: [],
        years,
        applies(ctx) {
            const sr = ctx.stateReturn;
            if (!sr || sr.supported === false || sr.engine !== 'module')
                return false;
            if (spec.when && !spec.when(ctx))
                return false;
            return claimed(ctx, spec).amount > 0;
        },
        compute(ctx) {
            const wh = claimed(ctx, spec);
            const names = Array.from(new Set(wh.docs.map(d => d.localityName).filter(Boolean)));
            return {
                locality: '',
                localityName: names.join(', '),
                residentStatus: ctx.stateReturn?.residentStatus === 'non_resident' ? 'non_resident' : ctx.stateReturn?.residentStatus === 'part_year' ? 'part_year' : 'resident',
                base: { label: 'Not figured: W-2 box 19 copied as the tax', amount: 0 },
                taxBeforeCredits: wh.amount,
                credits: [],
                otherTaxes: [],
                payments: [{ id: 'withholding', line: 'box 19', label: `${spec.name} withheld (W-2 box 19)`, amount: wh.amount, sourceIds: wh.docs.map(d => d.sourceId) }],
                lines: { withheld: wh.amount },
                steps: [{ line: '', label: `${spec.name} withheld (W-2 box 19), shown as the tax`, amount: wh.amount, sourceIds: wh.docs.map(d => d.sourceId) }],
                notes: [`${spec.name} is not figured yet: ${spec.why} The amount withheld (W-2 box 19${names.length ? `, box 20 ${names.join(', ')}` : ''}) is shown as the tax, so this return neither refunds nor asks for anything.`],
            };
        },
        panels: [],
    };
}
