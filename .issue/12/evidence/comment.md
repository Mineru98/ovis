## Summary

Adds a saved prompt library to the chat composer. On a wide card an archive button sits left of Send/Stop; at 640px and below it is a "Saved prompts" chip over the card, so the control row keeps its room for the model (decided during the work: the button in the row pushed the model label out on a 390px phone).
Prompts are stored in the shared preferences (new key `savedPrompts`, merged prompt by prompt like `customCommands`), so every device of the server sees the same list. The 64 KB shared document limit is kept: past it the existing save error shows.
A tap puts the prompt into the message box at the caret without sending it or typing Enter; holding a row for 0.6 s copies the prompt on the lift and says "Prompt copied".

## Before / after

| Before | After |
| --- | --- |
| ![Composer on desktop, before](https://github.com/user-attachments/assets/df51c0f3-95b9-464c-8898-0897d2f19e3f) | ![Composer on desktop, after: Saved prompts button left of Stop](https://github.com/user-attachments/assets/3a56a52f-8b29-48f2-8633-cc9a2e0e48c9) |
| ![Composer on a 390px phone, before](https://github.com/user-attachments/assets/307f87af-dc7a-4b10-93f6-672229b9adf9) | ![Composer on a 390px phone, after: Saved prompts chip over the card, model chip kept](https://github.com/user-attachments/assets/e132df6e-f595-4aa9-b87b-d8149c7de0d5) |

The red box marks the changed area. Captured from the demo app (light theme), not a live session.

<details>
<summary>Saved prompts dialog (desktop and phone)</summary>

| Desktop | Phone |
| --- | --- |
| ![Saved prompts dialog on desktop](https://github.com/user-attachments/assets/3febe305-bd8c-4d06-98c2-daee15dbb021) | ![Saved prompts dialog on a 390px phone](https://github.com/user-attachments/assets/61a59c03-12a0-463c-b20a-9fccbceb9aa2) |

</details>

## Changed files

- `shared/saved-prompts.ts` (new): the entry shape, `sanitizeSavedPrompts`, `rebaseSavedPrompts` (by id)
- `shared/preferences.ts`: `savedPrompts` added to `SHARED_SETTING_KEYS`
- `src/lib/settings.ts`, `src/lib/preferencesSync.ts`: type, shared scope, default, sanitize, per-prompt rebase on conflict
- `src/components/SavedPromptsDialog.tsx` / `.css` (new): list, add/edit form (Title and Prompt required, Prompt box grows to 40vh then scrolls), delete with confirm, tap to insert, hold to copy
- `src/components/Composer.tsx` / `.css`: the button left of Send, the phone chip row (hidden while an agent's question is docked), insertion at the caret, an insert past the message limit refused whole with the existing note
- i18n (ko, ja, zh); `Title` and `Prompt` moved to the base dictionary since two parts use them now
- `DESIGN.md`, `changelog.d/composer-saved-prompts.md`
- `scripts/composer-fit-demo-regression.ts`: the keyboard-order check now starts from Saved prompts, which sits between the context ring and Send

## Verification

- `bun run typecheck` passes
- Unit tests: `shared/saved-prompts.test.ts`, `src/components/SavedPromptsDialog.test.tsx` (tap inserts without copying, 0.6 s hold copies on the lift, required fields, a 100,000-character prompt accepted by the form, edit, delete), `src/lib/preferencesSync.test.ts` (two devices adding at once keep both), i18n and conventions tests pass
- Browser regressions passing: composer-fit, composer-send, prompt-dock, plan-chip, tap-targets, phone-safe-area, chat-greeting, held-rows, restored-draft, phone-back, preferences-sync
- Code review (separate agent, 4 rounds): final round critical 0 / high 0 / medium 0 / low 5
- Not caused by this change, fails on `main` too: `src/lib/i18n.test.ts` "phone app's own Korean" (no `app/web` in a checkout), `scripts/composer-draft-demo-regression.ts` (imports a `MAX_COMPOSER_CHARS` that `src/lib/compose.ts` no longer exports), `scripts/ui-regression.ts` stops at its 20,000-character count check (the limit became 200,000 in #6)

## Remaining issues

- On a phone the chip row takes the top of the floating composer, so the transcript fades behind the chip row rather than the card (same as with quick replies turned on).
- While editing, the phone's Back and a tap on the scrim close the whole dialog and drop the unsaved text; Escape only returns to the list.
- Saving an edit of a prompt another device deleted meanwhile drops the edit without a word (as with custom commands).
- The insert position is read when the dialog opens; a draft that changes meanwhile (an upload's path landing) can move the right spot.
- Copy works only with a pointer hold; there is no keyboard way to copy.
- `rebaseSavedPrompts` repeats `rebaseCustomCommands`.
