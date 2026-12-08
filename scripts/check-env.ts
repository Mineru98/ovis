export function withoutHerdr(env: Record<string, string | undefined>): Record<string, string | undefined> {
  return Object.fromEntries(Object.entries(env).filter(([name]) => !name.startsWith("HERDR_") && !name.startsWith("HC_")));
}
