/**
 * Inputs for the income documents of WP-F4 that do not fit the generic one-amount panels: W-2 box 14 amounts, the
 * box-level fields of each 1099, Form 8949 sales, Schedule C businesses and Form 1098 statements. The rules are in
 * src/income-docs.ts.
 */
import { PLACE_OF_INTEREST_AND_TAXES_LABEL, PLACE_OF_INTEREST_AND_TAXES_OPTIONS } from './home-expenses-ui.js';
import { isPlaceOfInterestAsked } from './schedule-e-rental-properties.js';
import { IncomeSource, IncomeSourceType, RentalPropertyRow, W2Box14Item, W2Box14Kind, W2Data } from './types.js';
import { W2_BOX12_CODES, w2Box12Entries } from './income-docs.js';
import { payrollContributionChoices, recognizePayrollContributionLabel, w2StatesOf } from './state-rules/payroll-contributions.js';

const esc = (v: unknown): string => String(v ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
/** HTML-escape a value for an attribute or text. */
export const escapeHtml = esc;

const BOX14_KINDS: [W2Box14Kind, string][] = [
  ['other', 'Other (no effect on the federal return)'],
  ['rrta_compensation', 'Railroad: RRTA compensation and tips'],
  ['rrta_tier1', 'Railroad: Tier 1 RRTA tax'],
  ['rrta_medicare', 'Railroad: Medicare tax on RRTA compensation'],
  ['rrta_additional_medicare', 'Railroad: Additional Medicare Tax withheld on RRTA compensation'],
  ['state_benefit_fund', 'State payroll contribution: disability, family leave or unemployment (e.g. CA SDI, NJ FLI)'],
  ['qualified_overtime', 'Qualified overtime compensation (2025)'],
  ['qualified_tips', 'Qualified tips (2025)'],
];

/**
 * WP-P1: which state payroll contribution a 'state_benefit_fund' amount is. The first choice follows the label (shown
 * when the label is one the app recognises for the W-2's states); "Not listed" leaves the amount with no effect.
 */
function renderBox14ContributionChoice(w2: W2Data, it: W2Box14Item, i: number): string {
  const fromLabel = recognizePayrollContributionLabel(it.label, w2StatesOf(w2, ''));
  const chosen = it.payrollContribution || '';
  const choices = payrollContributionChoices();
  const labelName = fromLabel ? (choices.find(([id]) => id === fromLabel) || [fromLabel, fromLabel])[1] : '';
  return `<select class="w2-input" style="max-width:320px" title="Which state contribution this is" data-box14-w2="${w2.id}" data-box14-index="${i}" data-box14-field="payrollContribution">
        <option value="" ${chosen ? '' : 'selected'}>${esc(fromLabel ? `From the label: ${labelName}` : 'Not listed (no effect)')}</option>
        ${choices.map(([id, label]) => `<option value="${id}" ${chosen === id ? 'selected' : ''}>${esc(label)}</option>`).join('')}
      </select>`;
}

/**
 * WP-P1: when a box 14 label is one states and payroll providers print for a contribution of one of the W-2's states
 * ("CASDI", "NJ FLI", "UI/WF/SWF"), an amount still marked "Other" becomes a state payroll contribution. Returns true
 * when the kind changed. A label the app does not recognise stays as typed and has no effect.
 */
export function markRecognizedBox14Contribution(w2: W2Data, item: W2Box14Item): boolean {
  if (item.kind && item.kind !== 'other') return false;
  if (!recognizePayrollContributionLabel(item.label, w2StatesOf(w2, ''))) return false;
  item.kind = 'state_benefit_fund';
  return true;
}

/** The box 14 amounts editor and a line on what each box 12 code entered does, shown under a W-2. */
/**
 * Boxes 3 to 6 and 16 follow box 1 while it is typed, as on most W-2s, until one of them holds an amount of its own.
 * `wagesBefore` is box 1 before the last key.
 */
export function fillBoxesThatFollowBox1(w2: W2Data, wagesBefore: number, socialSecurityWageBase: number): void {
  const cents = (n: number) => Math.round(n * 100) / 100;
  const boxesFor = (wages: number) => {
    const socialSecurityWages = Math.min(wages, socialSecurityWageBase);
    return { box3: socialSecurityWages, box4: cents(socialSecurityWages * 0.062), box5: wages, box6: cents(wages * 0.0145) };
  };
  const before = boxesFor(wagesBefore), now = boxesFor(w2.box1);
  if (w2.box3 === before.box3 && w2.box4 === before.box4) { w2.box3 = now.box3; w2.box4 = now.box4; }
  if (w2.box5 === before.box5 && w2.box6 === before.box6) { w2.box5 = now.box5; w2.box6 = now.box6; }
  if (w2.states && w2.states.length === 1 && w2.states[0].stateWages === wagesBefore) w2.states[0].stateWages = w2.box1;
}

/** What the box 12 codes of a W-2 stand for, as HTML. */
export function box12CodeMeanings(w2: W2Data): string {
  const codes = w2Box12Entries(w2).map(e => `${esc(e.code)}: ${esc(W2_BOX12_CODES[e.code] || 'code not recognized; check the W-2 instructions')}`);
  return codes.length ? `Box 12: ${codes.join('; ')}.` : '';
}

export function renderW2Box14Items(w2: W2Data): string {
  const items = w2.box14Items || [];
  const rows = items.map((it, i) => `
    <div class="w2-extra-row" data-box14-row="${w2.id}-${i}">
      <input type="text" class="w2-input" style="padding-left:0.5rem;max-width:180px" placeholder="Label as printed" aria-label="Box 14 label" value="${esc(it.label)}" data-box14-w2="${w2.id}" data-box14-index="${i}" data-box14-field="label">
      <div class="w2-input-wrapper" style="max-width:140px"><span class="currency-symbol">$</span><input type="number" step="any" class="w2-input" value="${Number(it.amount) || 0}" data-box14-w2="${w2.id}" data-box14-index="${i}" data-box14-field="amount" aria-label="Box 14 amount"></div>
      <select class="w2-input" style="max-width:320px" data-box14-w2="${w2.id}" data-box14-index="${i}" data-box14-field="kind" aria-label="What the box 14 amount is">
        ${BOX14_KINDS.map(([k, label]) => `<option value="${k}" ${(it.kind || 'other') === k ? 'selected' : ''}>${esc(label)}</option>`).join('')}
      </select>
      ${it.kind === 'state_benefit_fund' ? renderBox14ContributionChoice(w2, it, i) : ''}
      <button type="button" class="btn btn-sm" data-box14-remove="${w2.id}" data-box14-index="${i}" title="Remove">✕</button>
    </div>`).join('');
  return `
    <div class="w2-extra-section" id="w2-${w2.id}-extras">
      <div class="w2-extra-title">Box 14 amounts that matter for the return</div>
      ${rows || '<div class="w2-extra-hint">None entered. Add railroad (RRTA) amounts, or state contributions shown in box 14 (disability, family leave, unemployment: CA SDI, NJ UI/WF/SWF, DI and FLI, NY PFL, RI TDI, ...).</div>'}
      <button type="button" class="btn btn-outline btn-sm" data-box14-add="${w2.id}">+ Add box 14 amount</button>
      <div class="w2-extra-hint" id="w2-${w2.id}-box12-meanings">${box12CodeMeanings(w2)}</div>
    </div>`;
}

export function bindW2Box14Items(w2: W2Data, onChange: () => void, rerender: () => void): void {
  // A new kind shows or hides the contribution choice. Only that part of the row changes, so the keyboard keeps its place.
  const showKind = (i: number) => {
    const item = (w2.box14Items || [])[i];
    const row = document.querySelector<HTMLElement>(`[data-box14-row="${w2.id}-${i}"]`);
    const kind = row && row.querySelector<HTMLSelectElement>('[data-box14-field="kind"]');
    if (!item || !row || !kind) return;
    kind.value = item.kind || 'other';
    row.querySelector('[data-box14-field="payrollContribution"]')?.remove();
    if (item.kind !== 'state_benefit_fund') return;
    kind.insertAdjacentHTML('afterend', renderBox14ContributionChoice(w2, item, i));
    row.querySelectorAll<HTMLSelectElement>('[data-box14-field="payrollContribution"]').forEach(bindField);
  };
  const bindField = (el: HTMLInputElement | HTMLSelectElement) => {
    const i = parseInt(el.dataset.box14Index || '', 10);
    const field = el.dataset.box14Field as keyof W2Box14Item;
    el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', () => {
      const item = (w2.box14Items || [])[i];
      if (!item) return;
      if (field === 'amount') item.amount = Number(el.value) || 0;
      else if (field === 'kind') item.kind = el.value as W2Box14Kind;
      else if (field === 'payrollContribution') item.payrollContribution = (el.value || undefined) as W2Box14Item['payrollContribution'];
      else item.label = el.value;
      onChange();
      if (field === 'kind') showKind(i);
    });
    // A finished label the app recognises marks the amount as a state payroll contribution (WP-P1).
    if (field === 'label') el.addEventListener('change', () => {
      const item = (w2.box14Items || [])[i];
      if (item && markRecognizedBox14Contribution(w2, item)) { showKind(i); onChange(); }
    });
  };
  document.querySelectorAll<HTMLInputElement | HTMLSelectElement>(`[data-box14-w2="${w2.id}"]`).forEach(bindField);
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
  /** Left out: always shown. */
  shownWhen?: (incomeSourceShown: IncomeSource) => boolean;
}

// The General Rule boxes of Form 1099-R, by the kind of annuity chosen.
const isGeneralRuleChosen = (incomeSourceShown: IncomeSource) => !!incomeSourceShown.annuityContractKind;
const isExclusionAlreadyKnown = (incomeSourceShown: IncomeSource) => incomeSourceShown.annuityContractKind === 'exclusion_known';
const isExpectedReturnFigured = (incomeSourceShown: IncomeSource) => isGeneralRuleChosen(incomeSourceShown) && !isExclusionAlreadyKnown(incomeSourceShown);
const isPaidForTwoLives = (incomeSourceShown: IncomeSource) => ['joint_and_survivor', 'changes_at_first_death'].includes(String(incomeSourceShown.annuityContractKind));
const isPaidForSetYears = (incomeSourceShown: IncomeSource) => ['fixed_period', 'life_or_period'].includes(String(incomeSourceShown.annuityContractKind));

/** The label of the main amount field, per document. */
export const SOURCE_AMOUNT_LABEL: Partial<Record<IncomeSourceType, string>> = {
  '1099-INT': 'Box 1 Interest income',
  '1099-DIV': 'Box 1a Total ordinary dividends',
  '1099-R': 'Box 2a Taxable amount',
  'SSA-1099': 'Box 5 Net benefits (minus if repayments were larger)',
  '1099-G': 'Box 1 Unemployment compensation',
};

/** The box fields of each document beyond the main amount, the payer and federal withholding (box 4). */
export const SOURCE_BOX_FIELDS: Partial<Record<IncomeSourceType, SourceBoxField[]>> = {
  'Schedule K-1': [
    { field: 'k1Passive', label: 'Passive activity', kind: 'check' },
    { field: 'partnershipSeEarnings', label: 'Box 14 code A Self-employment earnings (Form 1065)', kind: 'money' },
    { field: 'k1Qbi', label: 'Section 199A qualified business income or loss (box 20 code Z / box 17 code V; empty: the amount above)', kind: 'money' },
    { field: 'k1W2Wages', label: 'Section 199A W-2 wages', kind: 'money' },
    { field: 'k1Ubia', label: 'Section 199A UBIA of qualified property', kind: 'money' },
    { field: 'sstb', label: 'Specified service trade or business', kind: 'check' },
    { field: 'qualifiedTips', label: 'Qualified tips you received in the partnership\'s business', kind: 'money', title: 'Schedule 1-A line 5, limited to the K-1 net income less your allocable deductions.' },
    { field: 'tippedOccupationCode', label: 'Treasury Tipped Occupation Code of the work', kind: 'text' },
    { field: 'foreignTaxPaid', label: 'Foreign taxes paid or accrued (Schedule K-3 Part III)', kind: 'money', title: 'Form 1116 Part II, in U.S. dollars.' },
    { field: 'foreignSourceIncome', label: 'Form 1116: foreign source income in this K-1 (empty: the amount above)', kind: 'money', title: 'Schedule K-3 Part II, gross foreign source income of your share.' },
    { field: 'foreignIncomeCategory', label: 'Form 1116 category of that income', kind: 'select', options: [['passive', 'Passive (interest, dividends, rents, royalties)'], ['general', 'General (business income)']] },
    { field: 'foreignCountry', label: 'Foreign country', kind: 'text' },
    { field: 'k1RentalRealEstateActiveParticipation', label: 'Passive: rental real estate in which you actively participated (Form 8582 Part IV)', kind: 'check' },
    { field: 'k1NotTradeOrBusiness', label: 'Not from a trade or business (left out of Form 461 and of the section 179 income limit)', kind: 'check' },
    { field: 'k1PriorYearUnallowedLoss', label: 'Passive: unallowed loss from earlier years (last year\'s Form 8582)', kind: 'money' },
  ],
  'SSA-1099': [
    { field: 'medicarePremiums', label: 'Medicare premiums deducted (Part B, C and D, shown in the box 3 description)', kind: 'money', title: 'Added to medical expenses on Schedule A line 1 (Pub. 915).' },
    { field: 'repaymentTaxedEarlier', label: 'Negative box 5 only: part that was benefits taxed in earlier years', kind: 'money', title: 'Pub. 915: over $3,000 in total it is deducted on Schedule A line 16, or the IRC 1341 credit below is taken if that gives less tax. $3,000 or less can\'t be deducted.' },
    { field: 'repaymentTaxDecrease', label: 'Negative box 5 only: decrease in earlier years\' tax without the repaid benefits (IRC 1341)', kind: 'money', title: 'Pub. 915 method 2 step 2c: refigure each earlier year\'s taxable benefits as if its benefits were reduced by the part repaid, refigure that year\'s tax, and enter the total decrease.' },
  ],
  '1099-G': [
    { field: 'stateRefund', label: 'Box 2 State or local income tax refund', kind: 'money', title: 'Taxable only if you itemized that year; enter that year\'s Schedule A figures in the Refunds of Last Year\'s Deductions panel. If the state return was joint and you aren\'t filing jointly with that person now, enter only your share.' },
    { field: 'refundTaxYear', label: 'Box 3 Tax year of the refund (blank means last year)', kind: 'number' },
  ],
  '1099-NEC': [
    { field: 'businessId', label: 'Schedule C business', kind: 'select', title: 'Link the form to a business to deduct that business\'s expenses (and allow a loss).' },
    { field: 'goldenParachutePayments', label: 'Box 3 Excess golden parachute payments', kind: 'money' },
    { field: 'qualifiedTips', label: 'Qualified tips included (2026: box 1(b); 2025: from your records)', kind: 'money', title: 'Schedule 1-A Part II. Only tips that are part of the amount on this form count.' },
    { field: 'tippedOccupationCode', label: 'Treasury Tipped Occupation Code of the work', kind: 'text', title: 'See IRS.gov/TippedOccupations (for example 802 for rideshare drivers).' },
    { field: 'qualifiedOvertime', label: 'Qualified overtime included (2026: box 1d; 2025: the FLSA premium)', kind: 'money', title: 'Schedule 1-A line 14b: only the "half" of time-and-a-half required by the FLSA.' },
  ],
  'Schedule F': [
    { field: 'qualifiedTips', label: 'Qualified tips received in the farm business', kind: 'money', title: 'Schedule 1-A line 5, limited to the farm\'s net profit less your allocable deductions.' },
    { field: 'tippedOccupationCode', label: 'Treasury Tipped Occupation Code of the work', kind: 'text' },
  ],
  '1099-MISC': [
    { field: 'qualifiedTips', label: 'Qualified tips included (2026: box 13(a); 2025: from your records)', kind: 'money', title: 'Schedule 1-A line 5: tips received in a trade or business, limited to its net income.' },
    { field: 'tippedOccupationCode', label: 'Treasury Tipped Occupation Code of the work', kind: 'text' },
    { field: 'nonqualifiedDeferredCompensation', label: 'Box 15 Nonqualified deferred compensation (included in the amount above)', kind: 'money', title: 'Income under a plan that fails section 409A: 20% additional tax on Schedule 2 line 17h (13h from 2026).' },
    { field: 'goldenParachutePayments', label: '2024 form: box 14 Excess golden parachute payments', kind: 'money', title: '20% excise tax on Schedule 2 line 17k. From 2025 the payment is on Form 1099-NEC box 3 instead.' },
    { field: 'qualifiedOvertime', label: 'Qualified overtime included (2026: box 14; 2025: the FLSA premium)', kind: 'money', title: 'Schedule 1-A line 14b.' },
  ],
  '1099-K': [
    { field: 'businessId', label: 'Schedule C business', kind: 'select' },
    { field: 'notIncomeAmount', label: 'Part of box 1(a) in error or for personal items sold at a loss', kind: 'money', title: 'Gifts, reimbursements and personal items sold for less than you paid: not income. Shown in the entry space at the top of Schedule 1.' },
    { field: 'reportedElsewhereAmount', label: 'Part of box 1(a) reported elsewhere (e.g. personal items sold at a gain)', kind: 'money', title: 'Left out of Schedule C. Enter a personal item sold at a gain as a sale on Form 8949 (capital gains panel).' },
    { field: 'qualifiedTips', label: 'Qualified tips included (2026: box 1(c); 2025: from your records)', kind: 'money', title: 'Schedule 1-A Part II.' },
    { field: 'tippedOccupationCode', label: 'Treasury Tipped Occupation Code of the work', kind: 'text' },
  ],
  '1099-R': [
    { field: 'grossDistribution', label: 'Box 1 Gross distribution', kind: 'money' },
    { field: 'taxableNotDetermined', label: 'Box 2b Taxable amount not determined', kind: 'check' },
    { field: 'employeeContributions', label: 'Box 5 Employee contributions', kind: 'money' },
    { field: 'distributionCode', label: 'Box 7 Distribution code(s)', kind: 'text', title: 'For example 7 (normal), 1 (early, no exception), 2, 3, 4, G (direct rollover), Q (qualified Roth), T.' },
    { field: 'iraSepSimple', label: 'Box 7 IRA/SEP/SIMPLE checked', kind: 'check' },
    { field: 'correctiveExcessDeferralOfThisYear', label: 'Code 8: part that pays back this year\'s contributions over the 401(k) or 403(b) limit', kind: 'money', title: 'That part is already income from your W-2, so it is not added again. If only part of the excess was paid back, divide the payment between the excess and its earnings in proportion.' },
    { field: 'correctiveHasNoExcessDeferralOfThisYear', label: 'Code 8: only earnings, or contributions returned because the plan failed its test for highly paid employees', kind: 'check' },
    { field: 'correctiveReceivedAfterApril15', label: 'Code P: you received it after April 15', kind: 'check', title: 'A payment after April 15 of the year after the contributions is taxed in both years.' },
    { field: 'correctiveDistributionLoss', label: 'Codes 8 and P: loss on the excess paid back', kind: 'money' },
    { field: 'rolledOver', label: 'Amount you rolled over within 60 days', kind: 'money' },
    { field: 'qcdAmount', label: 'Paid directly to charity (QCD, age 70 1/2+)', kind: 'money' },
    { field: 'publicSafetyOfficerPremiums', label: 'Retired public safety officer: health or long-term care premiums paid from this distribution', kind: 'money', title: 'Only from a governmental plan of the employer you retired from as a law enforcement officer, firefighter, chaplain or rescue or ambulance crew member. Up to $3,000 a year is excluded.' },
    { field: 'rothFiveYearMet', label: 'Code T: Roth IRA funded at least 5 years before this year', kind: 'check' },
    { field: 'earlyDistributionExceptionNumber', label: 'Form 5329 line 2: exception number for this early distribution (code 1, J or S)', kind: 'select', options: [['', 'None'], ['01', '01'], ['02', '02'], ['03', '03'], ['04', '04'], ['05', '05'], ['06', '06'], ['07', '07'], ['08', '08'], ['09', '09'], ['10', '10'], ['11', '11'], ['12', '12'], ['13', '13'], ['14', '14'], ['15', '15'], ['16', '16'], ['17', '17'], ['18', '18'], ['19', '19'], ['20', '20'], ['21', '21'], ['22', '22'], ['23', '23'], ['24', '24']], title: '01 separation from service at 55 (not IRAs), 02 equal periodic payments, 03 disability, 04 death, 05 medical expenses over 7.5% of AGI, 06 QDRO (not IRAs), 07 health insurance while unemployed (IRAs), 08 higher education (IRAs), 09 first home up to $10,000 (IRAs), 10 IRS levy, 11 reservists, 12 age 59 1/2 or older, 13 section 457 plan, 14-18 other plan rules, 19 birth or adoption up to $5,000, 20 terminal illness, 21 corrective distribution of earnings, 22 domestic abuse, 23 emergency up to $1,000, 24 (2026) long-term care.' },
    { field: 'earlyDistributionExceptionAmount', label: 'Form 5329 line 2: amount of this distribution the exception covers', kind: 'money' },
    { field: 'planBalanceAtDistribution', label: 'Exceptions 22, 23, 24: vested plan balance (IRA: total interest) when paid', kind: 'money' },
    { field: 'longTermCarePremiums', label: 'Exception 24 (2026): long-term care insurance premiums paid this year', kind: 'money' },
    { field: 'convertedToRoth', label: 'Traditional IRA: amount converted to a Roth IRA (Form 8606 line 8)', kind: 'money', title: 'The net amount moved from a traditional, SEP or SIMPLE IRA into a Roth IRA, less any part recharacterized back. Used with a Form 8606 row in the IRA panel.' },
    { field: 'costInPlan', label: 'Your cost in the plan or contract (box 9b)', kind: 'money', title: 'Only for a pension or annuity with after-tax contributions when box 2a is blank.' },
    { field: 'annuityStartDate', label: 'Annuity starting date', kind: 'date' },
    { field: 'ageAtAnnuityStart', label: 'Age at annuity start', kind: 'number', title: 'For the General Rule, the age at the birthday nearest the starting date.' },
    { field: 'combinedAgesAtAnnuityStart', label: 'Simplified Method: combined ages (joint and survivor)', kind: 'number' },
    { field: 'monthsPaid', label: 'Simplified Method: months paid this year', kind: 'number' },
    { field: 'previouslyRecovered', label: 'Recovered tax free in earlier years', kind: 'money' },
    { field: 'annuityContractKind', label: 'General Rule (Pub. 939): kind of annuity', kind: 'select', options: [['', 'Not used'], ['single_life', 'Paid for one life'], ['joint_and_survivor', 'Paid for your life, then to a survivor'], ['changes_at_first_death', 'Paid while both live; changes or stops at the first death'], ['fixed_period', 'Paid for a fixed number of years'], ['life_or_period', 'Paid for life, but at most a number of years'], ['exclusion_known', 'Tax-free part already figured when it started']], title: 'For an annuity you bought, or a plan that can\'t use the Simplified Method. Needs box 2b checked and box 2a empty.' },
    { field: 'firstRegularAnnuityPayment', label: 'General Rule: first regular payment (before any increase)', kind: 'money', shownWhen: isGeneralRuleChosen },
    { field: 'annuityPaymentsReceivedThisYear', label: 'General Rule: number of payments received this year', kind: 'number', shownWhen: isGeneralRuleChosen },
    { field: 'exclusionPercentageFiguredBefore', label: 'General Rule: exclusion percentage from the first year', kind: 'number', shownWhen: isExclusionAlreadyKnown, title: 'In percent, such as 45. It never changes.' },
    { field: 'taxFreeAmountPerPayment', label: 'General Rule: or the tax-free part of each payment', kind: 'money', shownWhen: isExclusionAlreadyKnown },
    { field: 'annuityPaymentsPerYear', label: 'General Rule: how often it is paid', kind: 'select', options: [['', 'Every month'], ['4', 'Every 3 months'], ['2', 'Every 6 months'], ['1', 'Once a year']], shownWhen: isExpectedReturnFigured },
    { field: 'monthsToFirstAnnuityPayment', label: 'General Rule: whole months from the starting date to the first payment (if not paid monthly)', kind: 'number', shownWhen: isExpectedReturnFigured },
    { field: 'ageOfSecondAnnuitant', label: 'General Rule: the other person\'s age at the birthday nearest the start', kind: 'number', shownWhen: isPaidForTwoLives },
    { field: 'annuityPaymentAfterFirstDeath', label: 'General Rule: each payment after the first death (blank: the same, or none if it stops)', kind: 'money', shownWhen: isPaidForTwoLives },
    { field: 'annuityPaidToSurvivorNow', label: 'General Rule: the payments now go to the survivor', kind: 'check', shownWhen: isPaidForTwoLives },
    { field: 'annuityPeriodYears', label: 'General Rule: number of years', kind: 'number', shownWhen: isPaidForSetYears },
    { field: 'annuityPaymentIsVariable', label: 'General Rule: variable annuity (payments change with investments)', kind: 'check', shownWhen: isExpectedReturnFigured },
    { field: 'annuityGuaranteedAmount', label: 'General Rule: total the contract guarantees to pay back, if any', kind: 'money', shownWhen: isExpectedReturnFigured },
    { field: 'annuityRefundFeatureValue', label: 'General Rule: value of the refund feature, only if the IRS figured it (leave blank otherwise)', kind: 'money', shownWhen: isExpectedReturnFigured },
    { field: 'otherAnnuitiesExpectedReturn', label: 'General Rule: expected return of children\'s annuities under the same contract', kind: 'money', shownWhen: isExpectedReturnFigured, title: 'For each child: yearly payment times the Table VIII multiple in Pub. 939.' },
  ],
  '1099-DIV': [
    { field: 'capitalGainDistributions', label: 'Box 2a Total capital gain distributions', kind: 'money' },
    { field: 'unrecaptured1250Distributions', label: 'Box 2b Unrecaptured sec. 1250 gain', kind: 'money' },
    { field: 'section1202Gain', label: 'Box 2c Section 1202 gain', kind: 'money' },
    { field: 'collectiblesDistributions', label: 'Box 2d Collectibles (28%) gain', kind: 'money' },
    { field: 'nondividendDistributions', label: 'Box 3 Nondividend distributions', kind: 'money', title: 'A return of capital: it lowers your basis and is not income until the basis is used up.' },
    { field: 'section199aDividends', label: 'Box 5 Section 199A dividends', kind: 'money' },
    { field: 'foreignTaxPaid', label: 'Box 7 Foreign tax paid', kind: 'money' },
    { field: 'foreignSourceIncome', label: 'Form 1116: foreign source part of box 1a', kind: 'money', title: "Form 1116: from the payer's year-end statement (for a fund, its foreign source income by country). Empty: the whole taxable amount of this form is taken as foreign source." },
    { field: 'foreignSourceQualifiedDividends', label: 'Form 1116: foreign source part of box 1b (empty: the same share as above)', kind: 'money' },
    { field: 'foreignSourceCapitalGainDistributions', label: 'Form 1116: foreign source part of box 2a', kind: 'money' },
    { field: 'foreignCountry', label: 'Foreign country (box 8)', kind: 'text' },
    { field: 'exemptInterestDividends', label: 'Box 12 Exempt-interest dividends', kind: 'money' },
    { field: 'privateActivityBondInterest', label: 'Box 13 Private activity bond interest dividends', kind: 'money' },
    { field: 'nomineeAmount', label: 'Part that belongs to someone else (nominee)', kind: 'money' },
  ],
  '1099-INT': [
    { field: 'earlyWithdrawalPenalty', label: 'Box 2 Early withdrawal penalty', kind: 'money' },
    { field: 'treasuryInterest', label: 'Box 3 U.S. savings bond / Treasury interest', kind: 'money' },
    { field: 'foreignTaxPaid', label: 'Box 6 Foreign tax paid', kind: 'money' },
    { field: 'foreignSourceIncome', label: 'Form 1116: foreign source part of the interest', kind: 'money', title: "Form 1116: from the payer's year-end statement (for a fund, its foreign source income by country). Empty: the whole taxable amount of this form is taken as foreign source." },
    { field: 'foreignCountry', label: 'Foreign country (box 7)', kind: 'text' },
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
export function renderSourceBoxFields(src: IncomeSource, businesses: { id: number; name: string }[] = []): string {
  const fields = (SOURCE_BOX_FIELDS[src.type] || []).filter(boxField => !boxField.shownWhen || boxField.shownWhen(src));
  return fields.map(f => {
    if (f.field === 'businessId') {
      f = { ...f, options: [['', 'Not linked (Business Expenses total applies)'], ...businesses.map(b => [String(b.id), b.name || `Business ${b.id}`] as [string, string])] };
    }
    const v = (src as unknown as Record<string, unknown>)[String(f.field)];
    const inputId = `input-source-${src.id}-${String(f.field)}`;
    const attrs = `id="${inputId}" data-src-id="${src.id}" data-src-field="${String(f.field)}"`;
    const title = f.title ? ` title="${esc(f.title)}"` : '';
    if (f.kind === 'check') {
      return `<div${title}><label class="panel-input-label" style="display:flex;align-items:center;gap:0.4rem;"><input type="checkbox" ${attrs} ${v ? 'checked' : ''}><span>${esc(f.label)}</span></label></div>`;
    }
    if (f.kind === 'select') {
      const opts = (f.options || []).map(([val, label]) => `<option value="${esc(val)}" ${String(v ?? '') === val ? 'selected' : ''}>${esc(label)}</option>`).join('');
      return `<div${title}><label class="panel-input-label" for="${inputId}">${esc(f.label)}</label><select class="w2-input" ${attrs}>${opts}</select></div>`;
    }
    if (f.kind === 'text' || f.kind === 'date') {
      return `<div${title}><label class="panel-input-label" for="${inputId}">${esc(f.label)}</label><input type="${f.kind}" class="w2-input" style="padding-left:0.65rem;" ${attrs} value="${esc(v)}"></div>`;
    }
    if (f.kind === 'number') {
      return `<div${title}><label class="panel-input-label" for="${inputId}">${esc(f.label)}</label><input type="number" step="1" min="0" class="w2-input" style="padding-left:0.65rem;" ${attrs} value="${amountShown(v)}" placeholder="${amountPlaceholder(f)}"></div>`;
    }
    return `<div${title}><label class="panel-input-label" for="${inputId}">${esc(f.label)}</label><div class="w2-input-wrapper"><span class="currency-symbol">$</span><input type="number" step="any" class="w2-input" ${attrs} value="${amountShown(v)}" placeholder="${amountPlaceholder(f)}"></div></div>`;
  }).join('');
}

/** A field of a row in a document list (Form 8949 sales, Schedule C businesses, Form 1098 statements). */
export interface DocListField {
  key: string;
  label: string;
  kind: 'money' | 'signed' | 'check' | 'text' | 'select' | 'number' | 'date';
  options?: [string, string][];
  title?: string;
  /** A bank number: the browser neither remembers it nor sends it to a spelling service. */
  isBankNumber?: boolean;
  /** Shown only for the rows it applies to. What was entered stays saved while it is hidden. */
  isShownFor?: (rowOfList: Record<string, unknown>) => boolean;
  /** The answer decides which other fields are shown, so the list is drawn again: at once after a choice, and when a typed
   * value is finished (the filer leaves the field). */
  changesFieldsShown?: boolean;
  /** A number that isn't always whole. */
  stepOfNumberBox?: 'any';
}

/**
 * A choice without an empty first option shows its first option as chosen, so save it: until the user picked something
 * else the row held nothing, and the engine ignored the amount beside it. Returns true when a choice was filled in.
 */
export function saveChoicesShownFirst(row: Record<string, unknown>, fields: DocListField[]): boolean {
  let isChanged = false;
  fields.forEach(f => {
    const first = f.kind === 'select' && f.options && f.options.length ? f.options[0][0] : '';
    if (!first || f.key.includes('.') || (row[f.key] !== undefined && row[f.key] !== null && row[f.key] !== '')) return;
    row[f.key] = first;
    isChanged = true;
  });
  return isChanged;
}

/** An amount not entered yet shows as an empty box, because several inputs use another figure when they are left empty. */
const amountShown = (v: unknown): string => (v === undefined || v === null || v === '' ? '' : String(Number(v) || 0));

/** The gray 0 in an empty box, but not where the label says that an empty box means something else. */
const amountPlaceholder = (f: { label: string; title?: string }): string => (/\b(empty|blank)\b/i.test(`${f.label} ${f.title || ''}`) ? '' : '0');

/** Saves a typed amount. A box the filer cleared counts as not entered, which for some inputs differs from zero. */
export function saveAmount(target: Record<string, unknown>, key: string, typed: string): void {
  if (typed === '') delete target[key];
  else target[key] = Number(typed) || 0;
}

/** HTML for a list of document rows. `list` names the list in data attributes; each row is a plain object. */
export function renderDocList(list: string, title: string, rows: Record<string, unknown>[], fields: DocListField[], addLabel: string, rowNote?: (i: number) => string, noRemove = false): string {
  const body = rows.map((row, i) => {
    const cells = fields.filter(f => !f.isShownFor || f.isShownFor(row)).map(f => {
      const v = f.key.includes('.') ? (row[f.key.split('.')[0]] as Record<string, unknown> | undefined)?.[f.key.split('.')[1]] : row[f.key];
      const a = `data-doclist="${list}" data-doc-index="${i}" data-doc-field="${f.key}" data-doc-kind="${f.kind}"${f.changesFieldsShown ? ' data-doc-changes-fields="1"' : ''}`;
      const t = f.title ? ` title="${esc(f.title)}"` : '';
      if (f.kind === 'check') return `<label class="doc-check"${t}><input type="checkbox" ${a} ${v ? 'checked' : ''}> ${esc(f.label)}</label>`;
      if (f.kind === 'select') {
        const o = (f.options || []).map(([val, lab]) => `<option value="${esc(val)}" ${String(v ?? '') === val ? 'selected' : ''}>${esc(lab)}</option>`).join('');
        return `<label${t}>${esc(f.label)}<select class="w2-input" ${a}>${o}</select></label>`;
      }
      if (f.kind === 'text' || f.kind === 'date') return `<label${t}>${esc(f.label)}<input type="${f.kind}" class="w2-input" style="padding-left:0.5rem"${f.isBankNumber ? ' autocomplete="off" spellcheck="false" inputmode="text"' : ''} ${a} value="${esc(v)}"></label>`;
      const stepOfNumberBox = f.kind === 'number' && !f.stepOfNumberBox ? '1' : 'any';
      const min = f.kind === 'signed' ? '' : ' min="0"';
      return `<label${t}>${esc(f.label)}<input type="number" step="${stepOfNumberBox}"${min} class="w2-input" style="padding-left:0.5rem" ${a} value="${amountShown(v)}" placeholder="${amountPlaceholder(f)}"></label>`;
    }).join('');
    return `<div class="doc-list-row" data-doclist-row="${list}-${i}">
      ${noRemove ? '' : `<div class="doc-list-head"><strong>${esc(String(row.description || row.name || row.lender || `${title} ${i + 1}`))}</strong>
        <button type="button" class="btn btn-sm" data-doclist-remove="${list}" data-doc-index="${i}" title="Remove">✕</button></div>`}
      <div class="doc-list-fields">${cells}</div>
      ${rowNote ? `<div class="doc-result-note">${rowNote(i)}</div>` : ''}
    </div>`;
  }).join('');
  return `<div class="w2-extra-section" data-doclist-section="${list}">
    <div class="w2-extra-title">${esc(title)}</div>
    ${body || '<div class="w2-extra-hint">None entered.</div>'}
    ${addLabel ? `<button type="button" class="btn btn-outline btn-sm" data-doclist-add="${list}">${esc(addLabel)}</button>` : ''}
  </div>`;
}

const selectorOfDocField = ({ doclist, docIndex, docField }: DOMStringMap) => `[data-doclist="${doclist}"][data-doc-index="${docIndex}"][data-doc-field="${docField}"]`;
let isPointerPressed = false;
if (typeof document !== 'undefined') {
  document.addEventListener('pointerdown', () => { isPointerPressed = true; }, true);
  ['pointerup', 'pointercancel'].forEach(endOfPress => document.addEventListener(endOfPress, () => { isPointerPressed = false; }, true));
}
/**
 * Draws the list again after a typed value that decides which fields are shown. It does so in the event that ends the
 * move to the next field (its focus, or the click that is under way), so that the next field keeps the focus, no key typed
 * in it is lost, and a click on a button still counts. Not on "change": a date box sends that for every digit of the year.
 */
function redrawWhenTypingIsFinished(typedField: HTMLInputElement, rerender: () => void): void {
  const valueWhenDrawn = typedField.value;
  typedField.addEventListener('blur', () => {
    if (typedField.value === valueWhenDrawn) return;
    document.addEventListener(isPointerPressed ? 'click' : 'focusin', () => {
      if (!typedField.isConnected) return; // drawn again already
      const elementWithTheFocus = document.activeElement as HTMLElement | null;
      const selectorOfFocused = elementWithTheFocus?.dataset?.doclist ? selectorOfDocField(elementWithTheFocus.dataset) : '';
      rerender();
      if (selectorOfFocused) document.querySelector<HTMLElement>(selectorOfFocused)?.focus();
    }, { once: true });
  });
}

/** Bind a list rendered by renderDocList. getRows returns the live array (created when missing). */
export function bindDocList(list: string, getRows: () => Record<string, unknown>[], makeRow: (id: number) => Record<string, unknown>, onChange: () => void, rerender: () => void, onRemove?: (i: number) => void): void {
  document.querySelectorAll<HTMLInputElement | HTMLSelectElement>(`[data-doclist="${list}"]`).forEach(el => {
    if (el.dataset.docBound) return;
    el.dataset.docBound = '1';
    const i = parseInt(el.dataset.docIndex || '', 10);
    const key = el.dataset.docField || '';
    const kind = el.dataset.docKind;
    const isChosenNotTyped = el.tagName === 'SELECT' || kind === 'check';
    if (!isChosenNotTyped && el.dataset.docChangesFields) redrawWhenTypingIsFinished(el as HTMLInputElement, rerender);
    el.addEventListener(isChosenNotTyped ? 'change' : 'input', () => {
      const row = getRows()[i];
      if (!row) return;
      let target: Record<string, unknown> = row;
      let k = key;
      if (key.includes('.')) {
        const [outer, inner] = key.split('.');
        target = (row[outer] ??= {}) as Record<string, unknown>;
        k = inner;
      }
      if (kind === 'check') target[k] = (el as HTMLInputElement).checked;
      else if (kind === 'money' || kind === 'signed' || kind === 'number') saveAmount(target, k, el.value);
      else target[k] = el.value;
      onChange();
      if (isChosenNotTyped && el.dataset.docChangesFields) {
        rerender();
        // The list was drawn again: someone stepping through the choices with the keyboard stays in the same field.
        document.querySelector<HTMLSelectElement>(`[data-doclist="${list}"][data-doc-index="${i}"][data-doc-field="${key}"]`)?.focus();
      }
    });
  });
  document.querySelectorAll<HTMLButtonElement>(`[data-doclist-add="${list}"]`).forEach(btn => {
    if (btn.dataset.docBound) return;
    btn.dataset.docBound = '1';
    btn.addEventListener('click', () => {
      const rows = getRows();
      const id = rows.reduce((m, r) => Math.max(m, Number(r.id) || 0), 0) + 1;
      rows.push(makeRow(id));
      rerender();
      onChange();
    });
  });
  document.querySelectorAll<HTMLButtonElement>(`[data-doclist-remove="${list}"]`).forEach(btn => {
    if (btn.dataset.docBound) return;
    btn.dataset.docBound = '1';
    btn.addEventListener('click', () => {
      const i = parseInt(btn.dataset.docIndex || '', 10);
      if (onRemove) onRemove(i);
      else getRows().splice(i, 1);
      rerender();
      onChange();
    });
  });
}

/** Form 8949 sale fields (one row per 1099-B / 1099-DA sale). */
const SMALL_BUSINESS_STOCK_EXCLUSION_PERCENT_OPTIONS: [string, string][] = [['', '100% (or none excluded)'], ['50', '50%'], ['60', '60%'], ['75', '75%'], ['100', '100%']];

export const SALE_FIELDS: DocListField[] = [
  { key: 'description', label: '1a Description', kind: 'text' },
  { key: 'dateAcquired', label: '1b Date acquired', kind: 'date', title: 'Leave empty for "Various".' },
  { key: 'inherited', label: 'Inherited', kind: 'check' },
  { key: 'dateSold', label: '1c Date sold', kind: 'date' },
  { key: 'proceeds', label: '1d Proceeds', kind: 'money' },
  { key: 'costBasis', label: '1e Cost or other basis', kind: 'money' },
  { key: 'washSaleLossDisallowed', label: '1g Wash sale loss disallowed', kind: 'money' },
  { key: 'term', label: 'Box 2 Term (if dates missing)', kind: 'select', options: [['short', 'Short-term'], ['long', 'Long-term']] },
  { key: 'reportedOn', label: 'Reported on', kind: 'select', options: [['1099-B', 'Form 1099-B'], ['1099-DA', 'Form 1099-DA (digital assets, 2025+)'], ['none', 'No form']] },
  { key: 'basisReported', label: 'Basis reported to the IRS (box 12)', kind: 'check' },
  { key: 'digitalAsset', label: 'Digital asset', kind: 'check' },
  { key: 'collectibles', label: 'Collectibles (box 3)', kind: 'check' },
  { key: 'adjustmentCode', label: 'Other adjustment code (f)', kind: 'text' },
  { key: 'adjustmentAmount', label: 'Other adjustment (g), minus to lower gain', kind: 'signed' },
  { key: 'smallBusinessStockExclusionPercent', label: 'Code Q: part of the gain excluded (section 1202)', kind: 'select', options: SMALL_BUSINESS_STOCK_EXCLUSION_PERCENT_OPTIONS },
  { key: 'federalTaxWithheld', label: 'Box 4 Federal tax withheld', kind: 'money' },
];

/** Schedule D lines 4, 5, 11 and 12: gains that come from another form, not from Form 8949 (WP-F8). */
export const CAPITAL_GAIN_FROM_ANOTHER_FORM_FIELDS: DocListField[] = [
  { key: 'reportedOnForm', label: 'Where the gain comes from', kind: 'select', options: [['', 'Choose'], ['form2439', 'Form 2439 (undistributed fund gains)'], ['form6252', 'Form 6252 (installment sale)'], ['form6781', 'Form 6781 (section 1256 contracts and straddles)'], ['form8824', 'Form 8824 (like-kind exchange)'], ['k1PartnershipOrSCorporation', 'Schedule K-1 of a partnership or S corporation'], ['k1EstateOrTrust', 'Schedule K-1 of an estate or trust']], title: 'Enter the result of the form: this app does not figure Forms 6252, 6781 and 8824. Do not enter ordinary income, or gain that goes on Form 4797.' },
  { key: 'payer', label: 'Name of the fund, partnership or property', kind: 'text' },
  { key: 'shortTermGain', label: 'Short-term gain, minus for a loss (line 4 or 5)', kind: 'signed' },
  { key: 'longTermGain', label: 'Long-term gain, minus for a loss (line 11 or 12; Form 2439 box 1a)', kind: 'signed' },
  { key: 'collectiblesGain', label: 'Part of it from collectibles, 28% rate (Form 2439 box 1d)', kind: 'signed' },
  { key: 'unrecaptured1250Gain', label: 'Part of it that is unrecaptured section 1250 gain (Form 2439 box 1b)', kind: 'money' },
  { key: 'smallBusinessStockExclusion', label: 'Small business stock gain you exclude (section 1202)', kind: 'money', title: 'It is taken off here: enter the long-term gain above in full.' },
  { key: 'smallBusinessStockExclusionPercent', label: 'Part of that stock\'s gain that is excluded', kind: 'select', options: SMALL_BUSINESS_STOCK_EXCLUSION_PERCENT_OPTIONS },
];

/** Pub. 915 lump-sum election: one row per earlier year paid in this year's benefits. */
export const LUMP_SUM_FIELDS: DocListField[] = [
  { key: 'year', label: 'Earlier year', kind: 'number' },
  { key: 'lumpSumAmount', label: 'Part of this year\'s benefits for that year', kind: 'money' },
  { key: 'earlierYearBenefits', label: 'That year\'s box 5 benefits', kind: 'money' },
  { key: 'earlierYearAgi', label: 'That year\'s AGI', kind: 'signed' },
  { key: 'earlierYearExclusions', label: 'That year\'s student loan interest, Form 8815, 2555, adoption exclusions', kind: 'money' },
  { key: 'earlierYearTaxExemptInterest', label: 'That year\'s tax-exempt interest', kind: 'money' },
  { key: 'earlierYearTaxableBenefits', label: 'Taxable benefits reported for that year', kind: 'money' },
  { key: 'earlierYearStatus', label: 'Filing status that year', kind: 'select', options: [['other', 'Single, HOH, QSS, or MFS living apart all year'], ['joint', 'Married filing jointly'], ['mfs_lived_together', 'MFS, lived with spouse']] },
];

/** Schedule C business fields (one row per business). */
export const BUSINESS_FIELDS: DocListField[] = [
  { key: 'name', label: 'Business name', kind: 'text' },
  { key: 'owner', label: 'Whose business', kind: 'select', options: [['taxpayer', 'Taxpayer'], ['spouse', 'Spouse']] },
  { key: 'statutoryEmployee', label: 'Statutory employee (W-2 box 13)', kind: 'check' },
  { key: 'sstb', label: 'Specified service business (health, law, accounting, consulting...) for the QBI deduction', kind: 'check', title: 'Form 8995-A Schedule A: above the taxable income threshold only part, then none, of its income counts.' },
  { key: 'notMaterialParticipation', label: 'I did not materially participate (2026 minimum QBI deduction)', kind: 'check' },
  { key: 'selfEmploymentTaxExemption', label: 'Profit not subject to self-employment tax', kind: 'select', options: [['', 'No: subject to self-employment tax'], ['notary_public', 'Fees as a notary public'], ['minister_form_4361', 'Ministerial earnings, Form 4361 approved'], ['foreign_social_security_agreement', 'Covered by a foreign country\'s social security under an agreement (keep the statement)'], ['community_income_of_other_spouse', 'Community income of a business my spouse carried on (married filing separately)']], title: 'Schedule SE instructions: these earnings are left off Schedule SE, and Schedule 2 line 4 box 1 or 3 is checked when there is no other self-employment income.' },
  { key: 'qbiW2Wages', label: 'W-2 wages the business paid (Form 8995-A line 4)', kind: 'money' },
  { key: 'qbiUbia', label: 'Unadjusted basis of qualified property (Form 8995-A line 7)', kind: 'money' },
  { key: 'otherReceipts', label: '1 Receipts not on a linked 1099', kind: 'money' },
  { key: 'returnsAllowances', label: '2 Returns and allowances', kind: 'money' },
  { key: 'beginningInventory', label: '35 Inventory at start of year', kind: 'money' },
  { key: 'purchases', label: '36 Purchases', kind: 'money' },
  { key: 'costOfLabor', label: '37 Cost of labor', kind: 'money' },
  { key: 'materialsSupplies', label: '38 Materials and supplies', kind: 'money' },
  { key: 'otherCosts', label: '39 Other costs', kind: 'money' },
  { key: 'endingInventory', label: '41 Inventory at end of year', kind: 'money' },
  { key: 'otherIncome', label: '6 Other income', kind: 'signed' },
  { key: 'businessMiles', label: '9 Business miles (2026: Jan-Jun)', kind: 'number' },
  { key: 'businessMilesJulDec', label: '9 Business miles Jul-Dec (2026)', kind: 'number' },
  { key: 'homeOfficeForm8829', label: '30 Home office from Form 8829, as one amount (older entry; enter the home below instead)', kind: 'money', isShownFor: rowOfList => Number(rowOfList.homeOfficeForm8829) > 0 },
  { key: 'notAtRisk', label: '32b Some investment not at risk', kind: 'check' },
];

/** Schedule C Part II expense fields, stored under business.expenses. */
export const BUSINESS_EXPENSE_FIELDS: DocListField[] = [
  ['advertising', '8 Advertising'], ['carTruckActual', '9 Car and truck (actual)'], ['commissions', '10 Commissions and fees'],
  ['contractLabor', '11 Contract labor'], ['depletion', '12 Depletion'], ['depreciation', '13 Depreciation / sec. 179'],
  ['employeeBenefits', '14 Employee benefit programs'], ['insurance', '15 Insurance'], ['mortgageInterest', '16a Mortgage interest'],
  ['vehicleLoanInterest', 'Vehicle loan interest (2026 line 16b)'], ['otherInterest', 'Other interest'], ['legal', '17 Legal and professional'],
  ['office', '18 Office expense'], ['pensionPlans', '19 Pension and profit-sharing'], ['rentVehicles', '20a Rent: vehicles, equipment'],
  ['rentOther', '20b Rent: other property'], ['repairs', '21 Repairs'], ['supplies', '22 Supplies'], ['taxesLicenses', '23 Taxes and licenses'],
  ['travel', '24a Travel'], ['meals', '24b Deductible meals (usually 50%)'], ['utilities', '25 Utilities'], ['wages', '26 Wages'],
  ['energyEfficientBuildings', '27a Energy efficient buildings'], ['otherExpenses', '27b Other expenses'],
].map(([key, label]) => ({ key: `expenses.${key}`, label, kind: 'money' as const }));

/** Last year's Schedule A figures (one record, edited as a one-row list). */
export const PRIOR_YEAR_FIELDS: DocListField[] = [
  { key: 'itemized', label: 'I itemized deductions last year', kind: 'check' },
  { key: 'deductedSalesTax', label: 'I deducted sales taxes instead of income taxes', kind: 'check' },
  { key: 'incomeTaxesDeducted', label: 'Line 5a: state and local income taxes', kind: 'money' },
  { key: 'saltPaid', label: 'Line 5d: total state and local taxes', kind: 'money' },
  { key: 'saltDeducted', label: 'Line 5e: taxes deducted (after the cap)', kind: 'money' },
  { key: 'totalItemized', label: 'Line 17: total itemized deductions', kind: 'money' },
  { key: 'filingStatus', label: 'Filing status last year', kind: 'select', options: [['single', 'Single'], ['married_joint', 'Married filing jointly'], ['married_separate', 'Married filing separately'], ['head_of_household', 'Head of household'], ['qualifying_surviving_spouse', 'Qualifying surviving spouse']] },
  { key: 'age65OrBlindBoxes', label: 'Line 12d boxes checked (65+ / blind)', kind: 'number' },
  { key: 'spouseItemizedSeparately', label: 'Filed separately and my spouse itemized', kind: 'check' },
  { key: 'taxableIncome', label: 'Line 15: taxable income (minus if it was a loss)', kind: 'signed' },
  { key: 'standardDeductionOverride', label: 'Standard deduction, only if yours was a different amount (leave blank otherwise)', kind: 'money', title: 'For example, someone else could claim you as a dependent that year.' },
  { key: 'salesTaxCouldHaveDeducted', label: 'Sales taxes you could have deducted instead of income taxes', kind: 'money' },
  { key: 'propertyTaxRefundsReceived', label: 'Real estate or personal property tax of that year refunded this year', kind: 'money' },
  { key: 'itemizedDeductionsRefundedBefore', label: 'Deductions of that year already refunded before this year', kind: 'money' },
  { key: 'qualifiedDividendsThatYear', label: 'Line 3a: qualified dividends', kind: 'money', title: 'With gains or qualified dividends that year, its tax is figured again to see whether the refunded deduction lowered it.' },
  { key: 'netCapitalGainThatYear', label: 'Schedule D: smaller of lines 15 and 16', kind: 'money', title: 'Zero if either is a loss. Without a Schedule D, the capital gain distributions on Form 1040.' },
  { key: 'gainAt28PercentThatYear', label: 'Schedule D line 18: 28% rate gain', kind: 'money' },
  { key: 'unrecaptured1250GainThatYear', label: 'Schedule D line 19: unrecaptured section 1250 gain', kind: 'money' },
  { key: 'alternativeMinimumTaxThatYear', label: 'Form 6251 line 11: alternative minimum tax', kind: 'money' },
  { key: 'minimumTaxableIncomeThatYear', label: 'Form 6251 line 4 (only if you paid the alternative minimum tax)', kind: 'money' },
  { key: 'unusedCreditsThatYear', label: 'Credits you couldn\'t use because your tax was too low', kind: 'money', title: 'Leave out what was refunded to you or carried to another year.' },
];

/** Asked for last year only: a January payment for last year is part of both years' deductions. */
export const LAST_YEAR_STATE_TAX_PAYMENT_FIELDS: DocListField[] = [
  { key: 'stateIncomeTaxPaidForThatYear', label: 'State income tax paid for last year (only if part was paid this year)', kind: 'money' },
  { key: 'stateIncomeTaxPaidAfterThatYear', label: 'Part of it paid this year, such as a January estimate', kind: 'money', title: 'The refund is divided by when the tax was paid; the part for this year lowers this year\'s deduction.' },
];

/** Form 1040 had other line numbers in some earlier years, so these labels name the amount only. */
const EARLIER_YEAR_FIELD_LABELS: Record<string, string> = {
  itemized: 'I itemized deductions that year',
  filingStatus: 'Filing status that year',
  age65OrBlindBoxes: 'Boxes checked that year for age 65 or older and blind',
  spouseItemizedSeparately: 'Filed separately, and the other spouse itemized',
  taxableIncome: 'Taxable income on that year\'s Form 1040 (minus if it was a loss)',
  qualifiedDividendsThatYear: 'Qualified dividends on that year\'s Form 1040',
  stateIncomeTaxPaidForThatYear: 'Only for last year: state income tax paid for it, if part was paid this year',
  stateIncomeTaxPaidAfterThatYear: 'Only for last year: the part paid this year, such as a January estimate',
};

/** A return of a year before last year, or one spouse's separate return for last year. */
export const EARLIER_YEAR_RECOVERY_FIELDS: DocListField[] = [
  { key: 'refundedTaxYear', label: 'Tax year (Form 1099-G box 3)', kind: 'number' },
  { key: 'separateReturnFiledBy', label: 'Whose return that year (a separate return takes the refunds on that person\'s Forms 1099-G)', kind: 'select', options: [['', 'The only one, or a joint return'], ['taxpayer', 'My own return (my spouse filed another)'], ['spouse', 'My spouse\'s own return']] },
  ...[...PRIOR_YEAR_FIELDS, ...LAST_YEAR_STATE_TAX_PAYMENT_FIELDS].map(priorYearField => ({ ...priorYearField, label: EARLIER_YEAR_FIELD_LABELS[priorYearField.key] || priorYearField.label })),
  { key: 'otherRecoveriesReceived', label: 'Other deductions of that year refunded this year', kind: 'money' },
  { key: 'recoveryThatSavedNoTaxFiguredByFiler', label: 'Years before 2018 with gains, AMT or unused credits: part of the refund that leaves that year\'s tax the same when added back', kind: 'money' },
];

/** Form 1098 fields (one row per statement). */
export const FORM_1098_FIELDS: DocListField[] = [
  { key: 'lender', label: 'Lender', kind: 'text' },
  { key: 'mortgageInterest', label: 'Box 1 Mortgage interest', kind: 'money' },
  { key: 'outstandingPrincipal', label: 'Box 2 Outstanding principal', kind: 'money' },
  { key: 'originationDate', label: 'Box 3 Origination date', kind: 'date' },
  { key: 'refundOfOverpaidInterest', label: 'Box 4 Refund of overpaid interest', kind: 'money' },
  { key: 'mortgageInsurancePremiums', label: 'Box 5 Mortgage insurance premiums', kind: 'money' },
  { key: 'points', label: 'Box 6 Points paid on purchase', kind: 'money' },
  { key: 'realEstateTaxes', label: 'Box 10 Real estate taxes paid from escrow', kind: 'money' },
  { key: 'acquisitionDate', label: 'Box 11 Acquisition date', kind: 'date' },
  { key: 'averageBalance', label: 'Average balance for the year (Pub. 936; box 2 is used if empty)', kind: 'money' },
  { key: 'debtCategory', label: 'Debt for the $750,000 / $1,000,000 limit', kind: 'select', options: [['auto', 'From box 3 date'], ['after_dec_15_2017', 'Bought, built or improved the home: after Dec 15, 2017'], ['before_dec_16_2017', 'Bought, built or improved the home: Oct 14, 1987 to Dec 15, 2017 (or a binding contract before Dec 16, 2017)'], ['grandfathered', 'Taken out on or before Oct 13, 1987'], ['not_home_acquisition', 'Not used to buy, build or improve the home (not deductible here)']], title: 'Pub. 936 Table 1. A refinanced loan keeps the date of the debt it replaced up to that balance. For a loan used partly for other things, enter one row per part with its own interest.' },
  { key: 'notOnForm1098', label: 'No Form 1098 (interest paid to a person; Schedule A line 8b)', kind: 'check' },
];

/** Form 8863 Part III, one row per student (WP-F6). */
export const EDUCATION_STUDENT_FIELDS: DocListField[] = [
  { key: 'name', label: 'Student', kind: 'text' },
  { key: 'who', label: 'Who', kind: 'select', options: [['dependent', 'A dependent'], ['taxpayer', 'You'], ['spouse', 'Your spouse']] },
  { key: 'credit', label: 'Credit', kind: 'select', options: [['aotc', 'American opportunity'], ['llc', 'Lifetime learning']] },
  { key: 'qualifiedExpenses', label: 'Qualified expenses paid (tuition, required fees; books and supplies for the AOTC)', kind: 'money' },
  { key: 'taxFreeAssistance', label: 'Tax-free scholarships, grants and refunds (Form 1098-T box 5 and others)', kind: 'money' },
  { key: 'aotcPriorYears', label: 'Years the AOTC was claimed before', kind: 'number' },
  { key: 'atLeastHalfTime', label: 'Enrolled at least half-time in a degree program (uncheck if not)', kind: 'check' },
  { key: 'completedFirstFourYears', label: 'Completed the first 4 years of college before this year', kind: 'check' },
  { key: 'felonyDrugConviction', label: 'Felony drug conviction', kind: 'check' },
  { key: 'validSsn', label: 'Has an SSN valid for employment (2026 rule for a dependent student)', kind: 'check' },
];

/** Schedule A lines 5a-5c beyond W-2 withholding and real estate tax (one record, the itemized deductions). */
export const SALT_DETAIL_FIELDS: DocListField[] = [
  { key: 'stateLocalIncomeTaxPaid', label: 'Other state and local income taxes paid this year: estimated payments, a balance paid for last year, withholding on Forms 1099 / W-2G', kind: 'money' },
  { key: 'personalPropertyTax', label: 'Line 5c: personal property tax (yearly, based on value alone, such as part of a car registration fee)', kind: 'money' },
  { key: 'salesTaxElection', label: 'Deduct general sales taxes instead of income taxes (line 5a box)', kind: 'check' },
  { key: 'generalSalesTax', label: 'General sales taxes: actual amount, or the IRS Sales Tax Deduction Calculator amount with specified items', kind: 'money' },
];

/** Gifts to charity by Pub. 526 Worksheet 2 category, and carryovers (one record, the itemized deductions). */
export const CHARITY_FIELDS: DocListField[] = [
  { key: 'charityNoncash50', label: 'Property other than capital gain property (or reduced to basis) to 50% limit organizations', kind: 'money' },
  { key: 'charityCapitalGain50', label: 'Capital gain property to 50% limit organizations, at fair market value (30% limit)', kind: 'money' },
  { key: 'charityOther30', label: 'Cash and other gifts to organizations that are not 50% limit organizations, and gifts "for the use of" (30% limit)', kind: 'money' },
  { key: 'charityCapitalGain20', label: 'Capital gain property to organizations that are not 50% limit organizations (20% limit)', kind: 'money' },
  { key: 'charityCarryover.cash60', label: 'Carryover: cash to 50% limit organizations', kind: 'money' },
  { key: 'charityCarryover.noncash50', label: 'Carryover: other property to 50% limit organizations', kind: 'money' },
  { key: 'charityCarryover.capitalGain30', label: 'Carryover: capital gain property to 50% limit organizations', kind: 'money' },
  { key: 'charityCarryover.other30', label: 'Carryover: gifts to other organizations (30%)', kind: 'money' },
  { key: 'charityCarryover.capitalGain20', label: 'Carryover: capital gain property to other organizations (20%)', kind: 'money' },
];

/** IRA contributions for the year, one row per person (Schedule 1 line 20). */
export const IRA_FIELDS: DocListField[] = [
  { key: 'owner', label: 'Whose IRA', kind: 'select', options: [['taxpayer', 'Taxpayer'], ['spouse', 'Spouse (joint return)']] },
  { key: 'traditional', label: 'Traditional IRA contributions for the year (Form 5498 box 1)', kind: 'money', title: 'Include contributions made by the return due date for this year. Leave out rollovers.' },
  { key: 'roth', label: 'Roth IRA contributions for the year (Form 5498 box 10)', kind: 'money', title: 'Not deductible; on a joint return they lower the other spouse’s spousal IRA limit.' },
];

/** Form 8889 Part I, one row per account holder (Schedule 1 line 13). */
export const HSA_FIELDS: DocListField[] = [
  { key: 'owner', label: 'Whose HSA', kind: 'select', options: [['taxpayer', 'Taxpayer'], ['spouse', 'Spouse (joint return)']] },
  { key: 'coverage', label: 'Line 1 HDHP coverage', kind: 'select', options: [['self', 'Self-only, all year'], ['family', 'Family, all year'], ['changed', 'Changed or not all year (months below)']], title: 'If you and your spouse are both eligible and either has family coverage, you both count as having family coverage.' },
  { key: 'selfOnlyMonths', label: 'Months eligible with self-only coverage', kind: 'number', title: 'Count a month when you were eligible on its first day. Leave out months you were enrolled in Medicare.' },
  { key: 'familyMonths', label: 'Months eligible with family coverage', kind: 'number' },
  { key: 'decemberCoverage', label: 'Coverage on December 1 (last-month rule)', kind: 'select', options: [['none', 'Not eligible on December 1'], ['self', 'Self-only'], ['family', 'Family']] },
  { key: 'contributions', label: 'Line 2 Contributions you made for the year (not through payroll)', kind: 'money', title: 'Payroll contributions through a cafeteria plan are employer contributions (W-2 box 12 code W).' },
  { key: 'employerContributionsPriorYear', label: 'Code W amounts that were for last year', kind: 'money' },
  { key: 'employerContributionsNextYear', label: 'Employer contributions for this year made next year', kind: 'money' },
  { key: 'archerMsaContributions', label: 'Line 4 Archer MSA contributions', kind: 'money' },
  { key: 'familyLimitShare', label: 'Line 6 Your share of the family limit in dollars, if your spouse also has an HSA (blank: half on a joint return when both HSAs are entered, all of it otherwise)', kind: 'text' },
  { key: 'fundingDistribution', label: 'Line 10 Qualified HSA funding distribution from an IRA', kind: 'money' },
  { key: 'lastMonthRuleTestingPeriodFailed', label: 'Part III: you used the last-month rule for last year and stopped being eligible this year (not because of death or disability)', kind: 'check' },
  { key: 'lastMonthRulePriorYearContributions', label: 'Part III: contributions made for last year', kind: 'money' },
  { key: 'lastMonthRulePriorYearSelfOnlyMonths', label: 'Part III: months of last year actually eligible with self-only coverage', kind: 'number' },
  { key: 'lastMonthRulePriorYearFamilyMonths', label: 'Part III: months of last year actually eligible with family coverage', kind: 'number' },
  { key: 'fundingDistributionTestingPeriodFailed', label: 'Part III line 19: qualified HSA funding distribution whose testing period you failed this year', kind: 'money' },
];
/** Form 1099-SA from an HSA (Form 8889 Part II), one row per form (WP-F8). */
export const FORM_5329_FACT_FIELDS: DocListField[] = [
  { key: 'owner', label: 'Whose Form 5329', kind: 'select', options: [['taxpayer', 'You'], ['spouse', 'Spouse (joint return)']] },
  { key: 'otherEarlyDistributions', label: 'Line 1: other early distributions in income not on a Form 1099-R with code 1, J or S', kind: 'money' },
  { key: 'rothRecaptureAmount', label: 'Line 1: Roth IRA recapture amount (taxable conversions of the last 5 years reached by an early distribution)', kind: 'money' },
  { key: 'educationAbleDistributionsIncluded', label: 'Line 5: Coverdell ESA, QTP or ABLE distributions included in income', kind: 'money' },
  { key: 'educationAbleDistributionsExcepted', label: 'Line 6: part of line 5 not subject to the tax (death, disability, scholarship, academy, education credits)', kind: 'money' },
  { key: 'traditionalExcessFromLastYear', label: 'Line 9: traditional IRA excess from last year\'s Form 5329 line 16', kind: 'money' },
  { key: 'traditionalExcessReturnedFromPriorYears', label: 'Line 12: earlier excess traditional IRA contributions returned this year', kind: 'money' },
  { key: 'traditionalExcessWithdrawnByDueDate', label: 'This year\'s excess traditional IRA contributions withdrawn with earnings by the due date', kind: 'money' },
  { key: 'traditionalIraValueAtYearEnd', label: 'Line 17: value of traditional IRAs on December 31 (with contributions for this year made next year)', kind: 'money' },
  { key: 'rothExcessFromLastYear', label: 'Line 18: Roth IRA excess from last year\'s Form 5329 line 24', kind: 'money' },
  { key: 'rothIncomeLimitReduction', label: 'Roth IRA limit reduction for modified AGI (Pub. 590-A Worksheet 2-2)', kind: 'money' },
  { key: 'rothExcessWithdrawnByDueDate', label: 'This year\'s excess Roth IRA contributions withdrawn with earnings by the due date', kind: 'money' },
  { key: 'rothIraValueAtYearEnd', label: 'Line 25: value of Roth IRAs on December 31', kind: 'money' },
  { key: 'coverdellExcessFromLastYear', label: 'Line 26: Coverdell ESA excess from last year\'s line 32', kind: 'money' },
  { key: 'coverdellContributionRoomThisYear', label: 'Line 27: Coverdell ESA contributions below the limit this year', kind: 'money' },
  { key: 'coverdellDistributions', label: 'Line 28: Coverdell ESA distributions this year', kind: 'money' },
  { key: 'coverdellExcessThisYear', label: 'Line 31: Coverdell ESA excess contributions this year', kind: 'money' },
  { key: 'coverdellValueAtYearEnd', label: 'Line 33: value of Coverdell ESAs on December 31', kind: 'money' },
  { key: 'archerMsaExcessFromLastYear', label: 'Line 34: Archer MSA excess from last year\'s line 40', kind: 'money' },
  { key: 'archerMsaContributionRoomThisYear', label: 'Line 35: Archer MSA contributions below the limit this year', kind: 'money' },
  { key: 'archerMsaExcessThisYear', label: 'Line 39: Archer MSA excess contributions this year', kind: 'money' },
  { key: 'archerMsaValueAtYearEnd', label: 'Line 41: value of Archer MSAs on December 31', kind: 'money' },
  { key: 'hsaExcessFromLastYear', label: 'Line 42: HSA excess from last year\'s line 48', kind: 'money' },
  { key: 'hsaExcessWithdrawnByDueDate', label: 'This year\'s excess HSA contributions withdrawn with earnings by the due date', kind: 'money' },
  { key: 'hsaValueAtYearEnd', label: 'Line 49: value of HSAs on December 31', kind: 'money' },
  { key: 'ableExcessThisYear', label: 'Line 50: ABLE account excess contributions this year', kind: 'money' },
  { key: 'ableValueAtYearEnd', label: 'Line 51: value of the ABLE account on December 31', kind: 'money' },
  { key: 'requiredDistributionCorrectedInWindow', label: 'Line 52a: required minimum distribution from plans fully corrected in the correction window', kind: 'money' },
  { key: 'distributedCorrectedInWindow', label: 'Line 53a: amount distributed this year from those plans', kind: 'money' },
  { key: 'shortfallWaiverRequestedCorrectedInWindow', label: 'Line 54a: shortfall you ask to have waived for reasonable cause ("RC")', kind: 'money' },
  { key: 'requiredDistributionOtherPlans', label: 'Line 52b: required minimum distribution from all other plans', kind: 'money' },
  { key: 'distributedOtherPlans', label: 'Line 53b: amount distributed this year from those plans', kind: 'money' },
  { key: 'shortfallWaiverRequestedOtherPlans', label: 'Line 54b: shortfall you ask to have waived for reasonable cause ("RC")', kind: 'money' },
  { key: 'trumpAccountExcessThisYear', label: '2026 line 57: Trump account excess contributions', kind: 'money' },
  { key: 'trumpAccountExcessDistributed', label: '2026 line 59: excess contributions distributed (without earnings)', kind: 'money' },
  { key: 'trumpAccountValueAtYearEnd', label: '2026 line 61: value of the Trump account on December 31', kind: 'money' },
  { key: 'trumpAccountExcessEarningsDistributed', label: '2026 line 62: earnings on excess contributions distributed (Form 1099-R box 7d)', kind: 'money' },
];

/** Schedule E Part I, one row per rental property (WP-F8); expenses are the whole property's for the year. */
/** Expenses that a rental has of its own, besides its part of the home's. */
const OWN_EXPENSE_OF_RENTAL = 'When this is a part of a home used for business: only what is not entered with the home. Divided by days like the rest.';
const isOwnRental = (rowOfList: Record<string, unknown>) => !rowOfList.homeThisRentalIsPartOf;
/** The first two fields ask about a home used for business, and are shown only when one is entered. */
export const rentalPropertyFields = (homesToChooseFrom: [string, string][]): DocListField[] => (homesToChooseFrom.length === 0 ? RENTAL_PROPERTY_FIELDS : RENTAL_PROPERTY_FIELDS.flatMap(fieldOfRental => (fieldOfRental.key !== 'propertyType' ? [fieldOfRental] : [fieldOfRental,
  { key: 'homeThisRentalIsPartOf', label: 'Is it a part of a home used for business?', kind: 'select' as const, changesFieldsShown: true, options: [['', 'No, it is another property'] as [string, string], ...homesToChooseFrom], title: 'Choose that home when you rent a room of it, or rent it out for some days. Its interest, taxes, insurance, repairs, utilities, rent and other expenses are then entered once, with the home, and divided for you.' },
  { key: 'percentOfHomeRented', label: 'Percent of that home that is rented (empty: all of it but the business part)', kind: 'number' as const, stepOfNumberBox: 'any' as const, isShownFor: (rowOfList: Record<string, unknown>) => !isOwnRental(rowOfList), title: 'By square feet or by rooms. The days below are for the rented part only.' },
])));

export const RENTAL_PROPERTY_FIELDS: DocListField[] = [
  { key: 'address', label: 'Line 1a: address', kind: 'text' },
  { key: 'propertyState', label: 'State of the property (2 letters; empty: home state)', kind: 'text' },
  { key: 'propertyType', label: 'Line 1b: type', kind: 'select', options: [['1', '1 Single family residence'], ['2', '2 Multi-family residence'], ['3', '3 Vacation or short-term rental'], ['4', '4 Commercial'], ['5', '5 Land'], ['7', '7 Self-rental'], ['8', '8 Other']] },
  { key: 'isQualifiedJointVenture', label: 'Line 2: qualified joint venture (you and your spouse own and run it together and file jointly)', kind: 'check', changesFieldsShown: true, title: 'Only you two own it, both of you materially participate, and it is not held in the name of an LLC or a partnership. Each spouse then reports a share of every line.' },
  { key: 'spousePercentOfJointVenture', label: 'Your spouse\'s percent of the joint venture (empty: 50)', kind: 'number', stepOfNumberBox: 'any', isShownFor: rowOfList => !!rowOfList.isQualifiedJointVenture },
  { key: 'fairRentalDays', label: 'Line 2: days rented at a fair rental price', kind: 'number', changesFieldsShown: true },
  { key: 'personalUseDays', label: 'Line 2: days of personal use', kind: 'number', changesFieldsShown: true },
  { key: 'personalUseDaysWhileRented', label: 'Of the rented days, days you also used it', kind: 'number', changesFieldsShown: true, title: 'Rental days for dividing expenses, but personal days for the test of use as a home (Pub. 527 chapter 5).' },
  { key: 'rentsReceived', label: 'Line 3: rents received', kind: 'money' },
  { key: 'advertising', label: 'Line 5: advertising', kind: 'money' },
  { key: 'autoAndTravel', label: 'Line 6: auto and travel', kind: 'money' },
  { key: 'cleaningAndMaintenance', label: 'Line 7: cleaning and maintenance', kind: 'money' },
  { key: 'commissions', label: 'Line 8: commissions', kind: 'money' },
  { key: 'insurance', label: 'Line 9: insurance', kind: 'money', title: OWN_EXPENSE_OF_RENTAL },
  { key: 'legalAndProfessionalFees', label: 'Line 10: legal and other professional fees', kind: 'money' },
  { key: 'managementFees', label: 'Line 11: management fees', kind: 'money' },
  { key: 'mortgageInterest', label: 'Line 12: mortgage interest paid to banks and others', kind: 'money', title: 'Leave it empty when the Form 1098 in the Mortgage Interest panel names this property: its amounts come from there.', isShownFor: isOwnRental },
  { key: 'otherInterest', label: 'Line 13: other interest', kind: 'money' },
  { key: 'repairs', label: 'Line 14: repairs', kind: 'money', title: OWN_EXPENSE_OF_RENTAL },
  { key: 'supplies', label: 'Line 15: supplies', kind: 'money' },
  { key: 'taxes', label: 'Line 16: real estate taxes (other taxes: line 19)', kind: 'money', isShownFor: isOwnRental },
  { key: 'placeOfInterestAndTaxes', label: PLACE_OF_INTEREST_AND_TAXES_LABEL, kind: 'select', options: [['', 'Not answered: nothing is moved to Schedule A'], ...PLACE_OF_INTEREST_AND_TAXES_OPTIONS], isShownFor: rowOfList => isOwnRental(rowOfList) && isPlaceOfInterestAsked(rowOfList as unknown as RentalPropertyRow) },
  { key: 'utilities', label: 'Line 17: utilities', kind: 'money', title: OWN_EXPENSE_OF_RENTAL },
  { key: 'depreciation', label: 'Line 18: depreciation (Form 4562)', kind: 'money', title: 'When this is a part of a home used for business: only for the rented part of the building.' },
  { key: 'otherExpenses', label: 'Line 19: other expenses', kind: 'money', title: OWN_EXPENSE_OF_RENTAL },
  { key: 'notTradeOrBusiness', label: 'This rental is not a business (you do not run it regularly and continuously; Form 461)', kind: 'check' },
  { key: 'didNotActivelyParticipate', label: 'You did not actively participate (less than 10% owned, or a limited partner)', kind: 'check' },
  { key: 'realEstateProfessional', label: 'You or your spouse qualify as a real estate professional this year', kind: 'check', title: 'More than half of your personal services, and more than 750 hours, in real property trades or businesses in which you materially participated (IRC 469(c)(7)).' },
  { key: 'materiallyParticipates', label: 'You materially participate in this rental', kind: 'check' },
  { key: 'averageStaySevenDaysOrLess', label: 'The average customer stay is 7 days or less', kind: 'check' },
  { key: 'disposedOfEntireInterest', label: 'You sold or disposed of your entire interest this year (fully taxable, to an unrelated person)', kind: 'check' },
  { key: 'dispositionGain', label: 'Gain on that sale (minus for a loss), as reported on Form 4797 or 8949', kind: 'signed', title: 'Used only to see whether the activity has an overall gain or loss on Form 8582. Not used when the sale is in the Sales of Business Property panel and names this property.' },
  { key: 'priorYearUnallowedLoss', label: 'Unallowed loss from earlier years (last year\'s Form 8582 Part VIII column (b))', kind: 'money' },
  { key: 'priorYearOperatingExpenseCarryover', label: 'Vacation home: operating expenses carried from last year (Pub. 527 Worksheet 5-1 line 7a)', kind: 'money' },
  { key: 'priorYearDepreciationCarryover', label: 'Vacation home: depreciation and casualty losses carried from last year (Worksheet 5-1 line 7b)', kind: 'money' },
];

/** Form 4797, one row per sale (WP-F8); the 'usedIn' and 'depreciableAssetId' selects are added by the panel. */
export const BUSINESS_PROPERTY_SALE_FIELDS: DocListField[] = [
  { key: 'description', label: 'What was sold', kind: 'text' },
  { key: 'propertyType', label: 'Kind of property', kind: 'select', options: [['', 'From the Depreciation asset (else land)'], ['section1245', 'Equipment, vehicles and other depreciable personal property (section 1245)'], ['section1250', 'Building or other depreciable real property (section 1250)'], ['land', 'Land, or property with nothing to depreciate'], ['cattleOrHorses', 'Cattle or horses for draft, breeding, dairy or sport'], ['otherLivestock', 'Other livestock for draft, breeding, dairy or sport'], ['ordinaryOnly', 'Always ordinary (de minimis safe harbor items)']] },
  { key: 'dateAcquired', label: 'Date acquired (empty: the asset\'s)', kind: 'date' },
  { key: 'inherited', label: 'Inherited', kind: 'check' },
  { key: 'dateSold', label: 'Date sold', kind: 'date' },
  { key: 'grossSalesPrice', label: 'Gross sales price (business part)', kind: 'money' },
  { key: 'costOrOtherBasis', label: 'Cost or other basis (empty: the asset\'s)', kind: 'money' },
  { key: 'expenseOfSale', label: 'Expense of sale', kind: 'money' },
  { key: 'depreciation', label: 'All depreciation allowed or allowable, section 179 and special allowance included (empty: figured from the asset)', kind: 'money' },
  { key: 'additionalDepreciation', label: 'Real property: part of the depreciation over straight line', kind: 'money', title: 'None for a residential rental or nonresidential building placed in service after 1986. It includes a special allowance on land improvements.' },
  { key: 'soilAndWaterExpenses', label: 'Farmland held less than 10 years: soil, water and land clearing expenses deducted', kind: 'money' },
  { key: 'section1254Costs', label: 'Oil, gas, mineral property: intangible drilling, mining and depletion costs deducted', kind: 'money' },
  { key: 'excludedCostSharingPayments', label: 'Conservation cost-sharing payments excluded from income (section 126)', kind: 'money' },
  { key: 'costSharingPaymentsReceived', label: 'Date those payments were received', kind: 'date' },
  { key: 'homeSaleExclusion', label: 'Home used for business: section 121 exclusion on this part', kind: 'money' },
];

/** Form 8815, savings bonds cashed to pay for higher education (WP-F8). */
export const SAVINGS_BOND_FIELDS: DocListField[] = [
  { key: 'bondsQualify', label: 'Bonds issued after 1989 in your or your spouse\'s name, to an owner at least 24 years old', kind: 'select', options: [['yes', 'Yes'], ['no', 'No']] },
  { key: 'studentAndSchool', label: 'Student (you, your spouse or your dependent) and school', kind: 'text' },
  { key: 'qualifiedExpenses', label: 'Tuition and fees you paid this year (also 529 plan and Coverdell contributions)', kind: 'money', title: 'Not room and board, expenses used for an education credit or a tax-free 529 or Coverdell distribution, or expenses covered by benefits paid straight to the school.' },
  { key: 'nontaxableBenefits', label: 'Part of it covered by tax-free scholarships or other benefits', kind: 'money' },
  { key: 'bondProceeds', label: 'Total you received for the bonds (principal and interest)', kind: 'money' },
  { key: 'bondInterest', label: 'Interest in it, less interest you reported in earlier years', kind: 'money' },
  { key: 'paperEEFaceValue', label: 'If you don\'t know the interest: face value of paper series EE bonds', kind: 'money' },
  { key: 'electronicEEAndIFaceValue', label: 'and of electronic series EE bonds and all series I bonds', kind: 'money' },
  { key: 'interestReportedInEarlierYears', label: 'and the interest you reported in earlier years', kind: 'money' },
];

/** Form 461, what the rest of the return does not show (WP-F8). */
export const FORM_461_FACT_FIELDS: DocListField[] = [
  { key: 'otherBusinessIncomeOrLoss', label: 'Other business income or loss on this return, not on Schedule C, E or F or Form 4797 (minus for a loss)', kind: 'money' },
  { key: 'businessCapitalGainNotOnForm4797', label: 'Capital gains, less losses, of a business that are not on Form 4797 (for example from a K-1)', kind: 'money' },
  { key: 'nonbusinessIncomeOnOtherLines', label: 'Income on Schedule C, E or F that is not from a business (for example royalties from an investment)', kind: 'money' },
  { key: 'nonbusinessLossOnOtherLines', label: 'Losses there that are not from a business, as a positive number', kind: 'money' },
];

/** Schedule J (WP-F8), lines 2a to 2c. */
export const SCHEDULE_J_FACT_FIELDS: DocListField[] = [
  { key: 'electedFarmIncome', label: 'Line 2a: farm or fishing income you choose to average (up to your taxable income from it)', kind: 'money', title: 'Income less expenses of the farm or fishing business, its part of the self-employment tax deduction, and gains on its equipment and animals. Leave out gains on land.' },
  { key: 'electedNetCapitalGain', label: 'Line 2b: net long-term capital gain included in it', kind: 'money' },
  { key: 'electedUnrecaptured1250Gain', label: 'Line 2c: unrecaptured section 1250 gain included in it', kind: 'money' },
];

/** Schedule J, one base year; `incomeLabel` and `taxLabel` name the lines to copy (scheduleJBaseYearSources). */
export function scheduleJBaseYearFields(incomeLabel: string, taxLabel: string): DocListField[] {
  return [
    { key: 'filingStatus', label: 'Filing status that year', kind: 'select', options: [['', 'Same as this year'], ['single', 'Single'], ['married_joint', 'Married filing jointly'], ['married_separate', 'Married filing separately'], ['head_of_household', 'Head of household'], ['qualifying_surviving_spouse', 'Qualifying surviving spouse']] },
    { key: 'taxableIncome', label: incomeLabel, kind: 'signed' },
    { key: 'tax', label: taxLabel, kind: 'money', title: 'Leave out tax from Forms 8814 and 4972 and from recapture of an education credit.' },
    { key: 'qualifiedDividends', label: 'Qualified dividends (line 3a)', kind: 'money' },
    { key: 'netCapitalGain', label: 'Net capital gain (smaller of Schedule D lines 15 and 16, if both are gains)', kind: 'money' },
    { key: 'rate28Gain', label: 'Schedule D line 18 (28% rate gain)', kind: 'money' },
    { key: 'unrecaptured1250Gain', label: 'Schedule D line 19 (unrecaptured section 1250 gain)', kind: 'money' },
    { key: 'amountBelowZero', label: 'If taxable income was zero: how far below zero it would have been', kind: 'money', title: 'If that year had its own net operating loss, leave out losses carried to it from other years.' },
    { key: 'capitalLossDeducted', label: 'If zero: capital loss deducted (Schedule D line 21)', kind: 'money' },
    { key: 'capitalLossCarriedToNextYear', label: 'If zero: capital loss carried to the next year', kind: 'money' },
    { key: 'scheduleDLine16Loss', label: 'If zero: loss on Schedule D line 16', kind: 'money' },
    { key: 'netOperatingLoss', label: 'If zero: net operating loss of that year, or the part of other years\' losses not used in it', kind: 'money' },
  ];
}

/** Form 2106 Part I (WP-F8), one row for each kind of employee; the 'owner' select is added on a joint return. */
export const EMPLOYEE_BUSINESS_EXPENSE_FIELDS: DocListField[] = [
  { key: 'category', label: 'Kind of employee', kind: 'select', options: [['', 'Choose one (no other employee can deduct job expenses)'], ['reservist', 'Armed Forces reservist or National Guard, travel more than 100 miles from home'], ['performingArtist', 'Performing artist'], ['feeBasisOfficial', 'State or local government official paid by fees'], ['impairmentRelated', 'Employee with a disability: expenses needed to be able to work']] },
  { key: 'parkingTollsAndLocalTransportation', label: 'Line 2: parking, tolls and local transportation (not commuting)', kind: 'money' },
  { key: 'lodging', label: 'Line 3: lodging on overnight travel', kind: 'money' },
  { key: 'otherTravel', label: 'Line 3: fares, car rental and other overnight travel costs (no meals)', kind: 'money' },
  { key: 'otherExpenses', label: 'Line 4: other job expenses (for a disability: attendant care at work, a reader or interpreter)', kind: 'money' },
  { key: 'meals', label: 'Line 5: meals, the full amount', kind: 'money' },
  { key: 'isUnderHoursOfServiceLimits', label: 'Meals while under Department of Transportation "hours of service" limits (80% instead of 50%)', kind: 'check' },
  { key: 'reimbursementOtherThanMeals', label: 'Line 7: employer payments for expenses other than meals, not in W-2 box 1 (box 12 code L included)', kind: 'money' },
  { key: 'reimbursementForMeals', label: 'Line 7: employer payments for meals, not in W-2 box 1', kind: 'money' },
  { key: 'reimbursementForMealsAndOthers', label: 'Line 7: one payment for meals and other expenses together', kind: 'money' },
  { key: 'expensesCoveredByThatReimbursement', label: 'and your total expenses for what that payment covers', kind: 'money' },
  { key: 'mealsCoveredByThatReimbursement', label: 'and the meals in them', kind: 'money' },
  { key: 'federalLodgingRateForTheTravel', label: 'Reservist: federal lodging rate for all the nights away (GSA.gov/perdiem)', kind: 'money' },
  { key: 'federalMealsRateForTheTravel', label: 'Reservist: federal meals rate (M&IE) for all the days away', kind: 'money' },
  { key: 'performingArtsEmployersPaying200OrMore', label: 'Performing artist: employers that each paid $200 or more', kind: 'number' },
  { key: 'performingArtsIncome', label: 'Performing artist: total pay from performing-arts jobs', kind: 'money' },
];

/** Form 2106 Part II (WP-F8), one row per vehicle; the July to December miles are shown for 2026 only. */
export function employeeVehicleFields(year: number): DocListField[] {
  return [
    { key: 'method', label: 'Method', kind: 'select', options: [['standardMileage', 'Standard mileage rate'], ['actualExpenses', 'Actual expenses']] },
    { key: 'datePlacedInService', label: 'Line 11: first used for the job', kind: 'date' },
    { key: 'totalMiles', label: 'Line 12: all miles driven in the year', kind: 'number' },
    { key: 'businessMiles', label: year >= 2026 ? 'Line 13: job miles, January to June (72.5 cents)' : 'Line 13: job miles (not commuting)', kind: 'number' },
    ...(year >= 2026 ? [{ key: 'businessMilesJulyToDecember', label: 'Line 13: job miles, July to December (76 cents)', kind: 'number' as const }] : []),
    { key: 'commutingMiles', label: 'Line 16: commuting miles', kind: 'number' },
    { key: 'monthsAfterChangeToBusinessUse', label: 'Changed to job use this year, with miles only for the time after: months used for the job', kind: 'number' },
    { key: 'gasRepairsInsurance', label: 'Actual, line 23: gas, oil, repairs, insurance', kind: 'money' },
    { key: 'rentals', label: 'Actual, line 24a: rent or lease payments', kind: 'money' },
    { key: 'leaseInclusionAmount', label: 'Actual, line 24b: lease inclusion amount (Pub. 463, before the job percentage)', kind: 'money' },
    { key: 'employerProvidedVehicleValue', label: 'Actual, line 25: value of an employer\'s vehicle, if 100% of it is in W-2 box 1', kind: 'money' },
    { key: 'cost', label: 'Depreciation, line 30: cost of the vehicle', kind: 'money' },
    { key: 'dateAcquired', label: 'Date you bought it, if different', kind: 'date' },
    { key: 'dateSold', label: 'Date sold, if this year', kind: 'date' },
    { key: 'section179CostChosen', label: 'First year: part of the cost to expense under section 179', kind: 'money' },
    { key: 'takesSpecialDepreciationAllowance', label: 'First year: take the special depreciation allowance', kind: 'check' },
    { key: 'priorSection179AndSpecialAllowance', label: 'Later years: section 179 and special allowance claimed before', kind: 'money' },
    { key: 'depreciationMethod', label: 'Line 33: method', kind: 'select', options: [['200DB', '200% declining balance'], ['150DB', '150% declining balance'], ['SL', 'Straight line']] },
    { key: 'usesJanuaryToSeptemberPercentage', label: 'First used October to December, but no more than 40% of that year\'s business property was', kind: 'check' },
    { key: 'isNotUnderPassengerAutomobileLimits', label: 'Not under the car limits (over 6,000 pounds, or a taxi)', kind: 'check' },
    { key: 'isSportUtilityVehicle', label: 'and it is a sport utility vehicle', kind: 'check' },
    { key: 'unrecoveredBasis', label: 'Seventh year or later: cost not yet deducted because of the limits', kind: 'money' },
    { key: 'depreciationFiguredElsewhere', label: 'Line 28 instead: depreciation you figured with Form 4562 or Pub. 463', kind: 'money' },
  ];
}

/** Form 7206 (WP-F8), one row per health plan; the business select is added by the panel. */
export const SELF_EMPLOYED_HEALTH_PLAN_FIELDS: DocListField[] = [
  { key: 'premiums', label: 'Premiums paid this year, without long-term care (Marketplace plan: the whole premium, or blank to use Form 1095-A)', kind: 'money', title: 'Leave out premiums paid tax-free from the pension of a retired public safety officer.' },
  { key: 'premiumsForMonthsWithEmployerPlan', label: 'Part of it for months you or your spouse could join a plan an employer helps pay for', kind: 'money' },
  { key: 'isMarketplacePlan', label: 'Bought through the Marketplace (Form 1095-A entered on this return)', kind: 'check' },
  { key: 'firstMonthSelfEmployed', label: 'Marketplace plan: first month self-employed (1-12; blank: all year)', kind: 'number' },
  { key: 'lastMonthSelfEmployed', label: 'Last month self-employed (1-12)', kind: 'number' },
  { key: 'sCorporationMedicareWages', label: 'S corporation: your Medicare wages from it (W-2 box 5)', kind: 'money' },
  { key: 'otherEarnedIncome', label: 'Other earned income of the business, besides its net profit', kind: 'money' },
  { key: 'retirementPlanDeduction', label: 'Your retirement plan deduction from this business (blank: shared by profit)', kind: 'money' },
  { key: 'foreignEarnedIncomeExcluded', label: 'Income of this business excluded on Form 2555', kind: 'money' },
];

/** Form 7206 line 2 (WP-F8); the plan select is added by the panel. */
export const LONG_TERM_CARE_INSURED_FIELDS: DocListField[] = [
  { key: 'person', label: 'Person covered', kind: 'select', options: [['taxpayer', 'You'], ['spouse', 'Your spouse'], ['other', 'Dependent, or child under 27']] },
  { key: 'name', label: 'Name', kind: 'text' },
  { key: 'ageAtYearEnd', label: 'Age on December 31 (blank for you and your spouse: from the date of birth)', kind: 'number' },
  { key: 'premiumsPaid', label: 'Long-term care premiums paid for this person', kind: 'money', title: 'Leave out months in which the person could join a long-term care plan an employer helps pay for.' },
];

/** Form 4972 (WP-F8), one row for each Form 1099-R; the 'sourceId' select is added by the panel. */
export const LUMP_SUM_DISTRIBUTION_FIELDS: DocListField[] = [
  { key: 'receivedAs', label: 'Whose pension it was', kind: 'select', options: [['participant', 'Your own (the person on the Form 1099-R)'], ['beneficiary', 'Someone who died'], ['alternatePayee', 'Your spouse\'s or former spouse\'s, under a court order (QDRO)']] },
  { key: 'participantName', label: 'If not your own: that person\'s name', kind: 'text' },
  { key: 'participantBirthDate', label: 'and birth date (must be before January 2, 1936)', kind: 'date' },
  { key: 'participantDeathDate', label: 'and date of death', kind: 'date' },
  { key: 'isWholeBalance', label: 'It was the whole balance from all of the employer\'s plans of one kind (not an IRA or a 403(b) annuity)', kind: 'check' },
  { key: 'wasInPlanFiveYears', label: 'That person was in the plan at least 5 years before this year', kind: 'check' },
  { key: 'wasPartlyRolledOver', label: 'Some of it was rolled over', kind: 'check' },
  { key: 'usedFormBefore', label: 'Form 4972 was used after 1986 for the same person\'s plan', kind: 'check' },
  { key: 'electsTenYearOption', label: 'Use the 10-year tax option (Part III)', kind: 'check' },
  { key: 'electsCapitalGain', label: 'Tax the capital gain part at 20% (Part II)', kind: 'check' },
  { key: 'capitalGainBox3', label: 'Form 1099-R box 3: capital gain', kind: 'money' },
  { key: 'unrealizedAppreciationBox6', label: 'Box 6: net unrealized appreciation in employer\'s stock', kind: 'money' },
  { key: 'includesUnrealizedAppreciation', label: 'Pay tax on the box 6 amount this year instead of when the stock is sold', kind: 'check' },
  { key: 'annuityValueBox8', label: 'Box 8: value of an annuity contract', kind: 'money' },
  { key: 'shareOfDistributionPercent', label: 'More than one recipient: box 9a, your percent of the distribution', kind: 'number' },
  { key: 'shareOfAnnuityPercent', label: 'and box 8 percent', kind: 'number' },
  { key: 'deathBenefitExclusion', label: 'Death before August 21, 1996: death benefit exclusion for all recipients (up to $5,000)', kind: 'money' },
  { key: 'estateTaxOnLumpSum', label: 'Federal estate tax paid on the lump sum (from the estate)', kind: 'money' },
];

/** Form 982 (WP-F8): one row for each Form 1099-C or other canceled debt; the 'usedIn' select is added by the panel. */
export const CANCELED_DEBT_FIELDS: DocListField[] = [
  { key: 'creditor', label: 'Lender', kind: 'text' },
  { key: 'owner', label: 'Whose debt', kind: 'select', options: [['taxpayer', 'You'], ['spouse', 'Your spouse']] },
  { key: 'dateCanceled', label: 'Date canceled (Form 1099-C box 1)', kind: 'date' },
  { key: 'amountCanceled', label: 'Amount canceled (box 2); for a joint debt, your share', kind: 'money' },
  { key: 'amountNotIncome', label: 'Part that is not income to begin with', kind: 'money', title: 'A gift; a student loan canceled under an exception (through 2025 most of them; from 2026 only for death, disability, work requirements or a repayment program); interest you could have deducted if you had paid it; a price cut by the seller. See Pub. 4681.' },
  { key: 'studentLoanReason', label: 'If it was a student loan: why it was canceled (some states tax it)', kind: 'select', options: [['', 'Not a student loan'], ['deathOrDisability', 'Death, or total and permanent disability'], ['workRequirement', 'Public Service Loan Forgiveness, or a teacher or health service program'], ['closedSchoolOrMisled', 'The school closed or misled you'], ['educationDepartment', 'Income-driven repayment, or another program of the U.S. Department of Education'], ['stateProgram', 'A state\'s program'], ['privateLender', 'A private lender canceled it']] },
  { key: 'isInBankruptcy', label: 'Canceled in a bankruptcy case (box 6 code A)', kind: 'check' },
  { key: 'kind', label: 'Kind of debt', kind: 'select', options: [['personal', 'Personal (credit card, car, student loan)'], ['mainHome', 'Loan on your main home'], ['business', 'Business, farm or rental']] },
  { key: 'loanBalanceBefore', label: 'Loan balance right before (home and real property loans)', kind: 'money' },
  { key: 'qualifiedPartOfLoan', label: 'Main home: part of the balance used to buy, build or improve it (blank: all)', kind: 'money' },
  { key: 'wasAgreedInWritingBefore2026', label: 'Main home, canceled in 2026: the arrangement was made in writing before 2026', kind: 'check' },
  { key: 'useInsolvencyForMainHome', label: 'Main home: use the insolvency rules instead', kind: 'check' },
  { key: 'isQualifiedFarmDebt', label: 'Farm debt: from running the farm, owed to a regular lender or the government, and at least half of your gross receipts of the 3 years before came from farming', kind: 'check' },
  { key: 'electsRealPropertyDebtExclusion', label: 'Loan to buy, build or improve real property used in a business and secured by it: leave it out of income and lower the property\'s basis', kind: 'check' },
  { key: 'propertyFairMarketValue', label: 'and the value of that property right before', kind: 'money' },
  { key: 'otherQualifiedDebtOnProperty', label: 'and other such loans on it', kind: 'money' },
  { key: 'insolvencyBeforeCancellation', label: 'Insolvency right before this cancellation (blank: from the worksheet below)', kind: 'money', title: 'What you owed less what you owned. Use this when you filled in a separate worksheet for this debt, or when it is your spouse\'s debt.' },
];

const insolvencyLine = (line: number, label: string): DocListField => ({ key: `insolvencyWorksheetLines.${line}`, label: `${line}. ${label}`, kind: 'money' });

/** The Insolvency Worksheet of Pub. 4681: everything owed and owned right before the first cancellation. */
export const INSOLVENCY_WORKSHEET_FIELDS: DocListField[] = [
  ...['Owed: credit cards', 'Mortgages and home equity loans', 'Car loans', 'Medical bills', 'Student loans', 'Past-due mortgage interest', 'Past-due real estate taxes', 'Past-due utilities', 'Past-due childcare',
    'Income taxes of earlier years', 'Judgments', 'Business debts', 'Margin and other investment debt', 'Other debts'].map((label, i) => insolvencyLine(i + 1, label)),
  ...['Owned (market value): cash and bank accounts', 'Homes and land', 'Cars', 'Computers', 'Household goods', 'Tools', 'Jewelry', 'Clothing', 'Books', 'Stocks and bonds', 'Collectibles', 'Sports, photo and hobby equipment',
    'Retirement accounts', 'Pension', 'Education accounts', 'Cash value of life insurance', 'Security deposits', 'Partnership interests', 'Your business', 'Other investments', 'Other assets'].map((label, i) => insolvencyLine(i + 16, label)),
];

/** Form 982, besides the debts and the worksheet. */
export const FORM_982_FACT_FIELDS: DocListField[] = [
  { key: 'stillOwnsMainHome', label: 'You still own the main home', kind: 'check' },
  { key: 'mainHomeBasis', label: 'and its basis (cost plus improvements)', kind: 'money' },
  { key: 'moneyAfterCancellation', label: 'Money you held right after the cancellation (blank: worksheet line 16)', kind: 'money' },
  { key: 'liabilitiesAfterCancellation', label: 'What you owed right after (blank: worksheet line 15 less the canceled debts)', kind: 'money' },
  { key: 'depreciableBasisReductionElected', label: 'Line 5: amount you choose to take first from the basis of depreciable property', kind: 'money' },
  { key: 'treatsRealPropertyForSaleAsDepreciable', label: 'Line 3: treat real property held for sale to customers as depreciable', kind: 'check' },
  { key: 'generalBusinessCreditCarryover', label: 'General business credit left to carry over (Form 3800)', kind: 'money' },
  { key: 'minimumTaxCreditCarryover', label: 'Minimum tax credit left for next year (Form 8801)', kind: 'money' },
  { key: 'passiveCreditCarryover', label: 'Passive activity credits left to carry over (Form 8582-CR)', kind: 'money' },
];

/** Form 982: property held on the first day of next year, whose basis can go down. */
export const FORM_982_PROPERTY_FIELDS: DocListField[] = [
  { key: 'description', label: 'Property', kind: 'text' },
  { key: 'adjustedBasis', label: 'Its basis (cost plus improvements, less depreciation)', kind: 'money' },
  { key: 'use', label: 'Held for', kind: 'select', options: [['business', 'Business, rental or investment'], ['heldForSale', 'Sale to customers (inventory), or money customers owe you'], ['personalUse', 'Personal use']] },
  { key: 'isRealProperty', label: 'Land or building', kind: 'check' },
  { key: 'isDepreciable', label: 'Depreciable', kind: 'check' },
  { key: 'isFarmLand', label: 'Farm land', kind: 'check' },
  { key: 'securesCanceledDebt', label: 'Secured the canceled debt', kind: 'check' },
];

/** Whose typed amount it is on a joint return, for the states that split a couple's income. */
const WHOSE_TYPED_AMOUNT_FIELD: DocListField = {
  key: 'owner', label: 'Whose', kind: 'select', options: [['', 'Not chosen'], ['taxpayer', 'Taxpayer'], ['spouse', 'Spouse (joint return)']],
  title: 'Arkansas, Delaware, Kentucky, Maryland, Mississippi, Missouri, Virginia and West Virginia split a couple\'s income between the spouses.',
};

/** The person questions of the Schedule 1 adjustments that are one amount on the federal return. */
export const EARLY_WITHDRAWAL_PENALTY_PERSON_FIELDS: DocListField[] = [{ ...WHOSE_TYPED_AMOUNT_FIELD, key: 'earlyWithdrawalPenaltyOwner', label: 'Whose penalty is the amount above' }];
export const MOVING_EXPENSES_PERSON_FIELDS: DocListField[] = [{ ...WHOSE_TYPED_AMOUNT_FIELD, key: 'movingExpensesOwner', label: 'Whose military or intelligence move was it' }];
export const STUDENT_LOAN_INTEREST_PERSON_FIELDS: DocListField[] = [{
  key: 'studentLoanInterestPaidBySpouse', label: 'Part of the interest above that your spouse paid (0 if you paid all of it)', kind: 'money',
  title: 'Arkansas, Delaware, Kentucky, Maryland, Missouri, Pennsylvania and Virginia split a couple\'s adjustments between the spouses. The deduction is divided in proportion to the interest each of you paid.',
}];

/** Form 172 (WP-F8): one row for each earlier year with a loss left to deduct. */
export const NET_OPERATING_LOSS_FIELDS: DocListField[] = [
  { key: 'lossYear', label: 'Year of the loss', kind: 'number' },
  { key: 'amount', label: 'What was left of it at the start of this year', kind: 'money', title: 'A positive number: last year\'s Form 172 or your own record. Include an excess business loss (Form 461) of that year.' },
  { key: 'alternativeTaxAmount', label: 'What was left for the alternative minimum tax (blank: the same)', kind: 'money' },
  { key: 'excessBusinessLossPart', label: 'Part that was an excess business loss (Form 461)', kind: 'money', title: 'It lowers the qualified business income deduction in the year it is deducted.' },
  { key: 'netInvestmentIncomePercent', label: 'Percent of it that comes from investments (Form 8960)', kind: 'number' },
  { key: 'incomeOfSpouseWithLoss', label: 'Only if you were not married to each other in the year of the loss: this year\'s taxable income of the spouse who had it', kind: 'money' },
  { ...WHOSE_TYPED_AMOUNT_FIELD, label: 'Whose loss' },
];

/** Form 172 Part I (WP-F8): what the rest of the return does not show about this year's own loss. */
export const FORM_172_FACT_FIELDS: DocListField[] = [
  { key: 'businessCapitalGainsNotOnForm4797', label: 'Capital gains of a business that are not on Form 4797', kind: 'money' },
  { key: 'businessCapitalLosses', label: 'Capital losses of a business (positive number)', kind: 'money' },
  { key: 'businessPartOfItemizedDeductions', label: 'Itemized deductions tied to a business or job, such as state income tax on that income (not casualty losses)', kind: 'money' },
  { key: 'otherNonbusinessIncome', label: 'Other income not from a business or job (besides interest, dividends, retirement, social security, alimony, gambling)', kind: 'money' },
  { key: 'otherNonbusinessDeductions', label: 'Other deductions not from a business or job', kind: 'money' },
  { key: 'section1202Exclusion', label: 'Gain on qualified small business stock left out of income (section 1202)', kind: 'money' },
  { key: 'farmingLossCarriedBackAndUsed', label: 'Farming loss of this year used in the two earlier years', kind: 'money' },
  { key: 'waivesFarmingLossCarryback', label: 'I give up the 2-year carryback of the farming loss', kind: 'check' },
];

/** Form 4684, one row per property (WP-F8); the 'usedIn' select is added by the panel. */
export const CASUALTY_PROPERTY_FIELDS: DocListField[] = [
  { key: 'description', label: 'Property lost, damaged or stolen (a home with its land and trees is one property)', kind: 'text' },
  { key: 'eventNumber', label: 'Event number (same number: same storm, fire or theft)', kind: 'number' },
  { key: 'propertyUse', label: 'Kind of property', kind: 'select', options: [['personal', 'Personal use (Section A)'], ['business', 'Business, farm, rental or royalty (Section B)'], ['incomeProducing', 'Held for investment, or lost in a scam entered into for profit (Section B)']] },
  { key: 'disaster', label: 'What caused a personal loss', kind: 'select', options: [['none', 'No declared disaster (only offsets casualty gains)'], ['federal', 'Federally declared disaster'], ['state', 'State-declared disaster (deductible from 2026)'], ['qualified', 'Qualified disaster: major disaster declared by September 2, 2025']], title: 'Qualified: a major disaster that began by July 4, 2025 and ended by August 3, 2025 (not COVID-19). The loss is reduced by $500, has no 10% floor and can be added to the standard deduction.' },
  { key: 'dateAcquired', label: 'Date acquired', kind: 'date' },
  { key: 'inherited', label: 'Inherited', kind: 'check' },
  { key: 'dateOfCasualty', label: 'Date of the casualty or theft', kind: 'date' },
  { key: 'costOrOtherBasis', label: 'Cost or other basis before depreciation (empty: from the depreciation asset named below)', kind: 'money' },
  { key: 'reimbursement', label: 'Insurance or other reimbursement, even if you did not claim it', kind: 'money' },
  { key: 'reimbursementNotReceived', label: 'Part of it not claimed, or not received by the end of the year', kind: 'money' },
  { key: 'fairMarketValueBefore', label: 'Fair market value before', kind: 'money' },
  { key: 'fairMarketValueAfter', label: 'Fair market value after (0 if stolen)', kind: 'money' },
  { key: 'gainPostponedOrExcluded', label: 'If there is a gain: the part you postpone (replacement property) or exclude (main home)', kind: 'money' },
  { key: 'totallyDestroyedOrStolen', label: 'Business or investment property: totally destroyed or stolen', kind: 'check' },
  { key: 'depreciation', label: 'Business property: depreciation taken (empty: from the depreciation asset named below)', kind: 'money' },
  { key: 'isDepreciableRealProperty', label: 'Business property: it is a building or other real property', kind: 'check' },
  { key: 'additionalDepreciation', label: 'Business real property: depreciation over straight line', kind: 'money' },
];

/** Form 4797 amounts that come from last years' returns and other forms (WP-F8). */
export const FORM_4797_FACT_FIELDS: DocListField[] = [
  { key: 'netSection1231FiveYearsAgo', label: 'Net section 1231 gain (minus for a loss) 5 years ago (Form 4797 line 7)', kind: 'signed' },
  { key: 'netSection1231FourYearsAgo', label: '4 years ago', kind: 'signed' },
  { key: 'netSection1231ThreeYearsAgo', label: '3 years ago', kind: 'signed' },
  { key: 'netSection1231TwoYearsAgo', label: '2 years ago', kind: 'signed' },
  { key: 'netSection1231LastYear', label: 'Last year', kind: 'signed' },
  { key: 'scheduleK1NetSection1231Gain', label: 'Schedule K-1 net section 1231 gain (1065 box 10, 1120-S box 9)', kind: 'signed' },
  { key: 'scheduleK1Unrecaptured1250Gain', label: 'Schedule K-1 unrecaptured section 1250 gain', kind: 'money' },
  { key: 'installmentSaleSection1231Gain', label: 'Form 6252 section 1231 gain (line 26 or 37)', kind: 'money' },
  { key: 'installmentSaleUnrecaptured1250Gain', label: 'Unrecaptured section 1250 part of it', kind: 'money' },
  { key: 'installmentSaleOrdinaryGain', label: 'Form 6252 ordinary income (line 25 or 36)', kind: 'money' },
  { key: 'likeKindExchangeSection1231Gain', label: 'Form 8824 section 1231 gain', kind: 'signed' },
  { key: 'likeKindExchangeOrdinaryGain', label: 'Form 8824 ordinary gain', kind: 'signed' },
  { key: 'otherOrdinaryGains', label: 'Other ordinary gain or loss (Part II line 10; 2026 line 11)', kind: 'signed' },
];

/** Schedule F farm rows (WP-F8). */
export const SCHEDULE_F_FARM_FIELDS: DocListField[] = [
  { key: 'principalCropOrActivity', label: 'A Principal crop or activity', kind: 'text' },
  { key: 'owner', label: 'Whose farm', kind: 'select', options: [['taxpayer', 'Taxpayer'], ['spouse', 'Spouse']] },
  { key: 'didNotMateriallyParticipate', label: 'E I did not materially participate (a loss goes through Form 8582)', kind: 'check' },
  { key: 'priorYearUnallowedPassiveLoss', label: 'Passive losses of this farm not allowed in earlier years', kind: 'money' },
  { key: 'someInvestmentNotAtRisk', label: '36b Some investment is not at risk', kind: 'check' },
  { key: 'lossAllowedOnForm6198', label: '36b Loss allowed by Form 6198 (empty: none)', kind: 'money' },
  { key: 'salesOfPurchasedItems', label: '1a Sales of livestock and other items you bought for resale', kind: 'money' },
  { key: 'costOfPurchasedItemsSold', label: '1b Cost of those items', kind: 'money' },
  { key: 'salesOfRaisedProducts', label: '2 Sales of livestock, produce, grain and other products you raised', kind: 'money', title: 'Not breeding, dairy, draft or sporting livestock: those sales go on Form 4797.' },
  { key: 'cooperativeDistributions', label: '3a Cooperative distributions (Form 1099-PATR)', kind: 'money' },
  { key: 'cooperativeDistributionsNotTaxable', label: '3b Part of 3a not taxable (personal or depreciable purchases)', kind: 'money' },
  { key: 'agriculturalProgramPayments', label: '4a Agricultural program payments', kind: 'money' },
  { key: 'agriculturalProgramPaymentsNotTaxable', label: '4b Part of 4a not taxable', kind: 'money' },
  { key: 'cccLoansReportedAsIncome', label: '5a CCC loans reported as income by election', kind: 'money' },
  { key: 'cccLoansForfeited', label: '5b CCC loans forfeited', kind: 'money' },
  { key: 'cccLoanElectionMade', label: '5 The forfeited loans were reported as income when received', kind: 'check' },
  { key: 'cccForfeitedTaxableAmount', label: '5c Taxable amount on the forfeiture, when they were', kind: 'money' },
  { key: 'cropInsuranceReceived', label: '6a Crop insurance and crop disaster payments received', kind: 'money' },
  { key: 'cropInsuranceDeferredToNextYear', label: '6c Part of 6a you elect to report next year', kind: 'money' },
  { key: 'cropInsuranceDeferredFromLastYear', label: '6d Amount put off from last year', kind: 'money' },
  { key: 'customHireIncome', label: '7 Custom hire (machine work) income', kind: 'money' },
  { key: 'otherFarmIncome', label: '8 Other farm income, fuel tax credits and refunds', kind: 'signed' },
  { key: 'farmMiles', label: '10 Farm miles by the standard rate (2026: Jan-Jun)', kind: 'number' },
  { key: 'farmMilesJulyToDecember', label: '10 Farm miles Jul-Dec (2026)', kind: 'number' },
  { key: 'parkingAndTolls', label: '10 Parking and tolls', kind: 'money' },
  ...([
    ['carTruckActual', '10 Car and truck (actual)'], ['chemicals', '11 Chemicals'], ['conservation', '12 Conservation expenses'], ['customHire', '13 Custom hire paid'],
    ['depreciation', '14 Depreciation / sec. 179 (used until assets are entered)'], ['employeeBenefits', '15 Employee benefit programs'], ['feed', '16 Feed'],
    ['fertilizersLime', '17 Fertilizers and lime'], ['freightTrucking', '18 Freight and trucking'], ['fuel', '19 Gasoline, fuel, and oil'], ['insurance', '20 Insurance (not health)'],
    ['mortgageInterest', '21a Mortgage interest'], ['vehicleLoanInterest', 'Vehicle loan interest (2026 line 21b)'], ['otherInterest', 'Other interest'],
    ['laborHired', '22 Labor hired'], ['pensionPlans', '23 Pension and profit-sharing'], ['rentVehiclesMachinery', '24a Rent: vehicles, machinery, equipment'],
    ['rentOther', '24b Rent: land, animals, other'], ['repairs', '25 Repairs and maintenance'], ['seedsPlants', '26 Seeds and plants'], ['storage', '27 Storage and warehousing'],
    ['supplies', '28 Supplies'], ['taxes', '29 Taxes'], ['utilities', '30 Utilities'], ['veterinary', '31 Veterinary, breeding, medicine'], ['otherExpenses', '32 Other expenses'],
  ] as const).map(([key, label]) => ({ key: `expenses.${key}`, label, kind: 'money' as const })),
  { key: 'conservationExpenseCarryover', label: '12 Conservation expenses carried over from earlier years', kind: 'money' },
  { key: 'breedingLivestockGainsForConservationLimit', label: '12 Gains on breeding, dairy or draft livestock (count for the 25% limit)', kind: 'money' },
  { key: 'prepaidFarmSupplies', label: 'Part of feed, seed, fertilizer and supplies bought for a later year', kind: 'money' },
  { key: 'prepaidFarmSuppliesLimitExceptionApplies', label: 'An exception to the 50% limit on prepaid supplies applies', kind: 'check' },
  { key: 'capitalizedPreproductiveExpenses', label: '32f Preproductive expenses capitalized (section 263A)', kind: 'money' },
  { key: 'qbiW2Wages', label: 'W-2 wages the farm paid (Form 8995-A line 4)', kind: 'money' },
  { key: 'qbiUbia', label: 'Unadjusted basis of qualified property (Form 8995-A line 7)', kind: 'money' },
];

export const FORM_1116_INCOME_FIELDS: DocListField[] = [
  { key: 'category', label: 'Form 1116 category', kind: 'select', options: [['general', 'General (wages, business income)'], ['passive', 'Passive (interest, dividends, rents, royalties, gains)']] },
  { key: 'country', label: 'Foreign country', kind: 'text' },
  { key: 'description', label: 'What the income is', kind: 'text' },
  { key: 'grossIncome', label: 'Line 1a: gross foreign income already on the return (not qualified dividends or capital gains)', kind: 'money', title: 'These rows only say where income comes from. Enter the income itself where it belongs (W-2, other wages, Schedule C, Schedule E).' },
  { key: 'qualifiedDividends', label: 'Foreign qualified dividends', kind: 'money' },
  { key: 'longTermCapitalGain', label: 'Foreign net long-term capital gain (minus for a loss)', kind: 'money' },
  { key: 'shortTermCapitalGain', label: 'Foreign net short-term capital gain (minus for a loss)', kind: 'money' },
  { key: 'definitelyRelatedExpenses', label: 'Line 2: expenses definitely related to this income', kind: 'money' },
  { key: 'foreignTaxPaid', label: 'Foreign taxes paid or accrued on it, in U.S. dollars', kind: 'money' },
  { key: 'excludedOnForm2555', label: 'Part excluded on Form 2555 (lines 3d and 3e only)', kind: 'money' },
];

export const FOREIGN_TAX_CARRYOVER_FIELDS: DocListField[] = [
  { key: 'category', label: 'Form 1116 category', kind: 'select', options: [['passive', 'Passive'], ['general', 'General']] },
  { key: 'originYear', label: 'Year the unused foreign tax arose', kind: 'number', title: 'Carryovers last 10 years (Schedule B (Form 1116)).' },
  { key: 'amount', label: 'Unused foreign tax still carried from that year', kind: 'money' },
  { key: 'isAlternativeMinimumTax', label: 'AMT foreign tax credit carryover (Form 6251 line 8)', kind: 'check' },
];

export const FORM_1116_FACT_FIELDS: DocListField[] = [
  { key: 'passiveStateIncomeTax', label: 'Line 2, passive: state and local income taxes on the foreign income', kind: 'money' },
  { key: 'generalStateIncomeTax', label: 'Line 2, general: state and local income taxes on the foreign income', kind: 'money' },
  { key: 'passiveOtherInterestExpense', label: 'Line 4b, passive: interest expense apportioned to foreign income (asset method)', kind: 'money', title: 'Investment, business, passive activity, student loan and car loan interest. Not needed if gross foreign income is $5,000 or less.' },
  { key: 'generalOtherInterestExpense', label: 'Line 4b, general: interest expense apportioned to foreign income (asset method)', kind: 'money' },
  { key: 'passiveForeignTaxReduction', label: 'Line 12, passive: reduction in foreign taxes', kind: 'money' },
  { key: 'generalForeignTaxReduction', label: 'Line 12, general: reduction in foreign taxes (for example taxes on income excluded on Form 2555)', kind: 'money' },
  { key: 'passivePriorYearExcessLimitation', label: 'Passive: last year\'s excess limit (this year\'s unused tax is carried back to it first)', kind: 'money' },
  { key: 'generalPriorYearExcessLimitation', label: 'General: last year\'s excess limit', kind: 'money' },
  { key: 'grossIncomeAllSources', label: 'Line 3e: gross income from all sources, if the return does not show it (e.g. a K-1 net loss)', kind: 'money' },
  { key: 'declineAdjustmentException', label: 'Adjust qualified dividends and capital gains even when the adjustment exception applies', kind: 'check' },
  { key: 'amtSimplifiedLimitationElection', label: 'AMT: simplified limitation election (made in an earlier year or now)', kind: 'check' },
  { key: 'fileForm1116', label: 'File Form 1116 even under the $300 / $600 limit', kind: 'check', title: 'Without Form 1116 no carryover can be made to or from this year.' },
];

/** Form 5695 (WP-F8): Part I and Part II costs, the carryforward, and the answers that take a credit away. */
export const FORM_5695_FACT_FIELDS: DocListField[] = [
  { key: 'residentialCleanEnergyCarryforwardFromLastYear', label: 'Part I carryforward from last year (last year\'s Form 5695 line 16)', kind: 'money' },
  { key: 'solarElectricCosts', label: 'Line 1: solar electric property costs', kind: 'money' },
  { key: 'solarWaterHeatingCosts', label: 'Line 2: solar water heating property costs', kind: 'money' },
  { key: 'smallWindCosts', label: 'Line 3: small wind energy property costs', kind: 'money' },
  { key: 'geothermalHeatPumpCosts', label: 'Line 4: geothermal heat pump property costs', kind: 'money' },
  { key: 'batteryStorageCosts', label: 'Line 5b: battery storage technology costs', kind: 'money' },
  { key: 'batteryStorageIsUnderThreeKilowattHours', label: 'Line 5a: the battery is under 3 kilowatt hours', kind: 'check' },
  { key: 'fuelCellCosts', label: 'Line 8: fuel cell property costs (your share if you share the home; see the instructions)', kind: 'money' },
  { key: 'fuelCellKilowattCapacity', label: 'Line 10: fuel cell capacity in kilowatts', kind: 'number' },
  { key: 'fuelCellIsNotOnMainHomeInUnitedStates', label: 'Line 7a: the fuel cell is not on your main home in the United States', kind: 'check' },
  { key: 'insulationAndAirSealingCosts', label: 'Line 18a: insulation and air sealing costs', kind: 'money' },
  { key: 'mostExpensiveExteriorDoorCost', label: 'Line 19a: cost of the most expensive exterior door', kind: 'money' },
  { key: 'otherExteriorDoorsCost', label: 'Cost of all other exterior doors', kind: 'money' },
  { key: 'windowsAndSkylightsCost', label: 'Exterior windows and skylights', kind: 'money' },
  { key: 'improvementsAreNotOnMainHomeInUnitedStates', label: 'Line 17a: the insulation, doors or windows are not on your main home in the United States', kind: 'check' },
  { key: 'isNotOriginalUserOfImprovements', label: 'Line 17b: you are not the original user of them', kind: 'check' },
  { key: 'componentsAreNotExpectedToLastFiveYears', label: 'Line 17c: they are not expected to last 5 years', kind: 'check' },
  { key: 'centralAirConditionerCosts', label: 'Central air conditioners (with labor)', kind: 'money' },
  { key: 'gasPropaneOilWaterHeaterCosts', label: 'Natural gas, propane or oil water heaters', kind: 'money' },
  { key: 'gasPropaneOilFurnaceOrBoilerCosts', label: 'Natural gas, propane or oil furnaces and hot water boilers', kind: 'money' },
  { key: 'enablingPropertyCosts', label: 'Panelboards, subpanelboards, branch circuits or feeders', kind: 'money' },
  { key: 'enablingPropertyIsNotInstalledWithEnabledPropertyThisYear', label: '2025 line 25a: the property they enable was not installed this year', kind: 'check' },
  { key: 'heatPumpCosts', label: 'Electric or natural gas heat pumps', kind: 'money' },
  { key: 'heatPumpWaterHeaterCosts', label: 'Electric or natural gas heat pump water heaters', kind: 'money' },
  { key: 'biomassStoveOrBoilerCosts', label: 'Biomass stoves and boilers', kind: 'money' },
  { key: 'energyPropertyIsNotOnUnitedStatesResidence', label: 'Line 21a: the energy property is not on a home in the United States that you live in', kind: 'check' },
  { key: 'energyPropertyWasNotOriginallyPlacedInServiceByYou', label: 'Line 21b: you did not first place it in service', kind: 'check' },
  { key: 'homeEnergyAuditCosts', label: 'Line 26b: home energy audit costs', kind: 'money' },
  { key: 'homeEnergyAuditDoesNotMeetRequirements', label: 'Line 26a: the audit was not of your main home by a qualified home energy auditor with a written report', kind: 'check' },
  { key: 'isMissingQualifiedManufacturerIds', label: '2025: some door, window or energy property item has no qualified manufacturer identification number (QMID)', kind: 'check', title: 'From 2025 an item without its QMID gets no credit. Insulation, air sealing and audits need none.' },
];

/** Schedule A (Form 8936), one row for each clean vehicle (WP-F8). */
export const CLEAN_VEHICLE_FIELDS: DocListField[] = [
  { key: 'kind', label: 'Kind of vehicle', kind: 'select', options: [['new', 'New clean vehicle'], ['previously_owned', 'Previously owned clean vehicle'], ['commercial', 'Qualified commercial clean vehicle']] },
  { key: 'description', label: 'Line 1: year, make and model', kind: 'text' },
  { key: 'vehicleIdentificationNumber', label: 'Line 2: vehicle identification number (VIN)', kind: 'text' },
  { key: 'acquisitionDate', label: 'Date of the written binding contract and payment', kind: 'date', title: 'No credit for a vehicle acquired after September 30, 2025. Leave empty to use the date placed in service.' },
  { key: 'placedInServiceDate', label: 'Line 3: date placed in service (possession taken)', kind: 'date' },
  { key: 'creditTransferredToDealer', label: 'Line 4a: credit transferred to the dealer at the time of sale (seller\'s report)', kind: 'money' },
  { key: 'wasResoldWithinThirtyDays', label: 'Resold within 30 days of being placed in service', kind: 'check' },
  { key: 'isNotAcquiredForOwnUse', label: 'Not acquired for your own use (or to lease to others), or leased from someone else', kind: 'check' },
  { key: 'tentativeCreditFromSellerReport', label: 'New: line 9 tentative credit from the seller\'s report', kind: 'money' },
  { key: 'manufacturerSuggestedRetailPrice', label: 'New: manufacturer\'s suggested retail price (optional check of the price limit)', kind: 'money' },
  { key: 'isVanSportUtilityOrPickup', label: 'New: van, sport utility vehicle or pickup ($80,000 price limit; others $55,000)', kind: 'check' },
  { key: 'businessUsePercent', label: 'New: line 10 business/investment use percentage', kind: 'number' },
  { key: 'salesPrice', label: 'Previously owned: line 14 sales price', kind: 'money' },
  { key: 'claimedPreviouslyOwnedCreditInLastThreeYears', label: 'Previously owned: you claimed this credit for another vehicle bought in the 3 years before', kind: 'check' },
  { key: 'costOrBasis', label: 'Commercial: line 19 cost or other basis', kind: 'money' },
  { key: 'section179Deduction', label: 'Commercial: line 20 section 179 deduction', kind: 'money' },
  { key: 'incrementalCost', label: 'Commercial: line 23 incremental cost', kind: 'money' },
  { key: 'isAlsoPoweredByGasOrDiesel', label: 'Commercial: also powered by gas or diesel (15% instead of 30%)', kind: 'check' },
  { key: 'grossVehicleWeightRatingPounds', label: 'Commercial: gross vehicle weight rating in pounds', kind: 'number' },
];

/** Figures from last year's return (WP-F8: Form 8936 Part I). */
export const PRIOR_YEAR_RETURN_FIELDS: DocListField[] = [
  { key: 'adjustedGrossIncome', label: 'Last year\'s adjusted gross income (last year\'s Form 1040 line 11)', kind: 'money' },
  { key: 'excludedIncomeAddedBackForModifiedAgi', label: 'Last year\'s excluded Puerto Rico income and Form 2555 and 4563 exclusions', kind: 'money' },
  { key: 'filingStatus', label: 'Last year\'s filing status', kind: 'select', options: [['', 'Same as this year'], ['single', 'Single'], ['married_joint', 'Married filing jointly'], ['married_separate', 'Married filing separately'], ['head_of_household', 'Head of household'], ['qualifying_surviving_spouse', 'Qualifying surviving spouse']] },
];

/** Form 2210 (WP-F8): last year's tax for line 8, beside the fields above. */
export const PRIOR_YEAR_TAX_FIELDS: DocListField[] = [
  { key: 'totalTax', label: 'Last year\'s tax for Form 2210 line 8 (last year\'s line 22 plus the Schedule 2 taxes Form 2210 line 2 lists, less the line 3 refundable credits)', kind: 'money' },
  { key: 'adjustedGrossIncome', label: 'Last year\'s adjusted gross income (last year\'s Form 1040 line 11; over $150,000, or $75,000 married filing separately, means 110%)', kind: 'money' },
  { key: 'hasNoFullYearReturn', label: 'No return last year, or it covered less than 12 months', kind: 'check' },
];

export const ESTIMATED_TAX_PAYMENT_FIELDS: DocListField[] = [
  { key: 'date', label: 'Date paid (postmark date if mailed; last year\'s overpayment applied: April 15)', kind: 'date' },
  { key: 'amount', label: 'Amount', kind: 'money' },
];

export const FORM_2210_FACT_FIELDS: DocListField[] = [
  { key: 'returnFilingDate', label: 'Date the return is filed with the rest of the tax (by January 31: no penalty for the last installment)', kind: 'date' },
  { key: 'withholdingByPeriod.0', label: 'Box D: tax actually withheld January 1 - April 15', kind: 'money' },
  { key: 'withholdingByPeriod.1', label: 'Box D: April 16 - June 15', kind: 'money' },
  { key: 'withholdingByPeriod.2', label: 'Box D: June 16 - September 15', kind: 'money' },
  { key: 'withholdingByPeriod.3', label: 'Box D: September 16 - December 31', kind: 'money' },
  { key: 'waiverOfEntirePenaltyRequested', label: 'Box A: ask the IRS to waive the whole penalty (casualty, disaster, or retired after 62 or disabled)', kind: 'check' },
  { key: 'waiverAmountRequested', label: 'Box B: part of the penalty to ask the IRS to waive', kind: 'money' },
];

/** Form 9465 (WP-F8). */
export const PAYMENT_PLAN_FIELDS: DocListField[] = [
  { key: 'canPayInFullWithin180Days', label: 'I can pay all I owe within 180 days', kind: 'check' },
  { key: 'isInBankruptcyOrOfferInCompromise', label: 'I am in bankruptcy, or the IRS is reviewing or has accepted my offer in compromise', kind: 'check' },
  { key: 'amountOwedOnReturnsAndNotices', label: 'Line 5: amount owed on your returns or notices (empty: the amount owed on this return)', kind: 'money' },
  { key: 'otherBalancesDue', label: 'Line 6: other balances you owe the IRS, with those in a payment plan', kind: 'money' },
  { key: 'amountPaidWithRequest', label: 'Line 8: amount you pay now', kind: 'money' },
  { key: 'monthlyPayment', label: 'Line 10: amount you can pay each month', kind: 'money' },
  { key: 'dayOfMonthForPayment', label: 'Line 11: day of the month for the payment (1 to 28)', kind: 'number' },
  { key: 'routingNumber', label: 'Line 12a: routing number, for direct debit from checking', kind: 'text', isBankNumber: true },
  { key: 'accountNumber', label: 'Line 12b: account number', kind: 'text', isBankNumber: true },
  { key: 'isLowIncomeTaxpayer', label: 'Adjusted gross income at or below 250% of the federal poverty guidelines (see Form 13844)', kind: 'check' },
  { key: 'cannotPayByDirectDebit', label: 'Line 12c: low income, and I cannot pay by direct debit', kind: 'check' },
  { key: 'penaltiesAndInterestInBalance', label: 'Penalties and interest included in the balance', kind: 'money' },
  { key: 'meetsFiveYearRuleOfGuaranteedPlan', label: 'In the past 5 years: all income tax returns filed and tax paid on time, and no payment plan (both spouses)', kind: 'check' },
];

/** Form 1040 lines 35b to 35d and Form 8888 (WP-F8). */
export const REFUND_DEPOSIT_ACCOUNT_FIELDS: DocListField[] = [
  { key: 'amount', label: 'Amount for this account (empty: the rest of the refund)', kind: 'money' },
  { key: 'routingNumber', label: 'Routing number (nine digits)', kind: 'text', isBankNumber: true },
  { key: 'accountType', label: 'Type of account', kind: 'select', options: [['', 'Choose'], ['checking', 'Checking'], ['savings', 'Savings']] },
  { key: 'accountNumber', label: 'Account number (without the check number)', kind: 'text', isBankNumber: true },
];
export const REFUND_PAPER_CHECK_FIELDS: DocListField[] = [
  { key: 'amountByPaperCheck', label: 'Form 8888 line 4: part of the refund by paper check (2024 form only)', kind: 'money' },
];

/** Form 8379 (WP-F8). */
export const INJURED_SPOUSE_FIELDS: DocListField[] = [
  { key: 'injuredSpouse', label: 'Line 10: the injured spouse (who does not owe the debt)', kind: 'select', options: [['', 'You (first on the return)'], ['spouse', 'Your spouse (second on the return)']] },
  { key: 'debtIsOwedOnlyByOtherSpouse', label: 'Line 3: is the past-due debt owed only by the other spouse (federal or state tax, unemployment compensation, child or spousal support, student loan)?', kind: 'select', options: [['', 'Not answered'], ['yes', 'Yes'], ['no', 'No']] },
  { key: 'injuredSpouseLegallyOwesDebt', label: 'Line 4: is the injured spouse legally obligated to pay it?', kind: 'select', options: [['', 'Not answered'], ['yes', 'Yes'], ['no', 'No']] },
  { key: 'injuredSpouseMadePayments', label: 'Line 6: did the injured spouse make payments, such as withholding or estimated tax?', kind: 'select', options: [['', 'As lines 19 and 20 show'], ['yes', 'Yes'], ['no', 'No']] },
  { key: 'injuredSpouseHadEarnedIncome', label: 'Line 7: did the injured spouse have earned income?', kind: 'select', options: [['', 'As line 13a shows'], ['yes', 'Yes'], ['no', 'No']] },
  { key: 'refundIsIssuedInBothNames', label: 'Line 11: issue the refund in both names (otherwise in separate names)', kind: 'check' },
];
export const INJURED_SPOUSE_ALLOCATION_FIELDS: DocListField[] = [
  { key: '13a', label: 'Line 13a: income on Forms W-2 (empty: from the Forms W-2)', kind: 'money' },
  { key: '13b', label: 'Line 13b: all other income', kind: 'signed' },
  { key: '14', label: 'Line 14: adjustments to income', kind: 'money' },
  { key: '15', label: 'Line 15: standard or itemized deductions (empty: half of the basic standard deduction and your own age and blindness amounts)', kind: 'money' },
  { key: '16', label: 'Line 16: nonrefundable credits (child credits go to the spouse who would claim the child)', kind: 'money' },
  { key: '17', label: 'Line 17: refundable credits, without the earned income credit', kind: 'money' },
  { key: '18', label: 'Line 18: other taxes (self-employment tax goes to the spouse who earned the income)', kind: 'money' },
  { key: '19', label: 'Line 19: federal income tax withheld (empty: from the Forms W-2)', kind: 'money' },
  { key: '20', label: 'Line 20: estimated tax and extension payments', kind: 'money' },
];

/** Form 1040-X (WP-F8): column A. */
export const ORIGINAL_RETURN_FIELDS: DocListField[] = [
  { key: 'adjustedGrossIncome', label: 'Line 1: adjusted gross income (Form 1040 line 11)', kind: 'signed' },
  { key: 'deduction', label: 'Line 2: itemized or standard deduction (Form 1040 line 12e; 2026: with line 12f)', kind: 'money' },
  { key: 'qualifiedBusinessIncomeDeduction', label: 'Line 4a: qualified business income deduction', kind: 'money' },
  { key: 'scheduleOneADeductions', label: 'Line 4b: Schedule 1-A deductions (from 2025)', kind: 'money' },
  { key: 'taxIncludingScheduleTwoPartOne', label: 'Line 6: tax (Form 1040 line 18)', kind: 'money' },
  { key: 'nonrefundableCredits', label: 'Line 7: nonrefundable credits (Form 1040 line 21)', kind: 'money' },
  { key: 'otherTaxes', label: 'Line 10: other taxes (Form 1040 line 23)', kind: 'money' },
  { key: 'taxWithheld', label: 'Line 12: tax withheld (Form 1040 line 25d, and Schedule 3 line 11)', kind: 'money' },
  { key: 'estimatedTaxPayments', label: 'Line 13: estimated tax payments (Form 1040 line 26)', kind: 'money' },
  { key: 'earnedIncomeCredit', label: 'Line 14: earned income credit (Form 1040 line 27)', kind: 'money' },
  { key: 'otherRefundableCredits', label: 'Line 15: other refundable credits (Form 1040 lines 28 to 30, Schedule 3 lines 9 and 12 to 14)', kind: 'money' },
  { key: 'overpaymentOnReturn', label: 'Line 18: overpayment on that return (Form 1040 line 34), refunded or applied', kind: 'money' },
];
export const AMENDED_RETURN_FACT_FIELDS: DocListField[] = [
  { key: 'isAmendedReturn', label: 'This is an amended return: the rest of this draft holds the corrected amounts', kind: 'check' },
  { key: 'amountPaidWithOriginalReturn', label: 'Line 16: amount you paid with the original return (not card fees; amounts paid with Form 4868 are added from that panel)', kind: 'money' },
  { key: 'amountPaidAfterOriginalReturn', label: 'Line 16: tax you paid for this year after that return', kind: 'money' },
  { key: 'penaltyAndInterestInThosePayments', label: 'Penalty and interest included in those two amounts', kind: 'money' },
  { key: 'overpaymentToApplyToNextYear', label: 'Line 23: part of the new overpayment to apply to next year\'s estimated tax', kind: 'money' },
  { key: 'explanationOfChanges', label: 'Part II: why you are amending (for example, "Received another Form W-2 after I filed")', kind: 'text' },
];

/** Form 4868 (WP-F8). */
export const EXTENSION_REQUEST_FIELDS: DocListField[] = [
  { key: 'figureExtensionRequest', label: 'Figure Form 4868 from this return', kind: 'check' },
  { key: 'estimatedTotalTax', label: 'Line 4: total tax you expect (empty: line 24 of this return)', kind: 'money' },
  { key: 'estimatedTotalPayments', label: 'Line 5: payments you expect, without the one below (empty: this return)', kind: 'money' },
  { key: 'isOutOfTheCountryOnDueDate', label: 'Line 8: a U.S. citizen or resident who lives and works outside the United States and Puerto Rico, or serves there', kind: 'check' },
  { key: 'isAffectedByDeclaredDisaster', label: 'Affected by a state or federally declared disaster', kind: 'check' },
];
export const EXTENSION_PAYMENT_FIELDS: DocListField[] = [
  { key: 'extensionPayment', label: 'Line 7: amount paid with the request, without any card fee (Schedule 3 line 10)', kind: 'money' },
];

/** Form 1040-ES (WP-F8): what the filer expects for next year. */
export const NEXT_YEAR_ESTIMATED_TAX_FIELDS: DocListField[] = [
  { key: 'figureNextYearEstimatedTax', label: 'Figure next year\'s estimated tax from this return (change only the amounts below that will differ)', kind: 'check' },
  { key: 'expectedFilingStatus', label: 'Filing status next year', kind: 'select', options: [['', 'Same as this year'], ['single', 'Single'], ['married_joint', 'Married filing jointly'], ['married_separate', 'Married filing separately'], ['head_of_household', 'Head of household'], ['qualifying_surviving_spouse', 'Qualifying surviving spouse']] },
  { key: 'expectedAdjustedGrossIncome', label: 'Line 1: adjusted gross income you expect', kind: 'signed' },
  { key: 'expectedItemizedDeductions', label: 'Line 2a: itemized deductions you expect (0 for the standard deduction)', kind: 'money' },
  { key: 'expectedCharitableGiftsWithoutItemizing', label: 'Line 2a: cash gifts to charity if you don\'t itemize (from 2026; $1,000 at most, $2,000 jointly)', kind: 'money' },
  { key: 'expectedAgeOrBlindnessBoxes', label: 'Line 2a: how many of "65 or older" and "blind" will apply at the end of next year, for you and a spouse on the return', kind: 'number' },
  { key: 'expectedQualifiedBusinessIncomeDeduction', label: 'Line 2b: qualified business income deduction', kind: 'money' },
  { key: 'expectedScheduleOneADeductions', label: 'Line 2c: Schedule 1-A deductions (tips, overtime, car loan interest, seniors)', kind: 'money' },
  { key: 'expectedQualifiedDividends', label: 'Line 4: qualified dividends in line 1', kind: 'money' },
  { key: 'expectedNetCapitalGain', label: 'Line 4: net long-term capital gain in line 1', kind: 'money' },
  { key: 'expectedAlternativeMinimumTax', label: 'Line 5: alternative minimum tax', kind: 'money' },
  { key: 'expectedOtherLine16Taxes', label: 'Line 6: taxes from Forms 8814 and 4972 and education credits to pay back', kind: 'money' },
  { key: 'expectedNonrefundableCredits', label: 'Line 7: credits such as the child tax credit (no withholding, no refundable credits)', kind: 'money' },
  { key: 'expectedSelfEmploymentProfit', label: 'Line 9: net profit from self-employment', kind: 'money' },
  { key: 'expectedConservationReservePayments', label: 'Line 9: Conservation Reserve Program payments in that profit, if you get social security', kind: 'money' },
  { key: 'expectedWagesOfSelfEmployedPerson', label: 'Line 9: your wages subject to social security tax', kind: 'money' },
  { key: 'expectedSpouseSelfEmploymentProfit', label: 'Line 9: spouse\'s net profit from self-employment', kind: 'money' },
  { key: 'expectedSpouseWages', label: 'Line 9: spouse\'s wages subject to social security tax', kind: 'money' },
  { key: 'expectedOtherTaxes', label: 'Line 10: other taxes (early distributions, Additional Medicare Tax, net investment income tax)', kind: 'money' },
  { key: 'expectedHouseholdEmploymentTax', label: 'Line 10: household employment taxes', kind: 'money' },
  { key: 'expectedRefundableCredits', label: 'Line 11b: refundable credits', kind: 'money' },
  { key: 'expectedIncomeTaxWithheld', label: 'Line 13: income tax that will be withheld', kind: 'money' },
  { key: 'isFarmerOrFisher', label: 'At least two-thirds of your gross income this year or next is from farming or fishing', kind: 'check' },
  { key: 'thisYearsTaxForLine12b', label: 'Line 12b: this year\'s tax, only if you change between a joint and another return (see the line 12b instructions)', kind: 'money' },
  { key: 'thisYearHasNoFullYearReturn', label: 'Line 12b: you don\'t have to file for this year, or the return covers less than 12 months', kind: 'check' },
  { key: 'nextPaymentDueMonth', label: 'Your next payment is due in', kind: 'select', options: [['', 'April (the first payment)'], ['june', 'June'], ['september', 'September'], ['january', 'January']] },
  { key: 'estimatedPaymentsAlreadyMade', label: 'Estimated tax you already paid for next year', kind: 'money' },
];

/** Schedule H household employee rows (WP-F8). */
export const HOUSEHOLD_EMPLOYEE_FIELDS: DocListField[] = [
  { key: 'name', label: 'Employee\'s name', kind: 'text' },
  { key: 'relationship', label: 'Who the employee is to you', kind: 'select', options: [['', 'Not your spouse, child under 21 or parent, and 18 or older'], ['spouse', 'Your spouse'], ['child_under_21', 'Your child under 21'], ['parent', 'Your parent'], ['under_18', 'Under 18 at any time in the year']] },
  { key: 'parentExceptionApplies', label: 'Parent: cares for your child under 18 (or needing care) and you are divorced, widowed or your spouse can\'t care for the child', kind: 'check' },
  { key: 'householdWorkIsPrincipalOccupation', label: 'Under 18: not a student, and household work is their principal occupation', kind: 'check' },
  { key: 'cashWages', label: 'Cash wages paid this year (checks, money orders and cash; not noncash items or the commuting costs below)', kind: 'money' },
  { key: 'federalIncomeTaxWithheld', label: 'Federal income tax you withheld', kind: 'money' },
  { key: 'taxableNoncashWages', label: 'Value of food, lodging, clothing and other noncash pay that is taxable to the employee (Form W-2 box 1 only)', kind: 'money' },
  { key: 'parkingCostsPaidBack', label: 'Cash that paid the employee back for parking near work', kind: 'money' },
  { key: 'monthsOfParkingCostsPaidBack', label: 'Months the parking was paid back for', kind: 'number' },
  { key: 'transitCostsPaidBack', label: 'Cash that paid the employee back for transit passes and commuter vehicles', kind: 'money' },
  { key: 'monthsOfTransitCostsPaidBack', label: 'Months the transit was paid back for', kind: 'number' },
  { key: 'stateDisabilityPlanPayments', label: 'State disability plan payments treated as wages (from the state\'s notice)', kind: 'money' },
  { key: 'taxesWithheldByStateDisabilityPlan', label: 'Social security and Medicare taxes the state withheld from those payments', kind: 'money' },
];

/** Schedule H line 17: one row for each state, or for each period with its own experience rate. */
export const HOUSEHOLD_UNEMPLOYMENT_CONTRIBUTION_FIELDS: DocListField[] = [
  { key: 'state', label: '(a) State (two letters)', kind: 'text' },
  { key: 'stateTaxableWages', label: '(b) Wages the state taxed for unemployment', kind: 'money' },
  { key: 'rateStartDate', label: '(c) Rate period from', kind: 'date' },
  { key: 'rateEndDate', label: '(c) Rate period to', kind: 'date' },
  { key: 'stateExperienceRate', label: '(d) State experience rate as a decimal (0.027 for 2.7%; leave blank if the state gave none)', kind: 'number' },
  { key: 'contributionsPaidByDueDate', label: '(h) Contributions paid to the state by April 15 of next year', kind: 'money' },
  { key: 'futaWagesInState', label: 'Federal unemployment (FUTA) wages in this state: the first $7,000 of each employee (blank: shared by column b)', kind: 'money' },
];

/** Schedule H answers (WP-F8). */
export const SCHEDULE_H_FACT_FIELDS: DocListField[] = [
  { key: 'paidThousandInAnyQuarter', label: 'Line C / 9: paid $1,000 or more in cash wages in any calendar quarter of this year or last (not counting your spouse, child under 21 or parent)', kind: 'select', options: [['', 'Not answered'], ['true', 'Yes'], ['false', 'No']] },
  { key: 'unemploymentState', label: 'Line 13: state of your unemployment contributions (two letters)', kind: 'text' },
  { key: 'contributionsToMoreThanOneState', label: 'Line 10: contributions to more than one state', kind: 'check' },
  { key: 'allContributionsPaidByDueDate', label: 'Line 11: all state contributions paid by April 15 of next year', kind: 'select', options: [['', 'Yes'], ['false', 'No']] },
  { key: 'allFutaWagesTaxableForState', label: 'Line 12: all FUTA wages also taxable for state unemployment tax', kind: 'select', options: [['', 'Yes'], ['false', 'No']] },
  { key: 'stateContributionsPaid', label: 'Line 14 / 17(h): contributions paid to the state fund by the due date', kind: 'money' },
  { key: 'stateTaxableWages', label: 'Line 17(b): state taxable wages (blank: the FUTA wages)', kind: 'money' },
  { key: 'stateExperienceRate', label: 'Line 17(d): state experience rate as a decimal (0.027 for 2.7%)', kind: 'number' },
  { key: 'contributionsPaidAfterDueDate', label: 'Worksheet 1 line 4: contributions paid after the due date', kind: 'money' },
];

/** Schedule R facts for the return (WP-F8). Ages come from the dates of birth. */
export const SCHEDULE_R_FACT_FIELDS: DocListField[] = [
  { key: 'figureCredit', label: 'Figure Schedule R here (ages from the dates of birth on the return)', kind: 'check' },
  { key: 'taxpayerRetiredOnPermanentAndTotalDisability', label: 'You: under 65 and retired on permanent and total disability', kind: 'check' },
  { key: 'taxpayerReachedMandatoryRetirementAgeBeforeYear', label: 'You: reached your employer\'s mandatory retirement age before January 1', kind: 'check' },
  { key: 'taxpayerTaxableDisabilityIncome', label: 'Line 11: your taxable disability income on this return', kind: 'money' },
  { key: 'spouseRetiredOnPermanentAndTotalDisability', label: 'Spouse (joint return): under 65 and retired on permanent and total disability', kind: 'check' },
  { key: 'spouseReachedMandatoryRetirementAgeBeforeYear', label: 'Spouse: reached the employer\'s mandatory retirement age before January 1', kind: 'check' },
  { key: 'spouseTaxableDisabilityIncome', label: 'Line 11: your spouse\'s taxable disability income on this return', kind: 'money' },
  { key: 'workersCompensationTreatedAsSocialSecurity', label: 'Line 13a: workers\' compensation that reduced social security benefits', kind: 'money' },
  { key: 'otherNontaxableSocialSecurity', label: 'Line 13a: nontaxable social security or tier 1 railroad benefits not entered as SSA-1099 / RRB-1099', kind: 'money' },
  { key: 'nontaxableVeteransAndOtherPensions', label: 'Line 13b: nontaxable veterans\' pensions and other pensions or disability benefits excluded by other federal law', kind: 'money' },
];

/** Form 8814 rows: one child whose interest and dividends the parents report (WP-F8). */
export const FORM_8814_CHILD_FIELDS: DocListField[] = [
  { key: 'childName', label: 'Child\'s name', kind: 'text' },
  { key: 'dateOfBirth', label: 'Date of birth (under 19, or under 24 if a full-time student, at the end of the year)', kind: 'date' },
  { key: 'fullTimeStudent', label: 'Full-time student for part of 5 months', kind: 'check' },
  { key: 'hadOtherIncomeWithholdingOrEstimatedPayments', label: 'The child had other income, tax withheld or estimated payments (then no election)', kind: 'check' },
  { key: 'taxableInterest', label: 'Line 1a: taxable interest', kind: 'money' },
  { key: 'taxExemptInterest', label: 'Line 1b: tax-exempt interest', kind: 'money' },
  { key: 'ordinaryDividends', label: 'Line 2a: ordinary dividends (Alaska Permanent Fund dividends included)', kind: 'money' },
  { key: 'qualifiedDividends', label: 'Line 2b: qualified dividends', kind: 'money' },
  { key: 'capitalGainDistributions', label: 'Line 3: capital gain distributions', kind: 'money' },
  { key: 'capitalGainDistributionsUnrecaptured1250', label: 'Part of line 3 that is unrecaptured section 1250 gain (1099-DIV box 2b)', kind: 'money' },
  { key: 'capitalGainDistributionsCollectibles', label: 'Part of line 3 that is 28% rate gain (1099-DIV box 2d)', kind: 'money' },
  { key: 'alaskaPermanentFundDividend', label: 'Alaska Permanent Fund dividend included on line 2a', kind: 'money' },
];

/** Form 8615 facts: the parent's return and the other children's Forms 8615 (WP-F8). */
export const FORM_8615_FACT_FIELDS: DocListField[] = [
  { key: 'parentFilingStatus', label: 'Line C: parent\'s filing status', kind: 'select', options: [['', 'Married filing jointly'], ['single', 'Single'], ['married_separate', 'Married filing separately'], ['head_of_household', 'Head of household'], ['qualifying_surviving_spouse', 'Qualifying surviving spouse']] },
  { key: 'parentTaxableIncome', label: 'Line 6: parent\'s taxable income (parent\'s Form 1040 line 15; entering it figures Form 8615)', kind: 'money' },
  { key: 'parentTax', label: 'Line 10: parent\'s tax (Form 1040 line 16, without AMT or tax from Forms 4972 and 8814)', kind: 'money' },
  { key: 'parentQualifiedDividends', label: 'Parent\'s qualified dividends (Form 1040 line 3a)', kind: 'money' },
  { key: 'parentNetCapitalGain', label: 'Parent\'s net capital gain (smaller of Schedule D lines 15 and 16, or line 7a)', kind: 'money' },
  { key: 'parentRate28Gain', label: 'Parent\'s 28% rate gain (Schedule D line 18)', kind: 'money' },
  { key: 'parentUnrecaptured1250Gain', label: 'Parent\'s unrecaptured section 1250 gain (Schedule D line 19)', kind: 'money' },
  { key: 'parentScheduleJElectedFarmIncome', label: 'If the parent used Schedule J: its line 2a (elected farm income)', kind: 'money' },
  { key: 'parentScheduleJElectedNetCapitalGain', label: 'Parent\'s Schedule J line 2b', kind: 'money' },
  { key: 'parentScheduleJElectedUnrecaptured1250Gain', label: 'Parent\'s Schedule J line 2c', kind: 'money' },
  { key: 'parentScheduleJBaseYearTaxes', label: 'Parent\'s Schedule J: lines 8, 12 and 16 added together', kind: 'money' },
  { key: 'parentScheduleJLine22', label: 'Parent\'s Schedule J line 22', kind: 'money' },
  { key: 'otherChildrenNetUnearnedIncome', label: 'Line 7: total of line 5 of the parent\'s other children\'s Forms 8615', kind: 'money' },
  { key: 'otherChildrenQualifiedDividends', label: 'Qualified dividends included in those line 5 amounts', kind: 'money' },
  { key: 'otherChildrenNetCapitalGain', label: 'Net capital gain included in those line 5 amounts', kind: 'money' },
  { key: 'otherChildrenRate28Gain', label: '28% rate gain included in those amounts', kind: 'money' },
  { key: 'otherChildrenUnrecaptured1250Gain', label: 'Unrecaptured section 1250 gain included in those amounts', kind: 'money' },
  { key: 'directlyConnectedItemizedDeductions', label: 'Line 2 (when itemizing): itemized deductions directly connected with the unearned income', kind: 'money' },
  { key: 'itemizedDeductionsForDividendsAndGains', label: 'Line 5 Worksheet: itemized deductions directly connected with the qualified dividends and capital gain', kind: 'money' },
];

/** Schedule AI columns (a)-(c), each from January 1 to March 31, May 31 and August 31. */
export const ANNUALIZED_INCOME_PERIOD_FIELDS: DocListField[] = [
  { key: 'adjustedGrossIncome', label: 'Line 1: adjusted gross income for the period', kind: 'signed' },
  { key: 'itemizedDeductions', label: 'Line 4: itemized deductions for the period (when itemizing)', kind: 'money' },
  { key: 'qualifiedBusinessIncomeDeduction', label: 'Line 9: qualified business income deduction for the period', kind: 'money' },
  { key: 'qualifiedDividends', label: 'Qualified dividends for the period', kind: 'money' },
  { key: 'netCapitalGain', label: 'Net capital gain for the period', kind: 'money' },
  { key: 'selfEmploymentNetProfit', label: 'Line 28: net self-employment profit for the period (before 92.35%)', kind: 'money' },
  { key: 'socialSecurityWages', label: 'Line 30: wages subject to social security tax for the period', kind: 'money' },
  { key: 'otherTaxes', label: 'Line 16: other taxes for the period', kind: 'money' },
  { key: 'credits', label: 'Line 18: credits for the period', kind: 'money' },
];

export const FORM_8606_FACT_FIELDS: DocListField[] = [
  { key: 'owner', label: 'Whose Form 8606', kind: 'select', options: [['taxpayer', 'You'], ['spouse', 'Spouse (joint return)']] },
  { key: 'traditionalBasisBeforeThisYear', label: 'Line 2: total basis in traditional IRAs (line 14 of your last Form 8606)', kind: 'money' },
  { key: 'nondeductibleContributionsMadeNextYear', label: 'Line 4: part of this year\'s nondeductible contributions made from January 1 to April 15 of next year', kind: 'money' },
  { key: 'traditionalIraValueAtYearEnd', label: 'Line 6: value of all your traditional, SEP and SIMPLE IRAs on December 31, plus outstanding rollovers', kind: 'money' },
  { key: 'rothContributionBasisBeforeThisYear', label: 'Line 22: Roth IRA contributions of earlier years not yet withdrawn (this year\'s IRA rows are added)', kind: 'money' },
  { key: 'rothConversionBasisBeforeThisYear', label: 'Line 24: earlier conversions and plan rollovers to Roth IRAs not yet withdrawn (this year\'s line 16 is added)', kind: 'money' },
  { key: 'firstTimeHomebuyerExpenses', label: 'Line 20: qualified first-time homebuyer expenses paid from a Roth IRA funded at least 5 years before', kind: 'money' },
  { key: 'priorFirstTimeHomebuyerDistributions', label: 'Earlier first-time homebuyer distributions (they lower the $10,000 limit)', kind: 'money' },
];

export const HSA_DISTRIBUTION_FIELDS: DocListField[] = [
  { key: 'owner', label: 'Account beneficiary', kind: 'select', options: [['taxpayer', 'You'], ['spouse', 'Spouse (joint return)']] },
  { key: 'distributionCode', label: 'Box 3 distribution code', kind: 'select', options: [['1', '1 Normal'], ['2', '2 Excess contributions'], ['3', '3 Disability'], ['4', '4 Death'], ['5', '5 Prohibited transaction'], ['6', '6 Death, after the year of death, nonspouse beneficiary']] },
  { key: 'distributions', label: 'Line 14a: gross distribution (box 1; for a death distribution to someone other than the spouse, the value at death, box 4)', kind: 'money' },
  { key: 'rolledOverOrExcessWithdrawn', label: 'Line 14b: rolled over to another HSA, or excess contributions and earnings withdrawn by the due date', kind: 'money' },
  { key: 'qualifiedMedicalExpenses', label: 'Line 15: used for qualified medical expenses (not also deducted on Schedule A)', kind: 'money' },
  { key: 'amountMeetingException', label: 'Taxable part paid after the account beneficiary turned 65 or became disabled (when box 3 does not show it)', kind: 'money' },
];

/** Kinds of self-employed retirement plans, as saved and as shown. */
export const SE_PLAN_TYPE_NAMES: [string, string][] = [['sep', 'SEP-IRA'], ['solo_401k', '401(k) (solo or with employees)'], ['profit_sharing', 'Profit-sharing or money purchase'], ['simple_ira', 'SIMPLE IRA'], ['sarsep', 'SARSEP (a SEP from before 1997 with salary reduction)'], ['defined_benefit', 'Defined benefit']];

/** Self-employed retirement plans (Schedule 1 line 16), one row per plan. */
export const SE_PLAN_FIELDS: DocListField[] = [
  { key: 'owner', label: 'Whose self-employment', kind: 'select', options: [['taxpayer', 'Taxpayer'], ['spouse', 'Spouse (joint return)']] },
  { key: 'planType', label: 'Plan', kind: 'select', options: SE_PLAN_TYPE_NAMES },
  { key: 'contributionRatePercent', label: 'Plan contribution rate for employer contributions, % (SEP, 401(k), profit-sharing)', kind: 'number', title: 'The rate in the plan, before the self-employed reduction (25% gives 20%).' },
  { key: 'employerContribution', label: 'Employer contributions made for yourself', kind: 'money', title: 'Add contributions carried over from earlier years because they were over the limit then.' },
  { key: 'electiveDeferrals', label: 'Elective deferrals / SIMPLE salary reduction (not catch-up)', kind: 'money' },
  { key: 'catchUpContributions', label: 'Catch-up contributions (age 50+)', kind: 'money' },
  { key: 'rothContributions', label: 'Designated Roth part of the deferrals and catch-up', kind: 'money' },
  { key: 'simpleEmployerKind', label: 'SIMPLE employer contribution', kind: 'select', options: [['match', 'Match up to 3%'], ['nonelective', '2% nonelective']] },
  { key: 'simpleHigherLimit', label: 'SIMPLE plan uses the higher SECURE 2.0 limits', kind: 'check' },
  { key: 'simpleHigherEmployerContributions', label: 'SIMPLE employer (more than 25 employees) that chose the higher limits: 4% match or 3% nonelective', kind: 'check' },
  { key: 'simpleAdditionalNonelectiveContribution', label: 'SIMPLE: additional nonelective contributions for yourself', kind: 'money' },
  { key: 'definedBenefitDeduction', label: 'Defined benefit: deduction figured by the actuary', kind: 'money' },
];

/**
 * Schedule 1-A inputs under a W-2 (WP-F5): the occupation code(s) of the tips and the amounts the worksheets need. An
 * empty amount field means "not entered" (the W-2 boxes are then used).
 */
export function renderW2ScheduleOneA(w2: W2Data, year: number): string {
  const v = (n: unknown) => (n === undefined || n === null || String(n) === '' ? '' : esc(n));
  const a = (field: string) => `data-w2s1a="${w2.id}" data-w2s1a-field="${field}"`;
  const tipsSource = year >= 2026 ? 'box 12 code TP' : 'box 14 qualified tips, or box 7';
  return `
    <div class="w2-extra-section" id="w2-${w2.id}-s1a">
      <div class="w2-extra-title">Schedule 1-A: tips and overtime</div>
      <div class="w2-extra-row">
        <label class="panel-input-label" title="Box 14b from 2026. For 2025 enter the code of the job the tips were for (IRS.gov/TippedOccupations). Use 000 if some tips were in a job not on the list.">Tipped occupation code(s)
          <input type="text" class="w2-input" style="padding-left:0.5rem;max-width:120px" value="${v(w2.tippedOccupationCodes)}" ${a('tippedOccupationCodes')} placeholder="e.g. 102"></label>
        <label class="panel-input-label" title="Leave empty to use ${tipsSource}.">Qualified tips, if not ${tipsSource}
          <input type="number" step="any" min="0" class="w2-input" style="padding-left:0.5rem;max-width:140px" value="${v(w2.qualifiedTips)}" ${a('qualifiedTips')}></label>
        <label class="panel-input-label" title="Form 4137 line 1 column (c) for this employer.">Form 4137 tips for this employer
          <input type="number" step="any" min="0" class="w2-input" style="padding-left:0.5rem;max-width:140px" value="${v(w2.form4137Tips)}" ${a('form4137Tips')}></label>
      </div>
      ${year >= 2026 ? '<div class="w2-extra-hint">Qualified overtime: box 12 code TT.</div>' : `<div class="w2-extra-row">
        <label class="panel-input-label" title="From a pay statement or payroll records. Leave empty to use box 14 qualified overtime.">Overtime amount
          <input type="number" step="any" min="0" class="w2-input" style="padding-left:0.5rem;max-width:140px" value="${v(w2.overtimeAmount)}" ${a('overtimeAmount')}></label>
        <label class="panel-input-label">The amount is
          <select class="w2-input" style="max-width:260px" ${a('overtimeBasis')}>
            ${([['flsa_premium', 'the FLSA premium (the half of time-and-a-half)'], ['total_overtime_pay', 'all pay for the overtime hours'], ['premium_portion', 'the pay above the regular rate']] as [string, string][]).map(([k, l]) => `<option value="${k}" ${(w2.overtimeBasis || 'flsa_premium') === k ? 'selected' : ''}>${l}</option>`).join('')}
          </select></label>
        <label class="panel-input-label" title="1.5 for time-and-a-half, 2 for double time.">Overtime rate x regular
          <input type="number" step="any" min="1" class="w2-input" style="padding-left:0.5rem;max-width:90px" value="${v(w2.overtimeMultiplier)}" ${a('overtimeMultiplier')} placeholder="1.5"></label>
      </div>`}
    </div>`;
}

export function bindW2ScheduleOneA(w2: W2Data, onChange: () => void): void {
  document.querySelectorAll<HTMLInputElement | HTMLSelectElement>(`[data-w2s1a="${w2.id}"]`).forEach(el => {
    const field = el.dataset.w2s1aField || '';
    el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', () => {
      const rec = w2 as unknown as Record<string, unknown>;
      if (field === 'tippedOccupationCodes') rec[field] = el.value.trim() || undefined;
      else if (field === 'overtimeBasis') rec[field] = el.value;
      else rec[field] = el.value === '' ? undefined : Number(el.value) || 0;
      onChange();
    });
  });
}

/** Schedule 1-A Part IV, one row per vehicle loan. */
export const VEHICLE_LOAN_FIELDS: DocListField[] = [
  { key: 'vin', label: 'Vehicle identification number (VIN)', kind: 'text' },
  { key: 'interestPaid', label: 'Interest paid this year (2026: Form 1098-VLI box 1)', kind: 'money' },
  { key: 'deductedElsewhere', label: 'Part deducted on Schedule C, E or F', kind: 'money' },
  { key: 'loanAfter2024', label: 'I took out the loan after 2024 to buy this vehicle (not a lease)', kind: 'check' },
  { key: 'securedByFirstLien', label: 'The loan is secured by a first lien on the vehicle', kind: 'check' },
  { key: 'newVehicle', label: 'The original use of the vehicle started with me (not used)', kind: 'check' },
  { key: 'qualifyingVehicleType', label: 'Car, minivan, van, SUV, pickup or motorcycle under 14,000 lbs GVWR', kind: 'check' },
  { key: 'finalAssemblyInUS', label: 'Final assembly in the United States (vehicle label or VIN plant)', kind: 'check' },
  { key: 'personalUse', label: 'I expected personal use more than 50% of the time', kind: 'check' },
];

/** Form 2441 Part III facts beyond W-2 box 10 (one record; WP-F7). */
export const DEPENDENT_CARE_BENEFIT_FACT_FIELDS: DocListField[] = [
  { key: 'gracePeriodBenefitsUsed', label: 'Line 13: last year\'s benefits carried forward and used in this year\'s grace period', kind: 'money' },
  { key: 'forfeitedOrCarriedForward', label: 'Line 14: benefits in W-2 box 10 you forfeited or carried forward to next year', kind: 'money', title: 'Forfeited: not received because you did not have the expense. Do not include amounts you expect to receive later.' },
  { key: 'ownBusinessBenefits', label: 'Lines 12 and 22: benefits from your own sole proprietorship\'s or partnership\'s plan', kind: 'money', title: 'The deductible part (line 24) goes on Schedule C line 14, Schedule E or Schedule F with the business expenses.' },
  { key: 'planMaximumExclusion', label: 'Line 21: your plan\'s own maximum, if lower than $5,000 ($7,500 from 2026; half if married filing separately)', kind: 'money' },
];

/** Schedule 3 credits and payments taken from other forms (WP-F7). */
export const SCHEDULE_THREE_OTHER_CREDIT_FIELDS: DocListField[] = [
  { key: 'generalBusinessCreditForm3800', label: 'Line 6a: general business credit (Form 3800)', kind: 'money', title: 'The elective payment amount from Form 3800 Part III goes on line 13c, not here.' },
  { key: 'priorYearMinimumTaxCreditForm8801', label: 'Line 6b: credit for prior year minimum tax (Form 8801)', kind: 'money' },
  { key: 'mortgageInterestCreditForm8396', label: 'Line 6g: mortgage interest credit (Form 8396)', kind: 'money', title: 'Only with a mortgage credit certificate from a state or local government.' },
  { key: 'districtOfColumbiaHomebuyerCreditForm8859', label: 'Line 6h: District of Columbia first-time homebuyer credit carryforward (Form 8859)', kind: 'money' },
  { key: 'qualifiedElectricVehicleCreditForm8834', label: 'Line 6i: qualified electric vehicle passive credit carryforward (Form 8834)', kind: 'money' },
  { key: 'alternativeFuelRefuelingPropertyCreditForm8911', label: 'Line 6j: alternative fuel vehicle refueling property credit (Form 8911)', kind: 'money' },
  { key: 'taxCreditBondsCreditForm8912', label: 'Line 6k: credit to holders of tax credit bonds (Form 8912)', kind: 'money' },
  { key: 'otherNonrefundableCredits', label: '2024 only, line 6z: other nonrefundable credits', kind: 'money' },
  { key: 'extensionPayment', label: 'Line 10: amount paid with an extension request (Form 4868 or 2350), without any card fee', kind: 'money' },
  { key: 'fuelTaxCreditForm4136', label: 'Line 12: credit for federal tax on fuels (Form 4136)', kind: 'money' },
  { key: 'undistributedCapitalGainsTaxForm2439', label: 'Line 13a: tax paid on undistributed capital gains (Form 2439 box 2)', kind: 'money', title: 'Enter the box 1a gain as a long-term capital gain too.' },
  { key: 'claimOfRightCreditSection1341', label: 'Line 13b: section 1341 credit for income repaid this year (Pub. 525, over $3,000, when it gives less tax than the deduction)', kind: 'money', title: 'Social security or railroad benefits repaid are figured on the SSA-1099 panel instead.' },
  { key: 'netElectivePaymentForm3800', label: 'Line 13c: net elective payment election amount (Form 3800 Part III line 6 column (j))', kind: 'money' },
  { key: 'otherRefundableCredits', label: 'Line 13z: other refundable credits (960(c), Form 8689, 1062NL)', kind: 'money' },
  { key: 'otherRefundableCreditsDescription', label: 'Line 13z: type of credit', kind: 'text' },
];

/** Schedule 2 amounts taken from other forms or statements (WP-F7). Labels give the 2024/2025 line, 2026 in brackets. */
export const SCHEDULE_TWO_OTHER_TAX_FIELDS: DocListField[] = [
  { key: 'newCleanVehicleCreditRepayment', label: 'Line 1b: new clean vehicle credit repaid (Schedule A (Form 8936) Part I line 4a, Part II)', kind: 'money', title: 'Only when Part II line 8a or 8d and Part I line 4a are checked "Yes".' },
  { key: 'previouslyOwnedCleanVehicleCreditRepayment', label: 'Line 1c: previously owned clean vehicle credit repaid (Schedule A (Form 8936) Part I line 4a, Part IV)', kind: 'money' },
  { key: 'netElectivePaymentRecaptureForm4255', label: 'Line 1d: recapture of net elective payment (Form 4255 line 2a column (l))', kind: 'money' },
  { key: 'excessiveElectivePaymentsForm4255', label: 'Line 1e: excessive payments on gross elective payment (Form 4255 column (n)(1))', kind: 'money' },
  { key: 'twentyPercentExcessivePaymentForm4255', label: 'Line 1f: 20% excessive payment (Form 4255 column (n)(3))', kind: 'money' },
  { key: 'otherAdditionsToTax', label: 'Line 1y: other additions to tax (ARPCR, EPE8933, NEPE8933, EPGEPE, 6418(g)(2))', kind: 'money' },
  { key: 'firstTimeHomebuyerCreditRepayment', label: '2024 only, line 10: first-time homebuyer credit repayment (Form 5405)', kind: 'money' },
  { key: 'residentialLotTimeshareInstallmentInterest', label: 'Line 14 [2026: 7]: interest on tax on installment income from residential lots and timeshares (section 453(l)(3))', kind: 'money' },
  { key: 'largeInstallmentSaleDeferredTaxInterest', label: 'Line 15 [2026: 8]: interest on deferred tax, installment sales over $150,000 (section 453A(c))', kind: 'money' },
  { key: 'lowIncomeHousingCreditRecapture', label: 'Line 16 [2026: 9]: recapture of low-income housing credit (Form 8611)', kind: 'money' },
  { key: 'otherCreditsRecapture', label: 'Line 17a [13a]: recapture of other credits (3468, NEPE3468, NMCR, ECCFR, 6418(g)(3))', kind: 'money' },
  { key: 'federalMortgageSubsidyRecapture', label: 'Line 17b [13b]: recapture of federal mortgage subsidy (Form 8828)', kind: 'money' },
  { key: 'hsaDistributionAdditionalTax', label: 'Line 17c [13c]: additional tax on HSA distributions (Form 8889 line 17b)', kind: 'money' },
  { key: 'hsaTestingPeriodAdditionalTax', label: 'Line 17d [13d]: additional tax, HSA testing period not met (Form 8889 line 21)', kind: 'money' },
  { key: 'fractionalInterestContributionRecapture', label: 'Line 17g [13g]: recapture of a deduction for a fractional interest in tangible personal property', kind: 'money' },
  { key: 'section409AInterest', label: 'Line 17h [13h]: interest under section 409A(a)(1)(B)(ii) (the 20% is figured from W-2 code Z and 1099-MISC box 15)', kind: 'money' },
  { key: 'section457ADeferredCompensationTax', label: 'Line 17i [13i]: additional tax on section 457A deferred compensation (20% plus interest)', kind: 'money' },
  { key: 'excessBenefitsTaxSection72m5', label: 'Line 17j [13j]: section 72(m)(5) excess benefits tax', kind: 'money' },
  { key: 'trustAccumulationDistributionTax', label: 'Line 17l [13l]: tax on accumulation distribution of trusts (Form 4970)', kind: 'money' },
  { key: 'expatriatedCorporationInsiderStockTax', label: 'Line 17m [13m]: excise tax on insider stock compensation from an expatriated corporation', kind: 'money' },
  { key: 'lookBackInterest', label: 'Line 17n [13n]: look-back interest (Form 8697 or 8866)', kind: 'money', title: 'Enter interest you owe. Interest due to you is a credit on Schedule 3 line 13z (6m on the 2026 form), not here.' },
  { key: 'anyOtherTaxes', label: 'Line 17z [13z]: any other taxes (for example PWA7210, PWA8933, NPWA)', kind: 'money' },
  { key: 'anyOtherTaxesDescription', label: 'Line 17z: type of tax', kind: 'text' },
  { key: 'electivePaymentRecaptureForm4255Line1d', label: 'Line 19 [2026: 10]: recapture of net elective payment (Form 4255 line 1d column (l))', kind: 'money' },
];

/** One person's Schedule SE facts beyond the businesses and K-1s (WP-F7). */
export const SELF_EMPLOYMENT_TAX_FACT_FIELDS: DocListField[] = [
  { key: 'ministerialEarnings', label: 'Line 2: pay as a minister not on a Schedule C (W-2 pay, home or housing allowance, meals and lodging, less unreimbursed expenses)', kind: 'money', title: 'Members of religious orders without a vow of poverty and Christian Science practitioners too. Not retirement benefits or a housing allowance after retirement.' },
  { key: 'ministerialPayInWages', label: 'How much of that pay is also in W-2 box 1', kind: 'money', title: 'For the earned income credit: this pay is counted once, from Schedule SE. Left empty, all of your W-2 wages up to that pay are taken to be in it.' },
  { key: 'ministerialHousingAndMealsNotTaxed', label: 'How much of that pay is a nontaxable housing allowance, the rental value of a home, or meals and lodging', kind: 'money', title: 'It counts for the earned income credit, but not for the additional child tax credit.' },
  { key: 'form4361Approved', label: 'Form 4361 approved (ministerial earnings exempt)', kind: 'check' },
  { key: 'form4029Approved', label: 'Form 4029 approved (religious sect member: no self-employment tax)', kind: 'check' },
  { key: 'churchEmployeeIncome', label: 'Line 5a: church employee income from Form W-2 (the church elected out of social security and Medicare tax; not a minister\'s pay)', kind: 'money' },
  { key: 'conservationReservePaymentsWithSocialSecurity', label: 'Line 1b: Conservation Reserve Program payments in farm profit, received while getting social security retirement or disability benefits', kind: 'money' },
  { key: 'chapterElevenBankruptcyNetProfit', label: 'Line 3: net profit (or loss) from self-employment on the Form 1041 of your Chapter 11 bankruptcy estate', kind: 'signed', title: 'While you are a debtor in a Chapter 11 case, this profit is income of the bankruptcy estate, not of this return, but you owe the self-employment tax on it. Do not also enter the business here.' },
  { key: 'useFarmOptionalMethod', label: 'Use the farm optional method (Part II)', kind: 'check' },
  { key: 'grossFarmIncome', label: 'Gross farm income (Schedule F line 9), used until the farm is entered by line', kind: 'money' },
  { key: 'partnershipGrossFarmIncome', label: 'Gross farm partnership income (K-1 box 14 code B)', kind: 'money' },
  { key: 'useNonfarmOptionalMethod', label: 'Use the nonfarm optional method (Part II)', kind: 'check' },
  { key: 'regularlySelfEmployedInPriorYears', label: 'Net self-employment earnings were $400 or more in 2 of the 3 prior years', kind: 'check' },
  { key: 'nonfarmOptionalMethodYearsUsedBefore', label: 'Years the nonfarm optional method was used before', kind: 'number' },
  { key: 'partnershipGrossNonfarmIncome', label: 'Gross nonfarm partnership income (K-1 box 14 code C)', kind: 'money' },
];

/** Schedule 1 lines 8a-8z entered as amounts, one row per item (WP-F7). */
export const OTHER_INCOME_LINE_FIELDS: DocListField[] = [
  { key: 'line', label: 'Schedule 1 line', kind: 'select', options: [
    ['8a', '8a Net operating loss deduction from an earlier year (subtracted; use the Net Operating Losses panel to have it figured)'], ['8b', '8b Gambling winnings not on a Form W-2G entered here'], ['8c', '8c Cancellation of debt (taxable part; use the Canceled Debt panel to have it figured)'],
    ['8e', '8e Income from Form 8853 (lines 8, 12 and 26)'], ['8f', '8f Income from Form 8889 (lines 16 and 20)'],
    ['8g', '8g Alaska Permanent Fund dividends'], ['8h', '8h Jury duty pay'], ['8i', '8i Prizes and awards'],
    ['8j', '8j Activity not engaged in for profit (hobby) income'], ['8k', '8k Stock options not on line 1a or 1h'],
    ['8l', '8l Rental of personal property for profit, not a business'], ['8m', '8m Olympic and Paralympic medals and USOC prize money'],
    ['8n', '8n Section 951(a) inclusion (Forms 5471 Schedule I)'], ['8o', '8o Section 951A(a) inclusion (Forms 8992)'],
    ['8p', '8p Excess business loss adjustment (Form 461 line 16)'], ['8q', '8q Taxable ABLE account distributions'],
    ['8r', '8r Scholarship and fellowship grants not on a W-2'], ['8t', '8t Pension or annuity from a nonqualified deferred compensation or nongovernmental 457 plan'],
    ['8u', '8u Wages earned while incarcerated'], ['8v', '8v Digital assets received as ordinary income not reported elsewhere'],
    ['8z', '8z Other income (give the type)']] },
  { key: 'amount', label: 'Amount (enter a positive number)', kind: 'money', title: 'Line 8a is entered as a positive number and subtracted.' },
  { key: 'description', label: 'Type of income (line 8z) or note', kind: 'text' },
  { key: 'owner', label: 'Whose', kind: 'select', options: [['taxpayer', 'Taxpayer'], ['spouse', 'Spouse (joint return)']] },
  { key: 'reportedInW2Box1', label: 'Lines 8t, 8u: also in box 1 of a W-2 entered here (taken off line 1a)', kind: 'check' },
  { key: 'degreeCandidate', label: 'Line 8r: a degree candidate', kind: 'check' },
  { key: 'usedForTuitionAndCourseExpenses', label: 'Line 8r: part used for tuition and course-related expenses (degree candidate)', kind: 'money', title: 'Only amounts used for other expenses, such as room, board and travel, are taxable for a degree candidate.' },
];

/** Form 1040 lines 1b and 1h, one row per item (WP-F7). */
export const WAGE_LINE_FIELDS: DocListField[] = [
  { key: 'line', label: 'Form 1040 line', kind: 'select', options: [['1b', '1b Household employee wages not reported on a W-2'], ['1h', '1h Other earned income']] },
  { key: 'otherEarnedIncomeKind', label: 'Line 1h: kind', kind: 'select', options: [['strike_benefits', 'Strike or lockout benefits'], ['excess_elective_deferrals', 'Excess elective deferrals (over the yearly limit)'], ['disability_pension', 'Disability pension before minimum retirement age (Form 1099-R)'], ['corrective_distribution', 'Corrective distribution of excess deferrals or contributions (Form 1099-R, not an IRA)']] },
  { key: 'amount', label: 'Amount', kind: 'money' },
  { key: 'owner', label: 'Whose', kind: 'select', options: [['taxpayer', 'Taxpayer'], ['spouse', 'Spouse (joint return)']] },
  { key: 'description', label: 'Note', kind: 'text' },
];

/** One person's Medicaid waiver payments (Form 1040 line 1d, Schedule 1 line 8s) (WP-F7). */
export const MEDICAID_WAIVER_FIELDS: DocListField[] = [
  { key: 'nontaxableInW2Box1', label: 'Nontaxable payments included in W-2 box 1', kind: 'money', title: 'They stay on line 1a and are subtracted on Schedule 1 line 8s.' },
  { key: 'form1099Taxable', label: 'Taxable payments on Form 1099-MISC or 1099-NEC (no separate business)', kind: 'money', title: 'Do not also enter the form as a 1099 income source.' },
  { key: 'form1099Nontaxable', label: 'Nontaxable payments on Form 1099-MISC or 1099-NEC', kind: 'money' },
  { key: 'taxableNotReported', label: 'Taxable payments not reported on any form', kind: 'money' },
  { key: 'nontaxableNotInBox1', label: 'Nontaxable payments not in W-2 box 1 and not on a 1099 (for example W-2 box 12 code II)', kind: 'money' },
  { key: 'includeNontaxableInEarnedIncome', label: 'Include nontaxable payments in earned income (EIC, additional child tax credit)', kind: 'check', title: 'Including them may increase or decrease the credits; spouses can choose differently.' },
];

/** One person's facts for the excess elective deferral on Form 1040 line 1h beyond W-2 box 12 (WP-F7). */
export const ELECTIVE_DEFERRAL_FACT_FIELDS: DocListField[] = [
  { key: 'simpleHigherLimit', label: 'My SIMPLE plan allows the higher SIMPLE limit', kind: 'check', title: 'Ask the plan administrator. The higher limit is $17,600 for 2024 and 2025 and $18,100 for 2026.' },
  { key: 'section403bFifteenYearIncrease', label: '403(b) 15-year rule increase to the limit (at most $3,000)', kind: 'money', title: 'For at least 15 years of service with a public school system, hospital, home health or health and welfare service agency, or church (Pub. 571).' },
  { key: 'section457IncreasedPlanLimit', label: 'Higher limit my 457(b) plan allows this year, in the 3 years before its normal retirement age (blank: the usual limit)', kind: 'money', title: 'Ask the plan administrator. Enter the whole limit, not the increase. It is at most twice the usual limit, and you can\'t use it together with the catch-up contributions at 50 (Pub. 525).' },
  { key: 'rothExcessDistributed', label: 'Part of the excess I told the plan was Roth contributions and was paid back', kind: 'money', title: 'Leave blank unless you told the plan which contributions were the excess. Otherwise the excess counts as pre-tax deferrals first.' },
];

/** Schedule 1 lines 24b and 24d-24k, one row per item (WP-F7). */
export const OTHER_ADJUSTMENT_FIELDS: DocListField[] = [
  { key: 'line', label: 'Schedule 1 line', kind: 'select', options: [
    ['24b', '24b Expenses of the personal property rental on line 8l'], ['24d', '24d Reforestation amortization and expenses'],
    ['24e', '24e Repayment of Trade Act supplemental unemployment benefits'], ['24f', '24f Contributions to section 501(c)(18)(D) pension plans'],
    ['24g', '24g Chaplain contributions to section 403(b) plans'], ['24h', '24h Attorney fees and court costs, unlawful discrimination claims'],
    ['24i', '24i Attorney fees and court costs, IRS whistleblower award'], ['24j', '24j Housing deduction from Form 2555'],
    ['24k', '24k Excess deductions of section 67(e) expenses (Schedule K-1 (Form 1041) box 11 code A)']] },
  { key: 'amount', label: 'Amount', kind: 'money' },
  { key: 'relatedIncomeIncluded', label: 'Lines 24h, 24i: income from the action, or award, included in income this year (the limit)', kind: 'money' },
  { key: 'description', label: 'Note', kind: 'text' },
  WHOSE_TYPED_AMOUNT_FIELD,
];

/** Schedule 1 lines 2a-2b (received) or 19a-19c (paid), one row per divorce or separation agreement (WP-F7). */
/** Form 8853 Part I, one Archer MSA account holder (WP-F7). */
export const ARCHER_MSA_FIELDS: DocListField[] = [
  { key: 'owner', label: 'Account holder', kind: 'select', options: [['taxpayer', 'You'], ['spouse', 'Spouse']] },
  { key: 'contributions', label: 'Line 2: contributions you made for the year (not rollovers)', kind: 'money' },
  { key: 'coverage', label: 'High deductible health plan coverage', kind: 'select', options: [['self_only', 'Self-only'], ['family', 'Family']] },
  { key: 'annualDeductible', label: 'Plan\'s annual deductible', kind: 'money' },
  { key: 'eligibleMonths', label: 'Months covered on the first day and not enrolled in Medicare', kind: 'number' },
  { key: 'employerContributions', label: 'Line 1: employer contributions (blank: W-2 box 12 code R)', kind: 'money' },
  { key: 'compensation', label: 'Line 4: compensation from the employer with the plan, or earned income from your business (blank: all wages and self-employment earnings)', kind: 'money' },
];
/** Form 8853 Section C, Form 1099-LTC: one row for each insured person and long-term care period (WP-F8). */
export const LONG_TERM_CARE_PAYMENT_FIELDS: DocListField[] = [
  { key: 'insuredName', label: 'Line 14a: insured person', kind: 'text' },
  { key: 'youAreTheInsured', label: 'You (or your spouse on a joint return) are the insured', kind: 'check' },
  { key: 'onlyPaidBecauseTerminallyIll', label: 'Line 16: the only payments were accelerated death benefits because the insured was terminally ill (not taxed)', kind: 'check' },
  { key: 'perDiemPayments', label: 'Line 17: payments by the day or period (Form 1099-LTC box 1, "Per diem" checked in box 3)', kind: 'money', title: 'Leave out payments made on a reimbursement basis.' },
  { key: 'paymentsFromContractsNotQualified', label: 'Part of line 17 from contracts that are not qualified long-term care contracts', kind: 'money' },
  { key: 'acceleratedDeathBenefitsForChronicIllness', label: 'Line 19: accelerated death benefits paid by the day or period because of chronic illness', kind: 'money' },
  { key: 'daysInPeriod', label: 'Line 21: days in the long-term care period', kind: 'number', title: 'One row for each period with the same payment rate, or for each period of the contract.' },
  { key: 'costsOfCare', label: 'Line 22: cost of the insured\'s long-term care in the period', kind: 'money' },
  { key: 'reimbursements', label: 'Line 24: reimbursements for that care', kind: 'money', title: 'Generally leave out contracts issued before August 1, 1996.' },
  { key: 'paymentsToTheInsured', label: 'Line 15: paid by the day to the insured, when that is not you', kind: 'money' },
  { key: 'paymentsToOtherPeople', label: 'Line 15: paid by the day to other people for this insured', kind: 'money' },
];

/** Form 8853 Part II and Section B: one account holder's MSA distributions (WP-F7). */
export const MSA_DISTRIBUTION_FIELDS: DocListField[] = [
  { key: 'owner', label: 'Account holder', kind: 'select', options: [['taxpayer', 'You'], ['spouse', 'Spouse']] },
  { key: 'accountType', label: 'Account', kind: 'select', options: [['archer', 'Archer MSA (lines 6a-9b)'], ['medicare_advantage', 'Medicare Advantage MSA (lines 10-13b)']] },
  { key: 'distributions', label: 'Distributions (Form 1099-SA box 1)', kind: 'money' },
  { key: 'rolledOverOrExcessWithdrawn', label: 'Line 6b: rolled over to an Archer MSA or HSA, or excess contributions withdrawn by the due date', kind: 'money' },
  { key: 'qualifiedMedicalExpenses', label: 'Line 7 / 11: used for qualified medical expenses (not also deducted on Schedule A)', kind: 'money' },
  { key: 'amountMeetingException', label: 'Taxable part paid after the account holder died or became disabled (Archer MSA: or turned 65)', kind: 'money' },
  { key: 'hadAccountAtPriorYearEnd', label: 'Medicare Advantage MSA: had the account on December 31 of last year', kind: 'check' },
  { key: 'priorYearEndBalance', label: 'Medicare Advantage MSA: its value on December 31 of last year', kind: 'money' },
  { key: 'annualDeductible', label: 'Medicare Advantage MSA: the plan\'s annual deductible on January 1', kind: 'money' },
];
/** Form 1095-A, one statement (Form 8962, WP-F8): Part I lines 1-2, Part III columns A-C for each month, and Part IV. */
const MARKETPLACE_MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MARKETPLACE_STATEMENT_FIELDS: DocListField[] = [
  { key: 'policyNumber', label: 'Line 2: policy number', kind: 'text' },
  { key: 'policyState', label: 'Line 1: Marketplace state (two letters)', kind: 'text' },
  { key: 'enrolledBy', label: 'Enrolled by (for a marriage this year)', kind: 'select', options: [['taxpayer', 'You or your family'], ['spouse', 'Your spouse or their family']] },
  { key: 'isVoid', label: 'The "VOID" box is checked (this form is not used)', kind: 'check' },
  ...MARKETPLACE_MONTH_LABELS.flatMap((name, i): DocListField[] => [
    { key: `enrollmentPremiumMonth${i + 1}`, label: `${name}: A premium`, kind: 'money', title: `Line ${21 + i}, column A: monthly enrollment premiums (enter the premium even if column A shows 0 when you paid it by the return's due date)` },
    { key: `secondLowestCostSilverPlanPremiumMonth${i + 1}`, label: `${name}: B SLCSP premium`, kind: 'money', title: `Line ${21 + i}, column B: second lowest cost silver plan premium for your coverage family (enter the correct amount if the form's is missing or wrong)` },
    { key: `advancePremiumTaxCreditMonth${i + 1}`, label: `${name}: C advance payment`, kind: 'money', title: `Line ${21 + i}, column C: monthly advance payment of the premium tax credit` },
  ]),
  { key: 'allocationSituation', label: 'Form 8962 Part IV: policy shared with another tax family', kind: 'select', options: [['', 'Not shared'], ['divorced_or_separated', '1: divorced or legally separated this year'], ['married_filing_separately', '2: married, filing separate returns (50%)'], ['no_advance_payments', '3: no advance payments (premiums only)'], ['other_shared_policy', '4: other shared policy']] },
  { key: 'allocationShareOfPolicy', label: 'Part IV: your share as a decimal (0.80 for 80%)', kind: 'money' },
  { key: 'allocationStartMonth', label: 'Part IV: first month shared (1-12)', kind: 'number' },
  { key: 'allocationStopMonth', label: 'Part IV: last month shared (1-12)', kind: 'number' },
  { key: 'incomeBasedSpecialEnrollment', label: '2026: enrolled in an income-based special enrollment period, not tied to a qualifying life event', kind: 'check' },
];
/** Form 8962 facts not on Form 1095-A (WP-F8). */
export const PREMIUM_TAX_CREDIT_FACT_FIELDS: DocListField[] = [
  { key: 'dependentsModifiedAgi', label: 'Line 2b: modified AGI of your dependents who must file a return (Worksheet 1-2)', kind: 'signed' },
  { key: 'povertyLineTable', label: 'Line 4 poverty line table', kind: 'select', options: [['', 'From your state of residence'], ['contiguous', '48 states and DC'], ['alaska', 'Alaska (lived there part of the year, or your spouse did)'], ['hawaii', 'Hawaii (lived there part of the year, or your spouse did)']] },
  { key: 'domesticAbuseOrAbandonmentException', label: 'Item A: married filing separately as a victim of domestic abuse or spousal abandonment, living apart (not more than 3 years in a row)', kind: 'check' },
  { key: 'marketplaceEstimatedIncomeAtLeastPovertyLine', label: 'The Marketplace estimated at enrollment that your household income would be at least 100% of the poverty line', kind: 'check' },
  { key: 'lawfullyPresentAlienIneligibleForMedicaid', label: '2024-2025: an enrolled person is lawfully present but not eligible for Medicaid because of immigration status', kind: 'check' },
  { key: 'marriageDateThisYear', label: 'Date you married, if during this tax year', kind: 'date' },
];
/** Form 8919 lines 1-5, one firm (WP-F7). */
export const FORM_8919_FIRM_FIELDS: DocListField[] = [
  { key: 'owner', label: 'Whose wages', kind: 'select', options: [['taxpayer', 'You'], ['spouse', 'Spouse']] },
  { key: 'firmName', label: '(a) Name of firm', kind: 'text' },
  { key: 'firmIdentificationNumber', label: '(b) Firm\'s EIN or SSN ("unknown" if you can\'t get it)', kind: 'text' },
  { key: 'reasonCode', label: '(c) Reason code', kind: 'select', options: [['', 'Choose'], ['A', 'A: SS-8 determination letter says employee'], ['C', 'C: other IRS correspondence says employee'], ['G', 'G: SS-8 filed, no reply yet'], ['H', 'H: got a W-2 and a 1099 that should have been W-2 wages']] },
  { key: 'determinationDate', label: '(d) Date of the IRS determination or correspondence (codes A and C)', kind: 'date' },
  { key: 'received1099', label: '(e) A Form 1099-MISC or 1099-NEC was received', kind: 'check' },
  { key: 'wages', label: '(f) Wages with no social security or Medicare tax withheld and not on a W-2', kind: 'money' },
];
/** Form 4137 line 1, one row per employer, with the line 5 and line 10 amounts (WP-F7). */
export const TIP_EMPLOYER_FIELDS: DocListField[] = [
  { key: 'owner', label: 'Whose tips', kind: 'select', options: [['taxpayer', 'You'], ['spouse', 'Spouse']] },
  { key: 'employerName', label: '(a) Employer\'s name (as on the W-2)', kind: 'text' },
  { key: 'employerIdentificationNumber', label: '(b) Employer identification number', kind: 'text' },
  { key: 'tipsReceived', label: '(c) Total cash and charge tips you received', kind: 'money', title: 'Include tips reported late, tips not reported at all (and W-2 box 8 allocated tips unless your records show less), and tips under $20 in a month.' },
  { key: 'tipsReportedToEmployer', label: '(d) Tips you reported to the employer', kind: 'money', title: 'Tips reported on time are in W-2 box 1. December tips reported by the January 10 deadline belong to next year\'s form.' },
  { key: 'tipsUnderTwentyDollarsInMonth', label: 'Line 5: tips not reported because they were under $20 in a month', kind: 'money', title: 'Not subject to social security and Medicare tax. The $20 rule applies to each employer separately.' },
  { key: 'medicareOnlyGovernmentTips', label: 'Line 10: tips for government work paid subject only to the 1.45% Medicare tax', kind: 'money' },
];
/** Form 8839 Part I and the per-child lines of Parts II and III (WP-F7). */
export const ADOPTION_CARRYFORWARD_FIELDS: DocListField[] = [
  { key: 'yearCreditArose', label: 'Year of the credit', kind: 'number' },
  { key: 'creditAmountCarriedForward', label: 'Amount carried into this year (last year\'s carryforward worksheet, lines 12 to 20)', kind: 'money', title: 'If the IRS raised your 2025 refundable credit, figure the 2025 worksheet again with that increase added to line 8.' },
];
export const ADOPTION_CHILD_FIELDS: DocListField[] = [
  { key: 'name', label: 'Child\'s name', kind: 'text' },
  { key: 'birthYear', label: 'Year of birth', kind: 'number' },
  { key: 'specialNeeds', label: 'U.S. child with special needs (column d)', kind: 'check', title: 'A state determined the child can\'t or shouldn\'t be returned to the parents\' home and probably won\'t be adopted without assistance.' },
  { key: 'foreignChild', label: 'Foreign child (column e)', kind: 'check', title: 'Not a citizen or resident of the United States or its territories when the adoption effort began.' },
  { key: 'adoptionFinalYear', label: 'Year the adoption became final (blank if not final)', kind: 'number' },
  { key: 'expensesPaidThisYear', label: 'Adoption expenses you paid this year (fees, court and attorney costs, travel)', kind: 'money', title: 'Leave out what an employer or a government program paid back. The year each expense counts depends on when the adoption became final.' },
  { key: 'expensesPaidLastYear', label: 'Adoption expenses you paid last year', kind: 'money', title: 'Leave out what an employer or a government program paid back.' },
  { key: 'expensesPaidInEarlierYears', label: 'Adoption expenses you paid before last year (they count now only for a foreign child whose adoption became final this year)', kind: 'money' },
  { key: 'qualifiedExpenses', label: 'Line 5 as one amount, if you already figured which years count (blank: use the amounts above)', kind: 'money' },
  { key: 'priorYearCreditAmounts', label: 'Line 3: lines 3 and 6 of the last Form 8839 filed for this child', kind: 'money' },
  { key: 'employerBenefits', label: 'Line 22: employer adoption benefits this year (W-2 box 12 code T)', kind: 'money', title: 'With one child, leave blank to use the W-2 box 12 code T total.' },
  { key: 'employerBenefitsInEarlierYears', label: 'Foreign child, final this year: employer adoption benefits from earlier years (taxed then)', kind: 'money' },
  { key: 'livedInYourHomeOverHalfYear', label: 'Married filing separately: the child lived in your home more than half the year', kind: 'check' },
  { key: 'priorYearBenefits', label: 'Line 20: lines 20 and 24 of the last Form 8839 filed for this child', kind: 'money' },
  { key: 'employerHasQualifiedProgram', label: 'Employer has a written qualified adoption assistance program', kind: 'check' },
  { key: 'limitShare', label: 'Lines 2 and 19: your share of the maximum, if someone other than your spouse also adopted this child (blank: all)', kind: 'money' },
];
export const ALIMONY_FIELDS: DocListField[] = [
  { key: 'amount', label: 'Alimony for the year', kind: 'money' },
  { key: 'agreementDate', label: 'Date of the original divorce or separation agreement', kind: 'date', title: 'On the federal return, alimony counts only under an agreement entered into on or before December 31, 2018. Enter later agreements too: Arkansas, New Jersey and Pennsylvania count court-ordered alimony whatever the date.' },
  { key: 'modifiedToExcludeFromIncome', label: 'Changed after 2018 to say alimony is not income to the recipient', kind: 'check' },
  { ...WHOSE_TYPED_AMOUNT_FIELD, title: `${WHOSE_TYPED_AMOUNT_FIELD.title} Georgia counts alimony received in the retirement income exclusion of the person who receives it.` },
];
export const ALIMONY_PAID_FIELDS: DocListField[] = [
  ...ALIMONY_FIELDS,
  { key: 'recipientSsn', label: 'Line 19b: recipient\'s SSN', kind: 'text' },
];
