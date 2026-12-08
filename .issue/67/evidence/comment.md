## Summary

Configure an explicit test-only hosted app origin in the relay E2E and offline-reasons fixtures. Production defaults remain unchanged.

## Before and after

- Before, the isolated E2E stopped at the offer with `relay_app_missing` and HTTP 409. The offline fixture failed to decode the missing offer. The before logs were written inside the source tree while `check` ran, so its final source-integrity verdict was invalidated; the captured errors are still recorded as observations.
- After, the E2E passed pairing, terminal, reconnect, storage and revocation assertions. The offline regression passed all five configurations with its fake account service configured in the shell build.

## Verification

- `bun run build:shell` passed.
- `bun run check run bun scripts/relay-e2e-regression.ts` passed with `OVIS_RELAY_APP_URL` unset, an isolated herdr session and a local Chromium.
- `OVIS_ACCOUNT_SERVICE_URL=https://account.ovis.sh bun run build:shell` followed by `bun run check run bun scripts/relay-offline-reasons-regression.ts` passed with `OVIS_RELAY_APP_URL` unset. The browser routes the account origin to `FakeAccountService`.
- `bun run check run bun test server/relay/service.contract.test.ts` passed: 89 tests, including the existing missing-app 409 contract.
- `bun test ./shared/relay-offer.test.ts` passed: 8 tests. `bun run typecheck` and `git diff --check` passed.
- Independent OCR review covered both changed files and reported no findings.

## Remaining issues

- An ordinary shell build without an account service does not show the sign-in control required by the offline regression; the first post-change run failed at that precondition. The configured rerun passed without an external account service.
- Browser regressions involving a different server tree and the separate shell and media fixtures were not run.
