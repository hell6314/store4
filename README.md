# General Store Khata - Billing & Udhar Management

A free, lightweight website that replaces the paper billing book and the udhar (credit) notebook of a general store.
Plain HTML, CSS and JavaScript. No build step, no framework, no server, no paid service. Hosts free on **GitHub Pages**.

**Main workflow:** Add Customer → Create Bill → Record Payment → Track Remaining Udhar → Send Email Reminder → Bill becomes Paid.

---

## ⚠️ Read this first: where your data lives

By default all records are saved in **your browser's localStorage, on the device you are using** ("this device only" mode). You can optionally switch on **Cloud sync with Firebase** (see below) to share the data between devices.

- In this-device mode they are **not uploaded anywhere** and **do not sync** between your phone, shop computer or another browser.
  Opening the website on a different device shows an empty app.
- They are lost if you clear browser/site data, reset the browser, or use a private/incognito window.
- GitHub Pages only serves the *program*. It never sees your customers or bills.

**What to do:** use **one main device** for the shop, and press **Settings → Download backup** regularly (e.g. every evening or week).
Keep the `.json` file in Google Drive / email / WhatsApp-to-yourself. The app reminds you when the last backup is more than 7 days old.
To move to another device: download a backup on the old one, then **Settings → Restore from backup** on the new one.

Capacity is about 5 MB (several thousand bills). The app warns you if saving ever fails.

---

## Features

| Area | What you get |
|---|---|
| **Dashboard** | Total sales, payments received, total outstanding (udhar), customers, unpaid and partially paid bills, 14-day sales vs collection chart, bills-by-status chart, top udhar, recent bills and transactions |
| **Customers** | Add / edit / delete, name + phone + email + optional address, search by name or phone, filters (owing / clear), profile with full ledger, bills list and email history, optional **opening balance** to carry over old notebook udhar |
| **Billing** | Pick or add a customer, multiple items, automatic totals, ₹ or % discount, bill date, unique sequential bill numbers (`INV-0001`), amount paid at billing time, edit bills, print professional invoice, **download PDF**, view all previous bills |
| **Khata / Udhar** | Who owes what, how old the dues are, credit bills, full or partial payments (per bill, or a lump sum from the customer that clears the **oldest bills first**), automatic balances, full running-balance ledger |
| **Statuses** | Paid · Partially Paid · Unpaid - always calculated from the payments, so they can never go out of sync |
| **Email** | Bill email, payment confirmation, reminders for unpaid and partially paid bills, send manually from the customer profile. Works as an **email draft** by default, or sends automatically through your own free email service (see below) |
| **Transactions & reports** | Searchable transaction history, daily / weekly / monthly sales reports, money collected, pending payments, customer-wise outstanding, paid/unpaid filters, **CSV export** and **print** everywhere |
| **Data** | Backup & restore (JSON), CSV export of customers/bills/payments/transactions, demo data (clearable), undo for the last restore |
| **Design** | Responsive (phone, tablet, desktop), light and dark mode, confirmation before every delete, keyboard-friendly |

### Safety against mistakes
- **A payment can never be recorded twice by accident.** Every payment form carries a one-time token (double-clicks and repeated taps are ignored), an identical amount for the same bill/customer within 2 minutes asks for confirmation, and overpayments are rejected.
- Money is calculated in paise (whole numbers), so there are no floating-point rounding errors.
- Payments cannot be dated in the future or before the bill. Bills cannot be edited below what is already paid.
- Restoring a backup is validated first (structure, totals, orphan payments); a bad file changes nothing.
- If the browser refuses to save (storage full), the change is rolled back and you are told - nothing is half-saved.

---

## Run it on your computer (no installation)

Just double-click **`index.html`**. Everything works from a file.
(Or serve it: `python3 -m http.server 8000` and open http://localhost:8000.)

Click **Load demo data** on the dashboard to explore with realistic sample customers and bills. Remove it any time in **Settings → Clear demo data** (your own records are kept).

---

## Put it on the internet for free (GitHub Pages)

### 1. Create a GitHub account
Go to <https://github.com/signup> and sign up (free).

### 2. Create a repository
1. Click the **+** at the top right → **New repository**.
2. **Repository name:** e.g. `my-store-khata`.
3. Choose **Public** (GitHub Pages is free for public repositories; for private repositories it needs a paid plan).
   *Your customer data is never in the repository, so Public is safe - but don't put your own data files in it.*
4. Tick **Add a README file** only if you are going to upload through the website *and* want a first commit; otherwise leave everything unticked. Click **Create repository**.

### 3. Upload the files
**Option A - in the browser (easiest):**
1. Unzip the project on your computer.
2. In your new repository click **Add file → Upload files**.
3. Open the unzipped folder and drag **everything inside it** (`index.html`, the `css`, `js`, `email-backend`, `tests` folders, `README.md`, `.nojekyll` …) into the upload area.
   *Make sure `index.html` ends up at the top level of the repository, not inside another folder.*
   Folders are kept when you drag them in. If your browser can't drag folders, use Option B.
4. Scroll down, click **Commit changes**.

**Option B - with Git:**
```bash
cd general-store-khata
git init
git add .
git commit -m "General store khata"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/my-store-khata.git
git push -u origin main
```

### 4. Turn on GitHub Pages
1. In the repository open **Settings → Pages** (left menu).
2. Under **Build and deployment → Source** choose **Deploy from a branch**.
3. Under **Branch** choose **main** and folder **/ (root)**, then **Save**.
4. Wait 1-2 minutes and refresh the page. A banner shows your address:
   `https://YOUR-USERNAME.github.io/my-store-khata/`
5. Open it on your shop computer and phone. Tip: in Chrome on Android choose **⋮ → Add to Home screen** to get an app-like icon.

To update later, upload/replace files the same way - the site redeploys automatically. Your data stays in the browser and is not affected.

> The app uses relative paths and `#/...` addresses, so it works under a sub-path like `/my-store-khata/` with no configuration.

---

## Email notifications

You can send: **the bill**, a **payment confirmation**, a **reminder for unpaid bills** and a **reminder for partially paid bills** (the wording adapts automatically). Each email contains the customer name, bill number(s), original amount, amount already paid, remaining balance and your payment details (UPI ID and anything else you enter in Settings).
Reminders can be sent per bill (bills page), per customer (customer profile or Khata page) - one email lists all pending bills.

### 🔐 Security: no secrets in the website
A GitHub Pages site is public: anything in its JavaScript can be read by anyone. **This project contains no API keys or email passwords, and you must never add any.**
Automatic sending therefore goes through a small service *you* control, where the secrets are kept as private settings. The website only stores that service's address (and an access password) in **your browser**, never in the repository, and they are left out of backup files.

### Manual or Direct - you choose (Settings → Email notifications)
- **Manual** (default): the app writes the email and opens it as a draft; you press Send.
- **Direct**: the app sends through your email service (Option B or C below) with one click. Two optional extras: automatically email the bill when it is saved, and automatically email a payment confirmation when a payment is recorded (only when the customer has an email). Reminders are never automatic. If a direct send fails you get an error with a *Review* button, and nothing is lost. Direct mode without a service URL safely falls back to drafts.

### Professional email design
Bills, payment receipts and reminders are sent as a branded HTML email: coloured header with your shop name and contact details, itemised table, a clear balance-due panel (red when money is owed, green when paid), a "How to pay" box with your UPI ID, and a footer with your address. It looks the same in Gmail, Outlook and on phones. In Manual mode press **Open in Gmail with design**: it copies the designed email and opens Gmail; click in the message and press Ctrl+V, then Send. (A web page cannot put HTML into your email app by itself - that is a browser/email limitation. For no pasting at all, use **Direct** mode with the free email service below.) Use **Preview** in the email window to see it, and **Copy formatted** to paste the designed version into your own email app (draft links can only carry plain text). If you edit the wording before sending directly, the edited text is sent in the same branded frame.
*Already deployed the email service? Replace its code with the new `email-backend` version (the size limit for HTML was raised) and redeploy.*

### Option A - Email draft (default, nothing to set up)
Click **Send reminder / Email bill**. The app writes the polite, complete email for you; you can edit it, then press:
- **Open in email app** (mailto:) or **Open in Gmail** → the draft opens, you press *Send*, or
- **Copy text** → paste into WhatsApp / any app.

The app records it in the customer's email history as "Draft opened". It cannot know whether you pressed Send.

### Option B - Automatic sending with Google Apps Script (free, ~5 minutes, recommended)
Mail is sent from your own Gmail account (free accounts: roughly 100 emails/day).
1. Open <https://script.google.com> → **New project**.
2. Delete the sample code and paste the whole of [`email-backend/google-apps-script/Code.gs`](email-backend/google-apps-script/Code.gs).
3. Click the ⚙ **Project settings** → **Script properties** → **Add script property**:
   `ACCESS_KEY` = a long random password you invent (20+ characters). *(Optional: `DAILY_LIMIT` = `80`.)*
4. **Deploy → New deployment** → gear icon → **Web app**. *Execute as:* **Me**. *Who has access:* **Anyone**. **Deploy**, then approve the Google permission prompts (use *Advanced → Go to project* if Google says the app is unverified - it's your own script).
5. Copy the **Web app URL** (ends in `/exec`).
6. In the website: **Settings → Email notifications** → paste the URL and the same `ACCESS_KEY` → **Save email settings** → **Send test email**.

If you edit the script later: **Deploy → Manage deployments → ✏ → Version: New version → Deploy**.

*How secure is it?* Your Gmail login never leaves Google. The access key stops strangers from using your endpoint, but because the website is static, the key is stored in your browser and sent with each request (like a password you typed into a form) - so keep your browser profile private, and change the `ACCESS_KEY` in the script if you ever think it leaked. The script also has a daily send limit.

### Option C - Cloudflare Worker + Resend (use your own domain)
For a professional sender address (e.g. `bills@yourshop.com`). See [`email-backend/cloudflare-worker/worker.js`](email-backend/cloudflare-worker/worker.js):
1. Create free accounts at Cloudflare and Resend; verify your domain in Resend; create a Resend API key.
2. `cd email-backend/cloudflare-worker && npx wrangler deploy`
3. Add the secrets (stored encrypted on Cloudflare, never in code):
   ```bash
   npx wrangler secret put RESEND_API_KEY
   npx wrangler secret put ACCESS_KEY        # the password you will also type into the app
   npx wrangler secret put FROM_EMAIL        # Sharma Store <bills@yourshop.com>
   npx wrangler secret put ALLOWED_ORIGIN    # https://YOUR-USERNAME.github.io
   ```
4. Paste the Worker URL and the access key into **Settings → Email notifications**.

Any other service that accepts a JSON `POST` and replies `{ "ok": true }` also works. The request body is:
`{ to, subject, text, html, fromName, replyTo, accessKey }`.

---

## Items and barcode scanning

**Items** (sidebar) is your product list: name, barcode, price. On **Create New Bill** press **Scan barcode** and point the phone camera at a product: the item list appears, the item is added to the bill with its price (scanning it again adds +1 quantity), and unknown barcodes offer to save a new item. **Pick from item list** works without a camera, and a USB/Bluetooth barcode gun works too (it types the digits into the barcode box).
- The camera needs **https** (GitHub Pages is https) or `localhost`, and you must allow camera access. Chrome on Android uses the built-in scanner; other browsers load the free ZXing library from a CDN (internet needed the first time).
- Demo data includes 24 items with fake barcodes you can type in to try it.

## Cloud sync with Firebase (optional, free Spark plan)

**Full click-by-click guide with a login page: see `FIREBASE_SETUP.md`.** **Two-project model (best for reselling):** login on your Firebase project, each shop's data in the shop's own project (Settings → "Store my data in my own Firebase database") - see `FIREBASE_SETUP.md`. Set `window.FIREBASE_SYNC = false` for **login only** (no shop data in your Firebase database). Set `window.FIREBASE_REQUIRE_LOGIN = true` in `js/firebase-config.js` to make the sign-in page mandatory (for shops you host).


1. Go to <https://console.firebase.google.com> → **Add project** (Analytics not needed).
2. **Build → Authentication → Get started → Sign-in method → Email/Password → Enable.**
3. **Build → Firestore Database → Create database** (production mode, any nearby region).
4. Firestore **Rules** tab: paste the contents of `firestore.rules` → **Publish**.
5. **Authentication → Settings → Authorized domains → Add** `YOURNAME.github.io`.
6. **Project settings → Your apps → Web (`</>`)** → register → copy the `firebaseConfig` block.
7. Either paste it in the app at **Settings → Cloud sync → Turn on** (per device), or into `js/firebase-config.js` (all devices use the cloud automatically).
8. The app asks you to **Create account** (first time), then offers to upload the data already on this device.
9. After creating your owner account, turn sign-ups off if you can (Authentication → Settings → User actions → disable "Enable create (sign-up)"), and/or use the email-lock variant in `firestore.rules`.

The web config is **not a secret**; the login plus `firestore.rules` (each user can only touch `users/<own uid>/…`) protect the data. Email-service URL/key, theme and backup time stay on the device and are never uploaded. Works offline (changes upload when you are back online); other devices update live.
**Know the limits:** last change wins if two devices edit the same record at once; two devices creating bills *while both offline* can end up with the same bill number; Firebase sign-in does not work when opening `index.html` from a file (use GitHub Pages or `localhost`); free-plan quotas are generous for a shop (about 50k reads / 20k writes per day) but not unlimited. Keep downloading backups.
**Test status:** the Firebase logic is tested against an in-memory fake of the SDK; it could not be run against real Firebase here, so do a quick trial (add a customer, open on a second device) before relying on it.

## Security

**What is built in**
- All customer/shop text is HTML-escaped everywhere; `tests/e2e_security.py` injects script payloads into every stored field and opens every page, dialog, preview and email - nothing executes.
- A Content-Security-Policy (in `index.html`) blocks inline and eval scripts, other script hosts, plugins and base-tag tricks. The page also refuses to be embedded in another site (clickjacking).
- CSV exports neutralise spreadsheet-formula injection; backups/cloud data are stripped of `__proto__`-style keys; email subjects can't carry header injection.
- Firebase: each user can only touch `users/<own uid>/...`, only the known collections (see `firestore.rules`). No secrets live in the website. The email service key lives only in your service's script properties / Worker secrets and (as the access key) in your browser's settings; the Apps Script service also has a daily send cap.
- Cloud mode: optional **auto sign-out when idle** (Settings → Cloud sync) for shared computers.

**Do these after setup**
1. Firebase: Authentication → Settings → User actions → **disable "Enable create (sign-up)"** once your owner/shop accounts exist (create shop accounts in Authentication → Users → Add user).
2. Google Cloud console → APIs & Services → Credentials → your Firebase *Browser key* → **Application restrictions: HTTP referrers** → add `https://YOURNAME.github.io/*` (or your domain). The key is public by design; this stops other sites using your quota.
3. Optional email lock in `firestore.rules` (one allowed email).
4. Keep downloading JSON backups.

**Known limits (be honest with customers)**
- *This-device mode has no login*: anyone who can open the browser profile can see the data. Use cloud mode (real login) for shops that need privacy.
- The Firebase SDK (Google CDN) and ZXing (jsDelivr) are loaded from those CDNs without integrity hashes. For maximum safety download them into a `vendor/` folder, change the two URLs (`js/cloud.js`, `js/scanner.js`) and tighten `script-src` in the CSP.
- GitHub Pages cannot send HTTP security headers, so the CSP is a `<meta>` tag (no `frame-ancestors`; the frame-buster covers it). Putting Cloudflare in front of your domain lets you add real headers.
- Last-write-wins in cloud mode; anyone with a shop's login (and its email access key) can send email as that shop (capped per day).
- This was self-tested, not a professional penetration test. Before selling widely, have one done.

## Using the app day to day

1. **Customers → Add customer** (name and 10-digit mobile are required; email and address are optional). Moving from a paper khata? Enter their old balance as *Old udhar / opening balance*.
2. **Create New Bill** → choose the customer, add items (previous item names and prices are suggested), optional discount, and enter *Amount paid now* - or press **All on udhar** for a credit sale → **Save bill**.
3. On the bill page: **Print**, **Download PDF**, **Email bill**, **Record payment**.
4. **Khata / Udhar** shows everyone who owes money, with how many days it has been pending. Press **Receive** for a payment (a lump sum is applied to the oldest bills first) and the bell icon for a reminder.
5. When the balance reaches zero the bill automatically becomes **Paid**.
6. Made a wrong payment entry? Delete it from the bill page or the customer ledger (with confirmation) and enter it again.

**Printing:** *Print* opens the browser print dialog with only the invoice (A4). Choose **Save as PDF** there for a text-based PDF. **Download PDF** creates an image-based A4 PDF directly (looks identical to the screen, including ₹ and Hindi names, but text can't be selected).

---

## Project structure

```
index.html              Entry point (GitHub Pages serves this)
.nojekyll               Tells GitHub Pages to serve files as they are
css/
  styles.css            Layout, components, light/dark themes, responsive rules
  print.css             Print styles for invoices and reports
js/
  core.js               ★ All business logic: customers, bills, payments, ledger, reports,
                          backup/restore, demo data. No DOM access - unit-testable in Node.
  storage.js            ★ localStorage adapter (the only place that knows where data is kept)
  email.js              Email templates, send-via-service, draft links (no secrets)
  pdf.js                Dependency-free invoice → PDF
  ui.js, common.js      Modals, toasts, tables, forms, shared helpers
  charts.js             Small SVG charts
  invoice.js            Invoice HTML / print / PDF
  dialogs.js            Customer form, payment dialogs, email composer, delete confirmations
  views/                One file per page (dashboard, customers, billform, bills, khata,
                          transactions, reports, settings)
  app.js                Router, navigation, theme, start-up
email-backend/          Optional email services (Google Apps Script, Cloudflare Worker)
tests/
  core.test.js          46 logic tests          →  node tests/core.test.js
  cloud.test.js         10 cloud-adapter tests  →  node tests/cloud.test.js
  e2e.py                60 real-browser checks   →  python3 tests/e2e.py
  e2e_features.py       88 checks: scanner, email modes, cloud (fake SDK)  →  python3 tests/e2e_features.py
  e2e_security.py       13 security checks (script injection, CSP)  →  python3 tests/e2e_security.py
  fake-firebase.js      in-memory Firebase stand-in used by the tests
js/cloud.js             Firebase sign-in + Firestore adapter (optional)
js/firebase-config.js   paste your Firebase web config here (optional)
firestore.rules         security rules to publish in Firebase
js/scanner.js           camera barcode scanner
```

### Adding a cloud database later
The app is split so that storage can be replaced without touching the screens. `Khata.init(adapter)` accepts any object with:

```js
{ load() -> state | null, save(state), saveSnapshot?(json), loadSnapshot?(), clearSnapshot?() }   // sync or Promise
```

`js/storage.js` is the localStorage version. `js/cloud.js` is exactly such an adapter for Firebase. For Supabase, Google Sheets, etc. write another with the same methods.
Because every change goes through one function (`tx()` in `core.js`), saving to a cloud database is a single place. 

---

## Tests

```bash
node tests/core.test.js     # business logic: totals, discounts, payments, duplicate protection,
                            # ledger, reports, backup/restore, tampered files, demo data (no install needed)
node tests/cloud.test.js    # Firebase adapter vs. a fake SDK
python3 tests/e2e_features.py  # scanner (mocked camera), email modes, cloud sign-in flow
python3 tests/e2e.py        # drives the real UI in Chromium with Playwright (pip install playwright)
```

What the browser test covers: adding/editing customers and validation errors, bill creation and totals, discount rounding, double-click and duplicate payment protection, overpayment rejection, paid/partial/unpaid status changes, email draft and mocked email service (success and failure), PDF download validity, print output, CSV export, search and filters, reports, backup → delete everything → restore, rejection of invalid backups, refresh persistence, dark mode, demo data clear, delete confirmations, and phone-size layout (no horizontal scrolling).

---

## Limitations (by design, to keep it simple and free)

- **Sync between devices only if you enable Firebase**; single owner login, no staff roles.
- **No GST/tax breakdown** - totals are item amounts minus discount. (GSTIN can be printed in the header.)
- **No stock/inventory tracking** (items are only a price list).
- **Download PDF is image-based** (use *Print → Save as PDF* for selectable text).
- **Reminders are sent when you press the button** - a static website cannot run in the background to send scheduled emails.
- Dates use the device's calendar; payments and bills cannot be dated in the future.

## Browser support
Current Chrome, Edge, Firefox and Safari (desktop, Android, iOS). Uses the native `<dialog>` element and `localStorage`.

## License
Free to use and modify for your own shop.
