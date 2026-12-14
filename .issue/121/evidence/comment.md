## Summary

#119 moved the saved prompts out of `preferences.json` and deleted `settings.savedPrompts`, so a rollback to 0.5.20 showed an empty list. This change keeps that key as a copy 0.5.20 can read, takes what 0.5.20 changed there into the new store at the next start, refuses an old page's `savedPrompts` write instead of answering 200, and sends the prompts an old page left unsent after a reload.

Branch `fix/121-saved-prompts-rollback`. Not a UI change, so the evidence is a scripted run rather than screenshots.

## Before / after

The script below runs the real stores of each checkout and the real 0.5.20 `PreferenceStore` (from `004eea48b`) against one temporary state folder. It upgrades, edits, rolls back to 0.5.20, edits there, upgrades again, then sends an old page's write. It never touches a live herdr session or state folder.

| Step | Before (`5f34eac`) | After (`39a0650`) |
| --- | --- | --- |
| 0.5.20 reads prompts after the rollback | 0 | 3 |
| 0.5.20 sees the edit made before the rollback (p2) | - | "Summarize (new)" |
| Re-upgrade keeps 0.5.20's edit of p1 | "Review" (lost) | "Review (rollback edit)" |
| Re-upgrade keeps p4 added under 0.5.20 | true | true |
| Re-upgrade keeps the earlier edit of p2 | "Summarize (new)" | "Summarize (new)" |
| `preferences.json` still holds `savedPrompts` | false | true |
| Old page `PUT /api/preferences {savedPrompts}` | 200 (dropped) | 400 `saved_prompts_moved` |
| `PUT /api/preferences {theme}` | 200 | 200 |

Raw output: [before/rollback.txt](https://github.com/Mineru98/ovis/blob/main/.issue/121/evidence/before/rollback.txt), [after/rollback.txt](https://github.com/Mineru98/ovis/blob/main/.issue/121/evidence/after/rollback.txt), script [rollback-121.ts](https://github.com/Mineru98/ovis/blob/main/.issue/121/evidence/rollback-121.ts).

## Changed files

- `server/saved-prompts.ts`:
  - `saved-prompts.json` records `legacy`, the list as it last stood in `preferences.json`.
  - `takeLegacy` takes what changed there since. The first run adds only the missing prompts. Later runs also take edits, additions and deletes.
  - `keepLegacyPrompts` / `noteLegacyPrompts` keep the copy and that record in step.
  - The one-off `preferences-before-saved-prompts.json` copy is gone.
- `server/preferences.ts`:
  - The copy sits in the preferences document. `writeLegacyPrompts` saves it with a new revision, so an open 0.5.20 tab takes the current list.
  - A save that would push the document past the 64 KB 0.5.20 accepts drops the copy.
  - Nothing is noted while `preferences.json` cannot be read.
  - `PUT` with `settings.savedPrompts` answers 400 `saved_prompts_moved`.
- `server/index.ts`: wires the copy at start and after each prompt or preferences save.
- `src/lib/savedPrompts.ts`: `adoptUnsent` keeps the prompts an old page carried over a reload. After the next read they are sent:
  - new ones as new prompts;
  - ones the server holds over revision 0, so the user picks a side instead of a stale copy winning;
  - unchanged or deleted ones are not sent.
- `src/lib/preferencesSync.ts`: hands `savedPrompts` from the `ovis:preferences-unsent` carry to that sync.
- Tests:
  - `server/saved-prompts.test.ts` adds a failed-activation test, the 64 KB cases, the open-old-tab case and the unreadable-file case.
  - Also updated: `server/state-merge.test.ts`, `src/lib/savedPrompts.test.ts`, `src/lib/preferencesSync.hook.test.ts`.
- `changelog.d/saved-prompts-own-store.md`: notes the rollback behaviour.

## Verification

- `bun run check fast`: typecheck, build and 27,477 unit tests pass on the final commit.
- Code review, five passes; each later pass checked the fixes of the one before:

  | Pass | High | Medium | Low |
  | --- | --- | --- | --- |
  | 1 | 1 | 1 | 5 |
  | 2 | 1 | 3 | 3 |
  | 3 | 1 | 0 | 3 |
  | 4 | 0 | 1 | 4 |
  | 5 (`39a0650`) | 0 | 0 | 2 |

  Each high and the 64 KB medium were fixed. After the second pass the maintainer chose which findings to fix.
- The scripted rollback above, before and after.

## Remaining issues

- Medium, left by choice:
  - A damaged `preferences.json` at start leaves the record as it was until the next prompt change.
  - Once the copy falls behind, a prompt edited under 0.5.20 replaces a newer edit without a clash.
- Low:
  - 0.5.20's client shows the 400 as a generic error, with the reload hint in the detail, and refuses the rest of that save until the page is reloaded.
  - `state-merge` writes `saved-prompts.json` without `legacy`, so the sibling folder takes only missing prompts at its next start.
  - The copy is written before the record. A crash between the two, after a save dropped the copy, can let a later 0.5.20 list delete prompts.
  - A file unreadable at start but readable later is noted without taking in what 0.5.20 changed there.
  - A carried prompt deleted long ago, past the 200 deletion records kept, can come back.
  - Each prompt change now also saves the preferences document (one more broadcast and revision).
