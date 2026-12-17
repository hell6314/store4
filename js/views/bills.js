(function (root) {
  'use strict';
  var K = root.Khata, UI = root.UI, C = root.Common, D = root.Dialogs, esc = UI.esc, money = K.formatMoney;

  var st = { q: '', status: 'all', from: '', to: '' };

  /* ------------------------------ all bills ------------------------------ */
  root.Views.bills = function (el, params) {
    if (params.query && params.query.status) { st.status = params.query.status; }
    el.innerHTML = C.pageHead('All bills', 'Every bill you have created', '<a class="btn btn-primary" href="#/bills/new">' + UI.icon('filePlus') + ' New bill</a><button class="btn" data-act="csv">' + UI.icon('download') + ' Export CSV</button><button class="btn" data-act="print">' + UI.icon('printer') + ' Print list</button>') +
      '<div class="card"><div class="toolbar wrap">' +
      '<div class="search">' + UI.icon('search') + '<input type="search" id="bq" placeholder="Search bill no., customer, phone" value="' + esc(st.q) + '" aria-label="Search bills" autocomplete="off"></div>' +
      '<select id="bs" aria-label="Status"><option value="all">All statuses</option><option value="pending">Pending (unpaid + partial)</option><option value="paid">Paid</option><option value="partial">Partially paid</option><option value="unpaid">Unpaid</option></select>' +
      '<label class="inline">From <input type="date" id="bfrom" value="' + esc(st.from) + '"></label><label class="inline">To <input type="date" id="bto" value="' + esc(st.to) + '"></label>' +
      '<button class="btn btn-sm" data-act="clear">Clear</button></div><div id="bres"></div></div>';
    el.querySelector('#bs').value = st.status;

    var current = [];
    function results() {
      current = K.listBills({ q: st.q, status: st.status, from: st.from, to: st.to });
      var box = el.querySelector('#bres');
      if (!current.length) { box.innerHTML = K.getState().bills.length ? UI.empty('search', 'No bills match these filters', 'Try clearing the filters.') : UI.empty('fileText', 'No bills yet', 'Create your first bill.', '<a class="btn btn-primary" href="#/bills/new">Create bill</a>'); return; }
      var tot = 0, paid = 0;
      current.forEach(function (b) { tot += K.paise(b.total); paid += K.paise(b.paid); });
      box.innerHTML = '<p class="count">' + current.length + ' bill' + (current.length === 1 ? '' : 's') + ' · Total ' + esc(money(tot / 100)) + ' · Paid ' + esc(money(paid / 100)) + ' · Due ' + esc(money((tot - paid) / 100)) + '</p>' + UI.table([
        { label: 'Bill no.', cell: function (b) { return C.billLink(b.id, b.number); } },
        { label: 'Date', cell: function (b) { return esc(K.formatDate(b.date)); } },
        { label: 'Customer', cell: function (b) { return C.customerLink(b.customerId, b.customerName); } },
        { label: 'Total', align: 'right', cell: function (b) { return esc(money(b.total)); } },
        { label: 'Paid', align: 'right', cls: 'hide-md', cell: function (b) { return esc(money(b.paid)); } },
        { label: 'Balance', align: 'right', cell: function (b) { return '<strong>' + esc(money(b.remaining)) + '</strong>'; } },
        { label: 'Status', cell: function (b) { return UI.statusBadge(b.status); } },
        { label: 'Actions', align: 'right', cls: 'actions', cell: function (b) {
          return '<div class="row-actions"><a class="icon-btn" href="#/bills/' + esc(b.id) + '" title="Open" aria-label="Open bill">' + UI.icon('eye') + '</a>' +
            (b.remaining > 0 ? C.iconBtn('pay', b.id, 'check', 'Record payment') : '') + C.iconBtn('printbill', b.id, 'printer', 'Print bill') + C.iconBtn('del', b.id, 'trash', 'Delete bill', ' data-danger') + '</div>'; } }
      ], current);
    }
    el.querySelector('#bq').addEventListener('input', UI.debounce(function (e) { st.q = e.target.value; results(); }, 120));
    el.querySelector('#bs').addEventListener('change', function (e) { st.status = e.target.value; results(); });
    function dateChange(key) { return function (e) { st[key] = e.target.value; if (st.from && st.to && st.from > st.to) { UI.toast('"From" date is after "To" date.', { type: 'error' }); } results(); }; }
    el.querySelector('#bfrom').addEventListener('change', dateChange('from'));
    el.querySelector('#bto').addEventListener('change', dateChange('to'));
    C.actions(el, {
      clear: function () { st = { q: '', status: 'all', from: '', to: '' }; root.App.render(); },
      csv: function () { C.exportCsv('bills', K.datasets.bills(current)); },
      print: function () { C.printDataset('Bills', 'Filtered list · ' + current.length + ' bills', K.datasets.bills(current), { moneyCols: [5, 6, 7, 8, 9] }); },
      pay: function (d) { D.billPayment(d.id); },
      printbill: function (d) { root.Invoice.print(d.id); },
      del: function (d) { D.deleteBill(d.id); }
    });
    results();
    return { refresh: results };
  };

  /* ------------------------------ single bill ------------------------------ */
  root.Views.bill = function (el, params) {
    var id = params.id;
    function render() {
      var b = K.getBill(id);
      if (!b) { el.innerHTML = '<div class="card">' + UI.empty('fileText', 'Bill not found', 'It may have been deleted.', '<a class="btn btn-primary" href="#/bills">All bills</a>') + '</div>'; return; }
      var pays = K.paymentsOfBill(id);
      var emails = K.getState().emailLog.filter(function (e) { return e.billId === id; }).sort(function (a, c) { return a.at < c.at ? 1 : -1; });
      el.innerHTML = '<a class="back" href="#/bills">' + UI.icon('arrowLeft') + ' All bills</a>' +
        C.pageHead('Bill ' + b.number, b.customerName, '') +
        '<div class="bill-view"><div class="bill-paper">' + root.Invoice.html(id) + '</div><aside class="bill-actions">' +
        '<div class="card"><h2>Status</h2><div class="status-line">' + UI.statusBadge(b.status) + '</div>' +
        '<dl class="sum"><div><dt>Total</dt><dd>' + esc(money(b.total)) + '</dd></div><div><dt>Paid</dt><dd class="ok-text">' + esc(money(b.paid)) + '</dd></div><div class="grand"><dt>Balance</dt><dd class="' + (b.remaining > 0 ? 'owe-text' : 'ok-text') + '">' + esc(money(b.remaining)) + '</dd></div></dl>' +
        '<div class="stack-btns"><button class="btn btn-success" data-act="pay"' + (b.remaining > 0 ? '' : ' disabled') + '>' + UI.icon('check') + ' Record payment</button>' +
        '<button class="btn" data-act="remind"' + (b.remaining > 0 ? '' : ' disabled') + '>' + UI.icon('bell') + ' Send reminder</button>' +
        '<button class="btn" data-act="email">' + UI.icon('mail') + ' Email bill</button>' +
        '<button class="btn" data-act="print">' + UI.icon('printer') + ' Print</button>' +
        '<button class="btn" data-act="pdf">' + UI.icon('download') + ' Download PDF</button>' +
        '<a class="btn" href="#/bills/' + esc(id) + '/edit">' + UI.icon('edit') + ' Edit bill</a>' +
        '<button class="btn btn-danger-outline" data-act="del">' + UI.icon('trash') + ' Delete bill</button></div></div>' +
        '<div class="card"><h2>Payments</h2>' + (pays.length ? '<ul class="plain-list">' + pays.map(function (p) {
          return '<li><div><strong>' + esc(money(p.amount)) + '</strong> <span class="muted">· ' + esc(p.method) + '</span><div class="muted small">' + esc(K.formatDate(p.date)) + (p.note ? ' · ' + esc(p.note) : '') + '</div></div><div class="row-actions">' + C.iconBtn('emailpay', p.id, 'mail', 'Email confirmation') + C.iconBtn('delpay', p.id, 'trash', 'Delete payment', ' data-danger') + '</div></li>';
        }).join('') + '</ul>' : '<p class="muted">No payments recorded yet.</p>') + '</div>' +
        (emails.length ? '<div class="card"><h2>Emails</h2><ul class="plain-list">' + emails.slice(0, 5).map(function (e) { return '<li><div>' + esc(e.subject) + '<div class="muted small">' + esc(K.formatDateTime(e.at)) + ' · ' + (e.method === 'server' ? 'Sent' : 'Draft opened') + '</div></div></li>'; }).join('') + '</ul></div>' : '') +
        '</aside></div>';
    }
    C.actions(el, {
      pay: function () { D.billPayment(id); },
      remind: function () { D.emailReminderBill(id); },
      email: function () { D.emailBill(id); },
      print: function () { root.Invoice.print(id); },
      pdf: function () { root.Invoice.pdf(id); },
      del: function () { D.deleteBill(id, { onDeleted: function () { location.hash = '#/bills'; } }); },
      delpay: function (d) { D.deletePayment(d.id); },
      emailpay: function (d) { D.emailConfirmationForPayment(d.id); }
    });
    render();
    return { refresh: render };
  };
})(window);
