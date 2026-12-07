## Update after the merge-plan critique

- `RelayService.pairCode()` now returns null when no relay is named (before, a later change to the relay phase could have
  reopened a typed-code connection to the hosted relay). Tests that relied on the built-in relay name theirs
  (`server/tailnet-pcs.contract.test.ts`, `server/relay/service.contract.test.ts`). Commit `54d5e1cc3`.
- Second independent review at `54d5e1cc3`: critical 0, high 0, medium 1, low 5.
- Integration lane (`bun run test:integration`, isolated herdr session): 16 failing tests on the branch, all 16 also fail
  on `main` (`server/claude-session.contract.test.ts`, one in `server/api.contract.test.ts`); 0 fail only on the branch.
  Raw list: [integration-lane](https://github.com/Mineru98/ovis/blob/main/.issue/23/evidence/after/integration-lane.txt).
- #23 stays open after PR #28 is merged, until the full "add a remote PC" flow from the MacMini is checked.

## Remaining issues (review at `54d5e1cc3`)

- medium: with no relay named, `status().relay`, `publicFields()` and pairing links still carry `wss://relay.ovis.sh`;
  `publicFields()` feeds the SSH-add flows, so a peer PC could be handed the hosted relay for a PC that never registers there.
- low: `blocked_by_env` is always true for telemetry now (wrong wording in the settings UI); the `AccountServiceOff` message
  still says `=off` when the variable is unset, and `OVIS_ACCOUNT_SERVICE_URL=""` throws from `new URL("")`;
  `installerAt()` points at `main` of the releases repository; the relay test fixture comment says "never reaches the network"
  but names the hosted relay without a connect stub; the tailnet test's "none" case only checks that nothing was reached.
