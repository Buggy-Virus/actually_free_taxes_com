import { ageAtEndOfYear } from '../household.js';
import { alimonyPaidAmounts } from '../state-rules/alimony-amounts.js';
import { dollars, federalAdjustedGrossIncomeOnForm, num, pos, r2 } from '../state-rules/common.js';
import { passthroughModule } from './passthrough.js';
const DETROIT = 'DETROIT';
const BOOK_2025 = 'https://www.michigan.gov/taxes/-/media/Project/Websites/taxes/Forms/City-IIT/TY2025/5313_City-Book.pdf';
const FORM_5118_2025 = 'https://www.michigan.gov/taxes/-/media/Project/Websites/taxes/Forms/City-IIT/TY2025/5118.pdf';
const FORM_5119_2025 = 'https://www.michigan.gov/taxes/-/media/Project/Websites/taxes/Forms/City-IIT/TY2025/5119.pdf';
const BOOK_2024 = 'https://www.michigan.gov/taxes/-/media/Project/Websites/taxes/Forms/City-IIT/TY2024/5313_City-Book.pdf?rev=e9309fbef5134ff1a9b4864d0853d4b8&hash=EB7536C724A60218565B91A680C08F61';
export const DETROIT_YEARS = {
    // 2024 booklet: line 34 of Form 5120 "2.4 percent (0.024) ... 1.2 percent (0.012)"; exemptions x $600.
    2024: { sources: [BOOK_2024], residentRate: 0.024, nonresidentRate: 0.012, exemption: 600 },
    // 2025 Form 5118 line 16 "2.4% (0.024)", Form 5119 line 19 "1.2% (0.012)", line 14 / 17 "Multiply line 8f by $600".
    2025: { sources: [FORM_5118_2025, FORM_5119_2025, BOOK_2025], residentRate: 0.024, nonresidentRate: 0.012, exemption: 600 },
    2026: { sources: [FORM_5118_2025, FORM_5119_2025, BOOK_2025], residentRate: 0.024, nonresidentRate: 0.012, exemption: 600, carriedFrom: 2025 },
};
const panelRows = (ctx, key) => ctx.panels.find(p => p.itemKey === key)?.rows || [];
const entered = (v) => v !== undefined && v !== null && String(v).trim() !== '';
const money = (n) => `$${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
/** True for a box 19 amount whose box 20 names Detroit. */
export const isDetroitDoc = (d) => /DETROIT/i.test(d.localityName || '') || /^\s*DET\s*$/i.test(d.localityName || '');
const detroitDocs = (ctx) => ctx.documents.filter(d => d.localTaxWithheld > 0 && isDetroitDoc(d));
const detroitWithheld = (ctx) => r2(detroitDocs(ctx).reduce((s, d) => s + d.localTaxWithheld, 0));
const detroitDays = (ctx) => ctx.residence.periods.filter(p => p.locality === DETROIT).reduce((s, p) => s + p.days, 0);
const peopleOf = (ctx) => ctx.input.filingStatus === 'married_joint' ? ['taxpayer', 'spouse'] : ['taxpayer'];
const ownerOf = (w) => (w.owner === 'spouse' ? 'spouse' : 'taxpayer');
/** Form 5118 / 5119 lines 8a-8f. */
function exemptions(ctx, lines) {
    const input = ctx.input;
    const fed = ctx.federal;
    const joint = input.filingStatus === 'married_joint';
    const dependentOfOther = !!(input.taxpayer?.canBeClaimedAsDependent || input.taxpayer?.claimedAsDependent);
    const options = panelRows(ctx, 'mi-detroit')[0] || {};
    lines['8a'] = dependentOfOther ? 0 : joint ? 2 : 1;
    const ages = [ageAtEndOfYear(input.taxpayer?.dateOfBirth, ctx.year), joint ? ageAtEndOfYear(input.spouse?.dateOfBirth, ctx.year) : null];
    lines['8b'] = ages.filter(a => a !== null && a >= 65).length;
    lines['8c'] = Math.min(joint ? 2 : 1, Math.max(0, Math.floor(num(options.disabledCount))));
    lines['8d-8e'] = fed.dependentsCalc.fromList ? fed.dependentsCalc.people.filter(p => p.dependent).length : pos(input.dependents?.childrenCount) + pos(input.dependents?.otherDependentsCount);
    lines['8f'] = lines['8a'] + lines['8b'] + lines['8c'] + lines['8d-8e'];
    return dependentOfOther ? 1 : 0;
}
/** Line 20 of Form 5118: tax paid to another city, each up to what a Detroit nonresident would pay on the income. */
function otherCityCredit(ctx, rules) {
    const w2s = ctx.input.w2s || [];
    const docs = ctx.documents.filter(d => d.localTaxWithheld > 0 && !isDetroitDoc(d));
    let amount = 0;
    docs.forEach(d => {
        const w = typeof d.ref === 'number' ? w2s[d.ref] : undefined;
        const income = d.localWages > 0 ? d.localWages : pos(w?.box1);
        amount += Math.min(d.localTaxWithheld, dollars(income * rules.nonresidentRate));
    });
    const options = panelRows(ctx, 'mi-detroit')[0] || {};
    if (pos(options.outsideCityTax) > 0)
        amount += Math.min(pos(options.outsideCityTax), dollars(pos(options.outsideCityIncome) * rules.nonresidentRate));
    return { amount: dollars(amount), sourceIds: docs.map(d => d.sourceId) };
}
/** The share of a W-2's work done in Detroit (Form 5121 Part 3: percent to two decimals, not rounded). */
function detroitShare(ctx, w2Index, withheld) {
    const row = panelRows(ctx, 'mi-detroit-work').find(r => Number(r.w2) === w2Index + 1);
    if (!row || !entered(row.workdays))
        return row || withheld ? 1 : null;
    const workdays = pos(row.workdays);
    if (workdays <= 0)
        return 1;
    return Math.floor(Math.min(1, pos(row.daysInDetroit) / workdays) * 10000) / 10000;
}
function computeDetroit(ctx, rules) {
    const fed = ctx.federal;
    const input = ctx.input;
    const lines = {};
    const notes = [];
    const options = panelRows(ctx, 'mi-detroit')[0] || {};
    const resident = detroitDays(ctx) > 0;
    const dependentOfOther = exemptions(ctx, lines) === 1;
    const withheld = detroitWithheld(ctx);
    const sourceIds = detroitDocs(ctx).map(d => d.sourceId);
    const payments = [];
    const credits = [];
    const steps = [];
    const step = (line, label) => steps.push({ line, label, amount: lines[line] || 0 });
    const pct = (r) => `${(r * 100).toFixed(1)}%`;
    if (resident) {
        // ---- Form 5118.
        const adj = fed.schedule1Adjustments;
        const joint = input.filingStatus === 'married_joint';
        const penalty = pos(input.adjustments?.earlyWithdrawalPenalty) + (input.otherIncome?.sources || []).reduce((s, x) => s + (x.type === '1099-INT' ? pos(x.earlyWithdrawalPenalty) : 0), 0);
        const educator = Math.min((joint ? 2 : 1) * 300, pos(input.adjustments?.educatorExpenses));
        lines['26'] = dollars(pos(fed.otherTaxesCalc?.halfSelfEmploymentTaxDeduction));
        lines['27'] = dollars(pos(input.adjustments?.seHealthInsurance));
        lines['28'] = dollars(pos(adj?.hsa?.deduction) + educator + penalty + pos(adj?.studentLoanInterest) + pos(options.otherAdditions));
        lines['29'] = lines['26'] + lines['27'] + lines['28'];
        lines['30'] = dollars(Math.max(0, pos(fed.incomeLines?.['4b']) + pos(fed.incomeLines?.['5b']) - pos(options.earlyDistributions)));
        lines['31'] = dollars(pos(fed.incomeLines?.['6b']));
        lines['32'] = dollars(pos(options.usObligationInterest));
        lines['33'] = dollars(pos(fed.schedule1Lines?.['1']));
        lines['34'] = dollars(pos(fed.schedule1Lines?.['7']));
        lines['35'] = dollars(pos(options.renaissanceZone));
        lines['36'] = dollars(pos(options.otherSubtractions));
        lines['37'] = lines['30'] + lines['31'] + lines['32'] + lines['33'] + lines['34'] + lines['35'] + lines['36'];
        lines['9'] = dollars(federalAdjustedGrossIncomeOnForm(fed));
        lines['10'] = lines['29'];
        lines['11'] = lines['9'] + lines['10'];
        lines['12'] = lines['37'];
        lines['13'] = Math.max(0, lines['11'] - lines['12']);
        lines['14'] = lines['8f'] * rules.exemption;
        lines['15'] = Math.max(0, lines['13'] - lines['14']);
        const dependentUnder = dependentOfOther && lines['15'] < rules.exemption;
        lines['16'] = dependentUnder ? 0 : dollars(lines['15'] * rules.residentRate);
        lines['17'] = withheld;
        lines['18'] = dollars(pos(options.estimatedPayments));
        lines['19'] = dollars(pos(options.partnershipTax));
        const credit = otherCityCredit(ctx, rules);
        lines['20'] = credit.amount;
        lines['21'] = r2(lines['17'] + lines['18'] + lines['19'] + lines['20']);
        lines['22a'] = Math.max(0, r2(lines['16'] - lines['21']));
        lines['23'] = Math.max(0, r2(lines['21'] - lines['16']));
        if (withheld)
            payments.push({ id: 'withholding', line: '17', label: 'Detroit tax withheld (Form 5121, W-2 box 19)', amount: withheld, sourceIds });
        if (lines['18'])
            payments.push({ id: 'estimated', line: '18', label: 'Estimated payments and credit forward', amount: lines['18'] });
        if (lines['19'])
            payments.push({ id: 'partnership', line: '19', label: 'Tax paid for you by a partnership', amount: lines['19'] });
        if (lines['20'])
            credits.push({ id: 'other_city', line: '20', label: 'Credit for income tax paid to another city', amount: lines['20'], refundable: true });
        step('9', 'Federal adjusted gross income');
        step('10', 'Additions (line 29)');
        step('12', 'Subtractions (line 37)');
        step('13', 'Income subject to tax');
        step('14', `Exemption allowance (${lines['8f']} x $${rules.exemption})`);
        step('15', 'Taxable income');
        step('16', `Tax (${pct(rules.residentRate)})`);
        step('17', 'Detroit tax withheld');
        step('20', 'Credit for tax paid to another city');
        step('21', 'Total credits and payments');
        step('22a', 'Tax due');
        step('23', 'Overpayment');
        if (dependentUnder)
            notes.push('You can be claimed as a dependent and your taxable income is under $600: no tax is due and any tax withheld is refunded (line 6).');
        if (lines['20'])
            notes.push(`Line 20: tax paid to another city, each limited to what a Detroit nonresident would pay on that income (${pct(rules.nonresidentRate)}). Name the city on the line.`);
        if (pos(fed.incomeLines?.['4b']) + pos(fed.incomeLines?.['5b']) > 0)
            notes.push('Line 30 subtracts IRA, pension and annuity distributions; distributions taken early (before retirement) are taxable: enter them under "Detroit city income tax" if any.');
    }
    else {
        // ---- Form 5119.
        const w2s = input.w2s || [];
        const people = peopleOf(ctx);
        let wages = 0;
        w2s.forEach((w, i) => {
            if (!people.includes(ownerOf(w)))
                return;
            const withheldHere = detroitDocs(ctx).some(d => d.ref === i);
            const share = detroitShare(ctx, i, withheldHere);
            if (share === null)
                return;
            const box1 = pos(w.box1);
            lines[`W${i + 1}-share`] = share;
            lines[`W${i + 1}-wages`] = share >= 1 ? dollars(box1) : dollars(box1 * share);
            wages += lines[`W${i + 1}-wages`];
        });
        lines['9'] = wages;
        lines['10'] = dollars(num(options.businessIncome));
        lines['11-13'] = dollars(num(options.otherDetroitIncome));
        lines['14'] = lines['9'] + lines['10'] + lines['11-13'];
        const agi = num(fed.agiCalc.result);
        const alimony = alimonyPaidAmounts(ctx).onFederalReturn;
        lines['28'] = dollars(pos(options.employeeExpenses));
        lines['29'] = Math.min(Math.max(0, lines['14']), dollars(pos(fed.schedule1Adjustments?.ira?.deduction)));
        lines['30'] = alimony > 0 && agi + alimony > 0 ? dollars(alimony * Math.max(0, lines['14']) / (agi + alimony)) : 0;
        lines['31'] = dollars(pos(input.adjustments?.militaryMoving));
        lines['32-33'] = dollars(pos(options.otherSubtractions));
        lines['34'] = lines['28'] + lines['29'] + lines['30'] + lines['31'] + lines['32-33'];
        lines['15'] = lines['34'];
        lines['16'] = Math.max(0, lines['14'] - lines['15']);
        lines['17'] = lines['8f'] * rules.exemption;
        lines['18'] = Math.max(0, lines['16'] - lines['17']);
        const dependentUnder = dependentOfOther && lines['18'] < rules.exemption;
        lines['19'] = dependentUnder ? 0 : dollars(lines['18'] * rules.nonresidentRate);
        lines['20'] = withheld;
        lines['21'] = dollars(pos(options.estimatedPayments));
        lines['22'] = dollars(pos(options.partnershipTax));
        lines['23'] = r2(lines['20'] + lines['21'] + lines['22']);
        lines['24a'] = Math.max(0, r2(lines['19'] - lines['23']));
        lines['25'] = Math.max(0, r2(lines['23'] - lines['19']));
        if (withheld)
            payments.push({ id: 'withholding', line: '20', label: 'Detroit tax withheld (Form 5121, W-2 box 19)', amount: withheld, sourceIds });
        if (lines['21'])
            payments.push({ id: 'estimated', line: '21', label: 'Estimated payments and credit forward', amount: lines['21'] });
        if (lines['22'])
            payments.push({ id: 'partnership', line: '22', label: 'Tax paid for you by a partnership', amount: lines['22'] });
        step('9', 'Wages earned in Detroit');
        step('10', 'Business income (Part 5)');
        step('11-13', 'Other Detroit income');
        step('14', 'Total');
        step('15', 'Subtractions (line 34)');
        step('16', 'Income subject to tax');
        step('17', `Exemption allowance (${lines['8f']} x $${rules.exemption})`);
        step('18', 'Taxable income');
        step('19', `Tax (${pct(rules.nonresidentRate)})`);
        step('20', 'Detroit tax withheld');
        step('23', 'Total credits and payments');
        step('24a', 'Tax due');
        step('25', 'Overpayment');
        const unsplit = w2s.some((w, i) => detroitDocs(ctx).some(d => d.ref === i) && !panelRows(ctx, 'mi-detroit-work').some(r => Number(r.w2) === i + 1 && entered(r.workdays)));
        if (unsplit)
            notes.push('A W-2 with Detroit tax has no workdays entered, so all its wages are counted as earned in Detroit (Form 5121 Part 3 not completed). If you worked part of the year outside Detroit, enter the days under "Detroit city income tax: where you worked" to claim the refund.');
        if (dependentUnder)
            notes.push('You can be claimed as a dependent and your taxable income is under $600: no tax is due and any tax withheld is refunded (line 6).');
    }
    notes.push('Include the City of Detroit Withholding Tax Schedule (Form 5121) with the W-2 amounts; W-2 forms are no longer accepted. Refunds under $1 are not paid, and a balance due under $1 need not be paid.');
    return {
        locality: resident ? DETROIT : '',
        localityName: 'Detroit',
        residentStatus: resident ? 'resident' : 'non_resident',
        formName: resident ? 'Form 5118, City of Detroit Resident Income Tax Return' : 'Form 5119, City of Detroit Nonresident Income Tax Return',
        base: { label: resident ? 'Taxable income (line 15)' : 'Taxable income (line 18)', amount: resident ? lines['15'] : lines['18'] },
        taxBeforeCredits: resident ? lines['16'] : lines['19'],
        credits,
        otherTaxes: [],
        payments,
        lines,
        steps,
        notes,
    };
}
const DETROIT_PANELS = [
    {
        key: 'mi-detroit-work', section: 'credits', title: 'Detroit city income tax: where you worked',
        officialTitle: 'City of Detroit Withholding Tax Schedule (Form 5121) Part 3',
        shortExplanation: 'Only if you did not live in Detroit: one row per W-2 (1 for the first W-2) for work done partly in Detroit, with your workdays in the year and the days you worked in Detroit. A W-2 with Detroit tax and no row counts all its wages as Detroit wages.',
        ratingKey: 'credits-other-dependents', size: 'lg', repeatable: true, addLabel: 'Add a W-2',
        fields: [
            { key: 'w2', label: 'W-2 number (1 = first W-2)', kind: 'number' },
            { key: 'workdays', label: 'Workdays in the year', kind: 'number' },
            { key: 'daysInDetroit', label: 'Days worked in Detroit', kind: 'number' },
        ],
    },
    {
        key: 'mi-detroit', section: 'credits', title: 'Detroit city income tax',
        officialTitle: 'Form 5118 / 5119: exemptions, income, subtractions and payments',
        shortExplanation: 'What the federal return does not say. Residents: early retirement distributions (taxable), U.S. obligation interest, Renaissance Zone and other subtractions (military pay, employee business expenses), other additions, and city tax paid outside Michigan. Nonresidents: Detroit business income, other Detroit income and employee business expenses.',
        ratingKey: 'credits-other-dependents', size: 'lg',
        fields: [
            { key: 'disabledCount', label: 'Deaf, blind, paraplegic, quadriplegic, hemiplegic or totally and permanently disabled: you and your spouse (0, 1 or 2) (line 8c)', kind: 'number' },
            { key: 'earlyDistributions', label: 'Resident: IRA or pension distributions taken early, included on Form 1040 lines 4b / 5b (line 30)', kind: 'money' },
            { key: 'usObligationInterest', label: 'Resident: interest on U.S. obligations included in AGI (line 32)', kind: 'money' },
            { key: 'renaissanceZone', label: 'Resident: Renaissance Zone deduction (line 35)', kind: 'money' },
            { key: 'otherSubtractions', label: 'Other subtractions: military pay, employee business expenses (resident line 36; nonresident lines 32-33)', kind: 'money' },
            { key: 'otherAdditions', label: 'Resident: other additions (S corporation losses, federal NOL) (line 28)', kind: 'money' },
            { key: 'outsideCityTax', label: 'Resident: income tax paid to a city outside Michigan (line 20)', kind: 'money' },
            { key: 'outsideCityIncome', label: 'Resident: income that city taxed', kind: 'money' },
            { key: 'businessIncome', label: 'Nonresident: business income apportioned to Detroit (Part 5, line 10)', kind: 'signed' },
            { key: 'otherDetroitIncome', label: 'Nonresident: Detroit property gains, rental and partnership income (lines 11-13)', kind: 'signed' },
            { key: 'employeeExpenses', label: 'Nonresident: employee business expenses, Detroit share (line 28)', kind: 'money' },
            { key: 'estimatedPayments', label: 'Estimated payments, extension payments and prior-year credit forward', kind: 'money' },
            { key: 'partnershipTax', label: 'Detroit tax paid for you by a partnership', kind: 'money' },
        ],
    },
];
export const MI_DETROIT = {
    regime: 'MI.city',
    id: 'MI-detroit',
    state: 'MI',
    name: 'City of Detroit income tax',
    form: 'City of Detroit Income Tax Return (Form 5118 / 5119)',
    filedWith: 'own_return',
    localities: [{ code: DETROIT, name: 'Detroit', aliases: ['City of Detroit'] }],
    years: DETROIT_YEARS,
    applies(ctx) {
        const sr = ctx.stateReturn;
        if (!sr || sr.supported === false || sr.engine !== 'module')
            return false;
        const withheld = detroitWithheld(ctx);
        const days = detroitDays(ctx);
        if (days > 0 && days < ctx.residence.yearDays) {
            return {
                notFigured: `You lived in Detroit part of the year: the part-year return (Form 5120) is not figured yet.${withheld ? ` Detroit tax withheld: ${money(withheld)}.` : ''}`,
                withheld,
                residentStatus: 'part_year',
            };
        }
        if (days > 0)
            return true;
        if (withheld > 0 && ctx.residence.periods.some(p => p.locality === null)) {
            return {
                notFigured: `Detroit tax was withheld (${money(withheld)}, W-2 box 19): choose the Michigan city you lived in (Detroit or another), so the Detroit return can be figured as a resident or a nonresident return.`,
                withheld,
                residentStatus: 'resident',
            };
        }
        return withheld > 0 || panelRows(ctx, 'mi-detroit-work').some(r => entered(r.w2));
    },
    compute: computeDetroit,
    panels: DETROIT_PANELS,
};
/** Box 19 of the other 23 Michigan cities, copied as tax and payment (not figured). */
export const MI_OTHER_CITIES = passthroughModule({
    regime: 'MI.city',
    id: 'MI-city',
    state: 'MI',
    name: 'Michigan city income tax (other than Detroit)',
    form: 'City income tax return of the city',
    years: [2024, 2025, 2026],
    claims: d => !isDetroitDoc(d),
    why: 'the Michigan cities other than Detroit administer their own income taxes, forms and exemptions, and no state-published table of their rates is built in.',
});
