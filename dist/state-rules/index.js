/**
 * State framework (WP-S0): lookup of state modules. The list of modules is src/state-rules/registry.ts.
 */
import * as REGISTERED from './registry.js';
/** Every state that has a module, by state code. */
export const STATE_MODULES = {};
for (const m of Object.values(REGISTERED)) {
    if (STATE_MODULES[m.code])
        throw new Error(`state module ${m.code} is registered twice`);
    STATE_MODULES[m.code] = m;
}
/** The module for a state, or undefined when the state still uses the legacy table. */
export function getStateModule(code) {
    return STATE_MODULES[(code || '').toUpperCase().trim()];
}
/** True when the state is figured by its module (and never by the legacy table). */
export function isMigratedState(code) {
    return !!getStateModule(code);
}
/** A module panel by its key, with the state it belongs to. */
export function findModulePanel(key) {
    for (const m of Object.values(STATE_MODULES)) {
        const panel = m.panels.find(p => p.key === key);
        if (panel)
            return { code: m.code, panel };
    }
    return undefined;
}
