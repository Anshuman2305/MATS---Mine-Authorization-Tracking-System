# PBNW-CMP MATS — Mine Authorization Tracking System

Full-stack static web application with a **GitHub Pages frontend** and a **Google Sheets + Google Apps Script backend database**.

---

## Project Structure

```text
pbnw-cmp-mats/
├── index.html               # Main application (Dashboard, Worker Register, Required Docs)
├── css/
│   └── styles.css           # Custom surfaces, dark mode palette, transitions
├── js/
│   ├── config.js            # Set your Apps Script Web App URL here
│   ├── seed.js              # Master agencies, document rules & 950-worker baseline generator
│   ├── api.js               # Google Apps Script REST client (CORS-safe GET/POST + cache)
│   └── app.js               # UI rendering, charts, filters, pagination, drawer & sync logic
├── backend/
│   ├── Code.gs              # Google Apps Script backend (Workers, AuditLog, Config sheets)
│   └── appsscript.json      # Apps Script V8 & Web App manifest
└── .nojekyll                # Disables Jekyll processing on GitHub Pages
```

---

## Step 1: Set Up the Google Sheets Backend (3 Minutes)

1. Go to [Google Sheets](https://sheets.google.com) and create a **New Spreadsheet** (e.g., `PBNW-CMP MATS Database`).
2. In the menu bar, open **Extensions → Apps Script**.
3. Delete any starter code in `Code.gs` and paste the entire contents of [`backend/Code.gs`](backend/Code.gs).
4. *(Optional)* In Apps Script **Project Settings** (gear icon), enable **Show "appsscript.json" manifest file in editor**, and replace its contents with [`backend/appsscript.json`](backend/appsscript.json) (sets timezone to `Asia/Kolkata`).
5. Click **Save** (`Ctrl+S`), then select `setupSheets` in the function dropdown and click **Run** once to grant spreadsheet permissions and create the `Workers`, `AuditLog`, and `Config` sheets.
6. Click **Deploy → New deployment**:
   - Click the gear icon next to *Select type* → choose **Web app**.
   - **Execute as:** `Me`
   - **Who has access:** `Anyone`
   - Click **Deploy**, authorize if prompted, and copy the **Web app URL** (it ends with `/exec`).

> **Single Login ID & Password Protection:** All website access and data writes require signing in with a single Login ID and Password stored in your private Google Sheet (`Config` tab → `loginId` and `loginPassword`), or set via the **MATS Database → Set Login ID & Password** menu in Google Sheets. Because credentials are verified server-side in `Code.gs`, nobody can view or alter your Google Sheet data without signing in.

---

## Step 2: Connect & Seed the Database

1. Open [`js/config.js`](js/config.js) and paste your Web App URL:
   ```js
   window.MATS_CONFIG = {
       APPS_SCRIPT_URL: 'https://script.google.com/macros/s/YOUR_DEPLOYMENT_ID/exec',
       POLL_INTERVAL_MS: 60000
   };
   ```
2. In your Google Sheet, open **MATS Database → Set Login ID & Password** (or fill in `loginId` and `loginPassword` in the `Config` tab).
3. Open the web app in your browser (or after deploying to GitHub Pages) and sign in with your Login ID and Password.
4. If your `Workers` sheet is empty, click **Seed 950 Baseline Workers** in the banner to populate your `Workers` sheet with the 950 reconciled baseline records in one batch.

---

## Step 3: Host the Frontend on GitHub Pages

1. Create a new repository on [GitHub](https://github.com/new) (e.g., `pbnw-cmp-mats`).
2. Upload all files from this folder (except you can keep `backend/` in the repo for reference — it won't affect GitHub Pages).
   - Via GitHub web UI: **Add file → Upload files**, drag the contents of `pbnw-cmp-mats/`, and commit to `main`.
   - Or via Git CLI:
     ```bash
     git init
     git add .
     git commit -m "Deploy PBNW-CMP MATS"
     git branch -M main
     git remote add origin https://github.com/<your-username>/pbnw-cmp-mats.git
     git push -u origin main
     ```
3. In your GitHub repository, go to **Settings → Pages**:
   - **Source:** `Deploy from a branch`
   - **Branch:** `main` / `/ (root)`
   - Click **Save**.
4. Wait ~1 minute and open `https://<your-username>.github.io/pbnw-cmp-mats/`.

---

## API Endpoints (`backend/Code.gs`)

| Method | Action | Description |
| :--- | :--- | :--- |
| `GET` | `?action=ping` | Public health check (returns service info and `authRequired: true`) |
| `POST` | `action: "login"` | Verifies `loginId` and `password` and returns a 12-hour HMAC-signed session token |
| `POST` | `action: "verify"` | Validates an existing session token |
| `POST` | `action: "list"` | Fetches all worker rows as normalized JSON (requires valid token) |
| `POST` | `action: "audit"` | Fetches recent entries from `AuditLog` (requires valid token) |
| `POST` | `action: "create"` | Inserts a new worker record (requires valid token) |
| `POST` | `action: "update"` | Updates checklist, reference numbers, PDF link, dates, and status in-place (requires valid token) |
| `POST` | `action: "delete"` | Removes a worker record and logs deletion to `AuditLog` (requires valid token) |
| `POST` | `action: "seed"` | Batch-inserts baseline workers into `Workers` sheet (requires valid token) |

> **Why `text/plain` for `POST`?** Browsers send an `OPTIONS` preflight for `application/json`, which Google Apps Script Web Apps do not handle. Sending JSON as `Content-Type: text/plain;charset=utf-8` avoids preflight and works natively from GitHub Pages.
