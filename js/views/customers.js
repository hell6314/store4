(function (root) {
  'use strict';
  var K = root.Khata, UI = root.UI, C = root.Common, D = root.Dialogs, esc = UI.esc, money = K.formatMoney;

  var listState = { q: '', filter: 'all', sort: 'name' };
  var profileTab = 'ledger';

  /* ------------------------------ list ------------------------------ */
  root.Views.customers = function (el) {
    el.innerHTML = C.pageHead('Customers', 'Everyone who buys from your shop', '<button class="btn btn-primary" data-act="add">' + UI.icon('plus') + ' Add customer</button><button class="btn" data-act="csv">' + UI.icon('download') + ' Export CSV</button>') +
      '<div class="card"><div class="toolbar">' +
      '<div class="search">' + UI.icon('search') + '<input type="search" id="cq" placeholder="Search by name or phone" value="' + esc(listState.q) + '" aria-label="Search customers" autocomplete="off"></div>' +
      '<select id="cf" aria-label="Filter"><option value="all">All customers</option><option value="due">Owing money</option><option value="clear">No dues</option></select>' +
      '<select id="cs" aria-label="Sort"><option value="name">Sort: Name</option><option value="due">Sort: Highest udhar</option><option value="recent">Sort: Recently billed</option></select>' +
      '</div><div id="cres"></div></div>';
    el.querySelector('#cf').value = listState.filter;
    el.querySelector('#cs').value = listState.sort;

    function results() {
      var sums = K.customerSummaries();
      var map = new Map(sums.map(function (s) { return [s.customer.id, s]; }));
      var list = K.searchCustomers(listState.q).map(function (c) { return map.get(c.id); });
      if (listState.filter === 'due') list = list.filter(function (s) { return s.outstanding > 0; });
      if (listState.filter === 'clear') list = list.filter(function (s) { return s.outstanding <= 0; });
      if (listState.sort === 'due') list.sort(function (a, b) { return b.outstanding - a.outstanding; });
      if (listState.sort === 'recent') list.sort(function (a, b) { return (b.lastBillDate || '').localeCompare(a.lastBillDate || ''); });
      var box = el.querySelector('#cres');
      if (!list.length) {
        box.innerHTML = K.getState().customers.length ? UI.empty('search', 'No customers match', 'Try a different name, phone number or filter.') : UI.empty('users', 'No customers yet', 'Add your first customer to start their khata.', '<button class="btn btn-primary" data-act="add">Add customer</button>');
        return;
      }
      box.innerHTML = '<p class="count">' + list.length + ' customer' + (list.length === 1 ? '' : 's') + '</p>' + UI.table([
        { label: 'Customer', cell: function (s) { return '<div class="who">' + UI.avatar(s.customer.name) + '<div><a class="cust-link" href="#/customers/' + esc(s.customer.id) + '">' + esc(s.customer.name) + '</a><div class="muted small">' + esc(s.customer.address || '') + '</div></div></div>'; } },
        { label: 'Phone', cell: function (s) { return esc(K.formatPhone(s.customer.phone)); } },
        { label: 'Email', cls: 'hide-md', cell: function (s) { return s.customer.email ? esc(s.customer.email) : '<span class="muted">-</span>'; } },
        { label: 'Bills', align: 'right', cls: 'hide-md', cell: function (s) { return String(s.billCount); } },
        { label: 'Outstanding', align: 'right', cell: function (s) { return s.outstanding > 0 ? '<strong class="owe-text">' + esc(money(s.outstanding)) + '</strong>' : '<span class="ok-text">Clear</span>'; } },
        { label: 'Actions', align: 'right', cls: 'actions', cell: function (s) { var id = s.customer.id; return '<div class="row-actions">' + '<a class="icon-btn" href="#/customers/' + esc(id) + '" title="View profile" aria-label="View profile">' + UI.icon('eye') + '</a>' + C.iconBtn('edit', id, 'edit', 'Edit customer') + C.iconBtn('del', id, 'trash', 'Delete customer', ' data-danger') + '</div>'; } }
      ], list);
    }

    el.querySelector('#cq').addEventListener('input', UI.debounce(function (e) { listState.q = e.target.value; results(); }, 120));
    el.querySelector('#cf').addEventListener('change', function (e) { listState.filter = e.target.value; results(); });
    el.querySelector('#cs').addEventListener('change', function (e) { listState.sort = e.target.value; results(); });
    C.actions(el, {
      add: function () { D.customerForm(null); },
      edit: function (d) { D.customerForm(d.id); },
      del: function (d) { D.deleteCustomer(d.id); },
      csv: function () { C.exportCsv('customers', K.datasets.customers()); }
    });
    results();
    return { refresh: results };
  };

  /* ------------------------------ profile ------------------------------ */
  root.Views.customer = function (el, params) {
    var id = params.id;
    function render() {
      var c = K.getCustomer(id);
      if (!c) { el.innerHTML = '<div class="card">' + UI.empty('users', 'Customer not found', 'They may have been deleted.', '<a class="btn btn-primary" href="#/customers">Back to customers</a>') + '</div>'; return; }
      var s = K.customerSummary(id);
      var html = '<a class="back" href="#/customers">' + UI.icon('arrowLeft') + ' All customers</a>' +
        '<div class="card profile"><div class="profile-main">' + UI.avatar(c.name).replace('class="avatar"', 'class="avatar avatar-lg"') +
        '<div class="profile-info"><h1>' + esc(c.name) + '</h1><ul class="contact">' +
        '<li>' + UI.icon('phone') + '<a href="tel:' + esc(c.phone) + '">' + esc(K.formatPhone(c.phone)) + '</a></li>' +
        (c.email ? '<li>' + UI.icon('mail') + '<a href="mailto:' + esc(c.email) + '">' + esc(c.email) + '</a></li>' : '<li class="muted">' + UI.icon('mail') + 'No email saved</li>') +
        (c.address ? '<li>' + UI.icon('home') + esc(c.address) + '</li>' : '') + '</ul></div></div>' +
        '<div class="profile-actions"><a class="btn btn-primary" href="#/bills/new?customer=' + esc(id) + '">' + UI.icon('filePlus') + ' New bill</a>' +
        '<button class="btn btn-success" data-act="pay"' + (s.outstanding > 0 ? '' : ' disabled') + '>' + UI.icon('check') + ' Receive payment</button>' +
        '<button class="btn" data-act="remind"' + (s.outstanding > 0 ? '' : ' disabled') + '>' + UI.icon('bell') + ' Send reminder</button>' +
        '<button class="btn" data-act="edit">' + UI.icon('edit') + ' Edit</button><button class="btn btn-danger-outline" data-act="del">' + UI.icon('trash') + ' Delete</button></div></div>' +
        '<section class="stats stats-4">' +
        C.statCard({ icon: 'book', label: 'Outstanding', value: money(s.outstanding), tone: s.outstanding > 0 ? 'red' : 'green', sub: s.outstanding > 0 ? 'Oldest due ' + K.formatDate(s.oldestDueDate) : 'All clear' }) +
        C.statCard({ icon: 'rupee', label: 'Total billed', value: money(s.billed), tone: 'blue', sub: s.billCount + ' bill' + (s.billCount === 1 ? '' : 's') }) +
        C.statCard({ icon: 'check', label: 'Total paid', value: money(s.paid), tone: 'green', sub: s.lastPaymentDate ? 'Last payment ' + K.formatDate(s.lastPaymentDate) : 'No payments yet' }) +
        C.statCard({ icon: 'fileText', label: 'Bill status', value: s.paidCount + ' / ' + s.partialCount + ' / ' + s.unpaidCount, sub: 'Paid / Partial / Unpaid' }) + '</section>' +
        '<div class="card"><div class="tabs" role="tablist">' + ['ledger:Ledger (khata)', 'bills:Bills', 'emails:Email history'].map(function (t) { var p = t.split(':'); return '<button role="tab" class="tab' + (profileTab === p[0] ? ' active' : '') + '" data-act="tab" data-tab="' + p[0] + '" aria-selected="' + (profileTab === p[0]) + '">' + p[1] + '</button>'; }).join('') + '</div><div id="tabbody">' + tab(c, s) + '</div></div>';
      el.innerHTML = html;
    }

    function tab(c, s) {
      if (profileTab === 'ledger') {
        var led = K.customerLedger(id);
        if (!led.length) return UI.empty('book', 'No transactions yet', 'Create a bill to start this customer\'s khata.', '<a class="btn btn-primary" href="#/bills/new?customer=' + esc(id) + '">Create bill</a>');
        var rows = led.slice().reverse();
        return '<div class="toolbar end"><button class="btn btn-sm" data-act="ledgerCsv">' + UI.icon('download') + ' CSV</button><button class="btn btn-sm" data-act="ledgerPrint">' + UI.icon('printer') + ' Print</button></div>' + UI.table([
          { label: 'Date', cell: function (e) { return esc(K.formatDate(e.date)); } },
          { label: 'Details', cell: function (e) { return esc(e.description) + (e.ref ? ' <span class="muted">· ' + C.billLink(e.billId, e.ref) + '</span>' : ''); } },
          { label: 'Bill amount (Dr)', align: 'right', cell: function (e) { return e.debit ? esc(money(e.debit)) : ''; } },
          { label: 'Paid (Cr)', align: 'right', cell: function (e) { return e.credit ? '<span class="ok-text">' + esc(money(e.credit)) + '</span>' : ''; } },
          { label: 'Balance', align: 'right', cell: function (e) { return '<strong>' + esc(money(e.balance)) + '</strong>'; } },
          { label: '', align: 'right', cls: 'actions', cell: function (e) { return e.type === 'payment' ? '<div class="row-actions">' + C.iconBtn('delpay', e.paymentId, 'trash', 'Delete payment', ' data-danger') + '</div>' : ''; } }
        ], rows) + '<p class="hint pad">Newest first. "Balance" is the running amount owed after each entry.</p>';
      }
      if (profileTab === 'bills') {
        var bills = K.listBills({ customerId: id });
        if (!bills.length) return UI.empty('fileText', 'No bills yet', '', '<a class="btn btn-primary" href="#/bills/new?customer=' + esc(id) + '">Create bill</a>');
        return UI.table([
          { label: 'Bill', cell: function (b) { return C.billLink(b.id, b.number); } },
          { label: 'Date', cell: function (b) { return esc(K.formatDate(b.date)); } },
          { label: 'Total', align: 'right', cell: function (b) { return esc(money(b.total)); } },
          { label: 'Paid', align: 'right', cell: function (b) { return esc(money(b.paid)); } },
          { label: 'Balance', align: 'right', cell: function (b) { return '<strong>' + esc(money(b.remaining)) + '</strong>'; } },
          { label: 'Status', cell: function (b) { return UI.statusBadge(b.status); } },
          { label: 'Actions', align: 'right', cls: 'actions', cell: function (b) { return '<div class="row-actions">' + (b.remaining > 0 ? C.iconBtn('paybill', b.id, 'check', 'Record payment') + C.iconBtn('remindbill', b.id, 'bell', 'Send reminder') : '') + '<a class="icon-btn" href="#/bills/' + esc(b.id) + '" title="Open bill" aria-label="Open bill">' + UI.icon('eye') + '</a></div>'; } }
        ], bills);
      }
      var log = K.emailsOf(id);
      if (!log.length) return UI.empty('mail', 'No emails yet', 'Bills, confirmations and reminders you send or draft will be listed here.');
      return UI.table([
        { label: 'When', cell: function (e) { return esc(K.formatDateTime(e.at)); } },
        { label: 'Type', cell: function (e) { return esc({ bill: 'Bill', reminder: 'Reminder', confirmation: 'Payment confirmation' }[e.type] || e.type); } },
        { label: 'Subject', cell: function (e) { return esc(e.subject); } },
        { label: 'To', cls: 'hide-md', cell: function (e) { return esc(e.to); } },
        { label: 'How', cell: function (e) { return e.method === 'server' ? '<span class="badge badge-paid">Sent</span>' : '<span class="badge badge-neutral">Draft opened</span>'; } }
      ], log);
    }

    C.actions(el, {
      pay: function () { D.customerPayment(id); },
      remind: function () { D.emailReminderCustomer(id); },
      edit: function () { D.customerForm(id); },
      del: function () { D.deleteCustomer(id, { onDeleted: function () { location.hash = '#/customers'; } }); },
      tab: function (d) { profileTab = d.tab; render(); },
      ledgerCsv: function () { var c = K.getCustomer(id); C.exportCsv('ledger_' + UI.safeFilename(c.name), K.datasets.ledger(id)); },
      ledgerPrint: function () { var c = K.getCustomer(id), s = K.customerSummary(id); C.printDataset('Customer ledger - ' + c.name, 'Phone ' + c.phone + ' · Outstanding ' + money(s.outstanding), K.datasets.ledger(id), { moneyCols: [3, 4, 5] }); },
      delpay: function (d) { D.deletePayment(d.id); },
      paybill: function (d) { D.billPayment(d.id); },
      remindbill: function (d) { D.emailReminderBill(d.id); }
    });
    render();
    return { refresh: render };
  };
})(window);
