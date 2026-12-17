/* Unit tests for the data layer. Run with:  node tests/core.test.js   (no dependencies) */
'use strict';
const assert = require('node:assert/strict');
const Khata = require('../js/core.js');

let passed = 0, failed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log('  ok   ' + name); }
  catch (e) { failed++; failures.push(name); console.log('  FAIL ' + name + '\n       ' + (e && e.message)); }
}

// Fixed clock: 13 Dec 2026, 10:00 local time
let NOW = new Date(2026, 11, 13, 10, 0, 0).getTime();
Khata._setClock(() => NOW);

async function fresh(adapter) {
  await Khata.init(adapter || new Khata.MemoryAdapter());
}
function customer(over) {
  const r = Khata.addCustomer(Object.assign({ name: 'Test Customer', phone: '9876543210', email: 'test@example.com' }, over));
  assert.ok(r.ok, JSON.stringify(r));
  return r.customer;
}
function bill(c, items, over) {
  const r = Khata.createBill(Object.assign({
    customerId: c.id, date: '2026-12-13', items: items || [{ name: 'Rice', qty: 2, price: 100 }], token: Khata.uid('t')
  }, over));
  assert.ok(r.ok, JSON.stringify(r));
  return r.bill;
}

(async () => {
  console.log('\nCustomers');
  await test('adds a customer and normalises the phone number', async () => {
    await fresh();
    const c = customer({ phone: '+91 98765-43210' });
    assert.equal(c.phone, '9876543210');
  });
  await test('rejects missing name, bad phone and bad email', async () => {
    await fresh();
    const r = Khata.addCustomer({ name: '  ', phone: '12345', email: 'nope' });
    assert.equal(r.ok, false);
    assert.ok(r.errors.name && r.errors.phone && r.errors.email);
  });
  await test('rejects duplicate phone numbers but allows editing the same customer', async () => {
    await fresh();
    const a = customer({ name: 'A', phone: '9876543210' });
    const dup = Khata.addCustomer({ name: 'B', phone: '98765 43210' });
    assert.equal(dup.ok, false);
    assert.match(dup.errors.phone, /already belongs to A/);
    const self = Khata.updateCustomer(a.id, { name: 'A2', phone: '9876543210' });
    assert.ok(self.ok);
  });
  await test('email and address are optional', async () => {
    await fresh();
    const r = Khata.addCustomer({ name: 'No Email', phone: '9123456780' });
    assert.ok(r.ok);
  });
  await test('opening balance creates an unpaid bill', async () => {
    await fresh();
    const r = Khata.addCustomer({ name: 'Old Khata', phone: '9123456780', openingBalance: '1,500' });
    assert.ok(r.ok);
    assert.equal(Khata.customerSummary(r.customer.id).outstanding, 1500);
  });
  await test('searches by name and phone', async () => {
    await fresh();
    customer({ name: 'Ramesh Kumar', phone: '9111111111' });
    customer({ name: 'Sunita Devi', phone: '9222222222' });
    assert.equal(Khata.searchCustomers('ram').length, 1);
    assert.equal(Khata.searchCustomers('2222').length, 1);
    assert.equal(Khata.searchCustomers('').length, 2);
    assert.equal(Khata.searchCustomers('zzz').length, 0);
  });
  await test('deleting a customer removes their bills and payments', async () => {
    await fresh();
    const a = customer({ name: 'A', phone: '9111111111' });
    const b = customer({ name: 'B', phone: '9222222222' });
    bill(a, undefined, { paidNow: 50 });
    bill(b);
    const r = Khata.deleteCustomer(a.id);
    assert.ok(r.ok);
    assert.equal(r.removedBills, 1);
    assert.equal(r.removedPayments, 1);
    assert.equal(Khata.getState().bills.length, 1);
    assert.equal(Khata.getState().payments.length, 0);
  });

  console.log('\nBilling');
  await test('line items are rounded to paise individually', async () => {
    const t = Khata.computeTotals([{ name: 'a', qty: 3, price: 0.1 }, { name: 'b', qty: 1.5, price: 33.33 }], 'amount', 0);
    assert.equal(t.lines[0].amount, 0.3);
    assert.equal(t.lines[1].amount, 50);      // 49.995 -> 50.00
    assert.equal(t.subtotal, 50.3);
  });
  await test('percentage and amount discounts', async () => {
    const items = [{ name: 'a', qty: 2, price: 250 }];
    assert.equal(Khata.computeTotals(items, 'percent', 10).total, 450);
    assert.equal(Khata.computeTotals(items, 'amount', 75.5).total, 424.5);
    assert.equal(Khata.computeTotals(items, 'amount', 9999).total, 0); // capped
  });
  await test('creates a bill with a unique, sequential number', async () => {
    await fresh();
    const c = customer();
    const b1 = bill(c), b2 = bill(c);
    assert.equal(b1.number, 'INV-0001');
    assert.equal(b2.number, 'INV-0002');
    Khata.deleteBill(b2.id);
    const b3 = bill(c);
    assert.equal(b3.number, 'INV-0003'); // numbers are never re-used
  });
  await test('blank item rows are ignored; partial rows are rejected', async () => {
    await fresh();
    const c = customer();
    const ok = Khata.createBill({ customerId: c.id, date: '2026-12-13', items: [{ name: 'Soap', qty: 1, price: 30 }, { name: '', qty: 1, price: '' }] });
    assert.ok(ok.ok);
    const bad = Khata.createBill({ customerId: c.id, date: '2026-12-13', items: [{ name: 'Soap', qty: 1, price: '' }] });
    assert.equal(bad.ok, false);
    assert.ok(bad.itemErrors[0].price);
  });
  await test('validates quantity, price, discount, date, customer and empty bills', async () => {
    await fresh();
    const c = customer();
    const base = { customerId: c.id, date: '2026-12-13', items: [{ name: 'X', qty: 1, price: 100 }] };
    assert.equal(Khata.createBill(Object.assign({}, base, { items: [{ name: 'X', qty: 0, price: 10 }] })).ok, false);
    assert.equal(Khata.createBill(Object.assign({}, base, { items: [{ name: 'X', qty: -2, price: 10 }] })).ok, false);
    assert.equal(Khata.createBill(Object.assign({}, base, { items: [{ name: 'X', qty: 'abc', price: 10 }] })).ok, false);
    assert.equal(Khata.createBill(Object.assign({}, base, { items: [{ name: 'X', qty: 1, price: -5 }] })).ok, false);
    assert.equal(Khata.createBill(Object.assign({}, base, { items: [] })).ok, false);
    assert.equal(Khata.createBill(Object.assign({}, base, { discountValue: 150 })).ok, false);          // more than subtotal
    assert.equal(Khata.createBill(Object.assign({}, base, { discountType: 'percent', discountValue: 101 })).ok, false);
    assert.equal(Khata.createBill(Object.assign({}, base, { discountType: 'percent', discountValue: 100 })).ok, false); // total 0
    assert.equal(Khata.createBill(Object.assign({}, base, { date: '2026-12-14' })).ok, false);            // future
    assert.equal(Khata.createBill(Object.assign({}, base, { date: '2026-02-30' })).ok, false);            // impossible
    assert.equal(Khata.createBill(Object.assign({}, base, { customerId: 'nope' })).ok, false);
    assert.equal(Khata.createBill(Object.assign({}, base, { paidNow: 101 })).ok, false);                  // more than total
    assert.equal(Khata.getState().bills.length, 0);
  });
  await test('saving the same bill twice (double click) creates only one bill', async () => {
    await fresh();
    const c = customer();
    const input = { customerId: c.id, date: '2026-12-13', items: [{ name: 'X', qty: 1, price: 100 }], token: 'same-token', paidNow: 40 };
    const a = Khata.createBill(input);
    const b = Khata.createBill(input);
    assert.ok(a.ok);
    assert.equal(b.ok, false);
    assert.equal(b.duplicate, true);
    assert.equal(Khata.getState().bills.length, 1);
    assert.equal(Khata.getState().payments.length, 1);
  });
  await test('amount paid at billing creates a payment and sets the status', async () => {
    await fresh();
    const c = customer();
    const full = Khata.createBill({ customerId: c.id, date: '2026-12-13', items: [{ name: 'X', qty: 1, price: 100 }], paidNow: 100 });
    const part = Khata.createBill({ customerId: c.id, date: '2026-12-13', items: [{ name: 'X', qty: 1, price: 100 }], paidNow: 30 });
    const none = Khata.createBill({ customerId: c.id, date: '2026-12-13', items: [{ name: 'X', qty: 1, price: 100 }] });
    assert.equal(Khata.getBill(full.bill.id).status, 'paid');
    assert.equal(Khata.getBill(part.bill.id).status, 'partial');
    assert.equal(Khata.getBill(part.bill.id).remaining, 70);
    assert.equal(Khata.getBill(none.bill.id).status, 'unpaid');
  });
  await test('editing a bill updates the total and cannot drop below what was paid', async () => {
    await fresh();
    const c = customer();
    const b = bill(c, [{ name: 'X', qty: 1, price: 100 }], { paidNow: 80 });
    const up = Khata.updateBill(b.id, { customerId: c.id, date: '2026-12-13', items: [{ name: 'X', qty: 1, price: 150 }] });
    assert.ok(up.ok);
    assert.equal(Khata.getBill(b.id).remaining, 70);
    const low = Khata.updateBill(b.id, { customerId: c.id, date: '2026-12-13', items: [{ name: 'X', qty: 1, price: 50 }] });
    assert.equal(low.ok, false);
    assert.match(low.errors.items, /already paid/);
  });

  console.log('\nPayments & khata');
  await test('records full and partial payments and updates balances and status', async () => {
    await fresh();
    const c = customer();
    const b = bill(c, [{ name: 'X', qty: 1, price: 1000 }]);
    let r = Khata.recordPayment({ billId: b.id, amount: 400, method: 'UPI', token: 't1' });
    assert.ok(r.ok);
    assert.equal(r.bill.status, 'partial');
    assert.equal(r.bill.remaining, 600);
    r = Khata.recordPayment({ billId: b.id, amount: 600, token: 't2' });
    assert.ok(r.ok);
    assert.equal(r.bill.status, 'paid');
    assert.equal(r.bill.remaining, 0);
    assert.equal(Khata.customerSummary(c.id).outstanding, 0);
  });
  await test('rejects zero, negative, non-numeric and over-payments', async () => {
    await fresh();
    const c = customer();
    const b = bill(c, [{ name: 'X', qty: 1, price: 500 }]);
    for (const amount of [0, -5, 'abc', '', 500.01]) {
      const r = Khata.recordPayment({ billId: b.id, amount, token: 'x' + amount });
      assert.equal(r.ok, false, 'amount ' + amount + ' should be rejected');
    }
    assert.equal(Khata.getState().payments.length, 0);
    Khata.recordPayment({ billId: b.id, amount: 500, token: 'full' });
    const again = Khata.recordPayment({ billId: b.id, amount: 1, token: 'later' });
    assert.equal(again.ok, false);
    assert.match(again.errors.amount, /already fully paid/);
  });
  await test('the same submit token can never record a payment twice', async () => {
    await fresh();
    const c = customer();
    const b = bill(c, [{ name: 'X', qty: 1, price: 1000 }]);
    const a1 = Khata.recordPayment({ billId: b.id, amount: 100, token: 'TOKEN-1' });
    const a2 = Khata.recordPayment({ billId: b.id, amount: 100, token: 'TOKEN-1' });
    assert.ok(a1.ok);
    assert.equal(a2.ok, false);
    assert.equal(a2.duplicate, true);
    assert.equal(Khata.getBill(b.id).paid, 100);
  });
  await test('an identical payment within 2 minutes needs explicit confirmation', async () => {
    await fresh();
    const c = customer();
    const b = bill(c, [{ name: 'X', qty: 1, price: 1000 }]);
    assert.ok(Khata.recordPayment({ billId: b.id, amount: 100, token: 'a' }).ok);
    const second = Khata.recordPayment({ billId: b.id, amount: 100, token: 'b' });
    assert.equal(second.ok, false);
    assert.equal(second.needsConfirm, true);
    assert.equal(Khata.getBill(b.id).paid, 100);
    const confirmed = Khata.recordPayment({ billId: b.id, amount: 100, token: 'b', confirmDuplicate: true });
    assert.ok(confirmed.ok);
    assert.equal(Khata.getBill(b.id).paid, 200);
    // after the window passes, no confirmation is required
    NOW += 3 * 60 * 1000;
    assert.ok(Khata.recordPayment({ billId: b.id, amount: 100, token: 'c' }).ok);
    NOW -= 3 * 60 * 1000;
  });
  await test('payment cannot be dated in the future or before the bill', async () => {
    await fresh();
    const c = customer();
    const b = bill(c, [{ name: 'X', qty: 1, price: 1000 }], { date: '2026-12-10' });
    assert.equal(Khata.recordPayment({ billId: b.id, amount: 10, date: '2026-12-14', token: '1' }).ok, false);
    assert.equal(Khata.recordPayment({ billId: b.id, amount: 10, date: '2026-12-09', token: '2' }).ok, false);
    assert.ok(Khata.recordPayment({ billId: b.id, amount: 10, date: '2026-12-11', token: '3' }).ok);
  });
  await test('customer lump-sum payment settles the oldest bills first', async () => {
    await fresh();
    const c = customer();
    const b1 = bill(c, [{ name: 'X', qty: 1, price: 300 }], { date: '2026-12-01' });
    const b2 = bill(c, [{ name: 'X', qty: 1, price: 500 }], { date: '2026-12-05' });
    const b3 = bill(c, [{ name: 'X', qty: 1, price: 200 }], { date: '2026-12-10' });
    const r = Khata.recordCustomerPayment({ customerId: c.id, amount: 700, method: 'Cash', token: 'lump' });
    assert.ok(r.ok);
    assert.equal(r.allocations.length, 2);
    assert.equal(Khata.getBill(b1.id).status, 'paid');
    assert.equal(Khata.getBill(b2.id).paid, 400);
    assert.equal(Khata.getBill(b2.id).status, 'partial');
    assert.equal(Khata.getBill(b3.id).status, 'unpaid');
    assert.equal(Khata.customerSummary(c.id).outstanding, 300);
    const dup = Khata.recordCustomerPayment({ customerId: c.id, amount: 700, token: 'lump' });
    assert.equal(dup.duplicate, true);
    const same = Khata.recordCustomerPayment({ customerId: c.id, amount: 700, token: 'lump2' });
    assert.equal(same.ok, false);           // more than the 300 outstanding
    const tooMuch = Khata.recordCustomerPayment({ customerId: c.id, amount: 300.01, token: 'lump3' });
    assert.equal(tooMuch.ok, false);
  });
  await test('customer lump-sum payment: identical repeat within 2 minutes needs confirmation', async () => {
    await fresh();
    const c = customer();
    bill(c, [{ name: 'X', qty: 1, price: 1000 }], { date: '2026-12-01' });
    assert.ok(Khata.recordCustomerPayment({ customerId: c.id, amount: 200, token: 'k1' }).ok);
    const r = Khata.recordCustomerPayment({ customerId: c.id, amount: 200, token: 'k2' });
    assert.equal(r.needsConfirm, true);
  });
  await test('deleting a payment restores the balance', async () => {
    await fresh();
    const c = customer();
    const b = bill(c, [{ name: 'X', qty: 1, price: 100 }]);
    const p = Khata.recordPayment({ billId: b.id, amount: 100, token: 'z' }).payment;
    assert.equal(Khata.getBill(b.id).status, 'paid');
    assert.ok(Khata.deletePayment(p.id).ok);
    assert.equal(Khata.getBill(b.id).status, 'unpaid');
    assert.equal(Khata.getBill(b.id).remaining, 100);
  });
  await test('ledger shows bills and payments in order with a running balance', async () => {
    await fresh();
    const c = customer();
    const b1 = bill(c, [{ name: 'X', qty: 1, price: 500 }], { date: '2026-12-01' });
    Khata.recordPayment({ billId: b1.id, amount: 200, date: '2026-12-03', token: 'p1' });
    bill(c, [{ name: 'Y', qty: 1, price: 300 }], { date: '2026-12-05' });
    const led = Khata.customerLedger(c.id);
    assert.deepEqual(led.map(e => e.balance), [500, 300, 600]);
    assert.deepEqual(led.map(e => e.type), ['bill', 'payment', 'bill']);
  });
  await test('floating-point sums stay exact (0.1 + 0.2 style cases)', async () => {
    await fresh();
    const c = customer();
    const b = bill(c, [{ name: 'X', qty: 1, price: 0.3 }]);
    Khata.recordPayment({ billId: b.id, amount: 0.1, token: 'f1' });
    const r = Khata.recordPayment({ billId: b.id, amount: 0.2, token: 'f2', confirmDuplicate: true });
    assert.ok(r.ok);
    assert.equal(r.bill.status, 'paid');
    assert.equal(r.bill.remaining, 0);
  });

  console.log('\nDashboard, reports & filters');
  async function seedReport() {
    await fresh();
    const a = customer({ name: 'Alpha', phone: '9111111111' });
    const b = customer({ name: 'Beta', phone: '9222222222' });
    const b1 = bill(a, [{ name: 'X', qty: 1, price: 1000 }], { date: '2026-12-13' });                   // Sun, today
    const b2 = bill(a, [{ name: 'X', qty: 1, price: 500 }], { date: '2026-12-07', paidNow: 500 });       // Mon, paid
    const b3 = bill(b, [{ name: 'X', qty: 1, price: 800 }], { date: '2026-11-20', paidNow: 300 });       // partial
    Khata.recordPayment({ billId: b1.id, amount: 250, date: '2026-12-13', token: 'r1' });
    return { a, b, b1, b2, b3 };
  }
  await test('dashboard totals', async () => {
    await seedReport();
    const s = Khata.dashboardStats();
    assert.equal(s.totalSales, 2300);
    assert.equal(s.totalReceived, 1050);
    assert.equal(s.totalOutstanding, 1250);
    assert.equal(s.customers, 2);
    assert.equal(s.unpaidBills, 0);
    assert.equal(s.partialBills, 2);
    assert.equal(s.paidBills, 1);
    assert.equal(s.todaySales, 1000);
    assert.equal(s.todayCollected, 250);
  });
  await test('daily, weekly and monthly reports add up', async () => {
    await seedReport();
    const day = Khata.buildReport({ from: '2026-12-07', to: '2026-12-13', groupBy: 'day' });
    assert.equal(day.rows.length, 7);
    assert.equal(day.totals.sales, 1500);
    assert.equal(day.totals.collected, 750);
    const week = Khata.buildReport({ from: '2026-11-16', to: '2026-12-13', groupBy: 'week' });
    assert.equal(week.rows.length, 4);
    assert.equal(week.rows[0].sales, 800);               // week of 16 Nov holds 20 Nov
    assert.equal(week.rows[3].sales, 1500);
    const month = Khata.buildReport({ from: '2026-11-01', to: '2026-12-31', groupBy: 'month' });
    assert.equal(month.rows.length, 2);
    assert.equal(month.rows[0].label, 'November 2026');
    assert.equal(month.totals.sales, 2300);
    assert.equal(month.totals.collected, 1050);
    assert.equal(month.totals.pending, 1250);
    assert.equal(Khata.buildReport({ from: '2026-12-10', to: '2026-12-01', groupBy: 'day' }).ok, false);
  });
  await test('customer-wise outstanding report is sorted and correct', async () => {
    await seedReport();
    const rep = Khata.customerOutstandingReport();
    assert.deepEqual(rep.map(r => [r.customer.name, r.outstanding]), [['Alpha', 750], ['Beta', 500]]);
    assert.equal(rep[1].daysOverdue, 23);
  });
  await test('bill filters: status, search, date range', async () => {
    await seedReport();
    assert.equal(Khata.listBills({ status: 'paid' }).length, 1);
    assert.equal(Khata.listBills({ status: 'partial' }).length, 2);
    assert.equal(Khata.listBills({ status: 'pending' }).length, 2);
    assert.equal(Khata.listBills({ q: 'beta' }).length, 1);
    assert.equal(Khata.listBills({ q: 'INV-0002' }).length, 1);
    assert.equal(Khata.listBills({ from: '2026-12-01', to: '2026-12-31' }).length, 2);
    assert.equal(Khata.listTransactions({ kind: 'payment' }).length, 3);
    assert.equal(Khata.listTransactions({ kind: 'bill' }).length, 3);
    assert.equal(Khata.listTransactions({ method: 'Cash' }).length, 3);
  });

  console.log('\nBackup, restore & demo data');
  await test('exports and restores a backup (and strips email secrets)', async () => {
    await seedReport();
    Khata.updateSettings({ shopName: 'Sharma Store', emailEndpoint: 'https://example.com/send', emailAccessKey: 'secret' });
    const backup = Khata.exportBackup();
    assert.equal(backup.data.settings.emailAccessKey, undefined);
    assert.equal(backup.data.settings.emailEndpoint, undefined);
    assert.equal(JSON.stringify(backup).includes('secret'), false);
    await fresh();
    const r = Khata.importBackup(JSON.parse(JSON.stringify(backup)));
    assert.ok(r.ok, JSON.stringify(r));
    assert.equal(Khata.getState().customers.length, 2);
    assert.equal(Khata.dashboardStats().totalOutstanding, 1250);
    assert.equal(Khata.getSettings().shopName, 'Sharma Store');
  });
  await test('restore keeps the local email settings and can be undone', async () => {
    await seedReport();
    const backup = Khata.exportBackup();
    Khata.updateSettings({ emailEndpoint: 'https://example.com/send' });
    Khata.resetAllData();
    Khata.importBackup(backup);
    assert.equal(Khata.getSettings().emailEndpoint, 'https://example.com/send');
    assert.ok(Khata.hasRestoreSnapshot());
    Khata.undoRestore();
    assert.equal(Khata.getState().customers.length, 0);
  });
  await test('rejects invalid, foreign and tampered backups', async () => {
    await fresh();
    assert.equal(Khata.validateBackup(null).ok, false);
    assert.equal(Khata.validateBackup({ app: 'something-else', data: {} }).ok, false);
    assert.equal(Khata.validateBackup({ app: Khata.APP_ID, data: { customers: [] } }).ok, false);
    await seedReport();
    const b = Khata.exportBackup();
    const tampered = JSON.parse(JSON.stringify(b));
    tampered.data.bills[0].total = 1; // no longer matches the items
    assert.equal(Khata.validateBackup(tampered).ok, false);
    const orphan = JSON.parse(JSON.stringify(b));
    orphan.data.payments[0].billId = 'missing';
    assert.equal(Khata.validateBackup(orphan).ok, false);
    const over = JSON.parse(JSON.stringify(b));
    over.data.payments[0].amount = 999999;
    assert.equal(Khata.validateBackup(over).ok, false);
    const before = Khata.getState().customers.length;
    assert.equal(Khata.importBackup(tampered).ok, false);
    assert.equal(Khata.getState().customers.length, before); // nothing changed
  });
  await test('demo data loads with all three statuses and can be cleared without touching real data', async () => {
    await fresh();
    const real = customer({ name: 'Real Customer', phone: '9000000099' });
    const realBill = bill(real);
    assert.ok(Khata.loadDemo().ok);
    assert.equal(Khata.loadDemo().ok, false); // not twice
    const st = Khata.dashboardStats();
    assert.ok(st.paidBills > 0 && st.partialBills > 0 && st.unpaidBills > 0, JSON.stringify(st));
    assert.equal(Khata.getState().customers.length, 9);
    const numbers = Khata.getState().bills.map(b => b.number);
    assert.equal(new Set(numbers).size, numbers.length);
    // Every bill is internally consistent
    Khata.getState().bills.forEach(b => { const p = Khata.billPaid(b.id); assert.ok(p <= b.total + 1e-9, b.number); });
    assert.ok(Khata.clearDemo().ok);
    assert.equal(Khata.getState().customers.length, 1);
    assert.equal(Khata.getState().bills.length, 1);
    assert.equal(Khata.getBill(realBill.id).status, 'unpaid');
  });
  await test('a failing storage adapter rolls the change back', async () => {
    const bad = new Khata.MemoryAdapter();
    await fresh(bad);
    customer();
    bad.save = () => { throw new Error('QuotaExceededError'); };
    const r = Khata.addCustomer({ name: 'Second', phone: '9333333333' });
    assert.equal(r.ok, false);
    assert.equal(Khata.getState().customers.length, 1);
  });
  await test('data persists through the adapter (refresh simulation)', async () => {
    const ad = new Khata.MemoryAdapter();
    await fresh(ad);
    const c = customer();
    bill(c, undefined, { paidNow: 50 });
    await Khata.init(ad); // "reload the page"
    assert.equal(Khata.getState().customers.length, 1);
    assert.equal(Khata.dashboardStats().totalReceived, 50);
  });
  await test('CSV export escapes quotes/commas and neutralises formulas', async () => {
    const csv = Khata.toCSV(['A', 'B'], [['He said "hi", ok', '=HYPERLINK("x")'], [12.5, null]]);
    assert.ok(csv.includes('"He said ""hi"", ok"'));
    assert.ok(csv.includes("'=HYPERLINK"));
    assert.ok(csv.includes('12.5,'));
  });
  await test('settings validation', async () => {
    await fresh();
    assert.equal(Khata.updateSettings({ shopName: '' }).ok, false);
    assert.equal(Khata.updateSettings({ billPrefix: 'bad prefix!' }).ok, false);
    assert.equal(Khata.updateSettings({ emailEndpoint: 'http://insecure.example.com' }).ok, false);
    assert.equal(Khata.updateSettings({ shopEmail: 'x' }).ok, false);
    assert.ok(Khata.updateSettings({ billPrefix: 'sh', shopName: 'Shop', upiId: 'shop@upi' }).ok);
    assert.equal(Khata.getSettings().billPrefix, 'SH');
  });

  console.log('\nItems catalog & barcodes');
  await test('adds items, finds them by barcode, searches by name or barcode', async () => {
    await fresh();
    const a = Khata.addProduct({ name: 'Parle-G Biscuits', barcode: '8901719101304', price: '10' });
    assert.ok(a.ok, JSON.stringify(a));
    Khata.addProduct({ name: 'Tata Salt 1 kg', barcode: ' 8904043901015 ', price: 28.5 });
    Khata.addProduct({ name: 'Loose sugar', price: 46 });              // no barcode is allowed
    assert.equal(Khata.findProductByBarcode('8901719101304').name, 'Parle-G Biscuits');
    assert.equal(Khata.findProductByBarcode('8904043901015').price, 28.5);
    assert.equal(Khata.findProductByBarcode('0000000000000'), null);
    assert.equal(Khata.findProductByBarcode(''), null);
    assert.equal(Khata.searchProducts('salt').length, 1);
    assert.equal(Khata.searchProducts('89017').length, 1);
    assert.equal(Khata.searchProducts('').length, 3);
  });
  await test('UPC-A (12 digits) and EAN-13 with a leading zero are the same product', async () => {
    await fresh();
    Khata.addProduct({ name: 'Imported', barcode: '012345678905', price: 100 });
    assert.equal(Khata.findProductByBarcode('0012345678905').name, 'Imported');
    assert.equal(Khata.addProduct({ name: 'Dup', barcode: '0012345678905', price: 1 }).ok, false);
  });
  await test('item validation: name, price, barcode format and duplicates', async () => {
    await fresh();
    assert.equal(Khata.addProduct({ name: '', price: 5 }).ok, false);
    assert.equal(Khata.addProduct({ name: 'X', price: '' }).ok, false);
    assert.equal(Khata.addProduct({ name: 'X', price: -1 }).ok, false);
    assert.equal(Khata.addProduct({ name: 'X', price: 'abc' }).ok, false);
    assert.equal(Khata.addProduct({ name: 'X', price: 5, barcode: 'a b!' }).errors.barcode !== undefined, true);
    const a = Khata.addProduct({ name: 'A', price: 5, barcode: 'ABC-123' }).product;
    const dup = Khata.addProduct({ name: 'B', price: 5, barcode: 'ABC-123' });
    assert.match(dup.errors.barcode, /already belongs to "A"/);
    assert.ok(Khata.updateProduct(a.id, { name: 'A2', price: 6, barcode: 'ABC-123' }).ok); // may keep its own barcode
    assert.equal(Khata.getProduct(a.id).price, 6);
    assert.ok(Khata.deleteProduct(a.id).ok);
    assert.equal(Khata.getState().products.length, 0);
  });
  await test('items are included in backups and restored; barcode clashes in a file are rejected', async () => {
    await fresh();
    Khata.addProduct({ name: 'A', price: 5, barcode: 'CODE-1' });
    Khata.addProduct({ name: 'B', price: 7 });
    const b = Khata.exportBackup();
    assert.equal(b.counts.products, 2);
    await fresh();
    assert.ok(Khata.importBackup(JSON.parse(JSON.stringify(b))).ok);
    assert.equal(Khata.getState().products.length, 2);
    assert.equal(Khata.findProductByBarcode('CODE-1').name, 'A');
    const bad = JSON.parse(JSON.stringify(b));
    bad.data.products[1].barcode = 'CODE-1';
    assert.equal(Khata.validateBackup(bad).ok, false);
    const old = JSON.parse(JSON.stringify(b)); delete old.data.products;      // backups made before items existed
    assert.ok(Khata.validateBackup(old).ok);
  });
  await test('demo data includes scannable items, and clearing removes only demo items', async () => {
    await fresh();
    Khata.addProduct({ name: 'My own item', price: 9, barcode: 'MINE-1' });
    Khata.loadDemo();
    const demoItems = Khata.getState().products.filter(p => p.demo);
    assert.ok(demoItems.length >= 20);
    demoItems.forEach(p => assert.match(p.barcode, /^\d{13}$/));
    assert.equal(new Set(demoItems.map(p => p.barcode)).size, demoItems.length);
    Khata.clearDemo();
    assert.deepEqual(Khata.getState().products.map(p => p.name), ['My own item']);
  });

  console.log('\nEmail mode settings');
  await test('email mode defaults to manual; only manual/direct are accepted', async () => {
    await fresh();
    assert.equal(Khata.getSettings().emailMode, 'manual');
    assert.equal(Khata.getSettings().autoSendBill, false);
    assert.ok(Khata.updateSettings({ emailMode: 'direct', autoSendBill: true, autoSendConfirmation: true }).ok);
    assert.equal(Khata.getSettings().emailMode, 'direct');
    assert.equal(Khata.getSettings().autoSendBill, true);
    Khata.updateSettings({ emailMode: 'whatever', autoSendBill: 'no' });
    assert.equal(Khata.getSettings().emailMode, 'manual');
    assert.equal(Khata.getSettings().autoSendBill, false);
  });
  await test('email mode survives backup/restore and old backups fall back to manual', async () => {
    await fresh();
    Khata.updateSettings({ emailMode: 'direct' });
    const b = Khata.exportBackup();
    await fresh();
    Khata.importBackup(JSON.parse(JSON.stringify(b)));
    assert.equal(Khata.getSettings().emailMode, 'direct');
    const old = JSON.parse(JSON.stringify(b)); delete old.data.settings.emailMode;
    await fresh();
    Khata.importBackup(old);
    assert.equal(Khata.getSettings().emailMode, 'manual');
  });
  await test('adoptState replaces everything (used for moving local data to the cloud)', async () => {
    await fresh();
    const c = customer(); bill(c);
    const snapshot = JSON.parse(JSON.stringify(Khata.getState()));
    await fresh();
    assert.ok(Khata.adoptState(snapshot).ok);
    assert.equal(Khata.getState().bills.length, 1);
    assert.equal(Khata.previewBillNumber(), 'INV-0002');
  });

  await test('emails come with a professional HTML version (escaped, with amounts, badge, payment box)', async () => {
    const E = require('../js/email.js');
    const f = { money: n => 'Rs ' + n.toFixed(2), date: d => d, qty: n => String(n) };
    const shop = { shopName: 'A<b>&Co', shopPhone: '1', shopEmail: 'a@b.in', shopAddress: 'Road', upiId: 'x@upi', paymentDetails: '' };
    const b = { number: 'INV-1', date: '2026-12-13', total: 200, paid: 50, remaining: 150, status: 'partial', discount: 10, items: [{ name: '<script>x</script>', qty: 2, price: 105, amount: 210 }] };
    const m = E.buildBillEmail({ shop, customer: { name: 'Ravi' }, fmt: f, bills: [b] });
    assert.ok(m.html.startsWith('<!doctype html>') && m.html.includes('Partially Paid') && m.html.includes('Rs 150.00') && m.html.includes('x@upi'));
    assert.ok(!m.html.includes('<script>') && !m.html.includes('A<b>'));
    assert.ok(m.text.includes('INV-1') && !m.text.includes('<table'));
    const r = E.buildReminder({ shop, customer: { name: 'Ravi' }, fmt: f, bills: [b] });
    assert.ok(r.html.includes('Total pending') && r.html.includes('Payment reminder'));
    const p = E.buildPaymentConfirmation({ shop, customer: { name: 'Ravi' }, fmt: f, bills: [b], payment: { amount: 50, date: '2026-12-13', method: 'Cash' } });
    assert.ok(p.html.includes('Payment received'));
    assert.ok(E.textToHtml('Hello\n\nWorld <i>', shop).includes('&lt;i&gt;'));
  });

  console.log('\n' + passed + ' passed, ' + failed + ' failed');
  if (failed) { console.log('Failed: ' + failures.join('; ')); process.exit(1); }
})();
