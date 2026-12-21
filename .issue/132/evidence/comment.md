## Summary

Updated `agyTextQuestionTail()` in `server/dialogs/agy-text-question.ts` to treat a bare `? for shortcuts` status row under an empty composer as Antigravity at rest without naming a model in `startScreenMetadata()`. On narrow panes (47 and 69 columns) where `agy` drops the right-hand model/agent text, `[QUESTION]` cards now render on both the screen and ledger fallback paths, while active turns (`esc to cancel`), non-empty composers, malformed trailing status text, and answered blocks continue to return `null`.

## Before / After

### Frontend Rendering (390x844 Phone Chat View, 47-col Bare-Footer Backend Response)

| Before | After |
| --- | --- |
| ![Narrow pane Chat view (390x844) - Before](https://raw.githubusercontent.com/Mineru98/ovis/main/.issue/132/evidence/before/narrow-chat-390.webp) | ![Narrow pane Chat view (390x844) - After](https://raw.githubusercontent.com/Mineru98/ovis/main/.issue/132/evidence/after/narrow-chat-390.webp) |

Red boxes mark the changed area: before the fix, the backend returns `prompt: null` for the 47-column bare `? for shortcuts` screen so the `[QUESTION]` block stays plain text in Chat; after the fix, the backend returns the parsed `InteractivePrompt` and the frontend renders the interactive `[QUESTION]` card with choices and custom input.

### Backend Parser Offline Reproduction

Offline reproduction logs are stored in `.issue/132/evidence/before/repro.txt` and `.issue/132/evidence/after/repro.txt`.

| Case | Footer | Before (`model` / screen card / ledger card) | After (`model` / screen card / ledger card) |
| --- | --- | --- | --- |
| 120-col baseline | `? for shortcuts ... auto · Gemini Neon · medium` | `Gemini Neon` / card (`4920c961ea4a`) / card (`4920c961ea4a`) | `Gemini Neon` / card (`4920c961ea4a`) / card (`4920c961ea4a`) |
| 47-col narrow (bare) | `? for shortcuts` | `null` / `null` / `null` | `null` / card (`4920c961ea4a`) / card (`4920c961ea4a`) |
| 69-col narrow (bare) | `? for shortcuts` | `null` / `null` / `null` | `null` / card (`4920c961ea4a`) / card (`4920c961ea4a`) |
| 47-col clipped (bare) | `? for shortcuts` | `null` / `null` / `null` | `null` / `null` / card (`4920c961ea4a`) |
| 47-col working | `esc to cancel` | `null` / `null` / `null` | `null` / `null` / `null` |
| 47-col composer words (`> 1`) | `? for shortcuts` | `null` / `null` / `null` | `null` / `null` / `null` |
| 47-col malformed footer | `? for shortcuts   not a model` | `null` / `null` / `null` | `null` / `null` / `null` |

## Changed Files

- `server/dialogs/agy-text-question.ts` — accept a bare `? for shortcuts` footer as at rest in `agyTextQuestionTail()` while keeping model validation for footers with trailing text
- `server/fixtures/agy-1.6.1-text-question-narrow-47.txt` — 47-column Antigravity 1.6.1 screen fixture with bare `? for shortcuts` row
- `server/fixtures/agy-1.6.1-text-question-narrow-69.txt` — 69-column Antigravity 1.6.1 screen fixture with bare `? for shortcuts` row
- `server/dialogs/agy-text-question.test.ts` — add screen, ledger, clipped-ledger, metadata (`model: null`), and negative tests for bare `? for shortcuts` narrow panes

## Verification

- `bun test server/dialogs/agy-text-question.test.ts server/start-screen.test.ts server/card-waits.test.ts` — 51 pass, 0 fail
- `bun run check fast` — generated types/themes fresh, `typecheck` pass, `build` pass, unit tests 27,498 pass / 0 fail
- Code review (`issue-review`): `reviewed` (critical 0 / high 0 / medium 0 / low 0)
- Frontend rendering capture at 390x844 phone viewport verified with before (`prompt: null`) and after (`parseInteractivePrompt("agy", narrow47)`)

## Remaining Issues

- Independent browser check with real `agy` at phone width is planned before merge (PR opened, not merged).
