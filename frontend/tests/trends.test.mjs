import test from "node:test";
import assert from "node:assert/strict";
import {
  delta,
  monthName,
  rate,
  changeLabel,
  compareCategories,
  visibleCategories,
  spendingShare,
  extremeMonth,
  runningTotals,
  chartRows,
} from "../app/trends/analysis.mjs";

function category(name, before, after, limit = null) {
  return {
    name,
    total: before + after,
    active_months: Number(before > 0) + Number(after > 0),
    over_months: Number(limit != null && after > limit),
    series: [
      {
        month: "2025-12",
        amount: before,
        limit: null,
        remaining: null,
        used: null,
      },
      {
        month: "2026-01",
        amount: after,
        limit,
        remaining: limit == null ? null : limit - after,
        used: spendingShare(after, limit),
      },
    ],
  };
}
const source = [
  category("Café", 0, 1200),
  category("Travel", 2000, 1000, 1000),
  category("Rent", 3000, 3500, 3100),
  category("Books", 700, 0, 800),
  category("Other", 0, 0, 300),
];
const rows = compareCategories(source, "2025-12", "2026-01");
function names(options) {
  return visibleCategories(rows, {
    query: "",
    sort: "name",
    group: "all",
    ...options,
  }).map((row) => row.name);
}
test("month labels remain in the selected month across time zones", () => {
  assert.match(monthName("2026-01"), /Jan.*2026/);
  assert.match(monthName("2025-12"), /Dec.*2025/);
});
test("distinguish missing denominators from zero percent", () => {
  assert.equal(rate(null), "—");
  assert.equal(rate(0), "0.0%");
  assert.equal(rate(-10.25), "-10.3%");
  assert.equal(spendingShare(1, 3), 33.3);
  assert.equal(spendingShare(0, 0), null);
});
test("new and discontinued expenses do not report misleading changes", () => {
  assert.equal(changeLabel(20, 0), "New spending");
  assert.equal(changeLabel(0, 10), "No spending");
  assert.equal(changeLabel(0, 0), "Unchanged");
  assert.equal(changeLabel(150, 100), "50.0%");
  assert.equal(changeLabel(25, 100), "-75.0%");
});
test("calculate changes in paise before converting to percentages", () => {
  assert.deepEqual(delta(1, 0), { change: 1, percent: null, direction: "up" });
  assert.deepEqual(delta(50, 100), {
    change: -50,
    percent: -50,
    direction: "down",
  });
  assert.equal(delta(23, 23).direction, "even");
});
test("comparison uses named months even for a non-adjacent selection", () => {
  const row = category("A", 800, 1100, 1050);
  row.series.splice(1, 0, { month: "2025-11", amount: 600 });
  const [comparison] = compareCategories([row], "2025-11", "2026-01");
  assert.equal(comparison.change, 500);
  assert.equal(comparison.remaining, -50);
  assert.equal(comparison.limit, 1050);
});
test("normalize unicode and trim the search input", () => {
  assert.deepEqual(names({ query: "  CAFE\u0301 " }), ["Café"]);
  assert.deepEqual(names({ query: "tra", group: "increase" }), []);
  assert.deepEqual(names({ query: "tra", group: "decrease" }), ["Travel"]);
});
test("budget at exactly 100 percent is not counted as overspent", () => {
  assert.deepEqual(names({ group: "over" }), ["Rent"]);
  assert.deepEqual(names({ group: "unused" }), ["Books", "Other"]);
  assert.deepEqual(names({ group: "unplanned" }), ["Café"]);
});
test("categorize increases, decreases and first spending separately", () => {
  assert.deepEqual(names({ group: "increase" }), ["Café", "Rent"]);
  assert.deepEqual(names({ group: "new" }), ["Café"]);
  assert.deepEqual(names({ group: "decrease" }), ["Books", "Travel"]);
});
test("sort by absolute change without modifying the source order", () => {
  const original = structuredClone(rows);
  assert.deepEqual(names({ sort: "movement" }), [
    "Café",
    "Travel",
    "Books",
    "Rent",
    "Other",
  ]);
  assert.equal(names({ sort: "amount" })[0], "Rent");
  assert.equal(names({ sort: "increase" })[0], "Café");
  assert.equal(names({ sort: "decrease" })[0], "Travel");
  assert.equal(names({ sort: "total" })[0], "Rent");
  assert.deepEqual(rows, original);
});
const months = [
  { month: "2025-11", net: 0, transactions: 0 },
  { month: "2025-12", net: -700, transactions: 1 },
  { month: "2026-01", net: 350, transactions: 2 },
  { month: "2026-02", net: 350, transactions: 1 },
];
test("extremes ignore inactive months and keep earliest tie", () => {
  assert.equal(extremeMonth(months, "net", "max").month, "2026-01");
  assert.equal(extremeMonth(months, "net", "min").month, "2025-12");
  assert.equal(extremeMonth(months.slice(0, 1), "net", "min"), null);
  assert.equal(extremeMonth([], "net", "max"), null);
});
test("running net includes losses and returns to zero", () => {
  const results = runningTotals(months);
  assert.deepEqual(
    results.map((row) => row.cumulative),
    [0, -700, -350, 0],
  );
  assert.equal(months[0].cumulative, undefined);
});
test("absolute bar widths preserve the original sign", () => {
  const bars = chartRows(months, "net");
  assert.deepEqual(
    bars.map((row) => row.width),
    [0, 100, 50, 50],
  );
  assert.equal(bars[1].negative, true);
  assert.equal(bars[1].value, -700);
  assert.equal(bars[2].negative, false);
});
test("empty charts and zero-only periods produce finite widths", () => {
  assert.deepEqual(chartRows([], "net"), []);
  assert.equal(chartRows(months.slice(0, 1), "net")[0].width, 0);
});

import { activityRows, summarizeDays } from "../app/trends/analysis.mjs";
const days = [
  { day: "2024-02-29", count: 2, expense: 301, income: 100 },
  { day: "2024-03-01", count: 1, expense: 0, income: 1000 },
  { day: "2024-03-02", count: 1, expense: 200, income: 0 },
  { day: "2024-03-03", count: 2, expense: 700, income: 500 },
];
test("calendar weekdays stay stable west of UTC", () => {
  const weekend = activityRows(days, { filter: "weekend" });
  assert.deepEqual(
    weekend.map((row) => row.day),
    ["2024-03-03", "2024-03-02"],
  );
  const weekdays = activityRows(days, { filter: "weekday", month: "2024-03" });
  assert.equal(weekdays.length, 1);
  assert.equal(weekdays[0].day, "2024-03-01");
});
test("select mixed days in chronological order", () => {
  const rows = activityRows(days, { filter: "both", order: "oldest" });
  assert.deepEqual(
    rows.map((row) => row.net),
    [-201, -200],
  );
  assert.equal(days[0].net, undefined);
});
test("negative net days sort by largest shortfall first", () => {
  const rows = activityRows(days, { filter: "negative", order: "net" });
  assert.deepEqual(
    rows.map((row) => row.net),
    [-201, -200, -200],
  );
  assert.equal(rows[1].day, "2024-03-03");
});
test("daily averages exclude income-only dates", () => {
  const totals = summarizeDays(days);
  assert.deepEqual(totals, {
    expense: 1201,
    income: 1600,
    spendingDays: 3,
    average: 400,
  });
  const income = activityRows(days, { filter: "income" });
  assert.equal(summarizeDays(income).average, null);
  assert.equal(summarizeDays([]).average, null);
});
