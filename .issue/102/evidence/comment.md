## Summary

Both scripts failed because their fixtures no longer matched the app. No app code changed.

- `scripts/diff-line-notes-demo-regression.ts` assumed the composer limit is 20,000 characters. The default is `MAX_MESSAGE_CHARS` (200,000, `shared/launch-rules.ts:43`), so the 19,600-character draft plus a 300-character note never overflowed and the "too long" refusal at `:218` never appeared. The script now uses `MAX_MESSAGE_CHARS`.
- `scripts/ui-access-regression.ts` stopped in `relay-panel-regression.ts` (`checkRelayPanel`) for two reasons, both from #71 (hosted services must be named explicitly):
  - The fixture named no account service, so the page's CSP (`connect-src 'self'`, `server/static.ts`) blocked `https://account.ovis.sh/v1/providers`, the account counted as unreachable and the relay tab drew no sign-in. `checkRelayPanel` now sets `OVIS_ACCOUNT_SERVICE_URL` for the run and restores it in `finally`, as `connect-dialog-scroll-regression.ts` does.
  - The fixture's `RelayService` had no `app`, so the next assertion (`:369`) got `relay_app_missing` instead of `no_account_named`. The fixture now names an app. This is the same code #85 tracks for `relay-shell-browser-qa.ts` and `add-pc-more-relay-regression.ts`; those two scripts are untouched.

## Before and after

No screenshots: the change is to test scripts and nothing on screen changes, so there is nothing to box. The raw run output is the evidence (the worktree path is replaced by `<worktree>`).

| Script | Before (`origin/main`) | After |
| --- | --- | --- |
| `bun scripts/diff-line-notes-demo-regression.ts` | `TimeoutError` at `:218`, `EXIT=1` ([before](https://github.com/Mineru98/ovis/blob/fix/102-browser-regression-scripts/.issue/102/evidence/before/diff-line-notes.txt)) | 7 `PASS`, `demo OK`, `EXIT=0` ([after](https://github.com/Mineru98/ovis/blob/fix/102-browser-regression-scripts/.issue/102/evidence/after/diff-line-notes.txt)) |
| `bun scripts/ui-access-regression.ts` | `TimeoutError` at `relay-panel-regression.ts:254`, `EXIT=1` ([before](https://github.com/Mineru98/ovis/blob/fix/102-browser-regression-scripts/.issue/102/evidence/before/ui-access.txt)) | 3 `PASS`, `EXIT=0` ([after](https://github.com/Mineru98/ovis/blob/fix/102-browser-regression-scripts/.issue/102/evidence/after/ui-access.txt)) |

## Changed files

- `scripts/diff-line-notes-demo-regression.ts`: use `MAX_MESSAGE_CHARS` instead of a hard-coded 20,000
- `scripts/relay-panel-regression.ts`: name `app` on the fixture and `OVIS_ACCOUNT_SERVICE_URL` for the run

## Verification

- `bun run typecheck`: exit 0
- `bun test scripts/conventions.test.ts`: 59 pass, 0 fail
- `bun run test:unit`: 27433 pass, 0 fail, 292 skip
- Independent code review: 2 files reviewed, no findings

## Remaining issues

None for this issue. `settings-pages-demo-regression.ts:369` stays with #99, and the `relay_app_missing` failures in `relay-shell-browser-qa.ts:201` and `add-pc-more-relay-regression.ts:114` stay with #85.
