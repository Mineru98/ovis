### Changed
- The herdr plugin id is now `mineru98.ovis`. An install under `devswha.ovis` or
  `devswha.herdr-web-ui` moves by itself on the new plugin's next start (or by running the installer
  again): the old server is stopped, its settings and token are copied, and the old plugin is
  uninstalled. Windows does not move by itself.

### Fixed
- A plugin's compiled server no longer says to run `herdr plugin update`, which herdr does not have:
  it says to run `herdr plugin install Mineru98/ovis` and restart Ovis.
