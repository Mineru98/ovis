#!/usr/bin/env python3
"""Prove CHANGELOG.md only lost or repointed links. Usage: python3 prove-changelog.py <repository root> [base ref]"""
import collections
import re
import subprocess
import sys

repo, base = sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else "origin/main"
old = subprocess.run(["git", "-C", repo, "show", f"{base}:CHANGELOG.md"], capture_output=True, text=True, check=True).stdout
new = open(f"{repo}/CHANGELOG.md", encoding="utf-8").read()
# what is left of a line once its links and the repository owner are taken out
prose = lambda line: re.sub(r"\]\(https?://[^)\s]*\)|https?://\S+|devswha|Mineru98|\[", "", line)
before, after = old.split("\n"), new.split("\n")
note = next(i for i, line in enumerate(after) if line.startswith("A `#N`"))
after = after[:note] + after[note + 3:]  # the added note: two lines and a blank one
print("lines: base", len(before), "now without the added note", len(after))
print("changed lines:", sum(a != b for a, b in zip(before, after)))
print("lines whose text outside links differs:", sum(prose(a) != prose(b) for a, b in zip(before, after)))
for name, pattern in [("#N references", r"#\d+"), ("@ credits", r"@[A-Za-z][\w-]*")]:
    print(f"{name}: base {len(re.findall(pattern, old))} now {len(re.findall(pattern, new))}")
print("devswha/ references left:", len(re.findall(r"(?i)devswha/", new)))
