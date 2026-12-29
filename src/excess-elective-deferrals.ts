/**
 * Form 1040 line 1h: excess elective deferrals figured from W-2 box 12 (WP-F7).
 *
 * Sources (read 2026-12-10):
 * - Instructions for Form 1040, line 1h, for 2024 (irs-prior/i1040gi--2024.pdf), 2025 (irs-pdf/i1040gi.pdf) and the
 *   2026 draft (irs-dft/i1040gi--dft.pdf): the limit is $23,000 / $23,500 / $24,500 "excluding catch-up
 *   contributions"; "generally, $16,000 [$16,500 / $17,000] if you have only SIMPLE plans"; "$26,000 [$26,500 /
 *   $27,500] for section 403(b) plans if you qualify for the 15-year rule"; a higher SIMPLE limit of $17,600 / $17,600
 *   / $18,100 "may apply to participants in certain SIMPLE plans"; catch-up contributions at 50 of $7,500 / $7,500 /
 *   $8,000 ($3,500 / $3,500 / $4,000 for SIMPLE plans), $11,250 ($5,250 SIMPLE) at 60 to 63 from 2025, and $3,850 for
 *   certain participants in certain SIMPLE plans; "Although designated Roth contributions are subject to this limit,
 *   don't include the excess attributable to such contributions on line 1h. They are already included as income in
 *   box 1 of your Form W-2."
 * - Pub. 525 for 2024 (irs-prior/p525--2024.pdf) and 2025 (irs-pdf/p525.pdf), Elective Deferrals: the plans that make
 *   elective deferrals; SIMPLE and 501(c)(18) deferrals "count toward the overall limit"; section 457 plans have
 *   their own limit; "You must include the excess deferral in your income for the year of the deferral ... on line
 *   1h"; section 501(c)(18)(D) contributions (code H) are not taken out of box 1 and are deducted on Schedule 1 line
 *   24f; designated Roth contributions (codes AA, BB, EE) are included in box 1.
 * - Treas. Reg. 1.402(g)-1(a) (eCFR, current): excess deferrals are included in gross income "except to the extent the
 *   excess deferrals are comprised of designated Roth contributions", and "A designated Roth contribution is treated as
 *   an excess deferral only to the extent that the total amount of designated Roth contributions for an individual
 *   exceeds the applicable limit for the taxable year or the designated Roth contributions are identified as excess
 *   deferrals and the individual receives a distribution of the excess deferrals". 1.402(g)-1(e)(2)(i): the notice
 *   to the plan "must also identify the extent, if any, to which the excess deferrals are comprised of designated
 *   Roth contributions".
 *
 * - Pub. 525 for 2024 and 2025, Limit for deferrals under section 457 plans (read 2026-12-29): no more than $23,000 /
 *   $23,500, plus catch-up contributions at 50; "Increased limit": in the last 3 years before normal retirement age the plan
 *   may allow the lesser of twice the annual limit or the basic limit plus what was not used of it in earlier years, "only
 *   allowed if not using age 50-or-over catch-up contributions". "You must include the excess deferral in your income for
 *   the year of the deferral ... on line 1h."
 * - 2026 draft Form 1040 instructions, line 1h, "Excess employer contributions to Trump accounts" (read 2026-12-29): code TA,
 *   "If the total amount you deferred for 2026 under all plans was more than $2,500, include the excess on line 1h"; the final
 *   2026 Instructions for Forms W-2 and W-3 (iw2w3.pdf), Code TA: employers may contribute up to $2,500 a year from July 4,
 *   2026, excluded from the employee's income.
 *
 * So, for each person: the deferrals under codes D, E, F and S (left out of box 1) and AA, BB and H (in box 1) are
 * added and compared with the limit plus the catch-up limit at 50 or older. The excess is pre-tax money first; the
 * part in box 1 already is the Roth and code H amount over the limit by itself, or more when the person identified
 * Roth contributions as the excess and was paid them back. Line 1h gets the excess less the part in box 1. Codes G and
 * EE (section 457(b) plans) are compared with their own limit in the same way: pre-tax money (G) first, and EE only for what
 * is over the limit by itself.
 */
import { ElectiveDeferralFacts, ExcessDeferralSummary, PersonRole, TaxYear } from './types.js';
import { SE_RETIREMENT_LIMITS } from './adjustments.js';
import { dollarsAndCents } from './amount-text.js';

const r2 = (x: number) => Math.round(x * 100) / 100;
const positive = (v: unknown) => Math.max(0, Number(v) || 0);

/** Box 12 codes for deferrals left out of box 1: 401(k), 403(b), SARSEP and SIMPLE. */
export const PRETAX_DEFERRAL_CODES = ['D', 'E', 'F', 'S'];
/** Box 12 codes for deferrals already in box 1: designated Roth 401(k) and 403(b), and 501(c)(18)(D) plans. */
export const IN_BOX_1_DEFERRAL_CODES = ['AA', 'BB', 'H'];
/** Box 12 codes for section 457(b) plans, which have their own limit. */
export const SECTION_457_DEFERRAL_CODES = ['G', 'EE'];
/** The 403(b) 15-year rule raises the limit by at most $3,000 (Pub. 525, Limit for tax-sheltered annuities). */
export const SECTION_403B_FIFTEEN_YEAR_MAXIMUM = 3000;

/** W-2 box 12 code TA: the most an employee can leave out of income in a year, by year ("up to $2,500 a year"). The code
 * is new for 2026 (null before). */
export const TRUMP_ACCOUNT_EMPLOYER_CONTRIBUTION_LIMIT: Record<TaxYear, number | null> = { 2024: null, 2025: null, 2026: 2500 };

export interface ExcessDeferralPerson {
  who: PersonRole;
  /** Age at the end of the year, or null when there is no date of birth. */
  age: number | null;
  /** The person's W-2 box 12 entries. */
  box12: { code: string; amount: number }[];
  facts?: ElectiveDeferralFacts;
  /** A line 1h item of the kind "excess elective deferrals" was typed for this person: it is used instead. */
  typedExcess: number | null;
}

/** excessInBox1 is the part of the excess already in W-2 box 1 (designated Roth and code H); line1h is the typed
 * item when there is one, otherwise figuredLine1h. */
export type ExcessDeferralResult = ExcessDeferralSummary;

export function excessElectiveDeferrals(year: TaxYear, people: ExcessDeferralPerson[]): { results: ExcessDeferralResult[]; notes: string[] } {
  const L = SE_RETIREMENT_LIMITS[year];
  const notes: string[] = [];
  const results = people.map(p => {
    const sum = (codes: string[]) => r2(p.box12.filter(e => codes.includes(e.code)).reduce((t, e) => t + e.amount, 0));
    const pretaxDeferrals = sum(PRETAX_DEFERRAL_CODES);
    const deferralsInBox1 = sum(IN_BOX_1_DEFERRAL_CODES);
    const totalDeferrals = r2(pretaxDeferrals + deferralsInBox1);
    const simpleDeferrals = sum(['S']);
    const onlySimplePlans = totalDeferrals > 0 && simpleDeferrals === totalDeferrals;
    const higherSimple = !!p.facts?.simpleHigherLimit;
    const has403b = sum(['E', 'BB']) > 0;
    const limit = onlySimplePlans
      ? (higherSimple ? L.simpleHigher : L.simple)
      : L.electiveDeferral + (has403b ? Math.min(SECTION_403B_FIFTEEN_YEAR_MAXIMUM, positive(p.facts?.section403bFifteenYearIncrease)) : 0);
    const age = p.age;
    const in60to63 = age !== null && age >= 60 && age <= 63;
    let catchUpLimit = 0;
    if (age !== null && age >= 50) {
      catchUpLimit = onlySimplePlans
        ? (in60to63 && L.simpleCatchUp60to63 !== null ? L.simpleCatchUp60to63 : (higherSimple ? L.simpleCatchUpHigher : L.simpleCatchUp))
        : (in60to63 && L.catchUp60to63 !== null ? L.catchUp60to63 : L.catchUp);
    }
    const allowed = limit + catchUpLimit;
    const excess = r2(Math.max(0, totalDeferrals - allowed));
    const inBox1ByRule = Math.max(0, deferralsInBox1 - allowed);
    const identified = positive(p.facts?.rothExcessDistributed);
    const excessInBox1 = r2(Math.min(excess, deferralsInBox1, Math.max(inBox1ByRule, identified)));
    const section457Deferrals = sum(SECTION_457_DEFERRAL_CODES);
    const section457UsualLimit = L.electiveDeferral + (age !== null && age >= 50 ? (in60to63 && L.catchUp60to63 !== null ? L.catchUp60to63 : L.catchUp) : 0);
    const section457LimitThisYear = Math.max(section457UsualLimit, Math.min(positive(p.facts?.section457IncreasedPlanLimit), 2 * L.electiveDeferral));
    const section457Over = r2(Math.max(0, section457Deferrals - section457LimitThisYear));
    const section457OnLine1h = r2(section457Over - Math.max(0, sum(['EE']) - section457LimitThisYear));
    const trumpAccountContributions = sum(['TA']);
    const trumpAccountLimit = TRUMP_ACCOUNT_EMPLOYER_CONTRIBUTION_LIMIT[year];
    const trumpAccountExcess = trumpAccountLimit === null ? 0 : r2(Math.max(0, trumpAccountContributions - trumpAccountLimit));
    const figuredLine1h = r2(excess - excessInBox1 + section457OnLine1h + trumpAccountExcess);
    // A typed excess is one of deferrals. What employers put into Trump accounts isn't a deferral, so it is always added.
    const figuredExcessDeferral = r2(excess - excessInBox1 + section457OnLine1h);
    const excessDeferralOnLine1h = p.typedExcess !== null ? r2(p.typedExcess) : figuredExcessDeferral;
    const line1h = r2(excessDeferralOnLine1h + trumpAccountExcess);
    const whose = p.who === 'spouse' ? 'Spouse' : 'Taxpayer';
    if (excess > 0 && age === null) {
      notes.push(`Form 1040 line 1h: ${whose}'s elective deferrals are over the limit without catch-up contributions; enter a date of birth so catch-up contributions at 50 or older are allowed for.`);
    }
    if (excess > 0 && pretaxDeferrals > 0 && deferralsInBox1 > 0 && identified === 0) {
      notes.push(`Form 1040 line 1h: ${whose}'s excess deferral is counted as pre-tax deferrals first. If you told the plan that designated Roth contributions were the excess and they were paid back to you, enter that amount (Treas. Reg. 1.402(g)-1(a)).`);
    }
    if (p.typedExcess !== null && Math.abs(p.typedExcess - figuredExcessDeferral) >= 1) {
      notes.push(`Form 1040 line 1h: ${whose}'s typed excess elective deferral (${p.typedExcess}) is used; from W-2 box 12 it would be ${figuredExcessDeferral}.`);
    }
    if (section457Over > 0 && p.typedExcess === null) {
      notes.push(`Form 1040 line 1h: ${whose}'s section 457(b) deferrals (W-2 box 12 codes G and EE) are ${dollarsAndCents(section457Over)} over the limit of ${dollarsAndCents(section457LimitThisYear)}, and ${dollarsAndCents(section457OnLine1h)} of it is added here because it is not in box 1. Your plan may allow a higher limit in the 3 years before its normal retirement age: ask the plan administrator, and enter that limit under excess elective deferrals.`);
    }
    if (trumpAccountExcess > 0) {
      notes.push(`Form 1040 line 1h: ${whose}'s employers put ${dollarsAndCents(trumpAccountContributions)} into Trump accounts (W-2 box 12 code TA); the ${dollarsAndCents(trumpAccountExcess)} over ${dollarsAndCents(trumpAccountLimit ?? 0)} is income.`);
    }
    return {
      who: p.who, pretaxDeferrals, deferralsInBox1, totalDeferrals, onlySimplePlans, limit, catchUpLimit, excess, excessInBox1,
      figuredLine1h, line1h, excessDeferralOnLine1h, section457Deferrals, section457LimitThisYear, section457Over, section457OnLine1h, trumpAccountContributions, trumpAccountExcess,
    };
  });
  return { results, notes };
}
