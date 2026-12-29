export function employeeBusinessExpensesByPerson(ctx) {
    const byPerson = {
        taxpayer: { allExpenses: 0, reservistTravel: 0 }, spouse: { allExpenses: 0, reservistTravel: 0 },
    };
    (ctx.federal.form2106?.forms || []).filter(form => form.category !== 'impairmentRelated').forEach(form => {
        byPerson[form.owner].allExpenses += form.lines['10'] || 0;
        if (form.category === 'reservist')
            byPerson[form.owner].reservistTravel += form.deduction;
    });
    return byPerson;
}
