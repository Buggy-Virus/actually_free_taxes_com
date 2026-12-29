/**
 * UI for the "You, Your Spouse & Dependents" panel (WP-F1): filer birth dates and ID types, the household facts
 * for the filing-status tests, and the dependents list. The tests themselves are in household.ts.
 */
import { CreditDisallowanceStatus, DependentPerson, DependentRelationship, FilerInfo, IdType, TaxAppState, TaxCalculationSummary } from './types.js';

const RELATIONSHIPS: [DependentRelationship, string][] = [
  ['son_daughter', 'Son or daughter (incl. adopted)'],
  ['stepchild', 'Stepchild'],
  ['foster_child', 'Foster child'],
  ['sibling', 'Brother, sister, half-sibling'],
  ['step_sibling', 'Stepbrother or stepsister'],
  ['grandchild', 'Grandchild (or other descendant of a child)'],
  ['niece_nephew', 'Niece or nephew (child of a brother, sister or half-sibling)'],
  ['sibling_descendant_other', "Stepsibling's child, grandniece or other sibling descendant"],
  ['parent', 'Parent'],
  ['grandparent', 'Grandparent or other ancestor'],
  ['aunt_uncle', 'Aunt or uncle'],
  ['step_parent', 'Stepparent'],
  ['in_law', 'In-law'],
  ['other', 'Other (lived with you all year)'],
];
const ID_TYPES: [IdType, string][] = [
  ['ssn', 'SSN valid for employment'],
  ['ssn_not_valid_for_work', 'SSN "Not Valid for Employment"'],
  ['itin', 'ITIN'],
  ['atin', 'ATIN (adoption)'],
  ['none', 'None'],
];
const CHECKS: [keyof DependentPerson, string][] = [
  ['fullTimeStudent', 'Full-time student (5+ months)'],
  ['permanentlyDisabled', 'Permanently and totally disabled'],
  ['incapableOfSelfCare', "Can't care for themselves"],
  ['providedOverHalfOwnSupport', 'Provided over half of own support'],
  ['youProvidedOverHalfSupport', 'You provided over half of their support'],
  ['filesJointReturn', 'Files a joint return (not just for a refund)'],
  ['marriedAtYearEnd', 'Married at the end of the year'],
  ['qualifyingChildOfAnotherTaxpayer', 'Is the qualifying child of another taxpayer'],
  ['claimedByOtherUnderTieBreaker', 'I let another person who can also claim this child take the child'],
  ['otherPersonClaims', 'That other person also claims this child'],
  ['multipleSupportAgreement', 'Claiming under a multiple support agreement (Form 2120)'],
  ['presumedKidnappedChild', "Kidnapped: law enforcement presumes a non-family member took your child, who lived with you over half the year before (or, the year of return, after)"],
  ['kidnappedQualifyingRelative', "Kidnapped: law enforcement presumes a non-family member took this child, who was your qualifying relative for the part of the year before (or, the year of return, after)"],
];

const esc = (v: unknown): string => String(v ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const opts = <T extends string>(list: [T, string][], current: T | undefined) =>
  list.map(([v, label]) => `<option value="${v}" ${v === current ? 'selected' : ''}>${esc(label)}</option>`).join('');
const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T | null;

function rowHtml(p: DependentPerson): string {
  const checks = CHECKS.map(([k, label]) =>
    `<label class="household-check"><input type="checkbox" data-dep-field="${String(k)}" ${p[k] ? 'checked' : ''}> ${esc(label)}</label>`).join('');
  return `
    <div class="dependent-row" data-dep-id="${p.id}">
      <div class="dependent-row-head">
        <input type="text" class="w2-input" data-dep-field="name" value="${esc(p.name)}" placeholder="Name" aria-label="Name of this person" style="text-align: left; max-width: 240px;">
        <button type="button" class="btn btn-sm" data-dep-remove="${p.id}" title="Remove this person">✕</button>
      </div>
      <div class="dependent-row-fields">
        <label>Date of birth <input type="date" class="w2-input" data-dep-field="dateOfBirth" value="${esc(p.dateOfBirth)}"></label>
        <label>Relationship <select class="w2-input" data-dep-field="relationship">${opts(RELATIONSHIPS, p.relationship)}</select></label>
        <label title="Temporary absences (school, medical care, military) count as time at home. Born or died this year: 12 if your home was their home the whole time they were alive.">Months in your home <input type="number" min="0" max="12" class="w2-input" data-dep-field="monthsLivedWithYou" value="${Number(p.monthsLivedWithYou) || 0}"></label>
        <label>ID number <select class="w2-input" data-dep-field="idType">${opts(ID_TYPES, p.idType || 'ssn')}</select></label>
        <label>Citizenship <select class="w2-input" data-dep-field="citizenship">
          <option value="us" ${(p.citizenship || 'us') === 'us' ? 'selected' : ''}>U.S. citizen, national or resident alien</option>
          <option value="canada_mexico_resident" ${p.citizenship === 'canada_mexico_resident' ? 'selected' : ''}>Resident of Canada or Mexico</option>
          <option value="other" ${p.citizenship === 'other' ? 'selected' : ''}>Other</option>
        </select></label>
        <label>Gross income ($) <input type="number" min="0" step="any" class="w2-input" data-dep-field="grossIncome" value="${Number(p.grossIncome) || 0}"></label>
        <label title="Form 2441: care counts only until the 13th birthday, unless the child can't care for themselves. Enter the part of the total under Child &amp; Dependent Care that was for care from that day on; it is taken off.">Care paid from the 13th birthday on ($) <input type="number" min="0" step="any" class="w2-input" data-dep-field="careExpensesFromThirteenthBirthday" value="${Number(p.careExpensesFromThirteenthBirthday) || 0}"></label>
        <label>Divorced or separated parents <select class="w2-input" data-dep-field="form8332Release">
          <option value="none" ${(p.form8332Release || 'none') === 'none' ? 'selected' : ''}>Not applicable</option>
          <option value="received" ${p.form8332Release === 'received' ? 'selected' : ''}>I'm the noncustodial parent; release received (Form 8332)</option>
          <option value="given" ${p.form8332Release === 'given' ? 'selected' : ''}>I'm the custodial parent; I released the claim</option>
        </select></label>
        <label title="Tie-breaker rules: someone other than your spouse on a joint return for whom this child is also a qualifying child. A stepparent or foster parent who hasn't adopted the child is not a parent here.">Also the qualifying child of <select class="w2-input" data-dep-field="otherQualifyingPerson">
          <option value="none" ${(p.otherQualifyingPerson || 'none') === 'none' ? 'selected' : ''}>No one else</option>
          <option value="parent" ${p.otherQualifyingPerson === 'parent' ? 'selected' : ''}>The child's other parent (birth or adoptive)</option>
          <option value="other" ${p.otherQualifyingPerson === 'other' ? 'selected' : ''}>Someone else (grandparent, relative)</option>
        </select></label>
        <label>Their AGI ($) <input type="number" step="any" class="w2-input" data-dep-field="otherPersonAgi" value="${Number(p.otherPersonAgi) || 0}"></label>
        <label>Months child lived with them <input type="number" min="0" max="12" class="w2-input" data-dep-field="otherPersonMonthsWithChild" value="${Number(p.otherPersonMonthsWithChild) || 0}"></label>
        <label title="Form 2120: the share of this person's total support you provided (over 10% needed).">Your share of support (%) <input type="number" min="0" max="100" step="any" class="w2-input" data-dep-field="multipleSupportYourPercent" value="${Number(p.multipleSupportYourPercent) || 0}"></label>
        <label title="Form 2120: the share provided together by you and the others who could claim this person except for the support test (over 50% needed).">Share from you and the others who could claim (%) <input type="number" min="0" max="100" step="any" class="w2-input" data-dep-field="multipleSupportGroupPercent" value="${Number(p.multipleSupportGroupPercent) || 0}"></label>
        <label class="household-check"><input type="checkbox" data-dep-field="livedInUnitedStates" ${p.livedInUnitedStates !== false ? 'checked' : ''}> Our home was in the U.S.</label>
        ${checks}
      </div>
      <div class="dependent-badges" data-dep-badges="${p.id}"></div>
      <ul class="dependent-notes" data-dep-notes="${p.id}"></ul>
    </div>`;
}

/** Draw the dependents list from state (call after load, import, add or remove). */
export function renderDependentsList(state: TaxAppState): void {
  const box = byId<HTMLDivElement>('dependents-list');
  if (!box) return;
  const list = state.dependents.list;
  box.innerHTML = Array.isArray(list) ? list.map(rowHtml).join('') : '';
  const note = byId<HTMLDivElement>('dependents-mode-note');
  if (note) {
    const kids = Number(state.dependents.childrenCount) || 0;
    const others = Number(state.dependents.otherDependentsCount) || 0;
    note.innerHTML = Array.isArray(list)
      ? 'Each person is tested for the child tax credit, credit for other dependents, EIC and child care credit. The child and other-dependent counts under Credits are not used. <button type="button" class="inline-link-btn" id="btn-use-dependent-counts">Use counts instead</button>'
      : `Using the counts under Credits (${kids} qualifying children, ${others} other dependents) without the per-person tests. Add each dependent here to apply the IRS tests.`;
  }
}

/** Put the filer and household values from state into the panel inputs. */
export function syncHouseholdInputs(state: TaxAppState): void {
  const t = state.taxpayer || {};
  const sp = state.spouse || {};
  const h = state.household || {};
  const setv = (id: string, v: string) => { const el = byId<HTMLInputElement | HTMLSelectElement>(id); if (el) el.value = v; };
  const setc = (id: string, v: boolean | undefined) => { const el = byId<HTMLInputElement>(id); if (el) el.checked = !!v; };
  setv('input-taxpayer-dob', t.dateOfBirth || '');
  setv('input-taxpayer-dod', t.dateOfDeath || '');
  setc('check-taxpayer-dual-status', t.dualStatusAlien);
  setc('check-decline-eic', h.declineEarnedIncomeCredit);
  setv('select-digital-assets', h.digitalAssetsAnswer || '');
  setv('select-taxpayer-idtype', t.idType || 'ssn');
  setc('check-taxpayer-claimable', t.canBeClaimedAsDependent);
  setc('check-taxpayer-blind', t.blind);
  setc('check-spouse-claimable', sp.canBeClaimedAsDependent);
  setc('check-spouse-blind', sp.blind);
  setc('check-spouse-itemizes', h.spouseItemizes);
  setc('check-spouse-no-income', h.spouseNoIncomeNotFiling);
  setv('input-spouse-dob', sp.dateOfBirth || '');
  setv('input-spouse-dod', sp.dateOfDeath || '');
  setv('select-spouse-idtype', sp.idType || 'ssn');
  setc('check-spouse-selfcare', sp.incapableOfSelfCare);
  setv('input-taxpayer-student-months', t.monthsStudentOrDisabled ? String(t.monthsStudentOrDisabled) : '');
  setv('input-spouse-student-months', sp.monthsStudentOrDisabled ? String(sp.monthsStudentOrDisabled) : '');
  setv('input-taxpayer-student-calendar-months', t.studentOrDisabledCalendarMonths || '');
  setv('input-taxpayer-student-month-earnings', t.earningsInStudentOrDisabledMonths || '');
  setv('input-spouse-student-calendar-months', sp.studentOrDisabledCalendarMonths || '');
  setv('input-spouse-student-month-earnings', sp.earningsInStudentOrDisabledMonths || '');
  setv('input-spouse-earned-income', h.spouseEarnedIncome ? String(h.spouseEarnedIncome) : '');
  setv('select-married-year-end', h.marriedAtYearEnd === undefined ? '' : (h.marriedAtYearEnd ? 'yes' : 'no'));
  setc('check-paid-half-home', h.paidOverHalfHomeCost);
  setc('check-paid-half-parent-home', h.paidOverHalfParentHomeCost);
  setc('check-lived-apart', h.livedApartFromSpouseLast6Months);
  setc('check-lived-apart-all-year', h.livedApartFromSpouseAllYear);
  setv('input-spouse-death-year', h.spouseDeathYear ? String(h.spouseDeathYear) : '');
  setc('check-remarried', h.remarried);
  setv('select-joint-death-year', h.jointReturnEntitledInDeathYear === undefined ? '' : (h.jointReturnEntitledInDeathYear ? 'yes' : 'no'));
  setv('input-home-cost-total', h.homeCostTotal ? String(h.homeCostTotal) : '');
  setv('input-home-cost-paid', h.homeCostYouPaid !== undefined ? String(h.homeCostYouPaid) : '');
  setc('check-taxpayer-nonresident', t.nonresidentAlienPartOfYear);
  setc('check-spouse-nonresident', sp.nonresidentAlienPartOfYear);
  setc('check-taxpayer-covered-plan', t.coveredByRetirementPlan);
  setc('check-spouse-covered-plan', sp.coveredByRetirementPlan);
  setc('check-taxpayer-qc-of-another', t.qualifyingChildOfAnotherPerson);
  setc('check-main-home-us', h.mainHomeInUnitedStates !== false);
  setc('check-separation-agreement', h.separationAgreementApartAtYearEnd);
  setc('check-resident-election', h.residentElection);
  setv('select-eic-disallowance', h.eicDisallowance || 'none');
  setv('select-ctc-disallowance', h.ctcDisallowance || 'none');
  setv('select-aotc-disallowance', h.aotcDisallowance || 'none');
  setc('check-taxpayer-claimed', t.claimedAsDependent);
  setc('check-taxpayer-ft-student', t.fullTimeStudent);
  setc('check-taxpayer-half-support', t.earnedLessThanHalfSupport);
  setc('check-taxpayer-parent-alive', t.parentAliveAtYearEnd);
  setc('check-spouse-ft-student', sp.fullTimeStudent);
  setv('input-taxpayer-able', t.ableContributions ? String(t.ableContributions) : '');
  setv('input-taxpayer-savers-dist-joint', t.saversOtherYearDistributionsJoint ? String(t.saversOtherYearDistributionsJoint) : '');
  setv('input-taxpayer-savers-dist-sep', t.saversOtherYearDistributionsSeparate ? String(t.saversOtherYearDistributionsSeparate) : '');
  setv('input-spouse-able', sp.ableContributions ? String(sp.ableContributions) : '');
  setv('input-spouse-savers-dist-joint', sp.saversOtherYearDistributionsJoint ? String(sp.saversOtherYearDistributionsJoint) : '');
  setv('input-spouse-savers-dist-sep', sp.saversOtherYearDistributionsSeparate ? String(sp.saversOtherYearDistributionsSeparate) : '');
  renderDependentsList(state);
}

/** Wire the panel. getState returns the live state; onChange recalculates and saves. */
export function bindHouseholdPanel(getState: () => TaxAppState, onChange: () => void): void {
  const filer = (who: 'taxpayer' | 'spouse'): FilerInfo => {
    const s = getState();
    if (!s[who]) s[who] = {};
    return s[who] as FilerInfo;
  };
  const household = () => { const s = getState(); if (!s.household) s.household = {}; return s.household; };
  const on = (id: string, ev: string, fn: (el: HTMLInputElement) => void) => {
    const el = byId<HTMLInputElement>(id);
    if (el) el.addEventListener(ev, () => { fn(el); onChange(); });
  };
  on('input-taxpayer-dob', 'change', el => { filer('taxpayer').dateOfBirth = el.value || undefined; });
  on('input-taxpayer-dod', 'change', el => { filer('taxpayer').dateOfDeath = el.value || undefined; });
  on('check-taxpayer-dual-status', 'change', el => { filer('taxpayer').dualStatusAlien = el.checked; });
  on('check-decline-eic', 'change', el => { household().declineEarnedIncomeCredit = el.checked; });
  on('select-digital-assets', 'change', el => { household().digitalAssetsAnswer = el.value === 'yes' || el.value === 'no' ? el.value : undefined; });
  on('select-taxpayer-idtype', 'change', el => { filer('taxpayer').idType = el.value as IdType; });
  on('check-taxpayer-claimable', 'change', el => { filer('taxpayer').canBeClaimedAsDependent = el.checked; });
  on('check-taxpayer-blind', 'change', el => { filer('taxpayer').blind = el.checked; });
  on('check-spouse-claimable', 'change', el => { filer('spouse').canBeClaimedAsDependent = el.checked; });
  on('check-spouse-blind', 'change', el => { filer('spouse').blind = el.checked; });
  on('check-spouse-itemizes', 'change', el => { household().spouseItemizes = el.checked; });
  on('check-spouse-no-income', 'change', el => { household().spouseNoIncomeNotFiling = el.checked; });
  on('input-spouse-dob', 'change', el => { filer('spouse').dateOfBirth = el.value || undefined; });
  on('input-spouse-dod', 'change', el => { filer('spouse').dateOfDeath = el.value || undefined; });
  on('input-taxpayer-student-months', 'input', el => { const m = parseInt(el.value, 10); filer('taxpayer').monthsStudentOrDisabled = isNaN(m) ? undefined : Math.max(0, Math.min(12, m)); });
  on('input-spouse-earned-income', 'input', el => { const v = Number(el.value); household().spouseEarnedIncome = el.value === '' || isNaN(v) ? undefined : Math.max(0, v); });
  on('input-spouse-student-months', 'input', el => { const m = parseInt(el.value, 10); filer('spouse').monthsStudentOrDisabled = isNaN(m) ? undefined : Math.max(0, Math.min(12, m)); });
  on('input-taxpayer-student-calendar-months', 'input', el => { filer('taxpayer').studentOrDisabledCalendarMonths = el.value.trim() || undefined; });
  on('input-taxpayer-student-month-earnings', 'input', el => { filer('taxpayer').earningsInStudentOrDisabledMonths = el.value.trim() || undefined; });
  on('input-spouse-student-calendar-months', 'input', el => { filer('spouse').studentOrDisabledCalendarMonths = el.value.trim() || undefined; });
  on('input-spouse-student-month-earnings', 'input', el => { filer('spouse').earningsInStudentOrDisabledMonths = el.value.trim() || undefined; });
  on('select-spouse-idtype', 'change', el => { filer('spouse').idType = el.value as IdType; });
  on('check-spouse-selfcare', 'change', el => { filer('spouse').incapableOfSelfCare = el.checked; });
  on('select-married-year-end', 'change', el => { household().marriedAtYearEnd = el.value === '' ? undefined : el.value === 'yes'; });
  on('check-paid-half-home', 'change', el => { household().paidOverHalfHomeCost = el.checked; });
  on('check-paid-half-parent-home', 'change', el => { household().paidOverHalfParentHomeCost = el.checked; });
  on('check-lived-apart', 'change', el => { household().livedApartFromSpouseLast6Months = el.checked; });
  on('check-lived-apart-all-year', 'change', el => { household().livedApartFromSpouseAllYear = el.checked; });
  on('input-spouse-death-year', 'change', el => { const y = parseInt(el.value, 10); household().spouseDeathYear = isNaN(y) ? undefined : y; });
  on('check-remarried', 'change', el => { household().remarried = el.checked; });
  on('select-joint-death-year', 'change', el => { household().jointReturnEntitledInDeathYear = el.value === '' ? undefined : el.value === 'yes'; });
  on('input-home-cost-total', 'input', el => { const v = Number(el.value); household().homeCostTotal = el.value === '' || isNaN(v) ? undefined : Math.max(0, v); });
  on('input-home-cost-paid', 'input', el => { const v = Number(el.value); household().homeCostYouPaid = el.value === '' || isNaN(v) ? undefined : Math.max(0, v); });
  on('check-taxpayer-nonresident', 'change', el => { filer('taxpayer').nonresidentAlienPartOfYear = el.checked; });
  on('check-spouse-nonresident', 'change', el => { filer('spouse').nonresidentAlienPartOfYear = el.checked; });
  on('check-taxpayer-covered-plan', 'change', el => { filer('taxpayer').coveredByRetirementPlan = el.checked; });
  on('check-spouse-covered-plan', 'change', el => { filer('spouse').coveredByRetirementPlan = el.checked; });
  on('check-taxpayer-qc-of-another', 'change', el => { filer('taxpayer').qualifyingChildOfAnotherPerson = el.checked; });
  on('check-main-home-us', 'change', el => { household().mainHomeInUnitedStates = el.checked; });
  on('check-separation-agreement', 'change', el => { household().separationAgreementApartAtYearEnd = el.checked; });
  on('check-resident-election', 'change', el => { household().residentElection = el.checked; });
  on('select-eic-disallowance', 'change', el => { household().eicDisallowance = el.value as CreditDisallowanceStatus; });
  on('select-ctc-disallowance', 'change', el => { household().ctcDisallowance = el.value as CreditDisallowanceStatus; });
  on('select-aotc-disallowance', 'change', el => { household().aotcDisallowance = el.value as CreditDisallowanceStatus; });
  on('check-taxpayer-claimed', 'change', el => { filer('taxpayer').claimedAsDependent = el.checked; });
  on('check-taxpayer-ft-student', 'change', el => { filer('taxpayer').fullTimeStudent = el.checked; });
  on('check-taxpayer-half-support', 'change', el => { filer('taxpayer').earnedLessThanHalfSupport = el.checked; });
  on('check-taxpayer-parent-alive', 'change', el => { filer('taxpayer').parentAliveAtYearEnd = el.checked; });
  on('check-spouse-ft-student', 'change', el => { filer('spouse').fullTimeStudent = el.checked; });
  on('input-taxpayer-able', 'input', el => { const v = Number(el.value); filer('taxpayer').ableContributions = el.value === '' || isNaN(v) ? undefined : Math.max(0, v); });
  on('input-taxpayer-savers-dist-joint', 'input', el => { const v = Number(el.value); filer('taxpayer').saversOtherYearDistributionsJoint = el.value === '' || isNaN(v) ? undefined : Math.max(0, v); });
  on('input-taxpayer-savers-dist-sep', 'input', el => { const v = Number(el.value); filer('taxpayer').saversOtherYearDistributionsSeparate = el.value === '' || isNaN(v) ? undefined : Math.max(0, v); });
  on('input-spouse-able', 'input', el => { const v = Number(el.value); filer('spouse').ableContributions = el.value === '' || isNaN(v) ? undefined : Math.max(0, v); });
  on('input-spouse-savers-dist-joint', 'input', el => { const v = Number(el.value); filer('spouse').saversOtherYearDistributionsJoint = el.value === '' || isNaN(v) ? undefined : Math.max(0, v); });
  on('input-spouse-savers-dist-sep', 'input', el => { const v = Number(el.value); filer('spouse').saversOtherYearDistributionsSeparate = el.value === '' || isNaN(v) ? undefined : Math.max(0, v); });

  const addBtn = byId<HTMLButtonElement>('btn-add-dependent');
  if (addBtn) addBtn.addEventListener('click', () => {
    const s = getState();
    const list = Array.isArray(s.dependents.list) ? s.dependents.list : [];
    const id = list.reduce((m, p) => Math.max(m, Number(p.id) || 0), 0) + 1;
    list.push({ id, name: '', relationship: 'son_daughter', monthsLivedWithYou: 12, idType: 'ssn' });
    s.dependents.list = list;
    renderDependentsList(s);
    onChange();
  });

  const box = byId<HTMLDivElement>('dependents-list');
  const note = byId<HTMLDivElement>('dependents-mode-note');
  if (note) note.addEventListener('click', e => {
    if ((e.target as HTMLElement).id !== 'btn-use-dependent-counts') return;
    const s = getState();
    if (s.dependents.list && s.dependents.list.length && !window.confirm('Remove the dependents list and use the counts under Credits instead?')) return;
    delete s.dependents.list;
    renderDependentsList(s);
    onChange();
  });
  if (!box) return;
  box.addEventListener('click', e => {
    const btn = (e.target as HTMLElement).closest('[data-dep-remove]') as HTMLElement | null;
    if (!btn) return;
    const s = getState();
    s.dependents.list = (s.dependents.list || []).filter(p => String(p.id) !== btn.dataset.depRemove);
    renderDependentsList(s);
    onChange();
  });
  const update = (e: Event) => {
    const el = e.target as HTMLInputElement | HTMLSelectElement;
    const field = el.dataset ? el.dataset.depField : undefined;
    const row = el.closest('[data-dep-id]') as HTMLElement | null;
    if (!field || !row) return;
    const p = (getState().dependents.list || []).find(x => String(x.id) === row.dataset.depId);
    if (!p) return;
    const rec = p as unknown as Record<string, unknown>;
    if (el instanceof HTMLInputElement && el.type === 'checkbox') rec[field] = el.checked;
    else if (field === 'monthsLivedWithYou') rec[field] = Math.max(0, Math.min(12, parseInt(el.value, 10) || 0));
    else if (field === 'otherPersonMonthsWithChild') rec[field] = Math.max(0, Math.min(12, parseInt(el.value, 10) || 0));
    else if (field === 'grossIncome' || field === 'otherPersonAgi' || field === 'multipleSupportYourPercent' || field === 'multipleSupportGroupPercent' || field === 'careExpensesFromThirteenthBirthday') rec[field] = Number(el.value) || 0;
    else rec[field] = el.value || undefined;
    if (field === 'relationship' && !el.value) p.relationship = 'other';
    onChange();
  };
  box.addEventListener('change', update);
  box.addEventListener('input', e => { if ((e.target as HTMLInputElement).dataset?.depField === 'name') update(e); });
}

/** Show what the tests found: a badge per benefit for each dependent, and the filing-status check. */
export function renderHouseholdResults(state: TaxAppState, summary: TaxCalculationSummary): void {
  const spouseGroup = byId<HTMLElement>('household-spouse-group');
  if (spouseGroup) spouseGroup.style.opacity = (state.filingStatus === 'married_joint' || state.filingStatus === 'married_separate') ? '1' : '0.55';
  for (const p of summary.dependentsCalc.people) {
    const badges = document.querySelector<HTMLElement>(`[data-dep-badges="${p.id}"]`);
    if (badges) {
      const b = (on: boolean, label: string) => `<span class="dependent-badge ${on ? '' : 'is-off'}">${label}</span>`;
      badges.innerHTML = [
        p.age === null ? '' : `<span class="dependent-badge" style="background:#eff6ff;color:#1e40af;border-color:#bfdbfe;">Age ${p.age} at year end</span>`,
        b(p.dependent, 'Dependent'),
        b(p.childTaxCredit, 'Child tax credit'),
        b(p.otherDependentCredit, 'Other dependent credit'),
        b(p.eicQualifyingChild, 'EIC child'),
        b(p.careQualifyingPerson, 'Child care'),
        b(p.hohQualifyingPerson, 'HOH person'),
      ].join('');
    }
    const notes = document.querySelector<HTMLElement>(`[data-dep-notes="${p.id}"]`);
    if (notes) notes.innerHTML = p.notes.map(n => `<li>${esc(n)}</li>`).join('');
  }
  // Earned income credit and Schedule 8812: the step that stopped a credit, Form 8862, the combat pay election.
  const creditNotes = byId<HTMLDivElement>('family-credit-notes');
  if (creditNotes) {
    const list = [...(summary.creditsCalc.eic?.notes || []), ...(summary.creditsCalc.schedule8812?.notes || [])];
    creditNotes.style.display = list.length ? '' : 'none';
    creditNotes.innerHTML = list.length ? `<ul>${list.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '';
  }
  const out = byId<HTMLDivElement>('filing-status-check-result');
  if (out) {
    const c = summary.filingStatusCheck;
    out.className = 'household-status-check ' + (c.eligible === true ? 'is-ok' : c.eligible === false ? 'is-problem' : 'is-unknown');
    const items = c.problems.map(x => `<li>${esc(x)}</li>`).concat(c.missing.map(x => `<li>Not answered: ${esc(x)}</li>`));
    out.innerHTML = c.eligible === true
      ? '✓ You meet the tests for the filing status you chose.'
      : `${c.eligible === false ? '⚠ You may not qualify for the filing status you chose.' : 'Filing status not fully checked.'}<ul>${items.join('')}</ul>`;
  }
}
