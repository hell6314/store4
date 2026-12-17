# Firebase login setup (about 15 minutes, free)

This gives your website a **sign-in page**. Firebase checks the email and password; only people with an account can open the app, and each person sees only their own shop's data.

## The simple plan (read this first)

1. **Your login project** = only the list of people allowed in. No Firestore database in it. Nothing of the shops is saved there.
2. In `js/firebase-config.js` put your config and `window.FIREBASE_REQUIRE_LOGIN = true`. Leave `FIREBASE_SYNC = false` and `FIREBASE_ALLOW_SIGNUP = false` (the defaults).
3. **Nobody can create their own account**: the sign-in page has no "Create account" link. You add each shop yourself: Firebase console → **Authentication → Users → Add user** (email + password).
4. Also switch off sign-up in the console (step 8 below), because the app alone cannot stop someone calling Firebase directly.
5. Each shop's data stays on its device, or - if the shop wants it on all its devices - in **the shop's own Firebase project** (next section). Never in yours.

## Choose: login only, or login + cloud data

In `js/firebase-config.js`:

| Setting | What happens | Load on your Firebase |
|---|---|---|
| `window.FIREBASE_SYNC = false` | **Login only.** Firebase just checks email + password. Shop data stays in the shop's own browser (a separate set per login). Nothing is stored in your database. | Almost none (only sign-ins; Authentication's free allowance is very generous) |
| `window.FIREBASE_SYNC = true` (you must set it) | Login **and** data synced between the shop's phone and computer, kept in your Firestore. | Reads/writes count against your free quota |

**Login only** is the easy way to sell to many shops without carrying their data or database costs. The trade-off: no automatic sync, and the data is lost if the shop clears its browser - so they must press **Backup** in Settings regularly (you can sell "weekly backup reminder + restore help" as part of support). If you use login only, **skip step 3 below (Firestore)**. A shop that wants sync can later use its own Firebase project (Settings -> Cloud sync in a non-hosted copy) or you can switch it to `true` for a higher plan.

## Best for selling: login on YOUR project, each shop's data on ITS OWN project

This is the setup that keeps you free of other people's data and database load:

| | Who owns it | Used for |
|---|---|---|
| **Login project** (you make it once, steps 1-2 and 4-9 below, no Firestore needed) | You | Only decides who may open the app |
| **Data project** (each shop makes its own free one) | The shop | Stores that shop's customers, bills, payments |

Set in `js/firebase-config.js`: `FIREBASE_REQUIRE_LOGIN = true` and `FIREBASE_SYNC = false`. Nothing of the shop is stored in your project.

**What each shop does once (you can do it for them in 15 minutes - it is a great paid "setup" service):**
1. The shop owner creates a free Firebase project with their own Google account (e.g. `sharma-store-data`).
2. **Authentication → Sign-in method → Email/Password → Enable.**
3. **Firestore Database → Create database** (production mode, `asia-south1`). **Rules** tab → paste `firestore.rules` → **Publish.**
4. **Authentication → Settings → Authorized domains → add** your app's website address.
5. Register a Web app (`</>`) and copy its `firebaseConfig`.
6. In the app: sign in with the login you gave them → **Settings → "Store my data in my own Firebase database"** → paste → Connect. The app asks for a database password once: press **"First time? Create my database account"** and use **the same email and password as the login** (then it signs in to both automatically from then on).
7. Press **Upload** when asked to move the data already on the device.

Notes: the shop's password is sent only to Google (both projects), never to you. If the shop later changes the login password, it must also change it in its own project (Authentication → Users) or it will see the "Unlock your data" screen and can type the old one. If the shop stops paying, you remove their login; their data stays safe in their own project and they can export it.

## 1. Create the Firebase project
1. Open <https://console.firebase.google.com> and sign in with a Google account (use one you will keep, e.g. your business Gmail).
2. **Create a project** → name it (e.g. `my-khata`) → you can turn **Google Analytics off** → Create.

## 2. Turn on email + password login
1. Left menu **Build → Authentication → Get started**.
2. **Sign-in method** tab → **Email/Password** → switch **Enable** on → Save.

## 3. Create the database
1. **Build → Firestore Database → Create database**.
2. Choose **Production mode** and a region close to you (e.g. `asia-south1` Mumbai) → Enable.
3. Open the **Rules** tab, delete what is there, paste the whole contents of `firestore.rules` from this project → **Publish**.
   (These rules are what keep one shop from seeing another's data. Do not skip this.)

## 4. Register the web app and copy its config
1. Project overview → click the **`</>`** (Web) icon → app nickname `khata-web` → **Register app** (no hosting needed).
2. You will see a block starting `const firebaseConfig = { apiKey: ..., authDomain: ..., projectId: ..., appId: ... }`. **Copy it.**

## 5. Connect it to the website
Open `js/firebase-config.js` and set:

```js
window.FIREBASE_CONFIG = {
  apiKey: "AIza...",
  authDomain: "my-khata.firebaseapp.com",
  projectId: "my-khata",
  storageBucket: "my-khata.firebasestorage.app",
  messagingSenderId: "123456789",
  appId: "1:123456789:web:abcdef"
};
window.FIREBASE_REQUIRE_LOGIN = true;   // the sign-in page is always shown
window.FIREBASE_SYNC = false;           // login only (default): no shop data in your database
window.FIREBASE_ALLOW_SIGNUP = false;   // no public "Create account" link (default)
```

(These values are not secrets. Never paste a "service account" key anywhere.)
Commit and push to GitHub; GitHub Pages will update in a minute.

## 6. Allow your website address
**Authentication → Settings → Authorized domains → Add domain** → `YOURNAME.github.io` (or your own domain, e.g. `app.yourbrand.in`). Without this, sign-in shows "This website address is not allowed yet".

## 7. Create the accounts
- **Every account (yourself too):** Firebase console → **Authentication → Users → Add user** → their email + a temporary password. Send them the link and password; they can use **Forgot password?** to change it.

## 8. Lock the door (important)
1. After your accounts exist: **Authentication → Settings → User actions → untick "Enable create (sign-up)"**. Now nobody can register themselves. (To add a shop later, just add the user from the console - that works even with sign-up off.)
2. Google Cloud console (<https://console.cloud.google.com>, same project) → **APIs & Services → Credentials → Browser key** → *Application restrictions* → **Websites** → add `https://YOURNAME.github.io/*` (and your domain) → Save. This stops other websites from using your Firebase quota.
3. Optional: the email-only lock in `firestore.rules`.

## 9. Test it
1. Open the website in a private/incognito window → you must see the **Sign in** page, not the app.
2. Try a wrong password → "Wrong email or password."
3. Sign in, add a customer, then open the site on your phone, sign in again → the same customer is there.
4. Settings → **Cloud sync** → try **Sign out**, and "Auto sign-out when idle".

## Common problems
| Message | Fix |
|---|---|
| "This website address is not allowed yet" | Step 6 (Authorized domains) |
| "Email/password sign-in is switched off" | Step 2 |
| "Access denied by the Firestore security rules" | Step 3: publish `firestore.rules` |
| "New accounts are switched off" | You disabled sign-up: add the user in the console (step 7) |
| Nothing but the normal app, no login page | `FIREBASE_CONFIG` is still `null`, or the push has not finished |
| Works on the website but not as a file | Firebase login needs `https://` (GitHub Pages) or `localhost`, not `file://` |

## Free limits
The free (Spark) plan is enough for about 10–20 small shops (roughly 50,000 reads and 20,000 writes a day, shared). If you grow, switch the project to the pay-as-you-go plan in Firebase; light shops then cost only a few rupees a month each.
