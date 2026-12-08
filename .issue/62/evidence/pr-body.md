Related issue: #62 (closed after the integration test). Screenshots and the full report are in [the issue comment](https://github.com/Mineru98/ovis/issues/62#issuecomment-7523984129).

## Why
An update from Settings builds beside the app state, so herdr keeps the checkout it registered under `devswha.ovis` or `devswha.herdr-web-ui`. Nothing told the user, or how to move to `mineru98.ovis` without losing configuration.

## What changed
- `server/legacy-plugin.ts` asks herdr `plugin.list` whether this server's checkout is listed under an old id.
- `GET /api/updates` adds `legacy_plugin: { id, from_source } | null`.
- **Settings → About** shows two commands with Copy buttons. A source install adds `OVIS_FROM_SOURCE=1`, so it keeps updating from Settings.
- `INSTALL.md`, `docs/guide.md`, ko/ja/zh copy, and a changelog fragment.

## Scope
The app shows the commands and never runs them. The migration code in `scripts/plugin*.ts` and the existing update paths are unchanged. No guidance on Windows or for remote PCs.

## Tradeoffs
- `HERDR_PLUGIN_ID` alone would miss a server started by hand with `ovis start`, so the check asks herdr.
- The layout follows Claude Code's installer-migration notice and this app's own Agents settings: an inline note with the command to run.

## Blast Radius
The new field is additive: older clients ignore it, and older servers omit it. A managed server asks herdr once per process, with a 2 s timeout, and retries only after a failure.

## Verification
At `3bab8dc89`:
- End to end in an isolated herdr: installed under `devswha.ovis`, updated in-app, ran the two commands. Only `mineru98.ovis` was left and the config `env` was byte-identical.
- `bun run check fast`: 27418 pass, 0 fail.
- `bun run check integration`: 2486 pass, **61 fail**. The same 61 test names fail on base `3b01b6edb` (8 relay, account, tailnet and API files).
- `update-notice-regression`, `update-browser-qa`, `push-settings-regression`: pass.
- Separate UI verifier: `verify-ui.ts` and 39 of 41 demo scripts passed. The 2 failures also happen on base.
- Separate code review: 0 critical, 0 high, 0 medium, 3 low (listed in the issue comment).
- Not run: the other herdr-backed browser scripts, macOS, Windows. The repository has no CI.
