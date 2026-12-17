/*!
 * Shared dialogs: customer form, payments, e-mail composer, delete confirmations.
 */
(function (root) {
  'use strict';
  var K = root.Khata, UI = root.UI, E = root.KhataEmail, esc = UI.esc, money = K.formatMoney;

  var D = {};

  /* ------------------------------------------------------------------ *
   * Customer add / edit
   * ------------------------------------------------------------------ */
  D.customerForm = function (id, opts) {
    opts = opts || {};
    var c = id ? K.getCustomer(id) : null;
    if (id && !c) return UI.toast('Customer not found.', { type: 'error' });
    var body = '<form novalidate autocomplete="off">' +
      '<div class="form-grid">' +
      UI.field({ label: 'Customer name', name: 'name', value: c ? c.name : '', required: true, attrs: 'maxlength="80" autofocus autocomplete="off"', cls: 'span-2' }) +
      UI.field({ label: 'Phone number', name: 'phone', value: c ? c.phone : '', required: true, type: 'tel', attrs: 'inputmode="numeric" maxlength="16" autocomplete="off"', hint: '10-digit mobile number' }) +
      UI.field({ label: 'Email', name: 'email', value: c ? c.email : '', type: 'email', attrs: 'maxlength="120" autocomplete="off"', hint: 'Optional - needed only to email bills and reminders' }) +
      UI.field({ label: 'Address (optional)', name: 'address', value: c ? c.address : '', as: 'textarea', attrs: 'maxlength="200"', cls: 'span-2' }) +
      (c ? '' : UI.field({ label: 'Old udhar / opening balance (optional)', name: 'openingBalance', type: 'text', attrs: 'inputmode="decimal" autocomplete="off"', hint: 'Amount this customer already owed in your paper khata. It is added as an unpaid bill.', cls: 'span-2' })) +
      '</div><div class="modal-actions"><button type="button" class="btn" data-modal-close>Cancel</button><button type="submit" class="btn btn-primary">' + (c ? 'Save changes' : 'Add customer') + '</button></div></form>';
    UI.modal({
      title: c ? 'Edit customer' : 'Add customer', body: body,
      onMount: function (dlg, api) {
        var form = dlg.querySelector('form');
        form.addEventListener('submit', function (e) {
          e.preventDefault();
          var v = UI.formData(form);
          var r = c ? K.updateCustomer(c.id, v) : K.addCustomer(v);
          if (!r.ok) {
            if (r.errors) UI.showErrors(form, r.errors); else UI.toast(r.error, { type: 'error' });
            return;
          }
          api.close();
          UI.toast(c ? 'Customer updated.' : 'Customer added: ' + r.customer.name, { type: 'success' });
          if (opts.onSaved) opts.onSaved(r.customer);
        });
      }
    });
  };

  D.deleteCustomer = function (id, opts) {
    var c = K.getCustomer(id);
    if (!c) return;
    var s = K.customerSummary(id);
    var msg = '<p>Delete <strong>' + esc(c.name) + '</strong>?</p>';
    if (s.billCount > 0) {
      msg += '<p class="warn-text">This will also permanently delete their <strong>' + s.billCount + ' bill' + (s.billCount > 1 ? 's' : '') + '</strong> and all payment records' +
        (s.outstanding > 0 ? ', including <strong>' + esc(money(s.outstanding)) + ' of unpaid udhar</strong>' : '') + '. This cannot be undone (download a backup first if unsure).</p>';
    } else msg += '<p>This customer has no bills.</p>';
    UI.confirm({ title: 'Delete customer', messageHtml: msg, confirmText: 'Delete customer', danger: true }).then(function (yes) {
      if (!yes) return;
      var r = K.deleteCustomer(id);
      if (!r.ok) return UI.toast(r.error, { type: 'error' });
      UI.toast('Customer deleted.', { type: 'success' });
      if (opts && opts.onDeleted) opts.onDeleted();
    });
  };

  D.deleteBill = function (id, opts) {
    var b = K.getBill(id);
    if (!b) return;
    var msg = '<p>Delete bill <strong>' + esc(b.number) + '</strong> for ' + esc(b.customerName) + ' (' + esc(money(b.total)) + ')?</p>' +
      (b.paid > 0 ? '<p class="warn-text">' + esc(money(b.paid)) + ' of payments recorded on this bill will be deleted too.</p>' : '') +
      '<p>This cannot be undone. The bill number will not be re-used.</p>';
    UI.confirm({ title: 'Delete bill', messageHtml: msg, confirmText: 'Delete bill', danger: true }).then(function (yes) {
      if (!yes) return;
      var r = K.deleteBill(id);
      if (!r.ok) return UI.toast(r.error, { type: 'error' });
      UI.toast('Bill ' + b.number + ' deleted.', { type: 'success' });
      if (opts && opts.onDeleted) opts.onDeleted();
    });
  };

  D.deletePayment = function (id) {
    var p = K.getPayment(id);
    if (!p) return;
    var b = K.getBill(p.billId);
    UI.confirm({
      title: 'Delete payment',
      messageHtml: '<p>Delete the payment of <strong>' + esc(money(p.amount)) + '</strong> received on ' + esc(K.formatDate(p.date)) + (b ? ' for bill ' + esc(b.number) : '') + '?</p><p>The bill balance will increase by the same amount. Use this only to correct a mistake.</p>',
      confirmText: 'Delete payment', danger: true
    }).then(function (yes) {
      if (!yes) return;
      var r = K.deletePayment(id);
      UI.toast(r.ok ? 'Payment deleted.' : r.error, { type: r.ok ? 'success' : 'error' });
    });
  };

  /* ------------------------------------------------------------------ *
   * Items (products)
   * ------------------------------------------------------------------ */
  /** opts: { barcode, title, onSaved(product), onCancel() } */
  D.productForm = function (id, opts) {
    opts = opts || {};
    var p = id ? K.getProduct(id) : null;
    if (id && !p) return UI.toast('Item not found.', { type: 'error' });
    var saved = false;
    var body = '<form novalidate autocomplete="off"><div class="form-grid">' +
      UI.field({ label: 'Item name', name: 'name', value: p ? p.name : '', required: true, attrs: 'maxlength="100" autocomplete="off"', cls: 'span-2' }) +
      '<div class="field"><label for="pf_bc">Barcode</label><div class="input-row"><input id="pf_bc" name="barcode" value="' + esc(p ? p.barcode : (opts.barcode || '')) + '" maxlength="40" autocomplete="off" inputmode="text" placeholder="Scan or type"><button type="button" class="btn" data-act="scanfill" title="Scan with camera">' + UI.icon('scan') + '</button></div><div class="hint">Optional. The number printed under the bars.</div><div class="field-error" data-err="barcode" role="alert"></div></div>' +
      UI.field({ label: 'Price (₹)', name: 'price', value: p ? String(p.price) : '', required: true, attrs: 'inputmode="decimal" autocomplete="off"', hint: 'Selling price per unit' }) +
      '</div><div class="modal-actions"><button type="button" class="btn" data-modal-close>Cancel</button><button type="submit" class="btn btn-primary">' + (p ? 'Save item' : 'Add item') + '</button></div></form>';
    UI.modal({
      title: opts.title || (p ? 'Edit item' : 'Add item'), body: body,
      onClose: function () { if (!saved && opts.onCancel) opts.onCancel(); },
      onMount: function (dlg, api) {
        var form = dlg.querySelector('form');
        (opts.barcode ? form.elements.price : form.elements.name).focus();
        dlg.querySelector('[data-act="scanfill"]').addEventListener('click', function () {
          root.Scanner.open({ title: 'Scan the item barcode', hint: 'Point the camera at the barcode on the product.', doneLabel: 'Cancel',
            onScan: function (code, sapi) { form.elements.barcode.value = code; sapi.close(); form.elements.price.focus(); } });
        });
        form.addEventListener('submit', function (e) {
          e.preventDefault();
          var v = UI.formData(form);
          var r = p ? K.updateProduct(p.id, v) : K.addProduct(v);
          if (!r.ok) { if (r.errors) UI.showErrors(form, r.errors); else UI.toast(r.error, { type: 'error' }); return; }
          saved = true; api.close();
          UI.toast((p ? 'Item updated: ' : 'Item saved: ') + r.product.name, { type: 'success' });
          if (opts.onSaved) opts.onSaved(r.product);
        });
      }
    });
  };

  D.deleteProduct = function (id) {
    var p = K.getProduct(id); if (!p) return;
    UI.confirm({ title: 'Delete item', messageHtml: '<p>Delete <strong>' + esc(p.name) + '</strong> from your item list?</p><p>Old bills are not changed. You can scan and add it again any time.</p>', confirmText: 'Delete item', danger: true }).then(function (yes) {
      if (!yes) return; K.deleteProduct(id); UI.toast('Item deleted.', { type: 'success' });
    });
  };

  /** Searchable list; tapping an item calls onPick(product). Stays open so several items can be added. */
  D.pickProduct = function (onPick) {
    var body = '<div class="search">' + UI.icon('search') + '<input type="search" id="pp_q" placeholder="Search items by name or barcode" autocomplete="off" aria-label="Search items"></div><div id="pp_list" class="pick-list"></div><p class="hint" id="pp_msg"></p><div class="modal-actions"><button type="button" class="btn btn-primary" data-modal-close>Done</button></div>';
    UI.modal({ title: 'Pick items', body: body, onMount: function (dlg) {
      var q = dlg.querySelector('#pp_q'), list = dlg.querySelector('#pp_list'), msg = dlg.querySelector('#pp_msg');
      function draw() {
        var items = K.searchProducts(q.value).slice(0, 80);
        list.innerHTML = items.length ? items.map(function (p) {
          return '<button type="button" class="pick-item" data-id="' + esc(p.id) + '"><span><strong>' + esc(p.name) + '</strong>' + (p.barcode ? '<span class="muted small"> ' + esc(p.barcode) + '</span>' : '') + '</span><span>' + esc(money(p.price)) + '</span></button>';
        }).join('') : '<p class="muted pad">' + (K.getState().products.length ? 'No item matches.' : 'Your item list is empty. Add items from the Items page or by scanning barcodes while billing.') + '</p>';
      }
      q.addEventListener('input', UI.debounce(draw, 100));
      list.addEventListener('click', function (e) {
        var b = e.target.closest('.pick-item'); if (!b) return;
        var p = K.getProduct(b.getAttribute('data-id')); if (!p) return;
        onPick(p); msg.textContent = 'Added: ' + p.name;
      });
      draw(); q.focus();
    } });
  };

  /* ------------------------------------------------------------------ *
   * Payments
   * ------------------------------------------------------------------ */
  /**
   * opts: { title, summaryHtml, due, submit(values) -> result, afterSuccess(result) }
   * A random token is created when the dialog opens and sent with every submit, so a double click,
   * a slow network or a repeated tap can never record the same payment twice.
   */
  function paymentModal(opts) {
    var token = K.uid('pay');
    var today = K.today();
    var busy = false;
    var body = '<form novalidate autocomplete="off">' + (opts.summaryHtml || '') +
      '<div class="form-grid">' +
      '<div class="field span-2"><label for="pay_amount">Amount received (₹) <span class="req">*</span></label>' +
      '<div class="input-row"><input id="pay_amount" name="amount" inputmode="decimal" autocomplete="off" value="' + esc(String(opts.due)) + '" required autofocus>' +
      '<button type="button" class="btn btn-sm" data-fill="' + opts.due + '">Full balance</button>' +
      (opts.due > 1 ? '<button type="button" class="btn btn-sm" data-fill="' + (Math.round(opts.due * 50) / 100) + '">Half</button>' : '') + '</div>' +
      '<div class="field-error" data-err="amount" role="alert"></div></div>' +
      UI.field({ label: 'Payment date', name: 'date', type: 'date', value: today, attrs: 'max="' + today + '"', required: true }) +
      UI.field({ label: 'Payment method', name: 'method', as: 'select', options: K.PAYMENT_METHODS, value: 'Cash' }) +
      UI.field({ label: 'Note (optional)', name: 'note', attrs: 'maxlength="200"', placeholder: 'e.g. paid by son, UPI ref 1234', cls: 'span-2' }) +
      '</div><div class="modal-actions"><button type="button" class="btn" data-modal-close>Cancel</button><button type="submit" class="btn btn-primary">' + UI.icon('check') + ' Record payment</button></div></form>';

    UI.modal({
      title: opts.title, body: body,
      onMount: function (dlg, api) {
        var form = dlg.querySelector('form');
        var submitBtn = form.querySelector('button[type="submit"]');
        form.addEventListener('click', function (e) {
          var b = e.target.closest('[data-fill]');
          if (b) { form.elements.amount.value = b.getAttribute('data-fill'); form.elements.amount.focus(); }
        });
        function attempt(confirmDuplicate) {
          if (busy) return;
          busy = true; submitBtn.disabled = true;
          var v = UI.formData(form);
          v.token = token; v.confirmDuplicate = !!confirmDuplicate;
          var r = opts.submit(v);
          if (r.ok) { api.close(); busy = false; UI.toast('Payment of ' + money(r.total !== undefined ? r.total : r.payment.amount) + ' recorded.', { type: 'success', action: opts.afterSuccess ? opts.afterSuccess(r) : null }); return; }
          busy = false; submitBtn.disabled = false;
          if (r.duplicate) { api.close(); UI.toast('This payment was already recorded - nothing was added twice.', { type: 'info' }); return; }
          if (r.needsConfirm) {
            UI.confirm({ title: 'Possible duplicate payment', messageHtml: '<p>' + esc(r.error) + '</p><p>Only continue if the customer really paid this amount again.</p>', confirmText: 'Yes, record again', cancelText: 'No, cancel' })
              .then(function (yes) { if (yes) attempt(true); });
            return;
          }
          if (r.errors) UI.showErrors(form, r.errors); else UI.toast(r.error, { type: 'error' });
        }
        form.addEventListener('submit', function (e) { e.preventDefault(); attempt(false); });
      }
    });
  }

  D.billPayment = function (billId) {
    var b = K.getBill(billId);
    if (!b) return UI.toast('Bill not found.', { type: 'error' });
    if (b.remaining <= 0) return UI.toast('Bill ' + b.number + ' is already fully paid.', { type: 'info' });
    paymentModal({
      title: 'Record payment - ' + b.number, due: b.remaining,
      summaryHtml: '<div class="pay-summary"><div><span>Customer</span><strong>' + esc(b.customerName) + '</strong></div><div><span>Bill total</span><strong>' + esc(money(b.total)) + '</strong></div><div><span>Already paid</span><strong>' + esc(money(b.paid)) + '</strong></div><div class="due"><span>Balance due</span><strong>' + esc(money(b.remaining)) + '</strong></div></div>',
      submit: function (v) { return K.recordPayment({ billId: billId, amount: v.amount, date: v.date, method: v.method, note: v.note, token: v.token, confirmDuplicate: v.confirmDuplicate }); },
      afterSuccess: function (r) {
        var cust = K.getCustomer(b.customerId);
        if (!cust) return null;
        if (D.autoEmailConfirmation([{ billId: billId, amount: r.payment.amount }], { amount: r.payment.amount, date: r.payment.date, method: r.payment.method }, cust.id)) return null;
        return { label: 'Email confirmation', onClick: function () { D.emailPaymentConfirmation([{ billId: billId, amount: r.payment.amount }], { amount: r.payment.amount, date: r.payment.date, method: r.payment.method }, cust.id); } };
      }
    });
  };

  D.customerPayment = function (customerId) {
    var c = K.getCustomer(customerId);
    if (!c) return UI.toast('Customer not found.', { type: 'error' });
    var s = K.customerSummary(customerId);
    if (s.outstanding <= 0) return UI.toast(c.name + ' has nothing pending.', { type: 'info' });
    var pending = K.pendingBillsOf(customerId);
    paymentModal({
      title: 'Receive payment - ' + c.name, due: s.outstanding,
      summaryHtml: '<div class="pay-summary"><div><span>Pending bills</span><strong>' + pending.length + '</strong></div><div><span>Total billed</span><strong>' + esc(money(s.billed)) + '</strong></div><div><span>Total paid</span><strong>' + esc(money(s.paid)) + '</strong></div><div class="due"><span>Outstanding</span><strong>' + esc(money(s.outstanding)) + '</strong></div></div>' +
        '<p class="hint pay-hint">The amount is applied to the <strong>oldest bills first</strong>, like a traditional khata.</p>',
      submit: function (v) { return K.recordCustomerPayment({ customerId: customerId, amount: v.amount, date: v.date, method: v.method, note: v.note, token: v.token, confirmDuplicate: v.confirmDuplicate }); },
      afterSuccess: function (r) {
        if (!c) return null;
        var allocs = r.allocations.map(function (a) { return { billId: a.billId, amount: a.amount }; });
        if (D.autoEmailConfirmation(allocs, { amount: r.total, date: r.date, method: r.method }, c.id)) return null;
        return { label: 'Email confirmation', onClick: function () {
          D.emailPaymentConfirmation(r.allocations.map(function (a) { return { billId: a.billId, amount: a.amount }; }), { amount: r.total, date: r.date, method: r.method }, c.id);
        } };
      }
    });
  };

  /* ------------------------------------------------------------------ *
   * E-mail composer
   * ------------------------------------------------------------------ */
  function ctxFor(customer, bills, extra) {
    return Object.assign({ shop: K.getSettings(), customer: customer, bills: bills, fmt: { money: money, date: K.formatDate, qty: K.formatQty } }, extra || {});
  }

  /* ------------------------------------------------------------------ *
   * Automatic ("direct") sending - only when the admin chose Direct mode, connected a service and ticked the option
   * ------------------------------------------------------------------ */
  function autoEnabled(flag) {
    var s = K.getSettings();
    return s.emailMode === 'direct' && E.isConfigured(s) && !!s[flag];
  }
  function sendSilently(o) {
    var cust = o.customer;
    if (!cust.email) { UI.toast('Email not sent: ' + cust.name + ' has no email address saved.', { type: 'info' }); return; }
    var mail = o.mail;
    E.sendViaServer(K.getSettings(), { to: cust.email, subject: mail.subject, text: mail.text, html: mail.html }).then(function (r) {
      if (r.ok) {
        K.logEmail({ type: o.type, customerId: cust.id, billId: o.billId || '', to: cust.email, subject: mail.subject, method: 'server' });
        UI.toast('Emailed ' + o.what + ' to ' + cust.email, { type: 'success' });
      } else {
        UI.toast('Automatic email to ' + cust.name + ' failed: ' + r.error, { type: 'error', duration: 9000, action: { label: 'Review', onClick: o.retry } });
      }
    });
  }
  /** Returns true when an automatic email was started. */
  D.autoEmailBill = function (billId) {
    if (!autoEnabled('autoSendBill')) return false;
    var b = K.getBill(billId); var cust = b && K.getCustomer(b.customerId); if (!cust) return false;
    sendSilently({ customer: cust, mail: E.buildBillEmail(ctxFor(cust, [b])), type: 'bill', billId: b.id, what: 'bill ' + b.number, retry: function () { D.emailBill(billId); } });
    return true;
  };
  D.autoEmailConfirmation = function (allocations, info, customerId) {
    if (!autoEnabled('autoSendConfirmation')) return false;
    var cust = K.getCustomer(customerId); if (!cust) return false;
    var bills = allocations.map(function (a) { return K.getBill(a.billId); }).filter(Boolean); if (!bills.length) return false;
    var applied = {}; bills.forEach(function (b, i) { applied[b.number] = allocations[i].amount; });
    sendSilently({ customer: cust, mail: E.buildPaymentConfirmation(ctxFor(cust, bills, { payment: info, applied: applied })), type: 'confirmation', billId: bills.length === 1 ? bills[0].id : '', what: 'a payment confirmation', retry: function () { D.emailPaymentConfirmation(allocations, info, customerId); } });
    return true;
  };

  function composer(opts) {
    // opts: {title, mail:{subject,text}, customer, type, billId, note}
    var settings = K.getSettings();
    var configured = E.isConfigured(settings);
    var mode = settings.emailMode === 'direct' ? 'direct' : 'manual';
    var canSend = mode === 'direct' && configured;
    var cust = opts.customer;
    var last = K.emailsOf(cust.id).filter(function (e) { return e.type === opts.type; })[0];
    var body = '<form novalidate>' +
      (mode === 'manual'
        ? '<div class="callout callout-info">' + UI.icon('info') + '<div><strong>Manual mode.</strong> This opens as a ready-made draft in your own email app or Gmail and you press Send yourself. You can switch to direct sending in <a href="#/settings" data-modal-close>Settings</a>.</div></div>'
        : (configured ? '' : '<div class="callout callout-warn">' + UI.icon('alert') + '<div><strong>Direct sending is selected, but no email service is connected yet.</strong> Use a draft for now, or connect the service in <a href="#/settings" data-modal-close>Settings</a>.</div></div>')) +
      (last ? '<div class="callout callout-warn">' + UI.icon('bell') + '<div>A similar email was already ' + (last.method === 'server' ? 'sent' : 'drafted') + ' on <strong>' + esc(K.formatDateTime(last.at)) + '</strong>.</div></div>' : '') +
      '<div class="form-grid">' +
      UI.field({ label: 'To', name: 'to', type: 'email', value: cust.email, required: true, attrs: 'autocomplete="off"', placeholder: 'customer@example.com', cls: 'span-2' }) +
      (cust.email ? '' : '<label class="check span-2"><input type="checkbox" name="saveEmail" checked> Save this email address to ' + esc(cust.name) + '\'s profile</label>') +
      UI.field({ label: 'Subject', name: 'subject', value: opts.mail.subject, required: true, attrs: 'maxlength="200"', cls: 'span-2' }) +
      UI.field({ label: 'Message', name: 'text', as: 'textarea', value: opts.mail.text, rows: 14, attrs: 'maxlength="6000" class="mono-area"', cls: 'span-2' }) +
      '</div><div class="modal-actions wrap">' +
      '<button type="button" class="btn" data-modal-close>Close</button>' +
      '<button type="button" class="btn' + (canSend ? '' : ' btn-primary') + '" data-act="gmailrich" title="Copies the designed email, then opens Gmail. Click in the message and press Ctrl+V.">' + UI.icon('external') + ' Open in Gmail with design</button>' +
      '<button type="button" class="btn" data-act="preview">' + UI.icon('eye') + ' Preview</button>' +
      '<button type="button" class="btn" data-act="copyrich">' + UI.icon('copy') + ' Copy formatted</button>' +
      '<button type="button" class="btn" data-act="copy">' + UI.icon('copy') + ' Copy text</button>' +
      '<button type="button" class="btn" data-act="mailto">' + UI.icon('mail') + ' Open in email app</button>' +
      '<button type="button" class="btn" data-act="gmail">' + UI.icon('external') + ' Open in Gmail</button>' +
      (canSend ? '<button type="submit" class="btn btn-primary" data-act="send">' + UI.icon('send') + ' Send email</button>' : '') +
      '</div></form>';
    UI.modal({
      title: opts.title, size: 'lg', body: body,
      onMount: function (dlg, api) {
        var form = dlg.querySelector('form');
        var sending = false;
        function read() {
          var v = UI.formData(form);
          var errors = {};
          var to = String(v.to || '').trim();
          if (!to) errors.to = 'Enter the customer\'s email address.';
          else if (!K.isEmail(to.toLowerCase())) errors.to = 'Enter a valid email address.';
          if (!String(v.subject || '').trim()) errors.subject = 'Subject is required.';
          if (!String(v.text || '').trim()) errors.text = 'Message cannot be empty.';
          if (Object.keys(errors).length) { UI.showErrors(form, errors); return null; }
          UI.showErrors(form, {});
          return { to: to, subject: v.subject.trim(), text: v.text, save: !!form.elements.saveEmail && form.elements.saveEmail.checked };
        }
        function maybeSaveEmail(m) {
          if (m.save && !cust.email) K.updateCustomer(cust.id, { name: cust.name, phone: cust.phone, email: m.to, address: cust.address });
        }
        function record(m, method) {
          K.logEmail({ type: opts.type, customerId: cust.id, billId: opts.billId, to: m.to, subject: m.subject, method: method });
        }
        form.addEventListener('click', function (e) {
          var btn = e.target.closest('[data-act]');
          if (!btn || btn.getAttribute('data-act') === 'send') return;
          var m = read(); if (!m && ['copy', 'preview', 'copyrich'].indexOf(btn.getAttribute('data-act')) === -1) return;
          var act = btn.getAttribute('data-act');
          var mail = { to: m ? m.to : '', subject: m ? m.subject : form.elements.subject.value, text: form.elements.text.value };
          var richHtml = (opts.mail && form.elements.text.value === opts.mail.text && opts.mail.html) ? opts.mail.html : E.textToHtml(form.elements.text.value, K.getSettings());
          if (act === 'preview') {
            UI.modal({ title: 'Email preview', size: 'lg', body: '<p class="hint">This is how the email looks when sent directly. Draft mode (email app / Gmail) can only carry plain text - use <strong>Copy formatted</strong> and paste into the email to keep this design.</p><iframe title="Email preview" sandbox="" style="width:100%;height:60vh;border:1px solid var(--border);border-radius:10px;background:#fff"></iframe><div class="modal-actions"><button class="btn btn-primary" data-modal-close>Close</button></div>', onMount: function (d) { d.querySelector('iframe').srcdoc = richHtml; } });
            return;
          }
          if (act === 'gmailrich') {
            if (!(navigator.clipboard && window.ClipboardItem)) { UI.toast('This browser cannot copy the designed email. Use Open in Gmail (plain text) instead.', { type: 'info' }); return; }
            var gm = window.open(E.gmailLink({ to: mail.to, subject: mail.subject, text: '' }), '_blank', 'noopener');
            navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([richHtml], { type: 'text/html' }), 'text/plain': new Blob([mail.text], { type: 'text/plain' }) })]).then(function () {
              maybeSaveEmail(m); record(m, 'draft');
              UI.toast('Designed email copied. In Gmail, click the message area and press Ctrl+V (phone: long-press, Paste), then Send.', { type: 'success', duration: 9000 });
            }, function () { UI.toast('Could not copy the design. Use Copy formatted, or plain text Open in Gmail.', { type: 'error' }); });
            if (!gm) UI.toast('Your browser blocked the Gmail tab - allow pop-ups for this site and try again.', { type: 'error' });
            return;
          }
          if (act === 'copyrich') {
            if (navigator.clipboard && window.ClipboardItem) {
              navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([richHtml], { type: 'text/html' }), 'text/plain': new Blob([mail.text], { type: 'text/plain' }) })]).then(function () { UI.toast('Formatted email copied - paste it into the message body.', { type: 'success' }); }, function () { UI.toast('Could not copy the formatted email. Use Copy text instead.', { type: 'error' }); });
            } else UI.toast('This browser cannot copy formatted text. Use Copy text instead.', { type: 'info' });
            return;
          }
          if (act === 'copy') {
            var done = function () { UI.toast('Email text copied.', { type: 'success' }); };
            if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(mail.text).then(done, function () { form.elements.text.select(); UI.toast('Select the text and press Ctrl+C to copy.', { type: 'info' }); });
            else { form.elements.text.select(); document.execCommand && document.execCommand('copy'); done(); }
            return;
          }
          maybeSaveEmail(m); record(m, 'draft');
          if (act === 'mailto') window.location.href = E.mailtoLink(mail);
          else window.open(E.gmailLink(mail), '_blank', 'noopener');
          UI.toast('Draft opened. Press send in your email app to deliver it.', { type: 'info' });
        });
        form.addEventListener('submit', function (e) {
          e.preventDefault();
          if (sending || !canSend) return;
          var m = read(); if (!m) return;
          sending = true;
          var sendBtn = form.querySelector('[data-act="send"]');
          sendBtn.disabled = true; sendBtn.innerHTML = 'Sending...';
          E.sendViaServer(K.getSettings(), { to: m.to, subject: m.subject, text: m.text, html: (opts.mail && m.text === opts.mail.text && opts.mail.html) ? opts.mail.html : E.textToHtml(m.text, K.getSettings()) }).then(function (r) {
            sending = false;
            if (r.ok) {
              maybeSaveEmail(m); record(m, 'server');
              api.close();
              UI.toast('Email sent to ' + m.to, { type: 'success' });
            } else {
              sendBtn.disabled = false; sendBtn.innerHTML = UI.icon('send') + ' Send email';
              UI.toast(r.error + ' You can use "Open in email app" instead.', { type: 'error' });
            }
          });
        });
      }
    });
  }

  D.emailBill = function (billId) {
    var b = K.getBill(billId); if (!b) return;
    var cust = K.getCustomer(b.customerId); if (!cust) return UI.toast('This bill has no customer.', { type: 'error' });
    composer({ title: 'Email bill ' + b.number, mail: E.buildBillEmail(ctxFor(cust, [b])), customer: cust, type: 'bill', billId: b.id });
  };

  D.emailReminderBill = function (billId) {
    var b = K.getBill(billId); if (!b) return;
    if (b.remaining <= 0) return UI.toast('Bill ' + b.number + ' is fully paid - no reminder needed.', { type: 'info' });
    var cust = K.getCustomer(b.customerId); if (!cust) return;
    composer({ title: 'Payment reminder - ' + b.number, mail: E.buildReminder(ctxFor(cust, [b])), customer: cust, type: 'reminder', billId: b.id });
  };

  D.emailReminderCustomer = function (customerId) {
    var cust = K.getCustomer(customerId); if (!cust) return;
    var bills = K.pendingBillsOf(customerId);
    if (!bills.length) return UI.toast(cust.name + ' has no pending bills.', { type: 'info' });
    composer({ title: 'Payment reminder - ' + cust.name, mail: E.buildReminder(ctxFor(cust, bills)), customer: cust, type: 'reminder', billId: '' });
  };

  /** allocations = [{billId, amount}], info = {amount, date, method} */
  D.emailPaymentConfirmation = function (allocations, info, customerId) {
    var cust = K.getCustomer(customerId); if (!cust) return;
    var bills = allocations.map(function (a) { return K.getBill(a.billId); }).filter(Boolean);
    if (!bills.length) return;
    var applied = {};
    allocations.forEach(function (a) { var b = K.getBill(a.billId); if (b) applied[b.number] = a.amount; });
    composer({ title: 'Payment confirmation - ' + cust.name, mail: E.buildPaymentConfirmation(ctxFor(cust, bills, { payment: info, applied: applied })), customer: cust, type: 'confirmation', billId: bills.length === 1 ? bills[0].id : '' });
  };

  /** Confirmation for one already-saved payment (used from the bill page / ledger). */
  D.emailConfirmationForPayment = function (paymentId) {
    var p = K.getPayment(paymentId); if (!p) return;
    D.emailPaymentConfirmation([{ billId: p.billId, amount: p.amount }], { amount: p.amount, date: p.date, method: p.method }, p.customerId);
  };

  root.Dialogs = D;
})(window);
