/*!
 * Optional cloud storage with Firebase (Authentication + Cloud Firestore).
 *
 * Why this is safe on a public website
 *  - The Firebase "web config" (apiKey, projectId ...) is NOT a secret. It only says which project to talk to.
 *    Real protection is (1) the login and (2) the Firestore security rules in /firestore.rules, which only let a
 *    signed-in user read/write their own data under  users/{their uid}/...
 *  - No admin keys or service-account files are ever used or needed.
 *
 * How the data is stored
 *  Every customer / bill / payment / item / email-log entry is its own small Firestore document
 *  (users/{uid}/customers/{id}, .../bills/{id}, ...), so a big shop never hits the 1 MB document limit and only
 *  changed records are uploaded. Shop settings are one document (users/{uid}/meta/settings); the email-service
 *  URL / access key, the theme and the last-backup time stay on the device (never uploaded).
 *
 *  Firestore's offline cache is switched on, so the app keeps working without internet and uploads when it returns.
 *  Changes made on another phone/computer arrive live.
 *
 * The SDK is loaded from Google's CDN only when cloud mode is on. Tests inject a fake SDK through
 * window.__KHATA_FIREBASE_SDK__ (see tests/fake-firebase.js).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(root);
  else root.KhataCloud = factory(root);
})(typeof self !== 'undefined' ? self : this, function (root) {
  'use strict';

  var SDK_VERSION = '10.14.1';
  var SDK_BASE = 'https://www.gstatic.com/firebasejs/' + SDK_VERSION + '/';
  var COLS = ['customers', 'bills', 'payments', 'products', 'emailLog'];
  var ALL = COLS.concat(['meta']);
  var LOCAL_ONLY = ['emailEndpoint', 'emailAccessKey', 'theme', 'lastBackupAt'];
  var KEY_MODE = 'gsk.v1.mode', KEY_CONFIG = 'gsk.v1.fbconfig', KEY_LOCAL = 'gsk.v1.local', KEY_SNAP = 'gsk.v1.snapshot', KEY_DECLINED = 'gsk.v1.migrate.declined', KEY_DATACFG = 'gsk.v1.dataconfig';
  var BATCH_LIMIT = 400;

  /* ------------------------------ helpers ------------------------------ */
  function ls() { try { return root.localStorage || null; } catch (e) { return null; } }
  function lsGet(k) { try { var s = ls(); return s ? s.getItem(k) : null; } catch (e) { return null; } }
  function lsSet(k, v) { try { var s = ls(); if (s) s.setItem(k, v); } catch (e) { /* ignore */ } }
  function lsDel(k) { try { var s = ls(); if (s) s.removeItem(k); } catch (e) { /* ignore */ } }

  /** JSON with sorted keys - Firestore does not keep key order, so comparisons must not depend on it. */
  function canon(v) {
    if (v === null || typeof v !== 'object') return JSON.stringify(v === undefined ? null : v);
    if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
    return '{' + Object.keys(v).sort().filter(function (k) { return v[k] !== undefined; }).map(function (k) { return JSON.stringify(k) + ':' + canon(v[k]); }).join(',') + '}';
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function memStore() {
    var data = {};
    return { get: function () { return data; }, set: function (o) { data = o; } };
  }
  /** Device-only settings (never uploaded). */
  function deviceStore() {
    return {
      get: function () { try { return JSON.parse(lsGet(KEY_LOCAL) || '{}') || {}; } catch (e) { return {}; } },
      set: function (o) { lsSet(KEY_LOCAL, JSON.stringify(o)); }
    };
  }

  /* ------------------------------ configuration & mode ------------------------------ */
  function parseConfig(text) {
    text = String(text || '').trim();
    if (!text) return { ok: false, error: 'Paste the firebaseConfig from the Firebase console first.' };
    var cfg = {};
    var re = /["']?([A-Za-z]\w*)["']?\s*:\s*["']([^"']*)["']/g, m;
    while ((m = re.exec(text))) cfg[m[1]] = m[2];
    var need = ['apiKey', 'authDomain', 'projectId', 'appId'];
    var missing = need.filter(function (k) { return !cfg[k]; });
    if (missing.length) return { ok: false, error: 'The configuration is missing: ' + missing.join(', ') + '. Copy the whole firebaseConfig block from Project settings -> Your apps.' };
    var keep = {};
    ['apiKey', 'authDomain', 'projectId', 'storageBucket', 'messagingSenderId', 'appId', 'measurementId'].forEach(function (k) { if (cfg[k]) keep[k] = cfg[k]; });
    return { ok: true, config: keep };
  }
  function getConfig() {
    if (loginRequired()) return root.FIREBASE_CONFIG;
    var stored = lsGet(KEY_CONFIG);
    if (stored) { try { var c = JSON.parse(stored); if (c && c.apiKey) return c; } catch (e) { /* ignore */ } }
    return root.FIREBASE_CONFIG && root.FIREBASE_CONFIG.apiKey ? root.FIREBASE_CONFIG : null;
  }
  /** The shop's OWN Firebase project for its data (separate from the login project). */
  function getDataConfig() { var s = lsGet(KEY_DATACFG); if (!s) return null; try { var c = JSON.parse(s); return c && c.apiKey ? c : null; } catch (e) { return null; } }
  function saveDataConfig(cfg) { lsSet(KEY_DATACFG, JSON.stringify(cfg)); }
  function clearDataConfig() { lsDel(KEY_DATACFG); }
  function saveConfig(cfg) { lsSet(KEY_CONFIG, JSON.stringify(cfg)); }
  function clearConfig() { lsDel(KEY_CONFIG); }
  /** 'cloud' only when a configuration exists AND the shopkeeper switched it on (or filled js/firebase-config.js). */
  /** false = login-only: Firebase checks the password, but the shop's data stays on the device (nothing is written to Firestore). */
  function syncEnabled() { return loginRequired() ? root.FIREBASE_SYNC === true : true; }   // hosted mode: login only unless you explicitly turn sync on
  function signupAllowed() { return !loginRequired() || root.FIREBASE_ALLOW_SIGNUP === true; }
  function loginRequired() { return !!(root.FIREBASE_CONFIG && root.FIREBASE_CONFIG.apiKey && root.FIREBASE_REQUIRE_LOGIN); }
  function mode() {
    if (loginRequired()) return 'cloud';          // hosted/for-sale setup: no way around the login page
    var m = lsGet(KEY_MODE);
    if (m === 'local') return 'local';
    if (!getConfig()) return 'local';
    return m === 'cloud' || (root.FIREBASE_CONFIG && root.FIREBASE_CONFIG.apiKey) ? 'cloud' : 'local';
  }
  function setMode(m) { lsSet(KEY_MODE, m === 'cloud' ? 'cloud' : 'local'); }

  /* ------------------------------ SDK / auth ------------------------------ */
  function loadSdk() {
    if (root.__KHATA_FIREBASE_SDK__) return Promise.resolve(root.__KHATA_FIREBASE_SDK__);
    return Promise.all([import(SDK_BASE + 'firebase-app.js'), import(SDK_BASE + 'firebase-auth.js'), import(SDK_BASE + 'firebase-firestore.js')]).then(function (mods) {
      return Object.assign({}, mods[0], mods[1], mods[2]);
    }).catch(function (e) {
      var err = new Error('Could not load Firebase. Check your internet connection, then try again.');
      err.cause = e; throw err;
    });
  }

  var AUTH_MESSAGES = {
    'auth/invalid-credential': 'Wrong email or password.', 'auth/wrong-password': 'Wrong email or password.', 'auth/user-not-found': 'Wrong email or password.',
    'auth/invalid-email': 'That email address does not look right.', 'auth/missing-password': 'Enter your password.',
    'auth/email-already-in-use': 'An account with this email already exists. Use "Sign in" instead.',
    'auth/weak-password': 'Choose a password with at least 6 characters.',
    'auth/too-many-requests': 'Too many attempts. Wait a few minutes and try again.',
    'auth/network-request-failed': 'No internet connection. Check your network and try again.',
    'auth/operation-not-allowed': 'Email/password sign-in is switched off in your Firebase project (Authentication -> Sign-in method).',
    'auth/unauthorized-domain': 'This website address is not allowed yet. In Firebase: Authentication -> Settings -> Authorized domains -> add it.',
    'auth/invalid-api-key': 'The Firebase API key in your configuration is not valid.',
    'auth/api-key-not-valid': 'The Firebase API key in your configuration is not valid.',
    'auth/admin-restricted-operation': 'New accounts are switched off in this Firebase project. Ask the owner, or sign in with an existing account.'
  };
  function friendly(err) {
    var code = err && err.code;
    if (code && AUTH_MESSAGES[code]) return AUTH_MESSAGES[code];
    if (code === 'permission-denied') return 'Access denied by the Firestore security rules. Publish the rules from the firestore.rules file in your Firebase console.';
    if (code === 'unavailable') return 'Cannot reach Firebase right now. You may be offline.';
    return (err && err.message) ? err.message : 'Something went wrong.';
  }

  function connect(config, name) {
    return loadSdk().then(function (sdk) {
      var app = name ? sdk.initializeApp(config, name) : sdk.initializeApp(config);
      var auth = sdk.getAuth(app);
      var db;
      try {
        db = sdk.initializeFirestore(app, { localCache: sdk.persistentLocalCache({ tabManager: sdk.persistentMultipleTabManager() }) });
      } catch (e) { db = sdk.getFirestore(app); }
      return {
        sdk: sdk, app: app, auth: auth, db: db,
        waitForUser: function () {
          return new Promise(function (resolve) {
            var done = false, un = null;
            un = sdk.onAuthStateChanged(auth, function (u) { if (done) return; done = true; if (un) un(); resolve(u || null); });
            if (done && un) un();
          });
        },
        signIn: function (e, p) { return sdk.signInWithEmailAndPassword(auth, e, p).then(function (c) { return c.user; }); },
        signUp: function (e, p) { return sdk.createUserWithEmailAndPassword(auth, e, p).then(function (c) { return c.user; }); },
        resetPassword: function (e) { return sdk.sendPasswordResetEmail(auth, e); },
        signOut: function () { return sdk.signOut(auth); }
      };
    });
  }

  /* ------------------------------ the storage adapter ------------------------------ */
  function CloudAdapter(sdk, db, uid, opts) {
    opts = opts || {};
    this.sdk = sdk; this.db = db; this.uid = uid;
    this.localStore = opts.localStore || memStore();
    this.firstTimeout = opts.firstTimeout || 7000;
    this.view = {}; ALL.forEach(function (n) { this.view[n] = new Map(); }, this);
    this.unsubs = []; this.attached = false;
    this.queue = Promise.resolve(); this.pending = 0; this.lastError = null;
    this.extCb = null; this.statusCb = null; this.timer = null;
    this.snapshotMem = null;
  }
  CloudAdapter.prototype._col = function (name) { return this.sdk.collection(this.db, 'users', this.uid, name); };
  CloudAdapter.prototype._status = function () {
    if (this.statusCb) this.statusCb({ state: this.lastError ? 'error' : this.pending > 0 ? 'saving' : 'synced', pending: this.pending, error: this.lastError });
  };

  /** Rebuild one collection's view from a snapshot. Returns true if something differs from what we had. */
  CloudAdapter.prototype._apply = function (name, snap, initial) {
    var next = new Map();
    snap.docs.forEach(function (d) { next.set(d.id, canon(d.data())); });
    var prev = this.view[name], changed = false;
    if (!initial) {
      next.forEach(function (v, k) { if (prev.get(k) !== v) changed = true; });
      prev.forEach(function (v, k) { if (!next.has(k)) changed = true; });
    }
    this.view[name] = next;
    return changed;
  };
  CloudAdapter.prototype._notify = function () {
    var self = this;
    clearTimeout(this.timer);
    this.timer = setTimeout(function () { if (self.extCb) self.extCb(); }, 250);
  };

  CloudAdapter.prototype._attach = function () {
    var self = this, failure = null;
    var waits = ALL.map(function (name) {
      return new Promise(function (resolve) {
        var first = true;
        var timer = setTimeout(function () { if (first) { first = false; resolve(); } }, self.firstTimeout);   // offline with an empty cache
        var unsub = self.sdk.onSnapshot(self._col(name), function (snap) {
          if (first) {
            self._apply(name, snap, true);
            if (snap.metadata && snap.metadata.fromCache && snap.empty) return;            // wait for the server's answer
            first = false; clearTimeout(timer); resolve();
          } else if (self._apply(name, snap, false)) self._notify();
          self._status();
        }, function (err) {
          self.lastError = err; self._status();
          if (first) { first = false; clearTimeout(timer); failure = failure || err; resolve(); }
        });
        self.unsubs.push(unsub);
      });
    });
    return Promise.all(waits).then(function () { self.attached = true; if (failure) { var e = new Error(friendly(failure)); e.code = failure.code; throw e; } });
  };

  CloudAdapter.prototype._build = function () {
    var self = this, out = { app: 'general-store-khata', schemaVersion: 1 };
    var settingsJson = this.view.meta.get('settings');
    var any = !!settingsJson;
    COLS.forEach(function (c) {
      var arr = [];
      self.view[c].forEach(function (json) { arr.push(JSON.parse(json)); });
      if (arr.length) any = true;
      var key = c === 'emailLog' ? 'at' : 'createdAt';
      arr.sort(function (a, b) { return String(a[key] || '') < String(b[key] || '') ? -1 : String(a[key] || '') > String(b[key] || '') ? 1 : String(a.id) < String(b.id) ? -1 : 1; });
      out[c] = arr;
    });
    if (!any) return null;
    out.settings = Object.assign(settingsJson ? JSON.parse(settingsJson) : {}, this.localStore.get());
    return out;
  };

  CloudAdapter.prototype.load = function () {
    var self = this;
    var ready = this.attached ? Promise.resolve() : this._attach();
    return ready.then(function () { return self._build(); });
  };

  CloudAdapter.prototype._diff = function (snap) {
    var self = this, ops = [], want = {};
    COLS.forEach(function (c) {
      var m = new Map();
      (snap[c] || []).forEach(function (item) { if (item && item.id) m.set(String(item.id), canon(item)); });
      want[c] = m;
    });
    var settings = clone(snap.settings || {}), local = {};
    LOCAL_ONLY.forEach(function (k) { if (k in settings) { local[k] = settings[k]; delete settings[k]; } });
    this.localStore.set(local);
    want.meta = new Map([['settings', canon(settings)]]);
    ALL.forEach(function (name) {
      var cur = self.view[name], w = want[name];
      w.forEach(function (json, id) { if (cur.get(id) !== json) ops.push({ t: 'set', col: name, id: id, json: json }); });
      cur.forEach(function (json, id) { if (!w.has(id)) ops.push({ t: 'del', col: name, id: id }); });
      self.view[name] = w;      // optimistic: our own echo from Firestore will then match and be ignored
    });
    return ops;
  };

  CloudAdapter.prototype._commit = function (ops) {
    var self = this, p = Promise.resolve();
    for (var i = 0; i < ops.length; i += BATCH_LIMIT) {
      (function (chunk) {
        p = p.then(function () {
          var batch = self.sdk.writeBatch(self.db);
          chunk.forEach(function (op) {
            var ref = self.sdk.doc(self.db, 'users', self.uid, op.col, op.id);
            if (op.t === 'set') batch.set(ref, JSON.parse(op.json)); else batch.delete(ref);
          });
          return batch.commit();
        });
      })(ops.slice(i, i + BATCH_LIMIT));
    }
    return p;
  };

  CloudAdapter.prototype.save = function (state) {
    var self = this;
    var ops = this._diff(clone(state));            // synchronous: captures exactly this version of the data
    if (!ops.length) return Promise.resolve();
    this.pending++; this.lastError = null; this._status();
    var job = this.queue.catch(function () { /* a failed earlier save must not block this one */ }).then(function () { return self._commit(ops); });
    this.queue = job;
    return job.then(function () { self.pending--; self._status(); }, function (err) { self.pending--; self.lastError = err; self._status(); throw err; });
  };

  CloudAdapter.prototype.onExternalChange = function (cb) { this.extCb = cb; };
  CloudAdapter.prototype.onStatus = function (cb) { this.statusCb = cb; this._status(); };
  CloudAdapter.prototype.dispose = function () { this.unsubs.forEach(function (u) { try { u(); } catch (e) { /* ignore */ } }); this.unsubs = []; clearTimeout(this.timer); };
  /** Resolves when everything queued so far has reached the server. */
  CloudAdapter.prototype.flush = function () { return this.queue.catch(function () { /* reported elsewhere */ }); };

  // "Undo restore" snapshot - kept on this device only.
  CloudAdapter.prototype.saveSnapshot = function (json) { if (ls()) lsSet(KEY_SNAP, json); else this.snapshotMem = json; };
  CloudAdapter.prototype.loadSnapshot = function () { return ls() ? lsGet(KEY_SNAP) : this.snapshotMem; };
  CloudAdapter.prototype.clearSnapshot = function () { if (ls()) lsDel(KEY_SNAP); else this.snapshotMem = null; };

  return {
    CloudAdapter: CloudAdapter, connect: connect, friendly: friendly, parseConfig: parseConfig, getConfig: getConfig, saveConfig: saveConfig, clearConfig: clearConfig,
    getDataConfig: getDataConfig, saveDataConfig: saveDataConfig, clearDataConfig: clearDataConfig, mode: mode, loginRequired: loginRequired, syncEnabled: syncEnabled, signupAllowed: signupAllowed, setMode: setMode, deviceStore: deviceStore, canon: canon, LOCAL_ONLY: LOCAL_ONLY, SDK_VERSION: SDK_VERSION,
    migrateDeclined: function (uid) { return lsGet(KEY_DECLINED) === uid; }, setMigrateDeclined: function (uid) { lsSet(KEY_DECLINED, uid); }
  };
});
