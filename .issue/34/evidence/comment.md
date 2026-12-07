## Summary

The screens left after #24 no longer lead to upstream or offer a relay this fork does not run.

- The herdr plugin id is `mineru98.ovis`. An install under `devswha.ovis` or `devswha.herdr-web-ui` moves on the new plugin's start, or when `install.sh` runs.
- Telemetry is removed: UI, server, shared types, i18n entries, tests and the receiver worker. This absorbs the `blocked_by_env` wording item of #32.
- A PC that names no relay gets no relay method and no store badges in the setup guide, and a saved relay switch starts nothing at boot (the saved value stays).
- The demo names no relay by default (`?demo_relay` shows the relay screens). The hosted-shell `APP_ORIGIN` branch and the upstream `og:image` are gone.

## Before and after

Demo build, 1280x800, light theme. Red boxes mark the changed area.

| | Before | After |
| --- | --- | --- |
| Setup guide, phone step | ![setup guide before](https://github.com/user-attachments/assets/23b4bf60-7416-4dfa-8ecb-778e5a89253b) | ![setup guide after](https://github.com/user-attachments/assets/054a0515-6375-4963-a3a9-c19ac5bcc1fc) |
| Add a connection | ![connection tabs before](https://github.com/user-attachments/assets/8550739c-f578-4e60-86b8-5db02b5b6034) | ![connection tabs after](https://github.com/user-attachments/assets/4de059e2-355d-44ff-850d-80a98e514fcc) |
| Demo header | ![demo header before](https://github.com/user-attachments/assets/87ed90de-a234-44e3-ad0d-4ffdbee6bfc8) | ![demo header after](https://github.com/user-attachments/assets/d1cc8183-5544-49bf-bb2d-d59b457db734) |

In the demo header the text is unchanged: "Install it for real" went from `https://ovis.sh/` to `https://github.com/Mineru98/ovis-releases#readme`.

## Plugin move, measured

herdr 0.9.3 in a throwaway HOME, with a v0.5.14 `devswha.ovis` server running and this branch installed beside it:

```text
mineru98.ovis start succeeded :: stopped Ovis (pid 3064791) / Ovis: moved from the old plugin id devswha.ovis to mineru98.ovis / Ovis listening at http://127.0.0.1:17934
mineru98.ovis start succeeded :: Ovis already running at http://127.0.0.1:17934
```

Afterwards only `mineru98.ovis` is listed and its settings file kept mode 600.

## Verification

- `bun run check fast` on the branch merged with `main`: passed (27371 unit tests passed, 0 failed, 293 skipped).
- `scripts/verify-ui.ts`: 4/4 cells passed. Setup guide, device security, setup row and settings rows demo regressions passed.
- 12 relay and connection browser regressions on a real server: 9 passed. `connect-dialog-scroll`, `relay-first-link` and `pc-add-guidance` fail with the same wait on `main` without this change.
- Independent review of 79 files: 0 critical, 0 high, 0 medium, 2 low after fixes.
- Not run: Docker install tests, PowerShell tests, and the `verify-pending-lease` / `verify-turn-gate` model checks. Their modelled sources are unchanged; only pins of code that lost counting calls were re-recorded.

## Remaining issues

- #52 tracks the follow-ups (version 0.5.16): the Windows installer still names `devswha.ovis`, the three stale regressions, upstream relay defaults in server and docs, and the two low review notes.
- An install updated only through Settings keeps the old id until `herdr plugin install Mineru98/ovis` or `install.sh` runs.
- `install.sh` treats v0.5.15 as the first release with the new id, so 0.5.15 must be the next tag.
- The commit titled `docs(issue-34): record before and after evidence` (`0dc789beb`) is really the review-fix commit: its message was overwritten by mistake before the push. The squash merge drops it.
