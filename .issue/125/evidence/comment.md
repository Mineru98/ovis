## Summary

Reproduced: a saved prompt with a long title or preview took three rows at both widths, while a short one stayed on one.
The row wraps so that an error note can sit under it, and the card's flex basis was its own unwrapped text, so a long title filled a line by itself.
The card now starts from zero (`flex: 1 1 0`) and grows into the room the handle, Edit and Delete leave. The row still wraps for the note.

## Before and after

| Width | Before | After |
| --- | --- | --- |
| 1280x800 | ![Saved prompts at 1280x800, before: the first prompt on three rows](https://github.com/user-attachments/assets/b791bb31-ae32-4598-a0e0-7634159b197c) | ![Saved prompts at 1280x800, after: the first prompt on one row](https://github.com/user-attachments/assets/739c8f5d-3ca1-4311-9255-a9c1821998ab) |
| 390x844 | ![Saved prompts at 390x844, before: the first prompt on three rows](https://github.com/user-attachments/assets/cf417941-8ad9-450e-af42-50ccbd2a09e7) | ![Saved prompts at 390x844, after: the first prompt on one row](https://github.com/user-attachments/assets/8b838138-5da6-47e3-8277-49c379d2b3e4) |

The red box marks the first prompt's row. Captured from the disposable demo in headless Chromium; only the CSS line differs between the two sides.

| Row with a long title | Before | After | Change |
| --- | ---: | ---: | ---: |
| Height at 1280x800 (px) | 135.5 | 59.5 | **-56%** |
| Height at 390x844 (px) | 155.5 | 59.5 | **-62%** |

The card itself is 59.5 px high in every case.

## Acceptance criteria

- [x] All four controls stay on one row without overlap or horizontal scrolling.
- [x] Before and after screenshots from an isolated browser session at both widths.
- [ ] After deployment, refresh the page and reopen the dialog. Not done: nothing is deployed yet.

## Changed files

- `src/components/SavedPromptsDialog.css`: the card's flex basis
- `scripts/saved-prompts-row-demo-regression.ts`: new browser regression for the row at both widths
- `scripts/ci-browser.sh`: runs that script in CI

No changelog entry: the three-row layout came in with #120, which no release has had yet.

## Verification

- `bun scripts/saved-prompts-row-demo-regression.ts`: fails without the CSS change, passes with it
- `bun run check fast`: passes
- Separate UI verifier: PASS. Widths from 280 to 1280 px, dark and light, English and Korean, error notes, reordering, edit, delete and copy
- `ui-contexts-regression` failed in the verifier's first run, because the change was committed while that run was going and the script compares the build with HEAD. It passed when rerun on 56244f9ba
- Separate code review: no critical, high or medium findings, 1 low (below)
- Not covered: Safari, Firefox, a real phone, the CI runner image

## Remaining

- Low review finding: the new script does not check that an error note stays under the row at full width. The UI verifier checked that with its own probe at 1280, 390 and 320 px.
- Seen by the verifier, outside this change: at 390x844 a synthetic swipe that starts on a card's text does not scroll the list, also on the base. Needs a check on a real phone.
- Seen by the verifier, outside this change: uncaught errors from `flush` in `src/lib/savedPrompts.ts` when prompts are saved or reordered quickly. `reading 'kind'` also occurs on the base; `reading 'reference'` was seen once, only with this change applied, in a file it does not touch.
