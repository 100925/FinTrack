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


if __name__ == "__main__":
    unittest.main()
