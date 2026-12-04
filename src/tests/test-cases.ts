/**
 * Case runner: runs every test case in coverage/cases/ against the engine.
 *
 * A case is data (format in coverage/README.md). For each case this file builds the TaxAppState
 * from `input` over the defaults in helpers.ts, sets the case's tax year, runs calculateTaxes, and
 * compares every `expect` path with the result, rounded as the case's `rounding` says (whole
 * dollars unless the case says otherwise).
 *
 * Structural checks (unique ids, known kinds, `covers` ids that exist) are done by
 * scripts/coverage-check.mjs. This file only runs the cases.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { calculateTaxes } from '../tax-engine.js';
import { loadAllLocalTables } from '../local-rules/tables.js';
import { makeState, StateOverrides } from './helpers.js';

interface TestCase {
  id: string;
  jurisdiction: string;
  year: number;
  kind: string;
  source: string;
  sourceNote?: string;
  covers: string[];
  rounding?: 'dollar' | 'cent';
  input: StateOverrides;
  expect: Record<string, number | boolean | string>;
}

/** The repository root: the nearest folder above this file that has coverage/cases. */
function findRoot(): string {
  let dir = path.dirname(fileURLToPath(import.meta.url));
  for (;;) {
    if (fs.existsSync(path.join(dir, 'coverage', 'cases'))) return dir;
    const up = path.dirname(dir);
    if (up === dir) throw new Error('coverage/cases not found above ' + fileURLToPath(import.meta.url));
    dir = up;
  }
}

function caseFiles(casesDir: string): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const name of fs.readdirSync(dir).sort()) {
      const p = path.join(dir, name);
      if (fs.statSync(p).isDirectory()) walk(p);
      else if (name.endsWith('.json')) out.push(p);
    }
  };
  walk(casesDir);
  return out;
}

/**
 * Read a dotted path from the result. When the current value is an array and the segment is not
 * an index, the element whose `state`, `id`, `code` or `regime` equals the segment is taken, so
 * "stateReturnsCalc.CA.stateTaxableIncome" reads the California return.
 */
export function readPath(root: unknown, dotted: string): unknown {
  let cur: unknown = root;
  for (const seg of dotted.split('.')) {
    if (cur === null || cur === undefined) return undefined;
    if (Array.isArray(cur) && !/^\d+$/.test(seg)) {
      cur = cur.find(el => el && typeof el === 'object' &&
        ['state', 'id', 'code', 'regime'].some(k => String((el as Record<string, unknown>)[k]) === seg));
    } else {
      cur = (cur as Record<string, unknown>)[seg];
    }
  }
  return cur;
}

/** Round half away from zero, to whole dollars or to cents. */
function roundAs(x: number, rounding: 'dollar' | 'cent'): number {
  const scale = rounding === 'cent' ? 100 : 1;
  return Math.sign(x) * Math.round(Math.abs(x) * scale + 1e-9) / scale;
}

const ROOT = findRoot();
const files = caseFiles(path.join(ROOT, 'coverage', 'cases'));
// WP-L1: local rate tables load on demand in the app; the cases need them all before figuring.
loadAllLocalTables().then(runCases).catch(e => { console.error(e); process.exit(1); });

function runCases(): void {
  const failures: string[] = [];
  const byKind: Record<string, number> = {};
  let total = 0;

  for (const file of files) {
    const doc = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''));
    for (const c of (doc.cases || []) as TestCase[]) {
      total++;
      byKind[c.kind] = (byKind[c.kind] || 0) + 1;
      const state = makeState({ ...c.input, year: c.year as StateOverrides['year'] });
      let result: unknown;
      try {
        result = calculateTaxes(state);
      } catch (e) {
        failures.push(`${c.id}: engine threw: ${(e as Error).message}`);
        continue;
      }
      for (const [p, want] of Object.entries(c.expect)) {
        const got = readPath(result, p);
        if (typeof want === 'number') {
          if (typeof got !== 'number' || !isFinite(got)) {
            failures.push(`${c.id}: ${p} is ${JSON.stringify(got)}, expected the number ${want}`);
          } else if (roundAs(got, c.rounding || 'dollar') !== want) {
            failures.push(`${c.id}: ${p} = ${got} (rounded ${roundAs(got, c.rounding || 'dollar')}), expected ${want}`);
          }
        } else if (got !== want) {
          failures.push(`${c.id}: ${p} = ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);
        }
      }
    }
  }

  const kinds = Object.entries(byKind).map(([k, n]) => `${n} ${k}`).join(', ') || 'none';
  if (failures.length) {
    console.error(`\n${failures.length} case check(s) FAILED:\n  ` + failures.join('\n  '));
    console.error(`\n${total} case(s) run (${kinds}).`);
    process.exit(1);
  }
  console.log(`✓ Test cases: ${total} case(s) from ${files.length} file(s) passed (${kinds}).`);
}
