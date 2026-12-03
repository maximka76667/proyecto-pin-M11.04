# AVD-PIN · Entrega final: what is left

Status on 2026-12-02. **Deadline: January 2027** `[TO CONFIRM: exact date]`. Branch: `avd/rnf-02`. This file is the checklist; the plan, the rules and the logs are in `docs/AVD Entrega final/avd-entrega-final.md`.

## 1. Done (not yet verified by a run unless it says so)

- [x] Final-delivery working file created: `docs/AVD Entrega final/avd-entrega-final.md` (RNF-02 text for the memoria, plan, open questions, logs).
- [x] `docs/` reorganized into `AVD Entrega 2/` and `AVD Entrega final/`; cross-references updated.
- [x] **Colours, step 1:** every palette moved into `frontend/src/constants/theme.ts`. The old files (`expense-palette.ts`, `jomis.ts`, `onboarding.ts`, `glow.ts`) only re-export.
- [x] **Colours, merge:** each colour written once in `BaseColors` (34 values, checked: no duplicates); transparent versions through `withAlpha` (checked: reproduces the 11 previous `rgba` values exactly).
- [x] **Default design:** the dark lime design is `Theme`; `Jomis` is an alias; `Colors` / `useTheme()` return it. `ExpensePalette` takes the shared colours from `Theme`.
- [x] **Not RNF-02, found on the way:** web crash `Cannot read properties of undefined (reading 'outline')` fixed. Cause: a merge left the bottom bar with old Material icon names that the redesigned `NavigationIcon` does not know. Fixed in `frontend/src/lib/navigation.ts` (icon typed as `NavigationIconName`). In `bottom-nav.tsx`, the active tab now uses the tested rule `isTabActive`, and dead code was removed.
- [x] **Not RNF-02, found on the way:** `npx tsc --noEmit` failed with duplicate style keys in `frontend/src/app/transactions/index.tsx` (`balanceMessage`, `sectionTitle`). Same merge `7b5c45b`: it kept the redesign's styles and the tutorial branch's old ones, and the old ones (written later) won at runtime. Removed the old ones and an unused `balanceMessageButton`. **Visible change, intended:** the balance message and the MOVIMIENTOS / ESCÁNER titles now use the redesign's styles.

- [x] **Not RNF-02, found on the way (2026-12-02):** two checks of the team's UT1011 acceptance test (`frontend/src/lib/ut1011-gastos.test.ts`, PA-1011.01) read the bottom bar's source as text and no longer matched it. One already failed on `main` (it looked for `tab.href === pathname`, which a teammate replaced with `isTabActive` in `b23d12b` / `6d07535`); the other was caused by the merge into `avd/rnf-02` (it looked for the tab list inside `bottom-nav.tsx`, which now uses `NAV_TABS` from `lib/navigation.ts`, as the user chose). The test now reads the tab list from `lib/navigation.ts`, checks that the bar uses `NAV_TABS` and `isTabActive(tab.href, pathname)`, and checks the behaviour with `isTabActive('/transactions', '/transactions') === true`. Same acceptance criteria; passes with `npm test` (2026-12-02). **Tell the teammate who owns UT1011.**

## 2. Checks to run now (the user runs them)

- [ ] `cd frontend && npx tsc --noEmit`
- [ ] `npm run lint`: still expected to warn about `fetchUnreadCount` / `setUnread` in `bottom-nav.tsx` until decision 3.1 is made.
- [ ] `npm test`
- [ ] `npm run web`: the bottom bar shows its four icons, Calendario lights up on task pages, and **no screen changes appearance**.

## 3. Decisions pending

- [x] **Unread dot on the "Tú" tab:** removed. A teammate removed it on `main` (commits `b23d12b`, `6d07535`, 2026-12-02) and the merge into `avd/rnf-02` kept that. The merge also kept their tab-press rule (`tab.href !== pathname`, so Calendario opens Disponibilidad from a task page) and used `NAV_TABS` from `lib/navigation.ts` as the single tab list (user's choice).
- [x] **Design to validate (decided 2026-12-02):** the project is in its design stage; for RNF-02 **all pages are assumed dark**, with the dark lime `Theme` as the design. The screens that still use the light `Palette` (34 files) or `ExpensePalette` (19 files) will be converted by the redesign, not by this work.
- [ ] **Screen list for RNF-02**, to agree with the group (section 6 of the working file).
- [ ] **Lighthouse:** the new memoria text drops it; confirm.
- [ ] **Exact delivery date.**
- [x] Calendario tab target: kept as `/availability`, as the UT1698 tests require (the redesign commit `2d3a142` had `/chores`). Change only if the group decides otherwise.

## 4. Still to do

- [ ] **Manual check on a phone, all swipes:** swipe my task right (marks done), a short swipe (nothing happens), swipe a task to verify right (confirms) and left (opens "Rechazar tarea"), drag "Reasignar" (opens the plan). Simulated gestures were flaky in jsdom: `gestos.web.test.tsx` is out of `npm run test:web` and CI and runs only with `npm run test:web:gestos`.


### 4.1 Colours, step 2

- [~] **Not part of this delivery (user's decision):** only the redesigned pages were moved; the guard stays red for the rest and someone else fixes it. Replace the remaining colour literals in about 28 component files (about 90 literals) with names from `theme.ts`. Add a name to `BaseColors` / a group for each colour that is missing. No screen should change appearance. Do it in groups (dark screens, shared components, then light screens) and check after each. The light screens will be redone by the redesign, so their literals are the lowest priority.
  - [x] Group 1a (2026-12-02): `transactions/index.tsx`, `transactions/movements.tsx`, `expense-sheet.tsx`, `expense-form-cards.tsx`, `slide-button.tsx`, `reject-modal.tsx`, `tab-tour.tsx`. New in `theme.ts`: `Overlay.backdrop`, `Glow` (`LIME_GLOW` uses it), `ExpensePalette.danger` and `.handle`, base colour `iron`. Visual change: the dark backdrops of 0.62, 0.68 and 0.72 black became 0.65. `Theme` untouched (adding `#484848` to it would pair it with `border` at 2.58:1 and fail the contrast test).
  - [x] Group 1b (2026-12-02): the rest of the redesigned pages, `chores.tsx`, `availability.tsx`, `index.tsx`, `week-picker.tsx`, `trail-fill.tsx`. New in `theme.ts`: `Glass`, `TextOnColor`, `Overlay.tint`, `NoteColors`, `ChoreColors`, `Trails`, `ExpensePalette.dangerMuted`. Visual change: the home pop-up backdrop went from 0.62 to 0.65.
  - **Scope decided by the user on 2026-12-02: only already redesigned pages move their colours to `theme.ts`.** Pages still on the earlier light design keep theirs until they are redesigned. **The guard test keeps checking every file and stays red on purpose** because of those pages: its list (56 literals in 15 files by my count, to confirm with a run) is the to-do for whoever redesigns them, and CI fails until then. All redesigned pages are already clean.
- [x] **Guard test** (permanent, not a one-off `grep`): a Jest test that scans `frontend/src` (test files excluded) and fails if any file other than `theme.ts` writes a colour literal. It fails until step 2 is finished, and afterwards it stops the redesign from bringing hardcoded colours back. **Done:** `src/constants/colors.guard.test.ts`; red on purpose for the old pages (user's decision).
- [x] Colours moved in step 2 are named by meaning (`Overlay.backdrop`, `Status.danger`…), so the redesign only changes values in `theme.ts`. **Done** for the redesigned pages.

### 4.2 RNF-02 validation (tasks of the working file)

- [x] **Task 0, setup:** install `jest-axe` and `@testing-library/react-native` (exact versions to confirm against React 19.3 and Jest 30). **Done for jest-axe** (+ `@testing-library/react`, web build). React Native Testing Library depends on the Method 3 decision.
- [x] **Task 1, Method 2, contrast:** `frontend/src/constants/theme.contrast.test.ts`. It reads `Theme`, the default dark lime design (and the dark groups that take their colours from it), and reports the ratio of every text/background pair. Pass: 4.5:1 normal text, 3:1 large text. The light `Palette` is left out, because all pages are assumed dark. **Done:** 16 tests pass; lowest pair border/surface 3.41:1 (`resultados.md`).
- [ ] **Task 2, Method 3:** labels and roles of interactive elements on the agreed native screens (React Native Testing Library).
- [x] **Task 3, Method 1:** first prove axe on one screen of the web build in Jest (`react-native-web` + jsdom, a separate Jest project). Then one test per agreed screen.
  - Progress (2026-12-02): proven on Tareas; harness `frontend/src/a11y/screens.web.test.tsx`. Passing: Tareas, Tutorial, Disponibilidad de la casa, Plan de tareas. Disponibilidad (after fixing finding 1 (section 10 of the working file): the hour toggles have no `aria-checked` on the web, so screen readers did not hear which hours are marked). Then Movimientos, Dinero (plus its new-expense and settle-up cards, finding 2) and Inicio. **Done: 20 of 20 pass on 2026-12-02.**
  - [x] Fix finding 1: `aria-checked={on}` instead of `accessibilityState={{ checked: on }}` in `availability.tsx`. Applied and confirmed on 2026-12-02.
  - [x] Fix finding 2: the new-expense / edit-expense dialog (`CardModal`) had no accessible name; `aria-label` on its `Modal`, applied and confirmed on 2026-12-02. Observation, **not fixed** (same rule): by code reading, the other 12 files with `<Modal>` may also lack a dialog name; their dialogs only open on interaction and no test has opened them.
  - [x] Findings 3 and 4 (expense sheet and Movimientos delete confirmation without a dialog name): `aria-label` applied and confirmed on 2026-12-02.
  - [x] Root cause fixed everywhere on 2026-12-02 by the user's decision (finding 15): every `accessibilityState` with `checked` / `selected` / `expanded` / `busy` now uses its `aria-*` prop; guard test `src/a11y/accessibility-state.guard.test.ts` keeps it. Confirmed: the guard passes (2026-12-02).
- [ ] **Task 4, report:** counts per method, contrast table, violations, bugs and what happened to them, what was not done.

### 4.3 Memoria

- [ ] Rewrite the Method 2 limitation in section 3.2.2. The sentence "Hay 63 colores escritos directamente fuera de `theme.ts` … refactorización posterior a esta entrega" stops being true once step 2 is done: all colours will be in `theme.ts`, so the contrast test reaches them all.
- [ ] Results of the three methods, with the measured numbers only.
- [ ] Deferred Entrega 2 doc edits (section 8 of the working file): probably not needed now that Entrega 2 is delivered. Apply only if asked.

### 4.4 Commit and upload

- [ ] Commit the work on `avd/rnf-02` (the user runs git). Include the moved `docs/` folders: git currently sees the old Entrega 2 files as deleted and the new folders as untracked.
- [x] CI runs the Method 1 screen tests: step "Tests web (accesibilidad, RNF-02)" added to the frontend job of `.github/workflows/ci.yml` on 2026-12-02 (`npm run test:web -- --ci`, with `if: ${{ !cancelled() }}` so it runs even though the guard makes the previous "Tests" step fail on purpose). Not yet seen running on GitHub.
- [ ] Open the PR; CI must pass (backend build and tests, frontend `tsc`, lint and tests).
- [ ] Final read of the memoria for numbers that do not match the repo; upload.
