# FocusGuard — Implementation Plan (Zen / Firefox MV3)

## Goal
Build a Firefox/Zen WebExtension "FocusGuard" that blocks distracting sites during a
configured time window and redirects to a full-screen image + countdown → safe URL.
Disabling blocking requires 3 friction gates: Password → 200-char Typing Challenge → 24h delay.

## Confirmed decisions
- **Architecture**: MV3, Firefox-optimized. `webRequest` + `webRequestBlocking` with a
  **persistent background script** (`background: { scripts: [...] }`, NOT service_worker).
  No DNR, no content-script tracking (core-only).
- **API**: `browser.*` (Firefox-native promises).
- **Hashing**: native `WebCrypto PBKDF2-SHA256` (250k iters, random 16B salt) in `lib/hash.js`.
- **Block page**: full-screen image only + countdown → redirect.
- **Scope**: Core only. No email / stealth / per-site redirect / stats / override.

## Repo & git strategy
- Repo already exists at `/Users/goludhakad/Desktop/Projects/x-extension` (not yet a git repo).
- Orchestrator (this session): `git init`, initial commit of current state, then create
  branches `agent-a`, `agent-b`, `agent-c` from `main`.
- **Each agent works only on its own files and commits only those files** (disjoint file
  ownership → safe parallel commits, no merge conflicts).
- After all three land, merge branches into `main`, then tag `v0.1.0`.
- Commit message style: `feat(core): ...`, `feat(ui): ...`, `test: ...`.

## File ownership (no overlaps)
**Agent A — Core & Blocking**
- `manifest.json` (rewrite — see spec below)
- `background.js`
- `lib/hash.js`
- `lib/store.js`
- `block-page.html`
- `block-page.js`
- `_locales/en/messages.json`
- `assets/icons/icon16.png`, `icon48.png`, `icon128.png` (placeholder PNGs via node snippet)
- DELETE old `extension/` dir and `rules.json` (no longer used)

**Agent B — UI**
- `options.html`, `options.js`, `options.css` (first-run wizard + settings + 3-gate disable)
- `popup.html`, `popup.js` (quick enable/disable + status + gate entry)

**Agent C — Test & Packaging**
- `README.md`
- `test/checklist.md` (manual test script)
- Verify load in Zen via `about:debugging` → "Load Temporary Add-on" → select `manifest.json`
- Run the full flow; commit results; final merge + tag

## Shared API contracts (Agent B/C depend on these — fixed, do not change)
All libs are **classic scripts** (no ES modules) that attach to a global `window.FG` namespace.
HTML pages load them via `<script src="lib/hash.js"></script>` then `<script src="lib/store.js"></script>`.

### `lib/hash.js` → `window.FG.hash`
```
FG.hash.hashPassword(password) -> Promise<{salt:string, hash:string, iter:number}>  // base64
FG.hash.verify(password, record) -> Promise<boolean>   // constant-time compare
```
Salt = 16 random bytes; PBKDF2-SHA256, 250000 iterations, 256-bit output; base64-encode with `btoa`.

### `lib/store.js` → `window.FG.store`
```
FG.store.DEFAULTS  // settings schema (below)
FG.store.load() -> Promise<settings>            // read storage.sync, populate in-memory cache
FG.store.getCached() -> settings                 // SYNCHRONOUS (used by background hot path)
FG.store.set(patch) -> Promise<settings>         // merge + persist + update cache
FG.store.subscribe(cb)                           // browser.storage.onChanged -> cb(cache)
FG.store.setPassword(pw) -> Promise<void>        // stores {password:{salt,hash,iter}}
FG.store.verifyPassword(pw) -> Promise<boolean>  // false if no password set
FG.store.isDisabledNow() -> boolean              // blockingEnabled===false OR now>=disabledUntil
FG.store.requestDisable() -> Promise<void>        // sets disabledUntil=now+24h, blockingEnabled=false
```
Settings schema (DEFAULTS):
```
{
  enabled: true,
  blockedSites: ['youtube.com','x.com','reddit.com','instagram.com','tiktok.com','facebook.com','twitch.tv'],
  schedule: { start:'08:00', end:'23:00', days:[1,2,3,4,5,6,7] },
  blockDurationSec: 7,
  blockImageUrl: '',            // data: URL or http(s) image
  redirectUrl: 'https://github.com',
  password: null,               // {salt,hash,iter}
  disableRequestedAt: 0,
  disabledUntil: 0,
  blockingEnabled: true
}
```

### `background.js` behavior
- On load: `FG.store.load()`; `FG.store.subscribe(()=>{})` to keep cache fresh.
- `browser.webRequest.onBeforeRequest.addListener(fn, {urls:['<all_urls>'], types:['main_frame']}, ['blocking'])`.
- `fn(details)`: SYNCHRONOUS decision (no await in hot path — read `FG.store.getCached()`):
  - if `!s.blockingEnabled` → return (allow)
  - if current weekday not in `s.schedule.days` → allow
  - if current HH:MM outside `[start, end)` → allow
  - if hostname (from `new URL(details.url).hostname`) does not match any `s.blockedSites`
    (match subdomain OR exact OR suffix) → allow
  - else `return { redirectUrl: browser.runtime.getURL('block-page.html') + '?' + URLSearchParams({target:details.url, redirect:s.redirectUrl}) }`
- `manifest.json` must include `browser_specific_settings.gecko.id` (e.g. `focusguard@zen.local`)
  and `strict_min_version: "115.0"`.

### `block-page.js` behavior
- Read `target` and `redirect` from `location.search`.
- `await FG.store.load()`; set full-screen background `img` src = `s.blockImageUrl` (fallback solid color).
- Countdown from `s.blockDurationSec`; on 0 → `window.location.href = redirect`.
- If no image set, show solid dark background.

### Gate flow (implemented in options.js / popup.js using FG.store + FG.hash)
1. **Password gate**: modal; `FG.store.verifyPassword(input)`. 3 wrong attempts → 30s cooldown
   (track attempts in `sessionStorage`). Opening settings / disabling triggers this.
2. **Typing challenge**: show a fixed random 200-char paragraph; textarea must match EXACTLY;
   any mismatch → reset field + show error; show elapsed timer.
3. **24h delay**: on passing both → `FG.store.requestDisable()`; show live countdown to
   `disabledUntil`; NO cancel button. After 24h, `isDisabledNow()` returns true (blocking off).
- Re-enabling (popup): set `blockingEnabled:true`, clear `disabledUntil` (no gates needed to re-enable).

## Placeholder icon generation (Agent A)
Create `assets/icons/` with solid-color PNGs using node (no deps):
```js
// gen-icons.js  (run with: node gen-icons.js)
const zlib=require('zlib'),fs=require('fs');
function png(size,hex){
  const r=parseInt(hex.slice(1,3),16),g=parseInt(hex.slice(3,5),16),b=parseInt(hex.slice(5,7),16);
  const row=(1+size*4),raw=Buffer.alloc(row*size);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){const o=y*row+x*4+1;raw[o]=r;raw[o+1]=g;raw[o+2]=b;raw[o+3]=255;}
  const idat=zlib.deflateSync(raw);
  function chunk(type,data){const len=Buffer.alloc(4);len.writeUInt32BE(data.length);const t=Buffer.from(type);
    const crc=Buffer.alloc(4);crc.writeUInt32BE(crc32(Buffer.concat([t,data]))>>>0);
    return Buffer.concat([len,t,data,crc]);}
  function crc32(buf){let c=~0;for(let i=0;i<buf.length;i++){c^=buf[i];for(let k=0;k<8;k++)c=(c>>>1)^(0xEDB88320&-(c&1));}return ~c;}
  const sig=Buffer.from([137,80,78,71,13,10,26,10]);
  const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(size,0);ihdr.writeUInt32BE(size,4);ihdr[8]=8;ihdr[9]=2;
  return Buffer.concat([sig,chunk('IHDR',ihdr),chunk('IDAT',idat),chunk('IEND',Buffer.alloc(0))]);
}
fs.mkdirSync('assets/icons',{recursive:true});
[16,48,128].forEach(s=>fs.writeFileSync(`assets/icons/icon${s}.png`,png(s,'#5b8def')));
```

## manifest.json (Agent A — full rewrite)
```json
{
  "manifest_version": 3,
  "name": "FocusGuard",
  "version": "0.1.0",
  "description": "Time-based site blocker for Zen/Firefox with friction gates to disable.",
  "browser_specific_settings": { "gecko": { "id": "focusguard@zen.local", "strict_min_version": "115.0" } },
  "permissions": ["webRequest", "webRequestBlocking", "storage", "tabs"],
  "host_permissions": ["<all_urls>"],
  "background": { "scripts": ["background.js"] },
  "action": { "default_popup": "popup.html", "default_icon": { "16":"assets/icons/icon16.png","48":"assets/icons/icon48.png","128":"assets/icons/icon128.png" } },
  "icons": { "16":"assets/icons/icon16.png","48":"assets/icons/icon48.png","128":"assets/icons/icon128.png" },
  "web_accessible_resources": [{ "resources": ["block-page.html"], "matches": ["<all_urls>"] }]
}
```
(No `content_scripts`, no `declarative_net_request`, no `service_worker`.)

## Acceptance criteria
- Loads in Zen via temporary add-on with NO console errors.
- Visiting a blocked site during the window → redirected to block-page (image + countdown) → safe URL.
- Outside window / disabled → normal navigation.
- Disabling requires password + perfect 200-char typing + 24h countdown; no cancel.
- Re-enable from popup works without gates.

## Parallel execution (see prompts/ for copy-paste)
- **Session 2 (Agent B — UI)**: implement options + popup per contracts.
- **Session 3 (Agent C — Test/Packaging)**: README + load in Zen + verify + merge/tag.
- This session runs **Agent A (Core)** first, commits, then the others merge cleanly.
