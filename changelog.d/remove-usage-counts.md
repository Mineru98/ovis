### Removed
- Anonymous usage counts (telemetry) are gone: this fork has no receiver for them. The app no longer
  shows the notice or the **Settings → About → Anonymous usage counts** switch, the server counts and
  sends nothing and no longer answers `/api/telemetry`, and `OVIS_TELEMETRY` is no longer read. A
  `telemetry.json` left in the state folder is unused and safe to delete.
