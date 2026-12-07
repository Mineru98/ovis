## Summary

The server no longer opens runtime connections to `devswha/ovis`, `ovis.sh` or `*.devswha.workers.dev`
by default. Release downloads come from `Mineru98/ovis-releases`; telemetry has no receiver; the
relay and the account service stay off until the PC names one (`OVIS_RELAY_URL`,
`OVIS_ACCOUNT_SERVICE_URL`). Direct connections on the PC's own networks stay on.
Commit: `76bbd2477`.

## Before / after (backend, so measurements instead of screenshots)

| Measure | Before (main `bba5be067`) | After |
| --- | ---: | ---: |
| Non-test code lines matching the upstream grep in `server`, `shared`, `scripts`, `package.json` | 137 | 123 |
| External `connect()` targets in a 100 s run with `relay/state.json` `enabled: true` | 5 distinct (Cloudflare IPs, port 443) | **0** |
| DNS queries for `relay.ovis.sh` / `relay-ap.ovis.sh` | 3 / 3 | **0 / 0** |
| `/api/health` | 200 | 200 |

Raw output: [grep-before](https://github.com/Mineru98/ovis/blob/main/.issue/23/evidence/before/grep-before.txt), [grep-after](https://github.com/Mineru98/ovis/blob/main/.issue/23/evidence/after/grep-after.txt),
[network-before](https://github.com/Mineru98/ovis/blob/main/.issue/23/evidence/before/network-before.txt), [network-after](https://github.com/Mineru98/ovis/blob/main/.issue/23/evidence/after/network-after.txt).
Both runs: isolated state folder and herdr test session, `strace -f -e connect,sendto`, 100 s, server on loopback.
After the change `/api/relay` answers `phase: off`, `error_code: start_failed`, "No relay is set up on this PC".

## What changed

- Remote helper manifest, PTY host download, server installers and the installer an SSH install runs now come
  from `Mineru98/ovis-releases` (`server/remote-bundle.ts`, `server/pc-install.ts`, `scripts/pty-sidecar.ts`,
  `scripts/server-install.ts`, `scripts/release-guards.ts`).
- Telemetry: the three built-in receiver URLs are gone; with none named nothing is counted or sent
  (`server/telemetry.ts`).
- Account service: unset means off (`server/account/mailbox.ts`, `shared/web-policy.ts`, the CLI in
  `scripts/plugin.ts`).
- Relay: with none named `RelayService.start()` opens no link, no regional probe and no pass request, and
  only the direct connections open (`server/relay/service.ts`). A typed code is looked up only at a named
  relay (`server/machines.ts`). `scripts/relay-open-bench.ts` needs `--relay` or `--emulate`.
- Push VAPID subject and `package.json` repository point at `Mineru98/ovis`.
- Update channel: unchanged on purpose. The updater only talks to the checkout's own `origin`, so it already
  follows the fork. The two "update it with herdr / the installer" sentences are i18n keys of the UI
  (`src/lib/i18n/updates.*.ts`, `UpdateControls.tsx`) and are left to #24.

## Lines that still match the grep (no runtime connection)

| Count | Where | Why it stays |
| ---: | --- | --- |
| 46 | `scripts/self-hosted-runner/*`, `scripts/windows-install*`, `scripts/fresh-install-docker.ts`, `scripts/growth-snapshot.ts`, `scripts/changelog-fold.ts`, `scripts/build-server.ts`, `scripts/plugin-cli.ts` | CI and maintainer tooling or documentation links, not run by the server |
| 43 | `scripts/*regression*.ts`, `*-qa.ts`, `design-gate-qa.ts`, `scripts/film/*` | QA and demo scripts that route those addresses to in-memory fakes (their headers say nothing leaves the machine) |
| 28 | `shared/relay-regions.ts`, `shared/web-policy.ts` (`DEFAULT_ACCOUNT_SERVICE`, shell CSP), `scripts/shell-build.ts`, `server/relay/service.ts` (default app URL in pairing links, staging constant), `server/updater.ts`, `server/pc-install.ts` and `scripts/plugin-settings.ts` (`devswha.ovis` plugin id), `shared/memory.ts`, `scripts/plugin.ts` and `scripts/plugin-link.ts` (printed hints) | Constants and identifiers that the UI (#24) and tests use, or text shown to the user. The server itself reads none of them as a destination unless the PC names it |
| 6 | `*.test-helpers.ts`, `shared/account-service-fake.ts` | Test fixtures |

## Verification

- `bun run typecheck`: pass.
- `bun run check fast`: every lane passes except two failures that also fail on `main` with the same worker
  environment: `src/lib/i18n.test.ts` (Korean dictionary) and `server/account/device-journal.test.ts` T57.
- New tests: telemetry with no receiver, `RelayService` with no relay named, typed code with no relay named.
- Not yet done: installing the remote helper on a real PC (MacMini to Ubuntu) and publishing `install.sh` to
  `Mineru98/ovis-releases`; see below.

## Remaining issues

- `install.sh` (repository root) still has `REPO="devswha/ovis"`. Publishing it as is to `ovis-releases` would make
  the installed PC clone upstream. It needs its own change before it is published (review finding, medium).
- With no relay named, `POST /api/relay/start` answers 500 and the offer/code routes answer 409 `relay_off`, so
  pairing over the relay is unavailable; direct pairing on the PC's own network was not re-verified (review, medium).
- With no relay named, `status()` and pairing links still show `relay.ovis.sh` / `app.ovis.sh` as text; `pairCode()`
  has no `named` check (unreachable today because of the 409). `installerAt(_release)` ignores the release.
  `blocked_by_env` is always true now, so the UI says "blocked by environment" for telemetry. `PHONE_AGAIN` in
  `scripts/plugin.ts` still prints `ovis.sh` install commands (review, low).
