## Summary

Account PC registration can open a local-only approval window without a hosted app URL. Hosted pairing links still require an explicitly configured app. No default relay or app was added.

## Verification

- The isolated regression test on the base commit returned `relay_app_missing` and failed both new scenarios. The same scenarios passed on the implementation commit. Raw output is in `before/relay-regression.log` and `after/relay-regression.log`.
- The existing missing-app hosted-link contract passed before and after the change. Raw output is in `before/relay-contract.txt` and `after/relay-contract.txt`.
- `bun run check fast` passed. Workflow syntax was skipped by the runner; CI checks it separately.
- Independent code review covered seven files and found no issues. Independent security review found no change-related vulnerability.
- The account registration browser regression passed all 12 cases on both base and changed code after supplying the fixture account-service configuration and an isolated test herdr. Its hosted-shell fixture does not prove the no-hosted-app path. The demo's desktop and phone dark/light checks passed.

## Remaining issues

- The browser suite was stopped after 12 passes, 7 failures and one interrupted script; 126 scripts were not run. The initial copy lacked the PTY sidecar and some fixture settings. Follow-up comparisons passed for account registration, relay join, relay shell, pending pane switching and UI contexts. The UI contexts test passed on both commits after rebuilding the changed commit with the matching revision. Other follow-up comparisons used a changed-code bundle whose recorded revision did not match its commit. A revision-matched rerun of `ui-regression` timed out at the same composer hint on both commits; its underlying cause is unknown.
- The second `bun run check fast` had successful build, typecheck and unit-test steps, but the runner invalidated the overall result because this evidence report changed during the run. The earlier fast run passed.
- Existing dependency audit advisories were reported for `dompurify`; reachability was not assessed and dependencies were not changed.
