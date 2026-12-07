# Transfer FinTrack from VS Code to GitHub
These examples use the proposed repository 100925/FinTrack. Create it under your own account and substitute the real URL if the name differs. The CareerConnect repository is a different project.

## Member 1 — initial import
1. On GitHub, use **New repository**, enter **FinTrack**, and select **Add a README file**. Create the repository. This gives the team a main branch for its first pull request. If you already have a FinTrack repository, keep its history and use its existing default branch. For a completely empty existing remote, add a README through GitHub first.
2. Extract the project into Downloads. In VS Code open **Terminal → New Terminal**. Update the source path below to the extracted folder that directly contains backend and frontend. The destination is a fresh clone.
```powershell
$source = "$env:USERPROFILE\Downloads\FinTrack"
if (!(Test-Path "$source\backend\app.py")) { throw "Set source to the extracted FinTrack folder containing backend and frontend." }
cd "$env:USERPROFILE\Downloads"
git clone https://github.com/100925/FinTrack.git FinTrack-repo
cd FinTrack-repo
git switch -c setup/fintrack-baseline
robocopy "$source" . /E /XD .git node_modules .next .venv __pycache__ /XF .env .env.local *.db *.db-*
git status --short
git diff --stat
```
For a new README-only repo, replacing the initial README with the project README is expected. If the repository already contains work, review matching files before copying and integrate them selectively. Robocopy success codes include 0–7. A code of 8 or higher indicates a copy failure. Confirm that .gitignore, frontend/package-lock.json and backend/.env.example are present.
3. In the same terminal, stage the import and inspect the staged file list before pushing.
```powershell
git add .
git diff --cached --name-only
git commit -m "Add FinTrack full-stack baseline and team setup guides"
git push -u origin setup/fintrack-baseline
```
4. On GitHub choose **Compare & pull request**. Base = main, compare = setup/fintrack-baseline. Suggested title: **Add FinTrack finance dashboard, API and PostgreSQL setup**. Suggested description: “Adds the FinTrack baseline with account access, expense tracking, budgets, savings goals, recurring expenses, receipt extraction, reports and optional Gemini insights. Includes local setup, tests and team assignments.” Review the changed files, then merge the PR manually.
5. Synchronize your local copy:
```powershell
git switch main
git pull --ff-only origin main
code .
```
If the default branch has another name, substitute it wherever this guide says main.

## Each member — repeat for each assigned branch
Clone once after the baseline PR merges. If you already have the clone, start with git switch main. Example for Member 2's first branch:
```powershell
git clone https://github.com/100925/FinTrack.git
cd FinTrack
git switch main
git pull --ff-only origin main
git switch -c feature/dashboard-exploration
code .
```
Complete the first task, test it, then stage the relevant changed files and commit. Example after implementing the trend view:
```powershell
git status
git add -p
git commit -m "Show a six-month cash flow trend on the dashboard"
```
Use git add followed by the specific filename for new files. Repeat for the next four tasks, using a message that describes each actual change. Check the five commits, then push:
```powershell
git log --oneline origin/main..HEAD
git push -u origin HEAD
```
Create a PR into main. Include the features, tests run and screenshots for UI changes. Ask a teammate to review. After merge, update local main before starting the next branch. Choose **Create a merge commit** if the submission needs all five original commits visible on main.

## Contribution totals
Each member owns 3 branches × 5 meaningful commits = 15 commits and 3 PRs. Team target: 45 feature commits and 9 feature PRs. The baseline import PR is separate. Keep credentials, virtual environments, generated dependencies and real financial data out of commits.
