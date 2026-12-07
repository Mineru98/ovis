#!/usr/bin/env python3
"""Rewrite the upstream repository references for issue #25.

Usage: python3 rewrite-upstream-references.py <repository root>

One rule: a link whose target exists in the fork points at Mineru98/ovis, and a link whose target
does not exist loses the link and keeps its text. Safe to run again: a second run changes nothing.
The Herdr plugin id `devswha.ovis` (a dot, not a slash) is never touched.
"""
import fnmatch
import re
import subprocess
import sys
from pathlib import Path

FORK = "Mineru98/ovis"
KEY = "git:github.com/mineru98/ovis"

# Left as they are on purpose; the PR lists the reason for each.
KEEP = [
    ".issue/*",
    "install.sh", "install.ps1", "scripts/server-manifest.ts", "server/updater.ts", "scripts/install-*.test.ts",
    "scripts/windows-install.test.ps1", "scripts/windows-install-e2e.ps1",
    "scripts/build-server.ts",
    "server/fixtures/*",
]
MEMORY_FILES = ["shared/memory.ts", "server/memory/*", "site/demo/memory.ts", "src/components/MemorySettings.test.tsx"]

UPSTREAM = re.compile(r"(?i:devswha|ovis-sh)/((?i:ovis))")
UPSTREAM_URL = r"https://github\.com/devswha/(?:ovis|herdr-web-ui)"

edited = {}
applied = []
missed = []


def matches(path, patterns):
    return any(fnmatch.fnmatchcase(path, pattern) for pattern in patterns)


def load(root, path):
    if path not in edited:
        edited[path] = (root / path).read_bytes().decode("utf-8", "surrogateescape")
    return edited[path]


def edit(root, path, old, new):
    """Replace one exact passage. A passage that is gone is reported, never guessed at."""
    text = load(root, path)
    if old in text:
        edited[path] = text.replace(old, new, 1)
        applied.append(path)
    else:
        missed.append(f"{path}: {old.splitlines()[0][:80]}")


def targeted(root):
    """Passages where swapping the repository name would be wrong."""
    # README badges read a public repository; the fork is private. Discord has no counterpart.
    for name in ["README.md", "README.ko.md", "README.ja.md", "README.zh-CN.md"]:
        text = load(root, name)
        text, badges = re.subn(r"(?m)^.*img\.shields\.io/github/(?:v/release|stars)/devswha/ovis.*\n", "", text)
        text, discord = re.subn(r' ·\n  <a href="https://ovis\.sh/discord">[^<]*</a>', "", text)
        edited[name] = text
        if badges == 2 and discord == 1:
            applied.append(name)
        else:
            missed.append(f"{name}: badges={badges} discord={discord}")

    edit(root, "CONTRIBUTING.md",
         "Thanks for helping. Questions and chat go to the [Ovis Discord](https://ovis.sh/discord). Bugs and\n"
         "ideas go in an [issue](https://github.com/devswha/ovis/issues/new/choose); security problems never\n"
         "do: see [SECURITY.md](SECURITY.md). For a larger change, open an issue first so\n"
         "the approach can be agreed before you build it. Small fixes can go straight to a PR.\n",
         f"Thanks for helping. Bugs and ideas go in an [issue](https://github.com/{FORK}/issues/new). Report a\n"
         "security problem as [SECURITY.md](SECURITY.md) says. For a larger change, open an issue first so\n"
         "the approach can be agreed before you build it. Small fixes can go straight to a PR.\n")
    # The fork has no issue templates.
    edit(root, "CONTRIBUTING.md", "issues/new?template=feature_request.yml", "issues/new")

    # A private repository has no private vulnerability reporting.
    edit(root, "SECURITY.md",
         "Report it privately through\n"
         "[GitHub's private vulnerability reporting](https://github.com/devswha/ovis/security/advisories/new).\n"
         "Do not open a public issue, pull request or discussion about it.\n",
         f"Report it in a [new issue of this repository](https://github.com/{FORK}/issues/new). The\n"
         "repository is private, so only its collaborators can read the report. Do not report it anywhere\n"
         "public, such as the issues of `Mineru98/ovis-releases`.\n")

    # Upstream issue and pull request numbers have no counterpart.
    for name, expected in [("DESIGN.md", 1), ("docs/guide.md", 3)]:
        text, count = re.subn(r"\[#(\d+)\]\(https://github\.com/devswha/ovis/issues/\1\)", r"upstream issue #\1", load(root, name))
        edited[name] = text
        if count == expected:
            applied.append(name)
        else:
            missed.append(f"{name}: issue links={count}, expected {expected}")
    ios = "docs/ios-home-screen-testing.md"
    edit(root, ios, "[PR #199](https://github.com/devswha/ovis/pull/199)", "Upstream PR #199")
    edit(root, ios, "[#164](https://github.com/devswha/ovis/issues/164)", "upstream issue #164")
    edit(root, ios, "[iPhone report](https://github.com/devswha/ovis/issues/164#issuecomment-5905630127)",
         "iPhone report (upstream issue #164)")
    edit(root, ios, "[physical-iPhone report](https://github.com/devswha/ovis/issues/164#issuecomment-5909282333)",
         "physical-iPhone report (upstream issue #164)")

    # server/remote-bundle.ts downloads from the public release repository.
    edit(root, "docs/remote-pcs.md", "github.com/devswha/ovis/releases/download/remote-v",
         "github.com/Mineru98/ovis-releases/releases/download/remote-v")

    # raw.githubusercontent.com answers 404 for a private repository without a token.
    setup = "docs/agent-setup.md"
    for folder in ["~/.claude/skills/ovis-setup", "~/.agents/skills/ovis-setup"]:
        edit(root, setup,
             f"curl -fsSL https://raw.githubusercontent.com/devswha/ovis/main/skills/ovis-setup/SKILL.md -o {folder}/SKILL.md",
             f'gh api -H "Accept: application/vnd.github.raw" repos/{FORK}/contents/skills/ovis-setup/SKILL.md > {folder}/SKILL.md')
    edit(root, setup, "SKILL.md. My account id is `<id>`.\n",
         "SKILL.md. My account id is `<id>`.\n\n"
         "The repository is private, so that PC needs a GitHub login with access to it (`gh auth login`).\n")

    edit(root, "ovis-site/index.html", '        <li><a href="/discord">Discord</a></li>\n', "")
    edit(root, "ovis-site/support/index.html", ' Questions are welcome on <a href="/discord">Discord</a> too.', "")
    edit(root, "ovis-site/ko/support/index.html", ' 질문은 <a href="/discord">디스코드</a>에서도 받습니다(한국어 채널이 있습니다).', "")

    # No desktop build is published here, so releases/latest/download would answer 404.
    redirects = "ovis-site/_redirects"
    text = load(root, redirects)
    text, rules = re.subn(r"https://github\.com/devswha/ovis/releases/latest/download/\S+",
                          f"https://github.com/{FORK}/releases", text)
    text, comments = re.subn(r"(?m)^# Ovis for Mac:.*\n",
                             "# Desktop app downloads: this repository publishes no desktop build yet, so each address opens its\n"
                             "# releases page.\n", text)
    text = re.sub(r"(?m)^# Ovis for Windows:.*\n", "", text)
    text = re.sub(r"(?m)^# The desktop app: the newest release's build.*\n# attaches them under these names\).*\n", "", text)
    text, discord = re.subn(r"(?m)^# The community Discord:.*\n# changes this line only\.\n/discord .*\n", "", text)
    edited[redirects] = text
    if rules == 9 and comments == 1 and discord == 1:
        applied.append(redirects)
    else:
        missed.append(f"{redirects}: rules={rules} comments={comments} discord={discord}")

    # No link with the pre-rename name is left in CHANGELOG.md, so the fold needs no case for it.
    fold = "scripts/changelog-fold.ts"
    edit(root, fold,
         "/** the repository before its rename: the links CHANGELOG.md already has keep it, and GitHub redirects them */\n"
         'const LEGACY_REPO = "https://github.com/devswha/herdr-web-ui";\n', "")
    edit(root, fold,
         "  const legacyLink = lines.indexOf(`[Unreleased]: ${LEGACY_REPO}/compare/v${previous}...HEAD`);\n"
         "  const link = legacyLink >= end ? legacyLink : lines.indexOf(unreleasedLink);\n",
         "  const link = lines.indexOf(unreleasedLink);\n")


def changelog(root):
    path = "CHANGELOG.md"
    text = load(root, path)
    # Targets that exist in the fork: tags (compare, releases/tag), files and the new-issue form.
    text = re.sub(UPSTREAM_URL + r"/(compare/|releases/tag/|blob/|issues/new)(?:/choose)?",
                  lambda m: f"https://github.com/{FORK}/{m[1]}", text)
    # Targets that do not: upstream pull requests, issues and the Discord invite. The text stays.
    text = re.sub(r"\[([^\]]*)\]\((?:" + UPSTREAM_URL + r"/(?:pull|issues)/\d+|https://(?:ovis\.sh/discord|discord\.gg/))[^)]*\)",
                  r"\1", text)
    text = UPSTREAM.sub(lambda m: f"{FORK.split('/')[0]}/{m[1]}", text)
    note = ("Plain `#N` numbers in entries through 0.5.13 name upstream pull requests and issues. This\n"
            "repository does not carry them, so they are not links.\n")
    if note not in text:
        text = text.replace("`remote-vN` releases.\n", "`remote-vN` releases.\n\n" + note, 1)
    edited[path] = text


def rename(path, text):
    """Every other reference names something the fork has: swap the owner."""
    if matches(path, MEMORY_FILES):
        # A project key and its label are lowercased by server/memory/project-key.ts.
        text = text.replace("git:github.com/devswha/ovis", KEY)
        text = text.replace('label: "devswha/ovis"', 'label: "mineru98/ovis"')
        text = text.replace("reads as `devswha/ovis`", "reads as `mineru98/ovis`")
    if path == "scripts/self-hosted-runner.test.ts":
        # The runner guard must refuse the same name in another case or with a look-alike letter.
        text = text.replace("Devswha/Ovis", "mineru98/ovis").replace("devswha/", "Mineru98/")
    return UPSTREAM.sub(lambda m: f"Mineru98/{m[1]}", text)


def tracked(root):
    out = subprocess.run(["git", "-C", str(root), "grep", "-lIiE", "(devswha|ovis-sh)/"],
                         capture_output=True, text=True)
    if out.returncode > 1:
        sys.exit(out.stderr)
    return out.stdout.splitlines()


def main():
    root = Path(sys.argv[1]).resolve()
    files = tracked(root)
    before = {}
    if any(UPSTREAM.search(load(root, p)) for p in ["README.md", "SECURITY.md", "CHANGELOG.md"]):
        targeted(root)
        changelog(root)
    for path in files:
        if path == "CHANGELOG.md" or matches(path, KEEP):
            continue
        edited[path] = rename(path, load(root, path))
        # The fork numbers its own issues, so a renamed upstream number would open something else or nothing.
        if ".test." not in path and re.search(r"github\.com/Mineru98/ovis/(?:issues|pull)/\d", edited[path]):
            missed.append(f"{path}: an upstream issue or pull request link was renamed instead of removed")
    for path, text in sorted(edited.items()):
        data = text.encode("utf-8", "surrogateescape")
        if (root / path).read_bytes() != data:
            (root / path).write_bytes(data)
            before[path] = True
    print(f"changed files: {len(before)}")
    print(f"targeted edits applied: {len(applied)}, missed: {len(missed)}")
    for line in missed:
        print(f"  MISSED {line}")
    sys.exit(1 if missed else 0)


if __name__ == "__main__":
    main()
