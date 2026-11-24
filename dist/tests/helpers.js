/**
 * Defaults: tax year 2025, single, resident of Texas (no state income tax), no income.
 * The resident state is set on purpose: when it is empty the engine falls back to the first W-2
 * state line, and then to California.
 */
export function defaultState() {
    return {
        year: 2025,
        filingStatus: 'single',
        residentState: 'TX',
        w2s: [],
        otherIncome: { interest: 0 },
        adjustments: { studentLoan: 0, ira: 0, hsa: 0 },
        dependents: { childrenCount: 0 },
        showAllArrows: false,
    };
}
/** A W-2 state line. Defaults: no wages, no withholding, no locality. */
export function makeStateLine(o = {}, index = 0) {
    return {
        id: index,
        state: 'TX',
        stateId: '',
        stateWages: 0,
        stateTaxWithheld: 0,
        localWages: 0,
        localTaxWithheld: 0,
        localityName: '',
        ...o,
    };
}
/**
 * A W-2. Boxes 3 and 5 default to box 1 (no pre-tax deferrals); withholding boxes default to 0.
 * Give box 3 explicitly when wages are above the Social Security wage base.
 */
export function makeW2(o = {}, index = 0) {
    const box1 = o.box1 ?? 0;
    const { states, ...rest } = o;
    return {
        id: index,
        employer: `Employer ${index + 1}`,
        ein: '00-0000000',
        box1,
        box2: 0,
        box3: box1,
        box4: 0,
        box5: box1,
        box6: 0,
        ...rest,
        states: (states || []).map((s, i) => makeStateLine(s, i)),
    };
}
const isPlainObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
function deepMerge(base, over) {
    const out = { ...base };
    for (const [k, v] of Object.entries(over)) {
        if (v === undefined)
            continue;
        out[k] = isPlainObject(v) && isPlainObject(base[k]) ? deepMerge(base[k], v) : v;
    }
    return out;
}
/** A complete TaxAppState: the defaults with `overrides` merged over them. */
export function makeState(overrides = {}) {
    const { w2s, ...rest } = overrides;
    const merged = deepMerge(defaultState(), rest);
    if (w2s)
        merged.w2s = w2s.map((w, i) => makeW2(w, i));
    return merged;
}
