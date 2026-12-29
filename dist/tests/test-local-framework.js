/**
 * Local framework (WP-L1) checks that are not tax cases: the registry, who owes a local tax (from the residency inputs,
 * never W-2 box 20), year support, rate tables loaded on demand, credit ordering, the refund or balance due of a local
 * return, the summary counting each local return once, and the box 19 passthrough of states with no local module.
 * WP-L2: school districts as a second answer of residence, locality codes kept by their form before a table loads, "Name
 * (code)" answers of the searchable inputs, and the passthrough module of a regime not figured yet.
 *
 * The checks use a test-only regime ("Testville", in Arizona, a state with no local income tax), registered only while
 * they run, never a real one. Tax results of the real regimes are cases in coverage/cases/local/XX.json.
 */
import assert from 'assert';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { calculateTaxes, SUPPORTED_TAX_YEARS } from '../tax-engine.js';
import { STATE_MODULES } from '../state-rules/index.js';
import { localWithholding } from '../state-rules/common.js';
import { localModules, localitiesOf, registerLocalModule, schoolDistrictsOf, unregisterLocalModule } from '../local-rules/index.js';
import { passthroughModule } from '../local-rules/passthrough.js';
import { buildLocalCalcBlocks } from '../local-rules/engine.js';
import { resolveLocality } from '../local-rules/residence.js';
import { forgetLocalTable, getLocalTable, loadLocalTables, provideLocalTable, registerLocalTable } from '../local-rules/tables.js';
import { loadAllRateTables } from '../rate-tables.js';
import { getStateCatalogEntry, getStateCatalogForSection } from '../state-panel-catalog.js';
import { makeState } from './helpers.js';
function findRoot() {
    let dir = path.dirname(fileURLToPath(import.meta.url));
    for (;;) {
        if (fs.existsSync(path.join(dir, 'coverage', 'local', 'universe.json')))
            return dir;
        const up = path.dirname(dir);
        if (up === dir)
            throw new Error('coverage/local/universe.json not found');
        dir = up;
    }
}
async function main() {
    await loadAllRateTables();
    // 1. Every registered module: a regime of the universe, an id without dots, years only from SUPPORTED_TAX_YEARS,
    // panel keys unique (with the state modules' too) and prefixed with the state code.
    const universe = JSON.parse(fs.readFileSync(path.join(findRoot(), 'coverage', 'local', 'universe.json'), 'utf8').replace(/^﻿/, ''));
    const regimes = new Set(universe.regimes.map((r) => r.id));
    const panelKeys = new Set();
    Object.values(STATE_MODULES).forEach(m => m.panels.forEach(p => panelKeys.add(p.key)));
    const ids = new Set();
    for (const m of localModules()) {
        assert.ok(regimes.has(m.regime), `${m.id}: regime ${m.regime} is not in coverage/local/universe.json`);
        assert.ok(!m.id.includes('.'), `${m.id}: a local return id must have no dots (test paths split on them)`);
        assert.strictEqual(m.regime.split('.')[0], m.state, `${m.id}: regime and state disagree`);
        assert.ok(!ids.has(m.id), `local module id ${m.id} is used twice`);
        ids.add(m.id);
        for (const y of Object.keys(m.years))
            assert.ok(SUPPORTED_TAX_YEARS.includes(Number(y)), `${m.id}: year ${y} is not a supported tax year`);
        for (const p of m.panels) {
            assert.ok(p.key.startsWith(m.state.toLowerCase() + '-'), `${m.id}: panel key ${p.key} must start with "${m.state.toLowerCase()}-"`);
            if (localModules().filter(o => o.panels.some(q => q.key === p.key)).length === 1) {
                assert.ok(!panelKeys.has(p.key), `panel key ${p.key} is used twice`);
                panelKeys.add(p.key);
            }
        }
        for (const t of m.tables || [])
            assert.ok(getLocalTable(t), `${m.id}: rate table ${t} did not load`);
    }
    console.log(`✓ Local modules registered: ${localModules().map(m => m.id).join(', ') || 'none'} (regimes in the universe, ids without dots, panels unique)`);
    // The test-only regime: 1% of federal AGI times the share of the year lived in Testville, from a rate table; a $30
    // nonrefundable credit and a $10 refundable credit; Testville tax withheld in W-2 box 19 is the payment.
    const TABLE_ID = 'az-testville-rates';
    const testville = {
        regime: 'AZ.testville',
        id: 'AZ-testville',
        state: 'AZ',
        name: 'Testville city tax',
        form: 'Form TV-1',
        filedWith: 'state_return',
        localities: [{ code: 'TESTVILLE', name: 'Testville', aliases: ['Test City'] }],
        years: { 2025: { sources: [], credit: 30 }, 2026: { sources: [], credit: 30, carriedFrom: 2025 } },
        tables: [TABLE_ID],
        applies(ctx) {
            const withheld = ctx.documents.reduce((s, d) => s + d.localTaxWithheld, 0);
            if (ctx.residence.periods.some(p => p.locality === 'TESTVILLE'))
                return true;
            if (ctx.residence.periods.some(p => p.locality === null) && withheld > 0) {
                return { notFigured: 'Choose the city you lived in, so the app knows whether Testville tax applies.', withheld };
            }
            return false;
        },
        compute(ctx, rules) {
            const rate = getLocalTable(TABLE_ID).data.rate;
            const days = ctx.residence.periods.filter(p => p.locality === 'TESTVILLE').reduce((s, p) => s + p.days, 0);
            const agi = Number(ctx.federal.agiCalc.result) || 0;
            const base = Math.round(agi * days / ctx.residence.yearDays);
            const tax = Math.round(base * rate);
            const withheld = ctx.documents.reduce((s, d) => s + d.localTaxWithheld, 0);
            return {
                locality: 'TESTVILLE', localityName: 'Testville',
                residentStatus: days === ctx.residence.yearDays ? 'resident' : 'part_year',
                base: { label: 'Testville income', amount: base },
                taxBeforeCredits: tax,
                credits: [
                    { id: 'flat', line: '3', label: 'Flat credit', amount: rules.credit, refundable: false },
                    { id: 'big', line: '4', label: 'Second credit', amount: 1000000, refundable: false },
                    { id: 'refundable', line: '6', label: 'Refundable credit', amount: 10, refundable: true },
                ],
                otherTaxes: [],
                payments: [{ id: 'withholding', line: '7', label: 'Testville tax withheld', amount: withheld }],
                lines: { '1': base, '2': tax }, steps: [{ line: '1', label: 'Testville income', amount: base }, { line: '2', label: 'Tax', amount: tax }],
                notes: [],
            };
        },
        panels: [{ key: 'az-testville-credit', section: 'credits', title: 'Testville credit', officialTitle: 'Form TV-1 credit', shortExplanation: 'Test panel.', ratingKey: 'credits-other-dependents', size: 'sm' }],
    };
    // A second regime that reads the first return (modules run in registry order).
    const follower = {
        regime: 'AZ.follower', id: 'AZ-follower', state: 'AZ', name: 'Follower tax', form: 'Form FW', filedWith: 'own_return',
        localities: [], years: { 2025: { sources: [] } },
        applies: ctx => ctx.localReturns.some(l => l.id === 'AZ-testville' && l.supported),
        compute: ctx => {
            const first = ctx.localReturns.find(l => l.id === 'AZ-testville');
            return {
                locality: '', localityName: '', residentStatus: 'resident', base: { label: 'Testville tax', amount: first.totalTax },
                taxBeforeCredits: Math.round(first.totalTax / 10), credits: [], otherTaxes: [], payments: [], lines: {}, steps: [], notes: [],
            };
        },
        panels: [],
    };
    const run = (o) => calculateTaxes(makeState({ year: 2025, residentState: 'AZ', ...o }));
    const w2 = (local, box20 = '') => [{ box1: 60000, states: [{ state: 'AZ', stateWages: 60000, stateTaxWithheld: 1500, localWages: local ? 60000 : 0, localTaxWithheld: local, localityName: box20 }] }];
    const withTestRegime = async (fn) => {
        assert.ok(!localModules().some(m => m.state === 'AZ'), 'Arizona has no real local module (the test regime lives there)');
        registerLocalModule(testville);
        registerLocalModule(follower);
        registerLocalTable(TABLE_ID, 'AZ', () => Promise.resolve({ id: TABLE_ID, title: 'Testville rates', sources: ['https://example.test/'], retrieved: '2026-12-04', data: { rate: 0.01 } }));
        try {
            await fn();
        }
        finally {
            unregisterLocalModule('AZ-testville');
            unregisterLocalModule('AZ-follower');
            forgetLocalTable(TABLE_ID);
        }
    };
    const before = run({ w2s: w2(0, 'Testville') });
    // 2. A table not loaded yet: the return says so and figures nothing; once loaded (on demand), it is figured.
    await withTestRegime(async () => {
        const notLoaded = run({ residentLocality: 'TESTVILLE', w2s: w2(500) }).localReturnsCalc.find(l => l.id === 'AZ-testville');
        assert.strictEqual(notLoaded.supported, false);
        assert.ok((notLoaded.unsupportedReason || '').includes(TABLE_ID));
        assert.strictEqual(notLoaded.totalPayments, 0, 'withholding of a return not figured is not counted');
        assert.strictEqual(await loadLocalTables([TABLE_ID]), true);
        assert.strictEqual(await loadLocalTables([TABLE_ID]), false, 'a loaded table is not loaded again');
        console.log('✓ A rate table loads on demand; before it is loaded the return is "not figured", never a guessed rate');
        // 3. Who owes it comes from the residency inputs. W-2 box 20 alone ("Testville") makes no return.
        const box20Only = run({ w2s: w2(0, 'Testville') });
        assert.ok(!box20Only.localReturnsCalc.some(l => l.id === 'AZ-testville'), 'box 20 alone decides nothing');
        assert.strictEqual(box20Only.unifiedSummaryCalc.grandTotalNet, before.unifiedSummaryCalc.grandTotalNet);
        const other = run({ residentLocality: 'OTHER', w2s: w2(0) });
        assert.ok(!other.localReturnsCalc.length, 'a resident of another place owes nothing');
        assert.strictEqual(resolveLocality('test city', localitiesOf('AZ')), 'TESTVILLE');
        assert.strictEqual(resolveLocality('  testville ', localitiesOf('AZ')), 'TESTVILLE');
        assert.strictEqual(resolveLocality('Phoenix', localitiesOf('AZ')), 'OTHER');
        assert.strictEqual(resolveLocality('', localitiesOf('AZ')), null);
        console.log('✓ The local tax follows the residency inputs (locality codes, names and other names), never W-2 box 20');
        // 4. A full-year resident: tax 1% x 60,000 = 600; credits 30, then the 1,000,000 credit limited to 570; refundable 10;
        // withholding 500. Total tax 0, payments 510, refund 510. The follower reads the return before it (0 / 10 = 0).
        const full = run({ residentLocality: 'TESTVILLE', w2s: w2(500) });
        const tv = full.localReturnsCalc.find(l => l.id === 'AZ-testville');
        assert.strictEqual(tv.supported, true);
        assert.strictEqual(tv.residentStatus, 'resident');
        assert.strictEqual(tv.taxBeforeCredits, 600);
        assert.deepStrictEqual(tv.credits.map(c => c.allowed), [30, 570, 10]);
        assert.strictEqual(tv.totalTax, 0);
        assert.strictEqual(tv.withholding, 500);
        assert.strictEqual(tv.totalPayments, 510);
        assert.strictEqual(tv.refund, 510);
        assert.strictEqual(tv.isRefund, true);
        assert.ok(full.localReturnsCalc.some(l => l.id === 'AZ-follower' && l.supported), 'the second module saw the first return');
        console.log('✓ Credits limited to the tax in order; refundable credits and withholding give a refund');
        // 5. A part-year local resident: Testville January 1 - June 30 (181 days, typed as another name of the city),
        // elsewhere in Arizona after. The base is AGI times 181 / 365.
        const py = run({
            residentLocality: 'OTHER', w2s: w2(0),
            residencyPeriods: [{ id: 1, state: 'AZ', locality: 'Test City', from: '2025-01-01', to: '2025-06-30' }, { id: 2, state: 'AZ', locality: 'OTHER', from: '2025-07-01', to: '2025-12-31' }],
        });
        const pyTv = py.localReturnsCalc.find(l => l.id === 'AZ-testville');
        assert.strictEqual(pyTv.residentStatus, 'part_year');
        assert.strictEqual(pyTv.base.amount, Math.round((Number(py.agiCalc.result) || 0) * 181 / 365));
        assert.strictEqual(py.stateReturnsCalc.find(r => r.state === 'AZ').residentStatus, 'resident', 'two periods in one state are still a full-year state resident');
        console.log('✓ A move within the state: full-year state resident, part-year local resident by days');
        // 6. Owed: a local return whose payments are below its tax (100 - 40 = 60 owed).
        const owedModule = {
            ...follower, id: 'AZ-owed', regime: 'AZ.owed', applies: () => true,
            compute: () => ({ locality: '', localityName: '', residentStatus: 'resident', base: { label: 'x', amount: 1000 }, taxBeforeCredits: 100, credits: [], otherTaxes: [], payments: [{ id: 'withholding', label: 'W', amount: 40 }], lines: {}, steps: [], notes: [] }),
        };
        registerLocalModule(owedModule);
        try {
            const owed = run({ residentLocality: 'TESTVILLE', w2s: w2(500) });
            const o = owed.localReturnsCalc.find(l => l.id === 'AZ-owed');
            assert.strictEqual(o.amountOwed, 60);
            assert.strictEqual(o.isRefund, false);
            // 7. The summary counts each local return once: one line each, and the grand total is federal + states + local.
            const u = owed.unifiedSummaryCalc;
            const localNet = owed.localReturnsCalc.reduce((s, l) => s + (l.isRefund ? l.netOutcome : -l.netOutcome), 0);
            assert.strictEqual(u.totalLocalNet, Math.round(localNet * 100) / 100);
            assert.strictEqual(u.lines.length, 1 + owed.stateReturnsCalc.length + owed.localReturnsCalc.length);
            assert.strictEqual(u.grandTotalNet, Math.round((u.federalNet + u.totalStateNet + u.totalLocalNet) * 100) / 100);
            assert.strictEqual(u.totalLocalLiability, Math.round(owed.localReturnsCalc.reduce((s, l) => s + l.totalTax, 0) * 100) / 100);
            // The state return is unchanged by the local returns (they are never part of the state refund).
            const azAlone = run({ residentLocality: 'OTHER', w2s: w2(500) }).stateReturnsCalc.find(r => r.state === 'AZ');
            const azWith = owed.stateReturnsCalc.find(r => r.state === 'AZ');
            assert.strictEqual(azWith.netOutcome, azAlone.netOutcome);
            assert.strictEqual(azWith.localTaxLiability, 0, 'the state return carries no local tax once a local module figures it');
            // Filed with the state form: the combined bottom line adds the local return to the state's.
            const tvOwed = owed.localReturnsCalc.find(l => l.id === 'AZ-testville');
            assert.ok(tvOwed.combined, 'a tax filed on the state form gets the combined bottom line');
            assert.strictEqual(tvOwed.combined.totalTax, Math.round(((azWith.totalTax ?? 0) + tvOwed.totalTax) * 100) / 100);
            assert.ok(!o.combined, 'a tax on its own return has none');
        }
        finally {
            unregisterLocalModule('AZ-owed');
        }
        console.log('✓ A local return can owe; the summary counts each local return once and the state return is unchanged');
        // 8. Not answered: with Testville withholding the return is "not figured" and the withholding is named, not counted;
        // without withholding no return at all.
        const unanswered = run({ w2s: w2(500) });
        const un = unanswered.localReturnsCalc.find(l => l.id === 'AZ-testville');
        assert.strictEqual(un.supported, false);
        assert.ok((un.unsupportedReason || '').includes('$500'));
        assert.strictEqual(un.totalPayments, 0);
        assert.ok(!run({ w2s: w2(0) }).localReturnsCalc.length);
        console.log('✓ An unanswered locality with local withholding gives a "not figured" return');
        // 9. A year the module does not have: "not supported", nothing figured; a carried year says so in a note.
        const y2024 = calculateTaxes(makeState({ year: 2024, residentState: 'AZ', residentLocality: 'TESTVILLE', w2s: w2(500) })).localReturnsCalc.find(l => l.id === 'AZ-testville');
        assert.strictEqual(y2024.supported, false);
        assert.ok((y2024.unsupportedReason || '').includes('2024'));
        const y2026 = calculateTaxes(makeState({ year: 2026, residentState: 'AZ', residentLocality: 'TESTVILLE', w2s: w2(500) })).localReturnsCalc.find(l => l.id === 'AZ-testville');
        assert.strictEqual(y2026.supported, true);
        assert.ok(y2026.notes.some(n => n.includes('2025 rules are used for 2026')));
        console.log('✓ A year a local module does not have is "not supported"; a carried year is noted');
        // 10. Panels: a local module's panels are offered in its state's section and found by key; calculation block.
        assert.ok(getStateCatalogForSection('AZ', 'credits').some(e => e.key === 'az-testville-credit'));
        assert.deepStrictEqual(getStateCatalogEntry('az-testville-credit')?.states, ['AZ']);
        const blocks = buildLocalCalcBlocks(tv);
        assert.strictEqual(blocks.length, 1);
        assert.strictEqual(blocks[0].id, 'calc-local-az-testville-card');
        console.log('✓ Local panels are offered with the state\'s; each local return has its calculation block');
    });
    assert.ok(!localModules().some(m => m.state === 'AZ'), 'the test regime is taken out again');
    // 11. A state with no local module keeps the W-2 box 19 passthrough: the local line copies box 19 (nets to zero).
    // Arizona is this file's test-only state: it has no local income tax (coverage/local/universe.json), so no package
    // adds a local module there. Its state module does not copy box 19, so for this test it is wrapped to copy it, as the
    // state modules of states whose local taxes are not figured yet do (`localWithholding`).
    assert.ok(!localModules().some(m => m.state === 'AZ'), 'Arizona has no local module');
    const arizonaStateModule = STATE_MODULES.AZ;
    STATE_MODULES.AZ = {
        ...arizonaStateModule,
        computeResident: (ctx, rules) => {
            const computation = arizonaStateModule.computeResident(ctx, rules);
            const copiedBox19 = localWithholding(ctx);
            return copiedBox19 > 0 ? { ...computation, localTax: { liability: copiedBox19, withheld: copiedBox19, label: 'Test local tax (copied from W-2 box 19)' } } : computation;
        },
    };
    try {
        const passthrough = calculateTaxes(makeState({ year: 2025, residentState: 'AZ', w2s: [{ box1: 50000, states: [{ state: 'AZ', stateWages: 50000, stateTaxWithheld: 1000, localWages: 50000, localTaxWithheld: 1250, localityName: 'TESTVILLE' }] }] }));
        const az = passthrough.stateReturnsCalc.find(r => r.state === 'AZ');
        assert.strictEqual(az.localTaxLiability, 1250);
        const passthroughLine = passthrough.unifiedSummaryCalc.lines.find(l => l.jurisdiction.includes('local (W-2 box 19, not figured)'));
        assert.ok(passthroughLine && passthroughLine.taxLiability === 1250 && passthroughLine.withholding === 1250);
        assert.ok(!passthrough.localReturnsCalc.length);
    }
    finally {
        STATE_MODULES.AZ = arizonaStateModule;
    }
    console.log('✓ A state with no local module keeps the W-2 box 19 passthrough');
    // 12. provideLocalTable puts a table in directly (inline tables).
    provideLocalTable({ id: 'zz-inline', title: 'x', sources: [], retrieved: '2026-12-04', data: 1 });
    assert.strictEqual(getLocalTable('zz-inline').data, 1);
    forgetLocalTable('zz-inline');
    // 13. WP-L2: a second answer of residence (school district), codes kept by their form, "Name (code)", passthrough.
    assert.strictEqual(resolveLocality('Testville (TESTVILLE)', [{ code: 'TESTVILLE', name: 'Testville' }]), 'TESTVILLE');
    assert.strictEqual(resolveLocality('123456', [], [/^\d{6}$/]), '123456', 'a code of the module\'s form is kept before its table loads');
    assert.strictEqual(resolveLocality('12345', [], [/^\d{6}$/]), 'OTHER');
    const districtsModule = {
        regime: 'AZ.district', id: 'AZ-district', state: 'AZ', name: 'District tax', form: 'Form D', filedWith: 'own_return',
        localities: [], years: { 2025: { sources: [] } },
        schoolDistricts: { list: () => [{ code: '0101', name: 'North SD' }, { code: '0102', name: 'South SD' }], pattern: /^\d{4}$/, label: 'District' },
        applies: ctx => ctx.residence.periods.length ? true : false,
        compute: ctx => ({
            locality: ctx.residence.periods.map(p => `${p.schoolDistrict}:${p.days}`).join(','), localityName: '', residentStatus: 'resident',
            base: { label: 'x', amount: 0 }, taxBeforeCredits: 0, credits: [], otherTaxes: [], payments: [], lines: {}, steps: [], notes: [],
        }),
        panels: [],
    };
    const passModule = passthroughModule({
        regime: 'AZ.pass', id: 'AZ-pass', state: 'AZ', name: 'Pass tax', form: 'Form P', years: [2025],
        claims: d => d.localityName === 'PASS', why: 'it is a test.',
    });
    registerLocalModule(districtsModule);
    registerLocalModule(passModule);
    try {
        assert.deepStrictEqual(schoolDistrictsOf('AZ').list.map(d => d.code), ['0101', '0102']);
        const sdOf = (o) => run(o).localReturnsCalc.find(l => l.id === 'AZ-district').locality;
        assert.strictEqual(sdOf({ residentSchoolDistrict: 'North SD' }), '0101:365');
        assert.strictEqual(sdOf({ residentSchoolDistrict: 'South SD (0102)' }), '0102:365');
        assert.strictEqual(sdOf({ residentSchoolDistrict: '0999' }), '0999:365', 'a district number not in the list is kept (the module decides)');
        assert.strictEqual(sdOf({}), 'null:365', 'no answer is null, never a guess');
        assert.strictEqual(sdOf({
            residencyPeriods: [{ id: 1, state: 'AZ', schoolDistrict: '0101', from: '2025-01-01', to: '2025-06-30' }, { id: 2, state: 'AZ', from: '2025-07-01', to: '2025-12-31' }],
            residentSchoolDistrict: 'South SD',
        }), '0101:181,0102:184', 'each period has its own district; the last falls back to the year-end answer');
        // The passthrough claims only its own box 19 amounts and shows them as tax and payment (net zero), once in the totals.
        const both = run({ w2s: [{ box1: 60000, states: [{ state: 'AZ', stateWages: 60000, stateTaxWithheld: 1500, localWages: 60000, localTaxWithheld: 300, localityName: 'PASS' }, { state: 'AZ', stateWages: 0, stateTaxWithheld: 0, localWages: 0, localTaxWithheld: 0, localityName: 'OTHER' }] }] });
        const pass = both.localReturnsCalc.find(l => l.id === 'AZ-pass');
        assert.strictEqual(pass.totalTax, 300);
        assert.strictEqual(pass.withholding, 300);
        assert.strictEqual(pass.refund + pass.amountOwed, 0);
        assert.ok(pass.notes.some(n => n.includes('not figured yet')));
        assert.strictEqual(both.unifiedSummaryCalc.totalLocalLiability, 300);
        assert.ok(!run({ w2s: w2(300, 'ELSEWHERE') }).localReturnsCalc.some(l => l.id === 'AZ-pass'), 'box 19 of another regime is not claimed');
    }
    finally {
        unregisterLocalModule('AZ-district');
        unregisterLocalModule('AZ-pass');
    }
    console.log('✓ School districts as a second residence answer, code patterns, "Name (code)" and the passthrough module');
    console.log('\nLocal framework checks passed.');
}
main().catch(e => { console.error(e); process.exit(1); });
