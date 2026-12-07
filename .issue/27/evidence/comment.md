## Summary

Install signed server releases from the fork's public release repository while retaining explicit source installs from the private repository. Missing releases no longer trigger an automatic source install. The pinned public key and installer links are updated, and the star prompt is removed.

## Verification

- Installer tests: 211 passed after the review fixes.
- Updater tests passed in the combined run; one concurrent installer join test failed there and passed in the subsequent installer-only run.
- Signing manifest and changelog tests: 39 passed. Typecheck and `sh -n install.sh` passed.
- No UI screenshot applies to installer and release selection behavior.

## Remaining work

- Windows x64 execution is tracked in #33.
- Correct the upstream key-generation guidance in #35.
- Release assets and installers must be published separately after the version bump.
