/* FocusGuard - background.js
 * Classic background script (Firefox background page, NOT a service worker).
 *
 * Blocking decision happens SYNCHRONOUSLY inside the webRequest listener using
 * FG.store.getCached(); the listener is registered at top level so Firefox keeps
 * it as a persistent listener.
 */
'use strict';

(function () {
  // libs (lib/hash.js, lib/store.js) are loaded via manifest "background.scripts"
  // BEFORE this file runs, so window.FG.* are available synchronously.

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

    var start = toMinutes(schedule.start);
    var end = toMinutes(schedule.end);
    // Fail open if parsing fails to avoid permanent lockouts
    if (start === null || end === null) return false;

    var cur = now.getHours() * 60 + now.getMinutes();
    if (start === end) return false;

    var isOvernight = start > end;
    var matchesTime = false;
    var activeDay = isoWeekday(now);

    if (!isOvernight) {
      matchesTime = cur >= start && cur < end;
    } else {
      if (cur >= start) {
        matchesTime = true;
      } else if (cur < end) {
        matchesTime = true;
        // Morning segment of overnight block: check yesterday's day rule
        activeDay = activeDay === 1 ? 7 : activeDay - 1;
      }
    }

    if (!matchesTime) return false;

    var days = schedule.days;
    if (Array.isArray(days)) {
      if (days.length === 0) return false;
      var ok = false;
      for (var i = 0; i < days.length; i++) {
        var d = Number(days[i]);
        if (d === activeDay || (d === 0 && activeDay === 7)) { ok = true; break; }
      }
      if (!ok) return false;
    }

    return true;
  }

  function normalizePattern(pattern) {
    if (typeof pattern !== 'string') return '';
    var p = pattern.trim().toLowerCase();
    if (!p) return '';
    p = p.replace(/^[a-z][a-z0-9+.-]*:\/\//, ''); // strip scheme
    p = p.replace(/\/.*$/, ''); // strip path
    p = p.replace(/:\d+$/, ''); // strip port
    while (p.charAt(0) === '.') p = p.slice(1);
    while (p.charAt(p.length - 1) === '.') p = p.slice(0, -1);
    return p;
  }

  /** Block rules (uBlock-style):
   *  - "youtube.com"        -> blocks youtube.com and www.youtube.com only
   *  - "*.youtube.com"      -> blocks every subdomain (music.youtube.com too)
   *  - exact host or www. prefix match; arbitrary subdomains are NOT matched
   *    unless a *. wildcard is used. This keeps YouTube Music unblocked. */
  function hostMatches(hostname, blockedSites) {
    if (!hostname || !Array.isArray(blockedSites)) return false;
    var host = hostname.toLowerCase();
    while (host.charAt(host.length - 1) === '.') host = host.slice(0, -1);
    for (var i = 0; i < blockedSites.length; i++) {
      var raw = blockedSites[i];
      var wildcard = false;
      if (typeof raw === 'string' && raw.indexOf('*.') === 0) { wildcard = true; raw = raw.slice(2); }
      var p = normalizePattern(raw);
      if (!p) continue;
      if (wildcard) {
        if (host === p || host.slice(-(p.length + 1)) === '.' + p) return true;
        continue;
      }
      if (host === p) return true;
      if (host === 'www.' + p) return true;
      if (p === 'www.' + host) return true;
    }
    return false;
  }

   function buildBlockUrl(targetUrl, redirectUrl, blockedSites) {
    var safe = String(redirectUrl || '');
    // K-05: never redirect to a site that is itself blocked (would loop).
    try {
      var rh = new URL(safe).hostname;
      if (hostMatches(rh, blockedSites)) safe = 'https://example.com';
    } catch (e) { /* leave as-is */ }
    var qs = new URLSearchParams({
      target: String(targetUrl || ''),
      redirect: safe
    }).toString();
    return browser.runtime.getURL('block-page.html') + '?' + qs;
  }

  // ---- the hot path (must stay synchronous) -------------------------------

   function onBeforeRequest(details) {
    try {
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

   // Registered synchronously at top level. getCached() returns safe defaults
   // until the cache warms, so we fail CLOSED instead of failing open.
   browser.webRequest.onBeforeRequest.addListener(
     onBeforeRequest,
     { urls: ['<all_urls>'], types: ['main_frame'] },
     ['blocking']
   );

   // ---- init: warm the in-memory cache from storage (non-blocking) --------
   if (typeof window !== 'undefined' && window.FG && window.FG.store) {
     window.FG.store.load()
       .then(function () { window.FG.store.subscribe(function () {}); })
       .catch(function (err) {
         console.error('[FocusGuard] background cache warm failed', err);
       });
   }
 })();
