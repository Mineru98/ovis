## Summary

Antigravity usage now treats the epoch reset as unset, uses `id_token_email` when needed, distinguishes file and keychain sign-ins, and uses agy's default data directory on Linux. Agent authentication-mode detection follows the same directory rule.

## Verification

- Before the change, `bun test server/usage.test.ts` passed 195 existing tests. New isolated regression cases reproduced the reported errors.
- After the change, `bun test server/usage.test.ts server/agent-catalog-detect.test.ts server/agent-catalog-routes.test.ts` passed 253 tests, skipped one, and failed none. The tests use fake credentials and CLI responses.
- `bun run typecheck` passed. The independent review of the final code reported no findings.
- This is a backend correctness change. Screenshots and performance measurements are not applicable.

## Remaining issues

- None identified in this scope.
