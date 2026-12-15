import { useState } from "react";
import { money } from "../currency";
import { chartRows, monthName, rate, runningTotals } from "./analysis.mjs";

const metrics = {
  expense: "Expenses",
  income: "Income",
  net: "Net cash flow",
  recurring: "Recurring payments",
  unplanned: "Spending without a budget",
  over_limit: "Spending above limits",
  cumulative: "Cumulative net cash flow",
};
export default function Monthly({ months, openMonth }) {
  const [metric, select] = useState("expense");
  const rows = runningTotals(months);
  const chart = chartRows(rows, metric);
  const [detail, choose] = useState(months.at(-1).month);
  const selected = rows.find((row) => row.month === detail);
  return (
    <section className="card">
      <div className="trend-heading">
        <h2>Month by month</h2>
        <label>
          Measure
          <select
            value={metric}
            onChange={(event) => select(event.target.value)}
          >
            {Object.entries(metrics).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="sub">
        Select a month to inspect its totals. Bar length shows the absolute
        amount. Negative amounts have a minus sign.
      </p>
      <div className="trend-bars" role="group" aria-label={metrics[metric]}>
        {chart.map((point) => (
          <button
            key={point.key}
            aria-pressed={point.key === detail}
            onClick={() => choose(point.key)}
          >
            <span>{monthName(point.key)}</span>
            <span className="trend-track" aria-hidden="true">
              <span
                className={point.negative ? "negative" : ""}
                style={{ width: point.width + "%" }}
              />
            </span>
            <strong>{money(point.value)}</strong>
          </button>
        ))}
      </div>
      <div className="trend-focus" aria-live="polite">
        <h3>{monthName(detail)} breakdown</h3>
        <dl className="trend-facts">
          <div>
            <dt>Income · {selected.income_count} entries</dt>
            <dd>{money(selected.income)}</dd>
          </div>
          <div>
            <dt>Expenses · {selected.expense_count} entries</dt>
            <dd>{money(selected.expense)}</dd>
          </div>
          <div>
            <dt>Net cash flow</dt>
            <dd>{money(selected.net)}</dd>
          </div>
          <div>
            <dt>Savings rate</dt>
            <dd>{rate(selected.savings_rate)}</dd>
          </div>
          <div>
            <dt>Total category limits</dt>
            <dd>{money(selected.budget)}</dd>
          </div>
          <div>
            <dt>Spending in budgeted categories</dt>
            <dd>{money(selected.planned_spending)}</dd>
          </div>
          <div>
            <dt>Categories above limit</dt>
            <dd>{selected.over_count}</dd>
          </div>
          <div>
            <dt>Recurring expenses</dt>
            <dd>{money(selected.recurring)}</dd>
          </div>
        </dl>
        <button onClick={() => openMonth(detail)}>
          View transactions for {monthName(detail)}
        </button>
      </div>
      <details>
        <summary>View monthly totals as a table</summary>
        <p className="sub">
          The cumulative total starts at zero at the beginning of this period.
          It excludes any opening bank balance.
        </p>
        <div
          className="scroll"
          tabIndex={0}
          role="region"
          aria-label="Monthly figures"
        >
          <table>
            <caption className="sr-only">Cash flow by month in INR</caption>
            <thead>
              <tr>
                <th scope="col">Month</th>
                <th scope="col">Income</th>
                <th scope="col">Expenses</th>
                <th scope="col">Net</th>
                <th scope="col">Cumulative</th>
                <th scope="col">Savings rate</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.month}>
                  <th scope="row">{monthName(row.month)}</th>
                  <td>{money(row.income)}</td>
                  <td>{money(row.expense)}</td>
                  <td>{money(row.net)}</td>
                  <td>{money(row.cumulative)}</td>
                  <td>{rate(row.savings_rate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
