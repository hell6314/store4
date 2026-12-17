(function (root) {
  'use strict';
  var K = root.Khata, UI = root.UI, C = root.Common, Charts = root.Charts, esc = UI.esc, money = K.formatMoney;
  var st = { preset: 'last30', from: '', to: '', groupBy: 'day', tab: 'sales' };

  root.Views.reports = function (el) {
    if (!st.from) { var r0 = C.dateRange('last30'); st.from = r0.from; st.to = r0.to; }

    function render() {
      el.innerHTML = C.pageHead('Reports', 'Sales, collections and pending payments', '') +
        '<div class="card"><div class="tabs" role="tablist"><button role="tab" class="tab' + (st.tab === 'sales' ? ' active' : '') + '" data-act="tab" data-tab="sales">Sales report</button><button role="tab" class="tab' + (st.tab === 'outstanding' ? ' active' : '') + '" data-act="tab" data-tab="outstanding">Customer-wise outstanding</button></div><div id="rbody"></div></div>';
      body();
    }

    function body() {
      var box = el.querySelector('#rbody');
      if (st.tab === 'outstanding') {
        var ds = K.datasets.outstanding();
        var tot = K.customerOutstandingReport().reduce(function (a, s) { return a + K.paise(s.outstanding); }, 0) / 100;
        box.innerHTML = '<div class="toolbar"><strong>Total pending: <span class="owe-text">' + esc(money(tot)) + '</span></strong><span class="grow"></span><button class="btn btn-sm" data-act="csv">' + UI.icon('download') + ' CSV</button><button class="btn btn-sm" data-act="print">' + UI.icon('printer') + ' Print</button></div>' +
          (ds.rows.length ? UI.table([
            { label: 'Customer', cell: function (s) { return C.customerLink(s.customer.id, s.customer.name); } },
            { label: 'Phone', cls: 'hide-md', cell: function (s) { return esc(K.formatPhone(s.customer.phone)); } },
            { label: 'Pending bills', align: 'right', cell: function (s) { return String(s.unpaidCount + s.partialCount); } },
            { label: 'Billed', align: 'right', cls: 'hide-md', cell: function (s) { return esc(money(s.billed)); } },
            { label: 'Paid', align: 'right', cls: 'hide-md', cell: function (s) { return esc(money(s.paid)); } },
            { label: 'Outstanding', align: 'right', cell: function (s) { return '<strong class="owe-text">' + esc(money(s.outstanding)) + '</strong>'; } },
            { label: 'Overdue', cell: function (s) { return C.daysBadge(s.daysOverdue); } }
          ], K.customerOutstandingReport()) : UI.empty('check', 'No pending payments', 'All customers have paid in full.'));
        return;
      }
      var presets = [['today', 'Today'], ['yesterday', 'Yesterday'], ['week', 'This week'], ['month', 'This month'], ['lastmonth', 'Last month'], ['last30', 'Last 30 days'], ['year', 'This year'], ['custom', 'Custom']];
      box.innerHTML = '<div class="toolbar wrap"><select id="rp" aria-label="Period">' + presets.map(function (p) { return '<option value="' + p[0] + '"' + (st.preset === p[0] ? ' selected' : '') + '>' + p[1] + '</option>'; }).join('') + '</select>' +
        '<label class="inline">From <input type="date" id="rf" value="' + st.from + '"></label><label class="inline">To <input type="date" id="rt" value="' + st.to + '"></label>' +
        '<select id="rg" aria-label="Group by"><option value="day">Daily</option><option value="week">Weekly</option><option value="month">Monthly</option></select><span class="grow"></span>' +
        '<button class="btn btn-sm" data-act="csv">' + UI.icon('download') + ' CSV</button><button class="btn btn-sm" data-act="print">' + UI.icon('printer') + ' Print</button></div><div id="rres"></div>';
      box.querySelector('#rg').value = st.groupBy;
      box.querySelector('#rp').addEventListener('change', function (e) {
        st.preset = e.target.value;
        var r = C.dateRange(st.preset);
        if (r) { st.from = r.from; st.to = r.to; box.querySelector('#rf').value = r.from; box.querySelector('#rt').value = r.to; }
        if (st.preset === 'today' || st.preset === 'yesterday') { st.groupBy = 'day'; box.querySelector('#rg').value = 'day'; }
        else if ((st.preset === 'year') && st.groupBy === 'day') { st.groupBy = 'month'; box.querySelector('#rg').value = 'month'; }
        results();
      });
      ['rf:from', 'rt:to'].forEach(function (p) { var a = p.split(':'); box.querySelector('#' + a[0]).addEventListener('change', function (e) { st[a[1]] = e.target.value; st.preset = 'custom'; box.querySelector('#rp').value = 'custom'; results(); }); });
      box.querySelector('#rg').addEventListener('change', function (e) { st.groupBy = e.target.value; results(); });
      results();
    }

    function report() { return K.buildReport({ from: st.from, to: st.to, groupBy: st.groupBy }); }

    function results() {
      var box = el.querySelector('#rres');
      var rep = report();
      if (!rep.ok) { box.innerHTML = '<div class="callout callout-warn">' + UI.icon('alert') + '<div>' + esc(rep.error) + '</div></div>'; return; }
      var t = rep.totals;
      var chartData = rep.rows.length <= 62 ? rep.rows : null;
      box.innerHTML = '<section class="stats stats-4">' +
        C.statCard({ icon: 'rupee', label: 'Total sales', value: money(t.sales), tone: 'blue', sub: t.bills + ' bill' + (t.bills === 1 ? '' : 's') }) +
        C.statCard({ icon: 'check', label: 'Money collected', value: money(t.collected), tone: 'green', sub: 'Payments received in this period' }) +
        C.statCard({ icon: 'book', label: 'Pending on these bills', value: money(t.pending), tone: 'red', sub: 'Still unpaid today' }) +
        C.statCard({ icon: 'swap', label: 'Average per bill', value: money(t.bills ? t.sales / t.bills : 0) }) + '</section>' +
        (chartData && rep.rows.length > 1 ? '<div class="chart-box">' + Charts.dailyBars(rep.rows.map(function (r) { return { date: r.key, sales: r.sales, collected: r.collected }; })) + '</div>' : '') +
        UI.table([
          { label: groupLabel(), cell: function (r) { return esc(r.label); } },
          { label: 'Bills', align: 'right', cell: function (r) { return String(r.bills); } },
          { label: 'Sales', align: 'right', cell: function (r) { return esc(money(r.sales)); } },
          { label: 'Collected', align: 'right', cell: function (r) { return '<span class="ok-text">' + esc(money(r.collected)) + '</span>'; } },
          { label: 'Pending', align: 'right', cell: function (r) { return r.pending > 0 ? '<span class="owe-text">' + esc(money(r.pending)) + '</span>' : esc(money(0)); } }
        ], rep.rows.slice().reverse(), { footer: '<tr><th>Total</th><th class="num">' + t.bills + '</th><th class="num">' + esc(money(t.sales)) + '</th><th class="num">' + esc(money(t.collected)) + '</th><th class="num">' + esc(money(t.pending)) + '</th></tr>' }) +
        '<p class="hint pad"><strong>Sales</strong> = bills dated in the period. <strong>Collected</strong> = payments received in the period (even for older bills). <strong>Pending</strong> = what is still unpaid today on the bills of that period.</p>';
    }
    function groupLabel() { return { day: 'Day', week: 'Week', month: 'Month' }[st.groupBy]; }

    C.actions(el, {
      tab: function (d) { st.tab = d.tab; render(); },
      csv: function () {
        if (st.tab === 'outstanding') return C.exportCsv('customer_outstanding', K.datasets.outstanding());
        var rep = report(); if (!rep.ok) return UI.toast(rep.error, { type: 'error' });
        C.exportCsv('sales_report_' + st.groupBy, K.datasets.report(rep));
      },
      print: function () {
        if (st.tab === 'outstanding') return C.printDataset('Customer-wise outstanding report', 'As on ' + K.formatDate(K.today()), K.datasets.outstanding(), { moneyCols: [3, 4, 5] });
        var rep = report(); if (!rep.ok) return UI.toast(rep.error, { type: 'error' });
        C.printDataset({ day: 'Daily', week: 'Weekly', month: 'Monthly' }[st.groupBy] + ' sales report', K.formatDate(st.from) + ' to ' + K.formatDate(st.to), K.datasets.report(rep), { moneyCols: [2, 3, 4], lastRowBold: true });
      }
    });
    render();
    return { refresh: function () { if (st.tab === 'sales') results(); else body(); } };
  };
})(window);
