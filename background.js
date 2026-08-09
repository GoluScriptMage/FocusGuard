/* FocusGuard - background.js
 * Classic background script (Firefox background page, NOT a service worker).
 *
 * Blocking decision happens SYNCHRONOUSLY inside the webRequest listener using
 * FG.store.getCached(); the listener is registered at top level so Firefox keeps
 * it as a persistent listener.
 */
'use strict';

(function () {
  var LIBS = ['lib/hash.js', 'lib/store.js'];
  var ready = false;

  // ---- helpers (pure, synchronous) ---------------------------------------

  /** "HH:MM" -> minutes since midnight, or null when malformed. */
  function toMinutes(hhmm) {
    if (typeof hhmm !== 'string') return null;
    var m = /^\s*(\d{1,2}):(\d{2})\s*$/.exec(hhmm);
    if (!m) return null;
    var h = parseInt(m[1], 10);
    var mi = parseInt(m[2], 10);
    if (!(h >= 0 && h <= 23) || !(mi >= 0 && mi <= 59)) return null;
    return h * 60 + mi;
  }

  /** ISO weekday: 1 = Monday ... 7 = Sunday. */
  function isoWeekday(date) {
    var d = date.getDay(); // 0 = Sunday
    return d === 0 ? 7 : d;
  }

  function inSchedule(schedule, now) {
    if (!schedule) return true;

    var days = schedule.days;
    if (Array.isArray(days)) {
      if (days.length === 0) return false;
      var wd = isoWeekday(now);
      var ok = false;
      for (var i = 0; i < days.length; i++) {
        var d = Number(days[i]);
        // tolerate 0 being used for Sunday
        if (d === wd || (d === 0 && wd === 7)) { ok = true; break; }
      }
      if (!ok) return false;
    }

    var start = toMinutes(schedule.start);
    var end = toMinutes(schedule.end);
    if (start === null || end === null) return true; // malformed -> treat as always on
    var cur = now.getHours() * 60 + now.getMinutes();
    if (start === end) return false;
    if (start < end) return cur >= start && cur < end;
    // overnight window (e.g. 22:00 -> 06:00)
    return cur >= start || cur < end;
  }

  function normalizePattern(pattern) {
    if (typeof pattern !== 'string') return '';
    var p = pattern.trim().toLowerCase();
    if (!p) return '';
    p = p.replace(/^[a-z][a-z0-9+.-]*:\/\//, ''); // strip scheme
    p = p.replace(/\/.*$/, ''); // strip path
    p = p.replace(/:\d+$/, ''); // strip port
    if (p.indexOf('*.') === 0) p = p.slice(2);
    while (p.charAt(0) === '.') p = p.slice(1);
    while (p.charAt(p.length - 1) === '.') p = p.slice(0, -1);
    return p;
  }

  /** exact host, subdomain, or ".domain" suffix match */
  function hostMatches(hostname, blockedSites) {
    if (!hostname || !Array.isArray(blockedSites)) return false;
    var host = hostname.toLowerCase();
    while (host.charAt(host.length - 1) === '.') host = host.slice(0, -1);
    for (var i = 0; i < blockedSites.length; i++) {
      var p = normalizePattern(blockedSites[i]);
      if (!p) continue;
      if (host === p) return true;
      if (host.length > p.length && host.slice(-(p.length + 1)) === '.' + p) return true;
    }
    return false;
  }

  function buildBlockUrl(targetUrl, redirectUrl) {
    var qs = new URLSearchParams({
      target: String(targetUrl || ''),
      redirect: String(redirectUrl || '')
    }).toString();
    return browser.runtime.getURL('block-page.html') + '?' + qs;
  }

  // ---- the hot path (must stay synchronous) -------------------------------

  function onBeforeRequest(details) {
    try {
      if (!ready) return;
      if (!details || typeof details.url !== 'string') return;
      if (details.url.lastIndexOf('http://', 0) !== 0 && details.url.lastIndexOf('https://', 0) !== 0) {
        return;
      }

      var FGstore = (typeof window !== 'undefined' && window.FG) ? window.FG.store : null;
      if (!FGstore) return;

      var s = FGstore.getCached();
      if (!s) return;
      if (!s.blockingEnabled) return;        // master switch
      if (FGstore.isDisabledNow()) return;   // off only after 24h delay elapses

      var now = new Date();
      if (!inSchedule(s.schedule, now)) return;

      var hostname;
      try {
        hostname = new URL(details.url).hostname;
      } catch (e) {
        return;
      }
      if (!hostMatches(hostname, s.blockedSites)) return;

      return { redirectUrl: buildBlockUrl(details.url, s.redirectUrl) };
    } catch (err) {
      console.error('[FocusGuard] onBeforeRequest error', err);
      return;
    }
  }

  // Registered synchronously at top level.
  browser.webRequest.onBeforeRequest.addListener(
    onBeforeRequest,
    { urls: ['<all_urls>'], types: ['main_frame'] },
    ['blocking']
  );

  // ---- init: load libs into the background page, then warm the cache ------

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var el = document.createElement('script');
      el.src = browser.runtime.getURL(src);
      el.async = false;
      el.onload = function () { resolve(); };
      el.onerror = function () { reject(new Error('Failed to load ' + src)); };
      (document.head || document.documentElement).appendChild(el);
    });
  }

  function loadLibs() {
    return LIBS.reduce(function (chain, src) {
      return chain.then(function () { return loadScript(src); });
    }, Promise.resolve());
  }

  function init() {
    return loadLibs()
      .then(function () {
        if (!window.FG || !window.FG.store) throw new Error('FG.store missing after lib load');
        return window.FG.store.load();
      })
      .then(function () {
        window.FG.store.subscribe(function () {});
        ready = true;
      });
  }

  init().catch(function (err) {
    console.error('[FocusGuard] background init failed', err);
    // Last-ditch: if the store somehow exists, still allow blocking with defaults.
    if (typeof window !== 'undefined' && window.FG && window.FG.store) ready = true;
  });
})();
