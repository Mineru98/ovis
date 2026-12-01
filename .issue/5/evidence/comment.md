## Summary

One chat message now holds up to 200,000 characters instead of 20,000, and Settings > Chat > Composer has a new **Message length limit** row (1,000–200,000 in steps of 1,000, default 200,000, saved per device, with reset). The composer, pasting, paste-and-send, quotes, diff line notes, picked browser elements, the queued-message editor and the new-session dialog's first message all follow the chosen limit, and the server accepts up to 200,000 (`MAX_MESSAGE_CHARS` in `shared/launch-rules.ts`).
Over the relay, one browser→PC frame holds 1 MiB, so a message too large for it (about 170,000 Korean or Chinese characters) is stored as a text file under `<pane cwd>/.ovis/` and only its `@path` goes to the agent. A pane with no agent refuses it, since a shell would run the path.

## Before and after

| Before | After |
| --- | --- |
| ![Composer with 25,000 characters typed - before](https://github.com/user-attachments/assets/43ee4c0f-5e2a-4c5d-a69a-50119c7d7bd4) | ![Composer with 25,000 characters typed - after](https://github.com/user-attachments/assets/a1b0b395-eed2-4345-9253-cd5d0ed284bb) |

The red box is the composer after 25,000 characters were filled in at once. Before, it kept 20,000 and showed the 20,000-character limit notice; after, all 25,000 stay and no notice appears. Demo session, 1440x900, light theme.

| Before | After |
| --- | --- |
| ![Settings Chat Composer group - before](https://github.com/user-attachments/assets/bf4cc6a7-52b5-464b-b937-3bf6a2446ffc) | ![Settings Chat Composer group - after](https://github.com/user-attachments/assets/7fd1c98e-98c7-4053-a46b-c737b9854ecf) |

The outer box is the Composer group in Settings > Chat; the inner box in the after shot is the new Message length limit row, showing the default 200000 characters.

## Changed files

- `shared/launch-rules.ts`: `MAX_MESSAGE_CHARS = 200_000` for composer, queued and first messages; the argv prompt limit stays 20,000 as `MAX_PROMPT_ARGUMENT_CHARS` (Codex `--` prompt, agent-tools task)
- `server/core/composer.ts`, `server/pending-input.ts`, `site/demo/transport.ts`, `shared/protocol.ts`, `shared/workspace-lifecycle.ts`: server and demo limits, doc comments
- `src/lib/settings.ts`: `composerMaxChars` (device scope, integer clamped to 1,000–200,000, kept out of telemetry)
- `src/lib/compose.ts`, `chatQuote.ts`, `diffLineNotes.ts`, `browserPick.ts` and `Composer.tsx`, `NewSessionDialog.tsx`, `PaneTerminal.tsx`, `ReplyComments.tsx`, `RepoDiffViewer.tsx`, `PullRequestPanel.tsx`, `App.tsx`: read the setting instead of the fixed 20,000
- `src/lib/agentLaunchMode.ts`: a Codex first prompt over 20,000 characters goes as a pending first message instead of a launch argument
- `src/lib/useTerminalSends.ts`, `PaneTerminal.tsx`: the relay file path (upload, `@path` with `agent_only`, refusal for a pane without an agent, nothing sent if the pane changed or the connection restarted during the upload)
- `src/components/SettingsChatPage.tsx`, `SettingsControls.tsx`/`.css`: the new row; `Stepper` gains `increment` and a wider field for a word unit
- i18n (ko/ja/zh), tests, `changelog.d/composer-message-limit.md`
- `.claude/skills/verify-pending-lease/` and `verify-turn-gate/` `covered.blobs` / `pins.json`: re-recorded after the formal checks below

## Verification

- `bun run typecheck` passes.
- Focused unit tests on the final code: 413 pass, 0 fail (compose, settings, diff notes, browser pick, terminal sends incl. 6 relay-file cases, launch mode, composer paste, framing, conventions, pin tests).
- Full `test:unit` on the first commit: 27,584 pass, 4 fail. Two pin mismatches were then re-verified and re-recorded (below). The others are not from this change: `device-journal` passed on rerun, and the i18n `app/web` test fails on `main` too.
- Integration on an isolated herdr test session (`server/pending-input.contract.test.ts`, `server/api.contract.test.ts`): 336 pass, 0 fail, including a real 200,000-character submit that reached the pane byte for byte, and refusal at 200,001.
- Formal checks, since the enqueue refusal message in `server/pending-input.ts` moved the pins: `verify-pending-lease` TLC run of `PendingLease.cfg` found no error over 4,709,805 states, and all 9 `broken-*` configs broke their rules. `verify-turn-gate` `check.ts` passed every config, and every broken/limit config broke as it must. `workspace-routes.ts` drift from #4 is outside the lease model and was recorded with these files.
- Code review (`issue-review`, a separate subagent, 4 rounds): round 1 found one high (a relay file message could go to another pane if the user switched panes during the upload), fixed in `bc36acb14`; round 2 found the same through a reconnect, fixed in `63d90caaa`. The last review of the current code (`8ebfd74da`) is critical 0 / high 0 / medium 1 / low 4.

## Remaining issues

- (medium) A saved draft longer than a newly lowered limit is refused with the "too long with the comments" note even without comments, and picking a completion cuts the text past the limit without warning.
- (low) A message dropped because the pane changed during a relay upload is shown as "the connection dropped".
- (low) The relay file is uploaded before the send checks (connection, observe role, `agent_only` support), so a failed send leaves a file in `.ovis/`, and a retry adds another. Files under `.ovis/` are never cleaned up.
- (low) The Settings field refuses "50,000" typed with a comma, though the range hint shows commas.
- (low) The 200,000 limit applies whatever version the connected PC runs: an older Ovis still caps at 20,000 and refuses longer messages (the draft stays). A machine reached through another PC (machine route) is not covered by the relay file path.
