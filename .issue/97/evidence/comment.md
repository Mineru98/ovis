## Summary

Documented how to run the SSH container account tests with the existing fail-closed Docker verification and how to distinguish a full run from a skip.

## Verification

- Before, an unprivileged run skipped the container test because it could not verify the socket peer. The isolation test passed.
- In an approved temporary direct-listening Docker environment, the supplied test log reports 2 outer tests passed, no skips, and exit 0. The container log reports 4 tests passed and 0 failed.
- The identity log records a root-owned protected socket and directories, the `/usr/bin/dockerd` executable, and a direct dockerd listener. The existing test additionally checks the probe connection's `SO_PEERCRED` and peer executable identity before running Docker commands.
- Docker CLI operations open separate connections to the fixed socket. The test does not independently verify each CLI connection; the protected socket path is relied on between the probe and those operations.
- The supplied restoration log records the Docker socket and service as active. It does not prove all workloads recovered. The ownership check reported no newly created root-owned checkout files in its scanned scope.
- OCR review skipped Markdown as unsupported. A separate independent documentation review found no critical or high issues.
- Screenshots and performance comparisons are not applicable to this documentation and execution-evidence task.

## Remaining issue

The fixture installs the SSH client from its image package sources. If those sources provide OpenSSH older than 9.4, the stdio-socket case skips; the current guide identifies the partial result but provides no supported image or package-source selection procedure.
