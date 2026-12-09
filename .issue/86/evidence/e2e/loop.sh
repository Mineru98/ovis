#!/bin/sh
# Runs approval-click.ts N times (default 10) from the repository root, each run in its own folder under $1.
# Usage: sh .issue/86/evidence/e2e/loop.sh <out-dir> [runs]
out=$1; runs=${2:-10}
mkdir -p "$out"
pass=0; fail=0
for n in $(seq 1 "$runs"); do
  dir="$out/run-$n"
  if TMPDIR=/var/tmp/ovis-ui UI_EVIDENCE_DIR="$dir" bun .issue/86/evidence/e2e/approval-click.ts > "$dir.out" 2>&1; then pass=$((pass+1)); echo "run $n PASS"
  else fail=$((fail+1)); echo "run $n FAIL: $(grep -m1 -o 'FAIL issue #86: [^\n]*' "$dir.out" | head -c 300)"; fi
done
echo "pass $pass fail $fail of $runs"
