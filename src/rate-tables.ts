/**
 * Rate tables kept in their own data files and loaded only when a return needs them.
 *
 * A data module exports `TABLE: RateTable` and is fetched with a dynamic import. Each table is registered with a test that
 * says from the inputs whether a return needs it. The app calls `ensureRateTables` before figuring; the tests call
 * `loadAllRateTables` before running. Figuring itself stays synchronous and reads loaded tables with `getRateTable`; a rule
 * whose table is not loaded says so, and never guesses a rate.
 *
 * Each table records where its figures come from (`sources`) and when they were read (`retrieved`).
 */
import type { TaxAppState } from './types.js';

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

export type RateTableLoader = () => Promise<RateTable>;
export type IsRateTableNeeded = (returnInputsEntered: TaxAppState) => boolean;

const registeredRateTables = new Map<string, { loadRateTable: RateTableLoader; isRateTableNeeded: IsRateTableNeeded }>();
const loadedRateTables = new Map<string, RateTable>();

export function registerRateTable(rateTableId: string, loadRateTable: RateTableLoader, isRateTableNeeded: IsRateTableNeeded): void {
  registeredRateTables.set(rateTableId, { loadRateTable, isRateTableNeeded });
}

/** Put a table in the loaded set directly (tests, and tables small enough to ship inline). */
export function provideRateTable(rateTableProvided: RateTable): void {
  loadedRateTables.set(rateTableProvided.id, rateTableProvided);
}

/** Remove a table (tests). */
export function forgetRateTable(rateTableId: string): void {
  loadedRateTables.delete(rateTableId);
  registeredRateTables.delete(rateTableId);
}

/** A loaded table, or null when it is not loaded (or unknown). */
export function getRateTable<T>(rateTableId: string): RateTable<T> | null {
  return (loadedRateTables.get(rateTableId) as RateTable<T> | undefined) || null;
}

export function isRateTableLoaded(rateTableId: string): boolean {
  return loadedRateTables.has(rateTableId);
}

/** Load the given tables (those not loaded yet). Resolves to true when at least one table was loaded. */
export async function loadRateTables(rateTableIds: string[]): Promise<boolean> {
  const tablesNotLoadedYet = rateTableIds.filter(rateTableId => !loadedRateTables.has(rateTableId) && registeredRateTables.has(rateTableId));
  const tablesJustLoaded = await Promise.all(tablesNotLoadedYet.map(rateTableId => registeredRateTables.get(rateTableId)!.loadRateTable()));
  tablesJustLoaded.forEach(provideRateTable);
  return tablesJustLoaded.length > 0;
}

/** Load every registered table (the test runner). */
export function loadAllRateTables(): Promise<boolean> {
  return loadRateTables(Array.from(registeredRateTables.keys()));
}

/** Load the tables this return needs. Resolves to true when something new was loaded, so the app knows to figure again. */
export function ensureRateTables(returnInputsEntered: TaxAppState): Promise<boolean> {
  return loadRateTables(Array.from(registeredRateTables.entries())
    .filter(([, { isRateTableNeeded }]) => isRateTableNeeded(returnInputsEntered)).map(([rateTableId]) => rateTableId));
}
