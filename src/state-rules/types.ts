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
  FilingStatus, IncomeSourceType, PanelSectionCategory, PanelSize, PersonRole, StateLineFormula, StatePanelItem, StateReturnCalculation,
  TaxAppState, TaxCalculationSummary, TaxYear,
} from '../types.js';
import type { AllocatedItem, NonresidentInfo, PartYearInfo, ResidencyPlan } from './residency.js';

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

/**
 * How a state taxes a nonresident (WP-M2), the same three methods as part-year returns:
 * - 'income_ratio': tax on all income as if a resident, times the state's share of income (NY IT-203, CA 540NR).
 * - 'prorated_deductions': only state-source income is taxed; deductions, exemptions and credits are prorated by the
 *   share of income (AZ 140NR).
 * - 'separate_schedule': only state-source income is taxed on the state's own schedule, nothing prorated (PA-40).
 */
export type NonresidentMethod = PartYearMethod;

/** A module's nonresident return (WP-M2). Optional: without it the engine keeps the old approximation and says so. */
export interface StateNonresident<R extends StateYearRulesBase = StateYearRulesBase> {
  method: NonresidentMethod;
  /** The form a nonresident files (shown as the return's form), e.g. 'Form IT-203'. */
  form: string;
  /**
   * True when the state sources a nonresident's wages for days worked at home outside the state to the state unless
   * the employer required it (New York's convenience-of-the-employer rule). The module applies it; the flag is for
   * the guide, the registry and the notes.
   */
  convenienceRule?: boolean;
  /**
   * The nonresident return. `ctx.residency` is 'nonresident' and `ctx.nonresident` holds the state's sourced part of
   * each federal income line (the part-year shape, with nothing received as a resident; wages left out when a
   * reciprocal agreement covers them). `ctx.otherStateReturns` is empty, except when the engine figures the return
   * again for a reverse credit: then it holds the home state's return.
   */
  compute(ctx: StateContext, rules: R): StateComputation;
}

/**
 * A module's credit for tax paid to other states on the state's own schedule (WP-M2). Optional: a module without it
 * keeps `legacyOtherStateCredit` and the engine adds a note that the credit is the generic formula.
 */
export interface StateOtherStateCredit<R extends StateYearRulesBase = StateYearRulesBase> {
  /** The schedule, e.g. 'Form IT-112-R', 'Schedule S', 'Schedule G-L', 'Form 309'. */
  form: string;
  /**
   * States whose residents this state, as the source state, credits on its nonresident return for the tax they pay at
   * home (a reverse credit: Arizona for CA, IN, OR, VA; California for AZ, GU, OR, VA). The engine figures those
   * nonresident returns again after the home state's return, with that return in `ctx.otherStateReturns`, and marks
   * them so that the home state gives no credit for them.
   */
  nonresidentCreditFor?: string[];
  /**
   * The resident (and part-year) credit, figured from `ctx.otherStateReturns` on the state's schedule. The module's own
   * resident and part-year computations call it where their form takes the credit; the engine never calls it.
   */
  compute(ctx: StateContext, rules: R, home: OtherStateCreditHome): OtherStateCreditResult;
}

/** The home state's side of a credit computation: its tax and income as the schedule defines them. */
export interface OtherStateCreditHome {
  /** Tax the credit is limited by (the schedule's "tax liability" line, after the credits the schedule takes first). */
  tax: number;
  /** Income the home tax is imposed on (the schedule's denominator: AGI, or the state's own income measure). */
  income: number;
}

/** A credit for tax paid to other states, by state, with the schedule's lines (prefixed per state by the module). */
export interface OtherStateCreditResult {
  total: number;
  credited: { fromState: string; sourceTaxPaid: number; homeAttributableTax: number; creditAllowed: number }[];
  lines: Record<string, number>;
  notes: string[];
}

/** The federal return as computed, before any state return. Modules read AGI, taxable income, credits etc. from it. */
export type FederalResult = Omit<TaxCalculationSummary, 'stateReturnsCalc' | 'localReturnsCalc' | 'unifiedSummaryCalc'>;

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
  /** Nonresident returns only (WP-M2): the state's sourced part of each federal income line. */
  nonresident?: NonresidentInfo;
  /**
   * WP-M2: the split of every income item between residence and source states (residency.ts `sourcingPlan` and
   * `allocateIncome`), for the credit for tax paid to other states. Set by the engine on every module return.
   */
  allocation?: { plan: ResidencyPlan; items: AllocatedItem[] };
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
  /** The module's `treatmentOfFederalLossAmounts`, set by the engine for the shared income splits. */
  treatmentOfFederalLossAmounts?: StateTreatmentOfFederalLossAmounts;
}

/**
 * What a state does with an amount the federal return adds or deducts under a federal rule on losses. A state whose
 * module names no treatment follows the federal amount.
 * - 'left_out': the amount is no part of the state's income.
 * - 'own_amount': the state figures its own. `amountInStateIncome` is the amount in the income of this return (the state's
 *   column of a part-year or nonresident form); the module itself puts the difference from the federal amount on its form.
 * - 'own_rule_not_figured': from a tax year on, the state's rule differs and the app can't figure it. The federal amount
 *   stays, and the return says so.
 */
export type StateTreatmentOfFederalLossAmount =
  | { kind: 'left_out'; sentenceOnReturn?: (taxYearOfReturn: TaxYear) => string }
  | { kind: 'own_amount'; amountInStateIncome: (stateReturnContext: StateContext) => number }
  | { kind: 'own_rule_not_figured'; fromTaxYear: TaxYear; sentenceOnReturn: string };

/** The form line on which a state adds the federal net operating loss deduction back, when the filer can type it. */
export interface NetOperatingLossAddBackLine {
  formLineName: string;
  /** What the filer typed there, 0 for nothing. It wins over the federal deduction. */
  amountTypedByFiler: (stateReturnContext: StateContext) => number;
  /** What to do when the typed amount isn't the deduction, where that isn't "delete it". */
  sentenceOnOtherAmount?: string;
}

/**
 * What a state does with the federal net operating loss deduction, a loss carried from an earlier year (Schedule 1 line
 * 8a). Every state with an income tax says which, because the states differ and none is the usual case.
 * - 'follows_federal': the deduction lowers the state's income as it lowers the federal one.
 * - 'part_allowed': the state takes `amountOfFederalDeductionAllowed` of it; the module adds the rest back on its form.
 * - 'left_out': none of it counts. The state allows no carryover, or a loss of its own that the filer enters.
 */
export type StateTreatmentOfNetOperatingLoss = (
  | { kind: 'follows_federal'; sentenceOnReturn?: (stateReturnContext: StateContext) => string }
  | {
    kind: 'part_allowed';
    amountOfFederalDeductionAllowed: (stateReturnContext: StateContext) => number;
    /**
     * Set where the part not allowed is the part from outside the state. The state's column of a part-year or nonresident
     * return then holds no more than the allowed amount; elsewhere it holds the allowed share of what is in it.
     */
    isPartNotAllowedFromOutsideState?: boolean;
    sentenceOnReturn: (stateReturnContext: StateContext) => string;
  }
  | { kind: 'left_out'; addBackLine?: NetOperatingLossAddBackLine; sentenceOnReturn: (stateReturnContext: StateContext) => string }
) & {
  /**
   * Set where the form leaves the deduction out of the income it compares between states, although the state takes it:
   * the state's column of a part-year or nonresident return, and the income that the credit for another state's tax counts.
   */
  comparedIncomeWithoutDeduction?: { residencyOfReturns: StateContext['residency'][]; sentenceOnReturn: string };
  /**
   * The state's own loss from an earlier year. The return asks for it only until it is entered. With `rulesOfLosses` the app
   * figures it from the losses by year (own-net-operating-losses.ts); without them the filer types the amount.
   */
  ownLossOfState?: { isEnteredByFiler: (stateReturnContext: StateContext) => boolean; sentenceAskingForLoss: string; rulesOfLosses?: RulesOfStateNetOperatingLosses };
};

/** A state's rules on its own net operating losses, for the shared panel and calculation in own-net-operating-losses.ts. */
export interface RulesOfStateNetOperatingLosses {
  /** 'Nebraska net operating loss': used in labels and notes. */
  nameOfLoss: string;
  nameOfLossForm: string;
  /** What the panel says above its rows. */
  explanationOnPanel: string;
  /**
   * The lines of the loss year that the loss is worked out from, in the words of the state's form. A state asks only for
   * what its form uses: the amount its form starts from, the changes the state makes to it (non-business items included),
   * and the loss from sources in the state for a filer who wasn't a resident all that year (the smaller loss counts then).
   */
  questionsOnLossYear: { lossBeforeStateChanges: { label: string; title: string } } & Partial<Record<'changesMakingLossLarger' | 'changesMakingLossSmaller' | 'lossFromStateSources', { label: string; title: string }>>;
  /** Questions on a loss that only some states need. */
  furtherQuestionsAsked: ('lossYearReturnFiling' | 'lossBeforeMarriage')[];
  /** The panel and its line on which the filer can type the loss as one amount instead, as drafts from before do. */
  lineForTypedAmount: { keyOfPanel: string; keyOfLine: string };
  /**
   * The last tax year a loss of the given year can be used in, undefined where there is no end. `firstYearOfUse` is the
   * year after the loss, or later when its return was filed late.
   */
  lastYearLossCounts: (yearOfLoss: number, firstYearOfUse: number) => number | undefined;
  /** The first tax year for a loss whose return was filed late, where that delays it. */
  firstYearAfterLateFiling?: (yearReturnWasFiled: number) => number;
  /** Whether the losses of the given year may take only `partOfIncomeDeductible` of the income. The others count in full. */
  isLossLimitedByIncome: (yearOfLoss: number) => boolean;
  /** 0.8 where the limited losses may take 80% of the income, 1 where they may take all of it. */
  partOfIncomeDeductible: number;
  /** What to attach or keep, for a return that uses a loss. */
  sentenceOnFiling: string;
}

/** The federal loss amounts a state can treat in its own way. */
export interface StateTreatmentOfFederalLossAmounts {
  /** The deduction of a loss carried from an earlier year (IRC 172, Schedule 1 line 8a). */
  netOperatingLoss: StateTreatmentOfNetOperatingLoss;
  /** The excess business loss adjustment (IRC 461(l), Schedule 1 line 8p). */
  excessBusinessLoss?: StateTreatmentOfFederalLossAmount;
}

/** A line of the state form, for display and for test cases. */
export interface StateLine {
  /** Line number as printed on the form ("1a", "12"), or '' for a step that is not a form line. */
  line: string;
  label: string;
  amount: number;
  /** DOM ids of the inputs the amount comes from. */
  sourceIds?: string[];
  /** How the amount was worked out, shown in general form and with the filer's numbers. Without it only the amount is shown. */
  formulaOfAmount?: StateLineFormula;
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
  /** Those of `steps` that work out the state's own losses, for a part-year return that lists its own steps. */
  stepsOfOwnLosses?: StateLine[];
  notes: string[];
  /**
   * WP-M2: the income this state's tax is imposed on and the tax net of credits other than credits for tax paid to
   * other states, for another state's credit computation (`StateReturnCalculation.creditBase`).
   */
  creditBase?: { income: number; tax: number };
  /** Detail of a credit for tax paid to other states (its StateCredit has id 'other_states'). */
  creditedStates?: { fromState: string; sourceTaxPaid: number; homeAttributableTax: number; creditAllowed: number }[];
  /**
   * WP-M2, optional: the taxable income this state's tax falls on after its own allocation or apportionment, for a
   * return that first figures taxable income on all income and then applies a percentage (NY IT-203 line 37 times the
   * line 45 income percentage). A credit schedule that asks for the other state's taxable income "after applying the
   * state's allocation and apportionment percentage" (NM PIT-1 line 20 worksheet) reads it. Left out where taxable
   * income is already the state's part ("taxableIncome" / "stateTaxableIncome" then serves).
   */
  apportionedTaxableIncome?: number;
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
  /** Whether the field is asked for this row; without it, always. A field that isn't shown must not count. */
  isShownFor?: (rowOfPanel: Record<string, unknown>) => boolean;
  /** Set on a select that decides which other fields are shown. */
  changesFieldsShown?: boolean;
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
   * The nonresident return without a method (DC and WA, whose nonresidents owe no wage tax). New modules use
   * `nonresident`. Without either, the engine uses `legacyNonresidentTax` and says the return is an approximation.
   */
  computeNonresident?(ctx: StateContext, rules: R): StateComputation;
  /** WP-M2: the nonresident return on the state's own method. Optional. */
  nonresident?: StateNonresident<R>;
  /** WP-M2: the credit for tax paid to other states on the state's own schedule. Optional. */
  otherStateCredit?: StateOtherStateCredit<R>;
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
  /**
   * States whose residents' wages this state does not tax under a reciprocal agreement (WP-M2: wages only; other income
   * sourced to the state is still taxed on the nonresident return). Each pair must be on both states' published lists
   * (the registry entry `XX.reciprocity` names the source of each pair). A credit arrangement is not reciprocity.
   */
  reciprocalWith: string[];
  /**
   * Optional. Set by a state that does not tax wages but whose module figures another tax (Washington: its excise tax on
   * long-term capital gains): the name of that tax, as the return shows it. The return is then labelled as "no wage tax"
   * plus this tax instead of as an income tax return. Labels only: nothing figured changes, and the return still counts
   * as a tax the resident credit for other states can look at (`hasIncomeTax` on the return stays true).
   */
  noWageTax?: string;
  /** Optional: the federal loss amounts this state doesn't take over as they stand. */
  treatmentOfFederalLossAmounts?: StateTreatmentOfFederalLossAmounts;
  /** Input panels, in the order they are offered. */
  panels: StatePanelDef[];
}
