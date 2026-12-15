"use client";
import Trends from "./trends/Trends";
import { money } from "./currency";
import { Auth } from "./Auth";
import { Input, Amount, Category } from "./Fields";
import { api } from "./api";
import { useEffect, useRef, useState } from "react";
import { Chart as ChartJS, ArcElement, Tooltip, Legend } from "chart.js";
import { Doughnut } from "react-chartjs-2";
ChartJS.register(ArcElement, Tooltip, Legend);
function calendarToday() {
  const today = new Date();
  return [
    today.getFullYear(),
    String(today.getMonth() + 1).padStart(2, "0"),
    String(today.getDate()).padStart(2, "0"),
  ].join("-");
}
const tabs = ["Overview", "Transactions", "Plans", "Reports", "Trends"];
const names = [
  "Food",
  "Transport",
  "Housing",
  "Health",
  "Education",
  "Shopping",
  "Salary",
  "Other",
];
function Card({ title, children }) {
  return (
    <section className="card">
      <h2>{title}</h2>
      {children}
    </section>
  );
}
export default function Home() {
  const [localDay, setLocalDay] = useState(calendarToday);
  useEffect(() => {
    const refresh = () => setLocalDay(calendarToday());
    const timer = setInterval(refresh, 60000);
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  const [month, setMonth] = useState(localDay.slice(0, 7)),
    [tab, setTab] = useState("Overview");
  const [data, setData] = useState(null),
    [guest, setGuest] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState(""),
    [edit, setEdit] = useState(null),
    [receipt, setReceipt] = useState(null),
    [insight, setInsight] = useState("");
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState("");
  const [minimum, setMinimum] = useState("");
  const [maximum, setMaximum] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [order, setOrder] = useState("");
  const revision = useRef(0),
    gate = useRef(false);
  async function load() {
    const id = ++revision.current;
    try {
      const fresh = await api("dashboard?month=" + month);
      if (id === revision.current) {
        setData(fresh);
        setGuest(false);
      }
    } catch (e) {
      if (id === revision.current) {
        if (e.status === 401) {
          setGuest(true);
          setData(null);
        } else {
          setGuest(false);
          setData(null);
          setError(e.message);
        }
      }
    }
  }
  useEffect(() => {
    setData(null);
    setFilter("");
    setOrder("");
    setEnd("");
    setStart("");
    setMaximum("");
    setMinimum("");
    setKind("");
    setSearch("");
    setError("");
    setInsight("");
    setReceipt(null);
    setEdit(null);
    load();
    return () => {
      revision.current++;
    };
  }, [month]);
  async function run(fn) {
    if (gate.current) return;
    gate.current = true;
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(e.message);
      if (e.status === 401) {
        setGuest(true);
        setData(null);
      }
    } finally {
      gate.current = false;
      setBusy(false);
    }
  }
  function save(path, method = "POST", after) {
    return (e) => {
      e.preventDefault();
      const form = e.currentTarget,
        values = Object.fromEntries(new FormData(form));
      run(async () => {
        await api(path, method, values);
        form.reset();
        after?.();
        await load();
        setInsight("");
      });
    };
  }
  function remove(path, label) {
    if (window.confirm("Remove " + label + "? This cannot be undone."))
      run(async () => {
        await api(path, "DELETE");
        if (edit && path === "entries/" + edit.id) setEdit(null);
        await load();
        setInsight("");
      });
  }
  if (guest)
    return (
      <Auth
        done={() => {
          setError("");
          setReceipt(null);
          setEdit(null);
          setInsight("");
          setFilter("");
          setOrder("");
          setEnd("");
          setStart("");
          setMaximum("");
          setMinimum("");
          setKind("");
          setSearch("");
          setTab("Overview");
          return load();
        }}
      />
    );
  if (!data)
    return (
      <main>
        <div className="brand">FinTrack</div>
        <p role="status">{error || "Opening your workspace…"}</p>
        {error && <button onClick={load}>Retry connection</button>}
      </main>
    );
  const query = "?month=" + month,
    cats = Object.keys(data.categories).sort(
      (a, b) => data.categories[b] - data.categories[a] || a.localeCompare(b),
    );
  const visibleRows = data.entries
    .filter((x) => !filter || x.category === filter)
    .sort((a, b) =>
      order === "high"
        ? b.amount - a.amount
        : order === "low"
          ? a.amount - b.amount
          : order === "old"
            ? a.day.localeCompare(b.day) || a.id - b.id
            : 0,
    )
    .filter((x) => !end || x.day <= end)
    .filter((x) => !start || x.day >= start)
    .filter((x) => !maximum || x.amount <= Math.round(Number(maximum) * 100))
    .filter((x) => !minimum || x.amount >= Math.round(Number(minimum) * 100))
    .filter((x) => !kind || x.kind === kind)
    .filter((x) =>
      [x.label, x.category].some((v) =>
        v
          .normalize()
          .toLowerCase()
          .includes(search.trim().normalize().toLowerCase()),
      ),
    );
  function moveMonth(delta) {
    const date = new Date(month + "-01T00:00:00Z");
    date.setUTCMonth(date.getUTCMonth() + delta);
    setMonth(date.toISOString().slice(0, 7));
  }
  const changeMonth = (e) => {
    if (e.target.value && e.target.validity.valid) setMonth(e.target.value);
  };
  return (
    <main>
      <header>
        <div className="brand">
          <i />
          FinTrack
        </div>
        <div className="row">
          <span className="sub">{data.email}</span>
          <button
            className="quiet"
            disabled={busy}
            onClick={() =>
              run(async () => {
                await api("logout", "POST");
                setData(null);
                setGuest(true);
              })
            }
          >
            Sign out
          </button>
        </div>
      </header>
      <nav aria-label="Workspace">
        {tabs.map((t) => (
          <button
            key={t}
            disabled={busy}
            aria-current={tab === t ? "page" : undefined}
            onClick={() => setTab(t)}
          >
            {t}
          </button>
        ))}
      </nav>
      <div className="row justify-between">
        <h1>{tab === "Overview" ? "Monthly overview" : tab}</h1>
        {month !== localDay.slice(0, 7) && (
          <button
            className="quiet"
            disabled={busy}
            onClick={() => setMonth(localDay.slice(0, 7))}
          >
            This month
          </button>
        )}
        <div className="row">
          <button
            disabled={busy || month === "0001-01"}
            className="quiet"
            onClick={() => moveMonth(-1)}
            aria-label="Previous month"
          >
            ←
          </button>
          <Input
            title="Report month"
            type="month"
            min="0001-01"
            max="9999-11"
            value={month}
            disabled={busy}
            onChange={changeMonth}
          />
          <button
            disabled={busy || month === "9999-11"}
            className="quiet"
            onClick={() => moveMonth(1)}
            aria-label="Next month"
          >
            →
          </button>
        </div>
      </div>
      {error && (
        <p role="alert" className="msg">
          {error}
        </p>
      )}
      <datalist id="category-options">
        {[
          ...new Set([
            ...names,
            ...data.entries.map((x) => x.category),
            ...data.budgets.map((x) => x.category),
            ...data.rules.map((x) => x.category),
          ]),
        ].map((c) => (
          <option key={c}>{c}</option>
        ))}
      </datalist>
      {busy && (
        <p role="status" className="sub">
          Working…
        </p>
      )}
      <fieldset disabled={busy} aria-busy={busy}>
        {tab === "Trends" && (
          <Trends
            key={data.email}
            month={month}
            openMonth={(value) => {
              setMonth(value);
              setTab("Transactions");
            }}
          />
        )}
        {tab === "Overview" && (
          <>
            <div className="gridbox">
              {[
                ["Net balance", "balance"],
                ["Income", "income"],
                ["Expenses", "expense"],
              ].map(([label, key]) => (
                <article key={key} className="stat">
                  <span>{label}</span>
                  <strong>{money(data[key])}</strong>
                </article>
              ))}
            </div>
            <div className="gridbox">
              <Card title="Spending by category">
                {cats.length ? (
                  <div className="chart">
                    <Doughnut
                      role="img"
                      aria-label={cats
                        .map((c) => c + ": " + money(data.categories[c]))
                        .join(", ")}
                      options={{
                        responsive: true,
                        maintainAspectRatio: false,
                        plugins: {
                          tooltip: {
                            callbacks: {
                              label: (c) => c.label + ": " + money(c.raw),
                            },
                          },
                        },
                      }}
                      data={{
                        labels: cats,
                        datasets: [
                          {
                            data: cats.map((c) => data.categories[c]),
                            backgroundColor: cats.map(
                              (_, i) =>
                                "hsl(" + ((132 + i * 53) % 360) + " 38% 55%)",
                            ),
                          },
                        ],
                      }}
                    />
                  </div>
                ) : (
                  <p>Add an expense to see your chart.</p>
                )}
                {cats.map((c) => (
                  <div key={c} className="item flex justify-between gap-2">
                    <span>{c}</span>
                    <strong>{money(data.categories[c])}</strong>
                  </div>
                ))}
              </Card>
              <Card title="Budget alerts">
                {data.budgets.length ? (
                  data.budgets.map((b) => (
                    <div className="item" key={b.id}>
                      <strong>
                        {b.category} · {b.alert}
                      </strong>
                      <p>
                        {money(b.spent)} of {money(b.amount)}
                      </p>
                      <p className="sub">
                        {money(Math.abs(b.spent - b.amount))}{" "}
                        {b.spent > b.amount ? "over budget" : "remaining"}
                      </p>
                      <progress
                        aria-label={b.category + " budget used"}
                        value={Math.min(b.spent, b.amount)}
                        max={b.amount}
                      />
                    </div>
                  ))
                ) : (
                  <p>Set a monthly category limit under Plans.</p>
                )}
                <button className="quiet mt-3" onClick={() => setTab("Plans")}>
                  Manage budgets
                </button>
              </Card>
            </div>
            {data.income > 0 && (
              <Card title="Net income rate">
                <p>
                  {((data.balance / data.income) * 100).toFixed(1)}% of income
                  left after expenses
                </p>
              </Card>
            )}
            <Card title="Expenses without a budget">
              {cats
                .filter((c) => !data.budgets.some((b) => b.category === c))
                .map((c) => (
                  <p key={c}>
                    {c} · {money(data.categories[c])}
                  </p>
                ))}
              {!cats.some(
                (c) => !data.budgets.some((b) => b.category === c),
              ) && <p>No unbudgeted expenses this month.</p>}
            </Card>
            <Card title="Recent activity">
              {data.entries.slice(0, 5).map((x) => (
                <p key={x.id} className="item">
                  {x.day} · {x.label} · {x.kind === "expense" ? "−" : "+"}
                  {money(x.amount)}
                </p>
              ))}
              <button className="quiet" onClick={() => setTab("Transactions")}>
                View transactions
              </button>
            </Card>
            <Card title="Spending insights">
              <p className="sub mb-3">
                {data.ai_enabled
                  ? "Gemini receives totals and category names. Local summary stays on this device."
                  : "Local summary is available. Configure Gemini on the server to enable AI insights."}
              </p>
              <button
                className="quiet mr-2"
                onClick={() =>
                  setInsight(
                    data.entries.length
                      ? [
                          "Local summary · " + month,
                          "Net balance " + money(data.balance),
                          cats.length
                            ? "Highest expense category · " +
                              cats[0] +
                              " " +
                              money(data.categories[cats[0]])
                            : "No expenses recorded.",
                          data.budgets.filter((b) => b.spent >= b.amount)
                            .length + " category limits reached.",
                        ].join("\n")
                      : "No transactions this month.",
                  )
                }
              >
                Local summary
              </button>
              {data.ai_enabled && (
                <button
                  onClick={() =>
                    run(async () =>
                      setInsight((await api("insights" + query, "POST")).text),
                    )
                  }
                >
                  Generate insights
                </button>
              )}
              {insight && <p className="mt-3 whitespace-pre-line">{insight}</p>}
            </Card>
          </>
        )}
        {tab === "Transactions" && (
          <>
            <Card title="Read a receipt">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const form = e.currentTarget;
                  const file = new FormData(form);
                  setReceipt(null);
                  run(async () => {
                    const upload = file.get("file");
                    if (
                      !/\.(pdf|jpe?g|png)$/i.test(upload.name) ||
                      !upload.size
                    )
                      throw new Error("Select a non-empty PDF, JPEG or PNG.");
                    if (upload.size >= 4 * 1024 * 1024)
                      throw new Error("Choose a receipt smaller than 4 MiB.");
                    setReceipt(await api("receipt", "POST", file));
                    form.reset();
                    setEdit(null);
                  });
                }}
              >
                <Input
                  title="PDF with text, JPG or PNG · up to 4 MB"
                  name="file"
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png"
                />
                <button>Extract receipt</button>
              </form>
              {receipt && (
                <details open>
                  <summary>Review extracted text</summary>
                  <p role="status">
                    {receipt.amount
                      ? "Check the suggested amount before saving."
                      : "No total detected. Enter the amount below."}
                  </p>
                  <pre className="whitespace-pre-wrap break-words">
                    {receipt.text}
                  </pre>
                </details>
              )}
            </Card>
            <Card title={edit ? "Edit transaction" : "Add transaction"}>
              <form
                key={edit?.id || (receipt ? receipt.text : "new")}
                onSubmit={save(
                  edit ? "entries/" + edit.id : "entries",
                  edit ? "PUT" : "POST",
                  () => {
                    setEdit(null);
                    setReceipt(null);
                  },
                )}
              >
                <label>
                  Type
                  <select name="kind" defaultValue={edit?.kind || "expense"}>
                    <option value="expense">Expense</option>
                    <option value="income">Income</option>
                  </select>
                </label>
                <Input
                  title={
                    edit?.occurrence
                      ? "Date (locked by recurring rule)"
                      : "Date"
                  }
                  type="date"
                  name="day"
                  min={month + "-01"}
                  max={
                    month +
                    "-" +
                    new Date(
                      Date.UTC(
                        Number(month.slice(0, 4)),
                        Number(month.slice(5)),
                        0,
                      ),
                    ).getUTCDate()
                  }
                  readOnly={Boolean(edit?.occurrence)}
                  defaultValue={
                    edit?.day ||
                    (month === localDay.slice(0, 7) ? localDay : month + "-01")
                  }
                />
                <Category value={edit?.category} />
                <Input
                  title="Description"
                  name="label"
                  maxLength={100}
                  defaultValue={edit?.label || ""}
                />
                <Amount
                  defaultValue={
                    edit ? edit.amount / 100 : receipt?.amount || ""
                  }
                />
                <button>Save transaction</button>
                {(edit || receipt) && (
                  <button
                    type="button"
                    className="quiet"
                    onClick={() => {
                      setEdit(null);
                      setReceipt(null);
                    }}
                  >
                    Cancel
                  </button>
                )}
              </form>
            </Card>
            <Card title="Transaction history">
              <div className="filters">
                <label>
                  Filter by category
                  <select
                    value={filter}
                    onChange={(e) => setFilter(e.target.value)}
                  >
                    <option value="">All categories</option>
                    {[...new Set(data.entries.map((x) => x.category))]
                      .sort((a, b) => a.localeCompare(b))
                      .map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                  </select>
                </label>
                <label>
                  Search transactions
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </label>
                <label>
                  Transaction type
                  <select
                    value={kind}
                    onChange={(e) => setKind(e.target.value)}
                  >
                    <option value="">All types</option>
                    <option value="income">Income</option>
                    <option value="expense">Expense</option>
                  </select>
                </label>
                <label>
                  Minimum amount (₹)
                  <input
                    type="number"
                    min="0"
                    step=".01"
                    value={minimum}
                    onChange={(e) => setMinimum(e.target.value)}
                  />
                </label>
                <label>
                  Maximum amount (₹)
                  <input
                    type="number"
                    min="0"
                    step=".01"
                    value={maximum}
                    onChange={(e) => setMaximum(e.target.value)}
                  />
                </label>
                <label>
                  From date
                  <input
                    type="date"
                    value={start}
                    onChange={(e) => setStart(e.target.value)}
                  />
                </label>
                <label>
                  Through date
                  <input
                    type="date"
                    value={end}
                    onChange={(e) => setEnd(e.target.value)}
                  />
                </label>
                <label>
                  Sort results
                  <select
                    value={order}
                    onChange={(e) => setOrder(e.target.value)}
                  >
                    <option value="">Newest first</option>
                    <option value="old">Oldest first</option>
                    <option value="high">Largest first</option>
                    <option value="low">Smallest first</option>
                  </select>
                </label>
                <button
                  className="quiet"
                  onClick={() => {
                    setFilter("");
                    setSearch("");
                    setKind("");
                    setMinimum("");
                    setMaximum("");
                    setStart("");
                    setEnd("");
                    setOrder("");
                  }}
                >
                  Clear filters
                </button>
              </div>
              {((start && end && start > end) ||
                (minimum && maximum && Number(minimum) > Number(maximum))) && (
                <p className="msg" role="alert">
                  Check the order of your dates and amounts.
                </p>
              )}
              <p role="status" className="my-3">
                Income{" "}
                {money(
                  visibleRows.reduce(
                    (n, x) => (x.kind === "income" ? n + x.amount : n),
                    0,
                  ),
                )}{" "}
                · Expense{" "}
                {money(
                  visibleRows.reduce(
                    (n, x) => (x.kind === "expense" ? n + x.amount : n),
                    0,
                  ),
                )}{" "}
                · {visibleRows.length} of {data.entries.length} transactions ·
                Net{" "}
                {money(
                  visibleRows.reduce(
                    (sum, x) =>
                      sum + (x.kind === "income" ? x.amount : -x.amount),
                    0,
                  ),
                )}
              </p>
              <div
                className="scroll"
                tabIndex={0}
                role="region"
                aria-label="Transaction results"
              >
                <table>
                  <caption className="sr-only">
                    Transactions for {month}
                  </caption>
                  <thead>
                    <tr>
                      {[
                        "Date",
                        "Description",
                        "Category",
                        "Type",
                        "Amount",
                        "Actions",
                      ].map((x) => (
                        <th scope="col" key={x}>
                          {x}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {visibleRows.map((x) => (
                      <tr key={x.id}>
                        <td>
                          <time dateTime={x.day}>{x.day}</time>
                        </td>
                        <td>
                          {x.label}
                          {x.occurrence && <small> · Recurring</small>}
                        </td>
                        <td>{x.category}</td>
                        <td>{x.kind}</td>
                        <td>{money(x.amount)}</td>
                        <td>
                          <div className="row">
                            <button
                              className="quiet"
                              aria-label={"Edit " + x.label + " on " + x.day}
                              onClick={() => {
                                setEdit(x);
                                requestAnimationFrame(() =>
                                  document
                                    .querySelector('input[name="label"]')
                                    ?.focus(),
                                );
                                setReceipt(null);
                              }}
                            >
                              Edit
                            </button>
                            <button
                              className="quiet"
                              title={
                                "Delete transaction " + x.label + " on " + x.day
                              }
                              onClick={() => remove("entries/" + x.id, x.label)}
                            >
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!visibleRows.length && (
                <p>No matching transactions this month.</p>
              )}
            </Card>
          </>
        )}
        {tab === "Plans" && (
          <>
            <Card title="Monthly category budgets">
              <form onSubmit={save("budgets" + query)}>
                <Category />
                <Amount title="Monthly limit (₹)" />
                <button>Set limit</button>
              </form>
              <p className="my-3">
                Combined limits ·{" "}
                {money(data.budgets.reduce((sum, b) => sum + b.amount, 0))}
              </p>
              {!data.budgets.length && (
                <p className="sub">Set a category limit for this month.</p>
              )}
              {data.budgets.map((b) => (
                <div className="item row" key={b.id}>
                  {b.category} · {money(b.spent)} / {money(b.amount)} ·{" "}
                  {b.alert} · {money(Math.abs(b.amount - b.spent))}
                  {b.spent > b.amount ? " over" : " left"}
                  <button
                    className="quiet"
                    title={"Remove budget " + b.category}
                    onClick={() => remove("budgets/" + b.id, b.category)}
                  >
                    Remove
                  </button>
                </div>
              ))}
            </Card>
            <Card title="Savings goals">
              <p className="sub">
                Saved beyond targets ·{" "}
                {money(
                  data.goals.reduce(
                    (n, x) => n + Math.max(x.saved - x.amount, 0),
                    0,
                  ),
                )}
              </p>
              <p className="sub">
                Still needed across goals ·{" "}
                {money(
                  data.goals.reduce(
                    (n, x) => n + Math.max(x.amount - x.saved, 0),
                    0,
                  ),
                )}
              </p>
              <p className="sub">
                Completed goals ·{" "}
                {data.goals.filter((x) => x.saved >= x.amount).length}
              </p>
              <p className="sub mb-3">
                Contributions and withdrawals track earmarked funds separately
                from income and expenses.
              </p>
              <form onSubmit={save("goals")}>
                <Input title="Goal name" name="label" maxLength={100} />
                <Amount title="Target (₹)" />
                <button>Create goal</button>
              </form>
              <p className="mt-3">
                Total saved across goals ·{" "}
                {money(data.goals.reduce((sum, x) => sum + x.saved, 0))}
              </p>
              {!data.goals.length && (
                <p className="sub">Create a goal to start tracking savings.</p>
              )}
              {data.goals.map((x) => (
                <div className="item" key={x.id}>
                  <strong>{x.label}</strong> · {money(x.saved)} /{" "}
                  {money(x.amount)}
                  <progress
                    aria-label={x.label + " savings"}
                    value={Math.min(x.saved, x.amount)}
                    max={x.amount}
                  />
                  <p>
                    {x.saved >= x.amount
                      ? "Goal reached"
                      : money(x.amount - x.saved) + " to go"}{" "}
                    · {Math.floor((100 * x.saved) / x.amount)}%
                  </p>
                  <details className="my-3" key={x.label + x.amount}>
                    <summary>Edit goal</summary>
                    <form onSubmit={save("goals/" + x.id, "PUT")}>
                      <Input
                        title="New goal name"
                        name="label"
                        maxLength={100}
                        defaultValue={x.label}
                      />
                      <Amount
                        title="New target (₹)"
                        defaultValue={x.amount / 100}
                      />
                      <button>Update goal</button>
                    </form>
                  </details>
                  {x.saved > 0 && (
                    <form
                      className="my-3"
                      onSubmit={save("goals/" + x.id + "/withdraw")}
                    >
                      <Amount title="Withdrawal (₹)" max={x.saved / 100} />
                      <button className="quiet">Withdraw</button>
                    </form>
                  )}
                  <form onSubmit={save("goals/" + x.id + "/deposit")}>
                    <Amount title="Contribution (₹)" />
                    <button>Add savings</button>
                    <button
                      type="button"
                      className="quiet"
                      title={"Remove goal " + x.label}
                      onClick={() => remove("goals/" + x.id, x.label)}
                    >
                      Remove goal
                    </button>
                  </form>
                </div>
              ))}
            </Card>
            <Card title="Recurring monthly expenses">
              <p className="sub mb-3">
                Due payments are added when you open your ledger. Stopping a
                rule keeps past payments.
              </p>
              <form onSubmit={save("rules")}>
                <Input title="Description" name="label" maxLength={100} />
                <Category />
                <Amount />
                <Input
                  title="First payment"
                  name="due"
                  min="2000-01-01"
                  type="date"
                  defaultValue={localDay}
                />
                <button>Create rule</button>
              </form>
              <p className="mt-3">
                {data.rules.length} active ·{" "}
                {money(data.rules.reduce((sum, x) => sum + x.amount, 0))} per
                month
              </p>
              {!data.rules.length && (
                <p className="sub">No active recurring payments.</p>
              )}
              {data.rules.map((x) => (
                <div key={x.id} className="item row">
                  {x.label} · {x.category} · {money(x.amount)} · Next {x.due}
                  <button
                    className="quiet"
                    title={"Stop rule " + x.label}
                    onClick={() => remove("rules/" + x.id, x.label)}
                  >
                    Stop rule
                  </button>
                </div>
              ))}
            </Card>
          </>
        )}
        {tab === "Reports" && (
          <>
            <Card title="Budget review">
              <p className="sub">
                Near limit ·{" "}
                {data.budgets.filter((b) => b.alert === "Near limit").length}
              </p>
              <p className="sub">
                Unbudgeted spending ·{" "}
                {money(
                  data.expense - data.budgets.reduce((n, b) => n + b.spent, 0),
                )}
              </p>
              <p className="sub">
                Unused limits ·{" "}
                {money(
                  data.budgets.reduce(
                    (n, b) => n + Math.max(b.amount - b.spent, 0),
                    0,
                  ),
                )}
              </p>
              <p>
                Over budget ·{" "}
                {money(
                  data.budgets.reduce(
                    (n, b) => n + Math.max(b.spent - b.amount, 0),
                    0,
                  ),
                )}
              </p>
            </Card>
            <Card title="Cash flow">
              <p className="sub">
                Average income ·{" "}
                {money(
                  data.income /
                    Math.max(
                      1,
                      data.entries.filter((x) => x.kind === "income").length,
                    ),
                )}
              </p>
              <p className="sub">
                Largest income ·{" "}
                {money(
                  data.entries.reduce(
                    (max, x) =>
                      x.kind === "income" ? Math.max(max, x.amount) : max,
                    0,
                  ),
                )}
              </p>
              <p className="sub">
                Income transactions ·{" "}
                {data.entries.filter((x) => x.kind === "income").length}
              </p>
              <p className="sub">
                Average expense ·{" "}
                {money(
                  data.expense /
                    Math.max(
                      1,
                      data.entries.filter((x) => x.kind === "expense").length,
                    ),
                )}
              </p>
              <p className="sub">
                Largest expense ·{" "}
                {money(
                  data.entries.reduce(
                    (max, x) =>
                      x.kind === "expense" ? Math.max(max, x.amount) : max,
                    0,
                  ),
                )}
              </p>
              <p className="sub">
                Expense transactions ·{" "}
                {data.entries.filter((x) => x.kind === "expense").length}
              </p>
              <p>
                Net as a share of income ·{" "}
                {data.income
                  ? ((100 * data.balance) / data.income).toFixed(1) + "%"
                  : "No income recorded"}
              </p>
            </Card>
            <Card title="Daily spending">
              <p className="sub">
                Linked recurring expenses ·{" "}
                {money(
                  data.entries.reduce(
                    (n, x) =>
                      n + (x.kind === "expense" && x.occurrence ? x.amount : 0),
                    0,
                  ),
                )}
              </p>
              <p className="sub">
                Weekend expenses ·{" "}
                {money(
                  data.entries.reduce(
                    (n, x) =>
                      n +
                      (x.kind === "expense" &&
                      [0, 6].includes(new Date(x.day).getUTCDay())
                        ? x.amount
                        : 0),
                    0,
                  ),
                )}
              </p>
              <p className="sub">
                Average per spending day ·{" "}
                {money(
                  data.expense /
                    Math.max(
                      1,
                      new Set(
                        data.entries
                          .filter((x) => x.kind === "expense")
                          .map((x) => x.day),
                      ).size,
                    ),
                )}
              </p>
              <p className="sub">
                Days with expenses ·{" "}
                {
                  new Set(
                    data.entries
                      .filter((x) => x.kind === "expense")
                      .map((x) => x.day),
                  ).size
                }
              </p>
              {Object.entries(
                data.entries.reduce((days, x) => {
                  if (x.kind === "expense")
                    days[x.day] = (days[x.day] || 0) + x.amount;
                  return days;
                }, {}),
              ).map(([day, total]) => (
                <p key={day} className="item">
                  {day} · {money(total)}
                </p>
              ))}
              {!data.expense && <p>No expenses recorded.</p>}
            </Card>
            <Card title="Download monthly report">
              <p className="mb-4">
                Export {data.entries.length} transactions for {month}.
              </p>
              <p className="mb-4">
                Income {money(data.income)} · Expenses {money(data.expense)} ·
                Balance {money(data.balance)}
              </p>
              <div className="row no-print">
                <button className="quiet" onClick={() => window.print()}>
                  Print summary
                </button>
                {["pdf", "csv"].map((fmt) => (
                  <button
                    key={fmt}
                    onClick={() =>
                      run(async () => {
                        const res = await fetch("/api/report/" + fmt + query, {
                          cache: "no-store",
                        });
                        if (
                          !res.ok ||
                          !res.headers
                            .get("content-type")
                            ?.includes(
                              fmt === "pdf" ? "application/pdf" : "text/csv",
                            )
                        )
                          throw Object.assign(
                            new Error(
                              "Report unavailable. Refresh and try again.",
                            ),
                            { status: res.status },
                          );
                        const url = URL.createObjectURL(await res.blob());
                        const link = document.createElement("a");
                        link.href = url;
                        link.download = "FinTrack-" + month + "." + fmt;
                        link.click();
                        setTimeout(() => URL.revokeObjectURL(url), 30000);
                      })
                    }
                  >
                    Download {fmt.toUpperCase()}
                  </button>
                ))}
              </div>
            </Card>
          </>
        )}
      </fieldset>
    </main>
  );
}
