## Summary

Corrected the missing signing key error and related stale comments. The CLI now describes the expected PEM key and says to keep it outside the repository and never upload it.

## Before and after

With `OVIS_SERVER_SIGNING_KEY` unset, `bun scripts/build-server.ts sign /nonexistent-issue-44` exits 1 both before and after. Before, it directed the owner to an upstream GitHub environment secret and a missing documentation section. After, it describes the expected public key and safe private-key handling. The original command outputs are in `before/sign.txt` and `after/sign.txt` in this evidence directory. Screenshots do not apply to this CLI error.

## Changed files

- `scripts/build-server.ts`: correct missing-key guidance.
- `scripts/server-manifest.ts`: remove stale upstream signing guidance.
- `scripts/server-manifest.test.ts`: cover missing and empty signing keys through the CLI.

## Verification

- `bun test scripts/server-manifest.test.ts`: 29 passed, 0 failed.
- The missing-key command exits 1 and does not require the real signing key.
- Independent code review: 0 critical, 0 high, 0 medium, and 0 low findings.
- Typecheck was not run because this worktree has no installed dependencies.
- No real herdr session or private signing key was used.

## Remaining issues

None identified within issue #44.
