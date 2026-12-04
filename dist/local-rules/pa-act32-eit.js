import { dollars, pos, r2 } from '../state-rules/common.js';
import { getLocalTable } from './tables.js';
export const PA_EIT_TABLE = 'pa-eit-rates';
export const PHILADELPHIA_PSD = '510101';
const CLGS = 'https://dced.pa.gov/download/gclgs-32-1-2014f-pdf/?wpdmdl=57777';
const REGISTER = 'https://apps.dced.pa.gov/munstats-public/ReportInformation2.aspx?report=EitWithCollector_Dyn_Excel&type=O';
const PA_EIT_YEARS = {
    2024: { sources: [CLGS], register: false },
    2025: { sources: [CLGS, REGISTER], register: true },
    2026: { sources: [CLGS, REGISTER], register: true },
};
/** W-2 box 20 names of the Philadelphia wage tax and of the local services tax (the rest of PA box 19 is EIT). */
export const isPhiladelphiaDoc = (d) => /PHIL/i.test(d.localityName || '');
export const isLstDoc = (d) => /\bLST\b|LOCAL\s*SERV|\bEMS?T\b|\bOPT\b|OCC\w*\s*PRIV/i.test(d.localityName || '');
const isEitDoc = (d) => !isPhiladelphiaDoc(d) && !isLstDoc(d);
let parsed = null;
function psdTable() {
    const t = getLocalTable(PA_EIT_TABLE);
    if (!t)
        return { list: [], byCode: new Map() };
    if (!parsed || parsed.src !== t.data.psds) {
        const counties = t.data.counties.split('|');
        const muns = t.data.muns.split('|').map(m => { const [n, c] = m.split('~'); return `${n}, ${counties[Number(c)]} COUNTY`; });
        const sds = t.data.sds.split('|');
        const byCode = new Map();
        const list = t.data.psds.split('|').map((e, index) => {
            const [code, m, s] = e.split(':');
            const name = `${muns[Number(m)]} (${sds[Number(s)]})`;
            byCode.set(code, { code, name, index, municipality: Number(m), schoolDistrict: Number(s) });
            return { code, name, aliases: [`PSD ${code}`] };
        });
        parsed = { src: t.data.psds, list, byCode };
    }
    return parsed;
}
/** The PSD codes (Pennsylvania localities of residence) from the loaded table. */
export function paPsds() {
    return psdTable().list;
}
/** A PSD code's name and the municipality and school district it lies in (indexes into the table), or null. */
export function paPsd(psd) {
    const p = psd ? psdTable().byCode.get(psd) : undefined;
    return p ? { name: p.name, municipality: p.municipality, schoolDistrict: p.schoolDistrict } : null;
}
/** A PSD's register rates for the year (fractions), or null when the year or the code is not in the table. */
export function paEitRate(year, psd) {
    const t = getLocalTable(PA_EIT_TABLE);
    const y = t?.data.years[year];
    const p = psd ? psdTable().byCode.get(psd) : undefined;
    if (!y || !p)
        return null;
    const f = (y.rates.split('|')[p.index] || '').split('/').map(Number);
    const ch = y.changed.split('|').find(e => e.startsWith(`${psd}:`));
    return { resident: f[0] / 10000, nonresident: f[1] / 10000, changed: ch ? ch.slice(7) : null, lie: Math.max(f[2] || 0, f[3] || 0) };
}
const rows = (ctx, key) => ctx.panels.find(p => p.itemKey === key)?.rows || [];
const entered = (v) => v !== undefined && v !== null && String(v).trim() !== '';
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const digits = (v) => String(v ?? '').replace(/\D/g, '');
/** The rate to use for a PSD: the entered rate (percent), else the register's, unless it changed during the year. */
function rateFor(ctx, rules, psd) {
    const row = rows(ctx, 'pa-eit-rates').find(r => digits(r.psd) === psd && entered(r.rate));
    if (row)
        return { rate: num(row.rate) / 100, entered: true };
    if (!rules.register)
        return { missing: `the ${ctx.year} rates are not in the app` };
    const r = paEitRate(ctx.year, psd);
    if (!r)
        return { missing: 'it is not in the DCED register' };
    if (r.changed)
        return { missing: `its rate changed on ${r.changed}/${ctx.year} (the register shows only the new rate, ${(r.resident * 100).toFixed(2)}%)` };
    return { rate: r.resident, entered: false };
}
/** Local withholding of a person's documents by kind. */
function withheld(ctx, pick, who) {
    const docs = ctx.documents.filter(d => d.localTaxWithheld > 0 && pick(d) && (!who || d.owner === who));
    return { amount: r2(docs.reduce((s, d) => s + d.localTaxWithheld, 0)), docs };
}
const people = (ctx) => ctx.input.filingStatus === 'married_joint' ? ['taxpayer', 'spouse'] : ['taxpayer'];
/** Pennsylvania periods of residence outside Philadelphia, with their PSD codes. */
const eitPeriods = (ctx) => ctx.residence.periods.filter(p => p.locality !== PHILADELPHIA_PSD);
function computePaEit(ctx, rules) {
    const S = ctx.stateReturn.lines || {};
    const lines = {};
    const steps = [];
    const notes = [];
    const res = ctx.residence;
    const paDays = res.periods.reduce((s, p) => s + p.days, 0);
    const periods = eitPeriods(ctx);
    const opts = rows(ctx, 'pa-eit')[0] || {};
    const work = rows(ctx, 'pa-eit-work');
    const totals = { tax: 0, wh: 0, est: 0, credit: 0 };
    const whDocs = [];
    // ---- A nonresident of Pennsylvania: the EIT withheld at work is the tax (not figured).
    if (!res.periods.length) {
        const wh = withheld(ctx, isEitDoc);
        lines['10'] = dollars(wh.amount);
        lines['9'] = lines['10'];
        notes.push('You did not live in Pennsylvania: the local earned income tax withheld where you work (W-2 box 19) is the nonresident tax of that place, which the app does not figure. It is shown as the tax, so this return neither refunds nor asks for anything.');
        return {
            locality: '', localityName: Array.from(new Set(wh.docs.map(d => d.localityName))).join(', '), residentStatus: 'non_resident',
            base: { label: 'Not figured: W-2 box 19 copied as the tax', amount: 0 }, taxBeforeCredits: lines['9'], credits: [], otherTaxes: [],
            payments: lines['10'] ? [{ id: 'withholding', line: '10', label: 'Local earned income tax withheld (W-2 box 19)', amount: lines['10'], sourceIds: wh.docs.map(d => d.sourceId) }] : [],
            lines, steps: [{ line: '10', label: 'Local earned income tax withheld, shown as the tax', amount: lines['10'] }], notes,
        };
    }
    const homePsd = periods.length ? periods[periods.length - 1].locality : '';
    const homeRate = (() => { const r = homePsd ? rateFor(ctx, rules, homePsd) : null; return r && 'rate' in r ? r.rate : 0; })();
    const lie = [];
    people(ctx).forEach((who, i) => {
        const P = i === 0 ? 'A' : 'B';
        const k = (n) => `${P}-${n}`;
        const name = who === 'taxpayer' ? 'You' : 'Your spouse';
        lines[k('1')] = dollars(num(S[`${who}-1a`]));
        lines[k('2')] = dollars(num(S[`${who}-1b`]));
        lines[k('3')] = 0;
        lines[k('4')] = lines[k('1')] - lines[k('2')] + lines[k('3')];
        const biz = dollars(num(S[`${who}-4`]));
        lines[k('5')] = Math.max(0, biz);
        lines[k('6')] = Math.max(0, -biz);
        lines[k('7')] = Math.max(0, lines[k('5')] - lines[k('6')]);
        lines[k('8')] = lines[k('4')] + lines[k('7')];
        // Line 9: each PSD's rate on the share of the year's Pennsylvania income received while living there.
        let tax = 0;
        const seen = new Set();
        periods.forEach(per => {
            const psd = per.locality;
            if (seen.has(psd))
                return;
            seen.add(psd);
            const days = periods.filter(x => x.locality === psd).reduce((s, x) => s + x.days, 0);
            const r = rateFor(ctx, rules, psd);
            const base = days >= paDays ? lines[k('8')] : dollars(lines[k('8')] * days / paDays);
            const t = dollars(base * r.rate);
            lines[k(`8-${psd}`)] = base;
            lines[k(`9-${psd}`)] = t;
            lines[`rate-${psd}x10000`] = Math.round(r.rate * 1000000) / 100;
            tax += t;
            const info = paEitRate(ctx.year, psd);
            if (info && info.lie > 0 && !lie.includes(psd))
                lie.push(psd);
        });
        lines[k('9')] = tax;
        // Line 10: EIT withheld, less the Line 10 worksheet disallowance for a work place taxing nonresidents above the home rate.
        const wh = withheld(ctx, isEitDoc, who);
        let disallowed = 0;
        wh.docs.forEach(d => {
            const row = work.find(w => Number(w.w2) === d.ref + 1 && entered(w.workPsd));
            if (!row)
                return;
            const nr = paEitRate(ctx.year, digits(row.workPsd))?.nonresident || 0;
            if (nr > homeRate)
                disallowed += Math.min(d.localTaxWithheld, dollars(d.localWages * (nr - homeRate)));
        });
        lines[k('10')] = dollars(wh.amount - disallowed);
        if (disallowed > 0)
            lines[k('10-disallowed')] = dollars(disallowed);
        whDocs.push(...wh.docs.map(d => d.sourceId));
        lines[k('11')] = dollars(pos(i === 0 ? opts.estimatedPayments : opts.spouseEstimatedPayments));
        const phl = withheld(ctx, isPhiladelphiaDoc, who).amount;
        const other = pos(i === 0 ? opts.otherCredits : opts.spouseOtherCredits);
        lines[k('12')] = Math.min(lines[k('9')], dollars(phl + other));
        lines[k('13')] = lines[k('10')] + lines[k('11')] + lines[k('12')];
        lines[k('14')] = Math.max(0, lines[k('13')] - lines[k('9')]);
        lines[k('16')] = Math.max(0, lines[k('9')] - lines[k('13')]);
        totals.tax += lines[k('9')];
        totals.wh += lines[k('10')];
        totals.est += lines[k('11')];
        totals.credit += lines[k('12')];
        steps.push({ line: k('4'), label: `${name}: taxable earned income (compensation less unreimbursed expenses)`, amount: lines[k('4')] }, { line: k('7'), label: `${name}: taxable net profit`, amount: lines[k('7')] }, { line: k('9'), label: `${name}: local earned income tax`, amount: lines[k('9')] }, { line: k('10'), label: `${name}: local earned income tax withheld${disallowed ? ' (less the Line 10 worksheet)' : ''}`, amount: lines[k('10')], sourceIds: wh.docs.map(d => d.sourceId) });
        if (lines[k('12')])
            steps.push({ line: k('12'), label: `${name}: Philadelphia wage tax and other credits (not more than the tax)`, amount: lines[k('12')] });
    });
    lines['9'] = totals.tax;
    lines['10'] = totals.wh;
    lines['11'] = totals.est;
    lines['12'] = totals.credit;
    lines['13'] = totals.wh + totals.est + totals.credit;
    lines['14'] = people(ctx).reduce((s, _, i) => s + lines[`${i ? 'B' : 'A'}-14`], 0);
    lines['16'] = people(ctx).reduce((s, _, i) => s + lines[`${i ? 'B' : 'A'}-16`], 0);
    const psds = Array.from(new Set(periods.map(p => p.locality)));
    const label = (psd) => `${psdTable().byCode.get(psd)?.name || 'PSD'} (${psd})`;
    psds.forEach(psd => {
        const r = rateFor(ctx, rules, psd);
        notes.push(`${label(psd)}: resident rate ${(r.rate * 100).toFixed(2)}%${r.entered ? ' (entered)' : ` (DCED official register ${ctx.year})`}.`);
    });
    if (psds.length > 1 || periods.some(p => p.days < paDays) || paDays < res.yearDays) {
        notes.push('You lived in more than one place: each PSD\'s tax is on the share of your earned income for the time you lived there (days), as the "Local Worksheet (Moved During the Year)" prorates it. File a return with the tax collector of each place you lived.');
    }
    if (res.periods.some(p => p.locality === PHILADELPHIA_PSD))
        notes.push('No earned income tax for the time you lived in Philadelphia: Philadelphia residents pay the Philadelphia wage tax instead.');
    if (lie.length)
        notes.push(`${lie.map(label).join(', ')} has a low-income exemption in the DCED register; if your earned income is under it, ask the tax collector for the exemption (not figured).`);
    if (lines['12'])
        notes.push('Line 12: Philadelphia wage tax withheld (W-2 box 19 named for Philadelphia) is a credit against this tax, never more than the tax; no refund of Philadelphia tax comes from this return.');
    const credits = lines['12'] ? [{ id: 'line12', line: '12', label: 'Philadelphia wage tax and other credits (line 12)', amount: lines['12'], refundable: false }] : [];
    const payments = [];
    if (lines['10'])
        payments.push({ id: 'withholding', line: '10', label: 'Local earned income tax withheld (W-2 box 19)', amount: lines['10'], sourceIds: whDocs });
    if (lines['11'])
        payments.push({ id: 'estimated', line: '11', label: 'Quarterly estimated payments and credit from the prior year', amount: lines['11'] });
    const full = res.fullYearState && psds.length === 1 && !res.periods.some(p => p.locality === PHILADELPHIA_PSD);
    return {
        locality: psds.join(','),
        localityName: psds.map(label).join('; '),
        residentStatus: full ? 'resident' : 'part_year',
        base: { label: 'CLGS-32-1 line 8: taxable earned income and net profit', amount: people(ctx).reduce((s, _, i) => s + lines[`${i ? 'B' : 'A'}-8`], 0) },
        taxBeforeCredits: lines['9'],
        credits,
        otherTaxes: [],
        payments,
        lines,
        steps,
        notes,
    };
}
const PA_EIT_PANELS = [
    {
        key: 'pa-eit', section: 'credits', title: 'Pennsylvania local earned income tax (CLGS-32-1)',
        officialTitle: 'Taxpayer Annual Local Earned Income Tax Return lines 11 and 12',
        shortExplanation: 'Your PSD code (municipality and school district) comes from the Primary State panel and each Pennsylvania residency period. Enter estimated payments and the credits of line 12 other than Philadelphia wage tax (tax paid to another state above the PA rate, or to a city outside Pennsylvania), each person separately.',
        ratingKey: 'credits-other-dependents', size: 'lg',
        fields: [
            { key: 'estimatedPayments', label: 'Your quarterly estimated payments and credit from the prior year (line 11)', kind: 'money' },
            { key: 'otherCredits', label: 'Your out-of-state or outside-Pennsylvania city credits (line 12, without Philadelphia wage tax)', kind: 'money' },
            { key: 'spouseEstimatedPayments', label: 'Spouse: quarterly estimated payments and prior-year credit (line 11)', kind: 'money' },
            { key: 'spouseOtherCredits', label: 'Spouse: out-of-state or outside-Pennsylvania city credits (line 12)', kind: 'money' },
        ],
    },
    {
        key: 'pa-eit-rates', section: 'credits', title: 'Pennsylvania local earned income tax rates',
        officialTitle: 'CLGS-32-1 line 9 rate',
        shortExplanation: 'Only when the app asks: the total resident rate (municipality plus school district) of a PSD code for this year, in percent, from your tax collector or DCED Municipal Statistics.',
        ratingKey: 'credits-other-dependents', size: 'sm', repeatable: true, addLabel: 'Add a rate',
        fields: [
            { key: 'psd', label: 'PSD code (six digits)', kind: 'text' },
            { key: 'rate', label: 'Total resident rate (percent, e.g. 1.7)', kind: 'number' },
        ],
    },
    {
        key: 'pa-eit-work', section: 'credits', title: 'Pennsylvania local earned income tax: where you worked',
        officialTitle: 'CLGS-32-1 Line 10 worksheet',
        shortExplanation: 'Only if you work in a place whose nonresident rate is higher than your home rate: the W-2 (1 for the first W-2) and the PSD code of the work place. The withholding above your home rate is not credited.',
        ratingKey: 'credits-other-dependents', size: 'sm', repeatable: true, addLabel: 'Add a work place',
        fields: [
            { key: 'w2', label: 'W-2 number (1 = first W-2)', kind: 'number' },
            { key: 'workPsd', label: 'PSD code of the work place', kind: 'text' },
        ],
    },
];
export const PA_ACT32_EIT = {
    regime: 'PA.act32_eit',
    id: 'PA-act32_eit',
    state: 'PA',
    name: 'Pennsylvania local earned income tax',
    form: 'Taxpayer Annual Local Earned Income Tax Return (CLGS-32-1)',
    filedWith: 'own_return',
    get localities() { return paPsds(); },
    localityPattern: /^\d{6}$/,
    years: PA_EIT_YEARS,
    tables: [PA_EIT_TABLE],
    applies(ctx) {
        const sr = ctx.stateReturn;
        if (!sr || sr.supported === false || sr.engine !== 'module')
            return false;
        const wh = withheld(ctx, isEitDoc).amount;
        const res = ctx.residence;
        if (!res.periods.length)
            return wh > 0;
        const status = sr.residentStatus === 'resident' ? 'resident' : 'part_year';
        if (res.periods.some(p => p.locality === null)) {
            return { notFigured: 'Choose the Pennsylvania municipality and school district (PSD code) you lived in (Primary State panel, and each Pennsylvania residency period), so the local earned income tax (CLGS-32-1) can be figured. Until then no local earned income tax is counted.', withheld: wh, residentStatus: status };
        }
        const known = paPsds();
        if (!known.length)
            return true; // table not loaded: the engine says so
        if (res.periods.some(p => !known.some(l => l.code === p.locality))) {
            return { notFigured: 'Every Pennsylvania address has a PSD code (municipality and school district): choose yours from the list, so the local earned income tax can be figured.', withheld: wh, residentStatus: status };
        }
        const periods = eitPeriods(ctx);
        if (!periods.length)
            return wh > 0;
        const rules = PA_EIT_YEARS[ctx.year];
        if (rules) {
            const missing = Array.from(new Set(periods.map(p => p.locality))).map(psd => ({ psd, r: rateFor(ctx, rules, psd) })).filter(x => 'missing' in x.r);
            if (missing.length) {
                return { notFigured: `Enter the ${ctx.year} total resident earned income tax rate of ${missing.map(m => `PSD ${m.psd}`).join(', ')} in "Pennsylvania local earned income tax rates": ${missing.map(m => m.r.missing).join('; ')}. Your tax collector or DCED Municipal Statistics lists it.`, withheld: wh, residentStatus: status };
            }
        }
        return true;
    },
    compute: computePaEit,
    panels: PA_EIT_PANELS,
};
