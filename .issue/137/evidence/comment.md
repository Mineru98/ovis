## Summary

Below 769px, an open pane now shows the selected PC's CPU, memory and fullest disk on one 26px line right under the header. It follows the existing setting, renamed **Show PC load**. The line is part of the header's own surface, so the glass header over the chat still works, and a PC with no load to report leaves no gap.

## Before / After

| Before | After |
| --- | --- |
| ![Phone chat at 390px - before](https://raw.githubusercontent.com/Mineru98/ovis/main/.issue/137/evidence/before/phone-390-chat.webp) | ![Phone chat at 390px - after](https://raw.githubusercontent.com/Mineru98/ovis/main/.issue/137/evidence/after/phone-390-chat.webp) |
| ![Phone terminal at 390px - before](https://raw.githubusercontent.com/Mineru98/ovis/main/.issue/137/evidence/before/phone-390-terminal.webp) | ![Phone terminal at 390px - after](https://raw.githubusercontent.com/Mineru98/ovis/main/.issue/137/evidence/after/phone-390-terminal.webp) |

<details>
<summary>320px phone and the desktop status bar</summary>

| Before | After |
| --- | --- |
| ![Phone chat at 320px - before](https://raw.githubusercontent.com/Mineru98/ovis/main/.issue/137/evidence/before/phone-320-chat.webp) | ![Phone chat at 320px - after](https://raw.githubusercontent.com/Mineru98/ovis/main/.issue/137/evidence/after/phone-320-chat.webp) |
| ![Desktop at 1280px - before](https://raw.githubusercontent.com/Mineru98/ovis/main/.issue/137/evidence/before/desktop-1280.webp) | ![Desktop at 1280px - after](https://raw.githubusercontent.com/Mineru98/ovis/main/.issue/137/evidence/after/desktop-1280.webp) |

</details>

Red boxes mark the changed area. In the "before" phone shots there is no element to box, so the box marks the place where the line goes. The desktop status bar is unchanged; its figures are live demo values. All shots come from the demo.

## Acceptance

- [x] The three figures show at 390px and 320px with no overflow, in Chat and Terminal.
- [x] Turning the setting off hides them and stops the polling.
- [x] A PC that cannot report its load shows nothing, with no empty gap.
- [x] The desktop status bar looks and behaves as before.

## Behaviour to know about

- **One exception to "always visible" (maintainer's decision):** while a prompt card is open in Chat and the screen is at most 500px tall, or the on-screen keyboard is up, the line folds. Otherwise, at the largest chat text, an option's centre sat behind the card's Confirm row.
- Once a PC has answered, the line keeps its room while the PC is asked again, so returning from the inbox list does not resize the terminal. Figures over a minute old are blanked.
- On a fresh page load, the line appears with the first answer, so the terminal's height changes once.

## Changed files

- `src/App.tsx`, `src/components/MachineStats.tsx`, `src/styles.css` — the line, the setting's words and the header's height
- `src/lib/system.ts` — remembers a PC's last answer for the phone line
- `src/components/Droplet.tsx` — the alert card follows the taller header
- `src/lib/i18n/machines.{ko,ja,zh}.ts` — strings
- `scripts/pc-load-demo-regression.ts`, `scripts/header-context-demo-regression.ts`, `scripts/mobile-tabs-regression.ts` — browser checks
- `DESIGN.md`, `docs/guide.md`, `changelog.d/phone-pc-load.md` — docs

## Verification

- `bun run check fast`: typecheck and build pass; unit tests 27,507 pass, 0 fail, 299 skipped. Run before the last commit, which changes one browser check only; typecheck and `scripts/conventions.test.ts` were run again on it.
- CI browser lane, run locally: 212 scripts passed, 19 failed twice, and `terminal-touch-burst-history-regression` passed on its second try (not compared with the base).
- The 19 were run again on the base commit and on this change, with the shell built and a shorter temporary path. 5 pass on both and 14 fail on both, so no script fails only with this change.
- `ui-regression` is one of the 14: it still expects the old 20,000-character message limit. With only that number updated in a temporary copy, it passes to the end, phone section included.
- Code review (`issue-review`): reviewed, critical 0 / high 0 / medium 0 / low 1. Two earlier rounds found one low and one medium issue; both are fixed.

## Remaining

- Low, test only: `scripts/header-lens-switch-regression.ts` measures the bar with the load line included, so its "stays inside the bar" checks are 26px looser on phones. It still passes.
- Not from this change: some browser checks are out of date (`ui-regression` and `composer-draft-demo-regression` with the message limit). Others need a relay app or `ffmpeg`, which this PC does not have.
- Touch screens from 769px up have no status bar and still show no load. That is outside this issue.
