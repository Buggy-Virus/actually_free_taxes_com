/**
 * Unreimbursed employee business expenses (federal Form 2106) for the states that have a deduction of their own (WP-F8 part
 * 15): Alabama and Arkansas. Federal law deducts them only for reservists, performing artists and fee-basis officials; these
 * states deduct any employee's. Impairment-related work expenses have a line of their own and are not in these amounts.
 */
import { PersonRole } from '../types.js';
import { StateContext } from './types.js';

export interface EmployeeBusinessExpensesOfPerson {
  /** Form 2106 line 10: all expenses after reimbursements and the limit on meals. */
  allExpenses: number;
  /** The part of them that is a reservist's travel more than 100 miles from home, at most the federal rates. */
  reservistTravel: number;
}

export function employeeBusinessExpensesByPerson(ctx: StateContext): Record<PersonRole, EmployeeBusinessExpensesOfPerson> {
  const byPerson: Record<PersonRole, EmployeeBusinessExpensesOfPerson> = {
    taxpayer: { allExpenses: 0, reservistTravel: 0 }, spouse: { allExpenses: 0, reservistTravel: 0 },
  };
  (ctx.federal.form2106?.forms || []).filter(form => form.category !== 'impairmentRelated').forEach(form => {
    byPerson[form.owner].allExpenses += form.lines['10'] || 0;
    if (form.category === 'reservist') byPerson[form.owner].reservistTravel += form.deduction;
  });
  return byPerson;
}
