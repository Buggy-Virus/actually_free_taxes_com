import { dollars, panelRows, pos } from '../state-rules/common.js';
const PDF = 'https://www.tax.ny.gov/pdf';
const MCTMT_YEARS = {
    2024: { sources: [`${PDF}/2024/inc/it201i_2024.pdf`, `${PDF}/2024/inc/it203i_2024.pdf`], threshold: 50000, zone1Rate: 0.006, zone2Rate: 0.0034 },
    2025: { sources: [`${PDF}/2025/inc/it201i_2025.pdf`, `${PDF}/2025/inc/it203i_2025.pdf`], threshold: 50000, zone1Rate: 0.006, zone2Rate: 0.0034 },
    2026: {
        sources: [`${PDF}/2026/it2105i_2026.pdf`, `${PDF}/2025/inc/it201i_2025.pdf`],
        threshold: 150000, zone1Rate: 0.006, zone2Rate: 0.0034,
        provisional: 'The 2026 IT-201 is not published yet: the MCTMT threshold ($150,000 of net earnings allocated to a zone) and the rates (0.60%, 0.34%) are from IT-2105-I (2026); the line method is carried from 2025. Check the 2026 instructions before filing.',
    },
};
function mctmtRows(ctx) {
    return panelRows(ctx, 'ny-mctmt').map(r => ({
        owner: r.owner === 'spouse' ? 'spouse' : 'taxpayer',
        zone1: pos(r.zone1),
        zone2: pos(r.zone2),
    })).filter(r => r.zone1 > 0 || r.zone2 > 0);
}
/** Each spouse's allocated net earnings by zone, and the bases of IT-201 lines 54a and 54b (only amounts over the threshold). */
export function mctmtBases(rows, threshold) {
    const byOwner = {};
    rows.forEach(r => {
        const o = byOwner[r.owner] || (byOwner[r.owner] = { zone1: 0, zone2: 0 });
        o.zone1 += r.zone1;
        o.zone2 += r.zone2;
    });
    const sum = (zone) => Object.values(byOwner).reduce((t, o) => t + (o[zone] > threshold ? dollars(o[zone]) : 0), 0);
    return { zone1: sum('zone1'), zone2: sum('zone2'), byOwner };
}
function computeMctmt(ctx, rules) {
    const sr = ctx.stateReturn;
    const it203 = sr.residentStatus !== 'resident';
    const F = it203 ? { a: '52b', b: '52c', c: '52d', d: '52e', e: '52f' } : { a: '54a', b: '54b', c: '54c', d: '54d', e: '54e' };
    const bases = mctmtBases(mctmtRows(ctx), rules.threshold);
    const lines = {};
    const notes = [];
    Object.entries(bases.byOwner).forEach(([owner, o]) => {
        const p = owner === 'spouse' ? 'SP-' : '';
        lines[`${p}zone1`] = dollars(o.zone1);
        lines[`${p}zone2`] = dollars(o.zone2);
        ['zone1', 'zone2'].forEach(z => {
            if (o[z] > 0 && o[z] <= rules.threshold)
                notes.push(`${owner === 'spouse' ? 'Your spouse\'s' : 'Your'} net earnings allocated to Zone ${z === 'zone1' ? 1 : 2} (${dollars(o[z])}) are not more than $${rules.threshold.toLocaleString('en-US')}: no MCTMT for that zone.`);
        });
    });
    lines[F.a] = bases.zone1;
    lines[F.b] = bases.zone2;
    lines[F.c] = dollars(lines[F.a] * rules.zone1Rate);
    lines[F.d] = dollars(lines[F.b] * rules.zone2Rate);
    lines[F.e] = lines[F.c] + lines[F.d];
    const lbl = (n) => `${it203 ? 'IT-203' : 'IT-201'} line ${n}`;
    const steps = [
        { line: F.a, label: `MCTMT net earnings base, Zone 1 (${lbl(F.a)})`, amount: lines[F.a] },
        { line: F.b, label: `MCTMT net earnings base, Zone 2 (${lbl(F.b)})`, amount: lines[F.b] },
        { line: F.c, label: `MCTMT Zone 1 (${(rules.zone1Rate * 100).toFixed(2)}%)`, amount: lines[F.c] },
        { line: F.d, label: `MCTMT Zone 2 (${(rules.zone2Rate * 100).toFixed(2)}%)`, amount: lines[F.d] },
        { line: F.e, label: `Total MCTMT (${lbl(F.e)})`, amount: lines[F.e] },
    ];
    notes.push('Estimated MCTMT payments are made with your New York State estimated payments (IT-2105) and counted on the State return (IT-201 line 75, IT-203 line 65); no credit reduces the MCTMT.');
    if (rules.provisional)
        notes.push(rules.provisional);
    return {
        // Not tied to a place of residence: the zones are where the business is carried on.
        locality: '',
        localityName: '',
        residentStatus: sr.residentStatus === 'resident' ? 'resident' : sr.residentStatus === 'part_year' ? 'part_year' : 'non_resident',
        base: { label: 'Net earnings from self-employment allocated to the MCTD (over the threshold)', amount: lines[F.a] + lines[F.b] },
        taxBeforeCredits: lines[F.e],
        credits: [],
        otherTaxes: [],
        payments: [],
        lines,
        steps,
        notes,
    };
}
const MCTMT_PANELS = [
    {
        key: 'ny-mctmt', section: 'other-income', title: 'MCTMT (self-employment in the MCTD)',
        officialTitle: 'IT-201 lines 54a-54b; IT-203 lines 52b-52c',
        shortExplanation: 'Self-employed in New York City or Dutchess, Nassau, Orange, Putnam, Rockland, Suffolk or Westchester: one row per business or partnership, with the net earnings from self-employment allocated to each zone (all of it if the business is only in that zone; Form IT-203-A or the partnership\'s IT-204-IP share otherwise).',
        ratingKey: 'credits-other-dependents', size: 'lg', repeatable: true, addLabel: 'Add a business or partnership',
        fields: [
            { key: 'owner', label: 'Whose earnings', kind: 'select', options: [['taxpayer', 'You'], ['spouse', 'Spouse']] },
            { key: 'source', label: 'Business or partnership', kind: 'text' },
            { key: 'zone1', label: 'Net earnings allocated to Zone 1 (New York City)', kind: 'money' },
            { key: 'zone2', label: 'Net earnings allocated to Zone 2 (Dutchess, Nassau, Orange, Putnam, Rockland, Suffolk, Westchester)', kind: 'money' },
        ],
    },
];
export const NY_MCTMT = {
    regime: 'NY.mctmt',
    id: 'NY-mctmt',
    state: 'NY',
    name: 'Metropolitan commuter transportation mobility tax (MCTMT)',
    form: 'IT-201 lines 54a-54e; IT-203 lines 52b-52f',
    filedWith: 'state_return',
    localities: [],
    years: MCTMT_YEARS,
    applies(ctx) {
        const sr = ctx.stateReturn;
        if (!sr || sr.supported === false || sr.engine !== 'module')
            return false;
        return mctmtRows(ctx).length > 0;
    },
    compute: computeMctmt,
    panels: MCTMT_PANELS,
};
