## Summary

Added a terminal regression test that runs the installer with the real add command. After add reaches its enrollment-wait message, the test sends Ctrl-C once and checks that add stops while the installer succeeds. Herdr and the account API are replaced by test fixtures; the child Bun process uses `--no-install`.

## Before and after

The earlier Ctrl-C test used an add stand-in. The new test runs `scripts/plugin.ts` and `scripts/plugin-link.ts` with a loopback API fixture and an isolated HOME.

## Changed files

- `scripts/install-ovis-command.test.ts`

## Verification

- Independent targeted test: 1 pass, 0 fail, 8 assertions.
- Independent installer command suite: 71 pass, 0 fail, 680 assertions. A first run under a root-mapped namespace failed a permission test; the rerun without permission-bypassing capabilities passed.
- Independent typecheck and build passed in an isolated copy with locally supplied dependencies. LSP diagnostics were not run because an isolated LSP environment was unavailable.
- With dependencies missing, the targeted test failed on the missing package without auto-installing it. Network tracing in loopback-only namespaces found no non-loopback connections in either dependency case.
- OCR review was skipped because its default rules excluded the only changed test file. Independent verification was performed separately.
- No screenshots were taken because this change tests a terminal process, not a browser UI.

## Remaining issues

- The test requires Linux and util-linux `script(1)`. macOS and Windows were not verified.
- The test covers an existing-account enrollment wait, not new-account login or new-device registration cleanup.
- `--no-install` prevents Bun package auto-installation; it is not a general network sandbox. Dependencies must be supplied locally for the test to pass.
- Forced termination cleanup of the existing terminal helper was not separately verified.
