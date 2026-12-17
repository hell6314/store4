/**
 * Email service for General Store Khata - Cloudflare Worker (free plan is enough).
 * Sends mail through Resend (https://resend.com, free tier) so you can use your own domain.
 *
 * Secrets are stored as Worker environment variables, never in the website:
 *     npx wrangler secret put RESEND_API_KEY     # your Resend API key
 *     npx wrangler secret put ACCESS_KEY         # a long random password; paste the same in app Settings
 *     npx wrangler secret put FROM_EMAIL         # e.g. "Sharma Store <bills@yourdomain.com>" (a domain verified in Resend)
 *     npx wrangler secret put ALLOWED_ORIGIN     # e.g. https://yourname.github.io   (no trailing slash)
 *
 * Deploy:  npx wrangler deploy      (see README.md, "Email: option C")
 */
export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const allowed = env.ALLOWED_ORIGIN || '';
    const cors = {
      'Access-Control-Allow-Origin': allowed || 'null',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Vary': 'Origin'
    };
    const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', ...cors } });

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (request.method !== 'POST') return json({ ok: false, error: 'POST only' }, 405);
    if (!allowed || origin !== allowed) return json({ ok: false, error: 'Origin not allowed.' }, 403);
    if (!env.RESEND_API_KEY || !env.ACCESS_KEY || !env.FROM_EMAIL) return json({ ok: false, error: 'Email service is not configured.' }, 500);

    let data;
    try { data = JSON.parse(await request.text()); } catch (e) { return json({ ok: false, error: 'Bad request.' }, 400); }

    if (!timingSafeEqual(String(data.accessKey || ''), env.ACCESS_KEY)) return json({ ok: false, error: 'Wrong access key. Check Settings in the app.' }, 401);

    const to = String(data.to || '').trim();
    const subject = String(data.subject || '').replace(/[\r\n]+/g, ' ').trim();
    const text = String(data.text || '');
    const html = String(data.html || '');
    const emailRe = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}$/;
    if (!emailRe.test(to)) return json({ ok: false, error: 'Invalid recipient email address.' }, 400);
    if (!subject || subject.length > 200) return json({ ok: false, error: 'Invalid subject.' }, 400);
    if (!text || text.length > 12000 || html.length > 120000) return json({ ok: false, error: 'Message is empty or too long.' }, 400);

    const payload = { from: env.FROM_EMAIL, to: [to], subject, text, html: html || undefined };
    const reply = String(data.replyTo || '').trim();
    if (emailRe.test(reply)) payload.reply_to = reply;

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      console.log('Resend error', res.status, detail);
      return json({ ok: false, error: 'The email provider rejected the message (' + res.status + ').' }, 502);
    }
    return json({ ok: true });
  }
};

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
