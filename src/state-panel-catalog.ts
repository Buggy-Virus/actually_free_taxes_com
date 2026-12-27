/**
 * Actually Free Taxes - State & Locality Panel Catalog
 * Provides state-specific and general state/local items across Other Income, Adjustments, Credits, and Itemized Deductions.
 */

import { PanelSectionCategory, PanelSize, StatePanelItem } from './types.js';
import { saveChoicesShownFirst } from './income-docs-ui.js';
import { getStateModule, findModulePanel } from './state-rules/index.js';
import { findLocalPanel, localPanelsFor } from './local-rules/index.js';
import type { StatePanelField } from './state-rules/types.js';

export interface StatePanelCatalogEntry {
  key: string;
  states: string[] | '*'; // '*' means available for any state
  section: PanelSectionCategory;
  title: string;
  officialTitle: string;
  shortExplanation: string;
  ratingKey: string;
  size: PanelSize;
  /** WP-S0 module panels: the fields of each row (no fields: the one-amount panel). */
  fields?: StatePanelField[];
  repeatable?: boolean;
  addLabel?: string;
}

/**
 * Panels for the states without a module: Massachusetts (figured by the legacy table until its module is written) and
 * the states with no income tax. Every other state offers its module's panels (src/state-rules/), never these.
 */
export const STATE_PANEL_CATALOG: StatePanelCatalogEntry[] = [
  // ===================== MA SPECIFIC =====================
  {
    key: 'ma-rent-deduction',
    states: ['MA'],
    section: 'adjustments',
    title: 'MA Rental Deduction (50% up to $4k)',
    officialTitle: 'Form 1 • Line 14a (50% of Rent Paid)',
    shortExplanation: 'Deduct 50% of rent paid for your principal MA residence, up to $4,000.',
    ratingKey: 'itemized-mortgage',
    size: 'sm'
  },
  {
    key: 'ma-commuter-deduction',
    states: ['MA'],
    section: 'adjustments',
    title: 'MA Commuter Deduction (MBTA / Tolls)',
    officialTitle: 'Schedule Y • Line 15 (Over $150, Max $750)',
    shortExplanation: 'Deduct MBTA passes and E-ZPass MA tolls exceeding $150, up to $750.',
    ratingKey: 'adj-educator',
    size: 'sm'
  },
  {
    key: 'ma-circuit-breaker',
    states: ['MA'],
    section: 'credits',
    title: 'MA Senior Circuit Breaker Credit',
    officialTitle: 'Schedule CB • Age 65+ Property/Rent',
    shortExplanation: 'Refundable credit for MA residents age 65+ whose property tax or 25% of rent exceeds 10% of income.',
    ratingKey: 'credits-age-blind',
    size: 'sm'
  },

  // ===================== GENERAL (ANY STATE WITHOUT A MODULE) =====================
  {
    key: 'state-other-income-general',
    states: '*',
    section: 'other-income',
    title: 'State-Only Income Additions',
    officialTitle: 'State Schedule • Additions to Federal AGI',
    shortExplanation: 'Out-of-state municipal bond interest or other income taxable by this state.',
    ratingKey: 'other-interest',
    size: 'sm'
  },
  {
    key: 'state-treasury-subtraction',
    states: '*',
    section: 'adjustments',
    title: 'U.S. Treasury / State Subtractions',
    officialTitle: 'State Schedule • Subtractions from AGI',
    shortExplanation: 'U.S. Treasury bill/bond interest (exempt from state tax) or state-specific subtractions.',
    ratingKey: 'adj-student-loan',
    size: 'sm'
  },
  {
    key: 'state-529-general',
    states: '*',
    section: 'adjustments',
    title: 'State 529 Plan Contribution',
    officialTitle: 'State Schedule • Education Subtraction',
    shortExplanation: 'Deductible contributions to your state-sponsored 529 education savings plan.',
    ratingKey: 'adj-ira',
    size: 'sm'
  },
  {
    key: 'state-credit-general',
    states: '*',
    section: 'credits',
    title: 'State Tax Credit',
    officialTitle: 'State Return • Direct Tax Credits',
    shortExplanation: 'Direct state credits (state EITC, renter credit, energy credit, or child credit).',
    ratingKey: 'credits-clean-energy',
    size: 'sm'
  },
  {
    key: 'state-itemized-general',
    states: '*',
    section: 'itemized',
    title: 'State Itemized Deduction Override',
    officialTitle: 'State Schedule A • Itemized Deductions',
    shortExplanation: 'Additional state-allowed itemized deductions (e.g. state-only property/medical/union dues).',
    ratingKey: 'itemized-charity',
    size: 'sm'
  },
];

/**
 * The panels offered for a state and section. A state with a module (src/state-rules/) offers only its module's panels;
 * the shared catalog above, including its '*' entries, is for the states without one.
 */
export function getStateCatalogForSection(stateCode: string, section: PanelSectionCategory): StatePanelCatalogEntry[] {
  const code = stateCode.toUpperCase();
  const mod = getStateModule(code);
  // WP-L1: the state's local modules offer their panels in the state's section, after the state's own.
  const local = localPanelsFor(code).filter(p => p.section === section).map(p => ({ ...p, states: [code] }));
  if (mod) return mod.panels.filter(p => p.section === section).map(p => ({ ...p, states: [mod.code] } as StatePanelCatalogEntry)).concat(local);
  return STATE_PANEL_CATALOG.filter(
    entry => entry.section === section && (entry.states === '*' || entry.states.includes(code))
  ).concat(local);
}

export function getStateCatalogEntry(key: string): StatePanelCatalogEntry | undefined {
  const found = findModulePanel(key);
  if (found) return { ...found.panel, states: [found.code] };
  const local = findLocalPanel(key);
  if (local) return { ...local.panel, states: [local.state] };
  return STATE_PANEL_CATALOG.find(e => e.key === key);
}

/**
 * Fills in the choices the panels show as chosen but the rows do not hold yet, for new rows and for returns saved
 * before the app did this.
 */
export function saveChoicesShownInStatePanels(items: StatePanelItem[]): void {
  items.forEach(item => {
    const fields = getStateCatalogEntry(item.itemKey)?.fields;
    if (fields) (item.rows || []).forEach(row => saveChoicesShownFirst(row, fields));
  });
}

/**
 * How to show a saved panel whose key is no longer offered: an input from the shared catalog saved before the state got
 * its module (for example 'ny-529-deduction'). Some modules still read such an amount, so it stays on screen as a plain
 * amount the user can see, change or remove. Looks like the '*' panel of the same section.
 */
export function savedPanelFallbackEntry(key: string, stateCode: string, section: PanelSectionCategory): StatePanelCatalogEntry {
  const code = stateCode.toUpperCase();
  const general = STATE_PANEL_CATALOG.find(e => e.states === '*' && e.section === section);
  return {
    key,
    states: [code],
    section,
    title: `Saved ${code} amount (${key})`,
    officialTitle: 'Input from an earlier version of the app',
    shortExplanation: `This input is no longer offered for ${code}. The ${code} return may still use the amount; remove the panel if it no longer applies.`,
    ratingKey: general ? general.ratingKey : 'other-interest',
    size: 'sm',
  };
}
