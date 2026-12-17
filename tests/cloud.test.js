/* Tests for the Firebase CloudAdapter against an in-memory fake SDK.  node tests/cloud.test.js */
'use strict';
const assert = require('node:assert/strict');
const Khata = require('../js/core.js');
const KC = require('../js/cloud.js');
const FF = require('./fake-firebase.js');
Khata._setClock(() => new Date(2026, 11, 13, 10).getTime());
let passed = 0, failed = 0;
async function test(n, fn) { try { await fn(); passed++; console.log('  ok   ' + n); } catch (e) { failed++; console.log('  FAIL ' + n + '\n       ' + (e && e.stack)); } }
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const mk = (be, uid, store) => new KC.CloudAdapter(be.sdk(), {}, uid || 'u1', { localStore: store || { _o: {}, get() { return this._o; }, set(o) { this._o = o; } }, firstTimeout: 200 });
const state = () => ({ app: 'general-store-khata', schemaVersion: 1, settings: { shopName: 'S', emailEndpoint: 'https://x', emailAccessKey: 'k', theme: 'dark', billPrefix: 'INV' }, customers: [{ id: 'c1', name: 'A', createdAt: '2026-01-01' }], bills: [], payments: [], products: [], emailLog: [] });

(async () => {
  await test('empty cloud loads as null', async () => { const be = FF.makeBackend(); assert.equal(await mk(be).load(), null); });
  await test('save then load round-trips; device-only keys never reach the server', async () => {
    const be = FF.makeBackend(); const a = mk(be); await a.load(); await a.save(state()); await a.flush();
    const dump = JSON.stringify(be.docs()); assert.ok(!dump.includes('https://x') && !dump.includes('"k"') && !dump.includes('dark'));
    const b = mk(be, 'u1', { get: () => ({ emailEndpoint: 'https://x', theme: 'dark' }), set() {} });
    const s = await b.load(); assert.equal(s.customers[0].name, 'A'); assert.equal(s.settings.emailEndpoint, 'https://x'); assert.equal(s.settings.billPrefix, 'INV');
  });
  await test('only changed records are written; deletes propagate', async () => {
    const be = FF.makeBackend(); const a = mk(be); await a.load(); const s = state(); await a.save(s); await a.flush(); const w0 = be.writes();
    await a.save(s); assert.equal(be.writes(), w0);
    s.customers.push({ id: 'c2', name: 'B', createdAt: '2026-01-02' }); await a.save(s); await a.flush(); assert.equal(be.writes(), w0 + 1);
    s.customers.shift(); await a.save(s); await a.flush();
    assert.ok(!('users/u1/customers/c1' in be.docs())); assert.ok('users/u1/customers/c2' in be.docs());
  });
  await test('key order does not cause rewrites', async () => {
    const be = FF.makeBackend(); const a = mk(be); await a.load(); await a.save(state()); await a.flush(); const w = be.writes();
    const s = state(); s.customers[0] = { createdAt: '2026-01-01', name: 'A', id: 'c1' }; await a.save(s); assert.equal(be.writes(), w);
  });
  await test('two devices: change on one arrives at the other, once, with no echo loop', async () => {
    const be = FF.makeBackend(); const a = mk(be), b = mk(be); await a.load(); await b.load();
    let calls = 0; b.onExternalChange(() => calls++); let acalls = 0; a.onExternalChange(() => acalls++);
    await a.save(state()); await a.flush(); await sleep(500);
    assert.equal(calls, 1); assert.equal(acalls, 0);
    const s = await b.load(); assert.equal(s.customers.length, 1);
  });
  await test('more than 400 changes are split into batches', async () => {
    const be = FF.makeBackend(); const a = mk(be); await a.load(); const s = state();
    for (let i = 0; i < 950; i++) s.customers.push({ id: 'x' + i, name: 'N' + i, createdAt: '2026-01-01' });
    await a.save(s); await a.flush(); assert.equal(Object.keys(be.docs()).filter(k => k.includes('/customers/')).length, 951);
  });
  await test('failed save is reported, does not block the next save', async () => {
    const be = FF.makeBackend(); const a = mk(be); await a.load(); const st = []; a.onStatus(x => st.push(x.state));
    be.setFailWrites(true); const s = state(); await assert.rejects(a.save(s)); assert.equal(st[st.length - 1], 'error');
    be.setFailWrites(false); s.customers.push({ id: 'c9', name: 'Z', createdAt: '2026-01-03' }); await a.save(s); await a.flush();
    assert.equal(st[st.length - 1], 'synced');
  });
  await test('permission error on read is a clear failure', async () => {
    const be = FF.makeBackend(); be.setFailReads(Object.assign(new Error('x'), { code: 'permission-denied' }));
    await assert.rejects(mk(be).load(), /security rules/);
  });
  await test('full app flow through Khata core with the cloud adapter', async () => {
    const be = FF.makeBackend(); const a = mk(be); await Khata.init(a);
    const c = Khata.addCustomer({ name: 'Ramesh', phone: '9876543210' }).customer;
    const b = Khata.createBill({ customerId: c.id, date: '2026-12-13', items: [{ name: 'Rice', qty: 2, price: 100 }], token: 't1' }).bill;
    assert.ok(Khata.recordPayment({ billId: b.id, amount: 50, method: 'Cash', token: 'p1', date: '2026-12-13' }).ok); await a.flush();
    const a2 = mk(be); await Khata.init(a2); const st = Khata.getState();
    assert.equal(st.customers.length, 1); assert.equal(st.bills.length, 1); assert.equal(st.payments.length, 1);
    assert.equal(Khata.getBill(b.id).status, 'partial');
  });
  await test('parseConfig accepts the console snippet', () => {
    const r = KC.parseConfig('const firebaseConfig = {\n apiKey: "AIzaX",\n authDomain: "p.firebaseapp.com",\n projectId: "p",\n appId: "1:2:web:3"\n};');
    assert.ok(r.ok); assert.equal(r.config.projectId, 'p'); assert.ok(!KC.parseConfig('hello').ok); assert.ok(!KC.parseConfig('apiKey: "a"').ok);
  });
  console.log(`\n${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
})();
