## Summary

`PromptCard` now reads `key_actions` from #112. Each key appears as an unnumbered `Enter` / `Esc` button at the bottom right of the card, after the typed-answer field, and is answered with `{ key_action }`. Rows that a key stands for are left out of the numbered list and the typed-number answers, and the other rows keep their numbers. Claude's question card now shows its Esc.

## Before / after

PromptCard rendered on its own (Vite page, light theme) with two cards: a fallback menu whose Enter and Esc rows are linked by `key_actions`, and a Claude question with `key_actions: [{ key: "escape" }]`. Before is `main` (dc92028c4), after is this branch. The red boxes mark the options list and the new key row.

**Desktop (1280px)**

| Before | After |
| --- | --- |
| ![Cards on main at 1280px: Enter and Esc are rows 5 and 6, no Esc on the Claude question](https://github.com/user-attachments/assets/3baf3e6d-631d-4bfc-b26b-0fd3f3df39b1) | ![Cards on this branch at 1280px: rows 1 to 4, then Enter and Esc key buttons at the bottom right; Esc under the Claude question's typed answer](https://github.com/user-attachments/assets/f5236ed8-9da8-48c4-8851-e50ffd5b156f) |

**Phone (320px)**

| Before | After |
| --- | --- |
| ![Cards on main at 320px](https://github.com/user-attachments/assets/3ff7a639-7220-4b92-a225-ce4ef794b7a3) | ![Cards on this branch at 320px: both key buttons stay on one line, the hint wraps](https://github.com/user-attachments/assets/87c26e95-0b2e-4277-aa82-889d0e4653b9) |

## Changed files

- `src/components/PromptCard.tsx`: rows named by `key_actions[].option_index` are skipped in the options list and in `hasChoices`. A `prompt-card-keys` row after the typed answer (and Skip) holds one button per key action, sending `{ key_action }`. Disabled, `title` and `aria-describedby` follow the option buttons (`held`, `watchReason`).
- `src/components/PromptCard.css`: the key row, right-aligned, buttons kept together on one line at 320px. Touch size comes from the shared `.btn` rule (`--touch-target` on coarse pointers).
- `src/lib/promptAnswer.ts`: `choices()` leaves key rows out, so typed numbers, typed names and the number range in the typed-answer hint no longer count them.
- `src/lib/i18n/composer.{ko,ja,zh}.ts`: `Esc`, `Terminal keys, sent as they are`, `Press Esc in the terminal` (`Enter` and `Press Enter in the terminal` already existed). `src/lib/i18n.test.ts`: `Esc` added to the names kept the same on purpose, beside `Enter`.
- Tests: `PromptCard.test.tsx`, `PromptCard.submission.test.tsx`, `promptAnswer.test.ts`.

A client without this change still draws and sends the Enter and Esc rows, because the server keeps them in `options` (no server change here).

## Verification

- `bun test` on the PromptCard, promptAnswer, i18n and conventions tests: 185 pass, 0 fail.
- `bun run typecheck` passes, `bun run build` passes, `bun run test:unit`: 27454 pass, 0 fail.
- Captures at 320x900 and 1280x900, same page and state before and after.
- Code review (`issue-review`): critical 0, high 0, medium 0, low 3.

## Remaining issues

- Low (review): a key row in the middle of the options would still sit inside the number range of the typed-answer hint, because hidden rows keep their original numbers. The server sends key rows last today.
- Low (review): on a card that also has a typed-answer field, typing `Esc` in the chat is now sent as typed text, not as the Esc row. The key buttons cover that action.
- Low (review): the hint `Terminal keys, sent as they are` is not linked to the buttons as a group label for screen readers. Each button has its own name (`Press Esc in the terminal`).
- The evidence is on the work branch only. It was not mirrored to `main`.
