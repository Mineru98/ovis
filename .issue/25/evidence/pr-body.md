Related issue: #25. Follow-up: #38.

## Why
Documents, site pages, comments and tooling defaults still named upstream `devswha/ovis`.

## What changed
- One rule: a link with a target in the fork points at `Mineru98/ovis`; a link with none is removed and its text stays.
- `CHANGELOG.md` follows it: upstream pull request and issue links become plain `#N`; compare and tag links resolve here and are repointed.
- Removed: Discord links, the release and star badges, private vulnerability reporting (`SECURITY.md` now asks for an issue here).
- `changelog-fold` gives a plain `#N` to fragments added before the fork, so the next release makes no dead links.
- The substitution is [a script](https://github.com/Mineru98/ovis/blob/047c8a3b71887cbed8c7cb51c3ce8f1af3290d7b/.issue/25/evidence/rewrite-upstream-references.py). It reproduces the first three commits except the changelog fragment.

## Scope
`git grep -n -i "devswha/ovis\|ovis-sh/ovis" -- . ':!.issue'` shows these 25 lines and no others (`.issue/` holds past evidence):

| Lines | Where | Why it stays |
| ---: | --- | --- |
| 18 | `install.sh`, `install.ps1`, `scripts/install-*.test.ts` | #36 owns the installers |
| 4 | `scripts/windows-install.test.ps1`, `windows-install-e2e.ps1` | tied to `install.ps1` (#33) |
| 1 | `scripts/build-server.ts` | signing key message (#35) |
| 2 | `server/fixtures/omp-form-19.1.1-cut*` | recorded terminal output with fixed width |

The Herdr plugin id `devswha.ovis` is unchanged. After #36 merges, 8 of the 25 lines remain.

## Tradeoffs
- Desktop download addresses open the `Mineru98/ovis-releases` releases page: no desktop build is published yet.
- The repository is private, so a visitor of `ovis-site` gets 404 on source and issue links (#38).
- Some touched paths are outside the issue's estimated scope (`scripts/`, `crates/`, `shared/`): the grep criterion needs them.

## Blast Radius
Docs, comments and tests, plus these values: the `ovis` help guide URL, maintainer tooling default repository, and the release fold.

## Verification
- `bun run check fast`: 27642 pass, 2 fail, the same two as `main` (`device-journal` T57, `i18n` with no `app/web`).
- [All 121 new links resolve](https://github.com/Mineru98/ovis/blob/047c8a3b71887cbed8c7cb51c3ce8f1af3290d7b/.issue/25/evidence/after/link-check.txt) through the authenticated API. Without a login a private link answers 404.
- [CHANGELOG proof](https://github.com/Mineru98/ovis/blob/047c8a3b71887cbed8c7cb51c3ce8f1af3290d7b/.issue/25/evidence/after/changelog-proof.txt): no text outside links changed. All 7 TUI patches still apply (`prepare.sh`).
- Review: critical 0, high 0 (one found and fixed), medium 3, low 4. [Details](https://github.com/Mineru98/ovis/blob/047c8a3b71887cbed8c7cb51c3ce8f1af3290d7b/.issue/25/evidence/review.json).

🤖 Generated with [Claude Code](https://claude.com/claude-code)
