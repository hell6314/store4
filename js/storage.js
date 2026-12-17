/*!
 * Browser storage adapter (localStorage).
 *
 * IMPORTANT: localStorage lives inside ONE browser on ONE device. It is not shared between
 * phones/computers and is lost if the browser data is cleared. Use Settings -> Backup regularly.
 *
 * To move to a cloud database later, write another adapter with the same shape:
 *
 *    {
 *      load()            -> state | null   (sync or Promise)
 *      save(state)       -> void           (sync or Promise)
 *      saveSnapshot(json), loadSnapshot(), clearSnapshot()   (optional, for "Undo restore")
 *    }
 *
 * and pass it to  Khata.init(myAdapter)  in js/app.js. Nothing else needs to change.
 */
(function (root) {
  'use strict';

  var BASE_KEY = 'gsk.v1.data';
  var BASE_SNAP = 'gsk.v1.snapshot';

  /** `owner` (optional): keeps one separate data set per login on a shared browser (login-only mode). */
  function LocalStorageAdapter(owner) {
    this.KEY = owner ? BASE_KEY + '.u.' + owner : BASE_KEY;
    this.SNAP_KEY = owner ? BASE_SNAP + '.u.' + owner : BASE_SNAP;
    this.available = true;
    this.memory = null;          // used only when localStorage is blocked (e.g. some private modes)
    this.memorySnapshot = null;
    try {
      var t = '__gsk_test__';
      root.localStorage.setItem(t, '1');
      root.localStorage.removeItem(t);
    } catch (e) {
      this.available = false;
    }
  }

  LocalStorageAdapter.prototype.load = function () {
    var raw = null;
    if (!this.available) return this.memory ? JSON.parse(this.memory) : null;
    try { raw = root.localStorage.getItem(this.KEY); } catch (e) { return null; }
    if (!raw) return null;
    try { return JSON.parse(raw); }
    catch (e) {
      // Corrupted data: keep a copy so nothing is silently lost, then start clean.
      try { root.localStorage.setItem(this.KEY + '.corrupt.' + Date.now(), raw); } catch (e2) { /* ignore */ }
      return null;
    }
  };

  LocalStorageAdapter.prototype.save = function (state) {
    var json = JSON.stringify(state);
    if (!this.available) { this.memory = json; return; }
    root.localStorage.setItem(this.KEY, json); // throws if the quota is exceeded -> data layer rolls back
  };

  LocalStorageAdapter.prototype.saveSnapshot = function (json) {
    if (!this.available) { this.memorySnapshot = json; return; }
    try { root.localStorage.setItem(this.SNAP_KEY, json); } catch (e) { /* undo is a nice-to-have */ }
  };
  LocalStorageAdapter.prototype.loadSnapshot = function () {
    if (!this.available) return this.memorySnapshot;
    try { return root.localStorage.getItem(this.SNAP_KEY); } catch (e) { return null; }
  };
  LocalStorageAdapter.prototype.clearSnapshot = function () {
    if (!this.available) { this.memorySnapshot = null; return; }
    try { root.localStorage.removeItem(this.SNAP_KEY); } catch (e) { /* ignore */ }
  };

  /** Calls cb() when ANOTHER tab changes the stored data. */
  LocalStorageAdapter.prototype.onExternalChange = function (cb) {
    var key = this.KEY;
    root.addEventListener('storage', function (e) { if (e.key === key) cb(); });
  };

  root.LocalStorageAdapter = LocalStorageAdapter;
})(typeof self !== 'undefined' ? self : this);
