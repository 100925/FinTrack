"""Test account-scoped reporting through the HTTP interface."""

import os
import csv
import io
import unittest
from datetime import date
from sqlalchemy import inspect, select

os.environ["DATABASE_URL"] = "sqlite://"
os.environ["SECRET_KEY"] = "test-only-trends-session"
from app import app, db
from models import Base, User, Entry, Budget, Rule
from trends import percent, month_keys


class WindowTests(unittest.TestCase):
    def test_roll_over_year(self):
        self.assertEqual(
            month_keys(date(2024, 1, 1), "3"), ["2023-11", "2023-12", "2024-01"]
        )

    def test_earliest_supported_month(self):
        self.assertEqual(month_keys(date.min, "12"), ["0001-01"])

    def test_six_month_window(self):
        months = month_keys(date(2024, 4, 1), "6")
        self.assertEqual(months[0], "2023-11")
        self.assertEqual(months[-1], "2024-04")
        self.assertEqual(len(months), 6)

    def test_undefined_and_negative_percentages(self):
        self.assertIsNone(percent(20, 0))
        self.assertEqual(percent(-1, 3), -33.3)
        self.assertEqual(percent(0, 100), 0)
        self.assertEqual(percent(1, 16), 6.3)
        self.assertEqual(percent(-1, 16), -6.3)


class TrendTests(unittest.TestCase):
    def setUp(self):
        engine = db.kw["bind"]
        self.assertFalse(
            inspect(engine).get_table_names(), "Use an empty test database"
        )
        Base.metadata.create_all(engine)
        self.addCleanup(Base.metadata.drop_all, engine)
        self.client = app.test_client()
        with db() as connection:
            connection.add_all(
                [
                    User(id=i, email=f"demo{i}@example.com", password="unused")
                    for i in (1, 2)
                ]
            )
            connection.commit()
        self.sign_in(1)

    def sign_in(self, user):
        with self.client.session_transaction() as session:
            session["uid"] = user

    def insert(self, *records):
        with db() as connection:
            connection.add_all(records)
            connection.commit()

    def entry(
        self, day, amount, category="Food", kind="expense", owner=1, occurrence=None
    ):
        return Entry(
            owner=owner,
            day=date.fromisoformat(day),
            label="Private description",
            amount=amount,
            category=category,
            kind=kind,
            occurrence=occurrence,
        )

    def budget(self, category, amount, month="2024-02", owner=1):
        return Budget(owner=owner, category=category, amount=amount, month=month)

    def request(self, **params):
        return self.client.get(
            "/api/trends", query_string={"month": "2024-02", "span": "3", **params}
        )

    def report(self, **params):
        response = self.request(**params)
        self.assertEqual(response.status_code, 200, response.data)
        return response.get_json()

    def download(self, kind):
        response = self.request(export=kind)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.mimetype, "text/csv")
        self.assertTrue(response.cache_control.no_store)
        self.assertIn(
            f"FinTrack-{kind}-2023-12-2024-02.csv",
            response.headers["Content-Disposition"],
        )
        data = response.data.decode("utf-8-sig")
        self.assertNotIn("Private description", data)
        return list(csv.reader(io.StringIO(data)))

    def test_expired_session_blocks_reports_and_downloads(self):
        self.sign_in(999)
        for options in [{}, {"export": "months"}, {"export": "categories"}]:
            with self.subTest(options=options):
                self.assertEqual(self.request(**options).status_code, 401)

    def test_unsupported_requests(self):
        for options in [
            {"month": "2024-13"},
            {"month": "2024-2"},
            {"month": "9999-12"},
            {"span": "0"},
            {"span": "24"},
            {"span": "6.0"},
            {"export": "pdf"},
        ]:
            with self.subTest(options=options):
                response = self.request(**options)
                self.assertEqual(response.status_code, 400)
                self.assertIn("error", response.json)

    def test_no_activity_is_distinct_from_break_even(self):
        empty = self.report()
        self.assertEqual(empty["summary"]["active_months"], 0)
        self.assertIsNone(empty["summary"]["savings_rate"])
        self.assertEqual(empty["categories"], [])
        self.insert(
            self.entry("2024-02-04", 20), self.entry("2024-02-05", 20, kind="income")
        )
        summary = self.report()["summary"]
        self.assertEqual(summary["active_months"], 1)
        self.assertEqual(summary["savings_rate"], 0)
        self.assertEqual(summary["negative_months"], 0)

    def test_leap_day_and_year_boundaries(self):
        self.insert(
            self.entry("2023-11-30", 5),
            self.entry("2023-12-01", 10),
            self.entry("2024-02-29", 20),
            self.entry("2024-03-01", 40),
        )
        data = self.report()
        self.assertEqual([row["expense"] for row in data["months"]], [10, 0, 20])
        self.assertEqual(data["summary"]["expense"], 30)
        self.assertEqual(data["summary"]["negative_months"], 2)
        self.assertEqual(data["categories"][0]["active_months"], 2)

    def test_owner_isolation_across_budgets_and_expenses(self):
        self.insert(
            self.entry("2024-02-01", 320),
            self.entry("2024-02-01", 840, "Other", owner=2),
            self.budget("Private", 1000, owner=2),
        )
        data = self.report()
        self.assertEqual(data["summary"]["expense"], 320)
        self.assertEqual([r["name"] for r in data["categories"]], ["Food"])
        self.assertNotIn("Other", str(self.download("categories")))
        self.sign_in(2)
        second = self.report()
        self.assertEqual(second["summary"]["expense"], 840)
        self.assertEqual(second["months"][-1]["budget"], 1000)
        self.assertNotIn("Food", str(second))

    def test_savings_rate_uses_combined_income(self):
        self.insert(
            self.entry("2024-01-10", 1000, kind="income"),
            self.entry("2024-02-01", 3000, kind="income"),
            self.entry("2024-02-02", 2000),
        )
        data = self.report()
        self.assertEqual(data["summary"]["savings_rate"], 50)
        self.assertEqual(data["months"][-1]["savings_rate"], 33.3)
        self.assertEqual(data["categories"][0]["total"], 2000)

    def test_unused_limit_cannot_offset_another_category(self):
        self.insert(
            self.entry("2024-02-02", 1300),
            self.entry("2024-02-03", 100, "Taxi"),
            self.budget("Food", 1000),
            self.budget("Books", 5000),
        )
        data = self.report()
        month = data["months"][-1]
        self.assertEqual(month["planned_spending"], 1300)
        self.assertEqual(month["unplanned"], 100)
        self.assertEqual(month["over_count"], 1)
        self.assertEqual(month["over_limit"], 300)
        categories = {row["name"]: row for row in data["categories"]}
        self.assertEqual(categories["Food"]["over_months"], 1)
        self.assertEqual(categories["Books"]["series"][-1]["remaining"], 5000)
        self.assertIsNone(categories["Taxi"]["series"][-1]["remaining"])

    def test_no_budget_carryover_between_months(self):
        self.insert(self.entry("2024-02-02", 500), self.budget("Food", 500, "2024-01"))
        series = self.report()["categories"][0]["series"]
        self.assertEqual(series[1]["used"], 0)
        self.assertIsNone(series[2]["used"])
        self.assertEqual(self.report()["summary"]["unplanned"], 500)

    def test_pending_rules_are_not_posted_by_reporting(self):
        self.insert(
            Rule(
                owner=1,
                category="Rent",
                amount=100,
                label="Due",
                due=date(2024, 1, 1),
                anchor=1,
            )
        )
        self.assertEqual(self.report()["summary"]["transactions"], 0)
        self.download("months")
        with db() as connection:
            self.assertIsNone(connection.scalar(select(Entry)))
            self.assertEqual(connection.scalar(select(Rule)).due, date(2024, 1, 1))

    def test_recurring_is_a_subset_of_expenses(self):
        self.insert(
            self.entry("2024-02-01", 100, occurrence=9), self.entry("2024-02-03", 230)
        )
        summary = self.report()["summary"]
        self.assertEqual(summary["expense"], 330)
        self.assertEqual(summary["recurring"], 100)
        self.assertEqual(summary["net"], -330)

    def test_month_export_preserves_paise_and_blank_rates(self):
        self.insert(self.entry("2024-02-29", 12345))
        rows = self.download("months")
        self.assertEqual(len(rows), 4)
        self.assertEqual(rows[-1][:4], ["2024-02", "0.00", "123.45", "-123.45"])
        self.assertEqual(rows[-1][-2:], ["", "1"])

    def test_category_export_handles_formula_prefix_and_commas(self):
        self.insert(
            self.entry("2024-02-10", 23, "=SUM(1,2)"), self.budget("=SUM(1,2)", 20)
        )
        rows = self.download("categories")
        self.assertEqual(
            rows[-1], ["2024-02", "'=SUM(1,2)", "0.23", "0.20", "-0.03", "115.0"]
        )
        self.assertEqual(rows[1][3:], ["", "", ""])

    def test_end_of_supported_calendar(self):
        self.insert(self.entry("9999-11-30", 1))
        data = self.report(month="9999-11", span="12")
        self.assertEqual(data["start"], "9998-12")
        self.assertEqual(data["summary"]["expense"], 1)

    def test_daily_activity_excludes_other_accounts_and_empty_days(self):
        self.insert(
            self.entry("2024-02-29", 230),
            self.entry("2024-02-01", 450),
            self.entry("2024-02-29", 150, kind="income"),
            self.entry("2024-02-29", 7),
            self.entry("2024-02-20", 99, owner=2),
        )
        report = self.report()
        self.assertEqual(
            report["days"],
            [
                {"day": "2024-02-01", "income": 0, "expense": 450, "count": 1},
                {"day": "2024-02-29", "income": 150, "expense": 237, "count": 3},
            ],
        )
        for metric in ["income", "expense"]:
            self.assertEqual(
                sum(day[metric] for day in report["days"]),
                report["summary"][metric],
            )
