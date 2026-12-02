---
name: accessibility-tests
description: >-
  Use when adding or changing a screen, dialog, button, colour or gesture in the
  frontend (Expo / React Native app in `frontend/`), or when asked to add
  accessibility tests (RNF-02, WCAG, axe, contrast, screen reader, labels,
  roles). Explains the three accessibility checks the project runs and how to
  add a new screen to them so it is tested automatically.
---

# Accessibility tests (RNF-02)

The frontend has automatic accessibility checks. When you add or redesign a screen, add it to
them in the same change. Nothing here needs a running device.

The full working notes, findings and measured results are in `docs/AVD Entrega final/`
(`avd-entrega-final.md`, `resultados.md`). Read section 7 ("Working rules") there first.

## Rules the code must follow

1. **Colours live only in `frontend/src/constants/theme.ts`.** Each colour value is written once
   (`BaseColors`) and screens use the named tokens (`Theme`, `ExpensePalette`, `Overlay`…). The
   dark lime design (`Theme`) is the default. Never write a `#hex`, `rgb()` or `rgba()` in a
   screen or component; add a token to `theme.ts` instead. `colors.guard.test.ts` enforces it (it
   is red on purpose while old pages still have literals; do not make it pass by narrowing it).
2. **Name tokens by role, so the contrast test pairs them automatically:** text colours start with
   `text` or `on` (`textMuted`, `onPrimary`), backgrounds with `background` or `surface`, borders
   end in `border`/`Border`.
3. **Control state uses `aria-*` props, not `accessibilityState`.** react-native-web drops
   `accessibilityState` (except `disabled`) on the web. Use `aria-checked`, `aria-selected`,
   `aria-pressed`, `aria-expanded`, `aria-busy`. `accessibility-state.guard.test.ts` enforces it.
4. **Every `Modal` gets `aria-label`** with the dialog's visible title, or the screen reader only
   says "dialog". Do not use react-native-paper `Dialog`/`Modal` (not accessible by default); use
   the RN `Modal` like `components/settle-up.tsx`.
5. **No action only by gesture** (WCAG 2.5.1). A swipe or drag must also have a button or a plain
   press that does the same (see `TaskPill` in `app/chores.tsx`, `components/slide-button.tsx`).
6. **Every pressable has a role and a name**: `accessibilityRole` plus visible text or
   `accessibilityLabel` (icon-only buttons need the label). Do not nest a pressable inside another.

## The checks

| Check | File | Command |
|---|---|---|
| Method 2, contrast of the palette | `frontend/src/constants/theme.contrast.test.ts` | `npm test` |
| Colour guard / `accessibilityState` guard | `frontend/src/constants/colors.guard.test.ts`, `frontend/src/a11y/accessibility-state.guard.test.ts` | `npm test` |
| Method 1, axe on the web build | `frontend/src/a11y/screens.web.test.tsx` | `npm run test:web` (coverage: `npm run test:web:cov`) |
| Method 3, labels and roles on the native build | `frontend/src/a11y/screens.native.test.tsx` | `npm test` |
| Simulated gestures (exploratory, flaky in jsdom, not in CI) | `frontend/src/a11y/gestos.web.test.tsx` | `npm run test:web:gestos` |

Run all commands from `frontend/`. CI runs `npm test` and `npm run test:web`.

Method 2 needs no work for a new screen: it reads `theme.ts`. A new token named as in rule 2 is
checked automatically (4.5:1 for text, 3:1 for borders).

## Adding a screen to Method 1 (axe)

In `screens.web.test.tsx`, add an entry to the `PANTALLAS` array:

```tsx
{
  nombre: 'Mi pantalla',            // shown in the test name
  Componente: MiPantalla,           // import it at the top, from '@/app/...'
  ruta: '/mi-pantalla',             // what usePathname returns
  params: { id: 'x' },              // optional, useLocalSearchParams
  respuestas: {                     // what the mocked server answers, by path prefix;
    '/mi-endpoint': [/* data */],   // an unlisted path fails the request on purpose
  },
  esperar: 'Texto que solo sale con los datos cargados',
  pasos: async () => {              // optional: reach a state (open a dialog, expand a card)
    await pulsar('Abrir');
    await esperarDialogo();
  },
}
```

- One entry per state worth checking: the screen, each dialog, each expanded card, each empty
  list. Name them `'Mi pantalla · nuevo X'`.
- A server-error twin of each entry with `respuestas` (and no `pasos`/`params`) is generated
  automatically (`CON_ERROR_DEL_SERVIDOR`).
- Helpers: `pulsar(texto)` (press by visible text), `pulsarEtiqueta(nombre)` (press by
  `aria-label`), `escribir(placeholder, texto)`, `esperarDialogo()` (waits for an open dialog), `estadoDe(elemento)` (reads the `aria-*` state), `navegacion()` (the
  mocked router), `api` (the mocked server, check calls with `toHaveBeenCalledWith`).
- Inside `pasos`, assert what the user should get (WCAG 4.1.2: a toggle reports its state, a
  dialog has `role="dialog"` and a name). The axe check runs after `pasos` on the whole page.
- Coverage scope is computed automatically (`jest.web.config.js`): every file in `src/app` and
  `src/components` that imports `@/constants/theme` (or its re-exports) is counted. A redesigned
  screen joins it by importing the theme.

## Adding a screen to Method 3 (native labels and roles)

In `screens.native.test.tsx`, add an entry to its `PANTALLAS` array with the same fields
(`nombre`, `Componente`, `ruta`, `params`, `respuestas`, `esperar`). Put the screen's server data in
`src/a11y/datos.ts`, shared with Method 1, so both methods use the same answers. The test then
checks every reachable pressable, text input and switch for a role and a name. Icon-font characters
do not count as a name: an icon-only button needs `accessibilityLabel`.

Never nest a `Pressable` inside another one (for example a "tap outside to close" backdrop around a
card): on iOS the outer one becomes a single element and VoiceOver cannot reach what is inside. Use
a backdrop button behind a plain `View` card, as in `components/expense-form-cards.tsx`.

## When a test fails

- **Do not weaken the test, skip it, or change the expected value to make it pass.** First decide
  whether the test or the app is wrong.
- If the app is wrong, it is a finding: fix it in the app and record it in section 10 of
  `docs/AVD Entrega final/avd-entrega-final.md` (what the barrier is, who it affects, the rule id
  and impact, the fix) and in the findings table of `resultados.md`.
- Only fix what a test found. Problems you only suspect from reading code go under
  "Observations" in `resultados.md`, not fixed.
- Record measured numbers only (pass counts, coverage, contrast ratios). Never estimate.
