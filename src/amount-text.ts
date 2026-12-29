/** Amounts inside a sentence, such as the notes a form gives: $1,234.50. */
export function dollarsAndCents(amount: number): string {
  const text = Math.abs(amount).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${amount < 0 ? '-' : ''}$${text}`;
}

const MONTH_NAMES_OF_THE_YEAR = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** 2027-04-15 as April 15, 2027. */
export function dateInWords(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  return `${MONTH_NAMES_OF_THE_YEAR[m - 1]} ${d}, ${y}`;
}
