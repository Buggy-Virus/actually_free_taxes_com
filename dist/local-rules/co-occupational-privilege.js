import { employerWithheldFlatFeeModule, isCity } from './employer-withheld-flat-fee.js';
const DENVER_FAQ = 'https://denvergov.org/Government/Agencies-Departments-Offices/Agencies-Departments-Offices-Directory/Department-of-Finance/Our-Divisions/Treasury/Business-Tax-Information/Business-Tax-FAQ';
const DENVER_TD_269 = 'https://www.denvergov.org/files/assets/public/v/1/finance/documents/treasury/opt-td-269.pdf';
const AURORA_OPT = 'https://auroragov.org/business_services/taxes/occupational_privilege_tax';
/** Denver's Business OPT on each owner or partner, per month (Denver FAQ). */
const DENVER_OWNER_PER_MONTH = 4;
const SOURCES = [DENVER_FAQ, DENVER_TD_269, AURORA_OPT];
const CO_OPT_YEARS = {
    2024: { sources: SOURCES, selfEmployedAmountByCity: { DENVER: DENVER_OWNER_PER_MONTH } },
    2025: { sources: SOURCES, selfEmployedAmountByCity: { DENVER: DENVER_OWNER_PER_MONTH } },
    2026: { sources: SOURCES, selfEmployedAmountByCity: { DENVER: DENVER_OWNER_PER_MONTH } },
};
function extraNotes(ctx, cityNames) {
    const notes = [];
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
