## Summary

The screens no longer link to upstream (`devswha/ovis`) or ovis.sh. Help links and the About link open `Mineru98/ovis`; the ovis.sh site, Star, Discord and privacy links are gone. A PC that names no relay now says so in its relay status (`named: false`), and the page offers no relay there. Settings shows no usage-counts group on a PC that cannot send any.

## Before / after

Taken in the demo, light theme, with the answers a fork server gives laid over it: `/api/relay` with `named: false`, `/api/telemetry` blocked, `/api/updates` blocked as an installed release. The red box marks the changed part; where a part was removed the after picture has no box.

| Before | After |
| --- | --- |
| ![About, update hint, 1280x800 English, before](https://github.com/user-attachments/assets/480b9350-599f-4eb1-a121-1ee5f4c5729e) | ![About, update hint, 1280x800 English, after](https://github.com/user-attachments/assets/3c52a490-d832-4e46-92bd-0dfe7f962527) |
| ![About, usage counts and links, 1280x800 English, before](https://github.com/user-attachments/assets/c4e10956-74b9-4b4d-8b51-d7fb76080020) | ![About, usage counts and links, 1280x800 English, after](https://github.com/user-attachments/assets/5c8a60cc-9602-456a-8782-a0ab10ac2e28) |
| ![Add a connection, 1280x800 English, before](https://github.com/user-attachments/assets/b7ab129a-50ac-4ee0-9b4a-cab76a7e54c8) | ![Add a connection, 1280x800 English, after](https://github.com/user-attachments/assets/ad9921a1-3b0e-40f0-b00b-263d5186afb6) |
| ![PCs and devices, relay group, 1280x800 English, before](https://github.com/user-attachments/assets/e0a612f0-c7e9-4576-b8bf-4023abde54f9) | ![PCs and devices, relay group, 1280x800 English, after](https://github.com/user-attachments/assets/23817a69-4a25-4f9a-93f3-4390671aa116) |

<details>
<summary>Phone, 390x844, Korean</summary>

| Before | After |
| --- | --- |
| ![About, update hint, 390x844 Korean, before](https://github.com/user-attachments/assets/58e51940-00ff-4c0b-8c0c-874231ce4836) | ![About, update hint, 390x844 Korean, after](https://github.com/user-attachments/assets/03a133d3-a1c6-4536-b6fb-dd91852fabd3) |
| ![About, usage counts and links, 390x844 Korean, before](https://github.com/user-attachments/assets/30dd3ef6-5d9d-49c5-acd6-e2bb529b5438) | ![About, usage counts and links, 390x844 Korean, after](https://github.com/user-attachments/assets/99c347e6-a6b7-46e4-8e96-9d6ee3db870a) |
| ![Add a connection, 390x844 Korean, before](https://github.com/user-attachments/assets/f6d7324b-7b64-4089-b26e-dc9ae48c9d38) | ![Add a connection, 390x844 Korean, after](https://github.com/user-attachments/assets/7084b374-367b-449c-803b-fb04810de501) |
| ![PCs and devices, relay group, 390x844 Korean, before](https://github.com/user-attachments/assets/0ef95117-35ad-48c6-aa6c-3723093c29e9) | ![PCs and devices, relay group, 390x844 Korean, after](https://github.com/user-attachments/assets/56e1e1eb-50e4-42f1-b62d-03d3d14c3c4d) |

</details>

## What changed

- `src/components/SettingsAboutPage.tsx`: one link to `github.com/Mineru98/ovis`; the ovis.sh, Star on GitHub and Discord rows are removed.
- Help links in `SettingsAboutPage`, `TelemetryControls`, `ThemeFiles`, `UpdateControls`, `AccountMethods`, `ConnectPhoneDialog`: `github.com/Mineru98/ovis/blob/main/...`.
- `shared/protocol.ts`, `server/relay/service.ts`: `RelayStatus.named`. `ConnectPhoneDialog.tsx` (`relayOffered`) and `src/lib/setupGuideFlow.ts` (`phoneWay`) offer no relay where it is `false`; a server without the field is treated as before.
- `src/components/TelemetryControls.tsx`: no group while nothing can be sent (`blocked_by_env`).
- `src/components/UpdateControls.tsx`, `server/updater.ts`: the installed-release hint no longer names the ovis.sh installer. `RelayShellScreens.tsx`: no installer command, plugin install from `Mineru98/ovis`, no ovis.sh privacy line.
- `AccountMethods.tsx`, `AccountSection.tsx`: wording without `app.ovis.sh`.
- ko/ja/zh dictionaries: unused entries removed, changed entries reworded. `changelog.d/no-upstream-entry-points.md`.

## Lines that still match the grep in `src` (non-test)

- `devswha.ovis` in `UpdateControls.tsx:26`, `RelayShellScreens.tsx` and the three `updates.*.ts`: the herdr plugin id of this fork (`herdr-plugin.toml`), shown as command text, not a link. Renaming it is in #34.
- `src/lib/relay/directSocket.ts:17` `APP_ORIGIN`: a constant that detects the hosted shell, never shown.
- Comments in `hostedSignIn.ts`, `ownWindow.ts`, `service.ts`, `api.ts`, `pageQuery.ts`, `main.tsx`: left to #25.

## Verification

- `bun run typecheck`: pass.
- `bun run test:unit` on the final code: 27640 pass, 3 fail. `src/lib/i18n.test.ts` (missing `app/web`) and `server/account/device-journal.test.ts` fail on `main` too; `scripts/plugin.test.ts` failed once under load and passes alone (142 pass), and passed in the full run before the last commit.
- Code review by a separate agent, second pass at `fbf0b0e23`: critical 0, high 0, medium 1, low 1. The first pass found one high (an installer command pointing at a file the fork has not published), fixed in `fbf0b0e23`.

## Remaining issues

- Review, medium: a PC that names no relay but has the relay switch saved as on no longer shows the switch or Reset relay identity in Settings. Moved to #34.
- Review, low: the store links (`STORE_PAGES`) still lead to upstream's phone apps. Moved to #34.
- `Mineru98/ovis` is private, so the help links need a GitHub login.
- Not in this change: the plugin id, the dead telemetry code, the demo's own ovis.sh links and relay fixture, the setup guide's relay method (#34); the installer (#27); comments and docs (#25).
