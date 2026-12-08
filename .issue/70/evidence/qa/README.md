# Issue #70 QA: account approval without a hosted app URL

Goal: show in a real browser that a PC whose relay names no hosted app URL can be added to an account and
approved locally to the end, and that the approval boundary holds: the approval window is local-only, and a real
hosted pairing link still reports `relay_app_missing`.

Trees checked:

| Tree | Commit | End-to-end result |
|---|---|---|
| PR head | `18348adba` | PASS (`head-18348adba/`) |
| PR head merged with latest `main` (`02fb1aadf`), local only, not pushed | `ecddc6632` | PASS (`merged-main-02fb1aadf/`) |
| Base before the fix | `71ab8a17a` | FAIL as expected (`base-71ab8a17a/`) |

All runs use isolated fixtures: temporary state directories, an in-process Bun relay, the isolated herdr test
session (`ovis-test-resident`) and `shared/account-service-fake.ts` behind browser routes. No user herdr
session, real account or network was touched.

## End-to-end flow

Script: [`e2e/account-approval-no-app.ts`](../e2e/account-approval-no-app.ts). Run from the repository root
after `bun run build`:

```sh
TMPDIR=/var/tmp/ovis-ui UI_EVIDENCE_DIR=<dir> bun .issue/70/evidence/e2e/account-approval-no-app.ts
```

T is a PC whose `RelayService` has no `app` and `OVIS_RELAY_APP_URL` unset. The device is the app shell built
with `vite --mode shell` and served as `https://app.ovis.sh`.

1. Boundary, hosted link. `POST /api/relay/link` without `x-ovis-offer` answers `409 relay_app_missing`, with
   and without `x-ovis-local-only`. With the account off, T's relay tab QR code asks `/api/relay/code` and
   `/api/relay/offer`, both `409 relay_app_missing`, and shows "No relay app is set up on this PC: name one
   with OVIS_RELAY_APP_URL." (`0-t-hosted-link-missing-app.png`). No approval window is open afterwards.
2. T's own window, signed in, presses Add this PC to my account. The page sends `POST /api/relay/link` with
   `x-ovis-offer: 1` and `x-ovis-local-only: 1` and gets `200 {offer, window_id}` with no `url`. T is listed in
   the account with relay `wss://relay.test`. The window is open and local-only (`2-t-waiting.png`).
3. The device signs in and goes to T's page, asking for the number on T (`3-device-asks-number.png`). The
   comparison appears on T's own window only: `list` has one request with `intent: "account"` and
   `local_only: true`, and `remoteList()` stays empty for the whole run (`4-t-local-prompt.png`).
4. The digits from T's window are typed on the device, which then waits for T (`5-device-waits-for-t.png`).
   Approve on T's window finishes the join. The device lands in T's app and T's account becomes
   `acct_github` (`6-device-in-t.png`). No page errors.

Base `71ab8a17a`: step 2 fails. T's window shows "This PC could not be listed in your account. Try again."
and T is never listed (`base-71ab8a17a/fail-t-not-listed.png`).

## Tests

`head-18348adba/tests.log` and `merged-main-02fb1aadf/tests.log` hold the raw summaries. Both trees: relay
contract, approval and SAS tests 189 pass; `relay-pc.contract.test.ts` 26 pass; offer, Add this PC, CLI link,
AccountSection and ConnectPhoneDialog tests 541 / 545 pass; `bun run typecheck` exit 0; conventions 141 pass.
The head log includes the test added in this QA commit.

Added test: `server/relay/service.contract.test.ts`, "starts, decodes an offer, pairs, authenticates, and
carries full HTTP and WS through the relay", now also checks that a relayed device gets `403 local_required`
from `POST /api/relay/link` and that no approval window opens. `x-ovis-offer` and `x-ovis-local-only` cannot
cross the relay at all, because `server/relay/session.ts` drops request headers outside `REQUEST_HEADERS`.
Mutation check: exempting only `/api/relay/link` from the relayed-peer guard in `server/relay/routes.ts`
fails the new assertion (`Expected: 403, Received: 200`). The guard was restored afterwards.

## Findings

No defect in the PR's change was found.

- Pre-existing, outside this PR: `server/relay-pc.contract.test.ts` fails 26 of 26 when `OVIS_RELAY_APP_URL`
  is unset, on the base `71ab8a17a` as well. Its fixture names no `app` and expects `/api/relay/offer` to
  answer 200, which stopped holding after #71 made the app explicit. With the variable set it passes 26 of 26.
- Observation, cause not confirmed: in 1 of 10 end-to-end runs on the PR head, the Approve press on T's
  window did not reach the server. The prompt was still there with 45 s left and the device kept waiting. The
  other 9 head runs and all 3 merged runs passed, with T's list going from 1 to 0 right after the press. The
  prompt code (`src/components/RelayPairingPrompt.tsx`) is untouched by this PR. The screenshots of that run
  were overwritten by a later run.

`review.json` now points `reviewedSha` at `b8ae06400`, the rewritten fix commit. Its tree
(`ae45e4b0f371aff4f8b166d005cedff8445acc55`) is identical to the previously reviewed `74817fc84`.
