"""Run against a disposable local FinTrack instance only."""

from playwright.sync_api import sync_playwright, expect
from uuid import uuid4
import os

with sync_playwright() as engine:
    browser = engine.chromium.launch(executable_path=os.getenv("CHROME_PATH"))
    page = browser.new_page()
    page.set_default_timeout(4500)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("dialog", lambda dialog: dialog.accept())
    page.goto("http://127.0.0.1:3000")

    def click(name):
        page.get_by_role("button", name=name, exact=True).click()

    def fill(label, value):
        page.get_by_label(label, exact=True).fill(value)

    def see(text):
        expect(page.locator("body")).to_contain_text(text)

    email = uuid4().hex + "@example.com"
    click("Create an account")
    fill("Email", email)
    fill("Password", "Test-only-12345")
    click("Show password")
    click("Hide password")
    click("Create account")
    see("Monthly overview")
    click("Previous month")
    click("This month")
    click("Transactions")
    for kind, label, amount in [
        ("income", "Pay", "20000"),
        ("expense", "Lunch", "800"),
    ]:
        page.locator('[name="kind"]').select_option(kind)
        fill("Category", "Salary" if kind == "income" else "Food")
        fill("Description", label)
        fill("Amount (₹)", amount)
        click("Save transaction")
        see(label)
    fill("Search transactions", "lunch")
    see("1 of 2")
    click("Clear filters")
    see("2 of 2")
    page.get_by_role("button", name="Edit Lunch").click()
    fill("Description", "Meals")
    click("Save transaction")
    see("Meals")
    click("Plans")
    fill("Monthly limit (₹)", "1000")
    click("Set limit")
    see("Near limit")
    fill("Goal name", "Laptop")
    fill("Target (₹)", "5000")
    click("Create goal")
    fill("Contribution (₹)", "500")
    click("Add savings")
    see("10%")
    fill("Withdrawal (₹)", "100")
    click("Withdraw")
    see("8%")
    page.get_by_text("Edit goal", exact=True).click()
    fill("New goal name", "Computer")
    click("Update goal")
    see("Computer")
    click("Overview")
    see("19,200.00")
    click("Local summary")
    see("Highest expense category")
    click("Trends")
    see("Spending highlights")
    see("19,200.00")
    page.get_by_label("Period length").select_option("12")
    expect(page.locator(".trend-bars button")).to_have_count(12)
    page.get_by_label("Measure").select_option("net")
    page.get_by_label("Show categories").select_option("over")
    see("No categories match these filters")
    click("Clear category filters")
    page.get_by_label("Search categories").fill("food")
    see("1 of 1 categories")
    page.get_by_text("Monthly history for Food", exact=True).click()
    see("80.0%")
    with page.expect_download() as export:
        click("Download category CSV")
    data = export.value.path().read_text(encoding="utf-8-sig")
    assert "Food,800.00,1000.00,200.00" in data
    assert "Meals" not in data
    page.set_viewport_size({"width": 375, "height": 812})
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), "Trends"
    page.locator(".trend-bars button").first.click()
    page.get_by_role("button", name="View transactions for").click()
    see("No matching transactions")
    click("This month")
    see("Meals")
    click("Reports")
    for fmt in ["PDF", "CSV"]:
        with page.expect_download() as download:
            click("Download " + fmt)
        content = download.value.path().read_bytes()
        assert (
            content.startswith(b"%PDF") if fmt == "PDF" else b"Meals,800.00" in content
        )
    page.set_viewport_size({"width": 375, "height": 812})
    for tab in ["Overview", "Reports", "Transactions", "Plans"]:
        click(tab)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), tab
    fill("Description", "Subscription")
    fill("Amount (₹)", "200")
    click("Create rule")
    see("Subscription")
    click("Stop rule")
    see("0 active")
    click("Remove goal")
    click("Remove")
    click("Transactions")
    page.get_by_role("row").filter(has_text="Meals").get_by_text("Delete").click()
    expect(page.get_by_text("Meals", exact=True)).to_have_count(0)
    click("Sign out")
    fill("Email", email)
    fill("Password", "Test-only-12345")
    click("Sign in")
    see("Monthly overview")
    assert not errors, errors
    print("Browser flow passed")
    browser.close()
