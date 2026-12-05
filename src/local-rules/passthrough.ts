/**
 * Local framework (WP-L2): a regime the app does not figure yet, in a state where another regime is figured.
 *
 * A state with local modules gets no W-2 box 19 passthrough on its state return (src/tax-engine.ts), so every box 19
 * amount must be accounted for by a local module. When a package figures one regime of a state (Ohio school district
 * tax) but not another (Ohio municipal tax), the other is registered with `passthroughModule`: it claims the box 19
 * amounts the regime's own W-2 box 20 names, and shows them as both the liability and the payment, exactly as the old
 * state-return passthrough did (net zero, and the summary's local totals unchanged), with a note that the tax is not
 * figured. Box 20 is used only to say which tax a box 19 amount paid.
 */
import type { TaxYear } from '../types.js';
import { r2 } from '../state-rules/common.js';
import type { StateDocument } from '../state-rules/types.js';
import type { LocalContext, LocalModule, LocalYearRulesBase } from './types.js';

export interface PassthroughSpec {
  regime: string;
  id: string;
  state: string;
  name: string;
  form: string;
  years: TaxYear[];
  /**
   * True for the documents whose box 19 this regime claims (from the box 20 name). WP-L3: `ctx` lets a regime leave a
   * blank box 20 to a figured regime of the same state that claims it from the residence or work answers.
   */
  claims(d: StateDocument, ctx: LocalContext): boolean;
  /** Why the tax is not figured (the registry gap, in a sentence). */
  why: string;
  /** Which state returns carry it (default: any module return of the state). */
  when?(ctx: LocalContext): boolean;
}

/** The box 19 amounts a passthrough regime claims. */
function claimed(ctx: LocalContext, spec: PassthroughSpec): { amount: number; docs: StateDocument[] } {
  const docs = ctx.documents.filter(d => d.localTaxWithheld > 0 && spec.claims(d, ctx));
  return { amount: r2(docs.reduce((s, d) => s + d.localTaxWithheld, 0)), docs };
}

/** A local module that copies the regime's W-2 box 19 amounts as its liability and payment (not figured). */
export function passthroughModule(spec: PassthroughSpec): LocalModule {
  const years: Partial<Record<TaxYear, LocalYearRulesBase>> = {};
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
      if (!sr || sr.supported === false || sr.engine !== 'module') return false;
      if (spec.when && !spec.when(ctx)) return false;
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
