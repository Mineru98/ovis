## Summary

Repository links inside the demo app now open https://github.com/Mineru98/ovis-releases. The source repository is private, so they answered 404 to a visitor. The installed app keeps its links.

`ExternalLink` rewrites source-repository addresses in a demo build, so one place covers Settings → About, the theme file format, changelog and help links. The About label follows the destination.

## Verification

- A signed-out request answered 404 for the old About and theme-format addresses and 200 for the releases repository. Clicking the About link in the built demo landed on the releases repository.
- The new unit test and both browser checks failed on the old code and pass on `e0f984d8c`.
- `bun run check fast` passed on `e0f984d8c`. The runner skips workflow syntax.
- `settings-pages-demo-regression.ts` fails at "Chat fits a 320px phone (en)" on `origin/main` too. With that one assertion skipped locally, every case passed.
- A separate review of 5 files found no blocking issue.

## Remaining issues

- Help links such as "File format" land on the releases front page, which has no documentation.
- A source-repository address that a visitor types into chat or the terminal is not rewritten. No demo content contains one.
- The 320px Chat settings failure already on `main` is not fixed here.
