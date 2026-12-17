/**
 * Email service for General Store Khata  -  Google Apps Script (free, no server to manage).
 *
 * WHY THIS EXISTS
 *   The website is static (GitHub Pages), so it must never contain email passwords or API keys.
 *   This tiny script runs inside YOUR Google account and sends the mail through YOUR Gmail.
 *   Your credentials never leave Google.
 *
 * SETUP (about 5 minutes) - see README.md, section "Email: option B"
 *   1. Go to https://script.google.com  ->  New project  ->  paste this whole file into Code.gs
 *   2. Project Settings (gear icon)  ->  Script properties  ->  Add property
 *          ACCESS_KEY   =  a long random password you invent (e.g. 24+ characters)
 *      (optional)  DAILY_LIMIT = 80      (Gmail allows ~100/day on free accounts)
 *   3. Deploy  ->  New deployment  ->  type "Web app"
 *          Execute as:      Me
 *          Who has access:  Anyone
 *      Authorize when asked. Copy the Web app URL (ends with /exec).
 *   4. In the website:  Settings -> Email notifications -> paste the URL and the same ACCESS_KEY.
 *
 * After changing this code you must create a NEW deployment version for the change to go live.
 */

var MAX_SUBJECT = 200;
var MAX_BODY = 12000;

function doPost(e) {
  try {
    var props = PropertiesService.getScriptProperties();
    var accessKey = props.getProperty('ACCESS_KEY');
    if (!accessKey || accessKey.length < 12) {
      return reply_({ ok: false, error: 'The email service is not configured: set a long ACCESS_KEY in Script properties.' });
    }

    var data;
    try { data = JSON.parse(e.postData.contents); } catch (err) { return reply_({ ok: false, error: 'Bad request.' }); }

    if (!safeEqual_(String(data.accessKey || ''), accessKey)) {
      return reply_({ ok: false, error: 'Wrong access key. Check Settings in the app.' });
    }

    var to = String(data.to || '').trim();
    var subject = String(data.subject || '').replace(/[\r\n]+/g, ' ').trim();
    var text = String(data.text || '');
    var html = String(data.html || '');
    if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}$/.test(to)) return reply_({ ok: false, error: 'Invalid recipient email address.' });
    if (!subject || subject.length > MAX_SUBJECT) return reply_({ ok: false, error: 'Invalid subject.' });
    if (!text || text.length > MAX_BODY || html.length > 120000) return reply_({ ok: false, error: 'Message is empty or too long.' });

    // Simple daily cap so a leaked key cannot be used to spam from your account.
    var limit = Number(props.getProperty('DAILY_LIMIT')) || 80;
    var today = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
    var lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      var counter = JSON.parse(props.getProperty('COUNTER') || '{}');
      if (counter.day !== today) counter = { day: today, n: 0 };
      if (counter.n >= limit) return reply_({ ok: false, error: 'Daily email limit reached (' + limit + '). Try again tomorrow.' });
      counter.n++;
      props.setProperty('COUNTER', JSON.stringify(counter));
    } finally { lock.releaseLock(); }

    var options = { name: String(data.fromName || 'Store').slice(0, 60), htmlBody: html || undefined };
    var reply = String(data.replyTo || '').trim();
    if (/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}$/.test(reply)) options.replyTo = reply;
    MailApp.sendEmail(to, subject, text, options);
    return reply_({ ok: true });
  } catch (err) {
    return reply_({ ok: false, error: 'Could not send: ' + (err && err.message ? err.message : err) });
  }
}

/** Opening the URL in a browser only shows a status line (handy to check the deployment). */
function doGet() {
  return reply_({ ok: true, service: 'General Store Khata email service', note: 'POST only' });
}

function reply_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/** Compares strings without leaking where they differ. */
function safeEqual_(a, b) {
  if (a.length !== b.length) return false;
  var r = 0;
  for (var i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
