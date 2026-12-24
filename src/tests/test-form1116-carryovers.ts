/**
 * Form 1116 carryback and carryover (src/form1116.ts applyForeignTaxCarryovers), checked against the examples of Pub. 514
 * (2025), "Carryback and Carryover" and "Taxes All Credited or All Deducted" (read 2026-12-23).
 */
import { applyForeignTaxCarryovers, ForeignTaxCarryoverIn } from '../form1116.js';

let failures = 0;
function check(label: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) { failures++; console.error(`✗ ${label}: got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`); }
  else console.log(`✓ ${label}`);
}

// Example 1: 2024 limit 200, tax 100 (excess limit 100); 2025 limit 300, tax 500 (unused 200). The 2025 unused tax goes
// first to 2024 up to its excess limit of 100; the other 100 is carried forward.
{
  const r = applyForeignTaxCarryovers(2025, 500, 300, [], 100);
  check('Pub. 514 Example 1: credit allowed in 2025', r.creditAllowed, 300);
  check('Pub. 514 Example 1: carried back to 2024', r.carrybackToPriorYear, 100);
  check('Pub. 514 Example 1: carried forward', r.carryoversToNextYear, [{ originYear: 2025, amount: 100 }]);
}

// Example 2: limits and taxes 2021-2026 of 600/800, 600/700, 500/700, 550/400, 800/700, 500/550. The 2021 unused 200 can't
// be used in 2022 or 2023 (no excess limit); 150 is absorbed in 2024 and the remaining 50 in 2025. The 2022 and 2023
// unused taxes can still be carried forward.
{
  let carry: ForeignTaxCarryoverIn[] = [];
  const years: [number, number, number][] = [[2021, 600, 800], [2022, 600, 700], [2023, 500, 700], [2024, 550, 400], [2025, 800, 700]];
  const allowed: number[] = [];
  years.forEach(([year, limit, tax]) => {
    const r = applyForeignTaxCarryovers(year, tax, limit, carry, 0);
    allowed.push(r.creditAllowed);
    carry = r.carryoversToNextYear;
  });
  check('Pub. 514 Example 2: credit allowed each year 2021-2025', allowed, [600, 600, 500, 550, 800]);
  check('Pub. 514 Example 2: 2021 fully absorbed by 2025', carry.some(c => c.originYear === 2021), false);
  check('Pub. 514 Example 2: 2022 and 2023 still carried after 2025', carry.map(c => c.originYear), [2022, 2023]);
}

// Taxes all credited: 2025 tax 600, a 200 carryover from 2024, limit 700. Credit 700 (600 + 100 of the carryover); 100 of
// the 2024 carryover carries to 2026.
{
  const r = applyForeignTaxCarryovers(2025, 600, 700, [{ originYear: 2024, amount: 200 }], 0);
  check('Pub. 514 credit example: credit allowed', r.creditAllowed, 700);
  check('Pub. 514 credit example: carryover to 2026', r.carryoversToNextYear, [{ originYear: 2024, amount: 100 }]);
}

// Ten years forward: a 2015 carryover can't be used in 2026; a 2016 carryover can, and expires if unused.
{
  const r = applyForeignTaxCarryovers(2026, 0, 50, [{ originYear: 2015, amount: 100 }, { originYear: 2016, amount: 100 }], 0);
  check('Ten-year limit: line 10 counts 2016 only', r.carryoverTotal, 100);
  check('Ten-year limit: 50 of 2016 used', r.creditAllowed, 50);
  check('Ten-year limit: the rest of 2016 expires', r.expiredCarryovers, 50);
  check('Ten-year limit: nothing carried to 2027', r.carryoversToNextYear, []);
}

if (failures > 0) { console.error(`${failures} Form 1116 carryover check(s) FAILED`); process.exit(1); }
console.log('Form 1116 carryover checks passed.');
