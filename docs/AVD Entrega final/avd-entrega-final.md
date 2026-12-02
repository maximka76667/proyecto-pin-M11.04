# AVD-PIN · Entrega final: instructions for Claude Code

Read this whole file before changing anything. It is the working file for the final AVD-PIN delivery, the same way `docs/AVD Entrega 2/avd-entrega-2.md` was for Entrega 2. Started on 2026-12-02, when part of the new design already existed.

## 1. Context

- Same repo and app as Entrega 2: `backend/` is NestJS + Prisma + Jest, `frontend/` is Expo / React Native.
- Entrega 2 validated **RF-01**, **RF-02** and **RNF-01**. Everything about them is in `docs/AVD Entrega 2/avd-entrega-2.md` (sections 9, 10, 11), `docs/AVD Entrega 2/avd-entrega-2-memoria.md` and `docs/AVD Entrega 2/avd-entrega-2-pendiente.md`. Those tests must stay green.
- The final delivery validates **RNF-02 Accesibilidad visual y contraste**, which Entrega 2 left as pending because the redesign was not finished.
- **Deadline:** January 2027. `[TO CONFIRM: exact date]`

## 2. RNF-02 text for the memoria (section 3.2.2)

Supplied by the user on 2026-12-02. This is the source of truth for the method; the tasks below follow it.

> **3.2.2 Accesibilidad visual y contraste (RNF-02, pendiente)**
>
> Herramientas: axe-core mediante jest-axe, Jest y React Native Testing Library.
>
> Cómo se validará, con tres métodos complementarios:
>
> - **Método 1, versión web (axe-core mediante jest-axe):** cada pantalla crítica de la versión web de Expo debe dar cero violaciones de impacto crítico o grave.
> - **Método 2, contraste (Jest):** una prueba lee los colores de `frontend/src/constants/theme.ts` y exige al menos 4,5:1 para texto normal y 3:1 para texto grande. Limitación: solo cubre las combinaciones de la paleta. Hay 63 colores escritos directamente fuera de `theme.ts`, en unos 15 archivos, que esta prueba no alcanza. Mover esos colores a `theme.ts` está previsto como refactorización posterior a esta entrega.
> - **Método 3, pantallas nativas (React Native Testing Library mediante Jest):** cada elemento interactivo debe tener etiqueta y rol de accesibilidad. Este método no comprueba el color.
>
> La lista de pantallas se acordará en el grupo antes de ejecutar las pruebas.

Compared with the Entrega 2 plan: Method 3 (React Native Testing Library) is new, the limitation of the contrast test is now stated, and the optional Lighthouse audit is no longer mentioned.

## 3. What exists in the frontend (verified 2026-12-02)

- Expo `~58.0.23`, React Native `0.88.1`, React `19.3.0`, `react-native-web ^0.21.4` (the web build exists: `npm run web`).
- Jest `~30.5.2` with the `jest-expo` preset. `frontend/jest.config.js` only runs `src/**/*.test.ts(x)` and maps `@/` to `src/`.
- **Not installed:** `jest-axe`, `axe-core`, `@testing-library/react-native`. All three methods need a new dev dependency.
- **The palette in `frontend/src/constants/theme.ts` is small:** `Colors.light` and `Colors.dark`, each with `text`, `background`, `backgroundElement`, `backgroundSelected`, `textSecondary`. `src/global.css` only defines fonts, no colours.
- Screens live in `frontend/src/app/` (Expo Router): `auth`, `index`, `household`, `household-created`, `transactions/`, `shared-balance`, `escanearticket`, `chores`, `chores/`, `availability`, `availability/`, `task-preferences`, `documents`, `notifications`, `profile`, `ranking`, `change-password`, `forgot-password`, `tutorial`.

## 4. Open questions (decide before writing tests)

0. **Decided on 2026-12-02: every colour of the app lives in `frontend/src/constants/theme.ts`.** Colours that are not there are moved there with a name; screens never write a colour literal. This is done **before** the final delivery, not after, so the memoria's Method 2 limitation sentence ("Hay 63 colores escritos directamente fuera de `theme.ts` … refactorización posterior a esta entrega") must be rewritten once the move is finished. Done so far: step 1, the palettes `ExpensePalette`, `Jomis`, `PersonColors`/`tone`, `Palette` (onboarding) and `LIME_GLOW` moved into `theme.ts`; the old files only re-export them. Then, also decided on 2026-12-02: **each colour is written once** (`BaseColors`, 34 values; transparent versions come from `withAlpha`), and **the dark lime design is the default** (`Theme`; `Jomis` is an alias; `Colors`/`useTheme()` return it; `ExpensePalette` takes the colours it shares with it from `Theme`). The light `Palette` (UT996) and `ExpensePalette` are earlier designs still used by some screens. **For RNF-02 all pages are assumed dark** (the project is in its design stage; decided 2026-12-02): the validation targets the dark lime `Theme`, and the light screens will be converted by the redesign. No screen changes appearance with these steps. Step 2: **only pages already redesigned move their colours** (user's decision, 2026-12-02). Done for all of them (groups 1a and 1b). **The guard test still checks every file and stays red on purpose** because of the pages not yet redesigned: its list is the to-do for the redesign. Consequence for the memoria: the Method 2 limitation becomes "the pages not yet redesigned still have colours outside `theme.ts`, which the contrast test does not reach", with the count the guard reports, not "63 in about 15".
1. **The colour count in the memoria does not match my measurement** (becomes moot once decision 0 is finished). The text says "63 colores … en unos 15 archivos". Counting colour literals in `frontend/src` outside `theme.ts` on 2026-12-02:
   - hex values only, test files excluded: **129 in 22 files**;
   - hex and `rgb()`/`rgba()` in quotes, test files excluded: **168 in 31 files, 103 distinct values**.

   None of these gives 63 / 15. The difference may come from a different counting rule or an older version of the code. Decide the rule (for example "distinct colours used in screen styles") and correct the number in the memoria with the command that produced it.
2. **Lighthouse:** the new text drops it. Confirm it is dropped and not just forgotten.
3. **Method 1, checked on 2026-12-02 in the jest-axe README (github.com/nickcolley/jest-axe):** "Color contrast checks do not work in JSDOM so are turned off in jest-axe." So **Method 1 cannot measure the contrast of real rendered screens**; in Jest it checks the other axe rules only (names, roles, labels, structure). Contrast is covered by Method 2 (the palette) plus the guard test (redesigned pages take every colour from the palette). Measuring contrast on rendered pages needs a real browser (for example the Lighthouse audit the new text dropped). Say this in the memoria. Other points from the README: filter by impact with `configureAxe({ impactLevels: ['critical', 'serious'] })`; axe does not work with mocked timers (`jest.useRealTimers()` around `axe(...)`); page-level rules such as `region` may need disabling for single-screen tests; it needs `jest-environment-jsdom`. Rendering through `react-native-web` in jsdom was **proven on 2026-12-02 with Tareas** (`src/a11y/chores.web.test.tsx`, passing).
4. **Screen list:** to be agreed with the group. Write it into section 6 before running any test.
5. **Exact delivery date.**

## 5. Tasks, in order

Same working rules as Entrega 2 (section 7). One test at a time.

### Task 0: setup (the user runs the commands)

`cd frontend && npm i -D jest-axe @types/jest-axe @testing-library/react-native` (exact packages to be confirmed when we start: they must be compatible with React 19.3 and Jest 30).

### Task 1: Method 2, contrast (can start first: it is a pure test)

- File: `frontend/src/constants/theme.contrast.test.ts`.
- Compute the WCAG 2.1 contrast ratio (relative luminance) of each text / background pair in `Colors.light` and `Colors.dark`: `text` and `textSecondary` on `background`, `backgroundElement` and `backgroundSelected`.
- Pass: at least 4.5:1 for normal text, 3:1 for large text. Write down which pairs are treated as large text and why.
- If the redesign changes the palette, the test follows `theme.ts`, never a copy of the values.
- Report the measured ratio of every pair, not only pass/fail.

### Task 2: Method 3, labels and roles on native screens

- React Native Testing Library through Jest. For each screen in the agreed list: every interactive element (buttons, inputs, toggles, links) has `accessibilityLabel` (or readable text) and `accessibilityRole`.
- Screens that need data or navigation get mocked providers. Note every mock in the memoria.

### Task 3: Method 1, axe on the web build

- First prove the setup with one screen (open question 3). Then one test per screen in the list, asserting `toHaveNoViolations()` filtered to impact `critical` and `serious`.
- Report every violation found, with its rule id and impact, even the ones that are not blocking.

### Task 4: report

Counts per method (passing, failing, test names), the contrast table, the violations, bugs found and what happened to them, and what was not done.

## 6. Screen list (to agree)

`[TO AGREE WITH THE GROUP]`

## 7. Working rules

**Everything must keep working when the new design lands, without rewriting the tests** (asked by the user on 2026-12-02; the project is in its design stage):

- The contrast test never hardcodes colour values or a hand-made pair list. It derives the pairs from the key names of `Theme` (foregrounds: keys starting with `text` or `on`; backgrounds: keys starting with `background` or `surface`) and checks every combination. A changed value or a new key following the convention is tested with no edit. A key that fits neither group makes the test fail with a message asking to name it, never pass silently.
- A guard test keeps every colour in `theme.ts`: it scans `frontend/src` (test files excluded) and fails if any other file writes a colour literal (`#…`, `rgb(…)`, `rgba(…)`). This is what keeps the contrast test covering the whole app as the redesign adds screens.
- Colours moved in step 2 get names by meaning (`Overlay.backdrop`, `Status.danger`…), not by today's look, so the redesign changes one value in `theme.ts` and every screen follows.
- The screen tests (Methods 1 and 3) loop over one `SCREENS` list and check design-independent rules (labels, roles, axe rules). A new screen is one more line in that list.
- Not automatic, and stated in the memoria: renaming `Theme` keys outside the convention, adding screens to `SCREENS`, and colours painted over transparent layers (not covered by the pair check).

- The user runs every command (tests, installs, git). Give the command; do not run it.
- Write tests one at a time so the user can correct them; wait for the result before the next.
- After writing each test, add a row to section 9. After a test fails because of a real problem in the app, add a row to section 10. Do not log mistakes in my own tests.
- Test names and comments in Spanish, like the existing specs.
- Do not change production code (components, styles, `theme.ts`) to make a test pass without telling the user first.
- Never claim a result that was not measured.
- Keep `frontend/src/lib/expense-split.ts` identical to the backend copy (`expense-split.sync.spec.ts`).

## 8. Changes deferred from Entrega 2 docs

On 2026-12-02 these edits were prepared for the Entrega 2 files and **not applied** (the user asked to keep them here instead). Apply them only if the user asks.

- **`docs/AVD Entrega 2/avd-entrega-2-memoria.md`, RNF-02 paragraph in section 3.1:** replace the paragraph that mentions jest-axe, the contrast test and the optional Lighthouse audit with the text of section 2 of this file.
- **`docs/AVD Entrega 2/avd-entrega-2.md`, section 2 (RNF-02 method):** list the three methods (jest-axe on the web build, contrast on `theme.ts` with its limitation, React Native Testing Library for labels and roles), drop Lighthouse. Section 3b table, accessibility row: tools become jest-axe, Jest and React Native Testing Library; drop "Lighthouse is an optional cross-check only".
- **`docs/AVD Entrega 2/avd-entrega-2-pendiente.md`, RNF-02 checklist item:** describe the three methods instead of "jest-axe, contrast check, screen list to agree, optional Lighthouse".

## 9. Implementation log

| Task / case | File | Test | Status |
|---|---|---|---|
| Task 1 · RNF-02 Method 2, contrast | `frontend/src/constants/theme.contrast.test.ts` | `cada clave de Theme es texto, fondo, borde o tiene un motivo para no tener pareja`; `cada color de texto onX tiene su fondo X en Theme`; `todos los colores son opacos (#RRGGBB)…`; one `%s sobre %s: al menos %s:1` per pair derived from the key names (13 pairs with today's `Theme`) | passing, 16 tests (run by the user on 2026-12-02). Measured ratios: text on background 17.40, on surface 12.08, on surfaceBehind 14.16; textSecondary 10.08 / 7.00 / 8.20; onLime on lime 18.70 (minimum 4.5); border 4.91 / 3.41 / 3.99; limeBorder 10.72 / 7.45 / 8.72 (minimum 3). Lowest margin: border on surface, 3.41:1 |
| Guard · RNF-02, all colours in `theme.ts` | `frontend/src/constants/colors.guard.test.ts` | `ningún archivo de src/ fuera de constants/theme.ts escribe un color suelto`; `el detector reconoce los formatos de color y no confunde otros textos` | detector test passing; the guard **fails as expected** (run by the user on 2026-12-02): 106 colour literals outside `theme.ts`, in 27 files. After group 1a: 91 (run by the user on 2026-12-02). After group 1b: expected about 56 literals, all in pages not yet redesigned (my count, not run yet). Stays red on purpose until those pages are redesigned (user's decision) |
| Task 3 · RNF-02 Method 1, proof on one screen (Tareas, the most complex redesigned page) | `frontend/src/a11y/chores.web.test.tsx` (setup: `frontend/jest.web.config.js`, `frontend/jest/style-stub.js`, `npm run test:web`) | `la pantalla se pinta en el DOM con react-native-web y enseña las tareas de hoy`; `no tiene violaciones de accesibilidad críticas ni graves (axe)`. Mocked: `@/lib/api` (4 sample tasks due today) and `expo-router` | passing, 2 tests (run by the user on 2026-12-02): Tareas renders as HTML through `react-native-web` in jsdom, and axe finds **0 critical or serious violations**. Setup needed on the way (not findings): map `@react-native/assets-registry/registry` to `react-native/src/asset-registry.js` (React Native 0.88 moved it; `react-native-svg` 15.16 still asks for the old path), and `jest/setup-web.js` makes `expo-font` report the icon fonts as loaded. **The proof works: Method 1 is viable.** |

## 10. Failures and findings

Only problems in the app found by a failing test. When it is an accessibility barrier, the "What failed" cell says which users it affects.

| # | Found by | What failed | Cause | Outcome |
|---|---|---|---|---|
