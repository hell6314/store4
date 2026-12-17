/*!
 * Email templates, sending and the "email draft" fallback.
 *
 * SECURITY MODEL (important - this is a static website):
 *  - This file contains NO API keys and never will.
 *  - Real sending is done by a tiny server you control (Google Apps Script, Cloudflare Worker, ...),
 *    see /email-backend and the README. The secret keys live there, as environment variables.
 *  - The URL of that service is typed into Settings and stored only in this browser's localStorage.
 *    It is never part of the source code that you upload to GitHub.
 *  - If no service is configured, the app opens an email DRAFT (mailto: / Gmail) instead.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.KhataEmail = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function esc(s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /*
   * ctx = {
   *   shop:     { shopName, shopPhone, shopEmail, shopAddress, upiId, paymentDetails },
   *   customer: { name, email },
   *   fmt:      { money(n), date(s) , qty(n) },
   *   bills:    [ { number, date, total, paid, remaining, status, items:[{name,qty,price,amount}], discount } ],
   *   payment:  { amount, date, method }   (payment confirmation only)
   * }
   */

  var STATUS_TEXT = { paid: 'Paid', partial: 'Partially Paid', unpaid: 'Unpaid' };

  function signature(shop) {
    var lines = ['Warm regards,', shop.shopName];
    if (shop.shopPhone) lines.push('Phone: ' + shop.shopPhone);
    if (shop.shopAddress) lines.push(shop.shopAddress);
    return lines.join('\n');
  }

  function paymentDetailsBlock(shop) {
    var lines = [];
    if (shop.upiId) lines.push('UPI ID: ' + shop.upiId);
    if (shop.paymentDetails) lines.push(shop.paymentDetails);
    lines.push('Cash payments are also welcome at the shop.');
    return 'Payment details:\n' + lines.map(function (l) { return '  ' + l; }).join('\n');
  }

  function billBlock(b, fmt) {
    var out = [
      'Bill number     : ' + b.number,
      'Bill date       : ' + fmt.date(b.date),
      'Original amount : ' + fmt.money(b.total),
      'Amount paid     : ' + fmt.money(b.paid),
      'Remaining       : ' + fmt.money(b.remaining),
      'Status          : ' + STATUS_TEXT[b.status]
    ];
    return out.join('\n');
  }

  function itemsBlock(b, fmt) {
    var lines = b.items.map(function (i, n) {
      return ' ' + (n + 1) + '. ' + i.name + ' - ' + fmt.qty(i.qty) + ' x ' + fmt.money(i.price) + ' = ' + fmt.money(i.amount);
    });
    if (b.discount > 0) lines.push('    Discount: -' + fmt.money(b.discount));
    lines.push('    Bill total: ' + fmt.money(b.total));
    return 'Items:\n' + lines.join('\n');
  }

  /* ------------------------------------------------------------------ *
   * Professional HTML layout (table based + inline styles so Gmail, Outlook and phones render it the same).
   * The plain-text version above is still produced for drafts (mailto: can only carry text).
   * ------------------------------------------------------------------ */
  var C = { brand: '#0f766e', brandDark: '#115e59', ink: '#1f2933', mute: '#667085', line: '#e4e7ec', soft: '#f4f6f8', green: '#15803d', greenBg: '#dcfce7', amber: '#b45309', amberBg: '#fef3c7', red: '#b42318', redBg: '#fee4e2' };
  var FONT = "font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;";
  var BADGE = { paid: [C.green, C.greenBg], partial: [C.amber, C.amberBg], unpaid: [C.red, C.redBg] };

  function para(text) { return '<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:' + C.ink + '">' + esc(text).replace(/\n/g, '<br>') + '</p>'; }
  function badge(status) {
    var c = BADGE[status] || BADGE.unpaid;
    return '<span style="display:inline-block;padding:3px 10px;border-radius:999px;font-size:12px;font-weight:700;color:' + c[0] + ';background:' + c[1] + '">' + esc(STATUS_TEXT[status] || status) + '</span>';
  }
  function kv(label, value, strong) {
    return '<tr><td style="padding:6px 0;font-size:13px;color:' + C.mute + '">' + esc(label) + '</td><td align="right" style="padding:6px 0;font-size:14px;color:' + C.ink + ';' + (strong ? 'font-weight:700' : '') + '">' + value + '</td></tr>';
  }
  function box(inner, bg, border) {
    return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 18px;border-collapse:separate;background:' + (bg || C.soft) + ';border:1px solid ' + (border || C.line) + ';border-radius:10px"><tr><td style="padding:14px 18px">' + inner + '</td></tr></table>';
  }
  function heading(t) { return '<div style="margin:22px 0 8px;font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:' + C.mute + '">' + esc(t) + '</div>'; }

  function billSummaryHtml(b, f) {
    return box('<table role="presentation" width="100%" cellpadding="0" cellspacing="0">' + kv('Bill number', '<strong>' + esc(b.number) + '</strong>') + kv('Bill date', esc(f.date(b.date))) + kv('Status', badge(b.status)) + '</table>');
  }
  function itemsHtml(b, f) {
    var th = 'padding:9px 10px;font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:' + C.mute + ';border-bottom:2px solid ' + C.line + ';';
    var rows = b.items.map(function (i) {
      var td = 'padding:10px;font-size:14px;color:' + C.ink + ';border-bottom:1px solid ' + C.line + ';';
      return '<tr><td style="' + td + '">' + esc(i.name) + '</td><td align="right" style="' + td + 'white-space:nowrap">' + esc(f.qty(i.qty)) + '</td><td align="right" style="' + td + 'white-space:nowrap">' + esc(f.money(i.price)) + '</td><td align="right" style="' + td + 'white-space:nowrap">' + esc(f.money(i.amount)) + '</td></tr>';
    }).join('');
    var foot = '';
    if (b.discount > 0) foot += '<tr><td colspan="3" align="right" style="padding:10px 10px 4px;font-size:13px;color:' + C.mute + '">Discount</td><td align="right" style="padding:10px 10px 4px;font-size:14px;color:' + C.green + '">-' + esc(f.money(b.discount)) + '</td></tr>';
    foot += '<tr><td colspan="3" align="right" style="padding:8px 10px;font-size:14px;font-weight:700;color:' + C.ink + '">Bill total</td><td align="right" style="padding:8px 10px;font-size:15px;font-weight:700;color:' + C.ink + '">' + esc(f.money(b.total)) + '</td></tr>';
    return heading('Items') + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 18px;border-collapse:collapse"><tr><td style="' + th + '">Item</td><td align="right" style="' + th + '">Qty</td><td align="right" style="' + th + '">Rate</td><td align="right" style="' + th + '">Amount</td></tr>' + rows + foot + '</table>';
  }
  /** Big "balance due" panel: green when nothing is owed. */
  function balanceHtml(rows, due, f, label) {
    var owe = due > 0;
    var inner = '<table role="presentation" width="100%" cellpadding="0" cellspacing="0">' + rows.map(function (r) { return kv(r[0], esc(r[1])); }).join('') +
      '<tr><td colspan="2" style="padding:10px 0 0"><div style="border-top:1px solid ' + (owe ? '#f5c2bd' : '#a7e3bb') + ';padding-top:10px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="font-size:14px;font-weight:700;color:' + C.ink + '">' + esc(label || (owe ? 'Balance due' : 'Balance')) + '</td><td align="right" style="font-size:22px;font-weight:800;color:' + (owe ? C.red : C.green) + '">' + esc(f.money(due)) + '</td></tr></table></div></td></tr></table>';
    return box(inner, owe ? '#fff5f4' : '#f0fdf4', owe ? '#f5c2bd' : '#a7e3bb');
  }
  function payHtml(shop) {
    var lines = [];
    if (shop.upiId) lines.push('<div style="font-size:14px;color:' + C.ink + '"><span style="color:' + C.mute + '">UPI ID:</span> <strong style="font-size:15px">' + esc(shop.upiId) + '</strong></div>');
    if (shop.paymentDetails) lines.push('<div style="font-size:14px;color:' + C.ink + ';margin-top:4px">' + esc(shop.paymentDetails).replace(/\n/g, '<br>') + '</div>');
    lines.push('<div style="font-size:13px;color:' + C.mute + ';margin-top:6px">Cash payments are also welcome at the shop.</div>');
    return heading('How to pay') + box(lines.join(''));
  }
  function signatureHtml(shop) {
    return '<p style="margin:22px 0 0;font-size:15px;line-height:1.6;color:' + C.ink + '">Warm regards,<br><strong>' + esc(shop.shopName) + '</strong>' + (shop.shopPhone ? '<br><span style="color:' + C.mute + ';font-size:14px">' + esc(shop.shopPhone) + '</span>' : '') + '</p>';
  }
  /** Outer frame: coloured header, white card, small footer. */
  function shell(o) {
    var shop = o.shop;
    var contact = [shop.shopPhone, shop.shopEmail].filter(Boolean).map(esc).join(' &nbsp;&middot;&nbsp; ');
    return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(o.title) + '</title></head>' +
      '<body style="margin:0;padding:0;background:#eef1f4;' + FONT + '">' +
      '<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">' + esc(o.preheader || '') + '</div>' +
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef1f4"><tr><td align="center" style="padding:24px 12px">' +
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:620px;' + FONT + '">' +
      '<tr><td style="background:' + C.brand + ';background-image:linear-gradient(135deg,' + C.brand + ',' + C.brandDark + ');border-radius:14px 14px 0 0;padding:22px 28px">' +
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="color:#fff"><div style="font-size:21px;font-weight:700;line-height:1.25">' + esc(shop.shopName) + '</div>' + (contact ? '<div style="font-size:12px;color:#c8f0ea;margin-top:4px">' + contact + '</div>' : '') + '</td>' +
      '<td align="right" style="vertical-align:top"><span style="display:inline-block;background:rgba(255,255,255,.18);color:#fff;font-size:11px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;padding:6px 12px;border-radius:999px">' + esc(o.kicker) + '</span></td></tr></table></td></tr>' +
      '<tr><td style="background:#fff;padding:28px;border-left:1px solid ' + C.line + ';border-right:1px solid ' + C.line + '">' + o.body + '</td></tr>' +
      '<tr><td style="background:' + C.soft + ';border:1px solid ' + C.line + ';border-top:0;border-radius:0 0 14px 14px;padding:16px 28px;text-align:center;font-size:12px;line-height:1.6;color:' + C.mute + '">' +
      (shop.shopAddress ? esc(shop.shopAddress).replace(/\n/g, '<br>') + '<br>' : '') + 'You are receiving this because you are a customer of ' + esc(shop.shopName) + '.<br>Questions? Just reply to this email.</td></tr>' +
      '</table></td></tr></table></body></html>';
  }

  /** Plain text -> the same branded frame, for emails whose text the shopkeeper edited before sending. */
  function toHtml(text, shop) {
    var paras = String(text).split(/\n{2,}/).map(function (p) { return para(p); }).join('');
    return shell({ shop: shop || { shopName: '' }, title: 'Message', kicker: 'Message', preheader: String(text).slice(0, 90), body: paras });
  }

  function finish(subject, text, html) { return { subject: subject, text: text, html: html }; }

  /** The bill itself, sent to the customer. */
  function buildBillEmail(ctx) {
    var b = ctx.bills[0], f = ctx.fmt, shop = ctx.shop;
    var intro = 'Dear ' + ctx.customer.name + ',\n\nThank you for shopping at ' + shop.shopName + '. Here are the details of your bill.';
    var closing;
    if (b.status === 'paid') closing = 'This bill has been paid in full. Thank you!';
    else if (b.status === 'partial') closing = 'A balance of ' + f.money(b.remaining) + ' is still pending on this bill. We would be grateful if you could clear it at your convenience.';
    else closing = 'The amount of ' + f.money(b.remaining) + ' is pending on this bill. We would be grateful if you could clear it at your convenience.';
    var parts = [intro, billBlock(b, f), itemsBlock(b, f), closing];
    if (b.remaining > 0) parts.push(paymentDetailsBlock(shop));
    parts.push('If you have any questions about this bill, please reply to this email or call us.');
    parts.push(signature(shop));
    var hi = 'Dear ' + ctx.customer.name + ',';
    var html = para(hi) + para('Thank you for shopping at ' + shop.shopName + '. Here are the details of your bill.') + billSummaryHtml(b, f) + itemsHtml(b, f) +
      balanceHtml([['Bill total', f.money(b.total)], ['Amount paid', f.money(b.paid)]], b.remaining, f, b.remaining > 0 ? 'Balance due' : 'Balance') +
      para(closing) + (b.remaining > 0 ? payHtml(shop) : '') + para('If you have any questions about this bill, please reply to this email or call us.') + signatureHtml(shop);
    var subj = 'Your bill ' + b.number + ' from ' + shop.shopName + (b.remaining > 0 ? ' - balance ' + f.money(b.remaining) : ' - paid');
    return finish(subj, parts.join('\n\n'), shell({ shop: shop, title: subj, kicker: 'Invoice ' + b.number, preheader: b.remaining > 0 ? 'Balance due ' + f.money(b.remaining) : 'Paid in full - thank you!', body: html }));
  }

  /**
   * Thank-you note after a payment was recorded.
   * ctx.bills = the bills the payment was applied to (current state, after the payment);
   * ctx.payment = { amount, date, method }; optional ctx.applied = { billNumber: amountAppliedToThatBill }.
   */
  function buildPaymentConfirmation(ctx) {
    var bills = ctx.bills, f = ctx.fmt, shop = ctx.shop, p = ctx.payment, applied = ctx.applied || {};
    var intro = 'Dear ' + ctx.customer.name + ',\n\nThank you! We have received your payment of ' + f.money(p.amount) + ' on ' + f.date(p.date) + ' (' + p.method + ')' +
      (bills.length === 1 ? ' against bill ' + bills[0].number + '.' : ', which has been applied to the bills below.');
    var remainingAll = 0;
    bills.forEach(function (b) { remainingAll += Math.round(b.remaining * 100); });
    remainingAll = remainingAll / 100;
    var blocks = bills.map(function (b, i) {
      var lines = [
        'Bill number       : ' + b.number,
        'Original amount   : ' + f.money(b.total)
      ];
      if (bills.length > 1 && applied[b.number] !== undefined) lines.push('This payment      : ' + f.money(applied[b.number]));
      else if (bills.length === 1) lines.push('This payment      : ' + f.money(p.amount));
      lines.push('Total paid so far : ' + f.money(b.paid));
      lines.push('Remaining balance : ' + f.money(b.remaining));
      return (bills.length > 1 ? (i + 1) + ') ' : '') + lines.map(function (l, n) { return (bills.length > 1 && n > 0 ? '   ' : '') + l; }).join('\n');
    });
    var status = remainingAll > 0
      ? (bills.length === 1 ? 'A balance of ' + f.money(remainingAll) + ' remains on this bill.' : 'A balance of ' + f.money(remainingAll) + ' remains across these bills.') + ' There is no hurry - please pay whenever it is convenient.'
      : (bills.length === 1 ? 'This bill is now fully paid.' : 'These bills are now fully paid.') + ' We appreciate your prompt payment.';
    var parts = [intro, blocks.join('\n\n'), status];
    if (remainingAll > 0) parts.push(paymentDetailsBlock(shop));
    parts.push(signature(shop));
    var ref = bills.length === 1 ? 'bill ' + bills[0].number : bills.length + ' bills';
    var hi2 = 'Dear ' + ctx.customer.name + ',';
    var big = box('<div style="text-align:center"><div style="font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:' + C.green + '">Payment received</div><div style="font-size:30px;font-weight:800;color:' + C.green + ';margin:4px 0">' + esc(f.money(p.amount)) + '</div><div style="font-size:13px;color:' + C.mute + '">' + esc(f.date(p.date)) + ' &middot; ' + esc(p.method) + '</div></div>', '#f0fdf4', '#a7e3bb');
    var perBill = bills.map(function (b) {
      var rows = [['Bill number', b.number], ['Bill total', f.money(b.total)]];
      if (bills.length > 1 && applied[b.number] !== undefined) rows.push(['This payment', f.money(applied[b.number])]);
      else if (bills.length === 1) rows.push(['This payment', f.money(p.amount)]);
      rows.push(['Total paid so far', f.money(b.paid)]);
      return balanceHtml(rows, b.remaining, f, b.remaining > 0 ? 'Balance remaining' : 'Fully paid');
    }).join('');
    var html2 = para(hi2) + para('Thank you! We have received your payment' + (bills.length === 1 ? ' against bill ' + bills[0].number + '.' : ', which has been applied to the bills below.')) + big + perBill + para(status) + (remainingAll > 0 ? payHtml(shop) : '') + signatureHtml(shop);
    var subj2 = 'Payment received - ' + ref + (remainingAll > 0 ? ' (balance ' + f.money(remainingAll) + ')' : ' (paid in full)');
    return finish(subj2, parts.join('\n\n'), shell({ shop: shop, title: subj2, kicker: 'Payment receipt', preheader: 'We received ' + f.money(p.amount) + ' - thank you!', body: html2 }));
  }

  /**
   * Reminder for one or many pending bills. The wording adapts when every bill is unpaid,
   * every bill is partially paid, or it is a mix.
   */
  function buildReminder(ctx) {
    var bills = ctx.bills, f = ctx.fmt, shop = ctx.shop;
    var totalDue = 0;
    bills.forEach(function (b) { totalDue += Math.round(b.remaining * 100); });
    totalDue = totalDue / 100;
    var allPartial = bills.every(function (b) { return b.status === 'partial'; });
    var allUnpaid = bills.every(function (b) { return b.status === 'unpaid'; });

    var intro = 'Dear ' + ctx.customer.name + ',\n\n';
    if (bills.length === 1) {
      var b0 = bills[0];
      if (allPartial) intro += 'Thank you for your recent payment towards bill ' + b0.number + '. This is a gentle reminder that a balance of ' + f.money(b0.remaining) + ' is still pending.';
      else intro += 'This is a gentle reminder that bill ' + b0.number + ' of ' + f.money(b0.total) + ' is still unpaid.';
    } else if (allPartial) {
      intro += 'Thank you for the payments you have made so far. This is a gentle reminder that the following bills are partially paid and a total of ' + f.money(totalDue) + ' is still pending.';
    } else if (allUnpaid) {
      intro += 'This is a gentle reminder that the following bills are still unpaid, with a total of ' + f.money(totalDue) + ' pending.';
    } else {
      intro += 'This is a gentle reminder that the following bills are pending (some are partially paid), with a total of ' + f.money(totalDue) + ' due.';
    }

    var blocks = bills.map(function (b, i) {
      return (bills.length > 1 ? (i + 1) + ') ' : '') + billBlock(b, f).split('\n').map(function (l, n) { return (bills.length > 1 && n > 0 ? '   ' : '') + l; }).join('\n');
    });
    var parts = [intro, blocks.join('\n\n')];
    if (bills.length > 1) parts.push('Total pending: ' + f.money(totalDue));
    parts.push(paymentDetailsBlock(shop));
    parts.push('If you have already made this payment, please ignore this message and accept our thanks. If anything looks incorrect, please let us know.');
    parts.push(signature(shop));
    var subject = bills.length === 1
      ? (allPartial ? 'Balance reminder - bill ' + bills[0].number + ' (' + f.money(bills[0].remaining) + ' pending)' : 'Payment reminder - bill ' + bills[0].number + ' (' + f.money(bills[0].remaining) + ' pending)')
      : 'Payment reminder from ' + shop.shopName + ' - ' + f.money(totalDue) + ' pending';
    var th = 'padding:9px 8px;font-size:11px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:' + C.mute + ';border-bottom:2px solid ' + C.line + ';';
    var rowsH = bills.map(function (b) {
      var td = 'padding:10px 8px;font-size:13px;color:' + C.ink + ';border-bottom:1px solid ' + C.line + ';';
      return '<tr><td style="' + td + '"><strong>' + esc(b.number) + '</strong><br><span style="color:' + C.mute + ';font-size:12px">' + esc(f.date(b.date)) + '</span></td><td align="right" style="' + td + '">' + esc(f.money(b.total)) + '</td><td align="right" style="' + td + '">' + esc(f.money(b.paid)) + '</td><td align="right" style="' + td + 'font-weight:700;color:' + C.red + '">' + esc(f.money(b.remaining)) + '</td></tr>';
    }).join('');
    var table = heading(bills.length > 1 ? 'Pending bills' : 'Bill details') + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 18px;border-collapse:collapse"><tr><td style="' + th + '">Bill</td><td align="right" style="' + th + '">Total</td><td align="right" style="' + th + '">Paid</td><td align="right" style="' + th + '">Due</td></tr>' + rowsH + '</table>';
    var due = box('<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="font-size:14px;font-weight:700;color:' + C.ink + '">Total pending</td><td align="right" style="font-size:24px;font-weight:800;color:' + C.red + '">' + esc(f.money(totalDue)) + '</td></tr></table>', '#fff5f4', '#f5c2bd');
    var introText = intro.replace(/^Dear [^\n]*,\n\n/, '');
    var html3 = para('Dear ' + ctx.customer.name + ',') + para(introText) + table + due + payHtml(shop) +
      para('If you have already made this payment, please ignore this message and accept our thanks. If anything looks incorrect, please let us know.') + signatureHtml(shop);
    return finish(subject, parts.join('\n\n'), shell({ shop: shop, title: subject, kicker: 'Payment reminder', preheader: f.money(totalDue) + ' pending - a gentle reminder', body: html3 }));
  }

  /* ----------------------------- sending ----------------------------- */

  function isConfigured(settings) { return !!(settings && settings.emailEndpoint); }

  /**
   * Sends through the user's own email service (see /email-backend).
   * The body is sent as text/plain JSON so browsers do not need a CORS pre-flight
   * (this is what makes Google Apps Script work from a static site).
   */
  function sendViaServer(settings, mail) {
    if (!isConfigured(settings)) return Promise.resolve({ ok: false, notConfigured: true, error: 'No email service is set up yet.' });
    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, 20000) : null;
    var payload = {
      to: mail.to, subject: mail.subject, text: mail.text, html: mail.html,
      fromName: settings.emailFromName || settings.shopName, replyTo: settings.shopEmail || undefined
    };
    if (settings.emailAccessKey) payload.accessKey = settings.emailAccessKey;
    return fetch(settings.emailEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
      redirect: 'follow',
      signal: controller ? controller.signal : undefined
    }).then(function (res) {
      return res.text().then(function (t) {
        var data = null;
        try { data = JSON.parse(t); } catch (e) { /* not JSON */ }
        if (res.ok && data && data.ok) return { ok: true };
        return { ok: false, error: (data && data.error) || ('The email service replied with an error (' + res.status + ').') };
      });
    }).catch(function (err) {
      return { ok: false, error: err && err.name === 'AbortError' ? 'The email service took too long to respond.' : 'Could not reach the email service. Check the URL in Settings and your internet connection.' };
    }).then(function (r) { if (timer) clearTimeout(timer); return r; });
  }

  /* ----------------------------- draft fallback ----------------------------- */

  function mailtoLink(mail) {
    return 'mailto:' + encodeURIComponent(mail.to || '') + '?subject=' + encodeURIComponent(mail.subject) + '&body=' + encodeURIComponent(mail.text);
  }
  function gmailLink(mail) {
    return 'https://mail.google.com/mail/?view=cm&fs=1&to=' + encodeURIComponent(mail.to || '') + '&su=' + encodeURIComponent(mail.subject) + '&body=' + encodeURIComponent(mail.text);
  }

  return {
    textToHtml: toHtml, buildShell: shell, buildBillEmail: buildBillEmail, buildPaymentConfirmation: buildPaymentConfirmation, buildReminder: buildReminder,
    sendViaServer: sendViaServer, isConfigured: isConfigured, mailtoLink: mailtoLink, gmailLink: gmailLink
  };
});
