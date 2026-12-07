---
name: deploy-remote-pc
description: Deploy this checkout's main to another PC saved in herdr, replacing the Ovis that runs there, with a state backup first and a user confirmation before the running service stops. Use when asked to deploy, update or roll out Ovis to a saved machine (a desktop, a laptop, a server) from this fork instead of through the upstream updater.
---

# Deploy main to another PC saved in herdr

Pushing a tag does not reach a PC whose updater follows another repository. This skill puts this
checkout's `main` on the target by cloning it there, building it and running it on the port the old
Ovis used. It never pushes a tag: a `v*` tag is never pushed by hand (`AGENTS.md`).

## Inputs

- **machine**: the label in `herdr machine list` (the second column), not the host name. A host name
  gives `unknown machine`.
- **path**: the checkout on the target, default `~/Documents/Github/ovis`.
- **port**: default `7317` (`DEFAULT_PORT`).

Write no host name, tailnet name or machine id into this file, a commit or a PR.

## Rules for every command on the target

- Run commands only in a temporary workspace this skill creates:
  `herdr --machine <machine> workspace create --cwd <home> --label tmp-ovis-deploy --no-focus`.
  Never type into, read or close another workspace there: other agents work in them.
- Set `GIT_PAGER=cat PAGER=cat`: `git log` and `git diff` otherwise open a pager and the pane stalls.
- `herdr pane wait-output --match` also matches the echoed command line. Build the marker from two
  joined strings, `echo "DONE""_X"`, and match `DONE_X`.
- `cmd | tail` prints nothing until `cmd` ends. Do not read it as a hang before then.
- Read output with `herdr pane read --source recent-unwrapped`.
- Never ask for or print a credential. Print environment variable names only, and the value only of
  `PORT` and `HOST`.

## Steps

Run them in order. Steps 0 to 2 change nothing that runs: stop after them for a dry run.

0. **Local preflight.** The `main` branch ref equals `origin/main` after `git fetch` (compare the refs,
   not the checkout's HEAD: another session may have this checkout on its own branch, and a checkout
   that is not yours is never switched or reset), `bun run typecheck` passes in a clean tree on that
   commit, and `herdr machine status <machine> --json` says `reachable`. Deploy `origin/main`'s SHA.
1. **Inspect the target, read only.** In the temporary workspace:
   - `ps` for `managed.ts`, `supervisor.ts` and `server/index.ts`, and `lsof` for the port they listen on;
   - `tailscale serve status`, to see which local port the HTTPS address proxies to. The new server must
     use that port;
   - the `origin` remote and the `package.json` version of the running release folder under
     `~/.config/ovis/updates/*/release-*`. When its origin is not this repository, say that a tag pushed
     here never reaches that PC, and that every PC it connects to through Ovis needs the same switch;
   - a launchd job for Ovis (macOS): `launchctl list | grep -i ovis` and `~/Library/LaunchAgents/*ovis*.plist`.
     Read only its `Label`, `WorkingDirectory`, `KeepAlive` and `RunAtLoad` with `plutil -p`, never its
     environment values. When one runs the server, step 5 restarts through it and step 6 is skipped;
   - `git`, `bun` and `cargo` are installed, and `ssh -o BatchMode=yes -T git@github.com` authenticates
     (this repository is private). Without that, stop and tell the user to set it up themselves.
2. **Clone or fast-forward.** A missing path: `git clone git@github.com:<owner>/ovis.git <path>`. An
   existing one: `git fetch` and `git merge --ff-only origin/main` only when it is clean and on `main`;
   otherwise stop and ask. Never overwrite a checkout. Check the target HEAD equals the SHA from step 0.
3. **Back up the state dir.** `cp -Rc ~/.config/ovis ~/.config/ovis.bak-$(date +%Y%m%d-%H%M)` on macOS
   (an APFS clone), `cp -a --reflink=auto` on Linux. Report the path. Rolling the code back does not
   roll the data back: an older Ovis reads the same directory.
4. **Prepare before stopping anything.** In the checkout: `bun install --frozen-lockfile`,
   `bun run build`, and `cargo build --release --manifest-path crates/pty-sidecar/Cargo.toml` and the
   same for `crates/acp-keeper`. The server falls back to
   `crates/pty-sidecar/target/release/ovis-pty-sidecar`; without a host, terminals are mirrored, so warn
   when `cargo` is missing. Stop on a non-zero exit.
5. **Ask once, then stop.** Before stopping, ask the user with AskUserQuestion, naming the running and
   the new version, about 20 s of downtime, and that remote PCs running another version will disconnect.
   Only on yes:
   - **A launchd job with `KeepAlive` runs it:** SIGTERM is undone, because the job starts the server
     again within its `ThrottleInterval`. Restart through the job instead, once steps 2 to 4 have put the
     new code in its `WorkingDirectory`: `launchctl kickstart -k gui/$(id -u)/<Label>`. This was not run
     in the real deploy. Skip step 6 and go to step 7;
   - otherwise try `herdr plugin action invoke mineru98.ovis.stop` (a PC not moved yet has
     `devswha.ovis`; `herdr plugin list` says which) and wait about 20 s. It may leave the
     processes running, when they came from a plugin install directory that no longer exists;
   - if the processes remain, send SIGTERM to the top `managed.ts` process only, and wait until the port
     is free. Never SIGKILL without asking.
6. **Start (no launchd job).** In a persistent workspace labeled `ovis-server` with the checkout as cwd, run
   `bun run server/managed.ts`. Set no `HOST`: the default loopback bind keeps `tailscale serve` working.
   Never start it in the temporary workspace, and never close `ovis-server` from this skill.
7. **Verify.** Local `/api/health` returns 200 and the expected `version`; so does the HTTPS address
   when `tailscale serve` fronts the port; the server log has `PTY host: Rust (...)`; `/api/machines`
   lists any entry with `action_required: update_bridge` (report them, do not fix them).
8. **Clean up.** Close only the workspaces this skill created, keep `ovis-server` when step 6 ran, and report:
   the backup path; the remote PCs that cannot connect; the rollback (Ctrl+C in `ovis-server`, then
   `herdr plugin action invoke mineru98.ovis.start`, with the id that PC lists; not verified).

## Known gaps

- A server started in a workspace by step 6 ends with that pane's shell and does not survive a reboot.
  After a reboot or a herdr restart, the plugin's startup hook may also start the upstream version when
  nothing answers on the port. This skill does not create a launchd service; it only uses one that
  already exists. The deploy it was written from was taken over by a launchd job someone else created
  on the target within an hour, so look for one in step 1 every time.
- Other PCs that Ovis connects to stay on their own version until they are switched the same way.
- A change that touches the pending queue or its turn gate needs `verify-pending-lease` or
  `verify-turn-gate` before it is deployed.
