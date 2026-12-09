## Summary

- Serialize the plugin and installer settings migrations with the same OS-backed file lock on Linux and macOS. The lock is released when its holder exits, including after a forced termination.
- Preserve existing destination settings, avoid restoring files deleted after migration, and fail closed if the installer cannot lock or locate the settings. The old settings directory remains untouched.
- Perl is required by the installer only when migration is necessary; when it is unavailable, migration and removal of the old plugin are stopped.

## Before and after

- Before: the initial Linux run failed because checkout dependencies were missing (3 passed, 1 failed); after dependency installation, six existing focused migration tests passed. They did not exercise concurrent migrations. The previous check/copy/complete sequence had no shared lock.
- After: nine focused tests passed on Linux and macOS, including an interrupted installer migration, a killed lock holder, concurrent plugin and installer launches, and the no-Perl failure path. A follow-up deletion and re-registration test passed on both platforms.
- Screenshots do not apply: the change concerns filesystem and process behavior. Raw test outputs are in `.issue/78/evidence/before/` and `.issue/78/evidence/after/`.

## Changed files

- `scripts/plugin.ts` — guard the plugin migration with the shared lock.
- `install.sh` — acquire the same lock for installer migration and stop safely on failure.
- `scripts/install-star.test.ts` — cover interruption, concurrent launches, deletion, and unavailable Perl.

## Verification

- Focused migration tests: Linux 9 passed; macOS 9 passed. The final deletion/re-registration case also passed separately on both platforms.
- `bun run typecheck`: passed on Linux. `bun run check fast` passed against the implementation commit; workflow syntax was skipped on Linux arm64 because the pinned actionlint is for Linux x64. Evidence text was edited afterward to clarify the baseline and redact a local path; the code did not change.
- Independent code review: 0 critical, 0 high, 0 medium, 0 low findings.

## Remaining limitations

- The concurrent-launch test does not synchronize on both contenders reaching the lock before the holder is killed. It does not prove every critical interleaving.
- On an environment without Perl, a concurrent migration can finish between the installer's initial complete-marker check and its Perl check; the installer may still stop and need a retry. No settings are overwritten.
