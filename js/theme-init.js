/* Runs before first paint: applies the saved theme, and refuses to run inside someone else's page (clickjacking). */
(function () {
  try { if (window.top !== window.self) { document.documentElement.style.display = 'none'; window.top.location = window.self.location; } } catch (e) { document.documentElement.style.display = 'none'; }
  try {
    var d = JSON.parse(localStorage.getItem('gsk.v1.data') || 'null');
    var l = JSON.parse(localStorage.getItem('gsk.v1.local') || 'null');
    var t = (l && l.theme) || (d && d.settings && d.settings.theme);
    if (t === 'light' || t === 'dark') document.documentElement.setAttribute('data-theme', t);
  } catch (e) { /* ignore */ }
})();
