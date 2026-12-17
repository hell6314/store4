(function (root) {
  'use strict';
  var K = root.Khata, UI = root.UI, C = root.Common, esc = UI.esc, money = K.formatMoney;
  var st = { q: '', kind: 'all', status: 'all', method: 'all', from: '', to: '' };

  root.Views.transactions = function (el) {
    el.innerHTML = C.pageHead('Transactions', 'Every sale and every payment, newest first', '<button class="btn" data-act="csv">' + UI.icon('download') + ' Export CSV</button><button class="btn" data-act="print">' + UI.icon('printer') + ' Print</button>') +
      '<div class="card"><div class="toolbar wrap"><div class="search">' + UI.icon('search') + '<input type="search" id="tq" placeholder="Search customer, bill no., phone" value="' + esc(st.q) + '" aria-label="Search transactions" autocomplete="off"></div>' +
      '<select id="tk" aria-label="Type"><option value="all">Sales + payments</option><option value="bill">Sales only</option><option value="payment">Payments only</option></select>' +
      '<select id="ts" aria-label="Bill status"><option value="all">Any bill status</option><option value="paid">Paid</option><option value="partial">Partially paid</option><option value="unpaid">Unpaid</option></select>' +
      '<select id="tm" aria-label="Method"><option value="all">Any method</option>' + K.PAYMENT_METHODS.map(function (m) { return '<option>' + m + '</option>'; }).join('') + '</select>' +
      '<label class="inline">From <input type="date" id="tf" value="' + esc(st.from) + '"></label><label class="inline">To <input type="date" id="tt" value="' + esc(st.to) + '"></label><button class="btn btn-sm" data-act="clear">Clear</button></div><div id="tres"></div></div>';
    ['k:kind', 's:status', 'm:method'].forEach(function (p) { var a = p.split(':'); el.querySelector('#t' + a[0]).value = st[a[1]]; });

    var current = [];
    function results() {
      var f = Object.assign({}, st);
      if (f.method !== 'all' && f.kind === 'bill') f.method = 'all';
      current = K.listTransactions(f);
      var box = el.querySelector('#tres');
      if (!current.length) { box.innerHTML = UI.empty('swap', 'No transactions found', 'Try changing the filters.'); return; }
      var sales = 0, recv = 0;
      current.forEach(function (t) { if (t.kind === 'bill') sales += K.paise(t.amount); else recv += K.paise(t.amount); });
      box.innerHTML = '<p class="count">' + current.length + ' transactions · Sales ' + esc(money(sales / 100)) + ' · Received ' + esc(money(recv / 100)) + '</p>' + UI.table([
        { label: 'Date', cell: function (t) { return esc(K.formatDate(t.date)); } },
        { label: 'Type', cell: function (t) { return t.kind === 'payment' ? '<span class="badge badge-paid">Payment</span>' : '<span class="badge badge-neutral">Sale</span>'; } },
        { label: 'Customer', cell: function (t) { return C.customerLink(t.customerId, t.customerName); } },
        { label: 'Bill', cell: function (t) { return C.billLink(t.billId, t.ref); } },
        { label: 'Details', cls: 'hide-md', cell: function (t) { return esc(t.description) + (t.method ? ' <span class="muted">(' + esc(t.method) + ')</span>' : ''); } },
        { label: 'Amount', align: 'right', cell: function (t) { return t.kind === 'payment' ? '<strong class="ok-text">+ ' + esc(money(t.amount)) + '</strong>' : '<strong>' + esc(money(t.amount)) + '</strong>'; } },
        { label: 'Bill status', cell: function (t) { return UI.statusBadge(t.status); } }
      ], current);
    }
    el.querySelector('#tq').addEventListener('input', UI.debounce(function (e) { st.q = e.target.value; results(); }, 120));
    [['tk', 'kind'], ['ts', 'status'], ['tm', 'method'], ['tf', 'from'], ['tt', 'to']].forEach(function (p) {
      el.querySelector('#' + p[0]).addEventListener('change', function (e) { st[p[1]] = e.target.value; results(); });
    });
    C.actions(el, {
      clear: function () { st = { q: '', kind: 'all', status: 'all', method: 'all', from: '', to: '' }; root.App.render(); },
      csv: function () { C.exportCsv('transactions', K.datasets.transactions(current)); },
      print: function () { C.printDataset('Transaction history', current.length + ' transactions', K.datasets.transactions(current), { moneyCols: [6] }); }
    });
    results();
    return { refresh: results };
  };
})(window);
