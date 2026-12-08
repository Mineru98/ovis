## Summary

Record legacy configuration migration progress and completion so a later start or install does not restore settings deleted after a recorded migration. Preserve current settings and source permissions, and report ambiguous older partial migrations with manual recovery instructions.

## Before and after

An isolated temporary HOME and fake herdr reproduced partial and full deletion for both `scripts/plugin.ts` and `install.sh`. Before the change, the missing files returned. After the change, the missing files stayed absent and the legacy files retained mode `600`. The fake installer fixture keeps reporting the old plugin ID after uninstall, so it covers that repeated-old-ID condition rather than a normal uninstall.

## Verification

- `bun test scripts/plugin.test.ts scripts/install-star.test.ts scripts/install-ovis-command.test.ts scripts/changelog-fold.test.ts`: 271 passed, 0 failed in an isolated test environment.
- `bun run typecheck`, `sh -n install.sh`, `git diff --check`, `bun run build`, and generated types and themes checks passed.
- Raw output is in `.issue/64/evidence/before/reproduction.txt` and `.issue/64/evidence/after/reproduction.txt`. This is a behavior change, not a performance change; performance metrics were not measured.
- The independent OCR review covered three implementation files and reported no findings. An earlier independent review noted the hard-link diagnostic limitation below.

## Known risks

- Concurrent plugin and installer migrations are not serialized. A late migration may restore a deleted file, or a competing completion may fail. Follow-up: [#78](https://github.com/Mineru98/ovis/issues/78).
- An empty destination without a migration record is treated as a first migration. Files deleted under an older version may be restored; the user chose this tradeoff to preserve first-migration behavior.
- An installer hard-link failure may exit without a useful diagnostic and leave a temporary directory. Existing settings are not overwritten.
