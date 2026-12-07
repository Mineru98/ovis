## Why

The installer currently depends on upstream release infrastructure and its signing key. The fork needs to install its own signed releases while retaining explicitly requested private source builds.

## What changed

- Discover stable tags and download signed binaries from `Mineru98/ovis-releases`; retain explicit source installation against `Mineru98/ovis`.
- Reject missing binary releases without automatically installing source, rotate the pinned Ed25519 public key, and remove the GitHub star request.
- Update installer and updater links and cover the changed selection behavior.

## Scope

Release assets and public installer scripts are published separately after the version bump. This PR does not publish a release or push a tag. Related issue: #27.

## Verification

- Installer and updater tests, signing manifest tests, changelog tests, shell syntax and typecheck.
- Windows x64 execution was not available on this Linux ARM64 machine; follow-up: #33.
- The signing key generator's upstream-specific guidance is tracked separately in #35.
