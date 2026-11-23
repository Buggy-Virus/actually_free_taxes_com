#!/usr/bin/env node
/**
 * Tax-rule coverage registry: validator and report generator.
 *
 *   node scripts/coverage-check.mjs            validate everything, write docs/coverage_matrix.md and docs/coverage_open_gaps.md
 *   node scripts/coverage-check.mjs --check    validate everything, write nothing (used by `npm test`)
 *   node scripts/coverage-check.mjs --file coverage/states/CA.json    validate one file only
 *   node scripts/coverage-check.mjs --seed     add an `unreviewed` entry for every cell of the universe that has none, then validate
 *
 * Exit code 1 when the registry is malformed or a cell of the closed universe is unresolved.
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

function isOfficialHost(url) {
  let host;
  try { host = new URL(url).hostname.toLowerCase(); } catch (e) { return null; }
  if (/\.(gov|us|mil)$/.test(host)) return true;
  return taxonomy.officialNonGovHosts.some(h => host === h || host.endsWith('.' + h));
}
const isStr = v => typeof v === 'string' && v.trim().length > 0;
const seenIds = new Map();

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
  if (isStr(e.testAnchor)) {
    const t = sourceText(TESTS);
    if (t === null || !t.includes(e.testAnchor)) err(at, `testAnchor not found in ${TESTS}: "${e.testAnchor}"`);
  }
  const hasGapStatus = ['partial', 'passthrough', 'not_modeled'].includes(e.status);
  if (hasGapStatus && !isStr(e.gap)) err(at, `gap is required when status is ${e.status}`);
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

// ---------- Single-file mode ----------
if (onlyFile) {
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

// ---------- Report ----------
const ICON = { unreviewed: '❔', implemented: '✅', partial: '🟡', passthrough: '✍️', not_modeled: '❌', not_applicable: '➖' };
const count = (entries, fn) => entries.reduce((acc, e) => { const k = fn(e); acc[k] = (acc[k] || 0) + 1; return acc; }, {});
const tierOf = e => e.tier || (CAT_BY_ID[e.category] ? CAT_BY_ID[e.category].tier : 'situational');
const isOpen = s => ['unreviewed', 'partial', 'passthrough', 'not_modeled'].includes(s);
const cellText = s => String(s == null ? '' : s).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
const row = cells => `| ${cells.join(' | ')} |`;
const statusCounts = entries => { const c = count(entries, e => e.status); return STATUSES.map(s => c[s] || 0); };

function readiness(entries, year) {
  const open = entries.filter(e => isOpen(statusFor(e, year)));
  const coreOpen = open.filter(e => tierOf(e) === 'core').length;
  return { coreOpen, situationalOpen: open.length - coreOpen, unverified: entries.filter(e => e.verified === null).length };
}

function buildMatrix() {
  const out = [];
  const stateDocs = taxonomy.jurisdictions.map(c => all.states[c]).filter(Boolean);
  const stateEntries = stateDocs.reduce((a, d) => a.concat(d.entries), []);
  const everything = all.federal.concat(stateEntries, all.local);
  out.push('# Tax Rule Coverage Matrix', '');
  out.push('> Generated by `npm run coverage` from the registry in `coverage/`. Do not edit by hand. Edit the registry and regenerate.', '');
  out.push('Legend: ❔ unreviewed (nobody has audited this cell yet) · ✅ implemented · 🟡 partial · ✍️ pass-through (user types the final amount) · ❌ not modeled · ➖ not applicable', '');
  out.push('A jurisdiction is **core-ready** for a year when no core-tier entry is open, and **fully covered** when no entry at all is open. Every open entry is listed in [coverage_open_gaps.md](./coverage_open_gaps.md).', '');

  out.push('## Totals', '');
  out.push(row(['Level', 'Entries'].concat(STATUSES.map(s => `${ICON[s]} ${s}`), ['Not verified against a source'])), row(Array(STATUSES.length + 3).fill('---')));
  for (const [label, list] of [['Federal', all.federal], ['States + DC', stateEntries], ['Local', all.local], ['All', everything]]) {
    out.push(row([label, list.length].concat(statusCounts(list), [list.filter(e => e.verified === null).length])));
  }
  out.push('');

  out.push('## Filing readiness by tax year', '');
  out.push(row(['Tax year', 'Federal core gaps', 'Federal situational gaps', 'Income-tax jurisdictions core-ready', 'Income-tax jurisdictions fully covered', 'Local regimes implemented']), row(Array(6).fill('---')));
  const taxed = stateDocs.filter(d => d.hasIncomeTax);
  for (const y of YEARS) {
    const fed = readiness(all.federal, y);
    const coreReady = taxed.filter(d => readiness(d.entries, y).coreOpen === 0).length;
    const full = taxed.filter(d => { const r = readiness(d.entries, y); return r.coreOpen + r.situationalOpen === 0; }).length;
    const regimes = all.localRegimes || [];
    const localDone = regimes.filter(r => all.local.filter(e => e.regime === r.id).every(e => !isOpen(statusFor(e, y)))).length;
    out.push(row([y, fed.coreOpen, fed.situationalOpen, `${coreReady} of ${taxed.length}`, `${full} of ${taxed.length}`, `${localDone} of ${regimes.length}`]));
  }
  out.push('');

  out.push('## Federal forms', '');
  out.push(row(['Form', 'Entries'].concat(STATUSES.map(s => ICON[s]), ['Open core', 'Open situational'])), row(Array(STATUSES.length + 4).fill('---')));
  for (const f of all.federalForms || []) {
    const mine = all.federal.filter(e => e.form === f.id);
    const open = mine.filter(e => isOpen(e.status));
    out.push(row([cellText(f.name), mine.length].concat(statusCounts(mine), [open.filter(e => e.tier === 'core').length, open.filter(e => e.tier !== 'core').length])));
  }
  out.push('');

  out.push('## States and DC: category grid', '');
  out.push('Each cell shows the worst status among that category\'s entries, across all supported tax years.', '');
  out.push('Columns: ' + CATS.map((c, i) => `**${i + 1}** ${c.name}${c.tier === 'core' ? ' (core)' : ''}`).join(' · '), '');
  out.push(row(['State'].concat(CATS.map((c, i) => String(i + 1)), ['Open core', 'Open situational'])), row(Array(CATS.length + 3).fill('---')));
  for (const d of stateDocs) {
    const cells = CATS.map(c => {
      const mine = d.entries.filter(e => e.category === c.id);
      return mine.length ? ICON[worst(mine.map(e => e.status))] : (d.hasIncomeTax ? '?' : '➖');
    });
    const open = d.entries.filter(e => isOpen(e.status));
    out.push(row([d.jurisdiction].concat(cells, [open.filter(e => tierOf(e) === 'core').length, open.filter(e => tierOf(e) !== 'core').length])));
  }
  out.push('');

  out.push('## States and DC: year-sensitive parameters', '');
  const ys = CATS.filter(c => c.yearSensitive);
  const header = ['State'];
  ys.forEach(c => YEARS.forEach(y => header.push(`${c.name} ${y}`)));
  out.push(row(header), row(Array(header.length).fill('---')));
  for (const d of taxed) {
    const cells = [d.jurisdiction];
    ys.forEach(c => YEARS.forEach(y => {
      const mine = d.entries.filter(e => e.category === c.id);
      cells.push(mine.length ? ICON[worst(mine.map(e => statusFor(e, y)))] : '?');
    }));
    out.push(row(cells));
  }
  out.push('');

  out.push('## Local tax regimes', '');
  out.push(row(['Regime', 'State', 'Entries', 'Worst status', 'Authority']), row(Array(5).fill('---')));
  for (const r of all.localRegimes || []) {
    const mine = all.local.filter(e => e.regime === r.id);
    out.push(row([cellText(r.name), r.state, mine.length, mine.length ? ICON[worst(mine.map(e => e.status))] : '?', r.authority]));
  }
  out.push('');
  return out.join('\n') + '\n';
}

function buildGaps() {
  const out = ['# Open Coverage Gaps', '', '> Generated by `npm run coverage` from the registry in `coverage/`. Do not edit by hand.', ''];
  const section = (title, entries) => {
    const open = entries.filter(e => isOpen(e.status));
    if (!open.length) return;
    out.push(`## ${title} (${open.length} open)`, '');
    out.push(row(['Tier', 'Status', 'Rule', 'Form', 'Gap', 'Authority']), row(Array(6).fill('---')));
    const order = e => (tierOf(e) === 'core' ? 0 : 1) * 10 + RANK.indexOf(e.status);
    open.slice().sort((a, b) => order(a) - order(b)).forEach(e => {
      const years = e.byYear ? ` (${YEARS.map(y => `${y} ${ICON[e.byYear[y]]}`).join(', ')})` : '';
      out.push(row([tierOf(e), `${ICON[e.status]} ${e.status}${years}`, `${cellText(e.title)} \`${e.id}\``, cellText(e.form || '') + (e.line ? ` line ${cellText(e.line)}` : ''), cellText(e.gap || (e.status === 'unreviewed' ? 'Not audited yet.' : '')), e.authority]));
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

if (!errors.length && !checkOnly) {
  fs.writeFileSync(path.join(ROOT, 'docs', 'coverage_matrix.md'), buildMatrix());
  fs.writeFileSync(path.join(ROOT, 'docs', 'coverage_open_gaps.md'), buildGaps());
  console.log('Wrote docs/coverage_matrix.md and docs/coverage_open_gaps.md');
}
finish();

function finish() {
  if (warnings.length) console.log(`\n${warnings.length} warning(s):\n  ` + warnings.join('\n  '));
  if (errors.length) {
    console.error(`\n${errors.length} error(s):\n  ` + errors.join('\n  '));
    process.exit(1);
  }
  const n = all.federal.length + all.local.length + Object.values(all.states).reduce((a, d) => a + d.entries.length, 0);
  console.log(onlyFile ? 'OK' : `Coverage registry OK: ${n} entries, ${Object.keys(all.states).length} jurisdictions, tax years ${YEARS.join(', ')}.`);
  process.exit(0);
}
