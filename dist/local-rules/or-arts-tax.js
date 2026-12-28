import { num, pos } from '../state-rules/common.js';
const PCC_6_10 = 'https://www.portland.gov/code/6/10';
const ARTS_TAX_PAGE = 'https://www.portland.gov/revenue/arts-tax';
const ARTS_TAX_EXEMPTIONS = 'https://www.portland.gov/revenue/arts-tax-exemptions';
const LIC_11_10 = 'https://www.portland.gov/policies/licensing-and-income-taxes/arts-education-and-access-income-tax/lic-1110-household';
const HHS_2024 = 'https://aspe.hhs.gov/topics/poverty-economic-mobility/poverty-guidelines/prior-hhs-poverty-guidelines-federal-register-references/2024-poverty-guidelines-computations';
const HHS_2025 = 'https://aspe.hhs.gov/topics/poverty-economic-mobility/poverty-guidelines/prior-hhs-poverty-guidelines-federal-register-references/2025-poverty-guidelines-computations';
const HHS_CURRENT = 'https://aspe.hhs.gov/topics/poverty-economic-mobility/poverty-guidelines';
export const PORTLAND_LOCALITIES = ['PORTLAND_MULTNOMAH', 'PORTLAND_WASHINGTON_CLACKAMAS'];
const ARTS_TAX_YEARS = {
    2024: { sources: [PCC_6_10, ARTS_TAX_EXEMPTIONS, LIC_11_10, HHS_2024], perPerson: { tax: 35, minimumIncome: 1000, poverty: { first: 15060, step: 5380 } } },
    2025: { sources: [PCC_6_10, ARTS_TAX_EXEMPTIONS, LIC_11_10, HHS_2025], perPerson: { tax: 35, minimumIncome: 1000, poverty: { first: 15650, step: 5500 } } },
    2026: { sources: [PCC_6_10, ARTS_TAX_PAGE, HHS_CURRENT], byReturn: { single: 50, joint: 50, married_joint: 100, thresholdSingle: 20000, thresholdJoint: 40000, dependentStep: 5680 } },
};
const panelRow = (ctx) => (ctx.panels.find(p => p.itemKey === 'or-arts-tax')?.rows || [])[0] || {};
const entered = (v) => v !== undefined && v !== null && String(v).trim() !== '';
const money = (n) => `$${Math.round(n).toLocaleString('en-US')}`;
const portlandDays = (ctx) => ctx.residence.periods.filter(p => p.locality && PORTLAND_LOCALITIES.includes(p.locality)).reduce((s, p) => s + p.days, 0);
/** Age on December 31 of the tax year, or null when the date of birth is not given. */
function ageAtYearEnd(dob, year) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dob || ''));
    return m ? year - Number(m[1]) : null;
}
function appliesTo(ctx) {
    const sr = ctx.stateReturn;
    if (!sr || sr.supported === false || sr.engine !== 'module')
        return false;
    if (!ARTS_TAX_YEARS[ctx.year])
        return false;
    // A resident is someone who lived in Portland more than 30 days (PCC 6.10.010 L; the Arts Tax page).
    return portlandDays(ctx) > 30;
}
function compute(ctx) {
    const rules = ARTS_TAX_YEARS[ctx.year];
    const row = panelRow(ctx);
    const fed = ctx.federal;
    const joint = ctx.input.filingStatus === 'married_joint';
    const lines = {};
    const steps = [];
    const notes = [];
    const dependents = fed.dependentsCalc.fromList ? fed.dependentsCalc.people.filter(p => p.dependent).length
        : pos(ctx.input.dependents?.childrenCount) + pos(ctx.input.dependents?.otherDependentsCount);
    let tax = 0;
    let formName = 'Arts Education Tax return (Portland Revenue Division)';
    if (rules.perPerson) {
        const pp = rules.perPerson;
        // Household income (LIC-11.10): all positive income, nontaxable included.
        const ss = fed.socialSecurity;
        const untaxedSocialSecurity = ss ? Math.max(0, num(ss.worksheet1['1']) - num(ss.taxable)) : 0;
        const householdIncome = entered(row.householdIncome) ? pos(row.householdIncome) : Math.max(0, num(fed.grossIncomeCalc.result)) + untaxedSocialSecurity;
        const householdSize = (joint ? 2 : 1) + dependents;
        const povertyLine = pp.poverty.first + pp.poverty.step * (householdSize - 1);
        lines['household-income'] = Math.round(householdIncome);
        lines['household-size'] = householdSize;
        lines['poverty-guideline'] = povertyLine;
        const exemptHousehold = householdIncome <= povertyLine;
        // Each person's own income: W-2 wages and self-employment earnings by person; other income to the filer.
        const own = { taxpayer: 0, spouse: 0 };
        (ctx.input.w2s || []).forEach(w => { own[w.owner === 'spouse' ? 'spouse' : 'taxpayer'] += pos(w.box1); });
        ['taxpayer', 'spouse'].forEach(who => { own[who] += Math.max(0, num((fed.otherTaxesCalc.scheduleSE || {})[who]?.['3'])); });
        const otherIncome = Math.max(0, num(fed.grossIncomeCalc.result) - own.taxpayer - own.spouse);
        own.taxpayer += otherIncome;
        const people = joint ? ['taxpayer', 'spouse'] : ['taxpayer'];
        people.forEach(who => {
            const k = who === 'spouse' ? 'S' : 'T';
            const income = entered(row[`${who}Income`]) ? pos(row[`${who}Income`]) : own[who];
            const age = ageAtYearEnd((who === 'spouse' ? ctx.input.spouse : ctx.input.taxpayer)?.dateOfBirth, ctx.year);
            const adult = age === null || age >= 18;
            const liable = !exemptHousehold && adult && income >= pp.minimumIncome;
            lines[`${k}-income`] = Math.round(income);
            lines[`${k}-tax`] = liable ? pp.tax : 0;
            tax += lines[`${k}-tax`];
            const who2 = who === 'spouse' ? 'Spouse' : 'You';
            const why = exemptHousehold ? 'household at or below the poverty guideline' : !adult ? 'under 18 on December 31' : income < pp.minimumIncome ? `income under ${money(pp.minimumIncome)}` : `$${pp.tax}`;
            steps.push({ line: `${k}-tax`, label: `${who2}: ${why}`, amount: lines[`${k}-tax`] });
            if (age === null)
                notes.push(`${who2 === 'You' ? 'Your' : 'Your spouse\'s'} date of birth is not entered: taken as 18 or older.`);
        });
        if (exemptHousehold)
            notes.push(`Household income ${money(householdIncome)} is at or below the ${ctx.year} federal poverty guideline for ${householdSize} ${householdSize === 1 ? 'person' : 'people'} (${money(povertyLine)}): no Arts Tax is owed, but you must file an Arts Tax return to claim the exemption.`);
        else
            notes.push(`Household income ${money(householdIncome)} is over the ${ctx.year} poverty guideline for ${householdSize} (${money(povertyLine)}). ${entered(row.householdIncome) ? '' : 'It is federal gross income plus untaxed Social Security; household income also counts other untaxed income (PERS and federal pensions, VA disability, child support): enter it if you are near the guideline. '}Each Portland resident 18 or older with $1,000 or more of income owes $${pp.tax}, Social Security, PERS and federal pensions, Treasury interest and VA disability left out; income other than wages and self-employment earnings is counted for the filer: enter each person's income if it differs.`);
        if (dependents)
            notes.push('A dependent who lived in Portland, is 18 or older and has $1,000 or more of income owes the Arts Tax too, on a return of their own.');
    }
    else if (rules.byReturn) {
        const br = rules.byReturn;
        const S = ctx.stateReturn.lines || {};
        const jointGroup = ['married_joint', 'head_of_household', 'qualifying_surviving_spouse'].includes(ctx.input.filingStatus);
        const oregonTaxable = ctx.stateReturn.residentStatus === 'part_year' ? Math.round(num(S['43']) * num(S['35-x1000']) / 1000) : Math.round(num(S['19']));
        lines['oregon-taxable-income'] = oregonTaxable;
        lines['exempt-income'] = -Math.round(pos(row.exemptIncome));
        lines['dependent-deduction'] = -Math.round(dependents * br.dependentStep * (jointGroup ? 0.5 : 1));
        lines['income'] = Math.max(0, oregonTaxable + lines['exempt-income'] + lines['dependent-deduction']);
        lines.threshold = jointGroup ? br.thresholdJoint : br.thresholdSingle;
        const age = ageAtYearEnd(ctx.input.taxpayer?.dateOfBirth, ctx.year);
        const owes = lines.income > lines.threshold && (age === null || age >= 18);
        tax = owes ? (ctx.input.filingStatus === 'married_joint' ? br.married_joint : jointGroup ? br.joint : br.single) : 0;
        lines['tax'] = tax;
        steps.push({ line: 'income', label: 'Oregon taxable income less exempt income and the dependent deduction', amount: lines.income });
        steps.push({ line: 'tax', label: owes ? `Over the ${money(lines.threshold)} threshold` : `At or below the ${money(lines.threshold)} threshold: no tax`, amount: tax });
        if (!owes)
            formName = 'No Arts Tax return needed (income at or below the threshold)';
        if (dependents)
            notes.push(`Dependent deduction (PCC 6.10.140): ${dependents} x ${jointGroup ? 'half of ' : ''}the 2026 poverty guideline step of ${money(br.dependentStep)}${jointGroup ? ' (joint returns: married filing jointly, head of household, qualifying surviving spouse)' : ''}. You claim it by filing an Arts Tax return.`);
        notes.push('From 2026 the Arts Tax is $50 ($100 married filing jointly) when your Oregon taxable income after the allowable deductions is over $20,000 (single, married filing separately) or $40,000 (joint). Exempt income (PERS and federal pensions, VA disability, Treasury interest) included in Oregon taxable income can be entered to lower it.');
    }
    const paid = Math.round(pos(row.paid));
    lines.paid = paid;
    notes.unshift(`Portland Arts Education Tax: filed with the City of Portland Revenue Division (pro.portland.gov) by April 15, not on your Oregon return. You lived in Portland ${portlandDays(ctx)} days; the tax is not prorated.`);
    return {
        locality: 'PORTLAND',
        localityName: 'City of Portland',
        residentStatus: portlandDays(ctx) >= ctx.residence.yearDays ? 'resident' : 'part_year',
        formName,
        base: { label: rules.perPerson ? 'Household income' : 'Oregon taxable income after Arts Tax deductions', amount: rules.perPerson ? lines['household-income'] : lines.income },
        taxBeforeCredits: tax,
        credits: [],
        otherTaxes: [],
        payments: paid ? [{ id: 'paid', line: 'paid', label: 'Arts Tax already paid', amount: paid }] : [],
        lines,
        steps,
        notes,
    };
}
const ARTS_TAX_PANELS = [{
        key: 'or-arts-tax', section: 'credits', title: 'Portland Arts Education Tax: amounts the app does not have',
        officialTitle: 'Arts Education and Access Income Tax return',
        shortExplanation: 'Only if you lived in the City of Portland (choose it in the Primary State panel). For 2024 and 2025: household income including untaxed income (Social Security, PERS, VA disability, child support) and each person\'s own income if the app\'s split differs. For 2026: exempt income included in Oregon taxable income (PERS, federal pensions, Treasury interest). Arts Tax already paid.',
        ratingKey: 'credits-other-dependents', size: 'lg',
        fields: [
            { key: 'householdIncome', label: 'Household income, all positive income (2024-2025)', kind: 'number' },
            { key: 'taxpayerIncome', label: 'Your own income, Social Security and PERS left out (2024-2025)', kind: 'number' },
            { key: 'spouseIncome', label: 'Your spouse\'s own income, Social Security and PERS left out (2024-2025)', kind: 'number' },
            { key: 'exemptIncome', label: 'Exempt income included in Oregon taxable income (2026)', kind: 'number' },
            { key: 'paid', label: 'Arts Tax already paid for the year', kind: 'number' },
        ],
    }];
export const OR_PORTLAND_ARTS_TAX = {
    regime: 'OR.portland_arts_tax',
    id: 'OR-portland_arts_tax',
    state: 'OR',
    name: 'Portland Arts Education Tax',
    form: 'Arts Education and Access Income Tax return',
    filedWith: 'own_return',
    localities: [],
    years: ARTS_TAX_YEARS,
    applies: appliesTo,
    compute,
    panels: ARTS_TAX_PANELS,
};
