/**
 * Form 8582 (src/form8582.ts) rules for a married person filing separately, and the Part VII share of the unallowed
 * loss, from the 2025 Instructions for Form 8582 (Part I caution, lines 5 and 8, Part IV caution, Part VII) and Pub. 925
 * (2024) "Special $25,000 allowance" (read 2026-12-23).
 */
import { computeForm8582, PassiveActivity } from '../form8582.js';

let failures = 0;
function check(label: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) { failures++; console.error(`✗ ${label}: got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`); }
  else console.log(`✓ ${label}`);
}

const rental = (loss: number): PassiveActivity => ({ key: 'r', name: 'Rental', part: 'IV', netIncome: 0, netLoss: loss, priorYearUnallowedLoss: 0 });

// Separate return, lived apart all year: $12,500 allowance, $75,000 on line 5. Modified AGI 60,000: line 7 15,000, line 8
// 7,500, line 9 7,500 of a 10,000 loss.
{
  const r = computeForm8582({ activities: [rental(10000)], modifiedAgi: 60000, marriedFilingSeparately: true, livedApartFromSpouseAllYear: true });
  check('Separate, lived apart: line 5', r.lines['5'], 75000);
  check('Separate, lived apart: line 8', r.lines['8'], 7500);
  check('Separate, lived apart: unallowed', r.totalUnallowedLoss, 2500);
}
// Separate return, lived apart, low income: line 8 is capped at 12,500.
{
  const r = computeForm8582({ activities: [rental(20000)], modifiedAgi: 10000, marriedFilingSeparately: true, livedApartFromSpouseAllYear: true });
  check('Separate, lived apart: line 8 cap', r.lines['8'], 12500);
}
// Separate return, lived together at some time: Part V, no special allowance, the whole loss is unallowed.
{
  const r = computeForm8582({ activities: [rental(10000)], modifiedAgi: 20000, marriedFilingSeparately: true, livedApartFromSpouseAllYear: false });
  check('Separate, lived together: moved to Part V', r.activities[0].part, 'V');
  check('Separate, lived together: line 9', r.lines['9'], 0);
  check('Separate, lived together: unallowed', r.totalUnallowedLoss, 10000);
}
// Part VII: three equal losses of 1,000 with 1,000 unallowed share it to the cent (333.33 + 333.33 + 333.34).
{
  const three = ['a', 'b', 'c'].map(k => ({ key: k, name: k, part: 'V' as const, netIncome: 0, netLoss: 1000, priorYearUnallowedLoss: 0 }));
  const income = { key: 'd', name: 'd', part: 'V' as const, netIncome: 2000, netLoss: 0, priorYearUnallowedLoss: 0 };
  const r = computeForm8582({ activities: [...three, income], modifiedAgi: 50000, marriedFilingSeparately: false, livedApartFromSpouseAllYear: false });
  check('Part VII: column (c) total equals line 3 less line 9', r.totalUnallowedLoss, 1000);
  check('Part VII: shares', r.activities.slice(0, 3).map(a => a.unallowedLoss).sort(), [333.33, 333.33, 333.34]);
}

if (failures > 0) { console.error(`${failures} Form 8582 check(s) FAILED`); process.exit(1); }
console.log('Form 8582 checks passed.');
