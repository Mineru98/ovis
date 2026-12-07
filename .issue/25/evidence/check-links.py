#!/usr/bin/env python3
"""Check every Mineru98 link the branch adds. Usage: python3 check-links.py <repository root> <base ref>

Mineru98/ovis is private, so a link is checked through the authenticated API for the thing it opens.
Test files are left out: their URLs are sample strings.
"""
import json
import re
import subprocess
import sys
import urllib.request
from collections import defaultdict
from pathlib import Path

root, base = Path(sys.argv[1]), sys.argv[2]
run = lambda *cmd: subprocess.run(cmd, cwd=root, capture_output=True, text=True)
api = lambda path: run("gh", "api", path).returncode == 0

diff = run("git", "diff", "-U0", base, "--", ".", ":!.issue", ":!*.test.ts", ":!*.test.tsx").stdout
links, current = defaultdict(set), None
for line in diff.splitlines():
    if line.startswith("+++ "):
        current = line[6:]
    elif line.startswith("+"):
        for url in re.findall(r"https://(?:api\.)?github\.com/(?:repos/)?Mineru98/[^\s\"'`<>)\\]+", line):
            links[current].add(url.rstrip(".,;:"))


def slug(heading):
    return re.sub(r"[^\w\- ]", "", heading.strip().lower()).replace(" ", "-")


def anchor_ok(path, anchor):
    text = (root / path).read_text(encoding="utf-8")
    return anchor in {slug(h) for h in re.findall(r"(?m)^#{1,6} +(.*)$", text)}


def check(url):
    """None when the target exists, else the reason."""
    plain, _, anchor = url.partition("#")
    if "$" in plain:
        return "template"
    m = re.match(r"https://(?:api\.)?github\.com/(?:repos/)?Mineru98/(ovis-releases|ovis)(?:\.git)?(?:/(.*))?$", plain)
    repo, rest = m[1], (m[2] or "").rstrip("/")
    full = f"repos/Mineru98/{repo}"
    if rest in ("", "releases", "settings"):
        ok = api(full)
        if rest == "" and anchor:
            ok = ok and anchor_ok("README.md", anchor)
    elif rest == "issues" or rest == "issues/new":
        ok = run("gh", "api", full, "--jq", ".has_issues").stdout.strip() == "true"
    elif rest.startswith(("blob/main/", "tree/main/")):
        path = rest.split("/", 2)[2]
        ok = api(f"{full}/contents/{path}?ref=main") and (not anchor or anchor_ok(path, anchor))
    elif rest.startswith("compare/"):
        ok = api(f"{full}/{rest}?per_page=1")
    elif rest.startswith("releases/tag/"):
        ok = api(f"{full}/git/ref/tags/{rest.split('/')[-1]}")
    elif rest.startswith("releases/download/"):
        # public release repository: ask for the real file, without a login
        version = re.search(r"REMOTE_BUNDLE_VERSION = \"(\d+)\"", (root / "shared/machines.ts").read_text())[1]
        real = url.replace("<REMOTE_BUNDLE_VERSION>", version)
        real = real if "manifest.json" in real else f"https://github.com/Mineru98/{repo}/releases/download/remote-v{version}/manifest.json"
        try:
            ok = urllib.request.urlopen(real, timeout=30).status == 200
        except Exception as error:
            return str(error)
    else:
        ok = api(f"{full}/{rest}")
    return None if ok else "404"


results, failed = {}, []
for path, urls in sorted(links.items()):
    urls = {u for u in urls if "<REMOTE" not in u or "releases/download" in u}
    good = []
    for url in sorted(urls):
        if url not in results:
            results[url] = check(url)
        if results[url] is None:
            good.append(url)
        elif results[url] != "template":
            failed.append(f"{path}: {url} ({results[url]})")
    print(f"{len(good):3}/{len(urls):<3} {path}  e.g. {good[0] if good else '-'}")
print(f"files with a new link: {len(links)}, distinct links: {len(results)}, failed: {len(failed)}")
print("\n".join(failed))
sys.exit(1 if failed else 0)
