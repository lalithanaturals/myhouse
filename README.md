# My House — Household Accounts

A household accounts and home management app for a joint family:
ledger, bills and dues, chits and loans, payroll, family transfers,
procurement, housekeeping schedule, meal plan, tasks, maintenance,
reminders, reports, home items (warranties and service dates), a study
planner, trip packing lists, a Today page, a family calendar with birthdays, points and rewards, a "How to use" guide, and Liquid Glass designs
(Liquid, Ocean, Emerald, Sunset and Midnight Glass) and Noir from the Salary Book.

The app opens on **Today**. **Simple view** (under More) keeps long forms closed and gives phones a bottom bar.
The menu starts in a simple mode; every other section is under **More**,
where you can tick sections back into the menu.

## Logins and access (Firebase)

The website uses Google sign-in and a Firebase Firestore database.

- **Admins** (full access): kanthirava.b@gmail.com, bhargavmail93@gmail.com,
  lalithanaturals@gmail.com. The list lives in `fb.js` and `firestore.rules`.
- **Family**: an admin adds their Google email on **Users & Access**, then sets
  modules, limits and approval. Family members can only submit entries.
- **Security**: `firestore.rules` is enforced by Google. Paste it into
  Firebase console → Firestore Database → Rules → Publish.

Until the Firebase settings are added to `index.html`, the site runs in
device-only mode (saved in the browser, no logins).

## Files

- `index.html` — the whole app (HTML, CSS and JavaScript in one file).
- `firestore.rules` — database security rules to paste into Firebase.

## Editing with GitHub Copilot

Open the folder in VS Code and ask Copilot about `index.html`.
The app's logic is in the `<script id="appjs">` block near the end of the file.

## Versions and the update popup

The app shows its version (for example `Version 2.0.0 · 7 Dec 2026`) in the
side menu and on the **How to use** page.

Every few minutes, and whenever the app is reopened, it checks `version.json`.
If that file has a higher version than the app that is open, people see a
**"A new update is available"** popup with the notes and an **Update now** button.

To release an update, change these two places in the same commit:

1. `index.html` — `const APP_VERSION='2.0.1',APP_DATE='…'`
2. `version.json` — the same `version`, the `date`, and a short list of `notes`

Use 2.0.1 for small fixes, 2.1.0 for new features, 3.0.0 for big changes.

## Reminders (WhatsApp, email and Google Calendar)

The **Reminder Centre** in the app lists everything due in the next 30 days (chit instalments,
loan EMIs, bills to pay, money to receive, reminders and tasks) with **WhatsApp**, **Email** and
**Calendar** buttons. Give each chit and loan a *due day* and *who pays*, give bills and reminders a
*who*, and add a WhatsApp number or email for each family member (Family) and staff member (Payroll).
Every reminder also goes to the address in Reminder settings (kanthirava.b@gmail.com by default).

### Automatic daily sending (8:00 AM India time)

`.github/workflows/reminders.yml` runs `scripts/send-reminders.js` every morning. It does nothing
until these secrets are added in **Settings → Secrets and variables → Actions → New repository secret**:

| Secret | Where to get it |
|---|---|
| `FIREBASE_SERVICE_ACCOUNT` | Firebase console → Project settings → Service accounts → **Generate new private key**. Paste the whole downloaded file. |
| `GMAIL_USER` | The Gmail address that sends the reminders, e.g. lalithanaturals@gmail.com |
| `GMAIL_APP_PASSWORD` | That Google account → Security → turn on 2-Step Verification → **App passwords** → create one called “Household”. |
| `WA_TOKEN`, `WA_PHONE_ID`, `WA_TEMPLATE` *(optional)* | WhatsApp Cloud API in Meta for Developers: a permanent access token, the sender phone-number ID, and the name of an approved message template whose body has one variable `{{1}}`. `WA_LANG` (default `en`) is the template language. |

Then open **Actions → Daily reminders → Run workflow** once to test. The run log only shows counts,
never names, amounts or contacts, because this repository is public. The result also appears in the
app under Reminder Centre → Automatic sending.

GitHub pauses scheduled jobs in a repository with no commits for 60 days and emails the owner;
re-enable it from the Actions tab if that happens.

## Automatic Google Sheet backup

The Lalitha home is copied to a Google Sheet every 5 minutes whenever anything changes, by an admin or a family member. The copy is made by a small Google Apps Script that lives inside the sheet. It reads the Firebase database with the sheet owner's own Google permission, so it needs no keys or GitHub secrets.

1. Sign in with the Google account that owns the Firebase project `myhouse-45326`. Open https://sheets.new and name the sheet "Household Accounts – Automatic backup".
2. Extensions → Apps Script. Replace everything with [`scripts/backup-sheet.gs`](scripts/backup-sheet.gs).
3. Project Settings → tick "Show appsscript.json manifest file in editor". Replace `appsscript.json` with [`scripts/backup-sheet.appsscript.json`](scripts/backup-sheet.appsscript.json).
4. Save, choose `setup`, press Run and allow the permissions.

Tabs: Summary, Ledger, Bills & Dues, Chits & Loans, Payroll, Family members, Groceries, Tasks, Reminders, Maintenance, Housekeeping, Family entries, Full backup (everything, for an exact restore) and Daily copies (one per day, 90 days). Google Sheets' own File → Version history keeps older versions too.

Friends' homes (kept in their own Google Drive) update the owner's backup sheet by themselves about a minute after any change, while an admin has the app open.

## Loans from Loan Return Book

Loan Return Book is on the same website, so its **Add to MyHouse safe** button hands a loan over through this browser's
storage (`loan-to-myhouse`). Nothing is posted until an admin confirms the loan on **Who holds the money**. After that,
changes follow when MyHouse is open in the same browser: the loan amount leaves the safe, and each payment is a
transfer in the Ledger that does not change the safe. Entries carry a `loanKey`, so nothing is added twice.
