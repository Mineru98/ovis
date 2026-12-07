## Summary

Every `devswha/ovis` reference that has a counterpart in this fork now names `Mineru98/ovis`. Links with no counterpart are removed and keep their text. Branch `docs/25-upstream-references`, code head `dc3b2d8e8`.

## Before / after

No screenshots: this changes text, links and tooling defaults, not an app screen. The measurements are below.

| Measure | Before | After |
| --- | ---: | ---: |
| Lines matching the issue's grep, `.issue/` excluded | 2,362 | **25** |
| of which `CHANGELOG.md` | 2,151 | **0** |
| `bun run check fast`: unit pass / fail | 27,641 / 2 | 27,642 / 2 |
| New links that do not resolve (of 121) | n/a | **0** |

Raw output: [grep before, without CHANGELOG.md](https://github.com/Mineru98/ovis/blob/047c8a3b71887cbed8c7cb51c3ce8f1af3290d7b/.issue/25/evidence/before/grep-before.txt), [grep after](https://github.com/Mineru98/ovis/blob/047c8a3b71887cbed8c7cb51c3ce8f1af3290d7b/.issue/25/evidence/after/grep-after.txt), [link check](https://github.com/Mineru98/ovis/blob/047c8a3b71887cbed8c7cb51c3ce8f1af3290d7b/.issue/25/evidence/after/link-check.txt), [CHANGELOG proof](https://github.com/Mineru98/ovis/blob/047c8a3b71887cbed8c7cb51c3ce8f1af3290d7b/.issue/25/evidence/after/changelog-proof.txt).

## Changed files

- `CHANGELOG.md`, `scripts/changelog-fold.ts`: upstream history unlinked; the release fold makes no link for upstream pull requests.
- `README*.md`, `CONTRIBUTING.md`, `SECURITY.md`, `DESIGN.md`, `INSTALL.md`, `docs/`, `ovis-site/`: links repointed or removed.
- `scripts/`, `crates/ovis-tui/patches/`, `shared/`, `relay/`, `push-relay/`, `site/demo/`, tests: the repository name.

## Verification

- `bun run check fast`: only the two failures that `main` already has.
- All 7 `ovis-tui` patches apply to their pinned commit.
- The release fold, run in a throwaway clone, links only this repository's 10 pull requests and leaves 119 upstream numbers as text.
- Not run: the 7 isolated runner-hook tests (they need their own PID namespace) and the Windows installer tests.

## Remaining issues

- README and INSTALL.md install commands still fetch `ovis.sh/install.sh`, which installs upstream Ovis (#38).
- Review findings left (3 medium, 4 low): tools and site pages that assume a public repository (#38).
