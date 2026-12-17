/*!
 * Invoice -> PDF, with no external libraries.
 *
 * The invoice is painted on an A4-sized <canvas> (so the Rupee sign and any language, e.g. Hindi
 * customer or item names, render exactly as they do on screen), saved as JPEG and wrapped in a
 * minimal PDF file. For a text-based, selectable PDF use  Print -> "Save as PDF"  instead.
 */
(function (root) {
  'use strict';

  var W = 1240, H = 1754;                 // A4 at 150 dpi
  var M = 80;                             // page margin
  var PW = 595.28, PH = 841.89;           // A4 in PDF points
  var FONT = '"Segoe UI", Roboto, "Helvetica Neue", Arial, "Noto Sans", "Noto Sans Devanagari", sans-serif';
  var C = { ink: '#1f2933', muted: '#64748b', line: '#d7dee6', head: '#f1f5f9', brand: '#0f766e', red: '#b42318', green: '#067647', amber: '#b54708' };

  function font(size, weight) { return (weight || 400) + ' ' + size + 'px ' + FONT; }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function wrap(ctx, text, maxW) {
    var out = [];
    String(text || '').split('\n').forEach(function (para) {
      var words = para.split(/\s+/).filter(Boolean);
      if (!words.length) { out.push(''); return; }
      var line = '';
      words.forEach(function (w) {
        // break very long words character by character
        while (ctx.measureText(w).width > maxW) {
          var cut = w.length;
          while (cut > 1 && ctx.measureText(w.slice(0, cut)).width > maxW) cut--;
          if (line) { out.push(line); line = ''; }
          out.push(w.slice(0, cut));
          w = w.slice(cut);
        }
        var test = line ? line + ' ' + w : w;
        if (ctx.measureText(test).width <= maxW) line = test;
        else { out.push(line); line = w; }
      });
      if (line) out.push(line);
    });
    return out;
  }

  function newCanvas() {
    var c = document.createElement('canvas');
    c.width = W; c.height = H;
    var ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);
    ctx.textBaseline = 'alphabetic';
    return { canvas: c, ctx: ctx };
  }

  /** Paints the invoice; returns an array of canvases (one per page). */
  function paintInvoice(data) {
    var shop = data.shop, cust = data.customer, bill = data.bill, f = data.fmt;
    var pages = [];
    var cur, ctx, y;

    function text(s, x, yy, size, weight, color, align) {
      ctx.font = font(size, weight); ctx.fillStyle = color || C.ink; ctx.textAlign = align || 'left';
      ctx.fillText(s, x, yy);
    }
    function hline(yy, color, width) {
      ctx.strokeStyle = color || C.line; ctx.lineWidth = width || 2;
      ctx.beginPath(); ctx.moveTo(M, yy); ctx.lineTo(W - M, yy); ctx.stroke();
    }
    function newPage() {
      cur = newCanvas(); ctx = cur.ctx; pages.push(cur);
      if (pages.length === 1) { y = firstHeader(); }
      else {
        text(shop.shopName, M, M + 30, 28, 700, C.brand);
        text('Invoice ' + bill.number + ' (continued)', W - M, M + 30, 24, 600, C.muted, 'right');
        hline(M + 54, C.line, 2);
        y = M + 90;
      }
    }
    function ensure(h) { if (y + h > H - 150) { newPage(); return true; } return false; }

    function pill(label, color, rightX, topY) {
      ctx.font = font(22, 700);
      var w = ctx.measureText(label).width + 36;
      ctx.fillStyle = color + '1a'; roundRect(ctx, rightX - w, topY, w, 44, 22); ctx.fill();
      ctx.strokeStyle = color; ctx.lineWidth = 2; roundRect(ctx, rightX - w, topY, w, 44, 22); ctx.stroke();
      ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.fillText(label, rightX - w / 2, topY + 30);
    }

    function firstHeader() {
      var yy = M + 40;
      text(shop.shopName, M, yy, 46, 700, C.brand);
      yy += 16;
      ctx.font = font(22, 400);
      var info = [];
      if (shop.shopAddress) info = info.concat(wrap(ctx, shop.shopAddress, 600));
      var contact = [];
      if (shop.shopPhone) contact.push('Phone: ' + shop.shopPhone);
      if (shop.shopEmail) contact.push(shop.shopEmail);
      if (contact.length) info.push(contact.join('   |   '));
      if (shop.gstin) info.push('GSTIN: ' + shop.gstin);
      info.forEach(function (l) { yy += 32; text(l, M, yy, 22, 400, C.muted); });

      text('INVOICE', W - M, M + 40, 44, 700, C.ink, 'right');
      text(bill.number, W - M, M + 84, 28, 600, C.ink, 'right');
      text('Date: ' + f.date(bill.date), W - M, M + 120, 24, 400, C.muted, 'right');
      var sc = bill.status === 'paid' ? C.green : bill.status === 'partial' ? C.amber : C.red;
      pill({ paid: 'PAID', partial: 'PARTIALLY PAID', unpaid: 'UNPAID' }[bill.status], sc, W - M, M + 140);

      yy = Math.max(yy, M + 190) + 40;
      hline(yy, C.line, 2);
      yy += 50;
      text('BILLED TO', M, yy, 20, 700, C.muted);
      yy += 40;
      text(cust.name, M, yy, 32, 700, C.ink);
      var lines = [];
      if (cust.phone) lines.push('Phone: ' + cust.phone);
      if (cust.email) lines.push(cust.email);
      ctx.font = font(23, 400);
      if (cust.address) lines = lines.concat(wrap(ctx, cust.address, 700));
      lines.forEach(function (l) { yy += 34; text(l, M, yy, 23, 400, C.muted); });
      return yy + 60;
    }

    // Column right edges
    var X = { idx: M + 14, item: M + 70, qty: M + 640, rate: M + 840, amt: W - M - 14 };
    function tableHeader() {
      ctx.fillStyle = C.head; ctx.fillRect(M, y, W - 2 * M, 54);
      var ty = y + 36;
      text('#', X.idx, ty, 20, 700, C.muted);
      text('ITEM', X.item, ty, 20, 700, C.muted);
      text('QTY', X.qty, ty, 20, 700, C.muted, 'right');
      text('RATE', X.rate, ty, 20, 700, C.muted, 'right');
      text('AMOUNT', X.amt, ty, 20, 700, C.muted, 'right');
      y += 54;
    }

    newPage();
    tableHeader();
    bill.items.forEach(function (it, i) {
      ctx.font = font(24, 400);
      var lines = wrap(ctx, it.name, 520);
      var rowH = lines.length * 32 + 24;
      if (y + rowH > H - 150) { newPage(); tableHeader(); }
      var ty = y + 38;
      text(String(i + 1), X.idx, ty, 22, 400, C.muted);
      lines.forEach(function (l, k) { text(l, X.item, ty + k * 32, 24, 400, C.ink); });
      text(f.qty(it.qty), X.qty, ty, 24, 400, C.ink, 'right');
      text(f.money(it.price), X.rate, ty, 24, 400, C.ink, 'right');
      text(f.money(it.amount), X.amt, ty, 24, 600, C.ink, 'right');
      y += rowH;
      hline(y, '#e8edf2', 1.5);
    });

    // Totals
    var rows = [['Subtotal', f.money(bill.subtotal), 400, C.ink]];
    if (bill.discount > 0) {
      rows.push(['Discount' + (bill.discountType === 'percent' ? ' (' + bill.discountValue + '%)' : ''), '- ' + f.money(bill.discount), 400, C.green]);
    }
    rows.push(['Total', f.money(bill.total), 700, C.ink]);
    rows.push(['Amount paid', f.money(bill.paid), 400, C.green]);
    rows.push(['Balance due', f.money(bill.remaining), 700, bill.remaining > 0 ? C.red : C.green]);
    ensure(rows.length * 50 + 60);
    y += 40;
    var lx = W - M - 480;
    rows.forEach(function (r, i) {
      var big = r[0] === 'Total' || r[0] === 'Balance due';
      if (r[0] === 'Total') { hline2(lx, y - 28); }
      text(r[0], lx, y + 10, big ? 28 : 24, big ? 700 : 400, big ? C.ink : C.muted);
      text(r[1], W - M - 14, y + 10, big ? 30 : 24, r[2], r[3], 'right');
      y += big ? 56 : 48;
    });
    function hline2(x, yy) { ctx.strokeStyle = C.line; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, yy); ctx.lineTo(W - M, yy); ctx.stroke(); }

    // Payments
    if (data.payments && data.payments.length) {
      ensure(140);
      y += 30;
      text('PAYMENTS RECEIVED', M, y, 20, 700, C.muted);
      y += 14;
      data.payments.forEach(function (p) {
        ensure(50);
        y += 40;
        text(f.date(p.date), M, y, 23, 400, C.ink);
        text(p.method + (p.note ? ' - ' + p.note : ''), M + 260, y, 23, 400, C.muted);
        text(f.money(p.amount), W - M - 14, y, 23, 600, C.green, 'right');
      });
      y += 20;
    }

    // Notes + payment details
    var extra = [];
    if (bill.notes) extra.push(['Notes', bill.notes]);
    if (bill.remaining > 0 && (shop.upiId || shop.paymentDetails)) {
      extra.push(['Payment details', (shop.upiId ? 'UPI ID: ' + shop.upiId + (shop.paymentDetails ? '\n' : '') : '') + (shop.paymentDetails || '')]);
    }
    extra.forEach(function (e) {
      ctx.font = font(23, 400);
      var ls = wrap(ctx, e[1], W - 2 * M);
      ensure(60 + ls.length * 32);
      y += 50;
      text(e[0].toUpperCase(), M, y, 20, 700, C.muted);
      ls.forEach(function (l) { y += 32; text(l, M, y, 23, 400, C.ink); });
    });

    // Footer on every page
    pages.forEach(function (p, i) {
      ctx = p.ctx;
      hline(H - 120, C.line, 2);
      text('Thank you for shopping with us!', W / 2, H - 70, 24, 600, C.muted, 'center');
      text('Page ' + (i + 1) + ' of ' + pages.length, W - M, H - 70, 20, 400, C.muted, 'right');
      text('Generated by General Store Khata', M, H - 70, 20, 400, C.muted);
    });
    return pages.map(function (p) { return p.canvas; });
  }

  function canvasToJpeg(canvas) {
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (blob) {
        if (!blob) return reject(new Error('Could not render the invoice.'));
        blob.arrayBuffer().then(function (buf) { resolve({ bytes: new Uint8Array(buf), w: canvas.width, h: canvas.height }); }, reject);
      }, 'image/jpeg', 0.92);
    });
  }

  /** Wraps JPEG pages into a minimal, valid PDF file. */
  function buildPdf(jpegs, title) {
    var enc = new TextEncoder();
    var chunks = [], offset = 0, offsets = {};
    function push(u8) { chunks.push(u8); offset += u8.length; }
    function str(s) { push(enc.encode(s)); }
    function start(n) { offsets[n] = offset; str(n + ' 0 obj\n'); }

    push(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2D, 0x31, 0x2E, 0x34, 0x0A, 0x25, 0xE2, 0xE3, 0xCF, 0xD3, 0x0A])); // %PDF-1.4 + binary marker
    var N = jpegs.length;
    var total = 3 + 3 * N;                 // catalog, pages, info + 3 per page
    var kids = jpegs.map(function (_, i) { return (4 + 3 * i) + ' 0 R'; }).join(' ');
    start(1); str('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
    start(2); str('<< /Type /Pages /Kids [' + kids + '] /Count ' + N + ' >>\nendobj\n');
    var safeTitle = String(title || 'Invoice').replace(/[^\x20-\x7E]/g, '').replace(/[()\\]/g, '');
    start(3); str('<< /Title (' + safeTitle + ') /Producer (General Store Khata) >>\nendobj\n');
    jpegs.forEach(function (j, i) {
      var pg = 4 + 3 * i, ct = 5 + 3 * i, im = 6 + 3 * i;
      start(pg);
      str('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + PW + ' ' + PH + '] /Resources << /XObject << /Im0 ' + im + ' 0 R >> /ProcSet [/PDF /ImageC] >> /Contents ' + ct + ' 0 R >>\nendobj\n');
      var content = 'q ' + PW + ' 0 0 ' + PH + ' 0 0 cm /Im0 Do Q';
      start(ct); str('<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream\nendobj\n');
      start(im);
      str('<< /Type /XObject /Subtype /Image /Width ' + j.w + ' /Height ' + j.h + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + j.bytes.length + ' >>\nstream\n');
      push(j.bytes);
      str('\nendstream\nendobj\n');
    });
    var xref = offset;
    str('xref\n0 ' + (total + 1) + '\n0000000000 65535 f \n');
    for (var n = 1; n <= total; n++) str(String(offsets[n]).padStart(10, '0') + ' 00000 n \n');
    str('trailer\n<< /Size ' + (total + 1) + ' /Root 1 0 R /Info 3 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');
    return new Blob(chunks, { type: 'application/pdf' });
  }

  /** data = { shop, customer, bill (with paid/remaining/status), payments, fmt:{money,date,qty} } */
  function invoiceBlob(data) {
    var canvases = paintInvoice(data);
    return Promise.all(canvases.map(canvasToJpeg)).then(function (jpegs) {
      return buildPdf(jpegs, 'Invoice ' + data.bill.number);
    });
  }

  root.KhataPDF = { invoiceBlob: invoiceBlob, _paint: paintInvoice };
})(typeof self !== 'undefined' ? self : this);
