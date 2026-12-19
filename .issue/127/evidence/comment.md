## Summary

Ovis now reads Antigravity's text fallback question, `[QUESTION] ... [/QUESTION]`. It reads the block from the terminal screen while the block ends that screen, with only the empty composer and the status row at rest under it. When a narrow pane or scrollback cuts off the block's first rows, it reads the block from the ledger's last reply instead. The block becomes a `kind: "question"` card. Choices are answered by typing their number into agy's composer, or their words when they are unnumbered, followed by Enter. An `Other:` row accepts typed text. `CardWaits` now also reads agy panes that are `idle` or `done`. Such a pane shows `blocked` with `agent_kind: "question"` until the question is answered or a new turn starts.

## Before / after

This change is backend-only, so the evidence is text measured with a probe rather than screenshots. The probe feeds real Antigravity 1.6.1 screens, recorded in an isolated tmux (not herdr, not the user's session), to `parseInteractivePrompt("agy", …)` and `answerKeys`. The parser is deterministic, so one run per state is enough: the same input always gives the same output.

| Screen | Before (`a4b50e0cd`) | After (`63c4aeb4c`) |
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
- Tests: `server/dialogs/agy-text-question.test.ts` (new), `server/card-waits.test.ts`, `server/prompt.test.ts`, `server/dialogs/registry.test.ts` (the reader snapshot and agy's reader order now list `agy-text-question`), and four agy 1.6.1 fixtures (account and paths replaced with example values).
- `changelog.d/agy-text-question.md` (new): the `### Added` entry for the release notes.

## Verification

- `bun test server/dialogs`: 622 pass, 0 fail.
  - The first report did not run this directory. The merge check later found that `registry.test.ts` failed 3 tests on this branch, because its reader snapshot did not list the new reader.
  - Fixed in `75cf779a2`.
- `bun test server/card-waits.test.ts`: 26 pass, 0 fail.
- `bun test server/prompt.test.ts -t Antigravity`: 13 pass, 0 fail. This covers the answer route:
  - A number or typed text goes out, followed by Enter.
  - Once the block is answered, or an idle shell holds the input, the route returns 409 `prompt_changed` and types nothing.
- `bun run typecheck`: pass.
- Full suite `bun test server shared`, with `OVIS_PTY_SIDECAR_BIN` set:
  - Run as one process, about 260 tests fail across 29 files.
  - Every one of those 29 files was then run alone on `main` and on this branch.
  - The results match file by file (table in [after/tests.txt](https://github.com/Mineru98/ovis/blob/main/.issue/127/evidence/after/tests.txt)).
  - Run alone, only three files fail, and they fail the same tests on `main`: `claude-session.contract` (15), `api.contract` (1) and `machine-profile-api.contract` (1).
  - Every other file passes alone on both sides, including `server/core/status.test.ts` (201 pass).
  - This branch adds no failing test.
- Code review (`issue-review`, independent subagent):
  - First pass: critical 0 / high 0 / medium 1 / low 2. The medium finding was fixed in `ac6c1e652`: an unmarked choice wrapped on a narrow screen read as two choices. Unmarked choices are now read from the ledger only.
  - Second pass: critical 0 / high 0 / medium 1 / low 5.
  - Third pass, on `75cf779a2` after the registry fix: critical 0 / high 0 / medium 2 / low 5.
  - Fourth pass, on `ce7e3aa45` with the changelog fragment: critical 0 / high 0 / medium 2 / low 7. It found that the fragment overstated custom answers, and the wording was fixed in `54015c038`.
  - Fifth pass, on `54015c038` (the final code): critical 0 / high 0 / medium 0 / low 6. It found that the changelog now matches the code.
  - The branch history was then rewritten only to put three evidence commits' subjects in English (the trees are unchanged), so the hashes above are the rewritten ones. A sixth pass recorded the review again on `54015c038`: critical 0 / high 0 / medium 1 / low 5. Its result is in `review.json`.
  - Every finding still open from any pass is listed below, with the severity the pass that found it gave.

## Remaining issues

- (medium) A typed custom answer, and an unnumbered choice's words, go into agy's composer as raw text with Enter about 30 ms later. The chat's own send uses a bracketed paste and `closeMention`. So an answer that starts with `/` or ends with an `@mention` could run a command or pick a suggestion.
- (medium) A block whose question sits only on the `[QUESTION]` header row, such as `[QUESTION] Which branch?` followed by numbered choices, gives no card. Nothing is typed, but the pane does not show as waiting.
- (low) When the question text itself holds a numbered list, choices are taken to start at that list, the real choices break the numbering, and the block gives no card.
- (low) For a block read from the conversation history (clipped, or with unmarked choices), the chat-send guard holds queued messages only once the card check has begun its wait. In the short gap between agy going idle and that check, a queued chat message could be typed in as the answer.
- (low) On the screen path the question keeps the pane's line breaks: wrapped choices are re-joined, the question is not. A numbered `3. Other:` row is not taken as the custom-answer row.
- (low) After the answer's text is typed, Enter is sent without re-reading the composer: `agy-text-question` is not in the responder lists that check the composer before Enter, as the native `agy-question` does. Anything typed into the composer in between would be submitted with the answer.
- (low) The upward scan stops at any row starting with `> `. A quoted line inside the question block is read as the user's own message, and a fully visible block is then treated as cut off and read from the ledger.
- (low) With numbered or bulleted choices, a closing sentence after the last choice is joined to that choice's label.
- (low) `agyTextQuestionFromReply` accepts a screen tail with no visible rows: an empty suffix always matches.
- (low) Among unmarked choices, a choice that ends in `?` is read as part of the question, together with every choice above it.
- (low) While a clipped or unmarked block waits, each card read (about once a second) also takes a herdr snapshot and reads the ledger.
- (low) One doc comment in `agy-text-question.ts` breaks mid-sentence.
