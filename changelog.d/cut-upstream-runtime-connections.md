### Changed
- Remote PC helpers, the PTY host and the installers are downloaded from the public
  `Mineru98/ovis-releases` repository, and the installer an SSH install runs comes from there too.
- The relay and the account service are off until the PC names one (`OVIS_RELAY_URL`,
  `OVIS_ACCOUNT_SERVICE_URL`): with none, the relay opens no link and only the direct connections on
  this PC's own networks stay on, and a typed code is looked up only at a relay the PC names.

### Removed
- The server no longer sends anonymous telemetry: no receiver is built in.
