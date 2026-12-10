/**
 * State payroll contributions (WP-P1): the shared piece on made-up states, so that no real state's figures are needed.
 * Each real state's contributions are cases in coverage/cases/states/XX.json.
 */
import assert from 'assert';
import { computePayrollContributions, recognizePayrollContributionLabel, box14ItemPayrollContribution, normalizedPayrollLabel, yearlyMaximumPerEmployer, PAYROLL_CONTRIBUTIONS } from '../state-rules/payroll-contributions.js';
import type { PayrollContributionDefinition } from '../state-rules/payroll-contributions.js';
import type { PayrollContributionId, W2Data } from '../types.js';

// Made-up states: ZZ credits an excess across employers (minimum claim $5); YY's maximum stands alone for each employer;
// XX has a weekly limit and is not state income tax for Schedule A. The ids are real ids reused as labels for the test.
const ZZ_ID = 'ak_unemployment_insurance' as PayrollContributionId;
const YY_ID = 'ny_paid_family_leave' as PayrollContributionId;
const XX_ID = 'hi_temporary_disability_insurance' as PayrollContributionId;
const TEST_DEFINITIONS: PayrollContributionDefinition[] = [
  {
    id: ZZ_ID, state: 'ZZ', name: 'Zed disability fund', shortName: 'ZZ DI',
    labelWithState: /^ZZ(DI|SDI)$/, labelWithoutState: /^(DI|SDI)$/,
    years: { 2025: { employeeRate: 0.01, wageBasePerEmployer: 10000, maxPerEmployer: 100, sources: ['https://example.test/zz'] } },
    excessAcrossEmployers: 'credit_on_state_return', excessRecovery: 'Claim it on the ZZ return.', minimumClaim: 5,
    federal: { treatment: 'state_income_tax', sources: ['https://example.test/irs'], reason: 'test' },
  },
  {
    id: YY_ID, state: 'YY', name: 'Why family leave', shortName: 'YY FL',
    labelWithState: /^YY(FL|PFL)$/, labelWithoutState: /^(DI|PFL)$/,
    years: { 2025: { employeeRate: 0.005, wageBasePerEmployer: 20000, maxPerEmployer: 100, sources: ['https://example.test/yy'] } },
    excessAcrossEmployers: 'each_employer_separately', excessRecovery: 'Each employer stands alone.',
    federal: { treatment: 'state_income_tax', sources: ['https://example.test/irs'], reason: 'test' },
  },
  {
    id: XX_ID, state: 'XX', name: 'Ex weekly disability', shortName: 'XX TDI',
    labelWithState: /^XXTDI$/,
    years: { 2025: { employeeRate: 0.005, wageBasePerEmployer: null, maxPerEmployer: null, maxPerWeek: 2, sources: ['https://example.test/xx'] } },
    excessAcrossEmployers: 'each_employer_separately', excessRecovery: 'Each employer stands alone.',
    federal: { treatment: 'not_state_income_tax', sources: ['https://example.test/irs'], reason: 'test' },
  },
];

const w2 = (id: number, ein: string, states: string[], items: { label: string; amount: number; kind?: 'state_benefit_fund' | 'other' }[], extra: Partial<W2Data> = {}): W2Data => ({
  id, employer: `Employer ${id}`, ein, box1: 50000, box2: 0, box3: 50000, box4: 0, box5: 50000, box6: 0,
  states: states.map((s, i) => ({ id: i, state: s, stateId: '', stateWages: 50000, stateTaxWithheld: 0, localWages: 0, localTaxWithheld: 0, localityName: '' })),
  box14Items: items, ...extra,
});

// 1. Labels: normalised, with a state, without one (needs the W-2's state), ambiguous.
assert.strictEqual(normalizedPayrollLabel(' zz-di '), 'ZZDI');
assert.strictEqual(recognizePayrollContributionLabel('ZZ DI', [], TEST_DEFINITIONS), ZZ_ID);
assert.strictEqual(recognizePayrollContributionLabel('PFL', ['YY'], TEST_DEFINITIONS), YY_ID);
assert.strictEqual(recognizePayrollContributionLabel('PFL', ['ZZ'], TEST_DEFINITIONS), null, 'a label without a state needs a W-2 line for the state');
assert.strictEqual(recognizePayrollContributionLabel('DI', ['ZZ', 'YY'], TEST_DEFINITIONS), null, 'a label two states use stays unrecognised');
assert.strictEqual(recognizePayrollContributionLabel('DI', ['ZZ'], TEST_DEFINITIONS), ZZ_ID);
assert.strictEqual(recognizePayrollContributionLabel('UNION DUES', ['ZZ'], TEST_DEFINITIONS), null);
// Kinds: 'other' is never a contribution; no kind is read by its label; a picked contribution wins over the label.
assert.strictEqual(box14ItemPayrollContribution({ label: 'ZZ DI', amount: 1, kind: 'other' }, ['ZZ'], TEST_DEFINITIONS), null);
assert.strictEqual(box14ItemPayrollContribution({ label: 'ZZ DI', amount: 1 }, ['ZZ'], TEST_DEFINITIONS), ZZ_ID);
assert.strictEqual(box14ItemPayrollContribution({ label: 'ZZ DI', amount: 1, kind: 'state_benefit_fund', payrollContribution: YY_ID }, ['ZZ'], TEST_DEFINITIONS), YY_ID);
assert.strictEqual(box14ItemPayrollContribution({ label: 'dues', amount: 1, kind: 'state_benefit_fund' }, ['ZZ'], TEST_DEFINITIONS), null);
// A weekly limit is checked as 53 weekly paydays.
assert.strictEqual(yearlyMaximumPerEmployer(TEST_DEFINITIONS[2].years[2025]), 106);

// 2. One employer under the maximum: no excess, all of it on Schedule A.
{
  const r = computePayrollContributions(2025, [w2(1, '11-1111111', ['ZZ'], [{ label: 'ZZ DI', amount: 80 }])], 'ZZ', TEST_DEFINITIONS);
  const p = r.people.find(x => x.id === `${ZZ_ID}-taxpayer`)!;
  assert.strictEqual(p.total, 80);
  assert.strictEqual(p.excessAcrossEmployers, 0);
  assert.strictEqual(p.overWithheldBySingleEmployers, 0);
  assert.strictEqual(r.scheduleALine5aAddition, 80);
}

// 3. One employer over the maximum: the employer refunds the 30 over; nothing across employers.
{
  const r = computePayrollContributions(2025, [w2(1, '11-1111111', ['ZZ'], [{ label: 'ZZ DI', amount: 130 }])], 'ZZ', TEST_DEFINITIONS);
  const p = r.people[0];
  assert.strictEqual(p.overWithheldBySingleEmployers, 30);
  assert.strictEqual(p.excessAcrossEmployers, 0);
  assert.ok(r.notesByState.ZZ.some(n => n.includes('refunded by that employer')));
  assert.strictEqual(r.scheduleALine5aAddition, 130, 'what was withheld is what was paid in the year');
}

// 4. Two employers over the maximum together: 70 + 60 = 130, 30 over; a third W-2 with the first one's EIN is the same
// employer (its 40 makes that employer 110: 10 over, refunded by it, and capped at 100 for the claim).
{
  const r = computePayrollContributions(2025, [
    w2(1, '11-1111111', ['ZZ'], [{ label: 'ZZ DI', amount: 70 }]),
    w2(2, '22-2222222', ['ZZ'], [{ label: 'SDI', amount: 60, kind: 'state_benefit_fund' }]),
  ], 'ZZ', TEST_DEFINITIONS);
  assert.strictEqual(r.people[0].employerCount, 2);
  assert.strictEqual(r.people[0].totalUpToEachEmployersMaximum, 130);
  assert.strictEqual(r.people[0].excessAcrossEmployers, 30);
  const r2 = computePayrollContributions(2025, [
    w2(1, '11-1111111', ['ZZ'], [{ label: 'ZZ DI', amount: 70 }]),
    w2(2, '22-2222222', ['ZZ'], [{ label: 'ZZ DI', amount: 60 }]),
    w2(3, '111111111', ['ZZ'], [{ label: 'ZZ DI', amount: 40 }]),
  ], 'ZZ', TEST_DEFINITIONS);
  const p = r2.people[0];
  assert.strictEqual(p.employerCount, 2);
  assert.strictEqual(p.overWithheldBySingleEmployers, 10);
  assert.strictEqual(p.totalUpToEachEmployersMaximum, 160);
  assert.strictEqual(p.excessAcrossEmployers, 60);
}

// 5. Under the claim's minimum: 52 + 51 = 103, 3 over, less than $5: nothing claimed.
{
  const r = computePayrollContributions(2025, [w2(1, '1', ['ZZ'], [{ label: 'ZZ DI', amount: 52 }]), w2(2, '2', ['ZZ'], [{ label: 'ZZ DI', amount: 51 }])], 'ZZ', TEST_DEFINITIONS);
  assert.strictEqual(r.people[0].excessAcrossEmployers, 0);
  assert.ok(r.notesByState.ZZ.some(n => n.includes('less than the $5.00')));
}

// 6. Each employer separately: two employers at the maximum are not an excess.
{
  const r = computePayrollContributions(2025, [w2(1, '1', ['YY'], [{ label: 'YY FL', amount: 100 }]), w2(2, '2', ['YY'], [{ label: 'PFL', amount: 100 }])], 'YY', TEST_DEFINITIONS);
  assert.strictEqual(r.people[0].excessAcrossEmployers, 0);
  assert.strictEqual(r.people[0].total, 200);
  assert.strictEqual(r.scheduleALine5aAddition, 200);
}

// 6b. A refund the programme does not publish: the amount over one employer's maximum is shown, never claimed.
{
  const yyRefundNotPublished: PayrollContributionDefinition = { ...TEST_DEFINITIONS[1], excessAcrossEmployers: 'refund_not_published', excessRecovery: 'Ask the YY programme.' };
  const r = computePayrollContributions(2025, [w2(1, '1', ['YY'], [{ label: 'YY FL', amount: 100 }]), w2(2, '2', ['YY'], [{ label: 'PFL', amount: 60 }])], 'YY', [yyRefundNotPublished]);
  assert.strictEqual(r.people[0].excessAcrossEmployers, 0);
  assert.strictEqual(r.people[0].totalUpToEachEmployersMaximum, 160);
  assert.ok(r.people[0].notes.some(n => n.includes('$60.00 more than one employer') && n.includes('Ask the YY programme.')), r.people[0].notes.join(' | '));
}

// 7. Spouses are separate people: neither is over the maximum alone.
{
  const r = computePayrollContributions(2025, [w2(1, '1', ['ZZ'], [{ label: 'ZZ DI', amount: 90 }]), w2(2, '2', ['ZZ'], [{ label: 'ZZ DI', amount: 90 }], { owner: 'spouse' })], 'ZZ', TEST_DEFINITIONS);
  assert.strictEqual(r.people.length, 2);
  assert.ok(r.people.every(p => p.excessAcrossEmployers === 0));
}

// 8. The same contribution in box 14 and box 19 (box 20 names it) is counted once, from box 19, and box 19 is already in
// line 5a; a box 19 contribution that is not state income tax comes out of line 5a.
{
  const both = w2(1, '1', ['ZZ'], [{ label: 'ZZ DI', amount: 90 }]);
  both.states[0].localTaxWithheld = 90;
  both.states[0].localityName = 'ZZ SDI';
  const weekly = w2(2, '2', ['XX'], []);
  weekly.states[0].localTaxWithheld = 50;
  weekly.states[0].localityName = 'XX TDI';
  const r = computePayrollContributions(2025, [both, weekly], 'ZZ', TEST_DEFINITIONS);
  assert.strictEqual(r.people.find(p => p.contribution === ZZ_ID)!.total, 90);
  assert.strictEqual(r.scheduleALine5aAddition, 0);
  assert.strictEqual(r.scheduleALine5aRemoval, 50);
  assert.ok(r.notesByState.ZZ.some(n => n.includes('counted once')));
}

// 9. A year with no figures: recognised, not checked against a maximum.
{
  const r = computePayrollContributions(2024, [w2(1, '1', ['ZZ'], [{ label: 'ZZ DI', amount: 500 }]), w2(2, '2', ['ZZ'], [{ label: 'ZZ DI', amount: 500 }])], 'ZZ', TEST_DEFINITIONS);
  assert.strictEqual(r.people[0].maximum, null);
  assert.strictEqual(r.people[0].excessAcrossEmployers, 0);
}

// 10. The real table: unique ids, one state each, every year's figures carry a source, and the maxima agree with the
// rate times the wage base to within a cent (a state that truncates prints a cent less).
{
  const ids = new Set<string>();
  for (const d of PAYROLL_CONTRIBUTIONS) {
    assert.ok(!ids.has(d.id), `${d.id} twice`);
    ids.add(d.id);
    assert.ok(/^[A-Z]{2}$/.test(d.state));
    assert.ok(d.federal.sources.length > 0);
    for (const [year, y] of Object.entries(d.years)) {
      assert.ok(y && y.sources.length > 0, `${d.id} ${year}: no source`);
      if (y && y.maxPerEmployer !== null && y.wageBasePerEmployer !== null) {
        assert.ok(Math.abs(y.maxPerEmployer - y.employeeRate * y.wageBasePerEmployer) <= 0.0101, `${d.id} ${year}: maximum ${y.maxPerEmployer} is not rate x base`);
      }
    }
  }
}

console.log('test-payroll-contributions: all passed');
