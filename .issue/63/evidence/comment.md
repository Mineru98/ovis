## Summary

The demo header's GitHub link now opens the public `https://github.com/Mineru98/ovis-releases`. It pointed at the private source repository, which answers 404 without access. The install link and the demo are unchanged.

## Before and after

The header looks the same. Only the destination of the boxed link changed.

| Before | After |
| --- | --- |
| ![Demo header, desktop, before](https://github.com/user-attachments/assets/9e45c2a0-9cee-487c-a700-be9ce194c661) | ![Demo header, desktop, after](https://github.com/user-attachments/assets/411e497a-ebe4-4de5-87ff-b792ea96054a) |
| ![Demo header, phone, before](https://github.com/user-attachments/assets/24e4bc52-d1a3-4265-8cae-080e50fe4dc4) | ![Demo header, phone, after](https://github.com/user-attachments/assets/10c07530-e093-4f9f-a862-44598fb2117c) |

Status of each header link, requested from the built demo without credentials:

| Link | Before | After |
| --- | --- | --- |
| Install it for real | 200 `ovis-releases#readme` | 200 `ovis-releases#readme` |
| GitHub | **404** `ovis` | **200** `ovis-releases` |

## Changed files

- `site/demo/index.html`: the header's GitHub `href`.
- `src/lib/demo.test.ts`: checks the label and destination of both header links.
- `changelog.d/demo-github-link.md`: a Fixed entry.

## Verification

- The new test failed on the old link and passes with the fix.
- `bun run check fast`: unit tests 27385 passed, 0 failed, 291 skipped. Typecheck and build passed. Workflow syntax was skipped on this ARM64 machine.
- Independent code review of `151ad3d3b`: no findings.
- Independent UI verification of the built demo: passed. It tried widths from 240 to 1920 pixels, keyboard, tap and middle-click, and `scripts/verify-ui.ts` passed 4/4 cells.

## Remaining work

These existed before this change and are outside this issue.

- The app inside the demo still links to the private repository, for example Settings > About (`src/components/SettingsAboutPage.tsx:152`).
- The `ovis-releases` README has a title and one line, and no install steps, although "Install it for real" lands there.
- The built demo requests `/icons/icon-192.png` from the site root and gets 404. `scripts/build-site.ts` rewrites only double-quoted `"/icons/` paths, and the minified bundle uses backticks.
