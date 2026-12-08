## Summary

An install that herdr still lists under `devswha.ovis` or `devswha.herdr-web-ui` now shows, in **Settings → About**, the two commands that move it to `mineru98.ovis`. An update from Settings never changed that registration, and nothing in the app said so. Installs on the current id show nothing new.

## Before and after

The red box marks the Updates card.

| Before: old id, no guidance | After: old id, after an update from Settings |
| --- | --- |
| ![Settings About before the change, desktop](https://github.com/user-attachments/assets/e3c409c0-16f3-4e95-a61f-50cc01656266) | ![Settings About with the migration commands, desktop](https://github.com/user-attachments/assets/d67eca3d-b71d-4d4d-8a19-8b1311ff9ab7) |

<details>
<summary>Phone, and the same PC after running the two commands</summary>

| Before | After |
| --- | --- |
| ![Settings About before the change, phone](https://github.com/user-attachments/assets/f83c512a-eb6e-491e-9540-3d5746a26644) | ![Settings About with the migration commands, phone](https://github.com/user-attachments/assets/3efe1aa8-a35b-4111-a922-c6558776773a) |

| Current id, desktop | Current id, phone |
| --- | --- |
| ![No guidance on the current plugin id, desktop](https://github.com/user-attachments/assets/08be32bd-aa88-4904-86e5-1fd258826c80) | ![No guidance on the current plugin id, phone](https://github.com/user-attachments/assets/fa203205-67e4-4444-afd7-0f8d9b14f6fb) |

</details>

## The scenario, run end to end

I installed the base commit with id `devswha.ovis` in an isolated herdr, updated it through the update API that **Update and restart** calls, then ran the two commands shown on screen. The full transcript is in `.issue/62/evidence/after/migration.txt`.

- herdr listed only `mineru98.ovis` afterwards.
- The new config `env` file was byte-identical to the old one, mode 600.
- Three account state files kept the same SHA-256.
- The moved install still checked for updates from Settings.

## Verification

At `3bab8dc89`:

- `bun run check fast`: 27418 pass, 0 fail, 291 skip.
- `bun run check integration`: 2486 pass, **61 fail**, 225 skip. The 8 failing files (relay, account, tailnet, `plugin-link`, `api`) fail with the same test names on base `3b01b6edb`.
- `update-notice-regression`, `update-browser-qa`, `push-settings-regression`: pass.
- A separate UI verifier on `b39eaa2d8` ran `verify-ui.ts` and 41 demo scripts: 39 passed. The 2 failures also happen on base (`settings-pages-demo-regression`, `diff-line-notes-demo-regression`).
- A separate check of the later layout commit at 320, 390 and 1280 px, English and Korean: pass.
- Code review by a separate agent: 0 critical, 0 high, 0 medium, 3 low.
- Not run: the other herdr-backed browser scripts, macOS, Windows.

## Remaining issues

- A compiled install made by `install.sh` is not detected, because herdr lists `$OVIS_HOME/plugin` and not the release folder. Rerunning the installer moves it. It matters only if the installer could not stop the old server.
- The compiled install command has no `--ref`. If `main` is ahead of the last release, the moved install builds from source.
- At 320 px, "Copy" turning into "Copied" rewraps the command for 1.6 s.
- Windows shows no guidance, because a start does not move an old install there.
- The commands show for the PC that serves the page, not for remote PCs listed in it.
