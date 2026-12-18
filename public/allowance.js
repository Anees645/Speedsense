// Calendar days include today. Keep a shortfall visible instead of presenting a negative allowance.
export function budgetPosition(data, price = 0) {
  if (!data.current || !data.budget) return null;
  const days = data.days - data.elapsed + 1;
  const available = data.budget.totalBudget - data.stats.spent - data.bills.reserved - price;
  const daily = Math.max(0,Math.floor(available / days));
  const status = available < 0 ? 'Over budget' : daily < data.dailyMinimum ? 'Consider postponing' : 'Affordable';
  return { days, available, daily, status };
}
