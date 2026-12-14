## Summary

Saved prompts no longer live in the 64 KB shared preferences document. Each prompt is now its own record with its own revision in `saved-prompts.json`, synced prompt by prompt. Large edits are no longer refused with 413 and then lost on reload.

An edit the server cannot take yet stays in a localStorage outbox. It survives a reload, shows its reason with Retry and Discard, and is sent once the server answers. If another device changed the same prompt first, the dialog asks which copy to keep.

## Before / after

All shots come from an isolated `ovis-test` herdr session and a temporary state dir seeded with a ~58 KB legacy `settings.savedPrompts` list. The prompt "Review checklist" was edited to add 8 KB and then saved.

| Before | After |
| --- | --- |
| ![Before: the 8 KB edit shows after Save but the PUT /api/preferences was refused with 413](https://github.com/user-attachments/assets/576d342a-036e-4e2b-b131-4cf6cc17c46b) | ![After: the edited prompt is saved on the server](https://github.com/user-attachments/assets/3fc0521a-f9ff-4ae1-9c49-6e4b7cc4ec3e) |
| ![Before: after a reload the edit is gone](https://github.com/user-attachments/assets/15a7b0fa-09c1-4e07-9d70-b3a289977f7e) | ![After: after a reload the edit is still there, as the server holds it](https://github.com/user-attachments/assets/93162973-c0f2-4040-876b-dcbe4a678ddb) |
| ![Before: a second device never gets the edit](https://github.com/user-attachments/assets/1a7eb88f-66e6-4d3f-9f9c-969739a4a50c) | ![After: a second device shows the edited prompt](https://github.com/user-attachments/assets/4458a30c-d27d-4390-b4c0-97ff269510f5) |

The red box marks the changed area. Request log from the browser:

- Before ([requests.txt](https://github.com/Mineru98/ovis/blob/main/.issue/119/evidence/before/requests.txt)): `PUT /api/preferences 413` three times. The edit was never stored.
- After ([requests.txt](https://github.com/Mineru98/ovis/blob/main/.issue/119/evidence/after/requests.txt)): one `GET /api/saved-prompts` manifest, one `GET /api/saved-prompts/prompt?id=…` per prompt on the first load, then a single `PUT /api/saved-prompts/prompt 200`. Later loads read the manifest only.

<details>
<summary>After: server out of reach (2 more shots)</summary>

Prompt writes were made to fail in the browser as a dropped connection would.

| Right after Save | After a reload |
| --- | --- |
| ![After: the unsent edit shows its reason with Retry and Discard](https://github.com/user-attachments/assets/39709beb-122c-46a9-95de-be2b56596e49) | ![After: after a reload the unsent edit is still held with Retry and Discard](https://github.com/user-attachments/assets/874d2da4-cd30-4082-a2e7-9409080a2bc4) |

</details>

## Changed files

- `shared/saved-prompts.ts`: the per-prompt record, manifest, limits (256 KB per prompt, 200 prompts), and the conflict and notice shapes. `rebaseSavedPrompts` is removed.
- `server/saved-prompts.ts` (new): `SavedPromptStore` on `saved-prompts.json` with tombstones, plus the routes: `GET /api/saved-prompts`, `GET/PUT/DELETE /api/saved-prompts/prompt` with `expected_revision` (409 with the current record), and `PUT /api/saved-prompts/order`. It also does the one-time move out of `preferences.json`.
- `server/index.ts`, `server/dispatch.ts`, `server/dispatch-routes.ts`, `server/account/account-row-rights.ts`: register the routes (`drive` right) and the store.
- `server/machine-events.ts`, `server/machine-api.ts`, `shared/machines.ts`: a `{type: "saved-prompts", revision}` notice on the WS and SSE event streams, never the list.
- `server/preferences.ts`, `shared/preferences.ts`: `savedPrompts` leaves `SHARED_SETTING_KEYS`. A legacy list that could not be moved yet is written back untouched.
- `server/state-merge.ts`: the PC state merge moves each dir's list first, then joins the stores prompt by prompt.
- `src/lib/savedPrompts.ts` (new): the sync (manifest, changed ids only, localStorage outbox, conflicts). It is started from `src/lib/useMachineRoster.ts` and woken by the notice.
- `src/lib/api.ts`, `src/lib/settings.ts`, `src/lib/preferencesSync.ts`: the new API calls. `savedPrompts` is removed from settings and the preferences rebase.
- `src/components/SavedPromptsDialog.tsx`/`.css`, `src/lib/i18n/composer.{ko,ja,zh}.ts`: the failure note (Retry/Discard) and the conflict choice (Keep mine / Take the other device's).
- `site/demo/transport.ts`, `DESIGN.md`, `changelog.d/saved-prompts-own-store.md`

Stored format: the new owner is `server/saved-prompts.ts`, which writes `saved-prompts.json` (`{version: 1, revision, order_revision, prompts, tombstones}`). The previous shape was `preferences.json` `settings.savedPrompts`. Before the key is removed, `preferences.json` is copied once to `preferences-before-saved-prompts.json`. A `saved-prompts.json` that is too new or unreadable is kept as it is and answers 503 instead of an empty list.

## Verification

- `bun run check fast` passed (typecheck, generated files, unit and contract tests).
- New tests:
  - `server/saved-prompts.test.ts` (11): 200 KB-class saves across a restart, 409 on the same prompt, a different prompt kept, delete/tombstones, order, 413/blank, a too-new document kept, the notice on open and on change but not on a theme change, and migration. The migration tests cover a normal move, every prompt past the limits with the copy kept, a store write failing (the legacy list kept and moved at the next start), and a `preferences.json` rewrite failing (both copies kept, no duplicates).
  - `src/lib/savedPrompts.test.ts` (8): only the changed prompt is fetched, 200 KB reaches a second device, an edit made with the server out of reach survives a reload and is sent later, a pull never overwrites the outbox, different prompts both kept, a same-prompt conflict settled as mine or theirs, too-large not retried, a 403 held through a reload, deletes and order.
  - `src/components/SavedPromptsDialog.test.tsx`: a too-large edit shows its warning with Retry and Discard, and Keep mine resends after a conflict.
  - `server/state-merge.test.ts`: the merge moves both lists out of `preferences.json` and joins them, so the later write wins and a later delete stays.
- Code review (separate reviewer, 2 passes): first pass high 2, fixed in `87f91022b` (a 403 emptied the outbox; the migration skipped long titles and more than 200 prompts). Second pass: critical 0, high 0, medium 3, low 7.

## Remaining issues

From the review. Nothing here blocks the change.

- Medium, rollback: the move runs at server start. A release rolled back to before this one finds no `savedPrompts` in `preferences.json`. Nothing is lost: the list is in `saved-prompts.json` and in `preferences-before-saved-prompts.json`. But the older release shows an empty list until the copy is restored by hand.
- Medium, old open tabs: a tab still running the previous client sees an empty list, and its saves to `settings.savedPrompts` are filtered out while still answered 200. This lasts until it reloads.
- Medium, two tabs: each tab writes the whole localStorage record. If both change prompts within the same moment, one tab's unsent edit can be overwritten.
- Low:
  - Discarding a prompt while it is being sent can stop the rest of that send pass.
  - An edit the old client had already been refused with 413 is not carried into the new outbox. It was lost on reload before as well.
  - Old clients treat the notice as a machine message and refetch a snapshot.
  - A newer client on an older PC keeps prompts on the device only.
  - The first pull fetches prompts one at a time.
  - Each edit rewrites the whole store file.
  - The request body allows only 16 KB of slack for JSON escaping.
  - The title limit is enforced on the server only.
