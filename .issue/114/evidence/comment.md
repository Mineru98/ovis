## Summary

Claude Code 2.1.345's AskUserQuestion screens now read as `claude-question` cards instead of the fallback menu. The `Ask · <header>` line and the `Ask  Scope ✔   Checks   Submit` tab bar give the title and steps, options keep their descriptions, and "Type something else" is the text field (`custom_option_index`). The older layouts still parse as before.

## Before / after

Ten screens recorded from Claude Code 2.1.345 in an isolated herdr session, passed through `parseInteractivePrompt("claude", …)` on `main` (793aad336) and on this branch. The red boxes mark the single question and the tabbed multiple choice.

| Before | After |
| --- | --- |
| ![Parser result on main: every 2.1.345 screen falls to fallback-menu](https://github.com/user-attachments/assets/13d4cd6e-5897-4f9d-ac75-c0084d16b21c) | ![Parser result on fix/114: nine screens read as claude-question](https://github.com/user-attachments/assets/d0c99335-a897-4ee8-bcc7-859effc88225) |

Raw parser output: `.issue/114/evidence/before/parse.txt`, `.issue/114/evidence/after/parse.txt`.

## Changed files

- `server/dialogs/claude.ts`: the hint pattern accepts the 2.1.345 hints (`↑/↓ to navigate · enter to select`, `←/→ to switch`, `space to toggle`, `enter to submit`, `enter to confirm`). The `Ask · <header>` line is read as the header. The `Ask` tab bar is read, with an answered tab marked `✔` and the shown tab drawn in reverse video. The last row is the typed-answer row, drafted or not, with no "Chat about this" row. The unnumbered `Next` / `Submit` row of a multiple choice is handled. The typed-answer check (`customEditorMatches`) works on the new layout. The 2.1.345 review screen (`Submit answers` / `Cancel`) is not read as a question.
- `server/prompt.ts`: the colored re-read that tells which tab is shown also starts for the `Ask` tab bar. Without it the live card had no steps.
- `server/dialogs/claude.test.ts`, `server/prompt.test.ts`: tests on the new fixtures.
- `server/fixtures/claude-question-2.1.345-*-119.txt`: ten recorded screens (colored pane.read, 119 columns).
- `changelog.d/claude-2-1-345-question-card.md`

## Verification

- `bun test server/dialogs/claude.test.ts`: 68 pass. `bun test server/prompt.test.ts server/dialogs/`: 1148 pass.
- `bun run typecheck` and `bun run test:unit`: 27444 pass, 0 fail.
- Live answers through `POST /api/pane/prompt/answer` against Claude Code 2.1.345 in the isolated herdr session `ovis-114` (`.issue/114/evidence/after/live-answers.txt`). Claude's own answered line matched each request: an option (`Squash now`), a typed answer, a typed answer over a drafted row (the draft was cleared), a typed answer on a multiple choice, two tabbed questions (`Server` / `test`), and step back / step index navigation (`Client` / `lint, build`).
- Code review (`issue-review`): critical 0, high 0, medium 0, low 1.

## Remaining issues

- The 2.1.345 review screen after several questions (`Submit answers` / `Cancel`, no "Ready to submit your answers?" line) still shows the fallback card, as before this change. Answers go through. It needs its own `claude-submit` reading.
- Going back to an answered single-choice tab shows the chosen option's label with Claude's ` ✔` mark (`Client ✔`). Answering is not affected.
- No 2.1.345 recording of a question with option previews exists. That path is unchanged.
- Review (low): the layout split in `parseClaudeQuestion` is written as nested ternaries (`submitLine`, `drafted`, `selectedIndex`, `menuLabels`). They are correct for the recorded screens.
