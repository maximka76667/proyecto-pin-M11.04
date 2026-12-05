---
name: frontend-ui
description: >-
  Use when building, redesigning or restyling anything in the frontend (Expo / React Native
  app in `frontend/`): a screen, a bottom sheet, a form, a dialog, a list row, a button, a
  loading state or a swipe gesture. Lists the shared components to reuse (BottomSheet,
  form-kit, Skeleton, SwipeRow…), the visual style, and the working rules of this project.
---

# Frontend UI: shared components, sheets and working rules

Read this before writing UI in `frontend/`. Also follow the `accessibility-tests` skill (RNF-02).

## Rule 1: never repeat UI code

- Before writing a sheet, form field, button, row or dialog, look in `src/components/` for one
  that already exists and use it.
- If you need something twice, make it a shared component instead of copying markup or styles.
  If you see something repeated in several files (5+ copies) while working, extract it.
- Keep extractions small and on the way: don't spend the task refactoring the whole app.

## Rule 2: details, menus and forms are bottom sheets, not pages

New "detail", "menu", "create" or "edit" UI opens as a bottom sheet over the current page, not
as a new route. (Create/edit task, add/edit gasto, task details and the Perfil ⋮ menu are all
sheets. `/chores/create`, `/chores/edit`, `/chores/details` and `/chores/list` were deleted.)
After a save, the page closes the sheet, reloads its data and shows a `Toast`.

### `src/components/bottom-sheet.tsx`

- `BottomSheet`: the only sheet frame. It gives you the `Modal` with `aria-label` (`label`
  prop, required), the backdrop as a "Cerrar" button behind the sheet (not a Pressable wrapping
  it: VoiceOver would read the whole sheet as one item), the handle (56×6 in a ≥44 px grab
  zone), swipe-down-to-close, and `accessibilityViewIsModal`.
  - `header`: content under the handle that can also be dragged (title, icon…). Put the
    scrolling content in `children`, not in `header`.
  - `keyboard`: the sheet moves up with the keyboard on iOS (use it for forms).
  - `style`: only padding, height or background. The frame (width, radius, colour) is in
    BottomSheet.
- `SheetTitle`: small label (eyebrow), title, subtitle, for simple sheets and menus.
- `SheetActionRow` / `SheetAction`: action row with icon, text and chevron. `destructive` makes
  it red.
- `SheetCloseButton`: the "Cerrar" button at the bottom of detail sheets.
- Don't call `useSheetDrag` (`sheet-drag.ts`) directly: it is BottomSheet's drag logic.

### `src/components/form-kit.tsx` (forms inside sheets)

`FormHeader` (eyebrow, title and X), `FieldLabel` (uppercase), `FieldInput`, `ChipGroup` and
`ChoiceChip` (role radio or checkbox, `aria-checked`, ≥44 px tall), `FormError`, and
`PrimaryButton` (the lime button with glow and a loading state). Used by `transaction-form.tsx`
and `chore-form.tsx` (`TaskFormSheet`).

### Other shared pieces

| Need | Use |
| --- | --- |
| Loading state of a page | `Skeleton` / `SkeletonBlock` (`skeleton.tsx`), not a spinner |
| Spinner inside a button or small area | `LoadingIndicator` |
| Swipe a row to act (accept / reject / swap) | `SwipeRow` + `CONFIRM_TRAIL` / `REJECT_TRAIL` / `GREEN_TRAIL` |
| Confirm a destructive action | `ConfirmDialog` (`DeleteChoreDialog` for tasks) |
| Short message after an action | `Toast` + `useToast()` |
| Hover + press styles (web + native) | `HoverPressable` |
| Back / close circle button | `BackButton` (`glyph="close"` for close) |
| Week / time selection | `WeekPicker`, `TimeField` |
| Space above the floating bottom bar | `BottomNavSpacer` at the end of a ScrollView |
| Cached data with refresh | `useCachedQuery` (`lib/query-cache.ts`) |

## Visual style

- Dark style: colours from `ExpensePalette` (`src/constants/expense-palette.ts`), which comes
  from `src/constants/theme.ts`. Never write hex colours in a component. The old light
  `Palette` from `constants/onboarding.ts` is the previous design: don't use it in new UI.
- Font `Aspekta`. Sheets have a 28 px top radius. The primary button is lime
  (`LIME_GLOW` / `LIME_GLOW_HOVER` from `constants/glow.ts`), through `PrimaryButton`.
- Hide scrollbars in sheets and lists (`showsVerticalScrollIndicator={false}`).
- Touch targets are at least 44 px. Badge numbers must be centred: give the text the full badge
  height as `lineHeight`, plus `includeFontPadding: false`.
- UI text and code comments are in Spanish.

## Before you redesign something, check it is reachable

Search for where a component is opened or navigated to. If nothing opens it, ask whether to
delete it instead of redesigning it. (The house ⋮ menu in `household-actions.tsx` was
restyled and then deleted because nothing opened it.)

## Working rules for this project

- **Tests:** don't run `npm test` / `npm run test:web` unless the user asks: they are slow and
  the user reports failures. While working, run only `npx tsc --noEmit` and `npx eslint`.
  Still add new screens and sheets to the a11y tests (`accessibility-tests` skill). Fix the
  app, not the test. Changing a test's expected text is OK only when the UI text changed on
  purpose.
- **Git:** don't commit, push, rebase, merge or checkout. Give the commands to the user: they
  start with `cd` to the repo root, use repo-relative paths, and end with `git status`.
- **Prisma / database:** the user runs prisma commands. The Supabase database is shared: use
  `prisma migrate deploy`, never `migrate dev`. Don't document migrations in README files.
- **Secrets:** never print or copy values from `backend/.env`.
- **Files use CRLF line endings.** Keep them CRLF after editing or after running prettier.
- **Lint:** don't silence React Compiler rules (`react-hooks/*`) with `eslint-disable`
  without asking the user first.
- **Dev server:** `npm run web` / `npm start` already run Expo with `--offline` (no login
  prompt). If expo-router throws `Cannot read property 'ErrorBoundary' of undefined` after
  deleting or renaming a route file, restart with a clean cache (`npx expo start -c --offline`).
- **Style of work:** edit the real code and report briefly. Don't build side previews. Decide
  small visual details yourself.
