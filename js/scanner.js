/*!
 * Barcode scanner.
 *
 * Three ways to enter a barcode, all feeding the same callback:
 *   1. Phone / laptop camera  - uses the browser's built-in BarcodeDetector (Chrome / Edge / Android) and
 *                               falls back to the free ZXing library (loaded on demand) for Safari / iPhone / Firefox.
 *   2. USB / Bluetooth barcode gun - these behave like a keyboard that types the digits and presses Enter,
 *                               so the "type or scan" box below the camera accepts them.
 *   3. Typing the number by hand.
 *
 * The camera needs a secure page (https:// - GitHub Pages is fine - or localhost) and the user's permission.
 * No image ever leaves the device; decoding happens in the browser.
 */
(function (root) {
  'use strict';
  var UI = root.UI, esc = UI.esc;

  var ZXING_URL = 'https://cdn.jsdelivr.net/npm/@zxing/library@0.21.3/umd/index.min.js';
  var FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'code_93', 'itf', 'codabar', 'qr_code'];
  var DEDUPE_MS = 1600;

  var zxingPromise = null;
  function loadZXing() {
    if (root.ZXing) return Promise.resolve(root.ZXing);
    if (zxingPromise) return zxingPromise;
    zxingPromise = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = ZXING_URL; s.async = true; s.crossOrigin = 'anonymous';
      s.onload = function () { root.ZXing ? resolve(root.ZXing) : reject(new Error('Scanner library did not load.')); };
      s.onerror = function () { zxingPromise = null; reject(new Error('Could not load the scanner library (check your internet connection).')); };
      document.head.appendChild(s);
    });
    return zxingPromise;
  }

  var audio = null;
  function beep() {
    try {
      var AC = root.AudioContext || root.webkitAudioContext;
      if (!AC) return;
      audio = audio || new AC();
      var o = audio.createOscillator(), g = audio.createGain();
      o.type = 'square'; o.frequency.value = 1100; g.gain.value = 0.05;
      o.connect(g); g.connect(audio.destination);
      o.start(); o.stop(audio.currentTime + 0.09);
    } catch (e) { /* sound is optional */ }
    try { if (navigator.vibrate) navigator.vibrate(60); } catch (e) { /* optional */ }
  }

  function cameraAvailable() { return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia); }

  /**
   * Scanner.open({
   *   title, hint,
   *   onScan(code, api),            // called for every NEW code (camera, gun or typed)
   *   renderList() -> html,         // optional "scanned so far" list shown under the camera
   *   onListAction(dataset, api),   // optional: clicks on [data-sa] buttons inside that list
   *   doneLabel
   * })
   * api = { setStatus(text, kind), refreshList(), pause(), resume(), close() }
   */
  function open(opts) {
    var stream = null, timer = null, reader = null, detector = null, paused = false, closed = false;
    var last = { code: '', at: 0 };
    var el = {};

    var body = '<div class="scan-wrap">' +
      '<div class="scan-view" data-scan-view><video playsinline muted autoplay></video><div class="scan-frame" aria-hidden="true"></div><div class="scan-msg" data-scan-msg>Starting camera...</div></div>' +
      '<div class="scan-status" data-scan-status role="status" aria-live="polite">' + esc(opts.hint || 'Point the camera at a barcode.') + '</div>' +
      '<form class="scan-manual" novalidate autocomplete="off"><label class="sr-only" for="scan_manual">Barcode number</label>' +
      '<input id="scan_manual" name="code" inputmode="text" autocomplete="off" placeholder="Or type / scan with a barcode gun, then press Enter"><button class="btn" type="submit">Add</button></form>' +
      '<div class="scan-list" data-scan-list></div>' +
      '<div class="modal-actions"><button type="button" class="btn btn-primary" data-modal-close>' + esc(opts.doneLabel || 'Done') + '</button></div></div>';

    var api = {
      setStatus: function (text, kind) { el.status.textContent = text; el.status.className = 'scan-status' + (kind ? ' ' + kind : ''); },
      refreshList: function () { if (opts.renderList) el.list.innerHTML = opts.renderList(); },
      pause: function () { paused = true; },
      resume: function () { paused = false; last = { code: '', at: 0 }; },
      close: function () { modal.close(); }
    };

    function handle(raw) {
      if (closed || paused) return;
      var code = String(raw || '').trim();
      if (!code) return;
      var now = Date.now();
      if (code === last.code && now - last.at < DEDUPE_MS) return;
      last = { code: code, at: now };
      beep();
      opts.onScan(code, api);
    }

    function stopCamera() {
      if (timer) { clearInterval(timer); timer = null; }
      if (reader) { try { reader.reset(); } catch (e) { /* ignore */ } reader = null; }
      if (stream) { stream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) { /* ignore */ } }); stream = null; }
      if (el.video) { try { el.video.srcObject = null; } catch (e) { /* ignore */ } }
    }

    function cameraMessage(text) { el.msg.textContent = text; el.msg.hidden = false; }

    function startCamera() {
      if (!cameraAvailable()) {
        cameraMessage('Camera is not available here. It needs a secure (https) page. You can still type the barcode or use a barcode gun below.');
        return;
      }
      var useNative = 'BarcodeDetector' in root;
      var p = useNative ? nativeStart() : zxingStart();
      p.then(function () { if (!closed) el.msg.hidden = true; }, function (err) {
        if (closed) return;
        var name = err && err.name;
        var text = name === 'NotAllowedError' || name === 'SecurityError' ? 'Camera permission was denied. Allow camera access in your browser settings, or type the barcode below.'
          : name === 'NotFoundError' || name === 'OverconstrainedError' ? 'No camera was found on this device. Type the barcode below instead.'
          : (err && err.message) ? err.message : 'Could not start the camera.';
        cameraMessage(text);
      });
    }

    function nativeStart() {
      var supported = root.BarcodeDetector.getSupportedFormats ? root.BarcodeDetector.getSupportedFormats() : Promise.resolve(FORMATS);
      return supported.then(function (list) {
        var use = FORMATS.filter(function (f) { return list.indexOf(f) !== -1; });
        detector = new root.BarcodeDetector({ formats: use.length ? use : undefined });
        return navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false });
      }).then(function (s) {
        if (closed) { s.getTracks().forEach(function (t) { t.stop(); }); return; }
        stream = s; el.video.srcObject = s;
        return el.video.play().catch(function () { /* autoplay may need a tap; the stream still works */ });
      }).then(function () {
        var busy = false;
        timer = setInterval(function () {
          if (busy || paused || closed || el.video.readyState < 2) return;
          busy = true;
          detector.detect(el.video).then(function (found) { if (found && found.length) handle(found[0].rawValue); }, function () { /* frame not ready */ }).then(function () { busy = false; });
        }, 220);
      });
    }

    function zxingStart() {
      cameraMessage('Loading scanner...');
      return loadZXing().then(function (Z) {
        if (closed) return;
        var hints = new Map();
        hints.set(Z.DecodeHintType.POSSIBLE_FORMATS, [Z.BarcodeFormat.EAN_13, Z.BarcodeFormat.EAN_8, Z.BarcodeFormat.UPC_A, Z.BarcodeFormat.UPC_E, Z.BarcodeFormat.CODE_128, Z.BarcodeFormat.CODE_39, Z.BarcodeFormat.ITF, Z.BarcodeFormat.QR_CODE]);
        hints.set(Z.DecodeHintType.TRY_HARDER, true);
        reader = new Z.BrowserMultiFormatReader(hints, 300);
        return reader.decodeFromConstraints({ video: { facingMode: { ideal: 'environment' } }, audio: false }, el.video, function (result) { if (result) handle(result.getText()); });
      });
    }

    var modal = UI.modal({
      title: opts.title || 'Scan barcode', size: 'lg', body: body,
      onClose: function () { closed = true; stopCamera(); },
      onMount: function (dlg) {
        el.video = dlg.querySelector('video'); el.msg = dlg.querySelector('[data-scan-msg]');
        el.status = dlg.querySelector('[data-scan-status]'); el.list = dlg.querySelector('[data-scan-list]');
        var form = dlg.querySelector('.scan-manual'), input = form.elements.code;
        form.addEventListener('submit', function (e) {
          e.preventDefault();
          var v = input.value.trim();
          if (!v) return;
          input.value = '';
          last = { code: '', at: 0 };   // typing the same code twice on purpose is allowed
          handle(v);
          input.focus();
        });
        el.list.addEventListener('click', function (e) {
          var b = e.target.closest('[data-sa]');
          if (b && opts.onListAction) opts.onListAction(b.dataset, api);
        });
        api.refreshList();
        startCamera();
      }
    });
    return api;
  }

  root.Scanner = { open: open, cameraAvailable: cameraAvailable };
})(window);
