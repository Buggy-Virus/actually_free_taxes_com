import { dollars, num, panelRows, pos } from '../state-rules/common.js';
import { statusIn } from './residence.js';
import { addsFarmAndPropertyGains, farmAndGainsInTypedAmountField, farmGrossIncome, farmNetProfit, propertyGain, typedAmountUsedNote, unlinkedSaleNotes } from './farm-and-property-income.js';
import { NYC_LOCALITY } from './ny-nyc.js';
const DOF = 'https://www.nyc.gov/assets/finance/downloads/pdf';
const RULES_2025 = {
    rate: 0.04, exemption: 5000, exemptionPerMonth: 416.67, exemptionPerDay: 13.70,
    servicesRate: 0.2, servicesCap: 10000, btcFull: 3400, btcNone: 5400, filingThreshold: 95000,
};
const src = (yy, year) => [
    `${DOF}/${yy}pdf/business_tax_forms/nyc-202s_${year}.pdf`,
    `${DOF}/${yy}pdf/business_tax_forms/nyc-202s-instr_${year}.pdf`,
];
const UBT_YEARS = {
    2024: { sources: src('24', 2024), ...RULES_2025 },
    2025: { sources: src('25', 2025), ...RULES_2025 },
    2026: {
        sources: src('25', 2025),
        ...RULES_2025,
        provisional: 'The 2026 NYC-202S is not published yet: the 2025 rules (4% rate, $5,000 exemption, allowance for your services, business tax credit) are carried. Check the 2026 form before filing.',
    },
};
function ubtRows(ctx) {
    return panelRows(ctx, 'ny-nyc-ubt').map(r => ({
        owner: r.owner === 'spouse' ? 'spouse' : 'taxpayer',
        form: r.form === 'nyc202' ? 'nyc202' : 'nyc202s',
        otherIncome: num(r.otherIncome),
        taxesDeducted: pos(r.taxesDeducted),
        charitable: pos(r.charitable),
        months: Math.floor(pos(r.months)),
        days: Math.floor(pos(r.days)),
        estimated: pos(r.estimated),
        nyc202Tax: pos(r.nyc202Tax),
        isFarmInCity: r.farmInCity === 'yes',
        farmAndGainsInTypedAmount: String(r.farmAndGainsInTypedAmount || ''),
    }));
}
/** NYC-202S Schedule A line 7: the business tax credit on the line 6 tax. */
export function ubtBusinessTaxCredit(tax, rules) {
    if (tax <= rules.btcFull)
        return Math.max(0, tax);
    if (tax >= rules.btcNone)
        return 0;
    return dollars(tax * (rules.btcNone - tax) / (rules.btcNone - rules.btcFull));
}
/** The owner's Schedule C businesses that are businesses (a statutory employee's is wages). */
export function ubtBusinesses(ctx, owner) {
    return (ctx.federal.scheduleC || []).filter(b => !b.statutoryEmployee && (b.owner === 'spouse' ? 'spouse' : 'taxpayer') === owner);
}
function computeUbt(ctx, rules) {
    const rows = ubtRows(ctx);
    const lines = {};
    const notes = [];
    const steps = [];
    const credits = [];
    const payments = [];
    let tax = 0;
    let base = 0;
    let ubt = 0;
    ['taxpayer', 'spouse'].forEach(owner => {
        const mine = rows.filter(r => r.owner === owner);
        if (!mine.length)
            return;
        const p = owner === 'spouse' ? 'SP-' : '';
        const whose = owner === 'spouse' ? 'Spouse: ' : '';
        const st = (line, label) => steps.push({ line: p + line, label: whose + label, amount: lines[p + line] || 0 });
        const estimated = mine.reduce((t, r) => t + r.estimated, 0);
        const entered = mine.filter(r => r.form === 'nyc202');
        if (entered.length) {
            // NYC-202 (allocation, modifications, other credits): its line 21 is entered.
            lines[p + '202-21'] = dollars(entered.reduce((t, r) => t + r.nyc202Tax, 0));
            lines[p + 'A8'] = lines[p + '202-21'];
            tax += lines[p + '202-21'];
            st('202-21', 'Unincorporated business tax (NYC-202 line 21, entered)');
            notes.push(`${whose}Form NYC-202 is not figured: its line 21 (${lines[p + '202-21']}) is entered as the tax.`);
            if (entered.length < mine.length)
                notes.push(`${whose}You have a row for NYC-202 and a row for NYC-202S: all your businesses are one unincorporated business on one return, so only the NYC-202 amount is used.`);
        }
        else {
            // ---- NYC-202S Schedule B: all the owner's Schedule C businesses are one business.
            const biz = ubtBusinesses(ctx, owner);
            const sum = (f) => mine.reduce((t, r) => t + f(r), 0);
            lines[p + 'B1'] = dollars(biz.reduce((t, b) => t + num(b.netProfit), 0));
            const typedOtherIncome = sum(r => r.otherIncome);
            const isFarmInCity = mine.some(r => r.isFarmInCity);
            const businessGain = propertyGain(ctx, 'business', owner).wholeGain;
            const farmGain = isFarmInCity ? propertyGain(ctx, 'farm', owner).wholeGain : 0;
            const farmProfit = isFarmInCity ? farmNetProfit(ctx, owner) : 0;
            const answer = (mine.find(r => r.farmAndGainsInTypedAmount) || mine[0]).farmAndGainsInTypedAmount;
            const addsFederalAmounts = addsFarmAndPropertyGains(typedOtherIncome, answer);
            const farmAndGains = businessGain + farmGain + farmProfit;
            lines[p + 'B2'] = dollars(typedOtherIncome + (addsFederalAmounts ? farmAndGains : 0));
            if (farmAndGains && addsFederalAmounts)
                notes.push(`${whose}Schedule B line 2 has ${[businessGain + farmGain ? `the gain or loss on business property from Form 4797 (${dollars(businessGain + farmGain)})` : '', farmProfit ? `the Schedule F farm profit (${dollars(farmProfit)})` : ''].filter(Boolean).join(' and ')}.${businessGain + farmGain ? ' Gain on real property outside New York City is not taxed, but only Form NYC-202 can take it out.' : ''}`);
            else if (farmAndGains && answer !== 'yes')
                notes.push(whose + typedAmountUsedNote(typedOtherIncome, dollars(farmAndGains)));
            if (!isFarmInCity && farmNetProfit(ctx, owner))
                notes.push(`${whose}Your farm (Schedule F) is left out, because it is not entered as carried on in New York City. If you carry on the farm outside the city beside a business in it, both are one unincorporated business: file NYC-202, with its allocation, and enter its line 21.`);
            notes.push(...unlinkedSaleNotes(ctx));
            lines[p + 'B3'] = dollars(sum(r => r.taxesDeducted));
            lines[p + 'B4'] = lines[p + 'B1'] + lines[p + 'B2'] + lines[p + 'B3'];
            lines[p + 'B5'] = Math.min(dollars(sum(r => r.charitable)), Math.max(0, dollars(lines[p + 'B4'] * 0.05)));
            lines[p + 'B6'] = lines[p + 'B4'] - lines[p + 'B5'];
            // ---- Schedule A.
            lines[p + 'A1'] = lines[p + 'B6'];
            lines[p + 'A2'] = lines[p + 'A1'] > 0 ? Math.min(dollars(lines[p + 'A1'] * rules.servicesRate), rules.servicesCap) : 0;
            lines[p + 'A3'] = lines[p + 'A1'] - lines[p + 'A2'];
            const days = mine.find(r => r.days > 0)?.days || 0;
            const months = mine.find(r => r.months > 0)?.months || 0;
            lines[p + 'A4'] = days > 0 && days < ctx.residence.yearDays
                ? Math.min(rules.exemption, dollars(days * rules.exemptionPerDay))
                : months > 0 && months < 12 ? dollars(months * rules.exemptionPerMonth) : rules.exemption;
            lines[p + 'A5'] = lines[p + 'A3'] - lines[p + 'A4'];
            lines[p + 'A6'] = lines[p + 'A5'] > 0 ? dollars(lines[p + 'A5'] * rules.rate) : 0;
            lines[p + 'A7'] = ubtBusinessTaxCredit(lines[p + 'A6'], rules);
            lines[p + 'A8'] = lines[p + 'A6'] - lines[p + 'A7'];
            lines[p + 'A15'] = dollars(biz.reduce((t, b) => t + num(b.lines?.['3']), 0));
            tax += lines[p + 'A6'];
            base += Math.max(0, lines[p + 'A5']);
            if (lines[p + 'A7'] > 0)
                credits.push({ id: `${p}btc`, line: p + 'A7', label: `${whose}Business tax credit (NYC-202S line 7)`, amount: lines[p + 'A7'], refundable: false });
            st('B1', 'Net profit or loss, Schedule C (NYC-202S Schedule B line 1)');
            st('B2', 'Other business income or loss (line 2)');
            st('B3', 'Income taxes and UBT deducted (line 3)');
            st('B5', 'Charitable contributions, at most 5% of line 4 (line 5)');
            st('A1', 'Business income (NYC-202S line 1)');
            st('A2', 'Allowance for your services (line 2)');
            st('A4', `Exemption${lines[p + 'A4'] < rules.exemption ? ', prorated' : ''} (line 4)`);
            st('A5', 'Taxable income (line 5)');
            st('A6', `Tax, ${rules.rate * 100}% (line 6)`);
            st('A7', 'Business tax credit (line 7)');
            st('A8', 'Unincorporated business tax (line 8)');
            // Who must file: total gross income from all business over $95,000, before cost of goods sold.
            const gross = biz.reduce((t, b) => t + num(b.lines?.['3']) + num(b.lines?.['6']), 0)
                + Math.max(0, typedOtherIncome + (addsFederalAmounts ? businessGain + farmGain : 0)) + (addsFederalAmounts && isFarmInCity ? farmGrossIncome(ctx, owner) : 0);
            if (gross <= rules.filingThreshold)
                notes.push(`${whose}Your gross income from business (${dollars(gross)}: Schedule C lines 3 and 6${isFarmInCity ? ', Schedule F line 9' : ''} and other business income) is not more than $${rules.filingThreshold.toLocaleString('en-US')}: you do not have to file a UBT return.`);
            if (lines[p + 'A5'] < 0)
                notes.push(`${whose}NYC-202S line 5 is a loss (${lines[p + 'A5']}): no tax. A loss on line 1 is your unincorporated business net operating loss, carried forward on a later NYC-202.`);
            if (!biz.length && !farmProfit)
                notes.push(`${whose}No Schedule C business is entered for you: NYC-202S line 1 is 0.`);
        }
        lines[p + 'A9'] = dollars(estimated);
        ubt += lines[p + 'A8'];
        if (estimated > 0)
            payments.push({ id: `${p}estimated`, line: p + 'A9', label: `${whose}Estimated UBT payments and the extension payment (NYC-202S line 9)`, amount: lines[p + 'A9'], sourceIds: [] });
        st('A9', 'Estimated UBT payments (line 9)');
    });
    lines.UBT = ubt;
    if (rows.some(r => r.owner === 'spouse') && rows.some(r => r.owner === 'taxpayer'))
        notes.push('You and your spouse each carry on a business: each of you files your own NYC-202S (or NYC-202). They are shown here as one return; the lines starting "SP-" are your spouse\'s.');
    notes.push('NYC-202S is for a business carried on only in New York City, with no allocation, investment income, NYC modification other than the add-back of income taxes, net operating loss deduction or credit other than the business tax credit. All your Schedule C businesses count as one business. If any of that does not fit, file NYC-202 and enter its line 21 in "NYC unincorporated business tax".');
    notes.push('A New York City resident (full or part year) gets a credit for this tax on the NYC resident return (Form IT-219).');
    if (rules.provisional)
        notes.push(rules.provisional);
    const status = statusIn(ctx.residence, 'NYC');
    return {
        locality: 'NYC',
        localityName: NYC_LOCALITY.name,
        residentStatus: status,
        base: { label: 'NYC-202S line 5: unincorporated business taxable income', amount: base },
        taxBeforeCredits: tax,
        credits,
        otherTaxes: [],
        payments,
        lines,
        steps,
        notes,
    };
}
const UBT_PANELS = [
    {
        key: 'ny-nyc-ubt', section: 'other-income', title: 'NYC unincorporated business tax',
        officialTitle: 'Form NYC-202S; NYC-202 line 21',
        shortExplanation: 'Self-employed with a business carried on in New York City (resident or not): one row for you and one for your spouse if they have their own business. The app figures NYC-202S from your Schedule C; if you file NYC-202 (business partly outside the city, investment income, other credits), enter its line 21.',
        ratingKey: 'credits-other-dependents', size: 'lg', repeatable: true, addLabel: 'Add an owner',
        fields: [
            { key: 'owner', label: 'Whose business', kind: 'select', options: [['taxpayer', 'You'], ['spouse', 'Spouse']] },
            { key: 'form', label: 'Form', kind: 'select', options: [['nyc202s', 'NYC-202S: figure it from my Schedule C'], ['nyc202', 'NYC-202: I enter line 21']] },
            { key: 'otherIncome', label: 'NYC-202S Schedule B line 2: other business income or loss (business assets sold, business rents, business interest); blank: gains on Form 4797 are read from your federal return', kind: 'signed' },
            farmAndGainsInTypedAmountField('line 2 amount'),
            { key: 'farmInCity', label: 'Farm (Schedule F) carried on in New York City', kind: 'select', options: [['', 'Not answered'], ['yes', 'Yes'], ['no', 'No']] },
            { key: 'taxesDeducted', label: 'Schedule B line 3: income taxes and UBT deducted on Schedule C', kind: 'money' },
            { key: 'charitable', label: 'Schedule B line 5: charitable contributions made by the business', kind: 'money' },
            { key: 'months', label: 'Whole months the business was carried on, if fewer than 12', kind: 'number' },
            { key: 'days', label: 'Or the days it was carried on, if not whole months', kind: 'number' },
            { key: 'estimated', label: 'NYC-202S line 9: estimated UBT paid (NYC-5UBTI), last year\'s overpayment credited, extension payment', kind: 'money' },
            { key: 'nyc202Tax', label: 'NYC-202 line 21: unincorporated business tax (only if you file NYC-202)', kind: 'money' },
        ],
    },
];
export const NY_NYC_UBT = {
    regime: 'NY.nyc_ubt',
    id: 'NY-nyc_ubt',
    state: 'NY',
    name: 'New York City unincorporated business tax',
    form: 'NYC-202S',
    filedWith: 'own_return',
    localities: [],
    years: UBT_YEARS,
    applies(ctx) {
        return ubtRows(ctx).length > 0;
    },
    compute: computeUbt,
    panels: UBT_PANELS,
};
