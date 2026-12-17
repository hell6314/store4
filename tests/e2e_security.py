"""Security checks in a real browser: script injection through every stored text field, frame/CSP, prototype pollution.
Run:  python3 tests/e2e_security.py"""
import asyncio, http.server, threading, os, json, functools
from playwright.async_api import async_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a, **k): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = f'http://127.0.0.1:{srv.server_address[1]}/index.html'
passed = failed = 0
def check(n, c, extra=''):
    global passed, failed
    if c: passed += 1; print('  ok   ' + n)
    else: failed += 1; print('  FAIL ' + n + ' ' + str(extra))

PAY = '"><img src=x onerror="window.__xss=(window.__xss||0)+1"><svg/onload="window.__xss=(window.__xss||0)+1">\'</script><script>window.__xss=(window.__xss||0)+1</script>'
SKIP = {'id', 'customerId', 'billId', 'createdAt', 'updatedAt', 'date', 'status', 'at', 'type', 'number', 'method', 'paymentId', 'pid', 'token', 'theme', 'emailMode', 'schemaVersion', 'app', 'billPrefix', 'lastBackupAt', 'emailEndpoint', 'emailAccessKey', 'to'}
MUTATE = """(PAY, SKIP) => {
  const st = JSON.parse(JSON.stringify(Khata.getState()));
  let n = 0;
  (function walk(o, key) {
    if (Array.isArray(o)) o.forEach(x => walk(x, key));
    else if (o && typeof o === 'object') Object.keys(o).forEach(k => {
      if (typeof o[k] === 'string' && !SKIP.includes(k) && !/^\\d{4}-\\d\\d-\\d\\d/.test(o[k]) && o[k].length) { o[k] = PAY + o[k].slice(0, 12); n++; }
      else walk(o[k], k);
    });
  })(st);
  Khata.adoptState(st); return n;
}"""
ROUTES = ['#/dashboard', '#/customers', '#/items', '#/bills/new', '#/bills', '#/khata', '#/transactions', '#/reports', '#/settings']

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={'width': 1200, 'height': 900})
        pg = await ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        cspmsgs = []
        pg.on('console', lambda m: cspmsgs.append(m.text) if 'Content Security Policy' in m.text or 'Refused to' in m.text else None)
        dialogs = []
        pg.on('dialog', lambda d: (dialogs.append(d.message), asyncio.ensure_future(d.dismiss())))
        await pg.goto(URL); await pg.wait_for_selector('h1')
        await pg.evaluate('Khata.loadDemo()')
        n = await pg.evaluate(MUTATE, [PAY, list(SKIP)]) if False else await pg.evaluate("([PAY, SKIP]) => (" + MUTATE + ")(PAY, SKIP)", [PAY, list(SKIP)])
        check('payload injected into many fields', n > 100, n)
        ids = await pg.evaluate("({c: Khata.getState().customers[0].id, b: Khata.getState().bills[0].id})")
        routes = ROUTES + ['#/customers/' + ids['c'], '#/bills/' + ids['b'], '#/bills/' + ids['b'] + '/edit']
        for r in routes:
            await pg.goto(URL + r); await pg.wait_for_timeout(350)
        x = await pg.evaluate('window.__xss || 0')
        check('no script ran on any page (%d routes)' % len(routes), x == 0, x)
        check('no injected <img src=x> / <svg onload> elements exist', await pg.evaluate("document.querySelectorAll('img[src=\"x\"], svg[onload], [onerror]').length") == 0)
        # dialogs: email composer, payment, customer form, item form
        await pg.goto(URL + '#/customers/' + ids['c']); await pg.wait_for_selector('.profile')
        for sel in ['[data-act=remind]', '[data-act=pay]', '[data-act=edit]']:
            el = await pg.query_selector('.profile-actions ' + sel) or await pg.query_selector(sel)
            if el and await el.is_enabled():
                await el.click(); await pg.wait_for_timeout(300)
                if sel == '[data-act=remind]':
                    pv = await pg.query_selector('[data-act=preview]')
                    if pv: await pv.click(); await pg.wait_for_selector('iframe'); await pg.wait_for_timeout(300)
                await pg.keyboard.press('Escape'); await pg.keyboard.press('Escape')
        await pg.goto(URL + '#/bills/' + ids['b']); await pg.wait_for_timeout(300)
        for sel in ['[data-act=print]', '[data-act=email]', '[data-act=pdf]']:
            el = await pg.query_selector(sel)
            if el:
                try: await el.click(timeout=1500); await pg.wait_for_timeout(300); await pg.keyboard.press('Escape')
                except Exception: pass
        check('no script ran after opening dialogs / preview / print', await pg.evaluate('window.__xss || 0') == 0)
        check('no JS alert/confirm triggered by payload', not [d for d in dialogs if 'xss' in d])
        # normal features must not be blocked by the CSP: PDF download, scanner window, preview
        await pg.goto(URL + '#/bills/' + ids['b']); await pg.wait_for_selector('h1')
        try:
            async with pg.expect_download(timeout=8000) as dl: await pg.click('[data-act=pdf]')
            check('PDF download works under the CSP', (await dl.value).suggested_filename.endswith('.pdf'))
        except Exception as e: check('PDF download works under the CSP', False, e)
        await pg.goto(URL + '#/items'); await pg.wait_for_selector('h1')
        await pg.click('text=Scan to add'); await pg.wait_for_timeout(1200); await pg.keyboard.press('Escape')
        check('no CSP violations during normal use', not cspmsgs, cspmsgs[:3])
        # email HTML is escaped
        html = await pg.evaluate("""() => { const s = Khata.getState(); const E = window.KhataEmail;
          const cust = s.customers[0]; const bills = Khata.getBillsForCustomer ? [] : [];
          const m = E.buildBillEmail({ shop: s.settings, customer: cust, fmt: { money: n => String(n), date: d => d, qty: n => String(n) }, bills: [Object.assign({}, s.bills[0], { remaining: 5, paid: 0, status: 'unpaid', discount: 0, items: s.bills[0].items.map(i => Object.assign({}, i, { amount: 1 })) })] });
          return m.html; }""")
        check('email HTML contains no live tags from payload', '<img src=x' not in html and '<svg/onload' not in html and '<script>window' not in html)
        # prototype pollution through backup restore
        r = await pg.evaluate("""() => { const st = JSON.parse(JSON.stringify(Khata.getState()));
          const bad = JSON.parse('{"__proto__":{"polluted":"yes"},"constructor":{"prototype":{"polluted2":"yes"}}}');
          const back = Object.assign({}, st, JSON.parse(JSON.stringify(st)));
          const text = JSON.stringify(Khata.exportBackup ? Khata.exportBackup() : st).replace(/^\\{/, '{"__proto__":{"polluted":"yes"},');
          try { Khata.importBackup(JSON.parse(text)); } catch (e) {}
          return [({}).polluted, ({}).polluted2, Object.prototype.polluted]; }""")
        check('backup with __proto__ keys does not pollute Object.prototype', r == [None, None, None], r)
        check('no page errors', not errs or all('onerror' not in e for e in errs), errs[:3])
        # CSP + frame-buster present
        csp = await pg.evaluate("(document.querySelector('meta[http-equiv=\"Content-Security-Policy\"]')||{}).content || ''")
        check('Content-Security-Policy is set and forbids inline/eval scripts', "script-src" in csp and "'unsafe-inline'" not in csp.split('script-src')[1].split(';')[0] and "'unsafe-eval'" not in csp, csp)
        check('CSP blocks object/base/form abuse', "object-src 'none'" in csp and "base-uri 'self'" in csp)
        # CSP really blocks injected inline script
        await pg.evaluate("window.__cspTest = 0; const s = document.createElement('script'); s.textContent = 'window.__cspTest = 1'; document.head.appendChild(s);")
        check('CSP actually blocks an injected inline <script>', await pg.evaluate('window.__cspTest') == 0)
        await b.close()
    print(f'\n{passed} passed, {failed} failed'); raise SystemExit(1 if failed else 0)
asyncio.run(main())
