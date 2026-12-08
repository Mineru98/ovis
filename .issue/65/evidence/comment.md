## Summary

The setup guide now keeps the connection tab you picked when the relay status arrives after a failed read. The cause was `<PhonePath key={String(named)}>`: the successful retry changed the key, React remounted the step, and the pick, the open panels and the pairing code on screen were dropped. `useRelay.ts` needed no change.

## Before and after

Disposable demo, light theme, `/api/relay` stubbed to fail once, Tailscale picked, then the retry succeeds. The red box marks the tabs.

| 1280x720 | Before | After |
| --- | --- | --- |
| Picked while the read fails | ![Desktop before: Tailscale picked](https://github.com/user-attachments/assets/b7584752-a90f-4f98-8963-2366064d88e0) | ![Desktop after: Tailscale picked](https://github.com/user-attachments/assets/d90ae266-759e-47bb-844a-d94ebdc40abb) |
| After the retry succeeds | ![Desktop before: selection jumped to Anywhere](https://github.com/user-attachments/assets/43e29112-1da9-4422-a5b0-0ed67fe80f2b) | ![Desktop after: Tailscale still picked](https://github.com/user-attachments/assets/f0d9008c-583f-4bfd-a5fc-d9f0a6409141) |

<details>
<summary>390x844 phone</summary>

| 390x844 | Before | After |
| --- | --- | --- |
| Picked while the read fails | ![Phone before: Tailscale picked](https://github.com/user-attachments/assets/50a420f6-3a5b-4942-a176-1175e001e0f4) | ![Phone after: Tailscale picked](https://github.com/user-attachments/assets/1efb99b5-e8bc-4744-af85-e3e5343a93fa) |
| After the retry succeeds | ![Phone before: selection jumped to Anywhere](https://github.com/user-attachments/assets/6e496602-320b-425b-98ab-3e64806d9526) | ![Phone after: Tailscale still picked](https://github.com/user-attachments/assets/42e46b25-e85d-483a-9ceb-65dce04022ff) |

</details>

## Changed files

- `src/components/SetupGuide.tsx`: keep only the user's own pick and derive the shown tab from the tabs offered.
- `scripts/setup-dialog-demo-regression.ts`: failure, selection, later success.
- `DESIGN.md`, `changelog.d/setup-guide-tab-retry.md`.

## Verification

- `bun scripts/setup-dialog-demo-regression.ts`: the new block failed on the old code (`AnywhereRecommended` instead of `Tailscale`) and all 25 PASS lines print with the fix.
- `bun run check fast`: 27384 unit tests pass, 0 fail, 291 skipped. Typecheck and build pass.
- A separate UI verifier ran the 4-cell demo matrix and its own probes at b964c1b19: PASS. The one later product edit removed a filter with no visible effect.
- Code review (`ocr` delegation, separate agent): 0 critical, 0 high, 0 medium, 1 low.
- `bun scripts/browser-checks.ts --limit 0 --run`: 56 of 63 scripts passed. The 7 failures also happen without this change. Six fail with the same error on a plain copy of `main`. `ui-regression.ts` fails at line 1404 both with and without the change in the same worktree. That run started before the last two small edits on this branch. Of its 63 scripts, only the setup dialog one and `ui-regression.ts` were rerun on the final head.

## Remaining

- Using the default Same Wi-Fi panel without pressing its tab is not a pick, so a successful retry still moves to Anywhere (low review finding, same as before).
- With nothing picked, a Wi-Fi code on screen is dropped when the default moves. Going back offers **New code**.
- On a phone, tapping the already selected tab now scrolls its panel into view.
- The seven failing browser scripts are not addressed here. Three of them stop at `OVIS_RELAY_APP_URL` not being set.
