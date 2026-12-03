/**
 * State framework (WP-S0): the shape of a state module.
 *
 * One module per state under src/state-rules/ (for example pa.ts). A module holds the state's rules keyed by tax year,
 * its own filing-status mapping, the function that works down its resident form line by line, and the inputs (panels)
 * it needs. Plain amounts are data in `years`; rules with their own logic are functions in the module.
 *
 * The shared engine (src/state-rules/engine.ts) picks the year, refuses a year the module does not have, limits
 * nonrefundable credits to the tax, lets refundable credits and payments produce a refund, and turns the result into
 * the StateReturnCalculation the rest of the app reads. Guide for state sessions: docs/state_module_guide.md.
 */
import type {
  FilingStatus, IncomeSourceType, PanelSectionCategory, PanelSize, PersonRole, StatePanelItem, StateReturnCalculation,
  TaxAppState, TaxCalculationSummary, TaxYear,
} from '../types.js';
import type { PartYearInfo } from './residency.js';

/**
 * How a state taxes a part-year resident (WP-M1). Each module that figures part-year returns names its method:
 * - 'income_ratio': tax figured on all income as if a full-year resident, then multiplied by the share of income that
 *   belongs to the state (California Form 540NR).
 * - 'prorated_deductions': only the state's part of income is taxed, and deductions and exemptions are prorated by the
 *   state's share of income or of the year (Illinois Schedule NR).
 * - 'separate_schedule': only the state's part of income is taxed, on the state's own part-year schedule or form,
 *   with nothing prorated (Pennsylvania PA-40 with no deductions).
 */
export type PartYearMethod = 'income_ratio' | 'prorated_deductions' | 'separate_schedule';

/** A module's part-year resident return (WP-M1). Optional: a state without it shows "part-year not yet figured". */
export interface StatePartYear<R extends StateYearRulesBase = StateYearRulesBase> {
  method: PartYearMethod;
  /** The form a part-year resident files (shown as the return's form), e.g. 'Form 540NR'. */
  form: string;
  /**
   * The part-year return. `ctx.residency` is 'part_year' and `ctx.partYear` holds the periods and the state's part of
   * each federal income line. Payments are the state's own as on the resident return.
   */
  compute(ctx: StateContext, rules: R): StateComputation;
  /**
   * False when the state's part-year return never uses the days-of-residence split of unassigned income (Washington's
   * capital gains tax follows the date of each sale). The engine then leaves the residency note about items split by
   * days off the return. Default true.
   */
  usesDaySplit?: boolean;
}

/** The federal return as computed, before any state return. Modules read AGI, taxable income, credits etc. from it. */
export type FederalResult = Omit<TaxCalculationSummary, 'stateReturnsCalc' | 'unifiedSummaryCalc'>;

/** One document line that carries state information for one state: a W-2 state line, or a 1099 / W-2G. */
export interface StateDocument {
  kind: 'W-2' | IncomeSourceType;
  /** DOM id of the input, for the dependency arrows. */
  sourceId: string;
  owner: PersonRole;
  /** W-2 box 16, or the state income / distribution box of a 1099 (0 when the form has none or it is blank). */
  stateIncome: number;
  /** W-2 box 17, or the state tax withheld box of a 1099 / W-2G. */
  stateTaxWithheld: number;
  localWages: number;
  localTaxWithheld: number;
  localityName: string;
  /** Index of the W-2 in state.w2s, or the id of the IncomeSource. */
  ref: number;
}

/** Everything a module may read. Modules must not read anything else (no globals, no DOM). */
export interface StateContext {
  code: string;
  year: TaxYear;
  /** 'part_year' only reaches a module's `partYear.compute` (WP-M1). */
  residency: 'resident' | 'nonresident' | 'part_year';
  /** Part-year returns only: the state's periods and its part of each federal income line (src/state-rules/residency.ts). */
  partYear?: PartYearInfo;
  /** The raw inputs. */
  input: TaxAppState;
  /** The federal return as figured. */
  federal: FederalResult;
  /** Documents tagged to this state (a 1099 with no state is the resident state's). */
  documents: StateDocument[];
  /** This state's panel items (state.statePanels filtered to this state). */
  panels: StatePanelItem[];
  /** Returns already figured for the other states (nonresident returns, for a resident credit). */
  otherStateReturns: StateReturnCalculation[];
}

/** A line of the state form, for display and for test cases. */
export interface StateLine {
  /** Line number as printed on the form ("1a", "12"), or '' for a step that is not a form line. */
  line: string;
  label: string;
  amount: number;
  /** DOM ids of the inputs the amount comes from. */
  sourceIds?: string[];
}

/** A credit claimed on the state return. The engine limits nonrefundable credits, in the order given, to the tax. */
export interface StateCredit {
  id: string;
  line?: string;
  label: string;
  /** The credit as figured before the tax limit. */
  amount: number;
  refundable: boolean;
}

/** A payment: withholding, estimated payment, extension payment, prior-year overpayment applied. */
export interface StatePayment {
  id: 'withholding' | 'estimated' | 'extension' | 'prior_year_overpayment' | string;
  line?: string;
  label: string;
  amount: number;
  sourceIds?: string[];
}

/** What a module returns for one resident return. */
export interface StateComputation {
  /** The state's own filing status (as the form names it, e.g. "S", "J", "F"), and its label. */
  filingStatus: string;
  filingStatusLabel: string;
  /** The figure the state return starts from, e.g. federal AGI, federal taxable income, or the state's own total. */
  startingPoint: { label: string; amount: number };
  /** Total income after additions and subtractions, before deductions and exemptions. */
  stateIncome: number;
  /** Deductions and exemptions that are subtracted from income, as the module figured them (0 when none). */
  deductions: number;
  exemptions: number;
  taxableIncome: number;
  /** Every tax before credits (rate schedule, surtaxes, recapture). */
  taxBeforeCredits: number;
  /** Credits in the order the form applies them. */
  credits: StateCredit[];
  /** Taxes added after credits (use tax and similar). */
  otherTaxes: StateLine[];
  payments: StatePayment[];
  /**
   * Every line of the form as the module figured it, by line number as printed ("1a": 52000). Lines the engine
   * figures (credit limits, totals) are written by the module too, so this map is the form.
   */
  lines: Record<string, number>;
  /** The lines in form order, for display. */
  steps: StateLine[];
  notes: string[];
  /** Detail of a credit for tax paid to other states (its StateCredit has id 'other_states'). */
  creditedStates?: { fromState: string; sourceTaxPaid: number; homeAttributableTax: number; creditAllowed: number }[];
  /** Local tax shown with the state until WP-L1 gives local returns their own place. Never part of the state refund. */
  localTax?: { liability: number; withheld: number; label: string };
}

/** Base of a year's rules. Each module extends it with its own fields. */
export interface StateYearRulesBase {
  /** URLs the figures for this year were read from. */
  sources: string[];
}

/**
 * One input panel a state offers (WP-S0 replaces the shared catalog for migrated states). Without `fields` the panel is
 * the old one-amount panel (`amount`). With `fields` it is a list of rows (`rows` on the StatePanelItem), each row a
 * record of the fields; `repeatable` lets the user add rows (one per beneficiary, one per account, ...).
 */
export interface StatePanelDef {
  key: string;
  section: PanelSectionCategory;
  title: string;
  officialTitle: string;
  shortExplanation: string;
  ratingKey: string;
  size: PanelSize;
  fields?: StatePanelField[];
  repeatable?: boolean;
  addLabel?: string;
}

/** A field of a state panel row (same kinds as the document lists in income-docs-ui.ts). */
export interface StatePanelField {
  key: string;
  label: string;
  kind: 'money' | 'signed' | 'check' | 'text' | 'select' | 'number' | 'date';
  options?: [string, string][];
  title?: string;
}

/** A state module. `R` is the module's own year-rules type. */
export interface StateModule<R extends StateYearRulesBase = StateYearRulesBase> {
  code: string;
  name: string;
  forms: { resident: string; nonresident: string };
  /** Rules by tax year. A year that is missing is not supported: the engine says so and never uses another year. */
  years: Partial<Record<TaxYear, R>>;
  /** Works down the resident return. */
  computeResident(ctx: StateContext, rules: R): StateComputation;
  /**
   * The nonresident return. Until WP-M2 a module may leave it out; the engine then uses `legacyNonresidentTax`.
   */
  computeNonresident?(ctx: StateContext, rules: R): StateComputation;
  /**
   * The part-year resident return (WP-M1). Optional. Without it a part-year resident of the state gets a return that
   * says part-year is not yet figured, never a full-year resident return.
   */
  partYear?: StatePartYear<R>;
  /**
   * Pre-M2 approximation of nonresident tax on the income sourced to the state (the behaviour of the old table, kept
   * so multi-state returns do not change before WP-M2). Returns the tax and taxable income.
   */
  legacyNonresidentTax?(sourcedIncome: number, federalStatus: FilingStatus, rules: R): { taxable: number; tax: number; deduction: number };
  /** States whose residents' wages this state does not tax (until WP-M2 reworks reciprocity). */
  reciprocalWith: string[];
  /**
   * Optional. Set by a state that does not tax wages but whose module figures another tax (Washington: its excise tax on
   * long-term capital gains): the name of that tax, as the return shows it. The return is then labelled as "no wage tax"
   * plus this tax instead of as an income tax return. Labels only: nothing figured changes, and the return still counts
   * as a tax the resident credit for other states can look at (`hasIncomeTax` on the return stays true).
   */
  noWageTax?: string;
  /** Input panels, in the order they are offered. */
  panels: StatePanelDef[];
}
