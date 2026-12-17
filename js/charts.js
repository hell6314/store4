/*!
 * Tiny dependency-free SVG/HTML charts. Colours come from CSS variables, so they follow light/dark mode.
 */
(function (root) {
  'use strict';
  var esc = root.UI.esc;

  function niceScale(max) {
    if (!(max > 0)) return { max: 100, step: 25 };
    var rough = max / 4;
    var pow = Math.pow(10, Math.floor(Math.log10(rough)));
    var f = rough / pow;
    var nf = f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10;
    var step = nf * pow;
    return { max: Math.ceil(max / step) * step, step: step };
  }
  function short(n) {
    if (n >= 10000000) return '₹' + +(n / 10000000).toFixed(1) + 'Cr';
    if (n >= 100000) return '₹' + +(n / 100000).toFixed(1) + 'L';
    if (n >= 1000) return '₹' + +(n / 1000).toFixed(1) + 'k';
    return '₹' + Math.round(n);
  }
  var DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  /** Grouped bars: sales vs collected per day. data = [{date:'YYYY-MM-DD', sales, collected}] */
  function dailyBars(data) {
    var Wd = 640, Ht = 280, L = 56, R = 12, T = 16, B = 44;
    var cw = Wd - L - R, ch = Ht - T - B;
    var max = 0;
    data.forEach(function (d) { max = Math.max(max, d.sales, d.collected); });
    var sc = niceScale(max);
    var out = ['<svg class="chart" viewBox="0 0 ' + Wd + ' ' + Ht + '" role="img" aria-label="Sales and money collected for the last ' + data.length + ' days" preserveAspectRatio="xMidYMid meet">'];
    for (var v = 0; v <= sc.max + 1e-9; v += sc.step) {
      var y = T + ch - (v / sc.max) * ch;
      out.push('<line class="grid" x1="' + L + '" x2="' + (Wd - R) + '" y1="' + y.toFixed(1) + '" y2="' + y.toFixed(1) + '"/>');
      out.push('<text class="axis" x="' + (L - 8) + '" y="' + (y + 4).toFixed(1) + '" text-anchor="end">' + short(v) + '</text>');
    }
    var gw = cw / data.length;
    var bw = Math.max(3, Math.min(24, gw * 0.34));
    var every = data.length > 14 ? Math.ceil(data.length / 10) : 1;
    data.forEach(function (d, i) {
      var cx = L + gw * i + gw / 2;
      var hs = (d.sales / sc.max) * ch, hc = (d.collected / sc.max) * ch;
      var p = d.date.split('-').map(Number);
      var dt = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
      var tip = DAY[dt.getUTCDay()] + ' ' + p[2] + ' ' + MON[p[1] - 1] + ' - Sales ₹' + d.sales.toLocaleString('en-IN') + ', Collected ₹' + d.collected.toLocaleString('en-IN');
      out.push('<g><title>' + esc(tip) + '</title>');
      out.push('<rect class="bar bar-sales" x="' + (cx - bw - 1.5).toFixed(1) + '" y="' + (T + ch - hs).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(hs, d.sales > 0 ? 1.5 : 0).toFixed(1) + '" rx="3"/>');
      out.push('<rect class="bar bar-collected" x="' + (cx + 1.5).toFixed(1) + '" y="' + (T + ch - hc).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(hc, d.collected > 0 ? 1.5 : 0).toFixed(1) + '" rx="3"/></g>');
      if (i % every === 0 || i === data.length - 1 && every === 1) {
        out.push('<text class="axis" x="' + cx.toFixed(1) + '" y="' + (Ht - 24) + '" text-anchor="middle">' + (data.length <= 10 ? DAY[dt.getUTCDay()] : '') + '</text>');
        out.push('<text class="axis axis-2" x="' + cx.toFixed(1) + '" y="' + (Ht - 9) + '" text-anchor="middle">' + p[2] + ' ' + MON[p[1] - 1] + '</text>');
      }
    });
    out.push('</svg>');
    return out.join('');
  }

  /** Donut: parts = [{label, value, cls}] */
  function donut(parts, centerTop, centerBottom) {
    var total = parts.reduce(function (a, p) { return a + p.value; }, 0);
    var R0 = 70, C = 2 * Math.PI * R0, size = 200;
    var out = ['<svg class="donut" viewBox="0 0 ' + size + ' ' + size + '" role="img" aria-label="' + esc(parts.map(function (p) { return p.label + ': ' + p.value; }).join(', ')) + '">'];
    out.push('<circle class="donut-track" cx="100" cy="100" r="' + R0 + '" fill="none" stroke-width="26"/>');
    if (total > 0) {
      var offset = 0;
      parts.forEach(function (p) {
        if (p.value <= 0) return;
        var len = (p.value / total) * C;
        out.push('<circle class="donut-seg ' + p.cls + '" cx="100" cy="100" r="' + R0 + '" fill="none" stroke-width="26" stroke-dasharray="' + Math.max(len - (parts.filter(function (x) { return x.value > 0; }).length > 1 ? 2 : 0), 0.5).toFixed(2) + ' ' + (C - len).toFixed(2) + '" stroke-dashoffset="' + (-offset).toFixed(2) + '" transform="rotate(-90 100 100)"><title>' + esc(p.label + ': ' + p.value) + '</title></circle>');
        offset += len;
      });
    }
    out.push('<text class="donut-num" x="100" y="102" text-anchor="middle">' + esc(centerTop) + '</text>');
    out.push('<text class="donut-sub" x="100" y="124" text-anchor="middle">' + esc(centerBottom) + '</text>');
    out.push('</svg>');
    return out.join('');
  }

  /** Horizontal bars (HTML). items = [{label, sub, value, href}] */
  function hbars(items, fmt) {
    var max = items.reduce(function (a, i) { return Math.max(a, i.value); }, 0) || 1;
    return '<ul class="hbars">' + items.map(function (i) {
      return '<li><div class="hbar-top"><a href="' + esc(i.href || '#') + '" class="hbar-label">' + esc(i.label) + '</a><span class="hbar-value">' + esc(fmt(i.value)) + '</span></div>' +
        '<div class="hbar-track"><span class="hbar-fill" style="width:' + Math.max(2, (i.value / max) * 100).toFixed(1) + '%"></span></div></li>';
    }).join('') + '</ul>';
  }

  root.Charts = { dailyBars: dailyBars, donut: donut, hbars: hbars };
})(window);
