/**
 * Local framework (WP-L1): the rate tables of regimes with many localities (Maryland's 24 county rates; Pennsylvania's and
 * Ohio's hundreds of municipalities), kept in data modules under src/local-rules/data/. The loading itself is
 * src/rate-tables.ts; a local table is needed when its state is in play in the return.
 */
import { registerRateTable, RateTableLoader } from '../rate-tables.js';
import type { TaxAppState } from '../types.js';

export type { RateTable } from '../rate-tables.js';
export {
  provideRateTable as provideLocalTable, forgetRateTable as forgetLocalTable, getRateTable as getLocalTable,
  isRateTableLoaded as isLocalTableLoaded, loadRateTables as loadLocalTables, loadAllRateTables as loadAllLocalTables,
} from '../rate-tables.js';

/** The states the inputs touch: resident state, residency periods, W-2 and 1099 states. */
function statesInPlay(returnInputsEntered: TaxAppState): Set<string> {
  const stateCodesEntered: unknown[] = [
    returnInputsEntered.residentState,
    ...(returnInputsEntered.residencyPeriods || []).map(residencyPeriod => residencyPeriod.state),
    ...(returnInputsEntered.w2s || []).flatMap(wageStatement => (wageStatement.states || []).map(stateBoxes => stateBoxes.state)),
    ...(returnInputsEntered.otherIncome?.sources || []).map(incomeSource => incomeSource.state),
  ];
  return new Set(stateCodesEntered.map(stateCodeEntered => String(stateCodeEntered || '').toUpperCase().trim()).filter(Boolean));
}

/** Register a table: its id, the state it belongs to, and how to load it. */
export function registerLocalTable(id: string, state: string, loader: RateTableLoader): void {
  registerRateTable(id, loader, returnInputsEntered => statesInPlay(returnInputsEntered).has(state.toUpperCase()));
}
