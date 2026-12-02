# AVD-PIN · Entrega final · Resultados medidos (RNF-02)

Only results from real runs, with date and who ran them. Plans, rules and the implementation log are in `avd-entrega-final.md`; what is left is in `avd-entrega-final-pendiente.md`. This file is updated after every run.

Environment: Node 24.18.1, Jest 30, `jest-expo` 58, `react-native-web` 0.21.4, `jest-axe` 11 (axe-core 4.12). Branch `avd/rnf-02`.

---

## 1. Method 2 · Contrast of the default palette (`Theme`)

Test: `frontend/src/constants/theme.contrast.test.ts` (run with `npm test`). Run by the user on 2026-12-02: **passing, 16 tests** (3 rule tests + 13 pairs).

| Foreground | Background | Measured ratio | Minimum | Result |
|---|---|---|---|---|
| text | background | 17.40:1 | 4.5:1 | pass |
| text | surface | 12.08:1 | 4.5:1 | pass |
| text | surfaceBehind | 14.16:1 | 4.5:1 | pass |
| textSecondary | background | 10.08:1 | 4.5:1 | pass |
| textSecondary | surface | 7.00:1 | 4.5:1 | pass |
| textSecondary | surfaceBehind | 8.20:1 | 4.5:1 | pass |
| onLime | lime | 18.70:1 | 4.5:1 | pass |
| border | background | 4.91:1 | 3:1 | pass |
| border | surface | **3.41:1** | 3:1 | pass (smallest margin) |
| border | surfaceBehind | 3.99:1 | 3:1 | pass |
| limeBorder | background | 10.72:1 | 3:1 | pass |
| limeBorder | surface | 7.45:1 | 3:1 | pass |
| limeBorder | surfaceBehind | 8.72:1 | 3:1 | pass |

Pairs are derived from the key names of `Theme`, so a redesign is tested without editing the test. Not covered: colours painted over transparent layers.

## 2. Colours outside `theme.ts` (guard test)

Test: `frontend/src/constants/colors.guard.test.ts` (run with `npm test`). It checks every file and is **red on purpose** until the pages not yet redesigned are redesigned (user's decision, 2026-12-02).

| Run (2026-12-02, by the user) | Colour literals outside `theme.ts` | Files |
|---|---|---|
| First run | 106 | 27 |
| After moving the colours of the first group of redesigned files (1a) | 91 | 20 |
| After moving the colours of every redesigned file (1b) | not run yet (my count: about 56, all in pages not yet redesigned) | (my count: 15) |

## 3. Method 1 · axe on the web version of the redesigned screens

Tests: `frontend/src/a11y/screens.web.test.tsx` and `frontend/src/a11y/gestos.web.test.tsx` (run with `npm run test:web`; on CI since 2026-12-02, step "Tests web (accesibilidad, RNF-02)", not yet seen running on GitHub). Criterion: 0 violations of impact critical or serious. Colour contrast is not part of it: jest-axe turns it off because it does not work in jsdom.

Last complete run, by the user on 2026-12-02: **93 of 93 pass** in 2 files (20 first; 22 with the bottom bar and the tutorial tour; 28 with three Movimientos interaction states; 36 with four Inicio interaction states; 40 with two Dinero interaction states; 56 with a server-error variant of the 8 screens that load data; 66 with five Inicio action tests; 70 with two Disponibilidad action tests; 76 with three settle-up action tests; 82 with three Tareas tests; 88 with three WCAG 2.5.1 checks; 93 with five real gestures in `gestos.web.test.tsx`; all with 0 violations after the fixes).

| Screen or state | Renders on the web | axe, critical or serious |
|---|---|---|
| Inicio | yes | 0 |
| Disponibilidad | yes | 0 (after fixing finding 1) |
| Disponibilidad de la casa | yes | 0 |
| Tareas | yes | 0 |
| Plan de tareas | yes | 0 |
| Dinero | yes | 0 |
| Dinero · nuevo gasto | yes | 0 (after fixing finding 2) |
| Dinero · saldar cuentas | yes | 0 |
| Movimientos | yes | 0 |
| Tutorial | yes | 0 |
| Movimientos · detalle de un gasto (expense sheet open) | yes | 0 (after fixing finding 3) |
| Movimientos · editar gasto (edit card open) | yes | 0 |
| Movimientos · confirmar borrado (confirmation open) | yes | 0 (after fixing finding 4) |
| Inicio · nueva nota (form open) | yes | 0 (after fixing finding 8) |
| Inicio · nota abierta (note open) | yes | 0 (after fixing finding 9) |
| Inicio · borrar nota (confirmation open) | yes | 0 (after fixing findings 5 and 7) |
| Inicio · aviso abierto (notification open) | yes | 0 (after fixing finding 6) |
| Dinero · detalle de un gasto (expense sheet open) | yes | 0 |
| Dinero · confirmar borrado (confirmation open) | yes | 0 (after fixing finding 10) |
| Barra inferior y recorrido del tutorial (drawn by the app shell) | yes | 0 |

Redesigned routes tested: 8 of 8 (by counting the files that import the new palette, `_layout.tsx` excluded), plus 2 extra states of Dinero.

## 4. Coverage of Method 1 (code rendered while axe checked)

Command: `npm run test:web:cov`. Scope: files in `src/app` and `src/components` that import the new palette, without `_layout.tsx` (22 files on 2026-12-02).

| Run (2026-12-02, by the user) | Statements | Branches | Functions | Lines |
|---|---|---|---|---|
| **Before this work: no web or accessibility tests existed** | **0 %** | **0 %** | **0 %** | **0 %** |
| First run with the 20 tests, measured over the wrong set (all of `src/app` and `src/components`, light pages included) | 25.01 % | 19.42 % | 23.18 % | 25.59 % |
| **Same 20 tests, scoped to the redesigned files** (22 files) | **53.41 %** | **45.68 %** | **44.42 %** | **54.48 %** |
| 28 tests: + bottom bar and tutorial tour, + Movimientos with the expense sheet, the edit card and the delete confirmation open | **59.87 %** | **52.15 %** | **49.9 %** | **61.09 %** |
| 36 tests: + Inicio with the new-note form, an opened note, the delete-note confirmation and an opened notification | **60.93 %** | **52.77 %** | **51.66 %** | **62.05 %** |
| 40 tests: + Dinero with the expense sheet and its delete confirmation open, + a pending payment notice in the settle-up card | **61.00 %** | **52.41 %** | **51.66 %** | **62.12 %** |
| 56 tests: + a « · error del servidor» variant of the 8 screens that load data (every request fails) | **62.16 %** | **53.94 %** | **52.25 %** | **63.12 %** |
| 66 tests: + Inicio actions (share a note, accept and reject a swap, dismiss a notification, show all notes), each checking the request sent and the screen after it | **63.89 %** | **55.37 %** | **54.4 %** | **64.89 %** |
| 70 tests: + Disponibilidad actions (mark an hour and save; choose another day, with a WCAG 4.1.2 state check) | **65.25 %** | **55.73 %** | **56.16 %** | **66.38 %** |
| 76 tests: + Dinero settle-up actions (notify a payment, confirm one, reject one), each with a WCAG 4.1.2 dialog check | **66.9 %** | **58.39 %** | **57.5 %** | **68.13 %** |
| 82 tests: + Tareas (show completed with an `aria-expanded` check, another day with a selected-state check, next week), + the `accessibilityState` fix everywhere | **67.48 %** | **58.83 %** | **58.86 %** | **68.69 %** |
| 88 tests: + WCAG 2.5.1 checks (verify, reassign and mark done without dragging) and the card fixes | **69.18 %** | **60.54 %** | **60.73 %** | **70.33 %** |
| 93 tests in 2 files: + 5 real gestures (`gestos.web.test.tsx`: swipe to mark done, short swipe does nothing, swipe to confirm, swipe to reject, drag the reassign button; later found flaky in jsdom; the gesture file was taken out of `npm run test:web` and CI, so this row is not the final figure) | **73.46 %** | **65.07 %** | **66.15 %** | **74.7 %** |
| **Final (stable suite, CI): 96 tests in `screens.web.test.tsx`** (88 + 4 tutorial entries + the rest; gestures out of the run) | **72.37 %** | **62.5 %** | **64.99 %** | **73.64 %** |

Per file, scoped run with 20 tests (file names as Jest printed them; some are cut by Jest):

| File | Statements | Branches | Functions | Lines |
|---|---|---|---|---|
| app/availability.tsx | 50.41 | 51.13 | 50 | 49.54 |
| app/chores.tsx | 66.66 | 63.63 | 56.71 | 67.23 |
| app/index.tsx | 42.85 | 46.15 | 27.86 | 46.01 |
| app/tutorial.tsx | 62.96 | 41.17 | 60 | 65.38 |
| app/availability/house.tsx | 81.53 | 57.14 | 81.81 | 80.7 |
| app/chores/list.tsx | 58.15 | 52.38 | 45.76 | 58.92 |
| app/transactions/index.tsx | 49.61 | 44.92 | 30.23 | 52.99 |
| app/transactions/movements.tsx | 65.75 | 63.15 | 50 | 67.18 |
| components/bottom-nav.tsx | 0 | 0 | 0 | 0 |
| components/expense-form-cards.tsx | 11.76 | 14.28 | 30 | 12.9 |
| components/expense-sheet.tsx | 22.22 | 2.27 | 7.14 | 24 |
| components/…tor.tsx (loading indicator) | 100 | 66.66 | 100 | 100 |
| components/…ard.tsx (notched card) | 55.81 | 20 | 63.63 | 55.26 |
| components/…dal.tsx (reject modal) | 70 | 29.41 | 25 | 70 |
| components/settle-up.tsx | 64.44 | 52.57 | 70.83 | 63.09 |
| components/slide-button.tsx | 57.14 | 18.18 | 36 | 56.92 |
| components/swipe-row.tsx | 61.9 | 36.23 | 38.88 | 62.5 |
| components/tab-tour.tsx | 0 | 0 | 0 | 0 |
| components/trail-fill.tsx | 44.44 | 58.33 | 16.66 | 50 |
| components/transaction-form.tsx | 51.56 | 53.92 | 52.94 | 52.38 |
| components/tutorial-illustration.tsx | 59.61 | 55.88 | 59.09 | 60.78 |
| components/week-picker.tsx | 78.57 | 100 | 66.66 | 78.57 |

Reading: what is not rendered was not checked by axe. Most of the gap is UI that only appears after an interaction (dialogs, the expense sheet, expanded rows) and the bar and tour drawn by the app shell. Goal set by the user: as close to 100 % as possible within this scope.

## 5. Findings

| # | Found by | What | Impact (axe) | Outcome |
|---|---|---|---|---|
| 1 | Method 1 · Disponibilidad | Hour toggles exposed as checkboxes without `aria-checked`: screen readers did not hear which hours are marked | critical (`aria-required-attr`) | Fixed and confirmed (2026-12-02) |
| 2 | Method 1 · Dinero · nuevo gasto | Dialog without accessible name: screen readers announced only "dialog" | serious (`aria-dialog-name`) | Fixed and confirmed (2026-12-02) |
| 3 | Method 1 · Movimientos · detalle de un gasto | Expense sheet dialog without accessible name | serious (`aria-dialog-name`) | Fixed and confirmed (2026-12-02) |
| 4 | Method 1 · Movimientos · confirmar borrado | Delete confirmation dialog without accessible name | serious (`aria-dialog-name`) | Fixed and confirmed (2026-12-02) |
| 5 | Method 1 · Inicio · borrar nota | Delete-note confirmation dialog without accessible name | serious (`aria-dialog-name`) | Fixed and confirmed (2026-12-02) |
| 6 | Method 1 · Inicio · aviso abierto | Notification detail dialog without accessible name | serious (`aria-dialog-name`) | Fixed and confirmed (2026-12-02) |
| 7 | Method 1 · Inicio · borrar nota | Stacked dialogs: the note dialog stays underneath with `aria-modal` but no `dialog` role | `aria-allowed-attr` | Fixed and confirmed (2026-12-02): one dialog at a time, cancel reopens the note |
| 8 | Method 1 · Inicio · nueva nota | New-note dialog without accessible name | serious (`aria-dialog-name`) | Fixed and confirmed (2026-12-02) |
| 9 | Method 1 · Inicio · nota abierta | Opened-note dialog without accessible name | serious (`aria-dialog-name`) | Fixed and confirmed (2026-12-02) |
| 10 | Method 1 · Dinero · confirmar borrado | Dinero's delete confirmation dialog without accessible name | serious (`aria-dialog-name`) | Fixed and confirmed (2026-12-02) |
| 11 | Method 1 · Disponibilidad · otro día (WCAG 4.1.2 check, not axe) | The selected day button exposes no state: screen readers cannot tell which day is being edited | WCAG 4.1.2 (level A) | Fixed and confirmed (2026-12-02) |
| 12 | Method 1 · Dinero · settle-up actions (WCAG 4.1.2 check, not axe) | The settle-up confirmation (`react-native-paper` `Dialog`) is not announced as a dialog (no `role="dialog"`) | WCAG 4.1.2 (level A) | Fixed and confirmed (2026-12-02): React Native `Modal` instead of Paper `Dialog` (visual check in the app not reported yet) |
| 13 | Method 1 · Tareas · otro día (WCAG 4.1.2 check, not axe) | In the week picker, the selected day exposes no state: screen readers cannot tell which day is shown | WCAG 4.1.2 (level A) | Fixed and confirmed (2026-12-02) |
| 14 | Method 1 · Tareas · completadas (WCAG 4.1.2 check, not axe) | The "Completadas" toggle does not expose whether it is open: screen readers cannot tell if the completed tasks are shown | WCAG 4.1.2 (level A) | Fixed and confirmed (2026-12-02) |
| 15 | Root cause of 1, 11, 13, 14 (user's decision) | Every remaining `accessibilityState` with `checked` / `selected` / `expanded` / `busy` lost that state on the web | WCAG 4.1.2 (level A) | Fixed in 10 files (attribute chosen by role) and kept by a new guard test; confirmed (2026-12-02): guard passes |
| 16 | Method 1 · Tareas · reasignar sin deslizar (WCAG 2.5.1 check, not axe) | The "Reasignar" slide button does nothing on a `click` (Enter / Space, assistive tools); a mouse or finger tap works | WCAG 2.1.1, 2.5.1 (level A) | Fixed and confirmed (2026-12-02): `onClick` = same as a tap |
| 17 | Method 1 · Tareas · marcar hecha sin deslizar · axe | An expanded task card is a button containing another control (the details link) | serious (`nested-interactive`) | Fixed and confirmed (2026-12-02): only the header is the button, the details go beside it |
| 18 | Method 1 · Tareas · verificar sin deslizar (WCAG 2.5.1 check, not axe) | A flatmate's task to verify can only be confirmed or rejected by swiping | WCAG 2.5.1 (level A) | Fixed and confirmed (2026-12-02): Confirmar / Rechazar buttons in the expanded card, swiping kept |
| 19 | Gestures · swipe a task to verify to the left | The "Rechazar tarea" dialog has no accessible name | serious (`aria-dialog-name`) | Fixed and confirmed (2026-12-02) |
| 20 | Method 3 · Tareas (native) | The week arrows "Semana anterior" / "Semana siguiente" have no role: a screen reader does not say they are buttons | (Method 3: no role) | Fixed and confirmed (2026-12-02) |
| 21 | Method 3 · Inicio (native) | Notification cards and swap buttons without role | (Method 3) | Fixed and confirmed (2026-12-02) |
| 22 | Method 3 · Disponibilidad (both) (native) | "Volver" without role | (Method 3) | Fixed and confirmed (2026-12-02) |
| 23 | Method 3 · Plan (native) | 32 buttons without role (actions, week arrows, days) | (Method 3) | Fixed and confirmed (2026-12-02) |
| 24 | Method 3 · Dinero (native) | 5 kinds of buttons/rows without role | (Method 3) | Fixed and confirmed (2026-12-02) |
| 25 | Method 3 · Saldar cuentas (native) | Debt rows without role | (Method 3) | Fixed and confirmed (2026-12-02) |
| 26 | Method 3 · Movimientos (native) | Back arrow without role or name; rows without role | (Method 3) | Fixed and confirmed (2026-12-02) |
| 27 | Method 3 · Nuevo gasto (native) | Whole form read as one element (nested pressables); ✕ without role or name; chips, people, buttons without role | (Method 3) | Fixed and confirmed (2026-12-02) |
| 28 | Method 3 · Inicio · note dialogs (native) | Close ✕ without role or name; "Compartir nota", "Borrar nota para todos" without role | (Method 3) | Fixed and confirmed (2026-12-02) |
| 29 | Method 3 · Inicio · delete note (native) | "Cancelar" and "Borrar" without role | (Method 3) | Fixed and confirmed (2026-12-02) |
| 30 | Method 3 · Inicio · notification dialog (native) | Close ✕ without role or name | (Method 3) | Fixed and confirmed (2026-12-02) |
| 31 | Method 3 · Expense detail (native) | Whole sheet read as one element (nested pressables); Editar/Eliminar/Cerrar without role | (Method 3) | Fixed and confirmed (2026-12-02) |
| 32 | Method 3 · Dinero · delete confirmation (native) | "No" / "Sí, eliminar" without role | (Method 3) | Fixed and confirmed (2026-12-02) |
| 33 | Method 3 · Settle up (native) | Debt action buttons without role; confirmation dialog read as one element | (Method 3) | Fixed and confirmed (2026-12-02) |
| 34 | Method 3 · Movimientos · delete confirmation (native) | "Cancelar" / "Eliminar" without role | (Method 3) | Fixed and confirmed (2026-12-02) |

Observation **measured but not a finding** of any check we run: most button names include the private-use character of their icon (e.g. `Fregar los platos Tú󰅀`, `Completadas · 1󰅃`), which a screen reader may read as noise.

Observations from code reading, **not measured and not fixed** (only what a test finds is fixed): other modals may lack a dialog name. (The Plan week-arrows observation is closed by finding 23.) (The `accessibilityState` observation is closed by row 15.)

### Coverage changes per file (28-test run vs. scoped 20-test run, 2026-12-02)

| File | Statements before → after | Lines before → after |
|---|---|---|
| components/bottom-nav.tsx | 0 → 66 | 0 → 73.17 |
| components/tab-tour.tsx | 0 → 96.29 | 0 → 100 |
| components/expense-form-cards.tsx | 11.76 → 70.58 | 12.9 → 74.19 |
| components/expense-sheet.tsx | 22.22 → 77.77 | 24 → 76 |
| app/transactions/movements.tsx | 65.75 → 73.97 | 67.18 → 76.56 |
| app/index.tsx (36-test run) | 42.85 → 52.15 | 46.01 → 54.49 |
| app/tutorial.tsx (96-test run) | 62.96 → 100 | 65.38 → 100 |
| components/tutorial-illustration.tsx (96-test run) | 59.61 → 100 | 60.78 → 100 |
| components/swipe-row.tsx (93-test run) | 61.9 → 93.65 | 62.5 → 92.85 |
| components/reject-modal.tsx (93-test run) | 70 → 90 | 70 → 90 |
| components/slide-button.tsx (93-test run) | 66.19 → 77.46 | 66.66 → 78.78 |
| app/chores.tsx (93-test run) | 72.94 → 82.12 | 72.67 → 82.51 |
| app/chores.tsx (82-test run) | 67.16 → 70.64 | 67.79 → 71.18 |
| components/week-picker.tsx (82-test run) | 78.57 → 92.85 | 78.57 → 92.85 |
| app/availability.tsx (70-test run) | 52.06 → 69.42 | 51.35 → 70.27 |
| app/index.tsx (66-test run) | 54.3 → 67.74 | 56.28 → 70.05 |
| app/transactions/index.tsx (40-test run) | 49.61 → 52.67 | 52.99 → 56.41 |
| components/settle-up.tsx (40-test run) | 64.44 → **61.11** (went down) | 63.09 → 59.52 |
| components/settle-up.tsx (76-test run) | 61.11 → 86.95 | 59.52 → 87.2 |

The drop in `settle-up.tsx` came with adding a pending payment notice to its sample data: lines 284-289 were rendered before and are not now, so with a notice the card seems to show a different part. Not investigated.

## Method 3: labels and roles on the native build

Test: `frontend/src/a11y/screens.native.test.tsx` (React Native Testing Library 14.1.1 + test-renderer 1.3.1, jest-expo iOS, run with `npm test`). Same data as Method 1 (`src/a11y/datos.ts`). Every reachable pressable, text input and switch must have a role and a name (icon-font characters do not count as a name), and no pressable may be `accessible={false}`.

| Run (2026-12-02) | States | Pass | Fail | Elements reported |
|---|---|---|---|---|
| First run, Tareas only | 1 | 0 | 1 | 2 (finding 20) |
| After fix 20 | 1 | 1 | 0 | 0 |
| 11 loaded states | 11 | 3 | 8 | ~90 (findings 21-27) |
| After fixes 21-27 | 11 | 11 | 0 | 0 |
| + 15 states reached by pressing (dialogs, expanded cards, forms) | 26 | 15 | 11 | findings 28-34 (and 3 test-step corrections) |
| After fixes 28-34 | 26 | **26** | 0 | 0 |
