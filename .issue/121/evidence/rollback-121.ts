// Evidence for #121: what a rollback to 0.5.20 sees after the saved prompts move, and what an old tab's write gets.
// Usage: OVIS_ROOT=<absolute checkout> OLD_ROOT=<absolute 0.5.20 server+shared> bun rollback-121.ts <out file> <before|after>
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";

const root = process.env["OVIS_ROOT"] ?? "";
const old = process.env["OLD_ROOT"] ?? "";
const [out, mode] = process.argv.slice(2);
if (!isAbsolute(root) || !isAbsolute(old) || !out || (mode !== "before" && mode !== "after")) {
  console.error("OVIS_ROOT and OLD_ROOT must be absolute; args: <out> <before|after>");
  process.exit(2);
}
const head = Bun.spawnSync(["git", "-C", root, "rev-parse", "HEAD", "HEAD^{tree}"]).stdout.toString().trim().split("\n");
const dirty = Bun.spawnSync(["git", "-C", root, "status", "--porcelain", "--", "server", "shared", "src"]).stdout.toString().trim() !== "";

const savedModule = await import(join(root, "server/saved-prompts.ts"));
const { SavedPromptStore, migrateSavedPrompts } = savedModule;
const { PreferenceStore, handlePreferencesRequest } = await import(join(root, "server/preferences.ts"));
const { PreferenceStore: OldPreferenceStore } = await import(join(old, "server/preferences.ts"));

const dir = mkdtempSync(join(tmpdir(), "ovis-121-"));
const lines: string[] = [`# rollback-121 ${mode} — HEAD ${head[0]} tree ${head[1]}${dirty ? " (uncommitted changes)" : ""}`, `# old release: 0.5.20 (004eea48b)`, ""];
const row = (step: string, value: string) => lines.push(`${step.padEnd(58)} ${value}`);
const start = () => {
  const store = new SavedPromptStore(dir);
  migrateSavedPrompts(dir, store);
  const preferences = new PreferenceStore(dir);
  // as server/index.ts wires the copy for a release before #119, where this checkout has it (#121)
  if (typeof savedModule.keepLegacyPrompts === "function") {
    savedModule.keepLegacyPrompts(store, preferences);
    store.subscribe(() => savedModule.keepLegacyPrompts(store, preferences));
    preferences.subscribe(() => savedModule.noteLegacyPrompts(store, preferences));
  }
  return { store, preferences };
};
try {
  const listed = [
    { id: "p1", title: "Review", prompt: "Review this diff" },
    { id: "p2", title: "Summarize", prompt: "Summarize the log" },
    { id: "p3", title: "Plan", prompt: "Write a plan" },
  ];
  writeFileSync(join(dir, "preferences.json"), `${JSON.stringify({ revision: 4, settings: { theme: "dark", savedPrompts: listed } }, null, 2)}\n`);
  row("0.5.20 preferences.json before the upgrade: prompts", String(listed.length));

  const first = start();
  row("upgraded start: prompts in saved-prompts.json", String(first.store.list().length));
  first.store.put({ id: "p2", title: "Summarize (new)", prompt: "Summarize the log in 3 lines" }, first.store.prompt("p2").revision);
  row("upgraded release edits p2", "ok");

  const rolled = new OldPreferenceStore(dir);
  const seen = (rolled.get().settings.savedPrompts as unknown[] | undefined) ?? [];
  row("rollback to 0.5.20: prompts it reads from preferences.json", String(seen.length));
  const seenP2 = (seen as { id: string; title: string }[]).find((entry) => entry.id === "p2");
  row("rollback to 0.5.20: p2 title it reads", seenP2 ? JSON.stringify(seenP2.title) : "-");

  const edited = [
    ...(seen.length > 0 ? (seen as typeof listed) : listed).map((entry) => entry.id === "p1" ? { ...entry, title: "Review (rollback edit)" } : entry),
    { id: "p4", title: "Added during rollback", prompt: "New one" },
  ];
  rolled.set({ settings: { savedPrompts: edited } });
  row("0.5.20 edits p1 and adds p4", "ok");

  const again = start();
  row("re-upgrade: p1 title", JSON.stringify(again.store.prompt("p1")?.title ?? null));
  row("re-upgrade: p4 present", String(again.store.prompt("p4") !== null));
  row("re-upgrade: p2 title (edit made before the rollback)", JSON.stringify(again.store.prompt("p2")?.title ?? null));
  const kept = JSON.parse(readFileSync(join(dir, "preferences.json"), "utf8"));
  row("re-upgrade: preferences.json still holds savedPrompts", String(Array.isArray(kept.settings?.savedPrompts)));

  const put = (settings: Record<string, unknown>) => handlePreferencesRequest(new Request("http://ovis/api/preferences", {
    method: "PUT", headers: { "content-type": "application/json" },
    body: JSON.stringify({ settings, expected_revision: again.preferences.get().revision }),
  }), again.preferences);
  const stale = await put({ savedPrompts: [{ id: "p1", title: "Old tab", prompt: "x" }] });
  row("old tab PUT /api/preferences { savedPrompts }: status", String(stale.status));
  row("  ... p1 title afterwards", JSON.stringify(again.store.prompt("p1")?.title ?? null));
  const theme = await put({ theme: "light" });
  row("PUT /api/preferences { theme }: status", String(theme.status));
} finally {
  rmSync(dir, { recursive: true, force: true });
}
writeFileSync(out, `${lines.join("\n")}\n`);
console.log(lines.join("\n"));
