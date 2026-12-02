# Expo HAS CHANGED

Read the exact versioned docs at https://docs.expo.dev/versions/v57.0.0/ before writing any code.

# Accessibility tests (RNF-02)

When you add or change a screen, dialog, button, colour or gesture, follow
`.agents/skills/accessibility-tests/SKILL.md` at the repo root (the same file is in `.claude/`,
`.cursor/` and `.devin/` under `skills/`): colours only in `src/constants/theme.ts`, `aria-*` state props, an `aria-label`
on every `Modal`, no gesture-only actions, and add the screen to `src/a11y/screens.web.test.tsx`.
Do not weaken or skip a failing accessibility test: fix the app and record the finding.
