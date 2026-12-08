## Summary

Saved prompts can now be reordered. With two or more prompts, each row has a handle that moves it by mouse or finger. Up and Down on the focused handle move it one place. The order is the order of the shared `savedPrompts` list, and a local reorder survives a merge with another device's changes.

## Before and after

Captured from the demo app, light theme. Red boxes mark what changed.

| Before | After |
| --- | --- |
| ![Desktop dialog before the change](https://github.com/user-attachments/assets/da36187b-202c-472c-a812-368a8ff4403a) | ![Desktop dialog with a handle on each row](https://github.com/user-attachments/assets/8859c84d-5c43-4e35-956e-3f85fb36fb80) |
| ![Phone dialog before the change](https://github.com/user-attachments/assets/caec8107-b5d4-4f7d-b687-e065fd36c9af) | ![Phone dialog with a handle on each row](https://github.com/user-attachments/assets/0ef60ebc-f748-4e1c-9cc7-5a3f9e9fdc91) |

<details>
<summary>Dragging and after the drop</summary>

| While dragging the third prompt to the top | After the drop |
| --- | --- |
| ![Dragged row dimmed with a drop line above the first row](https://github.com/user-attachments/assets/634807d9-3125-4bd9-95a2-ec6e49c04ec8) | ![The dragged prompt is now first](https://github.com/user-attachments/assets/0d0328ab-bbcb-40ad-9ad7-e6d1dcf24bf6) |

</details>

## Changed files

- `src/components/SavedPromptsDialog.tsx`, `.css`: handle, drag, drop line, edge auto-scroll, arrow keys, position announcement
- `shared/saved-prompts.ts`: the merge takes the order from the shared list rebase
- `shared/preferences-list.ts`: moved from `src/lib/preferencesList.ts` so `shared/` can use it
- `src/lib/preferencesSync.ts`: a reorder carried over a reload is no longer replaced by the server's old order
- `src/lib/i18n/composer.{ko,ja,zh}.ts`, `DESIGN.md`, `changelog.d/saved-prompts-reorder.md`

## Verification

- `bun run check fast` passed at the final code commit: 27396 unit tests passed, 0 failed, 291 skipped. The runner skips workflow syntax.
- Real browser on the demo, desktop mouse and phone touch: drag both ways, arrow keys with focus kept, reopen, reload, auto-scroll in a 30-prompt list, tap to insert, hold to copy.
- A separate verifier agent ran seven related browser regressions and the desktop and phone, dark and light matrix. It found that Down did not scroll a long list. That is fixed.
- Two devices on an isolated test server: an unsent reorder is kept over the other device's added prompt, and a change arriving mid-drag cancels the drag.
- Independent code review of 8 files. First pass: one medium finding (reload lost an unsent order), fixed. Second pass on the final commit: no findings.

## Remaining issues

These come from the existing preference sync and apply to every shared setting. This change does not alter them.

- A reload loses an unsent change after three failed saves (sync paused) or while the event stream is down.
- After a failed save, a newer list from another device replaces the unsent local one, including its order.
- Touch was checked with Chromium touch emulation. No physical iOS or Android device was used.
- `composer-draft-demo-regression` cannot start on `main` either (`MAX_COMPOSER_CHARS` is not exported). Only the related browser scripts were run, not all that `browser-checks.ts` matches.
