## Summary

On a PC that is in an account and online but has no hosted app URL, **Add a connection → Ovis relay** now says why it shows no account QR code or address, and names `OVIS_RELAY_APP_URL`. The direct pairing code is unchanged, and no code is made until it is pressed.

## Before and after (no hosted app URL)

| Before | After |
| --- | --- |
| ![Desktop before: only the account line](https://github.com/user-attachments/assets/523d17e9-4031-4561-bbfc-756fd12f3e6d) | ![Desktop after: the account line and the reason](https://github.com/user-attachments/assets/7b776904-82c7-4145-9150-e6d8a278e603) |
| ![Phone before: only the account line](https://github.com/user-attachments/assets/fd0d21e3-83e3-4e4c-88fc-26226402d3bc) | ![Phone after: the account line and the reason](https://github.com/user-attachments/assets/a6bbbecf-560e-4e27-b057-6b272b019f44) |

The red box is the account part of the tab.

<details>
<summary>Configured app (unchanged) and the other languages</summary>

| Before | After |
| --- | --- |
| ![Desktop before with a configured app](https://github.com/user-attachments/assets/fc29056f-5abc-41be-9e9c-fa52d4568098) | ![Desktop after with a configured app](https://github.com/user-attachments/assets/7b94b690-5f23-4335-a508-ad84e8300d09) |
| ![Phone before with a configured app](https://github.com/user-attachments/assets/f90b4af9-f19f-4917-af31-42947d532f09) | ![Phone after with a configured app](https://github.com/user-attachments/assets/f90b4af9-f19f-4917-af31-42947d532f09) |

The phone captures of the configured app are byte-identical. The desktop ones differ in the random PC ID of the fixture.

| Korean | Japanese | Chinese |
| --- | --- | --- |
| ![Korean line at 390px](https://github.com/user-attachments/assets/07ee2527-6c7b-455d-9386-230daafb1cd3) | ![Japanese line at 390px](https://github.com/user-attachments/assets/fd407d14-b13d-4919-a35c-6ea908c28694) | ![Chinese line at 390px](https://github.com/user-attachments/assets/8f8e1cf3-63fe-4587-89c8-081d2b637629) |

</details>

## Changed files

- `src/components/ConnectPhoneDialog.tsx`: one derived flag and one `role="status"` line, where a QR code or the address would be.
- `src/lib/i18n/devices.{ko,ja,zh}.ts`: the new string.
- `src/components/ConnectPhoneDialog.test.tsx`, `scripts/relay-account-pcs-regression.ts`: missing and configured app, desktop and phone.
- `DESIGN.md`, `changelog.d/connect-dialog-missing-app-url.md`.

## Verification

All runs were in a disposable container with no host mounts and no published ports, on commit `52134c15e`'s content.

- `bun run typecheck` and `bun run build` passed.
- 292 tests in 5 files passed (dialog, i18n, both conventions files, changelog). With the new line removed, 3 of the new tests fail.
- Browser scripts passed: `relay-account-pcs`, `connect-dialog-scroll`, `pc-add-guidance`, `relay-first-link`, `device-security-demo`, `relay-direct-demo`.
- Korean, Japanese and Chinese at 390px and 1280px: no horizontal clipping.
- Not run: `bun run check fast`/`full` and the rest of the 72 browser scripts that `browser-checks.ts` matches.
- Independent review: no critical, high or medium findings, 1 low.

## Remaining

- Low: the Chinese line says 账户 while the heading above it says 账号. `devices.zh.ts` already mixes both terms.
- A PC in no account with no hosted app URL is outside this issue and unchanged.
- Design reference: the line follows the dialog's own inline hint. Other coding-agent apps were not surveyed, since the state only exists in a self-hosted setup.
