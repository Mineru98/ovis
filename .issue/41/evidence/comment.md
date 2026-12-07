## Summary

The POSIX installer now distinguishes a missing release manifest from an HTTP failure. HTTP 404 retains the unsupported-release guidance. HTTP 503 reports the actual status.

## Before and after

An isolated `pick_install` run used a curl stand-in that returned HTTP 503 and exit 22. Before, the installer said the release was unsupported. After, it reports `HTTP 503`. Text output is recorded in the evidence files. Screenshots and performance measurements do not apply to this CLI error change.

## Changed files

- `install.sh`: distinguish HTTP response status from curl exit code.
- `scripts/install-binary.test.ts`: exercise 404, 503, transport failure, and missing local releases.
- `scripts/install-star.test.ts`: update the curl fixture.

## Verification

- `bun test scripts/install-binary.test.ts`: 40 passed.
- `bun test scripts/install-star.test.ts`: 25 passed.
- `sh -n install.sh` and `git diff --check`: passed.
- Independent code review: no findings.

## Remaining issues

Windows bootstrap is outside this fork's supported scope and was not changed.
