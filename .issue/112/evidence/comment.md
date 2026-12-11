## Summary

Cards now list terminal keys apart from the agent's answers in a new `key_actions` field, answered with `key_action` on `POST /api/pane/prompt/answer`.
Fallback cards (`fallback-menu`, `fallback-keys`) offer Enter and Esc there; Claude's question card offers Esc, which closes the question.
The Enter/Esc rows stay in `options` for clients that do not read the field; `key_actions[].option_index` names them, so the FE (#113) can draw them as key buttons. Removing the rows is a follow-up after #113.

## Before / after

| Card | Before | After |
| --- | --- | --- |
| `fallback-menu` (Copilot trust) | `options` = 3 rows + `Enter` + `Esc`, no key field | same `options`; `key_actions` = `enter` -> row 3, `escape` -> row 4 |
| `fallback-keys` (Copilot ask) | `options` = `↑` `↓` `Enter` `Esc`, no key field | same `options`; `key_actions` = `enter` -> row 2, `escape` -> row 3 |
| `fallback-keys` (Grok permission panel) | `Enter` + `No, reject` rows | same; `key_actions` = `enter` only (the refusal row is the panel's own answer) |
| `claude-question` (2.1.345) | no way to send Esc | `key_actions` = `escape` (no row) |
| `{key_action: "enter" \| "escape"}` | rejected: "Exactly one answer is required." | sends `enter` / `esc`; a key the card does not offer, or a key sent with any other answer field, is a 400 |

Raw output: [before/cards.txt](https://github.com/Mineru98/ovis/blob/main/.issue/112/evidence/before/cards.txt), [after/cards.txt](https://github.com/Mineru98/ovis/blob/main/.issue/112/evidence/after/cards.txt).

## Real Claude Code in an isolated herdr session

Claude Code 2.1.345 (haiku) asked one AskUserQuestion in a `bun run check run` herdr session. The card read `key_actions: [{"key":"escape"}]`; `POST {key_action: "escape"}` answered 200, the question card went away and Claude's dialog was no longer drawn (Claude back at its input). Log and screens: [after/claude-esc-e2e.txt](https://github.com/Mineru98/ovis/blob/main/.issue/112/evidence/after/claude-esc-e2e.txt).

## Changed files

- `shared/protocol.ts`: `InteractivePrompt.key_actions`, `InteractivePromptKeyAction`, `PromptKeyAction`, `PromptAnswer.key_action` (all optional, additive).
- `server/dialogs/fallback.ts`: `fallback-menu` / `fallback-keys` emit `key_actions` linked to their Enter/Esc rows.
- `server/dialogs/claude.ts`: `claude-question` emits `[{ key: "escape" }]`.
- `server/dialogs/shared.ts`: `finishPrompt` keeps `key_actions` out of the card id hash; `publicPrompt` passes it on.
- `server/prompt.ts`: the answer route checks `key_action` against the card, answers a linked key as its row, sends an unlinked one as the key alone (no interaction plan, not counted as an answer).
- Tests: `server/fallback-answer.test.ts`, `server/prompt.test.ts`.

## Verification

- `bun run check fast`: generated types, themes, build and unit tests passed; typecheck failed once on a test helper type, fixed, then `bun run typecheck` passed.
- `bun test server/fallback-answer.test.ts server/prompt.test.ts server/dialogs server/question-steps.test.ts`: 1319 pass, 0 fail.
- New key action tests: 7 pass, 0 fail ([after/key-action-tests.txt](https://github.com/Mineru98/ovis/blob/main/.issue/112/evidence/after/key-action-tests.txt)).
- Old clients: the Enter/Esc rows and their `option_index` answers are unchanged (existing fallback answer tests still pass).
- Code review (separate reviewer): critical 0 / high 0 / medium 0 / low 4.

## Remaining issues

- Low: cross-PC, cmd and ACP cards return before the `key_action` check; they offer no key actions, so a body with only `key_action` behaves as an empty answer does today.
- Low: `answerKeys` repeats the route's `key_action` check; its linked-row branch is not reached from the route.
- Low: `fallback-gjc-menu` still offers Esc only as a numbered row (outside this issue's scope).
- Low: `PromptAnswer`'s summary comment does not mention `key_action`.
- No test yet for `key_action: "escape"` on a Claude question bound to a held hook request.
- Follow-up: drop the Enter/Esc rows from `options` once #113 ships.
