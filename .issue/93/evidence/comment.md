## Summary

`INSTALL.md` now matches the code on the three points in this issue. Docs only, so there are no screenshots or measurements: each acceptance criterion is checked against the code it describes. Nothing was run on a live install; this is a code read, as in the issue.

## Before and after

No before/after capture: nothing in the app changes. A separate reviewer re-checked every changed sentence against the code, found that `install.sh` has no source fallback for a release, and the second commit fixes that.

| Acceptance criterion | What `INSTALL.md` says now | Code |
| --- | --- | --- |
| Updates per install method, compiled and source | A and C compiled: reinstall (A) or run the installer again (C, which restarts Ovis); source installs update in Settings → About on a clean checkout | `server/updater.ts` (`PLUGIN_BINARY_REASON`, `INSTALLED_BINARY_REASON`, `sourceBlock`), `install.sh` (`install_binary`, `install_plugin_binary`, `install_core_binary`) |
| herdr-core install, start, uninstall | Compiled by default: no Bun, no checkout, `ovis-server plugin start` from the service, uninstall removes `bin`, `releases`, `runtime`. Source only for `OVIS_FROM_SOURCE=1`, a branch, or an existing `~/.local/share/ovis/app` | `install.sh` (`pick_install`, `install_core_binary`, `install_core`, `core_service`, `core_settings`) |
| Who enters `OVIS_TOKEN` | Every client except a paired device or a Portal sign-in, the user's own Tailscale login and this PC included | `server/access.ts` (`decideAccess`), `scripts/plugin.ts` phone message |

## Changed files

- `INSTALL.md`: method table, herdr-core paragraph, step 5 Tailscale bullet, `OVIS_TOKEN` row, Update section, herdr-core uninstall, and the sentences that claimed `install.sh` falls back to source for a release.

## Verification

- `bun test server/conventions.test.ts scripts/conventions.test.ts`: 85 pass, 0 fail.
- Code review: `ocr` found no reviewable files (`.md` is unsupported), so it was skipped and recorded. A separate agent checked the facts against the code instead.

## Remaining issues

- `OVIS_AUTO_UPDATE` in the configuration table has no effect on a compiled server (`server/updater.ts` `initialize` returns early). Not changed here.
- The uninstall steps for a compiled method C install on herdr leave `~/.local/share/ovis/{bin,releases,plugin}` behind. Not changed here (the issue covers herdr-core).
- `scripts/plugin-launch.ts` has a comment saying `install.sh`'s fallback is wider than the launcher's; it is out of date.
