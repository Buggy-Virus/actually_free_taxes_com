#!/usr/bin/env node
/**
 * Branch coverage of the tax engine by the test cases (`npm run coverage:branches`).
 *
 * `covers` in a test case is a claim made by whoever wrote it. This is the second check: it runs
 * the case runner (src/tests/test-cases.ts) under c8 and lists, per source file, the branches no
 * case reaches. It does not gate the build.
 *
 * Steps:
 *   1. Compile src/ with source maps into .cache/branch-coverage/build (dist/ is left alone, so
 *      the files GitHub Pages serves do not change).
 *   2. Run the compiled case runner under c8 (Node's built-in V8 coverage, mapped back to the
 *      TypeScript through the source maps).
 *   3. Read c8's istanbul JSON and print every uncovered branch of src/tax-engine.ts and
 *      src/state-rules/ with its line.
 *
 *   node scripts/coverage-branches.mjs                       print the summary and every uncovered branch
 *   node scripts/coverage-branches.mjs --summary             print the per-file summary only
 *   node scripts/coverage-branches.mjs --out <file.txt>      also write the full list to a file
 *
 * c8 is pinned to 7.x: c8 8 and later need Node 14.18+ / 18 (`node:` imports), and local Node is 14.15.
 * Written for Node 14+.
 */
import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = path.join(ROOT, '.cache', 'branch-coverage');
const BUILD = path.join(CACHE, 'build');
const REPORT = path.join(CACHE, 'report');
const args = process.argv.slice(2);
const summaryOnly = args.includes('--summary');
const outIdx = args.indexOf('--out');
const outFile = outIdx >= 0 ? path.resolve(args[outIdx + 1] || '') : null;
// Engine code whose branches the cases should reach. state-rules/ does not exist yet (WP-S0).
const INCLUDE = ['src/tax-engine.ts', 'src/state-rules/**'];

const run = (cmd, argv, opts) => {
  const r = spawnSync(cmd, argv, Object.assign({ cwd: ROOT, stdio: 'inherit' }, opts || {}));
  if (r.error) throw r.error;
  return r.status;
};
const bin = rel => path.join(ROOT, 'node_modules', ...rel.split('/'));

for (const tool of ['typescript/bin/tsc', 'c8/bin/c8.js']) {
  if (!fs.existsSync(bin(tool))) {
    console.error(`Missing ${tool}. Run npm install.`);
    process.exit(1);
  }
}

fs.rmSync ? fs.rmSync(CACHE, { recursive: true, force: true }) : fs.rmdirSync(CACHE, { recursive: true });
console.log('Compiling src/ with source maps into .cache/branch-coverage/build ...');
if (run(process.execPath, [bin('typescript/bin/tsc'), '-p', 'tsconfig.json', '--outDir', BUILD, '--sourceMap']) !== 0) {
  console.error('tsc failed.');
  process.exit(1);
}

console.log('Running the case runner under c8 ...');
const c8Args = [bin('c8/bin/c8.js'), '--reporter=json', '--report-dir', REPORT, '--temp-directory', path.join(CACHE, 'tmp'),
  '--exclude-after-remap', '--all=false', '--exclude-node-modules']
  .concat(...INCLUDE.map(p => ['--include', p]))
  .concat([process.execPath, path.join(BUILD, 'tests', 'test-cases.js')]);
const status = run(process.execPath, c8Args);
if (status !== 0) console.warn(`\nThe case runner exited with ${status}. Coverage below is from the cases that ran.`);

const jsonFile = path.join(REPORT, 'coverage-final.json');
if (!fs.existsSync(jsonFile)) {
  console.error(`c8 wrote no ${path.relative(ROOT, jsonFile)}.`);
  process.exit(1);
}
const data = JSON.parse(fs.readFileSync(jsonFile, 'utf8'));
const relp = p => path.relative(ROOT, p).split(path.sep).join('/');

const summary = [];
const detail = [];
for (const [file, cov] of Object.entries(data).sort()) {
  const src = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split(/\r?\n/) : [];
  let total = 0;
  let covered = 0;
  const uncovered = [];
  for (const [key, b] of Object.entries(cov.branchMap)) {
    const counts = cov.b[key] || [];
    counts.forEach((n, i) => {
      total++;
      if (n > 0) { covered++; return; }
      const loc = (b.locations && b.locations[i]) || b.loc;
      uncovered.push(loc.start.line);
    });
  }
  // V8 reports a block only where its run count differs from the enclosing block, so `total` is not
  // the number of branches in the source and no percentage is printed. Every unreached block is
  // reported (nested unreached blocks are folded into the outermost one).
  summary.push(`${relp(file)}: ${uncovered.length} branch block(s) no case reaches, on ${new Set(uncovered).size} line(s) (${covered} of ${total} reported blocks reached)`);
  if (uncovered.length) {
    detail.push(`\n${relp(file)}: branches no case reaches (line: code)`);
    const lines = Array.from(new Set(uncovered)).sort((a, b) => a - b);
    for (const l of lines) {
      const n = uncovered.filter(x => x === l).length;
      detail.push(`  ${l}${n > 1 ? ` (${n} branches)` : ''}: ${(src[l - 1] || '').trim().slice(0, 140)}`);
    }
  }
}
if (!summary.length) summary.push(`No coverage recorded for ${INCLUDE.join(', ')}.`);

const text = ['Branch coverage of the engine by coverage/cases/ (not a gate; see coverage/README.md):', ''].concat(summary).join('\n');
console.log('\n' + text);
if (!summaryOnly) console.log(detail.join('\n'));
if (outFile) {
  fs.writeFileSync(outFile, text + '\n' + detail.join('\n') + '\n');
  console.log(`\nWrote ${path.relative(ROOT, outFile)}`);
}
