import { dollars, pos, r2 } from '../state-rules/common.js';
import { daysInDistrict, districtUnanswered } from './residence.js';
import { getLocalTable } from './tables.js';
export const OH_SD_TABLE = 'oh-school-district-rates';
const OHIO = 'https://dam.assets.ohio.gov/image/upload/tax.ohio.gov/forms/ohio_individual/individual/';
const OH_SD_YEARS = {
    2024: { sources: [`${OHIO}2024/it1040-booklet.pdf`], numbering: 2024, seniorCredit: 50 },
    2025: { sources: [`${OHIO}2025/sd100-bundle.pdf`, `${OHIO}2025/it1040-booklet.pdf`], numbering: 2025, seniorCredit: 50 },
    2026: { sources: [`${OHIO}2025/sd100-bundle.pdf`, `${OHIO}2025/it1040-booklet.pdf`], numbering: 2025, seniorCredit: 50, carriedFrom: 2025 },
};
let parsedNames = null;
const parsedRates = new Map();
/** The 611 school districts from the loaded table (code = four-digit SD number), or none before it loads. */
export function ohSchoolDistricts() {
    const t = getLocalTable(OH_SD_TABLE);
    if (!t)
        return [];
    if (!parsedNames || parsedNames.src !== t.data.names) {
        const list = t.data.names.split('|').map(e => {
            const [code, name] = e.split('=');
            return { code, name, aliases: [`${name} (${code})`, `SD ${code}`] };
        });
        parsedNames = { src: t.data.names, list };
    }
    return parsedNames.list;
}
/** A district's rate and base for the year, or null when it has no income tax that year (or the table is not loaded). */
export function ohDistrictRate(year, sd) {
    const t = getLocalTable(OH_SD_TABLE);
    const src = t?.data.rates[year];
    if (!src || !sd)
        return null;
    let m = parsedRates.get(src);
    if (!m) {
        m = new Map();
        src.split('|').forEach(e => {
            const x = /^(\d{4}):(\d+)([TE])$/.exec(e);
            if (x)
                m.set(x[1], { rate: Number(x[2]) / 10000, base: x[3] });
        });
        parsedRates.set(src, m);
    }
    return m.get(sd) || null;
}
const districtName = (sd) => (ohSchoolDistricts().find(d => d.code === sd)?.name || 'School district') + ` (${sd})`;
/** True for a W-2 whose box 20 names school district withholding: "SD 4701", "SD#4701", "4701", or "... SCHOOL ...". */
export function isSchoolDistrictDoc(d) {
    const n = (d.localityName || '').trim();
    return /^S\.?\s*D\.?(?![A-Z])/i.test(n) || /^\d{4}$/.test(n) || /SCHOOL/i.test(n);
}
/** School district withholding: Ohio W-2 box 19 whose box 20 names a school district. */
function sdWithheld(ctx) {
    const docs = ctx.documents.filter(d => d.localTaxWithheld > 0 && isSchoolDistrictDoc(d));
    return { amount: r2(docs.reduce((s, d) => s + d.localTaxWithheld, 0)), docs };
}
const panelRows = (ctx, key) => ctx.panels.find(p => p.itemKey === key)?.rows || [];
const entered = (v) => v !== undefined && v !== null && String(v).trim() !== '';
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
/** Age at the end of the year from an ISO date of birth (as the Ohio module reads it). */
const ageAtYearEnd = (dob, year) => {
    const m = /^(\d{4})-\d{2}-\d{2}$/.exec((dob || '').trim());
    return m ? year - Number(m[1]) : null;
};
/** Line number of the year's form for a 2025 line number (2024: one higher from line 13 on). */
const lineOf = (n, numbering) => String(numbering === 2024 && n >= 13 ? n + 1 : n);
/** Residency factor: days in the district / days in the year, four decimals (Schedule of School District Residency). */
const factorOf = (days, yearDays) => Math.round((days / yearDays) * 10000) / 10000;
/** Districts lived in during the year, in order of first residence, with their days. */
function districtsLived(ctx) {
    const out = [];
    ctx.residence.periods.forEach(p => {
        if (!p.schoolDistrict || out.some(o => o.sd === p.schoolDistrict))
            return;
        out.push({ sd: p.schoolDistrict, days: daysInDistrict(ctx.residence, p.schoolDistrict) });
    });
    return out;
}
function computeOhSd(ctx, rules) {
    const sr = ctx.stateReturn;
    const S = sr.lines || {};
    const N = rules.numbering;
    const ln = (n) => lineOf(n, N);
    const lines = {};
    const steps = [];
    const notes = [];
    const set = (n, v) => { lines[ln(n)] = v; };
    const get = (n) => lines[ln(n)] || 0;
    // ---- Lines 1-5.
    set(1, dollars(num(S['3'])));
    set(2, dollars(num(S['MAGI']) - num(S['3'])));
    set(3, Math.max(0, get(1) + get(2)));
    set(4, dollars(num(S['4'])));
    set(5, Math.max(0, get(3) - get(4)));
    // ---- The district columns.
    const fed = ctx.federal;
    const wages = dollars(num(fed.incomeLines?.['1z']));
    const se = fed.otherTaxesCalc.scheduleSE || {};
    const seEarnings = dollars(['taxpayer', 'spouse'].reduce((s, w) => s + num(se[w]?.['4c']), 0));
    const ages = [ageAtYearEnd(ctx.input.taxpayer?.dateOfBirth, ctx.year)]
        .concat(ctx.input.filingStatus === 'married_joint' ? [ageAtYearEnd(ctx.input.spouse?.dateOfBirth, ctx.year)] : []);
    const senior = ages.some(a => a !== null && a >= 65);
    const overrides = panelRows(ctx, 'oh-sd-amounts');
    const yearDays = ctx.residence.yearDays;
    const columns = { T: 0, E: 0 };
    const letters = 'ABCDEFGHIJ';
    const taxed = [];
    districtsLived(ctx).forEach(({ sd, days }) => {
        const r = ohDistrictRate(ctx.year, sd);
        if (!r)
            return;
        const full = ctx.residence.fullYearState && days >= yearDays;
        const factor = full ? 1 : factorOf(days, yearDays);
        const row = overrides.find(o => String(o.district || '').trim().replace(/\D/g, '') === sd) || {};
        const pick = (key, whole) => entered(row[key]) ? dollars(num(row[key])) : (full ? whole : dollars(whole * factor));
        const col = letters[columns[r.base]++] || String(columns[r.base]);
        const name = districtName(sd);
        const days$ = full ? 'all year' : `${days} days, residency factor ${factor.toFixed(4)}`;
        taxed.push(name);
        if (r.base === 'T') {
            const k = (n) => `${ln(n)}${col}`;
            lines[k(22)] = Math.min(get(5), Math.max(0, pick('magiLessExemptions', get(5))));
            lines[k(23)] = Math.min(get(5), lines[k(22)]);
            lines[`${k(24)}x10000`] = Math.round(r.rate * 10000);
            lines[k(25)] = dollars(lines[k(23)] * r.rate);
            lines[k(26)] = senior ? Math.min(rules.seniorCredit, lines[k(25)]) : 0;
            lines[k(27)] = Math.max(0, lines[k(25)] - lines[k(26)]);
            steps.push({ line: k(22), label: `${name}, traditional base (${days$}): MAGI less exemptions received while a resident`, amount: lines[k(22)] });
            steps.push({ line: k(25), label: `${name}: tax at ${(r.rate * 100).toFixed(2)}%`, amount: lines[k(25)] });
            if (lines[k(26)])
                steps.push({ line: k(26), label: 'Senior citizen credit (65 or older at the end of the year)', amount: lines[k(26)] });
        }
        else {
            const k = (n) => `${ln(n)}${col}`;
            lines[k(29)] = pick('wages', wages);
            lines[k(30)] = pick('selfEmployment', seEarnings);
            lines[k(31)] = Math.max(0, lines[k(29)] + lines[k(30)]);
            lines[k(32)] = Math.min(get(3), Math.max(0, pick('magi', get(3))));
            lines[k(33)] = Math.min(lines[k(31)], lines[k(32)]);
            lines[`${k(34)}x10000`] = Math.round(r.rate * 10000);
            lines[k(35)] = dollars(lines[k(33)] * r.rate);
            lines[k(36)] = senior ? Math.min(rules.seniorCredit, lines[k(35)]) : 0;
            lines[k(37)] = Math.max(0, lines[k(35)] - lines[k(36)]);
            steps.push({ line: k(29), label: `${name}, earned income base (${days$}): wages received while a resident`, amount: lines[k(29)] });
            steps.push({ line: k(30), label: 'Net earnings from self-employment received while a resident', amount: lines[k(30)] });
            steps.push({ line: k(32), label: 'MAGI received while a resident', amount: lines[k(32)] });
            steps.push({ line: k(33), label: 'Earned income taxed (lesser of lines 31 and 32)', amount: lines[k(33)] });
            steps.push({ line: k(35), label: `${name}: tax at ${(r.rate * 100).toFixed(2)}%`, amount: lines[k(35)] });
            if (lines[k(36)])
                steps.push({ line: k(36), label: 'Senior citizen credit (65 or older at the end of the year)', amount: lines[k(36)] });
        }
        if (!full && !entered(row.magiLessExemptions) && !entered(row.wages) && !entered(row.magi)) {
            notes.push(`${name}: the amounts received while you lived there are your full-year amounts times the residency factor ${factor.toFixed(4)} (booklet, "Guidance for Part-Year Residents of a School District"). If you know the exact amounts, enter them in "Ohio school district tax".`);
        }
    });
    const sum = (n) => Object.keys(lines).filter(k => new RegExp(`^${ln(n)}[A-J]$`).test(k)).reduce((s, k) => s + lines[k], 0);
    set(28, sum(27));
    set(38, sum(37));
    // Gross tax (lines 25 and 35) and the senior citizen credits (26 and 36), so the return shows the credit.
    const gross = sum(25) + sum(35);
    const seniorTotal = sum(26) + sum(36);
    set(6, get(28));
    set(7, get(38));
    set(8, get(6) + get(7));
    set(9, 0);
    set(10, get(8) + get(9));
    // ---- Payments.
    const wh = sdWithheld(ctx);
    const pay = panelRows(ctx, 'oh-school-district')[0] || {};
    set(11, dollars(wh.amount));
    set(12, dollars(pos(pay.estimatedPayments)));
    set(13, get(11) + get(12));
    if (N === 2024)
        lines['13'] = 0;
    set(15, get(13));
    set(16, Math.max(0, get(10) - get(15)));
    set(18, get(16));
    set(19, Math.max(0, get(15) - get(10)));
    set(20, Math.min(get(19), dollars(pos(pay.creditForward))));
    set(21, get(19) - get(20));
    const payments = [];
    if (get(11) > 0)
        payments.push({ id: 'withholding', line: ln(11), label: 'School district income tax withheld (W-2 box 19)', amount: get(11), sourceIds: wh.docs.map(d => d.sourceId) });
    if (get(12) > 0)
        payments.push({ id: 'estimated', line: ln(12), label: 'Estimated and extension payments, credit carryforward', amount: get(12) });
    const credits = seniorTotal > 0 ? [{ id: 'senior', line: `${ln(26)}/${ln(36)}`, label: 'Senior citizen credit ($50 per district)', amount: seniorTotal, refundable: false }] : [];
    // The credit for the next year's tax comes out of the overpayment, so it is a charge against the refund.
    const otherTaxes = get(20) > 0 ? [{ line: ln(20), label: 'Overpayment credited to next year\'s school district tax', amount: get(20) }] : [];
    steps.unshift({ line: ln(1), label: 'Ohio adjusted gross income (IT 1040 line 3)', amount: get(1) }, { line: ln(2), label: 'Business income deduction add-back', amount: get(2) }, { line: ln(3), label: 'Modified adjusted gross income', amount: get(3) }, { line: ln(4), label: 'Exemptions (IT 1040 line 4)', amount: get(4) }, { line: ln(5), label: 'MAGI less exemptions', amount: get(5) });
    steps.push({ line: ln(6), label: 'Tax of traditional base districts (line 28)', amount: get(6) }, { line: ln(7), label: 'Tax of earned income base districts (line 38)', amount: get(7) }, { line: ln(10), label: 'School district income tax', amount: get(10) }, { line: ln(11), label: 'School district tax withheld', amount: get(11), sourceIds: wh.docs.map(d => d.sourceId) });
    const res = ctx.residence;
    const status = !taxed.length ? 'non_resident' : res.fullYearState && districtsLived(ctx).length === 1 ? 'resident' : 'part_year';
    if (!taxed.length) {
        notes.push(res.periods.length
            ? 'You did not live in a school district with an income tax this year, so you owe no school district income tax. File the SD 100 to get back the school district tax withheld (booklet, "What If My Employer Withheld School District Tax in Error?"), and give your employer a new Form IT 4 with your school district.'
            : 'You did not live in Ohio this year, so you owe no school district income tax (school district number 9999). File the SD 100 to get back the school district tax withheld, and give your employer a new Form IT 4.');
    }
    if (wh.amount > 0)
        notes.push('School district withholding is the Ohio W-2 box 19 amounts whose box 20 names a school district (SD and the four-digit number); the other Ohio box 19 amounts are municipal income tax.');
    return {
        locality: districtsLived(ctx).map(d => d.sd).filter(sd => ohDistrictRate(ctx.year, sd)).join(','),
        localityName: taxed.join(', '),
        residentStatus: status,
        base: get(7) > 0 && get(6) === 0
            ? { label: 'SD 100: earned income received while a resident', amount: sum(33) }
            : { label: 'SD 100 line 5: MAGI less exemptions', amount: get(5) },
        taxBeforeCredits: gross,
        credits,
        otherTaxes,
        payments,
        lines,
        steps,
        notes,
    };
}
const OH_SD_PANELS = [
    {
        key: 'oh-school-district', section: 'credits', title: 'Ohio school district tax payments (SD 100)',
        officialTitle: 'SD 100 lines 12 and 20',
        shortExplanation: 'Your school district comes from the Primary State panel (and each Ohio residency period). Enter here any school district estimated or extension payments and last year\'s overpayment credited to this year, and the part of an overpayment to credit to next year.',
        ratingKey: 'credits-other-dependents', size: 'sm',
        fields: [
            { key: 'estimatedPayments', label: 'Estimated and extension payments, and credit carried forward from last year (SD 100 line 12)', kind: 'money' },
            { key: 'creditForward', label: 'Overpayment to credit to next year\'s school district tax (line 20)', kind: 'money' },
        ],
    },
    {
        key: 'oh-sd-amounts', section: 'credits', title: 'Ohio school district: amounts received while living in the district',
        officialTitle: 'SD 100 lines 22, 29, 30 and 32 (part-year residents of a district)',
        shortExplanation: 'Only if you lived in a taxing school district for part of the year and know the exact amounts received while living there. Blank amounts are your full-year amounts times the residency factor (days in the district / days in the year).',
        ratingKey: 'credits-other-dependents', size: 'lg', repeatable: true, addLabel: 'Add a school district',
        fields: [
            { key: 'district', label: 'School district number (four digits)', kind: 'text' },
            { key: 'magiLessExemptions', label: 'Traditional base: MAGI less exemptions received while a resident (line 22)', kind: 'money' },
            { key: 'wages', label: 'Earned income base: wages received while a resident (line 29)', kind: 'money' },
            { key: 'selfEmployment', label: 'Earned income base: net earnings from self-employment while a resident (line 30)', kind: 'signed' },
            { key: 'magi', label: 'Earned income base: MAGI received while a resident (line 32)', kind: 'money' },
        ],
    },
];
export const OH_SCHOOL_DISTRICT = {
    regime: 'OH.school_district',
    id: 'OH-school_district',
    state: 'OH',
    name: 'Ohio school district income tax',
    form: 'Ohio SD 100',
    filedWith: 'own_return',
    localities: [],
    schoolDistricts: { list: ohSchoolDistricts, pattern: /^\d{4}$/, label: 'Ohio school district where you lived on December 31 (name or four-digit SD number)' },
    years: OH_SD_YEARS,
    tables: [OH_SD_TABLE],
    applies(ctx) {
        const sr = ctx.stateReturn;
        if (!sr || sr.supported === false || sr.engine !== 'module')
            return false;
        const withheld = sdWithheld(ctx).amount;
        const res = ctx.residence;
        if (!res.periods.length)
            return withheld > 0;
        const status = sr.residentStatus === 'resident' ? 'resident' : 'part_year';
        if (districtUnanswered(res)) {
            return { notFigured: 'Choose the Ohio school district you lived in (Primary State panel, and each Ohio residency period), so the school district income tax (Form SD 100) can be figured. Until then no school district tax is counted.', withheld, residentStatus: status };
        }
        const known = ohSchoolDistricts();
        if (known.length && res.periods.some(p => !known.some(d => d.code === p.schoolDistrict))) {
            return { notFigured: 'Every Ohio resident lives in one of Ohio\'s school districts: choose yours from the list (by name or four-digit SD number), so the school district income tax (Form SD 100) can be figured.', withheld, residentStatus: status };
        }
        if (!known.length)
            return true; // table not loaded: the engine says so
        const taxing = districtsLived(ctx).some(d => ohDistrictRate(ctx.year, d.sd));
        return taxing || withheld > 0;
    },
    compute: computeOhSd,
    panels: OH_SD_PANELS,
};
