"""Use a disposable database. Default is a fresh SQLite database in memory."""

import io
import os
import unittest
from datetime import date
from unittest.mock import patch
from reportlab.pdfgen.canvas import Canvas

os.environ["SECRET_KEY"] = "integration-only-secret-for-tests"
os.environ["DATABASE_URL"] = os.environ.get("FINTRACK_TEST_DB", "sqlite://")
from app import app, db
from models import Base
from domain import cents, next_month

HEADERS = {"X-FinTrack": "1"}


class FinanceTests(unittest.TestCase):
    def setUp(self):
        # Only touch tables in a fresh, empty test database.
        from sqlalchemy import inspect

        self.assertFalse(
            inspect(db.kw["bind"]).get_table_names(),
            "Use a dedicated empty test database.",
        )
        Base.metadata.create_all(db.kw["bind"])
        self.addCleanup(Base.metadata.drop_all, db.kw["bind"])
        self.client = app.test_client()
        self.month = date.today().strftime("%Y-%m")
        self.day = self.month + "-01"
        self.credentials = dict(email="demo@example.com", password="OnlyForTests123")
        self.post("/register", self.credentials)

    def post(self, path, body):
        res = self.client.post("/api" + path, json=body, headers=HEADERS)
        self.assertEqual(res.status_code, 200, res.data)
        return res.get_json()

    def dash(self):
        return self.client.get("/api/dashboard?month=" + self.month).get_json()

    def entry(self, amount=125):
        return self.post(
            "/entries",
            dict(
                kind="expense",
                day=self.day,
                category="Food",
                label="Lunch",
                amount=amount,
            ),
        )["id"]

    def test_auth_and_account_isolation(self):
        key = self.entry()
        self.post("/logout", {})
        self.assertEqual(self.client.get("/api/dashboard").status_code, 401)
        self.post("/login", self.credentials)
        self.assertEqual(len(self.dash()["entries"]), 1)
        self.post(
            "/register", dict(email="second@example.com", password="Different123")
        )
        self.assertEqual(self.dash()["entries"], [])
        self.assertEqual(
            self.client.delete(f"/api/entries/{key}", headers=HEADERS).status_code, 404
        )
        self.assertEqual(self.client.post("/api/logout").status_code, 403)

    def test_register_rejects_duplicate_and_short_password(self):
        self.assertEqual(
            self.client.post(
                "/api/register", json=self.credentials, headers=HEADERS
            ).status_code,
            409,
        )
        self.assertEqual(
            self.client.post(
                "/api/register",
                json=dict(email="a@example.com", password="tiny"),
                headers=HEADERS,
            ).status_code,
            400,
        )

    def test_ledger_budget_and_goal(self):
        key = self.entry()
        self.post(
            "/entries",
            dict(
                kind="income",
                day=self.day,
                category="Salary",
                label="Pay",
                amount="1500.55",
            ),
        )
        self.post("/budgets?month=" + self.month, dict(category="food", amount=150))
        data = self.dash()
        self.assertEqual(data["balance"], 137555)
        self.assertEqual(data["budgets"][0]["alert"], "Near limit")
        res = self.client.put(
            f"/api/entries/{key}",
            json=dict(
                kind="expense",
                day=self.day,
                category="Food",
                label="Two lunches",
                amount="160",
            ),
            headers=HEADERS,
        )
        self.assertEqual(res.status_code, 200)
        self.assertEqual(self.dash()["budgets"][0]["alert"], "Limit reached")
        goal = self.post("/goals", dict(label="Laptop", amount="25000"))
        self.post(f"/goals/{goal['id']}/deposit", dict(amount="250"))
        self.assertEqual(self.dash()["goals"][0]["saved"], 25000)

    def test_recurring_idempotence(self):
        self.post(
            "/rules", dict(label="Rent", category="Housing", amount="100", due=self.day)
        )
        self.assertEqual(self.dash()["expense"], 10000)
        self.assertEqual(self.dash()["expense"], 10000)
        self.assertEqual(next_month(date(2024, 1, 31), 31), date(2024, 2, 29))
        self.assertEqual(next_month(date(2024, 2, 29), 31), date(2024, 3, 31))

    def test_receipt_and_reports(self):
        pdf = io.BytesIO()
        doc = Canvas(pdf)
        doc.drawString(40, 800, "Grand Total 125.00")
        doc.save()
        pdf.seek(0)
        result = self.client.post(
            "/api/receipt", data={"file": (pdf, "bill.pdf")}, headers=HEADERS
        )
        self.assertEqual(result.json["amount"], "125.00")
        self.assertEqual(self.dash()["entries"], [])
        self.entry()
        self.assertIn(b"Lunch,125.00", self.client.get("/api/report/csv").data)
        self.assertTrue(self.client.get("/api/report/pdf").data.startswith(b"%PDF"))

    def test_gemini_adapter_and_cooldown(self):
        self.entry()
        fake = io.BytesIO(
            b'{"candidates":[{"content":{"parts":[{"text":"Food is your top category."}]}}]}'
        )
        with (
            patch.dict(os.environ, GEMINI_API_KEY="test-key"),
            patch("app.http.urlopen", return_value=fake),
        ):
            self.assertIn("Food", self.post("/insights", {})["text"])
            self.assertEqual(
                self.client.post("/api/insights", headers=HEADERS).status_code, 429
            )

    def test_amount_validation(self):
        for value in ["NaN", "-1", "0", "1.001", "Infinity", None]:
            with self.assertRaises(ValueError):
                cents(value)
        self.assertEqual(cents("12.10"), 1210)

    def test_invalid_json_shape(self):
        for body in ["null", "[]", "1"]:
            res = self.client.post(
                "/api/goals",
                data=body,
                content_type="application/json",
                headers=HEADERS,
            )
            self.assertEqual(res.status_code, 400)

    def test_stale_cookie(self):
        with self.client.session_transaction() as cookie:
            cookie["uid"] = 999999
        self.assertEqual(self.client.get("/api/dashboard").status_code, 401)

    def test_no_store(self):
        for path in ["dashboard", "report/pdf", "report/csv"]:
            self.assertTrue(self.client.get("/api/" + path).cache_control.no_store)

    def test_bad_periods(self):
        for value in ("2024-W01", "9999-12", "2026-13", "0000-01"):
            self.assertEqual(
                self.client.get("/api/dashboard?month=" + value).status_code, 400
            )

    def test_invalid_label(self):
        res = self.client.post(
            "/api/goals", json=dict(label="bad\x00label", amount=2), headers=HEADERS
        )
        self.assertEqual(res.status_code, 400)

    def test_expanded_category(self):
        res = self.client.post(
            "/api/budgets", json=dict(category="ß" * 50, amount=5), headers=HEADERS
        )
        self.assertEqual(res.status_code, 400)

    def test_money_syntax(self):
        for value in ["1e5", "1_000", "1.000", True]:
            with self.assertRaises(ValueError):
                cents(value)
        self.assertEqual(cents(".05"), 5)

    def test_invalid_dates(self):
        for day in ["2026-02-29", "20261211", "2026-W11-1"]:
            res = self.client.post("/api/rules", json=dict(due=day), headers=HEADERS)
            self.assertEqual(res.status_code, 400)

    def test_blank_password(self):
        res = self.client.post(
            "/api/register",
            json=dict(email="test@example.com", password=" " * 12),
            headers=HEADERS,
        )
        self.assertEqual(res.status_code, 400)

    def test_restart_bill(self):
        rule = dict(label="Bus", category="Travel", amount=30, due=self.day)
        key = self.post("/rules", rule)["id"]
        self.assertEqual(self.dash()["expense"], 3000)
        self.client.delete(f"/api/rules/{key}", headers=HEADERS)
        self.post("/rules", rule)
        self.assertEqual(self.dash()["expense"], 6000)

    def test_invalid_ai_response(self):
        self.entry()
        with patch.dict(os.environ, GEMINI_API_KEY="test"), patch(
            "app.http.urlopen", return_value=io.BytesIO(b'{"candidates":null}')
        ):
            self.assertEqual(
                self.client.post("/api/insights", headers=HEADERS).status_code, 503
            )

    def test_failed_ocr(self):
        from PIL import Image

        image = io.BytesIO()
        Image.new("RGB", (40, 30)).save(image, "PNG")
        image.seek(0)
        with patch("app.subprocess.run") as run:
            run.return_value.returncode = 1
            res = self.client.post(
                "/api/receipt", data={"file": (image, "bill.png")}, headers=HEADERS
            )
        self.assertEqual(res.status_code, 422)

    def test_receipt_labels(self):
        from domain import receipt_total

        self.assertEqual(
            receipt_total("Net Amount ₹1,23,450.5\nTotal GST 20.50"), "123450.5"
        )

    def test_upload_limit(self):
        file = io.BytesIO(b"x" * (4 * 1024 * 1024))
        res = self.client.post(
            "/api/receipt", data={"file": (file, "bill.pdf")}, headers=HEADERS
        )
        self.assertEqual(res.status_code, 413)

    def test_withdrawal(self):
        key = self.post("/goals", dict(label="Bike", amount=100))["id"]
        self.post(f"/goals/{key}/deposit", dict(amount=50))
        self.post(f"/goals/{key}/withdraw", dict(amount=20))
        res = self.client.post(
            f"/api/goals/{key}/withdraw", json=dict(amount=31), headers=HEADERS
        )
        self.assertEqual(res.status_code, 400)
        self.assertEqual(self.dash()["goals"][0]["saved"], 3000)

    def test_update_target(self):
        key = self.post("/goals", dict(label="Bike", amount=100))["id"]
        self.post(f"/goals/{key}/deposit", dict(amount=25))
        res = self.client.put(
            f"/api/goals/{key}", json=dict(label="Cycle", amount=150), headers=HEADERS
        )
        self.assertEqual(res.status_code, 200)
        self.assertEqual(self.dash()["goals"][0]["saved"], 2500)

    def test_csv_escape(self):
        import csv

        self.post(
            "/entries",
            dict(
                kind="income",
                day=self.day,
                category="@vendor",
                label="=SUM(1,2)",
                amount="100.05",
            ),
        )
        csv_text = self.client.get("/api/report/csv").data.decode("utf-8-sig")
        row = list(csv.reader(io.StringIO(csv_text)))[1]
        self.assertEqual(row[2:], ["'@Vendor", "'=SUM(1,2)", "100.05"])

    def test_cross_account_goal(self):
        key = self.post("/goals", dict(label="Travel", amount=500))["id"]
        self.entry()
        self.post(
            "/register", dict(email="other@example.com", password="AnotherDemo123")
        )
        for action in ("deposit", "withdraw"):
            res = self.client.post(
                f"/api/goals/{key}/{action}", json=dict(amount=1), headers=HEADERS
            )
            self.assertIn(res.status_code, (400, 404))
        self.assertNotIn(b"Lunch", self.client.get("/api/report/csv").data)

    def test_budget_edges(self):
        self.entry(80)
        for limit, state in [
            (101, "On track"),
            (100, "Near limit"),
            (80, "Limit reached"),
        ]:
            self.post("/budgets", dict(category="fOOD", amount=limit))
            budgets = self.dash()["budgets"]
            self.assertEqual(len(budgets), 1)
            self.assertEqual(budgets[0]["alert"], state)

    def test_calendar_rollover(self):
        for year in (2023, 2024):
            feb = next_month(date(year, 1, 31), 31)
            self.assertEqual(feb.day, 29 if year == 2024 else 28)
            self.assertEqual(next_month(feb, 31), date(year, 3, 31))
            self.assertEqual(next_month(date(year, 12, 31), 31), date(year + 1, 1, 31))

    def test_png_receipt(self):
        import shutil
        from PIL import Image, ImageDraw, ImageFont

        if not shutil.which(os.getenv("TESSERACT_CMD", "tesseract")):
            self.skipTest("Tesseract not installed")
        image = Image.new("RGB", (900, 220), "white")
        ImageDraw.Draw(image).text(
            (45, 70), "Total 125.00", font=ImageFont.load_default(size=60), fill="black"
        )
        buf = io.BytesIO()
        image.save(buf, "PNG")
        buf.seek(0)
        res = self.client.post(
            "/api/receipt", data={"file": (buf, "bill.png")}, headers=HEADERS
        )
        self.assertEqual(res.json.get("amount"), "125.00", res.json)

    def test_invalid_receipt(self):
        for data, expected in [({}, 400), (b"%PDF-broken", 422), (b"no image", 422)]:
            body = {"file": (io.BytesIO(data), "bill.pdf")} if data else {}
            response = self.client.post("/api/receipt", data=body, headers=HEADERS)
            self.assertEqual(response.status_code, expected)

    def test_year_boundary(self):
        for day in ["2025-12-31", "2026-01-01"]:
            self.post(
                "/entries",
                dict(kind="expense", label="Tea", category="Food", day=day, amount=10),
            )
            result = self.client.get("/api/dashboard?month=" + day[:7]).json
            self.assertEqual([x["day"] for x in result["entries"]], [day])

    def test_unsupported_export(self):
        self.assertEqual(self.client.get("/api/report/xml?month=bad").status_code, 404)

    def test_empty_upload(self):
        r = self.client.post(
            "/api/receipt", data={"file": (io.BytesIO(), "empty.png")}, headers=HEADERS
        )
        self.assertEqual(r.status_code, 400)

    def test_paise_precision(self):
        from domain import decimal_amount

        self.assertEqual(decimal_amount(9007199254740993), "90071992547409.93")

    def test_receipt_priority(self):
        from domain import receipt_total

        self.assertEqual(receipt_total("Total due 35.00\nTotal 3"), "35.00")

    def test_balance_due(self):
        from domain import receipt_total

        self.assertEqual(receipt_total("Balance Due 49.80"), "49.80")

    def test_amount_due(self):
        from domain import receipt_total

        self.assertEqual(receipt_total("Amount Due 49.80"), "49.80")

    def test_mixed_case_sign_in(self):
        self.post("/logout", {})
        result = self.post("/login", dict(self.credentials, email=" DEMO@EXAMPLE.COM "))
        self.assertEqual(result["email"], self.credentials["email"])

    def test_failed_login_leaves_session_anonymous(self):
        self.post("/logout", {})
        r = self.client.post(
            "/api/login", json=dict(self.credentials, password="wrong"), headers=HEADERS
        )
        self.assertEqual(r.status_code, 401)
        self.assertEqual(self.client.get("/api/dashboard").status_code, 401)

    def test_login_rejects_non_text_password(self):
        r = self.client.post(
            "/api/login",
            json=dict(self.credentials, password=["secret"]),
            headers=HEADERS,
        )
        self.assertEqual(r.status_code, 400)

    def test_logout_blocks_all_exports(self):
        self.post("/logout", {})
        for fmt in ("csv", "pdf"):
            self.assertEqual(self.client.get("/api/report/" + fmt).status_code, 401)

    def test_anonymous_health_probe(self):
        r = app.test_client().get("/api/health")
        self.assertEqual(r.json, {"status": "ok"})

    def test_malformed_json_does_not_write(self):
        r = self.client.post(
            "/api/goals", data="{", content_type="application/json", headers=HEADERS
        )
        self.assertEqual(r.status_code, 400)
        self.assertEqual(self.dash()["goals"], [])

    def test_entry_update_moves_month(self):
        key = self.entry()
        day = "2021-02-01" if self.month != "2021-02" else "2022-02-01"
        body = dict(
            kind="income", label="Refund", category="Shop", amount="4.35", day=day
        )
        r = self.client.put(f"/api/entries/{key}", headers=HEADERS, json=body)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(self.dash()["entries"], [])
        self.assertEqual(
            self.client.get("/api/dashboard?month=" + day[:7]).json["income"], 435
        )

    def test_invalid_edit_rolls_back_all_fields(self):
        key = self.entry()
        body = dict(
            kind="income", day=self.day, label="Changed", category="Work", amount=0
        )
        r = self.client.put(f"/api/entries/{key}", headers=HEADERS, json=body)
        self.assertEqual(r.status_code, 400)
        self.assertEqual(self.dash()["entries"][0]["label"], "Lunch")
        self.assertEqual(self.dash()["expense"], 12500)

    def test_deletion_updates_totals(self):
        key = self.entry()
        self.client.delete(f"/api/entries/{key}", headers=HEADERS)
        self.assertEqual(self.dash()["categories"], {})
        self.assertEqual(self.dash()["balance"], 0)

    def test_repeat_delete_returns_missing(self):
        path = "/api/entries/" + str(self.entry())
        self.client.delete(path, headers=HEADERS)
        self.assertEqual(self.client.delete(path, headers=HEADERS).status_code, 404)

    def test_unsupported_collection_preserves_entries(self):
        key = self.entry()
        r = self.client.delete(f"/api/users/{key}", headers=HEADERS)
        self.assertEqual(r.status_code, 404)
        self.assertEqual(len(self.dash()["entries"]), 1)

    def test_same_day_order(self):
        keys = [self.entry(1), self.entry(2)]
        self.assertEqual([x["id"] for x in self.dash()["entries"]], keys[::-1])

    def test_income_does_not_reduce_category_spend(self):
        self.entry(2)
        self.post(
            "/entries",
            dict(
                kind="income", category="Food", day=self.day, amount=8, label="Refund"
            ),
        )
        self.assertEqual(self.dash()["categories"], {"Food": 200})
        self.assertEqual(self.dash()["balance"], 600)

    def test_case_insensitive_budget_update(self):
        for name, amount in [("food", 10), (" FOOD ", 20)]:
            self.post("/budgets", dict(category=name, amount=amount))
        rows = self.dash()["budgets"]
        self.assertEqual([b["amount"] for b in rows], [2000])

    def test_budget_month_isolation(self):
        other = "2002-03" if self.month != "2002-03" else "2002-04"
        self.post("/budgets?month=" + other, dict(category="Food", amount=45))
        self.assertEqual(self.dash()["budgets"], [])

    def test_budget_removal_retains_expenses(self):
        self.entry()
        key = self.post("/budgets", dict(category="Food", amount=500))["id"]
        self.client.delete(f"/api/budgets/{key}", headers=HEADERS)
        self.assertEqual(self.dash()["budgets"], [])
        self.assertEqual(self.dash()["expense"], 12500)

    def test_budget_display_order(self):
        for name in ("Travel", "Food", "Books"):
            self.post("/budgets", dict(category=name, amount=40))
        self.assertEqual(
            [b["category"] for b in self.dash()["budgets"]], ["Books", "Food", "Travel"]
        )

    def test_full_savings_withdrawal(self):
        key = self.post("/goals", dict(label="Trip", amount=500))["id"]
        for action in ("deposit", "withdraw"):
            self.post(f"/goals/{key}/{action}", dict(amount="14.53"))
        self.assertEqual(self.dash()["goals"][0]["saved"], 0)

    def test_deposit_does_not_change_ledger(self):
        key = self.post("/goals", dict(label="Trip", amount=500))["id"]
        self.post(f"/goals/{key}/deposit", dict(amount=55))
        self.assertEqual(self.dash()["entries"], [])
        self.assertEqual(self.dash()["balance"], 0)

    def test_deposits_accumulate_exactly(self):
        key = self.post("/goals", dict(label="Trip", amount=500))["id"]
        for amount in ("0.10", "0.20"):
            self.post(f"/goals/{key}/deposit", dict(amount=amount))
        self.assertEqual(self.dash()["goals"][0]["saved"], 30)

    def test_deleted_goal_rejects_deposit(self):
        key = self.post("/goals", dict(label="Trip", amount=500))["id"]
        self.client.delete(f"/api/goals/{key}", headers=HEADERS)
        r = self.client.post(
            f"/api/goals/{key}/deposit", json=dict(amount=1), headers=HEADERS
        )
        self.assertEqual(r.status_code, 404)

    def test_future_bill_is_not_charged(self):
        self.post(
            "/rules", dict(label="Rent", category="Home", amount=200, due="9998-01-01")
        )
        self.assertEqual(self.dash()["entries"], [])
        self.assertEqual(len(self.dash()["rules"]), 1)

    def test_rule_cutoff_date(self):
        body = dict(label="Rent", category="Home", amount=100, due="1999-12-31")
        self.assertEqual(
            self.client.post("/api/rules", json=body, headers=HEADERS).status_code, 400
        )
        self.assertEqual(self.dash()["rules"], [])

    def test_leap_year_anchor_recovery(self):
        feb = next_month(date(2024, 1, 31), 31)
        self.assertEqual(feb, date(2024, 2, 29))
        self.assertEqual(next_month(feb, 31), date(2024, 3, 31))

    def test_csv_unicode_and_quoting(self):
        import csv

        label = 'Tea, "large" ₹'
        self.post(
            "/entries",
            dict(kind="expense", label=label, category="Cafe", day=self.day, amount=5),
        )
        text = self.client.get("/api/report/csv").data.decode("utf-8-sig")
        self.assertEqual(list(csv.reader(io.StringIO(text)))[1][3], label)

    def test_csv_header_without_entries(self):
        r = self.client.get("/api/report/csv")
        self.assertEqual(
            r.data.decode("utf-8-sig").splitlines(),
            ["Date,Type,Category,Description,Amount (INR)"],
        )

    def test_export_filename_includes_month(self):
        for fmt in ("pdf", "csv"):
            r = self.client.get("/api/report/" + fmt)
            self.assertIn(
                f"FinTrack-{self.month}.{fmt}", r.headers["Content-Disposition"]
            )

    def test_pdf_negative_balance(self):
        from pypdf import PdfReader

        self.entry("0.09")
        pdf = PdfReader(io.BytesIO(self.client.get("/api/report/pdf").data))
        self.assertIn("Balance: INR -0.09", pdf.pages[0].extract_text())

    def test_pdf_page_continuation(self):
        from pypdf import PdfReader

        for _ in range(46):
            self.entry(2)
        pdf = PdfReader(io.BytesIO(self.client.get("/api/report/pdf").data))
        self.assertIn("Page 2", pdf.pages[1].extract_text())

    def test_blank_gemini_configuration(self):
        with patch.dict(os.environ, GEMINI_API_KEY="  "):
            self.assertFalse(self.dash()["ai_enabled"])
            self.assertEqual(
                self.client.post("/api/insights", headers=HEADERS).status_code, 503
            )

    def test_mixed_gemini_parts(self):
        self.entry()
        response = io.BytesIO(
            b'{"candidates":[{"content":{"parts":[null,{"text":1},{"text":" OK "}]}}]}'
        )
        with patch.dict(os.environ, GEMINI_API_KEY="test"), patch(
            "app.http.urlopen", return_value=response
        ):
            self.assertEqual(self.post("/insights", {})["text"], "OK")

    def test_empty_month_skips_ai_provider(self):
        with patch.dict(os.environ, GEMINI_API_KEY="test"), patch(
            "app.http.urlopen"
        ) as send:
            self.assertEqual(
                self.client.post("/api/insights", headers=HEADERS).status_code, 400
            )
            send.assert_not_called()

    def test_insights_exclude_transaction_descriptions(self):
        self.entry()
        response = io.BytesIO(b'{"candidates":[{"content":{"parts":[{"text":"OK"}]}}]}')
        with patch.dict(os.environ, GEMINI_API_KEY="test"), patch(
            "app.http.urlopen", return_value=response
        ) as send:
            self.post("/insights", {})
            payload = send.call_args.args[0].data
            self.assertNotIn(b"Lunch", payload)
            self.assertNotIn(self.credentials["email"].encode(), payload)

    def test_required_header(self):
        key = self.entry()
        self.assertEqual(self.client.delete(f"/api/entries/{key}").status_code, 403)
        self.assertEqual(
            self.client.put(f"/api/entries/{key}", json={}).status_code, 403
        )
        self.assertEqual(len(self.dash()["entries"]), 1)


if __name__ == "__main__":
    unittest.main()
