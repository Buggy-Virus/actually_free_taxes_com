/**
 * Local module, West Virginia (WP-L3): municipal city service (user) fees (regime WV.city_service_fee), a flat amount
 * per week withheld by employers from everyone working in the city. W. Va. Code 8-13-13 (code.wvlegislature.gov) lets a
 * city "impose by ordinance upon the users of the service reasonable rates, fees, and charges". No West Virginia city
 * taxes income, so a West Virginia W-2 box 19 amount is such a fee.
 *
 * Sources, read 2026-12-04 (charlestonwv.gov, the one city whose administrative documents could be read):
 *  - City of Charleston, City Service Fee Overview (revised 12/2022): $3.00 per week on all employees and self-employed
 *    individuals who regularly report to work, or work from home, in Charleston; employers withhold it; self-employed
 *    individuals remit it quarterly (or yearly with the City Collector's approval); a fee withheld in error comes back on
 *    a Refund Claim Form within three years.
 *  - City Service Fee Administrative Regulations (revised 12/2022): the fee accrues each calendar week (Sunday to
 *    Saturday) in which the person works in the city, with no proration; a self-employed individual not withheld on
 *    "shall file a City Service Fee Return"; refund claims on Form CSF-3 within 3 years.
 *  - City Service Fee FAQ (revised 12/2022): two jobs in the city pay once (Form CSF-1 Prior Payment Form to the second
 *    employer); a refund of a fee withheld in error is asked of the employer before it remits, then of the City
 *    Collector on Form CSF-3.
 *  An older Form CSF-4 Refund Claim Form (Rev. 12-2017) caps a claim at $39.00 and allows 30 days; the 12/2022
 *  regulations (Form CSF-3, three years) are newer and are followed.
 * Employees file nothing: the amount withheld is the fee. The amount per week differs by city and an increase in
 * Charleston after 2022 is reported by the press but not on the city's own documents, so the self-employed weekly
 * amount is typed for every city; Charleston's $3.00 is named in the panel as of its 12/2022 documents.
 */
import type { TaxYear } from '../types.js';
import { employerWithheldFlatFeeModule, type FlatFeeYearRules } from './employer-withheld-flat-fee.js';

const BASE = 'https://www.charlestonwv.gov/sites/default/files/documents/2022-12';
const CHARLESTON_OVERVIEW = `${BASE}/CITY%20SERVICE%20FEE%20OVERVIEW%2012.22%20%282%29.pdf`;
const CHARLESTON_REGULATIONS = `${BASE}/CSF%20ADMINISTRATIVE%20REGULATIONS%2012.22.pdf`;
const CHARLESTON_FAQ = `${BASE}/CITY%20SERVICE%20FEE%20FREQUENTLY%20ASKED%20QUESTIONS%2012.22.pdf`;
const SOURCES = [CHARLESTON_OVERVIEW, CHARLESTON_REGULATIONS, CHARLESTON_FAQ];
const WV_FEE_YEARS: Partial<Record<TaxYear, FlatFeeYearRules>> = {
  2024: { sources: SOURCES, selfEmployedAmountByCity: {} },
  2025: { sources: SOURCES, selfEmployedAmountByCity: {} },
  2026: { sources: SOURCES, selfEmployedAmountByCity: {} },
};

export const WV_CITY_SERVICE_FEE = employerWithheldFlatFeeModule({
  regime: 'WV.city_service_fee',
  id: 'WV-city_service_fee',
  state: 'WV',
  name: 'West Virginia city service fee',
  form: 'City service fee (employer withholding)',
  years: WV_FEE_YEARS,
  periodWord: 'week',
  panelPrefix: 'wv-city-service-fee',
  finalWithholdingNote: 'West Virginia city service (user) fees are a flat amount per week withheld by your employer for each week you work in the city (W. Va. Code 8-13-13). Employees file no return: the amount withheld is the fee (City of Charleston City Service Fee Overview and Regulations). It is not an income tax and gives no West Virginia credit. With two jobs in the same city the fee is owed once: give the second employer the city\'s prior payment form (Charleston: Form CSF-1).',
  selfEmployedNote: 'Self-employed: you owe the fee for each calendar week you work in the city, with no proration, on the city\'s City Service Fee Return, quarterly within one month after the quarter (yearly by January 31 for a sole proprietor or single-member LLC the City Collector approves) (Charleston City Service Fee Regulations). The weekly amount is the one you entered: check it with the city.',
  selfEmployedExplanation: 'Only if you are self-employed and work in a West Virginia city with a city service fee: the city, the weeks you worked there (any part of a Sunday-to-Saturday week counts), its weekly amount (Charleston: $3.00 in its 12/2022 documents; check the city\'s current amount), and what you already paid.',
  refund: {
    explanation: 'Only if an employer withheld a city service fee you did not owe (you did not work in the city those weeks, or a second employer withheld after your prior payment form): the city and the amount. Charleston takes Form CSF-3 with copies of the pay stubs.',
    note: 'Refund of a fee withheld in error: if your employer has not yet paid it over, ask the employer; otherwise file the city\'s refund claim (Charleston: Form CSF-3 with copies of the pay stubs, within three years of the employer\'s payment).',
  },
});
