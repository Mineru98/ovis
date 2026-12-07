## Summary

Old v0.5.4 and v0.5.9 installer shells now have tests proving that they reject releases signed by the current key and preserve an existing installation. The current-shell keeper and launcher success tests remain in place. Signature verification was not changed.

## Verification

- Before: 68 passed, 4 failed in the two installer test files.
- After: 70 passed, 0 failed in the same files.
- `bun run check fast`: typecheck, build, and generated-file checks passed; 27,627 unit tests passed, two failed, and 293 skipped. The device journal test passed in isolation; the i18n test still failed because `app/web` is absent. Neither test file changed in #40. A pre-#40 full-check baseline was not run.
- OCR excluded both test files under its default path rules; review was skipped.

PR: https://github.com/Mineru98/ovis/pull/43
