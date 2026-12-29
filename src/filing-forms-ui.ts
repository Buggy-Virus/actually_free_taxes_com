/**
 * Results of the forms that go beside the return (WP-F8): Forms 1040-ES, 4868, 1040-X, 8379, 8888 and 9465, shown line by
 * line in their panels. The app figures these forms; the filer sends them.
 */
import { escapeHtml } from './income-docs-ui.js';
import { dateInWords, dollarsAndCents } from './amount-text.js';
import type { Form1040EsResult } from './form1040es.js';
import type { Form4868Result } from './form4868.js';

/** One row of a form shown on screen: line, what the line is, and its amount or text. */
export type FormLineRow = [line: string, label: string, value: number | string | undefined];

export function renderFormLines(title: string, rows: FormLineRow[]): string {
  const shown = rows.filter(([, , value]) => value !== undefined);
  return `<div class="w2-extra-section"><div class="w2-extra-title">${escapeHtml(title)}</div>
    <table class="cheat-sheet-table"><tbody>${shown.map(([line, label, value]) =>
      `<tr><td>${escapeHtml(line)}</td><td>${escapeHtml(label)}</td><td class="td-num">${escapeHtml(typeof value === 'number' ? dollarsAndCents(value) : value)}</td></tr>`).join('')}</tbody></table></div>`;
}

export const renderFormNotes = (notes: string[]): string => notes.map(n => `<div class="w2-extra-hint">${escapeHtml(n)}</div>`).join('');

export function renderForm1040EsResult(result: Form1040EsResult | undefined): string {
  if (!result) return '';
  const L = result.lines;
  const outcome = result.outcome === 'payments_required'
    ? `Estimated tax payments are needed for ${result.year}.`
    : result.outcome === 'withholding_covers_required_payment'
      ? `No estimated tax payments are required for ${result.year}: the tax withheld covers the required annual payment.`
      : `No estimated tax payments are required for ${result.year}: less than $1,000 will be owed after withholding.`;
  return `<div class="doc-result-note"><strong>${escapeHtml(outcome)}</strong></div>
    ${result.payments.length ? renderFormLines('Payments', result.payments.map((p, i): FormLineRow =>
      [String(i + 1), `Due ${dateInWords(p.dueDate)}${p.overpaymentApplied > 0 ? ` (${dollarsAndCents(p.amountRequired)} less ${dollarsAndCents(p.overpaymentApplied)} of this year's overpayment)` : ''}`, p.amountToPay])) : ''}
    ${renderFormLines(`Form 1040-ES worksheet for ${result.year}`, [
      ['1', 'Adjusted gross income', L['1']], ['2a', 'Itemized or standard deduction', L['2a']], ['2b', 'Qualified business income deduction', L['2b']],
      ['2c', 'Schedule 1-A deductions', L['2c']], ['3', 'Taxable income', L['3']], ['4', 'Tax', L['4']], ['5', 'Alternative minimum tax', L['5']],
      ['6', 'Total with other line 16 taxes', L['6']], ['7', 'Credits', L['7']], ['8', 'Line 6 less line 7', L['8']], ['9', 'Self-employment tax', L['9']],
      ['10', 'Other taxes', L['10']], ['11b', 'Refundable credits', L['11b']], ['11c', 'Total estimated tax', L['11c']],
      ['12a', 'Share of line 11c', L['12a']], ['12b', 'This year\'s tax (110% with higher income)', L['12b']], ['12c', 'Required annual payment', L['12c']],
      ['13', 'Income tax withheld', L['13']], ['14a', 'Line 12c less line 13', L['14a']], ['14b', 'Line 11c less line 13', L['14b']], ['15', 'First payment', L['15']],
    ])}
    ${renderFormNotes(result.notes)}`;
}

export function renderForm4868Result(result: Form4868Result | undefined): string {
  if (!result) return '';
  const L = result.lines;
  return `${renderFormLines('Form 4868', [
    ['4', 'Total tax you expect', L['4']], ['5', 'Payments you expect', L['5']], ['6', 'Balance due', L['6']], ['7', 'Amount you are paying', L['7']],
    ['', 'File the request by', dateInWords(result.requestBy)], ['', 'File the return by', dateInWords(result.returnDueWithExtension)],
  ])}
    ${renderFormNotes(result.notes)}`;
}
