### Changed
- A PC that names no relay (`OVIS_RELAY_URL` unset) is offered none: the setup guide's **Connect
  your phone** shows **Same Wi-Fi** and **Tailscale** only, with no **Get the app** step. A relay
  switch left on there now starts nothing when the server starts, so no direct connections open
  either; naming a relay again turns it back on.
- The demo shows a PC with no relay named, and its **Install it for real** link opens this fork's
  releases.

### Removed
- The page's link preview no longer names an image on ovis.sh.
