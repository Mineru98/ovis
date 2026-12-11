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
- `src/lib/promptAnswer.ts`: key rows are left out of the typed numbers and the hint's number range, but typing a key's name in the chat (`Esc`, `Enter`) still picks its row, and the confirmation names it without a number. A card whose rows are all keys says to press a key above or type its name. A number gap (a key row amid the answers) is listed, not spanned (`1, 2, 4`).
- `changelog.d/prompt-card-key-buttons.md`: a `### Changed` entry.
- `src/lib/i18n/composer.{ko,ja,zh}.ts`: `Esc`, `Terminal keys, sent as they are`, `Press Esc in the terminal` (`Enter` and `Press Enter in the terminal` already existed). `src/lib/i18n.test.ts`: `Esc` added to the names kept the same on purpose, beside `Enter`.
- Tests: `PromptCard.test.tsx`, `PromptCard.submission.test.tsx`, `promptAnswer.test.ts` (including a card whose rows are all keys).

A client without this change still draws and sends the Enter and Esc rows, because the server keeps them in `options` (no server change here).

## Verification

- `bun test` on the PromptCard, promptAnswer, i18n, conventions and changelog tests: 200 pass, 0 fail.
- `bun run typecheck` passes, `bun run build` passes, `bun run test:unit`: 27456 pass, 0 fail (on ceff347c6).
- Captures at 320x900 and 1280x900, same page and state before and after. Recaptured on ceff347c6: the card looks the same as the after images above.
- Code review (`issue-review`) on ceff347c6: critical 0, high 0, medium 0, low 3.

## Remaining issues

- Low (review): when a typed message picks a key row, the confirmation shows `Send Esc?`, but the Esc button itself gets no typed mark, unlike a numbered row.
- Low (review): Claude's question card has an Esc key with no row, so typing `Esc` in the chat is not matched to it; on that card it is sent as typed text (as before this change).
- Low (review): the number-gap listing also applies where a typed-answer row sits amid the answers (GJC's "Other"), e.g. `Type 1, 3, 4 or your own reply…`; the code comment names key rows only.
- The hint `Terminal keys, sent as they are` is not tied to the buttons as a group label for screen readers; each button has its own name.
- The captures come from a standalone page rendering PromptCard, not the demo or a herdr test session; accepted as equivalent evidence for criterion 4.
- The evidence was not mirrored to `main` by a separate commit; it reaches `main` only through the squash of this PR.
