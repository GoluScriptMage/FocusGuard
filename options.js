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

  // ------------------------------------------------------------- modal shell
  var MODAL_STYLE_ID = 'fg-modal-styles';
  var MODAL_SEQ = 0;
  var MODAL_ICONS = {
    lock: '<rect x="4" y="10.25" width="16" height="10" rx="2.5"/>' +
          '<path d="M8 10.25V7.5a4 4 0 0 1 8 0v2.75"/>' +
          '<path d="M12 14v2.75"/>',
    keyboard: '<rect x="2.5" y="5.75" width="19" height="12.5" rx="2.5"/>' +
              '<path d="M6.5 9.5h.01M10 9.5h.01M13.5 9.5h.01M17 9.5h.01' +
              'M6.5 12.5h.01M10 12.5h.01M13.5 12.5h.01M17 12.5h.01M8.5 15.5h7"/>',
    close: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>'
  };

  // Inject modals.css once; styling is progressive enhancement, never fatal.
  function ensureModalStyles() {
    try {
      if (!document.head || document.getElementById(MODAL_STYLE_ID)) return;
      var href = 'modals.css';
      var rt = (g.browser && g.browser.runtime) || (g.chrome && g.chrome.runtime);
      if (rt && rt.getURL) href = rt.getURL('modals.css');
      var link = document.createElement('link');
      link.id = MODAL_STYLE_ID;
      link.rel = 'stylesheet';
      link.href = href;
      document.head.appendChild(link);
    } catch (e) { /* ignore — modal still works unstyled */ }
  }

  // load styles as early as possible so toasts are styled before any modal opens
  ensureModalStyles();

  function icon(name, cls) {
    var wrap = el('span', { class: cls, 'aria-hidden': 'true' });
    wrap.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
      'stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' +
      (MODAL_ICONS[name] || MODAL_ICONS.lock) + '</svg>';
    return wrap;
  }

  /* modal(title, buildBody[, opts]) -> { close, root }
   * opts: { icon, subtitle, onDismiss }
   * A close affordance (X button + Escape) is only rendered when the caller
   * supplies onDismiss, so a dismissal always runs the caller's own resolve path. */
  function modal(title, buildBody, opts) {
    opts = opts || {};
    ensureModalStyles();

    var titleId = 'fg-modal-title-' + (++MODAL_SEQ);
    var lastFocus = document.activeElement;

    var backdrop = el('div', { class: 'fg-modal-backdrop' });
    var box = el('div', {
      class: 'fg-modal', role: 'dialog', 'aria-modal': 'true',
      'aria-labelledby': titleId, tabindex: '-1'
    });

    var head = el('div', { class: 'fg-modal__head' }, [
      icon(opts.icon, 'fg-modal__icon'),
      el('div', { class: 'fg-modal__heading' }, [
        el('h3', { class: 'fg-modal__title', id: titleId, text: title }),
        opts.subtitle ? el('p', { class: 'fg-modal__subtitle', text: opts.subtitle }) : null
      ])
    ]);

    var body = el('div', { class: 'fg-modal__body' });
    box.appendChild(head);
    box.appendChild(body);
    backdrop.appendChild(box);

    var close = function () {
      document.removeEventListener('keydown', onKey, true);
      document.documentElement.classList.remove('fg-modal-lock');
      backdrop.remove();
      if (lastFocus && lastFocus.focus) { try { lastFocus.focus(); } catch (e) {} }
    };

    var dismissible = typeof opts.onDismiss === 'function';
    function dismiss() { if (dismissible) opts.onDismiss(); }

    function focusables() {
      return box.querySelectorAll(
        'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
    }
    function onKey(e) {
      if (!backdrop.isConnected) return;
      if (e.key === 'Escape' && dismissible) { e.preventDefault(); dismiss(); return; }
      if (e.key !== 'Tab') return;
      var f = focusables();
      if (!f.length) return;
      var first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }

    if (dismissible) {
      var x = el('button', { type: 'button', class: 'fg-modal__close', 'aria-label': 'Close' });
      x.appendChild(icon('close', 'fg-modal__close-icon'));
      x.addEventListener('click', dismiss);
      head.appendChild(x);
    }

    document.documentElement.classList.add('fg-modal-lock');
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(backdrop);
    if (buildBody) buildBody(body, close);
    if (!box.contains(document.activeElement)) box.focus();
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
      var settled = false;
      var closeModal = null;
      function finish(ok) {
        if (settled) return;
        settled = true;
        if (closeModal) closeModal();
        resolve(ok);
      }

      modal(opts.title || 'Enter your password', function (body, close) {
        closeModal = close;

        var fieldId = 'fg-gate-pw-' + MODAL_SEQ;
        var input = el('input', {
          type: 'password', id: fieldId, class: 'fg-input', placeholder: '••••••••',
          autocomplete: 'off', spellcheck: 'false'
        });
        var reveal = el('button', {
          type: 'button', class: 'fg-reveal', text: 'Show',
          'aria-pressed': 'false', 'aria-label': 'Show password'
        });
        var msg = el('p', { class: 'fg-msg', role: 'alert', 'aria-live': 'polite' });
        var submit = el('button', { type: 'button', class: 'btn btn--primary', text: 'Unlock' });
        var cancel = el('button', { type: 'button', class: 'btn btn--ghost', text: 'Cancel' });

        body.appendChild(el('div', { class: 'fg-field' }, [
          el('label', { class: 'fg-field__label', for: fieldId, text: 'Password' }),
          el('div', { class: 'fg-input-wrap' }, [input, reveal])
        ]));
        body.appendChild(msg);
        body.appendChild(el('div', { class: 'fg-modal__actions' }, [
          el('p', { class: 'fg-modal__note', text: 'Three wrong tries triggers a 30-second lockout.' }),
          cancel, submit
        ]));

        reveal.addEventListener('click', function () {
          var shown = input.type === 'text';
          input.type = shown ? 'password' : 'text';
          reveal.textContent = shown ? 'Show' : 'Hide';
          reveal.setAttribute('aria-pressed', shown ? 'false' : 'true');
          reveal.setAttribute('aria-label', shown ? 'Show password' : 'Hide password');
          if (!input.disabled) input.focus();
        });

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
          input.disabled = true; submit.disabled = true; reveal.disabled = true;
          var until = parseInt(sessionStorage.getItem(PW_UNTIL) || '0', 10);
          var id = setInterval(function () {
            var left = until - Date.now();
            if (left <= 0) {
              clearInterval(id);
              input.disabled = false; submit.disabled = false; reveal.disabled = false;
              msg.textContent = '';
              input.focus();
            } else {
              msg.textContent = 'Too many attempts — try again in ' + Math.ceil(left / 1000) + 's';
            }
          }, 250);
        }

        // honor an active cooldown on open
        var until = parseInt(sessionStorage.getItem(PW_UNTIL) || '0', 10);
        if (until > Date.now()) { input.value = ''; cooldown(); }
        else { setTimeout(function () { input.focus(); }, 30); }
      }, {
        icon: 'lock',
        subtitle: opts.subtitle || 'Your FocusGuard password is required to continue.',
        onDismiss: function () { finish(false); }
      });
    });
  }

  // ------------------------------------------------------------ typing gate
  function requireTyping() {
    return new Promise(function (resolve) {
      var target = PARAGRAPHS[Math.floor(Math.random() * PARAGRAPHS.length)];
      var resets = 0;
      var startTime = Date.now();
      var settled = false;
      var closeModal = null;
      var id = null;

      function finish(ok) {
        if (settled) return;
        settled = true;
        if (id) clearInterval(id);
        if (closeModal) closeModal();
        resolve(ok);
      }

      modal('Type this exactly', function (body, close) {
        closeModal = close;

        var targetEl = el('div', { class: 'fg-type-target' });
        var ta = el('textarea', {
          rows: '4', class: 'fg-type-input', spellcheck: 'false', autocomplete: 'off',
          autocorrect: 'off', autocapitalize: 'off', placeholder: 'Start typing…',
          'aria-label': 'Type the paragraph shown above, exactly'
        });
        var prog = el('div', {
          class: 'fg-progress', role: 'progressbar',
          'aria-label': 'Typing progress', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '0'
        }, [el('span')]);
        var count = el('span', { class: 'fg-count' });
        var timer = el('p', { class: 'fg-timer', text: '00:00.0' });
        var msg = el('p', { class: 'fg-msg', role: 'alert', 'aria-live': 'polite' });
        var cancel = el('button', { type: 'button', class: 'btn btn--ghost', text: 'Cancel' });

        function render() {
          var v = ta.value;
          var html = '';
          for (var i = 0; i < target.length; i++) {
            var cls = i < v.length ? (v[i] === target[i] ? 'done' : 'bad') : (i === v.length ? 'todo next' : 'todo');
            html += '<span class="' + cls + '">' + escapeHtml(target[i]) + '</span>';
          }
          targetEl.innerHTML = html;
          var pct = v.length / target.length * 100;
          prog.firstChild.style.width = pct + '%';
          prog.setAttribute('aria-valuenow', String(Math.round(pct)));
          count.innerHTML = '';
          count.appendChild(el('b', { text: String(v.length) }));
          count.appendChild(document.createTextNode(' / ' + target.length + ' characters'));
          keepCaretVisible();
        }
        // keep the next-character marker inside the scrollable target box
        function keepCaretVisible() {
          var next = targetEl.querySelector('.next');
          if (!next) return;
          var top = next.offsetTop;
          var bottom = top + next.offsetHeight;
          if (top < targetEl.scrollTop) targetEl.scrollTop = Math.max(0, top - 8);
          else if (bottom > targetEl.scrollTop + targetEl.clientHeight) {
            targetEl.scrollTop = bottom - targetEl.clientHeight + 8;
          }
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
          if (v === target) { finish(true); return; }
          render();
        });
        // friction: no paste / drop / right-click
        ['paste', 'drop', 'contextmenu'].forEach(function (ev) {
          ta.addEventListener(ev, function (e) { e.preventDefault(); });
        });
        cancel.addEventListener('click', function () { finish(false); });

        body.appendChild(el('p', { class: 'fg-hint', text: 'Type the paragraph below perfectly. One wrong character clears the field and you start again. Pasting is disabled.' }));
        body.appendChild(targetEl);
        body.appendChild(ta);
        body.appendChild(el('div', { class: 'fg-meter' }, [
          prog,
          el('div', { class: 'fg-meter__row' }, [count, timer])
        ]));
        body.appendChild(msg);
        body.appendChild(el('div', { class: 'fg-modal__actions' }, [
          el('p', { class: 'fg-modal__note', text: 'Cancel any time — blocking simply stays on.' }),
          cancel
        ]));
        render();
        ta.focus();
        id = setInterval(tickTimer, 100);
      }, {
        icon: 'keyboard',
        subtitle: 'Final gate — 200 characters, no mistakes, no pasting.',
        onDismiss: function () { finish(false); }
      });
    });
  }

  function escapeHtml(c) {
    return c.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  // ------------------------------------------------------- gate + flows
  // Password + 200-char typing. Resolves true only after both gates pass.
  // Does NOT perform any state change — the caller decides what to do next.
  function runGateFlow(opts) {
    opts = opts || {};
    return requirePassword({ title: opts.title || 'Confirm your password' }).then(function (ok) {
      if (!ok) return false;
      return requireTyping().then(function (t) { return t; });
    });
  }

  // Disable blocking: full 3-gate flow (password -> typing -> 24h delay).
  function runDisableFlow() {
    return runGateFlow({ title: 'Confirm your password' }).then(function (ok) {
      if (!ok) return false;
      return store.requestDisable().then(function () { return true; });
    });
  }

  // Delete a saved item: same 3-gate flow, then arm a 24h pending deletion.
  function runDeleteFlow(kind, value) {
    return runGateFlow({ title: 'Confirm your password to delete' }).then(function (ok) {
      if (!ok) return false;
      return store.requestDelete(kind, value).then(function () { return true; });
    });
  }

  g.FG.ui = {
    hasPassword: function () { var s = store.getCached(); return !!(s && s.password); },
    requirePassword: requirePassword,
    requireTyping: requireTyping,
    runGateFlow: runGateFlow,
    runDisableFlow: runDisableFlow,
    runDeleteFlow: runDeleteFlow,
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

      // Apply any deletion whose 24h wait elapsed while the page was closed.
      store.applyPendingDelete().then(function (applied) {
        if (applied) FG.ui.toast('Scheduled removal applied.', 'ok');
      });

      // Settings mode: Lock State & Controls
      if (mode === 'settings') {
        function updateLockUI() {
          var current = store.getCached();
          var isLocked = !!current.isLocked;
          var lockBanner = document.getElementById('fg-lock-banner');
          var lockBtn = document.getElementById('fg-toggle-lock-btn');
          var lockTitle = document.getElementById('fg-lock-title');
          var lockDesc = document.getElementById('fg-lock-desc');
          var form = document.getElementById('fg-form');

          if (lockBanner) lockBanner.hidden = false;

          if (isLocked) {
            lockTitle.textContent = '🔒 Settings are LOCKED';
            lockDesc.textContent = 'Time schedule and blocked sites are frozen to prevent cheating. To edit, pass the gate first.';
            lockBtn.textContent = '🔓 Unlock Settings to Edit';
            lockBtn.className = 'btn btn--ghost';
            
            // Disable all form inputs
            Array.prototype.forEach.call(form.querySelectorAll('input, button:not(#fg-toggle-lock-btn):not(#fg-disable):not(#fg-reset)'), function (el) {
              el.disabled = true;
            });
          } else {
            lockTitle.textContent = '🔓 Settings are UNLOCKED';
            lockDesc.textContent = 'You can edit time schedules and sites freely. When satisfied, click Lock.';
            lockBtn.textContent = '🔒 Lock These Settings';
            lockBtn.className = 'btn btn--primary';

            // Enable all form inputs
            Array.prototype.forEach.call(form.querySelectorAll('input, button'), function (el) {
              el.disabled = false;
            });
          }
        }

        updateLockUI();
        wireSettingsAutoSave();
        renderStatus();
        renderPending();

        var lockBtn = document.getElementById('fg-toggle-lock-btn');
        if (lockBtn) {
          lockBtn.addEventListener('click', function () {
            var current = store.getCached();
            if (!current.isLocked) {
              // Lock it immediately
              store.set({ isLocked: true }).then(function () {
                FG.ui.toast('Settings LOCKED. Cheating protection active! 🔒', 'ok');
                updateLockUI();
              });
            } else {
              // Unlocking requires passing the gate!
              FG.ui.runGateFlow().then(function (ok) {
                if (ok) {
                  store.set({ isLocked: false }).then(function () {
                    FG.ui.toast('Settings UNLOCKED — you can now edit.', 'ok');
                    updateLockUI();
                  });
                }
              });
            }
          });
        }

        var resetBtn = document.getElementById('fg-reset');
        if (resetBtn) {
          resetBtn.addEventListener('click', function () {
            if (confirm('Are you sure you want to completely RESET FocusGuard to clean factory settings?')) {
              store.reset().then(function () {
                FG.ui.toast('Memory wiped. Restored factory defaults.', 'ok');
                setTimeout(function () { location.reload(); }, 600);
              });
            }
          });
        }
      }

      // Keep status + pending countdowns live while the page is open.
      setInterval(function () {
        if (mode === 'settings') { renderStatus(); renderPending(); }
      }, 1000);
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
        if (i === -1) {
          arr.push(site);
          store.set({ blockedSites: arr });
          chip.setAttribute('aria-pressed', 'true');
          renderPresets(store.getCached());
        } else {
          var arr2 = store.getCached().blockedSites.slice();
          var j = arr2.indexOf(site);
          if (j !== -1) arr2.splice(j, 1);
          store.set({ blockedSites: arr2 });
          chip.setAttribute('aria-pressed', 'false');
          renderPresets(store.getCached());
        }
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
        if (kind === 'none') { store.set({ schedule: { days: [] } }); renderDays(store.getCached()); return; }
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
    var prevEl = document.querySelector('#fg-img-mode .seg[aria-pressed="true"]');
    var prevMode = prevEl ? prevEl.getAttribute('data-mode') : 'url';
    Array.prototype.forEach.call(document.querySelectorAll('#fg-img-mode .seg'), function (seg) {
      seg.setAttribute('aria-pressed', seg.getAttribute('data-mode') === mode ? 'true' : 'false');
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-img]'), function (f) {
      f.hidden = f.getAttribute('data-img') !== mode;
    });
    if (mode === 'none') { store.set({ blockImageUrl: '' }); return; }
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
    var nav = document.getElementById('fg-stepper');
    nav.innerHTML = '';
    if (mode !== 'wizard') { nav.hidden = true; return; } // settings = flat page, no stepper
    var steps = [
      [1, 'Sites'], [2, 'Schedule'], [3, 'Image'], [4, 'Redirect'], [5, 'Password']
    ];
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
      // Settings mode: one scrollable page. No stepper, no Next/Back, no Save
      // (everything auto-saves). Just make sure every card is visible.
      document.getElementById('fg-stepper').hidden = true;
      back.hidden = true; next.hidden = true; save.hidden = true;
      Array.prototype.forEach.call(document.querySelectorAll('.card'), function (c) { c.hidden = false; });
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

  // In settings mode the Save button is hidden, so edits must persist on their
  // own. Adds/changes save instantly; deletions go through the 3-gate flow.
  function isValidHHMM(v) {
    return /^\d{1,2}:\d{2}$/.test(v) && (function () {
      var m = /^(\d{1,2}):(\d{2})$/.exec(v);
      var h = +m[1], mi = +m[2];
      return h >= 0 && h <= 23 && mi >= 0 && mi <= 59;
    })();
  }

  function wireSettingsAutoSave() {
    var start = document.getElementById('fg-start');
    var end = document.getElementById('fg-end');
    var smsg = document.getElementById('fg-schedule-msg');
    function format12h(hhmm) {
      if (!hhmm) return '';
      var parts = hhmm.split(':');
      var h = parseInt(parts[0], 10);
      var m = parts[1];
      var ampm = h >= 12 ? 'PM' : 'AM';
      var h12 = h % 12 || 12;
      return h12 + ':' + m + ' ' + ampm;
    }

    function saveSchedule() {
      if (!isValidHHMM(start.value) || !isValidHHMM(end.value)) {
        smsg.textContent = 'Enter a valid time.';
        smsg.className = 'fg-msg';
        return;
      }
      var s = store.getCached();
      store.set({ schedule: { start: start.value, end: end.value, days: s.schedule.days } });
      
      var sMins = +start.value.split(':')[0] * 60 + +start.value.split(':')[1];
      var eMins = +end.value.split(':')[0] * 60 + +end.value.split(':')[1];
      var s12 = format12h(start.value);
      var e12 = format12h(end.value);

      if (sMins > eMins) {
        smsg.textContent = '🌙 Overnight window: Blocked from ' + s12 + ' (' + start.value + ') to ' + e12 + ' (' + end.value + ' next day).';
        smsg.className = 'fg-msg fg-msg--info';
      } else {
        smsg.textContent = '☀️ Day block: Blocked from ' + s12 + ' to ' + e12 + '. Sites freely open after ' + e12 + '!';
        smsg.className = 'fg-msg fg-msg--info';
      }
      FG.ui.toast('Schedule saved (' + s12 + ' to ' + e12 + ').', 'ok');
    }
    start.addEventListener('change', saveSchedule);
    end.addEventListener('change', saveSchedule);
    start.addEventListener('input', saveSchedule);
    end.addEventListener('input', saveSchedule);

    var redirect = document.getElementById('fg-redirect');
    var rmsg = document.getElementById('fg-redirect-msg');
    redirect.addEventListener('change', function () {
      var v = redirect.value.trim();
      try {
        var u = new URL(v);
        if (u.protocol !== 'http:' && u.protocol !== 'https:') { rmsg.textContent = 'Must be http(s).'; return; }
        if (hostBlocked(u.hostname)) { rmsg.textContent = 'That URL is itself blocked — pick a safe site.'; return; }
      } catch (e) { rmsg.textContent = 'Invalid URL.'; return; }
      rmsg.textContent = '';
      store.set({ redirectUrl: v });
      FG.ui.toast('Redirect saved.', 'ok');
    });

    var pw = document.getElementById('fg-pw');
    var pw2 = document.getElementById('fg-pw2');
    var pmsg = document.getElementById('fg-pw-msg');
    function savePw() {
      if (!pw.value && !pw2.value) { pmsg.textContent = ''; return; }
      if (pw.value.length < 6) { pmsg.textContent = 'Password must be at least 6 characters.'; return; }
      if (pw.value !== pw2.value) { pmsg.textContent = 'Passwords do not match.'; return; }
      pmsg.textContent = '';
      store.setPassword(pw.value).then(function () {
        pw.value = ''; pw2.value = '';
        FG.ui.toast('Password updated.', 'ok');
      });
    }
    pw.addEventListener('change', savePw);
    pw2.addEventListener('change', savePw);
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
    // K-13: status must reflect the master switch OR the elapsed 24h delay.
    var off = s.blockingEnabled === false || FG.store.isDisabledNow();
    if (s.disabledUntil && Date.now() < s.disabledUntil) {
      line.textContent = 'Disabling in progress — blocking still active until the delay ends.';
      btn.hidden = true;
      card.hidden = false;
      FG.ui.startCountdown(document.getElementById('fg-countdown'), s.disabledUntil);
    } else {
      line.textContent = off ? 'Blocking is OFF.' : 'Blocking is ON.';
      btn.hidden = false;
      card.hidden = true;
    }
    btn.onclick = function () {
      FG.ui.runDisableFlow().then(function (ok) {
        if (ok) { FG.ui.toast('24-hour disable countdown started.', 'ok'); renderStatus(); }
      });
    };

    // Mirror the same state on the locked entry card.
    var lockedStatus = document.getElementById('fg-locked-status');
    if (lockedStatus) {
      if (s.disabledUntil && Date.now() < s.disabledUntil) lockedStatus.textContent = 'Disabling in progress — blocking still active.';
      else lockedStatus.textContent = off ? 'Blocking is OFF.' : 'Blocking is ON.';
    }
  }

  function renderPending() {
    var p = store.getCached().pendingDelete;
    var card = document.getElementById('fg-pending-card');
    if (!card) return;
    var show = !!(p && p.until > Date.now());
    // Inline !important overrides the settings-mode ".card[hidden]{display:flex}"
    // rule so the card can be genuinely hidden when nothing is pending.
    card.style.setProperty('display', show ? 'flex' : 'none', 'important');
    if (!show) return;
    var label = p.kind === 'site' ? ('“' + p.value + '” will stop being blocked') :
      p.kind === 'days' ? 'All active days will clear' :
      p.kind === 'image' ? 'The block image will clear' : 'A saved item will be removed';
    document.getElementById('fg-pending-label').textContent = label + ' in:';
    FG.ui.startCountdown(document.getElementById('fg-pending-countdown'), p.until);
  }

  if (document.readyState !== 'loading') maybeInit();
  else document.addEventListener('DOMContentLoaded', maybeInit);
  function maybeInit() { if (document.getElementById('fg-options')) initOptionsPage(); }
})();
