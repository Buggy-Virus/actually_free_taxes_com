const registeredRateTables = new Map();
const loadedRateTables = new Map();
export function registerRateTable(rateTableId, loadRateTable, isRateTableNeeded) {
    registeredRateTables.set(rateTableId, { loadRateTable, isRateTableNeeded });
}
/** Put a table in the loaded set directly (tests, and tables small enough to ship inline). */
export function provideRateTable(rateTableProvided) {
    loadedRateTables.set(rateTableProvided.id, rateTableProvided);
}
/** Remove a table (tests). */
export function forgetRateTable(rateTableId) {
    loadedRateTables.delete(rateTableId);
    registeredRateTables.delete(rateTableId);
}
/** A loaded table, or null when it is not loaded (or unknown). */
export function getRateTable(rateTableId) {
    return loadedRateTables.get(rateTableId) || null;
}
export function isRateTableLoaded(rateTableId) {
    return loadedRateTables.has(rateTableId);
}
/** Load the given tables (those not loaded yet). Resolves to true when at least one table was loaded. */
export async function loadRateTables(rateTableIds) {
    const tablesNotLoadedYet = rateTableIds.filter(rateTableId => !loadedRateTables.has(rateTableId) && registeredRateTables.has(rateTableId));
    const tablesJustLoaded = await Promise.all(tablesNotLoadedYet.map(rateTableId => registeredRateTables.get(rateTableId).loadRateTable()));
    tablesJustLoaded.forEach(provideRateTable);
    return tablesJustLoaded.length > 0;
}
/** Load every registered table (the test runner). */
export function loadAllRateTables() {
    return loadRateTables(Array.from(registeredRateTables.keys()));
}
/** Load the tables this return needs. Resolves to true when something new was loaded, so the app knows to figure again. */
export function ensureRateTables(returnInputsEntered) {
    return loadRateTables(Array.from(registeredRateTables.entries())
        .filter(([, { isRateTableNeeded }]) => isRateTableNeeded(returnInputsEntered)).map(([rateTableId]) => rateTableId));
}
