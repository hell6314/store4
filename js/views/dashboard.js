(function (root) {
  'use strict';
  var K = root.Khata, UI = root.UI, C = root.Common, Charts = root.Charts, esc = UI.esc, money = K.formatMoney;

  root.Views.dashboard = function (el) {
    function render() {
      var s = K.dashboardStats();
      var empty = K.getState().customers.length === 0 && K.getState().bills.length === 0;
      var html = C.pageHead('Dashboard', 'Today is ' + K.formatDateLong(K.today()),
        '<a class="btn btn-primary" href="#/bills/new">' + UI.icon('filePlus') + ' New bill</a><a class="btn" href="#/customers" data-act="addCustomer">' + UI.icon('users') + ' Add customer</a>');

      if (empty) {
        html += '<div class="card">' + UI.empty('store', 'Welcome! Your khata is empty', 'Add your first customer and create a bill, or load realistic demo data to look around first (you can clear it with one click later).',
          '<button class="btn btn-primary" data-act="demo">Load demo data</button><button class="btn" data-act="addCustomer">Add first customer</button>') + '</div>';
        el.innerHTML = html; return;
      }

      html += '<section class="stats">' +
        C.statCard({ icon: 'rupee', label: 'Total sales', value: money(s.totalSales), sub: 'Today ' + money(s.todaySales) + ' · This month ' + money(s.monthSales), tone: 'blue', href: '#/bills' }) +
        C.statCard({ icon: 'check', label: 'Payments received', value: money(s.totalReceived), sub: 'Today ' + money(s.todayCollected) + ' · This month ' + money(s.monthCollected), tone: 'green', href: '#/transactions' }) +
        C.statCard({ icon: 'book', label: 'Outstanding (Udhar)', value: money(s.totalOutstanding), sub: s.customersWithDue + ' customer' + (s.customersWithDue === 1 ? '' : 's') + ' owe money', tone: 'red', href: '#/khata' }) +
        C.statCard({ icon: 'users', label: 'Customers', value: String(s.customers), sub: s.totalBills + ' bills in total', href: '#/customers' }) +
        C.statCard({ icon: 'alert', label: 'Unpaid bills', value: String(s.unpaidBills), sub: 'Nothing paid yet', tone: 'red', href: '#/bills?status=unpaid' }) +
        C.statCard({ icon: 'swap', label: 'Partially paid bills', value: String(s.partialBills), sub: 'Balance still due', tone: 'amber', href: '#/bills?status=partial' }) +
        '</section>';

      var series = K.dailySeries(14);
      var top = K.customerOutstandingReport().slice(0, 5);
      html += '<section class="grid-2">' +
        '<div class="card"><div class="card-head"><h2>Last 14 days</h2><div class="legend"><span class="lg-dot lg-sales"></span>Sales <span class="lg-dot lg-collected"></span>Collected</div></div>' + Charts.dailyBars(series) + '</div>' +
        '<div class="card"><div class="card-head"><h2>Bills by status</h2></div><div class="donut-wrap">' +
        Charts.donut([{ label: 'Paid', value: s.paidBills, cls: 'seg-paid' }, { label: 'Partially paid', value: s.partialBills, cls: 'seg-partial' }, { label: 'Unpaid', value: s.unpaidBills, cls: 'seg-unpaid' }], String(s.totalBills), 'bills') +
        '<ul class="donut-legend"><li><span class="dot seg-paid"></span>Paid <strong>' + s.paidBills + '</strong></li><li><span class="dot seg-partial"></span>Partially paid <strong>' + s.partialBills + '</strong></li><li><span class="dot seg-unpaid"></span>Unpaid <strong>' + s.unpaidBills + '</strong></li></ul></div></div></section>';

      html += '<section class="grid-2">' +
        '<div class="card"><div class="card-head"><h2>Top udhar</h2><a href="#/khata">View all</a></div>' +
        (top.length ? Charts.hbars(top.map(function (t) { return { label: t.customer.name, value: t.outstanding, href: '#/customers/' + t.customer.id }; }), money) : '<p class="muted pad">No pending udhar. 🎉</p>') + '</div>' +
        '<div class="card"><div class="card-head"><h2>Recent transactions</h2><a href="#/transactions">View all</a></div>' + recentTx() + '</div></section>';

      html += '<section class="card"><div class="card-head"><h2>Recent bills</h2><a href="#/bills">View all</a></div>' + recentBills() + '</section>';
      el.innerHTML = html;
    }

    function recentBills() {
      var list = K.listBills({}).slice(0, 6);
      if (!list.length) return '<p class="muted pad">No bills yet.</p>';
      return UI.table([
        { label: 'Bill', cell: function (b) { return C.billLink(b.id, b.number); } },
        { label: 'Date', cell: function (b) { return esc(K.formatDate(b.date)); } },
        { label: 'Customer', cell: function (b) { return C.customerLink(b.customerId, b.customerName); } },
        { label: 'Total', align: 'right', cell: function (b) { return esc(money(b.total)); } },
        { label: 'Balance', align: 'right', cell: function (b) { return esc(money(b.remaining)); } },
        { label: 'Status', cell: function (b) { return UI.statusBadge(b.status); } }
      ], list);
    }
    function recentTx() {
      var list = K.listTransactions({ limit: 7 });
      if (!list.length) return '<p class="muted pad">No transactions yet.</p>';
      return '<ul class="tx-list">' + list.map(function (t) {
        var pay = t.kind === 'payment';
        return '<li><span class="tx-ico ' + (pay ? 'in' : 'out') + '">' + UI.icon(pay ? 'download' : 'fileText') + '</span><div class="tx-main"><strong>' + C.customerLink(t.customerId, t.customerName) + '</strong><span class="muted">' + esc(pay ? 'Payment · ' + t.method : 'Sale') + ' · ' + esc(t.ref) + ' · ' + esc(K.formatDate(t.date)) + '</span></div><span class="tx-amt ' + (pay ? 'pos' : '') + '">' + (pay ? '+' : '') + esc(money(t.amount)) + '</span></li>';
      }).join('') + '</ul>';
    }

    C.actions(el, {
      demo: function () { var r = K.loadDemo(); UI.toast(r.ok ? 'Demo data loaded. Clear it any time in Settings.' : r.error, { type: r.ok ? 'success' : 'error' }); },
      addCustomer: function () { root.Dialogs.customerForm(null); }
    });
    // The header "Add customer" link should open the dialog rather than navigate.
    render();
    return { refresh: render };
  };
})(window);
