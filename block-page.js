/* FocusGuard - block-page.js
 * Full-screen block screen: image (or solid dark) + countdown -> redirect.
 */
'use strict';

(function () {
  var params = new URLSearchParams(location.search);
  var target = params.get('target') || '';
  var redirect = params.get('redirect') || '';

  var elBg = document.getElementById('fg-bg');
  var elTarget = document.getElementById('fg-target');
  var elCount = document.getElementById('fg-count');
  var elNote = document.getElementById('fg-note');

  function safeUrl(url, fallback) {
    if (typeof url !== 'string' || !url.trim()) return fallback;
    try {
      var u = new URL(url.trim());
      if (u.protocol === 'http:' || u.protocol === 'https:') return u.href;
    } catch (e) { /* ignore */ }
    return fallback;
  }

  function prettyTarget(url) {
    if (!url) return '';
    try {
      return new URL(url).hostname;
    } catch (e) {
      return url;
    }
  }

  function showImage(src) {
    if (!src || typeof src !== 'string' || !src.trim()) return;
    elBg.onerror = function () { elBg.style.display = 'none'; };
    elBg.onload = function () { elBg.style.display = 'block'; };
    elBg.src = src.trim();
  }

  function startCountdown(seconds, dest) {
    var left = Math.max(0, Math.floor(Number(seconds)));
    if (!isFinite(left)) left = 0;

    elCount.textContent = String(left);
    elNote.textContent = 'Redirecting to ' + prettyTarget(dest) + '\u2026';

    if (left <= 0) {
      window.location.href = dest;
      return;
    }

    var timer = setInterval(function () {
      left -= 1;
      if (left <= 0) {
        clearInterval(timer);
        elCount.textContent = '0';
        window.location.href = dest;
        return;
      }
      elCount.textContent = String(left);
    }, 1000);
  }

  function main() {
    elTarget.textContent = target ? prettyTarget(target) + ' is blocked right now.' : '';

    var fallbackRedirect = (window.FG && window.FG.store)
      ? window.FG.store.DEFAULTS.redirectUrl
      : 'https://github.com';

    var settingsPromise;
    try {
      settingsPromise = window.FG.store.load();
    } catch (e) {
      settingsPromise = Promise.reject(e);
    }

    settingsPromise
      .catch(function (err) {
        console.error('[FocusGuard] block page: settings load failed', err);
        return (window.FG && window.FG.store) ? window.FG.store.getCached() : {};
      })
      .then(function (s) {
        s = s || {};
        showImage(s.blockImageUrl);
        var dest = safeUrl(redirect, safeUrl(s.redirectUrl, fallbackRedirect));
        var secs = (typeof s.blockDurationSec === 'number') ? s.blockDurationSec : 7;
        startCountdown(secs, dest);
      });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', main);
  } else {
    main();
  }
})();
