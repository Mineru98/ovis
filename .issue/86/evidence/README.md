# Issue #86 evidence: an Approve click dropped without a sign

Script: [`e2e/approval-click.ts`](e2e/approval-click.ts), issue #70's account-approval run on isolated fixtures
(temporary state, an in-process relay, the herdr test session, the fake account service), without #70's boundary checks.
T's page records on the page clock when the prompt arrives, every press and click on it and every
`POST /api/relay/pairing`. After Approve the run waits 5 s for T's list to empty, and fails with `MISSED` when it does not.
Every run keeps its own folder.

```sh
bun run build
TMPDIR=/var/tmp/ovis-ui UI_EVIDENCE_DIR=<dir> bun .issue/86/evidence/e2e/approval-click.ts   # the normal run
ISSUE86_PRESS_EARLY=1 ...   # Approve is clicked as soon as Playwright counts it ready
ISSUE86_SHOT=1 ...          # only a capture of T's prompt as it arrives, a box around Approve
sh .issue/86/evidence/e2e/loop.sh <dir> 10                                                   # 10 normal runs
```

`before/` is `c9c394887` (origin/main), `after/` is the fix `e0b21716e`. Times are from the prompt taking the focus
on arrival to the Approve `pointerdown`.

| Run | Before | After |
|---|---|---|
| 10 normal runs (`loop/`) | 6 pass, 4 MISSED. MISSED at 447, 485, 485, 471 ms; passes at 548 to 618 ms | 10 pass, 536 to 803 ms |
| Early press (`early-press*/`) | MISSED at 348, 144, 449 ms; one pass at 561 ms | 3 pass at 562, 594, 562 ms |
| Approve as the prompt arrives (`arrival/`) | `aria-disabled` none, looks ready | `aria-disabled="true"`, dimmed |

Every MISSED click landed under 500 ms after the prompt arrived, and every click after it reached T's server. In
each MISSED trace the button was enabled, the `click` fired with `detail 1`, and no `POST /api/relay/pairing` followed:
`approve()` in `src/components/RelayPairingPrompt.tsx` returned on its pointer guard (`APPROVE_POINTER_GUARD_MS`, 500 ms).
After the fix Playwright waits for Approve to drop `aria-disabled` before it clicks, so the click is never early.

The step screenshots of passing runs were removed to keep the evidence small. Their logs (`run-*.out`,
`issue86-e2e.log`) are kept. Every failing run keeps its T and device screenshots.
