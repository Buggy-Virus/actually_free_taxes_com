const loaders = new Map();
const loaded = new Map();
/** States whose tables a return may need, by table id (to load only the tables of the states in play). */
const tableStates = new Map();
/** Register a table: its id, the state it belongs to, and how to load it. */
export function registerLocalTable(id, state, loader) {
    loaders.set(id, loader);
    tableStates.set(id, state.toUpperCase());
}
/** Tables that no state decides: each says from the inputs whether a return needs it. */
const tablesNeededByReturn = new Map();
/** Register a table that belongs to no state (a federal table), loaded when `isNeeded` says so. */
export function registerTableNeededByReturn(tableId, tableLoader, isNeededByReturn) {
    loaders.set(tableId, tableLoader);
    tablesNeededByReturn.set(tableId, isNeededByReturn);
}
/** Put a table in the loaded set directly (tests, and tables small enough to ship inline). */
export function provideLocalTable(table) {
    loaded.set(table.id, table);
}
/** Remove a table (tests). */
export function forgetLocalTable(id) {
    loaded.delete(id);
    loaders.delete(id);
    tableStates.delete(id);
}
/** A loaded table, or null when it is not loaded (or unknown). */
export function getLocalTable(id) {
    return loaded.get(id) || null;
}
/** True when the table is loaded. */
export function isLocalTableLoaded(id) {
    return loaded.has(id);
}
/** Load the given tables (those not loaded yet). Resolves to true when at least one table was loaded. */
export async function loadLocalTables(ids) {
    const wanted = ids.filter(id => !loaded.has(id) && loaders.has(id));
    const tables = await Promise.all(wanted.map(id => loaders.get(id)()));
    tables.forEach(t => loaded.set(t.id, t));
    return tables.length > 0;
}
/** Load every registered table (the test runner). */
export function loadAllLocalTables() {
    return loadLocalTables(Array.from(loaders.keys()));
}
/**
 * Load the tables of the states the inputs touch (resident state, residency periods, W-2 and 1099 states) and the tables a
 * return needs whatever its state. The app calls
 * it before figuring; it resolves to true when something new was loaded, so the app knows to figure again.
 */
export function ensureLocalTables(input) {
    const states = new Set();
    const add = (s) => { const c = String(s || '').toUpperCase().trim(); if (c)
        states.add(c); };
    add(input.residentState);
    (input.residencyPeriods || []).forEach(p => add(p.state));
    (input.w2s || []).forEach(w => (w.states || []).forEach(s => add(s.state)));
    (input.otherIncome?.sources || []).forEach(s => add(s.state));
    const tableIdsForStates = Array.from(tableStates.entries()).filter(([, st]) => states.has(st)).map(([id]) => id);
    const tableIdsForReturn = Array.from(tablesNeededByReturn.entries()).filter(([, isNeededByReturn]) => isNeededByReturn(input)).map(([id]) => id);
    return loadLocalTables([...tableIdsForStates, ...tableIdsForReturn]);
}
