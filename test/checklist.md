# FocusGuard — Manual Test Checklist

Version under test: **v1.0.0**
Target: **Zen Browser** (Firefox-based, Gecko ≥ 115)
Tester: ______________   Date: ______________   Build/commit: ______________

Mark each step **PASS** / **FAIL** / **BLOCKED** and record notes. Anything that fails should be
mirrored into [Known issues](#known-issues) at the bottom.

---

## Automated pre-check results

Run before the manual pass. First against `agent-a@9f33282`, then re-run against `agent-c@08de593`
(Agent A's core plus the K-01/K-02 fixes, exported to a clean directory). Agent B's UI had not
landed for either run.

| Check | Command | Result |
|---|---|---|
| Manifest parses | `python3 -c "import json;json.load(open('manifest.json'))"` | **PASS** |
| Add-on linter | `npx web-ext lint --source-dir .` | **PASS** — 0 errors, 0 notices, 1 warning |
| Icons are real PNGs | signature + `IHDR` dimension check | **PASS** — 16×16, 48×48, 128×128 |
| `_locales/en/messages.json` parses | `json.load` | **PASS** |
| Loads in Zen | `npx web-ext run --firefox /Applications/Zen.app/Contents/MacOS/zen` | **PASS** — `installTemporaryAddon: {"addon":{"id":"focusguard@zen.local"}}`, `Installed … as a temporary add-on` |
| Background starts cleanly | Zen stderr during the run above | **PASS** — no `[FocusGuard]` errors, no `background init failed` |

The single linter warning is `MISSING_DATA_COLLECTION_PERMISSIONS`: Firefox wants
`browser_specific_settings.gecko.data_collection_permissions` in the manifest. It does not block a
temporary load; it will block an addons.mozilla.org submission. FocusGuard collects nothing, so the
fix is to declare `{"required": ["none"]}`.

Two caveats on that load test:

- It ran with `popup.html` and `options.html` absent (Agent B's files). Zen installs the add-on
  anyway and only fails when the toolbar button or the **Preferences** entry is used, so steps 1.7
  and 1.8 still have to be done by hand once the UI lands.
- `web-ext run` uses a **fresh temporary profile**, not your daily `~/Library/Application
  Support/zen` profile, and it drives the same remote-debugging install path that
  `about:debugging` uses rather than the UI itself. It proves the manifest and background script
  are sound; it does not substitute for the `about:debugging` pass in section 1.

> **Timezone note for testers:** the default schedule is `08:00`–`23:00` in the *browser's local
> time*. This machine's clock reads UTC, so a test run in the small hours will block nothing until
> you widen the window as described in step 2.3.

---

## 0. Setup

| # | Step | Expected | Result |
|---|------|----------|--------|
| 0.1 | `python3 -c "import json;json.load(open('manifest.json'))"` from the repo root | Exits 0, no output | ☐ |
| 0.2 | Every path referenced by `manifest.json` exists (`background.scripts`, `action.default_popup`, `action.default_icon.*`, `icons.*`, `options_ui.page`, `web_accessible_resources[].resources`, and `_locales/<default_locale>/messages.json`) | All present | ☐ |
| 0.3 | `assets/icons/icon16.png`, `icon48.png`, `icon128.png` begin with the PNG signature `89 50 4E 47` and decode at 16/48/128 px | Real PNGs, correct dimensions | ☐ |
| 0.4 | Legacy `extension/` directory and root `rules.json` have been deleted | Not present | ☐ |
| 0.5 | Pick a test site from `blockedSites` that you can safely visit (e.g. `reddit.com`) | — | ☐ |

---

## 1. Load with no console errors

*Acceptance criterion: "Loads in Zen via temporary add-on with NO console errors."*

| # | Step | Expected | Result |
|---|------|----------|--------|
| 1.1 | Open Zen → `about:debugging` → **This Firefox** | Debugging page loads | ☐ |
| 1.2 | **Load Temporary Add-on…** → select repo-root `manifest.json` | FocusGuard listed; no red error banner; no "There was an error during installation" dialog | ☐ |
| 1.3 | Click **Inspect** → **Console** tab | Zero errors and zero warnings from the extension. Specifically no `ReferenceError: FG is not defined`, no `TypeError: ... is undefined` | ☐ |
| 1.4 | In the same console run `browser.runtime.getManifest().version` | `"1.0.0"` | ☐ |
| 1.5 | In the same console run `FG.store.getCached()` | Returns the settings object, not `undefined` | ☐ |
| 1.6 | Confirm the toolbar action icon renders (not a generic puzzle piece) | Custom icon visible | ☐ |
| 1.7 | Click the toolbar icon → popup opens; right-click → **Inspect** the popup | Popup renders; popup console clean | ☐ |
| 1.8 | `about:addons` → FocusGuard → **Preferences** | Options page opens; its console is clean | ☐ |

---

## 2. First-run configuration

| # | Step | Expected | Result |
|---|------|----------|--------|
| 2.1 | Open options with no saved settings | First-run wizard appears automatically (not the plain settings form) | ☐ |
| 2.2 | Select preset blocked sites, add a custom domain, remove one | List updates live | ☐ |
| 2.3 | Set schedule to a window that **includes now** (e.g. `00:00`–`23:59`, all 7 days) | Accepted | ☐ |
| 2.4 | Set a block image (URL first, then try an uploaded file) | URL accepted; upload converts to a `data:` URL. **Note the file size** — see Known issue K-06 | ☐ |
| 2.5 | Set redirect URL to `https://github.com` and `blockDurationSec` to `7` | Accepted | ☐ |
| 2.6 | Set a password (with confirmation field), then **Save** | Save succeeds | ☐ |
| 2.7 | In the background console: `FG.store.getCached().password` | An object `{salt, hash, iter}` — **never** the plaintext password | ☐ |
| 2.8 | Reload the options page | All values persist | ☐ |

---

## 3. Blocked site during the active window → block page → redirect

*Acceptance criterion: "Visiting a blocked site during the window → redirected to block-page (image + countdown) → safe URL."*

Precondition: blocking enabled, current time inside the schedule, today in `schedule.days`.

| # | Step | Expected | Result |
|---|------|----------|--------|
| 3.1 | Navigate the address bar to `https://reddit.com` | Navigation is intercepted; the site never renders | ☐ |
| 3.2 | Inspect the resulting URL | `moz-extension://<uuid>/block-page.html?target=https%3A%2F%2Freddit.com%2F&redirect=https%3A%2F%2Fgithub.com` | ☐ |
| 3.3 | Observe the page | Configured image fills the viewport, full-screen | ☐ |
| 3.4 | Observe the countdown | Counts down from `7` to `0`, one second per tick | ☐ |
| 3.5 | Wait for `0` | Browser navigates to `https://github.com` | ☐ |
| 3.6 | Clear `blockImageUrl`, save, repeat 3.1 | Solid dark background fallback; countdown still works | ☐ |
| 3.7 | Try a **subdomain**: `https://www.reddit.com` and `https://old.reddit.com` | Both blocked | ☐ |
| 3.8 | Try a **near-miss** host that merely ends with a blocked domain (e.g. `notreddit.com`, or `myx.com` with `x.com` blocked) | **Not** blocked (`hostMatches` requires an exact host or a true `.domain` suffix) | ☐ |
| 3.9 | Visit a non-blocked site (e.g. `https://wikipedia.org`) | Loads normally | ☐ |
| 3.10 | Confirm sub-resources are unaffected: on a normal page, images/scripts from a blocked domain | Only top-level (`main_frame`) navigations are redirected | ☐ |
| 3.11 | Leave the browser idle for ~1 minute (long enough for the background event page to suspend), then repeat 3.1 | Still blocked — see Known issues K-03 and K-04 (fail-open window on wake) | ☐ |
| 3.12 | Set `redirectUrl` to a **blocked** site (e.g. `https://youtube.com`), save, then navigate to `https://reddit.com` | Should be rejected at save time. Currently produces an infinite block-page loop — see Known issue K-05. Press Esc / close the tab to escape | ☐ |

---

## 4. Outside the window / disabled → normal navigation

*Acceptance criterion: "Outside window / disabled → normal navigation."*

| # | Step | Expected | Result |
|---|------|----------|--------|
| 4.1 | Change the schedule so **now is outside** it (e.g. start and end both an hour in the future), save | Accepted | ☐ |
| 4.2 | Navigate to `https://reddit.com` | Loads normally, no block page | ☐ |
| 4.3 | Restore an all-day window; uncheck **today** in `schedule.days`, save | Accepted | ☐ |
| 4.4 | Navigate to `https://reddit.com` | Loads normally | ☐ |
| 4.5 | Re-check today, save, navigate again | Blocked again | ☐ |
| 4.6 | Boundary: set `end` to the current `HH:MM` exactly | **Not** blocked — the window is `[start, end)`, end-exclusive | ☐ |
| 4.7 | Boundary: set `start` to the current `HH:MM` exactly | Blocked — start is inclusive | ☐ |
| 4.8 | Overnight window (`22:00`–`06:00`) at 23:00, and again at 03:00 | Blocked at both times (`inSchedule` wraps when `start > end`) | ☐ |
| 4.9 | Enter a malformed time such as `25:00` or `8am` and save | Should be rejected by the options UI. If it saves, the schedule silently becomes always-on — see Known issue K-07 | ☐ |
| 4.10 | Clear every day from `schedule.days` and save | Nothing is blocked (empty day list matches nothing) | ☐ |

---

## 5. Disabling requires all three gates

*Acceptance criterion: "Disabling requires password + perfect 200-char typing + 24h countdown; no cancel."*

### 5a. Gate 1 — password

| # | Step | Expected | Result |
|---|------|----------|--------|
| 5.1 | Click **Disable Blocking** (options or popup) | Password modal appears first — no way to skip it | ☐ |
| 5.2 | Enter the **wrong** password | Rejected with an error; typing challenge is **not** shown | ☐ |
| 5.3 | Enter the wrong password twice more (3 total) | 30-second cooldown starts; the submit control is disabled and a countdown is displayed | ☐ |
| 5.4 | Try to submit during the cooldown | Blocked, even with the correct password | ☐ |
| 5.5 | Close and reopen the popup/options during the cooldown | Cooldown still enforced (attempt counter lives in `sessionStorage`) | ☐ |
| 5.6 | Wait out the 30 s, enter the **correct** password | Accepted; proceeds to gate 2 | ☐ |
| 5.7 | Check `sessionStorage` after success | Attempt counter reset to 0 | ☐ |
| 5.8 | Attempt to open/save settings | Same password gate is enforced there too | ☐ |

### 5b. Gate 2 — 200-character typing challenge

| # | Step | Expected | Result |
|---|------|----------|--------|
| 5.9 | Inspect the displayed paragraph | Exactly **200 characters** (verify with `document.querySelector('<selector>').textContent.length`) | ☐ |
| 5.10 | Type a prefix correctly, then one wrong character | Textarea resets to empty; error message shown | ☐ |
| 5.11 | Observe the elapsed timer | Runs continuously from the moment the challenge opens; does **not** reset on error | ☐ |
| 5.12 | Type 199 of 200 characters and submit | Rejected — must be an exact, complete match | ☐ |
| 5.13 | Type the text with a trailing space or different capitalisation | Rejected | ☐ |
| 5.14 | Type it perfectly | Accepted; proceeds to gate 3 | ☐ |

### 5c. Gate 3 — 24-hour delay, no cancel

| # | Step | Expected | Result |
|---|------|----------|--------|
| 5.15 | Immediately after passing gate 2 | Live countdown to `disabledUntil` displayed (≈ 23:59:59 remaining) | ☐ |
| 5.16 | Look for any cancel/abort/undo control | **None exists** anywhere in options or popup | ☐ |
| 5.17 | In the background console: `FG.store.getCached().disabledUntil` | ≈ `Date.now() + 86400000` | ☐ |
| 5.18 | **Critical:** navigate to `https://reddit.com` right now | **Still blocked.** Blocking must remain fully active for the whole 24 h — regression test for K-01 | ☐ |
| 5.19 | Close and reopen the popup | Countdown persists and continues from the correct value | ☐ |
| 5.20 | Restart Zen, re-load the temporary add-on, open the popup | Countdown survives the restart (it is stored, not in-memory) | ☐ |
| 5.21 | Run the disable flow a second time while a countdown is pending | Does not reset or extend the deadline in the user's favour | ☐ |
| 5.22 | **Time-travel test:** in the background console set the deadline into the past — `await FG.store.set({disabledUntil: Date.now() - 1000})` | `FG.store.isDisabledNow()` → `true` | ☐ |
| 5.23 | Navigate to `https://reddit.com` | Loads normally — blocking is now off | ☐ |
| 5.24 | Sanity check the default state: `await FG.store.set({blockingEnabled:true, disabledUntil:0}); FG.store.isDisabledNow()` | `false` | ☐ |

---

## 6. Re-enable from the popup needs no gates

*Acceptance criterion: "Re-enable from popup works without gates."*

| # | Step | Expected | Result |
|---|------|----------|--------|
| 6.1 | With blocking disabled, open the popup | Status reads **Disabled** — see Known issue K-13 | ☐ |
| 6.2 | Click **Enable** | Takes effect instantly — no password, no typing challenge, no delay | ☐ |
| 6.3 | Background console: `FG.store.getCached()` | `blockingEnabled === true` **and** `disabledUntil === 0` | ☐ |
| 6.4 | Navigate to `https://reddit.com` | Blocked again immediately | ☐ |
| 6.5 | Enable while a 24 h countdown is still pending | Countdown is cleared and blocking resumes | ☐ |
| 6.6 | Popup status text | Reads **Active** (and reads **Disabled** whenever `blockingEnabled` is false — see K-13) | ☐ |

---

## 7. Regression sweep

| # | Step | Expected | Result |
|---|------|----------|--------|
| 7.1 | Browse five ordinary sites for a few minutes | No perceptible navigation latency from the blocking listener | ☐ |
| 7.2 | Background console after the sweep | Still no errors | ☐ |
| 7.3 | Open a blocked site in a new tab, a new window, and a private window | Blocked in all three | ☐ |
| 7.4 | Restore-session with a blocked tab open | Blocked on restore | ☐ |
| 7.5 | Reload the add-on from `about:debugging` | Settings survive; no errors | ☐ |

---

## Known issues

Found while reviewing `v0.1.0` against the code committed on `agent-a` (`9f33282` → `31b8e5e`).
**Owner** indicates whose files need the fix — this checklist's author does not edit those files.

### Fixed during this review

Both blockers raised against `9f33282` were fixed by Agent A and re-verified here.

**K-01 — The 24-hour delay was bypassed the moment it started.** ✅ Fixed in `31b8e5e`.
`requestDisable()` used to write `blockingEnabled: false`, and the hot path bailed out on exactly
that flag — so passing the password and typing gates switched blocking off instantly and the
24-hour wait protected nothing. `requestDisable()` now sets only `disableRequestedAt` and
`disabledUntil`, `isDisabledNow()` returns `true` only once `disabledUntil` has elapsed, and
`background.js:109-110` checks the master switch and the delay separately. Re-verify with step 5.18.

**K-02 — No `options_ui` entry in the manifest.** ✅ Fixed in `9b88e0f`.
`"options_ui": { "page": "options.html", "open_in_tab": true }` is now present, so `about:addons`
will expose a **Preferences** button once Agent B's `options.html` lands. Re-verify with step 1.8.

### High

**K-13 — `isDisabledNow()` no longer reports the master switch (owner: Agent B, `popup.js` /
`options.js`).**
A contract change introduced by the K-01 fix. `isDisabledNow()` used to mean "blocking is off for
any reason"; it now means strictly "the 24-hour delay has elapsed" and deliberately ignores
`blockingEnabled`. Any UI that renders status from `isDisabledNow()` alone will show **Active**
while `blockingEnabled === false`. The popup must test
`!s.blockingEnabled || FG.store.isDisabledNow()` instead. Covered by steps 6.1 and 6.6.

**K-03 — Startup race: the blocking listener fails open until the libs finish loading
(owner: Agent A, `background.js:10-12, 96-98, 138-171` + `manifest.json:22-26`).**
The manifest declares only `"scripts": ["background.js"]`, so `background.js` injects `lib/hash.js`
and `lib/store.js` at runtime with dynamic `<script>` tags and flips a `ready` flag when the
promise chain resolves. The `webRequest` listener is registered synchronously *before* that, and
its first statement is `if (!ready) return;` — every navigation during the load window is
**allowed through**. On a fast machine the window is short, but it reopens every time the
background page is respawned, and a restore-session with a blocked tab can land squarely inside it.
*Suggested fix:* declare the libraries in the manifest instead —
`"scripts": ["lib/hash.js", "lib/store.js", "background.js"]` — which loads them synchronously
before any listener is registered, and drop the dynamic loader entirely. Covered by steps 1.3, 1.5,
3.11 and 7.4.

**K-04 — MV3 background pages are event pages, not persistent (owner: Agent A).**
`PLAN.md` and the header comment in `background.js` both describe a "persistent" background script,
but under Manifest V3 in Gecko a `background.scripts` entry is a non-persistent **event page**
(`"persistent": true` is MV2-only). If the page is suspended and woken, the module-scoped `ready`
flag and the in-memory cache in `store.js` start over from scratch, and the wake path is
asynchronous while the blocking decision must be returned synchronously — i.e. K-03's fail-open
window recurs on every wake. Verify with step 3.11 after a genuine idle period. *Mitigations to
consider:* declare the libs in the manifest (K-03), mirror the cache into `storage.session`, and
treat "cache not warm yet" as **block** rather than allow.

### Medium

**K-05 — A blocked `redirectUrl` creates an infinite redirect loop
(owner: Agent B, `options.js` validation).**
Nothing stops the user from setting `redirectUrl` to a site that is itself in `blockedSites` (or a
subdomain of one). The block page then navigates to it, `onBeforeRequest` intercepts that
navigation, and the block page loads again — forever. *Suggested fix:* validate on save in the
options UI and refuse a redirect target that `hostMatches()` would block. Covered by step 3.12.

**K-06 — Uploaded block images silently fall back from `storage.sync` to `storage.local`
(owner: Agent A, `lib/store.js:93-105`; Agent B, `options.js`).**
`set()` writes every settings key as its own top-level item, and the wizard stores an uploaded image
as an inline `data:` URL in `blockImageUrl`. `storage.sync` caps items at roughly 8 KB, so any real
photo makes the write reject. `storageSet()` catches that, flips `useLocal = true` and rewrites to
`storage.local` — the save appears to succeed, but from then on **all** settings live in local
storage, sync silently stops working, and the copy left in `storage.sync` is stale. Nothing surfaces
this to the user. *Suggested fix:* keep `blockImageUrl` in `storage.local` by design, and/or
downscale the upload and reject anything over a few kilobytes with a visible error. Covered by
step 2.4.

**K-07 — Malformed schedule times fail open (owner: Agent A, `background.js:49-51`).**
`inSchedule()` returns `true` when `start` or `end` fails to parse, with the comment
"malformed -> treat as always on". That is the safe default for a blocker, but combined with a free
text field it means a typo in the options form silently changes the active window instead of
reporting an error. *Suggested fix:* validate `HH:MM` in the options UI before saving. Covered by
step 4.9.

### Low

**K-08 — `enabled` is dead weight (owner: Agent A, `lib/store.js:25`).**
The schema carries both `enabled` and `blockingEnabled`, but nothing in `background.js` reads
`enabled`. The unused flag invites a future bug where one is toggled and the other is not. Drop it
or give it a documented meaning.

**K-09 — `block-page.html` is web-accessible to all origins (owner: Agent A, `manifest.json:40-48`).**
`"matches": ["<all_urls>"]` is required for the `webRequest` redirect to work, but it also lets any
page probe for the extension via its UUID. Accepted for `v0.1.0`; worth revisiting if stealth is
ever added.

**K-10 — Untracked leftovers from the old scaffold.**
`extension/background.js` and `extension/rules.json` still sit in the working tree. They are no
longer tracked by git, so they will not ship in the repo, but `about:debugging` loads the whole
directory and any future `.xpi` would sweep them in. *Suggested fix:* delete the `extension/`
directory. Covered by step 0.4.

**K-11 — No password recovery (by design).**
Only the PBKDF2 hash is stored, so a forgotten password cannot be reset — the only escape is
removing the extension and clearing its storage. Documented in `README.md`; the options wizard
should warn the user at the point where the password is set.

**K-12 — `data_collection_permissions` missing (owner: Agent A, `manifest.json`).**
The only warning from `web-ext lint`. Harmless for local temporary loads, but required for any
future AMO submission. FocusGuard collects nothing, so add
`"data_collection_permissions": { "required": ["none"] }` under
`browser_specific_settings.gecko`.

### Verified as *not* issues

Checked because `PLAN.md` left them ambiguous; the committed code handles all of them correctly.

- **Default state is not "disabled".** `isDisabledNow()` guards `disabledUntil > 0`
  (`store.js:220`), so the default `disabledUntil: 0` does not read as an expired deadline.
- **Hostname matching does not over-match.** `hostMatches()` requires an exact host or a true
  `.domain` suffix (`background.js:80-81`), so `notreddit.com` is not caught by `reddit.com`.
- **Overnight schedules work.** `inSchedule()` wraps when `start > end` (`background.js:55-56`).
- **`disableRequestedAt` is written.** `requestDisable()` records it (`store.js:229`).
- **The block page cannot be used as an open redirect.** `safeUrl()` accepts only `http:` and
  `https:` (`block-page.js:16-23`), so a crafted `?redirect=javascript:…` is ignored.
- **Icons are real PNGs.** `assets/icons/icon{16,48,128}.png` carry a valid signature and decode at
  16×16, 48×48 and 128×128. (The old `extension/assets/icons/*.png` were text placeholders.)
- **`default_locale` is satisfied.** `_locales/en/messages.json` exists and parses.

---

## Sign-off

| Criterion (from `PLAN.md`) | Result |
|---|---|
| Loads in Zen via temporary add-on with no console errors | ☐ |
| Blocked site during the window → block page (image + countdown) → safe URL | ☐ |
| Outside the window / disabled → normal navigation | ☐ |
| Disabling requires password + perfect 200-char typing + 24 h countdown, no cancel | ☐ |
| Re-enable from the popup works without gates | ☐ |

Tester signature: ______________________
