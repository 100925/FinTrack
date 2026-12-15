"""Read-only monthly cash flow and category comparisons, in integer paise."""

import csv
import io
from collections import defaultdict
from datetime import date
from sqlalchemy import select
from domain import csv_cell, decimal_amount, next_month
from models import Entry, Budget


def month_keys(end, span):
    if span not in ("3", "6", "12"):
        raise ValueError("Select 3, 6 or 12 months.")
    last = (end.year - 1) * 12 + end.month - 1
    first = max(0, last - int(span) + 1)
    return [f"{i // 12 + 1:04d}-{i % 12 + 1:02d}" for i in range(first, last + 1)]


def percent(part, total):
    if not total:
        return None
    # Round halves away from zero. Negative savings are meaningful.
    tenths = (abs(part) * 1000 + total // 2) // total
    return (-tenths if part < 0 else tenths) / 10


def empty_month(key):
    return {
        "month": key,
        "income": 0,
        "expense": 0,
        "transactions": 0,
        "recurring": 0,
        "income_count": 0,
        "expense_count": 0,
    }


def finish_month(row, spending, limits):
    row["net"] = row["income"] - row["expense"]
    row["savings_rate"] = percent(row["net"], row["income"])
    row["budget"] = sum(limits.values())
    row["planned_spending"] = sum(spending.get(category, 0) for category in limits)
    row["unplanned"] = row["expense"] - row["planned_spending"]
    row["over_limit"] = sum(
        max(0, spending.get(category, 0) - cap) for category, cap in limits.items()
    )
    row["over_count"] = sum(
        spending.get(category, 0) > cap for category, cap in limits.items()
    )


def category_history(keys, spending, limits):
    names = set()
    for key in keys:
        names.update(spending[key])
        names.update(limits[key])
    rows = []
    for name in sorted(names, key=lambda s: (s.casefold(), s)):
        series = []
        for key in keys:
            amount = spending[key].get(name, 0)
            cap = limits[key].get(name)
            series.append(
                {
                    "month": key,
                    "amount": amount,
                    "limit": cap,
                    "remaining": None if cap is None else cap - amount,
                    "used": percent(amount, cap),
                }
            )
        rows.append(
            {
                "name": name,
                "series": series,
                "total": sum(point["amount"] for point in series),
                "active_months": sum(point["amount"] > 0 for point in series),
                "over_months": sum(
                    point["remaining"] is not None and point["remaining"] < 0
                    for point in series
                ),
            }
        )
    return sorted(rows, key=lambda row: -row["total"])


def overview(months):
    income = sum(row["income"] for row in months)
    expense = sum(row["expense"] for row in months)
    return {
        "income": income,
        "expense": expense,
        "net": income - expense,
        "savings_rate": percent(income - expense, income),
        "active_months": sum(row["transactions"] > 0 for row in months),
        "negative_months": sum(row["net"] < 0 for row in months),
        "transactions": sum(row["transactions"] for row in months),
        "recurring": sum(row["recurring"] for row in months),
        "unplanned": sum(row["unplanned"] for row in months),
        "over_limit": sum(row["over_limit"] for row in months),
    }


def build_report(database, owner, end, span):
    keys = month_keys(end, span)
    first = date.fromisoformat(keys[0] + "-01")
    after = next_month(end, 1)
    rows = {key: empty_month(key) for key in keys}
    daily = {}
    spending = defaultdict(lambda: defaultdict(int))
    limits = defaultdict(dict)
    entries = (
        select(Entry.day, Entry.kind, Entry.category, Entry.amount, Entry.occurrence)
        .where(Entry.owner == owner, Entry.day >= first, Entry.day < after)
        .execution_options(yield_per=500)
    )
    for day, kind, category, amount, occurrence in database.execute(entries):
        key = day.isoformat()[:7]
        activity = daily.setdefault(
            day.isoformat(),
            {"day": day.isoformat(), "income": 0, "expense": 0, "count": 0},
        )
        activity[kind] += amount
        activity["count"] += 1
        row = rows[key]
        row["transactions"] += 1
        row[kind] += amount
        row[kind + "_count"] += 1
        if kind == "expense":
            spending[key][category] += amount
            if occurrence is not None:
                row["recurring"] += amount
    budgets = select(Budget.month, Budget.category, Budget.amount).where(
        Budget.owner == owner, Budget.month >= keys[0], Budget.month <= keys[-1]
    )
    for month, category, amount in database.execute(budgets):
        limits[month][category] = amount
    for key, row in rows.items():
        finish_month(row, spending[key], limits[key])
    months = list(rows.values())
    return {
        "start": keys[0],
        "end": keys[-1],
        "months": months,
        "days": [daily[key] for key in sorted(daily)],
        "categories": category_history(keys, spending, limits),
        "summary": overview(months),
    }


def export_report(report, kind):
    output = io.StringIO(newline="")
    writer = csv.writer(output)
    if kind == "months":
        writer.writerow(
            [
                "Month",
                "Income (INR)",
                "Expenses (INR)",
                "Net (INR)",
                "Recurring (INR)",
                "Outside budgets (INR)",
                "Over limit (INR)",
                "Savings rate (%)",
                "Transactions",
            ]
        )
        for row in report["months"]:
            writer.writerow(
                [
                    row["month"],
                    decimal_amount(row["income"]),
                    decimal_amount(row["expense"]),
                    decimal_amount(row["net"]),
                    decimal_amount(row["recurring"]),
                    decimal_amount(row["unplanned"]),
                    decimal_amount(row["over_limit"]),
                    row["savings_rate"],
                    row["transactions"],
                ]
            )
    elif kind == "categories":
        writer.writerow(
            [
                "Month",
                "Category",
                "Expenses (INR)",
                "Limit (INR)",
                "Remaining (INR)",
                "Used (%)",
            ]
        )
        for category in report["categories"]:
            for point in category["series"]:
                writer.writerow(
                    [
                        point["month"],
                        csv_cell(category["name"]),
                        decimal_amount(point["amount"]),
                        (
                            decimal_amount(point["limit"])
                            if point["limit"] is not None
                            else ""
                        ),
                        (
                            decimal_amount(point["remaining"])
                            if point["remaining"] is not None
                            else ""
                        ),
                        point["used"],
                    ]
                )
    else:
        raise ValueError("Unknown trend export.")
    return output.getvalue().encode("utf-8-sig")
