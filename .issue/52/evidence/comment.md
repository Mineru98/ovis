## Summary

- Removed the unsupported Windows installer and stopped the site build from publishing it.
- The server, the hosted shell, the relay panel and the CLI no longer fall back to upstream relay, hosted app or account services. A missing hosted app returns `relay_app_missing` (HTTP 409), and the CLI stops before printing a pairing it cannot use.
- Fork guidance, relay documentation and isolated test fixtures now name explicitly configured services.

## Before and after

The demo screens and the hosted shell's pairing confirmation render the same before and after: this change removes defaults, it does not restyle anything.

<details>
<summary>Demo app and hosted shell (before / after)</summary>

| Before (merge-base `b457aac3a`) | After (`1530ebea1`) |
| --- | --- |
| ![Demo app, desktop dark, before](https://github.com/user-attachments/assets/071b251a-b7eb-45ff-b00a-38ce7579b224) | ![Demo app, desktop dark, after](https://github.com/user-attachments/assets/4520ad6d-afac-4391-b613-d3d18d3e11d2) |
| ![Demo app, phone light, before](https://github.com/user-attachments/assets/04be216d-24c9-4636-9dc9-62be182faf30) | ![Demo app, phone light, after](https://github.com/user-attachments/assets/9e063a6e-d6b3-4a5b-8f7d-21687d15fa0a) |
| ![Hosted shell Add and pair confirmation at 390, before](https://github.com/user-attachments/assets/6a8a286e-7b5b-4624-b390-f3981d31b7b8) | ![Hosted shell Add and pair confirmation at 390, after](https://github.com/user-attachments/assets/a3a7feda-9804-4a70-adfb-484028cd38e6) |

</details>

The relay tab of Add a connection on a PC's own page, after the change (red box: the checked dialog). The same screen at the merge-base timed out before it drew its QR code in this environment, so there is no before image of it.

![Add a connection relay tab at 1440 with the QR code and pairing code, after](https://github.com/user-attachments/assets/09feae6f-d1b0-4498-9c5b-4d07210f67b6)

<details>
<summary>Relay tab sign-in, English and Korean (after)</summary>

![Relay tab sign-in, English, 1440 dark, after](https://github.com/user-attachments/assets/1dc7b707-d173-41fb-bca8-4103953b4f01)

![Relay tab sign-in, Korean, 390 light, after](https://github.com/user-attachments/assets/05e8359f-b41c-4501-a3bb-e3b46ed0689c)

</details>

## Verification

- Browser checks for `1530ebea1` ran in a disposable container: non-root, all capabilities dropped, no host mounts, no published ports, no host HOME or herdr socket, bridge network only. Full list: `.issue/52/evidence/after/ui-regressions.txt`.
  - `connect-dialog-scroll-regression.ts`: pass.
  - `relay-first-link-regression.ts` (after `bun run build:shell`): pass at 390 and 1440.
  - `pc-add-guidance-regression.ts`: 8 passes (English and Korean, 390 and 1440, light and dark).
  - `device-security-demo-regression.ts`, `relay-account-pcs-regression.ts`, `relay-direct-demo-regression.ts`: 3/3 passed.
  - `scripts/verify-ui.ts`: 4/4 cells pass before and after, 0px overflow.
- `relay-panel-regression.ts` (run through `checkRelayPanel` only) failed at line 254 waiting for the relay tab's sign-in buttons. The merge-base fails at the same line in the same container, so this branch did not introduce it. `machines-browser-qa.ts` was not run: it needs the SSH test fixture and the container has no `sshd`.
- In a `--network none` container, `relay-first-link-regression.ts` failed on both this branch and the merge-base: Chromium reports `navigator.onLine=false` there, and the offline check's `GET /v1/providers` falls outside the script's expected call order. With a network it passes.
- Isolated ARM64 `check fast` on `1530ebea1`: 27,360 passed, 0 failed, 315 skipped, unchanged source fingerprint. Workflow syntax was skipped on ARM64; Node 18.19.1 differs from CI Node 22. The first run failed only because the isolated Git bundle lacked the existing `v0.5.14` tag; the tags were restored offline without pushing.
- Isolated relay contract suite: 89 passed. Related unit and conventions tests: 240 passed, typecheck passed; final documentation conventions: 59 passed; CLI `scripts/plugin-link.test.ts`: 216 passed.
- `scripts/plugin.test.ts:1549` failed earlier because its fake server offered `https://app.ovis.sh` without configuring it. Only the fixture changed (a reserved test app address, configured); its assertions are unchanged, and it passed five separate isolated runs.
- Independent full-branch review of `1530ebea1`: 17 files, no critical or high findings, one medium fixture finding recorded under #67.
- An early interrupted `check fast` run inherited host herdr environment variables. No access to the host session was found, but the logs cannot rule it out; see #66. All later checks ran with a sanitized environment or in an isolated container.

## Remaining work

- Follow-ups for 0.5.17: #62 (legacy plugin ID guidance), #63 (demo GitHub link), #64 (deleted legacy settings), #65 (setup-guide tab selection), #66 (fast-check and SSH test isolation), #67 (relay E2E fixture), #68 (missing-app guidance), #69 (relay metadata documentation), and #70 (account approval without a hosted app).
- The `relay-panel-regression.ts` sign-in wait fails on the merge-base too and is not addressed here.
