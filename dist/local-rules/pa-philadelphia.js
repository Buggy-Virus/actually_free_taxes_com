import { dollars, num, pos, r2 } from '../state-rules/common.js';
import { addsFarmAndPropertyGains, farmAndGainsInTypedAmountField, farmNetProfit, propertyGain, realPropertyGain, typedAmountUsedNote, unlinkedSaleNotes } from './farm-and-property-income.js';
import { isPhiladelphiaDoc, PHILADELPHIA_PSD } from './pa-act32-eit.js';
import { getLocalTable } from './tables.js';
export const PA_PHILADELPHIA_TABLE = 'pa-philadelphia-rates';
const PHILA_MEDIA = 'https://www.phila.gov/media/';
const EARN_2025 = `${PHILA_MEDIA}20260112134531/2025-fillable-Earnings-Tax-return-form.pdf`;
const EARN_2025_INSTRUCTIONS = `${PHILA_MEDIA}20260112135700/2025-Earnings-Tax-return-instructions-general-information.pdf`;
const EARN_2024 = `${PHILA_MEDIA}20250213105106/Fillable-Earnings-Tax-return-form-2024.pdf`;
const WAGE_REFUND_PETITION_2025 = `${PHILA_MEDIA}20260318093040/Fillable-2025-Philadelphia-Wage-Tax-refund-form-and-instructions-for-salaried-employees.pdf`;
const NPT_2025 = `${PHILA_MEDIA}20260112134300/2025-fillable-Net-Profits-Tax-NPT-form.pdf`;
const NPT_2024 = `${PHILA_MEDIA}20250213104703/Fillable-2024-Net-Profits-Tax-NPT-form.pdf`;
const INCOME_TAX_REGULATIONS = `${PHILA_MEDIA}20200131115216/Philadelphia-Income-Tax-Regulations-compiled-2020-january.pdf`;
const RATE_HISTORY = 'https://www.phila.gov/documents/tax-rate-schedule/';
/** Days from July 1 to December 31 (the Column B half of the EARN return), in any year. */
const SECOND_HALF_DAYS = 184;
const PHILADELPHIA_WAGE_YEARS = {
    2024: { sources: [EARN_2024, RATE_HISTORY] },
    2025: { sources: [EARN_2025, EARN_2025_INSTRUCTIONS, WAGE_REFUND_PETITION_2025, RATE_HISTORY] },
    2026: { sources: [EARN_2025, EARN_2025_INSTRUCTIONS, WAGE_REFUND_PETITION_2025, RATE_HISTORY], carriedFrom: 2025 },
};
const PHILADELPHIA_NPT_YEARS = {
    2024: { sources: [NPT_2024, INCOME_TAX_REGULATIONS, RATE_HISTORY] },
    2025: { sources: [NPT_2025, INCOME_TAX_REGULATIONS, RATE_HISTORY] },
    2026: { sources: [NPT_2025, INCOME_TAX_REGULATIONS, RATE_HISTORY], carriedFrom: 2025 },
};
const panelRows = (ctx, key) => ctx.panels.find(p => p.itemKey === key)?.rows || [];
const entered = (v) => v !== undefined && v !== null && String(v).trim() !== '';
const percent = (rate) => `${r2(rate * 100 * 1000) / 1000}%`;
const peopleOf = (ctx) => ctx.input.filingStatus === 'married_joint' ? ['taxpayer', 'spouse'] : ['taxpayer'];
const personPrefix = (who) => who === 'taxpayer' ? 'A' : 'B';
const personName = (who) => who === 'taxpayer' ? 'You' : 'Your spouse';
function rateData() {
    return getLocalTable(PA_PHILADELPHIA_TABLE)?.data || null;
}
/** The Wage / Earnings Tax rates in effect on a date (YYYY-MM-DD). */
export function philadelphiaWageRatesOn(date) {
    const data = rateData();
    if (!data)
        return null;
    const period = data.wageTaxPeriods.filter(p => p.effective <= date).pop();
    return period ? { resident: period.resident, nonresident: period.nonresident } : null;
}
/** Days lived in Philadelphia in each half of the year (Column A: January to June; Column B: July to December). */
export function philadelphiaResidentDaysByHalf(res) {
    const firstHalfEnd = res.yearDays - SECOND_HALF_DAYS;
    let firstHalf = 0;
    let secondHalf = 0;
    res.periods.filter(p => p.locality === PHILADELPHIA_PSD).forEach(p => {
        firstHalf += Math.max(0, Math.min(p.endDay, firstHalfEnd) - p.startDay + 1);
        secondHalf += Math.max(0, p.endDay - Math.max(p.startDay, firstHalfEnd + 1) + 1);
    });
    return { firstHalf, secondHalf };
}
const livedInPhiladelphia = (ctx) => ctx.residence.periods.some(p => p.locality === PHILADELPHIA_PSD);
const philadelphiaResidentDays = (ctx) => ctx.residence.periods.filter(p => p.locality === PHILADELPHIA_PSD).reduce((s, p) => s + p.days, 0);
/**
 * True when the income-based rate applies: the PA-40 gives a Schedule SP forgiveness (line 15 above 0; a joint
 * Schedule SP covers both spouses), or, for a nonresident of Pennsylvania (no Schedule SP), the box in the panel says
 * the other state's return qualifies.
 */
function incomeBasedRateApplies(ctx, panelKey) {
    const lines = ctx.stateReturn?.lines || {};
    if (num(lines['SP-15']) > 0)
        return true;
    return ctx.stateReturn?.residentStatus === 'non_resident' && !!(panelRows(ctx, panelKey)[0] || {}).incomeBasedRate;
}
/** The W-2's gross compensation: "generally the highest compensation figure on Form W-2" (boxes 1, 5, 16 and 18). */
function grossCompensationOf(w) {
    const stateFigures = (w.states || []).reduce((acc, s) => acc.concat([num(s.stateWages), num(s.localWages)]), []);
    return dollars(Math.max(0, num(w.box1), num(w.box5), ...stateFigures));
}
/** Philadelphia Wage Tax withheld on a person's W-2s (box 19 whose box 20 names Philadelphia). */
function philadelphiaWithheld(ctx, who) {
    const docs = ctx.documents.filter(d => d.localTaxWithheld > 0 && isPhiladelphiaDoc(d) && (!who || d.owner === who));
    return { amount: r2(docs.reduce((s, d) => s + d.localTaxWithheld, 0)), sourceIds: docs.map(d => d.sourceId) };
}
/** The work-in-Philadelphia row of a W-2 (1 = the first W-2), if the user entered one. */
const workRowOf = (ctx, w2Index) => panelRows(ctx, 'pa-philadelphia-work').find(r => Number(r.w2) === w2Index + 1);
function computePhiladelphiaWage(ctx) {
    const lines = {};
    const steps = [];
    const notes = [];
    const data = rateData();
    const yearDays = ctx.residence.yearDays;
    const firstHalfDays = yearDays - SECOND_HALF_DAYS;
    const firstHalfRates = philadelphiaWageRatesOn(`${ctx.year}-01-01`);
    const secondHalfRates = philadelphiaWageRatesOn(`${ctx.year}-07-01`);
    const residentDays = philadelphiaResidentDaysByHalf(ctx.residence);
    const residentShare = { firstHalf: residentDays.firstHalf / firstHalfDays, secondHalf: residentDays.secondHalf / SECOND_HALF_DAYS };
    const incomeBased = incomeBasedRateApplies(ctx, 'pa-philadelphia-wage');
    const options = panelRows(ctx, 'pa-philadelphia-wage')[0] || {};
    const credits = [];
    const payments = [];
    const totals = {};
    const add = (key, amount) => { totals[key] = (totals[key] || 0) + amount; };
    const outsideShares = [];
    peopleOf(ctx).forEach(who => {
        const prefix = personPrefix(who);
        const key = (line) => `${prefix}-${line}`;
        const name = personName(who);
        const taxable = { residentFirst: 0, residentSecond: 0, nonresidentFirst: 0, nonresidentSecond: 0 };
        let gross = 0;
        (ctx.input.w2s || []).forEach((w, index) => {
            if ((w.owner === 'spouse' ? 'spouse' : 'taxpayer') !== who)
                return;
            const row = workRowOf(ctx, index);
            const worksInCity = !!row;
            if (!worksInCity && residentDays.firstHalf + residentDays.secondHalf === 0)
                return;
            const compensation = grossCompensationOf(w);
            if (compensation <= 0)
                return;
            const firstHalfCompensation = row && entered(row.firstHalfCompensation)
                ? Math.min(compensation, dollars(pos(row.firstHalfCompensation)))
                : dollars(compensation * firstHalfDays / yearDays);
            const byHalf = { firstHalf: firstHalfCompensation, secondHalf: compensation - firstHalfCompensation };
            const workdays = row ? pos(row.workdays) : 0;
            // Line 2E: days the employer required work outside Philadelphia / actual workdays, four decimals.
            const outsideShare = !worksInCity ? 1 : workdays > 0 ? Math.round(Math.min(pos(row.daysOutside), workdays) / workdays * 10000) / 10000 : 0;
            if (worksInCity && outsideShare > 0)
                outsideShares.push(`W-2 ${index + 1}: ${(outsideShare * 100).toFixed(2)}% of workdays outside Philadelphia`);
            const expenses = row ? pos(row.expenses) : 0;
            let taxableOfW2 = 0;
            ['firstHalf', 'secondHalf'].forEach(half => {
                const halfCompensation = byHalf[half];
                const share = residentShare[half];
                const residentCompensation = share >= 1 ? halfCompensation : dollars(halfCompensation * share);
                const nonresidentCompensation = halfCompensation - residentCompensation;
                const halfExpenses = compensation > 0 ? expenses * halfCompensation / compensation : 0;
                const residentTaxable = Math.max(0, residentCompensation - dollars(halfExpenses * share));
                const nonresidentTaxable = Math.max(0, nonresidentCompensation - dollars(nonresidentCompensation * outsideShare)
                    - dollars(halfExpenses * (1 - share) * (1 - outsideShare)));
                if (half === 'firstHalf') {
                    taxable.residentFirst += residentTaxable;
                    taxable.nonresidentFirst += nonresidentTaxable;
                }
                else {
                    taxable.residentSecond += residentTaxable;
                    taxable.nonresidentSecond += nonresidentTaxable;
                }
                taxableOfW2 += residentTaxable + nonresidentTaxable;
            });
            gross += compensation;
            lines[key(`w2-${index + 1}-taxable`)] = taxableOfW2;
        });
        lines[key('1')] = gross;
        const taxableTotal = taxable.residentFirst + taxable.residentSecond + taxable.nonresidentFirst + taxable.nonresidentSecond;
        lines[key('2')] = gross - taxableTotal;
        lines[key('3')] = taxableTotal;
        // Lines 4-15: each half at its own rate, or every half at the income-based rate (lines 5, 8, 11, 14).
        const halves = [
            ['4', '5', '6', taxable.residentFirst, firstHalfRates.resident],
            ['7', '8', '9', taxable.residentSecond, secondHalfRates.resident],
            ['10', '11', '12', taxable.nonresidentFirst, firstHalfRates.nonresident],
            ['13', '14', '15', taxable.nonresidentSecond, secondHalfRates.nonresident],
        ];
        halves.forEach(([regularLine, incomeBasedLine, taxLine, amount, rate]) => {
            lines[key(regularLine)] = incomeBased ? 0 : amount;
            lines[key(incomeBasedLine)] = incomeBased ? amount : 0;
            lines[key(taxLine)] = dollars(amount * (incomeBased ? data.incomeBasedRate : rate));
        });
        lines[key('16')] = lines[key('6')] + lines[key('9')] + lines[key('12')] + lines[key('15')];
        const withheld = philadelphiaWithheld(ctx, who);
        const outsidePennsylvaniaCredit = residentDays.firstHalf + residentDays.secondHalf > 0
            ? Math.min(lines[key('16')], dollars(pos(who === 'taxpayer' ? options.outsidePennsylvaniaCredit : options.spouseOutsidePennsylvaniaCredit))) : 0;
        lines[key('17-withheld')] = dollars(withheld.amount);
        lines[key('17-credit')] = outsidePennsylvaniaCredit;
        lines[key('17')] = lines[key('17-withheld')] + outsidePennsylvaniaCredit;
        lines[key('18')] = Math.max(0, lines[key('16')] - lines[key('17')]);
        lines[key('19')] = dollars(pos(who === 'taxpayer' ? options.paidByYou : options.spousePaidByYou));
        lines[key('20')] = Math.max(0, lines[key('18')] - lines[key('19')]);
        lines[key('21a')] = Math.max(0, lines[key('19')] - lines[key('18')]);
        lines[key('petition')] = Math.max(0, lines[key('17')] - lines[key('16')]);
        ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13', '14', '15', '16', '17', '18', '19', '20', '21a', 'petition']
            .forEach(line => add(line, lines[key(line)]));
        if (outsidePennsylvaniaCredit)
            credits.push({ id: `${prefix}-outside-pa`, line: '17', label: `${name}: credit for local tax paid outside Pennsylvania (line 17)`, amount: outsidePennsylvaniaCredit, refundable: false });
        if (lines[key('17-withheld')])
            payments.push({ id: 'withholding', line: '17', label: `${name}: Philadelphia Wage Tax withheld (W-2 box 19)`, amount: lines[key('17-withheld')], sourceIds: withheld.sourceIds });
        if (lines[key('19')])
            payments.push({ id: 'estimated', line: '19', label: `${name}: Earnings Tax you paid for ${ctx.year}`, amount: lines[key('19')] });
        steps.push({ line: key('1'), label: `${name}: gross compensation`, amount: lines[key('1')] }, { line: key('2'), label: `${name}: non-taxable compensation and deductible expenses (Page 2 line 5)`, amount: lines[key('2')] }, { line: key('3'), label: `${name}: taxable compensation`, amount: lines[key('3')] }, { line: key('16'), label: `${name}: Wage / Earnings Tax`, amount: lines[key('16')] }, { line: key('17'), label: `${name}: Wage Tax withheld and credits`, amount: lines[key('17')], sourceIds: withheld.sourceIds });
    });
    Object.keys(totals).forEach(k => { lines[k] = totals[k]; });
    const status = ctx.residence.fullYearState && residentDays.firstHalf === firstHalfDays && residentDays.secondHalf === SECOND_HALF_DAYS
        ? 'resident' : residentDays.firstHalf + residentDays.secondHalf > 0 ? 'part_year' : 'non_resident';
    notes.push(incomeBased
        ? `Income-based rate: Schedule SP tax forgiveness applies, so every line is taxed at ${percent(data.incomeBasedRate)} (lines 5, 8, 11 and 14). Attach the Schedule SP to the return or to the income-based Wage Tax refund petition.`
        : `Rates: residents ${percent(firstHalfRates.resident)} January 1 to June 30 and ${percent(secondHalfRates.resident)} July 1 to December 31; nonresidents ${percent(firstHalfRates.nonresident)} and ${percent(secondHalfRates.nonresident)} (Philadelphia tax rate history).`);
    notes.push('Each W-2\'s compensation is split between January to June and July to December by calendar days unless you enter the January to June amount ("Philadelphia wage tax: work in Philadelphia").');
    if (status === 'part_year')
        notes.push('You lived in Philadelphia part of the year: compensation of each half is resident in the share of that half you lived there (days); the rest is taxed only for work done in Philadelphia.');
    if (outsideShares.length)
        notes.push(`Work outside Philadelphia (Page 2 line 2E, only days your employer required you to work outside the city): ${outsideShares.join('; ')}.`);
    if (lines['petition'] > 0)
        notes.push(`More Wage Tax was withheld than you owe (line 17 above line 16): the ${lines['petition'].toLocaleString('en-US')} is refunded through the ${incomeBased ? 'income-based Wage Tax refund petition' : 'Wage Tax refund petition (with your employer\'s certification of the days worked outside Philadelphia)'}, not on this return.`);
    if (lines['16'] > 0 && lines['17'] === lines['16'] && !lines['19'])
        notes.push('All of the tax was withheld by your employer, so no Earnings Tax return is due (the EARN instructions: "Do not file this return if tax was 100% withheld").');
    return {
        locality: PHILADELPHIA_PSD,
        localityName: 'Philadelphia',
        residentStatus: status,
        base: { label: 'EARN line 3: taxable compensation', amount: lines['3'] },
        taxBeforeCredits: lines['16'],
        credits,
        otherTaxes: [],
        payments,
        lines,
        steps,
        notes,
    };
}
const PHILADELPHIA_WAGE_PANELS = [
    {
        key: 'pa-philadelphia-work', section: 'credits', title: 'Philadelphia wage tax: work in Philadelphia',
        officialTitle: 'Earnings Tax return Page 2: Employee Earnings Allocation',
        shortExplanation: 'One row for each W-2 from work in Philadelphia if you did not live there (or to enter the January to June pay or business expenses). Days outside the city count only when your employer required you to work there; working from home for your own convenience does not.',
        ratingKey: 'credits-other-dependents', size: 'lg', repeatable: true, addLabel: 'Add a W-2',
        fields: [
            { key: 'w2', label: 'W-2 number (1 = first W-2)', kind: 'number' },
            { key: 'workdays', label: 'Actual workdays in the year (Page 2 line 2C)', kind: 'number' },
            { key: 'daysOutside', label: 'Of those, days your employer required you to work outside Philadelphia (line 2D)', kind: 'number' },
            { key: 'firstHalfCompensation', label: 'Compensation paid January 1 to June 30 (optional; else split by days)', kind: 'money' },
            { key: 'expenses', label: 'Unreimbursed employee business expenses (line 2G, PA Schedule UE)', kind: 'money' },
        ],
    },
    {
        key: 'pa-philadelphia-wage', section: 'credits', title: 'Philadelphia Earnings Tax payments and credits',
        officialTitle: 'Earnings Tax return lines 17 and 19',
        shortExplanation: 'Earnings Tax you paid yourself for the year, and (Philadelphia residents) local income tax paid on wages to a city outside Pennsylvania. Each person separately.',
        ratingKey: 'credits-other-dependents', size: 'lg',
        fields: [
            { key: 'paidByYou', label: 'Your Earnings Tax payments for the year (line 19)', kind: 'money' },
            { key: 'outsidePennsylvaniaCredit', label: 'Your local tax paid outside Pennsylvania on wages (line 17 credit)', kind: 'money' },
            { key: 'spousePaidByYou', label: 'Spouse: Earnings Tax payments (line 19)', kind: 'money' },
            { key: 'spouseOutsidePennsylvaniaCredit', label: 'Spouse: local tax paid outside Pennsylvania (line 17 credit)', kind: 'money' },
            { key: 'incomeBasedRate', label: 'Not a Pennsylvania resident: my state return qualifies me for the income-based rate (attach it)', kind: 'check' },
        ],
    },
];
export const PA_PHILADELPHIA_WAGE = {
    regime: 'PA.philadelphia_wage',
    id: 'PA-philadelphia_wage',
    state: 'PA',
    name: 'Philadelphia Wage and Earnings Tax',
    form: 'Annual Reconciliation of Employee Earnings Tax (EARN)',
    filedWith: 'own_return',
    localities: [],
    years: PHILADELPHIA_WAGE_YEARS,
    tables: [PA_PHILADELPHIA_TABLE],
    applies(ctx) {
        const sr = ctx.stateReturn;
        if (!sr || sr.supported === false || sr.engine !== 'module')
            return false;
        const withheld = philadelphiaWithheld(ctx).amount;
        if (panelRows(ctx, 'pa-philadelphia-work').some(r => entered(r.w2)))
            return true;
        if (livedInPhiladelphia(ctx)) {
            const people = peopleOf(ctx);
            return withheld > 0 || (ctx.input.w2s || []).some(w => people.includes(w.owner === 'spouse' ? 'spouse' : 'taxpayer') && grossCompensationOf(w) > 0);
        }
        if (withheld <= 0)
            return false;
        if (ctx.residence.periods.some(p => p.locality === null)) {
            return { notFigured: 'Choose the Pennsylvania municipality and school district (PSD code) you lived in, so the Philadelphia Wage Tax can be figured (510101 is Philadelphia).', withheld, residentStatus: 'part_year' };
        }
        return {
            notFigured: 'Philadelphia Wage Tax was withheld (W-2 box 19, box 20 Philadelphia) but you did not live in Philadelphia: add the W-2 under "Philadelphia wage tax: work in Philadelphia", with your workdays and the days your employer required you to work outside the city, so the tax and any refund can be figured.',
            withheld,
            residentStatus: 'non_resident',
        };
    },
    compute: computePhiladelphiaWage,
    panels: PHILADELPHIA_WAGE_PANELS,
};
// ---- Net Profits Tax.
/** The value of an NPT panel field for a person (the spouse's fields start with "spouse"). */
const nptAnswer = (ctx, who, field) => (panelRows(ctx, 'pa-philadelphia-npt')[0] || {})[who === 'taxpayer' ? field : `spouse${field[0].toUpperCase()}${field.slice(1)}`];
/**
 * A person's net income for the NPT (Worksheet A / B lines 1-4): Schedule C net profit, farm profit, gains on business
 * and farm property, and other net income entered.
 */
function netProfitsOf(ctx, who) {
    const businesses = ctx.federal.scheduleC || [];
    const owned = businesses
        .filter(b => !b.statutoryEmployee && (b.owner === 'spouse' ? 'spouse' : 'taxpayer') === who)
        .reduce((s, b) => s + num(b.netProfit), 0);
    // 1099-NEC / 1099-K amounts not linked to a business are on Schedule 1 line 3 without a Schedule C of their own; they
    // are the taxpayer's (the federal return pools them the same way).
    const pooled = num(ctx.federal.schedule1Lines?.['3']) - businesses.reduce((s, b) => s + num(b.netProfit), 0);
    const scheduleC = owned + (who === 'taxpayer' ? pooled : 0);
    const options = panelRows(ctx, 'pa-philadelphia-npt')[0] || {};
    const other = dollars(num(who === 'taxpayer' ? options.otherNetIncome : options.spouseOtherNetIncome));
    const farmRealPropertyGain = realPropertyGain(ctx, 'farm', who);
    const businessRealPropertyGain = realPropertyGain(ctx, 'business', who);
    const farm = dollars(farmNetProfit(ctx, who) + propertyGain(ctx, 'farm', who).wholeGain - farmRealPropertyGain);
    const businessPropertyGain = dollars(propertyGain(ctx, 'business', who).wholeGain - businessRealPropertyGain);
    const realGain = dollars(farmRealPropertyGain + businessRealPropertyGain);
    const adds = addsFarmAndPropertyGains(other, nptAnswer(ctx, who, 'farmAndGainsInTypedAmount'));
    return {
        scheduleC: dollars(scheduleC), other,
        farm: adds ? farm : 0, businessPropertyGain: adds ? businessPropertyGain : 0, realPropertyGain: adds ? realGain : 0,
        leftOutForTypedAmount: adds ? 0 : farm + businessPropertyGain + realGain,
    };
}
function computePhiladelphiaNpt(ctx) {
    const lines = {};
    const steps = [];
    const notes = [];
    const data = rateData();
    const rates = data.netProfitsTaxByYear[ctx.year];
    const incomeBased = incomeBasedRateApplies(ctx, 'pa-philadelphia-npt');
    const options = panelRows(ctx, 'pa-philadelphia-npt')[0] || {};
    const residentShare = philadelphiaResidentDays(ctx) / ctx.residence.yearDays;
    const payments = [];
    const credits = [];
    const totals = {};
    peopleOf(ctx).forEach(who => {
        const prefix = personPrefix(who);
        const key = (line) => `${prefix}-${line}`;
        const name = personName(who);
        const own = (field) => nptAnswer(ctx, who, field);
        const income = netProfitsOf(ctx, who);
        const isFarmInCity = own('farmInPhiladelphia') === 'yes';
        const isRealPropertyInCity = own('realPropertySoldInPhiladelphia') === 'yes';
        const netIncome = income.scheduleC + income.other + income.farm + income.businessPropertyGain + income.realPropertyGain;
        const residentIncome = residentShare >= 1 ? netIncome : dollars(netIncome * residentShare);
        const factor = Math.min(1, pos(own('apportionmentPercent')) / 100);
        // While a nonresident: a farm and real property count only when they are in Philadelphia; the factor does not apply
        // to gain on real property, which belongs to the place the property is.
        const apportionable = income.scheduleC + income.other + income.businessPropertyGain + (isFarmInCity ? income.farm : 0);
        const apportionableWhileNonresident = apportionable - (residentShare >= 1 ? apportionable : dollars(apportionable * residentShare));
        const realGainWhileNonresident = isRealPropertyInCity ? income.realPropertyGain - dollars(income.realPropertyGain * residentShare) : 0;
        const nonresidentIncome = dollars(apportionableWhileNonresident * factor) + realGainWhileNonresident;
        if (residentShare < 1 && income.farm && !isFarmInCity)
            notes.push(`${name}: farm income (${income.farm.toLocaleString('en-US')}) is not taxed for the time you did not live in Philadelphia, because the farm is not entered as doing business there (selling in the city counts).`);
        if (residentShare < 1 && income.realPropertyGain && !isRealPropertyInCity)
            notes.push(`${name}: the gain on land and buildings (${income.realPropertyGain.toLocaleString('en-US')}) is not taxed for the time you did not live in Philadelphia, because the property is not entered as in the city.`);
        if (income.leftOutForTypedAmount && own('farmAndGainsInTypedAmount') !== 'yes')
            notes.push(`${name}: ${typedAmountUsedNote(income.other, income.leftOutForTypedAmount)}`);
        lines[key('A-4')] = residentIncome;
        lines[key('B-4')] = apportionableWhileNonresident + realGainWhileNonresident;
        lines[key('B-6')] = nonresidentIncome;
        lines[key(incomeBased ? '3' : '1')] = residentIncome;
        lines[key(incomeBased ? '1' : '3')] = 0;
        lines[key('2')] = incomeBased ? 0 : dollars(Math.max(0, residentIncome) * rates.resident);
        lines[key('4')] = incomeBased ? dollars(Math.max(0, residentIncome) * data.incomeBasedRate) : 0;
        lines[key('5')] = lines[key('2')] + lines[key('4')];
        lines[key(incomeBased ? '8' : '6')] = nonresidentIncome;
        lines[key(incomeBased ? '6' : '8')] = 0;
        lines[key('7')] = incomeBased ? 0 : dollars(Math.max(0, nonresidentIncome) * rates.nonresident);
        lines[key('9')] = incomeBased ? dollars(Math.max(0, nonresidentIncome) * data.incomeBasedRate) : 0;
        lines[key('10')] = lines[key('7')] + lines[key('9')];
        lines[key('11')] = lines[key('5')] + lines[key('10')];
        // Worksheet K: 60% of the BIRT return's page 1 line 1, not more than line 11.
        lines[key('K-2')] = dollars(pos(own('birtLine1')) * 0.6);
        lines[key('12')] = Math.min(lines[key('K-2')], lines[key('11')]);
        lines[key('13')] = lines[key('11')] - lines[key('12')];
        lines[key('14b')] = dollars(pos(own('estimatedPayments')));
        lines[key('14c')] = lines[key('14b')];
        lines[key('15')] = Math.max(0, lines[key('13')] - lines[key('14c')]);
        lines[key('18')] = Math.max(0, lines[key('14c')] - lines[key('13')]);
        lines[key('C-3')] = Math.max(0, lines[key('11')] - lines[key('12')]);
        lines[key('19')] = lines[key('C-3')] > 100 ? Math.min(lines[key('18')], dollars(lines[key('C-3')] * 0.5)) : 0;
        lines[key('20')] = lines[key('18')] - lines[key('19')];
        ['5', '10', '11', '12', '13', '14c', '15', '18', '19', '20'].forEach(line => { totals[line] = (totals[line] || 0) + lines[key(line)]; });
        if (lines[key('12')])
            credits.push({ id: `${prefix}-birt`, line: '12', label: `${name}: 60% BIRT credit (Worksheet K)`, amount: lines[key('12')], refundable: false });
        if (lines[key('14b')])
            payments.push({ id: 'estimated', line: '14b', label: `${name}: estimated payments and other credits (Worksheet E)`, amount: lines[key('14b')] });
        steps.push({ line: key('A-4'), label: `${name}: net income while a Philadelphia resident (Worksheet A line 4)`, amount: lines[key('A-4')] }, { line: key('B-6'), label: `${name}: nonresident net income apportioned to Philadelphia (Worksheet B line 6)`, amount: lines[key('B-6')] }, { line: key('11'), label: `${name}: Net Profits Tax`, amount: lines[key('11')] });
    });
    Object.keys(totals).forEach(k => { lines[k] = totals[k]; });
    notes.push(incomeBased
        ? `Income-based rate: Schedule SP tax forgiveness applies, so net profits are taxed at ${percent(data.incomeBasedRate)} (lines 3-4 and 8-9). Attach the Schedule SP.`
        : `Rates for ${ctx.year}: residents ${percent(rates.resident)}, nonresidents ${percent(rates.nonresident)} of net profits (Philadelphia tax rate history).`);
    if (residentShare > 0 && residentShare < 1)
        notes.push('You lived in Philadelphia part of the year: the resident net income is the share of the year\'s net income for the days you lived there; the rest is taxed only as apportioned to Philadelphia (Worksheet NR-3 factor entered).');
    if (lines['19'] > 0)
        notes.push(`Line 19: half of the estimated tax base (Worksheet C line 3) stays with the city as the next year's two estimated payments, so the refund on line 21a is ${lines['20'].toLocaleString('en-US')}.`);
    if (ctx.federal.form4797)
        notes.push('Gains and losses on business and farm property (Form 4797) are net profits in full, the part taxed federally as capital gain included (Income Tax Regulations sections 103 and 220).');
    notes.push(...unlinkedSaleNotes(ctx));
    notes.push('Most businesses also file the Business Income and Receipts Tax (BIRT), which the app does not figure; enter its page 1 line 1 to take the 60% credit.');
    const status = residentShare >= 1 ? 'resident' : residentShare > 0 ? 'part_year' : 'non_resident';
    return {
        locality: PHILADELPHIA_PSD,
        localityName: 'Philadelphia',
        residentStatus: status,
        base: { label: 'NPT Worksheets A and B: taxable net income', amount: peopleOf(ctx).reduce((s, who) => s + lines[`${personPrefix(who)}-A-4`] + lines[`${personPrefix(who)}-B-6`], 0) },
        taxBeforeCredits: lines['11'],
        credits,
        otherTaxes: [],
        payments,
        lines,
        steps,
        notes,
    };
}
const YES_NO = [['', 'Not answered'], ['yes', 'Yes'], ['no', 'No']];
const PHILADELPHIA_NPT_PANELS = [
    {
        key: 'pa-philadelphia-npt', section: 'credits', title: 'Philadelphia Net Profits Tax',
        officialTitle: 'Net Profits Tax return Worksheets A, B, E, K and NR-3',
        shortExplanation: 'Schedule C and farm net profit and gains on business property are read from your federal return. Add other net income taxed as a business (partnerships, rentals that are not your own home with three or fewer units), and, if you did not live in Philadelphia, the share of your business apportioned to Philadelphia (Worksheet NR-3 line 12).',
        ratingKey: 'credits-other-dependents', size: 'lg',
        fields: [
            { key: 'otherNetIncome', label: 'Your other net income or loss taxed as a business (Worksheets A/B lines 2-3)', kind: 'signed' },
            { ...farmAndGainsInTypedAmountField('amount above') },
            { key: 'farmInPhiladelphia', label: 'Your farm sells or does business in Philadelphia (nonresidents)', kind: 'select', options: YES_NO },
            { key: 'realPropertySoldInPhiladelphia', label: 'The business land or buildings you sold were in Philadelphia (nonresidents)', kind: 'select', options: YES_NO },
            { key: 'apportionmentPercent', label: 'Your Philadelphia apportionment factor as a nonresident, percent (NR-3 line 12)', kind: 'number' },
            { key: 'birtLine1', label: 'Your BIRT return page 1 line 1 (for the 60% credit)', kind: 'money' },
            { key: 'estimatedPayments', label: 'Your NPT estimated payments and credits (Worksheet E line 4)', kind: 'money' },
            { key: 'spouseOtherNetIncome', label: 'Spouse: other net income or loss taxed as a business', kind: 'signed' },
            { ...farmAndGainsInTypedAmountField('spouse\'s amount above'), key: 'spouseFarmAndGainsInTypedAmount' },
            { key: 'spouseFarmInPhiladelphia', label: 'Spouse: the farm sells or does business in Philadelphia (nonresidents)', kind: 'select', options: YES_NO },
            { key: 'spouseRealPropertySoldInPhiladelphia', label: 'Spouse: the business land or buildings sold were in Philadelphia (nonresidents)', kind: 'select', options: YES_NO },
            { key: 'spouseApportionmentPercent', label: 'Spouse: Philadelphia apportionment factor, percent', kind: 'number' },
            { key: 'spouseBirtLine1', label: 'Spouse: BIRT return page 1 line 1', kind: 'money' },
            { key: 'spouseEstimatedPayments', label: 'Spouse: NPT estimated payments and credits', kind: 'money' },
            { key: 'incomeBasedRate', label: 'Not a Pennsylvania resident: my state return qualifies me for the income-based rate (attach it)', kind: 'check' },
        ],
    },
];
export const PA_PHILADELPHIA_NPT = {
    regime: 'PA.philadelphia_wage',
    id: 'PA-philadelphia_npt',
    state: 'PA',
    name: 'Philadelphia Net Profits Tax',
    form: 'Net Profits Tax return (NPT)',
    filedWith: 'own_return',
    localities: [],
    years: PHILADELPHIA_NPT_YEARS,
    tables: [PA_PHILADELPHIA_TABLE],
    applies(ctx) {
        const sr = ctx.stateReturn;
        if (!sr || sr.supported === false || sr.engine !== 'module')
            return false;
        const options = panelRows(ctx, 'pa-philadelphia-npt')[0] || {};
        return peopleOf(ctx).some(who => {
            const income = netProfitsOf(ctx, who);
            const { leftOutForTypedAmount, ...counted } = income;
            if (Object.values(counted).every(amount => amount === 0))
                return false;
            if (income.realPropertyGain !== 0 && nptAnswer(ctx, who, 'realPropertySoldInPhiladelphia') === 'yes')
                return true;
            const factor = pos(options[who === 'taxpayer' ? 'apportionmentPercent' : 'spouseApportionmentPercent']);
            return livedInPhiladelphia(ctx) || factor > 0;
        });
    },
    compute: computePhiladelphiaNpt,
    panels: PHILADELPHIA_NPT_PANELS,
};
// ---- School Income Tax.
const SIT_2025 = `${PHILA_MEDIA}20260112134706/2025-fillable-School-Income-Tax-return.pdf`;
const SIT_2025_INSTRUCTIONS = `${PHILA_MEDIA}20260128151226/2025-School-Income-Tax-SIT-instructions.pdf`;
const SIT_2024 = `${PHILA_MEDIA}20250213105221/Fillable-School-Income-Tax-2024-return.pdf`;
const PHILADELPHIA_SIT_YEARS = {
    2024: { sources: [SIT_2024, RATE_HISTORY] },
    2025: { sources: [SIT_2025, SIT_2025_INSTRUCTIONS, RATE_HISTORY] },
    2026: { sources: [SIT_2025, SIT_2025_INSTRUCTIONS, RATE_HISTORY], carriedFrom: 2025 },
};
/** The SIT panel fields for lines 2 to 8, with their line numbers. */
const SIT_ENTERED_LINES = [
    ['2', 'taxableInterest'], ['3', 'sCorporationDistributions'], ['4', 'limitedPartnershipIncome'], ['5', 'estateTrustIncome'],
    ['6', 'shortTermGains'], ['7', 'rentalIncome'], ['8', 'otherIncome'],
];
/**
 * The share of the year lived in Philadelphia counted in months (each month's days there over its days), as the SIT
 * instructions prorate: a $1,000 dividend of someone who "moved to Philadelphia on July 1" is $500 taxable.
 */
export function philadelphiaResidentMonthShare(res, year) {
    let months = 0;
    for (let month = 0; month < 12; month++) {
        const first = Math.round((Date.UTC(year, month, 1) - Date.UTC(year, 0, 1)) / 86400000) + 1;
        const last = Math.round((Date.UTC(year, month + 1, 1) - Date.UTC(year, 0, 1)) / 86400000);
        const days = res.periods.filter(p => p.locality === PHILADELPHIA_PSD)
            .reduce((sum, p) => sum + Math.max(0, Math.min(p.endDay, last) - Math.max(p.startDay, first) + 1), 0);
        months += days / (last - first + 1);
    }
    return Math.min(1, months / 12);
}
/** SIT lines 1-9: dividends from the federal return (the resident months' share), the rest as entered. */
function schoolIncomeTaxBase(ctx) {
    const options = panelRows(ctx, 'pa-philadelphia-sit')[0] || {};
    const federalDividends = dollars(num(ctx.federal.incomeLines?.['3b']));
    const federalInterest = dollars(num(ctx.federal.incomeLines?.['2b']));
    const residentShare = philadelphiaResidentMonthShare(ctx.residence, ctx.year);
    const lines = {};
    const dividends = Math.max(0, federalDividends - dollars(pos(options.nontaxableDividends)));
    lines['1'] = residentShare >= 1 ? dividends : dollars(dividends * residentShare);
    SIT_ENTERED_LINES.forEach(([line, field]) => { lines[line] = Math.max(0, dollars(num(options[field]))); });
    lines['9'] = ['1', '2', '3', '4', '5', '6', '7', '8'].reduce((sum, line) => sum + lines[line], 0);
    return { lines, federalDividends, federalInterest };
}
function computePhiladelphiaSit(ctx) {
    const data = rateData();
    const rate = data.schoolIncomeTaxByYear[ctx.year];
    const options = panelRows(ctx, 'pa-philadelphia-sit')[0] || {};
    const { lines, federalDividends, federalInterest } = schoolIncomeTaxBase(ctx);
    const notes = [];
    lines['10'] = Math.min(lines['9'], dollars(pos(options.expenses)));
    lines['11'] = lines['9'] - lines['10'];
    lines['12'] = dollars(lines['11'] * rate);
    lines['13'] = dollars(pos(options.priorCredit));
    lines['14'] = Math.max(0, lines['12'] - lines['13']);
    lines['15A'] = Math.max(0, lines['13'] - lines['12']);
    const residentDays = philadelphiaResidentDays(ctx);
    const partYear = residentDays < ctx.residence.yearDays;
    notes.push(`School Income Tax rate for ${ctx.year}: ${percent(rate)} of net taxable unearned income (Philadelphia tax rate history).`);
    if (partYear)
        notes.push(`You lived in Philadelphia ${residentDays} of ${ctx.residence.yearDays} days: line 1 is your dividends times the share of the year's months you lived there (${(philadelphiaResidentMonthShare(ctx.residence, ctx.year) * 100).toFixed(2)}%, as the SIT instructions' example prorates). Enter the other lines as received while you lived there (income realized on one date, such as a gain, counts only if you lived in Philadelphia that day).`);
    if (federalInterest > 0 && !lines['2'])
        notes.push(`Your federal taxable interest of ${federalInterest.toLocaleString('en-US')} is not on line 2: interest on bank, credit union and savings association deposits and on United States and Pennsylvania obligations is not taxable. Enter any other interest (bonds, loans, mortgages you hold) under "Philadelphia School Income Tax".`);
    if (federalDividends > 0)
        notes.push('Line 1: all dividends are taxable except a return of capital on life insurance and dividends on National Bank stock or United States obligations (enter those as not taxable). Capital gain distributions are not dividends here.');
    notes.push('Short-term gains on line 6 are for property held six months or less (not the federal one year). Rentals other than your own home with three or fewer units belong on the Net Profits Tax return.');
    const steps = [
        { line: '1', label: 'Net taxable dividends', amount: lines['1'] },
        { line: '9', label: 'Total taxable income (lines 1-8, each not below 0)', amount: lines['9'] },
        { line: '10', label: 'Deductible expenses', amount: lines['10'] },
        { line: '11', label: 'Net taxable income', amount: lines['11'] },
        { line: '12', label: `Gross tax due at ${percent(rate)}`, amount: lines['12'] },
    ];
    const payments = lines['13'] ? [{ id: 'estimated', line: '13', label: 'Credit from the prior year or tax previously paid', amount: lines['13'] }] : [];
    return {
        locality: PHILADELPHIA_PSD,
        localityName: 'Philadelphia',
        residentStatus: partYear ? 'part_year' : 'resident',
        base: { label: 'SIT line 11: net taxable income', amount: lines['11'] },
        taxBeforeCredits: lines['12'],
        credits: [],
        otherTaxes: [],
        payments,
        lines,
        steps,
        notes,
    };
}
const PHILADELPHIA_SIT_PANELS = [
    {
        key: 'pa-philadelphia-sit', section: 'credits', title: 'Philadelphia School Income Tax',
        officialTitle: 'School Income Tax return lines 1-13',
        shortExplanation: 'Philadelphia residents only, for income received while living there. Dividends come from your federal return; enter the other unearned income the city taxes. Bank interest, Social Security, pensions, wages and business income are not taxed here.',
        ratingKey: 'credits-other-dependents', size: 'lg',
        fields: [
            { key: 'nontaxableDividends', label: 'Dividends not taxable (US obligations, National Bank stock, life insurance return of capital)', kind: 'money' },
            { key: 'taxableInterest', label: 'Taxable interest: not bank deposits, not US or PA obligations (line 2)', kind: 'money' },
            { key: 'sCorporationDistributions', label: 'S corporation income distributions (line 3, Worksheet S)', kind: 'money' },
            { key: 'limitedPartnershipIncome', label: 'Limited partnership income not subject to Net Profits Tax (line 4)', kind: 'signed' },
            { key: 'estateTrustIncome', label: 'Estate or trust income of the kinds above (line 5)', kind: 'money' },
            { key: 'shortTermGains', label: 'Net gains on property held six months or less (line 6)', kind: 'signed' },
            { key: 'rentalIncome', label: 'Net rent from your own home of three or fewer units (line 7)', kind: 'signed' },
            { key: 'otherIncome', label: 'Royalties, gambling and lottery winnings, prizes, annuities (line 8)', kind: 'money' },
            { key: 'expenses', label: 'Expenses of producing this income (line 10)', kind: 'money' },
            { key: 'priorCredit', label: 'Credit from the prior year or tax already paid (line 13)', kind: 'money' },
        ],
    },
];
export const PA_PHILADELPHIA_SIT = {
    regime: 'PA.philadelphia_sit',
    id: 'PA-philadelphia_sit',
    state: 'PA',
    name: 'Philadelphia School Income Tax',
    form: 'School Income Tax return (SIT)',
    filedWith: 'own_return',
    localities: [],
    years: PHILADELPHIA_SIT_YEARS,
    tables: [PA_PHILADELPHIA_TABLE],
    applies(ctx) {
        const sr = ctx.stateReturn;
        if (!sr || sr.supported === false || sr.engine !== 'module')
            return false;
        if (!livedInPhiladelphia(ctx))
            return false;
        return schoolIncomeTaxBase(ctx).lines['9'] > 0 || pos((panelRows(ctx, 'pa-philadelphia-sit')[0] || {}).priorCredit) > 0;
    },
    compute: computePhiladelphiaSit,
    panels: PHILADELPHIA_SIT_PANELS,
};
