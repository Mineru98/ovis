## Summary

A remote PC still running an older bundle (remote-v57) answers `GET /api/pane/model` with 404 `not_found` "unknown endpoint". The model pill now treats that answer like `no_model_control`: no warning, no error text, the model and level drawn as plain words. Local panes are unchanged.

## Before / after

| Before | After |
| --- | --- |
| ![Model pill with a 404 not_found answer - before](https://github.com/user-attachments/assets/1bfae594-c2b0-4e1d-8a42-a33575056ef9) | ![Model pill with a 404 not_found answer - after](https://github.com/user-attachments/assets/101a93bb-ae93-413c-affd-890a8dc02e94) |

The red boxes mark the model pill (and, before, the panel it opened). Captured in the demo (isolated, loopback) at 1440x900, light theme, Korean, with `/api/pane/model` answering 404 `{"code":"not_found","message":"unknown endpoint /api/pane/model"}`.

## Changed files

- `src/components/ComposerModel.tsx`: a failed model read that `routeMissing()` matches (404 `not_found`) clears the lists and the trouble, as `no_model_control` does.
- `src/components/ComposerModel.test.tsx`: a test for the 404 `not_found` read; it fails without the fix.

## Verification

- `bun test src/components/ComposerModel.test.tsx`: 47 pass, 0 fail.
- `bun run typecheck`: passed.
- `bun run check fast`: generated files, typecheck and build passed. Unit tests: 27602 pass, 3 fail. `src/lib/i18n.test.ts` fails the same way on `origin/main` without this change; `scripts/install-ovis-command.test.ts` and `server/account/device-journal.test.ts` pass when run on their own.
- Code review (separate reviewer): 0 findings.

## Remaining

- `REMOTE_BUNDLE_VERSION` was not bumped. Remote bundles are downloaded from the upstream `devswha/ovis` releases (`server/remote-bundle.ts`), so a bump in this fork would point at a bundle that does not exist. Remote PCs get the model list once a bundle with the route is published there.
