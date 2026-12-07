## Follow-up: remote helper download and installer

- Remote helper download, checked with this branch's `server/remote-bundle.ts` and no `OVIS_BUNDLE_MANIFEST`: the
  manifest at `Mineru98/ovis-releases` `remote-v57` answers 200 without a login, and the `linux-arm64` (97,099,707 bytes)
  and `darwin-arm64` (85,048,190 bytes) bundles download and pass the sha256 check. Raw output:
  [bundle-download-after](https://github.com/Mineru98/ovis/blob/main/.issue/23/evidence/after/bundle-download-after.txt).
- Not run: the full "add a remote PC" flow from the MacMini. It would need this branch running in the MacMini's live
  Ovis, which has open herdr sessions; the download and verification step above is the part that changed.
- `install.sh` and `install.ps1` are not published: they use `devswha/ovis` for the source clone, `herdr plugin install`,
  server releases and the star request, and `ovis-releases` has none of those. Split out as #27. Until then the
  installer address in `server/pc-install.ts` points at a file that does not exist yet, so installing Ovis itself on a
  PC over SSH fails at the download step (the remote helper bundle above is unaffected).
