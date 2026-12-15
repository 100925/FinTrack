"""Regression tests for FinTrack; use a disposable in-memory database."""

import io
import os
import unittest
from datetime import date, timedelta
from types import SimpleNamespace
from unittest.mock import patch

os.environ["SECRET_KEY"] = "regression-only-test-secret"
os.environ["DATABASE_URL"] = "sqlite://"
from app import app, db
from models import Base, User, Rule, Entry
from domain import (
    cents,
    next_month,
    receipt_total,
    summary,
    parse_day,
    csv_cell,
    decimal_amount,
)
from sqlalchemy import inspect, select

HEADERS = {"X-FinTrack": "1"}


class DomainRegressionTests(unittest.TestCase):

    def test_reject_ambiguous_digit_separators(self):
        for value in ("1__0", "_5", "2_.50", "10_"):
            with self.subTest(value=value), self.assertRaises(ValueError):
                cents(value)

    def test_summary_negative_balance(self):
        rows = [SimpleNamespace(kind="expense", amount=99, category="Food")]
        self.assertEqual(summary(rows)["balance"], -99)

    def test_summary_income_excluded_from_spending(self):
        rows = [SimpleNamespace(kind="income", amount=100, category="Salary")]
        self.assertEqual(summary(rows)["categories"], {})

    def test_summary_groups_same_category(self):
        rows = [
            SimpleNamespace(kind="expense", amount=3, category="Food"),
            SimpleNamespace(kind="expense", amount=7, category="Food"),
        ]
        self.assertEqual(summary(rows)["categories"], {"Food": 10})

    def test_summary_empty_ledger(self):
        self.assertEqual(
            summary([]), dict(income=0, expense=0, balance=0, categories={})
        )

    def test_receipt_without_total_returns_empty(self):
        self.assertEqual(receipt_total("Apple 25.00"), "")

    def test_receipt_last_generic_total(self):
        self.assertEqual(receipt_total("Total 50.00\nTotal 55.00"), "55.00")

    def test_receipt_amount_paid_case_insensitive(self):
        self.assertEqual(receipt_total("aMoUnT pAiD 1,234.50"), "1234.50")

    def test_receipt_prefers_grand_total(self):
        self.assertEqual(receipt_total("Grand Total 55.00\nTotal 3"), "55.00")

    def test_receipt_ignores_subtotal_and_tax(self):
        self.assertEqual(receipt_total("Subtotal 50.00\nTotal tax 5.00"), "")

    def test_csv_normal_text_unchanged(self):
        self.assertEqual(csv_cell("Lunch, tea"), "Lunch, tea")

    def test_csv_tab_prefix_neutralized(self):
        self.assertEqual(csv_cell("\tvalue"), "'\tvalue")

    def test_csv_formula_after_whitespace_neutralized(self):
        self.assertEqual(csv_cell("  @SUM(1)"), "'  @SUM(1)")

    def test_csv_formula_prefix_neutralized(self):
        self.assertEqual(csv_cell("=1+1"), "'=1+1")

    def test_format_grouped_negative_balance(self):
        self.assertEqual(decimal_amount(-123456789, grouped=True), "-1,234,567.89")

    def test_format_large_integer_exactly(self):
        self.assertEqual(decimal_amount(9007199254740993), "90071992547409.93")

    def test_format_negative_subrupee_balance(self):
        self.assertEqual(decimal_amount(-5), "-0.05")

    def test_format_zero_paise(self):
        self.assertEqual(decimal_amount(0), "0.00")

    def test_parse_rejects_nonstring(self):
        with self.assertRaises(ValueError):
            parse_day(None)

    def test_parse_rejects_compact_date(self):
        with self.assertRaises(ValueError):
            parse_day("20250101")

    def test_parse_rejects_iso_week_date(self):
        with self.assertRaises(ValueError):
            parse_day("2025-W01-1")

    def test_parse_rejects_nonleap_day(self):
        with self.assertRaises(ValueError):
            parse_day("2025-02-29")

    def test_parse_leap_day(self):
        self.assertEqual(parse_day("2024-02-29"), date(2024, 2, 29))

    def test_first_day_anchor_stays_first(self):
        self.assertEqual(next_month(date(2025, 6, 1), 1), date(2025, 7, 1))

    def test_april_clamps_day_31(self):
        self.assertEqual(next_month(date(2025, 3, 31), 31), date(2025, 4, 30))

    def test_december_rolls_to_next_year(self):
        self.assertEqual(next_month(date(2025, 12, 15), 15), date(2026, 1, 15))

    def test_nonleap_february_clamps_anchor(self):
        self.assertEqual(next_month(date(2025, 1, 31), 31), date(2025, 2, 28))

    def test_fractional_paise_rejected(self):
        with self.assertRaises(ValueError):
            cents("0.009")

    def test_thousands_separator_not_accepted_as_input(self):
        with self.assertRaises(ValueError):
            cents("1,000.00")

    def test_blank_amount_rejected(self):
        with self.assertRaises(ValueError):
            cents("   ")

    def test_negative_zero_rejected(self):
        with self.assertRaises(ValueError):
            cents("-0.00")

    def test_boolean_is_not_money(self):
        with self.assertRaises(ValueError):
            cents(True)

    def test_reject_exponent_in_currency_input(self):
        with self.assertRaises(ValueError):
            cents("1E+2")

    def test_amount_above_limit_rejected(self):
        with self.assertRaises(ValueError):
            cents("999999999.01")

    def test_largest_supported_amount(self):
        self.assertEqual(cents("999999999"), 99999999900)

    def test_smallest_valid_amount(self):
        self.assertEqual(cents("0.01"), 1)


class ApiRegressionTests(unittest.TestCase):

    def test_budget_update_does_not_duplicate_record(self):
        for amount in (100, 200):
            self.assertEqual(
                self.post(
                    "budgets?month=" + self.month, dict(category="Food", amount=amount)
                ).status_code,
                200,
            )
        rows = self.dash()["budgets"]
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["amount"], 20000)

    def test_recurring_rules_sorted_by_due_date(self):
        for offset in (20, 10):
            due = (date.today() + timedelta(days=offset)).isoformat()
            self.assertEqual(
                self.post(
                    "rules",
                    dict(label=str(offset), category="Food", amount=10, due=due),
                ).status_code,
                200,
            )
        self.assertEqual([r["label"] for r in self.dash()["rules"]], ["10", "20"])

    def test_goal_creation_order(self):
        for label in ("Travel", "Books"):
            self.assertEqual(
                self.post("goals", dict(label=label, amount=100)).status_code, 200
            )
        self.assertEqual(
            [g["label"] for g in self.dash()["goals"]], ["Travel", "Books"]
        )

    def test_budgets_alphabetical_order(self):
        for category in ("Transport", "Food"):
            self.assertEqual(
                self.post(
                    "budgets?month=" + self.month, dict(category=category, amount=100)
                ).status_code,
                200,
            )
        self.assertEqual(
            [b["category"] for b in self.dash()["budgets"]], ["Food", "Transport"]
        )

    def test_gemini_nontext_parts_ignored(self):
        self.assertEqual(self.entry().status_code, 200)
        raw = b'{"candidates":[{"content":{"parts":[{"text":12},{"text":" valid insight "}]}}]}'
        with patch.dict(os.environ, GEMINI_API_KEY="test-only"), patch(
            "app.http.urlopen", return_value=io.BytesIO(raw)
        ):
            self.assertEqual(self.post("insights", {}).json["text"], "valid insight")

    def test_gemini_null_response_handled(self):
        self.assertEqual(self.entry().status_code, 200)
        with patch.dict(os.environ, GEMINI_API_KEY="test-only"), patch(
            "app.http.urlopen", return_value=io.BytesIO(b"null")
        ):
            self.assertEqual(self.post("insights", {}).status_code, 503)

    def test_ocr_failure_exit_code_rejected(self):
        from PIL import Image

        image = io.BytesIO()
        Image.new("RGB", (10, 10)).save(image, format="PNG")
        image.seek(0)
        with patch(
            "app.subprocess.run",
            return_value=SimpleNamespace(returncode=1, stdout=b"Total 5.00"),
        ):
            r = self.client.post(
                "/api/receipt", data={"file": (image, "test.png")}, headers=HEADERS
            )
        self.assertEqual(r.status_code, 422)

    def test_invalid_receipt_image_rejected(self):
        r = self.client.post(
            "/api/receipt",
            data={"file": (io.BytesIO(b"not an image"), "bad.png")},
            headers=HEADERS,
        )
        self.assertEqual(r.status_code, 422)

    def test_empty_receipt_file_rejected(self):
        r = self.client.post(
            "/api/receipt",
            data={"file": (io.BytesIO(b""), "empty.pdf")},
            headers=HEADERS,
        )
        self.assertEqual(r.status_code, 400)

    def test_csv_export_preserves_paise(self):
        self.assertEqual(self.entry(amount="999999999").status_code, 200)
        self.assertIn(
            b"999999999.00", self.client.get("/api/report/csv?month=" + self.month).data
        )

    def test_csv_export_escapes_formula_description(self):
        self.assertEqual(self.entry(label="=1+1").status_code, 200)
        self.assertIn(
            b"'=1+1", self.client.get("/api/report/csv?month=" + self.month).data
        )

    def test_unsupported_report_does_not_post_due_rules(self):
        self.assertEqual(
            self.post(
                "rules",
                dict(label="Rent", category="Housing", amount=100, due=self.day),
            ).status_code,
            200,
        )
        self.assertEqual(self.client.get("/api/report/xml").status_code, 404)
        with db() as s:
            self.assertIsNone(s.scalar(select(Entry)))

    def test_stale_account_session_rejected(self):
        with self.client.session_transaction() as s:
            s["uid"] = 999999
        self.assertEqual(self.client.get("/api/dashboard").status_code, 401)
        with self.client.session_transaction() as s:
            self.assertNotIn("uid", s)

    def test_api_errors_disable_mime_sniffing(self):
        r = self.client.get("/api/report/unknown")
        self.assertEqual(r.headers["X-Content-Type-Options"], "nosniff")

    def test_private_dashboard_no_store(self):
        r = self.client.get("/api/dashboard")
        self.assertTrue(r.cache_control.no_store)

    def test_entry_category_length_limit(self):
        self.assertEqual(self.entry(category="a" * 51).status_code, 400)

    def test_entry_description_length_limit(self):
        self.assertEqual(self.entry(label="a" * 101).status_code, 400)

    def test_entry_trims_and_normalizes_category(self):
        self.assertEqual(self.entry(category="  food  ").status_code, 200)
        self.assertEqual(self.dash()["entries"][0]["category"], "Food")

    def test_entry_rejects_blank_description(self):
        self.assertEqual(self.entry(label="   ").status_code, 400)

    def test_entry_rejects_unknown_kind(self):
        self.assertEqual(self.entry(kind="transfer").status_code, 400)

    def test_entry_rejects_impossible_date(self):
        self.assertEqual(self.entry(day="2025-02-30").status_code, 400)

    def test_entry_rejects_iso_week_date(self):
        self.assertEqual(self.entry(day="2025-W01-1").status_code, 400)

    def test_year_zero_month_rejected(self):
        self.assertEqual(
            self.client.get("/api/dashboard?month=0000-01").status_code, 400
        )

    def test_maximum_month_overflow_rejected(self):
        self.assertEqual(
            self.client.get("/api/dashboard?month=9999-12").status_code, 400
        )

    def test_nonpadded_month_rejected(self):
        self.assertEqual(
            self.client.get("/api/dashboard?month=2025-1").status_code, 400
        )

    def test_invalid_calendar_month_rejected(self):
        self.assertEqual(
            self.client.get("/api/dashboard?month=2025-13").status_code, 400
        )

    def test_rule_rejects_boolean_json(self):
        self.assertEqual(self.post("rules", True).status_code, 400)

    def test_goal_rejects_string_json(self):
        self.assertEqual(self.post("goals", "bad").status_code, 400)

    def test_budget_rejects_array_json(self):
        self.assertEqual(self.post("budgets", []).status_code, 400)

    def test_entry_rejects_scalar_json(self):
        self.assertEqual(self.post("entries", 1).status_code, 400)

    def test_entry_rejects_missing_json(self):
        self.assertEqual(
            self.client.post("/api/entries", headers=HEADERS).status_code, 400
        )

    def test_login_rejects_malformed_json(self):
        r = self.client.post(
            "/api/login", data="{", content_type="application/json", headers=HEADERS
        )
        self.assertEqual(r.status_code, 400)

    def test_register_requires_object_payload(self):
        self.assertEqual(self.post("register", []).status_code, 400)

    def setUp(self):
        self.assertEqual(str(db.kw["bind"].url), "sqlite://")
        self.assertFalse(inspect(db.kw["bind"]).get_table_names())
        Base.metadata.create_all(db.kw["bind"])
        self.addCleanup(Base.metadata.drop_all, db.kw["bind"])
        self.client = app.test_client()
        self.month = date.today().strftime("%Y-%m")
        self.day = self.month + "-01"
        self.credentials = {
            "email": "regression@example.com",
            "password": "Regression123",
        }
        self.assertEqual(self.post("register", self.credentials).status_code, 200)

    def post(self, path, payload):
        return self.client.post("/api/" + path, json=payload, headers=HEADERS)

    def entry(self, **overrides):
        payload = dict(
            kind="expense", day=self.day, category="Food", label="Lunch", amount="12.34"
        )
        payload.update(overrides)
        return self.post("entries", payload)

    def dash(self):
        response = self.client.get("/api/dashboard?month=" + self.month)
        self.assertEqual(response.status_code, 200)
        return response.json
