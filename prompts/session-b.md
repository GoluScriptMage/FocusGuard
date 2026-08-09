# Session B Prompt — FocusGuard UI (options + popup)

Copy EVERYTHING below into a fresh Kilo session (working dir:
`/Users/goludhakad/Desktop/Projects/x-extension`):

---

Build the UI for the FocusGuard Firefox/Zen extension. The core libs already exist
(or will): `lib/hash.js` (attaches `window.FG.hash` with `hashPassword(pw)->Promise<{salt,hash,iter}>`
and `verify(pw,record)->Promise<boolean>`) and `lib/store.js` (attaches `window.FG.store`
with `DEFAULTS`, `load()`, `getCached()`, `set(patch)`, `subscribe(cb)`, `setPassword(pw)`,
`verifyPassword(pw)->Promise<boolean>`, `isDisabledNow()->boolean`, `requestDisable()`).
Read PLAN.md for the full contracts — do NOT change those APIs.

Create these files ONLY (do not touch manifest/background/lib/block-page):
- `options.html` — first-run wizard + settings. Loads `<script src="lib/hash.js">` then
  `<script src="lib/store.js">` then `options.js`. Sections: (1) choose blocked sites from
  preset list + custom add/remove, (2) schedule start/end time + day-of-week toggles,
  (3) block image URL or upload (store as data: URL via FileReader), (4) redirect URL,
  (5) set password (confirm), (6) Save. On first run (no settings) show wizard automatically.
- `options.css` — modern, dark, clean UI (CSS variables, no frameworks).
- `options.js` — on load `await FG.store.load()`; populate form from `FG.store.getCached()`.
  Any attempt to OPEN settings or SAVE or DISABLE must first pass the **Password gate**:
  modal prompting password, `await FG.store.verifyPassword(input)`; 3 wrong attempts => 30s
  cooldown using `sessionStorage` attempt counter. After password, to actually DISABLE blocking
  show the **Typing challenge**: a fixed random 200-char paragraph; user must type it EXACTLY in
  a textarea; any mismatch resets the field + shows error + shows elapsed timer. On perfect match,
  call `await FG.store.requestDisable()` which starts a **24h countdown** (store sets
  `disabledUntil=now+24h`, `blockingEnabled=false`); display live countdown, NO cancel button.
  Provide a "Disable Blocking" button that runs password->typing->24h. Provide "Save Settings"
  (also behind password gate) writing via `FG.store.set({...})`.
- `popup.html` — quick view: current status (Active/Disabled + remaining 24h if any),
  toggle "Enable/Disable" (disable runs same 3-gate flow as options), counts down.
- `popup.js` — `await FG.store.load()`; reflect status; "Enable" sets
  `FG.store.set({blockingEnabled:true, disabledUntil:0})` (no gates to re-enable);
  "Disable" opens the same password->typing->24h gate flow (reuse logic; can live in options.js
  exposed on `window.FG.ui` or duplicate minimally in popup.js).

Constraints: vanilla JS + CSS only, no build step, no external deps, no network calls.
Use `browser.*` APIs. Follow PLAN.md contracts exactly. When done, commit ONLY your files:
`git add options.html options.css options.js popup.html popup.js && git commit -m "feat(ui): options wizard, popup, and 3-gate disable flow"`.
Report what you built in <=5 lines.
