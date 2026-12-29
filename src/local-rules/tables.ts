/**
 * Local framework (WP-L1): rate tables kept in data files and loaded on demand.
 *
 * A regime with many localities (Maryland's 24 county rates; Pennsylvania's and Ohio's hundreds of municipalities in
 * WP-L2) keeps its rates in a data module under src/local-rules/data/, which exports `TABLE: RateTable`. The module is
 * fetched with a dynamic import only when a return needs it: the app calls `ensureLocalTables` before figuring, the tests
 * call `loadAllLocalTables` before running. Figuring itself stays synchronous and reads loaded tables with
 * `getLocalTable`; a module whose table is not loaded gets a return that says so, never a guessed rate.
 *
 * Each table records where its figures come from (`sources`) and when they were read (`retrieved`).
 */
import type { TaxAppState } from '../types.js';

/** A rate table: data plus its sources. `T` is the table's own data shape. */
export interface RateTable<T = unknown> {
  id: string;
  title: string;
  /** URLs of the official pages or forms the figures were read from. */
  sources: string[];
  /** Date the sources were read (YYYY-MM-DD). */
  retrieved: string;
  data: T;
}

type Loader = () => Promise<RateTable>;

const loaders = new Map<string, Loader>();
const loaded = new Map<string, RateTable>();
/** States whose tables a return may need, by table id (to load only the tables of the states in play). */
const tableStates = new Map<string, string>();

/** Register a table: its id, the state it belongs to, and how to load it. */
export function registerLocalTable(id: string, state: string, loader: Loader): void {
  loaders.set(id, loader);
  tableStates.set(id, state.toUpperCase());
}

/** Tables that no state decides: each says from the inputs whether a return needs it. */
const tablesNeededByReturn = new Map<string, (returnInputsEntered: TaxAppState) => boolean>();

/** Register a table that belongs to no state (a federal table), loaded when `isNeeded` says so. */
export function registerTableNeededByReturn(tableId: string, tableLoader: Loader, isNeededByReturn: (returnInputsEntered: TaxAppState) => boolean): void {
  loaders.set(tableId, tableLoader);
  tablesNeededByReturn.set(tableId, isNeededByReturn);
}

/** Put a table in the loaded set directly (tests, and tables small enough to ship inline). */
export function provideLocalTable(table: RateTable): void {
  loaded.set(table.id, table);
}

/** Remove a table (tests). */
export function forgetLocalTable(id: string): void {
  loaded.delete(id);
  loaders.delete(id);
  tableStates.delete(id);
}

/** A loaded table, or null when it is not loaded (or unknown). */
export function getLocalTable<T>(id: string): RateTable<T> | null {
  return (loaded.get(id) as RateTable<T> | undefined) || null;
}

/** True when the table is loaded. */
export function isLocalTableLoaded(id: string): boolean {
  return loaded.has(id);
}

/** Load the given tables (those not loaded yet). Resolves to true when at least one table was loaded. */
export async function loadLocalTables(ids: string[]): Promise<boolean> {
  const wanted = ids.filter(id => !loaded.has(id) && loaders.has(id));
  const tables = await Promise.all(wanted.map(id => loaders.get(id)!()));
  tables.forEach(t => loaded.set(t.id, t));
  return tables.length > 0;
}

/** Load every registered table (the test runner). */
export function loadAllLocalTables(): Promise<boolean> {
  return loadLocalTables(Array.from(loaders.keys()));
}

/**
 * Load the tables of the states the inputs touch (resident state, residency periods, W-2 and 1099 states) and the tables a
 * return needs whatever its state. The app calls
 * it before figuring; it resolves to true when something new was loaded, so the app knows to figure again.
 */
export function ensureLocalTables(input: TaxAppState): Promise<boolean> {
  const states = new Set<string>();
  const add = (s: unknown) => { const c = String(s || '').toUpperCase().trim(); if (c) states.add(c); };
  add(input.residentState);
  (input.residencyPeriods || []).forEach(p => add(p.state));
  (input.w2s || []).forEach(w => (w.states || []).forEach(s => add(s.state)));
  (input.otherIncome?.sources || []).forEach(s => add(s.state));
  const tableIdsForStates = Array.from(tableStates.entries()).filter(([, st]) => states.has(st)).map(([id]) => id);
  const tableIdsForReturn = Array.from(tablesNeededByReturn.entries()).filter(([, isNeededByReturn]) => isNeededByReturn(input)).map(([id]) => id);
  return loadLocalTables([...tableIdsForStates, ...tableIdsForReturn]);
}
