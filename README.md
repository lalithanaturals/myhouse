# My House — Household Accounts

A household accounts and home management app for a joint family:
ledger, bills and dues, chits and loans, payroll, family transfers,
procurement, housekeeping schedule, meal plan, tasks, maintenance,
reminders, reports, home items (warranties and service dates), a study
planner, trip packing lists, a "How to use" guide, and Liquid Glass designs
(Liquid, Ocean, Emerald, Sunset and Midnight Glass).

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
