"use client";
import { useEffect, useRef, useState } from "react";
import { Chart as ChartJS, ArcElement, Tooltip, Legend } from "chart.js";
import { Doughnut } from "react-chartjs-2";
ChartJS.register(ArcElement, Tooltip, Legend);
const today = new Date();
const localDay = [
  today.getFullYear(),
  String(today.getMonth() + 1).padStart(2, "0"),
  String(today.getDate()).padStart(2, "0"),
].join("-");
const money = (value) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(
    value / 100,
  );
const tabs = ["Overview", "Transactions", "Plans", "Reports"];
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
async function api(path, method = "GET", body) {
  const upload = body instanceof FormData;
  const res = await fetch("/api/" + path, {
    method,
    cache: "no-store",
    headers: {
      "X-FinTrack": "1",
      ...(!upload && body ? { "Content-Type": "application/json" } : {}),
    },
    body: upload ? body : JSON.stringify(body),
  });
  const data = await res
    .json()
    .catch(() => ({ error: "Could not reach the Flask API." }));
  if (!res.ok || data.error)
    throw Object.assign(new Error(data.error || "Request failed."), {
      status: res.status,
    });
  return data;
}
function Input({ title, name, ...rest }) {
  return (
    <label>
      {title}
      <input name={name} required {...rest} />
    </label>
  );
}
function Amount({ title = "Amount (₹)", ...props }) {
  return (
    <Input
      title={title}
      name="amount"
      type="number"
      min=".01"
      step=".01"
      max="999999999"
      {...props}
    />
  );
}
function Category({ value }) {
  return (
    <Input
      title="Category"
      name="category"
      maxLength={50}
      list="category-options"
      defaultValue={value || "Food"}
    />
  );
}
function Card({ title, children }) {
  return (
    <section className="card">
      <h2>{title}</h2>
      {children}
    </section>
  );
}
function Auth({ done }) {
  const [register, setRegister] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api(
        register ? "register" : "login",
        "POST",
        Object.fromEntries(new FormData(e.target)),
      );
      done();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="auth">
      <div className="brand">
        <i />
        FinTrack
      </div>
      <h1>{register ? "Create your account" : "Welcome back"}</h1>
      <div className="card">
        <form onSubmit={submit}>
          <Input title="Email" name="email" type="email" maxLength={254} autoComplete="email" />
          <Input
            title="Password"
            name="password"
            type="password"
            minLength={register ? 10 : 1}
            maxLength={128}
            autoComplete={register ? "new-password" : "current-password"}
          />
          {register && <p className="sub">Use at least 10 characters.</p>}
          <button disabled={busy}>
            {busy ? "Please wait…" : register ? "Create account" : "Sign in"}
          </button>
        </form>
        <button
          className="quiet"
          onClick={() => {
            setRegister(!register);
            setError("");
          }}
        >
          {register ? "Sign in instead" : "Create an account"}
        </button>
        {error && (
          <p role="alert" className="msg">
            {error}
          </p>
        )}
      </div>
    </main>
  );
}
export default function Home() {
  const [month, setMonth] = useState(localDay.slice(0, 7)),
    [tab, setTab] = useState("Overview");
  const [data, setData] = useState(null),
    [guest, setGuest] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [kindFilter, setKindFilter] = useState("");
  const [sortOrder, setSortOrder] = useState("newest");
  const [filter, setFilter] = useState(""),
    [edit, setEdit] = useState(null),
    [receipt, setReceipt] = useState(null),
    [insight, setInsight] = useState("");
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
        } else setError(e.message);
      }
    }
  }
  useEffect(() => {
    setData(null);
    setError("");
    setFilter("");
    setSearch("");
    setKindFilter("");
    setSortOrder("newest");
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
  function remove(path) {
    if (window.confirm("Delete this record?"))
      run(async () => {
        await api(path, "DELETE");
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
          setTab("Overview");
          load();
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
    cats = Object.keys(data.categories).sort((a, b) => data.categories[b] - data.categories[a] || a.localeCompare(b));
  const visibleEntries = data.entries.filter((x) => {
    const term = search.trim().toLowerCase();
    return (!kindFilter || x.kind === kindFilter) && (!filter || x.category === filter) &&
      (!term || `${x.label} ${x.category}`.toLowerCase().includes(term));
  }).sort((a, b) => {
    if (sortOrder === "amount-desc") return b.amount - a.amount || b.id - a.id;
    if (sortOrder === "amount-asc") return a.amount - b.amount || b.id - a.id;
    if (sortOrder === "oldest") return a.day.localeCompare(b.day) || a.id - b.id;
    return b.day.localeCompare(a.day) || b.id - a.id;
  });
  const changeMonth = (e) => {
    if (e.target.value) setMonth(e.target.value);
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
                revision.current++;
                setData(null);
                setSearch("");
                setKindFilter("");
                setFilter("");
                setSortOrder("newest");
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
            aria-current={tab === t ? "page" : undefined}
            onClick={() => setTab(t)}
          >
            {t}
          </button>
        ))}
      </nav>
      <div className="row justify-between">
        <h1>{tab === "Overview" ? "Monthly overview" : tab}</h1>
        <Input
          title="Report month"
          type="month"
          value={month}
          disabled={busy}
          onChange={changeMonth}
        />
      </div>
      {error && (
        <p role="alert" className="msg">
          {error}
        </p>
      )}
      <datalist id="category-options">
        {names.map((c) => (
          <option key={c}>{c}</option>
        ))}
      </datalist>
      <fieldset disabled={busy}>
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
                      <progress
                        aria-label={`${b.category} budget usage`}
                        value={Math.min(b.spent, b.amount)}
                        max={b.amount}
                      />
                    </div>
                  ))
                ) : (
                  <p>Set a monthly category limit under Plans.</p>
                )}
              </Card>
            </div>
            <Card title="Spending insights">
              <p className="sub mb-3">
                Generate a summary with Gemini using this month’s totals and
                category names.
              </p>
              <button
                onClick={() =>
                  run(async () =>
                    setInsight((await api("insights" + query, "POST")).text),
                  )
                }
              >
                Generate insights
              </button>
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
                  const file = new FormData(e.currentTarget);
                  run(async () => {
                    setReceipt(await api("receipt", "POST", file));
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
                  title="Date"
                  type="date"
                  name="day"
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
              <label>
                Search transactions
                <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
              </label>
              <label>
                Filter by type
                <select value={kindFilter} onChange={(e) => setKindFilter(e.target.value)}>
                  <option value="">All types</option>
                  <option value="income">Income</option>
                  <option value="expense">Expense</option>
                </select>
              </label>
              <label>
                Filter by category
                <select
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                >
                  <option value="">All categories</option>
                  {[...new Set(data.entries.map((x) => x.category))].map(
                    (x) => (
                      <option key={x}>{x}</option>
                    ),
                  )}
                </select>
              </label>
              <label>
                Sort transactions
                <select value={sortOrder} onChange={(e) => setSortOrder(e.target.value)}>
                  <option value="newest">Newest first</option>
                  <option value="oldest">Oldest first</option>
                  <option value="amount-desc">Highest amount</option>
                  <option value="amount-asc">Lowest amount</option>
                </select>
              </label>
              <button type="button" className="quiet" onClick={() => { setSortOrder("newest"); setSearch(""); setKindFilter(""); setFilter(""); }}>
                Clear filters
              </button>
              <p role="status" className="sub">Showing {visibleEntries.length} of {data.entries.length} transactions.</p>
              <div className="scroll">
                <table>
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
                        <th key={x}>{x}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {visibleEntries.map((x) => (
                        <tr key={x.id}>
                          <td>{x.day}</td>
                          <td>{x.label}</td>
                          <td>{x.category}</td>
                          <td>{x.kind}</td>
                          <td>{money(x.amount)}</td>
                          <td>
                            <div className="row">
                              <button
                                className="quiet"
                                onClick={() => {
                                  setEdit(x);
                                  setReceipt(null);
                                }}
                              >
                                Edit
                              </button>
                              <button
                                className="quiet"
                                onClick={() => remove("entries/" + x.id)}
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
              {!visibleEntries.length && (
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
              {data.budgets.map((b) => (
                <div className="item row" key={b.id}>
                  {b.category} · {money(b.spent)} / {money(b.amount)} ·{" "}
                  {b.alert}
                  <button
                    className="quiet"
                    onClick={() => remove("budgets/" + b.id)}
                  >
                    Remove
                  </button>
                </div>
              ))}
            </Card>
            <Card title="Savings goals">
              <form onSubmit={save("goals")}>
                <Input title="Goal name" name="label" maxLength={100} />
                <Amount title="Target (₹)" />
                <button>Create goal</button>
              </form>
              {data.goals.map((x) => (
                <div className="item" key={x.id}>
                  <strong>{x.label}</strong> · {money(x.saved)} /{" "}
                  {money(x.amount)}
                  <progress
                    aria-label={`${x.label} savings progress`}
                    value={Math.min(x.saved, x.amount)}
                    max={x.amount}
                  />
                  <form onSubmit={save("goals/" + x.id + "/deposit")}>
                    <Amount title="Contribution (₹)" />
                    <button>Add savings</button>
                    <button
                      type="button"
                      className="quiet"
                      onClick={() => remove("goals/" + x.id)}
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
              {data.rules.map((x) => (
                <div key={x.id} className="item row">
                  {x.label} · {x.category} · {money(x.amount)} · Next {x.due}
                  <button
                    className="quiet"
                    onClick={() => remove("rules/" + x.id)}
                  >
                    Stop rule
                  </button>
                </div>
              ))}
            </Card>
          </>
        )}
        {tab === "Reports" && (
          <Card title="Download monthly report">
            <p className="mb-4">
              Export {data.entries.length} transactions for {month}.
            </p>
            <div className="row">
              {["pdf", "csv"].map((fmt) => (
                <a
                  key={fmt}
                  className="action"
                  href={"/api/report/" + fmt + query}
                  download
                >
                  Download {fmt.toUpperCase()}
                </a>
              ))}
            </div>
          </Card>
        )}
      </fieldset>
    </main>
  );
}
