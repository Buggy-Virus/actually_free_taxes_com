/**
 * The return's amounts under the line numbers of the year's Form 1040, for copying onto the official form. The printed
 * worksheet and the table on the filing screen both use these rows. Neither one is a tax return.
 *
 * Line numbers and descriptions, read 2026-12-29: Form 1040 for 2024 (irs.gov/pub/irs-prior/f1040--2024.pdf), 2025
 * (irs.gov/pub/irs-prior/f1040--2025.pdf) and 2026 (irs.gov/pub/irs-pdf/f1040.pdf, created 11/17/26).
 */
import { escapeHtml } from './income-docs-ui.js';
import { federalAdjustedGrossIncomeOnForm } from './form172.js';
import { formatCurrencyExact } from './tax-engine.js';
import type { TaxCalculationSummary, TaxYear } from './types.js';

export interface Form1040WorksheetRow {
  formLineNumber: string;
  formLineDescription: string;
  /** Null for a line this app does not work out, or has no amount for. */
  amountOnLine: number | null;
}

/** Every amount line of the year's Form 1040, in the order of the form. */
export function form1040WorksheetRows(worksheetTaxYear: TaxYear, figuredTaxSummary: TaxCalculationSummary): Form1040WorksheetRow[] {
  const incomeAmountsByLine = figuredTaxSummary.incomeLines || {};
  const deductionAmountsByLine = figuredTaxSummary.deductionLines || {};
  const taxAmountsByLine = figuredTaxSummary.taxLines;
  const withholdingAmountsByLine = figuredTaxSummary.withholdingLines;
  const overpaymentAmountsByLine = figuredTaxSummary.overpaymentLines;
  const allowedTaxCredits = figuredTaxSummary.creditsCalc;
  // The form lets this line go below zero; the engine's own figure stops at zero.
  const adjustedGrossIncomeOnForm = federalAdjustedGrossIncomeOnForm(figuredTaxSummary);
  const isTaxYear2024 = worksheetTaxYear === 2024;
  const isTaxYear2026 = worksheetTaxYear >= 2026;
  const earnedIncomeCreditLine = isTaxYear2024 ? '27' : '27a';
  const totalOtherPayments = Math.round((allowedTaxCredits.totalRefundableCredits + figuredTaxSummary.ficaCalc.excessSSTaxCredit) * 100) / 100;

  const form1040LineRows: Form1040WorksheetRow[] = [];
  const addWorksheetRow = (formLineNumber: string, formLineDescription: string, amountOnLine: number | null | undefined) => {
    form1040LineRows.push({ formLineNumber, formLineDescription, amountOnLine: amountOnLine ?? null });
  };

  addWorksheetRow('1a', 'Total amount from Form(s) W-2, box 1', incomeAmountsByLine['1a']);
  addWorksheetRow('1b', 'Household employee wages not reported on Form(s) W-2', incomeAmountsByLine['1b']);
  addWorksheetRow('1c', 'Tip income not reported on line 1a', incomeAmountsByLine['1c']);
  addWorksheetRow('1d', 'Medicaid waiver payments not reported on Form(s) W-2', incomeAmountsByLine['1d']);
  addWorksheetRow('1e', 'Taxable dependent care benefits from Form 2441, line 26', incomeAmountsByLine['1e']);
  addWorksheetRow('1f', `Employer-provided adoption benefits from Form 8839, line ${isTaxYear2024 ? '29' : '31'}`, incomeAmountsByLine['1f']);
  addWorksheetRow('1g', 'Wages from Form 8919, line 6', incomeAmountsByLine['1g']);
  addWorksheetRow('1h', 'Other earned income', incomeAmountsByLine['1h']);
  addWorksheetRow('1i', 'Nontaxable combat pay election', incomeAmountsByLine['1i']);
  addWorksheetRow('1z', 'Add lines 1a through 1h', incomeAmountsByLine['1z']);
  addWorksheetRow('2a', 'Tax-exempt interest', incomeAmountsByLine['2a']);
  addWorksheetRow('2b', 'Taxable interest', incomeAmountsByLine['2b']);
  addWorksheetRow('3a', 'Qualified dividends', incomeAmountsByLine['3a']);
  addWorksheetRow('3b', 'Ordinary dividends', incomeAmountsByLine['3b']);
  addWorksheetRow('4a', 'IRA distributions', incomeAmountsByLine['4a']);
  addWorksheetRow('4b', 'IRA distributions, taxable amount', incomeAmountsByLine['4b']);
  addWorksheetRow('5a', 'Pensions and annuities', incomeAmountsByLine['5a']);
  addWorksheetRow('5b', 'Pensions and annuities, taxable amount', incomeAmountsByLine['5b']);
  addWorksheetRow('6a', 'Social security benefits', incomeAmountsByLine['6a']);
  addWorksheetRow('6b', 'Social security benefits, taxable amount', incomeAmountsByLine['6b']);
  addWorksheetRow(isTaxYear2024 ? '7' : '7a', 'Capital gain or (loss)', incomeAmountsByLine['7']);
  addWorksheetRow('8', 'Additional income from Schedule 1, line 10', incomeAmountsByLine['8']);
  addWorksheetRow('9', 'Total income', incomeAmountsByLine['9']);
  addWorksheetRow('10', 'Adjustments to income from Schedule 1, line 26', figuredTaxSummary.adjustmentsCalc.result);
  addWorksheetRow(isTaxYear2024 ? '11' : '11a', 'Adjusted gross income', adjustedGrossIncomeOnForm);
  if (!isTaxYear2024) addWorksheetRow('11b', 'Amount from line 11a (adjusted gross income)', adjustedGrossIncomeOnForm);

  addWorksheetRow(isTaxYear2024 ? '12' : '12e', 'Standard deduction or itemized deductions (from Schedule A)', deductionAmountsByLine['12e']);
  if (isTaxYear2026) {
    addWorksheetRow('12f', 'Charitable contribution deduction for non-itemizers', deductionAmountsByLine['12f']);
    addWorksheetRow('13a', 'Additional deductions from Schedule 1-A, line 44', deductionAmountsByLine['13a']);
    addWorksheetRow('13b', 'Qualified business income deduction from Form 8995 or Form 8995-A', deductionAmountsByLine['13b']);
  } else {
    addWorksheetRow(isTaxYear2024 ? '13' : '13a', 'Qualified business income deduction from Form 8995 or Form 8995-A', deductionAmountsByLine['13a']);
    if (!isTaxYear2024) addWorksheetRow('13b', 'Additional deductions from Schedule 1-A, line 38', deductionAmountsByLine['13b']);
  }
  addWorksheetRow('14', `Add lines ${isTaxYear2024 ? '12 and 13' : isTaxYear2026 ? '12e, 12f, 13a, and 13b' : '12e, 13a, and 13b'}`, deductionAmountsByLine['14']);
  addWorksheetRow('15', 'Taxable income', figuredTaxSummary.taxableIncomeCalc.result);

  addWorksheetRow('16', 'Tax', taxAmountsByLine?.line16);
  addWorksheetRow('17', 'Amount from Schedule 2, line 3', taxAmountsByLine?.line17);
  addWorksheetRow('18', 'Add lines 16 and 17', taxAmountsByLine?.line18);
  addWorksheetRow('19', 'Child tax credit or credit for other dependents from Schedule 8812', allowedTaxCredits.schedule8812?.line14);
  addWorksheetRow('20', 'Amount from Schedule 3, line 8', allowedTaxCredits.schedule3?.['8']);
  addWorksheetRow('21', 'Add lines 19 and 20', taxAmountsByLine?.line21);
  addWorksheetRow('22', 'Subtract line 21 from line 18', taxAmountsByLine?.line22);
  addWorksheetRow('23', `${isTaxYear2026 ? 'Additional' : 'Other'} taxes, including self-employment tax, from Schedule 2, line 21`, taxAmountsByLine?.line23);
  addWorksheetRow(isTaxYear2026 ? '24a' : '24', 'Total tax', taxAmountsByLine?.line24);
  if (isTaxYear2026) {
    addWorksheetRow('24b', 'Amount from Form 1062, line 15', null);
    addWorksheetRow('24c', 'Add lines 24a and 24b (with nothing on line 24b)', taxAmountsByLine?.line24);
  }

  addWorksheetRow('25a', 'Federal income tax withheld from Form(s) W-2', withholdingAmountsByLine?.line25a);
  addWorksheetRow('25b', 'Federal income tax withheld from Form(s) 1099', withholdingAmountsByLine?.line25b);
  addWorksheetRow('25c', 'Federal income tax withheld from other forms', withholdingAmountsByLine?.line25c);
  addWorksheetRow('25d', 'Add lines 25a through 25c', withholdingAmountsByLine?.line25d);
  addWorksheetRow('26', `${worksheetTaxYear} estimated tax payments and amount applied from ${worksheetTaxYear - 1} return`, figuredTaxSummary.returnAmountsForForm1040X?.estimatedTaxPayments);
  addWorksheetRow(earnedIncomeCreditLine, 'Earned income credit (EIC)', allowedTaxCredits.eitc);
  addWorksheetRow('28', 'Additional child tax credit from Schedule 8812', allowedTaxCredits.additionalChildTaxCredit);
  addWorksheetRow('29', 'American opportunity credit from Form 8863, line 8', allowedTaxCredits.educationCreditRefundable);
  if (!isTaxYear2024) addWorksheetRow('30', 'Refundable adoption credit from Form 8839, line 13', allowedTaxCredits.adoptionCreditRefundable ?? 0);
  addWorksheetRow('31', 'Amount from Schedule 3, line 15', allowedTaxCredits.schedule3?.['15']);
  addWorksheetRow(isTaxYear2026 ? '32a' : '32', `Add lines ${earnedIncomeCreditLine}, 28, 29, ${isTaxYear2024 ? 'and 31' : '30, and 31'}`, totalOtherPayments);
  if (isTaxYear2026) {
    addWorksheetRow('32b', 'Amount from Schedule 3-A', null);
    addWorksheetRow('32c', 'Subtract line 32b from line 32a (with nothing on line 32b)', totalOtherPayments);
  }
  addWorksheetRow('33', 'Total payments', figuredTaxSummary.withholdingCalc.result);

  addWorksheetRow('34', 'Amount you overpaid', overpaymentAmountsByLine?.line34);
  addWorksheetRow('35a', 'Amount of line 34 you want refunded to you', overpaymentAmountsByLine?.line35a);
  addWorksheetRow('36', `Amount of line 34 you want applied to your ${worksheetTaxYear + 1} estimated tax`, overpaymentAmountsByLine?.line36);
  addWorksheetRow('37', 'Amount you owe', figuredTaxSummary.finalResultCalc.isRefund ? 0 : figuredTaxSummary.finalResultCalc.result);
  addWorksheetRow('38', 'Estimated tax penalty', overpaymentAmountsByLine?.line38 ?? 0);
  return form1040LineRows;
}

/** Table rows with the line number, its description and the amount. */
export function form1040WorksheetTableRowsHtml(form1040LineRows: Form1040WorksheetRow[]): string {
  return form1040LineRows.map(worksheetLineRow => `<tr><td><strong>Line ${worksheetLineRow.formLineNumber}</strong></td><td>${escapeHtml(worksheetLineRow.formLineDescription)}</td><td class="td-val">${
    worksheetLineRow.amountOnLine === null ? 'Not figured' : formatCurrencyExact(worksheetLineRow.amountOnLine)}</td></tr>`).join('');
}

/** Shown on the worksheet and on the filing screen when the return amends one already filed. */
export const AMENDED_RETURN_FILING_NOTICE = 'You are amending a return. These are the corrected Form 1040 amounts. File Form 1040-X, not Form 1040 alone: what you owe or get back is on Form 1040-X lines 20 to 22, not on lines 34 to 37 here, which leave out what you already paid or were refunded.';

/** The whole page that the print button opens. */
export function form1040WorksheetPageHtml(worksheetPageFacts: {
  worksheetTaxYear: TaxYear; filingStatusLabel: string; homeStateCode: string; isAmendedReturn: boolean; form1040LineRows: Form1040WorksheetRow[];
}): string {
  const { worksheetTaxYear, filingStatusLabel, homeStateCode, isAmendedReturn, form1040LineRows } = worksheetPageFacts;
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>${worksheetTaxYear} Form 1040 worksheet, not a tax return - ActuallyFreeTaxes</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; padding: 2rem; color: #0f172a; max-width: 820px; margin: 0 auto; line-height: 1.45; }
    h1 { font-size: 1.5rem; margin: 0 0 0.25rem; }
    .worksheet-facts { font-size: 0.9rem; color: #475569; margin: 0 0 1rem; }
    .not-a-return-notice { border: 3px solid #b91c1c; padding: 0.75rem 1rem; margin: 0 0 1rem; }
    .not-a-return-notice p { margin: 0.35rem 0 0; font-size: 0.9rem; }
    table { width: 100%; border-collapse: collapse; font-size: 0.85rem; }
    th { background: #f1f5f9; padding: 0.4rem 0.6rem; text-align: left; border-bottom: 2px solid #cbd5e1; }
    td { padding: 0.3rem 0.6rem; border-bottom: 1px solid #e2e8f0; }
    tr { page-break-inside: avoid; }
    td:first-child { white-space: nowrap; }
    .td-val, th:last-child { font-weight: 700; text-align: right; white-space: nowrap; }
    @media print { button { display: none; } body { padding: 0; } }
  </style>
</head>
<body>
  <p style="text-align: right;"><button type="button" onclick="window.print()">Print this worksheet</button></p>
  <h1>${worksheetTaxYear} Form 1040 worksheet</h1>
  <p class="worksheet-facts">Filing status: ${escapeHtml(filingStatusLabel)}. Home state: ${escapeHtml(homeStateCode || 'not chosen')}. Made with ActuallyFreeTaxes.com.</p>
  <div class="not-a-return-notice">
    <strong>This is a worksheet, not a tax return. Do not sign it or mail it to the IRS.</strong>
    <p>Copy the amounts onto the official ${worksheetTaxYear} Form 1040 from irs.gov, or into software that files your return. Your return is not filed until you do that and send it.</p>
    ${isAmendedReturn ? `<p><strong>${AMENDED_RETURN_FILING_NOTICE}</strong></p>` : ''}
    <p>The worksheet leaves out your name, Social Security number, address, dependents and check boxes, and the schedules and forms that go with your return. Check every amount against the IRS instructions.</p>
  </div>
  <table>
    <thead><tr><th>Line</th><th>Description on Form 1040</th><th>Amount</th></tr></thead>
    <tbody>${form1040WorksheetTableRowsHtml(form1040LineRows)}</tbody>
  </table>
</body>
</html>`;
}
