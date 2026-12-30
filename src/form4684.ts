/**
 * Form 4684, Casualties and Thefts (WP-F8): Section A (personal-use property) and Section B (business and
 * income-producing property), for an individual.
 *
 * Sources, read 2026-12-25:
 * - Form 4684 (2024, 2025, and the 2026 form created 11/23/26) and its instructions (2024, 2025; no 2026 instructions
 *   are published): lines 1-18 with Worksheet 1-1 for line 14, lines 19-39, the qualified disaster loss definition.
 * - Instructions for Schedule A (2024, 2025; 2026 draft): line 15 (16 in 2026), line 16 (17b-17d in 2026).
 * - Pub. 547 (2024, 2025): Deduction Limits and Figuring the Deduction, with their examples.
 *
 * Rules by year: a personal loss is deductible when a federally declared disaster caused it, from 2026 also when a
 * state-declared disaster did (P.L. 119-21); any other personal loss only offsets personal casualty gains. Each event is
 * reduced by $100, and the total by 10% of AGI. A qualified disaster loss is reduced by $500 instead and has no 10% floor;
 * it is deducted with the standard deduction too. The disaster must be a major disaster declared by February 10, 2025
 * that ended by January 11, 2025 (2024 instructions), or declared by September 2, 2025 and ended by August 3, 2025 (2025
 * instructions; the law that extended it reaches 2024 returns too, so the later dates are used for every year).
 *
 * Not modeled: Section C (Ponzi-type schemes, safe harbor) and Section D (the election to deduct a disaster loss in the
 * year before: enter the loss on that year's return); the home office part (Form 8829 lines 9, 29 and 35); inventory;
 * postponing a gain is an amount the user gives.
 *
 * A damaged Form 4562 asset (Pub. 946 (2025) chapter 4, Basis adjustment due to casualty loss, and Pub. 551, Decreases to
 * Basis; read 2026-12-29): its basis goes down by the reimbursement and the deductible loss, and up by a gain reported
 * and by what is spent on repairs. One destroyed or stolen is disposed of on the day of the casualty.
 */
import { dollarsAndCents } from './amount-text.js';
import { isAmountEntered } from './entered-amounts.js';
import { AssetEventsOfYear, assetHistoryInYear, isDepreciableRealProperty } from './depreciable-asset-history.js';
import type { ShortTaxYearDates } from './macrs-depreciation.js';
import { BusinessPropertySale, CasualtyPropertyRow, DepreciableAssetRow, TaxYear } from './types.js';

const r2 = (n: number) => Math.round(n * 100) / 100;
const positive = (v: unknown) => Math.max(0, Number(v) || 0);

/** The last day an incident period could end for a qualified disaster loss. */
const QUALIFIED_DISASTER_LAST_DAY = '2025-08-03';

export interface CasualtyPropertyResult {
  id: number;
  event: string;
  description: string;
  heldMoreThanOneYear: boolean;
  /** Line 4 or 22. */
  gain: number;
  /** Line 9 or 27. */
  loss: number;
}

export interface CasualtyEventResult {
  event: string;
  /** How the loss is treated; 'other' only offsets personal casualty gains. */
  treatment: 'qualifiedDisaster' | 'declaredDisaster' | 'other';
  lines: Record<string, number>; // lines 10-12
}

/** What Section B sends to Form 4797. */
export interface Form4684ToForm4797 {
  /** Line 39: to Form 4797 line 3. */
  line3Gain: number;
  /** Lines 31 and 38a: to Form 4797 line 14 (15 in 2026). */
  line14: number;
  /** Line 35 column (b)(ii), for Form 4797 line 18a (20a in 2026). */
  incomeProducingLoss: number;
  /** Gains with recapture, figured in Form 4797 Part III: line 30 gain, line 31 ordinary income, unrecaptured 1250 part. */
  partThreeGain: number;
  partThreeOrdinary: number;
  partThreeUnrecaptured1250: number;
  /** The same amounts by business, farm or rental property: ordinary for sure, and in the section 1231 netting. */
  activities: Record<string, { ordinary: number; section1231: number }>;
}

export interface Form4684Result {
  /** Section A lines 13-18 and Section B lines 30-39, by the printed numbers. Lines 17 and 18 need the AGI. */
  lines: Record<string, number>;
  properties: CasualtyPropertyResult[];
  events: CasualtyEventResult[];
  hasPersonalProperty: boolean;
  hasBusinessProperty: boolean;
  /** Line 15 when gains are more than losses: to Schedule D lines 4 and 11. */
  shortTermGain: number;
  longTermGain: number;
  /** Line 15 otherwise: the net qualified disaster loss. */
  netQualifiedDisasterLoss: number;
  /** Lines 32 and 38b: to Schedule A line 16 (17d in 2026). */
  incomeProducingPropertyLoss: number;
  toForm4797?: Form4684ToForm4797;
  notes: string[];
}

function heldMoreThanOneYear(row: CasualtyPropertyRow): boolean {
  if (row.inherited || !row.dateAcquired || !row.dateOfCasualty) return true;
  const [y, m, d] = row.dateAcquired.split('-').map(Number);
  const pad = (n: number) => String(n).padStart(2, '0');
  return row.dateOfCasualty > `${y + 1}-${pad(m)}-${pad(d)}`;
}

/** Lines 2-9 or 20-27 for one property. */
function propertyGainOrLoss(row: CasualtyPropertyRow, isBusiness: boolean): { gain: number; loss: number } {
  const basis = isBusiness ? Math.max(0, positive(row.costOrOtherBasis) - positive(row.depreciation)) : positive(row.costOrOtherBasis);
  const reimbursement = positive(row.reimbursement);
  if (reimbursement > basis) {
    // Line 4: only what was actually received counts for a gain; a postponed or excluded gain is left out.
    const received = Math.max(0, reimbursement - positive(row.reimbursementNotReceived));
    return { gain: r2(Math.max(0, received - basis - positive(row.gainPostponedOrExcluded))), loss: 0 };
  }
  const decrease = Math.max(0, positive(row.fairMarketValueBefore) - positive(row.fairMarketValueAfter));
  const loss = isBusiness && row.totallyDestroyedOrStolen ? basis : Math.min(basis, decrease);
  return { gain: 0, loss: r2(Math.max(0, loss - reimbursement)) };
}

const damagedAssetOf = (casualtyPropertyRow: CasualtyPropertyRow, depreciableAssetRows: DepreciableAssetRow[]) => (casualtyPropertyRow.propertyUse === 'business' && casualtyPropertyRow.damagedAssetId ? depreciableAssetRows.find(depreciableAssetRow => String(depreciableAssetRow.id) === String(casualtyPropertyRow.damagedAssetId)) : undefined);

export interface AssetEventsAndCasualties {
  assetEventsOfYear: AssetEventsOfYear;
  /** Every casualty; one that names its Form 4562 asset has that asset's cost, depreciation and business where none is typed. */
  casualtyPropertyRows: CasualtyPropertyRow[];
  notesOnDamagedAssets: string[];
}

/**
 * What the year's sales and casualties do to the Form 4562 assets they name, for Forms 4562, 4684 and 4797 alike. The
 * casualties are taken by date: a second one, a total loss or a sale starts from the basis the one before left. Without a
 * date, a sale or loss is on the last day of the tax year.
 */
export function figureAssetEventsOfYear(taxReturnYear: TaxYear, casualtyPropertyRows: CasualtyPropertyRow[], businessPropertySales: BusinessPropertySale[], depreciableAssetRows: DepreciableAssetRow[], shortTaxYear?: ShortTaxYearDates): AssetEventsAndCasualties {
  const assetEventsOfYear: AssetEventsOfYear = { shortTaxYear, dateDisposedByAsset: {}, assetsDestroyed: [], basisChangeByAsset: {} };
  const notesOnDamagedAssets: string[] = [];
  const lastDayOfYear = shortTaxYear?.lastDayOfYear || `${taxReturnYear}-12-31`;
  const isInTaxYear = (dateOfEvent: string) => dateOfEvent.slice(0, 4) === String(taxReturnYear);
  businessPropertySales.filter(businessPropertySale => businessPropertySale.depreciableAssetId && (!businessPropertySale.dateSold || isInTaxYear(businessPropertySale.dateSold))).forEach(businessPropertySale => {
    assetEventsOfYear.dateDisposedByAsset[String(businessPropertySale.depreciableAssetId)] ??= businessPropertySale.dateSold || lastDayOfYear;
  });
  const rowsAsFilled: Record<number, CasualtyPropertyRow> = {};
  const isTotalLoss = (casualtyPropertyRow: CasualtyPropertyRow) => (casualtyPropertyRow.totallyDestroyedOrStolen ? 1 : 0);
  const casualtiesByDate = casualtyPropertyRows.filter(casualtyPropertyRow => damagedAssetOf(casualtyPropertyRow, depreciableAssetRows))
    .sort((firstCasualtyRow, secondCasualtyRow) => isTotalLoss(firstCasualtyRow) - isTotalLoss(secondCasualtyRow) || (firstCasualtyRow.dateOfCasualty || lastDayOfYear).localeCompare(secondCasualtyRow.dateOfCasualty || lastDayOfYear));
  casualtiesByDate.forEach(casualtyPropertyRow => {
    const damagedAssetRow = damagedAssetOf(casualtyPropertyRow, depreciableAssetRows)!;
    const keyOfDamagedAsset = String(damagedAssetRow.id);
    const nameOfProperty = casualtyPropertyRow.description || damagedAssetRow.description || `property ${casualtyPropertyRow.id}`;
    if (assetEventsOfYear.assetsDestroyed.includes(keyOfDamagedAsset)) {
      notesOnDamagedAssets.push(`Form 4684, ${nameOfProperty}: its Form 4562 asset is already entered as destroyed or stolen, so its cost is not used again. Enter it only once.`);
      return;
    }
    if (casualtyPropertyRow.totallyDestroyedOrStolen) {
      const dateOfLoss = casualtyPropertyRow.dateOfCasualty || '';
      assetEventsOfYear.dateDisposedByAsset[keyOfDamagedAsset] = isInTaxYear(dateOfLoss) ? dateOfLoss : lastDayOfYear;
      assetEventsOfYear.assetsDestroyed.push(keyOfDamagedAsset);
    }
    // Repairs entered with the asset come after a casualty that leaves it in use.
    const historyOfDamagedAsset = assetHistoryInYear(casualtyPropertyRow.totallyDestroyedOrStolen ? damagedAssetRow : { ...damagedAssetRow, basisChangeThisYear: undefined }, taxReturnYear, assetEventsOfYear);
    if (historyOfDamagedAsset.isPastNotKnown) {
      if (!isAmountEntered(casualtyPropertyRow.costOrOtherBasis)) notesOnDamagedAssets.push(`Form 4684, ${nameOfProperty}: only this year's depreciation is entered for its Form 4562 asset. Enter its cost and all depreciation before the casualty here; no loss is figured without them.`);
      return;
    }
    if (historyOfDamagedAsset.isPlantAllowanceNeeded) notesOnDamagedAssets.push(`Form 4684, ${nameOfProperty}: enter the special allowance taken in the year planted or grafted with the asset; the basis here is without it.`);
    const depreciationTakenOnAsset = casualtyPropertyRow.totallyDestroyedOrStolen ? historyOfDamagedAsset.allDepreciationTaken : historyOfDamagedAsset.section179TakenBefore + historyOfDamagedAsset.specialAllowanceTakenBefore + historyOfDamagedAsset.otherDepreciationTakenBefore;
    const casualtyAsFilled: CasualtyPropertyRow = {
      ...casualtyPropertyRow, usedIn: casualtyPropertyRow.usedIn || damagedAssetRow.usedIn, dateAcquired: casualtyPropertyRow.dateAcquired || damagedAssetRow.dateAcquired || damagedAssetRow.datePlacedInService,
      costOrOtherBasis: isAmountEntered(casualtyPropertyRow.costOrOtherBasis) ? casualtyPropertyRow.costOrOtherBasis : historyOfDamagedAsset.basisWithoutDepreciation, depreciation: isAmountEntered(casualtyPropertyRow.depreciation) ? casualtyPropertyRow.depreciation : r2(depreciationTakenOnAsset),
      isDepreciableRealProperty: casualtyPropertyRow.isDepreciableRealProperty || isDepreciableRealProperty(damagedAssetRow),
      additionalDepreciation: isAmountEntered(casualtyPropertyRow.additionalDepreciation) ? casualtyPropertyRow.additionalDepreciation : historyOfDamagedAsset.additionalDepreciationTaken,
    };
    rowsAsFilled[casualtyPropertyRow.id] = casualtyAsFilled;
    if (casualtyPropertyRow.totallyDestroyedOrStolen) return;
    const { gain, loss } = propertyGainOrLoss(casualtyAsFilled, true);
    assetEventsOfYear.basisChangeByAsset[keyOfDamagedAsset] = r2((assetEventsOfYear.basisChangeByAsset[keyOfDamagedAsset] || 0) - positive(casualtyPropertyRow.reimbursement) - loss + gain);
  });
  return { assetEventsOfYear, casualtyPropertyRows: casualtyPropertyRows.map(casualtyPropertyRow => rowsAsFilled[casualtyPropertyRow.id] || casualtyPropertyRow), notesOnDamagedAssets };
}

export function computeForm4684(year: TaxYear, rows: CasualtyPropertyRow[]): Form4684Result {
  const notes: string[] = [];
  const L: Record<string, number> = {};
  const isBusiness = (row: CasualtyPropertyRow) => row.propertyUse === 'business' || row.propertyUse === 'incomeProducing';
  const figured = rows.map(row => ({
    row, business: isBusiness(row), event: String(row.eventNumber || row.id),
    result: { id: row.id, event: String(row.eventNumber || row.id), description: (row.description || '').trim() || `Property ${row.id}`, heldMoreThanOneYear: heldMoreThanOneYear(row), ...propertyGainOrLoss(row, isBusiness(row)) },
  }));
  const personal = figured.filter(f => !f.business);
  const business = figured.filter(f => f.business);

  // ---- Section A.
  const eventKeys = personal.map(f => f.event).filter((e, i, all) => all.indexOf(e) === i);
  L['13'] = r2(personal.reduce((t, f) => t + f.result.gain, 0));
  const events = eventKeys.map((event): CasualtyEventResult => {
    const mine = personal.filter(f => f.event === event);
    const cause = mine.map(f => f.row.disaster).find(d => !!d && d !== 'none') || 'none';
    const lines: Record<string, number> = { '10': r2(mine.reduce((t, f) => t + f.result.loss, 0)) };
    let treatment: CasualtyEventResult['treatment'] = cause === 'none' ? 'other' : 'declaredDisaster';
    if (cause === 'state' && year < 2026) {
      treatment = 'other';
      notes.push(`Form 4684, event ${event}: a loss from a disaster declared only by a state is deductible from 2026; for ${year} it only offsets casualty gains.`);
    }
    if (cause === 'qualified') {
      if (mine.some(f => (f.row.dateOfCasualty || '') > QUALIFIED_DISASTER_LAST_DAY)) {
        notes.push(`Form 4684, event ${event}: a qualified disaster must have ended by August 3, 2025, so this loss has the usual $100 reduction and 10% floor.`);
      } else if (lines['10'] > L['13']) {
        treatment = 'qualifiedDisaster';
      } else if (lines['10'] > 0) {
        notes.push(`Form 4684, event ${event}: the casualty gains are not less than this loss, so the $500 qualified disaster rule is not used (line 11 instructions).`);
      }
    }
    lines['11'] = treatment === 'qualifiedDisaster' ? 500 : 100;
    lines['12'] = r2(Math.max(0, lines['10'] - lines['11']));
    return { event, treatment, lines };
  });
  const sumLine12 = (pick: (e: CasualtyEventResult) => boolean) => r2(events.filter(pick).reduce((t, e) => t + e.lines['12'], 0));
  const otherLosses = sumLine12(e => e.treatment === 'other');
  const otherLossesUsed = Math.min(otherLosses, L['13']); // Worksheet 1-1 line 3
  L['14'] = r2(sumLine12(e => e.treatment !== 'other') + otherLossesUsed);
  if (otherLosses > otherLossesUsed) notes.push(`Form 4684: ${dollarsAndCents(r2(otherLosses - otherLossesUsed))} of personal casualty and theft losses is not deductible, because no ${year >= 2026 ? 'federally or state-declared' : 'federally declared'} disaster caused it and there are no more casualty gains to offset.`);
  let shortTermGain = 0;
  let longTermGain = 0;
  let netQualifiedDisasterLoss = 0;
  L['15'] = 0;
  L['16'] = 0;
  if (L['13'] >= L['14']) {
    L['15'] = r2(L['13'] - L['14']);
    // Short-term gains less short-term losses, and the same for long-term: an event's line 12 loss is shared by the
    // losses of its properties.
    const shortTermLosses = events.reduce((total, e) => {
      const mine = personal.filter(f => f.event === e.event);
      const shortTerm = mine.filter(f => !f.result.heldMoreThanOneYear).reduce((t, f) => t + f.result.loss, 0);
      const usedShare = e.treatment === 'other' && otherLosses > 0 ? otherLossesUsed / otherLosses : 1;
      return total + (e.lines['10'] > 0 ? e.lines['12'] * usedShare * shortTerm / e.lines['10'] : 0);
    }, 0);
    shortTermGain = r2(personal.filter(f => !f.result.heldMoreThanOneYear).reduce((t, f) => t + f.result.gain, 0) - shortTermLosses);
    longTermGain = r2(L['15'] - shortTermGain);
  } else {
    const qualified = sumLine12(e => e.treatment === 'qualifiedDisaster');
    netQualifiedDisasterLoss = qualified > 0 ? Math.min(r2(L['14'] - L['13']), qualified) : 0;
    L['15'] = netQualifiedDisasterLoss;
    L['16'] = r2(L['14'] - L['13'] - L['15']);
  }

  // ---- Section B.
  let toForm4797: Form4684ToForm4797 | undefined;
  let incomeProducingPropertyLoss = 0;
  if (business.length) {
    const activities: Form4684ToForm4797['activities'] = {};
    const addToActivity = (row: CasualtyPropertyRow, ordinary: number, section1231: number) => {
      if (!row.usedIn) return;
      const a = (activities[row.usedIn] = activities[row.usedIn] || { ordinary: 0, section1231: 0 });
      a.ordinary = r2(a.ordinary + ordinary);
      a.section1231 = r2(a.section1231 + section1231);
    };
    const total = (longTerm: boolean, use: string, what: 'gain' | 'loss') => r2(business
      .filter(f => f.result.heldMoreThanOneYear === longTerm && (use === '' || f.row.propertyUse === use)).reduce((t, f) => t + f.result[what], 0));
    L['30bi'] = total(false, 'business', 'loss');
    L['30bii'] = total(false, 'incomeProducing', 'loss');
    L['30c'] = total(false, '', 'gain');
    L['31'] = r2(L['30c'] - L['30bi']);
    L['32'] = L['30bii'];
    let partThreeGain = 0;
    let partThreeOrdinary = 0;
    let partThreeUnrecaptured1250 = 0;
    const longTermNetByRow: { row: CasualtyPropertyRow; net: number }[] = [];
    business.forEach(f => {
      const { row, result } = f;
      if (!result.heldMoreThanOneYear) {
        addToActivity(row, row.propertyUse === 'business' ? result.gain - result.loss : result.gain, 0);
        return;
      }
      let ordinary = 0;
      if (result.gain > 0 && positive(row.depreciation) > 0) { // line 33: Form 4797 Part III first
        const recapture = row.isDepreciableRealProperty ? positive(row.additionalDepreciation) : positive(row.depreciation);
        ordinary = r2(Math.min(result.gain, recapture, positive(row.depreciation)));
        partThreeGain = r2(partThreeGain + result.gain);
        partThreeOrdinary = r2(partThreeOrdinary + ordinary);
        if (row.isDepreciableRealProperty) partThreeUnrecaptured1250 = r2(partThreeUnrecaptured1250 + Math.min(result.gain, positive(row.depreciation)) - ordinary);
      }
      addToActivity(row, ordinary, 0);
      if (row.propertyUse === 'business' || result.gain > 0) longTermNetByRow.push({ row, net: r2(result.gain - ordinary - result.loss) });
    });
    L['33'] = r2(partThreeGain - partThreeOrdinary);
    L['34c'] = r2(total(true, '', 'gain') - partThreeGain);
    L['35bi'] = total(true, 'business', 'loss');
    L['35bii'] = total(true, 'incomeProducing', 'loss');
    L['36'] = r2(L['33'] + L['34c']);
    L['37'] = r2(L['35bi'] + L['35bii']);
    let line3Gain = 0;
    let line14 = L['31'];
    if (L['37'] > L['36']) {
      L['38a'] = r2(L['36'] - L['35bi']);
      L['38b'] = L['35bii'];
      line14 = r2(line14 + L['38a']);
      longTermNetByRow.forEach(x => addToActivity(x.row, x.net, 0));
    } else {
      L['39'] = r2(L['36'] - L['37']);
      line3Gain = L['39'];
      longTermNetByRow.forEach(x => addToActivity(x.row, 0, x.net));
    }
    incomeProducingPropertyLoss = r2(L['32'] + (L['38b'] || 0));
    toForm4797 = { line3Gain, line14, incomeProducingLoss: L['35bii'], partThreeGain, partThreeOrdinary, partThreeUnrecaptured1250, activities };
  }
  return {
    lines: L, properties: figured.map(f => f.result), events, hasPersonalProperty: personal.length > 0, hasBusinessProperty: business.length > 0,
    shortTermGain, longTermGain, netQualifiedDisasterLoss, incomeProducingPropertyLoss, toForm4797, notes,
  };
}

/** Lines 17 and 18, once the AGI is known: the loss for Schedule A line 15 (16 in 2026). */
export function applyForm4684AgiFloor(form: Form4684Result, adjustedGrossIncome: number): number {
  if (!(form.lines['16'] > 0)) { form.lines['18'] = 0; return 0; }
  form.lines['17'] = r2(Math.max(0, adjustedGrossIncome) * 0.1);
  form.lines['18'] = r2(Math.max(0, form.lines['16'] - form.lines['17']));
  return form.lines['18'];
}
