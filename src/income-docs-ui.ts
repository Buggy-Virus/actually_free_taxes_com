/**
 * Inputs for the income documents of WP-F4 that do not fit the generic one-amount panels: W-2 box 14 amounts, the
 * box-level fields of each 1099, Form 8949 sales, Schedule C businesses and Form 1098 statements. The rules are in
 * src/income-docs.ts.
 */
import { IncomeSource, IncomeSourceType, W2Box14Item, W2Box14Kind, W2Data } from './types.js';
import { W2_BOX12_CODES, w2Box12Entries } from './income-docs.js';

const esc = (v: unknown): string => String(v ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

const BOX14_KINDS: [W2Box14Kind, string][] = [
  ['other', 'Other (no effect on the federal return)'],
  ['rrta_compensation', 'Railroad: RRTA compensation and tips'],
  ['rrta_tier1', 'Railroad: Tier 1 RRTA tax'],
  ['rrta_medicare', 'Railroad: Medicare tax on RRTA compensation'],
  ['rrta_additional_medicare', 'Railroad: Additional Medicare Tax withheld on RRTA compensation'],
  ['state_benefit_fund', 'State disability or family leave contribution (e.g. CA SDI)'],
  ['qualified_overtime', 'Qualified overtime compensation (2025)'],
  ['qualified_tips', 'Qualified tips (2025)'],
];

/** The box 14 amounts editor and a line on what each box 12 code entered does, shown under a W-2. */
export function renderW2Box14Items(w2: W2Data): string {
  const items = w2.box14Items || [];
  const rows = items.map((it, i) => `
    <div class="w2-extra-row" data-box14-row="${w2.id}-${i}">
      <input type="text" class="w2-input" style="padding-left:0.5rem;max-width:180px" placeholder="Label as printed" value="${esc(it.label)}" data-box14-w2="${w2.id}" data-box14-index="${i}" data-box14-field="label">
      <div class="w2-input-wrapper" style="max-width:140px"><span class="currency-symbol">$</span><input type="number" step="any" class="w2-input" value="${Number(it.amount) || 0}" data-box14-w2="${w2.id}" data-box14-index="${i}" data-box14-field="amount"></div>
      <select class="w2-input" style="max-width:320px" data-box14-w2="${w2.id}" data-box14-index="${i}" data-box14-field="kind">
        ${BOX14_KINDS.map(([k, label]) => `<option value="${k}" ${(it.kind || 'other') === k ? 'selected' : ''}>${esc(label)}</option>`).join('')}
      </select>
      <button type="button" class="btn btn-sm" data-box14-remove="${w2.id}" data-box14-index="${i}" title="Remove">✕</button>
    </div>`).join('');
  const codes = w2Box12Entries(w2).map(e => `${esc(e.code)}: ${esc(W2_BOX12_CODES[e.code] || 'code not recognized; check the W-2 instructions')}`);
  return `
    <div class="w2-extra-section" id="w2-${w2.id}-extras">
      <div class="w2-extra-title">Box 14 amounts that matter for the return</div>
      ${rows || '<div class="w2-extra-hint">None entered. Add railroad (RRTA) amounts or state disability contributions shown in box 14.</div>'}
      <button type="button" class="btn btn-outline btn-sm" data-box14-add="${w2.id}">+ Add box 14 amount</button>
      ${codes.length ? `<div class="w2-extra-hint">Box 12: ${codes.join('; ')}.</div>` : ''}
    </div>`;
}

export function bindW2Box14Items(w2: W2Data, onChange: () => void, rerender: () => void): void {
  document.querySelectorAll<HTMLInputElement | HTMLSelectElement>(`[data-box14-w2="${w2.id}"]`).forEach(el => {
    const i = parseInt(el.dataset.box14Index || '', 10);
    const field = el.dataset.box14Field as keyof W2Box14Item;
    el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', () => {
      const item = (w2.box14Items || [])[i];
      if (!item) return;
      if (field === 'amount') item.amount = Number(el.value) || 0;
      else if (field === 'kind') item.kind = el.value as W2Box14Kind;
      else item.label = el.value;
      onChange();
    });
  });
  document.querySelectorAll<HTMLButtonElement>(`[data-box14-add="${w2.id}"]`).forEach(btn => {
    btn.addEventListener('click', () => {
      (w2.box14Items ??= []).push({ label: '', amount: 0, kind: 'other' });
      rerender();
      onChange();
    });
  });
  document.querySelectorAll<HTMLButtonElement>(`[data-box14-remove="${w2.id}"]`).forEach(btn => {
    btn.addEventListener('click', () => {
      const i = parseInt(btn.dataset.box14Index || '', 10);
      (w2.box14Items || []).splice(i, 1);
      rerender();
      onChange();
    });
  });
}

/** One box of an income document panel, bound through data-src-field like the existing amount field. */
export interface SourceBoxField {
  field: keyof IncomeSource;
  label: string;
  kind: 'money' | 'check' | 'text' | 'select' | 'number' | 'date';
  options?: [string, string][];
  title?: string;
}

/** The label of the main amount field, per document. */
export const SOURCE_AMOUNT_LABEL: Partial<Record<IncomeSourceType, string>> = {
  '1099-INT': 'Box 1 Interest income',
  '1099-DIV': 'Box 1a Total ordinary dividends',
  '1099-R': 'Box 2a Taxable amount',
};

/** The box fields of each document beyond the main amount, the payer and federal withholding (box 4). */
export const SOURCE_BOX_FIELDS: Partial<Record<IncomeSourceType, SourceBoxField[]>> = {
  '1099-R': [
    { field: 'grossDistribution', label: 'Box 1 Gross distribution', kind: 'money' },
    { field: 'taxableNotDetermined', label: 'Box 2b Taxable amount not determined', kind: 'check' },
    { field: 'employeeContributions', label: 'Box 5 Employee contributions', kind: 'money' },
    { field: 'distributionCode', label: 'Box 7 Distribution code(s)', kind: 'text', title: 'For example 7 (normal), 1 (early, no exception), 2, 3, 4, G (direct rollover), Q (qualified Roth), T.' },
    { field: 'iraSepSimple', label: 'Box 7 IRA/SEP/SIMPLE checked', kind: 'check' },
    { field: 'rolledOver', label: 'Amount you rolled over within 60 days', kind: 'money' },
    { field: 'qcdAmount', label: 'Paid directly to charity (QCD, age 70 1/2+)', kind: 'money' },
    { field: 'rothFiveYearMet', label: 'Code T: Roth IRA funded at least 5 years before this year', kind: 'check' },
    { field: 'costInPlan', label: 'Simplified Method: your cost in the plan (box 9b)', kind: 'money', title: 'Only for a pension or annuity with after-tax contributions when box 2a is blank.' },
    { field: 'annuityStartDate', label: 'Simplified Method: annuity starting date', kind: 'date' },
    { field: 'ageAtAnnuityStart', label: 'Simplified Method: age at annuity start', kind: 'number' },
    { field: 'combinedAgesAtAnnuityStart', label: 'Simplified Method: combined ages (joint and survivor)', kind: 'number' },
    { field: 'monthsPaid', label: 'Simplified Method: months paid this year', kind: 'number' },
    { field: 'previouslyRecovered', label: 'Simplified Method: recovered tax free in earlier years', kind: 'money' },
  ],
  '1099-DIV': [
    { field: 'capitalGainDistributions', label: 'Box 2a Total capital gain distributions', kind: 'money' },
    { field: 'unrecaptured1250Distributions', label: 'Box 2b Unrecaptured sec. 1250 gain', kind: 'money' },
    { field: 'section1202Gain', label: 'Box 2c Section 1202 gain', kind: 'money' },
    { field: 'collectiblesDistributions', label: 'Box 2d Collectibles (28%) gain', kind: 'money' },
    { field: 'nondividendDistributions', label: 'Box 3 Nondividend distributions', kind: 'money', title: 'A return of capital: it lowers your basis and is not income until the basis is used up.' },
    { field: 'section199aDividends', label: 'Box 5 Section 199A dividends', kind: 'money' },
    { field: 'foreignTaxPaid', label: 'Box 7 Foreign tax paid', kind: 'money' },
    { field: 'exemptInterestDividends', label: 'Box 12 Exempt-interest dividends', kind: 'money' },
    { field: 'privateActivityBondInterest', label: 'Box 13 Private activity bond interest dividends', kind: 'money' },
    { field: 'nomineeAmount', label: 'Part that belongs to someone else (nominee)', kind: 'money' },
  ],
  '1099-INT': [
    { field: 'earlyWithdrawalPenalty', label: 'Box 2 Early withdrawal penalty', kind: 'money' },
    { field: 'treasuryInterest', label: 'Box 3 U.S. savings bond / Treasury interest', kind: 'money' },
    { field: 'foreignTaxPaid', label: 'Box 6 Foreign tax paid', kind: 'money' },
    { field: 'taxExemptInterest', label: 'Box 8 Tax-exempt interest', kind: 'money' },
    { field: 'privateActivityBondInterest', label: 'Box 9 Private activity bond interest', kind: 'money' },
    { field: 'marketDiscount', label: 'Box 10 Market discount', kind: 'money' },
    { field: 'bondPremium', label: 'Box 11 Bond premium', kind: 'money' },
    { field: 'treasuryBondPremium', label: 'Box 12 Bond premium (Treasury)', kind: 'money' },
    { field: 'taxExemptBondPremium', label: 'Box 13 Bond premium (tax-exempt)', kind: 'money' },
    { field: 'accruedInterestPaid', label: 'Accrued interest you paid (bond bought between interest dates)', kind: 'money' },
    { field: 'nomineeAmount', label: 'Part that belongs to someone else (nominee)', kind: 'money' },
  ],
};

/** HTML for the box fields of a document panel. */
export function renderSourceBoxFields(src: IncomeSource): string {
  const fields = SOURCE_BOX_FIELDS[src.type] || [];
  return fields.map(f => {
    const v = (src as unknown as Record<string, unknown>)[String(f.field)];
    const attrs = `data-src-id="${src.id}" data-src-field="${String(f.field)}"`;
    const title = f.title ? ` title="${esc(f.title)}"` : '';
    if (f.kind === 'check') {
      return `<div${title}><label class="panel-input-label" style="display:flex;align-items:center;gap:0.4rem;"><input type="checkbox" ${attrs} ${v ? 'checked' : ''}><span>${esc(f.label)}</span></label></div>`;
    }
    if (f.kind === 'select') {
      const opts = (f.options || []).map(([val, label]) => `<option value="${esc(val)}" ${String(v ?? '') === val ? 'selected' : ''}>${esc(label)}</option>`).join('');
      return `<div${title}><label class="panel-input-label">${esc(f.label)}</label><select class="w2-input" ${attrs}>${opts}</select></div>`;
    }
    if (f.kind === 'text' || f.kind === 'date') {
      return `<div${title}><label class="panel-input-label">${esc(f.label)}</label><input type="${f.kind}" class="w2-input" style="padding-left:0.65rem;" ${attrs} value="${esc(v)}"></div>`;
    }
    if (f.kind === 'number') {
      return `<div${title}><label class="panel-input-label">${esc(f.label)}</label><input type="number" step="1" min="0" class="w2-input" style="padding-left:0.65rem;" ${attrs} value="${Number(v) || 0}"></div>`;
    }
    return `<div${title}><label class="panel-input-label">${esc(f.label)}</label><div class="w2-input-wrapper"><span class="currency-symbol">$</span><input type="number" step="any" class="w2-input" ${attrs} value="${Number(v) || 0}" placeholder="0"></div></div>`;
  }).join('');
}
