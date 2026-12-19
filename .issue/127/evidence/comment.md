## Summary

Ovis now reads Antigravity's text fallback question, `[QUESTION] ... [/QUESTION]`. It reads the block from the terminal screen while the block ends that screen, with only the empty composer and the status row at rest under it. When a narrow pane or scrollback cuts off the block's first rows, it reads the block from the ledger's last reply instead. The block becomes a `kind: "question"` card. Choices are answered by typing their number into agy's composer, or their words when they are unnumbered, followed by Enter. An `Other:` row accepts typed text. `CardWaits` now also reads agy panes that are `idle` or `done`. Such a pane shows `blocked` with `agent_kind: "question"` until the question is answered or a new turn starts.

## Before / after

This change is backend-only, so the evidence is text measured with a probe rather than screenshots. The probe feeds real Antigravity 1.6.1 screens, recorded in an isolated tmux (not herdr, not the user's session), to `parseInteractivePrompt("agy", …)` and `answerKeys`. The parser is deterministic, so one run per state is enough: the same input always gives the same output.

| Screen | Before (`a4b50e0cd`) | After (`ac6c1e652`) |
| --- | --- | --- |
| 120 columns, whole block | `prompt: null` | `agy-text-question`, `kind: question`, two options + custom (`custom_option_index: 2`), waiting kind `question` |
| 48 columns, choices wrapped | `prompt: null` | the same card, with wrapped choices joined |
| answer: option 0 | — | `[{"text":"1"},{"keys":["enter"]}]` |
| answer: custom text | — | `[{"text":"둘 다 해 주세요"},{"keys":["enter"]}]` |

Raw output: [before/probe.txt](https://github.com/Mineru98/ovis/blob/main/.issue/127/evidence/before/probe.txt) · [after/probe.txt](https://github.com/Mineru98/ovis/blob/main/.issue/127/evidence/after/probe.txt) · [probe.ts](https://github.com/Mineru98/ovis/blob/main/.issue/127/evidence/probe.ts) · [after/tests.txt](https://github.com/Mineru98/ovis/blob/main/.issue/127/evidence/after/tests.txt)

Typing `1` and Enter into agy 1.6.1's composer under the block was also tried by hand: agy took it as the first choice (fixture `agy-1.6.1-text-question-answered.txt`).

## Changed files

- `server/dialogs/agy-text-question.ts` (new): the block parser (title, multi-line question, numbered, bulleted or unmarked choices, `—`/`–`/` - ` description split, `Other:` row), the screen-tail check, and recovery from the ledger reply. The card's id hashes the block's words, so a screen read and a ledger read give the same card.
- `server/dialogs/index.ts`, `server/dialogs/shared.ts`, `server/dialogs/live.ts`: registers the reader, adds the `agy-text-question` responder, and adds the active-tail check.
- `server/prompt.ts`: falls back to the ledger's last reply (`paneTranscript` + `agyTranscriptPage`) when the screen ends with a block it cannot read whole, adds the responder to `WAITING_RESPONDERS`, and adds it to the control-character check for typed answers.
- `server/card-waits.ts`, `server/core/status.ts`: `readsCard` now picks agy panes that are `idle`/`done` as well as working or unknown panes.
- Tests: `server/dialogs/agy-text-question.test.ts` (new), `server/card-waits.test.ts`, `server/prompt.test.ts`, and four agy 1.6.1 fixtures (account and paths replaced with example values).

## Verification

- `bun test server/dialogs/agy-text-question.test.ts server/card-waits.test.ts server/dialogs/agy-question.test.ts server/dialogs/agy-approval.test.ts`: 62 pass, 0 fail.
- `bun test server/prompt.test.ts -t Antigravity`: 13 pass, 0 fail. This covers the answer route: a number or typed text goes out followed by Enter, and it returns 409 `prompt_changed` with nothing typed once the block is answered or an idle shell holds the input.
- `bun run typecheck`: pass.
- Full server suite: contract and usage tests failed only in the fresh worktree. It had no built Rust PTY host (`crates/pty-sidecar/target/`) and no `dist/`, which `main`'s checkout has. With `OVIS_PTY_SIDECAR_BIN` pointing at `main`'s host and `dist/` built, these files pass the same as on `main`: `attach-held`, `reattach`, `output`, `secret`, `request-log`, `usage-login-private`, `usage-account-list`, `usage-login-outcome` and `codex`. The other contract files that failed the same way were not re-run one by one.
- Code review (`issue-review`, independent subagent), twice:
  - First pass: critical 0 / high 0 / medium 1 / low 2. The medium finding was fixed in `ac6c1e652`: an unmarked choice wrapped on a narrow screen read as two choices. Unmarked choices are now read from the ledger only.
  - Second pass: critical 0 / high 0 / medium 1 / low 5. These findings are listed below.

## Remaining issues

- (medium) A typed custom answer, and an unnumbered choice's words, go into agy's composer as raw text with Enter about 30 ms later. The chat's own send uses a bracketed paste and `closeMention`. So an answer that starts with `/` or ends with an `@mention` could run a command or pick a suggestion.
- (low) With numbered or bulleted choices, a closing sentence after the last choice is joined to that choice's label.
- (low) `agyTextQuestionFromReply` accepts a screen tail with no visible rows: an empty suffix always matches.
- (low) Among unmarked choices, a choice that ends in `?` is read as part of the question, together with every choice above it.
- (low) While a clipped or unmarked block waits, each card read (about once a second) also takes a herdr snapshot and reads the ledger.
- (low) One doc comment in `agy-text-question.ts` breaks mid-sentence.
