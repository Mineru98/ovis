## Summary

The SSH installation contract now runs as a disposable `fixture-user` inside isolated Linux user, mount, PID and network namespaces. The runner copies tracked sources and dependencies into the sandbox and uses a separate herdr session. It does not change the Docker verification guard.

## Before and after

- Before: the installation contract used the host OS account. It was not run because doing so would authenticate as that account. The Docker isolation checks passed; the container account test was skipped because the daemon peer could not be verified.
- After: the isolated installation and account-add contract passed with 16 assertions. The focused run reported 29 passes, 0 failures and 1 skip across four files. The skipped test was the unchanged Docker account test. Raw output is in `.issue/83/evidence/before/ssh-tests.txt` and `.issue/83/evidence/after/ssh-tests.txt`.
- Screenshots and performance measurements are not applicable to this test-isolation change.

## Changed files

- `server/ssh-account-add-install.contract.test.ts`: runs the installation contract in a Linux namespace sandbox and checks that a direct host invocation is refused.
- `scripts/ssh-account-add-install.test-helpers.ts`: retains the installation and account-add contract for the disposable account.

## Verification

- `HERDR_TEST_MODE=unit bun test server/ssh-account-add-install.contract.test.ts server/ssh-docker-isolation.test.ts server/ssh-account-add.test.ts server/conventions.test.ts`: 29 passed, 1 skipped, 0 failed. The nested installation contract itself passed.
- `bun scripts/typecheck.ts`: passed.
- `bun run check fast`: passed; unit tests reported 27,419 passes, 299 skips and 0 failures. Workflow syntax checking was skipped because the pinned `actionlint` was unavailable. Local Node was v24.22.1; CI uses Node 22.
- Independent `issue-review`: 0 critical, 0 high, 0 medium and 0 low findings. The OCR preview formally reviewed the helper; the reviewer also inspected the excluded wrapper separately.

## Remaining issues

- Original acceptance criterion 2 is **not met**: the Docker account test was not run against a verified local daemon. By the user's decision it is deferred to [#97](https://github.com/Mineru98/ovis/issues/97).
- The isolated installation contract currently runs only on Linux with the required namespace tools, herdr and sshd. It is skipped elsewhere, including macOS, reducing coverage there.
- The sandbox mounts host `/usr` read-only for system tools and libraries; this is not a claim that every host file or Unix socket is inaccessible.
