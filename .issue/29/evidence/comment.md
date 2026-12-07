## Summary

Expired Antigravity sign-ins now read quota through agy, with bounded execution and credential checks before and after the command. The CLI may renew its own access token; Ovis does not refresh it.

## Verification

- Before: the new expired-token tests failed because the service returned `expired` without starting the CLI.
- After: `bun test server/usage.test.ts` passed 195 tests, including a real 22-second timeout, four windows through `GET /api/usage`, token renewal, credential replacement, and API-key mode changes. All credentials and CLI responses were faked.
- `bun run typecheck` passed at the final code commit.
- Independent code review: no unresolved findings at the final code commit.
- `bun run check fast` was invalidated because the source changed during its run; it also reported two failures outside this change: missing `app/web` in `src/lib/i18n.test.ts` and an extra error frame in `server/account/device-journal.test.ts`.

## Follow-up

The remaining observations from #29 are tracked in #30. When a custom Antigravity data directory differs from the CLI's default directory, the expired-token fallback refuses to attribute CLI results because agy may ignore that setting.
