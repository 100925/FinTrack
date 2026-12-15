import { useState } from "react";
import { money } from "../currency";
import {
  compareCategories,
  visibleCategories,
  monthName,
  rate,
  changeLabel,
  spendingShare,
} from "./analysis.mjs";

const defaults = { query: "", group: "all", sort: "movement" };
const filters = {
  all: "All categories",
  increase: "Spending increased",
  decrease: "Spending decreased",
  new: "New spending",
  over: "Above limit",
  unplanned: "Without a budget",
  unused: "Unused budgets",
};
const orders = {
  movement: "Largest change",
  amount: "Highest spending",
  increase: "Biggest increase",
  decrease: "Biggest decrease",
  total: "Highest period total",
  name: "Category name",
};
function Choice({ title, value, onChange, choices }) {
  return (
    <label>
      {title}
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {Object.entries(choices).map(([key, name]) => (
          <option key={key} value={key}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}
function History({ category }) {
  return (
    <details className="trend-history">
      <summary>Monthly history for {category.name}</summary>
      <p className="sub">
        {money(category.total)} spent across {category.active_months} active
        months. Above limit in {category.over_months} months.
      </p>
      <div
        className="scroll"
        tabIndex={0}
        role="region"
        aria-label={category.name + " history"}
      >
        <table>
          <caption className="sr-only">Budget and spending by month</caption>
          <thead>
            <tr>
              <th scope="col">Month</th>
              <th scope="col">Expenses</th>
              <th scope="col">Limit</th>
              <th scope="col">Remaining</th>
              <th scope="col">Used</th>
            </tr>
          </thead>
          <tbody>
            {category.series.map((point) => (
              <tr key={point.month}>
                <th scope="row">{monthName(point.month)}</th>
                <td>{money(point.amount)}</td>
                <td>
                  {point.limit == null ? "No budget" : money(point.limit)}
                </td>
                <td>
                  {point.remaining == null ? "—" : money(point.remaining)}
                </td>
                <td>{rate(point.used)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
export default function Categories({ report }) {
  const { months, categories, end } = report;
  const [baseline, choose] = useState(months.at(-2)?.month ?? end);
  const [options, setOptions] = useState(defaults);
  const [page, setPage] = useState(0);
  const size = 8;
  const current = months.at(-1);
  const comparisons = compareCategories(categories, baseline, end);
  const visible = visibleCategories(comparisons, options);
  const selected = visible.slice(page * size, page * size + size);
  const history = new Map(categories.map((item) => [item.name, item]));
  function update(field, value) {
    setPage(0);
    setOptions({ ...options, [field]: value });
  }
  if (!categories.length)
    return (
      <section className="card">
        <h2>Category comparison</h2>
        <p>No expenses or category budgets in this period.</p>
      </section>
    );
  if (months.length === 1)
    return (
      <section className="card">
        <h2>Category history</h2>
        {categories.map((item) => (
          <History key={item.name} category={item} />
        ))}
      </section>
    );
  return (
    <section className="card">
      <h2>Category comparison</h2>
      <p>
        Compare spending in {monthName(end)} with an earlier month. Budget
        status uses the limit for {monthName(end)}.
      </p>
      <div className="filters">
        <Choice
          title="Compare with"
          value={baseline}
          onChange={(key) => {
            choose(key);
            setPage(0);
          }}
          choices={Object.fromEntries(
            months
              .slice(0, -1)
              .map((item) => [item.month, monthName(item.month)]),
          )}
        />
        <label>
          Search categories
          <input
            type="search"
            value={options.query}
            onChange={(e) => update("query", e.target.value)}
          />
        </label>
        <Choice
          title="Show categories"
          value={options.group}
          choices={filters}
          onChange={(value) => update("group", value)}
        />
        <Choice
          title="Sort categories"
          value={options.sort}
          choices={orders}
          onChange={(value) => update("sort", value)}
        />
      </div>
      <div className="row trend-heading">
        <p role="status">
          {visible.length} of {categories.length} categories ·{" "}
          {money(visible.reduce((total, item) => total + item.after, 0))} in{" "}
          {monthName(end)}
        </p>
        <button
          className="quiet"
          onClick={() => {
            setPage(0);
            setOptions(defaults);
          }}
        >
          Clear category filters
        </button>
      </div>
      {!visible.length && <p>No categories match these filters.</p>}
      {selected.map((item) => (
        <div className="trend-category" key={item.name}>
          <h3>{item.name}</h3>
          <dl className="trend-facts">
            <div>
              <dt>{monthName(baseline)}</dt>
              <dd>{money(item.before)}</dd>
            </div>
            <div>
              <dt>{monthName(end)}</dt>
              <dd>{money(item.after)}</dd>
            </div>
            <div>
              <dt>Change</dt>
              <dd>
                {item.change > 0 ? "+" : ""}
                {money(item.change)} · {changeLabel(item.after, item.before)}
              </dd>
            </div>
            <div>
              <dt>Share of spending</dt>
              <dd>{rate(spendingShare(item.after, current.expense))}</dd>
            </div>
          </dl>
          {item.limit == null ? (
            <p className="sub">No budget set for {monthName(end)}.</p>
          ) : (
            <>
              <progress
                max={item.limit}
                value={Math.min(item.after, item.limit)}
                aria-label={item.name + " budget used"}
              />
              <p className={item.remaining < 0 ? "trend-alert" : "sub"}>
                {rate(item.used)} of {money(item.limit)} ·{" "}
                {money(Math.abs(item.remaining))}{" "}
                {item.remaining < 0 ? "over limit" : "remaining"}
              </p>
            </>
          )}
          <History category={history.get(item.name)} />
        </div>
      ))}
      {visible.length > size && (
        <div className="row">
          <button disabled={page === 0} onClick={() => setPage(page - 1)}>
            Previous categories
          </button>
          <span>
            Page {page + 1} of {Math.ceil(visible.length / size)}
          </span>
          <button
            disabled={(page + 1) * size >= visible.length}
            onClick={() => setPage(page + 1)}
          >
            Next categories
          </button>
        </div>
      )}
    </section>
  );
}
