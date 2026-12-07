## Summary

Removed the upstream website and its dependent checks. Replaced installer instructions with the fork's published installer, removed unsupported Windows instructions, corrected security policy, and removed or replaced upstream-dependent mirror and source lookups.

The regional shell mirror is removed. The fork does not operate or verify the upstream regional host. The hosted-shell and demo cleanup remains in #34.

## Evidence

Before and after repository reference searches are in `before/references.txt` and `after/references.txt`. The command, scope, and revisions are in `search-method.txt`. The results include historical changelog and prior issue evidence, which are not current installation instructions. Screenshots are not applicable to removal of the site and nonvisual source changes.

## Verification

- `bun run check fast`: passed. Unit tests: 27,582 passed, 0 failed, 293 skipped. Workflow syntax was skipped by the local check.
- The fork installer URL returned HTTP 200. The authenticated fork origin listed `v0.5.14`.
- The deleted `app/web` test was removed after the same failure was reproduced on main. The device-journal test's frame collection race was fixed after reproduction on main.
- Independent code review: 8 reviewable files, no findings.
- VM image build, runner registration, and the complete browser relay skew regression were not run. The CI checkout's private origin authentication was not verified.

## Remaining issues

- Hosted-shell and demo upstream cleanup is tracked in #34.
