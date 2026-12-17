(function (root) {
  'use strict';
  var K = root.Khata, UI = root.UI, C = root.Common, D = root.Dialogs, esc = UI.esc, money = K.formatMoney;

  /** Create (params.id undefined) or edit (params.id) a bill. */
  root.Views.billform = function (el, params) {
    var editing = params.id ? K.getBill(params.id) : null;
    if (params.id && !editing) { el.innerHTML = '<div class="card">' + UI.empty('fileText', 'Bill not found', '', '<a class="btn btn-primary" href="#/bills">All bills</a>') + '</div>'; return {}; }
    if (!K.getState().customers.length && !editing) {
      el.innerHTML = C.pageHead('Create new bill', '') + '<div class="card">' + UI.empty('users', 'Add a customer first', 'Every bill belongs to a customer so that their khata stays accurate.', '<button class="btn btn-primary" data-act="addc">Add customer</button>') + '</div>';
      C.actions(el, { addc: function () { D.customerForm(null, { onSaved: function () { location.reload(); } }); } });
      return {};
    }
    var token = K.uid('bill');
    var saving = false;
    var rows = editing ? editing.items.map(function (i) { return { name: i.name, qty: String(i.qty), price: String(i.price) }; }) : [{ name: '', qty: '1', price: '' }];
    var preCustomer = editing ? editing.customerId : (params.query && params.query.customer) || '';

    var itemNames = {};
    K.getState().bills.forEach(function (b) { b.items.forEach(function (i) { if (!b.opening) itemNames[i.name] = i.price; }); });

    function customerOptions(sel) {
      return '<option value="">- Select customer -</option>' + K.searchCustomers('').map(function (c) {
        return '<option value="' + esc(c.id) + '"' + (c.id === sel ? ' selected' : '') + '>' + esc(c.name) + ' (' + esc(c.phone) + ')</option>';
      }).join('');
    }
    var today = K.today();
    el.innerHTML = '<a class="back" href="' + (editing ? '#/bills/' + esc(editing.id) : '#/bills') + '">' + UI.icon('arrowLeft') + ' Back</a>' +
      C.pageHead(editing ? 'Edit bill ' + editing.number : 'Create new bill', editing ? 'Changes update the customer\'s khata automatically.' : 'Add items, apply a discount, and record what the customer paid.') +
      '<form id="bf" novalidate autocomplete="off"><div class="bill-layout"><div class="bill-main">' +
      '<div class="card"><div class="form-grid">' +
      '<div class="field span-2"><label for="bf_cust">Customer <span class="req">*</span></label><div class="input-row"><select id="bf_cust" name="customerId">' + customerOptions(preCustomer) + '</select><button type="button" class="btn" data-act="newcust">' + UI.icon('plus') + ' New customer</button></div><div class="field-error" data-err="customerId" role="alert"></div></div>' +
      UI.field({ label: 'Bill date', name: 'date', type: 'date', value: editing ? editing.date : today, attrs: 'max="' + today + '"', required: true }) +
      '<div class="field"><label>Bill number</label><input value="' + esc(editing ? editing.number : K.previewBillNumber()) + '" disabled aria-label="Bill number"><div class="hint">' + (editing ? 'Bill numbers never change.' : 'Assigned automatically when you save.') + '</div></div></div></div>' +
      '<div class="card"><div class="card-head"><h2>Items</h2><div class="btn-row"><button type="button" class="btn btn-sm btn-primary" data-act="scan">' + UI.icon('scan') + ' Scan barcode</button><button type="button" class="btn btn-sm" data-act="pick">' + UI.icon('package') + ' Pick from item list</button></div></div>' +
      '<div class="barcode-row">' + UI.icon('scan') + '<input id="bcode" type="text" inputmode="text" autocomplete="off" placeholder="Scan with a barcode gun, or type a barcode and press Enter" aria-label="Barcode"></div>' +
      '<div id="items"></div><div class="field-error" data-err="items" role="alert"></div>' +
      '<button type="button" class="btn btn-sm" data-act="addrow">' + UI.icon('plus') + ' Add item</button></div>' +
      '<div class="card">' + UI.field({ label: 'Notes (optional)', name: 'notes', as: 'textarea', value: editing ? editing.notes : '', attrs: 'maxlength="300"' }) + '</div>' +
      '</div><aside class="bill-side"><div class="card sticky"><h2>Summary</h2>' +
      '<div class="discount-row"><label for="bf_dv">Discount</label><div class="input-row"><input id="bf_dv" name="discountValue" inputmode="decimal" placeholder="0" value="' + esc(editing && editing.discountValue ? String(editing.discountValue) : '') + '"><select name="discountType" aria-label="Discount type"><option value="amount">₹</option><option value="percent"' + (editing && editing.discountType === 'percent' ? ' selected' : '') + '>%</option></select></div><div class="field-error" data-err="discount" role="alert"></div></div>' +
      '<dl class="sum"><div><dt>Subtotal</dt><dd id="s_sub">₹0.00</dd></div><div><dt>Discount</dt><dd id="s_disc">- ₹0.00</dd></div><div class="grand"><dt>Total</dt><dd id="s_tot">₹0.00</dd></div></dl>' +
      (editing ? '<p class="hint">Already paid on this bill: <strong>' + esc(money(editing.paid)) + '</strong></p>' :
        '<div class="paid-box"><label for="bf_paid">Amount paid now (₹)</label><input id="bf_paid" name="paidNow" inputmode="decimal" placeholder="0 = full udhar"><div class="field-error" data-err="paidNow" role="alert"></div>' +
        '<div class="quick"><button type="button" class="btn btn-sm" data-act="paidfull">Paid in full</button><button type="button" class="btn btn-sm" data-act="paidnone">All on udhar</button></div>' +
        '<label for="bf_m">Payment method</label><select id="bf_m" name="paidMethod">' + K.PAYMENT_METHODS.map(function (m) { return '<option>' + m + '</option>'; }).join('') + '</select>' +
        '<div class="bal" id="s_bal"></div></div>') +
      '<div class="form-actions"><button type="submit" class="btn btn-primary btn-lg" id="savebtn">' + UI.icon('check') + ' ' + (editing ? 'Save changes' : 'Save bill') + '</button></div></div></aside></div></form>' +
      '<datalist id="itemnames">' + Object.keys(itemNames).slice(0, 300).map(function (n) { return '<option value="' + esc(n) + '">'; }).join('') + '</datalist>';

    var form = el.querySelector('#bf');
    var itemsBox = el.querySelector('#items');

    function rowHtml(r, i) {
      return '<div class="item-row" data-i="' + i + '"><div class="field"><label class="sr-only" for="n' + i + '">Item name</label><input id="n' + i + '" data-f="name" list="itemnames" placeholder="Item name" maxlength="100" value="' + esc(r.name) + '"><div class="field-error" data-ierr="name"></div></div>' +
        '<div class="field"><label class="sr-only" for="q' + i + '">Quantity</label><input id="q' + i + '" data-f="qty" inputmode="decimal" placeholder="Qty" value="' + esc(r.qty) + '"><div class="field-error" data-ierr="qty"></div></div>' +
        '<div class="field"><label class="sr-only" for="p' + i + '">Price</label><input id="p' + i + '" data-f="price" inputmode="decimal" placeholder="Price ₹" value="' + esc(r.price) + '"><div class="field-error" data-ierr="price"></div></div>' +
        '<div class="line-amt" data-amt>₹0.00</div><button type="button" class="icon-btn" data-act="delrow" data-i="' + i + '" aria-label="Remove item" title="Remove item">' + UI.icon('trash') + '</button></div>';
    }
    function drawRows() {
      itemsBox.innerHTML = '<div class="item-head"><span>Item</span><span>Qty</span><span>Price (₹)</span><span class="r">Amount</span><span></span></div>' + rows.map(rowHtml).join('');
      recalc();
    }
    function curDisc() { var f = form.elements; return { type: f.discountType.value, value: f.discountValue.value }; }
    function recalc() {
      var d = curDisc();
      var t = K.computeTotals(rows, d.type, d.value);
      UI.$$('.item-row', itemsBox).forEach(function (row, i) { row.querySelector('[data-amt]').textContent = money(t.lines[i] ? t.lines[i].amount : 0); });
      el.querySelector('#s_sub').textContent = money(t.subtotal);
      el.querySelector('#s_disc').textContent = '- ' + money(t.discount);
      el.querySelector('#s_tot').textContent = money(t.total);
      var bal = el.querySelector('#s_bal');
      if (bal) {
        var p = K.parseNum(form.elements.paidNow.value);
        var rem = K.r2(t.total - (isFinite(p) ? p : 0));
        bal.innerHTML = t.total > 0 ? (rem > 0 ? 'Goes on udhar: <strong>' + esc(money(rem)) + '</strong>' : rem === 0 ? '<span class="ok-text">Paid in full</span>' : '<span class="owe-text">Paid more than total</span>') : '';
      }
    }
    itemsBox.addEventListener('input', function (e) {
      var row = e.target.closest('.item-row'); if (!row) return;
      rows[+row.dataset.i][e.target.dataset.f] = e.target.value;
      if (e.target.dataset.f === 'name') rows[+row.dataset.i].pid = '';
      if (e.target.dataset.f === 'name' && itemNames[e.target.value] !== undefined && !rows[+row.dataset.i].price) {
        rows[+row.dataset.i].price = String(itemNames[e.target.value]); row.querySelector('[data-f="price"]').value = rows[+row.dataset.i].price;
      }
      recalc();
    });
    form.addEventListener('input', function (e) { if (!e.target.closest('#items')) recalc(); });


    /* ---------------- barcode / item list ---------------- */
    function addFromProduct(p) {
      var i = -1, qty;
      rows.forEach(function (r, n) { if (i < 0 && r.pid === p.id) i = n; });
      if (i >= 0) {
        var q = K.parseNum(rows[i].qty);
        rows[i].qty = String((isFinite(q) ? q : 0) + 1); qty = rows[i].qty;
      } else {
        var blank = -1;
        rows.forEach(function (r, n) { if (blank < 0 && !String(r.name).trim() && !String(r.price).trim()) blank = n; });
        var row = { name: p.name, qty: '1', price: String(p.price), pid: p.id };
        if (blank >= 0) rows[blank] = row; else rows.push(row);
        qty = '1';
      }
      drawRows();
      return qty;
    }
    function scannedListHtml() {
      var d = curDisc(), t = K.computeTotals(rows, d.type, d.value);
      var filled = [];
      rows.forEach(function (r, i) { if (String(r.name).trim() || String(r.price).trim()) filled.push(i); });
      if (!filled.length) return '<p class="muted pad">Items you scan will appear here.</p>';
      return '<h3 class="scan-list-h">Items on this bill (' + filled.length + ')</h3><ul class="scan-items">' + filled.map(function (i) {
        var r = rows[i];
        return '<li><div class="si-name">' + esc(r.name || '(no name)') + '<div class="muted small">' + esc(money(K.parseNum(r.price) || 0)) + ' each</div></div>' +
          '<div class="si-qty"><button type="button" data-sa="dec" data-i="' + i + '" aria-label="Less">&minus;</button><span>' + esc(r.qty) + '</span><button type="button" data-sa="inc" data-i="' + i + '" aria-label="More">+</button></div>' +
          '<div class="si-amt">' + esc(money(t.lines[i].amount)) + '</div><button type="button" class="icon-btn" data-sa="del" data-i="' + i + '" aria-label="Remove ' + esc(r.name) + '">' + UI.icon('trash') + '</button></li>';
      }).join('') + '</ul><div class="scan-total"><span>Total' + (t.discount > 0 ? ' (after discount)' : '') + '</span><strong>' + esc(money(t.total)) + '</strong></div>';
    }
    function onCode(code, api) {
      var p = K.findProductByBarcode(code);
      if (p) {
        var q = addFromProduct(p);
        if (api) { api.setStatus('Added: ' + p.name + ' (qty ' + q + ')', 'ok'); api.refreshList(); }
        else UI.toast('Added: ' + p.name + ' (qty ' + q + ')', { type: 'success', duration: 2500 });
        return;
      }
      if (api) { api.pause(); api.setStatus('Barcode ' + code + ' is not in your item list yet - enter its name and price.', 'warn'); }
      D.productForm(null, {
        barcode: code, title: 'New item - barcode ' + code,
        onSaved: function (np) { addFromProduct(np); if (api) { api.refreshList(); api.setStatus('Saved and added: ' + np.name, 'ok'); api.resume(); } },
        onCancel: function () { if (api) api.resume(); }
      });
    }
    function onListAction(d, api) {
      var i = +d.i; if (!rows[i]) return;
      var q = K.parseNum(rows[i].qty); if (!isFinite(q)) q = 1;
      if (d.sa === 'inc') rows[i].qty = String(q + 1);
      else if (d.sa === 'dec') { if (q - 1 <= 0) rows.splice(i, 1); else rows[i].qty = String(q - 1); }
      else if (d.sa === 'del') rows.splice(i, 1);
      if (!rows.length) rows.push({ name: '', qty: '1', price: '' });
      drawRows(); api.refreshList();
    }
    el.querySelector('#bcode').addEventListener('keydown', function (e) {
      if (e.key !== 'Enter') return;
      e.preventDefault();                       // a barcode gun presses Enter - never submit the bill by accident
      var v = e.target.value.trim(); e.target.value = '';
      if (v) onCode(v, null);
    });

    C.actions(el, {
      scan: function () {
        root.Scanner.open({ title: 'Scan items for this bill', hint: 'Point the camera at an item barcode. It is added to the bill automatically - scan the same item again to add one more.', doneLabel: 'Done',
          onScan: onCode, renderList: scannedListHtml, onListAction: onListAction });
      },
      pick: function () { D.pickProduct(addFromProduct); },
      addrow: function () { rows.push({ name: '', qty: '1', price: '' }); drawRows(); var n = itemsBox.querySelectorAll('[data-f="name"]'); n[n.length - 1].focus(); },
      delrow: function (d) { if (rows.length === 1) { rows[0] = { name: '', qty: '1', price: '' }; } else rows.splice(+d.i, 1); drawRows(); },
      newcust: function () {
        D.customerForm(null, { onSaved: function (c) {
          var sel = form.elements.customerId; sel.innerHTML = customerOptions(c.id);
        } });
      },
      paidfull: function () { var t = K.computeTotals(rows, curDisc().type, curDisc().value); form.elements.paidNow.value = t.total > 0 ? String(t.total) : ''; recalc(); },
      paidnone: function () { form.elements.paidNow.value = ''; recalc(); }
    });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (saving) return;
      var f = form.elements;
      var input = { customerId: f.customerId.value, date: f.date.value, items: rows, discountType: f.discountType.value, discountValue: f.discountValue.value, notes: f.notes.value, token: token };
      if (!editing) { input.paidNow = f.paidNow.value; input.paidMethod = f.paidMethod.value; }
      UI.$$('[data-ierr]', form).forEach(function (x) { x.textContent = ''; });
      saving = true; el.querySelector('#savebtn').disabled = true;
      var r = editing ? K.updateBill(editing.id, input) : K.createBill(input);
      if (r.duplicate) { location.hash = '#/bills/' + r.bill.id; return; }
      if (!r.ok) {
        saving = false; el.querySelector('#savebtn').disabled = false;
        UI.showErrors(form, r.errors || {});
        if (r.itemErrors) {
          var rowsEls = UI.$$('.item-row', itemsBox), firstBad = null;
          r.itemErrors.forEach(function (er, i) { if (!er) return; Object.keys(er).forEach(function (k) {
            var inp = rowsEls[i].querySelector('[data-f="' + k + '"]'); inp.setAttribute('aria-invalid', 'true'); inp.parentNode.querySelector('[data-ierr="' + k + '"]').textContent = er[k]; if (!firstBad) firstBad = inp; }); });
          if (firstBad) firstBad.focus();
        }
        if (!r.errors && !r.itemErrors) UI.toast(r.error, { type: 'error' });
        return;
      }
      UI.toast(editing ? 'Bill updated.' : 'Bill ' + r.bill.number + ' saved.', { type: 'success' });
      if (!editing) D.autoEmailBill(r.bill.id);
      location.hash = '#/bills/' + r.bill.id;
    });

    drawRows();
    return { noRefresh: true };
  };
})(window);
