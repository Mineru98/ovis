## Summary

Corrected the key generation guidance to keep the private signing key outside the repository and never upload it. The command no longer suggests deleting the local key file.

## Before and after

- Before: the command instructed the owner to upload the private key to an upstream GitHub environment and delete the local file.
- After: the command instructs the owner to keep the key securely outside the repository and never upload it.
- Sanitized CLI output is recorded in `evidence/before/keygen.txt` and `evidence/after/keygen.txt`. No private or public key is recorded.
- Screenshots and performance measurements do not apply to this CLI text change.

## Changed files

- `scripts/build-server.ts`
- `scripts/server-manifest.test.ts`

## Verification

- `bun test scripts/server-manifest.test.ts`: 27 passed.
- Ran `bun scripts/build-server.ts keygen <temporary-directory>` before and after the change.
- Independent review: no findings.

## Remaining issues

- #44 tracks the separate outdated missing-key error and signing guidance for version 0.5.16.
