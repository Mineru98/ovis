## Summary

Verified a Linux x64 remote helper installation and connection from the running MacMini Ovis. The Ubuntu host previously had an older helper, which was moved out of the normal discovery path with approval and restored after the test. This was not a factory-fresh PC.

## Evidence

- After the old runtime was moved aside, the normal `remote-v*` discovery paths contained no executable helper. The target reported Linux `x86_64`.
- The existing MacMini Ubuntu registration's setup job offered a private web bridge bundle and loopback bridge, then reported `connected`. The installed runtime and live managed bridge reported remote bundle version 61.
- The public [version 61 manifest](https://github.com/Mineru98/ovis-releases/releases/download/remote-v61/manifest.json) names the Linux x64 release asset and SHA-256 `0127c15a1e03b71ae5849279ac6b5c53c002b5cc25e804ad3b08d61e215eadd0`. The pre-existing MacMini cache archive independently matched that hash. A separate download from the workstation returned HTTP 200 and matched the same hash.
- The separate download was not the installation. The setup API did not expose the asset HTTP request or checksum-success events, and the matching cache already existed. The installation may have reused the cache; a new release download by MacMini was not observed.
- After the test, the older runtime was restored. The Ubuntu Ovis service is active and its bridge reports `managed_remote=false`. Both MacMini and MacBook Ovis report the Ubuntu host enabled and connected. Service stops and test-bridge termination were approved. No existing herdr pane was sent input or closed. The newly installed version 61 helper remains on the target.

## Verification

The setup job and machine states were queried on the running Ovis instances. Platform, helper paths, bridge ownership and service state were checked on Ubuntu. The checksum was computed independently on the MacMini cache and on the separate release download. This was one installation, not a performance benchmark. Screenshots and performance comparisons do not apply to this backend verification. Code review was skipped because there were no code changes.

## Remaining issues

The setup's asset request and internal checksum success were not directly logged. The Ubuntu host had a previous helper, and the separate GitHub download does not demonstrate that MacMini downloaded it during setup.
