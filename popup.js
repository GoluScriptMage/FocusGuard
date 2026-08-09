/* FocusGuard - popup.js (consumes FG.ui + FG.store from options.js) */
(function () {
  'use strict';
  var store = window.FG.store;

  var els = {
    status: document.getElementById('fg-status'),
    countdown: document.getElementById('fg-countdown'),
    schedule: document.getElementById('fg-schedule'),
    sites: document.getElementById('fg-sites'),
    toggle: document.getElementById('fg-toggle'),
    settings: document.getElementById('fg-settings')
  };

  function render() {
    var s = store.getCached();
    var now = Date.now();
    var disabling = s.disabledUntil && now < s.disabledUntil;

    if (disabling) {
      els.status.textContent = 'Disabling in progress — blocking still active.';
      els.countdown.hidden = false;
      if (!els.countdown._timer) {
        els.countdown._timer = window.FG.ui.startCountdown(els.countdown, s.disabledUntil, function () { render(); });
      }
      els.toggle.textContent = 'Disabling…';
      els.toggle.disabled = true;
    } else if (store.isDisabledNow()) {
      els.status.textContent = 'Blocking is OFF.';
      els.countdown.hidden = true;
      els.toggle.textContent = 'Enable blocking';
      els.toggle.disabled = false;
    } else if (s.blockingEnabled) {
      els.status.textContent = 'Blocking is ON.';
      els.countdown.hidden = true;
      els.toggle.textContent = 'Disable blocking';
      els.toggle.disabled = false;
    } else {
      els.status.textContent = 'Blocking is OFF.';
      els.countdown.hidden = true;
      els.toggle.textContent = 'Enable blocking';
      els.toggle.disabled = false;
    }

    els.schedule.textContent = 'Schedule ' + s.schedule.start + '–' + s.schedule.end +
      ' · ' + (s.schedule.days.length === 7 ? 'every day' : s.schedule.days.length + ' day(s)');
    els.sites.textContent = s.blockedSites.length + ' site(s) blocked · redirects to ' +
      (function () { try { return new URL(s.redirectUrl).hostname; } catch (e) { return s.redirectUrl; } })();
  }

  els.toggle.addEventListener('click', function () {
    var s = store.getCached();
    if (store.isDisabledNow() || s.blockingEnabled === false || (s.disabledUntil && Date.now() < s.disabledUntil)) {
      // (re)enable immediately — no gates
      store.set({ blockingEnabled: true, disabledUntil: 0, disableRequestedAt: 0 }).then(render);
      return;
    }
    window.FG.ui.runDisableFlow().then(function (ok) {
      if (ok) { window.FG.ui.toast('24-hour disable countdown started.', 'ok'); render(); }
    });
  });

  els.settings.addEventListener('click', function () {
    browser.tabs.create({ url: browser.runtime.getURL('options.html') });
  });

  store.load().then(function () {
    render();
    store.subscribe(render);
  });
})();
