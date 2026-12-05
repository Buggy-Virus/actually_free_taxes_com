/**
 * Local framework (WP-L1): the registry of local modules.
 *
 * Modules run in the order of LOCAL_MODULES, after every state return: a module that reads another local return (the
 * NYC resident tax reads the UBT return for the IT-219 credit) comes after it. A module's rate tables are registered
 * here with their loaders (src/local-rules/tables.ts), so they are fetched only when a return in that state is figured.
 */
import type { StatePanelDef } from '../state-rules/types.js';
import type { LocalityDef, LocalModule } from './types.js';
import { AL_OCCUPATIONAL } from './al-occupational.js';
import { CO_OCCUPATIONAL_PRIVILEGE } from './co-occupational-privilege.js';
import { KS_INTANGIBLES } from './ks-intangibles.js';
import { WV_CITY_SERVICE_FEE } from './wv-city-service-fee.js';
import { IA_SURTAXES, IA_SURTAX_TABLE } from './ia-surtaxes.js';
import { IN_COUNTY, IN_COUNTY_TABLE } from './in-county.js';
import { KY_OCCUPATIONAL } from './ky-occupational.js';
import { MD_COUNTY, MD_COUNTY_TABLE } from './md-county.js';
import { MI_DETROIT, MI_OTHER_CITIES } from './mi-city.js';
import { MO_KANSAS_CITY, MO_ST_LOUIS, MO_ST_LOUIS_PROFITS } from './mo-earnings.js';
import { NY_MCTMT } from './ny-mctmt.js';
import { NY_NYC_RESIDENT } from './ny-nyc.js';
import { NY_NYC_UBT } from './ny-ubt.js';
import { NY_YONKERS_NONRESIDENT, NY_YONKERS_RESIDENT } from './ny-yonkers.js';
import { OH_MUNICIPAL, OH_MUNICIPAL_TABLE, OH_MUNICIPAL_WORK } from './oh-municipal.js';
import { OH_SCHOOL_DISTRICT, OH_SD_TABLE } from './oh-school-district.js';
import { OR_METRO_SHS, OR_MULTNOMAH_PFA, OR_TRANSIT_WITHHOLDING } from './or-portland-area.js';
import { OR_PORTLAND_ARTS_TAX } from './or-arts-tax.js';
import { OR_PORTLAND_BUSINESS } from './or-portland-business.js';
import { OR_TRANSIT_SELF_EMPLOYMENT } from './or-transit.js';
import { PA_ACT32_EIT, PA_EIT_TABLE } from './pa-act32-eit.js';
import { PA_LST, PA_LST_TABLE } from './pa-lst.js';
import { PA_PHILADELPHIA_NPT, PA_PHILADELPHIA_SIT, PA_PHILADELPHIA_TABLE, PA_PHILADELPHIA_WAGE } from './pa-philadelphia.js';
import { registerLocalTable } from './tables.js';

/** Every local module, in the order they are figured. */
const LOCAL_MODULES: LocalModule[] = [
  // The NYC resident return reads the UBT return for the IT-219 credit.
  NY_NYC_UBT as LocalModule,
  NY_NYC_RESIDENT as LocalModule,
  NY_MCTMT as LocalModule,
  // Yonkers reads the NYC return's school tax credits (Yonkers worksheet line h, IT-360.1 lines 61a and 71b).
  NY_YONKERS_RESIDENT as LocalModule,
  NY_YONKERS_NONRESIDENT as LocalModule,
  MD_COUNTY as LocalModule,
  AL_OCCUPATIONAL,
  CO_OCCUPATIONAL_PRIVILEGE,
  KS_INTANGIBLES,
  WV_CITY_SERVICE_FEE,
  IN_COUNTY as LocalModule,
  IA_SURTAXES as LocalModule,
  KY_OCCUPATIONAL,
  MI_DETROIT as LocalModule,
  MI_OTHER_CITIES,
  MO_ST_LOUIS as LocalModule,
  MO_ST_LOUIS_PROFITS as LocalModule,
  MO_KANSAS_CITY,
  OH_SCHOOL_DISTRICT as LocalModule,
  // The residence-city return credits the work-city tax.
  OH_MUNICIPAL_WORK,
  OH_MUNICIPAL,
  OR_METRO_SHS as LocalModule,
  OR_MULTNOMAH_PFA as LocalModule,
  OR_TRANSIT_WITHHOLDING,
  OR_TRANSIT_SELF_EMPLOYMENT as LocalModule,
  OR_PORTLAND_ARTS_TAX as LocalModule,
  OR_PORTLAND_BUSINESS as LocalModule,
  PA_ACT32_EIT as LocalModule,
  PA_PHILADELPHIA_WAGE,
  PA_PHILADELPHIA_NPT,
  PA_PHILADELPHIA_SIT,
  PA_LST,
];

// Rate tables, fetched only when a return in their state is figured.
registerLocalTable(MD_COUNTY_TABLE, 'MD', () => import('./data/md-county-rates.js').then(m => m.TABLE));
registerLocalTable(IA_SURTAX_TABLE, 'IA', () => import('./data/ia-surtax-rates.js').then(m => m.TABLE));
registerLocalTable(IN_COUNTY_TABLE, 'IN', () => import('./data/in-county-rates.js').then(m => m.TABLE));
registerLocalTable(OH_MUNICIPAL_TABLE, 'OH', () => import('./data/oh-municipal-rates.js').then(m => m.TABLE));
registerLocalTable(OH_SD_TABLE, 'OH', () => import('./data/oh-school-district-rates.js').then(m => m.TABLE));
registerLocalTable(PA_EIT_TABLE, 'PA', () => import('./data/pa-eit-rates.js').then(m => m.TABLE));
registerLocalTable(PA_PHILADELPHIA_TABLE, 'PA', () => import('./data/pa-philadelphia-rates.js').then(m => m.TABLE));
registerLocalTable(PA_LST_TABLE, 'PA', () => import('./data/pa-lst-rates.js').then(m => m.TABLE));

/** Every local module in the order they run. */
export function localModules(): LocalModule[] {
  return LOCAL_MODULES.slice();
}

/** The local modules of one state. */
export function localModulesFor(state: string): LocalModule[] {
  const code = state.toUpperCase();
  return LOCAL_MODULES.filter(m => m.state === code);
}

/** The localities of residence the state's modules cover (each code once), for the residency inputs. */
export function localitiesOf(state: string): LocalityDef[] {
  const seen = new Set<string>();
  const out: LocalityDef[] = [];
  localModulesFor(state).forEach(m => m.localities.forEach(l => { if (!seen.has(l.code)) { seen.add(l.code); out.push(l); } }));
  return out;
}

/** WP-L2: the forms of locality codes the state's modules keep as typed before their tables load. */
export function localityPatternsOf(state: string): RegExp[] {
  return localModulesFor(state).map(m => m.localityPattern).filter((p): p is RegExp => !!p);
}

/** WP-L2: the state's school districts (the second answer of residence), or null when its modules do not ask for one. */
export function schoolDistrictsOf(state: string): { list: LocalityDef[]; patterns: RegExp[]; label: string } | null {
  const ms = localModulesFor(state).filter(m => m.schoolDistricts);
  if (!ms.length) return null;
  const seen = new Set<string>();
  const list: LocalityDef[] = [];
  ms.forEach(m => m.schoolDistricts!.list().forEach(l => { if (!seen.has(l.code)) { seen.add(l.code); list.push(l); } }));
  return { list, patterns: ms.map(m => m.schoolDistricts!.pattern), label: ms[0].schoolDistricts!.label };
}

/** Add a module at the end of the order (tests use it for a test-only regime). Replaces a module with the same id. */
export function registerLocalModule(m: LocalModule): void {
  unregisterLocalModule(m.id);
  LOCAL_MODULES.push(m as LocalModule);
}

/** Remove a module by id (tests). */
export function unregisterLocalModule(id: string): void {
  const i = LOCAL_MODULES.findIndex(m => m.id === id);
  if (i >= 0) LOCAL_MODULES.splice(i, 1);
}

/** A local module's panel by key, with the state it belongs to. */
export function findLocalPanel(key: string): { state: string; panel: StatePanelDef } | null {
  for (const m of LOCAL_MODULES) {
    const panel = m.panels.find(p => p.key === key);
    if (panel) return { state: m.state, panel };
  }
  return null;
}

/** The local panels of a state (each key once), in module order. */
export function localPanelsFor(state: string): StatePanelDef[] {
  const seen = new Set<string>();
  return localModulesFor(state).reduce((acc, m) => acc.concat(m.panels.filter(p => !seen.has(p.key) && (seen.add(p.key), true))), [] as StatePanelDef[]);
}
