import { scheduleOneOtherIncome } from '../schedule1-other-lines.js';
import { adjustedGrossIncomeWithoutFloor, federalAdjustedGrossIncomeOnForm } from '../form172.js';
import { statePartOfExcessBusinessLoss } from './excess-business-loss.js';
import { ALLOCATION_LINES, incomeSourcedWhileResident, shareOfExcessBusinessLossTaxedByBoth } from './residency.js';
/** Round to cents. */
export const r2 = (n) => Math.round(n * 100) / 100;
/** Round half up to whole dollars (the usual rule on state forms: 50 cents or more rounds up). */
export const dollars = (n) => Math.sign(n) * Math.round(Math.abs(n) + 1e-9);
/** A non-negative number from an input. */
export const pos = (v) => Math.max(0, Number(v) || 0);
/** A signed number from an input. */
export const num = (v) => Number(v) || 0;
/**
 * Whether an amount read from the federal return is added beside a typed amount that may already hold it. A typed amount
 * wins until the filer answers 'no' (it does not hold the federal amount).
 */
export function addsFederalAmountBesideTyped(typedAmount, answer) {
    if (answer === 'no')
        return true;
    return answer !== 'yes' && !typedAmount;
}
/** The other income typed on Schedule 1 line 8, by line ('8b' to '8z') for each person (a spouse only on a joint return). */
export const typedOtherIncomeOfPerson = (ctx) => scheduleOneOtherIncome(ctx.input.otherIncome?.otherIncomeItems, ctx.input.filingStatus === 'married_joint').byLineOfPerson;
/**
 * The federal net operating loss deduction (Schedule 1 line 8a) that a state adds back on a line of its own. An amount
 * typed for that line wins; without one, the federal deduction is added. `notes` gets a line saying which was used.
 */
export function federalNetOperatingLossAddBack(ctx, notes, typedAmount, line, ownLossAdvice) {
    const federalDeduction = pos(-num(ctx.federal.schedule1Lines?.['8a']));
    const asDollars = (amount) => `$${dollars(amount).toLocaleString('en-US')}`;
    if (typedAmount > 0) {
        if (federalDeduction && dollars(typedAmount) !== dollars(federalDeduction))
            notes.push(`${line}: the ${asDollars(typedAmount)} you typed is added back, not your federal net operating loss deduction of ${asDollars(federalDeduction)} (Schedule 1 line 8a). Delete the typed amount to use the federal one.`);
        // The starting line is the federal AGI below zero (WP-F8 part 11): a typed add-back of only the part of the loss that
        // was used would leave out the rest.
        if (dollars(typedAmount) < dollars(federalDeduction) && federalAdjustedGrossIncomeOnForm(ctx.federal) < 0)
            notes.push(`${line}: your federal adjusted gross income is below zero on this return, so the whole loss of ${asDollars(federalDeduction)} belongs on this line. The smaller amount you typed makes your state income too low.`);
        return typedAmount;
    }
    if (federalDeduction && ctx.residency === 'resident')
        notes.push(`${line}: your federal net operating loss deduction of ${asDollars(federalDeduction)} is added back. If you already typed it with other additions, take it out there. ${ownLossAdvice}`);
    return federalDeduction;
}
/**
 * A note on a full-year return whose state keeps the federal net operating loss deduction (Schedule 1 line 8a) but takes
 * some losses out: `exception` says which, and where to enter it.
 */
export function noteFederalNetOperatingLossKept(ctx, notes, exception) {
    const federalDeduction = pos(-num(ctx.federal.schedule1Lines?.['8a']));
    if (federalDeduction && ctx.residency === 'resident')
        notes.push(`Your federal net operating loss deduction of $${dollars(federalDeduction).toLocaleString('en-US')} lowers your income on this return too. ${exception}`);
}
export { federalAdjustedGrossIncomeOnForm };
/**
 * How much of the federal net operating loss deduction the federal return used. Losses from before 2018 have no 80%
 * limit, so they can be larger than the year's taxable income; so can a line 8a typed without the loss years. The
 * taxable income is figured without the qualified business income deduction, as Form 172 does.
 */
export function federalNetOperatingLossUse(federal) {
    const deduction = pos(-num(federal.schedule1Lines?.['8a']));
    const adjustedGrossIncome = adjustedGrossIncomeWithoutFloor(federal);
    if (!deduction)
        return { deduction: 0, used: 0, notUsed: 0, adjustedGrossIncomeWithoutFloor: adjustedGrossIncome };
    const taxableIncomeWithoutDeduction = federal.form172?.carriedToYear?.taxableIncomeBeforeDeduction
        ?? r2(adjustedGrossIncome + deduction - num(federal.itemizedCalc?.chosenDeduction) - num(federal.additionalDeductionsCalc?.total));
    const used = r2(Math.min(deduction, Math.max(0, taxableIncomeWithoutDeduction)));
    return { deduction, used, notUsed: r2(deduction - used), adjustedGrossIncomeWithoutFloor: adjustedGrossIncome };
}
/**
 * The retirement distributions for a state that adds up its income from the Forms 1099-R and not from federal AGI, with
 * the corrective distributions (codes 8 and P, federal line 1h) as pension rows. The amount is what box 2a adds this year,
 * with the part that pays back this year's excess deferral: these states take wages from the W-2, without that excess.
 */
export function retirementDistributionsWithCorrective(federal) {
    return [...(federal.retirementDistributions || []), ...(federal.correctiveDistributions || []).map(d => {
            const taxable = r2(d.line1h + d.excessAlreadyOnLine1h);
            return { id: d.id, payer: d.payer, owner: d.owner, line: 'pension', gross: taxable, taxable, codes: d.codes, rolledOver: 0, qcd: 0, additionalTax: 0, notes: [] };
        })];
}
/** The amount typed on the state panel, or when none is typed the figure from the federal Form 4972 (WP-F8). */
export function lumpSumFigure(typed, federal, figure) {
    return pos(typed) || pos(federal.form4972?.[figure]);
}
/** Federal Schedule 1 line 17 (the worksheet, or Form 7206 by business), by the spouse whose business has the plan. */
export function selfEmployedHealthInsuranceDeductionBy(federal) {
    const deduction = { taxpayer: 0, spouse: 0 };
    const worksheet = federal.selfEmployedHealthInsuranceWorksheet;
    if (worksheet)
        deduction[worksheet.owner] += worksheet.line3;
    (federal.form7206?.forms || []).forEach(f => { deduction[f.owner] += f.deduction; });
    return deduction;
}
/**
 * Form 4797 by the return's own rows: `owner` picks a spouse's businesses and farms (a rental property, a sale linked to
 * nothing and amounts typed on the form are the taxpayer's); `activity` picks one kind of activity, businesses and farms, or everything else.
 */
export function form4797Amounts(input, federal, pick = {}) {
    const form = federal.form4797;
    const total = { ordinary: 0, capital: 0, wholeGain: 0, casualtyLosses: 0 };
    if (!form)
        return total;
    const ownerOfActivity = (key) => {
        const [kind, id] = key.split(':');
        const row = kind === 'business' ? (input.otherIncome?.scheduleCBusinesses || []).find(b => String(b.id) === id)
            : kind === 'farm' ? (input.otherIncome?.scheduleFFarms || []).find(f => String(f.id) === id) : undefined;
        return row?.owner === 'spouse' ? 'spouse' : 'taxpayer';
    };
    const isPickedActivity = (key) => {
        if (!pick.activity)
            return true;
        if (pick.activity === 'business' || pick.activity === 'farm' || pick.activity === 'rental')
            return key.startsWith(`${pick.activity}:`);
        return (/^(business|farm):/.test(key) ? 'businessOrFarm' : 'other') === pick.activity;
    };
    let linkedOrdinary = 0;
    let linkedCapital = 0;
    Object.keys({ ...form.activities, ...form.casualtyActivities }).forEach(key => {
        const a = form.activities[key] || { ordinary: 0, capital: 0, partIBeforeLimit: 0, partIIBeforeLimit: 0 };
        const casualty = form.casualtyActivities[key] || { ordinary: 0, capital: 0 };
        linkedOrdinary += a.ordinary + casualty.ordinary;
        linkedCapital += a.capital + casualty.capital;
        if (pick.owner && ownerOfActivity(key) !== pick.owner)
            return;
        if (!isPickedActivity(key))
            return;
        total.ordinary += a.ordinary + casualty.ordinary;
        total.capital += a.capital + casualty.capital;
        total.wholeGain += a.partIBeforeLimit + a.partIIBeforeLimit + casualty.ordinary + casualty.capital;
    });
    (input.otherIncome?.casualtyProperties || []).filter(row => row.propertyUse === 'business').forEach(row => {
        const key = row.usedIn || '';
        if (pick.owner && ownerOfActivity(key) !== pick.owner)
            return;
        if (!isPickedActivity(key))
            return;
        total.casualtyLosses += (federal.form4684?.properties || []).find(p => p.id === row.id)?.loss || 0;
    });
    if (pick.owner !== 'spouse' && (!pick.activity || pick.activity === 'other')) {
        const ordinary = form.scheduleOneLine4 - linkedOrdinary;
        const capital = form.longTermCapitalGain - linkedCapital;
        total.ordinary += ordinary;
        total.capital += capital;
        total.wholeGain += ordinary + capital;
    }
    return { ordinary: r2(total.ordinary), capital: r2(total.capital), wholeGain: r2(total.wholeGain), casualtyLosses: r2(total.casualtyLosses) };
}
/** Tax on taxable income from a rate schedule (each bracket's rate applies to the part of income inside it). */
export function bracketTax(taxable, brackets) {
    if (taxable <= 0)
        return 0;
    let tax = 0;
    for (const b of brackets) {
        if (taxable > b.min)
            tax += (Math.min(taxable, b.max) - b.min) * b.rate;
    }
    return tax;
}
/** The state code a 1099 belongs to: its own state, or the resident state when it has none. */
export function sourceStateOf(src, residentState) {
    return ((src.state || '').trim() || residentState).toUpperCase();
}
/**
 * Every document that carries state information for `code`: each W-2 state line for the state (boxes 15 to 20) and
 * each 1099 / W-2G whose state is `code` (a form with no state belongs to the resident state).
 */
export function collectStateDocuments(input, code, residentState) {
    const out = [];
    (input.w2s || []).forEach((w, wIdx) => {
        (w.states || []).forEach((s, sIdx) => {
            if (((s.state || residentState).toUpperCase().trim()) !== code)
                return;
            out.push({
                kind: 'W-2',
                sourceId: `w2-${w.id ?? wIdx}-state-${s.id ?? sIdx}-box17`,
                owner: w.owner === 'spouse' ? 'spouse' : 'taxpayer',
                stateIncome: num(s.stateWages),
                stateTaxWithheld: pos(s.stateTaxWithheld),
                localWages: pos(s.localWages),
                localTaxWithheld: pos(s.localTaxWithheld),
                localityName: s.localityName || '',
                ref: wIdx,
            });
        });
    });
    (input.otherIncome?.sources || []).forEach((src, i) => {
        if (sourceStateOf(src, residentState) !== code)
            return;
        out.push({
            kind: src.type,
            sourceId: `input-source-${src.id ?? i}-state-withheld`,
            owner: src.owner === 'spouse' ? 'spouse' : 'taxpayer',
            stateIncome: num(src.stateIncome),
            stateTaxWithheld: pos(src.stateTaxWithheld),
            localWages: 0,
            localTaxWithheld: 0,
            localityName: '',
            ref: src.id ?? i,
        });
    });
    return out;
}
/** State income tax withheld on every document for the state (W-2 box 17, 1099 and W-2G state withholding). */
export function stateWithholding(ctx) {
    const docs = ctx.documents.filter(d => d.stateTaxWithheld > 0);
    return { amount: r2(docs.reduce((s, d) => s + d.stateTaxWithheld, 0)), sourceIds: docs.map(d => d.sourceId) };
}
/** Local tax withheld (W-2 box 19) on the state's documents. */
export function localWithholding(ctx) {
    return r2(ctx.documents.reduce((s, d) => s + d.localTaxWithheld, 0));
}
/** The items of one panel (state.statePanels for this state with this key). */
export function panelItems(ctx, key) {
    return ctx.panels.filter(p => p.itemKey === key);
}
/** All rows of every item of a panel with fields. */
export function panelRows(ctx, key) {
    return panelItems(ctx, key).reduce((acc, p) => acc.concat(p.rows || []), []);
}
/** Sum of one field over every row of a panel (for a one-amount panel, field 'amount' sums the amounts). */
export function panelSum(ctx, key, field = 'amount') {
    const items = panelItems(ctx, key);
    return r2(items.reduce((s, p) => {
        if (p.rows && p.rows.length)
            return s + p.rows.reduce((t, r) => t + num(r[field]), 0);
        return s + (field === 'amount' ? num(p.amount) : 0);
    }, 0));
}
/**
 * The payments panel every state offers: estimated payments, the part of last year's overpayment credited to this
 * year, and a payment made with an extension. A module includes it in its panels with `paymentsPanel(code)` and
 * reads it with `paymentsFromPanel`.
 */
export function paymentsPanel(code) {
    return {
        key: `${code.toLowerCase()}-payments`,
        section: 'credits',
        title: `${code} estimated and other payments`,
        officialTitle: `${code} estimated payments, prior-year overpayment, extension payment`,
        shortExplanation: `Payments made to ${code} for this tax year other than withholding.`,
        ratingKey: 'credits-other-dependents',
        size: 'sm',
        fields: [
            { key: 'estimated', label: 'Estimated payments made for this tax year', kind: 'money' },
            { key: 'priorYearOverpayment', label: 'Last year\'s overpayment credited to this year', kind: 'money' },
            { key: 'extension', label: 'Payment made with an extension request', kind: 'money' },
        ],
    };
}
/** The three payments of `paymentsPanel`, with the line numbers of the state's form. */
export function paymentsFromPanel(ctx, lines) {
    const key = `${ctx.code.toLowerCase()}-payments`;
    const out = [];
    const add = (id, field, label, line) => {
        const amount = Math.max(0, panelSum(ctx, key, field));
        if (amount > 0)
            out.push({ id, line, label, amount, sourceIds: [`state-${ctx.code.toLowerCase()}-credits`] });
    };
    add('prior_year_overpayment', 'priorYearOverpayment', 'Credit from last year\'s overpayment', lines.priorYearOverpayment);
    add('estimated', 'estimated', 'Estimated payments', lines.estimated);
    add('extension', 'extension', 'Extension payment', lines.extension);
    return out;
}
/**
 * Pre-M2 credit for tax paid to other states: for each nonresident return with tax, the lower of that tax and the
 * resident tax times the share of income taxed there. This is the old engine's generic formula, kept so multi-state
 * returns do not change before WP-M2 implements each state's own schedule. Not right for any state as written.
 */
export function legacyOtherStateCredit(ctx, residentTax, residentIncome) {
    const credited = [];
    let total = 0;
    for (const nr of ctx.otherStateReturns) {
        // WP-M2: a state that credits this state's tax on its nonresident return (a reverse credit) gets no credit here.
        if (nr.reverseCreditFor === ctx.code)
            continue;
        if (nr.stateTaxLiability > 0 && !nr.reciprocityExemption && nr.hasIncomeTax) {
            const ratio = residentIncome > 0 ? Math.min(1.0, nr.stateWages / residentIncome) : 0;
            const homeAttributable = r2(residentTax * ratio);
            const creditAllowed = Math.min(nr.stateTaxLiability, homeAttributable);
            if (creditAllowed > 0) {
                credited.push({ fromState: nr.state, sourceTaxPaid: nr.stateTaxLiability, homeAttributableTax: homeAttributable, creditAllowed });
                total += creditAllowed;
            }
        }
    }
    return { total: r2(total), credited };
}
// ---------------------------------------------------------------------------------------------------------------------
// WP-M2: helpers for a state's own credit for tax paid to other states.
// ---------------------------------------------------------------------------------------------------------------------
/**
 * Another state's return as a credit schedule reads it: the entire income its tax is imposed on and its tax net of its
 * own credits (other than credits for tax paid to other states). Module returns give it (`creditBase`); a legacy return
 * falls back to its income and liability.
 */
export function otherStateBase(r) {
    return r.creditBase ? { income: r.creditBase.income, tax: r.creditBase.tax } : { income: r.stateWages, tax: r.stateTaxLiability };
}
/** The other states' returns a resident credit may look at: tax owed, not exempt by reciprocity, not a reverse credit to this state. */
export function creditableReturns(ctx) {
    return ctx.otherStateReturns.filter(r => r.state !== ctx.code && r.hasIncomeTax && !r.reciprocityExemption
        && r.reverseCreditFor !== ctx.code && otherStateBase(r).tax > 0);
}
/**
 * Income received while a resident of this state and sourced to `other` (the double-taxed income), from the engine's
 * income split (`ctx.allocation`): by allocation line, with '11' the adjusted gross income. Without a split (a test
 * context), the other return's own income stands in for line '11'.
 */
export function sourcedWhileResident(ctx, other) {
    if (!ctx.allocation)
        return { '11': otherStateBase(other).income };
    const federalAmountsTaxedByBoth = incomeSourcedWhileResident(ctx.allocation.items, ctx.federal, ctx.code, other.state);
    const excessBusinessLossOfState = statePartOfExcessBusinessLoss(federalAmountsTaxedByBoth['s1-8p'], ctx, shareOfExcessBusinessLossTaxedByBoth(ctx.allocation.items, ctx.code, other.state));
    if (excessBusinessLossOfState === federalAmountsTaxedByBoth['s1-8p'])
        return federalAmountsTaxedByBoth;
    const amountsTaxedByBoth = { ...federalAmountsTaxedByBoth, 's1-8p': excessBusinessLossOfState };
    amountsTaxedByBoth['9'] = r2(ALLOCATION_LINES.reduce((sumSoFar, incomeLineOfSplit) => sumSoFar + amountsTaxedByBoth[incomeLineOfSplit.key], 0));
    amountsTaxedByBoth['11'] = r2(amountsTaxedByBoth['9'] - amountsTaxedByBoth['adj']);
    return amountsTaxedByBoth;
}
/**
 * The usual two-ratio limit of a credit for tax paid to another state, line by line as most schedules print it (AZ Form
 * 309 lines 7-17, CA Schedule S lines 2-12): the home tax times double-taxed income over home income, and the other
 * state's tax times double-taxed income over the income it taxed; the credit is the smaller. Each ratio is rounded to
 * `decimals` places and capped at `maxRatio` (1 on most forms); each product is rounded by `round`.
 */
export function twoRatioCredit(o) {
    const ratio = (n, d) => {
        if (n <= 0)
            return 0;
        if (d <= 0)
            return o.maxRatio ?? 1;
        const f = Math.pow(10, o.decimals);
        return Math.min(o.maxRatio ?? 1, Math.round((n / d) * f + 1e-9) / f);
    };
    const homeRatio = ratio(o.doubleTaxedHome, o.homeIncome);
    const otherRatio = ratio(o.doubleTaxedOther, o.otherIncome);
    const homeShare = o.round(Math.max(0, o.homeTax) * homeRatio);
    const otherShare = o.round(Math.max(0, o.otherTax) * otherRatio);
    return { homeRatio, homeShare, otherRatio, otherShare, credit: Math.max(0, Math.min(homeShare, otherShare)) };
}
/**
 * A computation's tax after nonrefundable credits (limited to the tax in order, as the engine does), plus other taxes,
 * less refundable credits, in whole dollars. For a module that compares two ways of filing (a part-year resident's
 * choice of forms, MO and LA).
 */
export function netTaxOf(c) {
    let left = Math.max(0, c.taxBeforeCredits);
    let refundable = 0;
    c.credits.forEach(x => { if (x.refundable)
        refundable += Math.max(0, x.amount);
    else
        left -= Math.min(left, Math.max(0, x.amount)); });
    return Math.round(left + c.otherTaxes.reduce((t, l) => t + l.amount, 0) - refundable);
}
