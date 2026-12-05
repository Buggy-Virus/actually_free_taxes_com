/**
 * WP-L2: in a state with several local regimes, every W-2 box 19 amount is claimed by exactly one of them.
 *
 * A state with local modules gets no box 19 passthrough on its state return, so its modules together must count each
 * box 19 amount once: as a withholding payment on a figured local return, or named in a not-figured one. W-2 box 20
 * only says which local tax a box 19 amount paid. Each scenario lists the box 19 amounts and checks that the local
 * returns' withholding adds up to them, that no return counts another regime's amount, and that the state return no
 * longer copies box 19.
 */
import assert from 'assert';
import { calculateTaxes } from '../tax-engine.js';
import { loadAllLocalTables } from '../local-rules/tables.js';
import { makeState } from './helpers.js';
/** One W-2 with several state lines of `state`, one per box 19 amount (box 16 on the first only). */
function w2With(state, wages, lines, owner) {
    return {
        box1: wages,
        ...(owner ? { owner } : {}),
        states: lines.map((l, i) => ({ state, stateWages: i === 0 ? wages : 0, stateTaxWithheld: 0, localWages: wages, localTaxWithheld: l.localTaxWithheld, localityName: l.localityName })),
    };
}
const panel = (state, itemKey, rows, id) => ({ id, state, section: 'credits', itemKey, amount: 0, rows });
/** The local returns of `state` and the box 19 each one counts as withholding. */
function claimsOf(res, state) {
    const out = {};
    res.localReturnsCalc.filter(l => l.state === state).forEach((l) => { out[l.id] = l.withholding; });
    return out;
}
function checkClaims(label, overrides, state, expected) {
    const res = calculateTaxes(makeState(overrides));
    const claims = claimsOf(res, state);
    const box19 = (overrides.w2s || []).reduce((s, w) => s + (w.states || []).filter(x => x.state === state).reduce((t, x) => t + (Number(x.localTaxWithheld) || 0), 0), 0);
    Object.entries(expected).forEach(([id, amount]) => assert.strictEqual(claims[id] || 0, amount, `${label}: ${id} claims ${claims[id] || 0}, expected ${amount}`));
    const total = Object.values(claims).reduce((s, v) => s + v, 0);
    assert.strictEqual(Math.round(total * 100) / 100, box19, `${label}: local returns claim ${total} of ${box19} box 19`);
    const sr = res.stateReturnsCalc.find(s => s.state === state);
    assert.ok(sr && sr.localTaxLiability === 0, `${label}: the ${state} return no longer copies box 19`);
    console.log(`✓ ${label}: ${Object.entries(claims).map(([id, v]) => `${id} ${v}`).join(', ')} = box 19 ${box19}`);
    return res;
}
async function main() {
    await loadAllLocalTables();
    // ---- Pennsylvania: Act 32 EIT, Philadelphia Wage Tax, local services tax.
    checkClaims('PA, Bethel Park resident working in Philadelphia', {
        year: 2025, residentState: 'PA', residentLocality: '730201',
        w2s: [
            w2With('PA', 70000, [{ localityName: 'PHILADELPHIA', localTaxWithheld: 2401 }, { localityName: 'LST', localTaxWithheld: 52 }]),
            w2With('PA', 10000, [{ localityName: 'BETHEL PARK', localTaxWithheld: 150 }]),
        ],
        statePanels: [panel('PA', 'pa-philadelphia-work', [{ w2: 1, workdays: 250, daysOutside: 0 }], 1)],
    }, 'PA', { 'PA-philadelphia_wage': 2401, 'PA-lst': 52, 'PA-act32_eit': 150 });
    checkClaims('PA, Philadelphia resident', {
        year: 2025, residentState: 'PA', residentLocality: '510101',
        w2s: [w2With('PA', 63000, [{ localityName: 'PHILA', localTaxWithheld: 2360 }, { localityName: 'EMST', localTaxWithheld: 52 }, { localityName: 'UPPER DARBY', localTaxWithheld: 100 }])],
    }, 'PA', { 'PA-philadelphia_wage': 2360, 'PA-lst': 52, 'PA-act32_eit': 100 });
    // Philadelphia withholding of a nonresident who has not said where the W-2's work was: a not-figured return that
    // names the amount, never a silent zero, and nobody else counts it.
    const unanswered = calculateTaxes(makeState({
        year: 2025, residentState: 'PA', residentLocality: '730201',
        w2s: [w2With('PA', 70000, [{ localityName: 'PHILADELPHIA', localTaxWithheld: 2401 }])],
    }));
    const phila = unanswered.localReturnsCalc.find(l => l.id === 'PA-philadelphia_wage');
    assert.strictEqual(phila.supported, false);
    assert.ok((phila.unsupportedReason || '').includes('$2,401'), 'the not-figured Philadelphia return names the withholding');
    assert.strictEqual(unanswered.localReturnsCalc.reduce((s, l) => s + l.withholding, 0), 0);
    console.log('✓ PA: Philadelphia withholding without a work answer is named on a not-figured return');
    // ---- Ohio: municipal tax of the residence city and of work cities (school district tax has its own test cases).
    checkClaims('OH, Kent resident working in Akron with a second job in Kent', {
        year: 2025, residentState: 'OH', residentLocality: '6705',
        w2s: [
            w2With('OH', 60000, [{ localityName: 'AKRON', localTaxWithheld: 1500 }]),
            w2With('OH', 12000, [{ localityName: 'KENT', localTaxWithheld: 270 }]),
        ],
        statePanels: [panel('OH', 'oh-municipal-work', [{ w2: 1, workCity: 'AKRON' }], 1)],
    }, 'OH', { 'OH-municipal_work': 1500, 'OH-municipal': 270 });
    checkClaims('OH, township resident working in Dublin', {
        year: 2025, residentState: 'OH', residentLocality: 'OTHER',
        w2s: [w2With('OH', 80000, [{ localityName: 'DUBLIN', localTaxWithheld: 1600 }])],
    }, 'OH', { 'OH-municipal_work': 1600 });
    // The city lived in not answered: box 19 cannot be split between residence and work cities, so the residence-city
    // return is not figured and names all of it; the work-city return does not count it.
    const ohUnanswered = calculateTaxes(makeState({
        year: 2025, residentState: 'OH',
        w2s: [w2With('OH', 70000, [{ localityName: 'COLUMBUS', localTaxWithheld: 1400 }])],
    }));
    const ohCity = ohUnanswered.localReturnsCalc.find(l => l.id === 'OH-municipal');
    assert.strictEqual(ohCity.supported, false);
    assert.ok((ohCity.unsupportedReason || '').includes('$1,400'), 'the not-figured Ohio municipal return names the withholding');
    assert.ok(!ohUnanswered.localReturnsCalc.some(l => l.id === 'OH-municipal_work'));
    console.log('✓ OH: municipal withholding without a residence city is named on a not-figured return');
    // ---- Michigan: the Detroit return and the other cities' passthrough.
    checkClaims('MI, Detroit resident with a second job in Grand Rapids', {
        year: 2025, residentState: 'MI', residentLocality: 'DETROIT',
        w2s: [
            w2With('MI', 60000, [{ localityName: 'DETROIT', localTaxWithheld: 1400 }]),
            w2With('MI', 20000, [{ localityName: 'GRAND RAPIDS', localTaxWithheld: 150 }]),
        ],
    }, 'MI', { 'MI-detroit': 1400, 'MI-city': 150 });
    checkClaims('MI, Lansing resident working in Detroit', {
        year: 2025, residentState: 'MI', residentLocality: 'OTHER',
        w2s: [w2With('MI', 50000, [{ localityName: 'CITY OF DETROIT', localTaxWithheld: 600 }, { localityName: 'LANSING', localTaxWithheld: 500 }])],
    }, 'MI', { 'MI-detroit': 600, 'MI-city': 500 });
    const miUnanswered = calculateTaxes(makeState({
        year: 2025, residentState: 'MI',
        w2s: [w2With('MI', 60000, [{ localityName: 'DETROIT', localTaxWithheld: 1400 }, { localityName: 'FLINT', localTaxWithheld: 300 }])],
    }));
    const detroit = miUnanswered.localReturnsCalc.find(l => l.id === 'MI-detroit');
    assert.strictEqual(detroit.supported, false);
    assert.ok((detroit.unsupportedReason || '').includes('$1,400'), 'the not-figured Detroit return names the withholding');
    assert.strictEqual(miUnanswered.localReturnsCalc.find(l => l.id === 'MI-city').withholding, 300);
    console.log('✓ MI: Detroit withholding without a city of residence is named on a not-figured return; other cities keep theirs');
    // ---- Kentucky: occupational license taxes (one regime; the employer's withholding is final).
    checkClaims('KY, city, county and school board on one W-2 and Louisville on another', {
        year: 2025, residentState: 'KY',
        w2s: [
            w2With('KY', 60000, [{ localityName: 'BOWLING GREEN', localTaxWithheld: 600 }, { localityName: 'WARREN CO', localTaxWithheld: 300 }, { localityName: 'WARREN CO SCHOOL', localTaxWithheld: 150 }]),
            w2With('KY', 20000, [{ localityName: 'LOUISVILLE METRO', localTaxWithheld: 440 }]),
        ],
        statePanels: [panel('KY', 'ky-occupational-refund', [{ w2: 2, workdays: 200, daysOutside: 20 }], 1)],
    }, 'KY', { 'KY-occupational': 1490 });
    // ---- Missouri (WP-L3): St. Louis earnings tax is figured; Kansas City's box 19 stays a passthrough.
    checkClaims('MO, St. Louis resident with a second job in Kansas City', {
        year: 2025, residentState: 'MO', residentLocality: 'ST_LOUIS',
        w2s: [
            w2With('MO', 60000, [{ localityName: 'ST LOUIS', localTaxWithheld: 600 }]),
            w2With('MO', 20000, [{ localityName: 'KANSAS CITY', localTaxWithheld: 200 }]),
        ],
    }, 'MO', { 'MO-st_louis': 600, 'MO-kansas_city': 200 });
    checkClaims('MO, Illinois resident working in St. Louis (box 20 blank)', {
        year: 2025, residentState: 'IL',
        w2s: [w2With('MO', 52000, [{ localityName: '', localTaxWithheld: 520 }])],
        statePanels: [panel('MO', 'mo-st-louis-work', [{ w2: 1, workdays: 260, daysOutside: 0 }], 1)],
    }, 'MO', { 'MO-st_louis': 520 });
    checkClaims('MO, Kansas City resident (box 20 blank)', {
        year: 2025, residentState: 'MO', residentLocality: 'KANSAS_CITY',
        w2s: [w2With('MO', 50000, [{ localityName: '', localTaxWithheld: 500 }])],
    }, 'MO', { 'MO-kansas_city': 500 });
    // St. Louis withholding of someone who said neither where they live nor that they worked in the city.
    const moUnanswered = calculateTaxes(makeState({
        year: 2025, residentState: 'MO',
        w2s: [w2With('MO', 50000, [{ localityName: 'CITY OF ST. LOUIS', localTaxWithheld: 500 }])],
    }));
    const stl = moUnanswered.localReturnsCalc.find(l => l.id === 'MO-st_louis');
    assert.strictEqual(stl.supported, false);
    assert.ok((stl.unsupportedReason || '').includes('$500'), 'the not-figured St. Louis return names the withholding');
    assert.ok(!moUnanswered.localReturnsCalc.some(l => l.id === 'MO-kansas_city'), 'Kansas City does not claim St. Louis withholding');
    console.log('✓ MO: St. Louis withholding without a residence or work answer is named on a not-figured return');
    // ---- Iowa (WP-L3): the school district and EMS surtax is paid with the state tax; Iowa has no local wage
    // withholding, so the surtax return claims no box 19 and the state return still copies none.
    checkClaims('IA, Ames resident', {
        year: 2025, residentState: 'IA', residentLocality: '85-0225',
        w2s: [{ box1: 50000, states: [{ state: 'IA', stateWages: 50000, stateTaxWithheld: 1500 }] }],
    }, 'IA', { 'IA-surtaxes': 0 });
    // A part-year resident owes the surtax only when living in Iowa on December 31 (IA 1040 "Before You Begin": 9999 for
    // those who moved out, the December 31 district for those who moved in).
    const movedOut = calculateTaxes(makeState({
        year: 2025, residentState: 'MN',
        residencyPeriods: [{ id: 1, state: 'IA', locality: '85-0225', from: '2025-01-01', to: '2025-06-30' }, { id: 2, state: 'MN', from: '2025-07-01', to: '2025-12-31' }],
        w2s: [{ box1: 50000, states: [{ state: 'IA', stateWages: 25000, stateTaxWithheld: 700 }, { state: 'MN', stateWages: 25000, stateTaxWithheld: 900 }] }],
    }));
    assert.ok(!movedOut.localReturnsCalc.some(l => l.id === 'IA-surtaxes'), 'no surtax after moving out of Iowa');
    const movedIn = calculateTaxes(makeState({
        year: 2025, residentState: 'IA', residentLocality: '85-0225',
        residencyPeriods: [{ id: 1, state: 'MN', from: '2025-01-01', to: '2025-06-30' }, { id: 2, state: 'IA', from: '2025-07-01', to: '2025-12-31' }],
        w2s: [{ box1: 50000, states: [{ state: 'IA', stateWages: 25000, stateTaxWithheld: 700 }, { state: 'MN', stateWages: 25000, stateTaxWithheld: 900 }] }],
    }));
    const iaMovedIn = movedIn.localReturnsCalc.find(l => l.id === 'IA-surtaxes');
    assert.ok(iaMovedIn && iaMovedIn.supported && iaMovedIn.residentStatus === 'part_year', 'surtax for a part-year resident who moved in');
    assert.strictEqual(iaMovedIn.lines['19-rate-percent'], 3);
    console.log(`✓ IA: surtax only when living in Iowa on December 31 (moved in: ${iaMovedIn.lines['19']} on line 18 ${iaMovedIn.lines['18']})`);
    // ---- Alabama (WP-L3): city occupational taxes, one regime; the employer's withholding is final.
    checkClaims('AL, Birmingham on one W-2 and Bessemer and Fairfield on another (a nonresident of Alabama)', {
        year: 2025, residentState: 'GA',
        w2s: [
            w2With('AL', 40000, [{ localityName: 'BIRMINGHAM', localTaxWithheld: 400 }]),
            w2With('AL', 20000, [{ localityName: 'BESSEMER', localTaxWithheld: 150 }, { localityName: 'FAIRFIELD', localTaxWithheld: 50 }]),
        ],
    }, 'AL', { 'AL-occupational': 600 });
    // ---- Oregon (WP-L3): Metro SHS (box 20 METRO), Multnomah County PFA (MULT), and the statewide transit tax and any
    // other name (passthrough).
    checkClaims('OR, Portland resident with Metro, Multnomah and statewide transit tax withheld', {
        year: 2025, residentState: 'OR', residentLocality: 'PORTLAND_MULTNOMAH',
        w2s: [
            w2With('OR', 300000, [{ localityName: 'METRO', localTaxWithheld: 1500 }, { localityName: 'MULT', localTaxWithheld: 2500 }, { localityName: 'OR STT', localTaxWithheld: 300 }]),
            w2With('OR', 20000, [{ localityName: 'STT', localTaxWithheld: 20 }], 'taxpayer'),
        ],
    }, 'OR', { 'OR-metro_shs': 1500, 'OR-multnomah_pfa': 2500, 'OR-transit_withholding': 320 });
    checkClaims('OR, Washington resident working in Portland', {
        year: 2025, residentState: 'WA',
        w2s: [w2With('OR', 180000, [{ localityName: 'METRO SHS', localTaxWithheld: 550 }, { localityName: 'MULTCO PFA', localTaxWithheld: 825 }])],
    }, 'OR', { 'OR-metro_shs': 550, 'OR-multnomah_pfa': 825 });
    const orUnanswered = calculateTaxes(makeState({
        year: 2025, residentState: 'OR',
        w2s: [w2With('OR', 150000, [{ localityName: 'METRO', localTaxWithheld: 250 }])],
    }));
    const shs = orUnanswered.localReturnsCalc.find(l => l.id === 'OR-metro_shs');
    assert.strictEqual(shs.supported, false);
    assert.ok((shs.unsupportedReason || '').includes('$250'), 'the not-figured Metro return names the withholding');
    assert.ok(!orUnanswered.localReturnsCalc.some(l => l.id === 'OR-transit_withholding'), 'the transit passthrough does not claim Metro withholding');
    console.log('✓ OR: Metro withholding without an Oregon locality is named on a not-figured return');
    // ---- Colorado and West Virginia (WP-L3): flat amounts withheld by employers (no city taxes income in either state),
    // one regime each, every box 19 amount claimed whatever box 20 says.
    checkClaims('CO, Wyoming resident working in Denver and Glendale', {
        year: 2025, residentState: 'WY',
        w2s: [
            w2With('CO', 50000, [{ localityName: 'DENVER', localTaxWithheld: 69 }]),
            w2With('CO', 10000, [{ localityName: '', localTaxWithheld: 30 }]),
        ],
    }, 'CO', { 'CO-occupational_privilege': 99 });
    checkClaims('WV, Charleston and Huntington on one W-2 each', {
        year: 2025, residentState: 'WV',
        w2s: [
            w2With('WV', 40000, [{ localityName: 'CHARLESTON', localTaxWithheld: 156 }]),
            w2With('WV', 20000, [{ localityName: 'HUNTINGTON', localTaxWithheld: 78 }]),
        ],
    }, 'WV', { 'WV-city_service_fee': 234 });
    console.log('\nLocal withholding claims checked.');
}
main().catch(e => { console.error(e); process.exit(1); });
