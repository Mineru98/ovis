# Issue 42 verification

Base: 1c113286eabf37887ecd319b726734bfacfd7552 (main after #40)
Code commit: 18862afdf2b42bc574ecc79ae33ffbc0fbb90535

## Before

Command: bun test scripts/keeper-install.test.ts scripts/launcher-install.test.ts
Result: 68 passed, 4 failed. Both historical shell versions rejected the fixture signature in both suites.

## After

Command: bun test scripts/keeper-install.test.ts scripts/launcher-install.test.ts
Result: 70 passed, 0 failed. The old shells reject the fixture signed by the current-key fixture and preserve an existing installation; current-shell success cases remain covered.

The fixture replaces the current pinned public key with an ephemeral test key, while the old scripts retain their original public key. No production signature verification was changed.

## Review

OCR excluded both changed test files under its default path rules; review was skipped, as recorded in review.json.

## Fast checks on final code

Command: `bun run check fast`

Generated types, generated themes, typecheck and build passed. Unit tests: 27,627 passed, 2 failed, 293 skipped. The failures were `server/account/device-journal.test.ts` (an extra error event while checking event order) and `src/lib/i18n.test.ts` (the checkout has no `app/web` directory). Running those two files separately passed the device-journal tests and reproduced the missing-directory failure. Neither test file was changed by #40 or this PR. A pre-#40 full fast run was not performed, so the pre-#40 baseline is not proven.
