/* FocusGuard - lib/store.js
 * Classic script. Attaches window.FG.store
 * Requires lib/hash.js to be loaded first (for setPassword / verifyPassword).
 *
 * Contract:
 *   FG.store.DEFAULTS
 *   FG.store.load()            -> Promise<settings>   (reads storage, fills in-memory cache)
 *   FG.store.getCached()       -> settings            (SYNCHRONOUS - background hot path)
 *   FG.store.set(patch)        -> Promise<settings>
 *   FG.store.subscribe(cb)     -> unsubscribe fn      (storage.onChanged -> cb(cache))
 *   FG.store.setPassword(pw)   -> Promise<void>
 *   FG.store.verifyPassword(pw)-> Promise<boolean>
 *   FG.store.isDisabledNow()   -> boolean
 *   FG.store.requestDisable()  -> Promise<void>
 */
(function () {
  'use strict';

  var g = (typeof window !== 'undefined') ? window : self;
  g.FG = g.FG || {};

  var DAY_MS = 24 * 60 * 60 * 1000;
  // Keys too large for the ~8 KB storage.sync per-item cap. Kept in local storage
  // by design so an uploaded block image never silently breaks sync (K-06).
  var LOCAL_KEYS = ['blockImageUrl'];

  var DEFAULTS = {
    blockedSites: [
      'youtube.com',
      'x.com',
      'reddit.com',
      'instagram.com',
      'tiktok.com',
      'facebook.com',
      'twitch.tv'
    ],
    schedule: { start: '08:00', end: '23:00', days: [1, 2, 3, 4, 5, 6, 7] },
    blockDurationSec: 7,
    blockImageUrl: '',
    redirectUrl: 'https://github.com',
    password: null,
    disableRequestedAt: 0,
    disabledUntil: 0,
    blockingEnabled: true,
    isLocked: false,
    // A deletion that has passed the 3-gate flow but is still inside its 24h
    // wait. Mirrors disabledUntil: the change only applies once `until` elapses.
    pendingDelete: null // { kind: 'site'|'days'|'image', value, until }
  };

  function clone(v) {
    if (v === null || typeof v !== 'object') return v;
    if (Array.isArray(v)) return v.map(clone);
    var out = {};
    for (var k in v) {
      if (Object.prototype.hasOwnProperty.call(v, k)) out[k] = clone(v[k]);
    }
    return out;
  }

  /** Shallow merge, with one level of merging for the `schedule` object. */
  function mergeSettings(base, patch) {
    var out = clone(base);
    if (!patch || typeof patch !== 'object') return out;
    for (var k in patch) {
      if (!Object.prototype.hasOwnProperty.call(patch, k)) continue;
      var v = patch[k];
      if (k === 'schedule' && v && typeof v === 'object' && !Array.isArray(v)) {
        out.schedule = Object.assign({}, out.schedule || {}, clone(v));
      } else {
        out[k] = clone(v);
      }
    }
    return out;
  }

  // ---- in-memory cache (always a valid settings object) --------------------
  var cache = clone(DEFAULTS);
  var loaded = false;
  var loadPromise = null;
  var useLocal = false; // flipped to true if storage.sync is unavailable
  var subscribers = [];
  var listening = false;

  // Reads sync + local and merges (local wins). Local holds large keys like
  // blockImageUrl so they never hit the sync per-item size cap (K-06).
  function readStores() {
    return Promise.all([
      browser.storage.sync.get(null).catch(function () { return {}; }),
      browser.storage.local.get(null).catch(function () { return {}; })
    ]).then(function (res) {
      var sync = res[0] || {};
      var local = res[1] || {};
      var merged = {};
      for (var k in sync) merged[k] = sync[k];
      for (var k in local) merged[k] = local[k];
      return merged;
    });
  }

  // Splits keys: LOCAL_KEYS -> storage.local, everything else -> storage.sync
  // (falling back to local if sync is unavailable).
  function writeStores(obj) {
    var syncObj = {};
    var localObj = {};
    for (var k in obj) {
      if (LOCAL_KEYS.indexOf(k) !== -1) localObj[k] = obj[k];
      else syncObj[k] = obj[k];
    }
    var chain = Promise.resolve();
    if (Object.keys(syncObj).length) {
      chain = chain.then(function () {
        return browser.storage.sync.set(syncObj).catch(function () {
          return browser.storage.local.set(syncObj);
        });
      });
    }
    if (Object.keys(localObj).length) {
      chain = chain.then(function () {
        return browser.storage.local.set(localObj);
      });
    }
    return chain;
  }

  function notify() {
    for (var i = 0; i < subscribers.length; i++) {
      try {
        subscribers[i](cache);
      } catch (e) {
        console.error('[FocusGuard] subscriber error', e);
      }
    }
  }

  function ensureListening() {
    if (listening) return;
    listening = true;
    try {
      browser.storage.onChanged.addListener(function (changes, areaName) {
        if (areaName !== 'sync' && areaName !== 'local') return;
        var patch = {};
        var touched = false;
        for (var key in changes) {
          if (!Object.prototype.hasOwnProperty.call(changes, key)) continue;
          if (!Object.prototype.hasOwnProperty.call(DEFAULTS, key)) continue;
          touched = true;
          patch[key] = ('newValue' in changes[key]) ? changes[key].newValue : DEFAULTS[key];
        }
        if (!touched) return;
        cache = mergeSettings(cache, patch);
        notify();
      });
    } catch (e) {
      console.error('[FocusGuard] storage.onChanged unavailable', e);
    }
  }

  function load() {
    loadPromise = readStores()
      .then(function (stored) {
        var patch = {};
        if (stored && typeof stored === 'object') {
          for (var key in DEFAULTS) {
            if (Object.prototype.hasOwnProperty.call(stored, key)) patch[key] = stored[key];
          }
        }
        cache = mergeSettings(DEFAULTS, patch);
        loaded = true;
        ensureListening();
        return cache;
      })
      .catch(function (err) {
        console.error('[FocusGuard] store.load failed, using defaults', err);
        loaded = true;
        ensureListening();
        return cache;
      });
    return loadPromise;
  }

  function ready() {
    return loaded ? Promise.resolve(cache) : (loadPromise || load());
  }

  function getCached() {
    return cache;
  }

  function set(patch) {
    var next = mergeSettings(cache, patch);
    cache = next;
    var toWrite = {};
    for (var key in DEFAULTS) {
      if (Object.prototype.hasOwnProperty.call(DEFAULTS, key)) toWrite[key] = cache[key];
    }
    ensureListening();
    return writeStores(toWrite)
      .catch(function (err) {
        console.error('[FocusGuard] store.set failed', err);
      })
      .then(function () {
        notify();
        return cache;
      });
  }

  function subscribe(cb) {
    if (typeof cb !== 'function') return function () {};
    subscribers.push(cb);
    ensureListening();
    return function unsubscribe() {
      var i = subscribers.indexOf(cb);
      if (i >= 0) subscribers.splice(i, 1);
    };
  }

  function setPassword(pw) {
    if (!pw) return set({ password: null }).then(function () {});
    if (!g.FG.hash || typeof g.FG.hash.hashPassword !== 'function') {
      return Promise.reject(new Error('FG.hash not loaded'));
    }
    return g.FG.hash.hashPassword(String(pw)).then(function (record) {
      return set({ password: record });
    }).then(function () {});
  }

  function verifyPassword(pw) {
    return ready().then(function (s) {
      if (!s.password) return false;
      if (!g.FG.hash || typeof g.FG.hash.verify !== 'function') return false;
      return g.FG.hash.verify(String(pw == null ? '' : pw), s.password);
    });
  }

  // Blocking stays ACTIVE while a 24h disable countdown is running. It only
  // switches off once `disabledUntil` has elapsed. `blockingEnabled` is a
  // separate master switch (popup re-enable sets it + clears disabledUntil).
  function isDisabledNow() {
    var s = cache;
    if (typeof s.disabledUntil === 'number' && s.disabledUntil > 0 && Date.now() >= s.disabledUntil) {
      return true;
    }
    return false;
  }

  function requestDisable() {
    var now = Date.now();
    return set({
      disableRequestedAt: now,
      disabledUntil: now + DAY_MS
    }).then(function () {});
  }

  // Arm a deletion that has already passed the 3-gate flow. The change is held
  // for 24h (matching the disable delay) before it is actually applied.
  function requestDelete(kind, value) {
    return set({
      pendingDelete: { kind: kind, value: value, until: Date.now() + DAY_MS }
    }).then(function () {});
  }

  // Apply a pending deletion whose 24h wait has elapsed. Returns the applied
  // record (or null if nothing was due). Safe to call on page load.
  function applyPendingDelete() {
    var p = cache.pendingDelete;
    if (!p || typeof p.until !== 'number') return Promise.resolve(null);
    if (Date.now() < p.until) return Promise.resolve(null);
    var patch = { pendingDelete: null };
    if (p.kind === 'site') {
      patch.blockedSites = cache.blockedSites.filter(function (x) { return x !== p.value; });
    } else if (p.kind === 'days') {
      patch.schedule = Object.assign({}, cache.schedule || {}, { days: [] });
    } else if (p.kind === 'image') {
      patch.blockImageUrl = '';
    }
    return set(patch).then(function () { return p; });
  }

  function reset() {
    cache = clone(DEFAULTS);
    return Promise.all([
      browser.storage.sync.clear().catch(function () {}),
      browser.storage.local.clear().catch(function () {})
    ]).then(function () {
      return set(DEFAULTS);
    }).then(function () {
      notify();
      return cache;
    });
  }

  g.FG.store = {
    DEFAULTS: DEFAULTS,
    DAY_MS: DAY_MS,
    load: load,
    ready: ready,
    getCached: getCached,
    set: set,
    reset: reset,
    subscribe: subscribe,
    setPassword: setPassword,
    verifyPassword: verifyPassword,
    isDisabledNow: isDisabledNow,
    requestDisable: requestDisable,
    requestDelete: requestDelete,
    applyPendingDelete: applyPendingDelete
  };
})();
