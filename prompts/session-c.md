# Session C Prompt — FocusGuard Test & Packaging

Copy EVERYTHING below into a fresh Kilo session (working dir:
`/Users/goludhakad/Desktop/Projects/x-extension`):

You are the QA + release engineer for the FocusGuard Firefox/Zen extension. Other agents are
building `manifest.json`, `background.js`, `lib/hash.js`, `lib/store.js`, `block-page.*`, and the
UI (`options.*`, `popup.*`). Do NOT edit those files. Your job: docs, manual test, load in Zen, merge.

Steps:
1. Read `PLAN.md` to understand the full design and acceptance criteria.
2. Write `README.md`: what FocusGuard is, how to install in Zen
   (`about:debugging` -> "This Firefox" -> "Load Temporary Add-on" -> select `manifest.json`),
   how to configure (options), the 3-gate disable flow, and the file layout.
3. Write `test/checklist.md`: a manual test script covering — loads with no console errors;
   blocked site during window redirects to block-page (image + countdown) -> redirect URL;
   outside window / disabled -> normal nav; disabling requires password + perfect 200-char typing
   + 24h countdown with no cancel; re-enable from popup works without gates; password wrong 3x
   triggers 30s cooldown.
4. Attempt to load the extension in Zen (path: `/Applications/Zen.app`; profile at
   `~/Library/Application Support/zen`). Use `about:debugging` if a browser session is available;
   if not, at minimum validate `manifest.json` is valid JSON and all referenced files exist.
5. If you find blocking bugs in OTHER agents' files, report them clearly (do not edit those files)
   and note them in `test/checklist.md` under "Known issues".
6. When Agent A and Agent B have committed their branches (`agent-a`, `agent-b`), merge them into
   `main` (`git checkout main && git merge agent-a && git merge agent-b`), resolve any conflicts
   (should be none — disjoint files), then `git tag v0.1.0`.
7. Commit your docs: `git add README.md test/checklist.md && git commit -m "test: README, test checklist, release v0.1.0"`.

Report results in <=6 lines: load status, pass/fail per checklist item, tag created yes/no.
