# Development

Setup, the checks and what a change needs are in [CONTRIBUTING.md](../CONTRIBUTING.md). This file holds
what no code or test in the repository shows: the floor the phone apps' client sets on the server's
contract, the growth snapshot, the rules for changing a stored format, and how this repository publishes
the remote PC bundles and Rust binaries it downloads.

## The phone app's client

The store apps carry their own copy of the client:
an app on a phone runs the client of the build it was installed from until the store updates it, whatever
release its PCs run. Store builds are cut from a release tag's verified shell (the release's
`dist-shell.tar.gz` and its SHA-256), never from a branch.

- **A PC keeps working with every app build that is not below the floor.** The floor is
  `MIN_SUPPORTED_CLIENT_VERSION` in [`server/relay/client-floor.ts`](../server/relay/client-floor.ts), sent as
  `min_supported_client` in the relay `WELCOME` (through the relay and on the direct carrier alike). The app's own
  copy below it shows **Update the app** for that PC, with its store's page; a hosted page reloads onto the
  newer hosted copy as before.
- **The HTTP and WebSocket contract in `server/` and `shared/` changes additively**: a route, field, frame or
  feature may be added; one an app build at or above the floor uses is not removed, renamed or given another
  meaning.
- **The floor rises only to a client an app build carries that has been live on both stores for at least
  14 days.** [`server/relay/store-app-versions.json`](../server/relay/store-app-versions.json) lists the builds
  live on each store: version, build, the day it went live and the release whose client it carries (`null` for a
  build that loads the hosted shell). Add a line when a build goes live and keep the older ones;
  `server/relay/client-floor.test.ts` fails a floor raised beyond what it allows. Raise the floor in a PR of its
  own, with a changelog line.
- **A release that changes the contract runs the oldest supported client against itself**:
  `bun scripts/relay-client-skew-regression.ts [<tag>]` builds the shell of the tag (by default the oldest client a
  store build carries at or above the floor; while none carries one, the latest release) and opens this checkout's
  PC through the relay in a browser: it pairs, attaches a terminal, types and reads the output. It is the reverse of
  `relay-e2e-regression.ts --skew`, which runs this client against an older PC. The browser lane runs it on every
  change that reaches it. A checkout without the tag lists or fetches it from its configured `origin`.
  For the private fork, configure Git authentication with repository read access before running it, including
  in shallow CI checkouts. CI must retain that authentication for Git after checkout or provide the tag locally.
  Do not put credentials in the remote URL or logs.

## Growth snapshot

GitHub shows a repository's traffic (views, clones, referring sites, popular pages) for the last 14
days only. `bun scripts/growth-snapshot.ts --out <dir>`, run from the repository root with your own `gh`
sign-in, saves it with the stars and the day each was given (never who gave it) as
`growth/snapshot-<day>.json` and `growth/stars-by-day.csv`. It needs a sign-in with **Administration:
Read-only** on the repository (the traffic endpoints need it). Exit 0 allows individual traffic errors in
the JSON; exit 2 still writes both files when every traffic endpoint fails. Exit 3 writes neither file,
including no traffic-only snapshot, and preserves any previous output unchanged. This takes
precedence over exit 2 if both stars and traffic fail. Exit 1 covers usage, repository access and
output errors. Both files are staged before publication; a CSV write or replacement failure
does not publish new JSON. Installs and
daily actives by country come from the telemetry database instead:
run `bunx wrangler login` from `telemetry/` once, then
`bun scripts/telemetry-report.ts --out <file.md>` from the repository root
([telemetry/README.md](../telemetry/README.md#reading-the-counts)).

## Agent CLI versions

Ovis reads an agent as data only on the versions it was measured on: its approval hook's
(`supports` of each adapter in [`server/approvals/adapters.ts`](../server/approvals/adapters.ts)),
Codex's own server's (`supportsCodexServer` in
[`server/approvals/codex.ts`](../server/approvals/codex.ts)), and Prime Agent's daemon protocol, which its ACP child
and its pane's chat use (0.10). A release outside them runs without
that link: Ovis reads the agent's terminal without a word, and pi, which asks nothing itself, runs
commands without the approval dialog the hook adds. `bun scripts/harness-drift.ts` reads each
agent's latest version from the npm registry (Prime Agent's from its GitHub releases) and prints a table of the agents whose latest release
is outside its window, or could not be read, and exits 1 when there is one. For a release outside,
measure it, then widen the window in its adapter, in `supportsCodexServer`, or for Prime Agent in the script's
`HARNESSES`; an unread one is run again later (GitHub answers 403 once its hourly limit for an unsigned caller is used). A new hooked agent needs its npm package in the script's `RELEASES`.

## Stored-format changes

These rules bind the next PR that changes the structure of a store this app owns: a browser record
(an `ovis:` key in `localStorage`, such as `ovis:settings` or `ovis:themes`) or a bridge document in the
state directory (`preferences.json`, `devices.json` and the others beside them). Renaming, moving,
splitting or re-encoding a field, or changing what a stored value means, is structural. So is adding a field to a record an older
writer rewrites whole: an old tab's next unrelated save writes the record back without the field
it does not know, and erases it. Only an addition an older writer cannot erase, such as a value
kept in its own key or document, is not structural and needs none of this.

Most stores carry no schema version today. What follows is what the format-changing PR has to
bring, not a description of what every store already does. The `revision` in `preferences.json`
orders writes; it is not a schema version and says nothing about whether a reader understands
the document. The layout check in [`server/session-history.ts`](../server/session-history.ts)
validates a native agent transcript the bridge only reads; it is not a bridge-store migration and
no precedent for one.

The PR description names the store's owner (the key or file, and the module that writes it), the
old and the new shape, which releases read and which write each shape (and what the oldest reader
still running does with the new one), and the HTTP or WebSocket contract that carries the store,
or that none does. Then the change keeps these rules:

- **Tabs already open keep their old code.** An old tab that saves an unrelated setting after the
  new code wrote must not erase the new shape. Already in place for the theme pair: it lives in
  its own key, and the main record keeps the legacy mirrors an old sanitizer reads (`saveSettings`
  in [`src/lib/settings.ts`](../src/lib/settings.ts), old code pinned in
  [`settings.legacy-fixture.ts`](../src/lib/settings.legacy-fixture.ts)).
- **Migrate passively.** A browser that reads an old shared document derives the new shape into
  its own state and advances its baseline to it. It never sends a corrective PUT that writes its
  interpretation back, and a value it cannot read stays the other browsers'. Already in place for
  the theme sides (`takePreferences` in [`src/lib/preferencesSync.ts`](../src/lib/preferencesSync.ts)).
- **Never write over data too new to read.** A reader that finds a structural version it does not
  know keeps the bytes as they are and refuses to write that store. It does not treat the unknown
  version as absent, and does not sanitize the document to defaults and save them over it.
- **Devices fail closed.** A `devices.json` that is damaged or too new keeps the gate closed and
  the registry unwritable. It is never a first installation or an empty registry, and nothing
  reopens pairing. [`server/devices.ts`](../server/devices.ts) already does this for a damaged
  file (`error`, `gated`, `assertWritable`); a too-new version must take the same path.
- **Rollback restores code, not data.** The update supervisor restores the previous release when
  a candidate bridge fails its startup health check
  ([`server/supervisor.ts`](../server/supervisor.ts), [app updates](app-updates.md#boundaries)).
  Both releases share one state directory, so this does not undo a rewrite the candidate already
  made, and a later manual downgrade meets the new shape too. Make old readers safe before the new
  shape is written: ship the reading side or the too-new refusal in a release before the one that
  writes, or keep writing a shape the previous release reads.

The PR's tests, on `mkdtempSync` state directories or a stand-in `localStorage` and event-driven,
cover: an old-shape fixture loading into the new shape; an old tab's unrelated save after the new
code wrote; old and new readers and writers side by side, each keeping the other's values with no
corrective write; a too-new document read without being written (its bytes unchanged after a
write is refused, and for devices the gate still closed); and a failed activation, where the
previous release serves again and reads, or refuses, what the candidate left on disk.

## Publishing remote bundles and Rust binaries

This repository has no workflow that publishes release assets, and it does not take them from another
project's releases. It is private, so its own releases cannot be downloaded without signing in: the
assets live in the public repository [Mineru98/ovis-releases](https://github.com/Mineru98/ovis-releases),
which holds binaries only. Two kinds of release there hold what the code downloads; neither is a `v*`
tag, which is never pushed by hand.

**`remote-v<N>`**, where N is `REMOTE_BUNDLE_VERSION` in `shared/machines.ts`, holds one
`herdr-web-ui-<platform>.tgz` per platform (linux-x64, linux-arm64, darwin-x64, darwin-arm64,
win32-x64) and a `manifest.json` whose `version` is N and whose asset URLs point at this release.
Build each bundle with `bun run build` and then `bun run build:remote <platform>`, with
`HERDR_BUNDLE_PTY_SIDECAR` set to that platform's Rust PTY host (`scripts/build-remote-bundle.ts`).
Merge the per-platform `manifest-<platform>.json` files into one `manifest.json` with absolute URLs,
then publish:

```bash
gh release create remote-v<N> -R Mineru98/ovis-releases --latest=false manifest.json herdr-web-ui-*.tgz
```

Check it signed out before anyone connects a PC: download `manifest.json`, then every asset it names,
and compare each SHA-256. `remote-v57` was published by re-hosting the earlier `remote-v57` bundles byte for byte
after that check; a new N is built from this repository.

**`pty-sidecar-<pty tree>-<keeper tree>-<launcher tree>`**, a prerelease named after the git trees of
`crates/pty-sidecar`, `crates/acp-keeper` and `crates/ovis-launcher` (`git rev-parse HEAD:<crate>`), holds
the binaries `scripts/pty-sidecar.ts install` takes when no `v<package version>` release was built from
these crate sources. Build each platform's set on a machine that can link it:

```bash
bun scripts/pty-sidecar.ts build linux-arm64 <dir>        # on linux-arm64
bun scripts/pty-sidecar.ts build darwin-universal <dir>   # on macOS (lipo, codesign)
bun scripts/pty-sidecar.ts build linux-x64 <dir>          # on linux-x64
bun scripts/pty-sidecar.ts build windows-x64 <dir>        # the launcher alone, on Windows
bun scripts/pty-sidecar.ts manifest <dir>                 # needs every asset above
gh release create pty-sidecar-<trees> -R Mineru98/ovis-releases --prerelease --latest=false <dir>/*
```

From linux-arm64, linux-x64 also builds with `cargo zigbuild --release --locked --target
x86_64-unknown-linux-musl` per crate (`cargo install cargo-zigbuild`, zig from `pip install ziglang`),
copied to `<binary>-linux-x64`. Run each binary once on its platform before publishing: without
arguments it prints its usage, and `ovis-pty-sidecar 1 1 /bin/sh -c :` exits 0. The prerelease for
pty-sidecar `78ab134`, acp-keeper `f3bb22e` and ovis-launcher `5fa5c66` has no Windows launcher, so its
manifests were written without that entry; a Windows PC keeps the plugin's Bun launcher.
