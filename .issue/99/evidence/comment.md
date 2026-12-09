## Summary

On a 320px phone the "Message length limit" stepper on Settings > Chat ran past its card, so the "Raise the message length limit" button was clipped. The row now stacks on a phone, and the stepper stays inside its row at every interface font size.

## Before and after

| Before | After |
| --- | --- |
| ![Settings Chat at 320px, before: the stepper runs past the card](https://github.com/user-attachments/assets/51fc2356-4cf2-4f48-ac7b-5b147c6a7d41) | ![Settings Chat at 320px, after: the stepper sits inside the card](https://github.com/user-attachments/assets/471ebcd8-5196-4a14-bde0-d6dbc04ae1ac) |

The red box marks the stepper. Before, it ends at x=312 while the card ends at x=299, and the row's name is squeezed to nothing beside it. After, it spans x=42.9 to x=282 inside the card, under the row's name.

## Changed files

- `src/components/SettingsChatPage.tsx` - the Message length limit row is `wide`, so a phone stacks its name above the stepper (the same rule DESIGN.md describes for a stacked stepper).
- `src/components/SettingsControls.css` - on a touch screen the unit of words beside the number keeps the row's size (the number stays at `--fs-input`), and a stacked stepper never runs past its row: the unit gives way, the number and the buttons keep their room.
- `changelog.d/settings-chat-320px-overflow.md` - changelog fragment.

## Verification

- `bun scripts/settings-pages-demo-regression.ts` passes, including the 320px checks (en, ko, ja, zh) that did not run before.
- `bun run check fast` passes (generated types, generated themes, typecheck, build, 27426 unit tests).
- Measured on the demo at 320px and 390px, en and zh, with the interface font size at the default, 16, 18 and 20px: the stepper stays inside the row's content box (x=38 to x=282 at 320px) every time.
- Code review by a separate agent on the final commit: no critical, high or medium findings.

## Remaining issues

- The unit's word ("characters") is cut without an ellipsis when the interface font size is 16px or more at 320px in English. It is `aria-hidden`; the full text stays in the hidden `output`. Cosmetic.
- `scripts/settings-pages-demo-regression.ts` checks the fit at the default interface font size only. A raised font size is not covered by a test.
