# FocusGuard

A time-based site blocker for **Zen Browser** and **Firefox** (Manifest V3, Gecko).

FocusGuard blocks distracting sites during a schedule you define. Instead of a plain error page,
a blocked navigation is redirected to a full-screen **block page** (your own image + a countdown),
and when the countdown hits zero you are sent to a safe **redirect URL** of your choosing.

The point of FocusGuard is that turning it **off** is deliberately hard. Disabling requires passing
three friction gates in order: **password → 200-character typing challenge → 24-hour delay**.
Re-enabling, by contrast, is instant.

---

## Requirements

- Zen Browser, or Firefox **115.0** or newer (`strict_min_version: 115.0`)
- No build step, no dependencies, no network calls — vanilla JS/CSS loaded straight from disk

---

## Install in Zen (temporary add-on)

Temporary add-ons are the normal way to run an unsigned extension locally. They are removed when
the browser restarts, so you re-load after each restart.

1. Open Zen.
2. Go to `about:debugging` in the address bar.
3. In the left sidebar, click **This Firefox** (Zen is Firefox-based, so this is the correct entry).
4. Click **Load Temporary Add-on…**.
5. Navigate to this repository and select **`manifest.json`** (the one in the repo root — not the
   one inside any subfolder).
6. FocusGuard appears in the list with an **Inspect** button. Click **Inspect** to open the
   background script console; it should be free of errors.

To reload after editing files, press **Reload** next to FocusGuard on `about:debugging`.
To remove it, press **Remove**.

> Note: `about:debugging` shows the extension's internal UUID and its background console. Keep that
> tab open while testing — it is where background errors surface.

### Permanent install (optional)

For an install that survives restarts you need a signed `.xpi` from
[addons.mozilla.org](https://addons.mozilla.org), or a browser build that permits unsigned
extensions. That is out of scope for `v0.1.0`.

---

## Configure

Open the options page (from `about:addons` → FocusGuard → **Preferences**, or the **Settings** link
in the toolbar popup).

On first run a short wizard walks you through:

1. **Blocked sites** — pick from the preset list (`youtube.com`, `x.com`, `reddit.com`,
   `instagram.com`, `tiktok.com`, `facebook.com`, `twitch.tv`) and add or remove your own.
   Matching covers the exact host and its subdomains.
2. **Schedule** — a start time, an end time (`HH:MM`, active window is `[start, end)`), and which
   days of the week are active (1 = Monday … 7 = Sunday).
3. **Block image** — paste an image URL or upload a file (stored inline as a `data:` URL). If you
   leave this empty the block page falls back to a solid dark background.
4. **Redirect URL** — where the countdown sends you. Defaults to `https://github.com`.
5. **Block duration** — how many seconds the block page counts down before redirecting
   (default `7`).
6. **Password** — the key to the first friction gate. Stored only as a
   PBKDF2-SHA256 hash (250,000 iterations, random 16-byte salt); the plaintext is never persisted.

Settings live in `browser.storage.sync`, so they follow your Firefox Account if sync is on.

> **There is no password recovery.** If you forget it, you cannot pass gate 1. The only way out is
> to remove the extension and clear its storage.

### Toolbar popup

The popup shows current status (**Active** / **Disabled**, plus the remaining time on any pending
24-hour delay) and gives you the enable/disable controls described below.

---

## The gate flow (how you change anything)

The settings page opens **locked**. It shows only two actions, and **both** require the gate flow:

- **Change settings** — passes Gate 1 + Gate 2, then unlocks the editor for instant edits this
  session. Close and reopen and it locks again.
- **Disable Blocking** — passes all three gates, then starts the 24-hour countdown.

**Gate 1 — Password.** A modal asks for your password and verifies it against the stored PBKDF2
hash using a constant-time comparison. Three wrong attempts trigger a **30-second cooldown** before
you can try again (the attempt counter is kept in `sessionStorage`).

**Gate 2 — Typing challenge.** A fixed 200-character paragraph is displayed. You must retype it
**exactly** — every character, space and punctuation mark. Any mismatch clears the textarea and
shows an error, and an elapsed timer runs the whole time. There is no copy-paste shortcut worth
taking here; the friction is the feature.

**Gate 3 — 24-hour delay (Disable only).** Passing gates 1 and 2 calls `requestDisable()`, which
records `disabledUntil = now + 24h`. A live countdown is displayed. **There is no cancel button.**
Blocking stays fully active for those 24 hours; only once the countdown expires does blocking
actually stop.

**Re-enabling is free.** The popup's **Enable** button sets `blockingEnabled: true` and clears
`disabledUntil` immediately — no password, no typing, no waiting. Getting back on the wagon should
never be the hard part.

---

## How blocking works

A persistent background script registers a **blocking** `webRequest.onBeforeRequest` listener for
`main_frame` requests on `<all_urls>`. The decision is made synchronously from an in-memory settings
cache (no `await` on the hot path), in this order:

1. Blocking disabled → allow.
2. Today is not in the scheduled days → allow.
3. Current `HH:MM` is outside `[start, end)` → allow.
4. Hostname does not match any blocked site → allow.
5. Otherwise → redirect to
   `block-page.html?target=<original-url>&redirect=<safe-url>`.

The block page reads those query parameters, paints your image full-screen, counts down from
`blockDurationSec`, and then navigates to the redirect URL.

FocusGuard uses `webRequest` + `webRequestBlocking` (not `declarativeNetRequest`) and does not
inject content scripts or track browsing. Nothing leaves your machine.

---

## File layout

```
x-extension/
├── manifest.json            # MV3 manifest (gecko id: focusguard@zen.local)
├── background.js            # persistent background: blocking webRequest listener
├── lib/
│   ├── hash.js              # window.FG.hash — PBKDF2-SHA256 hashing + verify
│   └── store.js             # window.FG.store — settings schema, cache, gates state
├── block-page.html          # full-screen block page
├── block-page.js            # image + countdown → redirect
├── options.html             # first-run wizard + settings
├── options.css              # dark UI styling
├── options.js               # settings logic + 3-gate disable flow
├── popup.html               # toolbar popup
├── popup.js                 # status, enable (free) / disable (gated)
├── _locales/en/messages.json
├── assets/icons/            # icon16.png, icon48.png, icon128.png
├── test/
│   └── checklist.md         # manual test script + known issues
├── PLAN.md                  # design doc and API contracts
└── prompts/                 # build session prompts
```

All libraries are **classic scripts** (no ES modules) that attach to a global `window.FG`
namespace. HTML pages load `lib/hash.js` before `lib/store.js`, then their own script.

### Settings schema

```js
{
  enabled: true,
  blockedSites: ['youtube.com','x.com','reddit.com','instagram.com','tiktok.com','facebook.com','twitch.tv'],
  schedule: { start: '08:00', end: '23:00', days: [1,2,3,4,5,6,7] },
  blockDurationSec: 7,
  blockImageUrl: '',          // data: URL or http(s) image
  redirectUrl: 'https://github.com',
  password: null,             // { salt, hash, iter }
  disableRequestedAt: 0,
  disabledUntil: 0,
  blockingEnabled: true
}
```

---

## Testing

See [`test/checklist.md`](test/checklist.md) for the full manual test script, plus a **Known
issues** section listing defects found during verification.

## Version

`v1.0.0` — core only. No email notifications, stealth mode, per-site redirects, statistics, or
temporary override.
