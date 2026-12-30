/**
 * Actually Free Taxes - Main Application Controller (TypeScript)
 */
import { isCorrectiveDistribution } from './corrective-distributions.js';
import { calculateTaxes, buildCalculationBlocks, buildStateCalcBlocks, buildAutoPanels, formatCurrency, formatCurrencyExact, filingStatusLabel, SUPPORTED_TAX_YEARS } from './tax-engine.js';
import { localitiesOf, schoolDistrictsOf } from './local-rules/index.js';
import { codeOf, datalistId, displayOf, ensureDatalist, SELECT_LIMIT } from './locality-input.js';
import { buildLocalCalcBlocks } from './local-rules/engine.js';
import { ensureRateTables } from './rate-tables.js';
import { adoptionCarryforwardWorksheetLines, creditReductionWorksheetLines, GENERAL_RULE_LINES, LATE_CONTRIBUTION_WORKSHEET_LINES, lumpSumWorksheetLines, PRIOR_YEAR_BENEFITS_WORKSHEET_LINES, RECOVERY_WORKSHEET_LINES, renderFiguredWorksheet, RETIREMENT_PLAN_LINES, SCHEDULE_H_LINE_17_COLUMNS, SIMPLIFIED_METHOD_LINES } from './figured-worksheet-ui.js';
import { ArrowEngine } from './arrow-engine.js';
import { bindHouseholdPanel, renderHouseholdResults, syncHouseholdInputs } from './household-ui.js';
import { bindResidencyPanel, renderIncomeAssignments, renderResidencyPeriods } from './residency-ui.js';
import { hasForm4797Facts } from './form4797.js';
import { hasPaymentPlanFacts } from './form9465.js';
import { copyWithoutBankNumbers, hasBankNumbers, hasRefundDepositFacts } from './refund-deposit.js';
import { hasInjuredSpouseFacts } from './form8379.js';
import { hasAmendedReturnFacts, originalAmountsOfReturn } from './form1040x.js';
import { hasExtensionRequestFacts } from './form4868.js';
import { hasNextYearEstimatedTaxFacts } from './form1040es.js';
import { renderForm1040EsResult, renderForm1040XResult, renderForm4868Result, renderForm8379Result, renderRefundDepositResult, renderForm9465Result } from './filing-forms-ui.js';
import { hasForm461Facts } from './form461.js';
import { enteredNetOperatingLosses, hasForm172Facts } from './form172.js';
import { enteredCanceledDebts } from './form982.js';
import { enteredLumpSums } from './form4972.js';
import { enteredEmployeeBusinessExpenses } from './form2106.js';
import { hasScheduleJFacts, scheduleJBaseYearSources } from './schedule-j.js';
import { hasSavingsBondFacts } from './form8815.js';
import { SCHEDULE_H_AMOUNTS } from './schedule-h.js';
import { irsMailingAddressesFor } from './irs-mailing-addresses.js';
import { AMENDED_RETURN_FILING_NOTICE, form1040WorksheetPageHtml, form1040WorksheetRows, form1040WorksheetTableRowsHtml } from './form1040-worksheet.js';
import { AMORTIZED_COST_FIELDS, AMORTIZED_COST_LINES, amortizationTotalLines, DEPRECIABLE_ASSET_FIELDS, DEPRECIABLE_ASSET_LINES, FORM_4562_FACT_FIELDS, form4562WorksheetLines, titleOfAssetWorksheet } from './form-4562-ui.js';
import { homeUsedForBusinessFields, renderWorksheetsOfHomes, worksheetOfDividedInterestAndTaxes, worksheetsOfHome, worksheetsOfRental } from './home-expenses-ui.js';
import { keyOfHomeActivity, moveHomeFactsToHomeList, nameOfHome } from './homes-used-for-business.js';
import { keyOfRentalProperty } from './schedule-e-rental-properties.js';
import { PAYMENT_PLAN_FIELDS, REFUND_DEPOSIT_ACCOUNT_FIELDS, REFUND_PAPER_CHECK_FIELDS, INJURED_SPOUSE_ALLOCATION_FIELDS, INJURED_SPOUSE_FIELDS, AMENDED_RETURN_FACT_FIELDS, ORIGINAL_RETURN_FIELDS, EXTENSION_PAYMENT_FIELDS, EXTENSION_REQUEST_FIELDS, NEXT_YEAR_ESTIMATED_TAX_FIELDS, EARLY_WITHDRAWAL_PENALTY_PERSON_FIELDS, MOVING_EXPENSES_PERSON_FIELDS, STUDENT_LOAN_INTEREST_PERSON_FIELDS, escapeHtml, fillBoxesThatFollowBox1, saveAmount, box12CodeMeanings, renderW2Box14Items, bindW2Box14Items, renderW2ScheduleOneA, bindW2ScheduleOneA, renderSourceBoxFields, SOURCE_AMOUNT_LABEL, renderDocList, bindDocList, SCHEDULE_J_FACT_FIELDS, scheduleJBaseYearFields, SELF_EMPLOYED_HEALTH_PLAN_FIELDS, LONG_TERM_CARE_INSURED_FIELDS, NET_OPERATING_LOSS_FIELDS, LUMP_SUM_DISTRIBUTION_FIELDS, EMPLOYEE_BUSINESS_EXPENSE_FIELDS, employeeVehicleFields, CANCELED_DEBT_FIELDS, INSOLVENCY_WORKSHEET_FIELDS, FORM_982_FACT_FIELDS, FORM_982_PROPERTY_FIELDS, FORM_172_FACT_FIELDS, BUSINESS_PROPERTY_SALE_FIELDS, CASUALTY_PROPERTY_FIELDS, SAVINGS_BOND_FIELDS, FORM_461_FACT_FIELDS, FORM_4797_FACT_FIELDS, SALE_FIELDS, CAPITAL_GAIN_FROM_ANOTHER_FORM_FIELDS, LUMP_SUM_FIELDS, BUSINESS_FIELDS, BUSINESS_EXPENSE_FIELDS, EARLIER_YEAR_RECOVERY_FIELDS, LAST_YEAR_STATE_TAX_PAYMENT_FIELDS, PRIOR_YEAR_FIELDS, FORM_1098_FIELDS, SALT_DETAIL_FIELDS, CHARITY_FIELDS, EDUCATION_STUDENT_FIELDS, IRA_FIELDS, HSA_FIELDS, SE_PLAN_FIELDS, SE_PLAN_TYPE_NAMES, VEHICLE_LOAN_FIELDS, OTHER_INCOME_LINE_FIELDS, WAGE_LINE_FIELDS, ELECTIVE_DEFERRAL_FACT_FIELDS, MEDICAID_WAIVER_FIELDS, OTHER_ADJUSTMENT_FIELDS, ALIMONY_FIELDS, ALIMONY_PAID_FIELDS, ADOPTION_CARRYFORWARD_FIELDS, ADOPTION_CHILD_FIELDS, FORM_8919_FIRM_FIELDS, ARCHER_MSA_FIELDS, SELF_EMPLOYMENT_TAX_FACT_FIELDS, DEPENDENT_CARE_BENEFIT_FACT_FIELDS, SCHEDULE_TWO_OTHER_TAX_FIELDS, TIP_EMPLOYER_FIELDS, SCHEDULE_THREE_OTHER_CREDIT_FIELDS, MSA_DISTRIBUTION_FIELDS, LONG_TERM_CARE_PAYMENT_FIELDS, MARKETPLACE_STATEMENT_FIELDS, PREMIUM_TAX_CREDIT_FACT_FIELDS, HSA_DISTRIBUTION_FIELDS, FORM_8606_FACT_FIELDS, FORM_5329_FACT_FIELDS, RENTAL_PROPERTY_FIELDS, SCHEDULE_F_FARM_FIELDS, FORM_1116_INCOME_FIELDS, FOREIGN_TAX_CARRYOVER_FIELDS, FORM_1116_FACT_FIELDS, FORM_5695_FACT_FIELDS, CLEAN_VEHICLE_FIELDS, PRIOR_YEAR_RETURN_FIELDS, PRIOR_YEAR_TAX_FIELDS, ESTIMATED_TAX_PAYMENT_FIELDS, FORM_2210_FACT_FIELDS, ANNUALIZED_INCOME_PERIOD_FIELDS, FORM_8615_FACT_FIELDS, FORM_8814_CHILD_FIELDS, HOUSEHOLD_EMPLOYEE_FIELDS, HOUSEHOLD_UNEMPLOYMENT_CONTRIBUTION_FIELDS, SCHEDULE_H_FACT_FIELDS, SCHEDULE_R_FACT_FIELDS } from './income-docs-ui.js';
import { renderRatingPill, renderRatingCardHtml, renderRatingCircles, renderW2HeaderCircles, renderFieldExplanationDrawer, renderExplainToggleBtn } from './field-ratings.js';
import { PANEL_CATALOG, getPanelCatalogEntry } from './panel-catalog.js';
import { saveChoicesShownInStatePanels, getStateCatalogForSection, getStateCatalogEntry, savedPanelFallbackEntry } from './state-panel-catalog.js';
export const US_STATES = [
    { code: 'AL', name: 'Alabama', noIncomeTax: false },
    { code: 'AK', name: 'Alaska', noIncomeTax: true },
    { code: 'AZ', name: 'Arizona', noIncomeTax: false },
    { code: 'AR', name: 'Arkansas', noIncomeTax: false },
    { code: 'CA', name: 'California', noIncomeTax: false },
    { code: 'CO', name: 'Colorado', noIncomeTax: false },
    { code: 'CT', name: 'Connecticut', noIncomeTax: false },
    { code: 'DE', name: 'Delaware', noIncomeTax: false },
    { code: 'DC', name: 'District of Columbia', noIncomeTax: false },
    { code: 'FL', name: 'Florida', noIncomeTax: true },
    { code: 'GA', name: 'Georgia', noIncomeTax: false },
    { code: 'HI', name: 'Hawaii', noIncomeTax: false },
    { code: 'ID', name: 'Idaho', noIncomeTax: false },
    { code: 'IL', name: 'Illinois', noIncomeTax: false },
    { code: 'IN', name: 'Indiana', noIncomeTax: false },
    { code: 'IA', name: 'Iowa', noIncomeTax: false },
    { code: 'KS', name: 'Kansas', noIncomeTax: false },
    { code: 'KY', name: 'Kentucky', noIncomeTax: false },
    { code: 'LA', name: 'Louisiana', noIncomeTax: false },
    { code: 'ME', name: 'Maine', noIncomeTax: false },
    { code: 'MD', name: 'Maryland', noIncomeTax: false },
    { code: 'MA', name: 'Massachusetts', noIncomeTax: false },
    { code: 'MI', name: 'Michigan', noIncomeTax: false },
    { code: 'MN', name: 'Minnesota', noIncomeTax: false },
    { code: 'MS', name: 'Mississippi', noIncomeTax: false },
    { code: 'MO', name: 'Missouri', noIncomeTax: false },
    { code: 'MT', name: 'Montana', noIncomeTax: false },
    { code: 'NE', name: 'Nebraska', noIncomeTax: false },
    { code: 'NV', name: 'Nevada', noIncomeTax: true },
    { code: 'NH', name: 'New Hampshire', noIncomeTax: true },
    { code: 'NJ', name: 'New Jersey', noIncomeTax: false },
    { code: 'NM', name: 'New Mexico', noIncomeTax: false },
    { code: 'NY', name: 'New York', noIncomeTax: false },
    { code: 'NC', name: 'North Carolina', noIncomeTax: false },
    { code: 'ND', name: 'North Dakota', noIncomeTax: false },
    { code: 'OH', name: 'Ohio', noIncomeTax: false },
    { code: 'OK', name: 'Oklahoma', noIncomeTax: false },
    { code: 'OR', name: 'Oregon', noIncomeTax: false },
    { code: 'PA', name: 'Pennsylvania', noIncomeTax: false },
    { code: 'RI', name: 'Rhode Island', noIncomeTax: false },
    { code: 'SC', name: 'South Carolina', noIncomeTax: false },
    { code: 'SD', name: 'South Dakota', noIncomeTax: true },
    { code: 'TN', name: 'Tennessee', noIncomeTax: true },
    { code: 'TX', name: 'Texas', noIncomeTax: true },
    { code: 'UT', name: 'Utah', noIncomeTax: false },
    { code: 'VT', name: 'Vermont', noIncomeTax: false },
    { code: 'VA', name: 'Virginia', noIncomeTax: false },
    { code: 'WA', name: 'Washington', noIncomeTax: true },
    { code: 'WV', name: 'West Virginia', noIncomeTax: false },
    { code: 'WI', name: 'Wisconsin', noIncomeTax: false },
    { code: 'WY', name: 'Wyoming', noIncomeTax: true }
];
const STORAGE_KEY_DRAFT = 'aft_local_draft_v2';
const STORAGE_KEY_TOS = 'aft_tos_accepted_v1';
const STORAGE_KEY_COLLAPSE = 'aft_collapse_state_v1';
const STORAGE_KEY_DRAFTS = 'aft_saved_drafts_v1';
const STORAGE_KEY_UI_PREFS = 'aft_ui_prefs_v1';
/* Import helpers for the WP-F1 fields: keep only known values from an imported JSON file. */
const ID_TYPE_VALUES = ['ssn', 'ssn_not_valid_for_work', 'itin', 'atin', 'none'];
const RELATIONSHIP_VALUES = ['son_daughter', 'stepchild', 'foster_child', 'sibling', 'step_sibling', 'grandchild', 'niece_nephew', 'sibling_descendant_other', 'parent', 'grandparent', 'aunt_uncle', 'step_parent', 'in_law', 'other'];
const dateOrUndef = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
const boolOrUndef = (v) => (typeof v === 'boolean' ? v : undefined);
function normalizeFiler(raw) {
    if (!raw || typeof raw !== 'object')
        return undefined;
    return {
        // Filer facts added after WP-F1 (date of death, Medicaid waiver payments, ...) pass through as entered; the fields
        // below are checked.
        ...raw,
        dateOfBirth: dateOrUndef(raw.dateOfBirth),
        idType: ID_TYPE_VALUES.includes(raw.idType) ? raw.idType : undefined,
        canBeClaimedAsDependent: boolOrUndef(raw.canBeClaimedAsDependent),
        incapableOfSelfCare: boolOrUndef(raw.incapableOfSelfCare),
        blind: boolOrUndef(raw.blind),
        qualifyingChildOfAnotherPerson: boolOrUndef(raw.qualifyingChildOfAnotherPerson),
        nonresidentAlienPartOfYear: boolOrUndef(raw.nonresidentAlienPartOfYear)
    };
}
const DISALLOWANCE_VALUES = ['none', 'form8862', 'banned'];
function normalizeHousehold(raw) {
    if (!raw || typeof raw !== 'object')
        return undefined;
    const year = parseInt(raw.spouseDeathYear, 10);
    return {
        // Keep the fields not checked below (the line 27c box, the digital assets answer, the AOTC disallowance and the
        // other later additions); the checked ones override.
        ...raw,
        paidOverHalfHomeCost: boolOrUndef(raw.paidOverHalfHomeCost),
        paidOverHalfParentHomeCost: boolOrUndef(raw.paidOverHalfParentHomeCost),
        marriedAtYearEnd: boolOrUndef(raw.marriedAtYearEnd),
        livedApartFromSpouseLast6Months: boolOrUndef(raw.livedApartFromSpouseLast6Months),
        spouseDeathYear: isNaN(year) ? undefined : year,
        remarried: boolOrUndef(raw.remarried),
        jointReturnEntitledInDeathYear: boolOrUndef(raw.jointReturnEntitledInDeathYear),
        homeCostTotal: Number(raw.homeCostTotal) || undefined,
        homeCostYouPaid: raw.homeCostYouPaid === undefined || isNaN(Number(raw.homeCostYouPaid)) ? undefined : Math.max(0, Number(raw.homeCostYouPaid)),
        spouseItemizes: boolOrUndef(raw.spouseItemizes),
        spouseNoIncomeNotFiling: boolOrUndef(raw.spouseNoIncomeNotFiling),
        mainHomeInUnitedStates: boolOrUndef(raw.mainHomeInUnitedStates),
        separationAgreementApartAtYearEnd: boolOrUndef(raw.separationAgreementApartAtYearEnd),
        residentElection: boolOrUndef(raw.residentElection),
        eicDisallowance: DISALLOWANCE_VALUES.includes(raw.eicDisallowance) ? raw.eicDisallowance : undefined,
        ctcDisallowance: DISALLOWANCE_VALUES.includes(raw.ctcDisallowance) ? raw.ctcDisallowance : undefined
    };
}
function normalizeDependentList(raw) {
    return raw.filter(p => p && typeof p === 'object').map((p, i) => ({
        id: typeof p.id === 'number' ? p.id : i + 1,
        name: typeof p.name === 'string' ? p.name : undefined,
        dateOfBirth: dateOrUndef(p.dateOfBirth),
        relationship: RELATIONSHIP_VALUES.includes(p.relationship) ? p.relationship : 'other',
        monthsLivedWithYou: Math.max(0, Math.min(12, parseInt(p.monthsLivedWithYou, 10) || 0)),
        livedInUnitedStates: boolOrUndef(p.livedInUnitedStates),
        fullTimeStudent: boolOrUndef(p.fullTimeStudent),
        permanentlyDisabled: boolOrUndef(p.permanentlyDisabled),
        presumedKidnappedChild: boolOrUndef(p.presumedKidnappedChild),
        kidnappedQualifyingRelative: boolOrUndef(p.kidnappedQualifyingRelative),
        careExpensesFromThirteenthBirthday: Number(p.careExpensesFromThirteenthBirthday) || undefined,
        incapableOfSelfCare: boolOrUndef(p.incapableOfSelfCare),
        idType: ID_TYPE_VALUES.includes(p.idType) ? p.idType : undefined,
        citizenship: ['us', 'canada_mexico_resident', 'other'].includes(p.citizenship) ? p.citizenship : undefined,
        providedOverHalfOwnSupport: boolOrUndef(p.providedOverHalfOwnSupport),
        youProvidedOverHalfSupport: boolOrUndef(p.youProvidedOverHalfSupport),
        grossIncome: Number(p.grossIncome) || 0,
        filesJointReturn: boolOrUndef(p.filesJointReturn),
        marriedAtYearEnd: boolOrUndef(p.marriedAtYearEnd),
        qualifyingChildOfAnotherTaxpayer: boolOrUndef(p.qualifyingChildOfAnotherTaxpayer),
        claimedByOtherUnderTieBreaker: boolOrUndef(p.claimedByOtherUnderTieBreaker),
        otherQualifyingPerson: ['none', 'parent', 'other'].includes(p.otherQualifyingPerson) ? p.otherQualifyingPerson : undefined,
        otherPersonAgi: Number(p.otherPersonAgi) || undefined,
        otherPersonMonthsWithChild: p.otherPersonMonthsWithChild === undefined ? undefined : Math.max(0, Math.min(12, parseInt(p.otherPersonMonthsWithChild, 10) || 0)),
        otherPersonClaims: boolOrUndef(p.otherPersonClaims),
        multipleSupportAgreement: boolOrUndef(p.multipleSupportAgreement),
        multipleSupportYourPercent: Number(p.multipleSupportYourPercent) || undefined,
        multipleSupportGroupPercent: Number(p.multipleSupportGroupPercent) || undefined,
        form8332Release: ['none', 'received', 'given'].includes(p.form8332Release) ? p.form8332Release : undefined
    }));
}
function getDefaultTaxAppState() {
    return {
        year: 2025,
        filingStatus: 'single',
        residentState: 'CA',
        w2s: [
            {
                id: 0,
                employer: 'Acme Corp, Inc.',
                ein: '12-3456789',
                box1: 75000,
                box2: 8900,
                box3: 75000,
                box4: 4650,
                box5: 75000,
                box6: 1087.50,
                states: [
                    {
                        id: 0,
                        state: 'CA',
                        stateId: '987-6543-2',
                        stateWages: 75000,
                        stateTaxWithheld: 3450,
                        localWages: 0,
                        localTaxWithheld: 0,
                        localityName: ''
                    }
                ]
            }
        ],
        otherIncome: {
            interest: 0,
            sources: [],
            capitalGains: { shortTerm: 0, longTerm: 0 },
            scheduleCExpenses: 0
        },
        adjustments: {
            studentLoan: 0,
            ira: 0,
            hsa: 0
        },
        dependents: {
            childrenCount: 0
        },
        itemizedDeductions: {
            medicalExpenses: 0,
            realEstateTax: 0,
            mortgageInterest: 0,
            charity: 0
        },
        additionalDeductions: {
            qualifiedTips: 0,
            qualifiedOvertime: 0,
            carLoanInterest: 0,
            seniorCount: 0
        },
        deductionMethod: 'auto',
        showAllArrows: true
    };
}
/** The Schedule J row of one base year, added when it is not there yet. */
function scheduleJBaseYearRow(state, baseYear) {
    var _a, _b;
    const rows = ((_b = ((_a = state.otherIncome).scheduleJFacts ?? (_a.scheduleJFacts = {}))).baseYears ?? (_b.baseYears = []));
    let row = rows.find(r => Number(r.year) === baseYear);
    if (!row)
        rows.push(row = { year: baseYear });
    return row;
}
/** What each field drawn over the picture of a W-2 is. The words are in the picture, which a screen reader cannot read. */
const W2_FIELD_NAMES = {
    employeeSsn: 'Box a: employee\'s social security number', ein: 'Box b: employer identification number', employer: 'Box c: employer\'s name and address',
    controlNumber: 'Box d: control number', employeeName: 'Box e: employee\'s name', employeeAddress: 'Box f: employee\'s address',
    box1: 'Box 1: wages, tips, other compensation', box2: 'Box 2: federal income tax withheld', box3: 'Box 3: social security wages', box4: 'Box 4: social security tax withheld',
    box5: 'Box 5: Medicare wages and tips', box6: 'Box 6: Medicare tax withheld', box7: 'Box 7: social security tips', box8: 'Box 8: allocated tips',
    box10: 'Box 10: dependent care benefits', box11: 'Box 11: nonqualified plans',
    box12aCode: 'Box 12a: code', box12aAmount: 'Box 12a: amount', box12bCode: 'Box 12b: code', box12bAmount: 'Box 12b: amount',
    box12cCode: 'Box 12c: code', box12cAmount: 'Box 12c: amount', box12dCode: 'Box 12d: code', box12dAmount: 'Box 12d: amount',
    box13Statutory: 'Box 13: statutory employee', box13Retirement: 'Box 13: retirement plan', box13ThirdPartySick: 'Box 13: third-party sick pay',
    box14: 'Box 14: other', box14bLeft: 'Box 14b: left part', box14bRight: 'Box 14b: right part',
    state: 'Box 15: state', stateId: 'Box 15: employer\'s state ID number', stateWages: 'Box 16: state wages', stateTaxWithheld: 'Box 17: state income tax',
    localWages: 'Box 18: local wages', localTaxWithheld: 'Box 19: local income tax', localityName: 'Box 20: locality name',
};
/** The federal and the state copies of a W-2 show the same employer and employee: what is typed on one shows on the others. */
function showOnOtherCopies(card, typed) {
    const field = typed.dataset ? typed.dataset.w2Field : undefined;
    if (!field || typed.type === 'checkbox')
        return;
    card.querySelectorAll(`[data-w2-field="${field}"]`).forEach(el => { if (el !== typed)
        el.value = typed.value; });
}
function nameW2Fields(group) {
    group.querySelectorAll('.w2-literal-container input, .w2-literal-container select, .w2-literal-container textarea').forEach(el => {
        const name = W2_FIELD_NAMES[el.dataset.w2Field || el.dataset.stateField || (/-(box\d+)$/.exec(el.id) || [])[1] || ''];
        if (name)
            el.setAttribute('aria-label', name);
    });
    group.querySelectorAll('[data-w2-owner]').forEach(el => el.setAttribute('aria-label', 'Whose W-2'));
}
/** The fields of a panel in order, to tell whether a newly drawn panel offers the same fields. */
function fieldsOfPanel(panel) {
    return Array.from(panel.querySelectorAll('input, select, textarea'))
        .map(el => el.id || `${el.dataset.doclist}|${el.dataset.docIndex}|${el.dataset.docField}`).join(' ');
}
/**
 * Puts the children of `fresh` in place of the children of `live`, but leaves `kept`, whose newly drawn twin is
 * `freshTwin`, where it is. A field that is replaced while someone types in it loses its place: the browser puts the
 * cursor of a new number field at its start, so 1234 came out as 4321, and "12." lost its point.
 */
function replaceChildrenAround(live, kept, freshTwin) {
    // From the kept element up to `live`: replace what stands before and after, never an element that holds it.
    for (let at = kept, freshAt = freshTwin; at !== live; at = at.parentElement, freshAt = freshAt.parentElement) {
        Array.from(at.parentElement.childNodes).forEach(node => { if (node !== at)
            node.remove(); });
        const siblings = Array.from(freshAt.parentElement.childNodes);
        const place = siblings.indexOf(freshAt);
        at.before(...siblings.slice(0, place));
        at.after(...siblings.slice(place + 1));
    }
}
/** The state sections: keeps the panel with the focused field, unless it now has other fields. Returns true when kept. */
function replaceChildrenAroundTypedPanel(live, fresh) {
    const field = document.activeElement;
    const panel = field && live.contains(field) && field.matches('input, select, textarea') ? field.closest('.input-panel') : null;
    const freshPanel = panel && panel.id ? fresh.querySelector(`#${CSS.escape(panel.id)}`) : null;
    if (!panel || !freshPanel || fieldsOfPanel(panel) !== fieldsOfPanel(freshPanel)) {
        live.replaceChildren(...Array.from(fresh.childNodes));
        return false;
    }
    replaceChildrenAround(live, panel, freshPanel);
    return true;
}
/** The tags from an element up to the panel that holds it, to tell whether two drawings place it alike. */
function pathInPanel(el, panel) {
    const tags = [];
    for (let at = el; at && at !== panel; at = at.parentElement)
        tags.push(at.tagName);
    return tags.join('<');
}
/** The element of a newly drawn panel that does what `el` does in the panel on the page. */
function twinInFreshPanel(el, panel, fresh) {
    const names = ['id', 'data-doclist', 'data-doc-index', 'data-doc-field', 'data-doclist-add', 'data-doclist-remove', 'data-src-id', 'data-src-field', 'data-close-panel', 'data-rating-field'];
    const selector = names.filter(name => el.hasAttribute(name)).map(name => `[${name}="${CSS.escape(el.getAttribute(name))}"]`).join('');
    const twin = selector ? fresh.querySelector(el.tagName + selector) : null;
    return twin && pathInPanel(twin, fresh) === pathInPanel(el, panel) ? twin : null;
}
class TaxApp {
    loadUiPrefs() {
        if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
            return { arrowDisplayMode: 'always', showEmptyCalcBlocks: false, openPanels: { '1099-int': true } };
        }
        try {
            const raw = localStorage.getItem(STORAGE_KEY_UI_PREFS);
            if (!raw)
                return { arrowDisplayMode: 'always', showEmptyCalcBlocks: false, openPanels: { '1099-int': true } };
            const parsed = JSON.parse(raw);
            return {
                showAllArrows: typeof parsed.showAllArrows === 'boolean' ? parsed.showAllArrows : undefined,
                arrowDisplayMode: parsed.arrowDisplayMode === 'always' || parsed.arrowDisplayMode === 'selection' || parsed.arrowDisplayMode === 'off'
                    ? parsed.arrowDisplayMode
                    : (parsed.showAllArrows === false ? 'selection' : 'always'),
                showEmptyCalcBlocks: typeof parsed.showEmptyCalcBlocks === 'boolean' ? parsed.showEmptyCalcBlocks : false,
                openPanels: parsed.openPanels && typeof parsed.openPanels === 'object' ? parsed.openPanels : { '1099-int': true },
                ratingFilter: typeof parsed.ratingFilter === 'string' ? parsed.ratingFilter : undefined,
                expandAllExplanations: typeof parsed.expandAllExplanations === 'boolean' ? parsed.expandAllExplanations : undefined
            };
        }
        catch {
            return { arrowDisplayMode: 'always', showEmptyCalcBlocks: false, openPanels: { '1099-int': true } };
        }
    }
    saveUiPrefs() {
        if (typeof window === 'undefined' || typeof localStorage === 'undefined')
            return;
        try {
            localStorage.setItem(STORAGE_KEY_UI_PREFS, JSON.stringify(this.uiPrefs));
        }
        catch (e) {
            console.warn('Could not save UI preferences to localStorage:', e);
        }
    }
    loadDraftsStore() {
        const fallbackState = getDefaultTaxAppState();
        const fallback = {
            activeId: 'draft-1',
            drafts: [{ id: 'draft-1', name: 'Draft 1', updatedAt: Date.now(), state: fallbackState }]
        };
        if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
            return fallback;
        }
        try {
            const raw = localStorage.getItem(STORAGE_KEY_DRAFTS);
            if (raw) {
                const parsed = JSON.parse(raw);
                if (parsed && Array.isArray(parsed.drafts) && parsed.drafts.length > 0) {
                    const activeExists = parsed.drafts.some(d => d.id === parsed.activeId);
                    return {
                        activeId: activeExists && parsed.activeId ? parsed.activeId : parsed.drafts[0].id,
                        drafts: parsed.drafts
                    };
                }
            }
            // Migrate legacy single draft if present
            const legacy = localStorage.getItem(STORAGE_KEY_DRAFT);
            if (legacy) {
                const parsedLegacy = JSON.parse(legacy);
                if (parsedLegacy && Array.isArray(parsedLegacy.w2s)) {
                    return {
                        activeId: 'draft-1',
                        drafts: [{
                                id: 'draft-1',
                                name: 'Draft 1',
                                updatedAt: Date.now(),
                                state: parsedLegacy,
                                collapseState: this.collapseState
                            }]
                    };
                }
            }
        }
        catch (e) {
            console.warn('Could not load saved drafts store:', e);
        }
        return fallback;
    }
    saveDraftsStore() {
        if (typeof window === 'undefined' || typeof localStorage === 'undefined')
            return;
        try {
            localStorage.setItem(STORAGE_KEY_DRAFTS, JSON.stringify(this.draftsStore));
        }
        catch (e) {
            console.warn('Could not save drafts store to localStorage:', e);
        }
    }
    loadCollapseState() {
        if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
            return { cards: {}, sections: {} };
        }
        try {
            const raw = localStorage.getItem(STORAGE_KEY_COLLAPSE);
            if (!raw)
                return { cards: {}, sections: {} };
            const parsed = JSON.parse(raw);
            return {
                cards: parsed.cards && typeof parsed.cards === 'object' ? parsed.cards : {},
                sections: parsed.sections && typeof parsed.sections === 'object' ? parsed.sections : {},
                detailsCapGains: typeof parsed.detailsCapGains === 'boolean' ? parsed.detailsCapGains : undefined
            };
        }
        catch {
            return { cards: {}, sections: {} };
        }
    }
    saveCollapseState() {
        if (typeof window === 'undefined' || typeof localStorage === 'undefined')
            return;
        try {
            localStorage.setItem(STORAGE_KEY_COLLAPSE, JSON.stringify(this.collapseState));
        }
        catch (e) {
            console.warn('Could not save collapse state to localStorage:', e);
        }
    }
    constructor() {
        this.state = getDefaultTaxAppState();
        this.arrowEngine = null;
        this.w2Counter = 1;
        this.stateLineCounter = 1;
        this.incomeSourceCounter = 1;
        this.statesWithReturn = [];
        /** Draws each federal panel on the page again, by the panel's element id. */
        this.federalPanelDrawers = new Map();
        /** How each federal panel looked when it was drawn, to find the ones that would look different now. */
        this.federalPanelHtmlWhenDrawn = new WeakMap();
        this.federalPanelRefreshTimer = null;
        this.isPointerDown = false;
        this.elementsWithPanelListeners = new WeakSet();
        this.figuredReturn = null;
        this.scrollspyAttached = false;
        this.isTosAccepted = false;
        this.collapseState = this.loadCollapseState();
        this.uiPrefs = this.loadUiPrefs();
        this.draftsStore = this.loadDraftsStore();
        this.currentCalcBlocks = [];
        this.currentStateCalcBlocks = [];
        this.currentAutoPanels = { federal: [], byState: {} };
        this.welcomeTimerId = null;
        this.welcomeSecondsLeft = 5;
        this.init();
    }
    init() {
        const svgEl = document.getElementById('arrow-canvas');
        if (svgEl) {
            this.arrowEngine = new ArrowEngine(svgEl, {
                displayMode: this.uiPrefs.arrowDisplayMode || 'always'
            });
        }
        // Check TOS acceptance on first page open
        this.checkTosOnLoad();
        // Check if URL specifies a preset
        let loadedFromPreset = false;
        if (typeof window !== 'undefined' && window.location) {
            const urlParams = new URLSearchParams(window.location.search);
            const presetParam = urlParams.get('preset');
            if (presetParam) {
                this.loadPreset(presetParam);
                loadedFromPreset = true;
            }
        }
        // If no preset in URL, restore saved progress from localStorage if available
        if (!loadedFromPreset) {
            this.loadDraft();
        }
        const mode = this.uiPrefs.arrowDisplayMode || (this.state.showAllArrows ? 'always' : 'selection');
        this.arrowEngine?.setDisplayMode(mode);
        this.syncOpenPanelsWithState();
        this.renderDraftSelector();
        this.renderW2Forms();
        this.renderFederalPanelSections();
        this.renderStateSections();
        this.syncAllDomInputs();
        this.bindMenuBarEvents();
        this.bindGlobalEvents();
        this.recalculateAndRender();
        // Support URL parameters for automated testing & deep-linking
        if (typeof window !== 'undefined' && window.location) {
            const urlParams = new URLSearchParams(window.location.search);
            const modalParam = urlParams.get('modal');
            if (modalParam === 'about') {
                this.openAboutModal();
            }
            else if (modalParam === 'howto') {
                this.openHowToModal();
            }
            else if (modalParam) {
                this.openGuidanceModal(modalParam);
            }
            const expandParam = urlParams.get('expand');
            if (expandParam === 'all') {
                const globalToggle = document.getElementById('btn-toggle-all-explain');
                if (globalToggle)
                    globalToggle.click();
            }
            const scrollParam = urlParams.get('scroll');
            if (scrollParam) {
                const num = parseInt(scrollParam, 10);
                if (!isNaN(num)) {
                    window.scrollTo(0, num);
                }
                else {
                    const target = document.getElementById(scrollParam);
                    if (target) {
                        target.scrollIntoView({ behavior: 'auto', block: 'start' });
                        window.scrollBy(0, -70);
                    }
                }
            }
        }
    }
    /* --------------------------------------------------------------------------
       TOS & Legal Advisory Modal Methods
       -------------------------------------------------------------------------- */
    checkTosOnLoad() {
        if (typeof window === 'undefined' || typeof localStorage === 'undefined')
            return;
        try {
            if (window.location) {
                const urlParams = new URLSearchParams(window.location.search);
                if (urlParams.get('preset') || urlParams.get('notos') === '1') {
                    this.isTosAccepted = true;
                    return;
                }
            }
            const accepted = localStorage.getItem(STORAGE_KEY_TOS);
            if (accepted === 'true') {
                this.isTosAccepted = true;
            }
            else {
                this.isTosAccepted = false;
                this.openWelcomeModal();
            }
        }
        catch (e) {
            console.warn("Could not check TOS status in localStorage:", e);
        }
    }
    openWelcomeModal() {
        const overlay = document.getElementById('welcome-modal-overlay');
        const checkbox = document.getElementById('welcome-agree-checkbox');
        const closeBtn = document.getElementById('btn-close-welcome-modal');
        const gotItBtn = document.getElementById('btn-welcome-got-it');
        if (!overlay)
            return;
        this.welcomeSecondsLeft = 5;
        if (this.welcomeTimerId !== null) {
            window.clearInterval(this.welcomeTimerId);
            this.welcomeTimerId = null;
        }
        const syncButtons = () => {
            const agreed = Boolean(checkbox?.checked);
            if (closeBtn)
                closeBtn.disabled = !agreed;
            if (gotItBtn) {
                gotItBtn.disabled = !(agreed && this.welcomeSecondsLeft <= 0);
                gotItBtn.textContent = this.welcomeSecondsLeft > 0
                    ? `Got It (${this.welcomeSecondsLeft}s)`
                    : 'Got It';
            }
        };
        if (checkbox && !checkbox.dataset.bound) {
            checkbox.dataset.bound = 'true';
            checkbox.addEventListener('change', syncButtons);
        }
        syncButtons();
        this.welcomeTimerId = window.setInterval(() => {
            this.welcomeSecondsLeft = Math.max(0, this.welcomeSecondsLeft - 1);
            syncButtons();
            if (this.welcomeSecondsLeft <= 0 && this.welcomeTimerId !== null) {
                window.clearInterval(this.welcomeTimerId);
                this.welcomeTimerId = null;
            }
        }, 1000);
        overlay.classList.add('open');
    }
    closeWelcomeModal(recordAcceptance = true) {
        const checkbox = document.getElementById('welcome-agree-checkbox');
        if (recordAcceptance && checkbox && !checkbox.checked) {
            return;
        }
        if (this.welcomeTimerId !== null) {
            window.clearInterval(this.welcomeTimerId);
            this.welcomeTimerId = null;
        }
        if (recordAcceptance && typeof localStorage !== 'undefined') {
            try {
                localStorage.setItem(STORAGE_KEY_TOS, 'true');
            }
            catch (e) {
                console.warn("Could not record TOS acceptance:", e);
            }
            this.isTosAccepted = true;
        }
        const overlay = document.getElementById('welcome-modal-overlay');
        if (overlay)
            overlay.classList.remove('open');
    }
    openAboutModal(scrollToId) {
        const overlay = document.getElementById('about-modal-overlay');
        if (overlay) {
            overlay.classList.add('open');
            if (scrollToId) {
                window.setTimeout(() => {
                    const target = document.getElementById(scrollToId);
                    target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }, 50);
            }
        }
    }
    closeAboutModal() {
        const overlay = document.getElementById('about-modal-overlay');
        if (overlay)
            overlay.classList.remove('open');
    }
    openHowToModal() {
        const overlay = document.getElementById('howto-modal-overlay');
        if (overlay)
            overlay.classList.add('open');
    }
    closeHowToModal() {
        const overlay = document.getElementById('howto-modal-overlay');
        if (overlay)
            overlay.classList.remove('open');
    }
    copyPreText(preId, statusId) {
        const pre = document.getElementById(preId);
        const status = document.getElementById(statusId);
        if (!pre)
            return;
        navigator.clipboard?.writeText(pre.textContent || '').then(() => {
            if (status) {
                status.textContent = 'Copied to clipboard!';
                window.setTimeout(() => { status.textContent = ''; }, 3000);
            }
        }).catch(() => {
            if (status)
                status.textContent = 'Select and copy the prompt manually.';
        });
    }
    openTosModal() {
        const overlay = document.getElementById('tos-modal-overlay');
        if (overlay) {
            overlay.classList.add('open');
        }
    }
    closeTosModal() {
        const overlay = document.getElementById('tos-modal-overlay');
        if (overlay) {
            overlay.classList.remove('open');
        }
    }
    acceptTos() {
        const checkbox = document.getElementById('tos-confirm-checkbox');
        if (checkbox && !checkbox.checked) {
            alert("Please confirm you have read and agree to the Terms of Service.");
            return;
        }
        if (typeof localStorage !== 'undefined') {
            try {
                localStorage.setItem(STORAGE_KEY_TOS, 'true');
            }
            catch (e) {
                console.warn("Could not record TOS acceptance:", e);
            }
        }
        this.isTosAccepted = true;
        this.closeTosModal();
    }
    /* --------------------------------------------------------------------------
       Client-Side Local Storage & Auto-Save Methods
       -------------------------------------------------------------------------- */
    getActiveDraft() {
        return this.draftsStore.drafts.find(d => d.id === this.draftsStore.activeId) || this.draftsStore.drafts[0];
    }
    renderDraftSelector() {
        const active = this.getActiveDraft();
        const labelEl = document.getElementById('active-draft-label');
        if (labelEl) {
            labelEl.textContent = active ? active.name : 'Draft 1';
        }
        const listEl = document.getElementById('menu-drafts-list');
        if (listEl) {
            listEl.innerHTML = '';
            this.draftsStore.drafts.forEach(draft => {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = `menu-item ${draft.id === this.draftsStore.activeId ? 'active-draft-item' : ''}`;
                btn.setAttribute('role', 'menuitem');
                btn.innerHTML = `<span>${draft.name}</span>${draft.id === this.draftsStore.activeId ? '<span>✓</span>' : ''}`;
                btn.addEventListener('click', () => {
                    this.switchDraft(draft.id);
                    document.querySelectorAll('.menu-dropdown.open').forEach(el => el.classList.remove('open'));
                });
                listEl.appendChild(btn);
            });
        }
    }
    applyDraftEntry(draft) {
        this.state = JSON.parse(JSON.stringify(draft.state));
        if (typeof this.uiPrefs.showAllArrows === 'boolean') {
            this.state.showAllArrows = this.uiPrefs.showAllArrows;
        }
        this.collapseState = draft.collapseState
            ? JSON.parse(JSON.stringify(draft.collapseState))
            : { cards: {}, sections: {} };
        this.saveCollapseState();
        this.updateIdCounters();
        this.syncOpenPanelsWithState();
        this.renderDraftSelector();
        this.renderW2Forms();
        this.renderFederalPanelSections();
        this.renderStateSections();
        this.syncAllDomInputs();
        this.recalculateAndRender();
    }
    switchDraft(draftId) {
        const target = this.draftsStore.drafts.find(d => d.id === draftId);
        if (!target)
            return;
        this.draftsStore.activeId = target.id;
        this.saveDraftsStore();
        this.applyDraftEntry(target);
        const statusText = document.getElementById('storage-status-text');
        if (statusText)
            statusText.textContent = `Switched to "${target.name}"`;
    }
    createNewDraft() {
        const nextNum = this.draftsStore.drafts.length + 1;
        const inputName = typeof window !== 'undefined'
            ? window.prompt('Name for the new blank draft:', `Draft ${nextNum}`)
            : `Draft ${nextNum}`;
        if (inputName === null)
            return;
        const name = inputName.trim() || `Draft ${nextNum}`;
        const newDraft = {
            id: `draft-${Date.now()}`,
            name,
            updatedAt: Date.now(),
            state: getDefaultTaxAppState(),
            collapseState: { cards: {}, sections: {} }
        };
        this.draftsStore.drafts.push(newDraft);
        this.draftsStore.activeId = newDraft.id;
        this.saveDraftsStore();
        this.applyDraftEntry(newDraft);
        const statusText = document.getElementById('storage-status-text');
        if (statusText)
            statusText.textContent = `Created "${name}"`;
    }
    duplicateCurrentDraft() {
        const current = this.getActiveDraft();
        const baseName = current ? current.name : 'Draft';
        const defaultCopyName = `${baseName} (Copy)`;
        const inputName = typeof window !== 'undefined'
            ? window.prompt('Name for the copied draft:', defaultCopyName)
            : defaultCopyName;
        if (inputName === null)
            return;
        const name = inputName.trim() || defaultCopyName;
        const copyDraft = {
            id: `draft-${Date.now()}`,
            name,
            updatedAt: Date.now(),
            state: JSON.parse(JSON.stringify(this.state)),
            collapseState: JSON.parse(JSON.stringify(this.collapseState))
        };
        this.draftsStore.drafts.push(copyDraft);
        this.draftsStore.activeId = copyDraft.id;
        this.saveDraftsStore();
        this.renderDraftSelector();
        const statusText = document.getElementById('storage-status-text');
        if (statusText)
            statusText.textContent = `Copied to "${name}"`;
    }
    renameCurrentDraft() {
        const current = this.getActiveDraft();
        if (!current || typeof window === 'undefined')
            return;
        const inputName = window.prompt('Rename current draft:', current.name);
        if (inputName === null)
            return;
        const trimmed = inputName.trim();
        if (!trimmed)
            return;
        current.name = trimmed;
        current.updatedAt = Date.now();
        this.saveDraftsStore();
        this.renderDraftSelector();
        const statusText = document.getElementById('storage-status-text');
        if (statusText)
            statusText.textContent = `Renamed draft to "${trimmed}"`;
    }
    deleteCurrentDraft() {
        const current = this.getActiveDraft();
        if (!current || typeof window === 'undefined')
            return;
        if (!window.confirm(`Delete draft "${current.name}"?`))
            return;
        if (this.draftsStore.drafts.length <= 1) {
            current.name = 'Draft 1';
            current.state = getDefaultTaxAppState();
            current.collapseState = { cards: {}, sections: {} };
            current.updatedAt = Date.now();
            this.saveDraftsStore();
            this.applyDraftEntry(current);
            return;
        }
        this.draftsStore.drafts = this.draftsStore.drafts.filter(d => d.id !== current.id);
        this.draftsStore.activeId = this.draftsStore.drafts[0].id;
        this.saveDraftsStore();
        this.applyDraftEntry(this.draftsStore.drafts[0]);
    }
    saveDraft() {
        if (typeof window === 'undefined' || typeof localStorage === 'undefined')
            return;
        try {
            localStorage.setItem(STORAGE_KEY_DRAFT, JSON.stringify(this.state));
            const active = this.getActiveDraft();
            if (active) {
                active.state = JSON.parse(JSON.stringify(this.state));
                active.collapseState = JSON.parse(JSON.stringify(this.collapseState));
                active.updatedAt = Date.now();
            }
            this.saveDraftsStore();
            const statusText = document.getElementById('storage-status-text');
            const dot = document.getElementById('storage-dot');
            if (statusText) {
                const now = new Date();
                const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
                statusText.textContent = `Draft auto-saved locally (${timeStr})`;
            }
            if (dot) {
                dot.style.background = '#10b981';
            }
        }
        catch (e) {
            console.warn("Could not save tax draft to localStorage:", e);
        }
    }
    loadDraft() {
        if (typeof window === 'undefined' || typeof localStorage === 'undefined')
            return false;
        try {
            const active = this.getActiveDraft();
            if (active && active.state && Array.isArray(active.state.w2s)) {
                this.state = JSON.parse(JSON.stringify(active.state));
                if (active.collapseState) {
                    this.collapseState = JSON.parse(JSON.stringify(active.collapseState));
                    this.saveCollapseState();
                }
                this.updateIdCounters();
                const statusText = document.getElementById('storage-status-text');
                if (statusText) {
                    statusText.textContent = `Restored "${active.name}" from this device`;
                }
                return true;
            }
            const saved = localStorage.getItem(STORAGE_KEY_DRAFT);
            if (!saved)
                return false;
            const parsed = JSON.parse(saved);
            if (parsed && Array.isArray(parsed.w2s)) {
                this.state = parsed;
                this.updateIdCounters();
                const statusText = document.getElementById('storage-status-text');
                if (statusText) {
                    statusText.textContent = "Restored saved draft from this device";
                }
                return true;
            }
        }
        catch (e) {
            console.warn("Failed to load saved tax draft:", e);
        }
        return false;
    }
    clearDraft() {
        if (typeof window !== 'undefined') {
            const confirmed = window.confirm("Are you sure you want to clear all saved drafts and reset to blank/default?");
            if (!confirmed)
                return;
            if (typeof localStorage !== 'undefined') {
                try {
                    localStorage.removeItem(STORAGE_KEY_DRAFT);
                    localStorage.removeItem(STORAGE_KEY_DRAFTS);
                    localStorage.removeItem(STORAGE_KEY_COLLAPSE);
                }
                catch (e) {
                    console.warn("Failed to remove saved draft:", e);
                }
            }
            this.collapseState = { cards: {}, sections: {} };
            this.state = getDefaultTaxAppState();
            this.draftsStore = {
                activeId: 'draft-1',
                drafts: [{ id: 'draft-1', name: 'Draft 1', updatedAt: Date.now(), state: JSON.parse(JSON.stringify(this.state)) }]
            };
            this.uiPrefs.openPanels = { '1099-int': true };
            this.saveUiPrefs();
            this.syncOpenPanelsWithState();
            this.renderDraftSelector();
            this.updateIdCounters();
            this.renderW2Forms();
            this.renderFederalPanelSections();
            this.renderStateSections();
            this.syncAllDomInputs();
            this.recalculateAndRender();
            const statusText = document.getElementById('storage-status-text');
            if (statusText) {
                statusText.textContent = "Saved data cleared. Started fresh.";
            }
        }
    }
    deleteAllDataConfirmed() {
        if (typeof localStorage !== 'undefined') {
            try {
                localStorage.removeItem(STORAGE_KEY_DRAFT);
                localStorage.removeItem(STORAGE_KEY_DRAFTS);
                localStorage.removeItem(STORAGE_KEY_COLLAPSE);
            }
            catch (e) {
                console.warn("Could not clear localStorage:", e);
            }
        }
        this.collapseState = { cards: {}, sections: {} };
        this.state = getDefaultTaxAppState();
        this.state.w2s = [{
                id: 0,
                employer: '',
                ein: '',
                box1: 0,
                box2: 0,
                box3: 0,
                box4: 0,
                box5: 0,
                box6: 0,
                states: [{ id: 0, state: this.state.residentState || 'CA', stateId: '', stateWages: 0, stateTaxWithheld: 0, localWages: 0, localTaxWithheld: 0, localityName: '' }]
            }];
        this.draftsStore = {
            activeId: 'draft-1',
            drafts: [{ id: 'draft-1', name: 'Draft 1', updatedAt: Date.now(), state: JSON.parse(JSON.stringify(this.state)) }]
        };
        this.uiPrefs.openPanels = { '1099-int': true };
        this.saveUiPrefs();
        this.syncOpenPanelsWithState();
        this.renderDraftSelector();
        this.updateIdCounters();
        this.renderW2Forms();
        this.renderFederalPanelSections();
        this.renderStateSections();
        this.syncAllDomInputs();
        this.recalculateAndRender();
    }
    exportDraft() {
        if (typeof window === 'undefined')
            return;
        try {
            const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(copyWithoutBankNumbers(this.state), null, 2));
            const downloadAnchor = document.createElement('a');
            downloadAnchor.setAttribute("href", dataStr);
            downloadAnchor.setAttribute("download", `actually_free_taxes_${this.state.year}_draft.json`);
            document.body.appendChild(downloadAnchor);
            downloadAnchor.click();
            downloadAnchor.remove();
        }
        catch (e) {
            alert("Could not export backup: " + e.message);
        }
    }
    parseAndNormalizeTaxState(rawText) {
        const trimmed = rawText.trim();
        const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
        const jsonText = fenceMatch ? fenceMatch[1].trim() : trimmed;
        const parsed = JSON.parse(jsonText);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            throw new Error('Root JSON value must be an object.');
        }
        const base = getDefaultTaxAppState();
        const validYear = SUPPORTED_TAX_YEARS.includes(parsed.year) ? parsed.year : base.year;
        const validStatuses = ['single', 'married_joint', 'married_separate', 'head_of_household', 'qualifying_surviving_spouse'];
        const validStatus = validStatuses.includes(parsed.filingStatus) ? parsed.filingStatus : base.filingStatus;
        const rawW2s = Array.isArray(parsed.w2s) ? parsed.w2s : [];
        const normalizedW2s = rawW2s.map((w, wIdx) => {
            const statesRaw = Array.isArray(w?.states) ? w.states : [];
            return {
                // Keep every other box (7 to 14) as saved; the engine reads them (WP-F4).
                ...(w && typeof w === 'object' ? w : {}),
                id: typeof w?.id === 'number' ? w.id : wIdx,
                employer: String(w?.employer ?? `Employer ${wIdx + 1}`),
                ein: String(w?.ein ?? ''),
                box1: Number(w?.box1) || 0,
                box2: Number(w?.box2) || 0,
                box3: Number(w?.box3) || 0,
                box4: Number(w?.box4) || 0,
                box5: Number(w?.box5) || 0,
                box6: Number(w?.box6) || 0,
                owner: w?.owner === 'spouse' ? 'spouse' : undefined,
                states: statesRaw.map((s, sIdx) => ({
                    id: typeof s?.id === 'number' ? s.id : sIdx,
                    state: String(s?.state ?? parsed.residentState ?? base.residentState).toUpperCase().trim(),
                    stateId: String(s?.stateId ?? ''),
                    stateWages: Number(s?.stateWages) || 0,
                    stateTaxWithheld: Number(s?.stateTaxWithheld) || 0,
                    localWages: Number(s?.localWages) || 0,
                    localTaxWithheld: Number(s?.localTaxWithheld) || 0,
                    localityName: String(s?.localityName ?? '')
                }))
            };
        });
        const rawSources = Array.isArray(parsed.otherIncome?.sources) ? parsed.otherIncome.sources : [];
        const normalizedSources = rawSources.map((src, idx) => ({
            // Keep the box-level fields of each document as saved (WP-F4).
            ...(src && typeof src === 'object' ? src : {}),
            id: typeof src?.id === 'number' ? src.id : idx + 1,
            type: src?.type || '1099-NEC',
            payer: String(src?.payer ?? `Payer ${idx + 1}`),
            amount: Number(src?.amount) || 0,
            qualifiedDividends: Number(src?.qualifiedDividends) || 0,
            accruedInterestPaid: Number(src?.accruedInterestPaid) || 0,
            taxExemptInterest: Number(src?.taxExemptInterest) || 0,
            qbiEligible: Boolean(src?.qbiEligible),
            earlyDistributionPenalty: Boolean(src?.earlyDistributionPenalty),
            federalTaxWithheld: Number(src?.federalTaxWithheld) || 0,
            state: src?.state ? String(src.state).toUpperCase().trim() : '',
            owner: src?.owner === 'spouse' ? 'spouse' : undefined
        }));
        return {
            year: validYear,
            filingStatus: validStatus,
            residentState: String(parsed.residentState ?? base.residentState).toUpperCase().trim() || 'CA',
            // WP-L1: city or county of residence at the end of the year (missing: not answered).
            ...(parsed.residentLocality ? { residentLocality: String(parsed.residentLocality).toUpperCase().trim() } : {}),
            // WP-L2: school district of residence at the end of the year (Ohio), missing: not answered.
            ...(parsed.residentSchoolDistrict ? { residentSchoolDistrict: String(parsed.residentSchoolDistrict).toUpperCase().trim() } : {}),
            // WP-M1: residency periods and income assignments, kept as saved (a return saved before them has none, which is
            // a full-year resident return as before).
            ...(Array.isArray(parsed.residencyPeriods) && parsed.residencyPeriods.length ? {
                residencyPeriods: parsed.residencyPeriods.map((p, i) => ({
                    id: Number(p?.id) || i + 1, state: String(p?.state || '').toUpperCase().trim(), locality: p?.locality ? String(p.locality) : undefined,
                    schoolDistrict: p?.schoolDistrict ? String(p.schoolDistrict) : undefined,
                    from: String(p?.from || ''), to: String(p?.to || ''),
                })),
            } : {}),
            ...(Array.isArray(parsed.incomeAssignments) && parsed.incomeAssignments.length ? {
                incomeAssignments: parsed.incomeAssignments.map((a, i) => ({
                    id: Number(a?.id) || i + 1, item: String(a?.item || ''),
                    periodId: a?.periodId === undefined || a?.periodId === null || a?.periodId === '' ? undefined : Number(a.periodId),
                    state: a?.state ? String(a.state).toUpperCase().trim() : undefined,
                    amount: a?.amount === undefined || a?.amount === null || a?.amount === '' ? undefined : Number(a.amount) || 0,
                })),
            } : {}),
            w2s: normalizedW2s,
            otherIncome: {
                // Lists added by WP-F4 (Form 8949 sales, Schedule C businesses) and the other inputs are kept as saved.
                ...(parsed.otherIncome && typeof parsed.otherIncome === 'object' ? parsed.otherIncome : {}),
                interest: Number(parsed.otherIncome?.interest) || 0,
                sources: normalizedSources,
                capitalGains: {
                    shortTerm: Number(parsed.otherIncome?.capitalGains?.shortTerm) || 0,
                    longTerm: Number(parsed.otherIncome?.capitalGains?.longTerm) || 0,
                    ...(parsed.otherIncome?.capitalGains && typeof parsed.otherIncome.capitalGains === 'object' ? parsed.otherIncome.capitalGains : {}),
                    collectiblesGain: Number(parsed.otherIncome?.capitalGains?.collectiblesGain) || 0,
                    unrecaptured1250Gain: Number(parsed.otherIncome?.capitalGains?.unrecaptured1250Gain) || 0
                },
                scheduleCExpenses: Number(parsed.otherIncome?.scheduleCExpenses) || 0,
                scheduleERental: {
                    grossRents: Number(parsed.otherIncome?.scheduleERental?.grossRents) || 0,
                    expenses: Number(parsed.otherIncome?.scheduleERental?.expenses) || 0,
                    depreciation: Number(parsed.otherIncome?.scheduleERental?.depreciation) || 0,
                    propertyState: String(parsed.otherIncome?.scheduleERental?.propertyState ?? '').toUpperCase().trim()
                }
            },
            adjustments: {
                ...(parsed.adjustments && typeof parsed.adjustments === 'object' ? parsed.adjustments : {}),
                studentLoan: Number(parsed.adjustments?.studentLoan) || 0,
                ira: Number(parsed.adjustments?.ira) || 0,
                hsa: Number(parsed.adjustments?.hsa) || 0,
                educatorExpenses: Number(parsed.adjustments?.educatorExpenses) || 0,
                seRetirement: Number(parsed.adjustments?.seRetirement) || 0,
                seHealthInsurance: Number(parsed.adjustments?.seHealthInsurance) || 0,
                alimonyPaid: Number(parsed.adjustments?.alimonyPaid) || 0
            },
            taxpayer: normalizeFiler(parsed.taxpayer),
            spouse: normalizeFiler(parsed.spouse),
            household: normalizeHousehold(parsed.household),
            dependents: {
                ...(parsed.dependents && typeof parsed.dependents === 'object' ? parsed.dependents : {}),
                ...(Array.isArray(parsed.dependents?.list) ? { list: normalizeDependentList(parsed.dependents.list) } : {}),
                childrenCount: Number(parsed.dependents?.childrenCount) || 0,
                otherDependentsCount: Number(parsed.dependents?.otherDependentsCount) || 0,
                age65OrBlindCount: Number(parsed.dependents?.age65OrBlindCount) || 0,
                childCareExpenses: Number(parsed.dependents?.childCareExpenses) || 0,
                educationExpensesAotc: Number(parsed.dependents?.educationExpensesAotc) || 0,
                educationExpensesLlc: Number(parsed.dependents?.educationExpensesLlc) || 0,
                foreignTaxCredit: Number(parsed.dependents?.foreignTaxCredit) || 0,
                cleanEnergyCredit: Number(parsed.dependents?.cleanEnergyCredit) || 0,
                estimatedTaxPayments: Number(parsed.dependents?.estimatedTaxPayments) || 0
            },
            itemizedDeductions: {
                ...(parsed.itemizedDeductions && typeof parsed.itemizedDeductions === 'object' ? parsed.itemizedDeductions : {}),
                medicalExpenses: Number(parsed.itemizedDeductions?.medicalExpenses) || 0,
                realEstateTax: Number(parsed.itemizedDeductions?.realEstateTax) || 0,
                mortgageInterest: Number(parsed.itemizedDeductions?.mortgageInterest) || 0,
                charity: Number(parsed.itemizedDeductions?.charity) || 0,
                gamblingLosses: Number(parsed.itemizedDeductions?.gamblingLosses) || 0
            },
            additionalDeductions: {
                // Keep the later additions (vehicle loans, WP-F5) as saved; the amounts below are checked.
                ...(parsed.additionalDeductions && typeof parsed.additionalDeductions === 'object' ? parsed.additionalDeductions : {}),
                qualifiedTips: Number(parsed.additionalDeductions?.qualifiedTips) || 0,
                qualifiedOvertime: Number(parsed.additionalDeductions?.qualifiedOvertime) || 0,
                carLoanInterest: Number(parsed.additionalDeductions?.carLoanInterest) || 0,
                seniorCount: Number(parsed.additionalDeductions?.seniorCount) || 0
            },
            priorYearReturn: parsed.priorYearReturn && typeof parsed.priorYearReturn === 'object' ? parsed.priorYearReturn : undefined,
            deductionMethod: parsed.deductionMethod === 'standard' || parsed.deductionMethod === 'itemized' ? parsed.deductionMethod : 'auto',
            showAllArrows: typeof parsed.showAllArrows === 'boolean' ? parsed.showAllArrows : this.state.showAllArrows
        };
    }
    applyImportedTaxState(newState, statusMsg) {
        this.collapseState = { cards: {}, sections: {} };
        this.saveCollapseState();
        this.state = newState;
        this.updateIdCounters();
        this.syncOpenPanelsWithState();
        this.renderW2Forms();
        this.renderFederalPanelSections();
        this.renderStateSections();
        this.syncAllDomInputs();
        this.recalculateAndRender();
        const statusText = document.getElementById('storage-status-text');
        if (statusText)
            statusText.textContent = statusMsg;
    }
    importDraft(file) {
        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                const text = e.target?.result;
                const normalized = this.parseAndNormalizeTaxState(text);
                this.applyImportedTaxState(normalized, `Imported backup (${file.name}) successfully!`);
                alert(`Successfully imported backup file: ${file.name}`);
            }
            catch (err) {
                alert("Failed to read backup file: " + err.message);
            }
        };
        reader.readAsText(file);
    }
    openJsonIoModal() {
        const overlay = document.getElementById('json-io-modal-overlay');
        const textarea = document.getElementById('textarea-json-io');
        const feedback = document.getElementById('json-io-feedback');
        if (textarea) {
            textarea.value = JSON.stringify(copyWithoutBankNumbers(this.state), null, 2);
        }
        if (feedback) {
            feedback.textContent = hasBankNumbers(this.state)
                ? 'Your bank routing and account numbers are left out of this text. Applying it to the return removes them from the draft; type them again afterwards.' : '';
            feedback.style.color = '#475569';
        }
        if (overlay)
            overlay.classList.add('open');
    }
    closeJsonIoModal() {
        const overlay = document.getElementById('json-io-modal-overlay');
        if (overlay)
            overlay.classList.remove('open');
    }
    applyJsonIoText() {
        const textarea = document.getElementById('textarea-json-io');
        const feedback = document.getElementById('json-io-feedback');
        if (!textarea)
            return;
        try {
            const normalized = this.parseAndNormalizeTaxState(textarea.value);
            this.applyImportedTaxState(normalized, 'Applied pasted JSON to current draft');
            this.closeJsonIoModal();
        }
        catch (err) {
            if (feedback) {
                feedback.textContent = `Invalid JSON: ${err.message}`;
                feedback.style.color = '#dc2626';
            }
        }
    }
    copyJsonIoText() {
        const textarea = document.getElementById('textarea-json-io');
        const feedback = document.getElementById('json-io-feedback');
        if (!textarea)
            return;
        navigator.clipboard?.writeText(textarea.value).then(() => {
            if (feedback) {
                feedback.textContent = 'Copied JSON to clipboard.';
                feedback.style.color = '#15803d';
            }
        }).catch(() => {
            textarea.select();
            if (feedback) {
                feedback.textContent = 'Selected JSON text — press Ctrl+C to copy.';
                feedback.style.color = '#475569';
            }
        });
    }
    copyAiPromptSchema() {
        const feedback = document.getElementById('json-io-feedback');
        const promptText = `Convert my tax documents/notes into a single valid JSON object matching this schema for ActuallyFreeTaxes.com (output ONLY raw JSON, no commentary):

{
  "year": 2024, // 2024 or 2025
  "filingStatus": "single", // "single" | "married_joint" | "married_separate" | "head_of_household" | "qualifying_surviving_spouse"
  "residentState": "NY", // 2-letter US state code or "DC"
  "w2s": [
    {
      "employer": "Company Name",
      "ein": "12-3456789",
      "box1": 0, "box2": 0, // Wages, Federal Tax Withheld
      "box3": 0, "box4": 0, // SS Wages, SS Tax Withheld
      "box5": 0, "box6": 0, // Medicare Wages, Medicare Tax Withheld
      "states": [
        { "state": "NY", "stateId": "", "stateWages": 0, "stateTaxWithheld": 0, "localWages": 0, "localTaxWithheld": 0, "localityName": "NYC" }
      ]
    }
  ],
  "otherIncome": {
    "interest": 0, // Bank 1099-INT taxable interest
    "sources": [
      // type: "1099-NEC" | "1099-DIV" | "1099-INT" | "1099-MISC" | "1099-G" | "1099-K" | "1099-R" | "SSA-1099" | "Schedule K-1" | "W-2G"
      { "type": "1099-DIV", "payer": "Vanguard", "amount": 0, "qualifiedDividends": 0, "accruedInterestPaid": 0, "taxExemptInterest": 0, "qbiEligible": false, "earlyDistributionPenalty": false, "federalTaxWithheld": 0, "state": "NY" }
    ],
    "capitalGains": { "shortTerm": 0, "longTerm": 0, "collectiblesGain": 0, "unrecaptured1250Gain": 0 },
    "scheduleCExpenses": 0,
    "scheduleERental": { "grossRents": 0, "expenses": 0, "depreciation": 0, "propertyState": "" }
  },
  "adjustments": { "studentLoan": 0, "ira": 0, "hsa": 0, "educatorExpenses": 0, "seRetirement": 0, "seHealthInsurance": 0, "alimonyPaid": 0 },
  "dependents": { "childrenCount": 0, "otherDependentsCount": 0, "age65OrBlindCount": 0, "childCareExpenses": 0, "educationExpensesAotc": 0, "educationExpensesLlc": 0, "foreignTaxCredit": 0, "cleanEnergyCredit": 0, "estimatedTaxPayments": 0 },
  "itemizedDeductions": { "medicalExpenses": 0, "realEstateTax": 0, "mortgageInterest": 0, "charity": 0, "gamblingLosses": 0 },
  "additionalDeductions": { "qualifiedTips": 0, "qualifiedOvertime": 0, "carLoanInterest": 0, "seniorCount": 0 }, // Schedule 1-A (2025+)
  "deductionMethod": "auto" // "auto" | "standard" | "itemized"
}`;
        navigator.clipboard?.writeText(promptText).then(() => {
            if (feedback) {
                feedback.textContent = 'Copied AI prompt + schema to clipboard! Paste it into your AI with your tax numbers, then paste the JSON back here.';
                feedback.style.color = '#15803d';
            }
        }).catch(() => {
            if (feedback) {
                feedback.textContent = 'Could not access clipboard automatically.';
                feedback.style.color = '#dc2626';
            }
        });
    }
    updateIdCounters() {
        let maxW2 = 0;
        let maxState = 0;
        (this.state.w2s || []).forEach(w => {
            if (w.id >= maxW2)
                maxW2 = w.id + 1;
            (w.states || []).forEach(s => {
                if (s.id >= maxState)
                    maxState = s.id + 1;
            });
        });
        this.w2Counter = Math.max(1, maxW2);
        this.stateLineCounter = Math.max(1, maxState);
        let maxInc = 0;
        (this.state.otherIncome?.sources || []).forEach(src => {
            if (src.id >= maxInc)
                maxInc = src.id + 1;
        });
        this.incomeSourceCounter = Math.max(1, maxInc);
    }
    syncAllDomInputs() {
        syncHouseholdInputs(this.state);
        renderResidencyPeriods(this.state);
        const yearSelect = document.getElementById('select-tax-year');
        if (yearSelect)
            yearSelect.value = String(this.state.year);
        const statusSelect = document.getElementById('select-filing-status');
        if (statusSelect)
            statusSelect.value = this.state.filingStatus;
        const resSelect = document.getElementById('select-resident-state');
        if (resSelect)
            resSelect.value = this.state.residentState || 'CA';
        const dedSelect = document.getElementById('select-deduction-method');
        if (dedSelect)
            dedSelect.value = this.state.deductionMethod || 'auto';
        const setVal = (id, val) => {
            const el = document.getElementById(id);
            if (el)
                el.value = String(val !== undefined ? val : 0);
        };
        setVal('input-adj-student-loan', this.state.adjustments?.studentLoan);
        setVal('input-adj-ira', this.state.adjustments?.ira);
        setVal('input-adj-hsa', this.state.adjustments?.hsa);
        setVal('input-adj-educator', this.state.adjustments?.educatorExpenses);
        setVal('input-adj-se-retirement', this.state.adjustments?.seRetirement);
        setVal('input-adj-se-health', this.state.adjustments?.seHealthInsurance);
        setVal('input-adj-alimony', this.state.adjustments?.alimonyPaid);
        setVal('input-other-interest', this.state.otherIncome?.interest);
        setVal('input-children-count', this.state.dependents?.childrenCount);
        setVal('input-other-dependents', this.state.dependents?.otherDependentsCount);
        setVal('input-age65-blind', this.state.dependents?.age65OrBlindCount);
        setVal('input-child-care', this.state.dependents?.childCareExpenses);
        setVal('input-edu-aotc', this.state.dependents?.educationExpensesAotc);
        setVal('input-edu-llc', this.state.dependents?.educationExpensesLlc);
        setVal('input-foreign-tax-credit', this.state.dependents?.foreignTaxCredit);
        setVal('input-clean-energy-credit', this.state.dependents?.cleanEnergyCredit);
        setVal('input-estimated-payments', this.state.dependents?.estimatedTaxPayments);
        setVal('input-capital-gains-st', this.state.otherIncome?.capitalGains?.shortTerm);
        setVal('input-capital-gains-lt', this.state.otherIncome?.capitalGains?.longTerm);
        setVal('input-capital-gains-collectibles', this.state.otherIncome?.capitalGains?.collectiblesGain);
        setVal('input-capital-gains-1250', this.state.otherIncome?.capitalGains?.unrecaptured1250Gain);
        setVal('input-1099-nec-expenses', this.state.otherIncome?.scheduleCExpenses);
        setVal('input-rental-gross', this.state.otherIncome?.scheduleERental?.grossRents);
        setVal('input-rental-expenses', this.state.otherIncome?.scheduleERental?.expenses);
        setVal('input-rental-depreciation', this.state.otherIncome?.scheduleERental?.depreciation);
        const rentalStEl = document.getElementById('input-rental-state');
        if (rentalStEl)
            rentalStEl.value = this.state.otherIncome?.scheduleERental?.propertyState || '';
        setVal('input-itemized-medical', this.state.itemizedDeductions?.medicalExpenses);
        setVal('input-itemized-salt', this.state.itemizedDeductions?.realEstateTax);
        setVal('input-itemized-mortgage', this.state.itemizedDeductions?.mortgageInterest);
        setVal('input-itemized-charity', this.state.itemizedDeductions?.charity);
        setVal('input-itemized-gambling', this.state.itemizedDeductions?.gamblingLosses);
        const toggleArrows = document.getElementById('toggle-all-arrows');
        if (toggleArrows)
            toggleArrows.checked = Boolean(this.state.showAllArrows);
        this.arrowEngine?.setShowAll(Boolean(this.state.showAllArrows));
        this.renderYearBadges();
        this.syncCollapsedStates();
    }
    setCardCollapsed(card, collapsed) {
        card.classList.toggle('is-collapsed', collapsed);
        const btn = card.querySelector(`[data-card-toggle="${card.id}"]`);
        if (btn) {
            btn.setAttribute('aria-expanded', String(!collapsed));
            btn.textContent = collapsed ? 'Expand ▾' : 'Minimize ▴';
        }
    }
    setSectionCollapsed(section, collapsed) {
        section.classList.toggle('is-section-collapsed', collapsed);
        const btn = section.querySelector(`[data-section-toggle="${section.id}"]`);
        if (btn) {
            btn.setAttribute('aria-expanded', String(!collapsed));
            btn.textContent = collapsed ? 'Expand ▾' : 'Minimize ▴';
        }
    }
    toggleCardCollapse(cardId) {
        const card = document.getElementById(cardId);
        if (!card)
            return;
        const nextCollapsed = !card.classList.contains('is-collapsed');
        this.setCardCollapsed(card, nextCollapsed);
        this.collapseState.cards[cardId] = nextCollapsed;
        this.saveCollapseState();
        this.arrowEngine?.scheduleRedraw();
    }
    syncCollapsedStates() {
        document.querySelectorAll('.calc-card[id]').forEach(card => {
            if (Object.prototype.hasOwnProperty.call(this.collapseState.cards, card.id)) {
                this.setCardCollapsed(card, Boolean(this.collapseState.cards[card.id]));
                return;
            }
            if (card.dataset.autoCollapse === 'true') {
                const inputs = Array.from(card.querySelectorAll('input'));
                const hasData = inputs.some(input => {
                    if (input.type === 'number') {
                        const val = parseFloat(input.value);
                        return !Number.isNaN(val) && val !== 0;
                    }
                    return input.value.trim() !== '';
                });
                this.setCardCollapsed(card, !hasData);
            }
            else if (card.querySelector(`[data-card-toggle="${card.id}"]`)) {
                this.setCardCollapsed(card, false);
            }
        });
        document.querySelectorAll('section[id]').forEach(section => {
            if (Object.prototype.hasOwnProperty.call(this.collapseState.sections, section.id)) {
                this.setSectionCollapsed(section, Boolean(this.collapseState.sections[section.id]));
            }
            else if (section.querySelector(`[data-section-toggle="${section.id}"]`)) {
                this.setSectionCollapsed(section, false);
            }
        });
        const capGainsDetails = document.getElementById('details-capital-gains-special');
        if (capGainsDetails) {
            if (typeof this.collapseState.detailsCapGains === 'boolean') {
                capGainsDetails.open = this.collapseState.detailsCapGains;
            }
            else {
                const cap = this.state.otherIncome?.capitalGains;
                const hasSpecialCapGains = Boolean((cap?.collectiblesGain ?? 0) !== 0 || (cap?.unrecaptured1250Gain ?? 0) !== 0);
                capGainsDetails.open = hasSpecialCapGains;
            }
        }
        this.arrowEngine?.scheduleRedraw();
    }
    bindCollapseControls() {
        document.querySelectorAll('[data-card-toggle]').forEach(btn => {
            btn.addEventListener('click', () => {
                const cardId = btn.dataset.cardToggle;
                if (cardId)
                    this.toggleCardCollapse(cardId);
            });
        });
        document.querySelectorAll('[data-section-toggle]').forEach(btn => {
            btn.addEventListener('click', () => {
                const sectionId = btn.dataset.sectionToggle;
                if (!sectionId)
                    return;
                const section = document.getElementById(sectionId);
                if (!section)
                    return;
                const nextCollapsed = !section.classList.contains('is-section-collapsed');
                this.setSectionCollapsed(section, nextCollapsed);
                this.collapseState.sections[sectionId] = nextCollapsed;
                this.saveCollapseState();
                this.arrowEngine?.scheduleRedraw();
            });
        });
        const capGainsDetails = document.getElementById('details-capital-gains-special');
        if (capGainsDetails) {
            capGainsDetails.addEventListener('toggle', () => {
                this.collapseState.detailsCapGains = capGainsDetails.open;
                this.saveCollapseState();
                this.arrowEngine?.scheduleRedraw();
            });
        }
    }
    bindGlobalEvents() {
        // Federal panels are brought up to date when the user leaves them, and never in the middle of a click.
        document.addEventListener('pointerdown', () => { this.isPointerDown = true; }, true);
        ['pointerup', 'pointercancel'].forEach(kind => document.addEventListener(kind, () => { this.isPointerDown = false; }, true));
        document.addEventListener('focusout', e => {
            if (e.target?.closest?.('.input-panel'))
                this.refreshFederalPanelsSoon();
        });
        const yearSelect = document.getElementById('select-tax-year');
        if (yearSelect) {
            yearSelect.value = String(this.state.year);
            yearSelect.addEventListener('change', (e) => {
                this.state.year = parseInt(e.target.value, 10);
                this.renderYearBadges();
                // The Schedule 1-A and box 14 inputs under each W-2 differ by year.
                this.renderW2Forms();
                this.recalculateAndRender();
            });
        }
        const statusSelect = document.getElementById('select-filing-status');
        if (statusSelect) {
            statusSelect.value = this.state.filingStatus;
            statusSelect.addEventListener('change', (e) => {
                this.state.filingStatus = e.target.value;
                this.recalculateAndRender();
            });
        }
        const resStateSelect = document.getElementById('select-resident-state');
        if (resStateSelect) {
            resStateSelect.value = this.state.residentState || 'CA';
            resStateSelect.addEventListener('change', (e) => {
                this.state.residentState = e.target.value;
                // WP-L1: a locality belongs to its state; a new state starts unanswered.
                delete this.state.residentLocality;
                delete this.state.residentSchoolDistrict;
                this.recalculateAndRender();
            });
        }
        const resLocalitySelect = document.getElementById('select-resident-locality');
        if (resLocalitySelect) {
            resLocalitySelect.addEventListener('change', (e) => {
                const v = e.target.value;
                if (v)
                    this.state.residentLocality = v;
                else
                    delete this.state.residentLocality;
                this.recalculateAndRender();
            });
        }
        // WP-L2: the searchable inputs (long lists) store the code of "Name (code)" or of a name in the list.
        const resLocalityInput = document.getElementById('input-resident-locality');
        if (resLocalityInput) {
            resLocalityInput.addEventListener('change', () => {
                const v = codeOf(resLocalityInput.value, localitiesOf(this.state.residentState || 'CA'));
                if (v)
                    this.state.residentLocality = v;
                else
                    delete this.state.residentLocality;
                this.recalculateAndRender();
            });
        }
        const resSdInput = document.getElementById('input-resident-school-district');
        if (resSdInput) {
            resSdInput.addEventListener('change', () => {
                const v = codeOf(resSdInput.value, schoolDistrictsOf(this.state.residentState || 'CA')?.list || []);
                if (v)
                    this.state.residentSchoolDistrict = v;
                else
                    delete this.state.residentSchoolDistrict;
                this.recalculateAndRender();
            });
        }
        const toggleArrows = document.getElementById('toggle-all-arrows');
        if (toggleArrows) {
            toggleArrows.checked = this.state.showAllArrows;
            toggleArrows.addEventListener('change', (e) => {
                this.state.showAllArrows = e.target.checked;
                this.uiPrefs.showAllArrows = this.state.showAllArrows;
                this.saveUiPrefs();
                if (this.arrowEngine) {
                    this.arrowEngine.setShowAll(this.state.showAllArrows);
                }
            });
        }
        const selectDraft = document.getElementById('select-draft');
        if (selectDraft) {
            selectDraft.addEventListener('change', (e) => {
                this.switchDraft(e.target.value);
            });
        }
        const btnNewDraft = document.getElementById('btn-new-draft');
        if (btnNewDraft)
            btnNewDraft.addEventListener('click', () => this.createNewDraft());
        const btnDupDraft = document.getElementById('btn-duplicate-draft');
        if (btnDupDraft)
            btnDupDraft.addEventListener('click', () => this.duplicateCurrentDraft());
        const btnRenameDraft = document.getElementById('btn-rename-draft');
        if (btnRenameDraft)
            btnRenameDraft.addEventListener('click', () => this.renameCurrentDraft());
        const btnDeleteDraft = document.getElementById('btn-delete-draft');
        if (btnDeleteDraft)
            btnDeleteDraft.addEventListener('click', () => this.deleteCurrentDraft());
        // Bind all Add W-2 buttons (header, section header, bottom banner, and left TOC button)
        ['btn-add-w2', 'btn-add-w2-section', 'btn-add-w2-bottom', 'btn-add-w2-toc'].forEach(btnId => {
            const btn = document.getElementById(btnId);
            if (btn) {
                btn.addEventListener('click', () => {
                    this.addW2();
                });
            }
        });
        // Bind all Add Income Source buttons (section header and left TOC button)
        ['btn-add-income-source', 'btn-add-income-toc'].forEach(btnId => {
            const btn = document.getElementById(btnId);
            if (btn) {
                btn.addEventListener('click', () => {
                    this.addIncomeSource();
                });
            }
        });
        document.querySelectorAll('[data-preset]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const target = e.target.closest('[data-preset]');
                const preset = target.dataset.preset;
                if (preset) {
                    this.loadPreset(preset);
                }
            });
        });
        const bindInput = (id, setter) => {
            const el = document.getElementById(id);
            if (el) {
                el.addEventListener('input', (e) => {
                    setter(Number(e.target.value) || 0);
                    this.recalculateAndRender();
                });
            }
        };
        bindInput('input-adj-student-loan', val => this.state.adjustments.studentLoan = val);
        bindInput('input-adj-ira', val => this.state.adjustments.ira = val);
        bindInput('input-adj-hsa', val => this.state.adjustments.hsa = val);
        bindInput('input-adj-educator', val => this.state.adjustments.educatorExpenses = val);
        bindInput('input-adj-se-retirement', val => this.state.adjustments.seRetirement = val);
        bindInput('input-adj-se-health', val => this.state.adjustments.seHealthInsurance = val);
        bindInput('input-adj-alimony', val => this.state.adjustments.alimonyPaid = val);
        bindInput('input-other-interest', val => this.state.otherIncome.interest = val);
        bindInput('input-children-count', val => this.state.dependents.childrenCount = val);
        bindInput('input-other-dependents', val => this.state.dependents.otherDependentsCount = val);
        bindInput('input-age65-blind', val => this.state.dependents.age65OrBlindCount = val);
        bindHouseholdPanel(() => this.state, () => this.recalculateAndRender());
        bindResidencyPanel(() => this.state, () => this.recalculateAndRender());
        bindInput('input-child-care', val => this.state.dependents.childCareExpenses = val);
        bindInput('input-edu-aotc', val => this.state.dependents.educationExpensesAotc = val);
        bindInput('input-edu-llc', val => this.state.dependents.educationExpensesLlc = val);
        bindInput('input-foreign-tax-credit', val => this.state.dependents.foreignTaxCredit = val);
        bindInput('input-clean-energy-credit', val => this.state.dependents.cleanEnergyCredit = val);
        bindInput('input-estimated-payments', val => this.state.dependents.estimatedTaxPayments = val);
        const getCapitalGains = () => {
            if (!this.state.otherIncome.capitalGains) {
                this.state.otherIncome.capitalGains = { shortTerm: 0, longTerm: 0 };
            }
            return this.state.otherIncome.capitalGains;
        };
        const getScheduleERental = () => {
            if (!this.state.otherIncome.scheduleERental) {
                this.state.otherIncome.scheduleERental = { grossRents: 0, expenses: 0, depreciation: 0, propertyState: '' };
            }
            return this.state.otherIncome.scheduleERental;
        };
        const getItemized = () => {
            if (!this.state.itemizedDeductions) {
                this.state.itemizedDeductions = { medicalExpenses: 0, realEstateTax: 0, mortgageInterest: 0, charity: 0 };
            }
            return this.state.itemizedDeductions;
        };
        // Capital gains, Schedule E rental & Schedule C expenses
        bindInput('input-capital-gains-st', val => getCapitalGains().shortTerm = val);
        bindInput('input-capital-gains-lt', val => getCapitalGains().longTerm = val);
        bindInput('input-capital-gains-collectibles', val => getCapitalGains().collectiblesGain = val);
        bindInput('input-capital-gains-1250', val => getCapitalGains().unrecaptured1250Gain = val);
        bindInput('input-1099-nec-expenses', val => this.state.otherIncome.scheduleCExpenses = val);
        bindInput('input-rental-gross', val => getScheduleERental().grossRents = val);
        bindInput('input-rental-expenses', val => getScheduleERental().expenses = val);
        bindInput('input-rental-depreciation', val => getScheduleERental().depreciation = val);
        const rentalStateInput = document.getElementById('input-rental-state');
        if (rentalStateInput) {
            rentalStateInput.addEventListener('input', (e) => {
                getScheduleERental().propertyState = e.target.value.toUpperCase().trim();
                this.recalculateAndRender();
            });
        }
        // Schedule A Itemized deductions
        bindInput('input-itemized-medical', val => getItemized().medicalExpenses = val);
        bindInput('input-itemized-salt', val => getItemized().realEstateTax = val);
        bindInput('input-itemized-mortgage', val => getItemized().mortgageInterest = val);
        bindInput('input-itemized-charity', val => getItemized().charity = val);
        bindInput('input-itemized-gambling', val => getItemized().gamblingLosses = val);
        this.bindCollapseControls();
        const dedMethodSelect = document.getElementById('select-deduction-method');
        if (dedMethodSelect) {
            dedMethodSelect.value = this.state.deductionMethod || 'auto';
            dedMethodSelect.addEventListener('change', (e) => {
                this.state.deductionMethod = e.target.value;
                this.recalculateAndRender();
            });
        }
        this.bindCardInspectors();
        this.bindGuidanceModalEvents();
        this.bindFilterToolbar();
        this.bindRatingPillEvents();
        this.bindExplainEvents();
        // TOS modal bindings
        const btnAcceptTos = document.getElementById('btn-accept-tos');
        if (btnAcceptTos) {
            btnAcceptTos.addEventListener('click', () => this.acceptTos());
        }
        const btnCloseTos = document.getElementById('btn-close-tos-modal');
        if (btnCloseTos) {
            btnCloseTos.addEventListener('click', () => {
                if (!this.isTosAccepted) {
                    alert("You must review and accept the Terms of Service to proceed.");
                    return;
                }
                this.closeTosModal();
            });
        }
        // Open TOS from header, storage bar, or footer
        ['btn-header-tos', 'btn-open-tos', 'btn-footer-tos'].forEach(id => {
            const btn = document.getElementById(id);
            if (btn) {
                btn.addEventListener('click', () => this.openTosModal());
            }
        });
        // Welcome, About & How To Use modal bindings
        const btnCloseWelcome = document.getElementById('btn-close-welcome-modal');
        if (btnCloseWelcome)
            btnCloseWelcome.addEventListener('click', () => this.closeWelcomeModal(true));
        const btnWelcomeGotIt = document.getElementById('btn-welcome-got-it');
        if (btnWelcomeGotIt)
            btnWelcomeGotIt.addEventListener('click', () => this.closeWelcomeModal(true));
        const linkWelcomeAbout = document.getElementById('link-welcome-about');
        if (linkWelcomeAbout)
            linkWelcomeAbout.addEventListener('click', () => this.openAboutModal());
        const linkWelcomePrivacy = document.getElementById('link-welcome-privacy');
        if (linkWelcomePrivacy)
            linkWelcomePrivacy.addEventListener('click', () => this.openAboutModal('about-privacy-section'));
        const linkWelcomeHowTo = document.getElementById('link-welcome-howto');
        if (linkWelcomeHowTo)
            linkWelcomeHowTo.addEventListener('click', () => this.openHowToModal());
        const btnHeaderAbout = document.getElementById('btn-header-about');
        if (btnHeaderAbout)
            btnHeaderAbout.addEventListener('click', () => this.openAboutModal());
        ['btn-close-about-modal', 'btn-close-about-footer'].forEach(id => {
            const btn = document.getElementById(id);
            if (btn)
                btn.addEventListener('click', () => this.closeAboutModal());
        });
        const aboutOverlay = document.getElementById('about-modal-overlay');
        if (aboutOverlay) {
            aboutOverlay.addEventListener('click', (e) => {
                if (e.target === aboutOverlay)
                    this.closeAboutModal();
            });
        }
        const btnHeaderHowTo = document.getElementById('btn-header-howto');
        if (btnHeaderHowTo)
            btnHeaderHowTo.addEventListener('click', () => this.openHowToModal());
        ['btn-close-howto-modal', 'btn-close-howto-footer'].forEach(id => {
            const btn = document.getElementById(id);
            if (btn)
                btn.addEventListener('click', () => this.closeHowToModal());
        });
        const howToOverlay = document.getElementById('howto-modal-overlay');
        if (howToOverlay) {
            howToOverlay.addEventListener('click', (e) => {
                if (e.target === howToOverlay)
                    this.closeHowToModal();
            });
        }
        const btnCopyHowToImport = document.getElementById('btn-copy-howto-import-prompt');
        if (btnCopyHowToImport) {
            btnCopyHowToImport.addEventListener('click', () => this.copyPreText('howto-ai-import-prompt', 'howto-import-copy-status'));
        }
        const btnCopyHowToVerify = document.getElementById('btn-copy-howto-verify-prompt');
        if (btnCopyHowToVerify) {
            btnCopyHowToVerify.addEventListener('click', () => this.copyPreText('howto-ai-verify-prompt', 'howto-verify-copy-status'));
        }
        // Local Storage toolbar bindings
        ['btn-clear-draft', 'btn-footer-clear'].forEach(id => {
            const btn = document.getElementById(id);
            if (btn) {
                btn.addEventListener('click', () => this.clearDraft());
            }
        });
        const btnExport = document.getElementById('btn-export-draft');
        if (btnExport) {
            btnExport.addEventListener('click', () => this.exportDraft());
        }
        const btnImportTrigger = document.getElementById('btn-import-draft-trigger');
        const inputImport = document.getElementById('input-import-draft');
        if (btnImportTrigger && inputImport) {
            btnImportTrigger.addEventListener('click', () => {
                inputImport.click();
            });
            inputImport.addEventListener('change', () => {
                if (inputImport.files && inputImport.files.length > 0) {
                    this.importDraft(inputImport.files[0]);
                    inputImport.value = ''; // reset
                }
            });
        }
        // Filing Walkthrough & Download modal buttons
        const btnOpenFiling = document.getElementById('btn-open-filing-modal');
        if (btnOpenFiling) {
            btnOpenFiling.addEventListener('click', () => this.openFilingModal('tab-print'));
        }
        const btnQuickPrint = document.getElementById('btn-quick-print-worksheet');
        if (btnQuickPrint) {
            btnQuickPrint.addEventListener('click', () => this.printForm1040Worksheet());
        }
        const btnQuickExport = document.getElementById('btn-quick-export-json');
        if (btnQuickExport) {
            btnQuickExport.addEventListener('click', () => this.exportDraft());
        }
        ['btn-close-filing-modal', 'btn-close-filing-bottom'].forEach(id => {
            const btn = document.getElementById(id);
            if (btn) {
                btn.addEventListener('click', () => this.closeFilingModal());
            }
        });
        const btnPrintPacket = document.getElementById('btn-print-form-1040-worksheet');
        if (btnPrintPacket) {
            btnPrintPacket.addEventListener('click', () => this.printForm1040Worksheet());
        }
        const btnDownloadPacketJson = document.getElementById('btn-download-packet-json');
        if (btnDownloadPacketJson) {
            btnDownloadPacketJson.addEventListener('click', () => this.exportDraft());
        }
        const btnOpenJsonIo = document.getElementById('btn-open-json-io');
        if (btnOpenJsonIo)
            btnOpenJsonIo.addEventListener('click', () => this.openJsonIoModal());
        ['btn-close-json-io-modal', 'btn-cancel-json-io'].forEach(id => {
            const btn = document.getElementById(id);
            if (btn)
                btn.addEventListener('click', () => this.closeJsonIoModal());
        });
        const jsonIoOverlay = document.getElementById('json-io-modal-overlay');
        if (jsonIoOverlay) {
            jsonIoOverlay.addEventListener('click', (e) => {
                if (e.target === jsonIoOverlay)
                    this.closeJsonIoModal();
            });
        }
        const btnApplyJsonIo = document.getElementById('btn-apply-json-io');
        if (btnApplyJsonIo)
            btnApplyJsonIo.addEventListener('click', () => this.applyJsonIoText());
        const btnCopyJsonIo = document.getElementById('btn-copy-json-io');
        if (btnCopyJsonIo)
            btnCopyJsonIo.addEventListener('click', () => this.copyJsonIoText());
        const btnCopyAiPrompt = document.getElementById('btn-copy-ai-prompt');
        if (btnCopyAiPrompt)
            btnCopyAiPrompt.addEventListener('click', () => this.copyAiPromptSchema());
        const btnRefreshJsonIo = document.getElementById('btn-refresh-json-io');
        if (btnRefreshJsonIo)
            btnRefreshJsonIo.addEventListener('click', () => this.openJsonIoModal());
        document.querySelectorAll('[data-filing-tab]').forEach(tabBtn => {
            tabBtn.addEventListener('click', (e) => {
                const target = e.target.closest('[data-filing-tab]');
                const tabId = target.dataset.filingTab;
                if (tabId) {
                    this.switchFilingTab(tabId);
                }
            });
        });
    }
    /* --------------------------------------------------------------------------
       Filing Walkthrough, Auto-Address & Download Methods
       -------------------------------------------------------------------------- */
    openFilingModal(initialTab = 'tab-print') {
        const taxData = calculateTaxes(this.state);
        // Update snapshots
        const snapWages = document.getElementById('fmodal-snap-wages');
        const snapTaxable = document.getElementById('fmodal-snap-taxable');
        const snapState = document.getElementById('fmodal-snap-state');
        const snapVerdict = document.getElementById('fmodal-snap-verdict');
        if (snapWages)
            snapWages.textContent = formatCurrency(taxData.w2WagesCalc.result);
        if (snapTaxable)
            snapTaxable.textContent = formatCurrency(taxData.taxableIncomeCalc.result);
        if (snapState)
            snapState.textContent = this.state.residentState || 'Not chosen';
        const amendedReturnNoticeElement = document.getElementById('amended-return-filing-notice');
        if (amendedReturnNoticeElement) {
            amendedReturnNoticeElement.textContent = AMENDED_RETURN_FILING_NOTICE;
            amendedReturnNoticeElement.hidden = !taxData.form1040X;
        }
        if (snapVerdict) {
            if (taxData.form1040X) {
                snapVerdict.className = 'snapshot-value';
                snapVerdict.textContent = 'See Form 1040-X';
            }
            else if (taxData.finalResultCalc.isRefund) {
                snapVerdict.className = 'snapshot-value is-refund';
                snapVerdict.textContent = `REFUND: ${formatCurrencyExact(taxData.finalResultCalc.result)}`;
            }
            else {
                snapVerdict.className = 'snapshot-value is-owed';
                snapVerdict.textContent = `OWED: ${formatCurrencyExact(taxData.finalResultCalc.result)}`;
            }
        }
        const mailingAddressesElement = document.getElementById('irs-mailing-addresses');
        if (mailingAddressesElement) {
            const irsAddressesForState = irsMailingAddressesFor(this.state.residentState);
            mailingAddressesElement.innerHTML = irsAddressesForState
                ? `<div><strong>No payment in the envelope</strong><br>${irsAddressesForState.linesWithoutPaymentEnclosed.join('<br>')}</div>
           <div><strong>Check or money order in the envelope</strong><br>${irsAddressesForState.linesWithPaymentEnclosed.join('<br>')}</div>`
                : '<div>Choose your home state to see the addresses, or look them up on the IRS page below.</div>';
        }
        const worksheetRowsElement = document.getElementById('form-1040-worksheet-rows');
        if (worksheetRowsElement)
            worksheetRowsElement.innerHTML = form1040WorksheetTableRowsHtml(form1040WorksheetRows(this.state.year, taxData));
        this.switchFilingTab(initialTab);
        const overlay = document.getElementById('filing-modal-overlay');
        if (overlay)
            overlay.classList.add('open');
    }
    closeFilingModal() {
        const overlay = document.getElementById('filing-modal-overlay');
        if (overlay)
            overlay.classList.remove('open');
    }
    switchFilingTab(tabId) {
        document.querySelectorAll('.filing-tab-btn').forEach(btn => {
            if (btn.dataset.filingTab === tabId) {
                btn.classList.add('active');
            }
            else {
                btn.classList.remove('active');
            }
        });
        document.querySelectorAll('.filing-tab-panel').forEach(panel => {
            if (panel.id === tabId) {
                panel.classList.add('active');
            }
            else {
                panel.classList.remove('active');
            }
        });
    }
    printForm1040Worksheet() {
        const figuredTaxReturn = calculateTaxes(this.state);
        const printableWorksheetWindow = window.open('', '_blank');
        if (!printableWorksheetWindow) {
            alert('Please allow popups to open the printable worksheet.');
            return;
        }
        printableWorksheetWindow.document.open();
        printableWorksheetWindow.document.write(form1040WorksheetPageHtml({
            worksheetTaxYear: this.state.year,
            filingStatusLabel: filingStatusLabel(this.state.filingStatus),
            homeStateCode: this.state.residentState || '',
            form1040LineRows: form1040WorksheetRows(this.state.year, figuredTaxReturn),
            isAmendedReturn: !!figuredTaxReturn.form1040X,
        }));
        printableWorksheetWindow.document.close();
    }
    openGuidanceModal(fieldKey) {
        const modalEl = document.getElementById('guidance-modal-overlay');
        const bodyEl = document.getElementById('guidance-modal-body');
        if (!modalEl || !bodyEl)
            return;
        bodyEl.innerHTML = renderRatingCardHtml(fieldKey);
        modalEl.classList.add('open');
    }
    closeGuidanceModal() {
        const modalEl = document.getElementById('guidance-modal-overlay');
        if (modalEl) {
            modalEl.classList.remove('open');
        }
    }
    bindGuidanceModalEvents() {
        const modalEl = document.getElementById('guidance-modal-overlay');
        const closeBtn = document.getElementById('btn-close-guidance-modal');
        if (closeBtn) {
            closeBtn.addEventListener('click', () => this.closeGuidanceModal());
        }
        if (modalEl) {
            modalEl.addEventListener('click', (e) => {
                if (e.target === modalEl) {
                    this.closeGuidanceModal();
                }
            });
        }
        window.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                this.closeGuidanceModal();
            }
        });
    }
    bindRatingPillEvents() {
        document.querySelectorAll('[data-rating-field]').forEach(pill => {
            pill.onclick = (e) => {
                e.stopPropagation();
                e.preventDefault();
                const fieldKey = pill.dataset.ratingField;
                if (fieldKey) {
                    this.openGuidanceModal(fieldKey);
                }
            };
            pill.onkeydown = (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    const fieldKey = pill.dataset.ratingField;
                    if (fieldKey) {
                        this.openGuidanceModal(fieldKey);
                    }
                }
            };
        });
    }
    bindExplainEvents() {
        document.querySelectorAll('.btn-explain-toggle').forEach(btn => {
            btn.onclick = (e) => {
                e.stopPropagation();
                e.preventDefault();
                const targetId = btn.dataset.explainTarget;
                if (!targetId)
                    return;
                const drawer = document.getElementById(targetId);
                if (!drawer)
                    return;
                const isOpen = drawer.classList.contains('open');
                if (isOpen) {
                    drawer.classList.remove('open');
                    drawer.setAttribute('hidden', '');
                    drawer.setAttribute('aria-hidden', 'true');
                    btn.setAttribute('aria-expanded', 'false');
                    btn.classList.remove('active');
                }
                else {
                    drawer.classList.add('open');
                    drawer.removeAttribute('hidden');
                    drawer.setAttribute('aria-hidden', 'false');
                    btn.setAttribute('aria-expanded', 'true');
                    btn.classList.add('active');
                }
            };
        });
        document.querySelectorAll('[data-close-drawer]').forEach(closeBtn => {
            closeBtn.onclick = (e) => {
                e.stopPropagation();
                e.preventDefault();
                const drawerId = closeBtn.dataset.closeDrawer;
                if (!drawerId)
                    return;
                const drawer = document.getElementById(drawerId);
                if (!drawer)
                    return;
                drawer.classList.remove('open');
                drawer.setAttribute('hidden', '');
                drawer.setAttribute('aria-hidden', 'true');
                const toggleBtn = document.querySelector(`[data-explain-target="${drawerId}"]`);
                if (toggleBtn) {
                    toggleBtn.setAttribute('aria-expanded', 'false');
                    toggleBtn.classList.remove('active');
                }
            };
        });
        const applyAllExplanations = (allExpanded) => {
            const drawers = document.querySelectorAll('.field-explain-drawer');
            const toggleBtns = document.querySelectorAll('.btn-explain-toggle');
            drawers.forEach(drawer => {
                if (allExpanded) {
                    drawer.classList.add('open');
                    drawer.removeAttribute('hidden');
                    drawer.setAttribute('aria-hidden', 'false');
                }
                else {
                    drawer.classList.remove('open');
                    drawer.setAttribute('hidden', '');
                    drawer.setAttribute('aria-hidden', 'true');
                }
            });
            toggleBtns.forEach(btn => {
                btn.setAttribute('aria-expanded', allExpanded ? 'true' : 'false');
                if (allExpanded)
                    btn.classList.add('active');
                else
                    btn.classList.remove('active');
            });
            if (globalToggle) {
                globalToggle.innerHTML = allExpanded
                    ? '🔒 Collapse All Explanations'
                    : '💡 Expand All Explanations';
                globalToggle.style.background = allExpanded ? '#fef3c7' : '#f0fdf4';
                globalToggle.style.color = allExpanded ? '#b45309' : '#15803d';
                globalToggle.style.borderColor = allExpanded ? '#fde68a' : '#bbf7d0';
            }
        };
        const globalToggle = document.getElementById('btn-toggle-all-explain');
        if (globalToggle && !globalToggle.dataset.bound) {
            globalToggle.dataset.bound = 'true';
            let allExpanded = Boolean(this.uiPrefs.expandAllExplanations);
            if (allExpanded)
                applyAllExplanations(true);
            globalToggle.addEventListener('click', () => {
                allExpanded = !allExpanded;
                applyAllExplanations(allExpanded);
                this.uiPrefs.expandAllExplanations = allExpanded;
                this.saveUiPrefs();
            });
        }
        else if (this.uiPrefs.expandAllExplanations) {
            applyAllExplanations(true);
        }
    }
    bindFilterToolbar() {
        const toolbar = document.getElementById('ratings-filter-toolbar');
        if (!toolbar)
            return;
        const applyRatingFilter = (filter) => {
            toolbar.querySelectorAll('.filter-chip').forEach(c => {
                c.classList.toggle('active', c.dataset.filter === filter);
            });
            document.body.classList.remove('filter-must-only', 'filter-savers-only', 'filter-hide-niche');
            if (filter === 'must-only') {
                document.body.classList.add('filter-must-only');
            }
            else if (filter === 'savers-only') {
                document.body.classList.add('filter-savers-only');
            }
            else if (filter === 'hide-niche') {
                document.body.classList.add('filter-hide-niche');
            }
        };
        if (this.uiPrefs.ratingFilter) {
            applyRatingFilter(this.uiPrefs.ratingFilter);
        }
        toolbar.querySelectorAll('.filter-chip').forEach(chip => {
            chip.addEventListener('click', () => {
                const filter = chip.dataset.filter || 'all';
                applyRatingFilter(filter);
                this.uiPrefs.ratingFilter = filter;
                this.saveUiPrefs();
            });
        });
        const legendBtn = document.getElementById('btn-open-ratings-legend');
        if (legendBtn) {
            legendBtn.addEventListener('click', () => {
                this.openGuidanceModal('w2-box1');
            });
        }
    }
    bindCardInspectors() {
        const cardMap = [
            'calc-total-w2-wages',
            'calc-gross-income',
            'calc-capital-gains',
            'calc-total-adjustments',
            'calc-agi',
            'calc-itemized-deductions',
            'calc-standard-deduction',
            'calc-taxable-income',
            'calc-tax-before-credits',
            'calc-total-credits',
            'calc-total-tax-liability',
            'calc-total-withholding',
            'calc-fica-breakdown',
            'calc-unified-summary'
        ];
        cardMap.forEach(id => {
            const el = document.getElementById(id);
            if (el) {
                el.addEventListener('click', () => {
                    const curr = this.arrowEngine?.getSelectedNode();
                    this.arrowEngine?.setSelectedNode(curr === id ? null : id);
                });
            }
        });
    }
    addW2() {
        const newId = this.w2Counter++;
        // Empty, so that no amount the filer did not enter gets on the return.
        this.state.w2s.push({
            id: newId,
            employer: '',
            ein: '',
            box1: 0,
            box2: 0,
            box3: 0,
            box4: 0,
            box5: 0,
            box6: 0,
            states: [
                {
                    id: this.stateLineCounter++,
                    state: this.state.residentState || 'CA',
                    stateId: '',
                    stateWages: 0,
                    stateTaxWithheld: 0,
                    localWages: 0,
                    localTaxWithheld: 0,
                    localityName: ''
                }
            ]
        });
        this.renderW2Forms();
        this.recalculateAndRender();
        // Smoothly scroll down to the newly added W-2
        const newCard = document.getElementById(`w2-card-${newId}`);
        if (newCard) {
            newCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
            newCard.classList.add('flash-highlight');
            setTimeout(() => newCard.classList.remove('flash-highlight'), 1200);
        }
    }
    removeW2(id) {
        if (this.state.w2s.length <= 1) {
            alert("At least one W-2 is required. You can set the amounts to $0 if needed.");
            return;
        }
        this.state.w2s = this.state.w2s.filter(w => w.id !== id);
        this.renderW2Forms();
        this.recalculateAndRender();
    }
    addStateToW2(w2Id) {
        const w2 = this.state.w2s.find(w => w.id === w2Id);
        if (!w2)
            return;
        if (!w2.states)
            w2.states = [];
        const newId = this.stateLineCounter++;
        w2.states.push({
            id: newId,
            state: w2.states.some(line => line.state === this.state.residentState) ? 'NY' : (this.state.residentState || 'NY'),
            stateId: '',
            stateWages: 0,
            stateTaxWithheld: 0,
            localWages: 0,
            localTaxWithheld: 0,
            localityName: ''
        });
        this.renderW2Forms();
        this.recalculateAndRender();
    }
    removeStateFromW2(w2Id, stateLineId) {
        const w2 = this.state.w2s.find(w => w.id === w2Id);
        if (!w2 || !w2.states || w2.states.length <= 1) {
            alert("Each W-2 must have at least one state entry (or set to No State Tax).");
            return;
        }
        w2.states = w2.states.filter(s => s.id !== stateLineId);
        this.renderW2Forms();
        this.recalculateAndRender();
    }
    addIncomeSource(type = '1099-NEC') {
        if (!this.state.otherIncome.sources) {
            this.state.otherIncome.sources = [];
        }
        const newId = this.incomeSourceCounter++;
        const defaultPayer = type === '1099-NEC' ? 'Client Freelance Project' : (type === '1099-DIV' ? 'Vanguard Dividend Fund' : 'Consulting / Other');
        const defaultAmount = type === '1099-NEC' ? 4500 : (type === '1099-DIV' ? 1200 : 2000);
        this.state.otherIncome.sources.push({
            id: newId,
            type,
            payer: defaultPayer,
            amount: defaultAmount
        });
        this.renderIncomeSources();
        this.recalculateAndRender();
        const newCard = document.getElementById(`income-source-card-${newId}`);
        if (newCard) {
            newCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
            newCard.classList.add('flash-highlight');
            setTimeout(() => newCard.classList.remove('flash-highlight'), 1200);
        }
    }
    removeIncomeSource(id) {
        if (!this.state.otherIncome.sources)
            return;
        this.state.otherIncome.sources = this.state.otherIncome.sources.filter(s => s.id !== id);
        this.renderIncomeSources();
        this.recalculateAndRender();
    }
    renderIncomeSources() {
        const container = document.getElementById('dynamic-income-sources-container');
        if (!container)
            return;
        container.innerHTML = '';
        const sources = this.state.otherIncome.sources || [];
        sources.forEach(src => {
            let ratingKey = 'income-1099-nec';
            let priorityClass = 'priority-must';
            if (src.type === '1099-DIV') {
                ratingKey = 'income-1099-div';
                priorityClass = 'priority-verify';
            }
            else if (src.type === '1099-MISC' || src.type === '1099-G' || src.type === 'W-2G' || src.type === 'Other') {
                ratingKey = 'income-1099-misc';
                priorityClass = 'priority-skip';
            }
            else if (src.type === '1099-INT') {
                ratingKey = 'other-interest';
                priorityClass = 'priority-verify';
            }
            const card = document.createElement('div');
            card.className = `calc-card input-panel ${priorityClass}`;
            card.id = `income-source-card-${src.id}`;
            card.style.position = 'relative';
            card.innerHTML = `
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.5rem; flex-wrap: wrap; gap: 0.4rem;">
          <div style="display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap;">
            <select class="w2-input" id="select-income-type-${src.id}" style="padding: 0.25rem 0.5rem; width: auto;">
              <option value="1099-NEC" ${src.type === '1099-NEC' ? 'selected' : ''}>Form 1099-NEC (Freelance/Contract)</option>
              <option value="1099-DIV" ${src.type === '1099-DIV' ? 'selected' : ''}>Form 1099-DIV (Dividends)</option>
              <option value="1099-INT" ${src.type === '1099-INT' ? 'selected' : ''}>Form 1099-INT (Interest)</option>
              <option value="1099-R" ${src.type === '1099-R' ? 'selected' : ''}>Form 1099-R (IRA / 401k / Pension)</option>
              <option value="SSA-1099" ${src.type === 'SSA-1099' ? 'selected' : ''}>Form SSA-1099 (Social Security)</option>
              <option value="Schedule K-1" ${src.type === 'Schedule K-1' ? 'selected' : ''}>Schedule K-1 (Partnership / S-Corp)</option>
              <option value="1099-G" ${src.type === '1099-G' ? 'selected' : ''}>Form 1099-G (Unemployment / Refund)</option>
              <option value="W-2G" ${src.type === 'W-2G' ? 'selected' : ''}>Form W-2G (Gambling Winnings)</option>
              <option value="1099-MISC" ${src.type === '1099-MISC' ? 'selected' : ''}>Form 1099-MISC (Prizes/Other)</option>
              <option value="Other" ${src.type === 'Other' ? 'selected' : ''}>Other Taxable Income</option>
            </select>
            ${renderExplainToggleBtn(`drawer-explain-income-${src.id}`)}
            ${renderRatingPill(ratingKey)}
          </div>
          <button type="button" class="btn btn-sm" id="btn-del-income-${src.id}" title="Remove this income source">
            ✕
          </button>
        </div>

        <div style="display: flex; gap: 0.5rem; margin-bottom: 0.5rem;">
          <input type="text" class="w2-input" id="input-income-payer-${src.id}" value="${src.payer}" placeholder="Payer / Client Name" style="flex: 2; text-align: left;">
          <select class="w2-input" id="select-income-state-${src.id}" style="flex: 1;" title="State where this income was earned">
            <option value="">Default (Home State)</option>
            ${US_STATES.map(s => `<option value="${s.code}" ${src.state === s.code ? 'selected' : ''}>${s.code} - ${s.name}</option>`).join('')}
          </select>
          <select class="w2-input" id="select-income-owner-${src.id}" style="flex: 1;" title="Whose form this is (used on a joint return for self-employment tax)">
            <option value="taxpayer" ${src.owner !== 'spouse' ? 'selected' : ''}>Taxpayer's form</option>
            <option value="spouse" ${src.owner === 'spouse' ? 'selected' : ''}>Spouse's form</option>
          </select>
        </div>

        <div class="w2-input-wrapper">
          <span class="currency-symbol">$</span>
          <input type="number" step="any" class="w2-input" id="input-income-source-${src.id}" value="${src.amount}" placeholder="0">
        </div>
        ${src.type === '1099-DIV' ? `
        <div style="display: flex; align-items: center; gap: 0.5rem; margin-top: 0.5rem;">
          <label for="input-income-qdiv-${src.id}" style="font-size: 0.85rem; color: var(--text-secondary); white-space: nowrap;">Box 1b Qualified Dividends ($):</label>
          <div class="w2-input-wrapper" style="flex: 1;">
            <span class="currency-symbol">$</span>
            <input type="number" step="any" class="w2-input" id="input-income-qdiv-${src.id}" value="${src.qualifiedDividends || 0}" placeholder="0">
          </div>
        </div>
        ` : ''}
        ${src.type === '1099-INT' ? `
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 0.5rem; margin-top: 0.5rem;">
          <div>
            <label for="input-income-accrued-${src.id}" class="input-sublabel">Accrued Interest Paid ($)</label>
            <div class="w2-input-wrapper">
              <span class="currency-symbol">$</span>
              <input type="number" step="any" class="w2-input" id="input-income-accrued-${src.id}" value="${src.accruedInterestPaid || 0}" placeholder="0">
            </div>
          </div>
          <div>
            <label for="input-income-taxexempt-${src.id}" class="input-sublabel">Box 8 Tax-Exempt Int ($)</label>
            <div class="w2-input-wrapper">
              <span class="currency-symbol">$</span>
              <input type="number" step="any" class="w2-input" id="input-income-taxexempt-${src.id}" value="${src.taxExemptInterest || 0}" placeholder="0">
            </div>
          </div>
        </div>
        ` : ''}
        ${src.type === '1099-R' ? `
        <div style="display: flex; align-items: center; gap: 0.5rem; margin-top: 0.5rem;">
          <label style="font-size: 0.85rem; color: var(--text-secondary); display: flex; align-items: center; gap: 0.35rem; cursor: pointer;">
            <input type="checkbox" id="input-income-penalty-${src.id}" ${src.earlyDistributionPenalty ? 'checked' : ''}>
            Subject to 10% Early Withdrawal Penalty (Form 5329, Code 1)
          </label>
        </div>
        ` : ''}
        <div style="display: flex; align-items: center; gap: 0.5rem; margin-top: 0.5rem;">
          <label for="input-income-fedwh-${src.id}" style="font-size: 0.85rem; color: var(--text-secondary); white-space: nowrap;">Box 4 Federal Tax Withheld ($):</label>
          <div class="w2-input-wrapper" style="flex: 1;">
            <span class="currency-symbol">$</span>
            <input type="number" step="any" class="w2-input" id="input-income-fedwh-${src.id}" value="${src.federalTaxWithheld || 0}" placeholder="0">
          </div>
        </div>
        <div class="input-card-hint">
          Reported on Form 1040 and feeds into Gross Income and State Sourced Income.
        </div>
        ${renderFieldExplanationDrawer(ratingKey, `drawer-explain-income-${src.id}`)}
      `;
            container.appendChild(card);
            const typeSelect = card.querySelector(`#select-income-type-${src.id}`);
            if (typeSelect) {
                typeSelect.addEventListener('change', (e) => {
                    src.type = e.target.value;
                    this.renderIncomeSources();
                    this.recalculateAndRender();
                });
            }
            const ownerSelect = card.querySelector(`#select-income-owner-${src.id}`);
            if (ownerSelect) {
                ownerSelect.addEventListener('change', (e) => {
                    src.owner = e.target.value === 'spouse' ? 'spouse' : 'taxpayer';
                    this.recalculateAndRender();
                });
            }
            const stateSelect = card.querySelector(`#select-income-state-${src.id}`);
            if (stateSelect) {
                stateSelect.addEventListener('change', (e) => {
                    src.state = e.target.value || undefined;
                    this.recalculateAndRender();
                });
            }
            const payerInput = card.querySelector(`#input-income-payer-${src.id}`);
            if (payerInput) {
                payerInput.addEventListener('input', (e) => {
                    src.payer = e.target.value;
                    this.updateTableOfContents();
                });
            }
            const amtInput = card.querySelector(`#input-income-source-${src.id}`);
            if (amtInput) {
                amtInput.addEventListener('input', (e) => {
                    src.amount = Number(e.target.value) || 0;
                    this.recalculateAndRender();
                });
                amtInput.addEventListener('focus', () => this.arrowEngine?.setActiveSource(`input-income-source-${src.id}`));
                amtInput.addEventListener('blur', () => this.arrowEngine?.clearActive());
                amtInput.addEventListener('mouseenter', () => this.arrowEngine?.setActiveSource(`input-income-source-${src.id}`));
                amtInput.addEventListener('mouseleave', () => this.arrowEngine?.clearActive());
            }
            const qdivInput = card.querySelector(`#input-income-qdiv-${src.id}`);
            if (qdivInput) {
                qdivInput.addEventListener('input', (e) => {
                    src.qualifiedDividends = Number(e.target.value) || 0;
                    this.recalculateAndRender();
                });
            }
            const accruedInput = card.querySelector(`#input-income-accrued-${src.id}`);
            if (accruedInput) {
                accruedInput.addEventListener('input', (e) => {
                    src.accruedInterestPaid = Number(e.target.value) || 0;
                    this.recalculateAndRender();
                });
            }
            const taxExemptInput = card.querySelector(`#input-income-taxexempt-${src.id}`);
            if (taxExemptInput) {
                taxExemptInput.addEventListener('input', (e) => {
                    src.taxExemptInterest = Number(e.target.value) || 0;
                    this.recalculateAndRender();
                });
            }
            const penaltyChk = card.querySelector(`#input-income-penalty-${src.id}`);
            if (penaltyChk) {
                penaltyChk.addEventListener('change', (e) => {
                    src.earlyDistributionPenalty = e.target.checked;
                    this.recalculateAndRender();
                });
            }
            const fedWhInput = card.querySelector(`#input-income-fedwh-${src.id}`);
            if (fedWhInput) {
                fedWhInput.addEventListener('input', (e) => {
                    src.federalTaxWithheld = Number(e.target.value) || 0;
                    this.recalculateAndRender();
                });
            }
            const delBtn = card.querySelector(`#btn-del-income-${src.id}`);
            if (delBtn) {
                delBtn.addEventListener('click', () => {
                    this.removeIncomeSource(src.id);
                });
            }
        });
    }
    loadPreset(presetName) {
        // Reset collapse overrides and optional state fields before applying preset
        this.collapseState = { cards: {}, sections: {} };
        this.saveCollapseState();
        delete this.state.residentLocality;
        delete this.state.residentSchoolDistrict;
        this.state.otherIncome.sources = [];
        this.state.otherIncome.capitalGains = { shortTerm: 0, longTerm: 0, collectiblesGain: 0, unrecaptured1250Gain: 0 };
        this.state.otherIncome.scheduleCExpenses = 0;
        this.state.otherIncome.scheduleERental = {
            grossRents: 0,
            expenses: 0,
            depreciation: 0,
            propertyState: ''
        };
        this.state.adjustments = { studentLoan: 0, ira: 0, hsa: 0, educatorExpenses: 0, seRetirement: 0, seHealthInsurance: 0, alimonyPaid: 0 };
        this.state.additionalDeductions = { qualifiedTips: 0, qualifiedOvertime: 0, carLoanInterest: 0, seniorCount: 0 };
        this.state.dependents = {
            childrenCount: 0,
            otherDependentsCount: 0,
            age65OrBlindCount: 0,
            childCareExpenses: 0,
            educationExpensesAotc: 0,
            educationExpensesLlc: 0,
            foreignTaxCredit: 0,
            cleanEnergyCredit: 0,
            estimatedTaxPayments: 0
        };
        this.state.itemizedDeductions = {
            medicalExpenses: 0,
            realEstateTax: 0,
            mortgageInterest: 0,
            charity: 0,
            gamblingLosses: 0
        };
        this.state.deductionMethod = 'auto';
        if (presetName === 'nyc-dc-investor') {
            this.state.filingStatus = 'single';
            this.state.residentState = 'NY';
            this.state.residentLocality = 'NYC';
            this.state.w2s = [
                {
                    id: 0,
                    employer: 'Midtown FinTech Corp (NYC - Job 1)',
                    ein: '13-4012980',
                    box1: 95000,
                    box2: 15200,
                    box3: 95000,
                    box4: 5890,
                    box5: 95000,
                    box6: 1377.50,
                    states: [{
                            id: 0,
                            state: 'NY',
                            stateId: 'NY-4012980',
                            stateWages: 95000,
                            stateTaxWithheld: 5130,
                            localWages: 95000,
                            localTaxWithheld: 3420,
                            localityName: 'NYC'
                        }]
                },
                {
                    id: 1,
                    employer: 'Hudson River AI Labs (NYC - Job 2)',
                    ein: '13-8841205',
                    box1: 115000,
                    box2: 19550,
                    box3: 115000,
                    box4: 7130,
                    box5: 115000,
                    box6: 1667.50,
                    states: [{
                            id: 1,
                            state: 'NY',
                            stateId: 'NY-8841205',
                            stateWages: 115000,
                            stateTaxWithheld: 6440,
                            localWages: 115000,
                            localTaxWithheld: 4190,
                            localityName: 'NYC'
                        }]
                }
            ];
            this.state.otherIncome.interest = 1850;
            this.state.otherIncome.sources = [
                {
                    id: 1,
                    type: '1099-INT',
                    payer: 'Fidelity Bond Account (Accrued Interest)',
                    amount: 1420,
                    accruedInterestPaid: 220,
                    state: 'NY'
                },
                {
                    id: 2,
                    type: '1099-DIV',
                    payer: 'Vanguard Brokerage (Dividends Paid)',
                    amount: 3600,
                    qualifiedDividends: 3000,
                    state: 'NY'
                },
                {
                    id: 3,
                    type: '1099-DIV',
                    payer: 'Charles Schwab Portfolio (Dividends Paid)',
                    amount: 2150,
                    qualifiedDividends: 1800,
                    state: 'NY'
                }
            ];
            this.state.otherIncome.scheduleERental = {
                grossRents: 28000,
                expenses: 8200,
                depreciation: 5000,
                propertyState: 'DC'
            };
            this.state.otherIncome.capitalGains = {
                shortTerm: -2400,
                longTerm: 14500
            };
            this.state.adjustments = { studentLoan: 0, ira: 0, hsa: 2000 };
            this.state.dependents.childrenCount = 0;
            this.state.itemizedDeductions = {
                medicalExpenses: 0,
                realEstateTax: 4800,
                mortgageInterest: 11200,
                charity: 2500
            };
        }
        else if (presetName === 'single-75k') {
            this.state.filingStatus = 'single';
            this.state.residentState = 'CA';
            this.state.w2s = [{
                    id: 0,
                    employer: 'Northwind Tech Inc.',
                    ein: '12-3456789',
                    box1: 75000,
                    box2: 8900,
                    box3: 75000,
                    box4: 4650,
                    box5: 75000,
                    box6: 1087.50,
                    states: [{
                            id: 0,
                            state: 'CA',
                            stateId: 'CA-987654',
                            stateWages: 75000,
                            stateTaxWithheld: 3450,
                            localWages: 0,
                            localTaxWithheld: 0,
                            localityName: ''
                        }]
                }];
            this.state.otherIncome.interest = 0;
            this.state.adjustments = { studentLoan: 0, ira: 0, hsa: 0 };
            this.state.dependents.childrenCount = 0;
        }
        else if (presetName === 'multi-state-dual') {
            // Scenario with 2 jobs in 2 different states (e.g. California & New York)
            this.state.filingStatus = 'single';
            this.state.residentState = 'CA';
            this.state.w2s = [
                {
                    id: 0,
                    employer: 'Silicon Valley Labs (CA)',
                    ein: '94-1122334',
                    box1: 65000,
                    box2: 7400,
                    box3: 65000,
                    box4: 4030,
                    box5: 65000,
                    box6: 942.50,
                    states: [{
                            id: 0,
                            state: 'CA',
                            stateId: 'CA-112233',
                            stateWages: 65000,
                            stateTaxWithheld: 2980,
                            localWages: 0,
                            localTaxWithheld: 0,
                            localityName: ''
                        }]
                },
                {
                    id: 1,
                    employer: 'Empire State Media (NY)',
                    ein: '13-5566778',
                    box1: 45000,
                    box2: 5100,
                    box3: 45000,
                    box4: 2790,
                    box5: 45000,
                    box6: 652.50,
                    states: [{
                            id: 1,
                            state: 'NY',
                            stateId: 'NY-556677',
                            stateWages: 45000,
                            stateTaxWithheld: 2150,
                            localWages: 45000,
                            localTaxWithheld: 1450,
                            localityName: 'NYC'
                        }]
                }
            ];
            this.state.otherIncome.interest = 200;
            this.state.adjustments = { studentLoan: 0, ira: 0, hsa: 0 };
            this.state.dependents.childrenCount = 0;
        }
        else if (presetName === 'married-dual-140k') {
            this.state.filingStatus = 'married_joint';
            this.state.residentState = 'IL';
            this.state.w2s = [
                {
                    id: 0,
                    employer: 'TechCorp Solutions',
                    ein: '11-2233445',
                    box1: 82000,
                    box2: 9600,
                    box3: 82000,
                    box4: 5084,
                    box5: 82000,
                    box6: 1189,
                    states: [{
                            id: 0,
                            state: 'IL',
                            stateId: 'IL-112233',
                            stateWages: 82000,
                            stateTaxWithheld: 4059,
                            localWages: 0,
                            localTaxWithheld: 0,
                            localityName: ''
                        }]
                },
                {
                    id: 1,
                    employer: 'Metro Health Systems',
                    ein: '55-6677889',
                    box1: 58000,
                    box2: 6800,
                    box3: 58000,
                    box4: 3596,
                    box5: 58000,
                    box6: 841,
                    states: [{
                            id: 1,
                            state: 'WI',
                            stateId: 'WI-556677',
                            stateWages: 58000,
                            stateTaxWithheld: 2950,
                            localWages: 0,
                            localTaxWithheld: 0,
                            localityName: ''
                        }]
                }
            ];
            this.state.otherIncome.interest = 450;
            this.state.adjustments = { studentLoan: 0, ira: 0, hsa: 0 };
            this.state.dependents.childrenCount = 1;
        }
        else if (presetName === 'student-grad') {
            this.state.filingStatus = 'single';
            this.state.residentState = 'TX';
            this.state.w2s = [{
                    id: 0,
                    employer: 'Creative Design Studio',
                    ein: '33-4455667',
                    box1: 52000,
                    box2: 5400,
                    box3: 52000,
                    box4: 3224,
                    box5: 52000,
                    box6: 754,
                    states: [{
                            id: 0,
                            state: 'TX',
                            stateId: 'TX-NONE',
                            stateWages: 52000,
                            stateTaxWithheld: 0,
                            localWages: 0,
                            localTaxWithheld: 0,
                            localityName: ''
                        }]
                }];
            this.state.otherIncome.interest = 50;
            this.state.adjustments = { studentLoan: 1800, ira: 1000, hsa: 0 };
            this.state.dependents.childrenCount = 0;
        }
        else if (presetName === 'freelancer-solo401k') {
            this.state.filingStatus = 'single';
            this.state.residentState = 'CO';
            this.state.w2s = [];
            this.state.otherIncome.sources = [
                {
                    id: 1,
                    type: '1099-NEC',
                    payer: 'Acme Consulting Clients',
                    amount: 145000,
                    qualifiedDividends: 0,
                    federalTaxWithheld: 0,
                    state: 'CO'
                }
            ];
            this.state.otherIncome.scheduleCExpenses = 18500;
            this.state.otherIncome.interest = 620;
            this.state.adjustments.seRetirement = 22000;
            this.state.adjustments.seHealthInsurance = 7200;
            this.state.dependents.estimatedTaxPayments = 24000;
        }
        else if (presetName === 'retiree-ssa-pension') {
            this.state.filingStatus = 'married_joint';
            this.state.residentState = 'AZ';
            this.state.w2s = [];
            this.state.dependents.age65OrBlindCount = 2;
            this.state.otherIncome.interest = 3200;
            this.state.otherIncome.sources = [
                {
                    id: 1,
                    type: 'SSA-1099',
                    payer: 'Social Security Administration',
                    amount: 48000,
                    qualifiedDividends: 0,
                    federalTaxWithheld: 0,
                    state: 'AZ'
                },
                {
                    id: 2,
                    type: '1099-R',
                    payer: 'Fidelity Traditional IRA / Pension',
                    amount: 55000,
                    qualifiedDividends: 0,
                    federalTaxWithheld: 6000,
                    state: 'AZ'
                },
                {
                    id: 3,
                    type: '1099-DIV',
                    payer: 'Vanguard Retirement Income Fund',
                    amount: 8500,
                    qualifiedDividends: 6400,
                    federalTaxWithheld: 0,
                    state: 'AZ'
                }
            ];
        }
        else if (presetName === 'reciprocal-pa-nj') {
            this.state.filingStatus = 'single';
            this.state.residentState = 'PA';
            this.state.w2s = [{
                    id: 0,
                    employer: 'Camden Riverfront Corp (NJ)',
                    ein: '22-3344556',
                    box1: 92000,
                    box2: 11800,
                    box3: 92000,
                    box4: 5704,
                    box5: 92000,
                    box6: 1334,
                    states: [{
                            id: 0,
                            state: 'NJ',
                            stateId: 'NJ-998877',
                            stateWages: 92000,
                            stateTaxWithheld: 0,
                            localWages: 0,
                            localTaxWithheld: 0,
                            localityName: ''
                        }]
                }];
            this.state.otherIncome.interest = 350;
            this.state.adjustments = { studentLoan: 0, ira: 3000, hsa: 0 };
        }
        else if (presetName === 'blank') {
            this.state.filingStatus = 'single';
            this.state.residentState = 'CA';
            this.state.w2s = [{
                    id: 0,
                    employer: 'Employer Name',
                    ein: '00-0000000',
                    box1: 0,
                    box2: 0,
                    box3: 0,
                    box4: 0,
                    box5: 0,
                    box6: 0,
                    states: [{
                            id: 0,
                            state: 'CA',
                            stateId: '',
                            stateWages: 0,
                            stateTaxWithheld: 0,
                            localWages: 0,
                            localTaxWithheld: 0,
                            localityName: ''
                        }]
                }];
            this.state.otherIncome.interest = 0;
            this.state.adjustments = { studentLoan: 0, ira: 0, hsa: 0 };
            this.state.dependents.childrenCount = 0;
        }
        this.syncOpenPanelsWithState();
        this.renderW2Forms();
        this.renderFederalPanelSections();
        this.renderStateSections();
        this.syncAllDomInputs();
        this.recalculateAndRender();
    }
    renderYearBadges() {
        document.querySelectorAll('.current-tax-year-text').forEach(el => {
            el.textContent = String(this.state.year);
        });
    }
    renderStateOptions(selectedCode, shortDisplay = false) {
        return US_STATES.map(s => {
            const isSel = s.code === selectedCode ? 'selected' : '';
            if (shortDisplay) {
                return `<option value="${s.code}" ${isSel} title="${s.code} — ${s.name}">${s.code}</option>`;
            }
            const noTax = s.noIncomeTax ? ' (No Income Tax)' : '';
            return `<option value="${s.code}" ${isSel}>${s.code} — ${s.name}${noTax}</option>`;
        }).join('');
    }
    renderW2Forms() {
        const container = document.getElementById('w2-list-container');
        if (!container)
            return;
        container.innerHTML = '';
        this.state.w2s.forEach((w2, index) => {
            if (!w2.states || w2.states.length === 0) {
                w2.states = [{
                        id: 0,
                        state: this.state.residentState || 'CA',
                        stateId: '',
                        stateWages: w2.box1,
                        stateTaxWithheld: 0,
                        localWages: 0,
                        localTaxWithheld: 0,
                        localityName: ''
                    }];
            }
            const group = document.createElement('div');
            group.className = 'w2-employer-group';
            group.id = `w2-card-${w2.id}`;
            const stateW2CardsHtml = w2.states.map((st, sIdx) => `
        <div class="w2-literal-card state-w2-overlay-card" id="w2-${w2.id}-state-card-${st.id}">
          <div class="w2-literal-toolbar">
            <div class="toolbar-left">
              <span class="doc-badge" style="background: rgba(139, 92, 246, 0.25); border-color: rgba(139, 92, 246, 0.5);">State W-2 #${sIdx + 1}</span>
              <span class="w2-title">${w2.employer || 'Employer'} — ${st.state} State Copy</span>
            </div>
            <div class="toolbar-right">
              ${w2.states.length > 1 ? `
                <button type="button" class="btn btn-sm" style="color: #fca5a5; border-color: rgba(239,68,68,0.4); background: rgba(239,68,68,0.1); font-weight: 700; font-size: 0.8rem;" data-remove-state="${w2.id}:${st.id}">
                  ✕ Remove State W-2
                </button>
              ` : ''}
            </div>
          </div>

          <div class="w2-literal-scroll">
            <div class="w2-literal-container" id="w2-${w2.id}-state-${st.id}-doc-canvas">
              <div class="w2-overlay-box box-a">
                <input type="text" class="w2-overlay-input" value="${w2.employeeSsn || ''}" placeholder="***-**-1234" data-w2-field="employeeSsn" data-w2-id="${w2.id}">
              </div>
              <div class="w2-overlay-box box-b">
                <input type="text" class="w2-overlay-input" value="${w2.ein}" placeholder="00-0000000" data-w2-field="ein" data-w2-id="${w2.id}">
              </div>
              <div class="w2-overlay-box box-c">
                <textarea class="w2-overlay-textarea" data-w2-field="employer" data-w2-id="${w2.id}" placeholder="Employer Name, Address, City, State ZIP">${w2.employer}</textarea>
              </div>
              <div class="w2-overlay-box box-e">
                <input type="text" class="w2-overlay-input" placeholder="Employee Name" value="${w2.employeeName || ''}" data-w2-field="employeeName" data-w2-id="${w2.id}">
              </div>

              <!-- State Row 1: Boxes 15-20 for this State W-2 -->
              <div class="w2-overlay-box row1-box-15-state box-highlight-state" id="w2-${w2.id}-state-${st.id}-box15-state">
                <select class="w2-overlay-select" data-w2-id="${w2.id}" data-state-id="${st.id}" data-state-field="state" style="text-align: center; font-weight: 800;">
                  ${this.renderStateOptions(st.state, true)}
                </select>
              </div>
              <div class="w2-overlay-box row1-box-15-id">
                <input type="text" class="w2-overlay-input" value="${st.stateId}" placeholder="State ID No." data-w2-id="${w2.id}" data-state-id="${st.id}" data-state-field="stateId">
              </div>
              <div class="w2-overlay-box row1-box-16 box-highlight-state" id="w2-${w2.id}-state-${st.id}-box16-container">
                <div class="w2-overlay-input-wrap">
                  <span class="w2-overlay-curr">$</span>
                  <input type="number" step="any" class="w2-overlay-input num" id="w2-${w2.id}-state-${st.id}-box16" value="${st.stateWages}" placeholder="0" data-w2-id="${w2.id}" data-state-id="${st.id}" data-state-field="stateWages">
                </div>
              </div>
              <div class="w2-overlay-box row1-box-17 box-highlight-state" id="w2-${w2.id}-state-${st.id}-box17-container">
                <div class="w2-overlay-input-wrap">
                  <span class="w2-overlay-curr">$</span>
                  <input type="number" step="any" class="w2-overlay-input num" id="w2-${w2.id}-state-${st.id}-box17" value="${st.stateTaxWithheld}" placeholder="0" data-w2-id="${w2.id}" data-state-id="${st.id}" data-state-field="stateTaxWithheld">
                </div>
              </div>
              <div class="w2-overlay-box row1-box-18">
                <div class="w2-overlay-input-wrap">
                  <span class="w2-overlay-curr">$</span>
                  <input type="number" step="any" class="w2-overlay-input num" value="${st.localWages}" placeholder="0" data-w2-id="${w2.id}" data-state-id="${st.id}" data-state-field="localWages">
                </div>
              </div>
              <div class="w2-overlay-box row1-box-19">
                <div class="w2-overlay-input-wrap">
                  <span class="w2-overlay-curr">$</span>
                  <input type="number" step="any" class="w2-overlay-input num" value="${st.localTaxWithheld}" placeholder="0" data-w2-id="${w2.id}" data-state-id="${st.id}" data-state-field="localTaxWithheld">
                </div>
              </div>
              <div class="w2-overlay-box row1-box-20">
                <input type="text" class="w2-overlay-input" value="${st.localityName}" placeholder="Locality" data-w2-id="${w2.id}" data-state-id="${st.id}" data-state-field="localityName">
              </div>
            </div>
          </div>
        </div>
      `).join('');
            group.innerHTML = `
        <div class="w2-employer-header">
          <div class="w2-employer-title-wrap">
            <h3 style="margin: 0; font-size: 1.05rem; font-weight: 800; color: #0f172a;">
              Employer #${index + 1}: ${w2.employer || 'New Employer'}
            </h3>
            ${renderW2HeaderCircles()}
          </div>
          <div>
            ${this.state.w2s.length > 1 ? `
              <button type="button" class="btn btn-sm" style="color: #dc2626; border-color: #fecaca; background: #fef2f2; font-weight: 700;" data-remove-w2="${w2.id}">
                ✕ Remove Employer
              </button>
            ` : ''}
          </div>
        </div>

        <!-- Federal W-2 PDF Overlay -->
        <div class="w2-literal-card">
          <div class="w2-literal-toolbar">
            <div class="toolbar-left">
              <span class="doc-badge">Federal Form W-2</span>
              <span class="w2-title">${w2.employer || 'Employer'} — Federal Copy</span>
            </div>
            <div class="toolbar-right">
              <select class="w2-input" id="select-w2-owner-${w2.id}" data-w2-owner="${w2.id}" style="width: auto; padding: 0.2rem 0.5rem;" title="Whose W-2 this is (used on a joint return for the excess social security credit and self-employment tax)">
                <option value="taxpayer" ${w2.owner !== 'spouse' ? 'selected' : ''}>Taxpayer's W-2</option>
                <option value="spouse" ${w2.owner === 'spouse' ? 'selected' : ''}>Spouse's W-2</option>
              </select>
            </div>
          </div>

          <div class="w2-literal-scroll">
            <div class="w2-literal-container" id="w2-${w2.id}-doc-canvas">
              <!-- Box a: Employee's SSN (Editable) -->
              <div class="w2-overlay-box box-a">
                <input type="text" class="w2-overlay-input" value="${w2.employeeSsn || ''}" placeholder="***-**-1234" data-w2-field="employeeSsn" data-w2-id="${w2.id}">
              </div>

              <!-- Box b: Employer Identification Number (EIN) -->
              <div class="w2-overlay-box box-b">
                <input type="text" class="w2-overlay-input" value="${w2.ein}" data-w2-field="ein" data-w2-id="${w2.id}" placeholder="00-0000000">
              </div>

              <!-- Box c: Employer's name, address, and ZIP code -->
              <div class="w2-overlay-box box-c">
                <textarea class="w2-overlay-textarea" data-w2-field="employer" data-w2-id="${w2.id}" placeholder="Employer Name, Address, City, State ZIP">${w2.employer}</textarea>
              </div>

              <!-- Box d: Control number -->
              <div class="w2-overlay-box box-d">
                <input type="text" class="w2-overlay-input" placeholder="Control No." value="${w2.controlNumber || ''}" data-w2-field="controlNumber" data-w2-id="${w2.id}">
              </div>

              <!-- Box e: Employee's name -->
              <div class="w2-overlay-box box-e">
                <input type="text" class="w2-overlay-input" placeholder="Employee Name" value="${w2.employeeName || ''}" data-w2-field="employeeName" data-w2-id="${w2.id}">
              </div>

              <!-- Box f: Employee's address and ZIP code (multi-line to right of label) -->
              <div class="w2-overlay-box box-f">
                <textarea class="w2-overlay-textarea" placeholder="Employee Address&#10;City, State ZIP" data-w2-field="employeeAddress" data-w2-id="${w2.id}">${w2.employeeAddress || ''}</textarea>
              </div>

              <!-- Box 1: Wages, tips, other compensation -->
              <div class="w2-overlay-box box-1 box-highlight-wages" id="w2-${w2.id}-box1-container">
                <div class="w2-overlay-input-wrap">
                  <span class="w2-overlay-curr">$</span>
                  <input type="number" step="any" class="w2-overlay-input num" id="w2-${w2.id}-box1" value="${w2.box1}" placeholder="0">
                </div>
              </div>

              <!-- Box 2: Federal income tax withheld -->
              <div class="w2-overlay-box box-2 box-highlight-withholding" id="w2-${w2.id}-box2-container">
                <div class="w2-overlay-input-wrap">
                  <span class="w2-overlay-curr">$</span>
                  <input type="number" step="any" class="w2-overlay-input num" id="w2-${w2.id}-box2" value="${w2.box2}" placeholder="0">
                </div>
              </div>

              <!-- Box 3: Social security wages -->
              <div class="w2-overlay-box box-3 box-highlight-ss" id="w2-${w2.id}-box3-container">
                <div class="w2-overlay-input-wrap">
                  <span class="w2-overlay-curr">$</span>
                  <input type="number" step="any" class="w2-overlay-input num" id="w2-${w2.id}-box3" value="${w2.box3}" placeholder="0">
                </div>
              </div>

              <!-- Box 4: Social security tax withheld -->
              <div class="w2-overlay-box box-4 box-highlight-ss" id="w2-${w2.id}-box4-container">
                <div class="w2-overlay-input-wrap">
                  <span class="w2-overlay-curr">$</span>
                  <input type="number" step="any" class="w2-overlay-input num" id="w2-${w2.id}-box4" value="${w2.box4}" placeholder="0">
                </div>
              </div>

              <!-- Box 5: Medicare wages and tips -->
              <div class="w2-overlay-box box-5 box-highlight-medicare" id="w2-${w2.id}-box5-container">
                <div class="w2-overlay-input-wrap">
                  <span class="w2-overlay-curr">$</span>
                  <input type="number" step="any" class="w2-overlay-input num" id="w2-${w2.id}-box5" value="${w2.box5}" placeholder="0">
                </div>
              </div>

              <!-- Box 6: Medicare tax withheld -->
              <div class="w2-overlay-box box-6 box-highlight-medicare" id="w2-${w2.id}-box6-container">
                <div class="w2-overlay-input-wrap">
                  <span class="w2-overlay-curr">$</span>
                  <input type="number" step="any" class="w2-overlay-input num" id="w2-${w2.id}-box6" value="${w2.box6}" placeholder="0">
                </div>
              </div>

              <!-- Box 7: Social security tips -->
              <div class="w2-overlay-box box-7">
                <div class="w2-overlay-input-wrap">
                  <span class="w2-overlay-curr">$</span>
                  <input type="number" step="any" class="w2-overlay-input num" id="w2-${w2.id}-box7" value="${w2.box7 || ''}" placeholder="0" data-w2-field="box7" data-w2-id="${w2.id}">
                </div>
              </div>

              <!-- Box 8: Allocated tips -->
              <div class="w2-overlay-box box-8">
                <div class="w2-overlay-input-wrap">
                  <span class="w2-overlay-curr">$</span>
                  <input type="number" step="any" class="w2-overlay-input num" id="w2-${w2.id}-box8" value="${w2.box8 || ''}" placeholder="0" data-w2-field="box8" data-w2-id="${w2.id}">
                </div>
              </div>

              <!-- Box 10: Dependent care benefits -->
              <div class="w2-overlay-box box-10">
                <div class="w2-overlay-input-wrap">
                  <span class="w2-overlay-curr">$</span>
                  <input type="number" step="any" class="w2-overlay-input num" id="w2-${w2.id}-box10" value="${w2.box10 || ''}" placeholder="0" data-w2-field="box10" data-w2-id="${w2.id}">
                </div>
              </div>

              <!-- Box 11: Nonqualified plans -->
              <div class="w2-overlay-box box-11">
                <div class="w2-overlay-input-wrap">
                  <span class="w2-overlay-curr">$</span>
                  <input type="number" step="any" class="w2-overlay-input num" id="w2-${w2.id}-box11" value="${w2.box11 || ''}" placeholder="0" data-w2-field="box11" data-w2-id="${w2.id}">
                </div>
              </div>

              <!-- Box 12a-12d: Code & Amount -->
              <div class="w2-overlay-box box-12" id="w2-${w2.id}-box12-container">
                <div class="box-12-rows">
                  <div class="box-12-row">
                    <input type="text" class="w2-overlay-input box-12-code" value="${w2.box12aCode ?? w2.box12Code ?? ''}" placeholder="12a" data-w2-id="${w2.id}" data-w2-field="box12aCode">
                    <div class="w2-overlay-input-wrap box-12-amt-wrap">
                      <span class="w2-overlay-curr">$</span>
                      <input type="number" step="any" class="w2-overlay-input num" id="w2-${w2.id}-box12a-amt" value="${w2.box12aAmount ?? w2.box12Amount ?? ''}" placeholder="0" data-w2-id="${w2.id}" data-w2-field="box12aAmount">
                    </div>
                  </div>
                  <div class="box-12-row">
                    <input type="text" class="w2-overlay-input box-12-code" value="${w2.box12bCode || ''}" placeholder="12b" data-w2-id="${w2.id}" data-w2-field="box12bCode">
                    <div class="w2-overlay-input-wrap box-12-amt-wrap">
                      <span class="w2-overlay-curr">$</span>
                      <input type="number" step="any" class="w2-overlay-input num" id="w2-${w2.id}-box12b-amt" value="${w2.box12bAmount || ''}" placeholder="0" data-w2-id="${w2.id}" data-w2-field="box12bAmount">
                    </div>
                  </div>
                  <div class="box-12-row">
                    <input type="text" class="w2-overlay-input box-12-code" value="${w2.box12cCode || ''}" placeholder="12c" data-w2-id="${w2.id}" data-w2-field="box12cCode">
                    <div class="w2-overlay-input-wrap box-12-amt-wrap">
                      <span class="w2-overlay-curr">$</span>
                      <input type="number" step="any" class="w2-overlay-input num" id="w2-${w2.id}-box12c-amt" value="${w2.box12cAmount || ''}" placeholder="0" data-w2-id="${w2.id}" data-w2-field="box12cAmount">
                    </div>
                  </div>
                  <div class="box-12-row">
                    <input type="text" class="w2-overlay-input box-12-code" value="${w2.box12dCode || ''}" placeholder="12d" data-w2-id="${w2.id}" data-w2-field="box12dCode">
                    <div class="w2-overlay-input-wrap box-12-amt-wrap">
                      <span class="w2-overlay-curr">$</span>
                      <input type="number" step="any" class="w2-overlay-input num" id="w2-${w2.id}-box12d-amt" value="${w2.box12dAmount || ''}" placeholder="0" data-w2-id="${w2.id}" data-w2-field="box12dAmount">
                    </div>
                  </div>
                </div>
              </div>

              <!-- Box 13: Statutory employee, Retirement plan, Third-party sick pay -->
              <div class="w2-overlay-box box-13">
                <div class="box-13-checks">
                  <label class="box-13-check-label" title="Statutory employee">
                    <input type="checkbox" data-w2-field="box13Statutory" data-w2-id="${w2.id}" ${w2.box13Statutory ? 'checked' : ''}>
                  </label>
                  <label class="box-13-check-label" title="Retirement plan">
                    <input type="checkbox" data-w2-field="box13Retirement" data-w2-id="${w2.id}" ${w2.box13Retirement ? 'checked' : ''}>
                  </label>
                  <label class="box-13-check-label" title="Third-party sick pay">
                    <input type="checkbox" data-w2-field="box13ThirdPartySick" data-w2-id="${w2.id}" ${w2.box13ThirdPartySick ? 'checked' : ''}>
                  </label>
                </div>
              </div>

              <!-- Box 14: Other (14a + 14b split) -->
              <div class="w2-overlay-box box-14">
                <div class="box-14-rows">
                  <div class="box-14-row-a">
                    <input type="text" class="w2-overlay-input" placeholder="14 Other (e.g. CA SDI)" value="${w2.box14 || ''}" data-w2-field="box14" data-w2-id="${w2.id}">
                  </div>
                  <div class="box-14-row-b">
                    <input type="text" class="w2-overlay-input" placeholder="14b Left" value="${w2.box14bLeft || ''}" data-w2-field="box14bLeft" data-w2-id="${w2.id}">
                    <input type="text" class="w2-overlay-input" placeholder="14b Right" value="${w2.box14bRight || ''}" data-w2-field="box14bRight" data-w2-id="${w2.id}">
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        ${renderW2Box14Items(w2)}
        ${this.state.year >= 2025 ? renderW2ScheduleOneA(w2, this.state.year) : ''}

        <!-- State W-2 PDF Overlays -->
        ${stateW2CardsHtml}

        <!-- Option to add a State W-2 always below the last State W-2 for this employer -->
        <div class="w2-add-state-bar">
          <button type="button" class="btn btn-outline" data-add-state="${w2.id}">
            + Add State W-2
          </button>
          <span style="font-size: 0.8rem; color: #64748b;">
            ${w2.states.length} State W-2${w2.states.length === 1 ? '' : 's'} attached for this employer
          </span>
        </div>
      `;
            nameW2Fields(group);
            container.appendChild(group);
        });
        this.bindW2Events();
    }
    bindW2Events() {
        this.state.w2s.forEach(w2 => {
            // Click W-2 card to select & highlight its dependency arrows
            const fedCard = document.querySelector(`#w2-card-${w2.id} > .w2-literal-card`);
            if (fedCard) {
                fedCard.addEventListener('click', (e) => {
                    const target = e.target;
                    if (target.closest('button'))
                        return;
                    const fedIds = [`w2-${w2.id}-box1`, `w2-${w2.id}-box2`, `w2-${w2.id}-box3`, `w2-${w2.id}-box4`, `w2-${w2.id}-box5`, `w2-${w2.id}-box6`];
                    const curr = this.arrowEngine?.getSelectedNode();
                    if (curr === `w2-fed-${w2.id}` && !target.closest('input, select, textarea')) {
                        this.arrowEngine?.setSelectedNode(null);
                    }
                    else {
                        this.arrowEngine?.setSelectedNode(`w2-fed-${w2.id}`, fedIds);
                    }
                    document.querySelectorAll('.panel-selected').forEach(el => el.classList.remove('panel-selected'));
                    if (this.arrowEngine?.getSelectedNode() === `w2-fed-${w2.id}`) {
                        fedCard.classList.add('panel-selected');
                    }
                });
            }
            const bindTextProp = (field) => {
                document.querySelectorAll(`[data-w2-field="${String(field)}"][data-w2-id="${w2.id}"]`).forEach(el => {
                    el.addEventListener('input', (e) => {
                        w2[field] = e.target.value;
                        this.saveDraft();
                    });
                });
            };
            bindTextProp('employer');
            bindTextProp('ein');
            bindTextProp('employeeSsn');
            bindTextProp('controlNumber');
            bindTextProp('employeeName');
            bindTextProp('employeeAddress');
            // Box 12 codes and amounts, boxes 7 and 10 and the box 13 checkboxes change the return (WP-F4), so they recalculate.
            const card = document.getElementById(`w2-card-${w2.id}`);
            if (card)
                card.addEventListener('input', e => {
                    showOnOtherCopies(card, e.target);
                    const meanings = document.getElementById(`w2-${w2.id}-box12-meanings`);
                    if (meanings)
                        meanings.innerHTML = box12CodeMeanings(w2);
                });
            const bindCodeProp = (field) => {
                document.querySelectorAll(`[data-w2-field="${String(field)}"][data-w2-id="${w2.id}"]`).forEach(el => {
                    el.addEventListener('input', () => {
                        w2[field] = el.value.trim().toUpperCase();
                        this.recalculateAndRender();
                    });
                });
            };
            bindCodeProp('box12aCode');
            bindCodeProp('box12bCode');
            bindCodeProp('box12cCode');
            bindCodeProp('box12dCode');
            bindTextProp('box14');
            bindTextProp('box14bLeft');
            bindTextProp('box14bRight');
            const bindCheckProp = (field) => {
                document.querySelectorAll(`input[type="checkbox"][data-w2-field="${String(field)}"][data-w2-id="${w2.id}"]`).forEach(el => {
                    el.addEventListener('change', () => {
                        w2[field] = el.checked;
                        this.recalculateAndRender();
                    });
                });
            };
            document.querySelectorAll(`[data-w2-owner="${w2.id}"]`).forEach(el => {
                el.addEventListener('change', () => {
                    w2.owner = el.value === 'spouse' ? 'spouse' : 'taxpayer';
                    this.recalculateAndRender();
                });
            });
            bindCheckProp('box13Statutory');
            bindCheckProp('box13Retirement');
            bindCheckProp('box13ThirdPartySick');
            const bindNumProp = (field) => {
                document.querySelectorAll(`[data-w2-field="${String(field)}"][data-w2-id="${w2.id}"]`).forEach(el => {
                    el.addEventListener('input', (e) => {
                        w2[field] = Number(e.target.value) || 0;
                        this.recalculateAndRender();
                    });
                });
            };
            bindNumProp('box7');
            bindNumProp('box8');
            bindNumProp('box10');
            bindNumProp('box11');
            bindNumProp('box12aAmount');
            bindNumProp('box12bAmount');
            bindNumProp('box12cAmount');
            bindNumProp('box12dAmount');
            // Federal Box 1 - 6
            const bindW2Field = (boxNum, propName, fillsOtherBoxes = false) => {
                const inputId = `w2-${w2.id}-box${boxNum}`;
                const inputEl = document.getElementById(inputId);
                if (!inputEl)
                    return;
                inputEl.addEventListener('input', (e) => {
                    const val = Number(e.target.value) || 0;
                    const wagesBefore = w2.box1;
                    w2[propName] = val;
                    if (fillsOtherBoxes) {
                        fillBoxesThatFollowBox1(w2, wagesBefore, SCHEDULE_H_AMOUNTS[this.state.year].socialSecurityWageBase);
                        const show = (id, amount) => {
                            const box = document.getElementById(id);
                            if (box && Number(box.value) !== amount)
                                box.value = String(amount);
                        };
                        show(`w2-${w2.id}-box3`, w2.box3);
                        show(`w2-${w2.id}-box4`, w2.box4);
                        show(`w2-${w2.id}-box5`, w2.box5);
                        show(`w2-${w2.id}-box6`, w2.box6);
                        w2.states.forEach(st => show(`w2-${w2.id}-state-${st.id}-box16`, st.stateWages));
                    }
                    this.recalculateAndRender();
                });
            };
            bindW2Box14Items(w2, () => this.recalculateAndRender(), () => this.renderW2Forms());
            bindW2ScheduleOneA(w2, () => this.recalculateAndRender());
            bindW2Field(1, 'box1', true);
            bindW2Field(2, 'box2');
            bindW2Field(3, 'box3');
            bindW2Field(4, 'box4');
            bindW2Field(5, 'box5');
            bindW2Field(6, 'box6');
            // State Boxes 15-20 fields
            w2.states.forEach(st => {
                const stateCard = document.getElementById(`w2-${w2.id}-state-card-${st.id}`);
                if (stateCard) {
                    stateCard.addEventListener('click', (e) => {
                        const target = e.target;
                        if (target.closest('button'))
                            return;
                        const stIds = [`w2-${w2.id}-state-${st.id}-box16`, `w2-${w2.id}-state-${st.id}-box17`];
                        const cardKey = `w2-${w2.id}-state-card-${st.id}`;
                        const curr = this.arrowEngine?.getSelectedNode();
                        if (curr === cardKey && !target.closest('input, select')) {
                            this.arrowEngine?.setSelectedNode(null);
                        }
                        else {
                            this.arrowEngine?.setSelectedNode(cardKey, stIds);
                        }
                        document.querySelectorAll('.panel-selected').forEach(el => el.classList.remove('panel-selected'));
                        if (this.arrowEngine?.getSelectedNode() === cardKey) {
                            stateCard.classList.add('panel-selected');
                        }
                    });
                }
                const rowSelector = `[data-w2-id="${w2.id}"][data-state-id="${st.id}"]`;
                const stateSelect = document.querySelector(`select${rowSelector}[data-state-field="state"]`);
                if (stateSelect) {
                    stateSelect.addEventListener('change', (e) => {
                        st.state = e.target.value;
                        const stateObj = US_STATES.find(s => s.code === st.state);
                        if (stateObj?.noIncomeTax) {
                            st.stateTaxWithheld = 0;
                            const taxInp = document.getElementById(`w2-${w2.id}-state-${st.id}-box17`);
                            if (taxInp)
                                taxInp.value = '0';
                        }
                        this.recalculateAndRender();
                    });
                }
                const stateIdInp = document.querySelector(`input${rowSelector}[data-state-field="stateId"]`);
                if (stateIdInp) {
                    stateIdInp.addEventListener('input', (e) => {
                        st.stateId = e.target.value;
                        this.saveDraft();
                    });
                }
                const wagesInp = document.getElementById(`w2-${w2.id}-state-${st.id}-box16`);
                if (wagesInp) {
                    wagesInp.addEventListener('input', (e) => {
                        st.stateWages = Number(e.target.value) || 0;
                        this.recalculateAndRender();
                    });
                }
                const taxInp = document.getElementById(`w2-${w2.id}-state-${st.id}-box17`);
                if (taxInp) {
                    taxInp.addEventListener('input', (e) => {
                        st.stateTaxWithheld = Number(e.target.value) || 0;
                        this.recalculateAndRender();
                    });
                }
                const localWagesInp = document.querySelector(`input${rowSelector}[data-state-field="localWages"]`);
                if (localWagesInp) {
                    localWagesInp.addEventListener('input', (e) => {
                        st.localWages = Number(e.target.value) || 0;
                        this.recalculateAndRender();
                    });
                }
                const localTaxInp = document.querySelector(`input${rowSelector}[data-state-field="localTaxWithheld"]`);
                if (localTaxInp) {
                    localTaxInp.addEventListener('input', (e) => {
                        st.localTaxWithheld = Number(e.target.value) || 0;
                        this.recalculateAndRender();
                    });
                }
                const locNameInp = document.querySelector(`input${rowSelector}[data-state-field="localityName"]`);
                if (locNameInp) {
                    locNameInp.addEventListener('input', (e) => {
                        st.localityName = e.target.value;
                        this.saveDraft();
                    });
                }
            });
        });
        document.querySelectorAll('[data-remove-w2]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const idToRemove = parseInt(e.currentTarget.dataset.removeW2 || '', 10);
                this.removeW2(idToRemove);
            });
        });
        document.querySelectorAll('[data-add-state]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const w2Id = parseInt(e.currentTarget.dataset.addState || '', 10);
                this.addStateToW2(w2Id);
            });
        });
        document.querySelectorAll('[data-remove-state]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const [w2IdStr, stateIdStr] = (e.currentTarget.dataset.removeState || '').split(':');
                this.removeStateFromW2(parseInt(w2IdStr, 10), parseInt(stateIdStr, 10));
            });
        });
    }
    buildConnections(taxData) {
        const connections = [];
        // 1. W2 Box 1 (Wages) -> Total Wages Calc
        this.state.w2s.forEach(w => {
            connections.push({
                id: `conn-w2-${w.id}-box1-wages`,
                sourceId: `w2-${w.id}-box1`,
                targetId: 'calc-total-w2-wages',
                category: 'wages',
                label: `W-2 #${w.id + 1} Wages to Total Wages`
            });
        });
        // 2. Total Wages -> Gross Income
        connections.push({
            id: 'conn-wages-gross',
            sourceId: 'calc-total-w2-wages',
            targetId: 'calc-gross-income',
            category: 'wages',
            label: 'Total Wages to Gross Income'
        });
        // 3. Other Incomes -> Gross Income
        if (this.state.otherIncome.interest > 0) {
            connections.push({
                id: 'conn-interest-gross',
                sourceId: 'input-other-interest',
                targetId: 'calc-gross-income',
                category: 'wages',
                label: 'Interest to Gross Income'
            });
        }
        (this.state.otherIncome.sources || []).forEach(src => {
            if (src.amount > 0) {
                connections.push({
                    id: `conn-income-source-${src.id}-gross`,
                    sourceId: `input-income-source-${src.id}`,
                    targetId: 'calc-gross-income',
                    category: 'wages',
                    label: `${src.type} (${src.payer}) to Gross Income`
                });
            }
        });
        // 3b. Capital Gains -> Capital Gains Card & Gross Income
        const cap = this.state.otherIncome.capitalGains;
        if (cap && (cap.shortTerm !== 0 || cap.longTerm !== 0)) {
            connections.push({
                id: 'conn-capital-gains-st',
                sourceId: 'input-capital-gains-st',
                targetId: 'calc-capital-gains',
                category: 'capital',
                label: 'Short-Term Capital Gains'
            });
            connections.push({
                id: 'conn-capital-gains-lt',
                sourceId: 'input-capital-gains-lt',
                targetId: 'calc-capital-gains',
                category: 'capital',
                label: 'Long-Term Capital Gains'
            });
            connections.push({
                id: 'conn-capital-gains-gross',
                sourceId: 'calc-capital-gains',
                targetId: 'calc-gross-income',
                category: 'capital',
                label: 'Allowable Capital Gains/Loss'
            });
        }
        // 3c. Schedule C Freelance Expenses -> Gross Income
        const schedExp = this.state.otherIncome.scheduleCExpenses || 0;
        if (schedExp > 0) {
            connections.push({
                id: 'conn-1099-expenses-gross',
                sourceId: 'input-1099-nec-expenses',
                targetId: 'calc-gross-income',
                category: 'adjustments',
                label: 'Schedule C Expenses reduce Business Profit'
            });
        }
        // 3d. Schedule E Rental Real Estate -> Schedule E Card -> Gross Income & Property State
        const rental = this.state.otherIncome.scheduleERental;
        if (rental && (rental.grossRents > 0 || rental.expenses > 0 || rental.depreciation > 0)) {
            if (rental.grossRents > 0) {
                connections.push({
                    id: 'conn-rental-gross',
                    sourceId: 'input-rental-gross',
                    targetId: 'calc-schedule-e',
                    category: 'wages',
                    label: 'Gross Rents Received'
                });
            }
            if (rental.expenses > 0) {
                connections.push({
                    id: 'conn-rental-expenses',
                    sourceId: 'input-rental-expenses',
                    targetId: 'calc-schedule-e',
                    category: 'adjustments',
                    label: 'Rental Operating Expenses'
                });
            }
            if (rental.depreciation > 0) {
                connections.push({
                    id: 'conn-rental-depreciation',
                    sourceId: 'input-rental-depreciation',
                    targetId: 'calc-schedule-e',
                    category: 'adjustments',
                    label: 'MACRS Depreciation'
                });
            }
            connections.push({
                id: 'conn-schedule-e-gross',
                sourceId: 'calc-schedule-e',
                targetId: 'calc-gross-income',
                category: 'wages',
                label: 'Schedule E Net Rental Income to Gross Income'
            });
            if (rental.propertyState) {
                const propStateKey = rental.propertyState.toLowerCase();
                connections.push({
                    id: `conn-schedule-e-state-${propStateKey}`,
                    sourceId: 'calc-schedule-e',
                    targetId: `calc-state-${propStateKey}-card`,
                    category: 'state',
                    label: `Schedule E Net Rent (${rental.propertyState}) to ${rental.propertyState} Return`
                });
            }
        }
        // 4. Adjustments -> Total Adjustments
        connections.push({
            id: 'conn-adj-student-loan',
            sourceId: 'input-adj-student-loan',
            targetId: 'calc-total-adjustments',
            category: 'adjustments',
            label: 'Student Loan to Adjustments'
        });
        if (this.state.adjustments.ira > 0) {
            connections.push({
                id: 'conn-adj-ira',
                sourceId: 'input-adj-ira',
                targetId: 'calc-total-adjustments',
                category: 'adjustments',
                label: 'IRA Deduction to Adjustments'
            });
        }
        if (this.state.adjustments.hsa > 0) {
            connections.push({
                id: 'conn-adj-hsa',
                sourceId: 'input-adj-hsa',
                targetId: 'calc-total-adjustments',
                category: 'adjustments',
                label: 'HSA Form 8889 to Adjustments'
            });
        }
        // 5. Gross Income & Adjustments -> AGI
        connections.push({
            id: 'conn-gross-agi',
            sourceId: 'calc-gross-income',
            targetId: 'calc-agi',
            category: 'wages',
            label: 'Gross to AGI'
        });
        connections.push({
            id: 'conn-adj-agi',
            sourceId: 'calc-total-adjustments',
            targetId: 'calc-agi',
            category: 'adjustments',
            label: 'Adjustments to AGI'
        });
        // 5b. Schedule A Itemized Deductions Connections
        const itm = this.state.itemizedDeductions;
        if (itm && itm.medicalExpenses > 0) {
            connections.push({
                id: 'conn-itemized-medical',
                sourceId: 'input-itemized-medical',
                targetId: 'calc-itemized-deductions',
                category: 'itemized',
                label: 'Medical Expenses (>7.5% AGI)'
            });
        }
        if (itm && itm.realEstateTax > 0) {
            connections.push({
                id: 'conn-itemized-salt',
                sourceId: 'input-itemized-salt',
                targetId: 'calc-itemized-deductions',
                category: 'itemized',
                label: 'Real Estate Tax (SALT)'
            });
        }
        if (itm && itm.mortgageInterest > 0) {
            connections.push({
                id: 'conn-itemized-mortgage',
                sourceId: 'input-itemized-mortgage',
                targetId: 'calc-itemized-deductions',
                category: 'itemized',
                label: 'Mortgage Interest'
            });
        }
        if (itm && itm.charity > 0) {
            connections.push({
                id: 'conn-itemized-charity',
                sourceId: 'input-itemized-charity',
                targetId: 'calc-itemized-deductions',
                category: 'itemized',
                label: 'Charitable Donations'
            });
        }
        // 6-12. Derive calculation-to-calculation and contributor-to-calculation arrows directly from active CalcBlocks
        const inferCategory = (sourceId, targetId) => {
            if (sourceId.includes('box2') || sourceId.includes('withhold'))
                return 'withholding';
            if (sourceId.includes('box4') || sourceId.includes('ss'))
                return 'ss';
            if (sourceId.includes('box6') || sourceId.includes('medicare'))
                return 'medicare';
            if (sourceId.includes('credit'))
                return 'credits';
            if (sourceId.includes('itemized') || sourceId.includes('salt') || sourceId.includes('mortgage') || sourceId.includes('charity'))
                return 'itemized';
            if (sourceId.includes('filing-status') || sourceId.includes('deduction'))
                return 'status';
            if (sourceId.includes('capital') || sourceId.includes('stcg') || sourceId.includes('ltcg'))
                return 'capital';
            if (targetId === 'calc-tax-before-credits' || targetId === 'calc-other-taxes' || targetId === 'calc-final-verdict')
                return 'tax';
            return 'wages';
        };
        const showEmpty = Boolean(this.uiPrefs.showEmptyCalcBlocks);
        this.currentCalcBlocks
            .filter(b => b.hasImpact || showEmpty)
            .forEach(block => {
            (block.sourceIds || []).forEach(srcId => {
                connections.push({
                    id: `conn-block-${srcId}-to-${block.id}`,
                    sourceId: srcId,
                    targetId: block.id,
                    category: inferCategory(srcId, block.id),
                    label: `${srcId} to ${block.title}`
                });
            });
            Object.values(block.variables || {}).forEach(variable => {
                (variable.contributors || []).forEach(contrib => {
                    if (contrib.isSetUp && contrib.targetElementId && contrib.targetElementId !== block.id) {
                        connections.push({
                            id: `conn-var-${contrib.targetElementId}-to-${block.id}`,
                            sourceId: contrib.targetElementId,
                            targetId: block.id,
                            category: inferCategory(contrib.targetElementId, block.id),
                            label: contrib.label
                        });
                    }
                });
            });
        });
        // W-2 Box 2 (Federal Withholding) -> Federal Bottom Line (calc-final-verdict)
        this.state.w2s.forEach(w => {
            connections.push({
                id: `conn-w2-${w.id}-box2-verdict`,
                sourceId: `w2-${w.id}-box2`,
                targetId: 'calc-final-verdict',
                category: 'withholding',
                label: `W-2 #${w.id + 1} Box 2 Withheld to Federal Bottom Line`
            });
        });
        // Federal Bottom Line -> Unified Multi-Jurisdiction Final Summary
        connections.push({
            id: 'conn-verdict-unified',
            sourceId: 'calc-final-verdict',
            targetId: 'calc-unified-summary',
            category: 'tax',
            label: 'Federal Bottom Line to Final Summary'
        });
        // 13. State Tax Withholding & Wage Connections
        this.state.w2s.forEach(w => {
            (w.states || []).forEach(st => {
                const stateKey = (st.state || '').toLowerCase();
                connections.push({
                    id: `conn-w2-${w.id}-state-${st.id}-wages`,
                    sourceId: `w2-${w.id}-state-${st.id}-box16`,
                    targetId: `calc-state-${stateKey}-card`,
                    category: 'state',
                    label: `${st.state} State Sourced Wages (Box 16)`
                });
                connections.push({
                    id: `conn-w2-${w.id}-state-${st.id}-tax`,
                    sourceId: `w2-${w.id}-state-${st.id}-box17`,
                    targetId: `calc-state-${stateKey}-card`,
                    category: 'state',
                    label: `${st.state} State Tax Withheld (Box 17)`
                });
            });
        });
        (this.state.otherIncome.sources || []).forEach(src => {
            if (src.amount > 0 && src.state) {
                const stateKey = src.state.toLowerCase();
                connections.push({
                    id: `conn-income-source-${src.id}-state-${stateKey}`,
                    sourceId: `input-income-source-${src.id}`,
                    targetId: `calc-state-${stateKey}-card`,
                    category: 'state',
                    label: `${src.type} (${src.state}) to ${src.state} State Return`
                });
            }
        });
        // 14. Cross-State Double Taxation Shield (OSTC) Connections
        (taxData?.stateReturnsCalc || []).forEach((sr) => {
            const homeStateKey = sr.state.toLowerCase();
            (sr.creditedStates || []).forEach((c) => {
                const sourceStateKey = c.fromState.toLowerCase();
                connections.push({
                    id: `conn-ostc-${sourceStateKey}-to-${homeStateKey}`,
                    sourceId: `calc-state-${sourceStateKey}-card`,
                    targetId: `calc-state-${homeStateKey}-card`,
                    category: 'state_credit',
                    label: `${c.fromState} Tax Credited to ${sr.state}`
                });
            });
        });
        // 15. State Return Cards -> Final Tax Summary
        (taxData?.stateReturnsCalc || []).forEach((sr) => {
            const stateKey = sr.state.toLowerCase();
            connections.push({
                id: `conn-state-${stateKey}-to-unified`,
                sourceId: `calc-state-${stateKey}-card`,
                targetId: 'calc-unified-summary',
                category: 'state',
                label: `${sr.state} Return to Final Summary`
            });
        });
        // 15b. Local return cards -> Final Tax Summary (WP-L1)
        (taxData?.localReturnsCalc || []).forEach(lr => {
            const key = lr.id.toLowerCase();
            connections.push({
                id: `conn-local-${key}-to-unified`,
                sourceId: `calc-local-${key}-card`,
                targetId: 'calc-unified-summary',
                category: 'state',
                label: `${lr.name} to Final Summary`
            });
        });
        // 16. Automatic Panels & State CalcBlock sourceIds
        const allAutoPanels = [
            ...this.currentAutoPanels.federal,
            ...Object.values(this.currentAutoPanels.byState).flat()
        ];
        allAutoPanels.forEach(ap => {
            (ap.sourceIds || []).forEach(srcId => {
                connections.push({
                    id: `conn-auto-${srcId}-to-${ap.id}`,
                    sourceId: srcId,
                    targetId: ap.id,
                    category: ap.state ? 'state' : (ap.section === 'credits' ? 'credits' : 'adjustments'),
                    label: `${srcId} to ${ap.title}`
                });
            });
        });
        this.currentStateCalcBlocks.forEach(sb => {
            (sb.sourceIds || []).forEach(srcId => {
                connections.push({
                    id: `conn-stblock-${srcId}-to-${sb.id}`,
                    sourceId: srcId,
                    targetId: sb.id,
                    category: srcId.includes('ostc') ? 'state_credit' : 'state',
                    label: `${srcId} to ${sb.title}`
                });
            });
        });
        const seenPairs = new Set();
        return connections.filter(conn => {
            const key = `${conn.sourceId}-->${conn.targetId}`;
            if (seenPairs.has(key))
                return false;
            seenPairs.add(key);
            return true;
        });
    }
    /**
     * WP-L1: the "city or county on December 31" select of the Primary State panel, shown when the resident state has
     * local modules (its localities, plus "somewhere else"). WP-L2: a long list (more than SELECT_LIMIT) is a searchable
     * input instead, and a state whose modules ask for the school district (Ohio) shows that second answer.
     */
    renderResidentLocality() {
        const group = document.getElementById('resident-locality-group');
        const select = document.getElementById('select-resident-locality');
        const input = document.getElementById('input-resident-locality');
        if (!group || !select)
            return;
        const code = (this.state.residentState || 'CA').toUpperCase();
        this.renderResidentSchoolDistrict(code);
        // The residency periods' searchable inputs share the datalists: refresh them once a state's table has loaded.
        new Set((this.state.residencyPeriods || []).map(p => (p.state || '').toUpperCase()).filter(Boolean)).forEach(st => {
            const sdList = schoolDistrictsOf(st)?.list;
            if (sdList)
                ensureDatalist(datalistId(st, 'sd'), sdList);
            const locList = localitiesOf(st);
            if (locList.length > SELECT_LIMIT)
                ensureDatalist(datalistId(st, 'loc'), locList);
        });
        const localities = localitiesOf(code);
        group.hidden = localities.length === 0;
        if (!localities.length) {
            select.innerHTML = '';
            return;
        }
        const label = group.querySelector('label');
        const current = this.state.residentLocality || '';
        if (input && localities.length > SELECT_LIMIT) {
            select.hidden = true;
            input.hidden = false;
            if (label)
                label.htmlFor = input.id;
            const id = datalistId(code, 'loc');
            ensureDatalist(id, localities);
            input.setAttribute('list', id);
            if (document.activeElement !== input)
                input.value = displayOf(current, localities);
            return;
        }
        select.hidden = false;
        if (input)
            input.hidden = true;
        if (label)
            label.htmlFor = select.id;
        const stName = US_STATES.find(s => s.code === code)?.name || code;
        select.innerHTML = [`<option value="">Choose where you lived…</option>`]
            .concat(localities.map(l => `<option value="${l.code}">${l.name}</option>`))
            .concat([`<option value="OTHER">Somewhere else in ${stName}</option>`]).join('');
        select.value = localities.some(l => l.code === current) || current === 'OTHER' ? current : '';
    }
    /** WP-L2: the "school district on December 31" input, for states whose local modules ask for it (Ohio). */
    renderResidentSchoolDistrict(code) {
        const group = document.getElementById('resident-school-district-group');
        const input = document.getElementById('input-resident-school-district');
        const label = document.getElementById('label-resident-school-district');
        if (!group || !input)
            return;
        const sd = schoolDistrictsOf(code);
        group.hidden = !sd;
        if (!sd)
            return;
        if (label)
            label.textContent = sd.label;
        const id = datalistId(code, 'sd');
        ensureDatalist(id, sd.list);
        input.setAttribute('list', id);
        if (document.activeElement !== input)
            input.value = displayOf(this.state.residentSchoolDistrict, sd.list);
    }
    recalculateAndRender() {
        // WP-L1: rate tables of the states in play load on demand; once loaded, figure again.
        void ensureRateTables(this.state).then(loaded => {
            if (!loaded)
                return;
            // The same inputs give another result now that the tables are here.
            this.figuredReturn = null;
            renderResidencyPeriods(this.state);
            this.recalculateAndRender();
        });
        this.renderResidentLocality();
        saveChoicesShownInStatePanels(this.state.statePanels || []);
        let taxData;
        try {
            taxData = calculateTaxes(this.state);
        }
        catch (error) {
            // Keep what was entered and say so, rather than stop with old results on the screen and the entry lost.
            console.error('The return could not be figured:', error);
            this.saveDraft();
            const statusText = document.getElementById('storage-status-text');
            if (statusText)
                statusText.textContent = 'Saved, but the return could not be figured with the last entry. The results below are from before it.';
            return;
        }
        this.statesWithReturn = (taxData.stateReturnsCalc || []).map(sr => sr.state.toUpperCase());
        renderHouseholdResults(this.state, taxData);
        renderIncomeAssignments(this.state, taxData);
        this.currentAutoPanels = buildAutoPanels(this.state, taxData);
        this.renderFederalAutoPanels();
        this.renderCalculationBlocks(taxData);
        this.renderTaxBrackets(taxData.taxBeforeCreditsCalc.brackets);
        const bracketsCard = document.getElementById('calc-tax-brackets-card');
        if (bracketsCard) {
            const showBrackets = taxData.taxableIncomeCalc.result > 0 || Boolean(this.uiPrefs.showEmptyCalcBlocks);
            bracketsCard.style.display = showBrackets ? '' : 'none';
        }
        // Render Dynamic State Sections (with State Calculations) & Final Tax Summary Table
        this.renderStateSections(taxData);
        this.renderUnifiedSummary(taxData);
        const connections = this.buildConnections(taxData);
        if (this.arrowEngine) {
            this.arrowEngine.setConnections(connections);
        }
        this.updateTableOfContents();
        this.bindRatingPillEvents();
        this.saveDraft();
        this.refreshFederalPanelsSoon();
    }
    renderStateReturns(taxData) {
        const container = document.getElementById('container-state-returns');
        if (!container)
            return;
        container.innerHTML = '';
        const stateReturns = taxData.stateReturnsCalc || [];
        stateReturns.forEach(sr => {
            const card = document.createElement('div');
            card.className = 'calc-card state-return-card output-panel';
            const cardId = `calc-state-${sr.state.toLowerCase()}-card`;
            card.id = cardId;
            const isRes = sr.residentStatus === 'resident';
            const statusBadge = isRes
                ? '<span class="state-status-badge badge-resident">Resident Return</span>'
                : sr.residentStatus === 'part_year'
                    ? `<span class="state-status-badge badge-resident" title="${sr.residencyLabel || ''}">Part-Year Resident Return</span>`
                    : '<span class="state-status-badge badge-nonresident">Nonresident Return</span>';
            let extraBadge = '';
            if (sr.creditForOtherStates > 0) {
                extraBadge = `<span class="state-status-badge badge-shield" id="calc-state-${sr.state.toLowerCase()}-ostc" title="Credit for Taxes Paid to Other States">OSTC Credit Applied</span>`;
            }
            else if (sr.reciprocityExemption) {
                extraBadge = `<span class="state-status-badge badge-reciprocal">Reciprocal Exemption</span>`;
            }
            else if (!sr.hasIncomeTax) {
                extraBadge = `<span class="state-status-badge badge-no-tax">0% Wage Tax State</span>`;
            }
            else if (sr.noWageTaxLabel) {
                extraBadge = `<span class="state-status-badge badge-no-tax">No wage tax • ${sr.noWageTaxLabel}</span>`;
            }
            card.innerHTML = `
        <div class="calc-card-header">
          <div>
            <div style="display: flex; align-items: center; gap: 0.5rem; margin-bottom: 0.25rem; flex-wrap: wrap;">
              <span class="step-indicator">State Return • ${sr.state}</span>
              ${statusBadge}
              ${extraBadge}
            </div>
            <h3 class="calc-card-title">${sr.stateName}: ${sr.formName}</h3>
          </div>
          <div style="display: flex; align-items: center; gap: 0.4rem; flex-wrap: wrap;">
            <span class="irs-line-tag">${sr.formName}</span>
            <button type="button" class="btn-minimize-card" data-card-toggle="${cardId}" aria-expanded="true">Minimize ▴</button>
          </div>
        </div>

        <div class="card-collapsible-body">
          <div class="formula-box">
            <div class="formula-row">
              <span class="formula-badge general">General Formula</span>
              <span class="formula-math formula-general">${sr.generalFormula}</span>
            </div>
            <div class="formula-row" id="calc-state-${sr.state.toLowerCase()}-liability">
              <span class="formula-badge plugged">With Your Numbers</span>
              <span class="formula-math plugged-highlight formula-plugged">${sr.pluggedFormula}</span>
            </div>
          </div>

          ${sr.reciprocityNote ? `
            <div class="state-note-box">
              <strong>Reciprocity Note:</strong> ${sr.reciprocityNote}
            </div>
          ` : ''}
        </div>
      `;
            const toggleBtn = card.querySelector(`[data-card-toggle="${cardId}"]`);
            if (toggleBtn) {
                toggleBtn.addEventListener('click', () => this.toggleCardCollapse(cardId));
            }
            if (Object.prototype.hasOwnProperty.call(this.collapseState.cards, cardId)) {
                this.setCardCollapsed(card, Boolean(this.collapseState.cards[cardId]));
            }
            card.addEventListener('mouseenter', () => this.arrowEngine?.setActiveTarget(cardId));
            card.addEventListener('mouseleave', () => this.arrowEngine?.clearActive());
            container.appendChild(card);
        });
    }
    renderUnifiedSummary(taxData) {
        const card = document.getElementById('calc-unified-summary');
        if (!card)
            return;
        const pluggedEl = document.getElementById('unified-formula-plugged');
        const tbody = document.getElementById('unified-ledger-tbody');
        const u = taxData.unifiedSummaryCalc;
        if (!u)
            return;
        if (pluggedEl) {
            pluggedEl.textContent = u.pluggedFormula;
        }
        if (tbody) {
            tbody.innerHTML = '';
            let totalTaxLiability = 0;
            let totalWithholding = 0;
            u.lines.forEach(line => {
                totalTaxLiability += line.taxLiability;
                totalWithholding += line.withholding;
                const tr = document.createElement('tr');
                const isRef = line.netOutcome >= 0;
                const outcomeColor = isRef ? 'val-refund' : 'val-owed';
                const outcomeFormatted = `${isRef ? '+' : '-'}${formatCurrencyExact(Math.abs(line.netOutcome))}`;
                tr.innerHTML = `
          <td><strong>${line.jurisdiction}</strong></td>
          <td>${line.formName}</td>
          <td class="num-col">${formatCurrencyExact(line.taxLiability)}</td>
          <td class="num-col">${formatCurrencyExact(line.withholding)}</td>
          <td class="${outcomeColor}">${outcomeFormatted} (${isRef ? 'Refund' : 'Owed'})</td>
          <td>${line.badge ? line.badge.replace(/\s*\([^)]*\)/g, '') : 'Standard Filing'}</td>
        `;
                tbody.appendChild(tr);
            });
            // Combined Total row
            const totalTr = document.createElement('tr');
            totalTr.className = 'total-row';
            const grandRef = u.isGrandTotalRefund;
            totalTr.innerHTML = `
        <td><strong>${(taxData.localReturnsCalc || []).length ? 'Total (Federal + States + Local)' : 'Total (Federal + All States)'}</strong></td>
        <td>All Returns</td>
        <td class="num-col"><strong>${formatCurrencyExact(totalTaxLiability)}</strong></td>
        <td class="num-col"><strong>${formatCurrencyExact(totalWithholding)}</strong></td>
        <td class="${grandRef ? 'val-refund' : 'val-owed'}"><strong>${grandRef ? '+' : '-'}${formatCurrencyExact(u.result)} (${grandRef ? 'Net Refund' : 'Net Owed'})</strong></td>
        <td><strong>${grandRef ? 'Combined Refund' : 'Combined Balance Due'}</strong></td>
      `;
            tbody.appendChild(totalTr);
        }
    }
    renderTaxBrackets(brackets) {
        const tbody = document.getElementById('tax-brackets-tbody');
        if (!tbody)
            return;
        tbody.innerHTML = '';
        brackets.forEach(b => {
            const isTaxed = b.taxableAmount > 0;
            const tr = document.createElement('tr');
            if (isTaxed)
                tr.className = 'active-bracket';
            tr.innerHTML = `
        <td><strong>${b.ratePercent}</strong></td>
        <td>${b.range}</td>
        <td>${formatCurrency(b.taxableAmount)}</td>
        <td>${b.formula}</td>
      `;
            tbody.appendChild(tr);
        });
    }
    updateTableOfContents() {
        const listContainer = document.getElementById('toc-w2-list');
        const counterEl = document.getElementById('toc-w2-count');
        if (listContainer) {
            listContainer.innerHTML = '';
            if (counterEl) {
                counterEl.textContent = `${this.state.w2s.length} ${this.state.w2s.length === 1 ? 'W-2' : 'W-2s'}`;
            }
            this.state.w2s.forEach((w2, index) => {
                const link = document.createElement('a');
                link.className = 'toc-link is-w2';
                link.href = `#w2-card-${w2.id}`;
                link.dataset.tocTarget = `w2-card-${w2.id}`;
                const statesLabel = (w2.states && w2.states.length > 0)
                    ? w2.states.map(s => s.state).join('/')
                    : 'Federal';
                const empName = w2.employer ? (w2.employer.length > 13 ? w2.employer.substring(0, 13) + '…' : w2.employer) : `W-2 #${index + 1}`;
                link.innerHTML = `
          <span style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
            W-2 #${index + 1}: ${empName}
          </span>
          <span class="toc-badge">${statesLabel}</span>
        `;
                link.addEventListener('click', (e) => {
                    e.preventDefault();
                    const target = document.getElementById(`w2-card-${w2.id}`);
                    if (target) {
                        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
                        target.classList.add('flash-highlight');
                        setTimeout(() => target.classList.remove('flash-highlight'), 1200);
                    }
                });
                listContainer.appendChild(link);
            });
        }
        // Dynamic State Sections in Table of Contents
        const stateListContainer = document.getElementById('toc-state-list');
        if (stateListContainer) {
            stateListContainer.innerHTML = '';
            const stateSubsections = [
                { cat: 'other-income', title: 'Other Income' },
                { cat: 'adjustments', title: 'Adjustments' },
                { cat: 'credits', title: 'Credits' },
                { cat: 'itemized', title: 'Itemized Deductions' },
                { cat: 'calculations', title: 'Calculations' }
            ];
            this.getActiveStateCodes().forEach(code => {
                const stObj = US_STATES.find(s => s.code === code);
                const stateName = stObj ? stObj.name : code;
                const headerLink = document.createElement('a');
                headerLink.className = 'toc-link';
                headerLink.style.fontWeight = '700';
                headerLink.style.marginTop = '0.35rem';
                headerLink.href = `#state-group-${code.toLowerCase()}`;
                headerLink.dataset.tocTarget = `state-group-${code.toLowerCase()}`;
                headerLink.innerHTML = `<span>${stateName}</span><span class="toc-badge">${code}</span>`;
                stateListContainer.appendChild(headerLink);
                stateSubsections.forEach(sub => {
                    const targetId = `state-${code.toLowerCase()}-${sub.cat}`;
                    const subLink = document.createElement('a');
                    subLink.className = 'toc-link';
                    subLink.style.paddingLeft = '1.25rem';
                    subLink.style.fontSize = '0.8rem';
                    subLink.href = `#${targetId}`;
                    subLink.dataset.tocTarget = targetId;
                    subLink.innerHTML = `<span>${stateName} ${sub.title}</span>`;
                    stateListContainer.appendChild(subLink);
                });
            });
        }
        this.bindTocScrollspy();
    }
    bindTocScrollspy() {
        document.querySelectorAll('.toc-link:not(.is-w2)').forEach(link => {
            link.onclick = (e) => {
                e.preventDefault();
                const targetId = link.dataset.tocTarget;
                if (targetId) {
                    const target = document.getElementById(targetId);
                    if (target) {
                        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
                        target.classList.add('flash-highlight');
                        setTimeout(() => target.classList.remove('flash-highlight'), 1200);
                    }
                }
            };
        });
        if (!this.scrollspyAttached) {
            this.scrollspyAttached = true;
            window.addEventListener('scroll', () => {
                const links = document.querySelectorAll('.toc-link');
                const scrollPos = window.scrollY + 200;
                let currentActive = null;
                for (const link of Array.from(links)) {
                    const targetId = link.dataset.tocTarget;
                    if (targetId) {
                        const el = document.getElementById(targetId);
                        if (el) {
                            const top = el.offsetTop;
                            const height = el.offsetHeight;
                            if (scrollPos >= top && scrollPos < top + height + 70) {
                                currentActive = link;
                            }
                        }
                    }
                }
                if (currentActive) {
                    links.forEach(l => l.classList.remove('active'));
                    currentActive.classList.add('active');
                }
            }, { passive: true });
        }
    }
    /* --------------------------------------------------------------------------
       Top Menu Bar (Data, Edit, Settings, Templates, Drafts) & Delete All Modal
       -------------------------------------------------------------------------- */
    bindMenuBarEvents() {
        // Toggle dropdown menus
        document.querySelectorAll('.menu-dropdown > .menu-bar-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const wrap = btn.closest('.menu-dropdown');
                if (!wrap)
                    return;
                const wasOpen = wrap.classList.contains('open');
                document.querySelectorAll('.menu-dropdown.open, .add-panel-dropdown-wrap.open').forEach(el => el.classList.remove('open'));
                if (!wasOpen) {
                    wrap.classList.add('open');
                }
            });
        });
        // Close menus when clicking outside
        document.addEventListener('click', (e) => {
            const target = e.target;
            if (!target.closest('.menu-dropdown') && !target.closest('.add-panel-dropdown-wrap')) {
                document.querySelectorAll('.menu-dropdown.open, .add-panel-dropdown-wrap.open').forEach(el => el.classList.remove('open'));
            }
            if (!target.closest('#var-breakdown-popover') && !target.closest('.formula-var')) {
                const pop = document.getElementById('var-breakdown-popover');
                if (pop)
                    pop.hidden = true;
            }
        });
        const closeAllMenus = () => {
            document.querySelectorAll('.menu-dropdown.open').forEach(el => el.classList.remove('open'));
        };
        // Data menu
        document.getElementById('menu-data-import')?.addEventListener('click', () => {
            closeAllMenus();
            document.getElementById('input-import-draft')?.click();
        });
        document.getElementById('menu-data-export')?.addEventListener('click', () => {
            closeAllMenus();
            this.exportDraft();
        });
        document.getElementById('menu-data-json-io')?.addEventListener('click', () => {
            closeAllMenus();
            this.openJsonIoModal();
        });
        // Delete All Data Modal (requires typing "Yes")
        const deleteModal = document.getElementById('delete-data-modal-overlay');
        const confirmInput = document.getElementById('input-confirm-delete-all');
        const confirmBtn = document.getElementById('btn-confirm-delete-all');
        const openDeleteModal = () => {
            closeAllMenus();
            if (confirmInput)
                confirmInput.value = '';
            if (confirmBtn)
                confirmBtn.disabled = true;
            deleteModal?.classList.add('open');
            confirmInput?.focus();
        };
        const closeDeleteModal = () => {
            deleteModal?.classList.remove('open');
        };
        document.getElementById('menu-data-delete-all')?.addEventListener('click', openDeleteModal);
        document.getElementById('btn-close-delete-data-modal')?.addEventListener('click', closeDeleteModal);
        document.getElementById('btn-cancel-delete-all')?.addEventListener('click', closeDeleteModal);
        deleteModal?.addEventListener('click', (e) => {
            if (e.target === deleteModal)
                closeDeleteModal();
        });
        confirmInput?.addEventListener('input', () => {
            if (confirmBtn) {
                confirmBtn.disabled = confirmInput.value.trim() !== 'Yes';
            }
        });
        confirmBtn?.addEventListener('click', () => {
            if (confirmInput?.value.trim() === 'Yes') {
                this.deleteAllDataConfirmed();
                closeDeleteModal();
            }
        });
        // Edit menu
        document.getElementById('menu-edit-add-w2')?.addEventListener('click', () => {
            closeAllMenus();
            this.addW2();
        });
        const expandSection = (section) => {
            closeAllMenus();
            if (!this.uiPrefs.openPanels)
                this.uiPrefs.openPanels = {};
            PANEL_CATALOG.filter(p => p.section === section).forEach(p => {
                if (p.sourceType) {
                    const exists = (this.state.otherIncome.sources || []).some(s => s.type === p.sourceType);
                    if (!exists) {
                        this.addIncomeSourceOfType(p.sourceType, false);
                    }
                }
                this.uiPrefs.openPanels[p.key] = true;
            });
            this.saveUiPrefs();
            this.renderFederalPanelSections();
            this.recalculateAndRender();
        };
        document.getElementById('menu-edit-expand-income')?.addEventListener('click', () => expandSection('other-income'));
        document.getElementById('menu-edit-expand-adjustments')?.addEventListener('click', () => expandSection('adjustments'));
        document.getElementById('menu-edit-expand-credits')?.addEventListener('click', () => expandSection('credits'));
        document.getElementById('menu-edit-expand-itemized')?.addEventListener('click', () => expandSection('itemized'));
        document.getElementById('menu-edit-collapse-empty')?.addEventListener('click', () => {
            closeAllMenus();
            this.uiPrefs.openPanels = {};
            this.syncOpenPanelsWithState();
            this.saveUiPrefs();
            this.renderFederalPanelSections();
            this.recalculateAndRender();
        });
        // Settings menu
        const currentArrowMode = this.uiPrefs.arrowDisplayMode || 'always';
        document.querySelectorAll('input[name="arrow-mode"]').forEach(radio => {
            radio.checked = radio.value === currentArrowMode;
            radio.addEventListener('change', () => {
                if (radio.checked) {
                    const mode = radio.value;
                    this.uiPrefs.arrowDisplayMode = mode;
                    this.state.showAllArrows = mode === 'always';
                    this.saveUiPrefs();
                    this.arrowEngine?.setDisplayMode(mode);
                }
            });
        });
        const showEmptyChk = document.getElementById('setting-show-empty-calcs');
        if (showEmptyChk) {
            showEmptyChk.checked = Boolean(this.uiPrefs.showEmptyCalcBlocks);
            showEmptyChk.addEventListener('change', () => {
                this.uiPrefs.showEmptyCalcBlocks = showEmptyChk.checked;
                this.saveUiPrefs();
                this.recalculateAndRender();
            });
        }
        // Templates menu items close menu on click (preset handler in bindGlobalEvents loads it)
        document.querySelectorAll('.menu-dropdown [data-preset]').forEach(btn => {
            btn.addEventListener('click', () => closeAllMenus());
        });
        // Resident state change also updates State Sections
        document.getElementById('select-resident-state')?.addEventListener('change', () => {
            this.renderStateSections();
        });
    }
    /* --------------------------------------------------------------------------
       Dynamic Federal Panel Sections (Other Income, Adjustments, Credits, Itemized)
       -------------------------------------------------------------------------- */
    syncOpenPanelsWithState() {
        if (!this.uiPrefs.openPanels) {
            this.uiPrefs.openPanels = { '1099-int': true };
        }
        const open = this.uiPrefs.openPanels;
        const ensure = (key, cond) => {
            if (cond)
                open[key] = true;
        };
        ensure('1099-int', (Number(this.state.otherIncome?.interest) || 0) !== 0);
        ensure('schedule-c-expenses', (Number(this.state.otherIncome?.scheduleCExpenses) || 0) !== 0);
        ensure('capital-gains', Boolean((Number(this.state.otherIncome?.capitalGains?.shortTerm) || 0) !== 0 ||
            (Number(this.state.otherIncome?.capitalGains?.longTerm) || 0) !== 0 ||
            (Number(this.state.otherIncome?.capitalGains?.collectiblesGain) || 0) !== 0 ||
            (Number(this.state.otherIncome?.capitalGains?.unrecaptured1250Gain) || 0) !== 0));
        ensure('schedule-f-farms', (this.state.otherIncome?.scheduleFFarms || []).length > 0);
        ensure('form-461-business-loss-limit', hasForm461Facts(this.state.otherIncome?.form461Facts));
        ensure('form-172-net-operating-losses', enteredNetOperatingLosses(this.state.otherIncome?.netOperatingLosses).length > 0 || hasForm172Facts(this.state.otherIncome?.form172Facts));
        ensure('form-4972-lump-sum', enteredLumpSums(this.state.otherIncome?.lumpSumDistributions).length > 0);
        ensure('form-982-canceled-debt', enteredCanceledDebts(this.state.otherIncome?.canceledDebts).length > 0);
        ensure('schedule-j-farm-income-averaging', hasScheduleJFacts(this.state.otherIncome?.scheduleJFacts) || (this.state.otherIncome?.scheduleJFacts?.baseYears || []).some(b => b.taxableIncome !== undefined));
        ensure('form-8815-savings-bonds', hasSavingsBondFacts(this.state.otherIncome?.savingsBondFacts));
        ensure('form-4797-business-property-sales', (this.state.otherIncome?.form4797Sales || []).length > 0 || hasForm4797Facts(this.state.otherIncome?.form4797Facts));
        ensure('itemized-casualty', (this.state.otherIncome?.casualtyProperties || []).length > 0);
        ensure('form-4562-depreciation', (this.state.otherIncome?.depreciableAssets || []).length > 0 || (this.state.otherIncome?.amortizedCosts || []).length > 0 || (Number(this.state.otherIncome?.form4562Facts?.section179Carryover) || 0) > 0);
        ensure('schedule-e-rental', Boolean((this.state.otherIncome?.rentalProperties || []).length > 0 ||
            (Number(this.state.otherIncome?.scheduleERental?.grossRents) || 0) !== 0 ||
            (Number(this.state.otherIncome?.scheduleERental?.expenses) || 0) !== 0 ||
            (Number(this.state.otherIncome?.scheduleERental?.depreciation) || 0) !== 0));
        (this.state.otherIncome?.sources || []).forEach(src => {
            const entry = PANEL_CATALOG.find(p => p.sourceType === src.type);
            if (entry)
                open[entry.key] = true;
        });
        // Lists added by WP-F4: open their panels when they hold anything.
        ensure('capital-gains', (this.state.otherIncome?.capitalSales || []).length > 0
            || (this.state.otherIncome?.capitalGainsFromOtherForms || []).length > 0
            || (Number(this.state.otherIncome?.partnershipInterestUnrecaptured1250Gain) || 0) !== 0
            || (Number(this.state.otherIncome?.capitalGains?.shortTermCarryover) || 0) !== 0
            || (Number(this.state.otherIncome?.capitalGains?.longTermCarryover) || 0) !== 0);
        ensure('schedule-c-expenses', (this.state.otherIncome?.scheduleCBusinesses || []).length + (this.state.otherIncome?.homesUsedForBusiness || []).length > 0);
        ensure('ssa-lump-sum', (this.state.otherIncome?.socialSecurityLumpSums || []).length > 0);
        ensure('prior-year-deductions', Boolean(this.state.otherIncome?.priorYearDeductions) || (Number(this.state.otherIncome?.otherItemizedRecoveries) || 0) !== 0 || (this.state.otherIncome?.earlierYearDeductionRecoveries || []).length > 0);
        ensure('itemized-mortgage', (this.state.itemizedDeductions?.form1098s || []).length > 0);
        ensure('adj-student-loan', (Number(this.state.adjustments?.studentLoan) || 0) !== 0);
        ensure('adj-ira', (Number(this.state.adjustments?.ira) || 0) !== 0 || (this.state.adjustments?.iraContributions || []).length > 0 || (this.state.adjustments?.form8606Facts || []).length > 0);
        ensure('adj-hsa', (Number(this.state.adjustments?.hsa) || 0) !== 0 || (this.state.adjustments?.hsaAccounts || []).length > 0 || (this.state.adjustments?.hsaDistributions || []).length > 0);
        ensure('adj-archer-msa', (this.state.adjustments?.archerMsaAccounts || []).length > 0 || (this.state.adjustments?.msaDistributions || []).length > 0 || (this.state.adjustments?.longTermCarePayments || []).length > 0);
        ensure('adj-employee-business-expenses', enteredEmployeeBusinessExpenses(this.state.adjustments?.employeeBusinessExpenseForms).length > 0);
        ensure('adj-military-moving', (Number(this.state.adjustments?.militaryMoving) || 0) > 0 || !!this.state.adjustments?.movingExpenseForm);
        ensure('adj-educator', (Number(this.state.adjustments?.educatorExpenses) || 0) !== 0
            || Object.values(this.state.adjustments?.educatorExpensesByPerson || {}).some(v => (Number(v) || 0) !== 0));
        ensure('adj-se-retirement', (Number(this.state.adjustments?.seRetirement) || 0) !== 0 || (this.state.adjustments?.seRetirementPlans || []).length > 0);
        ensure('adj-se-health', (Number(this.state.adjustments?.seHealthInsurance) || 0) !== 0 || (Number(this.state.adjustments?.seHealthInsuranceSCorpMedicareWages) || 0) !== 0 || (this.state.adjustments?.selfEmployedHealthPlans || []).length > 0);
        ensure('adj-alimony', (Number(this.state.adjustments?.alimonyPaid) || 0) !== 0 || (this.state.adjustments?.alimonyPaidAgreements || []).length > 0);
        ensure('alimony-received', (Number(this.state.otherIncome?.alimonyReceived) || 0) !== 0 || (this.state.otherIncome?.alimonyReceivedAgreements || []).length > 0);
        ensure('sch1-other-income-lines', (this.state.otherIncome?.otherIncomeItems || []).length > 0);
        ensure('wage-lines-1b-1h', (this.state.otherIncome?.wageLineItems || []).length > 0
            || (this.state.otherIncome?.sources || []).some(isCorrectiveDistribution)
            || [this.state.taxpayer, this.state.spouse].some(p => !!p?.electiveDeferralFacts && Object.values(p.electiveDeferralFacts).some(v => !!v)));
        // W-2 box 8 allocated tips belong on line 1c unless records show less (Form 4137).
        ensure('wages-form-8919', (this.state.otherIncome?.uncollectedTaxWageFirms || []).length > 0);
        ensure('unreported-tips-4137', (Number(this.state.otherIncome?.unreportedTipsSpouse) || 0) > 0
            || (this.state.otherIncome?.tipEmployers || []).length > 0
            || (this.state.w2s || []).some(w => (Number(w.box8) || 0) > 0));
        ensure('medicaid-waiver', [this.state.taxpayer, this.state.spouse].some(p => Object.values(p?.medicaidWaiverPayments || {}).some(v => Boolean(v))));
        ensure('sched-h-household', (this.state.dependents?.householdEmployees || []).length > 0);
        ensure('cred-elderly-sched-r', Object.values(this.state.dependents?.scheduleRFacts || {}).some(v => v !== undefined && v !== null && v !== ''));
        ensure('tax-form-8814', (this.state.dependents?.form8814Children || []).length > 0);
        ensure('tax-form-8615', Object.values(this.state.dependents?.form8615Facts || {}).some(v => v !== undefined && v !== ''));
        ensure('sched3-other-credits', Object.values(this.state.dependents?.scheduleThreeOtherCredits || {}).some(v => Boolean(v)));
        ensure('sched2-other-taxes', Object.values(this.state.dependents?.scheduleTwoOtherTaxes || {}).some(v => Boolean(v)) || (this.state.dependents?.form5329Facts || []).length > 0);
        ensure('cred-ptc-8962', (Number(this.state.dependents?.excessAdvancePremiumTaxCreditRepayment) || 0) > 0 || (this.state.dependents?.marketplaceStatements || []).length > 0);
        ensure('sch1-other-adjustments', (this.state.adjustments?.otherAdjustmentItems || []).length > 0);
        ensure('s1a-tips', (Number(this.state.additionalDeductions?.qualifiedTips) || 0) > 0
            || this.state.w2s.some(w => !!w.tippedOccupationCodes) || (this.state.otherIncome?.sources || []).some(x => (Number(x.qualifiedTips) || 0) > 0));
        ensure('s1a-overtime', (Number(this.state.additionalDeductions?.qualifiedOvertime) || 0) > 0
            || this.state.w2s.some(w => (Number(w.overtimeAmount) || 0) > 0) || (this.state.otherIncome?.sources || []).some(x => (Number(x.qualifiedOvertime) || 0) > 0));
        ensure('s1a-car-loan', (Number(this.state.additionalDeductions?.carLoanInterest) || 0) > 0 || (this.state.additionalDeductions?.vehicleLoans || []).length > 0);
        ensure('s1a-seniors', (Number(this.state.additionalDeductions?.seniorCount) || 0) > 0);
        ensure('cred-children', (Number(this.state.dependents?.childrenCount) || 0) > 0);
        ensure('cred-other-dependents', (Number(this.state.dependents?.otherDependentsCount) || 0) > 0);
        ensure('cred-age-blind', (Number(this.state.dependents?.age65OrBlindCount) || 0) > 0);
        ensure('cred-child-care', (Number(this.state.dependents?.childCareExpenses) || 0) > 0 || (Number(this.state.dependents?.priorYearCareExpenses?.paidThisYear) || 0) > 0);
        ensure('cred-aotc', (Number(this.state.dependents?.educationExpensesAotc) || 0) > 0 || (this.state.dependents?.educationStudents || []).length > 0);
        ensure('cred-llc', (Number(this.state.dependents?.educationExpensesLlc) || 0) > 0);
        ensure('cred-foreign-tax', (Number(this.state.dependents?.foreignTaxCredit) || 0) > 0 || (this.state.dependents?.form1116IncomeRows || []).length > 0
            || (this.state.dependents?.foreignTaxCarryovers || []).length > 0 || Object.values(this.state.dependents?.form1116Facts || {}).some(v => Boolean(v)));
        ensure('cred-clean-energy', (Number(this.state.dependents?.cleanEnergyCredit) || 0) > 0 || (Number(this.state.dependents?.residentialCleanEnergyCredit) || 0) > 0
            || Object.values(this.state.dependents?.form5695Facts || {}).some(v => Boolean(v)) || (this.state.dependents?.cleanVehicles || []).length > 0);
        ensure('cred-adoption', (Number(this.state.dependents?.adoptionCredit) || 0) > 0 || (this.state.dependents?.adoptionChildren || []).length > 0 || (Number(this.state.dependents?.adoptionCreditCarryforward) || 0) > 0 || (this.state.dependents?.adoptionCreditCarryforwardRows || []).length > 0);
        ensure('cred-payment-plan', hasPaymentPlanFacts(this.state.dependents?.paymentPlanFacts));
        ensure('cred-refund-deposit', hasRefundDepositFacts(this.state.dependents?.refundDepositFacts));
        ensure('cred-injured-spouse', hasInjuredSpouseFacts(this.state.dependents?.injuredSpouseFacts));
        ensure('cred-amended-return', hasAmendedReturnFacts(this.state.dependents?.amendedReturnFacts));
        ensure('cred-extension-request', hasExtensionRequestFacts(this.state.dependents?.extensionRequestFacts));
        ensure('cred-next-year-estimated-tax', hasNextYearEstimatedTaxFacts(this.state.dependents?.nextYearEstimatedTaxFacts));
        ensure('cred-estimated-payments', (Number(this.state.dependents?.estimatedTaxPayments) || 0) > 0 || (this.state.dependents?.estimatedTaxPaymentRows || []).length > 0 || Boolean(this.state.priorYearReturn?.totalTax) || (Number(this.state.dependents?.otherFormsWithholding) || 0) > 0 || (Number(this.state.dependents?.overpaymentAppliedToNextYearEstimatedTax) || 0) > 0);
        ensure('itemized-medical', (Number(this.state.itemizedDeductions?.medicalExpenses) || 0) > 0);
        ensure('itemized-real-estate', (Number(this.state.itemizedDeductions?.realEstateTax) || 0) > 0);
        ensure('itemized-mortgage', (Number(this.state.itemizedDeductions?.mortgageInterest) || 0) > 0);
        ensure('itemized-charity', (Number(this.state.itemizedDeductions?.charity) || 0) > 0);
        ensure('itemized-gambling-losses', (Number(this.state.itemizedDeductions?.gamblingLosses) || 0) > 0);
    }
    addIncomeSourceOfType(type, rerender = true) {
        if (!this.state.otherIncome.sources)
            this.state.otherIncome.sources = [];
        const newId = this.incomeSourceCounter++;
        const newSrc = {
            id: newId,
            type,
            payer: '',
            amount: 0,
            state: this.state.residentState || 'CA'
        };
        this.state.otherIncome.sources.push(newSrc);
        if (rerender) {
            this.renderFederalPanelSections();
            this.recalculateAndRender();
        }
        return newSrc;
    }
    /** A loan or an improvement keeps no link to a home or rental that is gone: a new one may get its number. */
    forgetRemovedProperty(keyOfProperty) {
        (this.state.itemizedDeductions?.form1098s || []).filter(oneLoanOnHome => oneLoanOnHome.propertySecuringLoan === keyOfProperty).forEach(oneLoanOnHome => { delete oneLoanOnHome.propertySecuringLoan; });
        if (keyOfProperty.startsWith('home:'))
            (this.state.otherIncome.depreciableAssets || []).filter(assetRow => assetRow.usedIn === keyOfProperty).forEach(assetRow => { assetRow.usedIn = ''; });
    }
    renderFederalPanelSections() {
        moveHomeFactsToHomeList(this.state.otherIncome, rowOfTheBusiness => (this.state.filingStatus === 'married_joint' && rowOfTheBusiness.owner === 'spouse' ? 'spouse' : 'taxpayer'));
        const sections = [
            { cat: 'other-income', gridId: 'grid-federal-other-income' },
            { cat: 'adjustments', gridId: 'grid-federal-adjustments' },
            { cat: 'credits', gridId: 'grid-federal-credits' },
            { cat: 'itemized', gridId: 'grid-federal-itemized' }
        ];
        const openMap = this.uiPrefs.openPanels || { '1099-int': true };
        this.federalPanelDrawers.clear();
        const addPanel = (grid, drawPanel) => {
            const panel = drawPanel();
            this.federalPanelDrawers.set(panel.id, drawPanel);
            this.federalPanelHtmlWhenDrawn.set(panel, panel.innerHTML);
            grid.appendChild(panel);
        };
        sections.forEach(({ cat, gridId }) => {
            // 1. Populate Add Panel Dropdown
            const wrap = document.querySelector(`.add-panel-dropdown-wrap[data-panel-dropdown="${cat}"]`);
            if (wrap) {
                const btn = wrap.querySelector('.add-panel-dropdown-btn');
                const menu = wrap.querySelector('.add-panel-dropdown-menu');
                if (btn && !btn.dataset.bound) {
                    btn.dataset.bound = 'true';
                    btn.addEventListener('click', (e) => {
                        e.stopPropagation();
                        const wasOpen = wrap.classList.contains('open');
                        document.querySelectorAll('.menu-dropdown.open, .add-panel-dropdown-wrap.open').forEach(el => el.classList.remove('open'));
                        if (!wasOpen)
                            wrap.classList.add('open');
                    });
                }
                if (menu) {
                    menu.innerHTML = '';
                    PANEL_CATALOG.filter(p => p.section === cat).forEach(entry => {
                        const row = document.createElement('button');
                        row.type = 'button';
                        row.className = 'add-panel-option-row';
                        row.innerHTML = `
              <div>
                <span class="add-panel-option-name">${entry.title}</span>
                <span class="add-panel-option-sub">${entry.officialTitle}</span>
              </div>
              ${renderRatingCircles(entry.ratingKey)}
            `;
                        row.addEventListener('click', () => {
                            wrap.classList.remove('open');
                            if (!this.uiPrefs.openPanels)
                                this.uiPrefs.openPanels = {};
                            this.uiPrefs.openPanels[entry.key] = true;
                            if (entry.sourceType) {
                                this.addIncomeSourceOfType(entry.sourceType, false);
                            }
                            this.saveUiPrefs();
                            this.renderFederalPanelSections();
                            this.recalculateAndRender();
                        });
                        menu.appendChild(row);
                    });
                }
            }
            // 2. Render Open Panels in this Section's Grid
            const grid = document.getElementById(gridId);
            if (!grid)
                return;
            grid.innerHTML = '';
            const entries = PANEL_CATALOG.filter(p => p.section === cat);
            let renderedCount = 0;
            entries.forEach(entry => {
                if (!openMap[entry.key])
                    return;
                if (entry.sourceType) {
                    const matchingSources = (this.state.otherIncome.sources || []).filter(s => s.type === entry.sourceType);
                    if (matchingSources.length === 0) {
                        // If opened without a source yet, create one
                        const created = this.addIncomeSourceOfType(entry.sourceType, false);
                        matchingSources.push(created);
                    }
                    matchingSources.forEach(src => {
                        renderedCount++;
                        addPanel(grid, () => this.createSourcePanelElement(entry, src));
                    });
                }
                else {
                    renderedCount++;
                    addPanel(grid, () => this.createSingleFieldPanelElement(entry));
                }
            });
            if (renderedCount === 0) {
                const emptyHint = document.createElement('div');
                emptyHint.style.cssText = 'grid-column: 1 / -1; padding: 0.85rem 1rem; border: 1px dashed #cbd5e1; border-radius: 8px; color: #64748b; font-size: 0.85rem; background: #f8fafc;';
                emptyHint.textContent = 'No panels added in this section yet. Use the dropdown above to add items that apply to you.';
                grid.appendChild(emptyHint);
            }
        });
        this.bindDynamicPanelEvents();
    }
    /** Form 1040-X column A from the saved draft of the original return. */
    copyOriginalReturnAmounts() {
        var _a;
        const draftId = document.getElementById('select-original-return-draft')?.value;
        const draft = this.draftsStore.drafts.find(d => d.id === draftId);
        if (!draft)
            return;
        const amounts = calculateTaxes(draft.state).returnAmountsForForm1040X;
        if (!amounts)
            return;
        const facts = ((_a = this.state.dependents).amendedReturnFacts ?? (_a.amendedReturnFacts = {}));
        facts.isAmendedReturn = true;
        facts.originalReturn = originalAmountsOfReturn(amounts);
        this.recalculateAndRender();
        this.renderFederalPanelSections();
    }
    /** The return as it stands, figured once for all panels that show results. */
    figureReturn() {
        const draft = JSON.stringify(this.state);
        if (!this.figuredReturn || this.figuredReturn.draft !== draft) {
            try {
                this.figuredReturn = { draft, summary: calculateTaxes(this.state) };
            }
            catch (error) {
                // recalculateAndRender reports it; the panels keep showing the last results.
                if (!this.figuredReturn)
                    throw error;
            }
        }
        return this.figuredReturn.summary;
    }
    /** Waits for a pause in typing, then brings the open federal panels up to date. */
    refreshFederalPanelsSoon() {
        if (this.federalPanelRefreshTimer !== null)
            window.clearTimeout(this.federalPanelRefreshTimer);
        this.federalPanelRefreshTimer = window.setTimeout(() => {
            this.federalPanelRefreshTimer = null;
            // Not between pressing and releasing the mouse button: the click would be lost with the element under it.
            if (this.isPointerDown)
                this.refreshFederalPanelsSoon();
            else
                this.refreshFederalPanels();
        }, 150);
    }
    /**
     * Draws the open federal panels again where they would look different: the results they show, labels that depend on
     * the year or filing status, and typed amounts that give way to rows. The element in use stays in place; when the
     * panel would now drop it (an older amount cleared to type another), the panel waits until the user leaves it.
     */
    refreshFederalPanels() {
        let isAnyReplaced = false;
        this.federalPanelDrawers.forEach((drawPanel, id) => {
            const live = document.getElementById(id);
            if (!live)
                return;
            const fresh = drawPanel();
            const html = fresh.innerHTML;
            if (html === this.federalPanelHtmlWhenDrawn.get(live))
                return;
            const active = document.activeElement;
            const wasOpen = Array.from(live.querySelectorAll('details')).map(d => d.open);
            fresh.querySelectorAll('details').forEach((d, i) => { if (wasOpen[i])
                d.open = true; });
            if (active && active !== live && live.contains(active)) {
                const twin = twinInFreshPanel(active, live, fresh);
                if (!twin)
                    return;
                replaceChildrenAround(live, active, twin);
            }
            else {
                live.replaceChildren(...Array.from(fresh.childNodes));
            }
            this.federalPanelHtmlWhenDrawn.set(live, html);
            isAnyReplaced = true;
        });
        if (!isAnyReplaced)
            return;
        this.bindDynamicPanelEvents();
        this.bindRatingPillEvents();
    }
    createPanelShell(entry, panelDomId, inputsHtml, closeAttr) {
        const card = document.createElement('div');
        card.className = `tax-panel panel-size-${entry.size} input-panel`;
        card.id = panelDomId;
        card.innerHTML = `
      <div class="panel-top-row">
        <h3 class="panel-title">${entry.title}</h3>
        <div class="panel-top-actions">
          ${renderRatingPill(entry.ratingKey, true)}
          <button type="button" class="btn-close-panel" ${closeAttr} title="Remove panel" aria-label="Remove ${entry.title}">✕</button>
        </div>
      </div>
      <div class="panel-official-title">${entry.officialTitle}</div>
      <div class="panel-inputs">${inputsHtml}</div>
      <div class="panel-short-desc">${entry.shortExplanation}</div>
      <button type="button" class="btn-more-info" data-rating-field="${entry.ratingKey}">
        <span>More Info</span>
        <span class="more-info-icon">ⓘ</span>
      </button>
    `;
        return card;
    }
    createSourcePanelElement(entry, src) {
        const extraInputs = src.type === '1099-DIV'
            ? `<div><label class="panel-input-label" for="input-source-${src.id}-qualified-dividends">Box 1b Qualified dividends</label><div class="w2-input-wrapper"><span class="currency-symbol">$</span><input id="input-source-${src.id}-qualified-dividends" type="number" step="any" class="w2-input" data-src-id="${src.id}" data-src-field="qualifiedDividends" value="${src.qualifiedDividends || 0}" placeholder="0"></div></div>`
            : '';
        // Self-employment income is taxed per person on a joint return (Schedule SE), so say whose form it is.
        // Also per person: QCD limit and Form 8880 (1099-R), the lump-sum election (SSA-1099), refunds of a separate return (1099-G).
        const ownerInput = (src.type === '1099-NEC' || src.type === '1099-K' || src.type === 'Schedule F' || src.type === '1099-R' || src.type === 'SSA-1099' || src.type === 'Schedule K-1' || src.type === '1099-G')
            ? `<div><label class="panel-input-label" for="select-income-owner-${src.id}">Whose Form</label><select class="w2-input" id="select-income-owner-${src.id}" data-src-id="${src.id}" data-src-field="owner" title="On a joint return, the person the form was sent to">
          <option value="taxpayer" ${src.owner !== 'spouse' ? 'selected' : ''}>Taxpayer</option>
          <option value="spouse" ${src.owner === 'spouse' ? 'selected' : ''}>Spouse</option>
        </select></div>`
            : '';
        const inputsHtml = `
      <div class="panel-multi-inputs">
        <div>
          <label class="panel-input-label" for="input-source-${src.id}-payer">Payer Name</label>
          <input id="input-source-${src.id}-payer" type="text" class="w2-input" style="padding-left:0.65rem;" data-src-id="${src.id}" data-src-field="payer" value="${src.payer || ''}" placeholder="${entry.title} Payer">
        </div>
        <div>
          <label class="panel-input-label" for="input-source-${src.id}-amount">${SOURCE_AMOUNT_LABEL[src.type] || 'Amount'}</label>
          <div class="w2-input-wrapper">
            <span class="currency-symbol">$</span>
            <input type="number" step="any" class="w2-input" id="input-source-${src.id}-amount" data-src-id="${src.id}" data-src-field="amount" value="${src.amount || 0}" placeholder="0">
          </div>
        </div>
        ${extraInputs}
        ${renderSourceBoxFields(src, this.state.otherIncome.scheduleCBusinesses || [])}
        ${src.type === '1099-R' ? this.retirementDistributionWorking(src) : ''}
        ${ownerInput}
        ${src.type === 'SSA-1099' || src.type === 'Schedule K-1' ? '' : `
        <div>
          <label class="panel-input-label" for="select-source-${src.id}-state">State (of the form's state boxes)</label>
          <select id="select-source-${src.id}-state" class="w2-input" data-src-id="${src.id}" data-src-field="state" title="Empty: your resident state">
            <option value="">Resident state</option>
            ${US_STATES.map(s => `<option value="${s.code}" ${src.state === s.code ? 'selected' : ''}>${s.code}</option>`).join('')}
          </select>
        </div>
        <div>
          <label class="panel-input-label" for="input-source-${src.id}-state-withheld">State income tax withheld</label>
          <div class="w2-input-wrapper">
            <span class="currency-symbol">$</span>
            <input type="number" step="any" class="w2-input" id="input-source-${src.id}-state-withheld" data-src-id="${src.id}" data-src-field="stateTaxWithheld" value="${src.stateTaxWithheld || 0}" placeholder="0">
          </div>
        </div>`}
        <div>
          <label class="panel-input-label" for="input-source-${src.id}-federal-withheld">Federal Tax Withheld</label>
          <div class="w2-input-wrapper">
            <span class="currency-symbol">$</span>
            <input id="input-source-${src.id}-federal-withheld" type="number" step="any" class="w2-input" data-src-id="${src.id}" data-src-field="federalTaxWithheld" value="${src.federalTaxWithheld || 0}" placeholder="0">
          </div>
        </div>
      </div>
    `;
        return this.createPanelShell(entry, `income-source-card-${src.id}`, inputsHtml, `data-close-source-id="${src.id}" data-close-panel="${entry.key}"`);
    }
    /** The notes of one Form 1099-R and the worksheet that gave its taxable part. */
    retirementDistributionWorking(retirementForm1099R) {
        const figuredRetirementDistribution = this.figureReturn().retirementDistributions?.find(distribution => distribution.id === retirementForm1099R.id);
        if (!figuredRetirementDistribution)
            return '';
        return `<div style="grid-column:1/-1;">${figuredRetirementDistribution.notes.map(distributionNote => `<div class="w2-extra-hint">${escapeHtml(distributionNote)}</div>`).join('')}
      ${renderFiguredWorksheet('General Rule, worked out', GENERAL_RULE_LINES, figuredRetirementDistribution.generalRuleAmounts)}
      ${renderFiguredWorksheet('Simplified Method Worksheet, worked out', SIMPLIFIED_METHOD_LINES, figuredRetirementDistribution.simplifiedMethod)}</div>`;
    }
    createSingleFieldPanelElement(entry) {
        var _a, _b, _c, _d, _e, _f, _g, _h, _j, _k, _l, _m, _o, _p, _q, _r, _s, _t, _u, _v, _w, _x, _y, _z, _0, _1;
        const val = (id) => {
            switch (id) {
                case 'input-other-interest': return Number(this.state.otherIncome?.interest) || 0;
                case 'input-sched-c-expenses': return Number(this.state.otherIncome?.scheduleCExpenses) || 0;
                case 'input-capital-gains-st': return Number(this.state.otherIncome?.capitalGains?.shortTerm) || 0;
                case 'input-capital-gains-lt': return Number(this.state.otherIncome?.capitalGains?.longTerm) || 0;
                case 'input-cap-collectibles': return Number(this.state.otherIncome?.capitalGains?.collectiblesGain) || 0;
                case 'input-cap-1250': return Number(this.state.otherIncome?.capitalGains?.unrecaptured1250Gain) || 0;
                case 'input-other-recoveries': return Number(this.state.otherIncome?.otherItemizedRecoveries) || 0;
                case 'input-cap-partnership-interest-1250': return Number(this.state.otherIncome?.partnershipInterestUnrecaptured1250Gain) || 0;
                case 'input-cap-st-carryover': return Number(this.state.otherIncome?.capitalGains?.shortTermCarryover) || 0;
                case 'input-cap-lt-carryover': return Number(this.state.otherIncome?.capitalGains?.longTermCarryover) || 0;
                case 'input-sched-e-rents': return Number(this.state.otherIncome?.scheduleERental?.grossRents) || 0;
                case 'input-sched-e-expenses': return Number(this.state.otherIncome?.scheduleERental?.expenses) || 0;
                case 'input-sched-e-depreciation': return Number(this.state.otherIncome?.scheduleERental?.depreciation) || 0;
                case 'input-adj-student-loan': return Number(this.state.adjustments?.studentLoan) || 0;
                case 'input-adj-ira': return Number(this.state.adjustments?.ira) || 0;
                case 'input-adj-hsa': return Number(this.state.adjustments?.hsa) || 0;
                case 'input-adj-educator': return Number(this.state.adjustments?.educatorExpenses) || 0;
                case 'input-adj-educator-taxpayer': return Number(this.state.adjustments?.educatorExpensesByPerson?.taxpayer) || 0;
                case 'input-adj-educator-spouse': return Number(this.state.adjustments?.educatorExpensesByPerson?.spouse) || 0;
                case 'input-adj-se-health-scorp-wages': return Number(this.state.adjustments?.seHealthInsuranceSCorpMedicareWages) || 0;
                case 'input-adj-se-retirement': return Number(this.state.adjustments?.seRetirement) || 0;
                case 'input-adj-se-health': return Number(this.state.adjustments?.seHealthInsurance) || 0;
                case 'input-adj-alimony': return Number(this.state.adjustments?.alimonyPaid) || 0;
                case 'input-children-count': return Number(this.state.dependents?.childrenCount) || 0;
                case 'input-other-dependents': return Number(this.state.dependents?.otherDependentsCount) || 0;
                case 'input-age65-blind': return Number(this.state.dependents?.age65OrBlindCount) || 0;
                case 'input-child-care': return Number(this.state.dependents?.childCareExpenses) || 0;
                case 'input-care-prior-paid': return Number(this.state.dependents?.priorYearCareExpenses?.paidThisYear) || 0;
                case 'input-care-prior-line3': return Number(this.state.dependents?.priorYearCareExpenses?.priorLine3) || 0;
                case 'input-care-prior-persons': return Number(this.state.dependents?.priorYearCareExpenses?.qualifyingPersons) || 0;
                case 'input-care-prior-benefits': return Number(this.state.dependents?.priorYearCareExpenses?.priorBenefits) || 0;
                case 'input-care-prior-earned': return Number(this.state.dependents?.priorYearCareExpenses?.priorEarnedIncome) || 0;
                case 'input-care-prior-line6': return Number(this.state.dependents?.priorYearCareExpenses?.priorLine6) || 0;
                case 'input-care-prior-agi': return Number(this.state.dependents?.priorYearCareExpenses?.priorAgi) || 0;
                case 'input-edu-aotc': return Number(this.state.dependents?.educationExpensesAotc) || 0;
                case 'input-edu-llc': return Number(this.state.dependents?.educationExpensesLlc) || 0;
                case 'input-foreign-tax-credit': return Number(this.state.dependents?.foreignTaxCredit) || 0;
                case 'input-clean-energy-credit': return Number(this.state.dependents?.cleanEnergyCredit) || 0;
                case 'input-residential-energy-credit': return Number(this.state.dependents?.residentialCleanEnergyCredit) || 0;
                case 'input-qbi-loss-carryforward': return Number(this.state.otherIncome?.qbiLossCarryforward) || 0;
                case 'input-reit-loss-carryforward': return Number(this.state.otherIncome?.reitPtpLossCarryforward) || 0;
                case 'input-estimated-payments': return Number(this.state.dependents?.estimatedTaxPayments) || 0;
                case 'input-other-forms-withholding': return Number(this.state.dependents?.otherFormsWithholding) || 0;
                case 'input-overpayment-applied': return Number(this.state.dependents?.overpaymentAppliedToNextYearEstimatedTax) || 0;
                case 'input-itemized-medical': return Number(this.state.itemizedDeductions?.medicalExpenses) || 0;
                case 'input-itemized-real-estate': return Number(this.state.itemizedDeductions?.realEstateTax) || 0;
                case 'input-itemized-mortgage': return Number(this.state.itemizedDeductions?.mortgageInterest) || 0;
                case 'input-itemized-charity': return Number(this.state.itemizedDeductions?.charity) || 0;
                case 'input-itemized-gambling-losses': return Number(this.state.itemizedDeductions?.gamblingLosses) || 0;
                case 'input-itemized-investment-interest': return Number(this.state.itemizedDeductions?.investmentInterest) || 0;
                case 'input-itemized-casualty': return Number(this.state.itemizedDeductions?.casualtyLoss) || 0;
                case 'input-net-disaster-loss': return Number(this.state.itemizedDeductions?.netQualifiedDisasterLoss) || 0;
                case 'input-alimony-received': return Number(this.state.otherIncome?.alimonyReceived) || 0;
                case 'input-foreign-earned-excl': return Number(this.state.otherIncome?.foreignEarnedIncomeExclusion) || 0;
                case 'input-puerto-rico-excluded': return Number(this.state.otherIncome?.puertoRicoExcludedIncome) || 0;
                case 'input-form4563-exclusion': return Number(this.state.otherIncome?.americanSamoaExclusionForm4563) || 0;
                case 'input-unreported-tips': return Number(this.state.otherIncome?.unreportedTips) || 0;
                case 'input-unreported-tips-spouse': return Number(this.state.otherIncome?.unreportedTipsSpouse) || 0;
                case 'input-adj-military-moving': return Number(this.state.adjustments?.militaryMoving) || 0;
                case 'input-moving-transportation': return Number(this.state.adjustments?.movingExpenseForm?.transportationAndStorage) || 0;
                case 'input-moving-travel': return Number(this.state.adjustments?.movingExpenseForm?.travel) || 0;
                case 'input-moving-miles': return Number(this.state.adjustments?.movingExpenseForm?.miles) || 0;
                case 'input-moving-miles-after-june': return Number(this.state.adjustments?.movingExpenseForm?.milesAfterJune30) || 0;
                case 'input-adj-early-withdrawal': return Number(this.state.adjustments?.earlyWithdrawalPenalty) || 0;
                case 'input-adj-jury-duty': return Number(this.state.adjustments?.juryDutyPay) || 0;
                case 'input-s1a-tips': return Number(this.state.additionalDeductions?.qualifiedTips) || 0;
                case 'input-s1a-overtime': return Number(this.state.additionalDeductions?.qualifiedOvertime) || 0;
                case 'input-s1a-car-loan': return Number(this.state.additionalDeductions?.carLoanInterest) || 0;
                case 'input-s1a-seniors': return Number(this.state.additionalDeductions?.seniorCount) || 0;
                case 'input-adoption-credit': return Number(this.state.dependents?.adoptionCredit) || 0;
                case 'input-adoption-carryforward': return Number(this.state.dependents?.adoptionCreditCarryforward) || 0;
                case 'input-ptc-credit': return Number(this.state.dependents?.premiumTaxCredit) || 0;
                case 'input-aptc-repayment': return Number(this.state.dependents?.excessAdvancePremiumTaxCreditRepayment) || 0;
                case 'input-elderly-credit': return Number(this.state.dependents?.elderlyDisabledCredit) || 0;
                case 'input-household-tax': return Number(this.state.dependents?.householdEmploymentTax) || 0;
                default: return 0;
            }
        };
        const businessFarmAndRentalOptions = (emptyLabel) => [['', emptyLabel],
            ...(this.state.otherIncome?.scheduleCBusinesses || []).map(b => [`business:${b.id}`, `Schedule C: ${b.name || `business ${b.id}`}`]),
            ...(this.state.otherIncome?.scheduleFFarms || []).map(f => [`farm:${f.id}`, `Schedule F: ${f.principalCropOrActivity || `farm ${f.id}`}`]),
            ...(this.state.otherIncome?.rentalProperties || []).map(r => [`rental:${r.id}`, `Schedule E: ${r.address || `property ${r.id}`}`])];
        /** Every source of self-employment income: businesses, farms and Schedules K-1. */
        const selfEmploymentIncomeOptions = (labelWhenNoneChosen) => [...businessFarmAndRentalOptions(labelWhenNoneChosen).filter(([key]) => !key.startsWith('rental:')),
            ...(this.state.otherIncome?.sources || []).filter(s => s.type === 'Schedule K-1').map(s => [`k1:${s.id}`, `Schedule K-1: ${s.payer || s.id}`])];
        /** Whose an adjustment is, asked on a joint return only, for the states that split a couple's income. */
        const personOfAdjustment = (list, fields) => (this.state.filingStatus !== 'married_joint' ? ''
            : renderDocList(list, 'For states that split a couple\'s income', [this.state.adjustments], fields, '', undefined, true));
        const numBox = (id, label, isCount = false) => {
            const nameWithoutLabel = label ? '' : ` aria-label="${entry.title}"`;
            return `
      <div>
        ${label ? `<label for="${id}" class="panel-input-label">${label}</label>` : ''}
        ${isCount
                ? `<input type="number" step="1" min="0" class="w2-input" style="padding-left:0.65rem;" id="${id}"${nameWithoutLabel} value="${val(id)}" placeholder="0">`
                : `<div class="w2-input-wrapper"><span class="currency-symbol">$</span><input type="number" step="any" class="w2-input" id="${id}"${nameWithoutLabel} value="${val(id)}" placeholder="0"></div>`}
      </div>
    `;
        };
        let inputsHtml = '';
        if (entry.key === 'capital-gains') {
            inputsHtml = `<div class="panel-multi-inputs">
        ${numBox('input-capital-gains-st', 'Short-Term Net (< 1 Yr)')}
        ${numBox('input-capital-gains-lt', 'Long-Term Net (1+ Yr)')}
        ${numBox('input-cap-collectibles', '28% Collectibles Gain')}
        ${numBox('input-cap-1250', '25% Sec. 1250 Gain')}
        ${numBox('input-cap-st-carryover', 'Short-Term Loss Carryover (line 6)')}
        ${numBox('input-cap-lt-carryover', 'Long-Term Loss Carryover (line 14)')}
        ${numBox('input-cap-partnership-interest-1250', 'Partnership interest sold: gain from its real estate depreciation (section 1250)')}
      </div>
      ${renderDocList('sales', 'Sales from Form 1099-B / 1099-DA (Form 8949)', (this.state.otherIncome.capitalSales || []), SALE_FIELDS, '+ Add sale')}
      ${renderDocList('gainfromotherform', 'Gains from other forms and Schedules K-1 (Schedule D lines 4, 5, 11 and 12)', (this.state.otherIncome.capitalGainsFromOtherForms || []), CAPITAL_GAIN_FROM_ANOTHER_FORM_FIELDS, '+ Add gain')}
      <div class="w2-extra-hint">Use the totals above only for sales you do not enter one by one; both are added.</div>`;
        }
        else if (entry.key === 'schedule-c-expenses') {
            const drawHomesForBusiness = () => {
                const rowsOfTheBusinesses = this.state.otherIncome.scheduleCBusinesses || [];
                const rowsOfTheHomes = this.state.otherIncome.homesUsedForBusiness || [];
                if (rowsOfTheBusinesses.length === 0 && rowsOfTheHomes.length === 0)
                    return '';
                const { homesUsedForBusiness: figuredHomesOfPersons, interestAndTaxesOfHomes, scheduleC, scheduleOneNotes } = this.figureReturn();
                const summaryOfAllHomes = (figuredHomesOfPersons || []).map(({ nameOfHome: nameOfFiguredHome, personOfBusinesses, businessesInHome, operatingExpenseCarryover, depreciationCarryover }) => `${nameOfFiguredHome}${personOfBusinesses === 'spouse' ? ' (spouse)' : ''}: ${businessesInHome.map(businessInHome => `${formatCurrencyExact(businessInHome.deductionOfBusiness)} to Schedule C line 30 of ${businessInHome.nameOfBusiness}`).join(', ')}${operatingExpenseCarryover + depreciationCarryover > 0 ? `; for next year, ${formatCurrencyExact(operatingExpenseCarryover)} of operating expenses and ${formatCurrencyExact(depreciationCarryover)} of depreciation` : ''}.`).join(' ');
                const notesOfHomes = [...(scheduleC || []).flatMap(figuredScheduleC => figuredScheduleC.notes), ...(scheduleOneNotes || [])].filter(noteForFiler => /^(Form 8829|Form 4562: the home|Form 4562 line 19|Line 30|Simplified Method|Standard or itemized|Schedule A: the business or rental)/.test(noteForFiler));
                return `${renderDocList('homeforbusiness', 'Homes used for business (Form 8829 or the simplified method)', rowsOfTheHomes, homeUsedForBusinessFields(rowsOfTheBusinesses, this.state.filingStatus === 'married_joint'), '+ Add home')}
        <div class="w2-extra-hint">Enter what you paid for the whole home once, even when several businesses share it. An improvement to the home goes in the Depreciation and Amortization panel with this home under "Used in".${summaryOfAllHomes ? ` ${escapeHtml(summaryOfAllHomes)}` : ''}</div>
        ${notesOfHomes.map(noteForFiler => `<div class="w2-extra-hint">${escapeHtml(noteForFiler)}</div>`).join('')}
        ${renderWorksheetsOfHomes([...(figuredHomesOfPersons || []).flatMap(figuredHomeOfPerson => worksheetsOfHome(figuredHomeOfPerson, this.state.year)), ...(interestAndTaxesOfHomes || []).filter(({ keyOfProperty }) => keyOfProperty.startsWith('home:')).map(worksheetOfDividedInterestAndTaxes)])}`;
            };
            inputsHtml = `${numBox(entry.inputIds[0], 'Business expenses for 1099 forms not linked to a business (cannot create a loss)')}
        ${renderDocList('business', 'Schedule C businesses', (this.state.otherIncome.scheduleCBusinesses || []), [...BUSINESS_FIELDS, ...BUSINESS_EXPENSE_FIELDS], '+ Add business')}
        ${drawHomesForBusiness()}
        <div class="w2-extra-hint">Link each 1099-NEC or 1099-K to its business in the form's panel. Net profit or loss goes to Schedule 1 line 3 and Schedule SE.</div>
        ${(() => {
                var _a, _b;
                const joint = this.state.filingStatus === 'married_joint';
                const people = [((_a = this.state).taxpayer ?? (_a.taxpayer = {}))];
                if (joint)
                    people.push(((_b = this.state).spouse ?? (_b.spouse = {})));
                const rows = people.map(p => (p.selfEmploymentTaxFacts ?? (p.selfEmploymentTaxFacts = {})));
                const se = this.figureReturn().otherTaxesCalc?.scheduleSEBy || {};
                const shown = ['taxpayer', 'spouse'].filter(w => se[w]).map(w => `${w === 'spouse' ? 'Spouse' : 'You'}: line 3 ${formatCurrency(se[w].lines['3'] || 0)}, line 4c ${formatCurrency(se[w].lines['4c'] || 0)}, tax ${formatCurrency(se[w].tax)}${se[w].notes.length ? ' ' + se[w].notes.map(escapeHtml).join(' ') : ''}`).join('; ');
                return `${renderDocList('selfemploymentfacts', joint ? 'Schedule SE facts: you (first row) and your spouse (second row)' : 'Schedule SE facts', rows, SELF_EMPLOYMENT_TAX_FACT_FIELDS, '', undefined, true)}
        <div class="w2-extra-hint">The optional methods can raise net earnings for social security credit and some credits, and can also raise the self-employment tax.${shown ? ' ' + shown + '.' : ''}</div>`;
            })()}
        <div class="panel-multi-inputs">${numBox('input-qbi-loss-carryforward', 'Qualified business loss carried from last year (Form 8995 line 3)')}${numBox('input-reit-loss-carryforward', 'REIT / PTP loss carried from last year (line 7)')}</div>
        ${(() => { const q = this.figureReturn().qbi; return q ? `<div class="w2-extra-hint">QBI deduction ${formatCurrency(q.deduction)} (Form ${q.form})${q.qbiLossCarryforward ? `; ${formatCurrency(q.qbiLossCarryforward)} of qualified business loss carries to next year` : ''}.${q.notes.length ? ' ' + q.notes.map(escapeHtml).join(' ') : ''}</div>` : ''; })()}`;
        }
        else if (entry.key === 'itemized-mortgage') {
            const hm = this.figureReturn().itemizedCalc.homeMortgage;
            const typed = Number(this.state.itemizedDeductions?.mortgageInterest) || 0;
            const propertiesWithBothUses = [
                ...(this.state.otherIncome?.homesUsedForBusiness || []).map(rowOfTheHome => [keyOfHomeActivity(rowOfTheHome), `Home used for business: ${nameOfHome(rowOfTheHome)}`]),
                ...(this.state.otherIncome?.rentalProperties || []).map(rentalRow => [keyOfRentalProperty(rentalRow), `Rental: ${rentalRow.address || `property ${rentalRow.id}`}`])
            ];
            const propertySecuringLoanField = propertiesWithBothUses.length === 0 ? [] : [{ key: 'propertySecuringLoan', label: 'Which home the loan is on', kind: 'select', options: [['', 'A home with only personal use'], ...propertiesWithBothUses], title: 'The business or rental part of the interest and taxes then goes to Form 8829 or Schedule E, and the rest stays on Schedule A.' }];
            const propertiesDividedInParts = (this.figureReturn().interestAndTaxesOfHomes || []).map(worksheetOfDividedInterestAndTaxes);
            inputsHtml = `${typed ? numBox(entry.inputIds[0], 'Mortgage interest as one amount (older entry; added in full to line 8b, with no debt limit; enter each loan below instead)') : ''}
        ${renderDocList('form1098', 'Forms 1098 and other home loans', (this.state.itemizedDeductions?.form1098s || []), [...FORM_1098_FIELDS, ...propertySecuringLoanField], '+ Add Form 1098')}
        <div class="w2-extra-hint">Boxes 1 and 6 go on Schedule A line 8a (line 8b for a loan with no Form 1098) and box 10 on line 5b. The interest is limited to the share of the average balances within $750,000 ($375,000 married filing separately) of debt after December 15, 2017, or $1,000,000 ($500,000) before (Pub. 936 Table 1). Box 5 mortgage insurance premiums are deductible from 2026 only, phased out above $100,000 of AGI. A box 4 refund of interest deducted last year is figured with last year's figures (Refunds of Last Year's Deductions panel).${hm ? ` Lines 8a ${formatCurrency(hm.line8a)}, 8b ${formatCurrency(hm.line8b)}${hm.line8d ? `, 8d ${formatCurrency(hm.line8d)}` : ''}.${hm.notes.length ? ' ' + hm.notes.map(escapeHtml).join(' ') : ''}` : ''}</div>
        ${renderWorksheetsOfHomes(propertiesDividedInParts)}`;
        }
        else if (entry.key === 'cred-adoption') {
            const rows = this.state.dependents.adoptionChildren || [];
            const f = this.figureReturn().form8839;
            const late = this.state.year >= 2025;
            inputsHtml = `${rows.length ? '' : numBox(entry.inputIds[0], 'Adoption credit as one amount (older entry; capped once for the return, with no income limit; enter each child below instead)')}
        ${renderDocList('adoptionchild', 'Adopted children (Form 8839)', rows, ADOPTION_CHILD_FIELDS, '+ Add child')}
        ${renderDocList('adoptioncarryforward', `Adoption credit carried forward from earlier years, by year (line ${late ? '15' : '13'})`, (this.state.dependents.adoptionCreditCarryforwardRows || []), ADOPTION_CARRYFORWARD_FIELDS, '+ Add year')}
        ${(this.state.dependents.adoptionCreditCarryforwardRows || []).length ? '' : numBox('input-adoption-carryforward', 'Carryforward as one amount (older entry; taken as last year\'s credit)')}
        <div class="w2-extra-hint">${f ? `Credit before the tax limit ${formatCurrency(f.nonrefundableBeforeLimit)}${late ? `, refundable (Form 1040 line 30) ${formatCurrency(f.refundableCredit)}` : ''}, nonrefundable (Schedule 3 line 6c) ${formatCurrency(f.partII[late ? '18' : '16'] || 0)}, carried forward ${formatCurrency(f.partII.carryforwardToNextYear || 0)}${Object.keys(f.carryforwardToNextYearByYear || {}).length ? ` (${Object.keys(f.carryforwardToNextYearByYear).map(k => `${k}: ${formatCurrencyExact(f.carryforwardToNextYearByYear[k])}`).join(', ')})` : ''}. Taxable employer benefits (Form 1040 line 1f) ${formatCurrency(f.taxableBenefits)}.${f.notes.length ? ' ' + f.notes.map(escapeHtml).join(' ') : ''}` : 'Each child is limited to the maximum, and the credit and the benefits exclusion phase out above the income limit (Form 8839 lines 7-9 and 25-27).'}</div>
        ${renderFiguredWorksheet('Credit carried forward, worked out (carryforward worksheet)', adoptionCarryforwardWorksheetLines(this.state.year), f?.carryforwardWorksheet)}
        ${renderFiguredWorksheet('Employer benefits of earlier years, worked out', PRIOR_YEAR_BENEFITS_WORKSHEET_LINES, f?.priorYearBenefitsWorksheet)}`;
        }
        else if (entry.key === 'cred-clean-energy') {
            // Form 5695 (WP-F8): its facts; the typed amounts stay for returns saved without them.
            const r = this.figureReturn();
            const s3 = r.creditsCalc.schedule3;
            const f5695 = r.form5695;
            const late = this.state.year >= 2026;
            const fields5695 = late ? FORM_5695_FACT_FIELDS.filter(f => f.key === 'residentialCleanEnergyCarryforwardFromLastYear') : FORM_5695_FACT_FIELDS;
            inputsHtml = `${!f5695 ? numBox('input-residential-energy-credit', 'Form 5695 Part I residential clean energy credit as one amount (Schedule 3 line 5a; used until Form 5695 costs are entered)') : ''}
        ${(f5695 && r.form8936 && !late ? '' : numBox(entry.inputIds[0], late ? 'Other Form 5695 credit as one amount (not used once the carryforward is entered below)' : (f5695 ? 'Form 8936 clean vehicle credit as one amount (Schedule 3 line 6f; not used once a vehicle is entered)' : r.form8936 ? 'Form 5695 Part II credit as one amount (Schedule 3 line 5b; not used once Form 5695 costs are entered)' : 'Form 5695 Part II and Form 8936 credits as one amount (Schedule 3 lines 5b and 6f)')))}
        ${renderDocList('cleanvehicle', 'Clean vehicles placed in service this year (Schedule A (Form 8936))', (this.state.dependents.cleanVehicles || []), CLEAN_VEHICLE_FIELDS, '+ Add vehicle', i => {
                const v = r.form8936?.vehicles[i];
                return v ? `${v.kind === 'new' ? `Personal part ${formatCurrencyExact(v.lines['12'] || 0)}` : v.kind === 'previously_owned' ? `Credit ${formatCurrencyExact(v.lines['17'] || 0)}` : `Commercial (Form 3800) ${formatCurrencyExact(v.lines['26'] || 0)}`}${v.repayment > 0 ? `, repay ${formatCurrencyExact(v.repayment)}` : ''}.${v.notes.map(n => ' ' + escapeHtml(n)).join('')}` : '';
            })}
        ${(this.state.dependents.cleanVehicles || []).length ? renderDocList('prioryearreturn', 'Last year\'s return (Form 8936 lines 3-5: the credit is kept if either year is under the income limit)', [((_a = this.state).priorYearReturn ?? (_a.priorYearReturn = {}))], PRIOR_YEAR_RETURN_FIELDS, '', undefined, true) : ''}
        ${renderDocList('form5695facts', late ? 'Form 5695 (2026): only the carryforward from 2025 (no credit for costs paid after 2025)' : 'Form 5695 costs', [((_b = this.state.dependents).form5695Facts ?? (_b.form5695Facts = {}))], fields5695, '', undefined, true)}
        <div class="w2-extra-hint">Each credit is limited to the tax left after the credits before it; the child tax credit comes after these.${s3 ? ` Allowed: line 5a ${formatCurrency(s3['5a'] || 0)}, line 5b ${formatCurrency(s3['5b'] || 0)}${s3['6f'] !== undefined ? `, line 6f ${formatCurrency(s3['6f'])}` : ''}${s3['6m'] !== undefined ? `, line 6m ${formatCurrency(s3['6m'])}` : ''}.` : ''}${f5695 ? ` Form 5695: Part I before the tax limit ${formatCurrencyExact(f5695.residentialCleanEnergyBeforeLimit)}, carried to next year ${formatCurrencyExact(f5695.carryforwardToNextYear)}${late ? '' : `; Part II before the tax limit ${formatCurrencyExact(f5695.homeImprovementBeforeLimit)}`}.${f5695.notes.map(n => ' ' + escapeHtml(n)).join('')}` : ''}</div>`;
        }
        else if (entry.key === 'cred-aotc' || entry.key === 'cred-llc') {
            const rows = this.state.dependents.educationStudents;
            const f = this.figureReturn().creditsCalc.form8863;
            const typed = entry.key === 'cred-aotc' ? this.state.dependents.educationExpensesAotc : this.state.dependents.educationExpensesLlc;
            const list = entry.key === 'cred-aotc'
                ? renderDocList('edustudent', 'Students (Form 8863 Part III)', (rows || []), EDUCATION_STUDENT_FIELDS, '+ Add student', i => {
                    const r = f?.students[i];
                    return r ? `${r.credit === 'aotc' ? 'American opportunity' : 'Lifetime learning'}: ${formatCurrency(r.amount)}${r.note ? ` ${escapeHtml(r.note)}` : ''}` : '';
                })
                : '<div class="w2-extra-hint">Students are entered in the American Opportunity Credit panel; choose the lifetime learning credit for a student there.</div>';
            inputsHtml = `${!rows && (Number(typed) || 0) > 0 ? numBox(entry.inputIds[0], 'Expenses as one amount (older entry; one student, used until a student is added)') : ''}
        ${list}
        ${f ? `<div class="w2-extra-hint">AOTC ${formatCurrency(f.lines['7'] || 0)} (${formatCurrency(f.refundable)} refundable on line 29), lifetime learning ${formatCurrency(f.lines['18'] || 0)}; nonrefundable after the tax limit ${formatCurrency(f.nonrefundable)}.${f.notes.length ? ' ' + f.notes.map(escapeHtml).join(' ') : ''}</div>` : ''}`;
        }
        else if (entry.key === 'itemized-real-estate') {
            const ic = this.figureReturn().itemizedCalc;
            const L = ic.scheduleALines || {};
            inputsHtml = `${numBox(entry.inputIds[0], 'Line 5b: real estate taxes you paid (not counting Form 1098 box 10)')}
        ${renderDocList('saltdetail', 'Other state and local taxes', [this.state.itemizedDeductions || {}], SALT_DETAIL_FIELDS, '', undefined, true)}
        <div class="w2-extra-hint">Line 5a is W-2 boxes 17 and 19 plus the other income taxes above, or general sales taxes if you check the box (you can't deduct both). Line 5e: ${formatCurrency(L['5a'] || 0)} + ${formatCurrency(L['5b'] || 0)} + ${formatCurrency(L['5c'] || 0)} = ${formatCurrency(L['5d'] || 0)}, limited to ${formatCurrency(ic.saltCap ?? 0)} = ${formatCurrency(L['5e'] || 0)}. The optional sales tax tables are not built in: use the IRS Sales Tax Deduction Calculator (IRS.gov/SalesTax).</div>`;
        }
        else if (entry.key === 'itemized-charity') {
            const ic = this.figureReturn().itemizedCalc;
            const cw = ic.charityWorksheet;
            inputsHtml = `${numBox(entry.inputIds[0], 'Cash to 50% limit organizations (churches, schools, hospitals, public charities)')}
        ${renderDocList('charitydetail', 'Other gifts and carryovers (Pub. 526)', [this.state.itemizedDeductions || {}], CHARITY_FIELDS, '', undefined, true)}
        <div class="w2-extra-hint">Limited to 60%, 50%, 30% or 20% of AGI by Pub. 526 Worksheet 2; enter carryovers from the last 5 years only.${cw ? ` Deductible ${formatCurrency(cw.deduction)}${cw.carryoverDeducted ? ` (${formatCurrency(cw.carryoverDeducted)} of it carryover)` : ''}${cw.carryoverOutTotal ? `; ${formatCurrency(cw.carryoverOutTotal)} carries over to next year` : ''}.` : ''}${(ic.charityAllowed ?? 0) < (cw?.deduction ?? 0) ? ` 2026: only the amount above 0.5% of AGI, ${formatCurrency(ic.charityAllowed ?? 0)}.` : ''}</div>`;
        }
        else if (entry.key === 'prior-year-deductions') {
            const prior = this.state.otherIncome.priorYearDeductions;
            inputsHtml = `${renderDocList('prioryear', 'Last year\'s Schedule A', (prior ? [prior] : []), [...PRIOR_YEAR_FIELDS, ...LAST_YEAR_STATE_TAX_PAYMENT_FIELDS], prior ? '' : '+ Enter last year\'s figures')}
        ${numBox('input-other-recoveries', 'Other recoveries of last year\'s itemized deductions (e.g. medical reimbursements)')}
        ${renderDocList('earlieryearrecovery', 'Refunds for years before last year, and for last year if you and your spouse each filed your own return', (this.state.otherIncome.earlierYearDeductionRecoveries || []), EARLIER_YEAR_RECOVERY_FIELDS, '+ Add a return')}
        ${(this.figureReturn().recoveries?.notes || []).map(note => `<div class="w2-extra-hint">${escapeHtml(note)}</div>`).join('')}
        ${renderFiguredWorksheet(`Refunds for ${this.state.year - 1}, worked out (Pub. 525 Worksheet 2)`, RECOVERY_WORKSHEET_LINES, this.figureReturn().recoveries?.lines)}
        ${(this.figureReturn().recoveries?.earlierYears || []).map(earlierYear => renderFiguredWorksheet(`Refunds for ${earlierYear.nameOfReturn}, worked out (Pub. 525 Worksheet 2)`, RECOVERY_WORKSHEET_LINES, earlierYear.lines)).join('')}`;
        }
        else if (entry.key === 'ssa-lump-sum') {
            const socialSecurityWorksheets = this.figureReturn().socialSecurity;
            inputsHtml = `${renderDocList('lumpsum', 'Lump-sum payments for earlier years', (this.state.otherIncome.socialSecurityLumpSums || []), LUMP_SUM_FIELDS, '+ Add earlier year')}
        ${socialSecurityWorksheets?.worksheet4 ? `<div class="w2-extra-hint">Taxable benefits without the election ${formatCurrencyExact(socialSecurityWorksheets.worksheet1['19'] || 0)}, with it ${formatCurrencyExact(socialSecurityWorksheets.worksheet4['21'] || 0)}: the smaller amount is used.</div>` : ''}
        ${Object.entries(socialSecurityWorksheets?.worksheet2 || {}).map(([earlierYear, worksheetAmounts]) => renderFiguredWorksheet(`Lump sum for ${earlierYear}, worked out (Pub. 915 Worksheet 2)`, lumpSumWorksheetLines(false), worksheetAmounts)).join('')}
        ${Object.entries(socialSecurityWorksheets?.worksheet3 || {}).map(([earlierYear, worksheetAmounts]) => renderFiguredWorksheet(`Lump sum for ${earlierYear}, worked out (Pub. 915 Worksheet 3)`, lumpSumWorksheetLines(true), worksheetAmounts)).join('')}`;
        }
        else if (entry.key === 'sch1-other-income-lines') {
            // Schedule 1 lines 8a-8z (WP-F7).
            const r = this.figureReturn();
            const L = r.schedule1Lines || {};
            const shown = Object.keys(L).filter(k => /^8[a-z]$/.test(k) && L[k] !== 0).sort().map(k => `${k} ${formatCurrency(L[k])}`).join(', ');
            inputsHtml = `${renderDocList('otherincomeline', 'Schedule 1 line 8 items', (this.state.otherIncome.otherIncomeItems || []), OTHER_INCOME_LINE_FIELDS, '+ Add income item')}
        <div class="w2-extra-hint">Line 8b takes the winnings on your Forms W-2G by itself: enter only winnings on no Form W-2G here. The Form 2555 exclusion comes from its own panel (line 8d). Once any item is entered here, enter jury duty pay here on line 8h: line 24a is limited to it. Line 8m is subtracted again on line 24c when AGI with it is not more than $1,000,000 ($500,000 married filing separately).${shown ? ` Line 8: ${shown}; line 9 ${formatCurrency(L['9'] || 0)}.` : ''}${(r.scheduleOneNotes || []).length ? ' ' + (r.scheduleOneNotes || []).map(escapeHtml).join(' ') : ''}</div>`;
        }
        else if (entry.key === 'wage-lines-1b-1h') {
            const wageResult = this.figureReturn();
            const I = wageResult.incomeLines || {};
            const jointDeferrals = this.state.filingStatus === 'married_joint';
            const deferralPeople = [((_c = this.state).taxpayer ?? (_c.taxpayer = {}))];
            if (jointDeferrals)
                deferralPeople.push(((_d = this.state).spouse ?? (_d.spouse = {})));
            const deferralRows = deferralPeople.map(p => (p.electiveDeferralFacts ?? (p.electiveDeferralFacts = {})));
            const deferralShown = (wageResult.excessElectiveDeferrals || []).filter(d => d.totalDeferrals > 0)
                .map(d => `${d.who === 'spouse' ? 'Spouse' : 'You'}: deferrals ${formatCurrency(d.totalDeferrals)}, limit ${formatCurrency(d.limit)}${d.catchUpLimit ? ` plus catch-up ${formatCurrency(d.catchUpLimit)}` : ''}, excess ${formatCurrency(d.excess)}${d.excessInBox1 ? ` (${formatCurrency(d.excessInBox1)} already in box 1)` : ''}.`).join(' ');
            const wageNotes = (wageResult.scheduleOneNotes || []).filter(n => n.startsWith('Form 1040 line 1h')).map(escapeHtml).join(' ');
            inputsHtml = `${renderDocList('wageline', 'Line 1b and 1h items', (this.state.otherIncome.wageLineItems || []), WAGE_LINE_FIELDS, '+ Add item')}
        ${renderDocList('deferralfacts', jointDeferrals ? 'Excess elective deferrals: you (first row) and your spouse (second row)' : 'Excess elective deferrals', deferralRows, ELECTIVE_DEFERRAL_FACT_FIELDS, '', undefined, true)}
        <div class="w2-extra-hint">Line 1b: wages as a household employee that were not on a W-2 (an employer need not give one below $2,700 in 2024, $2,800 in 2025, $3,000 in 2026). Line 1h: the excess elective deferral is figured from W-2 box 12 (codes D, E, F, S, AA, BB and H, and separately G and EE for 457(b) plans) against the year's limit plus catch-up contributions at 50 or older; the part that was designated Roth contributions is already in box 1 and is left out. A typed line 1h item of that kind replaces the figured excess of these deferrals. From 2026, employer contributions to Trump accounts (code TA) over $2,500 are always added. Scholarships not on a W-2 go on Schedule 1 line 8r. ${deferralShown ? deferralShown + ' ' : ''}Line 1b ${formatCurrency(I['1b'] || 0)}, line 1h ${formatCurrency(I['1h'] || 0)}, line 1z ${formatCurrency(I['1z'] || 0)}.${wageNotes ? ' ' + wageNotes : ''}</div>`;
        }
        else if (entry.key === 'medicaid-waiver') {
            const joint = this.state.filingStatus === 'married_joint';
            const people = [((_e = this.state).taxpayer ?? (_e.taxpayer = {}))];
            if (joint)
                people.push(((_f = this.state).spouse ?? (_f.spouse = {})));
            const rows = people.map(p => (p.medicaidWaiverPayments ?? (p.medicaidWaiverPayments = {})));
            const r = this.figureReturn();
            inputsHtml = `${renderDocList('medicaid', joint ? 'You (first row) and your spouse (second row)' : 'Your payments', rows, MEDICAID_WAIVER_FIELDS, '', undefined, true)}
        <div class="w2-extra-hint">Line 1d ${formatCurrency(r.incomeLines?.['1d'] || 0)}; Schedule 1 line 8s ${formatCurrency(r.schedule1Lines?.['8s'] || 0)}. Payments that are not chosen as earned income are subtracted from earned income for the EIC (Step 5 line 2) and the additional child tax credit (Earned Income Worksheet line 4).</div>`;
        }
        else if (entry.key === 'sch1-other-adjustments') {
            const A = this.figureReturn().schedule1AdjustmentLines || {};
            inputsHtml = `${renderDocList('otheradjustment', 'Schedule 1 line 24 items', (this.state.adjustments.otherAdjustmentItems || []), OTHER_ADJUSTMENT_FIELDS, '+ Add adjustment')}
        <div class="w2-extra-hint">Line 24a (jury duty pay) has its own panel; line 24c is figured from line 8m; line 24z is left blank. Line 25 ${formatCurrency(A['25'] || 0)}.</div>`;
        }
        else if (entry.key === 'alimony-received' || entry.key === 'adj-alimony') {
            const received = entry.key === 'alimony-received';
            const rows = received ? this.state.otherIncome.alimonyReceivedAgreements : this.state.adjustments.alimonyPaidAgreements;
            const r = this.figureReturn();
            const counted = received ? (r.schedule1Lines?.['2a'] || 0) : (r.schedule1AdjustmentLines?.['19a'] || 0);
            inputsHtml = `${rows ? '' : numBox(entry.inputIds[0], `Alimony ${received ? 'received' : 'paid'} as one amount (older entry; counted as entered until an agreement is added below)`)}
        ${renderDocList(received ? 'alimonyreceived' : 'alimonypaid', 'Divorce or separation agreements', (rows || []), received ? ALIMONY_FIELDS : ALIMONY_PAID_FIELDS, '+ Add agreement')}
        <div class="w2-extra-hint">Counted on line ${received ? '2a' : '19a'}: ${formatCurrency(counted)}.${(r.scheduleOneNotes || []).length ? ' ' + (r.scheduleOneNotes || []).map(escapeHtml).join(' ') : ''}</div>`;
        }
        else if (entry.key === 'adj-ira') {
            const rows = this.state.adjustments.iraContributions;
            const iraTaxes = this.figureReturn();
            const ira = iraTaxes.schedule1Adjustments?.ira;
            const who = ['You', 'Spouse'];
            const form8606Summary = (iraTaxes.form8606 || []).map(f => ` Form 8606 (${f.owner === 'spouse' ? 'spouse' : 'you'}): basis carried forward (line 14) ${formatCurrencyExact(f.lines['14'] || 0)}, taxable traditional IRA distributions (line 15c) ${formatCurrencyExact(f.traditionalTaxable)}, taxable conversions (line 18) ${formatCurrencyExact(f.conversionTaxable)}, taxable Roth IRA distributions (line 25c) ${formatCurrencyExact(f.rothTaxable)}.${f.notes.length ? ' ' + f.notes.map(escapeHtml).join(' ') : ''}`).join('');
            const result = ira ? ira.persons.map((p, i) => `${who[i]}: deduction ${formatCurrency(p.deduction)}${p.nondeductible > 0 ? `, ${formatCurrency(p.nondeductible)} nondeductible (Form 8606)` : ''}${p.phaseoutEnd !== null ? ` (phase-out ends at ${formatCurrency(p.phaseoutEnd)} of modified AGI ${formatCurrency(ira.modifiedAgi)})` : ''}`).join('; ') : '';
            inputsHtml = `${rows ? '' : numBox(entry.inputIds[0], 'Traditional IRA contributions as one amount (older entry; counted as yours, and on a joint return the part above your limit as your spouse’s, until rows are added below)')}
        ${renderDocList('ira', 'IRA contributions by person', (rows || []), IRA_FIELDS, '+ Add IRA contributions')}
        ${renderDocList('form8606facts', 'Form 8606, Nondeductible IRAs: basis and year-end values (one row per person)', (this.state.adjustments.form8606Facts || []), FORM_8606_FACT_FIELDS, '+ Add Form 8606')}
        <div class="w2-extra-hint">The limit and the phase-out for someone covered by a workplace plan (W-2 box 13, a self-employed plan, or the household panel checkbox) are applied per person. Age 50 comes from the date of birth in the household panel. Form 8606 line 1 is the nondeductible amount figured here; distributions and conversions come from your Forms 1099-R.${result ? ` ${result}.` : ''}${form8606Summary}</div>`;
        }
        else if (entry.key === 'adj-hsa') {
            const rows = this.state.adjustments.hsaAccounts;
            const hsa = this.figureReturn().schedule1Adjustments?.hsa;
            const result = hsa ? hsa.forms.map(f => `limit ${formatCurrencyExact(f.lines['12'])}, deduction ${formatCurrencyExact(f.deduction)}${f.excessContributions > 0 ? `, ${formatCurrencyExact(f.excessContributions)} over the limit (withdraw it by the due date or pay the 6% tax on Form 5329)` : ''}`).join('; ') : '';
            inputsHtml = `${rows ? '' : numBox(entry.inputIds[0], 'HSA contributions as one amount (older entry; counted as yours with family coverage all year until an account is added below)')}
        ${renderDocList('hsa', 'HSAs (Form 8889 Parts I and III)', (rows || []), HSA_FIELDS, '+ Add HSA')}
        ${renderDocList('hsadistribution', 'HSA distributions (Form 1099-SA, Form 8889 Part II)', (this.state.adjustments.hsaDistributions || []), HSA_DISTRIBUTION_FIELDS, '+ Add Form 1099-SA')}
        <div class="w2-extra-hint">Employer and payroll contributions come from W-2 box 12 code W of the same person. The age 55 and 65 tests come from the date of birth in the household panel.${result ? ` Form 8889: ${result}.` : ''}${(this.figureReturn().form8889PartsIIAndIII || []).map(f => ` ${f.owner === 'spouse' ? 'Spouse' : 'You'}: taxable distributions (line 16) ${formatCurrencyExact(f.lines['16'])}, additional 20% tax (line 17b) ${formatCurrencyExact(f.lines['17b'])}, testing-period income (line 20) ${formatCurrencyExact(f.lines['20'])} and 10% tax (line 21) ${formatCurrencyExact(f.lines['21'])}.`).join('')}</div>`;
        }
        else if (entry.key === 'adj-se-retirement') {
            const rows = this.state.adjustments.seRetirementPlans;
            const se = this.figureReturn().schedule1Adjustments?.seRetirement;
            // In the order of the rows on the screen, each with the name of its row.
            const figuredRetirementPlans = (rows || []).flatMap((retirementPlanRow, i) => (se?.plans || []).filter(figuredRetirementPlan => figuredRetirementPlan.id === retirementPlanRow.id)
                .map(figuredRetirementPlan => ({ ...figuredRetirementPlan, planDisplayName: `Plan ${i + 1}, ${SE_PLAN_TYPE_NAMES.find(([planTypeKey]) => planTypeKey === figuredRetirementPlan.planType)?.[1] || figuredRetirementPlan.planType}${figuredRetirementPlan.owner === 'spouse' ? ' (spouse)' : ''}` })));
            const result = figuredRetirementPlans.map(p => `${p.planDisplayName}: maximum ${formatCurrency(p.maxDeduction)}, deduction ${formatCurrency(p.deduction)}`).join('; ');
            inputsHtml = `${rows ? '' : numBox(entry.inputIds[0], 'Plan deduction as one amount (older entry; limited only by your net earnings from self-employment; add the plan below to apply its own limits)')}
        ${renderDocList('seplan', 'Self-employed retirement plans', (rows || []), [{ key: 'businessKeyOfPlan', label: 'Business that has the plan', kind: 'select', options: selfEmploymentIncomeOptions('All of the owner\'s self-employment') }, ...SE_PLAN_FIELDS], '+ Add plan')}
        <div class="w2-extra-hint">Limits use the owner's Schedule C and partnership self-employment profit, the deduction for half of self-employment tax and W-2 deferrals (box 12 codes D, E, F, S, AA, BB). Ages 50 and 60-63 come from the date of birth.${result ? ` ${result}. Plans of one business share one limit.` : ''}</div>
        ${figuredRetirementPlans.map(figuredRetirementPlan => renderFiguredWorksheet(`${figuredRetirementPlan.planDisplayName}, worked out (Pub. 560)`, RETIREMENT_PLAN_LINES, figuredRetirementPlan.steps)).join('')}`;
        }
        else if (entry.key === 'schedule-e-rental') {
            // Schedule E Part I by property and Form 8582 (WP-F8); the typed amounts stay for returns without property rows.
            const propState = this.state.otherIncome?.scheduleERental?.propertyState || '';
            const properties = this.state.otherIncome?.rentalProperties || [];
            const rentalResult = this.figureReturn();
            const propertySummary = (rentalResult.rentalProperties || []).map(p => ` ${escapeHtml(p.label)}: line 21 ${formatCurrencyExact(p.lines['21'] || 0)}${p.lines['22'] ? `, line 22 ${formatCurrencyExact(p.lines['22'])}` : ''}${p.treatment === 'used_as_home' ? ' (used as a home)' : p.treatment === 'not_reported' ? ' (not reported)' : p.treatment === 'nonpassive' ? ' (not passive)' : ''}.`).join('');
            const f8582 = rentalResult.form8582;
            const rentalSummary = rentalResult.rentalProperties
                ? `<div class="w2-extra-hint">Schedule E:${propertySummary} Line 26 (Schedule 1 line 5 with K-1s) ${formatCurrencyExact(rentalResult.scheduleECalc?.allowableNet || 0)}.${f8582 ? ` Form 8582: line 3 ${formatCurrencyExact(f8582.lines['3'])}, special allowance (line 9) ${formatCurrencyExact(f8582.lines['9'] || 0)}, losses allowed (line 11) ${formatCurrencyExact(f8582.lines['11'] ?? f8582.lines['10'] ?? 0)}, unallowed and carried to next year ${formatCurrencyExact(f8582.totalUnallowedLoss)}.` : ''}</div>` : '';
            inputsHtml = `${properties.length ? '' : `<div class="panel-multi-inputs">
        ${numBox('input-sched-e-rents', 'Gross Rents Received')}
        ${numBox('input-sched-e-expenses', 'Operating Expenses')}
        ${numBox('input-sched-e-depreciation', 'Depreciation (Form 4562)')}
        <div>
          <label for="select-sched-e-state" class="panel-input-label">Property State</label>
          <select id="select-sched-e-state" class="w2-input">
            <option value="">Same as Home State</option>
            ${this.renderStateOptions(propState)}
          </select>
        </div>
      </div>
      <div class="w2-extra-hint">The single amounts above are used until a property is added below.</div>`}
        ${renderDocList('rentalproperty', 'Rental properties (Schedule E Part I)', properties, RENTAL_PROPERTY_FIELDS, '+ Add rental property')}
        ${rentalSummary}
        ${[...(rentalResult.rentalProperties || []).flatMap(p => p.notes), ...(rentalResult.scheduleOneNotes || []).filter(noteForFiler => /^(Standard or itemized|Schedule A: the business or rental|Schedule E: only one|Form 1098 box)/.test(noteForFiler))].map(noteForFiler => `<div class="w2-extra-hint">${escapeHtml(noteForFiler)}</div>`).join('')}
        ${renderWorksheetsOfHomes([...(rentalResult.rentalProperties || []).flatMap(worksheetsOfRental), ...(rentalResult.interestAndTaxesOfHomes || []).filter(({ keyOfProperty }) => keyOfProperty.startsWith('rental:')).map(worksheetOfDividedInterestAndTaxes)])}`;
        }
        else if (entry.key === 'schedule-f-farms') {
            // Schedule F (WP-F8): one row for each farm; it replaces the typed farm amount.
            const farms = this.state.otherIncome?.scheduleFFarms || [];
            const figured = this.figureReturn().scheduleF || [];
            inputsHtml = `${renderDocList('schedulef', 'Farms (Schedule F, cash method)', farms, SCHEDULE_F_FARM_FIELDS, '+ Add farm')}
        <div class="w2-extra-hint">Farm machinery, buildings and breeding stock: enter each asset in the Depreciation and Amortization panel and choose this farm.</div>
        ${figured.map(f => `<div class="w2-extra-hint">${escapeHtml(f.name)}: gross income (line 9) ${formatCurrencyExact(f.lines['9'])}, expenses (line 33) ${formatCurrencyExact(f.lines['33'])}, line 34 ${formatCurrencyExact(f.netProfit)} to Schedule 1 line 6 and Schedule SE line 1a.${f.notes.map(n => ' ' + escapeHtml(n)).join('')}</div>`).join('')}`;
        }
        else if (entry.key === 'form-461-business-loss-limit') {
            const f = this.figureReturn().form461;
            inputsHtml = `${renderDocList('form461facts', 'Limit on business losses (Form 461)', [((_g = this.state.otherIncome).form461Facts ?? (_g.form461Facts = {}))], FORM_461_FACT_FIELDS, '', undefined, true)}
        <div class="w2-extra-hint">${f ? `Net business income or loss (line 14) ${formatCurrencyExact(f.lines['14'])}; limit (line 15) ${formatCurrency(f.threshold)}; excess business loss (line 16) ${formatCurrencyExact(f.excessBusinessLoss)}.` : 'Your business losses are under the limit, so this form is not needed.'}</div>
        ${(f?.notes || []).map(n => `<div class="w2-extra-hint">${escapeHtml(n)}</div>`).join('')}`;
        }
        else if (entry.key === 'schedule-j-farm-income-averaging') {
            const averaging = this.figureReturn();
            const j = averaging.scheduleJ;
            const taxYear = Number(this.state.year);
            inputsHtml = `${renderDocList('schedulejfacts', 'Farm or fishing income to average', [((_h = this.state.otherIncome).scheduleJFacts ?? (_h.scheduleJFacts = {}))], SCHEDULE_J_FACT_FIELDS, '', undefined, true)}
        ${[taxYear - 3, taxYear - 2, taxYear - 1].map(baseYear => {
                const sources = scheduleJBaseYearSources(taxYear, baseYear);
                return renderDocList(`schedulejbaseyear${taxYear - baseYear}`, `${baseYear} return`, [scheduleJBaseYearRow(this.state, baseYear)], scheduleJBaseYearFields(sources.incomeLabel, sources.taxLabel), '', undefined, true);
            }).join('')}
        ${j ? `<div class="w2-extra-hint">Schedule J: line 4 ${formatCurrencyExact(j.lines['4'])}, line 8 ${formatCurrencyExact(j.lines['8'])}, line 12 ${formatCurrencyExact(j.lines['12'])}, line 16 ${formatCurrencyExact(j.lines['16'])}, line 22 ${formatCurrencyExact(j.lines['22'])}, tax on line 23 ${formatCurrencyExact(j.lines['23'])}.</div>` : ''}
        ${(averaging.form1040Notes || []).filter(n => n.startsWith('Schedule J')).map(n => `<div class="w2-extra-hint">${escapeHtml(n)}</div>`).join('')}`;
        }
        else if (entry.key === 'form-172-net-operating-losses') {
            const f = this.figureReturn().form172;
            const losses = this.state.otherIncome?.netOperatingLosses || [];
            inputsHtml = `${renderDocList('netoperatinglosses', 'Losses from earlier years', losses, NET_OPERATING_LOSS_FIELDS, '+ Add year')}
        ${f?.carriedToYear ? `<div class="w2-extra-hint">Deduction on Schedule 1 line 8a: ${formatCurrencyExact(f.carriedToYear.deduction)}. Taxable income without it: ${formatCurrencyExact(f.carriedToYear.taxableIncomeBeforeDeduction)}. Left to carry to next year: ${formatCurrencyExact(f.carriedToYear.carriedForward)}.</div>` : ''}
        ${(f?.carriedToYear?.notes || []).map(n => `<div class="w2-extra-hint">${escapeHtml(n)}</div>`).join('')}
        ${renderDocList('form172facts', 'This year\'s own loss (Form 172 Part I)', [((_j = this.state.otherIncome).form172Facts ?? (_j.form172Facts = {}))], FORM_172_FACT_FIELDS, '', undefined, true)}
        ${(f?.ofYear?.notes || ['This year\'s return has no net operating loss.']).map(n => `<div class="w2-extra-hint">${escapeHtml(n)}</div>`).join('')}`;
        }
        else if (entry.key === 'form-4972-lump-sum') {
            const f = this.figureReturn().form4972;
            const pensionForms = (this.state.otherIncome.sources || []).filter(s => s.type === '1099-R');
            const lumpSumFields = [{ key: 'sourceId', label: 'Form 1099-R', kind: 'select', options: [['', 'Choose the form'], ...pensionForms.map(s => [String(s.id), `${s.payer || 'Payer'}: ${formatCurrency(Number(s.amount) || 0)}`])] }, ...LUMP_SUM_DISTRIBUTION_FIELDS];
            inputsHtml = `${renderDocList('lumpsumdistributions', 'Lump sums from a pension or profit-sharing plan', (this.state.otherIncome.lumpSumDistributions || []), lumpSumFields, '+ Add lump sum')}
        <div class="w2-extra-hint">Enter the Form 1099-R in its own panel first; its taxable amount (box 2a) and withholding are read from there.</div>
        ${(f?.forms || []).map(form => `<div class="w2-extra-hint">Form 4972 for ${escapeHtml(form.participant)}: ${form.usesCapitalGainElection ? `line 7 ${formatCurrencyExact(form.lines['7'])}. ` : ''}${form.usesTenYearOption ? `Line 10 ${formatCurrencyExact(form.lines['10'])}, line 29 ${formatCurrencyExact(form.lines['29'])}. ` : ''}Tax added to Form 1040 line 16: ${formatCurrencyExact(form.tax)}.</div>`).join('')}
        ${(f?.notes || []).map(n => `<div class="w2-extra-hint">${escapeHtml(n)}</div>`).join('')}`;
        }
        else if (entry.key === 'form-982-canceled-debt') {
            const f = this.figureReturn().form982;
            const debtFields = [...CANCELED_DEBT_FIELDS, { key: 'usedIn', label: 'Business, farm or rental debt: used in', kind: 'select', options: businessFarmAndRentalOptions('None of these') }];
            const facts = [((_k = this.state.otherIncome).form982Facts ?? (_k.form982Facts = {}))];
            const attributeLines = ['4', '5', '6', '7', '8', '9', '10a', '10b', '11a', '11b', '11c', '12', '13'];
            inputsHtml = `${renderDocList('canceleddebts', 'Canceled debts (Form 1099-C)', (this.state.otherIncome.canceledDebts || []), debtFields, '+ Add canceled debt')}
        <div class="w2-extra-hint">If the lender also took the property, enter that sale separately (capital gains, or sales of business property): it can have its own gain or loss.</div>
        ${renderDocList('insolvencyworksheet', 'What you owed and owned right before the first cancellation (not needed in bankruptcy)', facts, INSOLVENCY_WORKSHEET_FIELDS, '', undefined, true)}
        ${renderDocList('form982facts', 'Other facts for Form 982', facts, FORM_982_FACT_FIELDS, '', undefined, true)}
        ${renderDocList('form982properties', 'Property you hold on the first day of next year', (this.state.otherIncome.form982Properties || []), FORM_982_PROPERTY_FIELDS, '+ Add property')}
        ${f ? `<div class="w2-extra-hint">Insolvency (worksheet line 38): ${formatCurrencyExact(f.insolvencyWorksheet['38'])}. Left out of income (Form 982 line 2): ${formatCurrencyExact(f.lines['2'])}. Income: ${formatCurrencyExact(f.taxable)}.</div>
        <div class="w2-extra-hint">${attributeLines.filter(line => f.lines[line] > 0).map(line => `Line ${line}: ${formatCurrencyExact(f.lines[line])}`).join('. ')}</div>` : ''}
        ${(f?.notes || []).map(n => `<div class="w2-extra-hint">${escapeHtml(n)}</div>`).join('')}`;
        }
        else if (entry.key === 'form-8815-savings-bonds') {
            const f = this.figureReturn().form8815;
            inputsHtml = `${renderDocList('savingsbondfacts', 'Bonds and education expenses (Form 8815)', [((_l = this.state.otherIncome).savingsBondFacts ?? (_l.savingsBondFacts = {}))], SAVINGS_BOND_FIELDS, '', undefined, true)}
        <div class="w2-extra-hint">Also enter the bond interest on a Form 1099-INT (box 3) with the whole amount.${f ? ` Interest left out of income (line 14): ${formatCurrencyExact(f.exclusion)}${f.lines['9'] !== undefined ? `; modified AGI (line 9) ${formatCurrencyExact(f.lines['9'])}` : ''}.` : ''}</div>
        ${(f?.notes || []).map(n => `<div class="w2-extra-hint">${escapeHtml(n)}</div>`).join('')}`;
        }
        else if (entry.key === 'form-4797-business-property-sales') {
            // Form 4797 (WP-F8): one row for each sale; a sold Form 4562 asset gives its cost, dates and depreciation.
            const sales = this.state.otherIncome?.form4797Sales || [];
            const assetOptions = [['', 'Not in the Depreciation and Amortization panel'],
                ...(this.state.otherIncome?.depreciableAssets || []).map(a => [String(a.id), a.description || `asset ${a.id}`])];
            const saleFields = [{ key: 'usedIn', label: 'Used in', kind: 'select', options: businessFarmAndRentalOptions('The asset\'s business, or none of these') },
                { key: 'depreciableAssetId', label: 'Asset in the Depreciation and Amortization panel', kind: 'select', options: assetOptions }, ...BUSINESS_PROPERTY_SALE_FIELDS];
            const f4797 = this.figureReturn().form4797;
            inputsHtml = `${renderDocList('form4797sale', 'Sales of business property (Form 4797)', sales, saleFields, '+ Add sale')}
        ${renderDocList('form4797facts', 'Form 4797 amounts from earlier years and other forms', [((_m = this.state.otherIncome).form4797Facts ?? (_m.form4797Facts = {}))], FORM_4797_FACT_FIELDS, '', undefined, true)}
        <div class="w2-extra-hint">Sell a building and its land as two rows, each with its part of the price. If a rental or farm was sold whole, mark that on the rental property too, so its earlier unallowed losses are released.</div>
        ${f4797 ? `<div class="w2-extra-hint">Form 4797: ${formatCurrencyExact(f4797.longTermCapitalGain)} to Schedule D line 11, ${formatCurrencyExact(f4797.scheduleOneLine4)} to Schedule 1 line 4, unrecaptured section 1250 gain ${formatCurrencyExact(f4797.unrecaptured1250Worksheet['9'] || 0)}.${f4797.sales.map(s => ` ${escapeHtml(s.description)}: gain or loss ${formatCurrencyExact(s.gain)}, ${formatCurrencyExact(s.ordinaryRecapture + s.ordinaryGainOrLoss)} of it ordinary (${s.firstEntry}).`).join('')}${f4797.notes.map(n => ' ' + escapeHtml(n)).join('')}</div>` : ''}`;
        }
        else if (entry.key === 'form-4562-depreciation') {
            // Form 4562: each asset and amortized cost names the business, farm, rental property or job it serves.
            const usedInOptions = businessFarmAndRentalOptions('Choose the business, farm or rental property');
            const homeImprovementOptions = (this.state.otherIncome?.homesUsedForBusiness || []).map(rowOfTheHome => [keyOfHomeActivity(rowOfTheHome), `Improvement to a home used for business: ${nameOfHome(rowOfTheHome)}`]);
            const employeeJobOptions = (this.state.adjustments?.employeeBusinessExpenseForms || []).map((employeeExpenseForm, i) => [`employee:${employeeExpenseForm.id}`, `Form 2106: job ${i + 1}`]);
            const assetFields = [{ key: 'usedIn', label: 'Used in', kind: 'select', options: [...usedInOptions, ...homeImprovementOptions, ...employeeJobOptions] }, ...DEPRECIABLE_ASSET_FIELDS];
            const amortizedCostFields = [{ key: 'usedIn', label: 'Used in', kind: 'select', options: [...usedInOptions, ['timber', 'Timber held outside a business (Schedule 1 line 24d)']] }, ...AMORTIZED_COST_FIELDS];
            const { form4562, amortizationOfYear: figuredAmortizationOfYear } = this.figureReturn();
            const figuredCostNote = (indexOfAmortizedCost) => {
                const figuredAmortizedCost = figuredAmortizationOfYear?.figuredAmortizedCosts.find(amortizedCostToMatch => amortizedCostToMatch.id === this.state.otherIncome.amortizedCosts?.[indexOfAmortizedCost]?.id);
                return figuredAmortizedCost ? `Code section ${figuredAmortizedCost.codeSectionOfCost}, from ${figuredAmortizedCost.firstMonthAmortized}: ${formatCurrencyExact(figuredAmortizedCost.deductionThisYear)} this year.` : '';
            };
            inputsHtml = `${renderDocList('depreciableasset', 'Depreciable assets (Form 4562)', (this.state.otherIncome?.depreciableAssets || []), assetFields, '+ Add asset')}
        ${renderDocList('amortizedcost', `Costs to amortize (${this.state.year >= 2026 ? 'Form 4562-B' : 'Form 4562 Part VI'})`, (this.state.otherIncome?.amortizedCosts || []), amortizedCostFields, '+ Add cost', figuredCostNote)}
        ${renderDocList('form4562facts', 'Form 4562 amounts from last year', [((_o = this.state.otherIncome).form4562Facts ?? (_o.form4562Facts = {}))], FORM_4562_FACT_FIELDS, '', undefined, true)}
        <div class="w2-extra-hint">Add the business (Business Expenses), the farm (Farm by Line), the rental property (Rental Real Estate) or the job (Employee Business Expenses) first. Its depreciation then comes from here and the amount typed there is ignored. A vehicle used in a job goes in the Employee Business Expenses panel.</div>
        ${form4562 ? `<div class="w2-extra-hint">Form 4562: section 179 ${formatCurrencyExact(form4562.lines['12'])} (carried to next year ${formatCurrencyExact(form4562.lines['13'])}), special allowance ${formatCurrencyExact(form4562.lines['14'] + form4562.lines['25'])}, other depreciation ${formatCurrencyExact(form4562.lines['22'] - form4562.lines['12'] - form4562.lines['14'] - form4562.lines['25'])}${form4562.midQuarterConvention ? ' (mid-quarter convention)' : ''}; line 22 ${formatCurrencyExact(form4562.lines['22'])}.</div>` : ''}
        ${[...(form4562?.notes || []), ...(figuredAmortizationOfYear?.notesOnAmortization || [])].map(textOfNote => `<div class="w2-extra-hint">${escapeHtml(textOfNote)}</div>`).join('')}
        ${renderFiguredWorksheet('Form 4562, line by line', form4562WorksheetLines(this.state.year, this.state.filingStatus === 'married_separate', form4562?.lines), form4562?.lines)}
        ${(form4562?.assets || []).map(figuredDepreciableAsset => renderFiguredWorksheet(titleOfAssetWorksheet(figuredDepreciableAsset), DEPRECIABLE_ASSET_LINES, figuredDepreciableAsset.workingOfAsset)).join('')}
        ${renderFiguredWorksheet(this.state.year >= 2026 ? 'Form 4562-B, line by line' : 'Form 4562 Part VI, line by line', amortizationTotalLines(this.state.year), figuredAmortizationOfYear?.amortizationFormLines)}
        ${(figuredAmortizationOfYear?.figuredAmortizedCosts || []).map(figuredAmortizedCost => renderFiguredWorksheet(`${figuredAmortizedCost.description}: amortization`, AMORTIZED_COST_LINES, figuredAmortizedCost.workingOfCost)).join('')}`;
        }
        else if (entry.key === 's1a-tips') {
            const tips = this.figureReturn().additionalDeductionsCalc.tips;
            const typed = Number(this.state.additionalDeductions?.qualifiedTips) || 0;
            const rows = tips ? [
                ...tips.employee.filter(r => r.qualified > 0 || r.note).map(r => `${escapeHtml(r.employer)}: ${formatCurrency(r.qualified)}${r.note ? ` (${escapeHtml(r.note)})` : ''}`),
                ...tips.business.map(r => `${escapeHtml(r.name)}: ${formatCurrency(r.qualified)} of ${formatCurrency(r.tips)} (net income limit ${formatCurrency(r.netIncomeLimit)})`),
            ] : [];
            inputsHtml = `${typed > 0 ? numBox(entry.inputIds[0], 'Qualified tips as one amount (older entry; used only while no tip details are entered on W-2s or 1099s)') : ''}
        <div class="w2-extra-hint">Tips come from each W-2 (occupation code, box 7 / box 14 for 2025, code TP for 2026, Form 4137) and from 1099-NEC and 1099-K panels (qualified tips and occupation code), for a person with an SSN valid for employment. Not allowed when married filing separately.${rows.length ? ` Counted: ${rows.join('; ')}.` : ''}${tips ? ` Deduction ${formatCurrency(tips.deduction)}.` : ''}</div>`;
        }
        else if (entry.key === 's1a-overtime') {
            const ot = this.figureReturn().additionalDeductionsCalc.overtime;
            const typed = Number(this.state.additionalDeductions?.qualifiedOvertime) || 0;
            const rows = ot ? ot.rows.map(r => `${escapeHtml(r.payer)}: ${formatCurrency(r.qualified)} (${escapeHtml(r.how)})`) : [];
            inputsHtml = `${typed > 0 ? numBox(entry.inputIds[0], 'Qualified overtime as one amount (older entry; used only while no overtime details are entered on W-2s or 1099s)') : ''}
        <div class="w2-extra-hint">Overtime comes from each W-2 (2025: an overtime amount from your pay records or box 14; 2026: box 12 code TT) and from 1099-NEC / 1099-MISC panels, for a person with an SSN valid for employment. Not allowed when married filing separately.${rows.length ? ` Counted: ${rows.join('; ')}.` : ''}${ot ? ` Deduction ${formatCurrency(ot.deduction)}.` : ''}</div>`;
        }
        else if (entry.key === 's1a-car-loan') {
            const loans = this.state.additionalDeductions?.vehicleLoans;
            const car = this.figureReturn().additionalDeductionsCalc.carLoan;
            inputsHtml = `${loans ? '' : numBox(entry.inputIds[0], 'Car loan interest as one amount (older entry; used until a vehicle is added below)')}
        ${renderDocList('vehicleloan', 'Vehicle loans (Schedule 1-A line 22)', (loans || []), VEHICLE_LOAN_FIELDS, '+ Add vehicle', i => {
                const r = car?.rows[i];
                return r ? (r.fails.length ? `Not counted: ${r.fails.map(escapeHtml).join(', ')}.` : `Counted: ${formatCurrency(r.qualified)}.`) : '';
            })}
        ${car ? `<div class="w2-extra-hint">Deduction ${formatCurrency(car.deduction)} (limit $10,000, reduced by $200 per $1,000 or part of modified AGI over $100,000 / $200,000 joint).</div>` : ''}`;
        }
        else if (entry.key === 's1a-seniors') {
            const sr = this.figureReturn().additionalDeductionsCalc.senior;
            const names = { taxpayer: 'You', spouse: 'Spouse' };
            const people = sr && !sr.fromTypedCount ? sr.people.map(p => `${names[p.who]}: ${p.qualifies ? 'yes' : `no${p.reason ? ` (${escapeHtml(p.reason)})` : ''}`}`).join('; ') : '';
            inputsHtml = `${sr?.fromTypedCount ? numBox(entry.inputIds[0], 'Number of you and your spouse age 65 or older (older entry; used until a date of birth is entered in the household panel)', true) : ''}
        <div class="w2-extra-hint">Each person with an SSN valid for employment who was 65 by the end of the year, from the dates of birth in the household panel. Not allowed when married filing separately.${people ? ` ${people}.` : ''}${sr ? ` Deduction ${formatCurrency(sr.deduction)}.` : ''}</div>`;
        }
        else if (entry.key === 'cred-child-care') {
            // Form 2441 line 9b, Worksheet A (WP-F6b): last year's expenses paid this year, with last year's figures.
            const py = this.state.year - 1;
            const sp = this.state.dependents?.priorYearCareExpenses?.priorSpouseEarnedIncome;
            const wa = this.figureReturn().creditsCalc.form2441WorksheetA;
            const careExpenseTotals = this.figureReturn().careExpenseTotals || { fromThirteenthBirthday: 0, countedCareExpenses: 0 };
            inputsHtml = `${numBox(entry.inputIds[0])}
        <div class="w2-extra-hint">Care for a child counts only until the 13th birthday, unless the child can't care for themselves.${careExpenseTotals.fromThirteenthBirthday > 0 ? ` ${formatCurrencyExact(careExpenseTotals.fromThirteenthBirthday)} of care from a 13th birthday on is taken off, so ${formatCurrencyExact(careExpenseTotals.countedCareExpenses)} counts.` : ' If a child turned 13 this year, enter the care paid from that day on with the child, under You, Your Spouse & Dependents.'}</div>
        <details style="margin-top:0.5rem;"${(Number(this.state.dependents?.priorYearCareExpenses?.paidThisYear) || 0) > 0 ? ' open' : ''}>
          <summary>${py} care expenses paid in ${this.state.year} (Form 2441 line 9b)</summary>
          <div class="panel-multi-inputs">
            ${numBox('input-care-prior-paid', `${py} qualified expenses paid in ${this.state.year} (Worksheet A line 2)`)}
            ${numBox('input-care-prior-line3', `${py} Form 2441 line 3 (line 1)`)}
            ${numBox('input-care-prior-persons', `Qualifying persons in ${py} (line 4)`, true)}
            ${numBox('input-care-prior-benefits', `${py} dependent care benefits, Form 2441 lines 24 and 25 (line 5)`)}
            ${numBox('input-care-prior-earned', `Your ${py} earned income (line 7)`)}
            <div><label for="input-care-prior-spouse-earned" class="panel-input-label">Spouse's ${py} earned income, if married then (line 7)</label>
              <div class="w2-input-wrapper"><span class="currency-symbol">$</span><input type="number" step="any" class="w2-input" id="input-care-prior-spouse-earned" value="${sp === undefined ? '' : sp}" placeholder="—"></div></div>
            ${numBox('input-care-prior-line6', `${py} Form 2441 line 6 (line 9)`)}
            ${numBox('input-care-prior-agi', `${py} adjusted gross income (line 11)`)}
          </div>
          ${wa ? `<div class="w2-extra-hint">Worksheet A: line 10 ${formatCurrency(wa['10'])} × ${wa['12'].toFixed(2)} = ${formatCurrencyExact(wa['13'])} on line 9b. Attach the worksheet or a statement with the care provider and the person cared for.</div>` : ''}
        </details>
        ${(() => {
                var _a;
                const facts = ((_a = this.state.dependents).dependentCareBenefitFacts ?? (_a.dependentCareBenefitFacts = {}));
                const p3 = this.figureReturn().form2441PartIII;
                return `${renderDocList('carebenefitfacts', 'Dependent care benefits beyond W-2 box 10 (Form 2441 Part III)', [facts], DEPENDENT_CARE_BENEFIT_FACT_FIELDS, '', undefined, true)}
          ${p3 ? `<div class="w2-extra-hint">Part III: line 15 ${formatCurrency(p3.lines['15'])}, excluded (line 25) ${formatCurrency(p3.lines['25'])}, deductible (line 24) ${formatCurrency(p3.lines['24'])}, taxable on Form 1040 line 1e (line 26) ${formatCurrency(p3.lines['26'])}.</div>` : ''}`;
            })()}`;
        }
        else if (entry.key === 'unreported-tips-4137') {
            // Form 1040 line 1c / Form 4137: tips not reported to the employer, at least the W-2 box 8 allocated tips.
            const oi = this.state.otherIncome;
            const joint = this.state.filingStatus === 'married_joint';
            const r = this.figureReturn();
            const box8 = (this.state.w2s || []).reduce((t, w) => t + (Number(w.box8) || 0), 0);
            inputsHtml = `<div class="panel-multi-inputs">
          ${numBox(entry.inputIds[0], joint ? 'Your tips not reported to your employer' : 'Tips not reported to your employer')}
          ${joint ? numBox('input-unreported-tips-spouse', 'Your spouse\'s tips not reported to their employer') : ''}
        </div>
        ${renderDocList('tipemployer', 'Or list each employer (Form 4137 line 1; rows replace the amount above for that person)', (oi.tipEmployers || []), TIP_EMPLOYER_FIELDS, '+ Add employer')}
        <label class="household-check"><input type="checkbox" id="check-allocated-tips-records"${oi.allocatedTipsRecordsShowLess ? ' checked' : ''}> I have records showing my unreported tips are less than the W-2 box 8 allocated tips</label>
        <div class="w2-extra-hint">${box8 > 0 ? `W-2 box 8 allocated tips: ${formatCurrency(box8)}. Unless the box above is checked, line 1c includes at least that amount for each person. ` : ''}Line 1c: ${formatCurrency(r.incomeLines?.['1c'] || 0)}; Form 4137 social security and Medicare tax: ${formatCurrencyExact(r.otherTaxesCalc.unreportedTipsFicaTax || 0)}.</div>`;
        }
        else if (entry.key === 'wages-form-8919') {
            // Form 1040 line 1g / Form 8919: wages from firms that treated the worker as an independent contractor.
            const r = this.figureReturn();
            const missingCode = (this.state.otherIncome.uncollectedTaxWageFirms || []).some(f => (Number(f.wages) || 0) > 0 && !f.reasonCode);
            inputsHtml = `${renderDocList('form8919firm', 'Firms (Form 8919 lines 1-5)', (this.state.otherIncome.uncollectedTaxWageFirms || []), FORM_8919_FIRM_FIELDS, '+ Add firm')}
        <div class="w2-extra-hint">Line 1g: ${formatCurrency(r.incomeLines?.['1g'] || 0)}; Form 8919 social security and Medicare tax (Schedule 2 line 6): ${formatCurrencyExact(r.otherTaxesCalc.uncollectedWagesFicaTax || 0)}. If none of the reason codes applies, use code G and file Form SS-8 by the date you file the return.${missingCode ? ' Choose a reason code for each firm.' : ''}</div>`;
        }
        else if (entry.key === 'adj-archer-msa') {
            // Schedule 1 line 23 / Form 8853 Part I.
            const r = this.figureReturn();
            const parts = r.form8853PartI || [];
            inputsHtml = `${renderDocList('archermsa', 'Archer MSAs (Form 8853 Part I)', (this.state.adjustments.archerMsaAccounts || []), ARCHER_MSA_FIELDS, '+ Add account')}
        ${renderDocList('msadistribution', 'Distributions (Form 8853 Part II and Section B)', (this.state.adjustments.msaDistributions || []), MSA_DISTRIBUTION_FIELDS, '+ Add distributions')}
        ${renderDocList('longtermcarepayment', 'Long-term care payments, Form 1099-LTC (Form 8853 Section C)', (this.state.adjustments.longTermCarePayments || []), LONG_TERM_CARE_PAYMENT_FIELDS, '+ Add insured person or period')}
        ${(r.form8853SectionC?.sections || []).map(section => `<div class="w2-extra-hint">${escapeHtml(section.insuredName)}: line 20 ${formatCurrency(section.lines['20'] || 0)}, line 25 (limit) ${formatCurrency(section.lines['25'] || 0)}, line 26 (taxable, Schedule 1 line 8e) ${formatCurrency(section.lines['26'])}.</div>`).join('')}
        ${r.form8853PartII ? `<div class="w2-extra-hint">Taxable (Schedule 1 line 8e): line 8 ${formatCurrency(r.form8853PartII['8'])}, line 12 ${formatCurrency(r.form8853PartII['12'])}; additional tax: line 9b ${formatCurrency(r.form8853PartII['9b'])} (Schedule 2 line 17e), line 13b ${formatCurrency(r.form8853PartII['13b'])} (line 17f).</div>` : ''}
        <div class="w2-extra-hint">Schedule 1 line 23: ${formatCurrency(r.schedule1AdjustmentLines?.['23'] || 0)}.${parts.map(p => ` ${p.owner === 'spouse' ? 'Spouse' : 'You'}: line 3 ${formatCurrency(p.lines['3'] || 0)}, line 4 ${formatCurrency(p.lines['4'] || 0)}, line 5 ${formatCurrency(p.lines['5'] || 0)}.`).join('')}${parts.flatMap(p => p.notes).map(n => ' ' + escapeHtml(n)).join('')}</div>`;
        }
        else if (entry.key === 'adj-employee-business-expenses') {
            const result = this.figureReturn().form2106;
            const joint = this.state.filingStatus === 'married_joint';
            const forms = this.state.adjustments.employeeBusinessExpenseForms || [];
            const expenseFields = [...(joint ? [{ key: 'owner', label: 'Whose', kind: 'select', options: [['taxpayer', 'You'], ['spouse', 'Your spouse']] }] : []), ...EMPLOYEE_BUSINESS_EXPENSE_FIELDS];
            const vehicleFields = [...(forms.length > 1 ? [{ key: 'formId', label: 'Used in', kind: 'select', options: forms.map((f, i) => [String(f.id), `Job ${i + 1}`]) }] : []), ...employeeVehicleFields(this.state.year)];
            inputsHtml = `${renderDocList('employeeexpenses', 'Job expenses (Form 2106 Part I)', forms, expenseFields, '+ Add job expenses')}
        ${forms.length ? renderDocList('employeevehicles', 'Vehicles used in the job (Part II)', (this.state.adjustments.employeeVehicles || []), vehicleFields, '+ Add vehicle') : ''}
        ${(result?.forms || []).map(f => `<div class="w2-extra-hint">Form 2106: line 1 (vehicles) ${formatCurrencyExact(f.lines['1'])}, line 8 ${formatCurrencyExact(f.lines['8A'])} and meals ${formatCurrencyExact(f.lines['8B'])}, line 10 ${formatCurrencyExact(f.lines['10'])}. Deducted on ${f.category === 'impairmentRelated' ? 'Schedule A' : 'Schedule 1 line 12'}: ${formatCurrencyExact(f.deduction)}.</div>`).join('')}
        ${(result?.notes || []).map(n => `<div class="w2-extra-hint">${escapeHtml(n)}</div>`).join('')}`;
        }
        else if (entry.key === 'adj-military-moving') {
            // Schedule 1 line 14 / Form 3903.
            const mf = this.state.adjustments.movingExpenseForm || {};
            const r = this.figureReturn();
            const f = r.form3903;
            const late = this.state.year >= 2026;
            inputsHtml = `${f ? '' : numBox(entry.inputIds[0], 'Moving expense deduction as one amount (older entry; used until the form below is filled in)')}
        <label class="household-check"><input type="checkbox" id="check-moving-certified"${mf.certified ? ' checked' : ''}> I certify that I am a member of the Armed Forces on active duty and, due to a military order, I, my spouse or my dependents moved because of a permanent change of station${late ? ', or I am a member of the intelligence community who moved because of a change in assignment that requires relocation' : ''}</label>
        <div class="panel-multi-inputs">
          ${numBox('input-moving-transportation', 'Line 1: transportation and storage of household goods and personal effects')}
          ${numBox('input-moving-travel', 'Line 2: travel and lodging to the new home (no meals), other than car mileage')}
          ${numBox('input-moving-miles', late ? 'Line 2: miles driven in your own vehicle before July 1, 2026 (20.5 cents a mile)' : 'Line 2: miles driven in your own vehicle (21 cents a mile)')}
          ${late ? numBox('input-moving-miles-after-june', 'Line 2: miles driven after June 30, 2026 (23.5 cents a mile)') : ''}
        </div>
        <div class="w2-extra-hint">${f ? `Line 3 ${formatCurrency(f['3'])}; line 4 (W-2 box 12 code P) ${formatCurrency(f['4'])}; line 5 (Schedule 1 line 14) ${formatCurrency(f['5'])}.${f.reimbursementOverExpenses > 0 ? ` The reimbursement over the expenses, ${formatCurrency(f.reimbursementOverExpenses)}, is income on Form 1040 line 1h.` : ''}` : 'Don\'t include moving or storage services the government provided, or expenses paid by an allowance you don\'t include in income.'}</div>
        ${personOfAdjustment('movingexpensesperson', MOVING_EXPENSES_PERSON_FIELDS)}`;
        }
        else if (entry.key === 'adj-educator') {
            // Schedule 1 line 11: each eligible educator's qualified expenses, each limited to $300 ($350 from 2026).
            const adj = this.state.adjustments;
            const joint = this.state.filingStatus === 'married_joint';
            const legacy = !adj.educatorExpensesByPerson && (Number(adj.educatorExpenses) || 0) > 0;
            inputsHtml = `${legacy ? numBox(entry.inputIds[0], 'Educator expenses as one amount (older entry; up to twice the limit on a joint return until amounts are entered for each educator below)') : ''}
        <div class="panel-multi-inputs">
          ${numBox('input-adj-educator-taxpayer', 'Your qualified expenses as an eligible educator')}
          ${joint ? numBox('input-adj-educator-spouse', 'Your spouse\'s qualified expenses as an eligible educator') : ''}
        </div>
        <div class="w2-extra-hint">Each educator can deduct up to ${formatCurrency(this.state.year >= 2026 ? 350 : 300)}. Reduce the expenses by tax-free savings bond interest, qualified tuition program and Coverdell distributions, and reimbursements not in W-2 box 1.</div>`;
        }
        else if (entry.key === 'adj-se-health') {
            // Schedule 1 line 17, Self-Employed Health Insurance Deduction Worksheet.
            const adj = this.state.adjustments;
            const joint = this.state.filingStatus === 'married_joint';
            const seHealthResult = this.figureReturn();
            const ws = seHealthResult.selfEmployedHealthInsuranceWorksheet;
            const healthPlans = adj.selfEmployedHealthPlans || [];
            const planBusinessOptions = [...selfEmploymentIncomeOptions('Self-employment income not linked to a business'),
                ['s_corporation', 'S corporation in which you own more than 2%']];
            const planFields = [{ key: 'businessKey', label: 'Plan established under', kind: 'select', options: planBusinessOptions },
                ...(joint ? [{ key: 'owner', label: 'Whose (S corporation or income not linked to a business)', kind: 'select', options: [['taxpayer', 'You'], ['spouse', 'Your spouse']] }] : []), ...SELF_EMPLOYED_HEALTH_PLAN_FIELDS];
            const insuredFields = [...LONG_TERM_CARE_INSURED_FIELDS, { key: 'planId', label: 'Under the plan', kind: 'select', options: healthPlans.map((p, i) => [String(p.id), `Plan ${i + 1}`]) }];
            const f7206 = seHealthResult.form7206;
            inputsHtml = `<div class="panel-multi-inputs">
          ${numBox(entry.inputIds[0], 'Premiums for coverage under the business (not for months you or your spouse could join an employer\'s subsidized plan)')}
          ${numBox('input-adj-se-health-scorp-wages', 'More-than-2% S corporation shareholder: Medicare wages (W-2 box 5) from that corporation')}
        </div>
        ${joint ? `<label class="panel-input-label">Plan established under the business of <select id="select-adj-se-health-owner" class="w2-input">
          <option value="taxpayer"${adj.seHealthInsuranceOwner === 'spouse' ? '' : ' selected'}>You</option>
          <option value="spouse"${adj.seHealthInsuranceOwner === 'spouse' ? ' selected' : ''}>Your spouse</option>
        </select></label>` : ''}
        ${ws && ws.line1 > 0 ? `<div class="w2-extra-hint">Worksheet: line 1 ${formatCurrencyExact(ws.line1)}; line 2 (net profit less Schedule 1 lines 15 and 16, or the S corporation wages) ${formatCurrencyExact(ws.line2)}; line 17 ${formatCurrencyExact(ws.line3)}. Add a plan below instead with more than one self-employment source, long-term care premiums, Form 2555 or a Marketplace plan with the premium tax credit.</div>` : ''}
        ${renderDocList('sehealthplan', 'Health plans by business (Form 7206; used instead of the amounts above)', healthPlans, planFields, '+ Add plan')}
        ${healthPlans.length ? renderDocList('longtermcareinsured', 'Long-term care insurance, one row per person', (adj.longTermCareInsured || []), insuredFields, '+ Add person') : ''}
        ${healthPlans.some(p => p.isMarketplacePlan) ? renderDocList('healthdeductionmethod', 'With the premium tax credit (Pub. 974)', [adj], [{ key: 'healthDeductionWithPremiumTaxCreditMethod', label: 'Method', kind: 'select', options: [['iterative', 'Iterative (usually the larger benefit)'], ['simplified', 'Simplified']] }], '', undefined, true) : ''}
        ${(f7206?.forms || []).map(f => `<div class="w2-extra-hint">Form 7206, ${escapeHtml(planBusinessOptions.find(([key]) => key === f.businessKey)?.[1] || (f.businessKey.startsWith('s_corporation') ? 'S corporation' : 'self-employment'))}: premiums (line 3) ${formatCurrencyExact(f.lines['3'])}, income limit (line 13) ${formatCurrencyExact(f.lines['13'])}, deduction ${formatCurrencyExact(f.deduction)}.</div>`).join('')}
        ${(seHealthResult.scheduleOneNotes || []).filter(n => n.startsWith('Schedule 1 line 17') || n.startsWith('Form 7206')).map(n => `<div class="w2-extra-hint">${escapeHtml(n)}</div>`).join('')}`;
        }
        else if (entry.key === 'cred-estimated-payments') {
            // Form 1040 line 26, and line 36 (the part of the overpayment applied to next year's estimated tax).
            const r = this.figureReturn();
            const o = r.overpaymentLines;
            inputsHtml = `<div class="panel-multi-inputs">
          ${numBox('input-estimated-payments', 'Estimated tax paid for this year, with last year\'s overpayment applied to it (line 26)')}
          ${numBox('input-other-forms-withholding', 'Tax withheld shown on Forms 1042-S, 8805 and 8288-A (line 25c; attach the forms)')}
          ${numBox('input-overpayment-applied', 'Part of this year\'s overpayment to apply to next year\'s estimated tax (line 36)')}
        </div>
        ${o && o.line36 > 0 ? `<div class="w2-extra-hint">Line 34 ${formatCurrencyExact(o.line34)}: line 35a refund ${formatCurrencyExact(o.line35a)}, line 36 applied ${formatCurrencyExact(o.line36)}. This choice can't be changed later.</div>` : ''}${(r.form1040Notes || []).filter(n => n.startsWith('Line 36')).map(n => `<div class="w2-extra-hint">${escapeHtml(n)}</div>`).join('')}
        ${renderDocList('estimatedpayment', 'Estimated tax payments with dates (Form 2210; when entered, their total replaces the amount above)', (this.state.dependents.estimatedTaxPaymentRows || []), ESTIMATED_TAX_PAYMENT_FIELDS, '+ Add payment')}
        ${renderDocList('prioryeartax', 'Last year\'s return (Form 2210 line 8)', [((_p = this.state).priorYearReturn ?? (_p.priorYearReturn = {}))], PRIOR_YEAR_TAX_FIELDS, '', undefined, true)}
        ${renderDocList('form2210facts', 'Form 2210 (optional)', [((_q = this.state.dependents).form2210Facts ?? (_q.form2210Facts = {}))], FORM_2210_FACT_FIELDS, '', undefined, true)}
        ${renderDocList('annualizedincome', 'Schedule AI: income from January 1 to March 31, May 31 and August 31 (enter all three to try the annualized method)', (this.state.dependents.form2210Facts?.annualizedIncomePeriods || []), ANNUALIZED_INCOME_PERIOD_FIELDS, (this.state.dependents.form2210Facts?.annualizedIncomePeriods || []).length < 3 ? '+ Add period' : '')}
        ${r.form2210 ? `<div class="w2-extra-hint">Form 2210: line 9 required annual payment ${formatCurrencyExact(r.form2210.lines['9'] ?? 0)}; penalty ${formatCurrencyExact(r.form2210.penalty)}${r.form2210.mustFile === 'no' ? '' : r.form2210.mustFile === 'page1' ? ' (file page 1 of Form 2210)' : ' (file Form 2210)'}.</div>` : ''}${(r.form1040Notes || []).filter(n => n.startsWith('Form 2210') || n.startsWith('Line 38') || n.startsWith('Line 26')).map(n => `<div class="w2-extra-hint">${escapeHtml(n)}</div>`).join('')}`;
        }
        else if (entry.key === 'cred-payment-plan') {
            const facts = ((_r = this.state.dependents).paymentPlanFacts ?? (_r.paymentPlanFacts = {}));
            inputsHtml = `<div class="w2-extra-hint">The routing and account numbers stay in the draft saved on this device. They are left out of "Export" files and the JSON text, so type them again after an import.</div>
        ${renderDocList('paymentplan', 'Form 9465', [facts], PAYMENT_PLAN_FIELDS, '', undefined, true)}
        ${renderForm9465Result(this.figureReturn().form9465)}`;
        }
        else if (entry.key === 'cred-refund-deposit') {
            const facts = ((_s = this.state.dependents).refundDepositFacts ?? (_s.refundDepositFacts = {}));
            const accounts = facts.accounts || [];
            inputsHtml = `<div class="w2-extra-hint">The routing and account numbers stay in the draft saved on this device. They are left out of "Export" files and the JSON text, so type them again after an import.</div>
        ${renderDocList('refundaccount', 'Accounts (one for Form 1040 lines 35b to 35d; two or three for Form 8888)', accounts, REFUND_DEPOSIT_ACCOUNT_FIELDS, accounts.length < 3 ? '+ Add account' : '')}
        ${this.state.year <= 2024 ? renderDocList('refundpapercheck', 'Paper check', [facts], REFUND_PAPER_CHECK_FIELDS, '', undefined, true) : ''}
        ${renderRefundDepositResult(this.figureReturn().refundDeposit)}`;
        }
        else if (entry.key === 'cred-injured-spouse') {
            const facts = ((_t = this.state.dependents).injuredSpouseFacts ?? (_t.injuredSpouseFacts = {}));
            inputsHtml = `${renderDocList('injuredspouse', 'Form 8379 Part I', [facts], INJURED_SPOUSE_FIELDS, '', undefined, true)}
        ${renderDocList('injuredspouseallocation', 'Part III column (b): the injured spouse\'s part of the joint return', [(facts.allocatedToInjuredSpouse ?? (facts.allocatedToInjuredSpouse = {}))], INJURED_SPOUSE_ALLOCATION_FIELDS, '', undefined, true)}
        ${renderForm8379Result(this.figureReturn().form8379)}`;
        }
        else if (entry.key === 'cred-amended-return') {
            const facts = ((_u = this.state.dependents).amendedReturnFacts ?? (_u.amendedReturnFacts = {}));
            const otherDrafts = this.draftsStore.drafts.filter(d => d.id !== this.draftsStore.activeId && d.state.year === this.state.year);
            inputsHtml = `<div class="w2-extra-hint">Keep the draft of the return you filed. Make a copy of it, correct the copy, and fill in this panel there.</div>
        ${otherDrafts.length ? `<div class="panel-multi-inputs"><label class="panel-input-label">Saved draft of the original return
          <select id="select-original-return-draft" class="w2-input">${otherDrafts.map(d => `<option value="${escapeHtml(d.id)}">${escapeHtml(d.name)}</option>`).join('')}</select></label>
          <button type="button" class="btn btn-outline btn-sm" id="btn-copy-original-return-amounts">Copy its amounts below</button></div>` : ''}
        ${renderDocList('originalreturn', 'Column A: the original return, or that return as the IRS or an earlier Form 1040-X changed it', [(facts.originalReturn ?? (facts.originalReturn = {}))], ORIGINAL_RETURN_FIELDS, '', undefined, true)}
        ${renderDocList('amendedreturnfacts', 'Payments and explanation', [facts], AMENDED_RETURN_FACT_FIELDS, '', undefined, true)}
        ${renderForm1040XResult(this.figureReturn().form1040X)}`;
        }
        else if (entry.key === 'cred-extension-request') {
            inputsHtml = `${renderDocList('extensionrequest', 'Form 4868', [((_v = this.state.dependents).extensionRequestFacts ?? (_v.extensionRequestFacts = {}))], EXTENSION_REQUEST_FIELDS, '', undefined, true)}
        ${renderDocList('extensionpayment', 'Payment with the request (the same amount as in Other Credits and Payments)', [((_w = this.state.dependents).scheduleThreeOtherCredits ?? (_w.scheduleThreeOtherCredits = {}))], EXTENSION_PAYMENT_FIELDS, '', undefined, true)}
        ${renderForm4868Result(this.figureReturn().form4868)}`;
        }
        else if (entry.key === 'cred-next-year-estimated-tax') {
            inputsHtml = `${renderDocList('nextyearestimatedtax', 'Form 1040-ES worksheet (an empty amount is taken from this year\'s return)', [((_x = this.state.dependents).nextYearEstimatedTaxFacts ?? (_x.nextYearEstimatedTaxFacts = {}))], NEXT_YEAR_ESTIMATED_TAX_FIELDS, '', undefined, true)}
        ${renderForm1040EsResult(this.figureReturn().form1040Es)}`;
        }
        else if (entry.key === 'itemized-casualty') {
            // Form 4684 (WP-F8): one row for each property; the typed amounts stay for returns without personal property rows.
            const casualtyRows = this.state.otherIncome?.casualtyProperties || [];
            const r = this.figureReturn();
            const f = r.form4684;
            const casualtyFields = [...CASUALTY_PROPERTY_FIELDS,
                { key: 'damagedAssetId', label: 'Business property: asset in the Depreciation and Amortization panel', kind: 'select', options: [['', 'Not in that panel'], ...(this.state.otherIncome?.depreciableAssets || []).map(depreciableAssetRow => [String(depreciableAssetRow.id), depreciableAssetRow.description || `asset ${depreciableAssetRow.id}`])] },
                { key: 'usedIn', label: 'Business property: used in', kind: 'select', options: businessFarmAndRentalOptions('None of these') }];
            inputsHtml = `${!f?.hasPersonalProperty ? `<div class="panel-multi-inputs">${numBox(entry.inputIds[0], 'Casualty loss as one amount (Form 4684 line 18 figured elsewhere; used until a personal property is entered)')}${numBox(entry.inputIds[1], 'Net qualified disaster loss as one amount (Form 4684 line 15)')}</div>` : ''}
        ${renderDocList('casualtyproperty', 'Property lost, damaged or stolen (Form 4684)', casualtyRows, casualtyFields, '+ Add property')}
        ${f?.hasPersonalProperty ? `<div class="w2-extra-hint">Personal property: gains (line 13) ${formatCurrencyExact(f.lines['13'])}, losses (line 14) ${formatCurrencyExact(f.lines['14'])}; net qualified disaster loss ${formatCurrencyExact(f.netQualifiedDisasterLoss)}, loss after 10% of AGI (line 18) ${formatCurrencyExact(f.lines['18'] || 0)}, net gain to Schedule D ${formatCurrencyExact(f.shortTermGain + f.longTermGain)}.</div>` : ''}
        ${f?.toForm4797 ? `<div class="w2-extra-hint">Business and investment property: ${formatCurrencyExact(f.toForm4797.line3Gain)} to Form 4797 line 3, ${formatCurrencyExact(f.toForm4797.line14)} to its Part II, ${formatCurrencyExact(f.incomeProducingPropertyLoss)} to Schedule A.</div>` : ''}
        ${(r.casualtyNotes || []).map(n => `<div class="w2-extra-hint">${escapeHtml(n)}</div>`).join('')}`;
        }
        else if (entry.key === 'cred-foreign-tax') {
            // Form 1116 (WP-F8): foreign income rows, carryovers and facts; the typed credit stays for returns without them.
            const d = this.state.dependents;
            const hasFacts = (d.form1116IncomeRows || []).length > 0 || (d.foreignTaxCarryovers || []).length > 0 || Object.values(d.form1116Facts || {}).some(v => Boolean(v));
            const r = this.figureReturn();
            const f = r.form1116;
            const categorySummary = f ? f.categories.map(c => ` ${c.category === 'passive' ? 'Passive' : 'General'}: foreign taxable income ${formatCurrencyExact(c.lines['17'])}, limit ${formatCurrencyExact(c.lines['23'])}, taxes available ${formatCurrencyExact(c.lines['14'])}, credit ${formatCurrencyExact(c.lines['24'])}.`).join('') : '';
            inputsHtml = `${!hasFacts ? `<div class="panel-multi-inputs">${numBox(entry.inputIds[0], 'Foreign tax credit as one amount (figured on a Form 1116 elsewhere; used until Form 1116 facts are entered)')}</div>` : ''}
        <div class="w2-extra-hint">Foreign tax on Forms 1099-INT (box 6), 1099-DIV (box 7) and K-1s is picked up from those forms. Up to $300 ($600 joint), all passive, it is claimed without Form 1116.</div>
        ${renderDocList('form1116income', 'Other foreign income already on the return (Form 1116 Part I)', (d.form1116IncomeRows || []), FORM_1116_INCOME_FIELDS, '+ Add foreign income')}
        ${renderDocList('foreigntaxcarryover', 'Unused foreign tax carried from earlier years (Schedule B (Form 1116))', (d.foreignTaxCarryovers || []), FOREIGN_TAX_CARRYOVER_FIELDS, '+ Add carryover')}
        ${renderDocList('form1116facts', 'Form 1116 facts', [(d.form1116Facts ?? (d.form1116Facts = {}))], FORM_1116_FACT_FIELDS, '', undefined, true)}
        ${f ? `<div class="w2-extra-hint">Form 1116:${categorySummary} Line 35 (Schedule 3 line 1) ${formatCurrencyExact(f.credit)}.${r.amtForm1116 && (r.otherTaxesCalc.form6251?.['8'] || 0) > 0 ? ` AMT foreign tax credit (Form 6251 line 8) ${formatCurrencyExact(r.otherTaxesCalc.form6251?.['8'] || 0)}.` : ''}${f.notes.map(n => ' ' + escapeHtml(n)).join('')}</div>` : ''}`;
        }
        else if (entry.key === 'cred-ptc-8962') {
            // Form 8962 (WP-F8): Forms 1095-A and the facts not on them; the two typed amounts remain for returns without a 1095-A.
            const statements = this.state.dependents.marketplaceStatements || [];
            const f = this.figureReturn().form8962;
            const repayLine = this.state.year >= 2026 ? '27' : '29';
            inputsHtml = `${statements.length === 0 ? `<div class="panel-multi-inputs">${numBox(entry.inputIds[0], 'Net premium tax credit as one amount (older entry; used until a Form 1095-A is entered)')}${numBox(entry.inputIds[1], `Excess advance credit to repay as one amount (Form 8962 line ${repayLine}; older entry)`)}</div>` : ''}
        ${renderDocList('marketplacestatement', 'Forms 1095-A (Health Insurance Marketplace Statement)', statements, MARKETPLACE_STATEMENT_FIELDS, '+ Add Form 1095-A')}
        ${renderDocList('premiumtaxcreditfacts', 'Form 8962 facts', [((_y = this.state.dependents).premiumTaxCreditFacts ?? (_y.premiumTaxCreditFacts = {}))], PREMIUM_TAX_CREDIT_FACT_FIELDS, '', undefined, true)}
        ${f ? `<div class="w2-extra-hint">Form 8962: family size ${f.lines['1']}, household income ${formatCurrency(f.lines['3'])} = ${f.lines['5']}% of the poverty line (${formatCurrency(f.lines['4'])})${f.lines['7'] !== undefined ? `, applicable figure ${f.lines['7'].toFixed(4)}, contribution ${formatCurrency(f.lines['8a'])}` : ''}. Line 24 credit ${formatCurrency(f.lines['24'])}, line 25 advance payments ${formatCurrency(f.lines['25'])}: net credit ${formatCurrency(f.netPremiumTaxCredit)} (Schedule 3 line 9), repayment ${formatCurrency(f.excessAdvancePaymentRepayment)} (Schedule 2 line 1a).${f.notes.map(n => ' ' + escapeHtml(n)).join('')}</div>` : ''}`;
        }
        else if (entry.key === 'cred-elderly-sched-r') {
            // Schedule R (WP-F8): facts row; the typed credit stays for returns without facts.
            const d = this.state.dependents;
            const facts = (d.scheduleRFacts ?? (d.scheduleRFacts = {}));
            const hasFacts = Object.values(facts).some(v => v !== undefined && v !== null && v !== '');
            const sr = this.figureReturn().scheduleR;
            inputsHtml = `${!hasFacts ? `<div class="panel-multi-inputs">${numBox(entry.inputIds[0], 'Credit as one amount (figured on a Schedule R elsewhere; used until the facts below are entered)')}</div>` : ''}
        ${renderDocList('schedulerfacts', 'Schedule R facts', [facts], SCHEDULE_R_FACT_FIELDS, '', undefined, true)}
        ${sr ? `<div class="w2-extra-hint">Schedule R: ${sr.box ? `box ${sr.box}, line 12 ${formatCurrencyExact(sr.lines['12'])}, line 18 ${formatCurrencyExact(sr.lines['18'])}, ` : ''}line 22 (Schedule 3 line 6d) ${formatCurrencyExact(sr.credit)}.${sr.notes.map(n => ' ' + escapeHtml(n)).join('')}</div>` : ''}`;
        }
        else if (entry.key === 'sched-h-household') {
            // Schedule H (WP-F8): employee rows and answers; the typed total stays for returns without employees.
            const d = this.state.dependents;
            const rows = d.householdEmployees || [];
            const r = this.figureReturn();
            const h = r.scheduleH;
            inputsHtml = `${rows.length === 0 ? `<div class="panel-multi-inputs">${numBox(entry.inputIds[0], 'Household employment taxes as one amount (figured on a Schedule H elsewhere; used until employees are entered)')}</div>` : ''}
        ${renderDocList('householdemployees', 'Household employees (Schedule H)', rows, HOUSEHOLD_EMPLOYEE_FIELDS, '+ Add employee')}
        ${rows.length > 0 ? renderDocList('schedulehfacts', 'Schedule H answers', [(d.scheduleHFacts ?? (d.scheduleHFacts = {}))], SCHEDULE_H_FACT_FIELDS, '', undefined, true) : ''}
        ${rows.length > 0 ? renderDocList('householdcontributions', 'More than one state, or a rate that changed during the year (Schedule H line 17, one row each; used instead of the single state above)', (d.householdUnemploymentContributionRows || []), HOUSEHOLD_UNEMPLOYMENT_CONTRIBUTION_FIELDS, '+ Add state or rate period') : ''}
        ${h ? `<div class="w2-extra-hint">Schedule H: social security and Medicare and withheld tax (line 8) ${formatCurrencyExact(h.lines['8'] || 0)}, FUTA ${formatCurrencyExact(h.lines['16'] ?? h.lines['24'] ?? 0)}, line 26 (Schedule 2 line 9) ${formatCurrencyExact(h.total)}.${h.notes.map(n => ' ' + escapeHtml(n)).join('')}</div>` : ''}
        ${(h?.lineSeventeenRows || []).map(contributionRow => renderFiguredWorksheet(`Line 17${contributionRow.state ? `, ${contributionRow.state}` : ''}, worked out`, SCHEDULE_H_LINE_17_COLUMNS, contributionRow.lineSeventeenColumns)).join('')}
        ${renderFiguredWorksheet('Credit for late contributions, worked out (Worksheet 1)', LATE_CONTRIBUTION_WORKSHEET_LINES, h?.worksheet1)}
        ${renderFiguredWorksheet('Credit reduction, worked out (Worksheet 2)', creditReductionWorksheetLines(h?.worksheet2), h?.worksheet2)}`;
        }
        else if (entry.key === 'tax-form-8814') {
            // Form 8814 (WP-F8): one row for each child whose interest and dividends the parents report.
            const r = this.figureReturn();
            const f = r.form8814;
            inputsHtml = `${renderDocList('form8814children', 'Form 8814: each child', (this.state.dependents.form8814Children || []), FORM_8814_CHILD_FIELDS, '+ Add child')}
        ${f ? `<div class="w2-extra-hint">Form 8814: qualified dividends to lines 3a and 3b ${formatCurrencyExact(f.qualifiedDividends)}, capital gain distributions to Schedule D line 13 ${formatCurrencyExact(f.capitalGainDistributions)}, Schedule 1 line 8z ${formatCurrencyExact(f.otherIncome)}, tax added to line 16 ${formatCurrencyExact(f.tax)}.${f.notes.map(n => ' ' + escapeHtml(n)).join('')}</div>` : ''}`;
        }
        else if (entry.key === 'tax-form-8615') {
            // Form 8615 (WP-F8): the parent's facts turn the form on; without them line 16 stays at the child's rate.
            const r = this.figureReturn();
            const f = r.form8615;
            inputsHtml = `<div class="w2-extra-hint">For a child under 18 at the end of the year, or 18, or a full-time student 19-23, whose earned income was not more than half of their support, with a parent alive at the end of the year and not filing jointly. The date of birth, full-time student and support answers are in the household section.</div>
        ${renderDocList('form8615facts', 'Form 8615: the parent\'s return', [((_z = this.state.dependents).form8615Facts ?? (_z.form8615Facts = {}))], FORM_8615_FACT_FIELDS, '', undefined, true)}
        ${f ? `<div class="w2-extra-hint">Form 8615: line 1 ${formatCurrencyExact(f.lines['1'])}, line 5 ${formatCurrencyExact(f.lines['5'])}${f.applies ? `, line 13 ${formatCurrencyExact(f.lines['13'])}, line 16 ${formatCurrencyExact(f.lines['16'])}, line 17 ${formatCurrencyExact(f.lines['17'])}, line 18 (Form 1040 line 16) ${formatCurrencyExact(f.lines['18'])}` : ''}.</div>` : ''}${(r.form1040Notes || []).filter(n => n.startsWith('Form 8615')).map(n => `<div class="w2-extra-hint">${escapeHtml(n)}</div>`).join('')}`;
        }
        else if (entry.key === 'sched3-other-credits') {
            const lines = this.figureReturn().creditsCalc.schedule3;
            inputsHtml = `${renderDocList('schedulethreeothercredits', 'Amounts from other forms', [((_0 = this.state.dependents).scheduleThreeOtherCredits ?? (_0.scheduleThreeOtherCredits = {}))], SCHEDULE_THREE_OTHER_CREDIT_FIELDS, '', undefined, true)}
        ${lines ? `<div class="w2-extra-hint">Schedule 3: line 7 ${formatCurrency(lines['7'] || 0)}, line 8 (Form 1040 line 20) ${formatCurrency(lines['8'] || 0)}, line 14 ${formatCurrency(lines['14'] || 0)}, line 15 (Form 1040 line 31) ${formatCurrency(lines['15'] || 0)}. A nonrefundable credit is limited to the tax left after the credits before it.</div>` : ''}`;
        }
        else if (entry.key === 'sched2-other-taxes') {
            const sched2Taxes = this.figureReturn();
            const lines = sched2Taxes.otherTaxesCalc.scheduleTwo;
            const form5329Summary = (sched2Taxes.form5329 || []).map(f => ` Form 5329 (${f.owner === 'spouse' ? 'spouse' : 'you'}): early distributions ${formatCurrencyExact(f.lines['1'] || 0)}, excepted ${formatCurrencyExact(f.lines['2'] || 0)}${f.exceptionNumber ? ` (exception ${f.exceptionNumber})` : ''}, total additional taxes ${formatCurrencyExact(f.total)}.${f.notes.map(n => ' ' + escapeHtml(n)).join('')}`).join('');
            inputsHtml = `${renderDocList('scheduletwoothertaxes', 'Amounts from other forms', [((_1 = this.state.dependents).scheduleTwoOtherTaxes ?? (_1.scheduleTwoOtherTaxes = {}))], SCHEDULE_TWO_OTHER_TAX_FIELDS, '', undefined, true)}
        ${renderDocList('form5329facts', 'Form 5329, Additional Taxes on Qualified Plans and Other Tax-Favored Accounts (one row per person; Part I comes from your Forms 1099-R)', (this.state.dependents.form5329Facts || []), FORM_5329_FACT_FIELDS, '+ Add Form 5329')}
        ${form5329Summary ? `<div class="w2-extra-hint">${form5329Summary.trim()}</div>` : ''}
        ${lines ? `<div class="w2-extra-hint">Schedule 2: line 1z ${formatCurrency(lines['1z'])}, line 3 (Form 1040 line 17) ${formatCurrency(lines['3'])}, line 18 ${formatCurrency(lines['18'])}, line 21 (Form 1040 line 23) ${formatCurrency(lines['21'])}.</div>` : ''}`;
        }
        else if (entry.key === 'foreign-earned-income-2555') {
            // Schedule 1-A lines 2a and 2d and Schedule A SALT worksheet lines 3a and 3d (WP-F7).
            inputsHtml = `${numBox(entry.inputIds[0])}
        <div class="panel-multi-inputs">${numBox('input-puerto-rico-excluded', 'Income from sources within Puerto Rico that you excluded (bona fide resident)')}${numBox('input-form4563-exclusion', 'American Samoa possession exclusion (Form 4563 line 15)')}</div>
        <div class="w2-extra-hint">These excluded amounts are added back to AGI for the Schedule 1-A deductions and the state and local tax limit (MAGI ${formatCurrency(this.figureReturn().additionalDeductionsCalc?.magi || 0)}).</div>`;
        }
        else if (entry.key === 'cred-children' || entry.key === 'cred-other-dependents' || entry.key === 'cred-age-blind') {
            inputsHtml = numBox(entry.inputIds[0], undefined, true);
        }
        else if (entry.key === 'adj-student-loan' || entry.key === 'adj-early-withdrawal-penalty') {
            inputsHtml = `${numBox(entry.inputIds[0])}
        ${entry.key === 'adj-student-loan' ? personOfAdjustment('studentloaninterestperson', STUDENT_LOAN_INTEREST_PERSON_FIELDS) : personOfAdjustment('earlywithdrawalpenaltyperson', EARLY_WITHDRAWAL_PENALTY_PERSON_FIELDS)}`;
        }
        else {
            inputsHtml = numBox(entry.inputIds[0]);
        }
        return this.createPanelShell(entry, `panel-${entry.key}`, inputsHtml, `data-close-panel="${entry.key}"`);
    }
    bindDynamicPanelEvents() {
        // Called again after a panel is drawn again: elements that stayed on the page keep the listeners they have.
        const isNew = (el) => {
            if (this.elementsWithPanelListeners.has(el))
                return false;
            this.elementsWithPanelListeners.add(el);
            return true;
        };
        const newElement = (id) => {
            const el = document.getElementById(id);
            return el && isNew(el) ? el : null;
        };
        const bindNum = (id, setter) => {
            const el = newElement(id);
            if (!el)
                return;
            el.addEventListener('input', () => {
                setter(Number(el.value) || 0);
                this.recalculateAndRender();
            });
        };
        // Click any input panel (.tax-panel) to select it and highlight its dependency lines
        document.querySelectorAll('.tax-panel').forEach(panel => {
            if (panel.dataset.selectBound)
                return;
            panel.dataset.selectBound = 'true';
            panel.addEventListener('click', (e) => {
                const target = e.target;
                if (target.closest('button, .field-rating-pill'))
                    return;
                const panelId = panel.id || `panel-${Math.random()}`;
                const inputIds = Array.from(panel.querySelectorAll('input[id], select[id]')).map(el => el.id);
                const curr = this.arrowEngine?.getSelectedNode();
                if (curr === panelId && !target.closest('input, select, textarea')) {
                    this.arrowEngine?.setSelectedNode(null);
                }
                else {
                    this.arrowEngine?.setSelectedNode(panelId, inputIds);
                }
                document.querySelectorAll('.panel-selected').forEach(el => el.classList.remove('panel-selected'));
                if (this.arrowEngine?.getSelectedNode() === panelId) {
                    panel.classList.add('panel-selected');
                }
            });
        });
        const getCap = () => { var _a; return ((_a = this.state.otherIncome).capitalGains ?? (_a.capitalGains = { shortTerm: 0, longTerm: 0 })); };
        const getSchedE = () => { var _a; return ((_a = this.state.otherIncome).scheduleERental ?? (_a.scheduleERental = { grossRents: 0, expenses: 0, depreciation: 0, propertyState: '' })); };
        const getItemized = () => { var _a; return ((_a = this.state).itemizedDeductions ?? (_a.itemizedDeductions = { medicalExpenses: 0, realEstateTax: 0, mortgageInterest: 0, charity: 0 })); };
        bindNum('input-other-interest', v => this.state.otherIncome.interest = v);
        bindNum('input-sched-c-expenses', v => this.state.otherIncome.scheduleCExpenses = v);
        bindNum('input-capital-gains-st', v => getCap().shortTerm = v);
        bindNum('input-capital-gains-lt', v => getCap().longTerm = v);
        bindNum('input-cap-collectibles', v => getCap().collectiblesGain = v);
        bindNum('input-cap-1250', v => getCap().unrecaptured1250Gain = v);
        bindNum('input-cap-st-carryover', v => getCap().shortTermCarryover = v);
        bindNum('input-cap-lt-carryover', v => getCap().longTermCarryover = v);
        bindDocList('schedulethreeothercredits', () => { var _a; return [((_a = this.state.dependents).scheduleThreeOtherCredits ?? (_a.scheduleThreeOtherCredits = {}))]; }, () => ({}), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('scheduletwoothertaxes', () => { var _a; return [((_a = this.state.dependents).scheduleTwoOtherTaxes ?? (_a.scheduleTwoOtherTaxes = {}))]; }, () => ({}), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('carebenefitfacts', () => { var _a; return [((_a = this.state.dependents).dependentCareBenefitFacts ?? (_a.dependentCareBenefitFacts = {}))]; }, () => ({}), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('selfemploymentfacts', () => {
            var _a, _b;
            const people = [((_a = this.state).taxpayer ?? (_a.taxpayer = {}))];
            if (this.state.filingStatus === 'married_joint')
                people.push(((_b = this.state).spouse ?? (_b.spouse = {})));
            return people.map(p => (p.selfEmploymentTaxFacts ?? (p.selfEmploymentTaxFacts = {})));
        }, () => ({}), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('business', () => { var _a; return ((_a = this.state.otherIncome).scheduleCBusinesses ?? (_a.scheduleCBusinesses = [])); }, id => ({ id, name: `Business ${id}`, expenses: {} }), () => this.recalculateAndRender(), () => this.renderFederalPanelSections(), indexOfBusiness => {
            const [removedBusiness] = (this.state.otherIncome.scheduleCBusinesses || []).splice(indexOfBusiness, 1);
            // A home keeps nothing of a business that is gone: a new business may get its number.
            (this.state.otherIncome.homesUsedForBusiness || []).forEach(rowOfTheHome => [rowOfTheHome.areaUsedOnlyForBusiness, rowOfTheHome.areaSharedWithFamily, rowOfTheHome.areaAfterTheChange, rowOfTheHome.percentOfIncomeFromHome, rowOfTheHome.percentOfExpensesDuringUse]
                .forEach(amountsByBusiness => { if (amountsByBusiness && removedBusiness)
                delete amountsByBusiness[String(removedBusiness.id)]; }));
        });
        bindDocList('homeforbusiness', () => { var _a; return ((_a = this.state.otherIncome).homesUsedForBusiness ?? (_a.homesUsedForBusiness = [])); }, id => ({ id, homeExpenseMethod: 'actualExpenses', placeOfInterestAndTaxes: 'onlyHere' }), () => this.recalculateAndRender(), () => this.renderFederalPanelSections(), indexOfHome => (this.state.otherIncome.homesUsedForBusiness || []).splice(indexOfHome, 1).forEach(removedHome => this.forgetRemovedProperty(keyOfHomeActivity(removedHome))));
        bindDocList('form1098', () => { var _a; return ((_a = getItemized()).form1098s ?? (_a.form1098s = [])); }, id => ({ id, lender: '', mortgageInterest: 0 }), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('edustudent', () => { var _a; return ((_a = this.state.dependents).educationStudents ?? (_a.educationStudents = [])); }, id => ({ id, name: `Student ${id}`, who: 'dependent', credit: 'aotc', qualifiedExpenses: 0, atLeastHalfTime: true, validSsn: true }), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('saltdetail', () => [getItemized()], () => ({}), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('charitydetail', () => [getItemized()], () => ({}), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindNum('input-other-recoveries', v => this.state.otherIncome.otherItemizedRecoveries = v);
        bindDocList('prioryear', () => {
            const p = this.state.otherIncome.priorYearDeductions;
            return (p ? [p] : []);
        }, () => {
            this.state.otherIncome.priorYearDeductions = { itemized: true, incomeTaxesDeducted: 0, saltPaid: 0, saltDeducted: 0, totalItemized: 0, filingStatus: this.state.filingStatus, taxableIncome: 0 };
            return {};
        }, () => this.recalculateAndRender(), () => this.renderFederalPanelSections(), () => { this.state.otherIncome.priorYearDeductions = undefined; });
        bindDocList('earlieryearrecovery', () => { var _a; return ((_a = this.state.otherIncome).earlierYearDeductionRecoveries ?? (_a.earlierYearDeductionRecoveries = [])); }, id => ({ id, refundedTaxYear: this.state.year - 2, itemized: true, incomeTaxesDeducted: 0, saltPaid: 0, saltDeducted: 0, totalItemized: 0, filingStatus: this.state.filingStatus, taxableIncome: 0 }), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('lumpsum', () => { var _a; return ((_a = this.state.otherIncome).socialSecurityLumpSums ?? (_a.socialSecurityLumpSums = [])); }, id => ({ id, year: this.state.year - 1, lumpSumAmount: 0, earlierYearBenefits: 0, earlierYearAgi: 0, earlierYearExclusions: 0, earlierYearTaxExemptInterest: 0, earlierYearTaxableBenefits: 0, earlierYearStatus: 'other' }), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('sales', () => { var _a; return ((_a = this.state.otherIncome).capitalSales ?? (_a.capitalSales = [])); }, id => ({ id, description: '', proceeds: 0, costBasis: 0, reportedOn: '1099-B', basisReported: true }), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('gainfromotherform', () => { var _a; return ((_a = this.state.otherIncome).capitalGainsFromOtherForms ?? (_a.capitalGainsFromOtherForms = [])); }, id => ({ id, reportedOnForm: '' }), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindNum('input-cap-partnership-interest-1250', v => this.state.otherIncome.partnershipInterestUnrecaptured1250Gain = v);
        bindNum('input-sched-e-rents', v => getSchedE().grossRents = v);
        bindNum('input-sched-e-expenses', v => getSchedE().expenses = v);
        bindNum('input-sched-e-depreciation', v => getSchedE().depreciation = v);
        const schedEState = newElement('select-sched-e-state');
        if (schedEState) {
            schedEState.addEventListener('change', () => {
                getSchedE().propertyState = schedEState.value;
                this.renderStateSections();
                this.recalculateAndRender();
            });
        }
        bindDocList('ira', () => {
            if (!this.state.adjustments.iraContributions) {
                // The first row takes over the older single amount, so nothing entered before is lost.
                const legacy = Number(this.state.adjustments.ira) || 0;
                this.state.adjustments.iraContributions = legacy > 0 ? [{ id: 1, owner: 'taxpayer', traditional: legacy }] : [];
                this.state.adjustments.ira = 0;
            }
            return this.state.adjustments.iraContributions;
        }, id => ({ id, owner: 'taxpayer', traditional: 0, roth: 0 }), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('hsa', () => {
            if (!this.state.adjustments.hsaAccounts) {
                // The first row takes over the older single amount, which was counted with family coverage all year.
                const legacy = Number(this.state.adjustments.hsa) || 0;
                this.state.adjustments.hsaAccounts = legacy > 0 ? [{ id: 1, owner: 'taxpayer', coverage: 'family', contributions: legacy }] : [];
                this.state.adjustments.hsa = 0;
            }
            return this.state.adjustments.hsaAccounts;
        }, id => ({ id, owner: 'taxpayer', coverage: 'self', decemberCoverage: 'none', contributions: 0 }), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('schedulef', () => { var _a; return ((_a = this.state.otherIncome).scheduleFFarms ?? (_a.scheduleFFarms = [])); }, id => ({ id, expenses: {} }), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('employeeexpenses', () => { var _a; return ((_a = this.state.adjustments).employeeBusinessExpenseForms ?? (_a.employeeBusinessExpenseForms = [])); }, id => ({ id, owner: 'taxpayer', category: '' }), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('employeevehicles', () => { var _a; return ((_a = this.state.adjustments).employeeVehicles ?? (_a.employeeVehicles = [])); }, id => ({ id, formId: this.state.adjustments.employeeBusinessExpenseForms?.[0]?.id, method: 'standardMileage' }), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('sehealthplan', () => { var _a; return ((_a = this.state.adjustments).selfEmployedHealthPlans ?? (_a.selfEmployedHealthPlans = [])); }, id => ({ id, businessKey: this.state.otherIncome?.scheduleCBusinesses?.length ? `business:${this.state.otherIncome.scheduleCBusinesses[0].id}` : this.state.otherIncome?.scheduleFFarms?.length ? `farm:${this.state.otherIncome.scheduleFFarms[0].id}` : '' }), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('longtermcareinsured', () => { var _a; return ((_a = this.state.adjustments).longTermCareInsured ?? (_a.longTermCareInsured = [])); }, id => ({ id, person: 'taxpayer', planId: this.state.adjustments.selfEmployedHealthPlans?.[0]?.id }), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('healthdeductionmethod', () => [this.state.adjustments], () => ({}), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        ['studentloaninterestperson', 'earlywithdrawalpenaltyperson', 'movingexpensesperson'].forEach(list => bindDocList(list, () => [this.state.adjustments], () => ({}), () => this.recalculateAndRender(), () => this.renderFederalPanelSections()));
        bindDocList('schedulejfacts', () => { var _a; return [((_a = this.state.otherIncome).scheduleJFacts ?? (_a.scheduleJFacts = {}))]; }, () => ({}), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        [1, 2, 3].forEach(yearsBefore => bindDocList(`schedulejbaseyear${yearsBefore}`, () => [scheduleJBaseYearRow(this.state, Number(this.state.year) - yearsBefore)], () => ({}), () => this.recalculateAndRender(), () => this.renderFederalPanelSections()));
        bindDocList('netoperatinglosses', () => { var _a; return ((_a = this.state.otherIncome).netOperatingLosses ?? (_a.netOperatingLosses = [])); }, id => ({ id, lossYear: this.state.year - 1 }), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('form172facts', () => { var _a; return [((_a = this.state.otherIncome).form172Facts ?? (_a.form172Facts = {}))]; }, () => ({}), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('lumpsumdistributions', () => { var _a; return ((_a = this.state.otherIncome).lumpSumDistributions ?? (_a.lumpSumDistributions = [])); }, id => ({ id, receivedAs: 'participant' }), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('canceleddebts', () => { var _a; return ((_a = this.state.otherIncome).canceledDebts ?? (_a.canceledDebts = [])); }, id => ({ id, owner: 'taxpayer', kind: 'personal' }), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        ['insolvencyworksheet', 'form982facts'].forEach(list => bindDocList(list, () => { var _a; return [((_a = this.state.otherIncome).form982Facts ?? (_a.form982Facts = {}))]; }, () => ({}), () => this.recalculateAndRender(), () => this.renderFederalPanelSections()));
        bindDocList('form982properties', () => { var _a; return ((_a = this.state.otherIncome).form982Properties ?? (_a.form982Properties = [])); }, id => ({ id, use: 'business' }), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('form461facts', () => { var _a; return [((_a = this.state.otherIncome).form461Facts ?? (_a.form461Facts = {}))]; }, () => ({}), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('savingsbondfacts', () => { var _a; return [((_a = this.state.otherIncome).savingsBondFacts ?? (_a.savingsBondFacts = {}))]; }, () => ({}), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('casualtyproperty', () => { var _a; return ((_a = this.state.otherIncome).casualtyProperties ?? (_a.casualtyProperties = [])); }, id => ({ id, eventNumber: 1, propertyUse: 'personal', disaster: 'none', dateOfCasualty: `${this.state.year}-01-01` }), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('form4797sale', () => { var _a; return ((_a = this.state.otherIncome).form4797Sales ?? (_a.form4797Sales = [])); }, id => ({ id, dateSold: `${this.state.year}-01-01` }), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('form4797facts', () => { var _a; return [((_a = this.state.otherIncome).form4797Facts ?? (_a.form4797Facts = {}))]; }, () => ({}), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('depreciableasset', () => { var _a; return ((_a = this.state.otherIncome).depreciableAssets ?? (_a.depreciableAssets = [])); }, id => ({ id, recoveryPeriod: '7', datePlacedInService: `${this.state.year}-01-01` }), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('amortizedcost', () => { var _a; return ((_a = this.state.otherIncome).amortizedCosts ?? (_a.amortizedCosts = [])); }, id => ({ id, dateAmortizationBegins: `${this.state.year}-01-01` }), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('form4562facts', () => { var _a; return [((_a = this.state.otherIncome).form4562Facts ?? (_a.form4562Facts = {}))]; }, () => ({}), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('rentalproperty', () => { var _a; return ((_a = this.state.otherIncome).rentalProperties ?? (_a.rentalProperties = [])); }, id => ({ id, propertyType: '1', placeOfInterestAndTaxes: 'onlyHere' }), () => this.recalculateAndRender(), () => this.renderFederalPanelSections(), indexOfRental => (this.state.otherIncome.rentalProperties || []).splice(indexOfRental, 1).forEach(removedRental => this.forgetRemovedProperty(keyOfRentalProperty(removedRental))));
        bindDocList('form1116income', () => { var _a; return ((_a = this.state.dependents).form1116IncomeRows ?? (_a.form1116IncomeRows = [])); }, id => ({ id, category: 'general' }), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('foreigntaxcarryover', () => { var _a; return ((_a = this.state.dependents).foreignTaxCarryovers ?? (_a.foreignTaxCarryovers = [])); }, id => ({ id, category: 'passive', originYear: this.state.year - 1 }), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('cleanvehicle', () => { var _a; return ((_a = this.state.dependents).cleanVehicles ?? (_a.cleanVehicles = [])); }, id => ({ id, kind: 'new' }), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('prioryearreturn', () => { var _a; return [((_a = this.state).priorYearReturn ?? (_a.priorYearReturn = {}))]; }, () => ({}), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('estimatedpayment', () => { var _a; return ((_a = this.state.dependents).estimatedTaxPaymentRows ?? (_a.estimatedTaxPaymentRows = [])); }, id => ({ id }), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('prioryeartax', () => { var _a; return [((_a = this.state).priorYearReturn ?? (_a.priorYearReturn = {}))]; }, () => ({}), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('form2210facts', () => { var _a; return [((_a = this.state.dependents).form2210Facts ?? (_a.form2210Facts = {}))]; }, () => ({}), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('paymentplan', () => { var _a; return [((_a = this.state.dependents).paymentPlanFacts ?? (_a.paymentPlanFacts = {}))]; }, () => ({}), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('refundaccount', () => { var _a, _b; return ((_b = ((_a = this.state.dependents).refundDepositFacts ?? (_a.refundDepositFacts = {}))).accounts ?? (_b.accounts = [])); }, id => ({ id }), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('refundpapercheck', () => { var _a; return [((_a = this.state.dependents).refundDepositFacts ?? (_a.refundDepositFacts = {}))]; }, () => ({}), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('injuredspouse', () => { var _a; return [((_a = this.state.dependents).injuredSpouseFacts ?? (_a.injuredSpouseFacts = {}))]; }, () => ({}), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('injuredspouseallocation', () => { var _a, _b; return [((_b = ((_a = this.state.dependents).injuredSpouseFacts ?? (_a.injuredSpouseFacts = {}))).allocatedToInjuredSpouse ?? (_b.allocatedToInjuredSpouse = {}))]; }, () => ({}), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('originalreturn', () => { var _a, _b; return [((_b = ((_a = this.state.dependents).amendedReturnFacts ?? (_a.amendedReturnFacts = {}))).originalReturn ?? (_b.originalReturn = {}))]; }, () => ({}), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('amendedreturnfacts', () => { var _a; return [((_a = this.state.dependents).amendedReturnFacts ?? (_a.amendedReturnFacts = {}))]; }, () => ({}), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        const copyOriginalButton = document.getElementById('btn-copy-original-return-amounts');
        if (copyOriginalButton && !copyOriginalButton.dataset.docBound) {
            copyOriginalButton.dataset.docBound = '1';
            copyOriginalButton.addEventListener('click', () => this.copyOriginalReturnAmounts());
        }
        bindDocList('extensionrequest', () => { var _a; return [((_a = this.state.dependents).extensionRequestFacts ?? (_a.extensionRequestFacts = {}))]; }, () => ({}), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('extensionpayment', () => { var _a; return [((_a = this.state.dependents).scheduleThreeOtherCredits ?? (_a.scheduleThreeOtherCredits = {}))]; }, () => ({}), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('nextyearestimatedtax', () => { var _a; return [((_a = this.state.dependents).nextYearEstimatedTaxFacts ?? (_a.nextYearEstimatedTaxFacts = {}))]; }, () => ({}), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('annualizedincome', () => { var _a, _b; return ((_b = ((_a = this.state.dependents).form2210Facts ?? (_a.form2210Facts = {}))).annualizedIncomePeriods ?? (_b.annualizedIncomePeriods = [])); }, id => ({ id }), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('householdemployees', () => { var _a; return ((_a = this.state.dependents).householdEmployees ?? (_a.householdEmployees = [])); }, id => ({ id }), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('schedulerfacts', () => { var _a; return [((_a = this.state.dependents).scheduleRFacts ?? (_a.scheduleRFacts = {}))]; }, () => ({}), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('householdcontributions', () => { var _a; return ((_a = this.state.dependents).householdUnemploymentContributionRows ?? (_a.householdUnemploymentContributionRows = [])); }, id => ({ id }), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('schedulehfacts', () => { var _a; return [((_a = this.state.dependents).scheduleHFacts ?? (_a.scheduleHFacts = {}))]; }, () => ({}), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('form8814children', () => { var _a; return ((_a = this.state.dependents).form8814Children ?? (_a.form8814Children = [])); }, id => ({ id }), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('form8615facts', () => { var _a; return [((_a = this.state.dependents).form8615Facts ?? (_a.form8615Facts = {}))]; }, () => ({}), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('form5695facts', () => { var _a; return [((_a = this.state.dependents).form5695Facts ?? (_a.form5695Facts = {}))]; }, () => ({}), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('form1116facts', () => { var _a; return [((_a = this.state.dependents).form1116Facts ?? (_a.form1116Facts = {}))]; }, () => ({}), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('form5329facts', () => { var _a; return ((_a = this.state.dependents).form5329Facts ?? (_a.form5329Facts = [])); }, id => ({ id, owner: 'taxpayer' }), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('form8606facts', () => { var _a; return ((_a = this.state.adjustments).form8606Facts ?? (_a.form8606Facts = [])); }, id => ({ id, owner: 'taxpayer' }), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('hsadistribution', () => { var _a; return ((_a = this.state.adjustments).hsaDistributions ?? (_a.hsaDistributions = [])); }, id => ({ id, owner: 'taxpayer', distributionCode: '1' }), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('seplan', () => { var _a; return ((_a = this.state.adjustments).seRetirementPlans ?? (_a.seRetirementPlans = [])); }, id => ({ id, owner: 'taxpayer', planType: 'sep', contributionRatePercent: 25, employerContribution: 0 }), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('vehicleloan', () => {
            var _a;
            const ad = ((_a = this.state).additionalDeductions ?? (_a.additionalDeductions = {}));
            if (!ad.vehicleLoans) {
                // The first row takes over the older single amount, which still needs the VIN and the tests answered.
                const legacy = Number(ad.carLoanInterest) || 0;
                ad.vehicleLoans = legacy > 0 ? [{ id: 1, vin: '', interestPaid: legacy }] : [];
                ad.carLoanInterest = 0;
            }
            return ad.vehicleLoans;
        }, id => ({ id, vin: '', interestPaid: 0, deductedElsewhere: 0 }), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        // WP-F7: Schedule 1 line 8 and 24 items, Form 1040 lines 1b, 1d and 1h, alimony agreements.
        bindDocList('otherincomeline', () => { var _a; return ((_a = this.state.otherIncome).otherIncomeItems ?? (_a.otherIncomeItems = [])); }, id => ({ id, line: '8z', amount: 0, owner: 'taxpayer' }), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('wageline', () => { var _a; return ((_a = this.state.otherIncome).wageLineItems ?? (_a.wageLineItems = [])); }, id => ({ id, line: '1b', amount: 0, owner: 'taxpayer' }), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('deferralfacts', () => {
            var _a, _b;
            const people = [((_a = this.state).taxpayer ?? (_a.taxpayer = {}))];
            if (this.state.filingStatus === 'married_joint')
                people.push(((_b = this.state).spouse ?? (_b.spouse = {})));
            return people.map(p => (p.electiveDeferralFacts ?? (p.electiveDeferralFacts = {})));
        }, () => ({}), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('medicaid', () => {
            var _a, _b;
            const people = [((_a = this.state).taxpayer ?? (_a.taxpayer = {}))];
            if (this.state.filingStatus === 'married_joint')
                people.push(((_b = this.state).spouse ?? (_b.spouse = {})));
            return people.map(p => (p.medicaidWaiverPayments ?? (p.medicaidWaiverPayments = {})));
        }, () => ({}), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('otheradjustment', () => { var _a; return ((_a = this.state.adjustments).otherAdjustmentItems ?? (_a.otherAdjustmentItems = [])); }, id => ({ id, line: '24b', amount: 0 }), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('longtermcarepayment', () => { var _a; return ((_a = this.state.adjustments).longTermCarePayments ?? (_a.longTermCarePayments = [])); }, id => ({ id }), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('msadistribution', () => { var _a; return ((_a = this.state.adjustments).msaDistributions ?? (_a.msaDistributions = [])); }, id => ({ id, owner: 'taxpayer', accountType: 'archer' }), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('archermsa', () => { var _a; return ((_a = this.state.adjustments).archerMsaAccounts ?? (_a.archerMsaAccounts = [])); }, id => ({ id, owner: 'taxpayer', coverage: 'self_only', eligibleMonths: 12 }), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('tipemployer', () => { var _a; return ((_a = this.state.otherIncome).tipEmployers ?? (_a.tipEmployers = [])); }, id => ({ id, owner: 'taxpayer' }), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('form8919firm', () => { var _a; return ((_a = this.state.otherIncome).uncollectedTaxWageFirms ?? (_a.uncollectedTaxWageFirms = [])); }, id => ({ id, owner: 'taxpayer', wages: 0 }), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('alimonyreceived', () => {
            if (!this.state.otherIncome.alimonyReceivedAgreements) {
                // The first row takes over the older single amount; its date still has to be entered.
                const legacy = Number(this.state.otherIncome.alimonyReceived) || 0;
                this.state.otherIncome.alimonyReceivedAgreements = legacy > 0 ? [{ id: 1, amount: legacy }] : [];
                this.state.otherIncome.alimonyReceived = 0;
            }
            return this.state.otherIncome.alimonyReceivedAgreements;
        }, id => ({ id, amount: 0 }), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('alimonypaid', () => {
            if (!this.state.adjustments.alimonyPaidAgreements) {
                const legacy = Number(this.state.adjustments.alimonyPaid) || 0;
                this.state.adjustments.alimonyPaidAgreements = legacy > 0 ? [{ id: 1, amount: legacy }] : [];
                this.state.adjustments.alimonyPaid = 0;
            }
            return this.state.adjustments.alimonyPaidAgreements;
        }, id => ({ id, amount: 0 }), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindNum('input-adj-student-loan', v => this.state.adjustments.studentLoan = v);
        bindNum('input-adj-ira', v => this.state.adjustments.ira = v);
        bindNum('input-adj-hsa', v => this.state.adjustments.hsa = v);
        bindNum('input-adj-educator', v => this.state.adjustments.educatorExpenses = v);
        bindNum('input-adj-se-retirement', v => this.state.adjustments.seRetirement = v);
        bindNum('input-adj-se-health', v => this.state.adjustments.seHealthInsurance = v);
        bindNum('input-adj-se-health-scorp-wages', v => this.state.adjustments.seHealthInsuranceSCorpMedicareWages = v);
        const seHealthOwnerSelect = newElement('select-adj-se-health-owner');
        seHealthOwnerSelect?.addEventListener('change', () => {
            this.state.adjustments.seHealthInsuranceOwner = seHealthOwnerSelect.value === 'spouse' ? 'spouse' : 'taxpayer';
            this.recalculateAndRender();
        });
        const educatorFor = (who) => (v) => {
            const adj = this.state.adjustments;
            // The first amount for one educator replaces the older combined amount, which then counts as the taxpayer's.
            if (!adj.educatorExpensesByPerson)
                adj.educatorExpensesByPerson = { taxpayer: Number(adj.educatorExpenses) || 0 };
            adj.educatorExpenses = 0;
            adj.educatorExpensesByPerson[who] = v;
        };
        bindNum('input-adj-educator-taxpayer', educatorFor('taxpayer'));
        bindNum('input-adj-educator-spouse', educatorFor('spouse'));
        bindNum('input-adj-alimony', v => this.state.adjustments.alimonyPaid = v);
        bindNum('input-adj-military-moving', v => this.state.adjustments.militaryMoving = v);
        const movingForm = () => { var _a; return ((_a = this.state.adjustments).movingExpenseForm ?? (_a.movingExpenseForm = {})); };
        bindNum('input-moving-transportation', v => movingForm().transportationAndStorage = v);
        bindNum('input-moving-travel', v => movingForm().travel = v);
        bindNum('input-moving-miles', v => movingForm().miles = v);
        bindNum('input-moving-miles-after-june', v => movingForm().milesAfterJune30 = v);
        const movingCertified = newElement('check-moving-certified');
        movingCertified?.addEventListener('change', () => { movingForm().certified = movingCertified.checked; this.recalculateAndRender(); this.renderFederalPanelSections(); });
        bindNum('input-adj-early-withdrawal', v => this.state.adjustments.earlyWithdrawalPenalty = v);
        bindNum('input-adj-jury-duty', v => this.state.adjustments.juryDutyPay = v);
        const getAddDed = () => { var _a; return ((_a = this.state).additionalDeductions ?? (_a.additionalDeductions = {})); };
        bindNum('input-s1a-tips', v => getAddDed().qualifiedTips = v);
        bindNum('input-s1a-overtime', v => getAddDed().qualifiedOvertime = v);
        bindNum('input-s1a-car-loan', v => getAddDed().carLoanInterest = v);
        bindNum('input-s1a-seniors', v => getAddDed().seniorCount = v);
        bindNum('input-alimony-received', v => this.state.otherIncome.alimonyReceived = v);
        bindNum('input-foreign-earned-excl', v => this.state.otherIncome.foreignEarnedIncomeExclusion = v);
        bindNum('input-puerto-rico-excluded', v => this.state.otherIncome.puertoRicoExcludedIncome = v);
        bindNum('input-form4563-exclusion', v => this.state.otherIncome.americanSamoaExclusionForm4563 = v);
        bindNum('input-unreported-tips', v => this.state.otherIncome.unreportedTips = v);
        bindNum('input-unreported-tips-spouse', v => this.state.otherIncome.unreportedTipsSpouse = v);
        const tipsRecordsCheck = newElement('check-allocated-tips-records');
        tipsRecordsCheck?.addEventListener('change', () => {
            this.state.otherIncome.allocatedTipsRecordsShowLess = tipsRecordsCheck.checked;
            this.recalculateAndRender();
        });
        bindNum('input-children-count', v => this.state.dependents.childrenCount = v);
        bindNum('input-other-dependents', v => this.state.dependents.otherDependentsCount = v);
        bindNum('input-age65-blind', v => this.state.dependents.age65OrBlindCount = v);
        bindNum('input-child-care', v => this.state.dependents.childCareExpenses = v);
        const priorCare = () => {
            if (!this.state.dependents.priorYearCareExpenses)
                this.state.dependents.priorYearCareExpenses = { paidThisYear: 0 };
            return this.state.dependents.priorYearCareExpenses;
        };
        bindNum('input-care-prior-paid', v => { priorCare().paidThisYear = v; });
        bindNum('input-care-prior-line3', v => { priorCare().priorLine3 = v; });
        bindNum('input-care-prior-persons', v => { priorCare().qualifyingPersons = v; });
        bindNum('input-care-prior-benefits', v => { priorCare().priorBenefits = v; });
        bindNum('input-care-prior-earned', v => { priorCare().priorEarnedIncome = v; });
        bindNum('input-care-prior-line6', v => { priorCare().priorLine6 = v; });
        bindNum('input-care-prior-agi', v => { priorCare().priorAgi = v; });
        const spouseEarned = newElement('input-care-prior-spouse-earned');
        if (spouseEarned)
            spouseEarned.addEventListener('input', () => {
                const v = Number(spouseEarned.value);
                priorCare().priorSpouseEarnedIncome = spouseEarned.value === '' || isNaN(v) ? undefined : Math.max(0, v);
                this.recalculateAndRender();
            });
        bindNum('input-edu-aotc', v => this.state.dependents.educationExpensesAotc = v);
        bindNum('input-edu-llc', v => this.state.dependents.educationExpensesLlc = v);
        bindNum('input-foreign-tax-credit', v => this.state.dependents.foreignTaxCredit = v);
        bindNum('input-clean-energy-credit', v => this.state.dependents.cleanEnergyCredit = v);
        bindNum('input-residential-energy-credit', v => this.state.dependents.residentialCleanEnergyCredit = v);
        bindNum('input-qbi-loss-carryforward', v => this.state.otherIncome.qbiLossCarryforward = v);
        bindNum('input-reit-loss-carryforward', v => this.state.otherIncome.reitPtpLossCarryforward = v);
        bindNum('input-adoption-credit', v => this.state.dependents.adoptionCredit = v);
        bindNum('input-adoption-carryforward', v => this.state.dependents.adoptionCreditCarryforward = v);
        bindDocList('adoptioncarryforward', () => { var _a; return ((_a = this.state.dependents).adoptionCreditCarryforwardRows ?? (_a.adoptionCreditCarryforwardRows = [])); }, id => ({ id }), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('adoptionchild', () => { var _a; return ((_a = this.state.dependents).adoptionChildren ?? (_a.adoptionChildren = [])); }, id => ({ id }), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('marketplacestatement', () => { var _a; return ((_a = this.state.dependents).marketplaceStatements ?? (_a.marketplaceStatements = [])); }, id => ({ id, enrolledBy: 'taxpayer' }), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindDocList('premiumtaxcreditfacts', () => { var _a; return [((_a = this.state.dependents).premiumTaxCreditFacts ?? (_a.premiumTaxCreditFacts = {}))]; }, () => ({}), () => this.recalculateAndRender(), () => this.renderFederalPanelSections());
        bindNum('input-ptc-credit', v => this.state.dependents.premiumTaxCredit = v);
        bindNum('input-aptc-repayment', v => this.state.dependents.excessAdvancePremiumTaxCreditRepayment = v);
        bindNum('input-elderly-credit', v => this.state.dependents.elderlyDisabledCredit = v);
        bindNum('input-household-tax', v => this.state.dependents.householdEmploymentTax = v);
        bindNum('input-estimated-payments', v => this.state.dependents.estimatedTaxPayments = v);
        bindNum('input-other-forms-withholding', v => this.state.dependents.otherFormsWithholding = v);
        bindNum('input-overpayment-applied', v => this.state.dependents.overpaymentAppliedToNextYearEstimatedTax = v);
        bindNum('input-itemized-medical', v => getItemized().medicalExpenses = v);
        bindNum('input-itemized-real-estate', v => getItemized().realEstateTax = v);
        bindNum('input-itemized-mortgage', v => getItemized().mortgageInterest = v);
        bindNum('input-itemized-charity', v => getItemized().charity = v);
        bindNum('input-itemized-gambling-losses', v => getItemized().gamblingLosses = v);
        bindNum('input-itemized-investment-interest', v => getItemized().investmentInterest = v);
        bindNum('input-itemized-casualty', v => getItemized().casualtyLoss = v);
        bindNum('input-net-disaster-loss', v => getItemized().netQualifiedDisasterLoss = v);
        // Dynamic 1099 sources
        document.querySelectorAll('[data-src-id]').forEach(el => {
            if (!isNew(el))
                return;
            const id = parseInt(el.dataset.srcId || '', 10);
            const field = el.dataset.srcField;
            const src = (this.state.otherIncome.sources || []).find(s => s.id === id);
            if (!src || !field)
                return;
            el.addEventListener('input', () => {
                if (el.type === 'checkbox') {
                    src[field] = el.checked;
                }
                else if (el.type === 'number') {
                    saveAmount(src, field, el.value);
                }
                else {
                    src[field] = el.value;
                }
                this.recalculateAndRender();
            });
        });
        // Close panel buttons (works for ALL panels, including 1099-INT!)
        document.querySelectorAll('[data-close-panel]').forEach(btn => {
            if (!isNew(btn))
                return;
            btn.addEventListener('click', () => {
                const panelKey = btn.dataset.closePanel;
                const srcIdStr = btn.dataset.closeSourceId;
                if (srcIdStr && this.state.otherIncome.sources) {
                    const srcId = parseInt(srcIdStr, 10);
                    this.state.otherIncome.sources = this.state.otherIncome.sources.filter(s => s.id !== srcId);
                    const entry = panelKey ? getPanelCatalogEntry(panelKey) : undefined;
                    const remaining = entry?.sourceType
                        ? this.state.otherIncome.sources.some(s => s.type === entry.sourceType)
                        : false;
                    if (!remaining && panelKey && this.uiPrefs.openPanels) {
                        this.uiPrefs.openPanels[panelKey] = false;
                    }
                }
                else if (panelKey) {
                    if (this.uiPrefs.openPanels)
                        this.uiPrefs.openPanels[panelKey] = false;
                    this.resetPanelStateValues(panelKey);
                }
                this.saveUiPrefs();
                this.renderFederalPanelSections();
                this.recalculateAndRender();
            });
        });
        // "More Info" buttons open the guidance modal
        document.querySelectorAll('.btn-more-info[data-rating-field]').forEach(btn => {
            if (!isNew(btn))
                return;
            btn.addEventListener('click', () => {
                const key = btn.dataset.ratingField;
                if (key)
                    this.openGuidanceModal(key);
            });
        });
    }
    resetPanelStateValues(panelKey) {
        const removeItemizedAmounts = (fields) => {
            const amounts = this.state.itemizedDeductions;
            if (amounts)
                fields.forEach(f => { delete amounts[f.key.split('.')[0]]; });
        };
        switch (panelKey) {
            case '1099-int':
                this.state.otherIncome.interest = 0;
                break;
            case 'schedule-c-expenses':
                this.state.otherIncome.scheduleCExpenses = 0;
                this.state.otherIncome.scheduleCBusinesses = [];
                (this.state.otherIncome.homesUsedForBusiness || []).forEach(removedHome => this.forgetRemovedProperty(keyOfHomeActivity(removedHome)));
                this.state.otherIncome.homesUsedForBusiness = undefined;
                this.state.otherIncome.qbiLossCarryforward = undefined;
                this.state.otherIncome.reitPtpLossCarryforward = undefined;
                [this.state.taxpayer, this.state.spouse].forEach(p => { if (p)
                    delete p.selfEmploymentTaxFacts; });
                break;
            case 'ssa-lump-sum':
                this.state.otherIncome.socialSecurityLumpSums = [];
                break;
            case 'prior-year-deductions':
                this.state.otherIncome.priorYearDeductions = undefined;
                this.state.otherIncome.otherItemizedRecoveries = 0;
                this.state.otherIncome.earlierYearDeductionRecoveries = undefined;
                break;
            case 'capital-gains':
                this.state.otherIncome.capitalGains = { shortTerm: 0, longTerm: 0, collectiblesGain: 0, unrecaptured1250Gain: 0 };
                this.state.otherIncome.capitalSales = [];
                this.state.otherIncome.capitalGainsFromOtherForms = [];
                delete this.state.otherIncome.partnershipInterestUnrecaptured1250Gain;
                break;
            case 'schedule-f-farms':
                this.state.otherIncome.scheduleFFarms = undefined;
                break;
            case 'form-461-business-loss-limit':
                this.state.otherIncome.form461Facts = undefined;
                break;
            case 'form-172-net-operating-losses':
                this.state.otherIncome.netOperatingLosses = undefined;
                this.state.otherIncome.form172Facts = undefined;
                break;
            case 'form-4972-lump-sum':
                this.state.otherIncome.lumpSumDistributions = undefined;
                break;
            case 'form-982-canceled-debt':
                this.state.otherIncome.canceledDebts = undefined;
                this.state.otherIncome.form982Facts = undefined;
                this.state.otherIncome.form982Properties = undefined;
                break;
            case 'schedule-j-farm-income-averaging':
                this.state.otherIncome.scheduleJFacts = undefined;
                break;
            case 'form-8815-savings-bonds':
                this.state.otherIncome.savingsBondFacts = undefined;
                break;
            case 'form-4797-business-property-sales':
                this.state.otherIncome.form4797Sales = undefined;
                this.state.otherIncome.form4797Facts = undefined;
                break;
            case 'form-4562-depreciation':
                this.state.otherIncome.depreciableAssets = undefined;
                this.state.otherIncome.amortizedCosts = undefined;
                this.state.otherIncome.form4562Facts = undefined;
                break;
            case 'schedule-e-rental':
                this.state.otherIncome.scheduleERental = { grossRents: 0, expenses: 0, depreciation: 0, propertyState: '' };
                (this.state.otherIncome.rentalProperties || []).forEach(removedRental => this.forgetRemovedProperty(keyOfRentalProperty(removedRental)));
                this.state.otherIncome.rentalProperties = undefined;
                break;
            case 'adj-student-loan':
                this.state.adjustments.studentLoan = 0;
                delete this.state.adjustments.studentLoanInterestPaidBySpouse;
                break;
            case 'adj-ira':
                this.state.adjustments.ira = 0;
                this.state.adjustments.iraContributions = undefined;
                this.state.adjustments.form8606Facts = undefined;
                break;
            case 'adj-hsa':
                this.state.adjustments.hsa = 0;
                this.state.adjustments.hsaAccounts = undefined;
                this.state.adjustments.hsaDistributions = undefined;
                break;
            case 'adj-educator':
                this.state.adjustments.educatorExpenses = 0;
                delete this.state.adjustments.educatorExpensesByPerson;
                break;
            case 'adj-se-retirement':
                this.state.adjustments.seRetirement = 0;
                this.state.adjustments.seRetirementPlans = undefined;
                break;
            case 'adj-se-health':
                this.state.adjustments.seHealthInsurance = 0;
                delete this.state.adjustments.seHealthInsuranceSCorpMedicareWages;
                delete this.state.adjustments.seHealthInsuranceOwner;
                delete this.state.adjustments.selfEmployedHealthPlans;
                delete this.state.adjustments.longTermCareInsured;
                delete this.state.adjustments.healthDeductionWithPremiumTaxCreditMethod;
                break;
            case 'adj-alimony':
                this.state.adjustments.alimonyPaid = 0;
                this.state.adjustments.alimonyPaidAgreements = undefined;
                break;
            case 'cred-children':
                this.state.dependents.childrenCount = 0;
                break;
            case 'cred-other-dependents':
                this.state.dependents.otherDependentsCount = 0;
                break;
            case 'cred-age-blind':
                this.state.dependents.age65OrBlindCount = 0;
                break;
            case 'cred-child-care':
                this.state.dependents.childCareExpenses = 0;
                this.state.dependents.priorYearCareExpenses = undefined;
                this.state.dependents.dependentCareBenefitFacts = undefined;
                break;
            case 'cred-aotc':
                this.state.dependents.educationExpensesAotc = 0;
                this.state.dependents.educationStudents = undefined;
                break;
            case 'cred-llc':
                this.state.dependents.educationExpensesLlc = 0;
                break;
            case 'cred-foreign-tax':
                this.state.dependents.foreignTaxCredit = 0;
                this.state.dependents.form1116IncomeRows = undefined;
                this.state.dependents.foreignTaxCarryovers = undefined;
                this.state.dependents.form1116Facts = undefined;
                break;
            case 'cred-clean-energy':
                this.state.dependents.cleanEnergyCredit = 0;
                this.state.dependents.residentialCleanEnergyCredit = 0;
                this.state.dependents.form5695Facts = undefined;
                this.state.dependents.cleanVehicles = undefined;
                break;
            case 'cred-payment-plan':
                delete this.state.dependents.paymentPlanFacts;
                break;
            case 'cred-refund-deposit':
                delete this.state.dependents.refundDepositFacts;
                break;
            case 'cred-injured-spouse':
                delete this.state.dependents.injuredSpouseFacts;
                break;
            case 'cred-amended-return':
                delete this.state.dependents.amendedReturnFacts;
                break;
            case 'cred-extension-request':
                delete this.state.dependents.extensionRequestFacts;
                if (this.state.dependents.scheduleThreeOtherCredits)
                    delete this.state.dependents.scheduleThreeOtherCredits.extensionPayment;
                break;
            case 'cred-next-year-estimated-tax':
                delete this.state.dependents.nextYearEstimatedTaxFacts;
                break;
            case 'cred-estimated-payments':
                this.state.dependents.estimatedTaxPayments = 0;
                this.state.dependents.overpaymentAppliedToNextYearEstimatedTax = 0;
                this.state.dependents.otherFormsWithholding = 0;
                this.state.dependents.estimatedTaxPaymentRows = [];
                this.state.dependents.form2210Facts = {};
                if (this.state.priorYearReturn) {
                    delete this.state.priorYearReturn.totalTax;
                    delete this.state.priorYearReturn.hasNoFullYearReturn;
                }
                break;
            case 'itemized-medical':
                if (this.state.itemizedDeductions)
                    this.state.itemizedDeductions.medicalExpenses = 0;
                break;
            case 'itemized-real-estate':
                if (this.state.itemizedDeductions)
                    this.state.itemizedDeductions.realEstateTax = 0;
                removeItemizedAmounts(SALT_DETAIL_FIELDS);
                break;
            case 'itemized-mortgage':
                if (this.state.itemizedDeductions) {
                    this.state.itemizedDeductions.mortgageInterest = 0;
                    this.state.itemizedDeductions.form1098s = [];
                }
                break;
            case 'itemized-charity':
                if (this.state.itemizedDeductions)
                    this.state.itemizedDeductions.charity = 0;
                removeItemizedAmounts(CHARITY_FIELDS);
                break;
            case 'itemized-gambling-losses':
                if (this.state.itemizedDeductions)
                    this.state.itemizedDeductions.gamblingLosses = 0;
                break;
            case 'itemized-investment-interest':
                if (this.state.itemizedDeductions)
                    this.state.itemizedDeductions.investmentInterest = 0;
                break;
            case 'itemized-casualty':
                this.state.otherIncome.casualtyProperties = undefined;
                if (this.state.itemizedDeductions) {
                    this.state.itemizedDeductions.casualtyLoss = 0;
                    this.state.itemizedDeductions.netQualifiedDisasterLoss = undefined;
                }
                break;
            case 'alimony-received':
                this.state.otherIncome.alimonyReceived = 0;
                this.state.otherIncome.alimonyReceivedAgreements = undefined;
                break;
            case 'sch1-other-income-lines':
                this.state.otherIncome.otherIncomeItems = undefined;
                break;
            case 'wage-lines-1b-1h':
                this.state.otherIncome.wageLineItems = undefined;
                if (this.state.taxpayer)
                    this.state.taxpayer.electiveDeferralFacts = undefined;
                if (this.state.spouse)
                    this.state.spouse.electiveDeferralFacts = undefined;
                break;
            case 'medicaid-waiver':
                if (this.state.taxpayer)
                    this.state.taxpayer.medicaidWaiverPayments = undefined;
                if (this.state.spouse)
                    this.state.spouse.medicaidWaiverPayments = undefined;
                break;
            case 'sch1-other-adjustments':
                this.state.adjustments.otherAdjustmentItems = undefined;
                break;
            case 'foreign-earned-income-2555':
                this.state.otherIncome.foreignEarnedIncomeExclusion = 0;
                this.state.otherIncome.puertoRicoExcludedIncome = undefined;
                this.state.otherIncome.americanSamoaExclusionForm4563 = undefined;
                break;
            case 'wages-form-8919':
                this.state.otherIncome.uncollectedTaxWageFirms = [];
                break;
            case 'unreported-tips-4137':
                this.state.otherIncome.unreportedTips = 0;
                this.state.otherIncome.unreportedTipsSpouse = 0;
                this.state.otherIncome.tipEmployers = undefined;
                this.state.otherIncome.allocatedTipsRecordsShowLess = false;
                break;
            case 'adj-archer-msa':
                this.state.adjustments.archerMsaAccounts = [];
                this.state.adjustments.msaDistributions = undefined;
                this.state.adjustments.longTermCarePayments = undefined;
                break;
            case 'adj-employee-business-expenses':
                delete this.state.adjustments.employeeBusinessExpenseForms;
                delete this.state.adjustments.employeeVehicles;
                break;
            case 'adj-military-moving':
                this.state.adjustments.militaryMoving = 0;
                this.state.adjustments.movingExpenseForm = undefined;
                delete this.state.adjustments.movingExpensesOwner;
                break;
            case 'adj-early-withdrawal-penalty':
                this.state.adjustments.earlyWithdrawalPenalty = 0;
                delete this.state.adjustments.earlyWithdrawalPenaltyOwner;
                break;
            case 'adj-jury-duty':
                this.state.adjustments.juryDutyPay = 0;
                break;
            case 's1a-tips':
                if (this.state.additionalDeductions)
                    this.state.additionalDeductions.qualifiedTips = 0;
                break;
            case 's1a-overtime':
                if (this.state.additionalDeductions)
                    this.state.additionalDeductions.qualifiedOvertime = 0;
                break;
            case 's1a-car-loan':
                if (this.state.additionalDeductions) {
                    this.state.additionalDeductions.carLoanInterest = 0;
                    this.state.additionalDeductions.vehicleLoans = undefined;
                }
                break;
            case 's1a-seniors':
                if (this.state.additionalDeductions)
                    this.state.additionalDeductions.seniorCount = 0;
                break;
            case 'cred-adoption':
                this.state.dependents.adoptionCredit = 0;
                this.state.dependents.adoptionChildren = [];
                this.state.dependents.adoptionCreditCarryforward = 0;
                this.state.dependents.adoptionCreditCarryforwardRows = undefined;
                break;
            case 'cred-ptc-8962':
                this.state.dependents.premiumTaxCredit = 0;
                this.state.dependents.excessAdvancePremiumTaxCreditRepayment = undefined;
                this.state.dependents.marketplaceStatements = undefined;
                this.state.dependents.premiumTaxCreditFacts = undefined;
                break;
            case 'sched2-other-taxes':
                this.state.dependents.scheduleTwoOtherTaxes = undefined;
                this.state.dependents.form5329Facts = undefined;
                break;
            case 'sched3-other-credits':
                this.state.dependents.scheduleThreeOtherCredits = undefined;
                break;
            case 'tax-form-8615':
                this.state.dependents.form8615Facts = undefined;
                break;
            case 'tax-form-8814':
                this.state.dependents.form8814Children = undefined;
                break;
            case 'cred-elderly-sched-r':
                this.state.dependents.elderlyDisabledCredit = 0;
                this.state.dependents.scheduleRFacts = undefined;
                break;
            case 'sched-h-household':
                this.state.dependents.householdEmploymentTax = 0;
                this.state.dependents.householdEmployees = undefined;
                this.state.dependents.scheduleHFacts = undefined;
                this.state.dependents.householdUnemploymentContributionRows = undefined;
                break;
        }
    }
    /* --------------------------------------------------------------------------
       State Sections (Grouped by State with Other Income, Adjustments, Credits, Itemized)
       -------------------------------------------------------------------------- */
    getActiveStateCodes() {
        const codes = new Set();
        codes.add((this.state.residentState || 'CA').toUpperCase());
        (this.state.w2s || []).forEach(w => {
            (w.states || []).forEach(s => {
                if (s.state)
                    codes.add(s.state.toUpperCase());
            });
        });
        const propState = this.state.otherIncome?.scheduleERental?.propertyState;
        if (propState)
            codes.add(propState.toUpperCase());
        // Every state lived in, and every state the engine figures a return for (rental property, a 1099's state, "Sourced
        // to state"), so that the panels and results of those returns can be reached.
        (this.state.residencyPeriods || []).forEach(p => { if (p.state)
            codes.add(p.state.toUpperCase()); });
        this.statesWithReturn.forEach(code => codes.add(code));
        return Array.from(codes).filter(code => US_STATES.some(s => s.code === code));
    }
    renderAutoPanelCardHtml(item) {
        return `
      <div class="tax-panel panel-size-medium auto-panel-card" id="${item.id}" data-auto-panel="true">
        <div class="panel-top-row">
          <h3 class="panel-title">${item.title}</h3>
          <div class="panel-top-actions">
            <span class="auto-panel-badge">${item.badgeLabel}</span>
          </div>
        </div>
        <div class="panel-official-title">${item.officialTitle}</div>
        <div class="auto-panel-amount-display">${formatCurrencyExact(item.amount)}</div>
        <div class="auto-panel-formula">${item.formulaSummary}</div>
        <div class="panel-short-desc">${item.shortExplanation}</div>
      </div>
    `;
    }
    renderFederalAutoPanels() {
        const sections = ['other-income', 'adjustments', 'credits', 'itemized'];
        sections.forEach(sec => {
            const secEl = document.getElementById(`section-federal-${sec}`);
            const grid = secEl?.querySelector('.panels-grid');
            if (!grid)
                return;
            grid.querySelectorAll('.auto-panel-card').forEach(el => el.remove());
            const items = this.currentAutoPanels.federal.filter(p => p.section === sec);
            items.forEach(item => {
                const wrapper = document.createElement('div');
                wrapper.innerHTML = this.renderAutoPanelCardHtml(item);
                const card = wrapper.firstElementChild;
                card.addEventListener('click', () => {
                    const curr = this.arrowEngine?.getSelectedNode();
                    this.arrowEngine?.setSelectedNode(curr === item.id ? null : item.id, item.sourceIds);
                });
                grid.appendChild(card);
            });
        });
    }
    renderStateSections(taxData) {
        var _a;
        const liveContainer = document.getElementById('state-sections-container');
        if (!liveContainer)
            return;
        // The sections are built here and put on the page at the end, around the panel the user is typing in.
        const container = document.createElement('div');
        // Keep the focused input focused across the re-render (state panels re-render on every keystroke).
        const active = document.activeElement;
        const focusKey = active && liveContainer.contains(active)
            ? (active.id ? `#${active.id}` : (active.dataset.doclist ? `${active.dataset.doclist}|${active.dataset.docIndex}|${active.dataset.docField}` : ''))
            : '';
        let caret = null;
        try {
            caret = active ? active.selectionStart : null;
        }
        catch {
            caret = null;
        }
        this.currentStateCalcBlocks = [];
        const activeStates = this.getActiveStateCodes();
        const statePanels = ((_a = this.state).statePanels ?? (_a.statePanels = []));
        const stateReturns = taxData?.stateReturnsCalc || [];
        const subsections = [
            { cat: 'other-income', title: 'Other Income', addLabel: '+ Add Other Income ▾' },
            { cat: 'adjustments', title: 'Adjustments', addLabel: '+ Add Adjustment ▾' },
            { cat: 'credits', title: 'Credits', addLabel: '+ Add Credit ▾' },
            { cat: 'itemized', title: 'Itemized Deductions', addLabel: '+ Add Itemized Deduction ▾' }
        ];
        activeStates.forEach(code => {
            const stObj = US_STATES.find(s => s.code === code);
            const stateName = stObj ? stObj.name : code;
            const isResident = code === (this.state.residentState || 'CA').toUpperCase();
            const sr = stateReturns.find(r => r.state.toUpperCase() === code);
            const stateAutos = this.currentAutoPanels.byState[code] || [];
            const block = document.createElement('div');
            block.className = 'state-group-block';
            block.id = `state-group-${code.toLowerCase()}`;
            let subsectionsHtml = '';
            subsections.forEach(sub => {
                const items = statePanels.filter(p => p.state.toUpperCase() === code && p.section === sub.cat);
                const autoItems = stateAutos.filter(p => p.section === sub.cat);
                const userCardsHtml = items.map(item => {
                    // A key no longer offered (saved before the state's module existed) is still shown, since a module may read it.
                    const entry = getStateCatalogEntry(item.itemKey) || savedPanelFallbackEntry(item.itemKey, code, item.section);
                    if (entry.fields && entry.fields.length) {
                        // WP-S0 module panel: rows of fields (one row unless the panel is repeatable).
                        if (!item.rows || !item.rows.length)
                            item.rows = [{ id: 1, ...(item.amount ? { amount: item.amount } : {}) }];
                        return `
            <div class="tax-panel panel-size-${entry.size} input-panel" id="state-panel-${item.id}">
              <div class="panel-top-row">
                <h3 class="panel-title">${entry.title}</h3>
                <div class="panel-top-actions">
                  ${renderRatingPill(entry.ratingKey, true)}
                  <button type="button" class="btn-close-panel" data-remove-state-panel="${item.id}" title="Remove panel" aria-label="Remove ${entry.title}">✕</button>
                </div>
              </div>
              <div class="panel-official-title">${entry.officialTitle}</div>
              ${renderDocList(`statepanel-${item.id}`, entry.title, item.rows, entry.fields, entry.repeatable ? (entry.addLabel || '+ Add row') : '', undefined, !entry.repeatable)}
              <div class="panel-short-desc">${entry.shortExplanation}</div>
            </div>
          `;
                    }
                    return `
            <div class="tax-panel panel-size-${entry.size} input-panel" id="state-panel-${item.id}">
              <div class="panel-top-row">
                <h3 class="panel-title">${entry.title}</h3>
                <div class="panel-top-actions">
                  ${renderRatingPill(entry.ratingKey, true)}
                  <button type="button" class="btn-close-panel" data-remove-state-panel="${item.id}" title="Remove panel" aria-label="Remove ${entry.title}">✕</button>
                </div>
              </div>
              <div class="panel-official-title">${entry.officialTitle}</div>
              <div class="panel-inputs">
                <div class="w2-input-wrapper">
                  <span class="currency-symbol">$</span>
                  <input type="number" step="any" class="w2-input state-panel-amount-input" id="input-state-panel-${item.id}" data-state-panel-id="${item.id}" aria-label="${entry.title}" value="${item.amount || 0}" placeholder="0">
                </div>
              </div>
              <div class="panel-short-desc">${entry.shortExplanation}</div>
              <button type="button" class="btn-more-info" data-rating-field="${entry.ratingKey}">
                <span>More Info</span>
                <span class="more-info-icon">ⓘ</span>
              </button>
            </div>
          `;
                }).join('');
                const autoCardsHtml = autoItems.map(ap => this.renderAutoPanelCardHtml(ap)).join('');
                const cardsHtml = (userCardsHtml + autoCardsHtml)
                    ? (userCardsHtml + autoCardsHtml)
                    : `<div style="grid-column: 1 / -1; padding: 0.65rem 0.9rem; border: 1px dashed #cbd5e1; border-radius: 8px; color: #64748b; font-size: 0.83rem; background: #f8fafc;">No ${stateName} ${sub.title.toLowerCase()} added. Use the dropdown to add items that apply to you.</div>`;
                subsectionsHtml += `
          <section class="panel-section state-subsection" id="state-${code.toLowerCase()}-${sub.cat}">
            <div class="section-header-bar">
              <h2>${stateName} ${sub.title}</h2>
              <div class="add-panel-dropdown-wrap" data-state-dropdown="${code}:${sub.cat}">
                <button type="button" class="btn btn-primary add-panel-dropdown-btn" aria-haspopup="true" aria-expanded="false">
                  ${sub.addLabel}
                </button>
                <div class="add-panel-dropdown-menu" role="menu"></div>
              </div>
            </div>
            <div class="panels-grid">${cardsHtml}</div>
          </section>
        `;
            });
            let stateCalcHtml = '';
            if (sr) {
                const stateBlocks = buildStateCalcBlocks(sr, stateReturns);
                this.currentStateCalcBlocks.push(...stateBlocks);
                const extraBadges = [
                    sr.creditForOtherStates > 0 ? `<span class="state-status-badge badge-shield" id="calc-state-${code.toLowerCase()}-ostc">OSTC Credit Applied (-${formatCurrency(sr.creditForOtherStates)})</span>` : '',
                    sr.reciprocityExemption ? `<span class="state-status-badge badge-reciprocal">Reciprocal Exemption</span>` : '',
                    !sr.hasIncomeTax ? `<span class="state-status-badge badge-no-tax">0% Wage Tax State</span>` : '',
                    sr.hasIncomeTax && sr.noWageTaxLabel ? `<span class="state-status-badge badge-no-tax">No wage tax • ${sr.noWageTaxLabel}</span>` : ''
                ].filter(Boolean).join('');
                const headerRight = `<span class="irs-line-tag">${sr.isRefund ? `Refund +${formatCurrencyExact(sr.netOutcome)}` : `Owed -${formatCurrencyExact(sr.netOutcome)}`}</span>`;
                const cardsHtml = stateBlocks.map((sb, idx) => {
                    const isFinal = idx === stateBlocks.length - 1;
                    return this.renderCalcCardHtml(sb, 'state-return-card', isFinal ? extraBadges : '', isFinal ? headerRight : '');
                }).join('');
                stateCalcHtml = `
          <section class="panel-section state-subsection" id="state-${code.toLowerCase()}-calculations">
            <div class="section-header-bar">
              <h2>${stateName} Calculations</h2>
            </div>
            <div class="calc-blocks-stack">${cardsHtml}</div>
          </section>
        `;
            }
            // WP-L1: the state's local returns (city, county), each with its own bottom line.
            const localReturns = (taxData?.localReturnsCalc || []).filter(l => l.state === code);
            if (localReturns.length) {
                const localCards = localReturns.map(lr => {
                    const blocks = buildLocalCalcBlocks(lr);
                    this.currentStateCalcBlocks.push(...blocks);
                    const right = lr.supported ? `<span class="irs-line-tag">${lr.isRefund ? `Refund +${formatCurrencyExact(lr.netOutcome)}` : `Owed -${formatCurrencyExact(lr.netOutcome)}`}</span>` : '';
                    const notes = lr.notes.length || lr.combined
                        ? `<div class="state-note-box">${lr.notes.concat(lr.combined ? [lr.combined.note] : []).map(n => `<div>${escapeHtml(n)}</div>`).join('')}</div>`
                        : '';
                    return blocks.map(b => this.renderCalcCardHtml(b, 'state-return-card', '', right)).join('') + notes;
                }).join('');
                stateCalcHtml += `
          <section class="panel-section state-subsection" id="state-${code.toLowerCase()}-local-calculations">
            <div class="section-header-bar">
              <h2>${stateName} Local Tax Calculations</h2>
            </div>
            <div class="calc-blocks-stack">${localCards}</div>
          </section>
        `;
            }
            block.innerHTML = `
        <div class="state-group-header">
          <h2 style="font-size: 1.2rem; font-weight: 900; color: #4c1d95; margin: 0;">${stateName} (${code}) ${isResident ? '• Primary Resident' : '• Nonresident'}</h2>
          <span class="irs-line-tag" style="background: #f3e8ff; color: #6b21a8; border-color: #d8b4fe;">${code} State Section</span>
        </div>
        ${subsectionsHtml}
        ${stateCalcHtml}
      `;
            container.appendChild(block);
            // Populate state dropdown menus
            block.querySelectorAll('.add-panel-dropdown-wrap[data-state-dropdown]').forEach(wrap => {
                const [stCode, sec] = (wrap.dataset.stateDropdown || '').split(':');
                const btn = wrap.querySelector('.add-panel-dropdown-btn');
                const menu = wrap.querySelector('.add-panel-dropdown-menu');
                if (btn && !btn.dataset.bound) {
                    btn.dataset.bound = 'true';
                    btn.addEventListener('click', (e) => {
                        e.stopPropagation();
                        const wasOpen = wrap.classList.contains('open');
                        document.querySelectorAll('.menu-dropdown.open, .add-panel-dropdown-wrap.open').forEach(el => el.classList.remove('open'));
                        if (!wasOpen)
                            wrap.classList.add('open');
                    });
                }
                if (menu) {
                    menu.innerHTML = '';
                    getStateCatalogForSection(stCode, sec).forEach(entry => {
                        const row = document.createElement('button');
                        row.type = 'button';
                        row.className = 'add-panel-option-row';
                        row.innerHTML = `
              <div>
                <span class="add-panel-option-name">${entry.title}</span>
                <span class="add-panel-option-sub">${entry.officialTitle}</span>
              </div>
              ${renderRatingCircles(entry.ratingKey)}
            `;
                        row.addEventListener('click', () => {
                            var _a;
                            wrap.classList.remove('open');
                            const newId = Date.now() + Math.floor(Math.random() * 1000);
                            ((_a = this.state).statePanels ?? (_a.statePanels = [])).push({
                                id: newId,
                                state: stCode,
                                section: sec,
                                itemKey: entry.key,
                                amount: 0,
                                ...(entry.fields && entry.fields.length ? { rows: [{ id: 1 }] } : {})
                            });
                            this.recalculateAndRender();
                        });
                        menu.appendChild(row);
                    });
                }
            });
        });
        // Bind state panel inputs, close buttons, More Info buttons, and click-to-select
        container.querySelectorAll('.state-panel-amount-input').forEach(inp => {
            inp.addEventListener('input', () => {
                const id = parseInt(inp.dataset.statePanelId || '', 10);
                const item = statePanels.find(p => p.id === id);
                if (item) {
                    item.amount = Number(inp.value) || 0;
                    this.recalculateAndRender();
                }
            });
        });
        container.querySelectorAll('[data-remove-state-panel]').forEach(btn => {
            btn.addEventListener('click', () => {
                const id = parseInt(btn.dataset.removeStatePanel || '', 10);
                this.state.statePanels = (this.state.statePanels || []).filter(p => p.id !== id);
                this.recalculateAndRender();
            });
        });
        container.querySelectorAll('.btn-more-info[data-rating-field]').forEach(btn => {
            btn.addEventListener('click', () => {
                const key = btn.dataset.ratingField;
                if (key)
                    this.openGuidanceModal(key);
            });
        });
        container.querySelectorAll('.calc-clickable').forEach(card => {
            card.addEventListener('click', (e) => {
                const target = e.target;
                if (target.closest('.formula-var'))
                    return;
                const curr = this.arrowEngine?.getSelectedNode();
                this.arrowEngine?.setSelectedNode(curr === card.id ? null : card.id);
            });
        });
        container.querySelectorAll('.formula-var').forEach(varEl => {
            varEl.addEventListener('click', (e) => {
                e.stopPropagation();
                const blockId = varEl.dataset.blockId;
                const varId = varEl.dataset.varId;
                if (blockId && varId) {
                    this.openVariableBreakdownPopover(blockId, varId, varEl);
                }
            });
        });
        container.querySelectorAll('.auto-panel-card').forEach(card => {
            card.addEventListener('click', () => {
                const curr = this.arrowEngine?.getSelectedNode();
                this.arrowEngine?.setSelectedNode(curr === card.id ? null : card.id);
            });
        });
        // The listeners above are on the new elements only, so a panel that stays on the page keeps the ones it has.
        const isTypedPanelKept = replaceChildrenAroundTypedPanel(liveContainer, container);
        statePanels.forEach(item => {
            if (!item.rows || !getStateCatalogEntry(item.itemKey)?.fields)
                return;
            bindDocList(`statepanel-${item.id}`, () => (item.rows ?? (item.rows = [])), id => ({ id }), () => this.recalculateAndRender(), () => this.recalculateAndRender());
        });
        if (focusKey && !isTypedPanelKept) {
            const el = focusKey.startsWith('#')
                ? document.getElementById(focusKey.slice(1))
                : liveContainer.querySelector(`[data-doclist="${focusKey.split('|')[0]}"][data-doc-index="${focusKey.split('|')[1]}"][data-doc-field="${focusKey.split('|')[2]}"]`);
            if (el) {
                el.focus();
                try {
                    if (caret !== null)
                        el.setSelectionRange(caret, caret);
                }
                catch { /* number inputs have no selection */ }
            }
        }
    }
    /* --------------------------------------------------------------------------
       Clustered Calculation Blocks + Click-to-Select + Variable Breakdown Popover
       -------------------------------------------------------------------------- */
    renderTokensHtml(tokens, blockId) {
        return tokens.map(tok => {
            if (tok.type === 'text') {
                return `<span>${tok.text || ''}</span>`;
            }
            const emptyClass = tok.isEmpty ? 'var-empty' : '';
            const display = tok.valueFormatted || tok.label || '';
            return `<span class="formula-var ${emptyClass}" data-block-id="${blockId}" data-var-id="${tok.varId}" role="button" tabindex="0" title="Click to view contributing inputs">${display}</span>`;
        }).join('');
    }
    renderCalculationBlocks(taxData) {
        const container = document.getElementById('calc-blocks-container');
        if (!container)
            return;
        this.currentCalcBlocks = buildCalculationBlocks(this.state, taxData);
        const showEmpty = Boolean(this.uiPrefs.showEmptyCalcBlocks);
        const visibleBlocks = this.currentCalcBlocks.filter(b => b.hasImpact || showEmpty);
        container.innerHTML = '';
        if (visibleBlocks.length === 0) {
            container.innerHTML = `
        <div class="calc-card" style="text-align: center; color: #64748b; padding: 1.5rem;">
          Enter W-2 wages, other income, or deductions above to spawn live calculation blocks.
          (Or enable <strong>Show Empty Calculation Blocks</strong> in <strong>Settings</strong>.)
        </div>
      `;
            return;
        }
        visibleBlocks.forEach(block => {
            const wrapper = document.createElement('div');
            wrapper.innerHTML = this.renderCalcCardHtml(block);
            const card = wrapper.firstElementChild;
            // Click on calculation box selects it & highlights arrows leading to/from it
            card.addEventListener('click', (e) => {
                const target = e.target;
                if (target.closest('.formula-var'))
                    return;
                const curr = this.arrowEngine?.getSelectedNode();
                this.arrowEngine?.setSelectedNode(curr === block.id ? null : block.id);
            });
            container.appendChild(card);
        });
        // Bind clickable formula variables
        container.querySelectorAll('.formula-var').forEach(varEl => {
            varEl.addEventListener('click', (e) => {
                e.stopPropagation();
                const blockId = varEl.dataset.blockId;
                const varId = varEl.dataset.varId;
                if (blockId && varId) {
                    this.openVariableBreakdownPopover(blockId, varId, varEl);
                }
            });
        });
    }
    renderCalcCardHtml(block, extraClass = '', extraBadgesHtml = '', headerRightHtml = '') {
        const selectedId = this.arrowEngine?.getSelectedNode() || null;
        const generalLinesHtml = block.lines.map(line => `
      <div class="unified-formula-line" id="${line.id}-gen">
        <span class="unified-formula-eq">${this.renderTokensHtml(line.generalTokens.map(tk => tk.type === 'var' ? { ...tk, valueFormatted: tk.label } : tk), block.id)}</span>
        ${line.formLineLabel
            ? `<span class="irs-line-tag">${line.formLineLabel}</span>`
            : `<span class="irs-line-tag intermediate-tag">Intermediate</span>`}
      </div>
    `).join('');
        const pluggedLinesHtml = block.lines.map(line => `
      <div class="unified-formula-line plugged-highlight" id="${line.id}">
        <span class="unified-formula-eq">${this.renderTokensHtml(line.pluggedTokens, block.id)}</span>
      </div>
    `).join('');
        return `
      <div class="calc-card calc-clickable ${extraClass} ${block.isOutput ? 'output-panel' : ''} ${selectedId === block.id ? 'calc-selected' : ''}" id="${block.id}">
        <div class="calc-card-header">
          <div>
            <div style="display: flex; align-items: center; gap: 0.5rem; margin-bottom: 0.25rem; flex-wrap: wrap;">
              <span class="step-indicator">${block.stepLabel}</span>
              ${extraBadgesHtml}
            </div>
            <h3 class="calc-card-title">${block.title}</h3>
          </div>
          ${headerRightHtml}
        </div>
        <div class="unified-formula-box">
          <div class="unified-formula-section">
            <div class="unified-formula-label-col">
              <span class="formula-badge general">General Formula</span>
            </div>
            <div class="unified-formula-lines-col">
              ${generalLinesHtml}
            </div>
          </div>
          <div class="unified-formula-section">
            <div class="unified-formula-label-col">
              <span class="formula-badge plugged">With Your Numbers</span>
            </div>
            <div class="unified-formula-lines-col">
              ${pluggedLinesHtml}
            </div>
          </div>
        </div>
      </div>
    `;
    }
    openVariableBreakdownPopover(blockId, varId, anchorEl) {
        const block = this.currentCalcBlocks.find(b => b.id === blockId)
            || this.currentStateCalcBlocks.find(b => b.id === blockId);
        const breakdown = block?.variables[varId];
        const popover = document.getElementById('var-breakdown-popover');
        const titleEl = document.getElementById('var-popover-title');
        const listEl = document.getElementById('var-popover-list');
        if (!breakdown || !popover || !titleEl || !listEl)
            return;
        titleEl.textContent = `${breakdown.label} (${breakdown.totalFormatted})`;
        listEl.innerHTML = '';
        breakdown.contributors.forEach((c) => {
            const row = document.createElement('button');
            row.type = 'button';
            row.className = `var-contrib-row ${!c.isSetUp ? 'is-unset' : ''}`;
            const signClass = c.sign === '-' ? 'sign-minus' : (c.sign === 'info' ? 'sign-info' : 'sign-plus');
            row.innerHTML = `
        <span class="var-contrib-sign ${signClass}">${c.sign === 'info' ? '•' : c.sign}</span>
        <span class="var-contrib-label">${c.label}</span>
        <span class="var-contrib-amt">${c.amountFormatted}</span>
      `;
            row.addEventListener('click', () => {
                popover.hidden = true;
                // If this contributor belongs to an optional panel that isn't open yet, add it to the page first!
                if (c.panelKey) {
                    if (!this.uiPrefs.openPanels)
                        this.uiPrefs.openPanels = {};
                    if (!this.uiPrefs.openPanels[c.panelKey]) {
                        this.uiPrefs.openPanels[c.panelKey] = true;
                        const entry = getPanelCatalogEntry(c.panelKey);
                        if (entry?.sourceType) {
                            const hasAny = (this.state.otherIncome.sources || []).some(s => s.type === entry.sourceType);
                            if (!hasAny)
                                this.addIncomeSourceOfType(entry.sourceType, false);
                        }
                        this.saveUiPrefs();
                        this.renderFederalPanelSections();
                        this.recalculateAndRender();
                    }
                }
                const target = document.getElementById(c.targetElementId);
                if (target) {
                    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    target.classList.add('flash-highlight');
                    if (target instanceof HTMLInputElement || target instanceof HTMLSelectElement) {
                        target.focus();
                    }
                    setTimeout(() => target.classList.remove('flash-highlight'), 1200);
                }
            });
            listEl.appendChild(row);
        });
        const rect = anchorEl.getBoundingClientRect();
        const top = Math.min(window.innerHeight - 320, rect.bottom + 8);
        const left = Math.max(12, Math.min(window.innerWidth - 356, rect.left));
        popover.style.top = `${Math.max(64, top)}px`;
        popover.style.left = `${left}px`;
        popover.hidden = false;
        const closeBtn = document.getElementById('var-popover-close');
        if (closeBtn) {
            closeBtn.onclick = () => { popover.hidden = true; };
        }
    }
}
window.addEventListener('DOMContentLoaded', () => {
    window.taxApp = new TaxApp();
});
