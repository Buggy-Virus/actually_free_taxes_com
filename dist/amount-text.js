/** Amounts inside a sentence, such as the notes a form gives: $1,234.50. */
export function dollarsAndCents(amount) {
    const text = Math.abs(amount).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return `${amount < 0 ? '-' : ''}$${text}`;
}
