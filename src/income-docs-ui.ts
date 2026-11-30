/**
 * Inputs for the income documents of WP-F4 that do not fit the generic one-amount panels: W-2 box 14 amounts, the
 * box-level fields of each 1099, Form 8949 sales, Schedule C businesses and Form 1098 statements. The rules are in
 * src/income-docs.ts.
 */
import { W2Box14Item, W2Box14Kind, W2Data } from './types.js';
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
