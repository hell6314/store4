"""Browser tests for: barcode scanning, email mode, Firebase cloud sync (with an in-memory fake SDK).
Run:  python3 tests/e2e_features.py     (needs Playwright + Chromium)"""
import asyncio, http.server, threading, os, json, sys, functools
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a, **k): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = f'http://127.0.0.1:{srv.server_address[1]}/index.html'

passed = failed = 0
def check(name, cond, extra=''):
    global passed, failed
    if cond: passed += 1; print('  ok   ' + name)
    else: failed += 1; print('  FAIL ' + name + ' ' + str(extra))

# A fake camera + BarcodeDetector. Tests push barcodes into window.__codes and the "detector" returns them.
MOCK_CAMERA = """
window.__codes = [];
window.BarcodeDetector = class { static async getSupportedFormats() { return ['ean_13', 'ean_8', 'upc_a', 'qr_code']; }
  constructor() {} async detect() { const c = window.__codes.shift(); return c ? [{ rawValue: c }] : []; } };
navigator.mediaDevices.getUserMedia = async () => {
  if (window.__denyCamera) { const e = new Error('denied'); e.name = 'NotAllowedError'; throw e; }
  const c = document.createElement('canvas'); c.width = 320; c.height = 200; const g = c.getContext('2d');
  setInterval(() => { g.fillStyle = '#777'; g.fillRect(0, 0, 320, 200); }, 80);
  window.__tracksStopped = 0; const s = c.captureStream(10);
  s.getTracks().forEach(t => { const st = t.stop.bind(t); t.stop = () => { window.__tracksStopped++; st(); }; });
  return s;
};
"""

async def scan(pg, code, wait=1900):
    await pg.evaluate('c => window.__codes.push(c)', code)
    await pg.wait_for_timeout(wait)

async def new_page(ctx, init=None):
    pg = await ctx.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
    if init: await pg.add_init_script(init)
    return pg, errs

async def test_scanner(b):
    print('\nBarcode scanner')
    ctx = await b.new_context(bypass_csp=True, viewport={'width': 1100, 'height': 900})
    pg, errs = await new_page(ctx, MOCK_CAMERA)
    await pg.goto(URL); await pg.wait_for_selector('h1')
    await pg.goto(URL + '#/items'); await pg.wait_for_selector('h1')
    check('empty item list explains scanning', 'scan product barcodes' in await pg.inner_text('#ires'))
    for name, code, price in [('Parle-G Biscuits', '8901719101304', '10'), ('Tata Salt 1 kg', '8904043901015', '28')]:
        await pg.click('.page-actions [data-act=add]')
        await pg.fill('dialog [name=name]', name); await pg.fill('dialog [name=barcode]', code); await pg.fill('dialog [name=price]', price)
        await pg.click('dialog button[type=submit]'); await pg.wait_for_selector('dialog', state='detached')
    check('2 items listed with barcodes', await pg.locator('#ires tbody tr').count() == 2 and '8901719101304' in await pg.inner_text('#ires'))
    await pg.click('.page-actions [data-act=add]'); await pg.fill('dialog [name=name]', 'Dup'); await pg.fill('dialog [name=barcode]', '8901719101304'); await pg.fill('dialog [name=price]', '5')
    await pg.click('dialog button[type=submit]')
    check('duplicate barcode rejected', 'already belongs' in await pg.inner_text('dialog [data-err=barcode]'))
    await pg.click('dialog [data-modal-close] >> nth=1')
    await pg.fill('#iq', 'salt'); await pg.wait_for_timeout(300)
    check('item search by name', await pg.locator('#ires tbody tr').count() == 1)
    await pg.fill('#iq', '89017'); await pg.wait_for_timeout(300)
    check('item search by barcode', await pg.locator('#ires tbody tr').count() == 1)

    await pg.evaluate("Khata.addCustomer({name:'Scan Customer', phone:'9811111111'})")
    await pg.goto(URL + '#/bills/new'); await pg.wait_for_selector('#bf')
    await pg.select_option('#bf_cust', index=1)
    await pg.click('[data-act=scan]'); await pg.wait_for_selector('dialog video')
    await pg.wait_for_function("document.querySelector('[data-scan-msg]').hidden === true", timeout=8000)
    check('camera started (overlay hidden)', True)
    await scan(pg, '8901719101304', 900)
    check('known barcode adds the item to the visible list', 'Parle-G Biscuits' in await pg.inner_text('.scan-list') and 'Added: Parle-G' in await pg.inner_text('[data-scan-status]'))
    await scan(pg, '8901719101304', 300)   # same code immediately again -> ignored (dedupe)
    check('same code within 1.6 s is ignored', await pg.input_value('#q0') == '1')
    await pg.wait_for_timeout(1800)        # let the 1.6 s duplicate window pass
    await scan(pg, '8901719101304', 700)   # a genuine second scan -> quantity 2
    check('scanning again adds one more (qty 2)', await pg.input_value('#q0') == '2')
    await scan(pg, '8904043901015', 900)
    check('second item appended; main form updated behind the dialog', await pg.input_value('#n1') == 'Tata Salt 1 kg' and await pg.input_value('#p1') == '28')
    await scan(pg, '5000112637922', 900)
    await pg.wait_for_selector('dialog:has-text("New item - barcode 5000112637922")')
    check('unknown barcode opens "add item" with the barcode prefilled', await pg.locator('dialog:has-text("New item - barcode") [name=barcode]').input_value() == '5000112637922')
    nm = pg.locator('dialog:has-text("New item - barcode") [name=name]')
    await nm.fill('Maggi Noodles'); await pg.locator('dialog:has-text("New item - barcode") [name=price]').fill('14')
    await pg.locator('dialog:has-text("New item - barcode") button[type=submit]').click()
    await pg.wait_for_selector('dialog:has-text("New item - barcode")', state='detached')
    lst = await pg.inner_text('.scan-list')
    check('new item saved to catalog and added to the bill list', 'Maggi Noodles' in lst and 'Total' in lst and '₹62.00' in lst, lst)   # 2x10 + 28 + 14
    await pg.click('.scan-list [data-sa=inc] >> nth=2'); await pg.click('.scan-list [data-sa=del] >> nth=1')
    check('+ and remove buttons work in the scanned list', 'Tata Salt' not in await pg.inner_text('.scan-list') and '₹48.00' in await pg.inner_text('.scan-list'), await pg.inner_text('.scan-list'))
    await pg.fill('dialog [name=code]', '8901719101304'); await pg.press('dialog [name=code]', 'Enter')
    check('typed barcode in the scanner box works', await pg.input_value('#q0') == '3')
    await pg.click('dialog >> text=Done')
    await pg.wait_for_selector('dialog', state='detached')
    check('camera tracks stopped when the scanner closes', await pg.evaluate('window.__tracksStopped') >= 1)
    check('bill total = 3x10 + 2x14', (await pg.inner_text('#s_tot')) == '₹58.00', await pg.inner_text('#s_tot'))
    check('unknown item was remembered in the catalog', await pg.evaluate("Khata.findProductByBarcode('5000112637922') && Khata.findProductByBarcode('5000112637922').price") == 14)
    # barcode gun: types digits + Enter into the page input
    await pg.fill('#bcode', '8904043901015'); await pg.press('#bcode', 'Enter')
    names = await pg.eval_on_selector_all('.item-row [data-f=name]', 'els => els.map(e => e.value)')
    check('barcode-gun input adds the item without submitting the form', 'Tata Salt 1 kg' in names and await pg.locator('#bf').count() == 1 and 'Parle' not in await pg.inner_text('h1'), names)
    await pg.fill('#bcode', '9999999999994'); await pg.press('#bcode', 'Enter')
    await pg.wait_for_selector('dialog:has-text("New item")'); await pg.click('dialog [data-modal-close] >> nth=1')
    await pg.wait_for_selector('dialog', state='detached')
    check('cancelling the unknown-barcode form adds nothing', await pg.locator('.item-row').count() == 3, await pg.locator('.item-row').count())
    await pg.click('[data-act=pick]'); await pg.wait_for_selector('.pick-item')
    check('pick-from-list shows catalog', await pg.locator('.pick-item').count() == 3)
    await pg.fill('#pp_q', 'maggi'); await pg.wait_for_timeout(300)
    await pg.click('.pick-item'); await pg.click('dialog >> text=Done'); await pg.wait_for_selector('dialog', state='detached')
    check('picking an existing item raises its quantity (Maggi 2 -> 3)', await pg.evaluate("[...document.querySelectorAll('.item-row')].some(r => r.querySelector('[data-f=name]').value === 'Maggi Noodles' && r.querySelector('[data-f=qty]').value === '3')"))
    await pg.click('#bf_paid'); await pg.fill('#bf_paid', '0')
    await pg.click('#savebtn'); await pg.wait_for_selector('.invoice')
    inv = await pg.inner_text('.invoice')
    check('saved bill contains scanned items', 'Parle-G Biscuits' in inv and 'Tata Salt 1 kg' in inv and 'Maggi Noodles' in inv)
    check('no JS errors', not errs, errs)

    print('\nScanner edge cases')
    p2, e2 = await new_page(await b.new_context(bypass_csp=True), MOCK_CAMERA + "window.__denyCamera = true;")
    await p2.goto(URL + '#/bills/new'); await p2.wait_for_selector('h1')
    await p2.evaluate("Khata.addCustomer({name:'C', phone:'9822222222'}); location.reload()"); await p2.wait_for_selector('#bf')
    await p2.click('[data-act=scan]'); await p2.wait_for_selector('[data-scan-msg]:not([hidden])')
    check('camera permission denied -> clear message', 'permission was denied' in await p2.inner_text('[data-scan-msg]'))
    await p2.fill('dialog [name=code]', '4006381333931'); await p2.press('dialog [name=code]', 'Enter')
    await p2.wait_for_selector('dialog:has-text("New item")')
    check('manual entry still works when the camera is denied', True)

    zx = """window.BarcodeDetector = undefined; delete window.BarcodeDetector;
    window.ZXing = { DecodeHintType: { POSSIBLE_FORMATS: 1, TRY_HARDER: 2 }, BarcodeFormat: { EAN_13: 1, EAN_8: 2, UPC_A: 3, UPC_E: 4, CODE_128: 5, CODE_39: 6, ITF: 7, QR_CODE: 8 },
      BrowserMultiFormatReader: class { constructor() {} decodeFromConstraints(c, v, cb) { window.__zxcb = cb; window.__zxused = true; return Promise.resolve(); } reset() { window.__zxreset = true; } } };"""
    p3, e3 = await new_page(await b.new_context(bypass_csp=True), MOCK_CAMERA + zx)
    await p3.goto(URL); await p3.wait_for_selector('h1')
    await p3.evaluate("Khata.addCustomer({name:'C', phone:'9833333333'}); Khata.addProduct({name:'Zx Item', barcode:'7622210449283', price:30}); location.hash='#/bills/new'"); await p3.wait_for_selector('#bf')
    await p3.reload(); await p3.wait_for_selector('#bf')
    await p3.click('[data-act=scan]'); await p3.wait_for_function('window.__zxused === true')
    await p3.evaluate("window.__zxcb({ getText: () => '7622210449283' })"); await p3.wait_for_timeout(300)
    check('ZXing fallback (Safari/iPhone path) adds items', 'Zx Item' in await p3.inner_text('.scan-list'))
    await p3.click('dialog >> text=Done'); await p3.wait_for_selector('dialog', state='detached')
    check('ZXing reader reset on close', await p3.evaluate('window.__zxreset === true'))
    check('no JS errors (edge cases)', not (e2 + e3), e2 + e3)
    await ctx.close()

async def test_email_modes(b):
    print('\nEmail mode: manual vs direct')
    ctx = await b.new_context(bypass_csp=True, viewport={'width': 1100, 'height': 900})
    pg, errs = await new_page(ctx)
    sent = []; mode = {'ok': True}
    async def mock(route):
        req = route.request
        if req.method == 'OPTIONS':
            return await route.fulfill(status=204, headers={'access-control-allow-origin': '*', 'access-control-allow-headers': '*'})
        sent.append(json.loads(req.post_data))
        body = {'ok': True} if mode['ok'] else {'ok': False, 'error': 'Quota exceeded'}
        await route.fulfill(status=200, content_type='application/json', headers={'access-control-allow-origin': '*'}, body=json.dumps(body))
    await pg.route('https://mail.example.test/**', mock)
    await pg.goto(URL); await pg.wait_for_selector('h1')
    await pg.evaluate("""(() => { Khata.updateSettings({shopName:'Test Store'});
      const a = Khata.addCustomer({name:'Has Email', phone:'9844444441', email:'has@example.com'}).customer;
      Khata.addCustomer({name:'No Email', phone:'9844444442'});
      Khata.createBill({customerId:a.id, date: Khata.today(), items:[{name:'Rice', qty:1, price:500}], paidNow: 100}); })()""")
    cid = await pg.evaluate("Khata.getState().customers.find(c => c.name === 'Has Email').id")
    await pg.goto(URL + '#/customers/' + cid); await pg.wait_for_selector('.profile')

    # 1. manual (default), even with a service connected
    await pg.evaluate("Khata.updateSettings({emailEndpoint:'https://mail.example.test/exec', emailAccessKey:'k-123456789012'})")
    await pg.click('.profile-actions [data-act=remind]'); await pg.wait_for_selector('dialog textarea')
    check('manual mode: no Send button even though a service is connected', await pg.locator('dialog [data-act=send]').count() == 0)
    check('manual mode: draft buttons shown and Open-in-Gmail-with-design is primary', await pg.locator('dialog [data-act=gmailrich].btn-primary').count() == 1 and await pg.locator('dialog [data-act=mailto]').count() == 1)
    await pg.press('dialog [name=subject]', 'Enter'); await pg.wait_for_timeout(300)
    check('manual mode: pressing Enter never sends', len(sent) == 0 and await pg.locator('dialog').count() == 1)
    await pg.click('dialog .modal-actions [data-modal-close]')

    # 2. direct but no service
    await pg.evaluate("Khata.updateSettings({emailMode:'direct', emailEndpoint:'', emailAccessKey:''})")
    await pg.click('.profile-actions [data-act=remind]'); await pg.wait_for_selector('dialog textarea')
    check('direct mode without a service warns and offers drafts only', 'no email service is connected' in await pg.inner_text('dialog') and await pg.locator('dialog [data-act=send]').count() == 0)
    await pg.click('dialog .modal-actions [data-modal-close]')

    # 3. direct with service
    await pg.evaluate("Khata.updateSettings({emailEndpoint:'https://mail.example.test/exec', emailAccessKey:'k-123456789012'})")
    await pg.click('.profile-actions [data-act=remind]'); await pg.wait_for_selector('dialog [data-act=send]')
    check('direct mode with a service: Send is the primary button', await pg.locator('dialog [data-act=send].btn-primary').count() == 1)
    await pg.click('dialog [data-act=send]'); await pg.wait_for_selector('dialog', state='detached')
    check('direct send posts the email', len(sent) == 1 and sent[0]['to'] == 'has@example.com')

    # 4. automatic emails are OFF unless ticked
    await pg.goto(URL + '#/bills/new'); await pg.wait_for_selector('#bf')
    await pg.select_option('#bf_cust', label='Has Email (9844444441)')
    await pg.fill('#n0', 'Dal'); await pg.fill('#p0', '120'); await pg.click('#savebtn'); await pg.wait_for_selector('.invoice')
    await pg.wait_for_timeout(500)
    check('auto-send is off by default: saving a bill sends nothing', len(sent) == 1)

    # 5. enable in the Settings screen
    await pg.goto(URL + '#/settings'); await pg.wait_for_selector('#mailform')
    check('settings shows Direct selected', await pg.locator('#mailform [name=emailMode][value=direct]').is_checked())
    await pg.check('#mailform [name=emailMode][value=manual]')
    check('auto options greyed out in manual mode', await pg.locator('#mailform [name=autoSendBill]').is_disabled())
    await pg.check('#mailform [name=emailMode][value=direct]')
    await pg.check('#mailform [name=autoSendBill]'); await pg.check('#mailform [name=autoSendConfirmation]')
    await pg.click('#mailform button[type=submit]'); await pg.wait_for_selector('.toast-success')
    st = await pg.evaluate("(({emailMode, autoSendBill, autoSendConfirmation}) => ({emailMode, autoSendBill, autoSendConfirmation}))(Khata.getSettings())")
    check('settings saved', st == {'emailMode': 'direct', 'autoSendBill': True, 'autoSendConfirmation': True}, st)

    # 6. automatic bill email
    await pg.goto(URL + '#/bills/new'); await pg.wait_for_selector('#bf')
    await pg.select_option('#bf_cust', label='Has Email (9844444441)')
    await pg.fill('#n0', 'Sugar'); await pg.fill('#p0', '46'); await pg.click('#savebtn'); await pg.wait_for_selector('.invoice')
    await pg.wait_for_function('true'); await pg.wait_for_timeout(600)
    check('auto-send: saving a bill emails it directly', len(sent) == 2 and 'INV-' in sent[-1]['subject'] and 'Sugar' in sent[-1]['text'], sent[-1:] )
    check('auto-send is recorded in the customer email history', await pg.evaluate("Khata.getState().emailLog.filter(e => e.method === 'server' && e.type === 'bill').length") == 1)

    # 7. automatic payment confirmation
    await pg.click('[data-act=pay]'); await pg.fill('dialog [name=amount]', '20'); await pg.click('dialog button[type=submit]')
    await pg.wait_for_selector('dialog', state='detached'); await pg.wait_for_timeout(600)
    check('auto-send: recording a payment emails a confirmation', len(sent) == 3 and 'Payment received' in sent[-1]['subject'], sent[-1:])
    check('no email toast button when it was sent automatically', await pg.locator('.toast-action').count() == 0)

    # 8. customer with no email -> clear message, nothing sent
    await pg.goto(URL + '#/bills/new'); await pg.wait_for_selector('#bf')
    await pg.select_option('#bf_cust', label='No Email (9844444442)')
    await pg.fill('#n0', 'Tea'); await pg.fill('#p0', '10'); await pg.click('#savebtn'); await pg.wait_for_selector('.invoice')
    await pg.wait_for_selector('.toast:has-text("no email address")')
    check('no email on file: tells the user, sends nothing', len(sent) == 3)

    # 9. service error -> visible error with a Review button
    mode['ok'] = False
    await pg.goto(URL + '#/bills/new'); await pg.wait_for_selector('#bf')
    await pg.select_option('#bf_cust', label='Has Email (9844444441)')
    await pg.fill('#n0', 'Oil'); await pg.fill('#p0', '100'); await pg.click('#savebtn'); await pg.wait_for_selector('.invoice')
    await pg.wait_for_selector('.toast-error:has-text("Quota exceeded")')
    check('auto-send failure is reported with a Review button; bill is still saved', await pg.locator('.toast-error .toast-action').count() == 1 and await pg.evaluate('Khata.getState().bills.length') == 5)
    await pg.click('.toast-error .toast-action'); await pg.wait_for_selector('dialog textarea')
    check('Review opens the normal composer', True)
    await pg.click('dialog .modal-actions [data-modal-close]')

    # 10. switching back to manual stops everything
    await pg.evaluate("Khata.updateSettings({emailMode:'manual'})")
    n = len(sent)
    await pg.goto(URL + '#/bills/new'); await pg.wait_for_selector('#bf')
    await pg.select_option('#bf_cust', label='Has Email (9844444441)')
    await pg.fill('#n0', 'Salt'); await pg.fill('#p0', '20'); await pg.click('#savebtn'); await pg.wait_for_selector('.invoice'); await pg.wait_for_timeout(500)
    check('manual mode: nothing is sent automatically any more', len(sent) == n)
    check('no JS errors', not errs, errs)
    await ctx.close()


FAKE_JS = open(os.path.join(ROOT, 'tests', 'fake-firebase.js')).read()
CLOUD_INIT = FAKE_JS + """
window.__KHATA_FIREBASE_SDK__ = window.FakeFirebase.makeBackend('__fakefb').sdk();
if (!localStorage.getItem('gsk.v1.mode') && !window.__noAutoCloud) {}
"""
CFG = {'apiKey': 'AIzaFAKE', 'authDomain': 'x.firebaseapp.com', 'projectId': 'x', 'appId': '1:2:web:3'}

async def test_cloud(b):
    print('Cloud (fake Firebase SDK)')
    ctx = await b.new_context(bypass_csp=True, viewport={'width': 1200, 'height': 800})
    pg, errs = await new_page(ctx, CLOUD_INIT)
    # 1. start local, make a customer, then turn cloud on from Settings
    await pg.goto(URL); await pg.wait_for_selector('h1')
    await pg.evaluate("Khata.addCustomer({name:'Local Lata', phone:'9000000001'})")
    await pg.goto(URL + '#/settings'); await pg.wait_for_selector('#mailform')
    check('settings warns about local-only storage', 'only in this browser' in await pg.inner_text('main'))
    await pg.fill('#fbcfg', 'nonsense'); await pg.click('#cloudform button[type=submit]')
    check('bad config is rejected with a message', 'missing' in (await pg.inner_text('#cloudform')).lower() or 'paste' in (await pg.inner_text('#cloudform')).lower())
    await pg.fill('#fbcfg', 'const firebaseConfig = { apiKey: "AIzaFAKE", authDomain: "x.firebaseapp.com", projectId: "x", appId: "1:2:web:3" };')
    await pg.click('#cloudform button[type=submit]')
    await pg.click('.modal .btn-primary')
    await pg.wait_for_selector('#gform')
    check('sign-in gate appears and app is hidden', await pg.is_visible('#gate') and await pg.evaluate("document.body.classList.contains('gated')"))
    # 2. wrong password / create account
    await pg.click('#gToggle'); await pg.fill('#gEmail', 'owner@shop.in'); await pg.fill('#gPass', '123')
    await pg.click('#gGo'); await pg.wait_for_selector('.gate-msg.bad:not(:empty)')
    check('weak password message', 'at least 6' in await pg.inner_text('.gate-msg'))
    await pg.fill('#gPass', 'secret123'); await pg.click('#gGo')
    await pg.wait_for_selector('.modal')
    check('offers to upload local data', 'Upload this device' in await pg.inner_text('.modal'))
    await pg.click('.modal [data-act=yes]')
    await pg.wait_for_selector('#syncChip:not([hidden])')
    await pg.wait_for_function("document.getElementById('syncChip').textContent === 'Synced'")
    check('gate closed, sync chip shows Synced', not await pg.is_visible('#gate'))
    docs = await pg.evaluate("Object.keys(JSON.parse(localStorage.getItem('__fakefb')).docs)")
    check('customer uploaded to users/<uid>/customers', any('/customers/' in d for d in docs), docs)
    check('no email service secrets uploaded', 'emailAccessKey' not in await pg.evaluate("localStorage.getItem('__fakefb')"))
    # 3. work in cloud mode: add customer -> appears in backend; reload -> still there, no login prompt
    await pg.evaluate("Khata.addCustomer({name:'Cloud Chandu', phone:'9000000002'})")
    await pg.wait_for_function("document.getElementById('syncChip').textContent === 'Synced'")
    await pg.wait_for_timeout(300)
    await pg.reload(); await pg.wait_for_selector('#syncChip:not([hidden])')
    names = await pg.evaluate("Khata.getState().customers.map(c=>c.name)")
    check('data survives reload, stays signed in', sorted(names) == ['Cloud Chandu', 'Local Lata'], names)
    await pg.goto(URL + '#/settings'); await pg.wait_for_selector('#mailform')
    check('settings shows cloud is on', 'Cloud sync is on' in await pg.inner_text('main'))
    # 4. sync failure shows a problem chip
    await pg.evaluate("window.__be = null")
    # 5. sign out -> gate; wrong password; sign in again
    await pg.click('[data-act=cloudout]'); await pg.click('.modal .btn-primary')
    await pg.wait_for_selector('#gform')
    await pg.fill('#gEmail', 'owner@shop.in'); await pg.fill('#gPass', 'wrongpass'); await pg.click('#gGo')
    await pg.wait_for_selector('.gate-msg.bad:not(:empty)')
    check('wrong password message', 'Wrong email or password' in await pg.inner_text('.gate-msg'))
    await pg.fill('#gEmail', 'owner@shop.in'); await pg.fill('#gPass', 'secret123'); await pg.click('#gGo')
    await pg.wait_for_selector('#syncChip:not([hidden])')
    n = await pg.evaluate("Khata.getState().customers.length")
    check('signing back in restores data (no upload prompt)', n == 2, n)
    # 6. switch back to this device only keeps a local copy
    await pg.goto(URL + '#/settings'); await pg.wait_for_selector('[data-act=cloudlocal]')
    await pg.click('[data-act=cloudlocal]'); await pg.click('.modal .btn-primary')
    await pg.wait_for_selector('#cloudform')
    n = await pg.evaluate("JSON.parse(localStorage.getItem('gsk.v1.data')).customers.length")
    check('local copy made when switching back', n == 2, n)
    check('no page errors', not errs, errs)
    await ctx.close()

    # Failure paths: cloud unreachable / rules deny
    ctx = await b.new_context(bypass_csp=True)
    pg, errs = await new_page(ctx, FAKE_JS + """
window.__KHATA_FIREBASE_SDK__ = (function(){ const be = window.FakeFirebase.makeBackend('__fakefb'); const s = be.sdk();
 s.onAuthStateChanged = (a, cb) => { setTimeout(() => cb({uid:'u', email:'a@b.c'}), 0); return () => {}; };
 be.setFailReads(Object.assign(new Error('x'), {code:'permission-denied'})); return s; })();
if (!localStorage.getItem('gsk.v1.mode')) { localStorage.setItem('gsk.v1.fbconfig', JSON.stringify(%s)); localStorage.setItem('gsk.v1.mode', 'cloud'); }
""" % json.dumps(CFG))
    await pg.goto(URL); await pg.wait_for_selector('#gRetry')
    check('permission-denied shows clear screen', 'security rules' in await pg.inner_text('#gate'))
    await pg.click('#gLocal'); await pg.wait_for_selector('h1:has-text("Dashboard")')
    check('"use this device only" opens the local app', await pg.evaluate("localStorage.getItem('gsk.v1.mode')") == 'local')
    await ctx.close()

async def test_required_login(b):
    print('Login required (hosted mode)')
    ctx = await b.new_context(bypass_csp=True)
    pg, errs = await new_page(ctx, FAKE_JS + """
localStorage.getItem('__fakefb2') || localStorage.setItem('__fakefb2', JSON.stringify({docs:{},users:{'shop1@x.in':{uid:'uid_77',pass:'goodpass1'}},current:null}));
window.__KHATA_FIREBASE_SDK__ = window.FakeFirebase.makeBackend('__fakefb2').sdk();
""")
    cfgjs = 'window.FIREBASE_CONFIG = %s; window.FIREBASE_REQUIRE_LOGIN = true;' % json.dumps(CFG)
    await pg.route('**/js/firebase-config.js', lambda r: r.fulfill(body=cfgjs, content_type='application/javascript'))
    await pg.goto(URL); await pg.wait_for_selector('#gform')
    check('login page is shown first, app hidden', await pg.evaluate("document.body.classList.contains('gated')"))
    check('no "use this device only" shortcut', await pg.locator('#gLocal').count() == 0)
    await pg.evaluate("localStorage.setItem('gsk.v1.mode','local')"); await pg.reload(); await pg.wait_for_selector('#gform')
    check('cannot be bypassed by switching to local mode', await pg.locator('#gform').count() == 1)
    await pg.fill('#gEmail', 'nobody@x.in'); await pg.fill('#gPass', 'whatever1'); await pg.click('#gGo')
    await pg.wait_for_selector('.gate-msg.bad:not(:empty)')
    check('unknown account is rejected', 'Wrong email or password' in await pg.inner_text('.gate-msg'))
    await pg.click('#gShow'); check('show-password toggle works', await pg.get_attribute('#gPass', 'type') == 'text')
    check('no public Create-account link', await pg.locator('#gToggle').count() == 0)
    await pg.fill('#gEmail', 'shop1@x.in'); await pg.fill('#gPass', 'goodpass1'); await pg.click('#gGo')
    await pg.wait_for_selector('#main h1')
    check('defaults to login-only: nothing stored in the Firebase database', not await pg.evaluate("Object.keys(JSON.parse(localStorage.getItem('__fakefb2')).docs).length"))
    await pg.goto(URL + '#/settings'); await pg.wait_for_selector('[data-act=cloudout]')
    check('no switch-back-to-local button in hosted mode', await pg.locator('[data-act=cloudlocal]').count() == 0)
    check('no page errors', not errs, errs)
    await ctx.close()


async def test_login_only(b):
    print('Login only (no database sync)')
    ctx = await b.new_context(bypass_csp=True)
    pg, errs = await new_page(ctx, FAKE_JS + """
localStorage.getItem('__fakefb3') || localStorage.setItem('__fakefb3', JSON.stringify({docs:{},users:{'shopA@x.in':{uid:'uid_A',pass:'goodpass1'},'shopB@x.in':{uid:'uid_B',pass:'goodpass2'}},current:null}));

window.__KHATA_FIREBASE_SDK__ = window.FakeFirebase.makeBackend('__fakefb3').sdk();
""")
    cfgjs = 'window.FIREBASE_CONFIG = %s; window.FIREBASE_REQUIRE_LOGIN = true;' % json.dumps(CFG)   # FIREBASE_SYNC left unset: must default to login-only
    await pg.route('**/js/firebase-config.js', lambda r: r.fulfill(body=cfgjs, content_type='application/javascript'))
    await pg.goto(URL); await pg.wait_for_selector('#gform')
    await pg.fill('#gEmail', 'shopA@x.in'); await pg.fill('#gPass', 'goodpass1'); await pg.click('#gGo')
    await pg.wait_for_selector('#main h1')
    await pg.evaluate("Khata.addCustomer({name:'Only Local', phone:'9000000009'})"); await pg.wait_for_timeout(500)
    docs = await pg.evaluate("Object.keys(JSON.parse(localStorage.getItem('__fakefb3')).docs)")
    check('nothing is written to the Firebase database', not docs, docs)
    keys = await pg.evaluate("Object.keys(localStorage).filter(k => k.startsWith('gsk.v1.data.u.'))")
    check('data stored locally under this login', len(keys) == 1, keys)
    check('no sync chip shown', await pg.locator('#syncChip:not([hidden])').count() == 0)
    await pg.goto(URL + '#/settings'); await pg.wait_for_selector('[data-act=cloudout]')
    txt = await pg.inner_text('main')
    check('settings explains login-only and device storage', 'stored' in txt and 'only in this browser' in txt)
    await pg.click('[data-act=cloudout]'); await pg.click('.modal .btn-primary'); await pg.wait_for_selector('#gform')
    await pg.fill('#gEmail', 'shopB@x.in'); await pg.fill('#gPass', 'goodpass2'); await pg.click('#gGo')
    await pg.wait_for_selector('#main h1')
    n = await pg.evaluate("Khata.getState().customers.length")
    check("a different login on the same browser does not see shop A's data", n == 0, n)
    check('no page errors', not errs, errs)
    await ctx.close()


TWO_PROJECTS = """
(function () {
  const s1 = window.FakeFirebase.makeBackend('__fakefbA').sdk(), s2 = window.FakeFirebase.makeBackend('__fakefbB').sdk();
  const comp = {};
  Object.keys(s1).forEach(fn => {
    comp[fn] = function () {
      const args = Array.prototype.slice.call(arguments); const f = args[0];
      if (fn === 'initializeApp') { const s = args[1] === 'data' ? s2 : s1; const app = { cfg: f, name: args[1] }; Object.defineProperty(app, '_s', { value: s }); return app; }
      const s = (f && f._s) || s1; const out = s[fn].apply(s, args);
      if (out && typeof out === 'object' && typeof out.then !== 'function' && typeof out !== 'function') Object.defineProperty(out, '_s', { value: s, configurable: true });
      return out;
    };
  });
  window.__KHATA_FIREBASE_SDK__ = comp;
})();
"""

async def test_two_projects(b):
    print('Login project + shop-owned data project')
    ctx = await b.new_context(bypass_csp=True)
    pg, errs = await new_page(ctx, FAKE_JS + "localStorage.getItem('__fakefbA') || localStorage.setItem('__fakefbA', JSON.stringify({docs:{},users:{'shop@x.in':{uid:'uid_77',pass:'goodpass1'}},current:null}));" + TWO_PROJECTS)
    cfgjs = 'window.FIREBASE_CONFIG = %s; window.FIREBASE_REQUIRE_LOGIN = true;' % json.dumps(CFG)
    await pg.route('**/js/firebase-config.js', lambda r: r.fulfill(body=cfgjs, content_type='application/javascript'))
    await pg.goto(URL); await pg.wait_for_selector('#gform')
    await pg.fill('#gEmail', 'shop@x.in'); await pg.fill('#gPass', 'goodpass1'); await pg.click('#gGo')
    await pg.wait_for_selector('#main h1')
    await pg.evaluate("Khata.addCustomer({name:'Moves To Own DB', phone:'9000000011'})")
    A = await pg.evaluate("Object.keys(JSON.parse(localStorage.getItem('__fakefbA')).docs)")
    check('login project holds no shop data', not A, A)
    await pg.goto(URL + '#/settings'); await pg.wait_for_selector('#dataform')
    await pg.fill('#dbcfg', 'const firebaseConfig = ' + json.dumps(CFG) + ';')
    await pg.click('#dataform button[type=submit]')
    check('same project as the login project is rejected', 'LOGIN project' in await pg.inner_text('#dataform'))
    check('own-database box is near the top of Settings', await pg.evaluate("document.getElementById('dataform').getBoundingClientRect().top < 900"))
    await pg.fill('#dbcfg', 'const firebaseConfig = { apiKey: "AIzaDATA", authDomain: "d.firebaseapp.com", projectId: "shop-own-db", appId: "1:9:web:9" };')
    await pg.click('#dataform button[type=submit]'); await pg.click('.modal .btn-primary')
    await pg.wait_for_selector('#uform')
    check('asks for the database password (first time)', 'Unlock your data' in await pg.inner_text('#gate'))
    await pg.fill('#uPass', 'goodpass1'); await pg.click('#uNew')
    await pg.wait_for_selector('.modal'); check('offers to upload local data', 'Upload this device' in await pg.inner_text('.modal'))
    await pg.click('.modal [data-act=yes]')
    await pg.wait_for_function("document.getElementById('syncChip').textContent === 'Synced'")
    await pg.wait_for_timeout(300)
    B = await pg.evaluate("Object.keys(JSON.parse(localStorage.getItem('__fakefbB')).docs)")
    A = await pg.evaluate("Object.keys(JSON.parse(localStorage.getItem('__fakefbA')).docs)")
    check("shop's data is stored in ITS OWN project", any('/customers/' in d for d in B), B)
    check("nothing reached the login project's database", not A, A)
    await pg.reload(); await pg.wait_for_selector('#syncChip:not([hidden])')
    names = await pg.evaluate("Khata.getState().customers.map(c => c.name)")
    check('reload: both sessions persist, data loads from own project', names == ['Moves To Own DB'], names)
    await pg.goto(URL + '#/settings'); await pg.wait_for_selector('[data-act=owndbstop]')
    check('settings shows own database card', 'your own Firebase project (shop-own-db)' in await pg.inner_text('main'))
    check('no page errors', not errs, errs)
    await ctx.close()


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        await test_scanner(b)
        await test_email_modes(b)
        await test_cloud(b)
        await test_required_login(b)
        await test_login_only(b)
        await test_two_projects(b)
        await b.close()
    print(f'\n{passed} passed, {failed} failed'); sys.exit(1 if failed else 0)
asyncio.run(main())
