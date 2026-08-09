/* FocusGuard - options.js
 * Exposes window.FG.ui (gate module, shared with popup.js) and the options page controller.
 * No inline handlers; all events are attached from JS (MV3 CSP).
 */
(function () {
  'use strict';

  // Six fixed 200-character paragraphs for the typing challenge.
  // Length is asserted at load (see below) so a regression is caught immediately.
  var PARAGRAPHS = [
    "We do not rise to the level of our goals but fall to the level of our systems, so build small daily habits that quietly compound into the person you intended to become all along and keep on showing up",
    "Attention is the rarest and purest form of generosity, and every notification you allow is a small withdrawal from the focus you owe to the work that matters most to you today and tomorrow, with zeal.",
    "The cost of distraction is not merely the minute lost but the momentum broken, for it takes far longer to return to deep work than it ever took to be pulled away from it in the first place, each time.",
    "Discipline is choosing between what you want now and what you want most, a quiet vote cast again and again until the life you actually live matches the one you keep describing to yourself from now on.",
    "Rest is not a reward for finished work but part of the work itself, and a mind denied recovery will quietly surrender the very clarity it was hired to protect each and every calm morning without fail.",
    "Begin again without dramatizing the lapse, for consistency is built not from perfect streaks but from the speed with which you return to the path after wandering from it for a while; begins once more."
  ];
  PARAGRAPHS.forEach(function (p, i) {
    if (p.length !== 200) console.warn('[FocusGuard] typing paragraph', i, 'is', p.length, 'chars, expected 200');
  });

  var g = (typeof window !== 'undefined') ? window : self;
  g.FG = g.FG || {};
  var store = g.FG.store;

  // ----------------------------------------------------------------- utils
  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      if (k === 'class') n.className = attrs[k];
      else if (k === 'text') n.textContent = attrs[k];
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] != null) n.setAttribute(k, attrs[k]);
    }
    if (kids) kids.forEach(function (c) { if (c) n.appendChild(c); });
    return n;
  }

  function formatRemaining(ms) {
    if (ms <= 0) return '0s';
    var s = Math.floor(ms / 1000);
    var d = Math.floor(s / 86400); s -= d * 86400;
    var h = Math.floor(s / 3600); s -= h * 3600;
    var m = Math.floor(s / 60); s -= m * 60;
    var out = [];
    if (d) out.push(d + 'd');
    if (h || d) out.push(h + 'h');
    if (m || h || d) out.push(m + 'm');
    out.push(s + 's');
    return out.join(' ');
  }

  function toast(msg, kind) {
    var t = el('div', { class: 'toast' + (kind ? ' ' + kind : ''), text: msg });
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, 2600);
  }

  function modal(title, buildBody) {
    var backdrop = el('div', { class: 'fg-modal-backdrop' });
    var box = el('div', { class: 'fg-modal' });
    var h = el('h3', { text: title });
    box.appendChild(h);
    var body = el('div');
    box.appendChild(body);
    backdrop.appendChild(box);
    document.body.appendChild(backdrop);
    var close = function () { backdrop.remove(); };
    if (buildBody) buildBody(body, close);
    return { close: close, root: backdrop };
  }

  function startCountdown(node, untilTs, onDone) {
    function tick() {
      var left = untilTs - Date.now();
      if (left <= 0) { node.textContent = 'done'; if (onDone) onDone(); clearInterval(id); return; }
      node.textContent = formatRemaining(left);
    }
    tick();
    var id = setInterval(tick, 1000);
    return function stop() { clearInterval(id); };
  }

  // ----------------------------------------------------------- password gate
  var PW_FAILS = 'fg.pw.fails';
  var PW_UNTIL = 'fg.pw.until';
  var COOLDOWN = 30000;

  function requirePassword(opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      var m = modal(opts.title || 'Enter your password', function (body, close) {
        var input = el('input', { type: 'password', placeholder: 'Password', autocomplete: 'off', style: 'width:100%' });
        var msg = el('p', { class: 'fg-msg' });
        var submit = el('button', { class: 'btn btn--primary', text: 'Unlock' });
        var cancel = el('button', { class: 'btn btn--ghost', text: 'Cancel' });
        body.appendChild(input);
        body.appendChild(msg);
        body.appendChild(el('div', { class: 'fg-inline' }, [submit, cancel]));

        function finish(ok) { close(); resolve(ok); }
        submit.addEventListener('click', function () { go(input.value); });
        input.addEventListener('keydown', function (e) { if (e.key === 'Enter') go(input.value); });
        cancel.addEventListener('click', function () { finish(false); });

        function go(val) {
          store.verifyPassword(val).then(function (ok) {
            if (ok) { sessionStorage.removeItem(PW_FAILS); sessionStorage.removeItem(PW_UNTIL); finish(true); return; }
            var fails = (parseInt(sessionStorage.getItem(PW_FAILS) || '0', 10) || 0) + 1;
            if (fails >= 3) {
              sessionStorage.setItem(PW_UNTIL, String(Date.now() + COOLDOWN));
              sessionStorage.setItem(PW_FAILS, '0');
              cooldown();
            } else {
              sessionStorage.setItem(PW_FAILS, String(fails));
              msg.textContent = 'Incorrect — ' + (3 - fails) + ' attempt' + (3 - fails === 1 ? '' : 's') + ' left';
              input.value = '';
            }
          });
        }

        function cooldown() {
          input.disabled = true; submit.disabled = true;
          var until = parseInt(sessionStorage.getItem(PW_UNTIL) || '0', 10);
          var id = setInterval(function () {
            var left = until - Date.now();
            if (left <= 0) { clearInterval(id); input.disabled = false; submit.disabled = false; msg.textContent = ''; }
            else msg.textContent = 'Try again in ' + Math.ceil(left / 1000) + 's';
          }, 250);
        }

        // honor an active cooldown on open
        var until = parseInt(sessionStorage.getItem(PW_UNTIL) || '0', 10);
        if (until > Date.now()) { input.value = ''; cooldown(); }
        else { setTimeout(function () { input.focus(); }, 30); }
      });
    });
  }

  // ------------------------------------------------------------ typing gate
  function requireTyping() {
    return new Promise(function (resolve) {
      var target = PARAGRAPHS[Math.floor(Math.random() * PARAGRAPHS.length)];
      var resets = 0;
      var startTime = Date.now();
      var m = modal('Type this exactly', function (body, close) {
        var targetEl = el('div', { class: 'fg-type-target' });
        var ta = el('textarea', {
          rows: '5', style: 'width:100%', spellcheck: 'false', autocomplete: 'off',
          autocorrect: 'off', autocapitalize: 'off'
        });
        var prog = el('div', { class: 'fg-progress' }, [el('span')]);
        var timer = el('p', { class: 'fg-timer', text: '00:00.0' });
        var msg = el('p', { class: 'fg-msg' });
        var cancel = el('button', { class: 'btn btn--ghost', text: 'Cancel' });

        function render() {
          var v = ta.value;
          var html = '';
          for (var i = 0; i < target.length; i++) {
            var cls = i < v.length ? (v[i] === target[i] ? 'done' : 'bad') : 'todo';
            html += '<span class="' + cls + '">' + escapeHtml(target[i]) + '</span>';
          }
          targetEl.innerHTML = html;
          prog.firstChild.style.width = (v.length / target.length * 100) + '%';
        }
        function tickTimer() {
          var ms = Date.now() - startTime;
          var s = ms / 1000;
          timer.textContent = String(Math.floor(s / 60)).padStart(2, '0') + ':' + (s % 60).toFixed(1).padStart(4, '0');
        }

        ta.addEventListener('input', function () {
          var v = ta.value;
          if (v.length > target.length) v = v.slice(0, target.length);
          if (v !== target.slice(0, v.length)) {
            resets++;
            ta.value = '';
            msg.textContent = 'Mismatch at character ' + (v.length + 1) + ' — start over (resets: ' + resets + ')';
            render();
            return;
          }
          msg.textContent = '';
          if (v === target) { clearInterval(id); finish(true); return; }
          render();
        });
        // friction: no paste / drop / right-click
        ['paste', 'drop', 'contextmenu'].forEach(function (ev) {
          ta.addEventListener(ev, function (e) { e.preventDefault(); });
        });
        cancel.addEventListener('click', function () { clearInterval(id); finish(false); });

        body.appendChild(el('p', { class: 'fg-hint', text: 'Type the paragraph below perfectly. One wrong character resets the field.' }));
        body.appendChild(targetEl);
        body.appendChild(ta);
        body.appendChild(prog);
        body.appendChild(timer);
        body.appendChild(msg);
        body.appendChild(el('div', { class: 'fg-inline' }, [cancel]));
        render();
        ta.focus();
        var id = setInterval(tickTimer, 100);
      });

      function finish(ok) { m.close(); resolve(ok); }
    });
  }

  function escapeHtml(c) {
    return c.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  // ---------------------------------------------------------- disable flow
  function runDisableFlow() {
    return requirePassword({ title: 'Confirm your password' }).then(function (ok) {
      if (!ok) return false;
      return requireTyping().then(function (t) {
        if (!t) return false;
        return store.requestDisable().then(function () { return true; });
      });
    });
  }

  g.FG.ui = {
    hasPassword: function () { var s = store.getCached(); return !!(s && s.password); },
    requirePassword: requirePassword,
    requireTyping: requireTyping,
    runDisableFlow: runDisableFlow,
    formatRemaining: formatRemaining,
    startCountdown: startCountdown,
    toast: toast,
    modal: modal
  };

  // ===================================================== options controller
  var PRESETS = ['youtube.com', 'x.com', 'twitter.com', 'reddit.com', 'instagram.com', 'tiktok.com',
    'facebook.com', 'twitch.tv', 'netflix.com', 'linkedin.com', 'discord.com', 'pinterest.com',
    'snapchat.com', 'quora.com', 'news.ycombinator.com', '9gag.com'];
  var DAY_LABELS = ['M', 'T', 'W', 'T', 'F', 'S', 'S']; // index 0..6 = Mon..Sun (ISO 1..7)

  function initOptionsPage() {
    var loading = document.getElementById('view-loading');
    var root = document.getElementById('fg-options');
    store.load().then(function () {
      var s = store.getCached();
      var firstRun = !s.password;
      var mode = firstRun ? 'wizard' : 'settings';
      root.dataset.mode = mode;
      document.getElementById('fg-mode-label').textContent = firstRun ? 'First-time setup' : 'Settings';

      // step visibility
      Array.prototype.forEach.call(document.querySelectorAll('.card'), function (c) {
        var step = parseInt(c.getAttribute('data-step'), 10);
        c.hidden = (mode === 'wizard' && step === 6);
      });

      renderPresets(s);
      wireCustomAdd();
      renderDays(s);
      wireImage(s);
      document.getElementById('fg-start').value = s.schedule.start;
      document.getElementById('fg-end').value = s.schedule.end;
      document.getElementById('fg-redirect').value = s.redirectUrl;

      loading.hidden = true;
      root.hidden = false;
      setupStepper(mode);
      setupNav(mode);

      var after = function () {
        if (mode === 'settings') renderStatus();
      };

      if (!firstRun) {
        FG.ui.requirePassword({ title: 'Unlock settings' }).then(function (ok) {
          if (!ok) { document.getElementById('fg-mode-label').textContent = 'Locked — close and reopen to retry'; loading.hidden = true; root.hidden = false; }
          else after();
        });
      } else {
        after();
      }
    });
  }

  function renderPresets(s) {
    var wrap = document.getElementById('fg-presets');
    var active = document.getElementById('fg-active');
    wrap.innerHTML = ''; active.innerHTML = '';
    PRESETS.forEach(function (site) {
      var on = s.blockedSites.indexOf(site) !== -1;
      var chip = el('button', { type: 'button', class: 'chip', 'aria-pressed': on ? 'true' : 'false', text: site });
      chip.addEventListener('click', function () {
        var arr = store.getCached().blockedSites.slice();
        var i = arr.indexOf(site);
        if (i === -1) arr.push(site); else arr.splice(i, 1);
        store.set({ blockedSites: arr });
        chip.setAttribute('aria-pressed', i === -1 ? 'true' : 'false');
        renderPresets(store.getCached());
      });
      wrap.appendChild(chip);
    });
    s.blockedSites.forEach(function (site) {
      if (PRESETS.indexOf(site) !== -1) return;
      var chip = el('button', { type: 'button', class: 'chip chip--active', 'aria-pressed': 'true', text: site });
      var x = el('span', { class: 'x', text: '×' });
      chip.appendChild(x);
      chip.addEventListener('click', function () {
        var arr = store.getCached().blockedSites.slice();
        var i = arr.indexOf(site); if (i !== -1) arr.splice(i, 1);
        store.set({ blockedSites: arr });
        renderPresets(store.getCached());
      });
      active.appendChild(chip);
    });
  }

  function renderDays(s) {
    var wrap = document.getElementById('fg-days');
    wrap.innerHTML = '';
    for (var i = 0; i < 7; i++) {
      var iso = i + 1;
      var on = s.schedule.days.indexOf(iso) !== -1;
      var b = el('button', { type: 'button', class: 'day-toggle', 'aria-pressed': on ? 'true' : 'false', text: DAY_LABELS[i] });
      b.setAttribute('data-day', String(iso));
      b.addEventListener('click', function () {
        var isoD = parseInt(this.getAttribute('data-day'), 10);
        var days = store.getCached().schedule.days.slice();
        var j = days.indexOf(isoD);
        if (j === -1) days.push(isoD); else days.splice(j, 1);
        days.sort(function (a, b) { return a - b; });
        store.set({ schedule: { days: days } });
        this.setAttribute('aria-pressed', j === -1 ? 'true' : 'false');
      });
      wrap.appendChild(b);
    }
    Array.prototype.forEach.call(document.querySelectorAll('[data-days]'), function (btn) {
      btn.addEventListener('click', function () {
        var kind = this.getAttribute('data-days');
        var days = kind === 'every' ? [1, 2, 3, 4, 5, 6, 7] : kind === 'weekdays' ? [1, 2, 3, 4, 5] : [];
        store.set({ schedule: { days: days } });
        renderDays(store.getCached());
      });
    });
  }

  function wireImage(s) {
    var cur = s.blockImageUrl || '';
    var mode = cur.indexOf('data:') === 0 || /^https?:/.test(cur) ? (cur.indexOf('data:') === 0 ? 'upload' : 'url') : 'none';
    if (s.blockImageUrl) document.getElementById('fg-img-url').value = s.blockImageUrl;
    setImgMode(mode);
    Array.prototype.forEach.call(document.querySelectorAll('#fg-img-mode .seg'), function (seg) {
      seg.addEventListener('click', function () { setImgMode(this.getAttribute('data-mode')); });
    });
    document.getElementById('fg-img-preview').addEventListener('click', function () {
      var url = document.getElementById('fg-img-url').value.trim();
      var msg = document.getElementById('fg-img-size');
      if (!/^https?:/.test(url) && url.indexOf('data:') !== 0) { msg.textContent = 'Enter a valid http(s) or data: URL.'; return; }
      store.set({ blockImageUrl: url });
      msg.textContent = 'Saved.';
    });
    document.getElementById('fg-img-file').addEventListener('change', function (e) {
      var f = e.target.files[0];
      if (!f) return;
      processImage(f, function (err, dataUrl) {
        var msg = document.getElementById('fg-img-size');
        if (err) { msg.textContent = err; return; }
        store.set({ blockImageUrl: dataUrl });
        msg.textContent = 'Saved (' + Math.round(dataUrl.length / 1024) + ' KB).';
      });
    });
  }

  function setImgMode(mode) {
    Array.prototype.forEach.call(document.querySelectorAll('#fg-img-mode .seg'), function (seg) {
      seg.setAttribute('aria-pressed', seg.getAttribute('data-mode') === mode ? 'true' : 'false');
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-img]'), function (f) {
      f.hidden = f.getAttribute('data-img') !== mode;
    });
    if (mode === 'none') store.set({ blockImageUrl: '' });
  }

  function processImage(file, cb) {
    if (!/^image\//.test(file.type)) { cb('Not an image file.'); return; }
    var reader = new FileReader();
    reader.onload = function () {
      var img = new Image();
      img.onload = function () {
        var ladder = [[1280, 0.82], [960, 0.7], [720, 0.6], [480, 0.5], [0, 0.4]];
        var out = null;
        for (var i = 0; i < ladder.length; i++) {
          var w = ladder[i][0], q = ladder[i][1];
          var scale = w ? Math.min(1, w / img.width) : 1;
          var cw = Math.max(1, Math.round(img.width * scale));
          var ch = Math.max(1, Math.round(img.height * scale));
          var c = document.createElement('canvas'); c.width = cw; c.height = ch;
          var ctx = c.getContext('2d');
          ctx.fillStyle = '#0b0d12'; ctx.fillRect(0, 0, cw, ch);
          ctx.drawImage(img, 0, 0, cw, ch);
          var url = c.toDataURL('image/jpeg', q);
          if (url.length <= 48 * 1024) { out = url; break; }
          out = url; // keep last if none fit
        }
        if (out && out.length > 48 * 1024) cb('Image too large to store (' + Math.round(out.length / 1024) + ' KB). Use a hosted URL instead.');
        else cb(null, out);
      };
      img.onerror = function () { cb('Could not decode image.'); };
      img.src = reader.result;
    };
    reader.onerror = function () { cb('Could not read file.'); };
    reader.readAsDataURL(file);
  }

  function setupStepper(mode) {
    var steps = [
      [1, 'Sites'], [2, 'Schedule'], [3, 'Image'], [4, 'Redirect'], [5, 'Password']
    ];
    if (mode === 'settings') steps.push([6, 'Disable']);
    var nav = document.getElementById('fg-stepper');
    nav.innerHTML = '';
    steps.forEach(function (st) {
      var s = el('div', { class: 'step', text: st[1] });
      s.setAttribute('data-step', String(st[0]));
      nav.appendChild(s);
    });
  }

  var WIZARD_STEPS = [1, 2, 3, 4, 5];
  var currentStep = 1;

  function setupNav(mode) {
    var back = document.getElementById('fg-back');
    var next = document.getElementById('fg-next');
    var save = document.getElementById('fg-save');
    if (mode === 'wizard') {
      save.hidden = true; next.hidden = false; back.hidden = false;
      showStep(1);
      back.addEventListener('click', function () { if (currentStep > 1) showStep(currentStep - 1); });
      next.addEventListener('click', function () {
        if (!validateStep(currentStep)) return;
        if (currentStep < WIZARD_STEPS.length) showStep(currentStep + 1);
        else finishWizard();
      });
    } else {
      next.hidden = true; back.hidden = true; save.hidden = false;
      showStep(1);
      save.addEventListener('click', function () { saveSettings(); });
    }
  }

  function showStep(n) {
    currentStep = n;
    Array.prototype.forEach.call(document.querySelectorAll('.card'), function (c) {
      c.hidden = parseInt(c.getAttribute('data-step'), 10) !== n;
    });
    Array.prototype.forEach.call(document.querySelectorAll('.step'), function (st) {
      var sn = parseInt(st.getAttribute('data-step'), 10);
      st.classList.toggle('active', sn === n);
    });
  }

  function validateStep(n) {
    if (n === 4) {
      var r = document.getElementById('fg-redirect').value.trim();
      var msg = document.getElementById('fg-redirect-msg');
      try {
        var u = new URL(r);
        if (u.protocol !== 'http:' && u.protocol !== 'https:') { msg.textContent = 'Must be http(s).'; return false; }
        if (hostBlocked(u.hostname)) { msg.textContent = 'That URL is itself blocked — pick a safe site.'; return false; }
      } catch (e) { msg.textContent = 'Invalid URL.'; return false; }
      msg.textContent = '';
    }
    if (n === 5) {
      var p1 = document.getElementById('fg-pw').value;
      var p2 = document.getElementById('fg-pw2').value;
      var msg = document.getElementById('fg-pw-msg');
      if (p1.length < 6) { msg.textContent = 'Password must be at least 6 characters.'; return false; }
      if (p1 !== p2) { msg.textContent = 'Passwords do not match.'; return false; }
      msg.textContent = '';
    }
    return true;
  }

  function hostBlocked(host) {
    var blocked = store.getCached().blockedSites;
    host = String(host).toLowerCase().replace(/\.+$/, '');
    for (var i = 0; i < blocked.length; i++) {
      var raw = blocked[i];
      var wildcard = false;
      if (typeof raw === 'string' && raw.indexOf('*.') === 0) { wildcard = true; raw = raw.slice(2); }
      var p = raw.toLowerCase().replace(/\.+$/, '');
      if (wildcard) { if (host === p || host.slice(-(p.length + 1)) === '.' + p) return true; continue; }
      if (host === p || host === 'www.' + p || p === 'www.' + host) return true;
    }
    return false;
  }

  function normalizeSite(v) {
    if (typeof v !== 'string') return null;
    var s = v.trim().toLowerCase();
    s = s.replace(/^[a-z][a-z0-9+.-]*:\/\//, '').replace(/\/.*$/, '').replace(/:\d+$/, '');
    s = s.replace(/^\.+/, '').replace(/\.+$/, '');
    s = s.replace(/^www\./, '');
    if (!s || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(s)) return null;
    return s;
  }

  function wireCustomAdd() {
    var input = document.getElementById('fg-custom');
    var msg = document.getElementById('fg-custom-msg');
    function add() {
      var norm = normalizeSite(input.value);
      if (!norm) { msg.textContent = 'Enter a valid domain (e.g. example.com).'; return; }
      var arr = store.getCached().blockedSites.slice();
      if (arr.indexOf(norm) !== -1 || arr.indexOf('*.'.concat(norm)) !== -1) {
        msg.textContent = norm + ' is already blocked.'; return;
      }
      arr.push(norm);
      store.set({ blockedSites: arr });
      input.value = '';
      msg.textContent = '';
      renderPresets(store.getCached());
    }
    document.getElementById('fg-add').addEventListener('click', add);
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') add(); });
  }

  function finishWizard() {
    var pw = document.getElementById('fg-pw').value;
    var patch = collectPatch();
    store.set(patch).then(function () {
      if (pw) return store.setPassword(pw);
    }).then(function () {
      FG.ui.toast('Setup complete — blocking is active.', 'ok');
    });
  }

  function saveSettings() {
    var patch = collectPatch();
    var p1 = document.getElementById('fg-pw').value;
    var p2 = document.getElementById('fg-pw2').value;
    var msg = document.getElementById('fg-pw-msg');
    if (p1 || p2) {
      if (p1.length < 6) { msg.textContent = 'Password must be at least 6 characters.'; return; }
      if (p1 !== p2) { msg.textContent = 'Passwords do not match.'; return; }
    }
    store.set(patch).then(function () {
      if (p1) return store.setPassword(p1);
    }).then(function () {
      document.getElementById('fg-pw').value = '';
      document.getElementById('fg-pw2').value = '';
      FG.ui.toast('Settings saved.', 'ok');
      renderStatus();
    }).catch(function (e) {
      FG.ui.toast('Save failed: ' + e.message, 'err');
    });
  }

  function collectPatch() {
    var sites = store.getCached().blockedSites;
    var start = document.getElementById('fg-start').value;
    var end = document.getElementById('fg-end').value;
    var days = store.getCached().schedule.days;
    var redirect = document.getElementById('fg-redirect').value.trim();
    return {
      blockedSites: sites,
      schedule: { start: start, end: end, days: days },
      redirectUrl: redirect
    };
  }

  function renderStatus() {
    var s = store.getCached();
    var line = document.getElementById('fg-status-line');
    var btn = document.getElementById('fg-disable');
    var card = document.getElementById('fg-countdown-card');
    if (s.disabledUntil && Date.now() < s.disabledUntil) {
      line.textContent = 'Disabling in progress — blocking still active until the delay ends.';
      btn.hidden = true;
      card.hidden = false;
      FG.ui.startCountdown(document.getElementById('fg-countdown'), s.disabledUntil);
    } else {
      line.textContent = s.blockingEnabled === false ? 'Blocking is OFF.' : 'Blocking is ON.';
      btn.hidden = false;
      card.hidden = true;
    }
    btn.onclick = function () {
      FG.ui.runDisableFlow().then(function (ok) {
        if (ok) { FG.ui.toast('24-hour disable countdown started.', 'ok'); renderStatus(); }
      });
    };
  }

  if (document.readyState !== 'loading') maybeInit();
  else document.addEventListener('DOMContentLoaded', maybeInit);
  function maybeInit() { if (document.getElementById('fg-options')) initOptionsPage(); }
})();
