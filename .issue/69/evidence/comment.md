## Summary

Correct the relay shell metadata reference for explicitly configured upstream and self-hosted relays.

## Before and after

- Before: the reference said a build configured for an upstream relay wrote no relay metadata.
- After: the reference says that the upstream global and regional relay configurations write the global relay origin, a self-hosted relay writes its normalized origin, and an unset `OVIS_RELAY_URL` writes no relay metadata. The upstream services are not supplied by this fork.
- No screenshots or performance measurements: this is a documentation-only correction.

## Changed files

- `docs/relay.md`

## Verification

- `bun test scripts/shell-build.test.ts`: 20 passed, 0 failed in the issue worktree.
- `git diff --check`: passed.
- OCR review skipped: the tool excludes Markdown files. An independent verifier checked the documentation against the implementation, ran related tests and a regional shell build, and found no blockers.

## Remaining issues

- None identified in the documented mapping.
