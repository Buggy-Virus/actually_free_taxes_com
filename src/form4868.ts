/**
 * Form 4868, Application for Automatic Extension of Time To File (WP-F8): lines 4 to 7 and the dates. The payment made with
 * it is Schedule 3 line 10, entered once for both forms.
 *
 * Sources, read 2026-12-28: Form 4868 for 2024, 2025 and 2026, with the instructions printed on it.
 */
import { dateInWords, dollarsAndCents } from './amount-text.js';
import type { ExtensionRequestFacts, TaxYear } from './types.js';

const cents = (n: number) => Math.round(n * 100) / 100;
const isTyped = (v: unknown) => v !== undefined && v !== null && String(v).trim() !== '' && Number.isFinite(Number(v));

interface ExtensionDates { regularDueDate: string; outOfTheCountryDueDate: string; extendedDueDate: string }
/** As printed on the forms ("April 15", "June 16, 2025", "October 15"). */
export const EXTENSION_DATES: Record<TaxYear, ExtensionDates> = {
  2024: { regularDueDate: '2025-04-15', outOfTheCountryDueDate: '2025-06-16', extendedDueDate: '2025-10-15' },
  2025: { regularDueDate: '2026-04-15', outOfTheCountryDueDate: '2026-06-15', extendedDueDate: '2026-10-15' },
  2026: { regularDueDate: '2027-04-15', outOfTheCountryDueDate: '2027-06-15', extendedDueDate: '2027-10-15' },
};

export interface Form4868Result {
  /** Lines 4 to 7. */
  lines: Record<string, number>;
  outOfTheCountry: boolean;
  /** 2026 line 10. */
  affectedByDeclaredDisaster: boolean;
  /** Date by which the form is filed. */
  requestBy: string;
  /** Date by which the return is filed with the extension. */
  returnDueWithExtension: string;
  /** At least 90% of the tax paid by the due date ("reasonable cause", no late payment penalty). */
  ninetyPercentPaid: boolean;
  notes: string[];
}

export function hasExtensionRequestFacts(facts: ExtensionRequestFacts | undefined): boolean {
  return !!facts && Object.values(facts).some(v => v !== undefined && v !== null && v !== '' && v !== false);
}

export function computeForm4868(input: {
  year: TaxYear;
  facts: ExtensionRequestFacts;
  /** Form 1040 line 24. */
  totalTax: number;
  /** Form 1040 line 33 without Schedule 3 line 10. */
  paymentsWithoutExtensionPayment: number;
  /** Schedule 3 line 10. */
  extensionPayment: number;
}): Form4868Result {
  const { facts } = input;
  const dates = EXTENSION_DATES[input.year];
  const L: Record<string, number> = {};
  L['4'] = cents(Math.max(0, isTyped(facts.estimatedTotalTax) ? Number(facts.estimatedTotalTax) : input.totalTax));
  L['5'] = cents(Math.max(0, isTyped(facts.estimatedTotalPayments) ? Number(facts.estimatedTotalPayments) : input.paymentsWithoutExtensionPayment));
  L['6'] = cents(Math.max(0, L['4'] - L['5']));
  L['7'] = cents(Math.max(0, input.extensionPayment));
  const outOfTheCountry = !!facts.isOutOfTheCountryOnDueDate;
  const affectedByDeclaredDisaster = !!facts.isAffectedByDeclaredDisaster;
  // Six months from April, or four from June when out of the country: October 15 either way.
  const requestBy = outOfTheCountry ? dates.outOfTheCountryDueDate : dates.regularDueDate;
  const returnDueWithExtension = dates.extendedDueDate;
  const ninetyPercentPaid = L['5'] + L['7'] >= cents(L['4'] * 0.9);
  const notes: string[] = [];
  notes.push(`Form 4868: file it, or pay part of the tax online and mark the payment as for an extension, by ${dateInWords(requestBy)}. The return is then due by ${dateInWords(returnDueWithExtension)}. This app does not send the form.`);
  if (affectedByDeclaredDisaster) notes.push('Form 4868: after a declared disaster you may have more time. See IRS.gov/DisasterRelief for the dates of your area.');
  if (L['6'] > L['7']) {
    notes.push(`Form 4868: an extension gives more time to file, not to pay. ${dollarsAndCents(L['6'] - L['7'])} of the tax you expect is not paid yet, and interest runs on it from ${dateInWords(dates.regularDueDate)}.`);
    notes.push(ninetyPercentPaid
      ? 'Form 4868: at least 90% of the tax you expect is paid by the due date, so there is no late payment penalty if the rest is paid with the return.'
      : `Form 4868: less than 90% of the tax you expect is paid. A late payment penalty of 0.5% a month can apply; paying ${dollarsAndCents(cents(L['4'] * 0.9) - L['5'] - L['7'])} more by the due date avoids it if the rest is paid with the return.`);
  }
  if (L['7'] > L['6']) notes.push('Form 4868: you are paying more than the balance on line 6. The extra comes back with your return.');
  return { lines: L, outOfTheCountry, affectedByDeclaredDisaster, requestBy, returnDueWithExtension, ninetyPercentPaid, notes };
}
