## Summary

Extended `agyScreen()` in `server/start-screen.ts` to parse Antigravity CLI custom-agent status rows (`[<mode> · ]<agent> (<model> · <effort>)  /agents`), extracting the model and reasoning effort from inside the parentheses while preserving existing status-row parsing and rejecting cut-off or malformed rows. With this fix, `agyTextQuestionTail()` recognizes the pane as at rest and produces `[QUESTION]` cards on both the screen and ledger fallback paths.

## Before / After

Backend parser fix (no UI screenshots). Offline reproduction logs are stored in `.issue/130/evidence/before/repro.txt` and `.issue/130/evidence/after/repro.txt`.

| Status row | Before (`model` / `effort` / screen card / ledger card) | After (`model` / `effort` / screen card / ledger card) |
| --- | --- | --- |
| `auto · Gemini Neon · medium` (baseline) | `Gemini Neon` / `medium` / card (`4920c961ea4a`) / card (`4920c961ea4a`) | `Gemini Neon` / `medium` / card (`4920c961ea4a`) / card (`4920c961ea4a`) |
| `auto · mineru-mode-dev (Gemini Neon · xhigh)  /agents` | `null` / `null` / `null` / `null` | `Gemini Neon` / `xhigh` / card (`4920c961ea4a`) / card (`4920c961ea4a`) |
| `mineru-mode-dev (Gemini Neon · high)  /agents` | `null` / `null` / `null` / `null` | `Gemini Neon` / `high` / card (`4920c961ea4a`) / card (`4920c961ea4a`) |

## Changed Files

- `server/start-screen.ts` — parse `[<mode> · ]<agent> (<model> · <effort>)  /agents` in `agyScreen()`
- `server/start-screen.test.ts` — add unit tests for custom-agent status rows (with/without mode, working, panel, and cut-off/malformed cases)
- `server/dialogs/agy-text-question.test.ts` — add screen and ledger fallback tests for custom-agent fixtures
- `server/fixtures/agy-1.6.1-text-question-custom-agent-mode.txt` — fixture with `auto · mineru-mode-dev (Gemini Neon · xhigh)  /agents`
- `server/fixtures/agy-1.6.1-text-question-custom-agent.txt` — fixture with `mineru-mode-dev (Gemini Neon · high)  /agents`

## Verification

- `bun test server/start-screen.test.ts server/dialogs/agy-text-question.test.ts` — 24 pass, 0 fail
- `bun run check fast` — generated types/themes fresh, `typecheck` pass, `build` pass, unit tests 27,497 pass / 0 fail
- Code review (`issue-review`): `reviewed` (critical 0 / high 0 / medium 0 / low 0)

## Remaining Issues

- None (note: `AGY_FOOTER_RE` in `server/dialogs/agy.ts` still matches only non-custom-agent footers for inline approval/ask dialogs; out of scope for #130)
