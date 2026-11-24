#!/usr/bin/env node
/**
 * Runs every compiled test file under dist/tests/ (any depth) whose name starts with "test-",
 * each in its own Node process, in name order. Other files there (helpers.js) are modules the
 * tests import, not tests.
 *
 *   node scripts/run-tests.mjs                   run all (used by `npm test`, after tsc)
 *   node scripts/run-tests.mjs test-cases        run only files whose path contains "test-cases"
 *
 * Exit code 1 if any file fails or no test file is found. Written for Node 14+.
 */
import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'dist', 'tests');
const filter = process.argv[2] || '';

function find(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).sort().reduce((acc, name) => {
    const p = path.join(dir, name);
    if (fs.statSync(p).isDirectory()) return acc.concat(find(p));
    if (/^test-.*\.js$/.test(name)) acc.push(p);
    return acc;
  }, []);
}

const rel = p => path.relative(ROOT, p).split(path.sep).join('/');
const files = find(DIR).filter(p => rel(p).includes(filter));
if (!files.length) {
  console.error(`No test files found under ${rel(DIR)}${filter ? ` matching "${filter}"` : ''}. Run tsc first.`);
  process.exit(1);
}

const failed = [];
for (const file of files) {
  console.log(`\n── ${rel(file)} ──`);
  const r = spawnSync(process.execPath, [file], { stdio: 'inherit', cwd: ROOT });
  if (r.status !== 0) failed.push(`${rel(file)} (exit ${r.status === null ? r.signal : r.status})`);
}

if (failed.length) {
  console.error(`\n${failed.length} of ${files.length} test file(s) FAILED:\n  ` + failed.join('\n  '));
  process.exit(1);
}
console.log(`\nAll ${files.length} test file(s) passed.`);
