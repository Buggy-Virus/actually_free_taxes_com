/**
 * Form 4797, Sales of Business Property (WP-F8): Part I (section 1231 transactions and the five-year lookback), Part II
 * (ordinary gains and losses) and Part III (recapture under sections 1245, 1250, 1252, 1254 and 1255), for an individual.
 *
 * Sources, read 2026-12-25:
 * - Form 4797 (2024, 2025; draft of the 2026 form dated 10/1/26) and its instructions (2024, 2025; 2026 draft of
 *   December 9, 2026): Where To Make First Entry for Certain Items (holding periods: more than 1 year; cattle and horses
 *   24 months; other livestock 12 months; farmland under 10 years), lines 2-9 with the line 8 example, lines 10-18b,
 *   Part III lines 19-32 (line 26: no additional depreciation on 27.5- and 39-year property; line 27b percentages;
 *   line 29a), Sale of Home Used for Business (section 121 exclusion as a loss on line 2, never against depreciation).
 * - The 2026 draft adds line 7 (section 1231 livestock) and line 18 (other livestock) and renumbers what follows. The
 *   result's `lines` use the numbers printed for the return's year.
 * - Pub. 544 (2024, 2025, 2026 draft) chapter 3: nonrecaptured section 1231 losses are applied from the earliest year.
 * - Instructions for Schedule D (2024, 2025, 2026 draft): Unrecaptured Section 1250 Gain Worksheet lines 1-9.
 *
 * Not modeled: Part IV (enter the recapture as other income of the business or farm), installment sales (Form 6252) and
 * like-kind exchanges (Form 8824), whose results are typed; the corporate line 26f; depreciation before 1976 (line
 * 26d); qualified opportunity fund deferrals; property not used in a trade or business; the worksheet for section 179
 * property of a partnership or S corporation; the 2026 change in use of qualified production property.
 */
import { dollarsAndCents } from './amount-text.js';
import { BusinessPropertySale, DepreciableAssetRow, Form4797Facts, TaxYear } from './types.js';
import { AssetEventsOfYear, assetHistoryInYear, isDepreciableRealProperty, NO_ASSET_EVENTS } from './depreciable-asset-history.js';
import { Form4684ToForm4797 } from './form4684.js';

const r2 = (n: number) => Math.round(n * 100) / 100;
const positive = (v: unknown) => Math.max(0, Number(v) || 0);
const signed = (v: unknown) => Number(v) || 0;

export interface Form4797SaleResult {
  id: number;
  description: string;
  usedIn: string;
  propertyType: string;
  dateAcquired: string;
  inherited: boolean;
  heldLongTerm: boolean;
  /** Where the sale is first entered. */
  firstEntry: 'Part I' | 'Part II' | 'Part III';
  isLivestock: boolean;
  grossSalesPrice: number;
  costPlusExpenseOfSale: number;
  depreciation: number;
  gain: number;
  /** Part III ordinary income (lines 25b, 26g, 27c, 28b and 29b), to line 31. */
  ordinaryRecapture: number;
  /** Line 26g alone. */
  section1250Recapture: number;
  /** The part that goes to Part I (line 2, or line 6 through line 32), less the home sale exclusion. */
  section1231Amount: number;
  /** Part II line 10. */
  ordinaryGainOrLoss: number;
  /** Unrecaptured Section 1250 Gain Worksheet line 3 for the sale. */
  unrecaptured1250: number;
  /** The part of `section1231Amount` that is long-term capital gain on Schedule D line 11, once lines 7-9 are figured. */
  longTermCapitalGainPart: number;
}

/** What one business, farm or rental property has on the form. */
export interface Form4797Activity {
  /** Before the passive loss limit, for Form 8582. */
  partIBeforeLimit: number;
  partIIBeforeLimit: number;
  /** After it: the part of the activity's gain or loss that is ordinary, and the part that is long-term capital gain. */
  ordinary: number;
  capital: number;
}

export interface Form4797Result {
  lines: Record<string, number>;
  sales: Form4797SaleResult[];
  activities: Record<string, Form4797Activity>;
  /** The ordinary and capital parts of Form 4684 Section B by business, farm or rental property. A casualty is not a
   * passive item, so they stay out of Form 8582. */
  casualtyActivities: Record<string, { ordinary: number; capital: number }>;
  /** Line 7 (line 8 in 2026). */
  netSection1231Gain: number;
  /** Line 8 (line 9 in 2026), when line 7 is a gain. */
  nonrecapturedSection1231Losses: number;
  /** To Schedule D line 11. */
  longTermCapitalGain: number;
  /** Line 18a (20a in 2026), to Schedule A line 16. */
  incomeProducingPropertyLoss: number;
  /** Line 18b (20b in 2026), to Schedule 1 line 4. */
  scheduleOneLine4: number;
  /** Unrecaptured Section 1250 Gain Worksheet lines 1-9. */
  unrecaptured1250Worksheet: Record<string, number>;
  notes: string[];
}

export interface Form4797Input {
  year: TaxYear;
  sales: BusinessPropertySale[];
  facts?: Form4797Facts;
  assets: DepreciableAssetRow[];
  /** Losses Form 8582 does not allow this year, by activity (Part IX of that form). */
  passiveLossNotAllowed?: Record<string, { partI: number; partII: number }>;
  /** Form 4684 Section B. */
  casualties?: Form4684ToForm4797;
  /** The same events as Forms 4562 and 4684 are given: the day each asset was sold, casualties, a short tax year. */
  assetEventsOfYear?: AssetEventsOfYear;
}

/** The printed number of a 2025 line on the year's form: the 2026 form adds lines 7 and 18. */
export function form4797LineNumber(line2025: string, year: TaxYear): string {
  if (year < 2026) return line2025;
  const parts = /^(\d+)(.*)$/.exec(line2025);
  if (!parts) return line2025;
  const n = Number(parts[1]);
  return `${n >= 17 ? n + 2 : n >= 7 ? n + 1 : n}${parts[2]}`;
}

/** The day a holding period of the given months is passed: the first day on which the property has been held longer. */
function monthsAfter(date: string, months: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const total = y * 12 + (m - 1) + months;
  const year = Math.floor(total / 12);
  const month = total % 12 + 1;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${year}-${pad(month)}-${pad(Math.min(d, lastDay))}`;
}

const LIVESTOCK_MONTHS: Record<string, number> = { cattleOrHorses: 24, otherLivestock: 12 };

export function hasForm4797Facts(facts?: Form4797Facts): boolean {
  return !!facts && Object.keys(facts).some(k => k !== 'id' && signed((facts as unknown as Record<string, unknown>)[k]) !== 0);
}

/**
 * Line 8: the net section 1231 losses of the five years before, earliest first, less the net gains of later years in
 * the period already treated as ordinary income because of them.
 */
export function nonrecapturedSection1231Losses(netByYear: number[]): number {
  const losses: number[] = [];
  netByYear.forEach(net => {
    if (net < 0) { losses.push(-net); return; }
    let gain = net;
    for (let i = 0; i < losses.length && gain > 0; i++) {
      const used = Math.min(losses[i], gain);
      losses[i] -= used;
      gain -= used;
    }
  });
  return r2(losses.reduce((t, v) => t + v, 0));
}

/** Line 27b: percentage of soil and water expenses by the year after the farmland was acquired. */
function farmlandPercentage(acquired: string, sold: string): number {
  for (let year = 5, percent = 100; year <= 9; year++, percent -= 20) {
    if (sold <= monthsAfter(acquired, year * 12)) return percent;
  }
  return 0;
}

/** Line 29a: 100% for 10 years after the payments were received, then 10% less for each year or part of a year. */
function costSharingPercentage(received: string, sold: string): number {
  if (!received) return 100;
  for (let years = 10; years < 20; years++) {
    if (sold <= monthsAfter(received, years * 12)) return 100 - (years - 10) * 10;
  }
  return 0;
}

export function computeForm4797(input: Form4797Input): Form4797Result {
  const { year, assetEventsOfYear = NO_ASSET_EVENTS } = input;
  const notes: string[] = [];
  const facts = input.facts;
  const assetsAlreadySold: string[] = [];
  const kept = input.sales.filter(s => {
    if (!s.dateSold || Number(s.dateSold.slice(0, 4)) === year) return true;
    notes.push(`Form 4797: ${s.description || `sale ${s.id}`} was sold in another year (${s.dateSold}), so it is left out.`);
    return false;
  });
  const sales = kept.map((s): Form4797SaleResult => {
    const description = (s.description || '').trim() || `Sale ${s.id}`;
    const asset = s.depreciableAssetId ? input.assets.find(a => String(a.id) === String(s.depreciableAssetId)) : undefined;
    // The basis of an asset is used once: by its first sale, and not at all after a total loss on Form 4684.
    const isBasisUsedElsewhere = !!asset && (assetsAlreadySold.includes(String(asset.id)) || assetEventsOfYear.assetsDestroyed.includes(String(asset.id)));
    if (isBasisUsedElsewhere) notes.push(`Form 4797, ${description}: its Form 4562 asset is also ${assetsAlreadySold.includes(String(asset!.id)) ? 'in another sale' : 'entered as destroyed or stolen on Form 4684'}, which has the cost and depreciation. Enter it only once.`);
    else if (asset) assetsAlreadySold.push(String(asset.id));
    const historyOfAsset = asset && !isBasisUsedElsewhere ? assetHistoryInYear(asset, year, assetEventsOfYear) : undefined;
    const figured = historyOfAsset && !historyOfAsset.isPastNotKnown ? historyOfAsset : undefined;
    if (historyOfAsset?.isPastNotKnown && !(positive(s.costOrOtherBasis) > 0 && positive(s.depreciation) > 0)) notes.push(`Form 4797, ${description}: only this year's depreciation is entered for the Form 4562 asset, so its cost and all depreciation through the sale are not figured. Enter both in the sale.`);
    const usedIn = s.usedIn || asset?.usedIn || '';
    const acquired = s.dateAcquired || asset?.dateAcquired || asset?.datePlacedInService || '';
    const sold = s.dateSold || (asset && assetEventsOfYear.dateDisposedByAsset[String(asset.id)]) || `${year}-12-31`;
    let propertyType = s.propertyType || '';
    if (!propertyType) {
      const building = !!asset && isDepreciableRealProperty(asset);
      propertyType = building ? 'section1250' : asset || positive(s.depreciation) > 0 ? 'section1245' : 'land';
    }
    const isLivestock = propertyType in LIVESTOCK_MONTHS;
    const heldLongTerm = s.inherited ? !isLivestock || !acquired || sold >= monthsAfter(acquired, LIVESTOCK_MONTHS[propertyType])
      : !acquired ? true
        : isLivestock ? sold >= monthsAfter(acquired, LIVESTOCK_MONTHS[propertyType])
          : sold > monthsAfter(acquired, 12);
    if (!acquired && !s.inherited) notes.push(`Form 4797: ${description} has no date acquired, so it is taken as held long enough for Part I or III.`);
    const typedDepreciation = positive(s.depreciation);
    const depreciation = r2(typedDepreciation > 0 || !figured ? typedDepreciation : figured.allDepreciationTaken);
    if (figured && typedDepreciation <= 0) notes.push(`Form 4797, ${description}: depreciation of ${dollarsAndCents(depreciation)} (line ${form4797LineNumber('22', year)}) is figured from the Form 4562 asset, the year of sale included.`);
    const cost = positive(s.costOrOtherBasis) > 0 || !figured ? positive(s.costOrOtherBasis) : figured.basisWithoutDepreciation;
    if (figured && typedDepreciation <= 0) {
      const allBasisChanges = r2(figured.basisChangesBefore + figured.basisChangeThisYear);
      if (allBasisChanges !== 0) notes.push(`Form 4797, ${description}: the cost or other basis on line ${form4797LineNumber('21', year)} has the changes in the basis that weren't depreciation (${dollarsAndCents(allBasisChanges)}).${figured.additionalDepreciationTaken > 0 && propertyType === 'section1250' ? ' Its additional depreciation is figured as if they had been there from the start.' : ''}`);
      if (figured.isEarlierBasisChangeUnknown) notes.push(`Form 4797, ${description}: the difference between the basis and the adjusted basis you entered for January 1 is taken as depreciation. If a casualty, an insurance payment or repairs changed the basis in earlier years, enter those changes with the asset, or the gain is taxed at the wrong rates.`);
      if (figured.isPlantAllowanceNeeded) notes.push(`Form 4797, ${description}: enter the special allowance taken in the year planted or grafted with the asset; the depreciation here is without it.`);
      if (figured.depreciationOfYear.isUnrecoveredBasisNeeded) notes.push(`Form 4797, ${description}: the depreciation after the recovery period is not known, so it isn't in line ${form4797LineNumber('22', year)}. Enter the unrecovered basis with the asset.`);
    }
    if (figured && figured.unadjustedBusinessBasis < positive(asset!.cost)) notes.push(`Form 4797, ${description}: enter only the business part of the sales price; the personal part of the property is a personal sale.`);
    const costPlusExpenseOfSale = r2(cost + positive(s.expenseOfSale));
    const grossSalesPrice = r2(positive(s.grossSalesPrice));
    const gain = r2(grossSalesPrice + depreciation - costPlusExpenseOfSale);
    const result: Form4797SaleResult = {
      id: s.id, description, usedIn, propertyType, dateAcquired: acquired, inherited: !!s.inherited, heldLongTerm, firstEntry: 'Part II', isLivestock, grossSalesPrice, costPlusExpenseOfSale, depreciation, gain,
      ordinaryRecapture: 0, section1250Recapture: 0, section1231Amount: 0, ordinaryGainOrLoss: 0, unrecaptured1250: 0, longTermCapitalGainPart: 0,
    };
    // Sale of a home used for business: the exclusion can't cover gain up to the depreciation.
    const homeExclusion = Math.min(positive(s.homeSaleExclusion), r2(Math.max(0, gain - depreciation)));
    if (positive(s.homeSaleExclusion) > homeExclusion) notes.push(`Form 4797, ${description}: the section 121 exclusion is limited to ${dollarsAndCents(homeExclusion)}, the gain over the depreciation.`);
    if (propertyType === 'ordinaryOnly' || !heldLongTerm) {
      result.ordinaryGainOrLoss = r2(gain - homeExclusion);
      return result;
    }
    if (gain <= 0) {
      result.firstEntry = 'Part I';
      result.section1231Amount = gain;
      return result;
    }
    let ordinary = 0;
    if (propertyType === 'section1245' || isLivestock) {
      ordinary = Math.min(gain, depreciation); // line 25b
    } else if (propertyType === 'section1250') {
      const additional = Math.min(depreciation, positive(s.additionalDepreciation) > 0 || !figured ? positive(s.additionalDepreciation) : figured.additionalDepreciationTaken);
      ordinary = Math.min(gain, additional); // lines 26a, 26b (100%) and 26g
      result.section1250Recapture = r2(ordinary);
      result.unrecaptured1250 = r2(Math.max(0, Math.min(depreciation, gain) - ordinary));
    }
    if (positive(s.soilAndWaterExpenses) > 0 && acquired) { // line 27
      ordinary += Math.min(gain - ordinary, positive(s.soilAndWaterExpenses) * farmlandPercentage(acquired, sold) / 100);
    }
    if (positive(s.section1254Costs) > 0) ordinary += Math.min(gain - ordinary, positive(s.section1254Costs)); // line 28
    if (positive(s.excludedCostSharingPayments) > 0) { // line 29
      ordinary += Math.min(gain - ordinary, positive(s.excludedCostSharingPayments) * costSharingPercentage(s.costSharingPaymentsReceived || '', sold) / 100);
    }
    result.ordinaryRecapture = r2(ordinary);
    // Property with nothing to recapture (land, raised livestock) is entered in Part I directly.
    const inPartIII = propertyType === 'section1250' || propertyType === 'section1245' || depreciation > 0 || ordinary > 0;
    result.firstEntry = inPartIII ? 'Part III' : 'Part I';
    result.section1231Amount = r2(gain - ordinary - homeExclusion);
    return result;
  });

  // Passive losses Form 8582 does not allow are left out of the activity's lines.
  const notAllowed = input.passiveLossNotAllowed || {};
  const notAllowedPartI = r2(Object.values(notAllowed).reduce((t, a) => t + a.partI, 0));
  const notAllowedPartII = r2(Object.values(notAllowed).reduce((t, a) => t + a.partII, 0));

  const sum = (pick: (s: Form4797SaleResult) => number) => r2(sales.reduce((t, s) => t + pick(s), 0));
  const ownLivestockLines = year >= 2026;
  const onLivestockLine = (s: Form4797SaleResult) => ownLivestockLines && s.isLivestock && s.firstEntry !== 'Part III';
  const partThree = sales.filter(s => s.firstEntry === 'Part III');
  const L: Record<string, number> = {}; // by the 2025 numbers
  const casualtyRecapture = r2(positive(input.casualties?.partThreeOrdinary));
  const casualtyPartOfLine32 = r2(positive(input.casualties?.partThreeGain) - casualtyRecapture); // to Form 4684 line 33
  L['30'] = r2(partThree.reduce((t, s) => t + s.gain, 0) + positive(input.casualties?.partThreeGain));
  L['31'] = r2(partThree.reduce((t, s) => t + s.ordinaryRecapture, 0) + casualtyRecapture);
  L['32'] = r2(L['30'] - L['31']);
  // The home sale exclusion of a Part III sale is a loss on line 2.
  const exclusionsOfPartThree = r2(L['32'] - casualtyPartOfLine32 - partThree.reduce((t, s) => t + s.section1231Amount, 0));
  L['2'] = r2(sum(s => (s.firstEntry === 'Part I' && !onLivestockLine(s) ? s.section1231Amount : 0)) - exclusionsOfPartThree + signed(facts?.scheduleK1NetSection1231Gain) + notAllowedPartI);
  L['3'] = r2(positive(input.casualties?.line3Gain));
  L['4'] = r2(positive(facts?.installmentSaleSection1231Gain));
  L['5'] = r2(signed(facts?.likeKindExchangeSection1231Gain));
  L['6'] = r2(L['32'] - casualtyPartOfLine32);
  const livestockLine7 = sum(s => (onLivestockLine(s) ? s.section1231Amount : 0));
  L['7'] = r2(L['2'] + L['3'] + L['4'] + L['5'] + L['6'] + livestockLine7);
  const netSection1231Gain = L['7'];
  const pastYears = [facts?.netSection1231FiveYearsAgo, facts?.netSection1231FourYearsAgo, facts?.netSection1231ThreeYearsAgo, facts?.netSection1231TwoYearsAgo, facts?.netSection1231LastYear].map(signed);
  let nonrecaptured = 0;
  let longTermCapitalGain = 0;
  L['10'] = r2(sum(s => (onLivestockLine(s) ? 0 : s.ordinaryGainOrLoss)) + signed(facts?.otherOrdinaryGains) + notAllowedPartII);
  const livestockLine18 = sum(s => (onLivestockLine(s) ? s.ordinaryGainOrLoss : 0));
  L['11'] = 0;
  L['12'] = 0;
  if (netSection1231Gain > 0) {
    nonrecaptured = nonrecapturedSection1231Losses(pastYears);
    if (nonrecaptured > 0) {
      L['8'] = nonrecaptured;
      L['9'] = r2(Math.max(0, netSection1231Gain - nonrecaptured));
      L['12'] = L['9'] > 0 ? nonrecaptured : netSection1231Gain;
      longTermCapitalGain = L['9'];
      notes.push(`Form 4797 line ${form4797LineNumber('8', year)}: ${dollarsAndCents(L['12'])} of this year's net section 1231 gain is ordinary income because of net section 1231 losses of the last 5 years.`);
    } else {
      longTermCapitalGain = netSection1231Gain;
      if (!hasForm4797Facts(facts)) notes.push('Form 4797: the net section 1231 gain is long-term capital gain. If you deducted a net section 1231 loss in the last 5 years, enter those years\' amounts, because part of the gain is then ordinary income.');
    }
  } else {
    L['11'] = netSection1231Gain;
  }
  L['13'] = L['31'];
  L['14'] = r2(signed(input.casualties?.line14));
  L['15'] = r2(positive(facts?.installmentSaleOrdinaryGain));
  L['16'] = r2(signed(facts?.likeKindExchangeOrdinaryGain));
  L['17'] = r2(L['10'] + L['11'] + L['12'] + L['13'] + L['14'] + L['15'] + L['16'] + livestockLine18);
  // Line 18a: only with a line 3 gain, a line 11 loss and a Form 4684 line 35 column (b)(ii) loss.
  L['18a'] = L['3'] > 0 && L['11'] < 0 ? Math.min(-L['11'], positive(input.casualties?.incomeProducingLoss)) : 0;
  L['18b'] = r2(L['17'] + L['18a']);

  // Each activity's ordinary and capital parts. Lines 8 and 12 turn the same share of every activity's amount ordinary.
  const capitalShare = netSection1231Gain > 0 ? longTermCapitalGain / netSection1231Gain : 0;
  const activities: Record<string, Form4797Activity> = {};
  sales.forEach(s => {
    s.longTermCapitalGainPart = r2(s.section1231Amount * capitalShare);
    if (!s.usedIn) { notes.push(`Form 4797: ${s.description} is not linked to a business, farm or rental property; its gain counts as net investment income on Form 8960 and not as qualified business income.`); return; }
    const a = (activities[s.usedIn] = activities[s.usedIn] || { partIBeforeLimit: 0, partIIBeforeLimit: 0, ordinary: 0, capital: 0 });
    a.partIBeforeLimit = r2(a.partIBeforeLimit + s.section1231Amount);
    a.partIIBeforeLimit = r2(a.partIIBeforeLimit + s.ordinaryRecapture + s.ordinaryGainOrLoss);
  });
  Object.keys(activities).forEach(key => {
    const a = activities[key];
    const partI = a.partIBeforeLimit + (notAllowed[key]?.partI || 0);
    a.capital = r2(partI * capitalShare);
    a.ordinary = r2(partI - a.capital + a.partIIBeforeLimit + (notAllowed[key]?.partII || 0));
    const unallowed = r2((notAllowed[key]?.partI || 0) + (notAllowed[key]?.partII || 0));
    if (unallowed > 0) notes.push(`Form 4797: ${dollarsAndCents(unallowed)} of loss from a passive activity is not allowed this year (Form 8582 Part IX) and carries to next year.`);
  });

  const casualtyActivities: Form4797Result['casualtyActivities'] = {};
  Object.keys(input.casualties?.activities || {}).forEach(key => {
    const a = input.casualties!.activities[key];
    const capital = r2(a.section1231 * capitalShare);
    casualtyActivities[key] = { ordinary: r2(a.ordinary + a.section1231 - capital), capital };
  });

  // Unrecaptured Section 1250 Gain Worksheet lines 1-9.
  const W: Record<string, number> = {};
  if (netSection1231Gain > 0) {
    W['3'] = r2(partThree.reduce((t, s) => t + s.unrecaptured1250, 0) + positive(input.casualties?.partThreeUnrecaptured1250));
    W['4'] = r2(positive(facts?.installmentSaleUnrecaptured1250Gain));
    W['5'] = r2(positive(facts?.scheduleK1Unrecaptured1250Gain));
    W['6'] = r2(W['3'] + W['4'] + W['5']);
    W['7'] = Math.min(W['6'], netSection1231Gain);
    W['8'] = nonrecaptured;
    W['9'] = r2(Math.max(0, W['7'] - W['8']));
  }

  const lines: Record<string, number> = {};
  Object.keys(L).forEach(k => { lines[form4797LineNumber(k, year)] = L[k]; });
  if (ownLivestockLines) { lines['7'] = livestockLine7; lines['18'] = livestockLine18; }
  return {
    lines, sales, activities, casualtyActivities, netSection1231Gain, nonrecapturedSection1231Losses: nonrecaptured, longTermCapitalGain,
    incomeProducingPropertyLoss: L['18a'], scheduleOneLine4: L['18b'], unrecaptured1250Worksheet: W, notes,
  };
}
