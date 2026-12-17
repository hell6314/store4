/*!
 * App shell: router, navigation, theme, start-up.
 */
(function (root) {
  'use strict';
  var K = root.Khata, UI = root.UI, V = root.Views;

  var routes = [
    { re: /^\/?$/, view: 'dashboard', nav: 'dashboard', title: 'Dashboard' },
    { re: /^\/dashboard$/, view: 'dashboard', nav: 'dashboard', title: 'Dashboard' },
    { re: /^\/customers$/, view: 'customers', nav: 'customers', title: 'Customers' },
    { re: /^\/customers\/([^/]+)$/, view: 'customer', nav: 'customers', title: 'Customer', keys: ['id'] },
    { re: /^\/items$/, view: 'items', nav: 'items', title: 'Items' },
    { re: /^\/bills\/new$/, view: 'billform', nav: 'new', title: 'Create new bill' },
    { re: /^\/bills$/, view: 'bills', nav: 'bills', title: 'All bills' },
    { re: /^\/bills\/([^/]+)\/edit$/, view: 'billform', nav: 'bills', title: 'Edit bill', keys: ['id'] },
    { re: /^\/bills\/([^/]+)$/, view: 'bill', nav: 'bills', title: 'Bill', keys: ['id'] },
    { re: /^\/khata$/, view: 'khata', nav: 'khata', title: 'Khata / Udhar' },
    { re: /^\/transactions$/, view: 'transactions', nav: 'transactions', title: 'Transactions' },
    { re: /^\/reports$/, view: 'reports', nav: 'reports', title: 'Reports' },
    { re: /^\/settings$/, view: 'settings', nav: 'settings', title: 'Settings' }
  ];

  var NAV = [
    ['dashboard', '#/dashboard', 'home', 'Dashboard'],
    ['customers', '#/customers', 'users', 'Customers'],
    ['new', '#/bills/new', 'filePlus', 'Create New Bill'],
    ['items', '#/items', 'package', 'Items'],
    ['bills', '#/bills', 'fileText', 'All Bills'],
    ['khata', '#/khata', 'book', 'Khata / Udhar'],
    ['transactions', '#/transactions', 'swap', 'Transactions'],
    ['reports', '#/reports', 'chart', 'Reports'],
    ['settings', '#/settings', 'settings', 'Settings']
  ];

  var main, current = null, currentRoute = null;

  function parseHash() {
    var h = location.hash.replace(/^#/, '') || '/';
    var q = {};
    var i = h.indexOf('?');
    if (i !== -1) {
      h.slice(i + 1).split('&').forEach(function (p) { var kv = p.split('='); if (kv[0]) q[decodeURIComponent(kv[0])] = decodeURIComponent(kv[1] || ''); });
      h = h.slice(0, i);
    }
    return { path: h.replace(/\/+$/, '') || '/', query: q };
  }

  function match(path) {
    for (var i = 0; i < routes.length; i++) {
      var m = routes[i].re.exec(path);
      if (m) {
        var params = {};
        (routes[i].keys || []).forEach(function (k, n) { params[k] = decodeURIComponent(m[n + 1]); });
        return { route: routes[i], params: params };
      }
    }
    return null;
  }

  function render(keepScroll) {
    var p = parseHash();
    var m = match(p.path);
    var y = window.scrollY;
    current = null;
    // Use a fresh container for every render so event listeners from the previous page are dropped.
    var fresh = main.cloneNode(false);
    main.parentNode.replaceChild(fresh, main);
    main = fresh;
    if (!m) {
      currentRoute = null;
      main.innerHTML = '<div class="card">' + UI.empty('search', 'Page not found', 'That page does not exist.', '<a class="btn btn-primary" href="#/dashboard">Go to dashboard</a>') + '</div>';
      setNav('');
      return;
    }
    currentRoute = m.route;
    m.params.query = p.query;
    document.title = m.route.title + ' – ' + K.getSettings().shopName;
    setNav(m.route.nav);
    try {
      current = V[m.route.view](main, m.params) || {};
    } catch (err) {
      console.error(err);
      main.innerHTML = '<div class="card">' + UI.empty('alert', 'Something went wrong', 'This page could not be shown. Your data is safe. Try going back to the dashboard.', '<a class="btn btn-primary" href="#/dashboard">Go to dashboard</a>') + '</div>';
    }
    if (keepScroll) window.scrollTo(0, y);
  }

  function setNav(key) {
    UI.$$('.nav a').forEach(function (a) {
      var on = a.getAttribute('data-nav') === key;
      a.classList.toggle('active', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
  }

  function buildNav() {
    var s = K.getSettings();
    document.getElementById('nav').innerHTML = '<ul class="nav">' + NAV.map(function (n) {
      return '<li><a href="' + n[1] + '" data-nav="' + n[0] + '">' + UI.icon(n[2]) + '<span>' + n[3] + '</span>' + (n[0] === 'khata' ? '<span class="nav-badge" id="khataBadge" hidden></span>' : '') + '</a></li>';
    }).join('') + '</ul>';
    document.getElementById('shopName').textContent = s.shopName;
  }

  function updateChrome() {
    var s = K.getSettings();
    document.getElementById('shopName').textContent = s.shopName;
    var owing = K.customerOutstandingReport().length;
    var b = document.getElementById('khataBadge');
    if (b) { b.hidden = !owing; b.textContent = owing; b.setAttribute('aria-label', owing + ' customers owe money'); }
    applyTheme();
    var dot = document.getElementById('backupWarn');
    if (dot) {
      var st = K.getState();
      var days = s.lastBackupAt ? K.diffDays(K.today(), s.lastBackupAt.slice(0, 10)) : (st.bills.length ? 999 : 0);
      dot.hidden = !(st.bills.length && days > 7);
    }
  }

  function applyTheme() {
    var t = K.getSettings().theme;
    var html = document.documentElement;
    if (t === 'light' || t === 'dark') html.setAttribute('data-theme', t); else html.removeAttribute('data-theme');
    var dark = t === 'dark' || (t === 'system' && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
    var btn = document.getElementById('themeBtn');
    if (btn) { btn.innerHTML = UI.icon(dark ? 'sun' : 'moon'); btn.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode'); }
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#0f1720' : '#0f766e');
  }

  function toggleTheme() {
    var t = K.getSettings().theme;
    var dark = t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
    K.updateSettings({ theme: dark ? 'light' : 'dark' });
  }

  function openMenu(open) {
    document.body.classList.toggle('menu-open', open);
    var b = document.getElementById('menuBtn');
    b.setAttribute('aria-expanded', String(open));
  }

  /* ------------------------------ start-up: this device or cloud ------------------------------ */
  var cloud = { on: false, signedIn: false, email: '', uid: '', project: '', conn: null, dconn: null, adapter: null,
    signOut: function () { var d = cloud.dconn ? cloud.dconn.signOut().catch(function () {}) : Promise.resolve(); return d.then(function () { return cloud.conn.signOut(); }); } };

  function gateEl() { return document.getElementById('gate'); }
  function hideBoot() { var l = document.getElementById('boot'); if (l) l.remove(); }

  function showGate(html, bind) {
    var g = gateEl();
    g.innerHTML = '<div class="gate-card">' + html + '</div>';
    g.hidden = false;
    document.body.classList.add('gated');
    if (bind) bind(g);
    var f = g.querySelector('input'); if (f) f.focus();
  }
  function closeGate() { var g = gateEl(); g.hidden = true; g.innerHTML = ''; document.body.classList.remove('gated'); }

  function gateError(err, conn) {
    showGate('<h1>Cannot open your cloud data</h1><p class="gate-err" role="alert">' + UI.esc(root.KhataCloud.friendly(err)) + '</p>' +
      '<div class="btn-row"><button class="btn btn-primary" id="gRetry">Try again</button>' + '' + (conn ? '<button class="btn" id="gOut">Sign out</button>' : '') + '</div>' +
      '', function (g) {
      g.querySelector('#gRetry').addEventListener('click', function () { location.reload(); });
      var o = g.querySelector('#gOut'); if (o) o.addEventListener('click', function () { conn.signOut().then(function () { location.reload(); }); });
    });
  }

  function showLogin(conn, onDone) {
    var shop = 'General Store Khata';
    var creating = false;
    function draw(msg, kind) {
      showGate('<div class="gate-brand"><span class="brand-mark" aria-hidden="true">&#8377;</span><strong>' + shop + '</strong></div>' +
        '<h1>' + (creating ? 'Create the owner account' : 'Sign in') + '</h1>' +
        '<p class="hint">' + (creating ? 'This is the login that protects your shop data in the cloud. Use a strong password.' : 'Sign in to open your shop data from the cloud.') + '</p>' +
        '<form id="gform" novalidate><div class="field"><label for="gEmail">Email</label><input id="gEmail" name="email" type="email" autocomplete="username" required></div>' +
        '<div class="field"><label for="gPass">Password</label><input id="gPass" name="password" type="password" autocomplete="' + (creating ? 'new-password' : 'current-password') + '" required></div>' +
        '<label class="check"><input type="checkbox" id="gShow"> Show password</label>' +
        '<p class="gate-msg ' + (kind || '') + '" role="alert">' + UI.esc(msg || '') + '</p>' +
        '<button class="btn btn-primary btn-block" type="submit" id="gGo">' + (creating ? 'Create account' : 'Sign in') + '</button></form>' +
        '<div class="gate-links">' + (root.KhataCloud.signupAllowed() ? '<button class="link-btn" type="button" id="gToggle">' + (creating ? 'I already have an account' : 'Create account') + '</button>' : '') +
        (creating ? '' : '<button class="link-btn" type="button" id="gReset">Forgot password?</button>') + '' + '</div>', function (g) {
        var form = g.querySelector('#gform'), btn = g.querySelector('#gGo');
        form.addEventListener('submit', function (e) {
          e.preventDefault();
          var email = form.elements.email.value.trim(), pass = form.elements.password.value;
          if (!email || !pass) return draw('Enter your email and password.', 'bad');
          btn.disabled = true; btn.textContent = 'Please wait...';
          (creating ? conn.signUp(email, pass) : conn.signIn(email, pass)).then(function (u) { onDone(u, { email: email, pass: pass }); }, function (err) {
            draw(root.KhataCloud.friendly(err), 'bad');
            var f = document.getElementById('gEmail'); if (f) f.value = email;
          });
        });
        var gt = g.querySelector('#gToggle'); if (gt) gt.addEventListener('click', function () { creating = !creating; draw(''); });
        var sp = g.querySelector('#gShow'); if (sp) sp.addEventListener('change', function () { form.elements.password.type = sp.checked ? 'text' : 'password'; });
        var r = g.querySelector('#gReset');
        if (r) r.addEventListener('click', function () {
          var email = form.elements.email.value.trim();
          if (!email) return draw('Type your email above first, then press "Forgot password?".', 'bad');
          conn.resetPassword(email).then(function () { draw('If an account exists for ' + email + ', a reset link has been emailed.', 'ok'); document.getElementById('gEmail').value = email; }, function (err) { draw(root.KhataCloud.friendly(err), 'bad'); });
        });
      });
    }
    draw('');
  }

  function localHasData(uid) {
    try {
      var d = JSON.parse((uid && localStorage.getItem('gsk.v1.data.u.' + uid)) || localStorage.getItem('gsk.v1.data') || 'null');
      if (!d) return null;
      var real = function (a) { return (a || []).filter(function (x) { return !x.demo; }).length; };
      return (real(d.customers) + real(d.bills) + real(d.payments) + real(d.products)) ? d : null;
    } catch (e) { return null; }
  }

  function maybeOfferUpload(user) {
    var st = K.getState();
    var cloudEmpty = !st.customers.length && !st.bills.length && !st.payments.length && !st.products.length;
    var local = localHasData(cloud.uid);
    var KC = root.KhataCloud;
    if (!cloudEmpty || !local || KC.migrateDeclined(user.uid)) return Promise.resolve();
    return new Promise(function (resolve) {
      UI.modal({
        title: 'Upload this device\'s data to the cloud?', size: 'sm', onClose: function () { resolve(); },
        body: '<p>Your cloud account is empty, but this browser has <strong>' + (local.customers || []).length + ' customers, ' + (local.bills || []).length + ' bills and ' + (local.payments || []).length + ' payments</strong>.</p><p>Upload them so all your devices see the same data. The copy on this device is kept as it is.</p>' +
          '<div class="modal-actions"><button class="btn" data-act="no">Not now</button><button class="btn btn-primary" data-act="yes">Upload to cloud</button></div>',
        onMount: function (dlg, api) {
          dlg.querySelector('[data-act="no"]').addEventListener('click', function () { KC.setMigrateDeclined(user.uid); api.close(); resolve(); });
          dlg.querySelector('[data-act="yes"]').addEventListener('click', function () {
            var r = K.adoptState(local);
            api.close();
            if (!r.ok) UI.toast(r.error, { type: 'error' }); else UI.toast('Your data is being uploaded to the cloud.', { type: 'success' });
            resolve();
          });
        }
      });
    });
  }

  function startCloud() {
    var KC = root.KhataCloud, cfg = KC.getConfig();
    showGate('<h1>Opening your cloud data...</h1><p class="hint">Connecting to Firebase.</p>');
    KC.connect(cfg).then(function (conn) {
      cloud.conn = conn;
      return conn.waitForUser().then(function (user) {
        function unlock(dconn, email, msg) {
          return new Promise(function (resolve, reject) {
            showGate('<h1>Unlock your data</h1><p class="hint">Your data is stored in your own Firebase database (' + UI.esc(dconn.projectId || '') + '). Enter the password of the account you made there.</p>' +
              '<form id="uform" novalidate><div class="field"><label for="uEmail">Database account email</label><input id="uEmail" type="email" autocomplete="username" value="' + UI.esc(email) + '"><div class="hint">Use the email of the account you created in your own Firebase project. It can be different from your login email.</div></div><div class="field"><label for="uPass">Database password</label><input id="uPass" type="password" autocomplete="current-password" required></div>' +
              '<p class="gate-msg bad" role="alert">' + UI.esc(msg || '') + '</p><button class="btn btn-primary btn-block" type="submit">Unlock</button></form>' +
              '<div class="gate-links"><button class="link-btn" type="button" id="uNew">First time? Create my database account</button><button class="link-btn" type="button" id="uOut">Sign out</button></div>', function (g) {
              g.querySelector('#uform').addEventListener('submit', function (e) {
                e.preventDefault();
                var em = g.querySelector('#uEmail').value.trim() || email;
                dconn.signIn(em, g.querySelector('#uPass').value).then(resolve, function (err) { unlock(dconn, em, KC.friendly(err)).then(resolve, reject); });
              });
              g.querySelector('#uNew').addEventListener('click', function () {
                var p = g.querySelector('#uPass').value, em2 = g.querySelector('#uEmail').value.trim() || email;
                if (!p) return unlock(dconn, em2, 'Type the password you want to use for your database account first.').then(resolve, reject);
                dconn.signUp(em2, p).then(resolve, function (err) { unlock(dconn, em2, KC.friendly(err)).then(resolve, reject); });
              });
              g.querySelector('#uOut').addEventListener('click', function () { cloud.signOut().then(function () { location.reload(); }); });
            });
          });
        }
        function whyDbFailed(e1, e2) {
          var c1 = e1 && e1.code, c2 = e2 && e2.code;
          if (c2 === 'auth/operation-not-allowed') return 'Email/Password sign-in is not switched on in your database project (Authentication -> Sign-in method -> Email/Password -> Enable).';
          if (c2 === 'auth/admin-restricted-operation') return 'There is no account for this email in your database project, and sign-up is switched off there. In that project open Authentication -> Users -> Add user and create it, then type its password below (or switch sign-up on once and press "First time? Create my database account").';
          if (c2 === 'auth/email-already-in-use') return 'An account with this email already exists in your database project but with a DIFFERENT password. Type that password below.';
          if (c2 === 'auth/weak-password') return 'Your login password is too weak for the database project (needs 6+ characters). Choose a database password below.';
          if (c2 === 'auth/unauthorized-domain' || c1 === 'auth/unauthorized-domain') return KC.friendly(c2 === 'auth/unauthorized-domain' ? e2 : e1);
          if (c2 === 'auth/invalid-api-key' || c1 === 'auth/invalid-api-key') return 'The Firebase API key you pasted for your database project is not valid. Remove it in Settings and paste the config again.';
          return e2 ? KC.friendly(e2) : '';
        }
        function dataUser(dconn, u, creds) {
          return dconn.waitForUser().then(function (du) {
            if (du) return du;
            if (creds) {            // same email + password as the login: sign in to the shop's own database project too
              return dconn.signIn(creds.email, creds.pass).catch(function (e1) {
                return dconn.signUp(creds.email, creds.pass).catch(function (e2) { return unlock(dconn, creds.email, whyDbFailed(e1, e2)); });
              });
            }
            return unlock(dconn, u.email || '', '');
          });
        }
        function open(u, creds) {
          showGate('<h1>Loading your data...</h1>');
          cloud.signedIn = true; cloud.email = u.email || ''; cloud.uid = u.uid;
          var dataCfg = KC.getDataConfig();
          if (dataCfg) {            // login = our project, data = the shop's OWN Firebase project
            return KC.connect(dataCfg, 'data').then(function (dconn) {
              dconn.projectId = dataCfg.projectId; cloud.dconn = dconn;
              return dataUser(dconn, u, creds).then(function (du) {
                var adapter = new KC.CloudAdapter(dconn.sdk, dconn.db, du.uid, { localStore: KC.deviceStore() });
                return K.init(adapter).then(function () { return maybeOfferUpload(du); }).then(function () {
                  cloud.on = true; cloud.project = dataCfg.projectId; cloud.adapter = adapter; closeGate(); startApp(adapter);
                });
              });
            });
          }
          if (!KC.syncEnabled()) {          // login-only: the password is checked by Firebase, the data stays on this device
            var la = new root.LocalStorageAdapter(u.uid);
            return K.init(la).then(function () { closeGate(); startApp(la); });
          }
          var adapter = new KC.CloudAdapter(conn.sdk, conn.db, u.uid, { localStore: KC.deviceStore() });
          return K.init(adapter).then(function () { return maybeOfferUpload(u); }).then(function () {
            cloud.on = true; cloud.adapter = adapter;
            closeGate();
            startApp(adapter);
          });
        }
        function fail(err) { gateError(err, conn); }
        if (user) return open(user).catch(fail);
        hideBoot();
        showLogin(conn, function (u, creds) { open(u, creds).catch(fail); });
      });
    }).catch(function (err) { gateError(err, null); });
  }

  function syncLabel(s) {
    var chip = document.getElementById('syncChip');
    if (!chip) return;
    chip.hidden = false;
    var offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    var text = s.state === 'error' ? 'Sync problem' : s.state === 'saving' ? (offline ? 'Offline - will sync' : 'Saving...') : (offline ? 'Offline' : 'Synced');
    chip.textContent = text;
    chip.className = 'sync-chip ' + (s.state === 'error' ? 'bad' : s.state === 'saving' || offline ? 'wait' : 'ok');
    chip.title = s.state === 'error' ? UI.esc(root.KhataCloud.friendly(s.error)) : 'Cloud sync (Firebase) ' + (cloud.email ? 'as ' + cloud.email : '');
  }

  /** Optional: sign out of the cloud account after N idle minutes (for shared shop computers). Stored on this device only. */
  var idleTimer = null;
  function idleMinutes() { try { return Number(localStorage.getItem('gsk.v1.idleMin')) || 0; } catch (e) { return 0; } }
  function startIdleSignOut() {
    function arm() {
      clearTimeout(idleTimer);
      var m = idleMinutes(); if (!m) return;
      idleTimer = setTimeout(function () { cloud.signOut().then(function () { location.reload(); }); }, m * 60000);
    }
    ['pointerdown', 'keydown', 'touchstart', 'scroll'].forEach(function (ev) { window.addEventListener(ev, arm, { passive: true }); });
    cloud.rearmIdle = arm; arm();
  }

  function startApp(adapter) {
    if (!adapter.available && adapter.available !== undefined) document.getElementById('storageWarn').hidden = false;
    buildNav();
    if (cloud.signedIn && !cloud.on) document.getElementById('storageNote').textContent = 'Signed in as ' + cloud.email + '. Data is saved on this device only.';
    if (cloud.on) {
      document.getElementById('storageNote').textContent = cloud.project ? 'Saved to your own Firebase database (' + cloud.project + ') and kept on this device for offline use.' : 'Saved to your Firebase cloud account' + (cloud.email ? ' (' + cloud.email + ')' : '') + ' and kept on this device for offline use.';
      if (adapter.onStatus) adapter.onStatus(syncLabel);
      window.addEventListener('online', function () { syncLabel({ state: 'synced' }); });
      window.addEventListener('offline', function () { syncLabel({ state: 'synced' }); });
    }
    if (cloud.signedIn) startIdleSignOut();
    document.getElementById('themeBtn').addEventListener('click', toggleTheme);
    document.getElementById('menuBtn').addEventListener('click', function () { openMenu(!document.body.classList.contains('menu-open')); });
    document.getElementById('scrim').addEventListener('click', function () { openMenu(false); });
    document.getElementById('nav').addEventListener('click', function (e) { if (e.target.closest('a')) openMenu(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') openMenu(false); });
    if (window.matchMedia) matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

    K.onError(function (err) {
      UI.toast(cloud.on ? 'Could not save to the cloud: ' + root.KhataCloud.friendly(err) + ' Your change is kept on this screen - download a backup if this keeps happening.' : 'Could not save: browser storage is full or blocked. Download a backup now.', { type: 'error', duration: 10000 });
    });
    K.subscribe(function () {
      updateChrome();
      if (current && current.refresh) current.refresh();
      else if (current && current.noRefresh) return;
      else if (currentRoute) render(true);
    });
    if (adapter.onExternalChange) adapter.onExternalChange(function () {
      K.reload().then(function () { UI.toast(cloud.on ? 'Data was updated from another device - refreshed.' : 'Data was changed in another tab of this browser - refreshed.', { type: 'info' }); });
    });
    window.addEventListener('hashchange', function () { render(false); window.scrollTo(0, 0); var h = main.querySelector('h1'); if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); } });
    window.addEventListener('afterprint', function () { UI.clearPrint(); });
    updateChrome();
    render(false);
    hideBoot();
  }

  function boot() {
    main = document.getElementById('main');
    if (root.KhataCloud && root.KhataCloud.mode() === 'cloud') return startCloud();
    var adapter = new root.LocalStorageAdapter();
    K.init(adapter).then(function () { startApp(adapter); });
  }

  root.App = { render: function () { render(true); }, boot: boot, cloud: cloud };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})(window);
