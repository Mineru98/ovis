# Ovis

Browser UI for the herdr terminal multiplexer: a React 19 + libghostty client (`src/`), a Bun
backend (`server/`) that bridges herdr's unix-socket API, and the wire contract both import
(`shared/`). herdr owns every pty, scrollback and agent state; this app is only a bridge.

These files hold only the traps the code and tests do not show. Setup and the checks are in
[CONTRIBUTING.md](CONTRIBUTING.md); the release steps and the settings made once outside the
repository are in [docs/development.md](docs/development.md). Code conventions (imports, CSS tokens, i18n entries, fixed
sleeps, wording, icons) are enforced by the `conventions.test.ts` files, whose failures say what
to change. Also read [server/AGENTS.md](server/AGENTS.md) and [src/AGENTS.md](src/AGENTS.md).

## Bridge traps
- One herdr RPC connection per call: herdr closes the socket after each answer. Only
  `events.subscribe` stays open, and a second subscribe on it is ignored, so reopen with the full
  set. Caching answers is fine.
- `pane.process_info` takes `pane_id`, not `target` (with `target` herdr answers for the focused
  pane).
- Never rebuild an attached terminal from `pane.read`: the attach stream is the truth. Only a
  mirrored pane (Windows, or no PTY host: the Rust host cannot run there) is drawn from
  `pane.read`, so never assume a pty exists.
- Nothing the user typed is sent automatically after a disconnect: it waits in a draft until the
  user sends or discards it.
- Prompt answers go through `POST /api/pane/prompt/answer`, never guessed digit keys.

## Tests and QA
- Tests never touch the user's herdr session or real state: they use the isolated test session.
- Screenshots and recordings come from the demo or a test session, never the user's live one.
- An Ovis server an agent starts for someone to open binds to this PC's Tailscale address
  (`HOST=$(tailscale ip -4) PORT=<free port> bun run server`), never `0.0.0.0`. Moving a port that
  `tailscale serve` already fronts to the Tailscale address breaks that HTTPS address.
- On this PC `/tmp` is a small tmpfs that runs out of inodes: run checks and review checkouts with
  `TMPDIR=$HOME/.cache/ovis-tmp/<name>` (create it first, delete it when done).

## Maintainer workflow
- Never push a `v*` tag by hand: installed updaters act on tags alone.
- One session that edits files per worktree. A session never removes the worktree it runs in, and
  removes another only when no agent is working there and `git status` there is clean: with
  `herdr worktree remove --workspace <id>`, never `git worktree remove`.
- Everything written to git and GitHub (commits, branches, PRs, reviews, issues, changelog
  fragments) is in English.
