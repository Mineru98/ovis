## Summary

- Do not expose a default relay when no relay is configured. Keep explicitly configured relays unchanged.
- Treat blank account service URLs as disabled and clarify the disabled-service error.
- Telemetry wording is deferred to #34 by the operator's decision to remove telemetry there.

## Before and after

- With `OVIS_RELAY_URL` unset, relay status changed from `wss://relay.ovis.sh` to an empty string. The public field is absent and pairing links cannot be created without a configured relay.
- Empty and whitespace-only account service URLs now raise `AccountServiceOff` instead of a URL parsing error.
- The baseline and final raw results are in `.issue/32/evidence/before/baseline.txt` and `.issue/32/evidence/after/results.txt`.

## Live verification

The operator approved updating the existing Ubuntu-i9 bridge instead of adding Ubuntu-Home. MacMini's running Ovis 0.5.14 accepted the bridge update, the job reached `connected` without an error, and the roster showed the machine connected afterward. The installed `ovis-server` SHA-256 matches the executable in the public `Mineru98/ovis-releases` `remote-v58` linux-x64 archive. The installed directory also matches the manifest archive hash prefix.

The same remote-v58 installation was present beforehand. A fresh download and the manifest source actually selected by the running process were not directly observed. Therefore this verifies the update flow and binary equivalence, not a fresh download from that URL. Ubuntu-Home was not changed, and MacMini's Ovis and herdr were not stopped or replaced.

## Verification

- Relevant relay, account, and telemetry tests: 238 passed, 0 failed (implementation agent).
- `bun run typecheck`: passed.
- `bun run check fast`: failed in `server/account/device-journal.test.ts` T57 (an extra error frame) and `src/lib/i18n.test.ts` (missing `app/web`). Generated-file checks, typecheck, and build passed. The check also reported its run invalidated because source state changed during execution. These test names were also reported in PR #28; their causes on the current base were not separately verified.
- Independent code review: 3 files reviewed, no findings.
- This backend change has no before/after screenshot; raw output and hashes are recorded instead.

## Remaining issues

- #34 owns the telemetry removal and `blocked_by_env` wording.
- The exact manifest source and whether a fresh download occurred during the live bridge update remain unverified.
