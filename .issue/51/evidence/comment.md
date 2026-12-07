## Summary

The installer test now sends one Ctrl-C after the add stand-in starts waiting. The old test sent another Ctrl-C every 100 ms until the installer exited.

## Evidence

The unmodified focused test passed in the clean worktree. In a temporary copy, a one-second delay after `add_pc` exposed a second Ctrl-C after the installer's signal trap was removed. The test failed with exit 130. Under the same artificial delay, a single Ctrl-C passed. This demonstrates a possible mechanism, not proof of the original intermittent run's cause.

This is a test coordination change, so screenshots are not applicable. The evidence directory contains the before and after commands, focused output, repeated-run totals and verbatim installer and fast-check output summaries. Full raw logs remain local because they contain private paths and secret-shaped test strings.

## Changed files

- `scripts/install-ovis-command.test.ts`: send Ctrl-C once and remove the obsolete repeated-input comment.

## Verification

- Focused test: 20 isolated runs and 24 runs with eight workers passed. Ten additional runs passed in the corrected container.
- Installer test file: 69 passed in the corrected container.
- `bun run check fast`: generated types, generated themes, typecheck, build and unit tests passed in an isolated container. Unit tests: 27,360 passed, 0 failed, 309 skipped across 1,344 files. Workflow syntax was skipped on Linux ARM64.
- A second `bun run test:unit` in the same kind of isolated container passed with eight workers: 27,360 passed, 0 failed, 309 skipped across 1,344 files.
- The final committed code passed the focused test in the isolated container. No live herdr session or user state was used.
- OCR review was skipped because its default path filter excludes the only changed test file. A separate verifier inspected the change and the stub signal path; the real add implementation was not exercised.

## Remaining issues

The original failure had no signal trace, so its exact cause is not proven. The synthetic delay demonstrates one possible race.
