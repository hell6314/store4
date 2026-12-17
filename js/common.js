/*!
 * Helpers shared by the page views.
 */
(function (root) {
  'use strict';
  var K = root.Khata, UI = root.UI, esc = UI.esc, money = K.formatMoney;
  var C = {};
  root.Views = {};

  C.money = money;
  C.link = function (href, text, cls) { return '<a href="' + esc(href) + '"' + (cls ? ' class="' + cls + '"' : '') + '>' + esc(text) + '</a>'; };
  C.customerLink = function (id, name) { return id ? '<a class="cust-link" href="#/customers/' + esc(id) + '">' + esc(name) + '</a>' : esc(name); };
  C.billLink = function (id, num) { return id ? '<a class="bill-link" href="#/bills/' + esc(id) + '">' + esc(num) + '</a>' : esc(num); };

  C.statCard = function (o) {
    return '<div class="stat ' + (o.tone ? 'stat-' + o.tone : '') + '"' + (o.href ? ' data-href="' + esc(o.href) + '" tabindex="0" role="link"' : '') + '>' +
      '<div class="stat-icon">' + UI.icon(o.icon || 'chart') + '</div>' +
      '<div class="stat-body"><div class="stat-label">' + esc(o.label) + '</div><div class="stat-value">' + esc(o.value) + '</div>' +
      (o.sub ? '<div class="stat-sub">' + esc(o.sub) + '</div>' : '') + '</div></div>';
  };

  /** Delegated click handling: <button data-act="name" data-id="..."> */
  C.actions = function (el, handlers) {
    el.addEventListener('click', function (e) {
      var card = e.target.closest('[data-href]');
      if (card && !e.target.closest('a,button')) { location.hash = card.getAttribute('data-href'); return; }
      var b = e.target.closest('[data-act]');
      if (!b || !el.contains(b)) return;
      var fn = handlers[b.getAttribute('data-act')];
      if (fn) { e.preventDefault(); fn(b.dataset, b); }
    });
    el.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter') return;
      var card = e.target.closest('[data-href]');
      if (card && !e.target.closest('a,button,input,select,textarea')) location.hash = card.getAttribute('data-href');
    });
  };

  C.iconBtn = function (act, id, icon, label, extra) {
    return '<button type="button" class="icon-btn" data-act="' + act + '" data-id="' + esc(id) + '" title="' + esc(label) + '" aria-label="' + esc(label) + '"' + (extra || '') + '>' + UI.icon(icon) + '</button>';
  };

  /** Page header with title, optional subtitle and action buttons. */
  C.pageHead = function (title, sub, actionsHtml) {
    return '<header class="page-head"><div><h1>' + esc(title) + '</h1>' + (sub ? '<p class="sub">' + esc(sub) + '</p>' : '') + '</div>' + (actionsHtml ? '<div class="page-actions">' + actionsHtml + '</div>' : '') + '</header>';
  };

  /** Export a dataset ({headers, rows}) as CSV. */
  C.exportCsv = function (name, ds) {
    if (!ds.rows.length) return UI.toast('There is nothing to export.', { type: 'info' });
    UI.download(name + '_' + K.today() + '.csv', K.toCSV(ds.headers, ds.rows), 'text/csv;charset=utf-8');
    UI.toast('Exported ' + ds.rows.length + ' row' + (ds.rows.length === 1 ? '' : 's') + ' to CSV.', { type: 'success' });
  };

  /** Print a dataset as a clean report. numericCols = indexes shown right-aligned and formatted as money. */
  C.printDataset = function (title, subtitle, ds, opts) {
    opts = opts || {};
    if (!ds.rows.length) return UI.toast('There is nothing to print.', { type: 'info' });
    var moneyCols = opts.moneyCols || [];
    var s = K.getSettings();
    var head = ds.headers.map(function (h, i) { return '<th' + (moneyCols.indexOf(i) !== -1 ? ' class="num"' : '') + '>' + esc(h) + '</th>'; }).join('');
    var body = ds.rows.map(function (r, ri) {
      var last = opts.lastRowBold && ri === ds.rows.length - 1;
      return '<tr' + (last ? ' class="total-row"' : '') + '>' + r.map(function (c, i) {
        var isMoney = moneyCols.indexOf(i) !== -1 && typeof c === 'number';
        return '<td' + (moneyCols.indexOf(i) !== -1 ? ' class="num"' : '') + '>' + esc(isMoney ? money(c) : (c === null || c === undefined ? '' : c)) + '</td>';
      }).join('') + '</tr>';
    }).join('');
    UI.printHtml('<article class="report-print"><header><h2>' + esc(s.shopName) + '</h2><h3>' + esc(title) + '</h3><p>' + esc(subtitle || '') + '</p><p class="muted">Printed on ' + esc(K.formatDate(K.today())) + '</p></header>' +
      '<table class="print-table"><thead><tr>' + head + '</tr></thead><tbody>' + body + '</tbody></table></article>');
  };

  C.dateRange = function (preset) {
    var t = K.today();
    switch (preset) {
      case 'today': return { from: t, to: t };
      case 'yesterday': var y = K.addDays(t, -1); return { from: y, to: y };
      case 'week': return { from: K.startOfWeek(t), to: t };
      case 'month': return { from: K.startOfMonth(t), to: t };
      case 'last30': return { from: K.addDays(t, -29), to: t };
      case 'lastmonth': var lm = K.addMonths(K.startOfMonth(t), -1); return { from: lm, to: K.endOfMonth(lm) };
      case 'year': return { from: t.slice(0, 4) + '-01-01', to: t };
      default: return null;
    }
  };

  C.daysBadge = function (days) {
    if (days <= 0) return '<span class="muted">-</span>';
    var cls = days > 60 ? 'badge-unpaid' : days > 30 ? 'badge-partial' : 'badge-neutral';
    return '<span class="badge ' + cls + '">' + days + ' day' + (days === 1 ? '' : 's') + '</span>';
  };

  root.Common = C;
})(window);
