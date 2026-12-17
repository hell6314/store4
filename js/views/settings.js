(function (root) {
  'use strict';
  var K = root.Khata, KC = root.KhataCloud, UI = root.UI, C = root.Common, E = root.KhataEmail, esc = UI.esc;

  root.Views.settings = function (el) {
    var cloud = root.App.cloud;
    function loginOnlyCard() {
      var cur = 0; try { cur = Number(localStorage.getItem('gsk.v1.idleMin')) || 0; } catch (e) { /* ignore */ }
      return '<div class="card" id="cloud"><div class="card-head"><h2>' + UI.icon('cloud') + ' Account login</h2></div>' +
        '<p>Signed in as <strong>' + esc(cloud.email) + '</strong>. The login protects access to this app. Your shop data is stored <strong>only in this browser on this device</strong> - it is not uploaded anywhere, so download a backup regularly (below).</p>' +
        '<div class="field"><label for="idlemin">Auto sign-out when idle</label><select id="idlemin">' + [[0, 'Never'], [15, 'After 15 minutes'], [30, 'After 30 minutes'], [60, 'After 1 hour']].map(function (o) { return '<option value="' + o[0] + '"' + (cur === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></div>' +
        '<div class="btn-row"><button class="btn" data-act="cloudout">Sign out</button></div>' +
        '<hr><h3>Store my data in my own Firebase database (optional)</h3><p class="hint">Want your data on every device? Create a <strong>free Firebase project of your own</strong> (steps in <code>FIREBASE_SETUP.md</code>, "Your own database"), turn on Firestore + Email/Password there, create an account with the <strong>same email and password</strong> you use here, then paste its config below. Your data then lives in <em>your</em> database - not ours.</p>' +
        '<form id="dataform" novalidate autocomplete="off"><div class="field"><label for="dbcfg">Your Firebase configuration</label><textarea id="dbcfg" name="cfg" rows="6" placeholder="const firebaseConfig = { apiKey: ..., authDomain: ..., projectId: ..., appId: ... };"></textarea><div class="field-error" data-err="cfg"></div></div><div class="form-actions"><button class="btn btn-primary" type="submit">Use my own database</button></div></form></div>';
    }
    function cloudCard() {
      if (cloud.signedIn && !cloud.on) return loginOnlyCard();
      if (cloud.on && cloud.project) {
        var cur2 = 0; try { cur2 = Number(localStorage.getItem('gsk.v1.idleMin')) || 0; } catch (e) { /* ignore */ }
        return '<div class="card" id="cloud"><div class="card-head"><h2>' + UI.icon('cloud') + ' Your own cloud database</h2></div>' +
          '<p>Signed in as <strong>' + esc(cloud.email) + '</strong>. Your data is saved in <strong>your own Firebase project (' + esc(cloud.project) + ')</strong> and shows up on every device where you sign in. The app owner cannot see it.</p>' +
          '<div class="field"><label for="idlemin">Auto sign-out when idle</label><select id="idlemin">' + [[0, 'Never'], [15, 'After 15 minutes'], [30, 'After 30 minutes'], [60, 'After 1 hour']].map(function (o) { return '<option value="' + o[0] + '"' + (cur2 === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></div>' +
          '<div class="btn-row"><button class="btn" data-act="cloudout">Sign out</button><button class="btn" data-act="owndbstop">Stop using my database (keep a copy on this device)</button></div></div>';
      }
      var head = '<div class="card" id="cloud"><div class="card-head"><h2>' + UI.icon('cloud') + ' Cloud sync (Firebase)</h2></div>';
      if (cloud.on) {
        return head + '<p>Signed in as <strong>' + esc(cloud.email) + '</strong>. Changes upload automatically and show up live on your other devices.</p>' +
          '<p class="hint">If two devices change the same record at the same moment, the last change wins. Keep Firestore sign-ups switched off once your own account exists.</p>' +
          '<div class="field"><label for="idlemin">Auto sign-out when idle (this device)</label><select id="idlemin">' + [[0, 'Never'], [15, 'After 15 minutes'], [30, 'After 30 minutes'], [60, 'After 1 hour']].map(function (o) { var cur = 0; try { cur = Number(localStorage.getItem('gsk.v1.idleMin')) || 0; } catch (e) { /* ignore */ } return '<option value="' + o[0] + '"' + (cur === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select><div class="hint">Recommended on a shared shop computer: the next person must sign in again.</div></div>' +
          '<div class="btn-row"><button class="btn" data-act="cloudout">Sign out</button>' + (KC.loginRequired() ? '' : '<button class="btn" data-act="cloudlocal">Switch back to this device only</button>') + '</div></div>';
      }
      var has = !!KC.getConfig();
      return head + '<p class="hint">Optional. Store your data in your own free Firebase project so it is shared between your phone and computer and safe if a browser is cleared. You will sign in with an email and password. Follow the steps in the README ("Cloud sync with Firebase"), then paste the <code>firebaseConfig</code> block here. It is not a secret - your data is protected by the login and the rules in <code>firestore.rules</code>.</p>' +
        '<form id="cloudform" novalidate autocomplete="off"><div class="field"><label for="fbcfg">Firebase configuration</label><textarea id="fbcfg" name="cfg" rows="7" placeholder="const firebaseConfig = {&#10;  apiKey: &quot;...&quot;,&#10;  authDomain: &quot;...&quot;,&#10;  projectId: &quot;...&quot;,&#10;  appId: &quot;...&quot;&#10;};"></textarea><div class="field-error" data-err="cfg"></div></div>' +
        '<div class="form-actions"><button class="btn btn-primary" type="submit">' + (has ? 'Save and turn on cloud sync' : 'Turn on cloud sync') + '</button></div></form></div>';
    }
    function render() {
      var s = K.getSettings(), stt = K.getState();
      var demo = K.hasDemo();
      var last = s.lastBackupAt ? K.formatDateTime(s.lastBackupAt) : 'Never';
      var staleDays = s.lastBackupAt ? K.diffDays(K.today(), s.lastBackupAt.slice(0, 10)) : null;
      el.innerHTML = C.pageHead('Settings', 'Shop details, email, backup and data') +

        (cloud.on ? '<div class="callout callout-ok big">' + UI.icon('cloud') + '<div><strong>Cloud sync is on.</strong> Your data is saved to your Firebase account (' + esc(cloud.email) + ') and appears on every device where you sign in. It is also cached on this device so the app works offline.</div></div>' :
        '<div class="callout callout-warn big">' + UI.icon('alert') + '<div><strong>Your data is stored only in this browser, on this device.</strong> It does <u>not</u> sync automatically to your phone, another computer or another browser, and it can be lost if you clear browser data or uninstall the browser. <strong>Download a backup regularly</strong> and use it to move your data to another device ' + (cloud.signedIn ? '- or <strong>connect your own Firebase database</strong> in the box just below to keep it on every device' : '- or switch on <strong>Cloud sync</strong> below') + '.</div></div>') +
        (cloud.signedIn ? cloudCard() : '') +

        '<div class="card"><div class="card-head"><h2>Shop details</h2></div><p class="hint">Shown on invoices and emails.</p><form id="shopform" novalidate autocomplete="off"><div class="form-grid">' +
        UI.field({ label: 'Shop name', name: 'shopName', value: s.shopName, required: true, attrs: 'maxlength="60"' }) +
        UI.field({ label: 'Phone', name: 'shopPhone', value: s.shopPhone, type: 'tel' }) +
        UI.field({ label: 'Shop email', name: 'shopEmail', value: s.shopEmail, type: 'email', hint: 'Customers reply to this address.' }) +
        UI.field({ label: 'GSTIN (optional)', name: 'gstin', value: s.gstin }) +
        UI.field({ label: 'Address', name: 'shopAddress', value: s.shopAddress, as: 'textarea', cls: 'span-2' }) +
        UI.field({ label: 'UPI ID', name: 'upiId', value: s.upiId, placeholder: 'yourshop@upi', hint: 'Shown in emails and on unpaid invoices.' }) +
        UI.field({ label: 'Other payment details', name: 'paymentDetails', value: s.paymentDetails, as: 'textarea', placeholder: 'Bank name, account no., IFSC...' }) +
        UI.field({ label: 'Bill number prefix', name: 'billPrefix', value: s.billPrefix, attrs: 'maxlength="8"', hint: 'Bills look like ' + s.billPrefix + '-0001' }) +
        UI.field({ label: 'Next bill number', name: 'nextBillSeq', value: String(s.nextBillSeq), attrs: 'inputmode="numeric"', hint: 'Numbers already used are skipped automatically.' }) +
        '</div><div class="form-actions"><button class="btn btn-primary" type="submit">Save settings</button></div></form></div>' +

        '<div class="card"><div class="card-head"><h2>Appearance</h2></div><div class="seg" role="radiogroup" aria-label="Theme">' + ['light:Light', 'dark:Dark', 'system:Match device'].map(function (t) { var p = t.split(':'); return '<button type="button" role="radio" class="seg-btn' + (s.theme === p[0] ? ' active' : '') + '" aria-checked="' + (s.theme === p[0]) + '" data-act="theme" data-theme="' + p[0] + '">' + p[1] + '</button>'; }).join('') + '</div></div>' +

        '<div class="card"><div class="card-head"><h2>Email notifications</h2></div>' +
        '<form id="mailform" novalidate autocomplete="off">' +
        '<fieldset class="mode-pick"><legend>How should emails be sent?</legend>' +
        '<label class="mode-opt"><input type="radio" name="emailMode" value="manual"' + (s.emailMode !== 'direct' ? ' checked' : '') + '><span><strong>Manual</strong> <span class="badge badge-neutral">no setup</span><br>The app writes the email and opens it in your own email app or Gmail. You read it and press Send yourself.</span></label>' +
        '<label class="mode-opt"><input type="radio" name="emailMode" value="direct"' + (s.emailMode === 'direct' ? ' checked' : '') + '><span><strong>Direct</strong> <span class="badge ' + (E.isConfigured(s) ? 'badge-paid">Service connected' : 'badge-partial">Needs setup below') + '</span><br>The app sends the email itself through your email service - one click, no email app needed.</span></label></fieldset>' +
        '<div id="autoopts" class="auto-opts"><p class="hint">Direct mode only - optional automatic emails (sent only when the customer has an email address saved):</p>' +
        '<label class="check"><input type="checkbox" name="autoSendBill"' + (s.autoSendBill ? ' checked' : '') + '> Email the bill to the customer automatically when I save it</label>' +
        '<label class="check"><input type="checkbox" name="autoSendConfirmation"' + (s.autoSendConfirmation ? ' checked' : '') + '> Email a payment confirmation automatically when I record a payment</label>' +
        '<p class="hint">Reminders are never automatic - you always press the reminder button yourself.</p></div>' +
        '<h3 class="sub-h">Email service (needed for Direct mode)</h3>' +
        '<p class="hint">Deploy the free service from the <code>email-backend</code> folder (Google Apps Script takes about 5 minutes) and paste its address below. Your email password / API keys stay on that service and are <u>never</u> placed in this website\'s code. These two fields are saved only in this browser (and not in backups or cloud sync).</p>' +
        '<div class="form-grid">' +
        UI.field({ label: 'Email service URL', name: 'emailEndpoint', value: s.emailEndpoint, placeholder: 'https://script.google.com/macros/s/.../exec', cls: 'span-2' }) +
        UI.field({ label: 'Access key', name: 'emailAccessKey', value: s.emailAccessKey, type: 'password', hint: 'The same ACCESS_KEY you set in the service, so strangers cannot use it.' }) +
        UI.field({ label: 'Sender name', name: 'emailFromName', value: s.emailFromName, placeholder: s.shopName }) +
        '</div><div class="form-actions"><button class="btn" type="button" data-act="testmail">Send test email</button><button class="btn btn-primary" type="submit">Save email settings</button></div></form></div>' +

        (cloud.signedIn ? '' : cloudCard()) +

        '<div class="card"><div class="card-head"><h2>Backup &amp; restore</h2></div>' +
        '<p>Last backup: <strong>' + esc(last) + '</strong>' + (staleDays !== null && staleDays > 7 ? ' <span class="badge badge-partial">' + staleDays + ' days ago</span>' : '') + (staleDays === null && stt.bills.length ? ' <span class="badge badge-unpaid">Not backed up yet</span>' : '') + '</p>' +
        '<p class="hint">' + stt.customers.length + ' customers · ' + stt.bills.length + ' bills · ' + stt.payments.length + ' payments</p>' +
        '<div class="btn-row"><button class="btn btn-primary" data-act="backup">' + UI.icon('download') + ' Download backup (JSON)</button><button class="btn" data-act="restore">' + UI.icon('upload') + ' Restore from backup</button>' +
        (K.hasRestoreSnapshot() ? '<button class="btn" data-act="undo">' + UI.icon('undo') + ' Undo last restore</button>' : '') + '<input type="file" id="restorefile" accept=".json,application/json" hidden></div>' +
        '<p class="hint">Restoring <strong>replaces</strong> everything currently in the app. Your email service settings are kept. To use the shop on another device: download a backup here, then restore it on the other device.</p>' +
        '<h3 class="sub-h">Export records (CSV, opens in Excel / Google Sheets)</h3><div class="btn-row"><button class="btn" data-act="csv" data-what="customers">Customers</button><button class="btn" data-act="csv" data-what="bills">Bills</button><button class="btn" data-act="csv" data-what="payments">Payments</button><button class="btn" data-act="csv" data-what="transactions">Transactions</button></div></div>' +

        '<div class="card"><div class="card-head"><h2>Demo data</h2></div><p class="hint">Sample customers, bills and payments so you can explore the app. Clearing removes only the demo records - anything you added yourself is kept.</p>' +
        '<div class="btn-row"><button class="btn" data-act="loaddemo"' + (demo ? ' disabled' : '') + '>Load demo data</button><button class="btn btn-danger-outline" data-act="cleardemo"' + (demo ? '' : ' disabled') + '>Clear demo data</button></div></div>' +

        '<div class="card danger-zone"><div class="card-head"><h2>Danger zone</h2></div><p class="hint">Permanently delete <strong>all</strong> customers, bills, payments, items and email history from ' + (cloud.on ? '<u>your cloud account and every device</u>' : 'this browser') + '. Shop settings are kept.</p><button class="btn btn-danger" data-act="reset">' + UI.icon('trash') + ' Delete all data</button></div>';
      bind();
    }

    function bind() {
      el.querySelector('#shopform').addEventListener('submit', function (e) {
        e.preventDefault();
        var f = UI.formData(e.target);
        var r = K.updateSettings({ shopName: f.shopName, shopPhone: f.shopPhone, shopEmail: f.shopEmail, gstin: f.gstin, shopAddress: f.shopAddress, upiId: f.upiId, paymentDetails: f.paymentDetails, billPrefix: f.billPrefix, nextBillSeq: f.nextBillSeq });
        if (!r.ok) { if (r.errors) UI.showErrors(e.target, r.errors); else UI.toast(r.error, { type: 'error' }); return; }
        UI.toast('Settings saved.', { type: 'success' });
      });
      var im = el.querySelector('#idlemin');
      if (im) im.addEventListener('change', function () { try { localStorage.setItem('gsk.v1.idleMin', im.value); } catch (e) { /* ignore */ } if (cloud.rearmIdle) cloud.rearmIdle(); UI.toast('Saved.', { type: 'success' }); });
      var df = el.querySelector('#dataform');
      if (df) df.addEventListener('submit', function (e) {
        e.preventDefault();
        var r = KC.parseConfig(df.elements.cfg.value);
        if (!r.ok) return UI.showErrors(df, { cfg: r.error });
        var login = KC.getConfig();
        if (login && (login.projectId === r.config.projectId || login.apiKey === r.config.apiKey)) return UI.showErrors(df, { cfg: 'That is the LOGIN project of this app. Paste the config of YOUR OWN, different Firebase project (the one you created for your data).' });
        UI.confirm({ title: 'Use your own database?', message: 'The app reloads and connects to your Firebase project (' + r.config.projectId + '). It signs in there with the same email and password (creating the account if needed). If it is empty, you can upload the data from this device.', confirmText: 'Connect' }).then(function (y) {
          if (!y) return;
          KC.saveDataConfig(r.config); location.reload();
        });
      });
      var cf = el.querySelector('#cloudform');
      if (cf) cf.addEventListener('submit', function (e) {
        e.preventDefault();
        var r = KC.parseConfig(cf.elements.cfg.value);
        if (!r.ok) return UI.showErrors(cf, { cfg: r.error });
        UI.confirm({ title: 'Turn on cloud sync?', message: 'The app will reload and ask you to sign in. If your cloud account is empty you can upload the data from this device.', confirmText: 'Turn on' }).then(function (y) {
          if (!y) return;
          KC.saveConfig(r.config); KC.setMode('cloud'); location.reload();
        });
      });
      var mf = el.querySelector('#mailform');
      function syncAuto() {
        var direct = mf.elements.emailMode.value === 'direct';
        el.querySelector('#autoopts').classList.toggle('disabled', !direct);
        mf.elements.autoSendBill.disabled = !direct; mf.elements.autoSendConfirmation.disabled = !direct;
      }
      mf.addEventListener('change', function (e) { if (e.target.name === 'emailMode') syncAuto(); });
      syncAuto();
      mf.addEventListener('submit', function (e) {
        e.preventDefault();
        var f = UI.formData(e.target);
        var direct = f.emailMode === 'direct';
        var r = K.updateSettings({ emailMode: direct ? 'direct' : 'manual', autoSendBill: direct && mf.elements.autoSendBill.checked, autoSendConfirmation: direct && mf.elements.autoSendConfirmation.checked,
          emailEndpoint: f.emailEndpoint, emailAccessKey: f.emailAccessKey, emailFromName: f.emailFromName });
        if (!r.ok) { if (r.errors) UI.showErrors(e.target, r.errors); else UI.toast(r.error, { type: 'error' }); return; }
        if (direct && !f.emailEndpoint) UI.toast('Direct mode saved, but add the email service URL for it to work. Until then emails open as drafts.', { type: 'info', duration: 8000 });
        else UI.toast(direct ? 'Direct sending is on.' : 'Manual mode is on - emails open as drafts.', { type: 'success' });
      });
      var file = el.querySelector('#restorefile');
      file.addEventListener('change', function () {
        var f = file.files[0]; file.value = '';
        if (!f) return;
        if (f.size > 25 * 1024 * 1024) return UI.toast('That file is too large to be a backup.', { type: 'error' });
        UI.readFileText(f).then(function (txt) {
          var obj; try { obj = JSON.parse(txt); } catch (e) { return UI.toast('This file is not valid JSON, so it cannot be a backup.', { type: 'error' }); }
          var v = K.validateBackup(obj);
          if (!v.ok) return UI.modal({ title: 'Cannot restore this file', body: '<ul class="err-list">' + v.errors.map(function (m) { return '<li>' + esc(m) + '</li>'; }).join('') + '</ul><p class="hint">Nothing was changed.</p><div class="modal-actions"><button class="btn btn-primary" data-modal-close>OK</button></div>' });
          var cur = K.getState();
          UI.confirm({
            title: 'Replace all data with this backup?',
            messageHtml: '<p>The backup contains <strong>' + v.summary.customers + ' customers, ' + v.summary.bills + ' bills and ' + v.summary.payments + ' payments</strong>' + (v.exportedAt ? ' (saved ' + esc(K.formatDateTime(v.exportedAt)) + ')' : '') + '.</p>' +
              '<p class="warn-text">This will <strong>replace</strong> the ' + cur.customers.length + ' customers, ' + cur.bills.length + ' bills and ' + cur.payments.length + ' payments currently in the app. You can undo it right after.</p>',
            confirmText: 'Replace my data', danger: true
          }).then(function (yes) {
            if (!yes) return;
            var r = K.importBackup(obj);
            if (!r.ok) return UI.toast(r.error, { type: 'error' });
            UI.toast('Backup restored.', { type: 'success', action: { label: 'Undo', onClick: function () { var u = K.undoRestore(); UI.toast(u.ok ? 'Restore undone.' : u.error, { type: u.ok ? 'success' : 'error' }); } } });
          });
        }, function (e) { UI.toast(e.message, { type: 'error' }); });
      });
    }

    C.actions(el, {
      cloudout: function () { UI.confirm({ title: 'Sign out?', message: 'You will need your email and password to open the data again. Nothing is deleted.', confirmText: 'Sign out' }).then(function (y) { if (y) cloud.signOut().then(function () { location.reload(); }); }); },
      owndbstop: function () {
        UI.confirm({ title: 'Stop using your own database?', message: 'A copy of your data is saved in this browser and the app stops talking to your database (its data there is untouched).', confirmText: 'Stop' }).then(function (y) {
          if (!y) return;
          try { new root.LocalStorageAdapter(cloud.uid).save(K.getState()); } catch (e) { return UI.toast('Could not copy the data to this browser: ' + e.message, { type: 'error' }); }
          KC.clearDataConfig(); location.reload();
        });
      },
      cloudlocal: function () {
        UI.confirm({ title: 'Switch back to this device only?', message: 'A copy of your current data is saved in this browser and cloud sync is turned off here. Your cloud data stays in Firebase untouched, and other devices keep syncing.', confirmText: 'Switch' }).then(function (y) {
          if (!y) return;
          try { new root.LocalStorageAdapter().save(K.getState()); } catch (e) { return UI.toast('Could not copy the data to this browser: ' + e.message, { type: 'error' }); }
          KC.setMode('local'); location.reload();
        });
      },
      theme: function (d) { K.updateSettings({ theme: d.theme }); },
      backup: function () {
        var b = K.exportBackup();
        UI.download('khata-backup-' + K.today() + '.json', JSON.stringify(b, null, 2), 'application/json');
        K.markBackupDone();
        UI.toast('Backup downloaded. Keep the file somewhere safe (e.g. Google Drive or WhatsApp to yourself).', { type: 'success', duration: 7000 });
      },
      restore: function () { el.querySelector('#restorefile').click(); },
      undo: function () { UI.confirm({ title: 'Undo last restore?', message: 'This puts back the data you had before the restore.', confirmText: 'Undo restore' }).then(function (y) { if (y) { var r = K.undoRestore(); UI.toast(r.ok ? 'Previous data is back.' : r.error, { type: r.ok ? 'success' : 'error' }); } }); },
      csv: function (d) { C.exportCsv(d.what, K.datasets[d.what]()); },
      loaddemo: function () { var r = K.loadDemo(); UI.toast(r.ok ? 'Demo data loaded.' : r.error, { type: r.ok ? 'success' : 'error' }); },
      cleardemo: function () {
        UI.confirm({ title: 'Clear demo data?', message: 'Only the sample customers, bills and payments are removed. Records you created yourself stay.', confirmText: 'Clear demo data', danger: true }).then(function (y) {
          if (!y) return; var r = K.clearDemo(); UI.toast(r.ok ? 'Demo data cleared.' : r.error, { type: r.ok ? 'success' : 'error' });
        });
      },
      reset: function () {
        var stt = K.getState();
        UI.modal({
          title: 'Delete ALL data?', size: 'sm',
          body: '<p class="warn-text">This permanently deletes <strong>' + stt.customers.length + ' customers, ' + stt.bills.length + ' bills and ' + stt.payments.length + ' payments</strong>. It cannot be undone.</p><p>Type <strong>DELETE</strong> to confirm.</p><form novalidate><input name="c" autocomplete="off" aria-label="Type DELETE"><div class="modal-actions"><button type="button" class="btn" data-modal-close>Cancel</button><button type="submit" class="btn btn-danger">Delete everything</button></div></form>',
          onMount: function (dlg, api) {
            dlg.querySelector('form').addEventListener('submit', function (e) {
              e.preventDefault();
              if (e.target.elements.c.value.trim() !== 'DELETE') return UI.toast('Type DELETE (in capital letters) to confirm.', { type: 'error' });
              K.resetAllData(); api.close(); UI.toast('All data deleted.', { type: 'success' }); location.hash = '#/dashboard';
            });
          }
        });
      },
      testmail: function () {
        var f = UI.formData(el.querySelector('#mailform'));
        var to = K.getSettings().shopEmail;
        if (!f.emailEndpoint) return UI.toast('Enter the email service URL first.', { type: 'error' });
        if (!to) return UI.toast('Add your shop email above and save it - the test goes to that address.', { type: 'error' });
        var r = K.updateSettings({ emailEndpoint: f.emailEndpoint, emailAccessKey: f.emailAccessKey, emailFromName: f.emailFromName });
        if (!r.ok) return UI.showErrors(el.querySelector('#mailform'), r.errors || {});
        UI.toast('Sending test email to ' + to + '...');
        E.sendViaServer(K.getSettings(), { to: to, subject: 'Test email from ' + K.getSettings().shopName, text: 'Success! Your email service is working. Bills and reminders can now be sent from the app.', html: E.textToHtml('Success! Your email service is working. Bills and reminders can now be sent from the app.', K.getSettings()) })
          .then(function (res) { UI.toast(res.ok ? 'Test email sent to ' + to + '. Check your inbox (and spam).' : res.error, { type: res.ok ? 'success' : 'error', duration: 8000 }); });
      }
    });
    render();
    return { refresh: render };
  };
})(window);
