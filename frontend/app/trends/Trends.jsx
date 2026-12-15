import Daily from "./Daily";
import { useEffect, useState } from "react";
import { api } from "../api";
import { money } from "../currency";
import { monthName, rate, extremeMonth, spendingShare } from "./analysis.mjs";
import Monthly from "./Monthly";
import Categories from "./Categories";
import "./trends.css";

function Overview({ report }) {
  const { summary, months } = report;
  const peak = extremeMonth(months, "expense", "max");
  const lowest = extremeMonth(months, "net", "min");
  return (
    <>
      <div className="trend-totals">
        <div>
          <span>Net cash flow</span>
          <strong>{money(summary.net)}</strong>
          <small>{summary.negative_months} months below zero</small>
        </div>
        <div>
          <span>Income</span>
          <strong>{money(summary.income)}</strong>
          <small>{summary.active_months} months with activity</small>
        </div>
        <div>
          <span>Expenses</span>
          <strong>{money(summary.expense)}</strong>
          <small>{summary.transactions} total transactions</small>
        </div>
        <div>
          <span>Savings rate</span>
          <strong>{rate(summary.savings_rate)}</strong>
          <small>
            {summary.income ? "Net cash flow ÷ income" : "No income recorded"}
          </small>
        </div>
      </div>
      {peak && (
        <section className="card">
          <h2>Spending highlights</h2>
          <dl className="trend-facts">
            {peak.expense > 0 && (
              <div>
                <dt>Highest expenses</dt>
                <dd>
                  {monthName(peak.month)} · {money(peak.expense)}
                </dd>
              </div>
            )}
            <div>
              <dt>Lowest net cash flow</dt>
              <dd>
                {monthName(lowest.month)} · {money(lowest.net)}
              </dd>
            </div>
            <div>
              <dt>Recurring payments</dt>
              <dd>
                {money(summary.recurring)}
                {summary.expense > 0 &&
                  " · " +
                    rate(spendingShare(summary.recurring, summary.expense)) +
                    " of expenses"}
              </dd>
            </div>
            <div>
              <dt>Spending without a budget</dt>
              <dd>{money(summary.unplanned)}</dd>
            </div>
            <div>
              <dt>Spending above category limits</dt>
              <dd>{money(summary.over_limit)}</dd>
            </div>
          </dl>
          <p className="sub">
            Highlights compare months with transactions. Unused limits in one
            category do not reduce overspending in another.
          </p>
        </section>
      )}
    </>
  );
}

function Exports({ report, query }) {
  const [pending, setPending] = useState("");
  const [message, setMessage] = useState("");
  const [failure, setFailure] = useState("");
  async function download(kind) {
    setPending(kind);
    setMessage("");
    setFailure("");
    try {
      const response = await fetch("/api/trends?" + query + "&export=" + kind, {
        cache: "no-store",
        signal: AbortSignal.timeout(30000),
      });
      if (response.status === 401)
        throw new Error("Your session expired. Please sign in again.");
      if (
        !response.ok ||
        !response.headers.get("content-type")?.startsWith("text/csv")
      )
        throw new Error("Could not download this report. Refresh and retry.");
      const url = URL.createObjectURL(await response.blob());
      try {
        const a = document.createElement("a");
        a.href = url;
        a.download =
          ["FinTrack", kind, report.start, report.end].join("-") + ".csv";
        document.body.append(a);
        a.click();
        a.remove();
        setMessage("Download started.");
      } finally {
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch (e) {
      setFailure(e.message);
    } finally {
      setPending("");
    }
  }
  return (
    <section className="card no-print">
      <h2>Export trends</h2>
      <p>
        Downloads include the full period, regardless of category filters.
        Amounts are in rupees. Blank percentages indicate that a rate could not
        be calculated.
      </p>
      <div className="row">
        {["months", "categories"].map((kind) => (
          <button
            key={kind}
            disabled={!!pending}
            onClick={() => download(kind)}
          >
            {pending === kind
              ? "Preparing…"
              : kind === "months"
                ? "Download monthly CSV"
                : "Download category CSV"}
          </button>
        ))}
      </div>
      <p role="status">{message}</p>
      {failure && <p role="alert">{failure}</p>}
    </section>
  );
}

export default function Trends({ month, openMonth }) {
  const [span, setSpan] = useState("6");
  const [revision, refresh] = useState(0);
  const [result, setResult] = useState(null);
  const query = new URLSearchParams({ month, span }).toString();
  const key = query + "#" + revision;
  const current = result?.key === key ? result : null;
  useEffect(() => {
    let active = true;
    api("trends?" + query)
      .then((report) => {
        if (active) setResult({ key, report });
      })
      .catch((error) => {
        if (active) setResult({ key, error: error.message });
      });
    return () => {
      active = false;
    };
  }, [key, query]);
  const report = current?.report;
  return (
    <div className="trends">
      <div className="trend-heading">
        <div>
          <h2>
            {report
              ? monthName(report.start) + " – " + monthName(report.end)
              : "Cash flow history"}
          </h2>
          <p className="sub">
            Includes recorded transactions through the selected month. The
            current month may be incomplete.
          </p>
        </div>
        <label>
          Period length
          <select value={span} onChange={(e) => setSpan(e.target.value)}>
            {["3", "6", "12"].map((n) => (
              <option key={n} value={n}>
                {n} months
              </option>
            ))}
          </select>
        </label>
      </div>
      {!current && <p role="status">Loading cash flow…</p>}
      {current?.error && (
        <div role="alert" className="msg">
          {current.error}{" "}
          <button onClick={() => refresh((v) => v + 1)}>Retry report</button>
        </div>
      )}
      {report && (
        <div key={key}>
          {!report.summary.transactions && (
            <p className="msg">
              No transactions in this period. Choose a different month or add an
              entry under Transactions.
            </p>
          )}
          <Overview report={report} />
          <Monthly months={report.months} openMonth={openMonth} />
          <Categories report={report} />
          <Daily days={report.days} months={report.months} />
          <Exports report={report} query={query} />
        </div>
      )}
    </div>
  );
}
