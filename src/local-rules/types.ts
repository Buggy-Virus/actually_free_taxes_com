/**
 * Local framework (WP-L1): the shape of a local module.
 *
 * A local tax (a city or county income tax, a school district tax, a payroll-type district tax) is figured by a local
 * module under src/local-rules/, one file per regime or per state, never in src/tax-engine.ts. A module names the
 * regime of coverage/local/universe.json it implements, the localities it covers, its rules by tax year, the rate
 * tables it reads (data files loaded on demand, src/local-rules/tables.ts) and its input panels.
 *
 * The shared engine (src/local-rules/engine.ts) runs every module after all state returns are figured, in the order of
 * the registry (src/local-rules/index.ts), so a module may read the state return and the local returns before it. It
 * refuses a year the module has no rules for, limits nonrefundable credits to the tax in the order given, lets
 * refundable credits and payments produce a refund, and builds the LocalReturnCalculation the summary counts once.
 *
 * Who owes a local tax is decided from the residency inputs (the year-end locality `residentLocality`, and the
 * `locality` of each residency period) and, for a tax on work done in a place, from the work-location inputs the module
 * asks for. Never from the locality name typed in W-2 box 20: that name only says which local tax a withholding amount
 * in box 19 paid.
 */
import type { LocalReturnCalculation, StatePanelItem, StateReturnCalculation, TaxAppState, TaxYear } from '../types.js';
import type { FederalResult, StateCredit, StateDocument, StateLine, StatePanelDef, StatePayment } from '../state-rules/types.js';
import type { ResidencyPlan } from '../state-rules/residency.js';

/** A place a module covers: its code (stored in the inputs), its name and other names a user may type. */
export interface LocalityDef {
  code: string;
  name: string;
  aliases?: string[];
}

/** Base of a year's rules. Each module extends it. */
export interface LocalYearRulesBase {
  /** URLs the year's figures were read from. */
  sources: string[];
  /**
   * Set when the year's own form or booklet is not published and the module carries another year's rule (the return
   * then says so in a note).
   */
  carriedFrom?: number;
}

/** One period of residence in the state, with the locality lived in (null: not answered; 'OTHER': none of the state's). */
export interface LocalResidencePeriod {
  /** Day numbers within the year (1 = January 1), inclusive. */
  startDay: number;
  endDay: number;
  days: number;
  locality: string | null;
  /** WP-L2: the school district lived in (states where it is a separate answer); null when not answered or not asked. */
  schoolDistrict: string | null;
}

/** Where the filer lived in one state during the year, by locality (src/local-rules/residence.ts). */
export interface LocalResidence {
  state: string;
  yearDays: number;
  /** Periods of residence in the state in date order. Empty when the filer never lived in the state. */
  periods: LocalResidencePeriod[];
  /** True when the filer lived in the state all year (in one locality or several). */
  fullYearState: boolean;
}

/** Everything a local module may read. Modules must not read anything else (no globals, no DOM). */
export interface LocalContext {
  /** The state the regime belongs to. */
  state: string;
  year: TaxYear;
  input: TaxAppState;
  federal: FederalResult;
  /** The state's own return (resident, part-year or nonresident), when the filer has one. */
  stateReturn?: StateReturnCalculation;
  /** Every state return. */
  stateReturns: StateReturnCalculation[];
  /** Local returns already figured (modules run in registry order). */
  localReturns: LocalReturnCalculation[];
  residence: LocalResidence;
  /**
   * The residency periods of every state (src/state-rules/residency.ts). A module that splits income by the period it was
   * received in (IT-360.1 Column B) passes it to `allocateIncome`.
   */
  plan: ResidencyPlan;
  /** Documents with state information for the state (W-2 state lines with their local boxes 18 to 20, 1099s). */
  documents: StateDocument[];
  /** The state's panel items (state.statePanels for the state); local panels are stored there too. */
  panels: StatePanelItem[];
}

/**
 * Whether a regime applies to the filer: false (skip it, no return), true (figure it), or a return that is not figured,
 * with the reason (for example the locality of residence is not answered) and any withholding it leaves uncounted.
 */
export type LocalApplies = boolean | { notFigured: string; withheld?: number; residentStatus?: LocalReturnCalculation['residentStatus'] };

/** What a module returns for one local return. */
export interface LocalComputation {
  /** Locality code and name ('' for a tax not tied to one locality). */
  locality: string;
  localityName: string;
  residentStatus: LocalReturnCalculation['residentStatus'];
  /** Part-year: when the filer lived there ('Jan 1 - Jun 30'). */
  residencyLabel?: string;
  /** The form of this return when it depends on the locality (RITA Form 37 or a city's own form); default: the module's `form`. */
  formName?: string;
  /** Income the tax falls on, as the form names it. */
  base: { label: string; amount: number };
  /** Every tax before credits. */
  taxBeforeCredits: number;
  /** Credits in the order the form applies them. */
  credits: StateCredit[];
  /** Taxes added after credits. */
  otherTaxes: StateLine[];
  payments: StatePayment[];
  /** Every line as the module figured it, by the form's line number ("47a": 1813). */
  lines: Record<string, number>;
  /** The lines in form order, for display. */
  steps: StateLine[];
  notes: string[];
}

/** A local module. `R` is the module's own year-rules type. */
export interface LocalModule<R extends LocalYearRulesBase = LocalYearRulesBase> {
  /** Regime id in coverage/local/universe.json ('NY.nyc_resident'). */
  regime: string;
  /** Return id without dots ('NY-nyc_resident'): test paths read localReturnsCalc.<id>. */
  id: string;
  /** Two-letter state code. */
  state: string;
  /** Name of the tax as the return shows it. */
  name: string;
  /** The form, or the lines of the state form ('IT-201 lines 47-54'). */
  form: string;
  /** 'state_return' when the tax is figured on the state form (NYC, Yonkers, Maryland county); 'own_return' otherwise. */
  filedWith: 'state_return' | 'own_return';
  /**
   * Localities of residence the module covers (offered in the residency inputs). Empty for a tax not tied to one. A
   * module whose list lives in a rate table (thousands of Pennsylvania PSD codes) defines it as a getter that returns
   * the loaded list, and sets `localityPattern`.
   */
  localities: LocalityDef[];
  /**
   * WP-L2: the form of the module's locality codes ('^\d{6}$' for a PSD code). A stored code of that form is kept as
   * typed even before the table with the names is loaded, so the residence never changes while tables load.
   */
  localityPattern?: RegExp;
  /**
   * WP-L2: school districts as a second answer of residence (Ohio): their list (a getter, as for `localities`), the form
   * of their codes, and the label of the input.
   */
  schoolDistricts?: { list(): LocalityDef[]; pattern: RegExp; label: string };
  /** Rules by tax year. A year that is missing is not supported: the engine says so and never uses another year. */
  years: Partial<Record<TaxYear, R>>;
  /** Ids of the rate tables (src/local-rules/tables.ts) the module reads; a table not loaded gives a not-figured return. */
  tables?: string[];
  /** Whether the regime applies to the filer (from residence and work-location inputs, never the W-2 box 20 name). */
  applies(ctx: LocalContext): LocalApplies;
  /** Works down the local return. */
  compute(ctx: LocalContext, rules: R): LocalComputation;
  /** Input panels, offered in the state's section, in order. */
  panels: StatePanelDef[];
}
