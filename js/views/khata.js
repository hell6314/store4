(function (root) {
  'use strict';
  var K = root.Khata, UI = root.UI, C = root.Common, D = root.Dialogs, esc = UI.esc, money = K.formatMoney;
  var st = { q: '', tab: 'customers', bstatus: 'pending' };

  root.Views.khata = function (el) {
    function render() {
      var owing = K.customerOutstandingReport();
      var total = owing.reduce(function (a, s) { return a + K.paise(s.outstanding); }, 0) / 100;
      var over30 = owing.filter(function (s) { return s.daysOverdue > 30; });
      var over30amt = over30.reduce(function (a, s) { return a + K.paise(s.outstanding); }, 0) / 100;
      var pend = K.listBills({ status: 'pending' });
      el.innerHTML = C.pageHead('Khata / Udhar', 'Who owes you money, and for which bills', '<a class="btn btn-primary" href="#/bills/new">' + UI.icon('filePlus') + ' New credit bill</a>') +
        '<section class="stats stats-4">' +
        C.statCard({ icon: 'book', label: 'Total udhar', value: money(total), tone: 'red' }) +
        C.statCard({ icon: 'users', label: 'Customers owing', value: String(owing.length), tone: 'amber' }) +
        C.statCard({ icon: 'fileText', label: 'Pending bills', value: String(pend.length), sub: pend.filter(function (b) { return b.status === 'partial'; }).length + ' partly paid' }) +
        C.statCard({ icon: 'alert', label: 'Older than 30 days', value: money(over30amt), tone: 'red', sub: over30.length + ' customer' + (over30.length === 1 ? '' : 's') }) + '</section>' +
        '<div class="card"><div class="tabs" role="tablist"><button role="tab" class="tab' + (st.tab === 'customers' ? ' active' : '') + '" data-act="tab" data-tab="customers">Customers owing</button><button role="tab" class="tab' + (st.tab === 'bills' ? ' active' : '') + '" data-act="tab" data-tab="bills">Pending bills</button></div>' +
        '<div class="toolbar"><div class="search">' + UI.icon('search') + '<input type="search" id="kq" placeholder="Search name, phone or bill no." value="' + esc(st.q) + '" aria-label="Search khata" autocomplete="off"></div>' +
        (st.tab === 'bills' ? '<select id="kb" aria-label="Status"><option value="pending">Unpaid + partial</option><option value="unpaid">Unpaid only</option><option value="partial">Partially paid only</option></select>' : '') +
        '<button class="btn btn-sm" data-act="csv">' + UI.icon('download') + ' CSV</button><button class="btn btn-sm" data-act="print">' + UI.icon('printer') + ' Print</button></div><div id="kres"></div></div>';
      if (st.tab === 'bills') el.querySelector('#kb').value = st.bstatus;
      el.querySelector('#kq').addEventListener('input', UI.debounce(function (e) { st.q = e.target.value; results(); }, 120));
      if (st.tab === 'bills') el.querySelector('#kb').addEventListener('change', function (e) { st.bstatus = e.target.value; results(); });
      results();
    }

    function ownerRows() {
      var digits = st.q.replace(/\D/g, '');
      return K.customerOutstandingReport().filter(function (s) { return !st.q || K.matches(s.customer.name, st.q) || (digits && s.customer.phone.indexOf(digits) !== -1); });
    }
    function results() {
      var box = el.querySelector('#kres');
      if (st.tab === 'customers') {
        var list = ownerRows();
        if (!list.length) { box.innerHTML = UI.empty('check', st.q ? 'No match' : 'No pending udhar', st.q ? 'Try another search.' : 'Every customer has paid up. 🎉'); return; }
        box.innerHTML = UI.table([
          { label: 'Customer', cell: function (s) { return '<div class="who">' + UI.avatar(s.customer.name) + '<div>' + C.customerLink(s.customer.id, s.customer.name) + '<div class="muted small">' + esc(K.formatPhone(s.customer.phone)) + '</div></div></div>'; } },
          { label: 'Pending bills', align: 'right', cls: 'hide-md', cell: function (s) { return String(s.unpaidCount + s.partialCount); } },
          { label: 'Billed', align: 'right', cls: 'hide-md', cell: function (s) { return esc(money(s.billed)); } },
          { label: 'Paid', align: 'right', cls: 'hide-md', cell: function (s) { return esc(money(s.paid)); } },
          { label: 'Outstanding', align: 'right', cell: function (s) { return '<strong class="owe-text">' + esc(money(s.outstanding)) + '</strong>'; } },
          { label: 'Oldest due', cell: function (s) { return esc(K.formatDate(s.oldestDueDate)) + ' ' + C.daysBadge(s.daysOverdue); } },
          { label: 'Actions', align: 'right', cls: 'actions', cell: function (s) { var id = s.customer.id; return '<div class="row-actions"><button class="btn btn-sm btn-success" data-act="pay" data-id="' + esc(id) + '">Receive</button>' + C.iconBtn('remind', id, 'bell', 'Send reminder') + '<a class="icon-btn" href="#/customers/' + esc(id) + '" title="Open ledger" aria-label="Open ledger">' + UI.icon('book') + '</a></div>'; } }
        ], list);
      } else {
        var bills = K.listBills({ status: st.bstatus, q: st.q }).sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
        if (!bills.length) { box.innerHTML = UI.empty('check', 'No pending bills', ''); return; }
        var t = K.today();
        box.innerHTML = UI.table([
          { label: 'Bill', cell: function (b) { return C.billLink(b.id, b.number); } },
          { label: 'Date', cell: function (b) { return esc(K.formatDate(b.date)) + ' ' + C.daysBadge(K.diffDays(t, b.date)); } },
          { label: 'Customer', cell: function (b) { return C.customerLink(b.customerId, b.customerName); } },
          { label: 'Total', align: 'right', cls: 'hide-md', cell: function (b) { return esc(money(b.total)); } },
          { label: 'Paid', align: 'right', cls: 'hide-md', cell: function (b) { return esc(money(b.paid)); } },
          { label: 'Balance', align: 'right', cell: function (b) { return '<strong class="owe-text">' + esc(money(b.remaining)) + '</strong>'; } },
          { label: 'Status', cell: function (b) { return UI.statusBadge(b.status); } },
          { label: 'Actions', align: 'right', cls: 'actions', cell: function (b) { return '<div class="row-actions"><button class="btn btn-sm btn-success" data-act="paybill" data-id="' + esc(b.id) + '">Receive</button>' + C.iconBtn('remindbill', b.id, 'bell', 'Send reminder') + '</div>'; } }
        ], bills);
      }
    }

    C.actions(el, {
      tab: function (d) { st.tab = d.tab; st.q = ''; render(); },
      pay: function (d) { D.customerPayment(d.id); },
      remind: function (d) { D.emailReminderCustomer(d.id); },
      paybill: function (d) { D.billPayment(d.id); },
      remindbill: function (d) { D.emailReminderBill(d.id); },
      csv: function () { C.exportCsv(st.tab === 'customers' ? 'customer_outstanding' : 'pending_bills', st.tab === 'customers' ? K.datasets.outstanding() : K.datasets.bills(K.listBills({ status: st.bstatus, q: st.q }))); },
      print: function () {
        if (st.tab === 'customers') C.printDataset('Customer-wise outstanding (udhar)', 'As on ' + K.formatDate(K.today()), K.datasets.outstanding(), { moneyCols: [3, 4, 5] });
        else C.printDataset('Pending bills', 'As on ' + K.formatDate(K.today()), K.datasets.bills(K.listBills({ status: st.bstatus, q: st.q })), { moneyCols: [5, 6, 7, 8, 9] });
      }
    });
    render();
    return { refresh: render };
  };
})(window);
