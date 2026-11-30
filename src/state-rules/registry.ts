/**
 * State framework (WP-S0): the states that have a module. One line per state, sorted by state code, nothing else, so
 * parallel state sessions only ever add a line. A state listed here is figured by its module; every other state goes
 * through the legacy table (STATE_TAX_RULES in src/tax-engine.ts). See docs/state_module_guide.md.
 */
export { AL } from './al.js';
export { AZ } from './az.js';
export { CA } from './ca.js';
export { GA } from './ga.js';
export { IL } from './il.js';
export { LA } from './la.js';
export { MI } from './mi.js';
export { NC } from './nc.js';
export { NJ } from './nj.js';
export { NY } from './ny.js';
export { OH } from './oh.js';
export { PA } from './pa.js';
export { SC } from './sc.js';
export { VA } from './va.js';
