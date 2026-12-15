const formatter = new Intl.DateTimeFormat("en-IN", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
export function monthName(key) {
  return formatter.format(new Date(key + "-01T00:00:00Z"));
}
export function rate(value) {
  return value == null ? "—" : value.toFixed(1) + "%";
}
export function delta(current, previous) {
  const change = current - previous;
  return {
    change,
    percent: previous > 0 ? (change / previous) * 100 : null,
    direction: change === 0 ? "even" : change > 0 ? "up" : "down",
  };
}
export function changeLabel(current, previous) {
  if (previous === 0 && current > 0) return "New spending";
  if (previous > 0 && current === 0) return "No spending";
  if (current === previous) return "Unchanged";
  return rate(delta(current, previous).percent);
}
export function compareCategories(categories, baseline, target) {
  return categories.map((category) => {
    const before = category.series.find((point) => point.month === baseline);
    const after = category.series.find((point) => point.month === target);
    return {
      name: category.name,
      before: before.amount,
      after: after.amount,
      ...delta(after.amount, before.amount),
      limit: after.limit,
      remaining: after.remaining,
      used: after.used,
      total: category.total,
      active: category.active_months,
      exceeded: category.over_months,
    };
  });
}
export function groupMatches(row, group) {
  switch (group) {
    case "increase":
      return row.change > 0;
    case "decrease":
      return row.change < 0;
    case "over":
      return row.remaining != null && row.remaining < 0;
    case "unplanned":
      return row.after > 0 && row.limit == null;
    case "unused":
      return row.after === 0 && row.limit != null;
    case "new":
      return row.before === 0 && row.after > 0;
    default:
      return true;
  }
}
export function visibleCategories(rows, { query, group, sort }) {
  const term = query.trim().normalize().toLowerCase();
  return rows
    .filter(
      (row) =>
        row.name.normalize().toLowerCase().includes(term) &&
        groupMatches(row, group),
    )
    .sort((a, b) => {
      const byName = a.name.localeCompare(b.name);
      switch (sort) {
        case "name":
          return byName;
        case "amount":
          return b.after - a.after || byName;
        case "increase":
          return b.change - a.change || byName;
        case "decrease":
          return a.change - b.change || byName;
        case "total":
          return b.total - a.total || byName;
        default:
          return Math.abs(b.change) - Math.abs(a.change) || byName;
      }
    });
}
export function spendingShare(amount, total) {
  return total ? Math.round((amount / total) * 1000) / 10 : null;
}
export function extremeMonth(months, metric, order) {
  return months
    .filter((row) => row.transactions > 0)
    .reduce((best, row) => {
      if (!best) return row;
      const diff = row[metric] - best[metric];
      return (order === "min" ? diff < 0 : diff > 0) ? row : best;
    }, null);
}
export function runningTotals(months) {
  let total = 0;
  return months.map((row) => {
    total += row.net;
    return { ...row, cumulative: total };
  });
}
export function chartRows(months, metric) {
  const peak = Math.max(1, ...months.map((row) => Math.abs(row[metric])));
  return months.map((row) => ({
    key: row.month,
    value: row[metric],
    width: (Math.abs(row[metric]) / peak) * 100,
    negative: row[metric] < 0,
  }));
}

export function activityRows(days, { month, filter, order }) {
  return days
    .filter((row) => {
      if (month && row.day.slice(0, 7) !== month) return false;
      const day = new Date(row.day + "T00:00:00Z").getUTCDay();
      const weekend = day === 0 || day === 6;
      switch (filter) {
        case "weekend":
          return weekend;
        case "weekday":
          return !weekend;
        case "negative":
          return row.expense > row.income;
        case "income":
          return row.expense === 0 && row.income > 0;
        case "both":
          return row.expense > 0 && row.income > 0;
        default:
          return true;
      }
    })
    .map((row) => ({ ...row, net: row.income - row.expense }))
    .sort((a, b) => {
      const byDate = b.day.localeCompare(a.day);
      switch (order) {
        case "oldest":
          return -byDate;
        case "expense":
          return b.expense - a.expense || byDate;
        case "income":
          return b.income - a.income || byDate;
        case "net":
          return a.net - b.net || byDate;
        default:
          return byDate;
      }
    });
}

export function summarizeDays(rows) {
  let income = 0,
    expense = 0,
    spendingDays = 0;
  for (const row of rows) {
    income += row.income;
    expense += row.expense;
    if (row.expense > 0) spendingDays++;
  }
  return {
    income,
    expense,
    spendingDays,
    average: spendingDays ? Math.round(expense / spendingDays) : null,
  };
}
