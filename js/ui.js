/*!
 * Small UI toolkit: escaping, icons, modals, confirm dialogs, toasts, tables, downloads, printing.
 * Everything that shows user-entered text goes through UI.esc() to prevent HTML injection.
 */
(function (root) {
  'use strict';

  var UI = {};

  UI.esc = function (s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var esc = UI.esc;

  UI.$ = function (sel, el) { return (el || document).querySelector(sel); };
  UI.$$ = function (sel, el) { return Array.prototype.slice.call((el || document).querySelectorAll(sel)); };

  UI.debounce = function (fn, ms) {
    var t;
    return function () {
      var args = arguments, self = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, args); }, ms);
    };
  };

  /* ------------------------------ icons ------------------------------ */
  var ICONS = {
    home: '<path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>',
    users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    filePlus: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="12" y1="18" x2="12" y2="12"/><line x1="9" y1="15" x2="15" y2="15"/>',
    fileText: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>',
    book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
    swap: '<polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>',
    chart: '<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>',
    settings: '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>',
    menu: '<line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="18" x2="21" y2="18"/>',
    x: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
    sun: '<circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>',
    moon: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>',
    search: '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
    edit: '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>',
    trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',
    printer: '<polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
    mail: '<path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/>',
    bell: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
    plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
    minus: '<line x1="5" y1="12" x2="19" y2="12"/>',
    check: '<polyline points="20 6 9 17 4 12"/>',
    eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
    chevronRight: '<polyline points="9 18 15 12 9 6"/>',
    arrowLeft: '<line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/>',
    alert: '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
    info: '<circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>',
    rupee: '<path d="M6 3h12"/><path d="M6 8h12"/><path d="m6 13 8.5 8"/><path d="M6 13h3"/><path d="M9 13c6.667 0 6.667-10 0-10"/>',
    phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>',
    database: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/>',
    undo: '<polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/>',
    copy: '<rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    external: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>',
    send: '<line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/>',
    package: '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/>',
    scan: '<path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><line x1="7" y1="8" x2="7" y2="16"/><line x1="11" y1="8" x2="11" y2="16"/><line x1="15" y1="8" x2="15" y2="16"/>',
    cloud: '<path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"/>',
    store: '<path d="M3 9l1.5-5h15L21 9"/><path d="M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0"/><path d="M5 12v8h14v-8"/><path d="M10 20v-5h4v5"/>'
  };
  UI.icon = function (name, cls) {
    return '<svg class="icon' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + (ICONS[name] || '') + '</svg>';
  };

  /* ------------------------------ small components ------------------------------ */
  UI.statusBadge = function (status) {
    var label = { paid: 'Paid', partial: 'Partially Paid', unpaid: 'Unpaid' }[status] || '';
    return label ? '<span class="badge badge-' + status + '">' + label + '</span>' : '';
  };
  UI.avatar = function (name) {
    var parts = String(name || '?').trim().split(/\s+/);
    var initials = (parts[0][0] || '?') + (parts.length > 1 ? parts[parts.length - 1][0] : '');
    var hue = 0;
    for (var i = 0; i < name.length; i++) hue = (hue * 31 + name.charCodeAt(i)) % 360;
    return '<span class="avatar" style="--hue:' + hue + '" aria-hidden="true">' + esc(initials.toUpperCase()) + '</span>';
  };
  UI.empty = function (icon, title, text, actionsHtml) {
    return '<div class="empty">' + UI.icon(icon || 'info', 'empty-icon') + '<h3>' + esc(title) + '</h3>' + (text ? '<p>' + esc(text) + '</p>' : '') + (actionsHtml ? '<div class="empty-actions">' + actionsHtml + '</div>' : '') + '</div>';
  };

  /**
   * columns: [{label, align:'right', cls, cell:function(row){return html}}]
   * Rows collapse into labelled cards on narrow screens (data-label).
   */
  UI.table = function (columns, rows, opts) {
    opts = opts || {};
    var head = columns.map(function (c) { return '<th class="' + (c.align === 'right' ? 'num ' : '') + (c.cls || '') + '">' + esc(c.label) + '</th>'; }).join('');
    var body = rows.map(function (r) {
      var attrs = opts.rowAttrs ? opts.rowAttrs(r) : '';
      return '<tr ' + attrs + '>' + columns.map(function (c) {
        return '<td data-label="' + esc(c.label) + '" class="' + (c.align === 'right' ? 'num ' : '') + (c.cls || '') + '">' + c.cell(r) + '</td>';
      }).join('') + '</tr>';
    }).join('');
    var foot = opts.footer ? '<tfoot>' + opts.footer + '</tfoot>' : '';
    return '<div class="table-wrap"><table class="table stack-sm"><thead><tr>' + head + '</tr></thead><tbody>' + body + '</tbody>' + foot + '</table></div>';
  };

  /* ------------------------------ toast ------------------------------ */
  UI.toast = function (message, opts) {
    opts = opts || {};
    var host = document.getElementById('toasts');
    if (!host) return;
    var el = document.createElement('div');
    el.className = 'toast toast-' + (opts.type || 'info');
    el.setAttribute('role', opts.type === 'error' ? 'alert' : 'status');
    el.innerHTML = '<span class="toast-msg">' + esc(message) + '</span>' +
      (opts.action ? '<button type="button" class="toast-action">' + esc(opts.action.label) + '</button>' : '') +
      '<button type="button" class="toast-x" aria-label="Dismiss">' + UI.icon('x') + '</button>';
    host.appendChild(el);
    var remove = function () { if (el.parentNode) el.parentNode.removeChild(el); };
    el.querySelector('.toast-x').addEventListener('click', remove);
    if (opts.action) el.querySelector('.toast-action').addEventListener('click', function () { remove(); opts.action.onClick(); });
    setTimeout(remove, opts.duration || (opts.action ? 10000 : opts.type === 'error' ? 7000 : 4000));
  };

  /* ------------------------------ modal ------------------------------ */
  /**
   * UI.modal({title, body, size:'sm|md|lg', backdropClose, onMount(dialog, api), onClose})
   * Uses the native <dialog> element (focus trap, Esc to close).
   */
  UI.modal = function (opts) {
    var dlg = document.createElement('dialog');
    dlg.className = 'modal ' + (opts.size || 'md');
    dlg.innerHTML = '<div class="modal-head"><h2>' + esc(opts.title) + '</h2><button type="button" class="icon-btn" data-modal-close aria-label="Close">' + UI.icon('x') + '</button></div><div class="modal-body">' + opts.body + '</div>';
    document.body.appendChild(dlg);
    var api = { el: dlg, close: function () { if (dlg.open) dlg.close(); } };
    dlg.addEventListener('close', function () { dlg.remove(); if (opts.onClose) opts.onClose(); });
    dlg.addEventListener('click', function (e) {
      if (e.target.closest('[data-modal-close]')) api.close();
      else if (opts.backdropClose && e.target === dlg) api.close();
    });
    dlg.showModal();
    if (opts.onMount) opts.onMount(dlg, api);
    return api;
  };

  /** Promise<boolean>. message may contain trusted HTML (callers must escape user text). */
  UI.confirm = function (opts) {
    return new Promise(function (resolve) {
      var decided = false;
      UI.modal({
        title: opts.title || 'Are you sure?', size: 'sm',
        body: '<div class="confirm-msg">' + (opts.messageHtml || '<p>' + esc(opts.message || '') + '</p>') + '</div>' +
          '<div class="modal-actions"><button type="button" class="btn" data-no>' + esc(opts.cancelText || 'Cancel') + '</button>' +
          '<button type="button" class="btn ' + (opts.danger ? 'btn-danger' : 'btn-primary') + '" data-yes>' + esc(opts.confirmText || 'Confirm') + '</button></div>',
        onMount: function (dlg, api) {
          dlg.querySelector('[data-no]').addEventListener('click', function () { api.close(); });
          dlg.querySelector('[data-yes]').addEventListener('click', function () { decided = true; api.close(); });
          dlg.querySelector('[data-no]').focus();
        },
        onClose: function () { resolve(decided); }
      });
    });
  };

  /* ------------------------------ forms ------------------------------ */
  UI.formData = function (form) {
    var o = {};
    new FormData(form).forEach(function (v, k) { o[k] = typeof v === 'string' ? v : ''; });
    return o;
  };
  /** Shows messages under fields. Each message container: <div class="field-error" data-err="name"></div> */
  UI.showErrors = function (form, errors) {
    UI.$$('[data-err]', form).forEach(function (el) { el.textContent = ''; });
    UI.$$('[aria-invalid]', form).forEach(function (el) { el.removeAttribute('aria-invalid'); });
    var first = null;
    Object.keys(errors || {}).forEach(function (k) {
      var holder = form.querySelector('[data-err="' + k + '"]');
      var input = form.querySelector('[name="' + k + '"]');
      if (holder) holder.textContent = errors[k];
      if (input) { input.setAttribute('aria-invalid', 'true'); if (!first) first = input; }
      else if (holder && !first) first = holder;
    });
    if (first) {
      if (first.focus && first.tagName !== 'DIV') first.focus();
      if (first.scrollIntoView) first.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  };
  UI.field = function (opts) {
    // {label, name, value, type, required, placeholder, hint, attrs, as:'textarea'|'select', options}
    var id = 'f_' + opts.name + '_' + Math.random().toString(36).slice(2, 6);
    var attrs = (opts.required ? ' required' : '') + (opts.placeholder ? ' placeholder="' + esc(opts.placeholder) + '"' : '') + (opts.attrs ? ' ' + opts.attrs : '');
    var control;
    if (opts.as === 'textarea') control = '<textarea id="' + id + '" name="' + opts.name + '" rows="' + (opts.rows || 2) + '"' + attrs + '>' + esc(opts.value || '') + '</textarea>';
    else if (opts.as === 'select') {
      control = '<select id="' + id + '" name="' + opts.name + '"' + attrs + '>' + opts.options.map(function (o) {
        var val = typeof o === 'string' ? o : o.value, lab = typeof o === 'string' ? o : o.label;
        return '<option value="' + esc(val) + '"' + (String(val) === String(opts.value) ? ' selected' : '') + '>' + esc(lab) + '</option>';
      }).join('') + '</select>';
    } else control = '<input id="' + id + '" name="' + opts.name + '" type="' + (opts.type || 'text') + '" value="' + esc(opts.value === undefined || opts.value === null ? '' : opts.value) + '"' + attrs + '>';
    return '<div class="field' + (opts.cls ? ' ' + opts.cls : '') + '"><label for="' + id + '">' + esc(opts.label) + (opts.required ? ' <span class="req" aria-hidden="true">*</span>' : '') + '</label>' + control +
      (opts.hint ? '<div class="hint">' + esc(opts.hint) + '</div>' : '') + '<div class="field-error" data-err="' + opts.name + '" role="alert"></div></div>';
  };

  /* ------------------------------ files ------------------------------ */
  UI.download = function (filename, content, mime) {
    var blob = content instanceof Blob ? content : new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = filename; a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1500);
  };
  UI.readFileText = function (file) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(String(r.result)); };
      r.onerror = function () { reject(new Error('Could not read the file.')); };
      r.readAsText(file);
    });
  };
  UI.safeFilename = function (s) { return String(s).replace(/[^\w\-. ]+/g, '').trim().replace(/\s+/g, '_').slice(0, 60) || 'file'; };

  /* ------------------------------ printing ------------------------------ */
  /** Prints an HTML fragment (e.g. an invoice) without the app chrome. */
  UI.printHtml = function (html) {
    var rootEl = document.getElementById('print-root');
    rootEl.innerHTML = html;
    document.body.classList.add('printing-doc');
    var cleanup = function () {
      document.body.classList.remove('printing-doc');
      rootEl.innerHTML = '';
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    setTimeout(function () { window.print(); }, 60);
    UI._printCleanup = cleanup;
  };
  UI.clearPrint = function () { if (UI._printCleanup) { UI._printCleanup(); UI._printCleanup = null; } };

  root.UI = UI;
})(window);
