/*!
 * Invoice rendering (on-screen, print) and PDF download.
 */
(function (root) {
  'use strict';
  var K = root.Khata, UI = root.UI, esc = UI.esc;

  var fmt = { money: K.formatMoney, date: K.formatDate, qty: K.formatQty };

  function data(billId) {
    var bill = K.getBill(billId);
    if (!bill) return null;
    var cust = K.getCustomer(bill.customerId) || { name: bill.customerName, phone: '', email: '', address: '' };
    return { shop: K.getSettings(), customer: cust, bill: bill, payments: K.paymentsOfBill(billId), fmt: fmt };
  }

  /** The invoice as HTML. The same markup is used for the on-screen preview and for printing. */
  function html(billId) {
    var d = data(billId);
    if (!d) return '';
    var s = d.shop, c = d.customer, b = d.bill;
    var contact = [];
    if (s.shopPhone) contact.push('Phone: ' + esc(s.shopPhone));
    if (s.shopEmail) contact.push(esc(s.shopEmail));
    var rows = b.items.map(function (it, i) {
      return '<tr><td class="n">' + (i + 1) + '</td><td>' + esc(it.name) + '</td><td class="num">' + esc(fmt.qty(it.qty)) + '</td><td class="num">' + esc(fmt.money(it.price)) + '</td><td class="num">' + esc(fmt.money(it.amount)) + '</td></tr>';
    }).join('');
    var discLabel = b.discountType === 'percent' ? 'Discount (' + esc(String(b.discountValue)) + '%)' : 'Discount';
    var pays = d.payments.length ? '<section class="inv-pays"><h4>Payments received</h4><table>' + d.payments.map(function (p) {
      return '<tr><td>' + esc(fmt.date(p.date)) + '</td><td>' + esc(p.method) + (p.note ? ' <span class="muted">- ' + esc(p.note) + '</span>' : '') + '</td><td class="num">' + esc(fmt.money(p.amount)) + '</td></tr>';
    }).join('') + '</table></section>' : '';
    var payInfo = '';
    if (b.remaining > 0 && (s.upiId || s.paymentDetails)) {
      payInfo = '<section class="inv-note"><h4>Payment details</h4><p>' + (s.upiId ? 'UPI ID: <strong>' + esc(s.upiId) + '</strong><br>' : '') + esc(s.paymentDetails).replace(/\n/g, '<br>') + '</p></section>';
    }
    var notes = b.notes ? '<section class="inv-note"><h4>Notes</h4><p>' + esc(b.notes).replace(/\n/g, '<br>') + '</p></section>' : '';
    return '<article class="invoice" aria-label="Invoice ' + esc(b.number) + '">' +
      '<header class="inv-head"><div class="inv-shop"><h2>' + esc(s.shopName) + '</h2>' +
      (s.shopAddress ? '<p>' + esc(s.shopAddress) + '</p>' : '') + (contact.length ? '<p>' + contact.join(' &nbsp;|&nbsp; ') + '</p>' : '') + (s.gstin ? '<p>GSTIN: ' + esc(s.gstin) + '</p>' : '') + '</div>' +
      '<div class="inv-meta"><h3>INVOICE</h3><p class="inv-no">' + esc(b.number) + '</p><p>Date: ' + esc(fmt.date(b.date)) + '</p><p>' + UI.statusBadge(b.status) + '</p></div></header>' +
      '<section class="inv-to"><h4>Billed to</h4><p class="inv-cust">' + esc(c.name) + '</p>' +
      (c.phone ? '<p>Phone: ' + esc(c.phone) + '</p>' : '') + (c.email ? '<p>' + esc(c.email) + '</p>' : '') + (c.address ? '<p>' + esc(c.address) + '</p>' : '') + '</section>' +
      '<table class="inv-table"><thead><tr><th class="n">#</th><th>Item</th><th class="num">Qty</th><th class="num">Rate</th><th class="num">Amount</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      '<div class="inv-totals"><dl>' +
      '<div><dt>Subtotal</dt><dd>' + esc(fmt.money(b.subtotal)) + '</dd></div>' +
      (b.discount > 0 ? '<div class="disc"><dt>' + discLabel + '</dt><dd>- ' + esc(fmt.money(b.discount)) + '</dd></div>' : '') +
      '<div class="grand"><dt>Total</dt><dd>' + esc(fmt.money(b.total)) + '</dd></div>' +
      '<div class="paid"><dt>Amount paid</dt><dd>' + esc(fmt.money(b.paid)) + '</dd></div>' +
      '<div class="due ' + (b.remaining > 0 ? 'owe' : 'clear') + '"><dt>Balance due</dt><dd>' + esc(fmt.money(b.remaining)) + '</dd></div>' +
      '</dl></div>' + pays + payInfo + notes +
      '<footer class="inv-foot">Thank you for shopping with us!</footer></article>';
  }

  function print(billId) {
    var h = html(billId);
    if (!h) return UI.toast('Bill not found.', { type: 'error' });
    UI.printHtml(h);
  }

  function pdf(billId) {
    var d = data(billId);
    if (!d) return Promise.resolve(UI.toast('Bill not found.', { type: 'error' }));
    UI.toast('Preparing PDF...');
    return root.KhataPDF.invoiceBlob(d).then(function (blob) {
      UI.download(UI.safeFilename('Invoice_' + d.bill.number + '_' + d.customer.name) + '.pdf', blob);
      UI.toast('PDF downloaded: ' + d.bill.number, { type: 'success' });
    }).catch(function (e) {
      UI.toast('Could not create the PDF: ' + (e && e.message ? e.message : 'unknown error'), { type: 'error' });
    });
  }

  root.Invoice = { data: data, html: html, print: print, pdf: pdf };
})(window);
