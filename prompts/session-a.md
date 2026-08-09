# Session A Prompt — FocusGuard Core (reference / this session)

Run by the orchestrator session. Builds the blocking core. Files (ONLY these):
`manifest.json` (full rewrite per PLAN.md), `background.js`, `lib/hash.js`, `lib/store.js`,
`block-page.html`, `block-page.js`, `_locales/en/messages.json`, placeholder icons, and DELETE
the old `extension/` dir + `rules.json`.

Key contracts (see PLAN.md for full detail):
- `lib/hash.js` -> `window.FG.hash`: `hashPassword(pw)->Promise<{salt,hash,iter}>` (base64,
  PBKDF2-SHA256, 250k iters, 16B salt), `verify(pw,record)->Promise<boolean>` (constant-time).
- `lib/store.js` -> `window.FG.store`: DEFAULTS schema, `load()`, `getCached()` (sync hot-path),
  `set(patch)`, `subscribe(cb)`, `setPassword(pw)`, `verifyPassword(pw)`, `isDisabledNow()`,
  `requestDisable()` (sets disabledUntil=now+24h, blockingEnabled=false).
- `background.js`: persistent script; on load `FG.store.load()` + `subscribe`; register
  `webRequest.onBeforeRequest` (urls `<all_urls>`, types `main_frame`, ['blocking']) with a
  SYNCHRONOUS decision reading `FG.store.getCached()`: if `!blockingEnabled` allow; if weekday not
  in schedule.days allow; if HH:MM outside [start,end) allow; if hostname not in blockedSites
  (subdomain/exact/suffix match) allow; else `return {redirectUrl: browser.runtime.getURL('block-page.html')+'?'+URLSearchParams({target,redirect})}`.
- `block-page.*`: read target/redirect from query; full-screen image (`FG.store` blockImageUrl,
  fallback solid color); countdown `blockDurationSec`; then `window.location.href=redirect`.
- Generate placeholder PNG icons via the node snippet in PLAN.md.

Commit: `git add manifest.json background.js lib block-page.html block-page.js _locales assets && git commit -m "feat(core): webRequest blocking, PBKDF2 hash, block page"`.
Report in <=5 lines.
