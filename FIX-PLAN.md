# FocusGuard — Fix Plan: Instant Editing + UI Overhaul

**Author:** Kilo   **Status:** Plan (not yet implemented)   **Branch target:** new `fix/ux` branch off current state

## 1. Goal (from the request)

- Editing/saving settings — **adding, deleting, and changing time** — must be instant and friction-free.
- The 3-gate friction (password → 200-char typing → 24h delay) is the **default** for any action that
  removes protection: both **Disable Blocking** and **deleting a saved item** (removing a blocked site,
  clearing all active days, clearing the block image) go through it.
- Adding and editing settings (add site, change schedule/time, change redirect, change password, pick image)
  are **instant and ungated** — that is what made editing feel like a 10–20 min chore before.
- The options/popup UI is currently bad; redesign it to be clear, fast, and usable.

**Decision confirmed with user:** the 3-gate protocol is the baseline for *destructive* changes (disable + delete).
Edits stay instant; deletes are gated and armed for 24h before they apply.

---

## 2. Diagnosis (why it's painful today)

### 2.1 Editing is gated by the password every single time
`options.js:457-464` — when the page opens in *settings* mode it calls
`FG.ui.requirePassword({ title: 'Unlock settings' })`. So merely **opening** settings demands your
password. Three wrong tries → 30s cooldown (`options.js:240-265`). This is the primary source of the
"takes 10–20 minutes / hard to edit" complaint. The password gate belongs on Disable, not on Open/Edit.

### 2.2 Inconsistent save model
- Sites (`renderPresets`), days (`renderDays`), image (`wireImage`/`setImgMode`) save **immediately** via `store.set(...)`.
- Time, redirect, and password only commit on the footer **Save** button (`saveSettings()` → `collectPatch()`).
- In settings mode the footer still shows Back/Next **and** Save, and `showStep(1)` is called — all other
  cards are only visible because of a fragile CSS override (`options.css:399` `.card[hidden]{display:flex!important}`).
  The mixed model (some instant, some Save-gated, plus a stepper that makes no sense outside the wizard)
  is confusing and slow.

### 2.3 Status reports the wrong state (K-13)
After the K-01 fix, `isDisabledNow()` means strictly "the 24h delay elapsed" and ignores `blockingEnabled`.
- `popup.js:28` and `options.js:766` render status from `isDisabledNow()` alone, so a manually-disabled
  (`blockingEnabled === false`) blocker still shows **"Blocking is ON."**
- Fix: status must test `!s.blockingEnabled || FG.store.isDisabledNow()`.

### 2.4 Validation gaps
- **K-07 (malformed time fails open):** `validateStep()` only checks step 4 (redirect) and step 5 (password).
  The `time` inputs are never validated; a bad value saved to `storage` makes `inSchedule()` return `true`
  for everything (`background.js:51` "malformed -> treat as always on").
- **K-05 (redirect loop):** `hostBlocked()` exists but is only used for redirect validation in the wizard;
  with auto-save we must validate on every redirect change and refuse a blocked target (background.js
  already substitutes `example.com` as a last resort, but the user should be stopped at input).

### 2.5 General UI issues ("ui is bad")
- Stepper + Next/Back + Save is a wizard pattern forced onto routine editing.
- No live feedback that a change was applied (toast exists but isn't used for inline edits).
- Danger zone and normal settings are visually similar weight; the destructive action isn't clearly separated until you scroll.
- Popup toggle label logic is tangled (`popup.js:51-61`) and shares the K-13 bug.

---

## 3. Target UX

- **First run:** keep the guided 5-step wizard (sites → schedule → image → redirect → password), ending in Save.
  No gate (you're setting it up).
- **Settings mode (every later open):** a single scrollable page. No stepper, no Next/Back. **Everything
  auto-saves the moment you change it.** A small "Saved" confirmation appears per change.
- **Deleting a saved item** (remove a blocked site, clear all active days, clear block image) → **3-gate flow**;
  the deletion is *armed* for 24h (`store.requestDelete`) and only applied once the delay elapses. A
  "Scheduled removal" card shows the live countdown (no cancel). Only one pending deletion at a time.
- **Disable Blocking:** unchanged 3-gate flow (password → typing → 24h, no cancel).

---

## 4. Implementation Plan (by file)

### 4.1 `options.js` — the core change
- **Remove the open-gate.** Delete `options.js:457-464` (the `FG.ui.requirePassword({title:'Unlock settings'})`
  block). Settings open instantly.
- **Add `autoSave(patch, msg)` helper** that calls `store.set(patch)` and shows `FG.ui.toast(msg||'Saved','ok')`.
- **Make all controls auto-save:**
  - Sites: already instant — keep, but route through `autoSave` for consistent toasts.
  - Days: already instant — keep, route through `autoSave`.
  - Schedule time: on `change` (and `blur`), validate `HH:MM` via a new `validateTime()`; if valid → `autoSave({schedule:{start,end,days}})`; if invalid → show inline error and don't save.
  - Redirect: on `change`, validate URL + `hostBlocked()` (K-05); if ok → `autoSave({redirectUrl})`.
  - Image: keep current instant behavior.
  - Password: on `change` of both fields (or a small "Update password" button), validate length/match, then `store.setPassword(pw)`. Removing the password (both empty) is allowed.
- **Drop the stepper + nav machinery in settings mode.** Keep `setupStepper`/`setupNav` **only** for the
  first-run wizard. In settings mode, show all cards (remove `showStep(1)` and the `hidden` toggling that
  depends on it). Delete the now-unused `fg-dirty` flag and the "Times, redirect and password need Save"
  footnote text (`options.css:832-833`).
- **Fix status (K-13)** in `renderStatus()`: use
  `var off = s.blockingEnabled === false || FG.store.isDisabledNow();`
  and label ON/OFF accordingly. Keep the 24h-countdown card when `disabledUntil > now`.
- **Keep `runDisableFlow()` exactly as-is** — it is the only gated path.

### 4.2 `options.html` — simplify the shell
- Remove the `<nav id="fg-stepper">` reliance in settings mode (keep it for the wizard only, or hide via `data-mode`).
- Footer: keep **Save** only for wizard mode; in settings mode show only a static "All changes save automatically" note.
- Add `aria-live` region for the per-change "Saved" toast already exists (`toast()`).
- Danger zone card: make the Disable button visually distinct (already `btn--danger`); add a one-line
  reminder "Password + typing challenge + 24h wait required."

### 4.3 `popup.js` — fix status + simplify toggle (K-13)
- `render()`: compute `var off = s.blockingEnabled === false || store.isDisabledNow();` and show
  **Active** / **Disabled** from that. (Today it can show Active while `blockingEnabled===false`.)
- `els.toggle` handler: the branching is fine; just rely on the corrected `off` flag and the existing
  re-enable path. Keep `runDisableFlow()` for disable.
- Optionally add a tiny "Edit settings" affordance is already present (`fg-settings`).

### 4.4 `background.js` — validation already defensive
- No behavioral change required; it already substitutes `example.com` for a blocked redirect (K-05 last
  resort) and fails closed on cache. Leave as-is. (K-03/K-04 are infra-hardening, noted in §6 as optional.)

### 4.5 `lib/store.js` — no change needed
- `set()` / `setPassword()` already persist immediately. Auto-save relies on this. Leave as-is.

### 4.6 `options.css` / `popup.css` — UI polish
- Replace the stepper visual with a simple section list / anchored headings in settings mode.
- Add a `.fg-saved` inline indicator style (green check + "Saved") for per-field confirmation.
- Make the Danger zone card clearly separated (red left border / header) so the destructive action reads as distinct.
- Ensure the fragile `.card[hidden]{display:flex!important}` override (`options.css:399`) is removed and
  JS no longer hides cards in settings mode (so we don't depend on `!important` hacks).
- Keep all existing a11y (`:has()`, `prefers-reduced-motion`, `forced-colors`) — they're good.

---

## 5. What stays gated (must not regress)

- `FG.ui.runDisableFlow()` = password → typing → `store.requestDisable()` (24h, no cancel). Used by both the
  popup toggle (when active) and the options **Disable Blocking** button.
- Re-enable remains instant (`popup.js:51-57`).
- Verification: keep `test/checklist.md` section 5 (3-gate disable) fully intact.

---

## 6. Known considerations / out of scope

- **Soft-disable by emptying the list:** because edits are now ungated, a user can set `blockedSites` to
  empty and effectively stop blocking without gates. This is the accepted tradeoff of "gate only disable."
  If you later want to prevent that, gate the "remove all sites" action — out of scope for this fix.
- **K-03 / K-04 (background startup race / MV3 event page):** the manifest already lists
  `lib/hash.js`, `lib/store.js` before `background.js`, so libs load synchronously; `onBeforeRequest` reads
  the in-memory cache which defaults to safe values. Low risk; optional hardening (mirror cache to
  `storage.session`, treat "not warm" as block) can follow later.
- **K-11 (no password recovery):** keep the existing warning copy at the password field.
- **K-12 (`data_collection_permissions`):** already present in `manifest.json:11-14`; no action.

---

## 7. Testing / verification

Update `test/checklist.md`:
- New section: **Settings editing is instant & ungated** — open options (no password prompt), toggle a site,
  change start/end time, change redirect; confirm each persists without a Save click and without any gate.
- Update step 6.1/6.6 to assert status uses `blockingEnabled` OR `isDisabledNow()` (K-13 fix).
- Add: saving a malformed time is rejected with an inline error (K-07).
- Add: saving a redirect that is a blocked site is rejected (K-05).
- Keep all of section 5 (3-gate disable) and section 3 (block page) unchanged.
- Manual: load via `about:debugging`, run the flows, confirm zero console errors.

## 8. Suggested commit split (if committing)
- `fix(ui): remove settings password gate; make all edits auto-save`
- `fix(ui): correct ON/OFF status using blockingEnabled (K-13)`
- `fix(ui): validate schedule time and redirect target on save (K-07, K-05)`
- `style(ui): redesign options/popup for instant-edit workflow`
