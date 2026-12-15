import { useState } from "react";
import { money } from "../currency";
import { activityRows, summarizeDays, monthName } from "./analysis.mjs";

const dayFormat = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  weekday: "short",
  year: "numeric",
  timeZone: "UTC",
});
function label(day) {
  return dayFormat.format(new Date(day + "T00:00:00Z"));
}
export default function Daily({ days, months }) {
  const [month, setMonth] = useState("");
  const [filter, setFilter] = useState("all");
  const [order, setOrder] = useState("recent");
  const [size, setSize] = useState(10);
  const rows = activityRows(days, { month, filter, order });
  const totals = summarizeDays(rows);
  function update(setter, value) {
    setSize(10);
    setter(value);
  }
  if (!days.length) return null;
  return (
    <section className="card">
      <h2>Daily activity</h2>
      <p className="sub">
        Each row combines transactions on one calendar day. Only days with
        activity appear.
      </p>
      <div className="filters">
        <label>
          Activity month
          <select
            value={month}
            onChange={(e) => update(setMonth, e.target.value)}
          >
            <option value="">Entire period</option>
            {months.map((row) => (
              <option key={row.month} value={row.month}>
                {monthName(row.month)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Day type
          <select
            value={filter}
            onChange={(e) => update(setFilter, e.target.value)}
          >
            <option value="all">All active days</option>
            <option value="weekend">Saturday and Sunday</option>
            <option value="weekday">Monday to Friday</option>
            <option value="negative">Expenses above income</option>
            <option value="income">Income only</option>
            <option value="both">Income and expenses</option>
          </select>
        </label>
        <label>
          Order days by
          <select
            value={order}
            onChange={(e) => update(setOrder, e.target.value)}
          >
            <option value="recent">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="expense">Highest expenses</option>
            <option value="income">Highest income</option>
            <option value="net">Lowest net cash flow</option>
          </select>
        </label>
      </div>
      <p className="item" role="status">
        {rows.length
          ? rows.length +
            " active days · " +
            money(totals.expense) +
            " spent · " +
            money(totals.income) +
            " received"
          : "No activity matches these day filters."}
      </p>
      {rows.length > 0 && (
        <>
          <p className="sub">
            {totals.spendingDays
              ? money(totals.average) +
                " per spending day across " +
                totals.spendingDays +
                " days with expenses."
              : "No expenses on the selected days."}
          </p>
          <div
            className="scroll"
            tabIndex={0}
            role="region"
            aria-label="Daily activity details"
          >
            <table>
              <caption className="sr-only">Daily cash flow in rupees</caption>
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Entries</th>
                  <th scope="col">Income</th>
                  <th scope="col">Expenses</th>
                  <th scope="col">Net</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, size).map((row) => (
                  <tr key={row.day}>
                    <th scope="row">
                      <time dateTime={row.day}>{label(row.day)}</time>
                    </th>
                    <td>{row.count}</td>
                    <td>{money(row.income)}</td>
                    <td>{money(row.expense)}</td>
                    <td>{money(row.net)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="row">
            <span>
              Showing {Math.min(size, rows.length)} of {rows.length} days
            </span>
            {size < rows.length && (
              <button onClick={() => setSize(size + 10)}>Show more days</button>
            )}
            {size > 10 && (
              <button className="quiet" onClick={() => setSize(10)}>
                Show first ten
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
