/**
 * Local module, Colorado (WP-L3): municipal occupational privilege taxes (regime CO.opt), a flat amount per month
 * withheld by employers from people working in the city. No Colorado city taxes income, so a Colorado W-2 box 19 amount
 * is such a tax (Denver, Greenwood Village, Sheridan, Glendale; Aurora until 2024).
 *
 * Sources, read 2026-12-04:
 *  - Denver Business Tax FAQ (denvergov.org): the Employee OPT is $5.75 a month, withheld by the employer, for an
 *    individual who earns at least $500 in a calendar month for services performed in Denver; the employer pays a
 *    Business OPT of $4.00 a month per taxable employee; "If the business is a sole proprietor or a partnership, remit
 *    only the Business OPT portion at the rate of $4.00 a month for each owner or partner. Owners and partners are not
 *    considered employees and the $500 earning test does not apply."; a person without employees may pay the year in
 *    advance by January 31; someone with two Denver employers pays the Employee OPT once, giving Form TD 269 to the
 *    second employer.
 *  - Denver Form TD 269 (4/04), Withholding Certificate - Denver Occupational Privilege Tax: the employer's certificate
 *    that it withholds the tax, so a secondary employer (paying $500 or more a month) does not.
 *  - City of Aurora, Occupational Privilege Tax page (auroragov.org): $2 a month from employees earning $250 or more in a
 *    calendar month in Aurora, matched by the employer; "The city of Aurora Occupational Privilege Tax will be repealed
 *    effective Jan. 1, 2025" (Ordinance 2022-77); the city accepts refund claims for earlier periods.
 * Neither city has a yearly return or refund claim for employees: what the employer withheld is the tax. A sole
 * proprietor or partner working in Denver owes $4.00 for each month the business works in Denver (typed months); for
 * the other cities the monthly amount is typed. The FAQ is undated: its amounts are used for 2024 to 2026.
 */
import type { TaxYear } from '../types.js';
import type { LocalContext } from './types.js';
import { employerWithheldFlatFeeModule, isCity, type FlatFeeYearRules } from './employer-withheld-flat-fee.js';

const DENVER_FAQ = 'https://denvergov.org/Government/Agencies-Departments-Offices/Agencies-Departments-Offices-Directory/Department-of-Finance/Our-Divisions/Treasury/Business-Tax-Information/Business-Tax-FAQ';
const DENVER_TD_269 = 'https://www.denvergov.org/files/assets/public/v/1/finance/documents/treasury/opt-td-269.pdf';
const AURORA_OPT = 'https://auroragov.org/business_services/taxes/occupational_privilege_tax';

/** Denver's Business OPT on each owner or partner, per month (Denver FAQ). */
const DENVER_OWNER_PER_MONTH = 4;
const SOURCES = [DENVER_FAQ, DENVER_TD_269, AURORA_OPT];
const CO_OPT_YEARS: Partial<Record<TaxYear, FlatFeeYearRules>> = {
  2024: { sources: SOURCES, selfEmployedAmountByCity: { DENVER: DENVER_OWNER_PER_MONTH } },
  2025: { sources: SOURCES, selfEmployedAmountByCity: { DENVER: DENVER_OWNER_PER_MONTH } },
  2026: { sources: SOURCES, selfEmployedAmountByCity: { DENVER: DENVER_OWNER_PER_MONTH } },
};

function extraNotes(ctx: LocalContext, cityNames: string[]): string[] {
  const notes: string[] = [];
  if (ctx.year >= 2025 && cityNames.some(n => isCity(n, 'AURORA'))) {
    notes.push('Aurora repealed its occupational privilege tax effective January 1, 2025 (Ordinance 2022-77): Aurora tax withheld for months after 2024 was withheld in error. Ask your employer to correct it, or claim it back from the City of Aurora.');
  }
  if (cityNames.some(n => isCity(n, 'DENVER'))) {
    notes.push('Denver: if two Denver employers each withheld the $5.75 for the same month, only one was owed. Give Form TD 269 from your main employer to the second one; the extra amount is recovered through the employer, as Denver has no employee refund claim.');
  }
  return notes;
}

export const CO_OCCUPATIONAL_PRIVILEGE = employerWithheldFlatFeeModule({
  regime: 'CO.opt',
  id: 'CO-occupational_privilege',
  state: 'CO',
  name: 'Colorado occupational privilege tax',
  form: 'Occupational privilege tax (employer withholding)',
  years: CO_OPT_YEARS,
  periodWord: 'month',
  panelPrefix: 'co-opt',
  finalWithholdingNote: 'Colorado city occupational privilege taxes (Denver $5.75 a month; Aurora $2 a month until 2024) are withheld by your employer for each month you earn the city\'s minimum there. Employees file no return: the amount withheld is the tax (Denver Business Tax FAQ; Aurora OPT page). It is not an income tax and gives no Colorado credit.',
  selfEmployedNote: 'Self-employed: a sole proprietor or partner working in Denver owes Denver\'s Business OPT of $4.00 for each month the business works in Denver (the $500 test does not apply), on the business\'s OPT return; without employees it may pay the whole year in advance by January 31 (Denver Business Tax FAQ). For another city, the amount you entered is used: check it with the city.',
  selfEmployedExplanation: 'Only if you are a sole proprietor or partner working in a Colorado city with an occupational privilege tax: the city, the months your business worked there, and what you already paid. Denver\'s amount ($4.00 a month for each owner or partner) is filled in; enter the amount for another city.',
  extraNotes,
});
