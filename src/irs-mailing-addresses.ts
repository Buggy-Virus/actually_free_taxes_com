/**
 * Where a paper Form 1040 is mailed, by the state the filer lives in.
 *
 * Source, read 2026-12-29: https://www.irs.gov/filing/where-to-file-addresses-for-taxpayers-and-tax-professionals-filing-form-1040
 * (page last reviewed 17 July 2026). The IRS can change these for each filing season, so the screen links to the page.
 * People living abroad or in a U.S. territory have other addresses, which are not here.
 */
export interface IrsMailingAddresses {
  /** For a return with no payment in the envelope: a refund, nothing due, or tax paid online. */
  linesWithoutPaymentEnclosed: string[];
  linesWithPaymentEnclosed: string[];
}

const AUSTIN_PROCESSING_CENTER_LINES = ['Department of the Treasury', 'Internal Revenue Service', 'Austin, TX 73301-0002'];
const KANSAS_CITY_PROCESSING_CENTER_LINES = ['Department of the Treasury', 'Internal Revenue Service', 'Kansas City, MO 64999-0002'];
const OGDEN_PROCESSING_CENTER_LINES = ['Department of the Treasury', 'Internal Revenue Service', 'Ogden, UT 84201-0002'];
const CHARLOTTE_PAYMENT_BOX_LINES = ['Internal Revenue Service', 'P.O. Box 1214', 'Charlotte, NC 28201-1214'];
const LOUISVILLE_PAYMENT_BOX_LINES = ['Internal Revenue Service', 'P.O. Box 931000', 'Louisville, KY 40293-1000'];

/** The four rows of the IRS table. */
const MAILING_ADDRESSES_BY_STATE_GROUP: { stateCodesInGroup: string; addressesForGroup: IrsMailingAddresses }[] = [
  {
    stateCodesInGroup: 'AL FL GA LA MS NC SC TN TX',
    addressesForGroup: { linesWithoutPaymentEnclosed: AUSTIN_PROCESSING_CENTER_LINES, linesWithPaymentEnclosed: CHARLOTTE_PAYMENT_BOX_LINES },
  },
  {
    stateCodesInGroup: 'CT DE DC IL IN IA KY ME MD MA MN MO NH NJ NY PA RI VT VA WV WI',
    addressesForGroup: { linesWithoutPaymentEnclosed: KANSAS_CITY_PROCESSING_CENTER_LINES, linesWithPaymentEnclosed: LOUISVILLE_PAYMENT_BOX_LINES },
  },
  {
    stateCodesInGroup: 'AK CA CO HI ID KS MI MT NE NV OH OR ND SD UT WA WY',
    addressesForGroup: { linesWithoutPaymentEnclosed: OGDEN_PROCESSING_CENTER_LINES, linesWithPaymentEnclosed: LOUISVILLE_PAYMENT_BOX_LINES },
  },
  {
    stateCodesInGroup: 'AR AZ NM OK',
    addressesForGroup: { linesWithoutPaymentEnclosed: AUSTIN_PROCESSING_CENTER_LINES, linesWithPaymentEnclosed: LOUISVILLE_PAYMENT_BOX_LINES },
  },
];

/** The addresses for a state or DC, or undefined when the IRS table has no row for the code. */
export function irsMailingAddressesFor(homeStateCode: string | undefined): IrsMailingAddresses | undefined {
  return MAILING_ADDRESSES_BY_STATE_GROUP.find(stateAddressGroup => stateAddressGroup.stateCodesInGroup.split(' ').includes(homeStateCode || 'none chosen'))?.addressesForGroup;
}
