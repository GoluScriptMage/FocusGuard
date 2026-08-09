/* FocusGuard - lib/hash.js
 * Classic script. Attaches window.FG.hash
 *
 * Contract:
 *   FG.hash.hashPassword(password) -> Promise<{salt:string, hash:string, iter:number}>  // base64
 *   FG.hash.verify(password, record) -> Promise<boolean>                                // constant time
 *
 * PBKDF2-SHA256, 250000 iterations, 16 random salt bytes, 256-bit output, base64 via btoa.
 */
(function () {
  'use strict';

  var g = (typeof window !== 'undefined') ? window : self;
  g.FG = g.FG || {};

  var ITERATIONS = 250000;
  var SALT_BYTES = 16;
  var KEY_BITS = 256;

  function toBase64(bytes) {
    var bin = '';
    for (var i = 0; i < bytes.length; i++) {
      bin += String.fromCharCode(bytes[i]);
    }
    return btoa(bin);
  }

  function fromBase64(str) {
    var bin = atob(String(str));
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  }

  function deriveBits(password, saltBytes, iterations) {
    var enc = new TextEncoder();
    return crypto.subtle
      .importKey('raw', enc.encode(String(password)), { name: 'PBKDF2' }, false, ['deriveBits'])
      .then(function (key) {
        return crypto.subtle.deriveBits(
          {
            name: 'PBKDF2',
            salt: saltBytes,
            iterations: iterations,
            hash: 'SHA-256'
          },
          key,
          KEY_BITS
        );
      })
      .then(function (bits) {
        return new Uint8Array(bits);
      });
  }

  /** Constant-time comparison of two base64 strings. */
  function constantTimeEqual(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string') return false;
    var len = Math.max(a.length, b.length);
    var diff = a.length ^ b.length;
    for (var i = 0; i < len; i++) {
      var ca = i < a.length ? a.charCodeAt(i) : 0;
      var cb = i < b.length ? b.charCodeAt(i) : 0;
      diff |= (ca ^ cb);
    }
    return diff === 0;
  }

  function hashPassword(password) {
    var salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
    return deriveBits(password, salt, ITERATIONS).then(function (bits) {
      return {
        salt: toBase64(salt),
        hash: toBase64(bits),
        iter: ITERATIONS
      };
    });
  }

  function verify(password, record) {
    if (!record || typeof record !== 'object' || !record.salt || !record.hash) {
      return Promise.resolve(false);
    }
    var salt;
    try {
      salt = fromBase64(record.salt);
    } catch (e) {
      return Promise.resolve(false);
    }
    var iter = (typeof record.iter === 'number' && record.iter > 0) ? record.iter : ITERATIONS;
    return deriveBits(password, salt, iter)
      .then(function (bits) {
        return constantTimeEqual(toBase64(bits), String(record.hash));
      })
      .catch(function () {
        return false;
      });
  }

  g.FG.hash = {
    ITERATIONS: ITERATIONS,
    hashPassword: hashPassword,
    verify: verify
  };
})();
