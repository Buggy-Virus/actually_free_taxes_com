import { num, r2 } from '../state-rules/common.js';
import { isLstDoc, PA_EIT_TABLE, paPsd } from './pa-act32-eit.js';
import { getLocalTable } from './tables.js';
export const PA_LST_TABLE = 'pa-lst-rates';
const LST_PAGE = 'https://dced.pa.gov/local-government/local-income-tax-information/local-services-tax/';
const REFUND_APPLICATION = 'https://dced.pa.gov/download/lstrefundapplication-2-pdf/?wpdmdl=56758';
const REGISTER = 'https://apps.dced.pa.gov/munstats-public/ReportInformation2.aspx?report=EitWithCollector_Dyn_Excel&type=O';
/** The yearly limit of Act 7 across all employers and places. */
const YEARLY_LIMIT = 52;
/** A combined rate above this is collected per payroll period and carries the mandatory low-income exemption. */
const LUMP_SUM_MAXIMUM = 10;
const MANDATORY_LOW_INCOME_EXEMPTION = 12000;
const PA_LST_YEARS = {
    2024: { sources: [LST_PAGE, REFUND_APPLICATION], register: false },
    2025: { sources: [LST_PAGE, REFUND_APPLICATION, REGISTER], register: true },
    2026: { sources: [LST_PAGE, REFUND_APPLICATION, REGISTER], register: true },
};
const NO_LST = { municipal: 0, schoolDistrict: 0, municipalExemption: 0, schoolDistrictExemption: 0 };
let parsedRegisters = null;
function parsePlace(values) {
    const [municipal, schoolDistrict, municipalExemption, schoolDistrictExemption] = values.split('/').map(Number);
    return { municipal, schoolDistrict, municipalExemption, schoolDistrictExemption };
}
/** The register of a year (PSD code to LST), or null when the year is not in the table. */
function registerOf(year) {
    const table = getLocalTable(PA_LST_TABLE);
    if (!table)
        return null;
    if (!parsedRegisters || parsedRegisters.data !== table.data)
        parsedRegisters = { data: table.data, years: new Map() };
    const cached = parsedRegisters.years.get(year);
    if (cached)
        return cached;
    const entry = table.data.years[year];
    if (!entry)
        return null;
    let register;
    if (entry.groups) {
        register = new Map();
        entry.groups.split('|').forEach(group => {
            const [values, codes] = group.split(':');
            const place = parsePlace(values);
            codes.split(',').forEach(code => register.set(code, place));
        });
    }
    else {
        const base = registerOf(entry.baseYear);
        if (!base)
            return null;
        register = new Map(base);
        (entry.changes || '').split('|').filter(Boolean).forEach(change => {
            const [code, values] = change.split(':');
            register.set(code, parsePlace(values));
        });
    }
    parsedRegisters.years.set(year, register);
    return register;
}
/** The LST of a PSD code in a year's register (no LST: zeros), or null when the year or the code is not known. */
export function paLstOf(year, psd) {
    const register = registerOf(year);
    if (!register || !paPsd(psd))
        return null;
    return register.get(psd) || NO_LST;
}
const panelRows = (ctx, key) => ctx.panels.find(p => p.itemKey === key)?.rows || [];
const entered = (v) => v !== undefined && v !== null && String(v).trim() !== '';
const digits = (v) => String(v ?? '').replace(/\D/g, '');
const money = (amount) => `$${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const ownerOf = (w) => w.owner === 'spouse' ? 'spouse' : 'taxpayer';
const peopleOf = (ctx) => ctx.input.filingStatus === 'married_joint' ? ['taxpayer', 'spouse'] : ['taxpayer'];
const personPrefix = (who) => who === 'taxpayer' ? 'A' : 'B';
/** Earned income of a W-2 for the exemption: Pennsylvania compensation (box 16), else box 1. */
function earningsOf(w) {
    const paWages = (w.states || []).filter(s => s.state === 'PA').reduce((max, s) => Math.max(max, num(s.stateWages)), 0);
    return paWages > 0 ? paWages : Math.max(0, num(w.box1));
}
/** The LST withheld on a W-2 (its box 19 amounts whose box 20 names the LST). */
function lstDocsOf(ctx, w2Index) {
    return ctx.documents.filter(d => d.kind === 'W-2' && d.ref === w2Index && d.localTaxWithheld > 0 && isLstDoc(d));
}
/** The person's jobs: W-2s with LST withheld or a work-place row. */
function jobsOf(ctx) {
    const lstRows = panelRows(ctx, 'pa-lst-work');
    const eitRows = panelRows(ctx, 'pa-eit-work');
    const jobs = [];
    (ctx.input.w2s || []).forEach((w, w2Index) => {
        const row = lstRows.find(r => Number(r.w2) === w2Index + 1);
        const docs = lstDocsOf(ctx, w2Index);
        if (!row && !docs.length)
            return;
        const eitRow = eitRows.find(r => Number(r.w2) === w2Index + 1 && entered(r.workPsd));
        const place = digits(row && entered(row.workPsd) ? row.workPsd : eitRow?.workPsd);
        jobs.push({
            w2Index, owner: ownerOf(w), row: row || {}, place, earnings: earningsOf(w),
            withheld: r2(docs.reduce((s, d) => s + d.localTaxWithheld, 0)), sourceIds: docs.map(d => d.sourceId),
        });
    });
    return jobs;
}
/** The place's LST for the job: the entered yearly amount, else the register's; null when neither is known. */
function placeLstOf(ctx, rules, job) {
    if (entered(job.row.totalLst)) {
        const total = Math.max(0, num(job.row.totalLst));
        return { municipal: total, schoolDistrict: 0, municipalExemption: total > LUMP_SUM_MAXIMUM ? MANDATORY_LOW_INCOME_EXEMPTION : 0, schoolDistrictExemption: 0 };
    }
    if (!job.place || !rules.register)
        return null;
    return paLstOf(ctx.year, job.place);
}
const monthOf = (v, fallback) => {
    const m = Math.round(num(v));
    return m >= 1 && m <= 12 ? m : fallback;
};
function computePaLst(ctx, rules) {
    const lines = {};
    const steps = [];
    const notes = [];
    const options = panelRows(ctx, 'pa-lst')[0] || {};
    const jobs = jobsOf(ctx);
    const sourceIds = [];
    let totalTax = 0;
    let totalWithheld = 0;
    peopleOf(ctx).forEach(who => {
        const prefix = personPrefix(who);
        const mine = jobs.filter(j => j.owner === who);
        if (!mine.length)
            return;
        const key = (line) => `${prefix}-${line}`;
        const whoName = who === 'taxpayer' ? 'You' : 'Your spouse';
        const withheld = r2(mine.reduce((s, j) => s + j.withheld, 0));
        mine.forEach(j => sourceIds.push(...j.sourceIds));
        const exempt = !!options[who === 'taxpayer' ? 'militaryExempt' : 'spouseMilitaryExempt'];
        // Earnings in each municipality and school district, for the low-income exemptions.
        const inMunicipality = new Map();
        const inSchoolDistrict = new Map();
        mine.forEach(j => {
            const psd = paPsd(j.place);
            if (!psd || j.row.notPrincipal)
                return;
            inMunicipality.set(psd.municipality, (inMunicipality.get(psd.municipality) || 0) + j.earnings);
            inSchoolDistrict.set(psd.schoolDistrict, (inSchoolDistrict.get(psd.schoolDistrict) || 0) + j.earnings);
        });
        let figured = 0;
        let limit = YEARLY_LIMIT;
        mine.forEach((j, n) => {
            const label = `W-2 ${j.w2Index + 1}${j.place ? ` (work place PSD ${j.place}${paPsd(j.place) ? `, ${paPsd(j.place).name}` : ''})` : ''}`;
            let owed = 0;
            if (exempt) {
                owed = 0;
            }
            else if (j.row.notPrincipal) {
                notes.push(`${label}: not the principal employment in its months, so it owes no LST (a person pays at one place per payroll period).`);
            }
            else {
                const place = placeLstOf(ctx, rules, j);
                if (!place) {
                    owed = j.withheld;
                    notes.push(j.place && rules.register
                        ? `${label}: PSD ${j.place} is not in the DCED register, so the ${money(j.withheld)} withheld is taken as its LST.`
                        : `${label}: ${!rules.register && j.place ? `enter the work place's ${ctx.year} LST (the ${ctx.year} register is not in the app)` : 'enter the PSD code of the work place'} in "Pennsylvania local services tax: work places" to check the low-income exemption; until then the ${money(j.withheld)} withheld is taken as its LST.`);
                }
                else {
                    const combined = place.municipal + place.schoolDistrict;
                    limit = Math.max(limit, combined);
                    const psd = paPsd(j.place);
                    const municipalEarnings = psd ? inMunicipality.get(psd.municipality) || 0 : j.earnings;
                    const districtEarnings = psd ? inSchoolDistrict.get(psd.schoolDistrict) || 0 : j.earnings;
                    let charged = combined;
                    if (place.municipal > 0 && municipalEarnings < place.municipalExemption) {
                        charged -= place.municipal;
                        notes.push(`${label}: earnings in the municipality (${money(municipalEarnings)}) are under its LST exemption of ${money(place.municipalExemption)}, so its ${money(place.municipal)} is not owed.`);
                    }
                    if (place.schoolDistrict > 0 && districtEarnings < place.schoolDistrictExemption) {
                        charged -= place.schoolDistrict;
                        notes.push(`${label}: earnings in the school district (${money(districtEarnings)}) are under its LST exemption of ${money(place.schoolDistrictExemption)}, so its ${money(place.schoolDistrict)} is not owed.`);
                    }
                    if (combined <= LUMP_SUM_MAXIMUM) {
                        owed = charged;
                    }
                    else {
                        const first = monthOf(j.row.firstMonth, 1);
                        const last = Math.max(first, monthOf(j.row.lastMonth, 12));
                        const months = last - first + 1;
                        const periodsPerYear = Math.round(num(j.row.payPeriodsPerYear));
                        if (periodsPerYear > 0) {
                            const perPeriod = Math.floor(charged / periodsPerYear * 100 + 1e-9) / 100;
                            owed = r2(perPeriod * Math.round(periodsPerYear * months / 12));
                        }
                        else {
                            owed = r2(charged * months / 12);
                            // The employer rounds each period's share down to the cent ($4.33 a month of $52): withholding up to $1
                            // under the prorated amount is that rounding, and nothing more is owed.
                            if (charged > 0 && j.withheld < owed && j.withheld > owed - 1) {
                                notes.push(`${label}: ${money(j.withheld)} withheld is ${money(owed)} less the employer's rounding of each pay period's share down to the cent, so it is the LST owed.`);
                                owed = j.withheld;
                            }
                        }
                    }
                }
            }
            lines[key(`job${n + 1}`)] = owed;
            steps.push({ line: key(`job${n + 1}`), label: `${whoName}: LST of ${label}`, amount: owed, sourceIds: j.sourceIds });
            figured = r2(figured + owed);
        });
        if (exempt)
            notes.push(`${whoName}: exempt from the LST (reservist called to active duty, or 100% disabled veteran).`);
        lines[key('1')] = figured;
        lines[key('2')] = limit;
        lines[key('3')] = Math.min(figured, limit);
        lines[key('4')] = withheld;
        steps.push({ line: key('1'), label: `${whoName}: LST of every job`, amount: figured });
        if (figured > limit) {
            steps.push({ line: key('2'), label: `${whoName}: yearly limit for all employers and places`, amount: limit });
            notes.push(`${whoName}: the LST of all jobs (${money(figured)}) is more than the yearly limit of ${money(limit)}, so ${money(limit)} is owed.`);
        }
        steps.push({ line: key('3'), label: `${whoName}: LST for the year`, amount: lines[key('3')] });
        steps.push({ line: key('4'), label: `${whoName}: LST withheld (W-2 box 19)`, amount: withheld });
        totalTax = r2(totalTax + lines[key('3')]);
        totalWithheld = r2(totalWithheld + withheld);
    });
    lines['tax'] = totalTax;
    lines['withheld'] = totalWithheld;
    const refund = r2(totalWithheld - totalTax);
    if (refund > 0) {
        notes.push(`Refund of ${money(refund)}: file the DCED Application for Refund from Local Services Tax, with a list of every employer, with the tax office of each place that collected too much. A place need not refund $1 or less.`);
    }
    else if (refund < 0) {
        notes.push(`${money(-refund)} of LST was not withheld: it is owed to the place's tax office (self-employed people and employers who did not withhold pay it there).`);
    }
    return {
        locality: Array.from(new Set(jobs.map(j => j.place).filter(Boolean))).join(','),
        localityName: Array.from(new Set(jobs.map(j => paPsd(j.place)?.name).filter(Boolean))).join('; '),
        residentStatus: ctx.stateReturn?.residentStatus === 'non_resident' ? 'non_resident' : ctx.stateReturn?.residentStatus === 'part_year' ? 'part_year' : 'resident',
        base: { label: 'Local services tax of the work places', amount: totalTax },
        taxBeforeCredits: totalTax,
        credits: [],
        otherTaxes: [],
        payments: totalWithheld > 0 ? [{ id: 'withholding', line: 'box 19', label: 'Local services tax withheld (W-2 box 19)', amount: totalWithheld, sourceIds }] : [],
        lines,
        steps,
        notes,
    };
}
const PA_LST_PANELS = [
    {
        key: 'pa-lst-work', section: 'credits', title: 'Pennsylvania local services tax: work places',
        officialTitle: 'Application for Refund from Local Services Tax: employment information',
        shortExplanation: 'One row per W-2 (1 for the first W-2): the PSD code of the work place (blank: the one in "where you worked"), the first and last month you worked there (blank: all year), and the pay periods per year if you know them. Tick the box for a second job whose employer was not your principal one in those months. For 2024, enter the place\'s yearly LST.',
        ratingKey: 'credits-other-dependents', size: 'lg', repeatable: true, addLabel: 'Add a work place',
        fields: [
            { key: 'w2', label: 'W-2 number (1 = first W-2)', kind: 'number' },
            { key: 'workPsd', label: 'PSD code of the work place', kind: 'text' },
            { key: 'firstMonth', label: 'First month worked there (1-12)', kind: 'number' },
            { key: 'lastMonth', label: 'Last month worked there (1-12)', kind: 'number' },
            { key: 'payPeriodsPerYear', label: 'Pay periods per year (52 weekly, 26 every two weeks, 24, 12)', kind: 'number' },
            { key: 'totalLst', label: 'The place\'s yearly LST, if not in the register (2024)', kind: 'money' },
            { key: 'notPrincipal', label: 'Not my principal employment in these months (another employer withheld the LST)', kind: 'check' },
        ],
    },
    {
        key: 'pa-lst', section: 'credits', title: 'Pennsylvania local services tax: exemptions',
        officialTitle: 'Application for Refund from Local Services Tax, reasons 5 and 6',
        shortExplanation: 'Members of a reserve component called to active duty, and veterans with a 100% service-connected disability, owe no LST.',
        ratingKey: 'credits-other-dependents', size: 'sm',
        fields: [
            { key: 'militaryExempt', label: 'You: reservist called to active duty, or 100% disabled veteran', kind: 'check' },
            { key: 'spouseMilitaryExempt', label: 'Spouse: reservist called to active duty, or 100% disabled veteran', kind: 'check' },
        ],
    },
];
export const PA_LST = {
    regime: 'PA.lst',
    id: 'PA-lst',
    state: 'PA',
    name: 'Pennsylvania local services tax',
    form: 'Application for Refund from Local Services Tax (DCED; filed with the work place\'s tax office)',
    filedWith: 'own_return',
    localities: [],
    years: PA_LST_YEARS,
    tables: [PA_EIT_TABLE, PA_LST_TABLE],
    applies(ctx) {
        const sr = ctx.stateReturn;
        if (!sr || sr.supported === false || sr.engine !== 'module')
            return false;
        return jobsOf(ctx).some(j => j.withheld > 0 || entered(j.row.workPsd) || entered(j.row.totalLst));
    },
    compute: computePaLst,
    panels: PA_LST_PANELS,
};
