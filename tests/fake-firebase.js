/* In-memory stand-in for the Firebase SDK, used ONLY by the tests (the real SDK cannot be downloaded in the build sandbox).
 * It implements just the calls js/cloud.js uses. In a browser it persists to localStorage so page reloads keep the "server". */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(root);
  else root.FakeFirebase = factory(root);
})(typeof self !== 'undefined' ? self : this, function (root) {
  'use strict';
  function makeBackend(persistKey) {
    var docs = {}, users = {}, listeners = [], authCbs = [], current = null, writes = 0, failWrites = false, failReads = null;
    function load() { if (persistKey && root.localStorage) { try { var o = JSON.parse(root.localStorage.getItem(persistKey) || 'null'); if (o) { docs = o.docs; users = o.users; current = o.current; } } catch (e) {} } }
    function persist() { if (persistKey && root.localStorage) root.localStorage.setItem(persistKey, JSON.stringify({ docs: docs, users: users, current: current })); }
    load();
    function colDocs(path) { var pre = path + '/', out = []; Object.keys(docs).sort().forEach(function (p) { if (p.indexOf(pre) === 0 && p.slice(pre.length).indexOf('/') === -1) out.push({ id: p.slice(pre.length), _d: docs[p] }); }); return out; }
    function snapFor(path) {
      var ds = colDocs(path).map(function (d) { return { id: d.id, data: function () { return JSON.parse(JSON.stringify(d._d)); } }; });
      return { docs: ds, empty: !ds.length, metadata: { fromCache: false, hasPendingWrites: false }, size: ds.length };
    }
    function fire() { listeners.slice().forEach(function (l) { if (!l.dead) setTimeout(function () { if (!l.dead) l.cb(snapFor(l.path)); }, 0); }); }
    var be = {
      docs: function () { return docs; }, writes: function () { return writes; },
      setFailWrites: function (v) { failWrites = v; }, setFailReads: function (v) { failReads = v; },
      reset: function () { docs = {}; users = {}; current = null; persist(); },
      sdk: function () {
        var sdk = {
          initializeApp: function (cfg) { return { cfg: cfg }; },
          getAuth: function (app) { return { app: app }; },
          initializeFirestore: function (app) { return { app: app }; }, getFirestore: function (app) { return { app: app }; },
          persistentLocalCache: function () { return {}; }, persistentMultipleTabManager: function () { return {}; },
          onAuthStateChanged: function (auth, cb) { var h = { cb: cb }; authCbs.push(h); setTimeout(function () { cb(current ? { uid: current.uid, email: current.email } : null); }, 0); return function () { authCbs = authCbs.filter(function (x) { return x !== h; }); }; },
          signInWithEmailAndPassword: function (a, e, p) {
            return new Promise(function (res, rej) { setTimeout(function () { var u = users[e]; if (!u || u.pass !== p) { var er = new Error('bad'); er.code = 'auth/invalid-credential'; return rej(er); } current = { uid: u.uid, email: e }; persist(); res({ user: current }); }, 0); });
          },
          createUserWithEmailAndPassword: function (a, e, p) {
            return new Promise(function (res, rej) { setTimeout(function () {
              if (users[e]) { var er = new Error('x'); er.code = 'auth/email-already-in-use'; return rej(er); }
              if (String(p).length < 6) { var e2 = new Error('x'); e2.code = 'auth/weak-password'; return rej(e2); }
              users[e] = { uid: 'uid_' + Object.keys(users).length + 1, pass: p }; current = { uid: users[e].uid, email: e }; persist(); res({ user: current }); }, 0); });
          },
          sendPasswordResetEmail: function () { return Promise.resolve(); },
          signOut: function () { current = null; persist(); return Promise.resolve(); },
          collection: function (db) { return { path: Array.prototype.slice.call(arguments, 1).join('/') }; },
          doc: function (db) { return { path: Array.prototype.slice.call(arguments, 1).join('/') }; },
          onSnapshot: function (ref, cb, errCb) {
            var l = { path: ref.path, cb: cb, dead: false }; listeners.push(l);
            if (failReads) { setTimeout(function () { errCb && errCb(failReads); }, 0); } else setTimeout(function () { if (!l.dead) cb(snapFor(ref.path)); }, 0);
            return function () { l.dead = true; };
          },
          writeBatch: function () {
            var ops = [];
            return {
              set: function (ref, data) { ops.push(['s', ref.path, JSON.parse(JSON.stringify(data))]); },
              delete: function (ref) { ops.push(['d', ref.path]); },
              commit: function () {
                return new Promise(function (res, rej) { setTimeout(function () {
                  if (failWrites) { var e = new Error('offline'); e.code = 'unavailable'; return rej(e); }
                  if (ops.length > 500) return rej(new Error('batch too large'));
                  ops.forEach(function (o) { if (o[0] === 's') docs[o[1]] = o[2]; else delete docs[o[1]]; });
                  writes += ops.length; persist(); fire(); res();
                }, 0); });
              }
            };
          }
        };
        return sdk;
      }
    };
    return be;
  }
  return { makeBackend: makeBackend };
});
