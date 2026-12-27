/**
 * What the screens save and what the engine reads: faults here leave a rule that no filer can use. The screens
 * themselves are driven by scripts/browser_check, which needs a browser and is not part of `npm test`.
 */
import assert from 'assert';
import { makeState } from './helpers.js';
import { calculateTaxes } from '../tax-engine.js';
import { getStateCatalogForSection, saveChoicesShownInStatePanels } from '../state-panel-catalog.js';
import { fillBoxesThatFollowBox1, saveChoicesShownFirst } from '../income-docs-ui.js';
import type { FilingStatus, StatePanelItem, TaxYear, W2Data } from '../types.js';

const SECTIONS: StatePanelItem['section'][] = ['other-income', 'adjustments', 'credits', 'itemized'];
const changed: string[] = [];
const STATES = 'AL AZ AR CA CO CT DE DC GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NJ NM NY NC ND OH OK OR PA RI SC UT VT VA WA WV WI'.split(' ');

// Boxes 3 to 6 and 16 follow box 1 at every key, not only at the first.
{
  const w2 = { box1: 0, box3: 0, box4: 0, box5: 0, box6: 0, states: [{ stateWages: 0 }] } as unknown as W2Data;
  const typeBox1 = (digits: string) => {
    for (let n = 1; n <= digits.length; n++) {
      const wagesBefore = w2.box1;
      w2.box1 = Number(digits.slice(0, n));
      fillBoxesThatFollowBox1(w2, wagesBefore, 176100);
    }
  };
  typeBox1('50000');
  assert.deepStrictEqual([w2.box3, w2.box4, w2.box5, w2.box6, w2.states[0].stateWages], [50000, 3100, 50000, 725, 50000]);
  typeBox1('250000');
  assert.deepStrictEqual([w2.box3, w2.box4, w2.box5, w2.box6, w2.states[0].stateWages], [176100, 10918.2, 250000, 3625, 250000]);
  w2.box3 = 180000; w2.states[0].stateWages = 1;
  typeBox1('90000');
  assert.deepStrictEqual([w2.box3, w2.box5, w2.states[0].stateWages], [180000, 90000, 1], 'an amount of its own stays');
}

// The first choice of a select without an empty option is saved, and an answer is never replaced.
{
  const fields = [{ key: 'kind', label: 'Kind', kind: 'select' as const, options: [['a', 'A'], ['b', 'B']] as [string, string][] },
    { key: 'other', label: 'Other', kind: 'select' as const, options: [['', 'Choose'], ['b', 'B']] as [string, string][] }];
  const row: Record<string, unknown> = { id: 1 };
  assert.strictEqual(saveChoicesShownFirst(row, fields), true);
  assert.deepStrictEqual(row, { id: 1, kind: 'a' });
  const answered: Record<string, unknown> = { id: 1, kind: 'b' };
  assert.strictEqual(saveChoicesShownFirst(answered, fields), false);
  assert.strictEqual(answered.kind, 'b');
}

// Opening a panel, with the choices it shows saved and nothing entered, changes no return.
for (const code of STATES) {
  const outcome = (statePanels: StatePanelItem[]) => {
    const summary = calculateTaxes(makeState({ residentState: code, w2s: [{ box1: 60000, states: [{ state: code, stateWages: 60000 }] }], statePanels }));
    return summary.stateReturnsCalc.map(r => [r.isRefund, r.netOutcome]);
  };
  const without = JSON.stringify(outcome([]));
  for (const section of SECTIONS) for (const entry of getStateCatalogForSection(code, section)) {
    if (!entry.fields) continue;
    const items: StatePanelItem[] = [{ id: 1, state: code, section, itemKey: entry.key, amount: 0, rows: [{ id: 1 }] }];
    saveChoicesShownInStatePanels(items);
    if (JSON.stringify(outcome(items)) !== without) changed.push(`${code} ${entry.key}: ${without} became ${JSON.stringify(outcome(items))}`);
  }
}

assert.deepStrictEqual(changed, [], 'an empty row changes the return');

// Arkansas: asking for the low income table when the return cannot use it leaves the regular table, not an error.
for (const year of [2024, 2025, 2026] as TaxYear[]) for (const filingStatus of ['married_joint', 'married_separate'] as FilingStatus[]) {
  const table = getStateCatalogForSection('AR', 'itemized').concat(getStateCatalogForSection('AR', 'adjustments'), getStateCatalogForSection('AR', 'credits'))
    .find(e => (e.fields || []).some(f => (f.options || []).some(o => o[0] === 'low')));
  assert.ok(table && table.fields);
  const field = table.fields.find(f => (f.options || []).some(o => o[0] === 'low'))!;
  const state = makeState({ year, filingStatus, residentState: 'AR', w2s: [{ box1: 20000, states: [{ state: 'AR', stateWages: 20000 }] }] });
  state.statePanels = [{ id: 1, state: 'AR', section: table.section as StatePanelItem['section'], itemKey: table.key, amount: 0, rows: [{ id: 1, [field.key]: 'low' }] }];
  assert.doesNotThrow(() => calculateTaxes(state));
}

console.log('test-screen-inputs: all passed');
