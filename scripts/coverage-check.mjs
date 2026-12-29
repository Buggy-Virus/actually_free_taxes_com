#!/usr/bin/env node
/**
 * Tax-rule coverage registry: validator and report generator.
 *
 *   node scripts/coverage-check.mjs            validate everything, write docs/coverage_matrix.md, docs/coverage_open_gaps.md
 *                                              and docs/coverage_test_cases.md
 *   node scripts/coverage-check.mjs --check    validate everything, write nothing (used by `npm test`)
 *   node scripts/coverage-check.mjs --file coverage/states/CA.json    validate one file only
 *                                              (a file under coverage/cases/ is checked against the whole registry)
 *   node scripts/coverage-check.mjs --seed     add an `unreviewed` entry for every cell of the universe that has none, then validate
 *   --strict-cases                             also fail when an implemented entry has no test case, or a year-sensitive
 *                                              entry has no case for a year it marks implemented
 *
 * Exit code 1 when the registry or a test case is malformed, or a cell of the closed universe is unresolved.
 * Open gaps (not_modeled, partial, passthrough) are reported, never an error. See coverage/README.md.
 * Written for Node 14+.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const COV = path.join(ROOT, 'coverage');
const args = process.argv.slice(2);
const fileArgIndex = args.indexOf('--file');
const onlyFile = fileArgIndex >= 0 ? path.resolve(args[fileArgIndex + 1] || '') : null;
const checkOnly = args.includes('--check');
const seed = args.includes('--seed');
const strictCases = args.includes('--strict-cases');
const CASES_DIR = path.join(COV, 'cases');
const onlyCasesFile = !!onlyFile && onlyFile.startsWith(CASES_DIR + path.sep);

const errors = [];
const warnings = [];
const err = (where, msg) => errors.push(`${where}: ${msg}`);
const warn = (where, msg) => warnings.push(`${where}: ${msg}`);
const rel = p => path.relative(ROOT, p).split(path.sep).join('/');

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''));
  } catch (e) {
    err(rel(file), `cannot read or parse JSON (${e.message})`);
    return null;
  }
}

const taxonomy = readJson(path.join(COV, 'taxonomy.json'));
if (!taxonomy) {
  console.error(errors.join('\n'));
  process.exit(1);
}
const STATUSES = Object.keys(taxonomy.statuses);
const RANK = taxonomy.statusRankWorstFirst;
const TIERS = Object.keys(taxonomy.tiers);
const CATS = taxonomy.stateCategories;
const CAT_BY_ID = Object.fromEntries(CATS.map(c => [c.id, c]));
const worst = list => RANK.find(s => list.includes(s)) || 'not_applicable';

const sourceCache = {};
function sourceText(relFile) {
  if (!(relFile in sourceCache)) {
    const p = path.join(ROOT, relFile);
    sourceCache[relFile] = fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null;
  }
  return sourceCache[relFile];
}
const ENGINE = 'src/tax-engine.ts';
const TESTS = 'src/tests/test-tax-engine.ts';
const yearsMatch = /SUPPORTED_TAX_YEARS[^=]*=\s*\[([^\]]+)\]/.exec(sourceText(ENGINE) || '');
const YEARS = yearsMatch ? yearsMatch[1].split(',').map(s => s.trim()).filter(Boolean) : [];
if (!YEARS.length) err(ENGINE, 'could not read SUPPORTED_TAX_YEARS');

/**
 * Hosts a tax authority's own .gov site serves its documents from, matched exactly (not as a domain suffix, since these
 * are shared cloud domains). Each names the page that links to it.
 */
const OFFICIAL_FILE_HOSTS = [
  // New Mexico Taxation and Revenue Department, https://www.tax.newmexico.gov/forms-publications/ (read 2026-12-04):
  // the page's file table has data-account-guid="34821a9573ca43e7b06dfad20f5183fd" and loads
  // https://prod.realfile.rtsclients.com/js/rf-tables.js, whose API base is this host; the PIT booklet URLs are
  // https://klvg4oyd4j.execute-api.us-west-2.amazonaws.com/prod/PublicFiles/34821a9573ca43e7b06dfad20f5183fd/...
  'klvg4oyd4j.execute-api.us-west-2.amazonaws.com',
];
function isOfficialHost(url) {
  let host;
  try { host = new URL(url).hostname.toLowerCase(); } catch (e) { return null; }
  if (/\.(gov|us|mil)$/.test(host)) return true;
  if (OFFICIAL_FILE_HOSTS.includes(host)) return true;
  return taxonomy.officialNonGovHosts.some(h => host === h || host.endsWith('.' + h));
}
const isStr = v => typeof v === 'string' && v.trim().length > 0;
const seenIds = new Map();
const OPEN_ENTRY_STATUSES = ['unreviewed', 'partial', 'passthrough', 'not_modeled'];
/** An item id as cited outside the plan: "PLAN 1.7", "PLAN 1.7.2", "PLAN Followup.2" or "PLAN 13.Followup.2". */
const PLAN_ITEM_CITATION_PATTERN = /^PLAN (?:\d+|(?:\d+\.)?[A-Z][a-z]+)\.\d+(?:\.\d+)*$/;

/** Validate one entry. opts: { prefix, categories (allowed ids or null), needsTier } */
function validateEntry(e, where, opts) {
  const at = `${where} [${e && e.id ? e.id : '?'}]`;
  if (!e || typeof e !== 'object') return err(where, 'entry is not an object');
  if (!isStr(e.id) || !/^[A-Z]{2,3}(\.[A-Za-z0-9_-]+)+$/.test(e.id)) err(at, 'id must look like "CA.rates_brackets" or "FED.f1040.1a"');
  else {
    if (!e.id.startsWith(opts.prefix + '.')) err(at, `id must start with "${opts.prefix}."`);
    if (seenIds.has(e.id)) err(at, `duplicate id (also in ${seenIds.get(e.id)})`);
    seenIds.set(e.id, where);
  }
  if (opts.categories && !opts.categories.includes(e.category)) err(at, `category "${e.category}" is not in the taxonomy`);
  if (!isStr(e.title)) err(at, 'title is required');
  if (!isStr(e.authority) || !/^https:\/\//.test(e.authority)) err(at, 'authority must be an https URL of the tax authority');
  else if (isOfficialHost(e.authority) !== true) warn(at, `authority host is not .gov/.us or allow-listed: ${e.authority}`);
  if (!STATUSES.includes(e.status)) err(at, `status must be one of ${STATUSES.join(', ')}`);
  if (opts.needsTier && !TIERS.includes(e.tier)) err(at, `tier must be one of ${TIERS.join(', ')}`);

  const yearSensitive = !!(CAT_BY_ID[e.category] && CAT_BY_ID[e.category].yearSensitive) && !opts.needsTier;
  if (e.byYear !== undefined || yearSensitive) {
    if (!e.byYear || typeof e.byYear !== 'object') err(at, `byYear is required for category "${e.category}" (one status per supported tax year)`);
    else {
      for (const y of YEARS) if (!STATUSES.includes(e.byYear[y])) err(at, `byYear.${y} must be a valid status`);
      for (const y of Object.keys(e.byYear)) if (!YEARS.includes(y)) err(at, `byYear.${y} is not a supported tax year (${YEARS.join(', ')})`);
      const vals = YEARS.map(y => e.byYear[y]).filter(v => STATUSES.includes(v));
      if (vals.length === YEARS.length && STATUSES.includes(e.status) && e.status !== worst(vals)) {
        err(at, `status must equal the worst byYear status ("${worst(vals)}")`);
      }
    }
  }

  const inCode = ['implemented', 'partial', 'passthrough'].includes(e.status) ||
    (e.byYear && Object.values(e.byYear).some(v => ['implemented', 'partial', 'passthrough'].includes(v)));
  if (inCode) {
    const file = e.engineFile || ENGINE;
    const text = sourceText(file);
    if (!isStr(e.engineAnchor)) err(at, 'engineAnchor is required when any status is implemented, partial or passthrough');
    else if (text === null) err(at, `engineFile not found: ${file}`);
    else if (!text.includes(e.engineAnchor)) err(at, `engineAnchor not found in ${file}: "${e.engineAnchor}" (code moved or was removed)`);
  } else if (isStr(e.engineAnchor)) {
    err(at, 'engineAnchor must be omitted when nothing is in the code');
  }
  if (e.testFile !== undefined) {
    if (!isStr(e.testFile)) err(at, 'testFile must be a path relative to the repository root');
    else if (!isStr(e.testAnchor)) err(at, 'testFile is set but testAnchor is missing');
  }
  if (isStr(e.testAnchor)) {
    const file = isStr(e.testFile) ? e.testFile : TESTS;
    const t = sourceText(file);
    if (t === null) err(at, `testFile not found: ${file}`);
    else if (!t.includes(e.testAnchor)) err(at, `testAnchor not found in ${file}: "${e.testAnchor}"`);
  }
  const hasGapStatus = e.status !== 'unreviewed' && OPEN_ENTRY_STATUSES.includes(e.status);
  if (hasGapStatus && !isStr(e.gap)) err(at, `gap is required when status is ${e.status}`);
  if (e.planItemsClosingGap !== undefined) {
    const citedPlanItems = e.planItemsClosingGap;
    if (!Array.isArray(citedPlanItems) || !citedPlanItems.length || !citedPlanItems.every(i => typeof i === 'string' && PLAN_ITEM_CITATION_PATTERN.test(i))) {
      err(at, 'planItemsClosingGap must be a list of plan items such as ["PLAN 1.7"] or ["PLAN Followup.2"]');
    } else if (new Set(citedPlanItems).size !== citedPlanItems.length) err(at, 'planItemsClosingGap names an item twice');
    if (STATUSES.includes(e.status) && !OPEN_ENTRY_STATUSES.includes(e.status)) err(at, `planItemsClosingGap must be omitted when status is ${e.status}: no gap is open`);
  }
  if (e.status === 'not_applicable' && !isStr(e.notes)) err(at, 'notes must say why the rule is not applicable');
  if (e.verified === undefined) err(at, 'verified is required (an object, or null when no official source was actually read)');
  else if (e.verified !== null) {
    const v = e.verified;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v.date || '')) err(at, 'verified.date must be YYYY-MM-DD');
    if (!isStr(v.source) || !/^https:\/\//.test(v.source)) err(at, 'verified.source must be the https URL that was read');
    if (!isStr(v.finding)) err(at, 'verified.finding is required');
  }
}

/** An `unreviewed` placeholder for a cell nobody has audited yet. */
function seedEntry(id, category, title, authority, extra) {
  const e = Object.assign({ id, category, title, authority, status: 'unreviewed' }, extra || {});
  if (CAT_BY_ID[category] && CAT_BY_ID[category].yearSensitive && !(extra && extra.tier)) {
    e.byYear = Object.fromEntries(YEARS.map(y => [y, 'unreviewed']));
  }
  e.verified = null;
  return e;
}
const writeJson = (file, doc) => fs.writeFileSync(file, JSON.stringify(doc, null, 2) + '\n');

/** status of an entry for a given year */
const statusFor = (e, year) => (e.byYear && e.byYear[year]) || e.status;
const all = { states: {}, federal: [], local: [] };

// ---------- States ----------
function loadState(code) {
  const file = path.join(COV, 'states', `${code}.json`);
  const where = rel(file);
  if (seed) {
    const info = (taxonomy.jurisdictionInfo || {})[code] || {};
    const d = fs.existsSync(file) ? readJson(file) : { jurisdiction: code, name: info.name, hasIncomeTax: true, authorityHome: info.authorityHome, entries: [] };
    if (d && Array.isArray(d.entries)) {
      const need = (d.hasIncomeTax ? CATS.map(c => c.id) : taxonomy.noIncomeTaxCategories).filter(cat => !d.entries.some(e => e.category === cat));
      need.forEach(cat => d.entries.push(seedEntry(`${code}.${cat}`, cat, CAT_BY_ID[cat].name, d.authorityHome)));
      if (need.length) { writeJson(file, d); console.log(`seeded ${need.length} unreviewed cell(s) in ${where}`); }
    }
  }
  if (!fs.existsSync(file)) return err(where, 'missing: every jurisdiction needs a coverage file');
  const doc = readJson(file);
  if (!doc) return;
  if (doc.jurisdiction !== code) err(where, `jurisdiction must be "${code}"`);
  if (typeof doc.hasIncomeTax !== 'boolean') err(where, 'hasIncomeTax must be true or false');
  if (!isStr(doc.name)) err(where, 'name is required');
  if (!isStr(doc.authorityHome)) err(where, 'authorityHome is required');
  if (!Array.isArray(doc.entries)) return err(where, 'entries must be an array');
  doc.entries.forEach(e => validateEntry(e, where, { prefix: code, categories: CATS.map(c => c.id) }));
  const required = doc.hasIncomeTax ? CATS.map(c => c.id) : taxonomy.noIncomeTaxCategories;
  for (const cat of required) {
    if (!doc.entries.some(e => e && e.category === cat)) err(where, `unresolved cell: no entry for category "${cat}"`);
  }
  all.states[code] = doc;
}

// ---------- Federal ----------
function loadFederal() {
  // Two universe files: line-universe.json (Form 1040 and Schedules 1, 1-A, 2, 3, line by line)
  // and forms-universe.json (supporting forms, input documents, cross-cutting rules).
  const dir0 = path.join(COV, 'federal');
  const uni = { forms: [] };
  for (const name of ['line-universe.json', 'forms-universe.json']) {
    const uniPath = path.join(dir0, name);
    if (!fs.existsSync(uniPath)) { err(rel(uniPath), 'missing federal universe file'); continue; }
    const part = readJson(uniPath);
    if (!part || !Array.isArray(part.forms)) { err(rel(uniPath), 'forms must be an array'); continue; }
    part.forms.forEach(f => {
      if (uni.forms.some(g => g.id === f.id)) err(rel(uniPath), `form "${f.id}" is defined twice`);
      uni.forms.push(f);
    });
  }
  const uniFile = path.join(dir0, 'line-universe.json');
  const formIds = uni.forms.map(f => f.id);
  const dir = path.join(COV, 'federal');
  const entries = [];
  for (const name of fs.readdirSync(dir).filter(n => n.endsWith('.json') && !n.endsWith('universe.json')).sort()) {
    const where = rel(path.join(dir, name));
    const doc = readJson(path.join(dir, name));
    if (!doc) continue;
    if (!Array.isArray(doc.entries)) { err(where, 'entries must be an array'); continue; }
    doc.entries.forEach(e => {
      validateEntry(e, where, { prefix: 'FED', categories: null, needsTier: true });
      if (e && !formIds.includes(e.form)) err(`${where} [${e.id}]`, `form "${e.form}" is not in line-universe.json`);
      if (e) entries.push(e);
    });
  }
  if (seed) {
    const seedFile = path.join(dir, 'unreviewed.json');
    const doc = fs.existsSync(seedFile) ? readJson(seedFile) : { jurisdiction: 'FED', scope: 'unreviewed', entries: [] };
    // Drop placeholders whose cell has since been audited in another file, or whose form is now tracked line by line.
    const placeholderIds = new Set(doc.entries.map(e => e.id));
    const audited = entries.filter(e => !placeholderIds.has(e.id));
    const before = doc.entries.length;
    doc.entries = doc.entries.filter(p => {
      const f = uni.forms.find(g => g.id === p.form);
      if (!f) return false;
      const hasLines = Array.isArray(f.lines) && f.lines.length > 0;
      if (!hasLines) return p.line === undefined && !audited.some(e => e.form === f.id);
      return p.line !== undefined && f.lines.some(l => String(l.line) === p.line) && !audited.some(e => e.form === f.id && String(e.line) === p.line);
    });
    entries.length = 0;
    audited.concat(doc.entries).forEach(e => entries.push(e));
    let added = before - doc.entries.length;
    for (const f of uni.forms) {
      const lines = Array.isArray(f.lines) && f.lines.length ? f.lines : [null];
      for (const l of lines) {
        const has = entries.some(e => e.form === f.id && (l === null || String(e.line) === String(l.line)));
        if (has) continue;
        const extra = { form: f.id, tier: 'core' }; // assume the worse tier until someone audits the cell
        if (l) extra.line = String(l.line);
        const e = seedEntry(`FED.${f.id}${l ? '.' + String(l.line).replace(/[^A-Za-z0-9_-]/g, '_') : ''}.unreviewed`, f.id, l ? `${f.name} line ${l.line}: ${l.label}` : f.name, f.authority, extra);
        doc.entries.push(e); entries.push(e); added++;
      }
    }
    if (added) { writeJson(seedFile, doc); console.log(`updated ${rel(seedFile)}: ${doc.entries.length} unreviewed federal cell(s) remain`); }
  }
  for (const f of uni.forms) {
    const mine = entries.filter(e => e.form === f.id);
    if (!isStr(f.name) || !isStr(f.authority)) err(rel(uniFile), `form "${f.id}" needs name and authority`);
    if (!Array.isArray(f.lines) || f.lines.length === 0) {
      if (!mine.length) err(rel(uniFile), `unresolved cell: no entry for form "${f.id}"`);
      continue;
    }
    for (const l of f.lines) {
      if (!mine.some(e => String(e.line) === String(l.line))) err(rel(uniFile), `unresolved cell: ${f.id} line ${l.line} (${l.label}) has no entry`);
    }
  }
  all.federal = entries;
  all.federalForms = uni.forms;
}

// ---------- Local ----------
function loadLocal() {
  const uniFile = path.join(COV, 'local', 'universe.json');
  if (!fs.existsSync(uniFile)) return err(rel(uniFile), 'missing local tax universe');
  const uni = readJson(uniFile);
  if (!uni || !Array.isArray(uni.regimes)) return err(rel(uniFile), 'regimes must be an array');
  const dir = path.join(COV, 'local');
  const entries = [];
  for (const name of fs.readdirSync(dir).filter(n => n.endsWith('.json') && !n.endsWith('universe.json')).sort()) {
    const where = rel(path.join(dir, name));
    const doc = readJson(path.join(dir, name));
    if (!doc) continue;
    if (!Array.isArray(doc.entries)) { err(where, 'entries must be an array'); continue; }
    doc.entries.forEach(e => {
      validateEntry(e, where, { prefix: doc.jurisdiction || '??', categories: null, needsTier: true });
      if (e && !uni.regimes.some(r => r.id === e.regime)) err(`${where} [${e.id}]`, `regime "${e.regime}" is not in local/universe.json`);
      if (e) entries.push(e);
    });
  }
  if (seed) {
    for (const r of uni.regimes.filter(r => !entries.some(e => e.regime === r.id))) {
      const file = path.join(dir, `${r.state}.json`);
      const doc = fs.existsSync(file) ? readJson(file) : { jurisdiction: r.state, name: `${r.state} local taxes`, entries: [] };
      const e = seedEntry(`${r.id}.unreviewed`, 'unreviewed', r.name, r.authority, { regime: r.id, tier: r.kind === 'payroll_fee' ? 'situational' : 'core' });
      doc.entries.push(e); entries.push(e);
      writeJson(file, doc); console.log(`seeded unreviewed local regime ${r.id}`);
    }
  }
  for (const r of uni.regimes) {
    if (!isStr(r.id) || !isStr(r.state) || !isStr(r.name) || !isStr(r.authority)) err(rel(uniFile), `regime ${r.id || '?'} needs id, state, name, authority`);
    if (!entries.some(e => e.regime === r.id)) err(rel(uniFile), `unresolved cell: local regime "${r.id}" has no entry`);
  }
  // A state file and the local universe must agree on whether the state has local income taxes.
  const statesWithLocal = new Set(uni.regimes.filter(r => r.kind !== 'payroll_fee').map(r => r.state));
  for (const [code, doc] of Object.entries(all.states)) {
    const cell = doc.entries.filter(e => e.category === 'local_income_taxes');
    if (!cell.length || cell.some(e => e.status === 'unreviewed')) continue;
    const saysNone = cell.every(e => e.status === 'not_applicable');
    if (statesWithLocal.has(code) && saysNone) err(`coverage/states/${code}.json`, 'local_income_taxes is not_applicable but local/universe.json lists income-tax regimes for this state');
    if (!statesWithLocal.has(code) && !saysNone) err(`coverage/states/${code}.json`, 'local_income_taxes is not marked not_applicable but local/universe.json lists no income-tax regime for this state');
  }
  all.local = entries;
  all.localRegimes = uni.regimes;
}

// ---------- Test cases ----------
const CASE_KINDS = Object.keys(taxonomy.caseKinds || {});
if (!CASE_KINDS.length) err('coverage/taxonomy.json', 'caseKinds is missing');
const seenCaseIds = new Map();

/** Validate one test case. `jur` is the jurisdiction of the file it is in. */
function validateCase(c, where, jur) {
  const at = `${where} [${c && c.id ? c.id : '?'}]`;
  if (!c || typeof c !== 'object' || Array.isArray(c)) return err(where, 'case is not an object');
  if (!isStr(c.id) || !/^(FED|[A-Z]{2})\.\d{4}\.[A-Za-z0-9_-]+$/.test(c.id)) err(at, 'id must look like "CA.2025.booklet_example_1" (jurisdiction.year.name)');
  else {
    if (!c.id.startsWith(jur + '.')) err(at, `id must start with "${jur}."`);
    if (c.id.split('.')[1] !== String(c.year)) err(at, 'the year in the id must equal year');
    if (seenCaseIds.has(c.id)) err(at, `duplicate case id (also in ${seenCaseIds.get(c.id)})`);
    else seenCaseIds.set(c.id, where);
  }
  if (c.jurisdiction !== jur) err(at, `jurisdiction must be "${jur}", the jurisdiction of its file`);
  if (!Number.isInteger(c.year) || !YEARS.includes(String(c.year))) err(at, `year must be a supported tax year (${YEARS.join(', ')})`);
  if (!CASE_KINDS.includes(c.kind)) err(at, `kind must be one of ${CASE_KINDS.join(', ')}`);
  if (!isStr(c.source) || !/^https:\/\//.test(c.source)) err(at, 'source must be an https URL of the page the case comes from');
  else if (isOfficialHost(c.source) !== true) warn(at, `source host is not .gov/.us or allow-listed: ${c.source}`);
  if (c.sourceNote !== undefined && !isStr(c.sourceNote)) err(at, 'sourceNote must be text');
  if (c.kind === 'hand_calculation' && !isStr(c.sourceNote)) err(at, 'a hand_calculation must write its steps in sourceNote');
  if (!Array.isArray(c.covers) || !c.covers.length) err(at, 'covers must list at least one registry entry id');
  else {
    if (new Set(c.covers).size !== c.covers.length) err(at, 'covers lists an entry twice');
    for (const id of c.covers) if (!seenIds.has(id)) err(at, `covers "${id}", which is not a registry entry`);
  }
  if (c.rounding !== undefined && !['dollar', 'cent'].includes(c.rounding)) err(at, 'rounding must be "dollar" or "cent"');
  if (!c.input || typeof c.input !== 'object' || Array.isArray(c.input)) err(at, 'input must be an object (overrides of the default TaxAppState)');
  else if ('year' in c.input) err(at, 'input must not set year: the case year is used');
  if (!c.expect || typeof c.expect !== 'object' || Array.isArray(c.expect) || !Object.keys(c.expect).length) {
    err(at, 'expect must map at least one result path to its expected value');
  } else {
    for (const [p, v] of Object.entries(c.expect)) {
      if (!['number', 'boolean', 'string'].includes(typeof v)) err(at, `expect.${p} must be a number, boolean or string`);
      else if (typeof v === 'number' && (c.rounding || 'dollar') === 'dollar' && !Number.isInteger(v)) {
        err(at, `expect.${p} must be whole dollars, or set rounding to "cent"`);
      }
    }
  }
}

/** Load coverage/cases/federal.json, cases/states/XX.json and cases/local/XX.json. */
function loadCases() {
  all.cases = [];
  if (!fs.existsSync(CASES_DIR)) return;
  const files = [];
  for (const name of fs.readdirSync(CASES_DIR).sort()) {
    const p = path.join(CASES_DIR, name);
    if (name === 'federal.json') files.push({ file: p, jur: 'FED', level: 'federal' });
    else if ((name === 'states' || name === 'local') && fs.statSync(p).isDirectory()) {
      for (const n of fs.readdirSync(p).sort()) {
        const q = path.join(p, n);
        if (/^[A-Z]{2}\.json$/.test(n)) files.push({ file: q, jur: n.slice(0, 2), level: name });
        else err(rel(q), 'case files are named XX.json after the state code');
      }
    } else err(rel(p), 'unexpected file: coverage/cases/ holds federal.json, states/ and local/');
  }
  for (const f of files) {
    const where = rel(f.file);
    if (f.level === 'states' && !taxonomy.jurisdictions.includes(f.jur)) err(where, `${f.jur} is not a jurisdiction in taxonomy.json`);
    if (f.level === 'local' && !(all.localRegimes || []).some(r => r.state === f.jur)) err(where, `local/universe.json has no regime in ${f.jur}`);
    const doc = readJson(f.file);
    if (!doc) continue;
    if (doc.jurisdiction !== f.jur) err(where, `jurisdiction must be "${f.jur}"`);
    if (!Array.isArray(doc.cases)) { err(where, 'cases must be an array'); continue; }
    doc.cases.forEach(c => {
      validateCase(c, where, f.jur);
      if (c && typeof c === 'object' && Array.isArray(c.covers)) all.cases.push(Object.assign({}, c, { file: where }));
    });
    if (onlyCasesFile && path.resolve(f.file) === onlyFile) console.log(`${where}: ${doc.cases.length} case(s)`);
  }
}

// ---------- Single-file mode ----------
if (onlyFile && !onlyCasesFile) {
  const where = rel(onlyFile);
  const doc = readJson(onlyFile);
  if (doc && Array.isArray(doc.entries)) {
    const isState = where.startsWith('coverage/states/');
    const prefix = where.startsWith('coverage/federal/') ? 'FED' : (doc.jurisdiction || '??');
    doc.entries.forEach(e => validateEntry(e, where, { prefix, categories: isState ? CATS.map(c => c.id) : null, needsTier: !isState }));
    if (isState) {
      const required = doc.hasIncomeTax ? CATS.map(c => c.id) : taxonomy.noIncomeTaxCategories;
      for (const cat of required) if (!doc.entries.some(e => e && e.category === cat)) err(where, `unresolved cell: no entry for category "${cat}"`);
    }
    console.log(`${where}: ${doc.entries.length} entries`);
  } else if (doc) {
    console.log(`${where}: parsed (no entries array; universe file)`);
  }
  finish();
}

taxonomy.jurisdictions.forEach(loadState);
loadFederal();
loadLocal();
loadCases();
if (onlyCasesFile) finish();

// ---------- Report ----------
const ICON = { unreviewed: '❔', implemented: '✅', partial: '🟡', passthrough: '✍️', not_modeled: '❌', not_applicable: '➖' };
const count = (entries, fn) => entries.reduce((acc, e) => { const k = fn(e); acc[k] = (acc[k] || 0) + 1; return acc; }, {});
const tierOf = e => e.tier || (CAT_BY_ID[e.category] ? CAT_BY_ID[e.category].tier : 'situational');
const isOpen = s => OPEN_ENTRY_STATUSES.includes(s);
const cellText = s => String(s == null ? '' : s).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
const row = cells => `| ${cells.join(' | ')} |`;
const statusCounts = entries => { const c = count(entries, e => e.status); return STATUSES.map(s => c[s] || 0); };
/** Test cases whose `covers` includes at least one of these entries. */
const casesFor = entries => { const ids = new Set(entries.map(e => e.id)); return (all.cases || []).filter(c => c.covers.some(id => ids.has(id))); };

const allStateRegistryEntries = () =>
  [].concat(...taxonomy.jurisdictions.filter(code => all.states[code]).map(code => all.states[code].entries));

function readiness(entries, year) {
  const open = entries.filter(e => isOpen(statusFor(e, year)));
  const coreOpen = open.filter(e => tierOf(e) === 'core').length;
  return { coreOpen, situationalOpen: open.length - coreOpen, unverified: entries.filter(e => e.verified === null).length };
}

function buildMatrix() {
  const out = [];
  const stateDocs = taxonomy.jurisdictions.map(c => all.states[c]).filter(Boolean);
  const stateEntries = allStateRegistryEntries();
  const everything = all.federal.concat(stateEntries, all.local);
  out.push('# Tax Rule Coverage Matrix', '');
  out.push('> Generated by `npm run coverage` from the registry in `coverage/`. Do not edit by hand. Edit the registry and regenerate.', '');
  out.push('Legend: ❔ unreviewed (nobody has audited this cell yet) · ✅ implemented · 🟡 partial · ✍️ pass-through (user types the final amount) · ❌ not modeled · ➖ not applicable', '');
  out.push('A jurisdiction is **core-ready** for a year when no core-tier entry is open, and **fully covered** when no entry at all is open. Every open entry is listed in [coverage_open_gaps.md](./coverage_open_gaps.md).', '');
  out.push('**Cases** counts the test cases in `coverage/cases/` whose `covers` list includes at least one entry of the row. Details are in [coverage_test_cases.md](./coverage_test_cases.md).', '');

  out.push('## Totals', '');
  out.push(row(['Level', 'Entries'].concat(STATUSES.map(s => `${ICON[s]} ${s}`), ['Not verified against a source', 'Cases'])), row(Array(STATUSES.length + 4).fill('---')));
  for (const [label, list] of [['Federal', all.federal], ['States + DC', stateEntries], ['Local', all.local], ['All', everything]]) {
    out.push(row([label, list.length].concat(statusCounts(list), [list.filter(e => e.verified === null).length, casesFor(list).length])));
  }
  out.push('');

  out.push('## Filing readiness by tax year', '');
  out.push(row(['Tax year', 'Federal core gaps', 'Federal situational gaps', 'Income-tax jurisdictions core-ready', 'Income-tax jurisdictions fully covered', 'Local regimes implemented', 'Cases for the year']), row(Array(7).fill('---')));
  const taxed = stateDocs.filter(d => d.hasIncomeTax);
  for (const y of YEARS) {
    const fed = readiness(all.federal, y);
    const coreReady = taxed.filter(d => readiness(d.entries, y).coreOpen === 0).length;
    const full = taxed.filter(d => { const r = readiness(d.entries, y); return r.coreOpen + r.situationalOpen === 0; }).length;
    const regimes = all.localRegimes || [];
    const localDone = regimes.filter(r => all.local.filter(e => e.regime === r.id).every(e => !isOpen(statusFor(e, y)))).length;
    out.push(row([y, fed.coreOpen, fed.situationalOpen, `${coreReady} of ${taxed.length}`, `${full} of ${taxed.length}`, `${localDone} of ${regimes.length}`, (all.cases || []).filter(c => String(c.year) === y).length]));
  }
  out.push('');

  out.push('## Federal forms', '');
  out.push(row(['Form', 'Entries'].concat(STATUSES.map(s => ICON[s]), ['Open core', 'Open situational', 'Cases'])), row(Array(STATUSES.length + 5).fill('---')));
  for (const f of all.federalForms || []) {
    const mine = all.federal.filter(e => e.form === f.id);
    const open = mine.filter(e => isOpen(e.status));
    out.push(row([cellText(f.name), mine.length].concat(statusCounts(mine), [open.filter(e => e.tier === 'core').length, open.filter(e => e.tier !== 'core').length, casesFor(mine).length])));
  }
  out.push('');

  out.push('## States and DC: category grid', '');
  out.push('Each cell shows the worst status among that category\'s entries, across all supported tax years.', '');
  out.push('Columns: ' + CATS.map((c, i) => `**${i + 1}** ${c.name}${c.tier === 'core' ? ' (core)' : ''}`).join(' · '), '');
  out.push(row(['State'].concat(CATS.map((c, i) => String(i + 1)), ['Open core', 'Open situational', 'Cases'])), row(Array(CATS.length + 4).fill('---')));
  for (const d of stateDocs) {
    const cells = CATS.map(c => {
      const mine = d.entries.filter(e => e.category === c.id);
      return mine.length ? ICON[worst(mine.map(e => e.status))] : (d.hasIncomeTax ? '?' : '➖');
    });
    const open = d.entries.filter(e => isOpen(e.status));
    out.push(row([d.jurisdiction].concat(cells, [open.filter(e => tierOf(e) === 'core').length, open.filter(e => tierOf(e) !== 'core').length, casesFor(d.entries).length])));
  }
  out.push('');

  out.push('## States and DC: year-sensitive parameters', '');
  const ys = CATS.filter(c => c.yearSensitive);
  const header = ['State'];
  ys.forEach(c => YEARS.forEach(y => header.push(`${c.name} ${y}`)));
  YEARS.forEach(y => header.push(`Cases ${y}`));
  out.push(row(header), row(Array(header.length).fill('---')));
  for (const d of taxed) {
    const cells = [d.jurisdiction];
    ys.forEach(c => YEARS.forEach(y => {
      const mine = d.entries.filter(e => e.category === c.id);
      cells.push(mine.length ? ICON[worst(mine.map(e => statusFor(e, y)))] : '?');
    }));
    const mineCases = casesFor(d.entries.filter(e => ys.some(c => c.id === e.category)));
    YEARS.forEach(y => cells.push(mineCases.filter(c => String(c.year) === y).length));
    out.push(row(cells));
  }
  out.push('');

  out.push('## Local tax regimes', '');
  out.push(row(['Regime', 'State', 'Entries', 'Worst status', 'Cases', 'Authority']), row(Array(6).fill('---')));
  for (const r of all.localRegimes || []) {
    const mine = all.local.filter(e => e.regime === r.id);
    out.push(row([cellText(r.name), r.state, mine.length, mine.length ? ICON[worst(mine.map(e => e.status))] : '?', casesFor(mine).length, r.authority]));
  }
  out.push('');
  return out.join('\n') + '\n';
}

function buildGaps() {
  const out = ['# Open Coverage Gaps', '', '> Generated by `npm run coverage` from the registry in `coverage/`. Do not edit by hand.', ''];
  out.push('**Plan item** is the item of [PLAN.md](../PLAN.md) that closes the gap. An open entry without one is not an error.', '');
  out.push('## Open entries that name no plan item', '');
  out.push(row(['Level', 'Open entries', 'Without a plan item', 'Of those, core', 'Of those, situational']), row(Array(5).fill('---')));
  for (const [registryLevelName, entriesOfRegistryLevel] of [['Federal', all.federal], ['States + DC', allStateRegistryEntries()], ['Local', all.local]]) {
    const openEntriesOfLevel = entriesOfRegistryLevel.filter(e => isOpen(e.status));
    const entriesWithoutPlanItem = openEntriesOfLevel.filter(e => !e.planItemsClosingGap);
    const coreCountWithoutPlanItem = entriesWithoutPlanItem.filter(e => tierOf(e) === 'core').length;
    out.push(row([registryLevelName, openEntriesOfLevel.length, entriesWithoutPlanItem.length, coreCountWithoutPlanItem, entriesWithoutPlanItem.length - coreCountWithoutPlanItem]));
  }
  out.push('');
  const section = (title, entries) => {
    const open = entries.filter(e => isOpen(e.status));
    if (!open.length) return;
    out.push(`## ${title} (${open.length} open)`, '');
    out.push(row(['Tier', 'Status', 'Rule', 'Form', 'Gap', 'Plan item', 'Authority']), row(Array(7).fill('---')));
    const order = e => (tierOf(e) === 'core' ? 0 : 1) * 10 + RANK.indexOf(e.status);
    open.slice().sort((a, b) => order(a) - order(b)).forEach(e => {
      const years = e.byYear ? ` (${YEARS.map(y => `${y} ${ICON[e.byYear[y]]}`).join(', ')})` : '';
      out.push(row([tierOf(e), `${ICON[e.status]} ${e.status}${years}`, `${cellText(e.title)} \`${e.id}\``, cellText(e.form || '') + (e.line ? ` line ${cellText(e.line)}` : ''), cellText(e.gap || (e.status === 'unreviewed' ? 'Not audited yet.' : '')), (e.planItemsClosingGap || []).join(', '), e.authority]));
    });
    out.push('');
  };
  section('Federal', all.federal);
  for (const code of taxonomy.jurisdictions) {
    const d = all.states[code];
    if (!d) continue;
    section(`${d.name} (${code})`, d.entries.concat(all.local.filter(e => e.id.startsWith(code + '.'))));
  }
  return out.join('\n') + '\n';
}

// ---------- Test-case coverage ----------
/** Every registry entry with the label of the jurisdiction or local regime it belongs to. */
function caseAnalysis() {
  const stateEntries = allStateRegistryEntries();
  const everything = all.federal.concat(stateEntries, all.local);
  const byEntry = new Map();
  for (const c of all.cases || []) for (const id of c.covers) {
    if (!byEntry.has(id)) byEntry.set(id, []);
    byEntry.get(id).push(c);
  }
  const casesOf = e => byEntry.get(e.id) || [];
  const implemented = everything.filter(e => e.status === 'implemented');
  const noCase = implemented.filter(e => !casesOf(e).length);
  const handOnly = implemented.filter(e => casesOf(e).length && casesOf(e).every(c => c.kind === 'hand_calculation'));
  const missingYears = everything.filter(e => e.byYear).map(e => {
    const yearsImpl = YEARS.filter(y => e.byYear[y] === 'implemented');
    const missing = yearsImpl.filter(y => !casesOf(e).some(c => String(c.year) === y));
    return { e, yearsImpl, missing };
  }).filter(x => x.missing.length);
  return { stateEntries, everything, casesOf, implemented, noCase, handOnly, missingYears };
}

function buildCaseReport(a) {
  const out = ['# Test Case Coverage', '', '> Generated by `npm run coverage` from `coverage/cases/` and the registry. Do not edit by hand.', ''];
  out.push('A test case is a return worked from an official source, stored as data in `coverage/cases/` and run by `src/tests/test-cases.ts`. Its `covers` list names the registry entries whose rule changes its expected values. Format and rules: [coverage/README.md](../coverage/README.md).', '');
  out.push('Kinds: ' + CASE_KINDS.map(k => `**${k}**${taxonomy.caseKinds[k].official ? ' (official)' : ' (not official)'}: ${taxonomy.caseKinds[k].description}`).join(' · '), '');
  const kindCells = cases => CASE_KINDS.map(k => cases.filter(c => c.kind === k).length);
  const head = ['Cases'].concat(CASE_KINDS, ['Implemented entries', 'Implemented with no case']);
  const line = (label, entries) => {
    const cases = casesFor(entries);
    const impl = entries.filter(e => e.status === 'implemented');
    return row([label, cases.length].concat(kindCells(cases), [impl.length, impl.filter(e => !a.casesOf(e).length).length]));
  };

  out.push('## Totals', '');
  out.push(row(['Level'].concat(head)), row(Array(head.length + 1).fill('---')));
  out.push(line('Federal', all.federal), line('States + DC', a.stateEntries), line('Local', all.local), line('All', a.everything), '');
  out.push(row(['Tax year', 'Cases'].concat(CASE_KINDS)), row(Array(CASE_KINDS.length + 2).fill('---')));
  for (const y of YEARS) {
    const cases = (all.cases || []).filter(c => String(c.year) === y);
    out.push(row([y, cases.length].concat(kindCells(cases))));
  }
  out.push('');

  out.push('## By jurisdiction', '');
  out.push('A case is counted for a jurisdiction when it covers at least one of that jurisdiction\'s entries.', '');
  out.push(row(['Jurisdiction'].concat(head)), row(Array(head.length + 1).fill('---')));
  out.push(line('Federal', all.federal));
  for (const code of taxonomy.jurisdictions) {
    const d = all.states[code];
    if (d) out.push(line(`${d.name} (${code})`, d.entries));
  }
  out.push('');
  out.push('## By local regime', '');
  out.push(row(['Regime'].concat(head)), row(Array(head.length + 1).fill('---')));
  for (const r of all.localRegimes || []) out.push(line(`${cellText(r.name)} \`${r.id}\``, all.local.filter(e => e.regime === r.id)));
  out.push('');

  const entryCells = e => [`\`${e.id}\``, cellText(e.title)];
  out.push(`## 1. Implemented entries with no case (${a.noCase.length})`, '');
  out.push('`--strict-cases` fails on this list.', '');
  if (a.noCase.length) {
    out.push(row(['Entry', 'Rule']), row(['---', '---']));
    a.noCase.forEach(e => out.push(row(entryCells(e))));
  } else out.push('None.');
  out.push('');

  out.push(`## 2. Implemented entries whose only cases are hand calculations (${a.handOnly.length})`, '');
  out.push('A hand calculation is the session\'s own working on the official form, not a figure the authority published. These need an official case, or the owner\'s review of the working.', '');
  if (a.handOnly.length) {
    out.push(row(['Entry', 'Rule', 'Cases']), row(['---', '---', '---']));
    a.handOnly.forEach(e => out.push(row(entryCells(e).concat([a.casesOf(e).map(c => `\`${c.id}\``).join(', ')]))));
  } else out.push('None.');
  out.push('');

  out.push(`## 3. Year-sensitive entries with no case for a year they mark implemented (${a.missingYears.length})`, '');
  out.push('`--strict-cases` fails on this list.', '');
  if (a.missingYears.length) {
    out.push(row(['Entry', 'Rule', 'Implemented for', 'No case for']), row(['---', '---', '---', '---']));
    a.missingYears.forEach(x => out.push(row(entryCells(x.e).concat([x.yearsImpl.join(', '), x.missing.join(', ')]))));
  } else out.push('None.');
  out.push('');
  return out.join('\n') + '\n';
}

const analysis = caseAnalysis();
if (strictCases) {
  analysis.noCase.forEach(e => err('coverage/cases', `${e.id} is implemented but no test case covers it`));
  analysis.missingYears.forEach(x => err('coverage/cases', `${x.e.id} is implemented for ${x.missing.join(', ')} but no case for that year covers it`));
}

if (!errors.length && !checkOnly) {
  fs.writeFileSync(path.join(ROOT, 'docs', 'coverage_matrix.md'), buildMatrix());
  fs.writeFileSync(path.join(ROOT, 'docs', 'coverage_open_gaps.md'), buildGaps());
  fs.writeFileSync(path.join(ROOT, 'docs', 'coverage_test_cases.md'), buildCaseReport(analysis));
  console.log('Wrote docs/coverage_matrix.md, docs/coverage_open_gaps.md and docs/coverage_test_cases.md');
}
finish();

function finish() {
  if (warnings.length) console.log(`\n${warnings.length} warning(s):\n  ` + warnings.join('\n  '));
  if (errors.length) {
    console.error(`\n${errors.length} error(s):\n  ` + errors.join('\n  '));
    process.exit(1);
  }
  const n = all.federal.length + all.local.length + Object.values(all.states).reduce((a, d) => a + d.entries.length, 0);
  console.log(onlyFile ? 'OK' : `Coverage registry OK: ${n} entries, ${(all.cases || []).length} test case(s), ${Object.keys(all.states).length} jurisdictions, tax years ${YEARS.join(', ')}.`);
  process.exit(0);
}
