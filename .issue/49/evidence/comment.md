## Summary

Verified a fresh Darwin arm64 helper installation from MacMini Ovis using the user-approved macOS alternative. The original Ubuntu-specific acceptance criterion remains unverified and is tracked in [#58](https://github.com/Mineru98/ovis/issues/58) for version 0.5.17.

## Evidence

- The setup required installation of the private web bridge bundle. After approval it reported `install_bundle` for `darwin-arm64`, then `start_bridge`, then `connected`.
- The public [remote-v59 manifest](https://github.com/Mineru98/ovis-releases/releases/download/remote-v59/manifest.json) names the Darwin arm64 release asset and SHA-256 `8213ecd13f7969388e30e1e0f48007dd2e8abbfe20e8f5877fca3f6edc5d0ca2`. The new MacMini cache archive independently hashed to the same value.
- The asset URL is inferred from the manifest, live server source selection, absent override and platform-local manifest, and the newly created cache archive. The API did not log the actual asset request or checksum-success events. The installed code checks the bundle before caching and again after upload; `connected` is consistent with those checks succeeding.
- Before setup, the MacBook had no executable helper bundle in the checked paths; its own Ovis was already running. Its service was stopped with permission for the test and restored afterward. The original service reported running, health returned HTTP 200, and its existing MacMini PC registration reconnected. The test-only registration was removed.

## Remaining

- A fresh Ubuntu installation has not been tested. The Darwin result cannot establish Ubuntu behavior.
- Direct observation of the asset HTTP request and internal checksum success was not available in the setup API output.

No UI screenshot or performance comparison applies to this API-based verification. The recorded result is a single installation, not a benchmark.
