## Summary

Fast checks remove inherited herdr and hc session identifiers and use disposable HOME and XDG paths. The SSH account test runs in a disposable container account only when the Docker daemon can be verified as local; otherwise it reports a skip.

## Before and after

Before, fast child processes inherited the caller's environment and the SSH fixture authenticated the host OS account. After, the fast environment is isolated, and the SSH fixture is restricted to a disposable account in a network-disabled container. Source observations are recorded in the before and after evidence files.

## Verification

- `bun run check fast` in a disposable environment: exit 0; unit tests 27,375 pass, 0 fail, 299 skip; source unchanged during the run.
- The HC_SESSION sentinel regression failed before its fix and passed afterwards.
- Independent OCR review: two selected files reviewed; zero findings. Three test files were excluded by the OCR path policy and were separately reviewed for security.
- The SSH container test was intentionally skipped in the final run because this host's Docker peer could not be verified. Its final container execution path remains unverified.
- Workflow syntax was skipped because the pinned actionlint targets Linux x64 and this host is Linux arm64.

## Remaining issues

- The integration-only SSH installation contract test still authenticates the host OS account; it was neither executed nor modified here.
- During earlier verification commands, Git may have read the user's global configuration. Whether it did so was not established. Final tests disabled global and system Git configuration.
