# FinTrack
FinTrack is a personal finance workspace for tracking income, expenses, monthly category limits, savings targets and recurring bills. Amounts use INR and are stored as integer paise. Each account has its own ledger.

## Run in VS Code on Windows
Install Python 3.12, Node.js 22 or 24, Git, VS Code and Docker Desktop (for PostgreSQL). For photo receipts, install Tesseract OCR with English language data and add it to PATH, or set TESSERACT_CMD in backend/.env. Text-based PDF receipts work without Tesseract.

1. Extract the ZIP. In VS Code choose **File → Open Folder** and select the FinTrack folder containing README.md, backend, frontend and compose.yaml. Open **Terminal → New Terminal** in PowerShell.
2. Start Docker Desktop. At the project root start PostgreSQL and wait until it is accepting connections.

```powershell
docker compose up -d db
docker compose exec db pg_isready -U fintrack -d fintrack
```

3. In the same terminal set up the Flask API. The setup writes a random local session secret. Run the two environment-file commands only on first setup.

```powershell
cd backend
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env
.\.venv\Scripts\python.exe -c "from dotenv import set_key; import secrets; set_key('.env', 'SECRET_KEY', secrets.token_hex(32))"
.\.venv\Scripts\python.exe -m flask --app app init-db
.\.venv\Scripts\python.exe -m flask --app app run --port 5000
```

4. Leave Flask running. Open a **second terminal** at the project root.

```powershell
cd frontend
npm.cmd ci
npm.cmd run dev
```

5. Open **http://localhost:3000**. Select **Create an account**. Use an email and a password of at least ten characters. On a later day, start Docker, run the Flask command from backend, and run the frontend dev command from frontend.

**Without Docker:** Use an existing PostgreSQL database and set DATABASE_URL in backend/.env to its connection string before init-db. For a quick single-machine demo you can set DATABASE_URL=sqlite:///fintrack.db and skip step 2. The SQLAlchemy models work with either database.

## Try the demo
1. Under Transactions, enter an income of ₹20,000 in Salary and an expense of ₹800 in Food, both dated in the selected month.
2. Under Plans, set the Food limit to ₹1,000. Overview should show ₹19,200 net, Food at 80%, and a Near limit alert. Add a second Food expense of ₹200 to reach the limit.
3. Create a ₹5,000 savings goal and add ₹500. Progress should show 10%. Contributions record funds earmarked for a goal, independently of ledger entries.
4. Create a monthly Transport expense starting today. Refresh Overview twice. The payment appears once. A rule on January 31 uses the final day of February and returns to March 31. Due payments are posted when the ledger, reports or insights are accessed.
5. Under Transactions, upload a clear PNG/JPEG or a PDF with selectable text. Review the extracted text and suggested amount, fill in the remaining fields, and save. Use photos for scanned PDFs. Files are processed in memory, with a 4 MiB request limit. Only confirmed transaction details are stored.
6. Under Reports, download the selected month as PDF or CSV. Overview has an interactive category chart with hover values and clickable legend entries.
7. Optionally add GEMINI_API_KEY and a model enabled for that key in backend/.env, restart Flask, then choose Generate insights. Only monthly totals and category names are sent. Without a key, choose Local summary. A provider failure displays a message. Other features work independently.

## Project map
| Location | Contents |
|---|---|
| backend/app.py | Flask routes, signed sessions, tenant-scoped queries, budgets, recurring posting, reports and receipt upload |
| backend/models.py | PostgreSQL-compatible user, ledger, budget, goal and recurrence tables |
| backend/domain.py | Amount validation, month-end handling, category totals and receipt total parser |
| backend/test_app.py | Account isolation, ledger, validation, budgets, goals, recurrence, reports, PDF receipts and mocked Gemini tests |
| frontend/app/ | Next.js pages, Chart.js dashboard, forms and Tailwind styles |
| docs/GitHub-Transfer.md | Initial import and team PR workflow in Windows PowerShell |
| docs/Team-Assignments.md | Three ready-to-send assignments, with 15 tasks and three branches per person |
| backend/Dockerfile | Flask production container with Tesseract |
| compose.yaml | Local PostgreSQL service with a persistent volume |

## Tests and production build
From backend on Windows:
```powershell
.\.venv\Scripts\python.exe -m unittest -v
```
Tests use an isolated in-memory SQLite database by default. To repeat using PostgreSQL, first create a dedicated empty database and set FINTRACK_TEST_DB to its connection URL in the test terminal. Each test creates and removes its test tables. Use a dedicated empty test database only.

From frontend:
```powershell
npm.cmd run build
```

## Deploy with Render and Vercel
1. Create a PostgreSQL database on Render. Create a Render web service from the GitHub repository with **backend** as the root directory and **Docker** as the runtime. The Dockerfile initializes missing tables and starts Gunicorn on the service port.
2. In the Render service environment, set DATABASE_URL to the database's internal PostgreSQL URL, SECRET_KEY to a fresh long random value and COOKIE_SECURE to 1. For AI, also set GEMINI_API_KEY and GEMINI_MODEL. Use the backend region that matches the database. Deploy and open the backend URL followed by /api/health.
3. Import the same repository into Vercel. Set the root directory to **frontend**, framework to Next.js, and API_BASE_URL to the public HTTPS Render service origin (no /api suffix). Build and deploy. Rebuild the frontend whenever API_BASE_URL changes.
4. Register a test account through the Vercel URL. Add an expense, reload, then download a report. The browser calls same-origin /api URLs and Next.js forwards them to Flask. Keep the database and Gemini credentials in the backend environment.
5. init-db creates missing tables. Future changes to existing columns require a migration. For real financial records, establish database backups, a migration workflow and account recovery before operating the service for other people.

## Common setup problems
- **Could not reach Flask** — check http://127.0.0.1:5000/api/health, then verify both terminals are still running. Use the same frontend host each time you sign in.
- **Database connection refused** — run docker compose ps from the project root. Check the database URL and port. If 5432 is busy, change the host-side port in compose.yaml and backend/.env together.
- **Missing secret** — generate SECRET_KEY using the setup command and restart Flask.
- **PowerShell blocks npm.ps1** — the commands above use npm.cmd and call the venv's Python executable directly.
- **Photo extraction fails** — verify tesseract --version in a new terminal or set TESSERACT_CMD to the executable path and restart Flask.

## Regression checks
Use a clean local demo database. The browser test creates a new disposable user on each run.
With both servers running, install Playwright for Python and its Chromium browser.
Run tests/browser_smoke.py from the repository root with Python. Set CHROME_PATH only when using a separate Chromium executable.
The flow checks desktop and 375px layouts, login, editing, budgets, savings, recurring bills and downloads.
The backend suite also exercises PNG extraction when English Tesseract is installed.
Live Gemini and production deployment need separate verification.

## Compare cash flow over time

Open **Trends** and choose a 3, 6 or 12 month period ending in the report
month. Select a bar for its monthly breakdown or jump to the corresponding
transactions. The current month can be incomplete. Days and months use the
dates entered in the ledger, independent of the browser time zone.

- Net cash flow is income less expenses. The cumulative line in the monthly
  table starts at zero and excludes any opening bank balance.
- Savings rate uses the combined period totals. A dash means no income was
  recorded. Savings goal deposits and withdrawals are tracked separately.
- Recurring expenses are included once in the expense total. Opening the dashboard
  posts due rules. Reading the trends API by itself makes no ledger changes.
- Choose an earlier month for category comparisons. The budget state uses the
  last month in the period. A category with no limit is reported separately
  from a category exceeding its limit.
- Daily activity combines transactions by date. The spending average counts
  only dates with expenses. The weekday and weekend filters use the ledger date.

The two CSV downloads cover the entire selected period. They contain amounts
in rupees and omit individual transaction descriptions. Category names may
still be sensitive. Keep downloaded files private.

## Verify reporting changes

From the backend directory run `python -m unittest` with the dependencies
installed and an empty test database. From the frontend directory run
`node --test tests/trends.test.mjs` and `npm run build`. The browser smoke
test also checks the trend filters, a CSV download, and mobile navigation.

Currency inputs accept plain positive decimal amounts with up to two digits
after the decimal point. Use 100 instead of 1e2, and omit grouping separators.
