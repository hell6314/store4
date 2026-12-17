/*
 * OPTIONAL - Firebase cloud sync.
 *
 * Leave this as `null` to keep the data only in each browser (the default).
 *
 * To make every device that opens your website use the cloud automatically, paste your Firebase web config here
 * (Firebase console -> Project settings -> Your apps -> Web app -> "firebaseConfig"):
 *
 *   window.FIREBASE_CONFIG = {
 *     apiKey: "AIza...",
 *     authDomain: "your-project.firebaseapp.com",
 *     projectId: "your-project",
 *     storageBucket: "your-project.firebasestorage.app",
 *     messagingSenderId: "1234567890",
 *     appId: "1:1234567890:web:abcdef"
 *   };
 *
 * This is NOT a secret - it only tells the website which Firebase project to use. Access is protected by the login and
 * by the rules in firestore.rules. Never put a service-account key, admin key or password in this file.
 *
 * You can also skip this file and paste the same block in the app: Settings -> Cloud sync.
 */
window.FIREBASE_CONFIG = {
  apiKey: "AIzaSyDsCU6f9pERZ9rFKsnEFx11drztzU3Oxcw",

    authDomain: "login-d6da9.firebaseapp.com",

    projectId: "login-d6da9",

    storageBucket: "login-d6da9.firebasestorage.app",

    messagingSenderId: "294144024658",

    appId: "1:294144024658:web:337df02cca75441a24bf8b",

    measurementId: "G-GW4YJ5JSLF"
};


/*
 * Set this to true (together with the config above) when you host the app for shops: the sign-in page is then
 * always shown, and the "Use this device only" shortcuts are hidden, so nobody can open the app without logging in.
 */
window.FIREBASE_REQUIRE_LOGIN = true;

/*
 * Where the shop's data lives:
 *   true  (default) - synced to your Firebase database (every device sees the same data; uses your Firebase quota)
 *   false - LOGIN ONLY: Firebase just checks the email/password. Nothing is stored in Firebase's database;
 *           each shop's data stays in its own browser (separate per login) - use Settings -> Backup regularly.
 */
window.FIREBASE_SYNC = false;


/*
 * Set this to true (together with the config above) when you host the app for shops: the sign-in page is then
 * always shown, and the "Use this device only" shortcuts are hidden, so nobody can open the app without logging in.
 */
window.FIREBASE_REQUIRE_LOGIN = false;

/*
 * Where the shop's data lives (only matters when FIREBASE_REQUIRE_LOGIN = true):
 *   false (DEFAULT) - LOGIN ONLY. Firebase just checks the email/password. NOTHING is stored in your Firebase database.
 *                     Each shop either keeps its data in its own browser, or connects ITS OWN Firebase project
 *                     (Settings -> "Store my data in my own Firebase database").
 *   true  - the data of every shop is ALSO stored in THIS Firebase project's Firestore (you carry the load and the data).
 */
window.FIREBASE_SYNC = false;

/*
 * Can people create their own accounts on the sign-in page?
 *   false (DEFAULT, recommended when you sell the app) - no "Create account" link; you add each shop's login yourself:
 *                     Firebase console -> Authentication -> Users -> Add user.
 *   true  - the "Create account" link is shown. ALSO make sure sign-up is switched off in the Firebase console when
 *           you do not want strangers to register (see FIREBASE_SETUP.md, step 8), because the app alone cannot stop it.
 */
window.FIREBASE_ALLOW_SIGNUP = false;
