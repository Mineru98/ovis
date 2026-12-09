## Summary

The note under the two migration commands in **Settings → About** now matches `INSTALL.md`. It says the old plugin is removed and Ovis restarts if the old server stops, and that otherwise the old plugin stays and `herdr plugin log list` says what to run.

The restart is conditional too. When the old server does not stop, the new plugin's `start` finds it answering and reports "already running", so nothing restarts.

## Before and after

The red box marks the note.

| Before | After |
| --- | --- |
| ![Note before the change, desktop, English](https://github.com/user-attachments/assets/c88274ab-7ec5-4791-a95c-7a03019c445b) | ![Note after the change, desktop, English](https://github.com/user-attachments/assets/e912d891-c543-4fc9-aecd-78656bc6b32d) |

<details>
<summary>Phone, and Korean</summary>

| Before | After |
| --- | --- |
| ![Note before the change, phone, English](https://github.com/user-attachments/assets/2d796b87-4795-4fae-a5aa-cb2dc90461fa) | ![Note after the change, phone, English](https://github.com/user-attachments/assets/66b8e3bd-0587-4fd1-80b8-e8677bf51562) |
| ![Note before the change, desktop, Korean](https://github.com/user-attachments/assets/8d9e39ff-f993-4cf7-a1c8-caa3a74d009f) | ![Note after the change, desktop, Korean](https://github.com/user-attachments/assets/7bda6704-8e7c-477f-b20a-16beb32bfc21) |
| ![Note before the change, phone, Korean](https://github.com/user-attachments/assets/f3d3145c-73a1-4d0d-9f77-3def99bb9faa) | ![Note after the change, phone, Korean](https://github.com/user-attachments/assets/1b016474-2377-4dc1-8c71-6ae37ab9cecb) |

</details>

The screenshots come from the demo app, with `legacy_plugin` added to its `/api/updates` answer.

## Verification

At `5dfca13cb`:

- `bun run check fast`: 27421 pass, 0 fail, 299 skip.
- The new test in `UpdateControls.test.tsx` fails on the old copy and passes on the new one.
- The note has no horizontal overflow at 1280, 390 and 320 px in English and Korean, and at 390 and 320 px in Japanese and Chinese.
- A separate UI verifier ran the 65 matched browser scripts: 59 passed. The 6 failures:
  - 5 fail the same way on `origin/main`: `settings-pages-demo-regression`, `diff-line-notes-demo-regression`, `relay-shell-browser-qa`, `add-pc-more-relay-regression`, `ui-access-regression`.
  - `ui-regression.ts:1404` did not reproduce, because that script stops earlier on `origin/main`. From the code, the likely cause is that it assumes a 20,000-character limit while the default is 200,000. A failing script skips its later checks.
- `verify-ui.ts`: all four cells pass.
- Code review by a separate agent: 0 critical, 0 high, 0 medium, 1 low.
- Not run: `bun run check integration`, a real old-id migration, macOS, Windows.

## Remaining issues

- If the old server stops but `herdr plugin uninstall` then fails, the old plugin also stays (`scripts/plugin-move.ts`), and the note does not mention that case. `INSTALL.md` leaves it out too.
