## Summary

The relay and pairing test fixtures now supply the hosted app configuration they exercise. Production relay and app defaults were not changed.

## Before and after

With `OVIS_RELAY_APP_URL` unset, the two PC pairing contract files failed 40 of 40 tests in each of three runs before the change and passed all 40 tests in each of three runs after it. An additional baseline on `main` failed 14 of 31 tests across the new-session and Tailnet PC files; the fixed files passed separately. The raw test outputs are in `before/` and `after/`, with local home and checkout paths redacted.

## Verification

- `bun run build` and `bun run typecheck` passed.
- The five other affected contract files passed separately: 65 tests in total.
- The existing relay service contract passed: 91 tests, including the missing-app behavior.
- `bun run check integration`, with `OVIS_RELAY_APP_URL` unset, passed 2,548 tests with 226 skipped across 168 files. The run used an isolated home and test sessions, four shards, an explicit test account name, and an SSH wrapper that ignores user configuration.
- Earlier runs without equivalent isolation failed unrelated environment-sensitive tests; the full raw integration logs remain local rather than being published because they can contain sensitive runtime data.
- OCR review was skipped because its default rules exclude all seven changed test files. An independent reviewer inspected all seven and found no substantive issues.

## Remaining issues

None identified in this change.
