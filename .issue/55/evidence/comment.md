## Summary

Built the 0.5.15 server release and remote bundles without Windows assets. The signed server manifest and locally assembled remote manifest name the Linux and macOS platforms only. No release or tag was published.

## Verification

- The server release manifest signature and every server, client, and PTY file passed `build-server.ts verify --expect-version 0.5.15`.
- Four remote bundles were built from the checked PTY binaries. The local guard accepted their manifest and the first byte of each archive. Its URLs describe the intended release and are not published downloads.
- `bun scripts/release-guards.ts --release 0.5.15` failed because `remote-v59` is not published. Creating the tag and publishing were outside this request.
- Related tests: 270 passed; after the final changes, 83 relevant tests and typecheck passed.
- This is a release build change, not a UI change, so screenshots do not apply. The manifests and guard output are in the evidence directory.

## Remaining issues

- If the v0.5.14 plugin installer reads the new four-platform server manifest, it rejects it on Linux and macOS. A test against the actual v0.5.14 reader reproduces this. A normal v0.5.14 checkout requests its own version; the Unix shell installer uses a different path.
- Do not include the optional launcher companion in this release: its existing format requires a Windows launcher. Unix installations fall back to the Bun launcher when it is absent.
