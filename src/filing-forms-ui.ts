/**
 * Results of the forms that go beside the return (WP-F8): Forms 1040-ES, 4868, 1040-X, 8379, 8888 and 9465, shown line by
 * line in their panels. The app figures these forms; the filer sends them.
 */
import { escapeHtml } from './income-docs-ui.js';
import { dateInWords, dollarsAndCents } from './amount-text.js';
import type { Form1040EsResult } from './form1040es.js';
import type { Form4868Result } from './form4868.js';
import type { Form1040XResult } from './form1040x.js';
import type { Form8379Result } from './form8379.js';
import type { RefundDepositResult } from './refund-deposit.js';
import type { Form9465Result } from './form9465.js';

/** One row of a form shown on screen: line, what the line is, and its amount or text. */
export type FormLineRow = [line: string, label: string, value: number | string | undefined];

export function renderFormLines(title: string, rows: FormLineRow[]): string {
  const shown = rows.filter(([, , value]) => value !== undefined);
  return `<div class="w2-extra-section"><div class="w2-extra-title">${escapeHtml(title)}</div>
    <div class="filing-form-lines"><table><tbody>${shown.map(([line, label, value]) =>
      `<tr><td>${escapeHtml(line)}</td><td>${escapeHtml(label)}</td><td class="filing-form-amount">${escapeHtml(typeof value === 'number' ? dollarsAndCents(value) : value)}</td></tr>`).join('')}</tbody></table></div></div>`;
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

const FORM_1040X_LINE_LABELS: Record<string, string> = {
  1: 'Adjusted gross income', 2: 'Itemized or standard deduction', 3: 'Line 1 less line 2', '4a': 'Qualified business income deduction',
  '4b': 'Schedule 1-A deductions', 5: 'Taxable income', 6: 'Tax', 7: 'Nonrefundable credits', 8: 'Line 6 less line 7', 10: 'Other taxes', 11: 'Total tax',
  12: 'Tax withheld', 13: 'Estimated tax payments', 14: 'Earned income credit', 15: 'Other refundable credits',
};
/** Decreases and losses in parentheses, as on the form. */
const inParenthesesWhenNegative = (n: number | undefined): string => (n === undefined ? '' : n < 0 ? `(${dollarsAndCents(-n)})` : dollarsAndCents(n));

export function renderForm1040XResult(result: Form1040XResult | undefined): string {
  if (!result) return '';
  const L = result.lines;
  return `<div class="w2-extra-section"><div class="w2-extra-title">Form 1040-X</div>
    <div class="filing-form-lines"><table><thead><tr><th>Line</th><th></th><th class="filing-form-amount">A. Original</th><th class="filing-form-amount">B. Change</th><th class="filing-form-amount">C. Correct</th></tr></thead><tbody>${result.rows.map(r =>
      `<tr><td>${r.line}</td><td>${escapeHtml(FORM_1040X_LINE_LABELS[r.line] + (r.line === '6' ? ` (${result.taxMethod})` : ''))}</td><td class="filing-form-amount">${inParenthesesWhenNegative(r.original)}</td><td class="filing-form-amount">${inParenthesesWhenNegative(r.change)}</td><td class="filing-form-amount">${inParenthesesWhenNegative(r.corrected)}</td></tr>`).join('')}</tbody></table></div></div>
    ${renderFormLines('Refund or amount you owe', [
      ['16', 'Tax paid with an extension, with the original return and later', L['16']], ['17', 'Total payments', L['17']],
      ['18', 'Overpayment on the original return', L['18']], ['19', 'Available to pay the tax', inParenthesesWhenNegative(L['19'])],
      ['20', 'Amount you owe', L['20']], ['21', 'Overpaid on this return', L['21']], ['22', 'Refund', L['22']], ['23', 'Applied to next year\'s estimated tax', L['23']],
    ])}
    ${renderFormNotes(result.notes)}`;
}

const FORM_8379_LINE_LABELS: Record<string, string> = {
  '13a': 'Income on Forms W-2', '13b': 'All other income', 14: 'Adjustments to income', 15: 'Standard or itemized deductions', 16: 'Nonrefundable credits',
  17: 'Refundable credits (no earned income credit)', 18: 'Other taxes', 19: 'Federal income tax withheld', 20: 'Payments',
};

export function renderForm8379Result(result: Form8379Result | undefined): string {
  if (!result) return '';
  const outcome = result.outcome === 'file_form' ? 'You can file Form 8379.'
    : result.outcome === 'questions_not_answered' ? 'Answer lines 3 and 4.' : 'Form 8379 is not for this return.';
  const cell = (n: number | undefined) => (n === undefined ? 'Enter' : inParenthesesWhenNegative(n));
  return `<div class="doc-result-note"><strong>${outcome}</strong></div>
    <div class="w2-extra-section"><div class="w2-extra-title">Form 8379 Part III</div>
    <div class="filing-form-lines"><table><thead><tr><th>Line</th><th></th><th class="filing-form-amount">(a) Joint return</th><th class="filing-form-amount">(b) Injured spouse</th><th class="filing-form-amount">(c) Other spouse</th></tr></thead><tbody>${result.rows.map(r =>
      `<tr><td>${r.line}</td><td>${escapeHtml(FORM_8379_LINE_LABELS[r.line])}</td><td class="filing-form-amount">${cell(r.onJointReturn)}</td><td class="filing-form-amount">${cell(r.injuredSpouse)}</td><td class="filing-form-amount">${cell(r.otherSpouse)}</td></tr>`).join('')}</tbody></table></div></div>
    ${renderFormNotes(result.notes)}`;
}

/** The bank numbers in the result are masked already. */
export function renderRefundDepositResult(result: RefundDepositResult | undefined): string {
  if (!result) return '';
  const title = result.rows.some(r => r.line !== '35') ? 'Form 8888' : 'Form 1040 lines 35b to 35d';
  const totals = [['4', 'By paper check'], ['5', 'Total']].filter(([line]) => result.lines[line] !== undefined)
    .map(([line, label]) => `<tr><td>${line}</td><td colspan="3">${label}</td><td class="filing-form-amount">${dollarsAndCents(result.lines[line])}</td></tr>`).join('');
  return `<div class="w2-extra-section"><div class="w2-extra-title">${title}: refund ${dollarsAndCents(result.refund)}</div>
    <div class="filing-form-lines"><table><thead><tr><th>Line</th><th>Routing number</th><th>Type</th><th>Account number</th><th class="filing-form-amount">Amount</th></tr></thead><tbody>${result.rows.map(r =>
      `<tr><td>${r.line === '35' ? '35b-35d' : r.line}</td><td>${escapeHtml(r.maskedRoutingNumber)}</td><td>${escapeHtml(r.accountType)}</td><td>${escapeHtml(r.maskedAccountNumber)}</td><td class="filing-form-amount">${dollarsAndCents(r.amount)}</td></tr>`).join('')}${totals}</tbody></table></div></div>
    ${renderFormNotes(result.notes)}`;
}

export function renderForm9465Result(result: Form9465Result | undefined): string {
  if (!result) return '';
  const headings: Record<Form9465Result['way'], string> = {
    nothing_owed: 'Nothing is owed.', call_the_irs: 'Do not file Form 9465: call the IRS.', pay_within_180_days: 'Do not file Form 9465: ask for a short-term plan.',
    apply_online: 'You can apply online instead of filing Form 9465.', file_form9465: 'File Form 9465.',
  };
  const amounts: [string, string][] = [['5', 'Amount owed on returns and notices'], ['6', 'Other balances due'], ['7', 'Total'], ['8', 'Paid now'], ['9', 'Amount owed'], ['10', 'Monthly payment you offer']];
  const rows: [string, string, string][] = amounts.filter(([line]) => result.lines[line] !== undefined)
    .map(([line, label]) => [line, label, dollarsAndCents(result.lines[line])] as [string, string, string]);
  rows.push(['', 'Line 9 divided by 72 months', dollarsAndCents(result.paymentTheIrsWouldSet)]);
  if (result.dayOfMonth !== undefined) rows.push(['11', 'Day of the month', String(result.dayOfMonth)]);
  if (result.maskedRoutingNumber) rows.push(['12a', 'Routing number', result.maskedRoutingNumber]);
  if (result.maskedAccountNumber) rows.push(['12b', 'Account number', result.maskedAccountNumber]);
  return `<div class="doc-result-note"><strong>${headings[result.way]}</strong></div>
    <div class="w2-extra-section"><div class="w2-extra-title">Form 9465</div><div class="filing-form-lines"><table><tbody>${rows.map(([line, label, text]) =>
      `<tr><td>${line}</td><td>${label}</td><td class="filing-form-amount">${escapeHtml(text)}</td></tr>`).join('')}</tbody></table></div></div>
    ${renderFormNotes(result.notes)}`;
}
