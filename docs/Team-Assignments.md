# FinTrack team assignments

Copy one complete member section into your team chat. The ZIP already includes the working baseline. These tasks extend it so each branch contains reviewable new work. The repository URL below is the proposed destination. Update it after the repository owner confirms the URL.

**Suggested 2–3 week schedule.** Week 1: merge the baseline, agree on API response formats and complete the first branches. Week 2: complete the second branches and integrate across roles. Use the remaining days for third branches, PR review, tests and the final demo.

## Member 1 — your role

Hi! We are starting development on **FinTrack – Smart Personal Finance and Expense Management System**.

Your role is **Backend & Database Lead — Kolli Durga Bhavani**.

### Your responsibilities

**Ledger queries and validation**

1. Add a paginated transaction-list endpoint that returns a total count and stable page order.
2. Support inclusive start-date and end-date filters and reject reversed ranges.
3. Add case-insensitive description search and a category filter to the list endpoint.
4. Add a monthly cash-flow series endpoint with zero-filled months for Member 2’s trend chart.
5. Write API tests for pagination, filtering and isolation between two users. Share example responses with Member 2.

**Budget and savings controls**

6. Add a budget-copy endpoint to copy selected limits to the next month and report conflicts.
7. Add a budget utilization history endpoint with spent, limit and remaining amounts.
8. Record goal contributions in a separate table and include a migration for existing saved balances.
9. Add a contribution reversal endpoint that prevents reversing the same contribution twice.
10. Test copying into an existing month and reconciling goal balances after reversals. Document the endpoints.

**Recurring payment controls**

11. Add an optional end date to recurring rules, with a migration preserving existing monthly rules.
12. Support pausing and resuming a rule with an explicit next payment date.
13. Add a read-only upcoming-payments endpoint that calculates the next 30 days of bills.
14. Add a Flask CLI command to post due payments without opening the dashboard.
15. Test month-end, expired and paused rules, and concurrent posting on PostgreSQL. Document how to schedule the command.

### GitHub contribution requirements

- Deliver 15 meaningful commits across 3 feature branches, with 5 commits per branch and 3 pull requests.
- Branch from the latest main. Push only to your feature branches and request review before merging.
- Use environment variables for keys and credentials. Keep .env files and real receipts out of GitHub.
- Write reusable code, test your changes before each PR and use commit messages that describe the change.
- Coordinate API and UI changes with Members 2 and 3. Share completed features, test results, PR links and blockers.

### Branch names

- `feature/ledger-api-upgrades` — Tasks 1–5
- `feature/budget-goal-controls` — Tasks 6–10
- `feature/recurring-ledger-controls` — Tasks 11–15

Please first clone the repository after the baseline PR merges, run it locally and review the existing code. Preserve existing features and coordinate changes to shared files.

**Repository (planned):** https://github.com/100925/FinTrack

Let’s build this professionally!

## Member 2

Hi! We are starting development on **FinTrack – Smart Personal Finance and Expense Management System**.

Your role is **Frontend & Dashboard Developer**.

### Your responsibilities

**Monthly dashboard**

1. Build an accessible six-month cash-flow trend chart using Member 1’s monthly series endpoint.
2. Add previous-month and next-month navigation and preserve the selected month in the URL.
3. Add a tabular alternative for each chart so users can read the underlying amounts.
4. Add a transaction drill-down when a user selects a spending category.
5. Test keyboard navigation and dashboard layout at phone, tablet and desktop widths. Include screenshots in the PR.

**Transaction entry and history**

6. Connect the transaction history to the paginated ledger endpoint and show total records.
7. Add a debounced description-search field with a clear action.
8. Add inclusive date-range filters with validation and a reset action.
9. Show field-level validation and focus the first invalid transaction field.
10. Add browser tests for transaction creation, editing, searching, filtering and deleting.

**Budget, goal and payment screens**

11. Build the budget-copy dialog with a target month, category selection and a conflict summary.
12. Display monthly budget utilization history with accessible progress labels.
13. Display goal contribution history and allow a confirmed contribution reversal.
14. Add an upcoming-payments panel with controls for pausing and resuming recurring bills.
15. Test the planning workflows against Member 1’s endpoints, including empty and error states.

### GitHub contribution requirements

- Deliver 15 meaningful commits across 3 feature branches, with 5 commits per branch and 3 pull requests.
- Branch from the latest main. Push only to your feature branches and request review before merging.
- Use environment variables for keys and credentials. Keep .env files and real receipts out of GitHub.
- Write reusable code, test your changes before each PR and use commit messages that describe the change.
- Coordinate API and UI changes with Members 1 and 3. Share completed features, test results, PR links and blockers.

### Branch names

- `feature/dashboard-exploration` — Tasks 1–5
- `feature/transaction-workspace` — Tasks 6–10
- `feature/planning-workspace` — Tasks 11–15

Please first clone the repository after the baseline PR merges, run it locally and review the existing code. Preserve existing features and coordinate changes to shared files.

**Repository (planned):** https://github.com/100925/FinTrack

Let’s build this professionally!

## Member 3

Hi! We are starting development on **FinTrack – Smart Personal Finance and Expense Management System**.

Your role is **AI Integration, Receipt Processing & Reporting Developer**.

### Your responsibilities

**Spending insights**

1. Prepare a two-month comparison payload from category totals and calculate month-over-month changes.
2. Extend the Gemini adapter to request structured observations with supporting amounts.
3. Validate generated amounts against the supplied totals and reject unsupported numerical claims.
4. Add a cache per user and month that invalidates after relevant transaction changes.
5. Test provider timeouts, invalid output and cache isolation with mocked responses. Document the data sent to Gemini.

**Receipt extraction and review**

6. Extract a merchant suggestion from receipt text and allow manual correction in the review form.
7. Extract candidate transaction dates and request confirmation for ambiguous day/month formats.
8. Improve total selection for receipts with tax, subtotal, discounts and multiple total lines.
9. Show separate editable suggestions for merchant, date and total before creating an expense.
10. Add synthetic receipt fixtures and regression tests for text PDFs, photos and receipts with missing fields.

**Export and reporting**

11. Add date-range support to CSV and PDF reports with a clear report-period heading.
12. Add per-category subtotals and a reconciliation line to PDF exports.
13. Add a category-summary CSV with income, expense and net amounts per category.
14. Add tests for Unicode descriptions, CSV formula safety, long PDFs and empty periods.
15. Coordinate with Member 2 to add export options and complete a documented end-to-end reporting demo.

### GitHub contribution requirements

- Deliver 15 meaningful commits across 3 feature branches, with 5 commits per branch and 3 pull requests.
- Branch from the latest main. Push only to your feature branches and request review before merging.
- Use environment variables for keys and credentials. Keep .env files and real receipts out of GitHub.
- Write reusable code, test your changes before each PR and use commit messages that describe the change.
- Coordinate API and UI changes with Members 1 and 2. Share completed features, test results, PR links and blockers.

### Branch names

- `feature/spending-insight-quality` — Tasks 1–5
- `feature/receipt-review` — Tasks 6–10
- `feature/finance-reporting` — Tasks 11–15

Please first clone the repository after the baseline PR merges, run it locally and review the existing code. Preserve existing features and coordinate changes to shared files.

**Repository (planned):** https://github.com/100925/FinTrack

Let’s build this professionally!
