## Summary

Repository links inside the demo app now open https://github.com/Mineru98/ovis-releases. The source repository is private, so they answered 404 to a visitor. The installed app keeps its links.

`ExternalLink` rewrites source-repository addresses in a demo build, so one place covers Settings → About, the theme file format, changelog and help links. The About label follows the destination.

## Before and after

Captured from the disposable demo app. The red box marks the changed link.

| Before | After |
| --- | --- |
| ![Desktop Settings About before, linking Mineru98/ovis](https://github.com/user-attachments/assets/232bc04a-8648-4e82-8451-ef53afa8128d) | ![Desktop Settings About after, linking Mineru98/ovis-releases](https://github.com/user-attachments/assets/4a1c4896-447c-4d1a-a0d8-85ab62cc7503) |
| ![Phone Settings About before, linking Mineru98/ovis](https://github.com/user-attachments/assets/936b8a15-6058-45e7-86ec-e9fd1c4c12ba) | ![Phone Settings About after, linking Mineru98/ovis-releases](https://github.com/user-attachments/assets/8c288d1d-c8fc-4002-95c0-121b230f4785) |

## Verification

- A signed-out request answered 404 for the old About and theme-format addresses and 200 for the releases repository. Clicking the About link in the built demo landed on the releases repository.
- The new unit test and both browser checks failed on the old code and pass on `e0f984d8c`.
- `bun run check fast` passed on `e0f984d8c`. The runner skips workflow syntax.
- `settings-pages-demo-regression.ts` fails at "Chat fits a 320px phone (en)" on `origin/main` too. With that one assertion skipped locally, every case passed.
- A separate review of 5 files found no blocking issue.
- A separate UI verifier passed the built demo from 320px to 1280px. The same build without the demo marker kept the source links.

## Remaining issues

- Help links such as "File format" land on the releases front page, which has no documentation.
- Read from the code and not run: terminal links, and agent-reply links with "Reuse tab for external links" on, go through `openExternal`, which keeps the address as written. No demo content has a source-repository link.
- The 320px Chat settings failure already on `main` is not fixed here.
