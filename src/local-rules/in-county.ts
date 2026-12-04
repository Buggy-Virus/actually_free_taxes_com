/**
 * Indiana county income tax (WP-L2, regime IN.county) for tax years 2024, 2025 and 2026: Schedule CT-40 (full-year
 * residents, IT-40 line 9), Schedule CT-40PNR Sections 1 and 2 (part-year and full-year nonresidents, IT-40PNR line 9)
 * and Form IT-40RNR (full-year residents of Kentucky, Michigan, Ohio, Pennsylvania or Wisconsin with only Indiana
 * wages), figured as a local return beside the Indiana state return (which keeps lines 1-8 and 10-26).
 *
 * Sources, read 2026-12-04 on forms.in.gov:
 * - IT-40 booklets 2024 (Download.aspx?id=16379), 2025 (id=16915) and 2026 (id=17336): "County Tax Instructions"
 *   (county where you lived and worked defined, January 1 rule, married filing jointly in different counties, Schedule
 *   CT-40 lines 1-7, Perry County lines 5-6 at .0140), Schedule 5 line 2 (county tax withheld), Schedule 6 line 1
 *   (credit for local taxes paid outside Indiana: lesser of A, B, C) and the Combined Limitation.
 * - IT-40PNR booklets 2024 (id=16380) and 2025 (id=16921) and 2026 (id=17337): "County Tax: Schedule CT-40PNR"
 *   (Section 1 for those who lived in an Indiana county on January 1; Section 2 for those who did not but worked in an
 *   Indiana county on January 1: principal employment income, deductions directly related, exemptions from Schedule D
 *   line 9, none for reciprocal-state wages), Schedule F line 2, Schedule G line 1.
 * - Schedules CT-40 2024 (id=16337), 2025 (id=16902), 2026 (id=17279); CT-40PNR 2024 (id=16338), 2025 (id=16904), 2026
 *   (id=17281); IT-40RNR with instructions 2024 (id=16348), 2025 (id=16925), 2026 (id=17303): lines and the county rate
 *   chart. Rates: src/local-rules/data/in-county-rates.ts (loaded on demand).
 *
 * Who owes it: the county is fixed on January 1. A person who lived in an Indiana county on January 1 pays that
 * county's rate on Indiana taxable income (CT-40 / CT-40PNR Section 1), from the residency inputs (`residentLocality`
 * for a full-year resident without periods, otherwise the `locality` of the period that contains January 1), never
 * from W-2 box 20. A person who did not live in Indiana on January 1 but whose principal place of work was in an
 * Indiana county on that day pays that county's rate on the income from that work (CT-40PNR Section 2 / IT-40RNR); the
 * work county is a panel answer ("Indiana county tax").
 *
 * Lines (keys in `lines`):
 * - Section 1 (CT-40 / CT-40PNR): 1A = IT-40 (IT-40PNR) line 7, or your share when spouses lived in different counties
 *   on January 1 (entered), 1B = the rest; 2A, 2B the county rates (x1000000 keys); 3 = 1 x 2, whole dollars, not below
 *   zero; 4 = 3A + 3B; 5 Perry County income taxed by Breckinridge, Hancock or Meade County (Kentucky), entered; 6 =
 *   5 x .0140; 7 = 4 - 6.
 * - Section 2 (CT-40PNR Section 2, IT-40RNR lines 1-6): S2-1 principal employment income (Indiana W-2 box 16 of the
 *   person, or the amount entered), S2-2 deductions (entered), S2-3 = 1 - 2, S2-4 exemptions (Schedule D line 9, all of
 *   it to the spouse with the higher rate less the other's prorated $1,000; none for a reciprocal-state resident), S2-5
 *   = 3 - 4, S2-6 the work county rate, S2-7 = 5 x 6, S2-8 = 7A + 7B.
 * - 9: IT-40 / IT-40PNR line 9 = Section 1 line 7 + Section 2 line 8.
 * - S6-1: credit for local taxes paid outside Indiana (Schedule 6 / Schedule G line 1), the lesser of the tax paid (A),
 *   the income it taxed times the line 2A rate (B) and the county tax (C); nonrefundable.
 * Payments: Indiana W-2 box 19 (county tax withheld, Schedule 5 / Schedule F line 2, IT-40RNR line 8).
 *
 * Not figured (registry gaps): the community revitalization enhancement district credit and other county offset
 * credits (Schedule 6 lines 2-3); a joint return where one spouse is in Section 1 and the other in Section 2; the
 * automatic split of line 7 between spouses in different counties (entered); military county code 00; the 30-day
 * nonresident employee exemption (enter the principal employment income without those wages).
 */
import type { TaxYear } from '../types.js';
import { dollars, pos, r2 } from '../state-rules/common.js';
import type { StateCredit, StateDocument, StateLine, StatePanelDef, StatePayment } from '../state-rules/types.js';
import { getLocalTable } from './tables.js';
import type { LocalComputation, LocalContext, LocalModule, LocalYearRulesBase, LocalityDef } from './types.js';
import type { InCountyRateData } from './data/in-county-rates.js';

export const IN_COUNTY_TABLE = 'in-county-rates';
const FORMS = 'https://forms.in.gov/Download.aspx?id=';

/** County names in county code order (01 Adams ... 92 Whitley), as the CT-40 chart prints them. */
const NAMES = ['Adams', 'Allen', 'Bartholomew', 'Benton', 'Blackford', 'Boone', 'Brown', 'Carroll', 'Cass', 'Clark', 'Clay',
  'Clinton', 'Crawford', 'Daviess', 'Dearborn', 'Decatur', 'DeKalb', 'Delaware', 'Dubois', 'Elkhart', 'Fayette', 'Floyd',
  'Fountain', 'Franklin', 'Fulton', 'Gibson', 'Grant', 'Greene', 'Hamilton', 'Hancock', 'Harrison', 'Hendricks', 'Henry',
  'Howard', 'Huntington', 'Jackson', 'Jasper', 'Jay', 'Jefferson', 'Jennings', 'Johnson', 'Knox', 'Kosciusko', 'LaGrange',
  'Lake', 'LaPorte', 'Lawrence', 'Madison', 'Marion', 'Marshall', 'Martin', 'Miami', 'Monroe', 'Montgomery', 'Morgan',
  'Newton', 'Noble', 'Ohio', 'Orange', 'Owen', 'Parke', 'Perry', 'Pike', 'Porter', 'Posey', 'Pulaski', 'Putnam', 'Randolph',
  'Ripley', 'Rush', 'St. Joseph', 'Scott', 'Shelby', 'Spencer', 'Starke', 'Steuben', 'Sullivan', 'Switzerland', 'Tippecanoe',
  'Tipton', 'Union', 'Vanderburgh', 'Vermillion', 'Vigo', 'Wabash', 'Warren', 'Warrick', 'Washington', 'Wayne', 'Wells',
  'White', 'Whitley'];

const codeOf = (name: string): string => name.toUpperCase().replace(/[^A-Z]+/g, '_');
const two = (i: number): string => String(i + 1).padStart(2, '0');

/** The 92 counties: code (the name in capitals), name, and the two-digit county code as another name. */
export const IN_COUNTIES: LocalityDef[] = NAMES.map((n, i) => ({
  code: codeOf(n),
  name: `${n} County`,
  aliases: [n, two(i)].concat(n === 'St. Joseph' ? ['Saint Joseph', 'St Joseph'] : []),
}));

/** Index of a county code in the chart (-1 when it is not an Indiana county). */
const indexOf = (code: string | null | undefined): number => IN_COUNTIES.findIndex(c => c.code === code);

interface InCountyYearRules extends LocalYearRulesBase {
  /** Perry County rate for CT-40 line 6 (the booklet prints .0140). */
  perryRate: number;
}

const IN_COUNTY_YEARS: Partial<Record<TaxYear, InCountyYearRules>> = {
  2024: { sources: [`${FORMS}16379`, `${FORMS}16380`, `${FORMS}16337`, `${FORMS}16338`, `${FORMS}16348`], perryRate: 0.014 },
  2025: { sources: [`${FORMS}16915`, `${FORMS}16921`, `${FORMS}16902`, `${FORMS}16904`, `${FORMS}16925`], perryRate: 0.014 },
  2026: { sources: [`${FORMS}17336`, `${FORMS}17337`, `${FORMS}17279`, `${FORMS}17281`, `${FORMS}17303`], perryRate: 0.014 },
};

/** States with a reciprocal agreement: their residents' Indiana wages are free of state tax but owe county tax. */
const RECIPROCAL = ['KY', 'MI', 'OH', 'PA', 'WI'];

/** The county rate of a county code for the year (0 when unknown). */
export function inCountyRate(year: number, code: string | null | undefined): number {
  const t = getLocalTable<InCountyRateData>(IN_COUNTY_TABLE);
  const i = indexOf(code);
  return t && i >= 0 ? t.data.years[year][i] : 0;
}

/** The county lived in on January 1 (null: not answered; 'OTHER'; undefined: not an Indiana resident that day). */
function januaryCounty(ctx: LocalContext): string | null | undefined {
  const p = ctx.residence.periods.find(x => x.startDay === 1);
  return p ? p.locality : undefined;
}

/** The state lived in on January 1. */
function januaryState(ctx: LocalContext): string {
  const p = ctx.plan.periods.find(x => x.startDay === 1);
  return (p ? p.state : ctx.plan.residentState || ctx.input.residentState || '').toUpperCase();
}

type Row = Record<string, unknown>;
const panel = (ctx: LocalContext): Row => (ctx.panels.find(p => p.itemKey === 'in-county')?.rows || [])[0] || {};
const answer = (v: unknown): string => String(v || '').toUpperCase().trim();

/** County withholding: Indiana W-2 box 19. */
function countyWithheld(ctx: LocalContext): { amount: number; docs: StateDocument[] } {
  const docs = ctx.documents.filter(d => d.localTaxWithheld > 0);
  return { amount: r2(docs.reduce((s, d) => s + d.localTaxWithheld, 0)), docs };
}

const joint = (ctx: LocalContext): boolean => ctx.input.filingStatus === 'married_joint';

function computeInCounty(ctx: LocalContext, rules: InCountyYearRules): LocalComputation {
  const sr = ctx.stateReturn!;
  const L = sr.lines || {};
  const row = panel(ctx);
  const lines: Record<string, number> = {};
  const steps: StateLine[] = [];
  const notes: string[] = [];
  const pnr = sr.residentStatus !== 'resident';
  const F = pnr ? { line7: 'IT-40PNR line 7', wh: 'F-2', credit: 'G-1', form: 'IT-40PNR' } : { line7: 'IT-40 line 7', wh: 'S5-2', credit: 'S6-1', form: 'IT-40' };
  const jan = januaryCounty(ctx);
  const rate = (code: string | null | undefined): number => inCountyRate(ctx.year, code);
  const pct = (r: number): string => `${r2(r * 100)}%`.replace(/(\.\d*?)0+%$/, '$1%');
  let creditRate = 0;
  let localityCode = '';
  let localityName = '';

  // ---- Section 1: lived in an Indiana county on January 1.
  if (jan !== undefined) {
    const spouseCounty = joint(ctx) ? answer(row.spouseCounty) : '';
    const split = !!spouseCounty && indexOf(spouseCounty) >= 0 && spouseCounty !== jan;
    const line7 = L['7'] || 0;
    lines['1A'] = split ? dollars(pos(row.yourShare)) : line7;
    lines['1B'] = split ? line7 - lines['1A'] : 0;
    const rA = rate(jan);
    const rB = split ? rate(spouseCounty) : 0;
    lines['2A-x1000000'] = Math.round(rA * 1e6);
    lines['3A'] = Math.max(0, dollars(lines['1A'] * rA));
    if (split) {
      lines['2B-x1000000'] = Math.round(rB * 1e6);
      lines['3B'] = Math.max(0, dollars(lines['1B'] * rB));
    }
    lines['4'] = lines['3A'] + (lines['3B'] || 0);
    lines['5'] = jan === 'PERRY' ? dollars(pos(row.perryKyIncome)) : 0;
    lines['6'] = dollars(lines['5'] * rules.perryRate);
    lines['7'] = Math.max(0, lines['4'] - lines['6']);
    creditRate = rA;
    const def = IN_COUNTIES[indexOf(jan)];
    localityCode = jan!;
    localityName = def.name;
    const sec = pnr ? 'CT-40PNR Section 1 ' : 'CT-40 ';
    steps.push({ line: '1A', label: `${sec}line 1A: ${split ? 'your share of ' : ''}${F.line7} (state taxable income)`, amount: lines['1A'] });
    steps.push({ line: '3A', label: `${sec}line 3A: county tax, ${def.name} (${pct(rA)})`, amount: lines['3A'] });
    if (split) {
      const sDef = IN_COUNTIES[indexOf(spouseCounty)];
      steps.push({ line: '1B', label: `${sec}line 1B: your spouse's share of ${F.line7}`, amount: lines['1B'] });
      steps.push({ line: '3B', label: `${sec}line 3B: county tax, ${sDef.name} (${pct(rB)})`, amount: lines['3B'] });
      notes.push(`You and your spouse lived in different counties on January 1: line 1A is your share of ${F.line7} as you entered it (each spouse's own income and exemptions; dependents' exemptions usually go to the spouse with the higher rate) and line 1B is the rest.`);
    }
    if (lines['6'] > 0) steps.push({ line: '6', label: `${sec}line 6: Perry County rate on income taxed in Breckinridge, Hancock or Meade County, Kentucky`, amount: lines['6'] });
    steps.push({ line: '7', label: `${sec}line 7: county tax`, amount: lines['7'] });
    if (ctx.residence.periods.some(p => p.locality !== jan)) {
      notes.push(`Your county for the year is the one you lived in on January 1 (${def.name}); a move to another county after January 1 counts from next year.`);
    } else if (!(ctx.input.residencyPeriods || []).length) {
      notes.push(`The county used is ${def.name}, from the Primary State panel. Indiana uses the county you lived in on January 1: if you moved to another Indiana county during the year, enter your residency periods with each county so the January 1 county is used.`);
    }
  }

  // ---- Section 2: did not live in Indiana on January 1, principal work in an Indiana county on January 1.
  if (jan === undefined) {
    const reciprocal = RECIPROCAL.includes(januaryState(ctx));
    const people: ('taxpayer' | 'spouse')[] = joint(ctx) ? ['taxpayer', 'spouse'] : ['taxpayer'];
    const work = { taxpayer: answer(row.workCounty), spouse: answer(row.spouseWorkCounty) };
    const inWork = people.filter(p => indexOf(work[p]) >= 0);
    // Exemptions (Schedule D line 9): all to the person with the higher rate, less the other's prorated personal one.
    const d9 = reciprocal ? 0 : pos(L['D-9']);
    const ratio = (L['D-8-x1000'] ?? 1000) / 1000;
    const higher = inWork.slice().sort((a, b) => rate(work[b]) - rate(work[a]))[0];
    let total = 0;
    inWork.forEach(p => {
      const c = p === 'spouse' ? 'B' : 'A';
      const docs = ctx.documents.filter(d => d.kind === 'W-2' && (d.owner === 'spouse') === (p === 'spouse'));
      const entered = p === 'spouse' ? row.spousePrincipalIncome : row.principalIncome;
      const wages = docs.reduce((s, d) => s + pos(d.stateIncome), 0);
      lines[`S2-1${c}`] = dollars(entered !== undefined && entered !== '' ? pos(entered) : wages);
      lines[`S2-2${c}`] = dollars(pos(p === 'spouse' ? row.spouseDeductions : row.deductions));
      lines[`S2-3${c}`] = lines[`S2-1${c}`] - lines[`S2-2${c}`];
      // A joint return: the other spouse's prorated personal exemption stays with the other spouse.
      const personal = joint(ctx) ? dollars(1000 * ratio) : 0;
      lines[`S2-4${c}`] = p === higher ? Math.max(0, d9 - personal) : Math.min(d9, personal);
      lines[`S2-5${c}`] = Math.max(0, lines[`S2-3${c}`] - lines[`S2-4${c}`]);
      const r = rate(work[p]);
      lines[`S2-6${c}-x1000000`] = Math.round(r * 1e6);
      lines[`S2-7${c}`] = dollars(lines[`S2-5${c}`] * r);
      total += lines[`S2-7${c}`];
      const def = IN_COUNTIES[indexOf(work[p])];
      if (p === 'taxpayer' || !localityCode) { localityCode = def.code; localityName = def.name; creditRate = r; }
      const who = p === 'spouse' ? 'Spouse: ' : '';
      steps.push({ line: `S2-1${c}`, label: `${who}CT-40PNR Section 2 line 1${c}: principal employment income (${def.name})`, amount: lines[`S2-1${c}`], sourceIds: docs.map(d => d.sourceId) });
      if (lines[`S2-2${c}`]) steps.push({ line: `S2-2${c}`, label: `${who}line 2${c}: deductions related to that income`, amount: lines[`S2-2${c}`] });
      if (lines[`S2-4${c}`]) steps.push({ line: `S2-4${c}`, label: `${who}line 4${c}: exemptions (Schedule D line 9)`, amount: lines[`S2-4${c}`] });
      steps.push({ line: `S2-7${c}`, label: `${who}line 7${c}: county tax, ${def.name} (${pct(r)})`, amount: lines[`S2-7${c}`] });
    });
    lines['S2-8'] = total;
    steps.push({ line: 'S2-8', label: 'CT-40PNR Section 2 line 8: county tax', amount: total });
    if (reciprocal) {
      notes.push(`You lived in ${januaryState(ctx)} on January 1, a state with a reciprocal agreement: your Indiana wages are free of Indiana state tax but owe the tax of the county where you worked on January 1, with no exemptions. If your only Indiana income is wages and your only credits are Indiana withholding, file Form IT-40RNR (lines 1-6 are these figures; county tax withheld goes on line 8) instead of Form IT-40PNR.`);
    }
    if (!inWork.length) notes.push('You did not live or work in an Indiana county on January 1, so you owe no Indiana county tax; any county tax withheld is refunded.');
    notes.push('Principal employment income is the income from your main Indiana job or business in the county where you worked on January 1 (wages from other jobs held at different times count too; not interest, dividends, pensions or capital gains on securities). The app uses the Indiana wages (W-2 box 16) of your Indiana W-2s unless you enter the amount in "Indiana county tax".');
  }

  lines['9'] = (lines['7'] || 0) + (lines['S2-8'] || 0);

  // ---- Schedule 6 line 1 / Schedule G line 1: credit for local taxes paid outside Indiana.
  const paidA = dollars(pos(row.otherLocalTax));
  if (paidA > 0) {
    const B = dollars(pos(row.otherLocalIncome) * creditRate);
    lines[`${F.credit}-A`] = paidA;
    lines[`${F.credit}-B`] = B;
    lines[`${F.credit}-C`] = lines['9'];
    lines[F.credit] = Math.min(paidA, B, lines['9']);
  }
  const credits: StateCredit[] = lines[F.credit] > 0
    ? [{ id: 'outside_local', line: F.credit, label: 'Credit for local taxes paid outside Indiana', amount: lines[F.credit], refundable: false }]
    : [];

  // ---- Payments: county tax withheld.
  const wh = countyWithheld(ctx);
  lines[F.wh] = dollars(wh.amount);
  const payments: StatePayment[] = wh.amount > 0
    ? [{ id: 'withholding', line: F.wh, label: 'Indiana county tax withheld (W-2 box 19)', amount: lines[F.wh], sourceIds: wh.docs.map(d => d.sourceId) }]
    : [];
  steps.push({ line: '9', label: `${F.form} line 9: county tax`, amount: lines['9'] });
  if (lines[F.credit] > 0) steps.push({ line: F.credit, label: 'Credit for local taxes paid outside Indiana (lesser of tax paid, that income x the county rate, and the county tax)', amount: lines[F.credit] });
  notes.push(`Indiana county tax is part of ${F.form}: line 9 is the county tax and ${pnr ? 'Schedule F' : 'Schedule 5'} line 2 the county tax withheld. The app shows the county part as its own return; the combined bottom line is the form as filed.`);

  return {
    locality: localityCode,
    localityName,
    residentStatus: jan !== undefined ? (sr.residentStatus === 'resident' ? 'resident' : 'part_year') : 'non_resident',
    ...(sr.residencyLabel && jan !== undefined && sr.residentStatus === 'part_year' ? { residencyLabel: sr.residencyLabel } : {}),
    base: jan !== undefined
      ? { label: `Schedule CT-40${pnr ? 'PNR Section 1' : ''} line 1: ${F.line7}`, amount: lines['1A'] + (lines['1B'] || 0) }
      : { label: 'Schedule CT-40PNR Section 2 line 5: county taxable income', amount: (lines['S2-5A'] || 0) + (lines['S2-5B'] || 0) },
    taxBeforeCredits: lines['9'],
    credits,
    otherTaxes: [],
    payments,
    lines,
    steps,
    notes,
  };
}

const COUNTY_OPTIONS: [string, string][] = [['', 'Same county as yours / not answered'] as [string, string]].concat(IN_COUNTIES.map(c => [c.code, c.name] as [string, string]));
const WORK_OPTIONS: [string, string][] = [['', 'Not answered'] as [string, string]].concat(IN_COUNTIES.map(c => [c.code, c.name] as [string, string]), [['NONE', 'Not in an Indiana county']]);

const IN_COUNTY_PANELS: StatePanelDef[] = [
  {
    key: 'in-county', section: 'credits', title: 'Indiana county tax (Schedule CT-40 / CT-40PNR / IT-40RNR)',
    officialTitle: 'Schedule CT-40 lines 1-7; CT-40PNR Section 2; Schedule 6 line 1',
    shortExplanation: 'Indiana county tax follows where you lived on January 1 (your county from the Primary State or residency panel). If you did not live in Indiana on January 1, choose the county where you mainly worked that day. Married filing jointly and living in different counties on January 1: choose your spouse\'s county and enter your share of IT-40 line 7.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'spouseCounty', label: 'Spouse\'s county on January 1, if different from yours (joint return)', kind: 'select', options: COUNTY_OPTIONS },
      { key: 'yourShare', label: 'Your share of IT-40 line 7 when your spouse lived in another county (CT-40 line 1A)', kind: 'money' },
      { key: 'workCounty', label: 'Not an Indiana resident on January 1: county where you mainly worked that day', kind: 'select', options: WORK_OPTIONS },
      { key: 'spouseWorkCounty', label: 'Not an Indiana resident on January 1: county where your spouse mainly worked that day', kind: 'select', options: WORK_OPTIONS },
      { key: 'principalIncome', label: 'Your principal employment income in that county (CT-40PNR Section 2 line 1; blank: Indiana W-2 wages)', kind: 'money' },
      { key: 'deductions', label: 'Your deductions directly related to that income (Section 2 line 2)', kind: 'money' },
      { key: 'spousePrincipalIncome', label: 'Spouse\'s principal employment income (Section 2 line 1B; blank: Indiana W-2 wages)', kind: 'money' },
      { key: 'spouseDeductions', label: 'Spouse\'s deductions directly related to that income (line 2B)', kind: 'money' },
      { key: 'perryKyIncome', label: 'Perry County residents: income taxed by Breckinridge, Hancock or Meade County, Kentucky (CT-40 line 5)', kind: 'money' },
      { key: 'otherLocalTax', label: 'Local income tax paid to a city or county outside Indiana and not refunded (Schedule 6 line 1, A)', kind: 'money' },
      { key: 'otherLocalIncome', label: 'Income that locality taxed (Schedule 6 line 1, B)', kind: 'money' },
    ],
  },
];

export const IN_COUNTY: LocalModule<InCountyYearRules> = {
  regime: 'IN.county',
  id: 'IN-county',
  state: 'IN',
  name: 'Indiana county income tax',
  form: 'Schedule CT-40 / CT-40PNR / IT-40RNR (IT-40 line 9)',
  filedWith: 'state_return',
  localities: IN_COUNTIES,
  years: IN_COUNTY_YEARS,
  tables: [IN_COUNTY_TABLE],
  applies(ctx) {
    const sr = ctx.stateReturn;
    if (!sr || sr.supported === false || sr.engine !== 'module') return false;
    const withheld = countyWithheld(ctx).amount;
    const jan = januaryCounty(ctx);
    const status = sr.residentStatus === 'resident' ? 'resident' : sr.residentStatus === 'part_year' ? 'part_year' : 'non_resident';
    if (jan === null) {
      return { notFigured: 'Choose the Indiana county where you lived on January 1 (Primary State panel, or the residency period that includes January 1), so the county tax on IT-40 line 9 (Schedule CT-40) can be figured. Until then the Indiana refund shown leaves out the county tax.', withheld, residentStatus: status };
    }
    if (jan !== undefined) {
      if (indexOf(jan) < 0) return { notFigured: 'Every Indiana resident lives in one of the 92 counties; choose the county you lived in on January 1 so the county tax (Schedule CT-40) can be figured.', withheld, residentStatus: status };
      const row = panel(ctx);
      const sp = answer(row.spouseCounty);
      if (joint(ctx) && sp && indexOf(sp) >= 0 && sp !== jan && (row.yourShare === undefined || row.yourShare === '')) {
        return { notFigured: 'You and your spouse lived in different Indiana counties on January 1: enter your share of IT-40 line 7 in "Indiana county tax" (Schedule CT-40 line 1A) so each county\'s tax can be figured.', withheld, residentStatus: status };
      }
      return true;
    }
    // Not an Indiana resident on January 1: the county of principal work on January 1.
    const row = panel(ctx);
    const work = [answer(row.workCounty)].concat(joint(ctx) ? [answer(row.spouseWorkCounty)] : []);
    if (work.some(w => indexOf(w) >= 0)) return true;
    const inWages = ctx.documents.some(d => d.kind === 'W-2' && (d.stateIncome > 0 || d.localTaxWithheld > 0));
    if (work[0] === 'NONE') return withheld > 0;
    if (inWages) {
      return { notFigured: 'You did not live in Indiana on January 1 but have Indiana wages: choose, in "Indiana county tax", the Indiana county where you mainly worked on January 1 (or "Not in an Indiana county"), so the county tax (Schedule CT-40PNR Section 2 or Form IT-40RNR) can be figured.', withheld, residentStatus: 'non_resident' };
    }
    return false;
  },
  compute: computeInCounty,
  panels: IN_COUNTY_PANELS,
};
