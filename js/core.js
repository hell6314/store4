/*!
 * General Store Khata - core data layer & business logic.
 *
 * This file has NO dependency on the DOM, so it runs in the browser and in Node
 * (the unit tests in /tests use it directly).
 *
 * Design notes
 *  - All money is handled in paise (integers) internally to avoid floating point drift.
 *  - A bill's "paid" amount is NEVER stored on the bill. It is always derived from the
 *    payments list, so balances can never get out of sync.
 *  - Storage is behind a tiny adapter interface (load/save), so a cloud database can be
 *    plugged in later without touching any business logic. See README "Adding a cloud database".
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Khata = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ------------------------------------------------------------------ *
   * Constants
   * ------------------------------------------------------------------ */
  const APP_ID = 'general-store-khata';
  const SCHEMA_VERSION = 1;
  const PAYMENT_METHODS = ['Cash', 'UPI', 'Card', 'Bank Transfer', 'Cheque', 'Other'];
  const STATUS_LABEL = { paid: 'Paid', partial: 'Partially Paid', unpaid: 'Unpaid' };
  const DUPLICATE_WINDOW_MS = 2 * 60 * 1000; // identical payment within 2 minutes needs confirmation
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  /* ------------------------------------------------------------------ *
   * Small utilities
   * ------------------------------------------------------------------ */
  let clock = function () { return Date.now(); };

  function uid(prefix) {
    let id;
    if (typeof crypto !== 'undefined' && crypto.randomUUID) id = crypto.randomUUID();
    else id = Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
    return (prefix ? prefix + '_' : '') + id;
  }

  /** Rupees (number) -> paise (integer), rounding half away from zero. */
  function paise(n) {
    n = Number(n);
    if (!isFinite(n)) return 0;
    return Math.sign(n) * Math.round(Math.abs(n) * 100 + 1e-7);
  }
  function r2(n) { return paise(n) / 100; }
  function sumMoney(list) {
    let p = 0;
    for (const n of list) p += paise(n);
    return p / 100;
  }

  /** Lenient number parser for form input ("1,250.50" -> 1250.5). Returns NaN when blank/invalid. */
  function parseNum(v) {
    if (typeof v === 'number') return v;
    if (v === null || v === undefined) return NaN;
    const s = String(v).trim().replace(/,/g, '');
    if (s === '') return NaN;
    if (!/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(s)) return NaN;
    return Number(s);
  }
  function isBlank(v) { return v === null || v === undefined || String(v).trim() === ''; }

  function pad(n) { return String(n).padStart(2, '0'); }
  function localDateStr(ms) {
    const d = new Date(ms);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function today() { return localDateStr(clock()); }
  function isValidDateStr(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const [y, m, d] = s.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d && y >= 2000 && y <= 2100;
  }
  function toUTC(s) { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); }
  function fromUTC(ms) { const d = new Date(ms); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); }
  function addDays(s, n) { return fromUTC(toUTC(s) + n * 86400000); }
  function diffDays(a, b) { return Math.round((toUTC(a) - toUTC(b)) / 86400000); }
  function startOfWeek(s) { const dow = (new Date(toUTC(s)).getUTCDay() + 6) % 7; return addDays(s, -dow); } // Monday
  function startOfMonth(s) { return s.slice(0, 8) + '01'; }
  function endOfMonth(s) { const [y, m] = s.split('-').map(Number); return fromUTC(Date.UTC(y, m, 0)); }
  function addMonths(s, n) { const [y, m] = s.split('-').map(Number); return fromUTC(Date.UTC(y, m - 1 + n, 1)); }

  const inrFmt = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const inrFmtShort = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
  function formatMoney(n) { return inrFmt.format(r2(n)); }
  function formatMoneyShort(n) { return '₹' + inrFmtShort.format(Math.round(Number(n) || 0)); }
  function formatQty(n) { return String(Math.round(Number(n) * 1000) / 1000); }
  function formatDate(s) {
    if (!isValidDateStr(s)) return s || '';
    const [y, m, d] = s.split('-').map(Number);
    return pad(d) + ' ' + MONTHS[m - 1] + ' ' + y;
  }
  function formatDateLong(s) {
    if (!isValidDateStr(s)) return s || '';
    const dow = DAYS[new Date(toUTC(s)).getUTCDay()];
    return dow + ', ' + formatDate(s);
  }
  function formatDateTime(iso) {
    const t = Date.parse(iso);
    if (isNaN(t)) return '';
    const d = new Date(t);
    let h = d.getHours();
    const ap = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return pad(d.getDate()) + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear() + ', ' + pad(h) + ':' + pad(d.getMinutes()) + ' ' + ap;
  }

  function clampStr(v, max) { return String(v === null || v === undefined ? '' : v).trim().slice(0, max); }
  function cleanName(v) { return clampStr(v, 200).replace(/\s+/g, ' '); }
  function matches(text, q) {
    q = String(q || '').trim().toLowerCase();
    if (!q) return true;
    const t = String(text || '').toLowerCase();
    return q.split(/\s+/).every(function (tok) { return t.indexOf(tok) !== -1; });
  }

  /* ------------------------------------------------------------------ *
   * Storage adapters
   *
   * An adapter is any object with:
   *    load()  -> state object | null          (may return a Promise)
   *    save(state)                              (may return a Promise)
   * and optionally  saveSnapshot(json) / loadSnapshot() / clearSnapshot()
   * used to offer "Undo restore".
   * ------------------------------------------------------------------ */
  function MemoryAdapter(initial) {
    this.data = initial ? JSON.stringify(initial) : null;
    this.snapshot = null;
  }
  MemoryAdapter.prototype.load = function () { return this.data ? JSON.parse(this.data) : null; };
  MemoryAdapter.prototype.save = function (s) { this.data = JSON.stringify(s); };
  MemoryAdapter.prototype.saveSnapshot = function (j) { this.snapshot = j; };
  MemoryAdapter.prototype.loadSnapshot = function () { return this.snapshot; };
  MemoryAdapter.prototype.clearSnapshot = function () { this.snapshot = null; };

  /* ------------------------------------------------------------------ *
   * State
   * ------------------------------------------------------------------ */
  function defaultSettings() {
    return {
      shopName: 'My General Store',
      shopAddress: '',
      shopPhone: '',
      shopEmail: '',
      gstin: '',
      upiId: '',
      paymentDetails: '',
      billPrefix: 'INV',
      nextBillSeq: 1,
      theme: 'system',
      emailEndpoint: '',
      emailAccessKey: '',
      emailFromName: '',
      lastBackupAt: '',
      welcomeDismissed: false,
      emailMode: 'manual',            // 'manual' = open a draft, 'direct' = send through the email service
      autoSendBill: false,            // direct mode only: email the bill when it is saved
      autoSendConfirmation: false     // direct mode only: email a receipt when a payment is recorded
    };
  }
  function emptyState() {
    return {
      app: APP_ID,
      schemaVersion: SCHEMA_VERSION,
      customers: [],
      bills: [],
      payments: [],
      products: [],
      emailLog: [],
      settings: defaultSettings()
    };
  }
  /** Removes keys that could tamper with object prototypes from data that came from outside (backups, cloud, other tabs). */
  function clean(o) {
    if (Array.isArray(o)) return o.map(clean);
    if (o && typeof o === 'object') { const r = {}; Object.keys(o).forEach(function (k) { if (k !== '__proto__' && k !== 'constructor' && k !== 'prototype') r[k] = clean(o[k]); }); return r; }
    return o;
  }
  function migrate(s) {
    s = clean(s);
    const base = emptyState();
    const out = Object.assign(base, s || {});
    out.customers = Array.isArray(out.customers) ? out.customers : [];
    out.bills = Array.isArray(out.bills) ? out.bills : [];
    out.payments = Array.isArray(out.payments) ? out.payments : [];
    out.products = Array.isArray(out.products) ? out.products : [];
    out.emailLog = Array.isArray(out.emailLog) ? out.emailLog : [];
    out.settings = Object.assign(defaultSettings(), (s && s.settings) || {});
    out.app = APP_ID;
    out.schemaVersion = SCHEMA_VERSION;
    return out;
  }

  let state = emptyState();
  let adapter = new MemoryAdapter();
  const changeListeners = new Set();
  const errorListeners = new Set();

  function emit() { changeListeners.forEach(function (fn) { try { fn(); } catch (e) { /* listener errors must not break data layer */ } }); }
  function emitError(err) { errorListeners.forEach(function (fn) { try { fn(err); } catch (e) { /* ignore */ } }); }
  function subscribe(fn) { changeListeners.add(fn); return function () { changeListeners.delete(fn); }; }
  function onError(fn) { errorListeners.add(fn); return function () { errorListeners.delete(fn); }; }

  async function init(a) {
    if (a) adapter = a;
    const loaded = await adapter.load();
    state = loaded ? migrate(loaded) : emptyState();
    return state;
  }
  /** Re-read from the adapter (used when another browser tab changed the data). */
  async function reload() {
    const loaded = await adapter.load();
    state = loaded ? migrate(loaded) : emptyState();
    emit();
  }
  function getAdapter() { return adapter; }

  function save() {
    const r = adapter.save(state);
    if (r && typeof r.catch === 'function') r.catch(function (e) { emitError(e); });
  }

  /** Run a mutation; persist; roll back in-memory state when saving fails. */
  function tx(fn) {
    const before = JSON.stringify(state);
    let result;
    try {
      result = fn();
      save();
    } catch (err) {
      state = JSON.parse(before);
      emitError(err);
      return { ok: false, error: 'Could not save your data (browser storage may be full or blocked). Nothing was changed.' };
    }
    emit();
    return result;
  }

  /* ------------------------------------------------------------------ *
   * Settings
   * ------------------------------------------------------------------ */
  function getSettings() { return state.settings; }

  function updateSettings(patch) {
    const errors = {};
    const s = {};
    const keys = Object.keys(patch || {});
    keys.forEach(function (k) {
      if (!(k in defaultSettings())) return;
      s[k] = patch[k];
    });
    if ('shopName' in s) {
      s.shopName = cleanName(s.shopName);
      if (!s.shopName) errors.shopName = 'Shop name is required.';
      else if (s.shopName.length > 60) errors.shopName = 'Shop name must be 60 characters or fewer.';
    }
    if ('billPrefix' in s) {
      s.billPrefix = clampStr(s.billPrefix, 8).toUpperCase();
      if (!/^[A-Z0-9]{1,8}$/.test(s.billPrefix)) errors.billPrefix = 'Use 1-8 letters or digits (e.g. INV).';
    }
    if ('shopEmail' in s) {
      s.shopEmail = clampStr(s.shopEmail, 120).toLowerCase();
      if (s.shopEmail && !isEmail(s.shopEmail)) errors.shopEmail = 'Enter a valid email address.';
    }
    if ('shopPhone' in s) s.shopPhone = clampStr(s.shopPhone, 30);
    if ('shopAddress' in s) s.shopAddress = clampStr(s.shopAddress, 200);
    if ('gstin' in s) s.gstin = clampStr(s.gstin, 20).toUpperCase();
    if ('upiId' in s) {
      s.upiId = clampStr(s.upiId, 60);
      if (s.upiId && !/^[\w.\-]{2,}@[A-Za-z][\w.\-]{1,}$/.test(s.upiId)) errors.upiId = 'UPI ID looks like name@bank.';
    }
    if ('paymentDetails' in s) s.paymentDetails = String(s.paymentDetails || '').trim().slice(0, 500);
    if ('emailFromName' in s) s.emailFromName = clampStr(s.emailFromName, 60);
    if ('emailEndpoint' in s) {
      s.emailEndpoint = clampStr(s.emailEndpoint, 500);
      if (s.emailEndpoint) {
        let ok = false;
        try { const u = new URL(s.emailEndpoint); ok = u.protocol === 'https:'; } catch (e) { ok = false; }
        if (!ok) errors.emailEndpoint = 'The email service URL must start with https://';
      }
    }
    if ('emailAccessKey' in s) s.emailAccessKey = clampStr(s.emailAccessKey, 200);
    if ('theme' in s && ['light', 'dark', 'system'].indexOf(s.theme) === -1) s.theme = 'system';
    if ('emailMode' in s) s.emailMode = s.emailMode === 'direct' ? 'direct' : 'manual';
    ['autoSendBill', 'autoSendConfirmation'].forEach(function (k) { if (k in s) s[k] = s[k] === true || s[k] === 'true'; });
    if ('nextBillSeq' in s) {
      const n = parseNum(s.nextBillSeq);
      if (!isFinite(n) || n < 1 || Math.floor(n) !== n || n > 99999999) errors.nextBillSeq = 'Enter a whole number, 1 or more.';
      else {
        s.nextBillSeq = n;
      }
    }
    if (Object.keys(errors).length) return { ok: false, errors: errors, error: 'Please fix the highlighted fields.' };
    return tx(function () { Object.assign(state.settings, s); return { ok: true, settings: state.settings }; });
  }

  function isEmail(v) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) && v.length <= 120; }

  function allocateBillNumber() {
    const s = state.settings;
    let n;
    do {
      n = s.billPrefix + '-' + String(s.nextBillSeq).padStart(4, '0');
      s.nextBillSeq++;
    } while (state.bills.some(function (b) { return b.number === n; }));
    return n;
  }
  /** The number the next bill will get (display only; the real number is assigned on save). */
  function previewBillNumber() {
    const s = state.settings;
    let seq = s.nextBillSeq;
    let n;
    do { n = s.billPrefix + '-' + String(seq).padStart(4, '0'); seq++; } while (state.bills.some(function (b) { return b.number === n; }));
    return n;
  }

  /* ------------------------------------------------------------------ *
   * Customers
   * ------------------------------------------------------------------ */
  function normalizePhone(raw) {
    let d = String(raw || '').replace(/\D/g, '');
    if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
    if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
    return d;
  }
  function formatPhone(p) { return /^\d{10}$/.test(p || '') ? p.slice(0, 5) + ' ' + p.slice(5) : (p || ''); }

  function validateCustomer(input, excludeId) {
    const errors = {};
    const name = cleanName(input.name);
    if (!name) errors.name = 'Customer name is required.';
    else if (name.length > 80) errors.name = 'Name must be 80 characters or fewer.';

    const phone = normalizePhone(input.phone);
    if (isBlank(input.phone)) errors.phone = 'Phone number is required.';
    else if (!/^[6-9]\d{9}$/.test(phone)) errors.phone = 'Enter a valid 10-digit mobile number.';
    else {
      const dup = state.customers.find(function (c) { return c.phone === phone && c.id !== excludeId; });
      if (dup) errors.phone = 'This number already belongs to ' + dup.name + '.';
    }

    const email = clampStr(input.email, 120).toLowerCase();
    if (email && !isEmail(email)) errors.email = 'Enter a valid email address.';

    const address = clampStr(input.address, 200);

    let openingBalance = 0;
    if (!isBlank(input.openingBalance)) {
      openingBalance = parseNum(input.openingBalance);
      if (!isFinite(openingBalance) || openingBalance < 0) errors.openingBalance = 'Enter an amount of 0 or more.';
      else if (openingBalance > 10000000) errors.openingBalance = 'Amount is too large.';
      else openingBalance = r2(openingBalance);
    }
    return { errors: errors, clean: { name: name, phone: phone, email: email, address: address, openingBalance: openingBalance } };
  }

  function addCustomer(input) {
    const v = validateCustomer(input || {});
    if (Object.keys(v.errors).length) return { ok: false, errors: v.errors, error: 'Please fix the highlighted fields.' };
    const c = v.clean;
    return tx(function () {
      const customer = { id: uid('c'), name: c.name, phone: c.phone, email: c.email, address: c.address, createdAt: new Date(clock()).toISOString() };
      state.customers.push(customer);
      let openingBill = null;
      if (c.openingBalance > 0) {
        openingBill = pushBill({
          customerId: customer.id, date: today(),
          items: [{ name: 'Opening balance (previous udhar)', qty: 1, price: c.openingBalance, amount: c.openingBalance }],
          subtotal: c.openingBalance, discountType: 'amount', discountValue: 0, discount: 0, total: c.openingBalance,
          notes: 'Opening balance carried over from the old khata notebook.', opening: true
        });
      }
      return { ok: true, customer: customer, openingBill: openingBill };
    });
  }

  function updateCustomer(id, input) {
    const existing = getCustomer(id);
    if (!existing) return { ok: false, error: 'Customer not found.' };
    const v = validateCustomer(Object.assign({}, input, { openingBalance: '' }), id);
    if (Object.keys(v.errors).length) return { ok: false, errors: v.errors, error: 'Please fix the highlighted fields.' };
    return tx(function () {
      const c = state.customers.find(function (x) { return x.id === id; });
      c.name = v.clean.name; c.phone = v.clean.phone; c.email = v.clean.email; c.address = v.clean.address;
      return { ok: true, customer: c };
    });
  }

  function deleteCustomer(id) {
    const c = getCustomer(id);
    if (!c) return { ok: false, error: 'Customer not found.' };
    return tx(function () {
      const billIds = new Set(state.bills.filter(function (b) { return b.customerId === id; }).map(function (b) { return b.id; }));
      const payCount = state.payments.filter(function (p) { return billIds.has(p.billId) || p.customerId === id; }).length;
      state.payments = state.payments.filter(function (p) { return !(billIds.has(p.billId) || p.customerId === id); });
      state.bills = state.bills.filter(function (b) { return b.customerId !== id; });
      state.emailLog = state.emailLog.filter(function (e) { return e.customerId !== id; });
      state.customers = state.customers.filter(function (x) { return x.id !== id; });
      return { ok: true, removedBills: billIds.size, removedPayments: payCount };
    });
  }

  function getCustomer(id) { return state.customers.find(function (c) { return c.id === id; }) || null; }

  function searchCustomers(q) {
    q = String(q || '').trim();
    const digits = q.replace(/\D/g, '');
    const list = state.customers.filter(function (c) {
      if (!q) return true;
      if (matches(c.name, q)) return true;
      return digits.length > 0 && c.phone.indexOf(digits) !== -1;
    });
    return list.slice().sort(function (a, b) { return a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }); });
  }

  /* ------------------------------------------------------------------ *
   * Items catalog (products) - used for barcode scanning and quick billing
   * ------------------------------------------------------------------ */
  function normalizeBarcode(v) { return String(v === null || v === undefined ? '' : v).trim().replace(/\s+/g, ''); }
  /** Barcodes from different scanners differ only by leading zeros (UPC-A 12 digits vs EAN-13). */
  function sameBarcode(a, b) {
    if (!a || !b) return false;
    if (a === b) return true;
    if (/^\d+$/.test(a) && /^\d+$/.test(b)) return a.replace(/^0+/, '') === b.replace(/^0+/, '');
    return false;
  }
  function getProduct(id) { return state.products.find(function (p) { return p.id === id; }) || null; }
  function findProductByBarcode(code) {
    const c = normalizeBarcode(code);
    if (!c) return null;
    return state.products.find(function (p) { return sameBarcode(p.barcode, c); }) || null;
  }
  function validateProduct(input, excludeId) {
    const errors = {};
    const name = cleanName(input.name);
    if (!name) errors.name = 'Item name is required.';
    else if (name.length > 100) errors.name = 'Name must be 100 characters or fewer.';
    const barcode = normalizeBarcode(input.barcode);
    if (barcode) {
      if (!/^[A-Za-z0-9\-._]{3,40}$/.test(barcode)) errors.barcode = 'Barcode can have letters, digits, - . _ (3 to 40 characters).';
      else {
        const dup = state.products.find(function (p) { return p.id !== excludeId && sameBarcode(p.barcode, barcode); });
        if (dup) errors.barcode = 'This barcode already belongs to "' + dup.name + '".';
      }
    }
    let price = parseNum(input.price);
    if (isBlank(input.price)) errors.price = 'Price is required.';
    else if (!isFinite(price) || price < 0) errors.price = 'Enter a price of 0 or more.';
    else if (price > 10000000) errors.price = 'Price is too large.';
    else price = r2(price);
    return { errors: errors, clean: { name: name, barcode: barcode, price: price } };
  }
  function addProduct(input) {
    const v = validateProduct(input || {});
    if (Object.keys(v.errors).length) return { ok: false, errors: v.errors, error: 'Please fix the highlighted fields.' };
    return tx(function () {
      const p = { id: uid('i'), name: v.clean.name, barcode: v.clean.barcode, price: v.clean.price, createdAt: new Date(clock()).toISOString() };
      state.products.push(p);
      return { ok: true, product: p };
    });
  }
  function updateProduct(id, input) {
    if (!getProduct(id)) return { ok: false, error: 'Item not found.' };
    const v = validateProduct(input || {}, id);
    if (Object.keys(v.errors).length) return { ok: false, errors: v.errors, error: 'Please fix the highlighted fields.' };
    return tx(function () {
      const p = getProduct(id);
      p.name = v.clean.name; p.barcode = v.clean.barcode; p.price = v.clean.price;
      return { ok: true, product: p };
    });
  }
  function deleteProduct(id) {
    if (!getProduct(id)) return { ok: false, error: 'Item not found.' };
    return tx(function () { state.products = state.products.filter(function (p) { return p.id !== id; }); return { ok: true }; });
  }
  function searchProducts(q) {
    q = String(q || '').trim();
    const list = state.products.filter(function (p) { return !q || matches(p.name + ' ' + p.barcode, q); });
    return list.slice().sort(function (a, b) { return a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }); });
  }

  /* ------------------------------------------------------------------ *
   * Bills
   * ------------------------------------------------------------------ */
  /** Pure calculation used both by the live form and by validation. */
  function computeTotals(items, discountType, discountValue) {
    const lines = (items || []).map(function (it) {
      const qty = parseNum(it.qty);
      const price = parseNum(it.price);
      const amount = isFinite(qty) && isFinite(price) ? r2(qty * price) : 0;
      return { name: String(it.name || ''), qty: qty, price: price, amount: amount };
    });
    const subtotalP = lines.reduce(function (a, l) { return a + paise(l.amount); }, 0);
    let dv = parseNum(discountValue);
    if (!isFinite(dv) || dv < 0) dv = 0;
    let discountP = 0;
    if (discountType === 'percent') discountP = Math.round(subtotalP * Math.min(dv, 100) / 100 + 1e-7);
    else discountP = paise(dv);
    discountP = Math.min(discountP, subtotalP);
    return { lines: lines, subtotal: subtotalP / 100, discount: discountP / 100, total: (subtotalP - discountP) / 100 };
  }

  function validateBillInput(input, ctx) {
    ctx = ctx || {};
    const errors = {};
    const itemErrors = [];
    const customer = getCustomer(input.customerId);
    if (!customer) errors.customerId = 'Please select a customer.';

    const date = clampStr(input.date, 10);
    if (!isValidDateStr(date)) errors.date = 'Enter a valid bill date.';
    else if (date > today()) errors.date = 'Bill date cannot be in the future.';

    const items = [];
    (input.items || []).forEach(function (raw, i) {
      const name = cleanName(raw.name);
      const blank = !name && isBlank(raw.price);
      if (blank) { itemErrors[i] = null; return; }
      const e = {};
      if (!name) e.name = 'Item name is required.';
      else if (name.length > 100) e.name = 'Too long (max 100).';
      const qty = parseNum(raw.qty);
      if (!isFinite(qty) || qty <= 0) e.qty = 'Quantity must be more than 0.';
      else if (qty > 100000) e.qty = 'Quantity is too large.';
      else if (Math.abs(qty * 1000 - Math.round(qty * 1000)) > 1e-6) e.qty = 'Max 3 decimal places.';
      const price = parseNum(raw.price);
      if (!isFinite(price) || price < 0) e.price = 'Enter a price of 0 or more.';
      else if (price > 10000000) e.price = 'Price is too large.';
      itemErrors[i] = Object.keys(e).length ? e : null;
      if (!itemErrors[i]) items.push({ name: name, qty: qty, price: r2(price), amount: r2(qty * r2(price)) });
    });
    const hasItemErrors = itemErrors.some(Boolean);
    if (!hasItemErrors && items.length === 0) errors.items = 'Add at least one item with a name, quantity and price.';

    const discountType = input.discountType === 'percent' ? 'percent' : 'amount';
    let discountValue = 0;
    if (!isBlank(input.discountValue)) {
      discountValue = parseNum(input.discountValue);
      if (!isFinite(discountValue) || discountValue < 0) errors.discount = 'Discount must be 0 or more.';
      else if (discountType === 'percent' && discountValue > 100) errors.discount = 'Discount cannot be more than 100%.';
    }
    const subtotal = sumMoney(items.map(function (i) { return i.amount; }));
    let discount = 0;
    if (!errors.discount) {
      const t = computeTotals(items, discountType, discountValue);
      discount = t.discount;
      if (discountType === 'amount' && paise(discountValue) > paise(subtotal)) errors.discount = 'Discount cannot be more than the bill subtotal.';
    }
    const total = r2(subtotal - discount);
    if (!hasItemErrors && !errors.items && !errors.discount && total <= 0) errors.discount = 'Bill total must be more than 0.';

    let paidNow = 0;
    if (!ctx.isEdit) {
      if (!isBlank(input.paidNow)) {
        paidNow = parseNum(input.paidNow);
        if (!isFinite(paidNow) || paidNow < 0) errors.paidNow = 'Enter an amount of 0 or more.';
        else if (paise(paidNow) > paise(total)) errors.paidNow = 'Amount paid cannot be more than the bill total (' + formatMoney(total) + ').';
        else paidNow = r2(paidNow);
      }
    }
    const method = PAYMENT_METHODS.indexOf(input.paidMethod) !== -1 ? input.paidMethod : 'Cash';
    const notes = String(input.notes || '').trim().slice(0, 300);

    const hasErrors = Object.keys(errors).length > 0 || hasItemErrors;
    return {
      hasErrors: hasErrors, errors: errors, itemErrors: itemErrors,
      clean: { customerId: input.customerId, date: date, items: items, subtotal: subtotal, discountType: discountType,
        discountValue: r2(discountValue), discount: discount, total: total, paidNow: paidNow, method: method, notes: notes }
    };
  }

  function pushBill(fields) {
    const bill = Object.assign({
      id: uid('b'), number: allocateBillNumber(), notes: '', createdAt: new Date(clock()).toISOString()
    }, fields);
    state.bills.push(bill);
    return bill;
  }

  function createBill(input) {
    input = input || {};
    if (input.token) {
      const dup = state.bills.find(function (b) { return b.token === input.token; });
      if (dup) return { ok: false, duplicate: true, bill: dup, error: 'This bill was already saved.' };
    }
    const v = validateBillInput(input);
    if (v.hasErrors) return { ok: false, errors: v.errors, itemErrors: v.itemErrors, error: 'Please fix the highlighted fields.' };
    const c = v.clean;
    return tx(function () {
      const bill = pushBill({
        customerId: c.customerId, date: c.date, items: c.items, subtotal: c.subtotal, discountType: c.discountType,
        discountValue: c.discountValue, discount: c.discount, total: c.total, notes: c.notes, token: input.token || undefined
      });
      let payment = null;
      if (c.paidNow > 0) {
        payment = pushPayment({ billId: bill.id, customerId: bill.customerId, amount: c.paidNow, date: c.date, method: c.method, note: 'Paid at the time of billing', token: input.token ? input.token + ':init' : undefined });
      }
      return { ok: true, bill: bill, payment: payment };
    });
  }

  function updateBill(id, input) {
    const existing = state.bills.find(function (b) { return b.id === id; });
    if (!existing) return { ok: false, error: 'Bill not found.' };
    const v = validateBillInput(input || {}, { isEdit: true });
    const paid = billPaid(id);
    const errors = Object.assign({}, v.errors);
    if (!errors.customerId && input.customerId !== existing.customerId && paid > 0) {
      errors.customerId = 'The customer cannot be changed after payments were recorded on this bill.';
    }
    if (!errors.discount && !v.hasErrors && paise(v.clean.total) < paise(paid)) {
      errors.items = 'The new total (' + formatMoney(v.clean.total) + ') is less than the ' + formatMoney(paid) + ' already paid on this bill. Delete or correct the payment first.';
    }
    if (v.hasErrors || Object.keys(errors).length) {
      return { ok: false, errors: errors, itemErrors: v.itemErrors, error: 'Please fix the highlighted fields.' };
    }
    const c = v.clean;
    return tx(function () {
      const b = state.bills.find(function (x) { return x.id === id; });
      b.customerId = c.customerId; b.date = c.date; b.items = c.items; b.subtotal = c.subtotal;
      b.discountType = c.discountType; b.discountValue = c.discountValue; b.discount = c.discount; b.total = c.total;
      b.notes = c.notes; b.updatedAt = new Date(clock()).toISOString();
      state.payments.forEach(function (p) { if (p.billId === id) p.customerId = c.customerId; });
      return { ok: true, bill: b };
    });
  }

  function deleteBill(id) {
    const b = state.bills.find(function (x) { return x.id === id; });
    if (!b) return { ok: false, error: 'Bill not found.' };
    return tx(function () {
      const removedPayments = state.payments.filter(function (p) { return p.billId === id; }).length;
      state.payments = state.payments.filter(function (p) { return p.billId !== id; });
      state.bills = state.bills.filter(function (x) { return x.id !== id; });
      return { ok: true, removedPayments: removedPayments };
    });
  }

  function paidMapPaise() {
    const m = new Map();
    state.payments.forEach(function (p) { m.set(p.billId, (m.get(p.billId) || 0) + paise(p.amount)); });
    return m;
  }
  function statusFrom(totalP, paidP) {
    if (paidP >= totalP) return 'paid';
    if (paidP <= 0) return 'unpaid';
    return 'partial';
  }
  function billPaid(billId) {
    let p = 0;
    state.payments.forEach(function (x) { if (x.billId === billId) p += paise(x.amount); });
    return p / 100;
  }
  function enrichBill(b, paidP, custMap) {
    const totalP = paise(b.total);
    const c = custMap.get(b.customerId);
    return Object.assign({}, b, {
      paid: paidP / 100,
      remaining: Math.max(0, totalP - paidP) / 100,
      status: statusFrom(totalP, paidP),
      customerName: c ? c.name : '(deleted customer)',
      customerPhone: c ? c.phone : ''
    });
  }
  function enrichBills() {
    const pm = paidMapPaise();
    const cm = new Map(state.customers.map(function (c) { return [c.id, c]; }));
    return state.bills.map(function (b) { return enrichBill(b, pm.get(b.id) || 0, cm); });
  }
  function getBill(id) {
    const b = state.bills.find(function (x) { return x.id === id; });
    if (!b) return null;
    const cm = new Map(state.customers.map(function (c) { return [c.id, c]; }));
    return enrichBill(b, Math.round(billPaid(id) * 100), cm);
  }
  function getBillByNumber(num) { return state.bills.find(function (b) { return b.number === num; }) || null; }
  function cmpBillsDesc(a, b) {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0;
  }

  /** filters: {q, status, from, to, customerId} */
  function listBills(f) {
    f = f || {};
    let list = enrichBills();
    if (f.customerId) list = list.filter(function (b) { return b.customerId === f.customerId; });
    if (f.status && f.status !== 'all') {
      if (f.status === 'pending') list = list.filter(function (b) { return b.status !== 'paid'; });
      else list = list.filter(function (b) { return b.status === f.status; });
    }
    if (f.from) list = list.filter(function (b) { return b.date >= f.from; });
    if (f.to) list = list.filter(function (b) { return b.date <= f.to; });
    if (f.q) {
      const digits = String(f.q).replace(/\D/g, '');
      list = list.filter(function (b) {
        return matches(b.number + ' ' + b.customerName, f.q) || (digits.length >= 3 && b.customerPhone.indexOf(digits) !== -1);
      });
    }
    return list.sort(cmpBillsDesc);
  }

  /* ------------------------------------------------------------------ *
   * Payments
   * ------------------------------------------------------------------ */
  function pushPayment(fields) {
    const p = Object.assign({ id: uid('p'), note: '', createdAt: new Date(clock()).toISOString() }, fields);
    if (p.token === undefined) delete p.token;
    state.payments.push(p);
    return p;
  }

  function validatePaymentCommon(input, minDate) {
    const errors = {};
    const amount = parseNum(input.amount);
    if (!isFinite(amount) || amount <= 0) errors.amount = 'Enter an amount greater than 0.';
    else if (amount > 10000000) errors.amount = 'Amount is too large.';
    const date = isBlank(input.date) ? today() : clampStr(input.date, 10);
    if (!isValidDateStr(date)) errors.date = 'Enter a valid payment date.';
    else if (date > today()) errors.date = 'Payment date cannot be in the future.';
    else if (minDate && date < minDate) errors.date = 'Payment cannot be dated before the bill (' + formatDate(minDate) + ').';
    const method = isBlank(input.method) ? 'Cash' : input.method;
    if (PAYMENT_METHODS.indexOf(method) === -1) errors.method = 'Choose a payment method.';
    const note = String(input.note || '').trim().slice(0, 200);
    return { errors: errors, amount: isFinite(amount) ? r2(amount) : NaN, date: date, method: method, note: note };
  }

  /** Records a payment against ONE bill. Guards against double submission. */
  function recordPayment(input) {
    input = input || {};
    if (input.token && state.payments.some(function (p) { return p.token === input.token; })) {
      return { ok: false, duplicate: true, error: 'This payment was already recorded.' };
    }
    const bill = getBill(input.billId);
    if (!bill) return { ok: false, error: 'Bill not found.' };
    const v = validatePaymentCommon(input, bill.date);
    if (!v.errors.amount) {
      if (bill.remaining <= 0) v.errors.amount = 'This bill is already fully paid.';
      else if (paise(v.amount) > paise(bill.remaining)) v.errors.amount = 'Amount is more than the balance due (' + formatMoney(bill.remaining) + ').';
    }
    if (Object.keys(v.errors).length) return { ok: false, errors: v.errors, error: 'Please fix the highlighted fields.' };

    if (!input.confirmDuplicate) {
      const now = clock();
      const recent = state.payments.find(function (p) {
        return p.billId === bill.id && paise(p.amount) === paise(v.amount) && now - Date.parse(p.createdAt) < DUPLICATE_WINDOW_MS && now - Date.parse(p.createdAt) >= 0;
      });
      if (recent) {
        return { ok: false, needsConfirm: true, error: 'A payment of ' + formatMoney(v.amount) + ' was just recorded for this bill. Record it again?' };
      }
    }
    return tx(function () {
      const p = pushPayment({ billId: bill.id, customerId: bill.customerId, amount: v.amount, date: v.date, method: v.method, note: v.note, token: input.token });
      return { ok: true, payment: p, bill: getBill(bill.id) };
    });
  }

  function pendingBillsOf(customerId) {
    return enrichBills()
      .filter(function (b) { return b.customerId === customerId && b.remaining > 0; })
      .sort(function (a, b) { return a.date !== b.date ? (a.date < b.date ? -1 : 1) : (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0); });
  }

  /** Records a lump-sum payment from a customer; settles the OLDEST bills first (traditional khata). */
  function recordCustomerPayment(input) {
    input = input || {};
    if (input.token && state.payments.some(function (p) { return p.token && p.token.indexOf(input.token + ':') === 0; })) {
      return { ok: false, duplicate: true, error: 'This payment was already recorded.' };
    }
    const customer = getCustomer(input.customerId);
    if (!customer) return { ok: false, error: 'Customer not found.' };
    const pending = pendingBillsOf(customer.id);
    const outstandingP = pending.reduce(function (a, b) { return a + paise(b.remaining); }, 0);
    const v = validatePaymentCommon(input, null);
    if (!v.errors.amount) {
      if (outstandingP <= 0) v.errors.amount = 'This customer has nothing pending.';
      else if (paise(v.amount) > outstandingP) v.errors.amount = 'Amount is more than the outstanding balance (' + formatMoney(outstandingP / 100) + ').';
    }
    // The payment must not be dated before the oldest bill it settles.
    if (!v.errors.amount && !v.errors.date) {
      let left = paise(v.amount);
      for (const b of pending) {
        if (left <= 0) break;
        if (v.date < b.date) { v.errors.date = 'Payment cannot be dated before bill ' + b.number + ' (' + formatDate(b.date) + ').'; break; }
        left -= Math.min(left, paise(b.remaining));
      }
    }
    if (Object.keys(v.errors).length) return { ok: false, errors: v.errors, error: 'Please fix the highlighted fields.' };

    if (!input.confirmDuplicate) {
      const now = clock();
      const groups = new Map();
      state.payments.forEach(function (p) {
        if (p.customerId !== customer.id) return;
        const age = now - Date.parse(p.createdAt);
        if (age < 0 || age >= DUPLICATE_WINDOW_MS) return;
        const key = p.batchId || p.id;
        groups.set(key, (groups.get(key) || 0) + paise(p.amount));
      });
      let dup = false;
      groups.forEach(function (sum) { if (sum === paise(v.amount)) dup = true; });
      if (dup) return { ok: false, needsConfirm: true, error: 'A payment of ' + formatMoney(v.amount) + ' was just recorded for this customer. Record it again?' };
    }
    return tx(function () {
      let left = paise(v.amount);
      const batchId = uid('batch');
      const made = [];
      for (const b of pending) {
        if (left <= 0) break;
        const take = Math.min(left, paise(b.remaining));
        const p = pushPayment({
          billId: b.id, customerId: customer.id, amount: take / 100, date: v.date, method: v.method, note: v.note,
          batchId: batchId, token: input.token ? input.token + ':' + b.id : undefined
        });
        made.push({ payment: p, billNumber: b.number, billId: b.id, amount: take / 100, settled: take === paise(b.remaining) });
        left -= take;
      }
      return { ok: true, allocations: made, total: v.amount, date: v.date, method: v.method };
    });
  }

  function deletePayment(id) {
    if (!state.payments.some(function (p) { return p.id === id; })) return { ok: false, error: 'Payment not found.' };
    return tx(function () {
      state.payments = state.payments.filter(function (p) { return p.id !== id; });
      return { ok: true };
    });
  }
  function getPayment(id) { return state.payments.find(function (p) { return p.id === id; }) || null; }
  function paymentsOfBill(billId) {
    return state.payments.filter(function (p) { return p.billId === billId; })
      .sort(function (a, b) { return a.date !== b.date ? (a.date < b.date ? -1 : 1) : (a.createdAt < b.createdAt ? -1 : 1); });
  }

  /* ------------------------------------------------------------------ *
   * Ledger / khata
   * ------------------------------------------------------------------ */
  function customerLedger(customerId) {
    const bills = state.bills.filter(function (b) { return b.customerId === customerId; });
    const billMap = new Map(state.bills.map(function (b) { return [b.id, b]; }));
    const entries = [];
    bills.forEach(function (b) {
      entries.push({ type: 'bill', rank: 0, date: b.date, createdAt: b.createdAt, billId: b.id, ref: b.number,
        description: b.opening ? 'Opening balance (previous udhar)' : 'Purchase - ' + b.items.length + (b.items.length === 1 ? ' item' : ' items'),
        debit: b.total, credit: 0 });
    });
    state.payments.filter(function (p) { return p.customerId === customerId; }).forEach(function (p) {
      const b = billMap.get(p.billId);
      entries.push({ type: 'payment', rank: 1, date: p.date, createdAt: p.createdAt, billId: p.billId, paymentId: p.id,
        ref: b ? b.number : '', description: 'Payment received via ' + p.method + (p.note ? ' - ' + p.note : ''), debit: 0, credit: p.amount });
    });
    entries.sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
      return a.rank - b.rank;
    });
    let bal = 0;
    entries.forEach(function (e) { bal += paise(e.debit) - paise(e.credit); e.balance = bal / 100; });
    return entries;
  }

  function blankSummary(customer) {
    return { customer: customer, billedP: 0, paidP: 0, billCount: 0, unpaidCount: 0, partialCount: 0, paidCount: 0, lastBillDate: '', lastPaymentDate: '', oldestDueDate: '' };
  }
  function finishSummary(s) {
    s.billed = s.billedP / 100; s.paid = s.paidP / 100; s.outstanding = Math.max(0, s.billedP - s.paidP) / 100;
    return s;
  }
  function customerSummaries() {
    const map = new Map(state.customers.map(function (c) { return [c.id, blankSummary(c)]; }));
    enrichBills().forEach(function (b) {
      const s = map.get(b.customerId);
      if (!s) return;
      s.billedP += paise(b.total); s.paidP += paise(b.paid); s.billCount++;
      if (b.status === 'paid') s.paidCount++; else if (b.status === 'partial') s.partialCount++; else s.unpaidCount++;
      if (!s.lastBillDate || b.date > s.lastBillDate) s.lastBillDate = b.date;
      if (b.remaining > 0 && (!s.oldestDueDate || b.date < s.oldestDueDate)) s.oldestDueDate = b.date;
    });
    state.payments.forEach(function (p) {
      const s = map.get(p.customerId);
      if (s && (!s.lastPaymentDate || p.date > s.lastPaymentDate)) s.lastPaymentDate = p.date;
    });
    return Array.from(map.values()).map(finishSummary);
  }
  function customerSummary(customerId) {
    const c = getCustomer(customerId);
    if (!c) return null;
    return customerSummaries().find(function (s) { return s.customer.id === customerId; });
  }

  /* ------------------------------------------------------------------ *
   * Transactions, dashboard & reports
   * ------------------------------------------------------------------ */
  /** filters: {q, kind: all|bill|payment, status, method, from, to, limit} */
  function listTransactions(f) {
    f = f || {};
    const bills = enrichBills();
    const billMap = new Map(bills.map(function (b) { return [b.id, b]; }));
    const custMap = new Map(state.customers.map(function (c) { return [c.id, c]; }));
    let list = [];
    if (f.kind !== 'payment') {
      bills.forEach(function (b) {
        list.push({ id: 'bill_' + b.id, kind: 'bill', date: b.date, createdAt: b.createdAt, customerId: b.customerId, customerName: b.customerName,
          customerPhone: b.customerPhone, billId: b.id, ref: b.number, description: b.opening ? 'Opening balance' : 'Sale (' + b.items.length + (b.items.length === 1 ? ' item' : ' items') + ')',
          method: '', amount: b.total, status: b.status });
      });
    }
    if (f.kind !== 'bill') {
      state.payments.forEach(function (p) {
        const b = billMap.get(p.billId);
        const c = custMap.get(p.customerId);
        list.push({ id: 'pay_' + p.id, kind: 'payment', date: p.date, createdAt: p.createdAt, customerId: p.customerId, customerName: c ? c.name : '(deleted customer)',
          customerPhone: c ? c.phone : '', billId: p.billId, paymentId: p.id, ref: b ? b.number : '', description: 'Payment received' + (p.note ? ' - ' + p.note : ''),
          method: p.method, amount: p.amount, status: b ? b.status : '' });
      });
    }
    if (f.status && f.status !== 'all') list = list.filter(function (t) { return t.status === f.status; });
    if (f.method && f.method !== 'all') list = list.filter(function (t) { return t.kind === 'payment' && t.method === f.method; });
    if (f.from) list = list.filter(function (t) { return t.date >= f.from; });
    if (f.to) list = list.filter(function (t) { return t.date <= f.to; });
    if (f.q) {
      const digits = String(f.q).replace(/\D/g, '');
      list = list.filter(function (t) {
        return matches(t.ref + ' ' + t.customerName + ' ' + t.description, f.q) || (digits.length >= 3 && t.customerPhone.indexOf(digits) !== -1);
      });
    }
    list.sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1;
      return a.kind === 'payment' ? -1 : 1;
    });
    return f.limit ? list.slice(0, f.limit) : list;
  }

  function dashboardStats() {
    const bills = enrichBills();
    const t = today();
    const m = startOfMonth(t);
    let salesP = 0, paidP = 0, unpaid = 0, partial = 0, paidBills = 0, todaySalesP = 0, monthSalesP = 0, todayCollP = 0, monthCollP = 0;
    bills.forEach(function (b) {
      salesP += paise(b.total);
      paidP += paise(b.paid);
      if (b.status === 'unpaid') unpaid++; else if (b.status === 'partial') partial++; else paidBills++;
      if (b.date === t) todaySalesP += paise(b.total);
      if (b.date >= m && b.date <= t) monthSalesP += paise(b.total);
    });
    state.payments.forEach(function (p) {
      if (p.date === t) todayCollP += paise(p.amount);
      if (p.date >= m && p.date <= t) monthCollP += paise(p.amount);
    });
    const sums = customerSummaries();
    return {
      totalSales: salesP / 100, totalReceived: paidP / 100, totalOutstanding: Math.max(0, salesP - paidP) / 100,
      customers: state.customers.length, customersWithDue: sums.filter(function (s) { return s.outstanding > 0; }).length,
      unpaidBills: unpaid, partialBills: partial, paidBills: paidBills, totalBills: bills.length,
      todaySales: todaySalesP / 100, monthSales: monthSalesP / 100, todayCollected: todayCollP / 100, monthCollected: monthCollP / 100
    };
  }

  /** Last N days (ending today) of billed vs collected amounts. */
  function dailySeries(days) {
    const end = today();
    const out = [];
    const idx = new Map();
    for (let i = days - 1; i >= 0; i--) {
      const d = addDays(end, -i);
      idx.set(d, out.length);
      out.push({ date: d, sales: 0, collected: 0 });
    }
    state.bills.forEach(function (b) { if (idx.has(b.date)) out[idx.get(b.date)].sales += paise(b.total); });
    state.payments.forEach(function (p) { if (idx.has(p.date)) out[idx.get(p.date)].collected += paise(p.amount); });
    out.forEach(function (o) { o.sales /= 100; o.collected /= 100; });
    return out;
  }

  /**
   * Sales report.  groupBy: 'day' | 'week' | 'month'.
   *   sales      = total of bills dated in the bucket
   *   collected  = payments received (dated) in the bucket
   *   pending    = balance still due today on the bills dated in the bucket
   */
  function buildReport(opts) {
    const groupBy = ['day', 'week', 'month'].indexOf(opts.groupBy) !== -1 ? opts.groupBy : 'day';
    let from = opts.from, to = opts.to;
    if (!isValidDateStr(from) || !isValidDateStr(to)) return { ok: false, error: 'Choose a valid date range.' };
    if (from > to) return { ok: false, error: 'The "from" date must not be after the "to" date.' };
    if (diffDays(to, from) > 3660) return { ok: false, error: 'Please choose a range of 10 years or less.' };

    const keyOf = function (d) { return groupBy === 'day' ? d : groupBy === 'week' ? startOfWeek(d) : startOfMonth(d); };
    const nextKey = function (k) { return groupBy === 'day' ? addDays(k, 1) : groupBy === 'week' ? addDays(k, 7) : addMonths(k, 1); };
    const labelOf = function (k) {
      if (groupBy === 'day') return formatDate(k) + ' (' + DAYS[new Date(toUTC(k)).getUTCDay()] + ')';
      if (groupBy === 'week') return formatDate(k) + ' – ' + formatDate(addDays(k, 6));
      const p = k.split('-'); return MONTHS_LONG[Number(p[1]) - 1] + ' ' + p[0];
    };

    const rows = [];
    const index = new Map();
    let k = keyOf(from);
    const lastKey = keyOf(to);
    let guard = 0;
    while (k <= lastKey && guard++ < 4000) {
      index.set(k, rows.length);
      rows.push({ key: k, label: labelOf(k), bills: 0, salesP: 0, collectedP: 0, pendingP: 0 });
      k = nextKey(k);
    }
    const bills = enrichBills().filter(function (b) { return b.date >= from && b.date <= to; });
    bills.forEach(function (b) {
      const r = rows[index.get(keyOf(b.date))];
      r.bills++; r.salesP += paise(b.total); r.pendingP += paise(b.remaining);
    });
    state.payments.forEach(function (p) {
      if (p.date < from || p.date > to) return;
      rows[index.get(keyOf(p.date))].collectedP += paise(p.amount);
    });
    const totals = { bills: 0, salesP: 0, collectedP: 0, pendingP: 0 };
    rows.forEach(function (r) {
      totals.bills += r.bills; totals.salesP += r.salesP; totals.collectedP += r.collectedP; totals.pendingP += r.pendingP;
      r.sales = r.salesP / 100; r.collected = r.collectedP / 100; r.pending = r.pendingP / 100;
    });
    totals.sales = totals.salesP / 100; totals.collected = totals.collectedP / 100; totals.pending = totals.pendingP / 100;
    return { ok: true, groupBy: groupBy, from: from, to: to, rows: rows, totals: totals };
  }

  function customerOutstandingReport() {
    const t = today();
    return customerSummaries().filter(function (s) { return s.outstanding > 0; }).map(function (s) {
      return Object.assign({}, s, { daysOverdue: s.oldestDueDate ? Math.max(0, diffDays(t, s.oldestDueDate)) : 0 });
    }).sort(function (a, b) { return b.outstanding - a.outstanding; });
  }

  /* ------------------------------------------------------------------ *
   * Email log
   * ------------------------------------------------------------------ */
  function logEmail(entry) {
    return tx(function () {
      state.emailLog.push({
        id: uid('e'), at: new Date(clock()).toISOString(), type: clampStr(entry.type, 30), customerId: entry.customerId || '',
        billId: entry.billId || '', to: clampStr(entry.to, 120), subject: clampStr(entry.subject, 200),
        method: entry.method === 'server' ? 'server' : 'draft'
      });
      if (state.emailLog.length > 500) state.emailLog = state.emailLog.slice(-500);
      return { ok: true };
    });
  }
  function emailsOf(customerId) {
    return state.emailLog.filter(function (e) { return e.customerId === customerId; }).sort(function (a, b) { return a.at < b.at ? 1 : -1; });
  }

  /* ------------------------------------------------------------------ *
   * CSV + datasets for export
   * ------------------------------------------------------------------ */
  function csvCell(v) {
    if (v === null || v === undefined) return '';
    if (typeof v === 'number') return String(v);
    let s = String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // neutralise spreadsheet formula injection
    if (/[",\n\r]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  }
  function toCSV(headers, rows) {
    return '﻿' + [headers].concat(rows).map(function (r) { return r.map(csvCell).join(','); }).join('\r\n');
  }

  const datasets = {
    customers: function () {
      const sums = customerSummaries();
      return {
        headers: ['Name', 'Phone', 'Email', 'Address', 'Customer since', 'Total billed', 'Total paid', 'Outstanding'],
        rows: sums.map(function (s) { return [s.customer.name, s.customer.phone, s.customer.email, s.customer.address, s.customer.createdAt.slice(0, 10), s.billed, s.paid, s.outstanding]; })
          .sort(function (a, b) { return String(a[0]).localeCompare(String(b[0])); })
      };
    },
    products: function () {
      return {
        headers: ['Item', 'Barcode', 'Price'],
        rows: searchProducts('').map(function (p) { return [p.name, p.barcode, p.price]; })
      };
    },
    bills: function (list) {
      list = list || listBills({});
      return {
        headers: ['Bill number', 'Date', 'Customer', 'Phone', 'Items', 'Subtotal', 'Discount', 'Total', 'Paid', 'Balance', 'Status'],
        rows: list.map(function (b) {
          return [b.number, b.date, b.customerName, b.customerPhone, b.items.map(function (i) { return i.name + ' x' + formatQty(i.qty); }).join('; '), b.subtotal, b.discount, b.total, b.paid, b.remaining, STATUS_LABEL[b.status]];
        })
      };
    },
    payments: function () {
      const billMap = new Map(state.bills.map(function (b) { return [b.id, b]; }));
      const custMap = new Map(state.customers.map(function (c) { return [c.id, c]; }));
      const list = state.payments.slice().sort(function (a, b) { return a.date !== b.date ? (a.date < b.date ? 1 : -1) : (a.createdAt < b.createdAt ? 1 : -1); });
      return {
        headers: ['Date', 'Customer', 'Bill number', 'Amount', 'Method', 'Note'],
        rows: list.map(function (p) {
          const b = billMap.get(p.billId); const c = custMap.get(p.customerId);
          return [p.date, c ? c.name : '', b ? b.number : '', p.amount, p.method, p.note];
        })
      };
    },
    transactions: function (list) {
      list = list || listTransactions({});
      return {
        headers: ['Date', 'Type', 'Customer', 'Bill number', 'Description', 'Method', 'Amount', 'Bill status'],
        rows: list.map(function (t) { return [t.date, t.kind === 'bill' ? 'Sale' : 'Payment', t.customerName, t.ref, t.description, t.method, t.amount, STATUS_LABEL[t.status] || '']; })
      };
    },
    ledger: function (customerId) {
      return {
        headers: ['Date', 'Bill number', 'Details', 'Debit (bill)', 'Credit (payment)', 'Balance'],
        rows: customerLedger(customerId).map(function (e) { return [e.date, e.ref, e.description, e.debit || '', e.credit || '', e.balance]; })
      };
    },
    outstanding: function () {
      return {
        headers: ['Customer', 'Phone', 'Pending bills', 'Total billed', 'Total paid', 'Outstanding', 'Oldest due date', 'Days overdue'],
        rows: customerOutstandingReport().map(function (s) { return [s.customer.name, s.customer.phone, s.unpaidCount + s.partialCount, s.billed, s.paid, s.outstanding, s.oldestDueDate, s.daysOverdue]; })
      };
    },
    report: function (rep) {
      return {
        headers: ['Period', 'Bills', 'Sales', 'Money collected', 'Pending on these bills'],
        rows: rep.rows.map(function (r) { return [r.label, r.bills, r.sales, r.collected, r.pending]; })
          .concat([['TOTAL', rep.totals.bills, rep.totals.sales, rep.totals.collected, rep.totals.pending]])
      };
    }
  };

  /* ------------------------------------------------------------------ *
   * Backup & restore
   * ------------------------------------------------------------------ */
  const SECRET_SETTINGS = ['emailEndpoint', 'emailAccessKey'];

  function exportBackup() {
    const data = JSON.parse(JSON.stringify({
      customers: state.customers, bills: state.bills, payments: state.payments, products: state.products, emailLog: state.emailLog, settings: state.settings
    }));
    SECRET_SETTINGS.forEach(function (k) { delete data.settings[k]; }); // never write secrets into a file that may be shared
    delete data.settings.lastBackupAt;
    return {
      app: APP_ID, schemaVersion: SCHEMA_VERSION, exportedAt: new Date(clock()).toISOString(),
      counts: { customers: data.customers.length, bills: data.bills.length, payments: data.payments.length, products: data.products.length },
      data: data
    };
  }
  function markBackupDone() {
    return tx(function () { state.settings.lastBackupAt = new Date(clock()).toISOString(); return { ok: true }; });
  }

  /**
   * Validates and sanitises a parsed backup file. Returns {ok, errors[], summary, clean}.
   * Only known fields are copied, so a hand-edited or hostile file cannot inject anything odd.
   */
  function validateBackup(obj) {
    const errors = [];
    const fail = function (m) { if (errors.length < 12) errors.push(m); };
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return { ok: false, errors: ['This is not a valid backup file.'] };
    if (obj.app !== APP_ID) return { ok: false, errors: ['This file was not created by General Store Khata.'] };
    if (typeof obj.schemaVersion === 'number' && obj.schemaVersion > SCHEMA_VERSION) {
      return { ok: false, errors: ['This backup was made by a newer version of the app. Please update the app first.'] };
    }
    const d = obj.data;
    if (!d || typeof d !== 'object' || !Array.isArray(d.customers) || !Array.isArray(d.bills) || !Array.isArray(d.payments)) {
      return { ok: false, errors: ['The backup file is missing customers, bills or payments.'] };
    }
    const str = function (v, max) { return clampStr(v, max); };
    const num = function (v) { const n = typeof v === 'number' ? v : parseNum(v); return isFinite(n) ? n : NaN; };

    const customers = [];
    const cIds = new Set();
    d.customers.forEach(function (c, i) {
      if (!c || typeof c !== 'object') return fail('Customer #' + (i + 1) + ' is invalid.');
      const id = str(c.id, 80);
      const name = cleanName(c.name).slice(0, 80);
      if (!id || !name) return fail('Customer #' + (i + 1) + ' has no id or name.');
      if (cIds.has(id)) return fail('Duplicate customer id found (' + name + ').');
      cIds.add(id);
      customers.push({ id: id, name: name, phone: normalizePhone(c.phone), email: str(c.email, 120).toLowerCase(), address: str(c.address, 200),
        createdAt: isNaN(Date.parse(c.createdAt)) ? new Date(clock()).toISOString() : new Date(Date.parse(c.createdAt)).toISOString(), demo: c.demo ? true : undefined });
    });

    const bills = [];
    const bIds = new Set();
    const numbers = new Set();
    d.bills.forEach(function (b, i) {
      if (!b || typeof b !== 'object') return fail('Bill #' + (i + 1) + ' is invalid.');
      const id = str(b.id, 80), number = str(b.number, 40);
      if (!id || !number) return fail('Bill #' + (i + 1) + ' has no id or number.');
      if (bIds.has(id)) return fail('Duplicate bill id found (' + number + ').');
      if (numbers.has(number)) return fail('Duplicate bill number ' + number + '.');
      if (!cIds.has(b.customerId)) return fail('Bill ' + number + ' belongs to a customer that is not in the file.');
      if (!isValidDateStr(b.date)) return fail('Bill ' + number + ' has an invalid date.');
      if (!Array.isArray(b.items) || b.items.length === 0) return fail('Bill ' + number + ' has no items.');
      const items = [];
      for (const it of b.items) {
        const qty = num(it && it.qty), price = num(it && it.price);
        const name = cleanName(it && it.name).slice(0, 100);
        if (!name || !isFinite(qty) || qty <= 0 || !isFinite(price) || price < 0) { fail('Bill ' + number + ' has an invalid item.'); return; }
        items.push({ name: name, qty: qty, price: r2(price), amount: r2(qty * r2(price)) });
      }
      if (items.length !== b.items.length) return;
      const dType = b.discountType === 'percent' ? 'percent' : 'amount';
      const dVal = num(b.discountValue);
      const totals = computeTotals(items, dType, isFinite(dVal) ? dVal : 0);
      const storedTotal = num(b.total);
      if (!isFinite(storedTotal) || paise(storedTotal) !== paise(totals.total)) return fail('Bill ' + number + ': the total does not match its items and discount.');
      bIds.add(id); numbers.add(number);
      bills.push({ id: id, number: number, customerId: b.customerId, date: b.date, items: items, subtotal: totals.subtotal, discountType: dType,
        discountValue: isFinite(dVal) ? r2(dVal) : 0, discount: totals.discount, total: totals.total, notes: String(b.notes || '').slice(0, 300),
        createdAt: isNaN(Date.parse(b.createdAt)) ? new Date(clock()).toISOString() : new Date(Date.parse(b.createdAt)).toISOString(),
        opening: b.opening ? true : undefined, demo: b.demo ? true : undefined, token: b.token ? str(b.token, 120) : undefined });
    });

    const payments = [];
    const pIds = new Set();
    const billTotals = new Map(bills.map(function (b) { return [b.id, paise(b.total)]; }));
    const billCust = new Map(bills.map(function (b) { return [b.id, b.customerId]; }));
    const paidSoFar = new Map();
    d.payments.forEach(function (p, i) {
      if (!p || typeof p !== 'object') return fail('Payment #' + (i + 1) + ' is invalid.');
      const id = str(p.id, 80);
      if (!id) return fail('Payment #' + (i + 1) + ' has no id.');
      if (pIds.has(id)) return fail('Duplicate payment id found.');
      if (!billTotals.has(p.billId)) return fail('A payment points to a bill that is not in the file.');
      const amount = num(p.amount);
      if (!isFinite(amount) || amount <= 0) return fail('A payment has an invalid amount.');
      if (!isValidDateStr(p.date)) return fail('A payment has an invalid date.');
      const method = PAYMENT_METHODS.indexOf(p.method) !== -1 ? p.method : 'Other';
      pIds.add(id);
      paidSoFar.set(p.billId, (paidSoFar.get(p.billId) || 0) + paise(amount));
      payments.push({ id: id, billId: p.billId, customerId: billCust.get(p.billId), amount: r2(amount), date: p.date, method: method,
        note: String(p.note || '').slice(0, 200), createdAt: isNaN(Date.parse(p.createdAt)) ? new Date(clock()).toISOString() : new Date(Date.parse(p.createdAt)).toISOString(),
        batchId: p.batchId ? str(p.batchId, 80) : undefined, token: p.token ? str(p.token, 120) : undefined, demo: p.demo ? true : undefined });
    });
    paidSoFar.forEach(function (paidP, billId) {
      if (paidP > billTotals.get(billId)) {
        const b = bills.find(function (x) { return x.id === billId; });
        fail('Payments on bill ' + (b ? b.number : '') + ' add up to more than the bill total.');
      }
    });

    const products = [];
    const pcodes = [];
    (Array.isArray(d.products) ? d.products : []).forEach(function (p, i) {
      if (!p || typeof p !== 'object') return fail('Item #' + (i + 1) + ' is invalid.');
      const id = str(p.id, 80), name = cleanName(p.name).slice(0, 100), barcode = normalizeBarcode(p.barcode).slice(0, 40), price = num(p.price);
      if (!id || !name || !isFinite(price) || price < 0) return fail('Item #' + (i + 1) + ' has a missing id, name or price.');
      if (products.some(function (x) { return x.id === id; })) return fail('Duplicate item id found (' + name + ').');
      if (barcode && pcodes.some(function (c) { return sameBarcode(c, barcode); })) return fail('Two items share the barcode ' + barcode + '.');
      if (barcode) pcodes.push(barcode);
      products.push({ id: id, name: name, barcode: barcode, price: r2(price), createdAt: isNaN(Date.parse(p.createdAt)) ? new Date(clock()).toISOString() : new Date(Date.parse(p.createdAt)).toISOString(), demo: p.demo ? true : undefined });
    });

    const emailLog = [];
    (Array.isArray(d.emailLog) ? d.emailLog : []).slice(-500).forEach(function (e) {
      if (!e || typeof e !== 'object' || isNaN(Date.parse(e.at))) return;
      emailLog.push({ id: str(e.id, 80) || uid('e'), at: new Date(Date.parse(e.at)).toISOString(), type: str(e.type, 30), customerId: cIds.has(e.customerId) ? e.customerId : '',
        billId: bIds.has(e.billId) ? e.billId : '', to: str(e.to, 120), subject: str(e.subject, 200), method: e.method === 'server' ? 'server' : 'draft' });
    });

    // Settings: only known keys, never the email secrets.
    const settings = defaultSettings();
    const incoming = d.settings && typeof d.settings === 'object' ? d.settings : {};
    Object.keys(settings).forEach(function (k) {
      if (SECRET_SETTINGS.indexOf(k) !== -1 || k === 'lastBackupAt') return;
      if (!(k in incoming)) return;
      if (typeof settings[k] === 'number') { const n = num(incoming[k]); if (isFinite(n) && n >= 1) settings[k] = Math.floor(n); }
      else if (typeof settings[k] === 'boolean') settings[k] = !!incoming[k];
      else settings[k] = str(incoming[k], k === 'paymentDetails' ? 500 : 200);
    });
    if (!/^[A-Z0-9]{1,8}$/.test(settings.billPrefix)) settings.billPrefix = 'INV';
    if (['light', 'dark', 'system'].indexOf(settings.theme) === -1) settings.theme = 'system';
    if (!settings.shopName) settings.shopName = 'My General Store';
    if (settings.emailMode !== 'direct') settings.emailMode = 'manual';

    if (errors.length) return { ok: false, errors: errors };
    return {
      ok: true, errors: [], exportedAt: obj.exportedAt || '',
      summary: { customers: customers.length, bills: bills.length, payments: payments.length, products: products.length },
      clean: { customers: customers, bills: bills, payments: payments, products: products, emailLog: emailLog, settings: settings }
    };
  }

  /** Replaces ALL current data with the backup. The previous data is kept as an undo snapshot. */
  function importBackup(obj) {
    const v = validateBackup(obj);
    if (!v.ok) return { ok: false, errors: v.errors, error: v.errors[0] };
    const prev = JSON.stringify(state);
    return tx(function () {
      if (adapter.saveSnapshot) adapter.saveSnapshot(prev);
      const keep = { emailEndpoint: state.settings.emailEndpoint, emailAccessKey: state.settings.emailAccessKey, lastBackupAt: state.settings.lastBackupAt };
      const settings = Object.assign(defaultSettings(), v.clean.settings, keep);
      // Make sure the bill counter can never hand out an existing number again.
      state = migrate({ customers: v.clean.customers, bills: v.clean.bills, payments: v.clean.payments, products: v.clean.products, emailLog: v.clean.emailLog, settings: settings });
      allocateBillNumberGuard();
      return { ok: true, summary: v.summary };
    });
  }
  function allocateBillNumberGuard() {
    const s = state.settings;
    while (state.bills.some(function (b) { return b.number === s.billPrefix + '-' + String(s.nextBillSeq).padStart(4, '0'); })) s.nextBillSeq++;
  }
  function hasRestoreSnapshot() { return !!(adapter.loadSnapshot && adapter.loadSnapshot()); }
  function undoRestore() {
    const snap = adapter.loadSnapshot && adapter.loadSnapshot();
    if (!snap) return { ok: false, error: 'There is nothing to undo.' };
    return tx(function () {
      state = migrate(JSON.parse(snap));
      if (adapter.clearSnapshot) adapter.clearSnapshot();
      return { ok: true };
    });
  }

  /* ------------------------------------------------------------------ *
   * Demo data & reset
   * ------------------------------------------------------------------ */
  function hasDemo() {
    return state.customers.some(function (c) { return c.demo; }) || state.bills.some(function (b) { return b.demo; }) || state.products.some(function (p) { return p.demo; });
  }

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const DEMO_CATALOG = [
    ['Aashirvaad Atta 5 kg', 265], ['Fortune Sunflower Oil 1 L', 145], ['Tata Salt 1 kg', 28], ['Toor Dal 1 kg', 165],
    ['Sugar 1 kg', 46], ['Basmati Rice 1 kg', 120], ['Tata Tea Gold 250 g', 135], ['Maggi Noodles (pack of 4)', 56],
    ['Surf Excel Easy Wash 1 kg', 130], ['Parle-G Biscuits', 10], ['Amul Butter 100 g', 62], ['Red Label Tea 500 g', 240],
    ['Haldi Powder 200 g', 55], ['Mustard Oil 1 L', 160], ['Colgate Toothpaste 150 g', 98], ['Lifebuoy Soap', 38],
    ['Chana Dal 1 kg', 98], ['Moong Dal 1 kg', 125], ['Poha 500 g', 42], ['Dettol Handwash 200 ml', 99],
    ['Britannia Good Day', 30], ['Sooji (Rava) 1 kg', 52], ['Jaggery (Gur) 1 kg', 70], ['Eggs (tray of 30)', 210]
  ];
  const DEMO_CUSTOMERS = [
    { name: 'Ramesh Kumar', phone: '9990000001', email: 'ramesh.kumar@example.com', address: 'House 14, Gali 3, Shakti Nagar', mode: 'regular' },
    { name: 'Sunita Devi', phone: '9990000002', email: 'sunita.devi@example.com', address: 'B-22, Ashok Vihar', mode: 'udhar' },
    { name: 'Mohd. Irfan', phone: '9990000003', email: 'irfan.mohd@example.com', address: '45, Jama Masjid Road', mode: 'partial' },
    { name: 'Anita Sharma', phone: '9990000004', email: 'anita.sharma@example.com', address: 'Flat 301, Sai Apartments', mode: 'regular' },
    { name: 'Vijay Singh', phone: '9990000005', email: '', address: 'Near Bus Stand', mode: 'udhar' },
    { name: 'Priya Verma', phone: '9990000006', email: 'priya.verma@example.com', address: '', mode: 'partial' },
    { name: 'Gurpreet Singh', phone: '9990000007', email: 'gurpreet.singh@example.com', address: 'Model Town', mode: 'regular' },
    { name: 'Lakshmi Iyer', phone: '9990000008', email: 'lakshmi.iyer@example.com', address: 'Sector 9, Block C', mode: 'partial' }
  ];

  /** EAN-13 check digit for a 12-digit base (demo items use the shop-internal prefix 2). */
  function ean13Check(base12) {
    let sum = 0;
    for (let i = 0; i < 12; i++) sum += Number(base12[i]) * (i % 2 === 0 ? 1 : 3);
    return String((10 - (sum % 10)) % 10);
  }

  function loadDemo() {
    if (hasDemo()) return { ok: false, error: 'Demo data is already loaded.' };
    const rnd = mulberry32(20261213);
    const pick = function (n) { return Math.floor(rnd() * n); };
    const t = today();
    return tx(function () {
      const custs = DEMO_CUSTOMERS.map(function (d) {
        const c = { id: uid('c'), name: d.name, phone: d.phone, email: d.email, address: d.address, createdAt: new Date(clock() - 80 * 86400000).toISOString(), demo: true };
        state.customers.push(c);
        return { c: c, mode: d.mode };
      });
      const drafts = [];
      custs.forEach(function (cu, ci) {
        const count = 5 + pick(4);
        for (let n = 0; n < count; n++) {
          const ageDays = cu.mode === 'regular' ? pick(70) : pick(60);
          const date = addDays(t, -ageDays);
          const lines = 2 + pick(5);
          const used = new Set();
          const items = [];
          for (let k = 0; k < lines; k++) {
            let idx = pick(DEMO_CATALOG.length);
            while (used.has(idx)) idx = (idx + 1) % DEMO_CATALOG.length;
            used.add(idx);
            const qty = DEMO_CATALOG[idx][1] > 100 ? 1 + pick(2) : 1 + pick(5);
            items.push({ name: DEMO_CATALOG[idx][0], qty: qty, price: DEMO_CATALOG[idx][1], amount: r2(qty * DEMO_CATALOG[idx][1]) });
          }
          const sub = sumMoney(items.map(function (i) { return i.amount; }));
          let dType = 'amount', dVal = 0;
          const roll = rnd();
          if (roll < 0.18) { dType = 'percent'; dVal = 5; } else if (roll < 0.3) { dType = 'amount'; dVal = 10 * (1 + pick(3)); }
          const tot = computeTotals(items, dType, dVal);
          drafts.push({ cu: cu, ci: ci, date: date, items: items, dType: dType, dVal: dVal, tot: tot, minute: 600 + pick(480) });
        }
      });
      drafts.sort(function (a, b) { return a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.minute - b.minute; });
      drafts.forEach(function (d) {
        const mm = d.minute;
        const created = d.date + 'T' + pad(Math.floor(mm / 60)) + ':' + pad(mm % 60) + ':00.000Z';
        const bill = pushBill({
          customerId: d.cu.c.id, date: d.date, items: d.items, subtotal: d.tot.subtotal, discountType: d.dType, discountValue: d.dVal,
          discount: d.tot.discount, total: d.tot.total, notes: '', createdAt: created, demo: true
        });
        const totalP = paise(bill.total);
        const addPay = function (amountP, date, method, note, mins) {
          if (amountP <= 0) return;
          state.payments.push({ id: uid('p'), billId: bill.id, customerId: bill.customerId, amount: amountP / 100, date: date, method: method,
            note: note || '', createdAt: date + 'T' + pad(Math.floor(mins / 60)) + ':' + pad(mins % 60) + ':00.000Z', demo: true });
        };
        const methods = ['Cash', 'UPI', 'Cash', 'UPI', 'Card'];
        const r = rnd();
        const recent = diffDays(t, d.date) <= 4;
        if (d.cu.mode === 'regular') {
          if (r < 0.88 || !recent) addPay(totalP, d.date, methods[pick(5)], '', d.minute + 1);
          else if (r < 0.95) addPay(Math.round(totalP * 0.5 / 1000) * 1000 || totalP, d.date, 'Cash', '', d.minute + 1);
        } else if (d.cu.mode === 'udhar') {
          if (r < 0.2) { const pd = addDays(d.date, pick(3)); addPay(totalP, pd > t ? t : pd, 'UPI', '', 700); }
          else if (r < 0.4) { const part = Math.min(totalP - 100, Math.max(1000, Math.round(totalP * 0.4 / 1000) * 1000)); addPay(part, d.date, 'Cash', 'Part payment', d.minute + 1); }
        } else {
          if (r < 0.35) addPay(totalP, addDays(d.date, Math.min(pick(10), diffDays(t, d.date))), methods[pick(5)], '', 700);
          else if (r < 0.9) {
            const part = Math.min(totalP - 100, Math.max(1000, Math.round(totalP * (0.3 + rnd() * 0.4) / 1000) * 1000));
            addPay(part, d.date, methods[pick(5)], 'Part payment', d.minute + 1);
            if (r < 0.6 && diffDays(t, d.date) > 5) {
              const left = totalP - part;
              const second = Math.round(left * 0.5 / 1000) * 1000;
              if (second > 0 && second < left) addPay(second, addDays(d.date, 3 + pick(Math.max(1, Math.min(10, diffDays(t, d.date) - 3)))), 'UPI', 'Second instalment', 800);
            }
          }
        }
      });
      DEMO_CATALOG.forEach(function (it, i) {
        const base = '2000000' + String(10000 + i).slice(-5);
        state.products.push({ id: uid('i'), name: it[0], barcode: base + ean13Check(base), price: it[1], createdAt: new Date(clock()).toISOString(), demo: true });
      });
      return { ok: true };
    });
  }

  function clearDemo() {
    if (!hasDemo()) return { ok: false, error: 'There is no demo data to clear.' };
    return tx(function () {
      const demoBillIds = new Set(state.bills.filter(function (b) { return b.demo; }).map(function (b) { return b.id; }));
      state.payments = state.payments.filter(function (p) { return !(p.demo || demoBillIds.has(p.billId)); });
      state.bills = state.bills.filter(function (b) { return !b.demo; });
      state.products = state.products.filter(function (p) { return !p.demo; });
      const stillUsed = new Set(state.bills.map(function (b) { return b.customerId; }));
      let removedCustomers = 0;
      state.customers = state.customers.filter(function (c) {
        if (!c.demo) return true;
        if (stillUsed.has(c.id)) { delete c.demo; return true; } // a real bill was created for it: keep the customer
        removedCustomers++;
        return false;
      });
      state.emailLog = state.emailLog.filter(function (e) { return !e.customerId || state.customers.some(function (c) { return c.id === e.customerId; }); });
      if (state.bills.length === 0) state.settings.nextBillSeq = 1;
      return { ok: true, removedCustomers: removedCustomers };
    });
  }

  /** Replaces the whole in-memory state with a previously saved state object (used when moving local data to the cloud). */
  function adoptState(obj) {
    return tx(function () { state = migrate(JSON.parse(JSON.stringify(obj))); allocateBillNumberGuard(); return { ok: true }; });
  }

  /** Deletes ALL customers, bills, payments and email history. Shop settings are kept. */
  function resetAllData() {
    return tx(function () {
      state.customers = []; state.bills = []; state.payments = []; state.products = []; state.emailLog = [];
      state.settings.nextBillSeq = 1;
      return { ok: true };
    });
  }

  /* ------------------------------------------------------------------ *
   * Public API
   * ------------------------------------------------------------------ */
  return {
    APP_ID: APP_ID, SCHEMA_VERSION: SCHEMA_VERSION, PAYMENT_METHODS: PAYMENT_METHODS, STATUS_LABEL: STATUS_LABEL, DUPLICATE_WINDOW_MS: DUPLICATE_WINDOW_MS,
    // plumbing
    MemoryAdapter: MemoryAdapter, init: init, reload: reload, getAdapter: getAdapter, subscribe: subscribe, onError: onError,
    getState: function () { return state; }, _setClock: function (fn) { clock = fn || function () { return Date.now(); }; },
    // utils
    uid: uid, paise: paise, r2: r2, sumMoney: sumMoney, parseNum: parseNum, matches: matches, isEmail: isEmail,
    today: today, isValidDateStr: isValidDateStr, addDays: addDays, diffDays: diffDays, startOfWeek: startOfWeek, startOfMonth: startOfMonth, endOfMonth: endOfMonth, addMonths: addMonths,
    formatMoney: formatMoney, formatMoneyShort: formatMoneyShort, formatQty: formatQty, formatDate: formatDate, formatDateLong: formatDateLong, formatDateTime: formatDateTime, formatPhone: formatPhone,
    normalizePhone: normalizePhone, toCSV: toCSV, datasets: datasets,
    // settings
    getSettings: getSettings, updateSettings: updateSettings, previewBillNumber: previewBillNumber,
    // customers
    addCustomer: addCustomer, updateCustomer: updateCustomer, deleteCustomer: deleteCustomer, getCustomer: getCustomer, searchCustomers: searchCustomers, validateCustomer: validateCustomer,
    // bills
    computeTotals: computeTotals, validateBillInput: validateBillInput, createBill: createBill, updateBill: updateBill, deleteBill: deleteBill,
    getBill: getBill, getBillByNumber: getBillByNumber, listBills: listBills, billPaid: billPaid,
    // payments
    recordPayment: recordPayment, recordCustomerPayment: recordCustomerPayment, deletePayment: deletePayment, getPayment: getPayment,
    paymentsOfBill: paymentsOfBill, pendingBillsOf: pendingBillsOf,
    // khata & reports
    customerLedger: customerLedger, customerSummaries: customerSummaries, customerSummary: customerSummary, listTransactions: listTransactions,
    dashboardStats: dashboardStats, dailySeries: dailySeries, buildReport: buildReport, customerOutstandingReport: customerOutstandingReport,
    // email log
    logEmail: logEmail, emailsOf: emailsOf,
    // items catalog
    addProduct: addProduct, updateProduct: updateProduct, deleteProduct: deleteProduct, getProduct: getProduct, findProductByBarcode: findProductByBarcode,
    searchProducts: searchProducts, validateProduct: validateProduct, normalizeBarcode: normalizeBarcode, adoptState: adoptState,
    // backup / demo
    exportBackup: exportBackup, markBackupDone: markBackupDone, validateBackup: validateBackup, importBackup: importBackup,
    hasRestoreSnapshot: hasRestoreSnapshot, undoRestore: undoRestore, loadDemo: loadDemo, clearDemo: clearDemo, hasDemo: hasDemo, resetAllData: resetAllData
  };
});
