import { afterEach, describe, expect, it, mock, spyOn } from "bun:test";
import * as fs from "node:fs";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MAX_PREFERENCES_BYTES } from "../shared/preferences.ts";
import { MAX_SAVED_PROMPT_BYTES } from "../shared/saved-prompts.ts";
import { subscribeMachineEvents } from "./machine-events.ts";
import { handlePreferencesRequest, PreferenceStore } from "./preferences.ts";
import { handleSavedPromptsRequest, keepLegacyPrompts, migrateSavedPrompts, noteLegacyPrompts, SAVED_PROMPTS_FILE, SavedPromptStore } from "./saved-prompts.ts";

const roots: string[] = [];
const root = (): string => { const dir = mkdtempSync(join(tmpdir(), "herdr-saved-prompts-")); roots.push(dir); return dir; };
afterEach(() => {
  mock.restore();
  for (const dir of roots.splice(0)) rmSync(dir, { recursive: true, force: true });
});
const quietly = () => spyOn(console, "error").mockImplementation(() => undefined);
const realOpenSync = fs.openSync;
/** every write of `name` in `dir` fails as a full disk would */
function block(dir: string, name: string): void {
  spyOn(fs, "openSync").mockImplementation(((path: unknown, ...rest: unknown[]) => {
    if (typeof path === "string" && path.endsWith(".tmp") && path.startsWith(join(dir, `${name}.`))) throw Object.assign(new Error("ENOSPC: no space left on device"), { code: "ENOSPC" });
    return (realOpenSync as (...args: unknown[]) => number)(path, ...rest);
  }) as typeof fs.openSync);
}

const call = (store: SavedPromptStore, path: string, init?: RequestInit) => {
  const url = new URL(`http://x${path}`);
  return handleSavedPromptsRequest(new Request(url, init), url, store);
};
const put = (store: SavedPromptStore, body: unknown) => call(store, "/api/saved-prompts/prompt", { method: "PUT", body: JSON.stringify(body) });
const big = (bytes: number, word = "prompt") => word.repeat(Math.ceil(bytes / word.length)).slice(0, bytes);

describe("saved prompts store", () => {
  it("keeps prompts totalling far over the preferences' 64 KB, each with a revision of its own, across a restart", async () => {
    const dir = root();
    const store = new SavedPromptStore(dir);
    for (const id of ["a", "b", "c", "d"]) expect((await put(store, { id, title: id.toUpperCase(), prompt: big(50_000, id), expected_revision: 0 })).status).toBe(200);
    const manifest = await (await call(store, "/api/saved-prompts")).json();
    expect(manifest.prompts.map((entry: { id: string; revision: number }) => [entry.id, entry.revision])).toEqual([["a", 1], ["b", 2], ["c", 3], ["d", 4]]);
    expect(manifest.prompts.reduce((sum: number, entry: { size: number }) => sum + entry.size, 0)).toBeGreaterThan(3 * MAX_PREFERENCES_BYTES);
    const again = new SavedPromptStore(dir);
    expect(again.manifest()).toEqual(manifest);
    expect((await (await call(again, "/api/saved-prompts/prompt?id=c")).json()).prompt).toBe(big(50_000, "c"));
    expect((await call(again, "/api/saved-prompts/prompt?id=none")).status).toBe(404);
  });

  it("answers a write over a revision changed since with 409 and the prompt held now, and keeps edits of different prompts", async () => {
    const store = new SavedPromptStore(root());
    await put(store, { id: "a", title: "A", prompt: "a", expected_revision: 0 });
    await put(store, { id: "b", title: "B", prompt: "b", expected_revision: 0 });
    // two devices, each on what it read: different prompts both stay
    expect((await put(store, { id: "a", title: "A", prompt: "a from one", expected_revision: 1 })).status).toBe(200);
    expect((await put(store, { id: "b", title: "B", prompt: "b from two", expected_revision: 2 })).status).toBe(200);
    // the same prompt: the second is refused with the first one's text
    const clash = await put(store, { id: "a", title: "A", prompt: "a from two", expected_revision: 1 });
    expect(clash.status).toBe(409);
    expect((await clash.json()).current).toMatchObject({ id: "a", prompt: "a from one", revision: 3 });
    // a new prompt over an id another device made first
    expect((await put(store, { id: "b", title: "B", prompt: "new", expected_revision: 0 })).status).toBe(409);
    expect(store.list()).toEqual([{ id: "a", title: "A", prompt: "a from one" }, { id: "b", title: "B", prompt: "b from two" }]);
  });

  it("deletes over a revision, keeps a tombstone, and takes a delete sent twice as done", async () => {
    const store = new SavedPromptStore(root());
    await put(store, { id: "a", title: "A", prompt: "a", expected_revision: 0 });
    expect((await call(store, "/api/saved-prompts/prompt?id=a&expected_revision=0", { method: "DELETE" })).status).toBe(409);
    expect((await call(store, "/api/saved-prompts/prompt?id=a&expected_revision=1", { method: "DELETE" })).status).toBe(200);
    expect((await call(store, "/api/saved-prompts/prompt?id=a&expected_revision=1", { method: "DELETE" })).status).toBe(200);
    expect(store.manifest()).toMatchObject({ revision: 2, prompts: [], tombstones: [{ id: "a", revision: 2 }] });
    // an edit made on a device that had not seen the delete
    const gone = await put(store, { id: "a", title: "A", prompt: "edited", expected_revision: 1 });
    expect(gone.status).toBe(409);
    expect((await gone.json()).current).toBeNull();
  });

  it("reorders over the order's revision only; an add or an edit elsewhere does not refuse a reorder", async () => {
    const store = new SavedPromptStore(root());
    for (const id of ["a", "b", "c"]) await put(store, { id, title: id, prompt: id, expected_revision: 0 });
    await put(store, { id: "d", title: "d", prompt: "d", expected_revision: 0 });
    const moved = await call(store, "/api/saved-prompts/order", { method: "PUT", body: JSON.stringify({ order: ["c", "a", "b", "gone"], expected_revision: 0 }) });
    expect(moved.status).toBe(200);
    expect((await moved.json()).prompts.map((entry: { id: string }) => entry.id)).toEqual(["c", "a", "b", "d"]);
    const stale = await call(store, "/api/saved-prompts/order", { method: "PUT", body: JSON.stringify({ order: ["a", "b", "c", "d"], expected_revision: 0 }) });
    expect(stale.status).toBe(409);
    expect((await stale.json()).current.order_revision).toBe(5);
  });

  it("refuses a prompt over its own limit with 413, and a blank one", async () => {
    const store = new SavedPromptStore(root());
    const over = await put(store, { id: "a", title: "A", prompt: big(MAX_SAVED_PROMPT_BYTES + 1), expected_revision: 0 });
    expect(over.status).toBe(413);
    expect((await over.json()).error.code).toBe("too_large");
    expect((await put(store, { id: "a", title: " ", prompt: "p", expected_revision: 0 })).status).toBe(400);
    expect(store.manifest().prompts).toEqual([]);
  });

  it("never writes over a document too new to read", async () => {
    const dir = root();
    const bytes = `${JSON.stringify({ version: 2, prompts: "elsewhere" })}\n`;
    writeFileSync(join(dir, SAVED_PROMPTS_FILE), bytes);
    quietly();
    const store = new SavedPromptStore(dir);
    expect((await put(store, { id: "a", title: "A", prompt: "a", expected_revision: 0 })).status).toBe(503);
    expect((await call(store, "/api/saved-prompts")).status).toBe(503);
    expect(readFileSync(join(dir, SAVED_PROMPTS_FILE), "utf8")).toBe(bytes);
  });

  it("sends a notice with the revision, never the prompts, as the stream opens and on each change, and none for a theme change", async () => {
    const dir = root();
    const store = new SavedPromptStore(dir);
    await put(store, { id: "a", title: "A", prompt: big(60_000), expected_revision: 0 });
    const preferences = new PreferenceStore(dir);
    const told: unknown[] = [];
    const stop = subscribeMachineEvents({ manager: { subscribe: () => () => undefined }, preferences, savedPrompts: store }, (event) => told.push(event));
    preferences.set({ settings: { theme: "light" } });
    await put(store, { id: "b", title: "B", prompt: "b", expected_revision: 0 });
    stop();
    expect(told.filter((event) => (event as { type: string }).type === "saved-prompts")).toEqual([{ type: "saved-prompts", revision: 1 }, { type: "saved-prompts", revision: 2 }]);
    for (const event of told) expect(JSON.stringify(event).length).toBeLessThan(2_000);
  });
});

describe("the saved prompts a release before #119 keeps in preferences.json", () => {
  const legacy = [
    { id: "a", title: "Review", prompt: big(24_000) },
    { id: "b", title: "Notes", prompt: big(19_000) },
    { id: "c", title: "Plan", prompt: "Plan it." },
  ];
  const seed = (dir: string) => writeFileSync(join(dir, "preferences.json"), `${JSON.stringify({ revision: 7, settings: { theme: "dark", savedPrompts: legacy } }, null, 2)}\n`);
  const held = (dir: string) => JSON.parse(readFileSync(join(dir, "preferences.json"), "utf8"));
  /** a start of this release, with the copy in preferences.json following each change as server/index.ts has it */
  const start = (dir: string) => {
    const store = new SavedPromptStore(dir);
    const ok = migrateSavedPrompts(dir, store);
    const preferences = new PreferenceStore(dir);
    keepLegacyPrompts(store, preferences);
    store.subscribe(() => keepLegacyPrompts(store, preferences));
    preferences.subscribe(() => noteLegacyPrompts(store, preferences));
    return { store, preferences, ok };
  };
  /** what a release before #119 reads, and its save of the list: preferences.json rewritten whole */
  const previousRelease = (dir: string) => ({
    read: (): { id: string; title: string; prompt: string }[] => held(dir).settings.savedPrompts ?? [],
    save: (list: unknown) => { const doc = held(dir); writeFileSync(join(dir, "preferences.json"), `${JSON.stringify({ ...doc, revision: doc.revision + 1, settings: { ...doc.settings, savedPrompts: list } }, null, 2)}\n`); },
  });

  it("takes ids, titles, prompts and order unchanged, and leaves the list in preferences.json", () => {
    const dir = root();
    seed(dir);
    spyOn(console, "log").mockImplementation(() => undefined);
    const { store, ok } = start(dir);
    expect(ok).toBe(true);
    expect(store.list()).toEqual(legacy);
    expect(held(dir)).toEqual({ revision: 7, settings: { theme: "dark", savedPrompts: legacy } });
    // a second start takes nothing twice
    expect(start(dir).store.manifest().revision).toBe(1);
  });

  it("writes the copy where no preferences.json was yet, and none for a store with no prompts (#121 review)", () => {
    const dir = root();
    const { store } = start(dir);
    expect(existsSync(join(dir, "preferences.json"))).toBe(false);
    expect(existsSync(join(dir, SAVED_PROMPTS_FILE))).toBe(false);
    store.put({ id: "a", title: "A", prompt: "first" }, 0);
    expect(held(dir).settings.savedPrompts).toEqual([{ id: "a", title: "A", prompt: "first" }]);
    expect(start(dir).store.list()).toEqual([{ id: "a", title: "A", prompt: "first" }]);
  });

  it("takes every prompt, a title or a count past the store's limits too", () => {
    const dir = root();
    const many = Array.from({ length: 230 }, (_, index) => ({ id: `p${index}`, title: index === 0 ? "t".repeat(400) : `P${index}`, prompt: `prompt ${index}` }));
    writeFileSync(join(dir, "preferences.json"), `${JSON.stringify({ revision: 2, settings: { savedPrompts: many } })}\n`);
    spyOn(console, "log").mockImplementation(() => undefined);
    expect(start(dir).store.list()).toEqual(many);
    expect(held(dir).settings.savedPrompts).toEqual(many);
  });

  it("after a failed activation, the release rolled back to reads the list, and its edits, additions and deletes are taken at the next start", () => {
    const dir = root();
    seed(dir);
    spyOn(console, "log").mockImplementation(() => undefined);
    const first = start(dir).store;
    first.put({ id: "b", title: "Notes", prompt: "edited before the rollback" }, first.prompt("b")!.revision);
    first.put({ id: "n", title: "New", prompt: "made before the rollback" }, 0);
    // rolled back: the previous release reads what this one left
    const previous = previousRelease(dir);
    const seen = previous.read();
    expect(seen.map((entry) => entry.id)).toEqual(["a", "b", "c", "n"]);
    expect(seen[1]!.prompt).toBe("edited before the rollback");
    previous.save([{ ...seen[0]!, title: "Review (rolled back)" }, seen[1]!, seen[3]!, { id: "d", title: "Added", prompt: "while rolled back" }]);
    // upgraded again
    const { store } = start(dir);
    expect(store.list()).toEqual([
      { id: "a", title: "Review (rolled back)", prompt: legacy[0]!.prompt },
      { id: "b", title: "Notes", prompt: "edited before the rollback" },
      { id: "n", title: "New", prompt: "made before the rollback" },
      { id: "d", title: "Added", prompt: "while rolled back" },
    ]);
    expect(store.manifest().tombstones.map((entry) => entry.id)).toEqual(["c"]);
    expect(previous.read()).toEqual(store.list());
    // a start after that changes nothing
    const revision = store.manifest().revision;
    expect(start(dir).store.manifest().revision).toBe(revision);
  });

  it("leaves the copy as it is while the list would push preferences.json past 64 KB, and takes nothing wrongly from it", () => {
    const dir = root();
    writeFileSync(join(dir, "preferences.json"), `${JSON.stringify({ revision: 1, settings: { theme: "dark", savedPrompts: [legacy[2]] } }, null, 2)}\n`);
    spyOn(console, "log").mockImplementation(() => undefined);
    const errors = quietly();
    const first = start(dir).store;
    first.put({ id: "x", title: "X", prompt: big(40_000) }, 0);
    first.put({ id: "y", title: "Y", prompt: big(40_000) }, 0);
    expect(previousRelease(dir).read().map((entry) => entry.id)).toEqual(["c", "x"]);
    // the copy held back is told where the maintainer reads before a rollback (#123)
    expect(errors).toHaveBeenCalledWith(expect.stringContaining("do not fit in preferences.json"));
    expect(readFileSync(join(dir, "preferences.json")).length).toBeLessThanOrEqual(MAX_PREFERENCES_BYTES);
    const { store } = start(dir);
    expect(store.list().map((entry) => entry.id)).toEqual(["c", "x", "y"]);
    // one gone: the copy fits again and follows
    store.remove("x", store.prompt("x")!.revision);
    expect(previousRelease(dir).read().map((entry) => entry.id)).toEqual(["c", "y"]);
  });

  it("sends a page of a release before #119 still open each new list with a new revision, so it never writes an old one back (#121 review)", () => {
    const dir = root();
    seed(dir);
    spyOn(console, "log").mockImplementation(() => undefined);
    const { store, preferences } = start(dir);
    const heard: { revision: number; ids: string[] }[] = [];
    preferences.subscribe((doc) => heard.push({ revision: doc.revision, ids: ((doc.settings as Record<string, unknown>)["savedPrompts"] as { id: string }[]).map((entry) => entry.id) }));
    store.put({ id: "n", title: "New", prompt: "new" }, 0);
    expect(heard).toEqual([{ revision: 8, ids: ["a", "b", "c", "n"] }]);
    expect(held(dir).revision).toBe(8);
  });

  it("drops the copy from a save of the shared settings that would push preferences.json past 64 KB with it, and takes nothing wrongly after (#121 review)", () => {
    const dir = root();
    seed(dir);
    spyOn(console, "log").mockImplementation(() => undefined);
    quietly();
    const { store, preferences } = start(dir);
    preferences.set({ settings: {}, pins: Array.from({ length: 120 }, (_, index) => `local:${index}:${"w".repeat(180)}`) });
    expect(readFileSync(join(dir, "preferences.json")).length).toBeLessThanOrEqual(MAX_PREFERENCES_BYTES);
    expect(held(dir).settings).not.toHaveProperty("savedPrompts");
    expect(held(dir).pins).toHaveLength(120);
    expect(store.list()).toEqual(legacy);
    // rolled back: that release shows none, and a prompt added there deletes nothing at the next upgrade
    writeFileSync(join(dir, "preferences.json"), `${JSON.stringify({ ...held(dir), settings: { ...held(dir).settings, savedPrompts: [{ id: "d", title: "D", prompt: "added while rolled back" }] } })}\n`);
    expect(start(dir).store.list()).toEqual([...legacy, { id: "d", title: "D", prompt: "added while rolled back" }]);
  });

  it.skipIf(process.getuid?.() === 0)("notes nothing over the copy while preferences.json cannot be read (#121 review)", () => {
    const dir = root();
    seed(dir);
    spyOn(console, "log").mockImplementation(() => undefined);
    quietly();
    start(dir);
    const noted = () => JSON.parse(readFileSync(join(dir, SAVED_PROMPTS_FILE), "utf8")).legacy;
    const before = noted();
    fs.chmodSync(join(dir, "preferences.json"), 0o000);
    try {
      const { store } = start(dir);
      store.put({ id: "a", title: "Review", prompt: "edited while unreadable" }, store.prompt("a")!.revision);
      expect(noted()).toEqual(before);
    } finally {
      fs.chmodSync(join(dir, "preferences.json"), 0o600);
    }
    const { store } = start(dir);
    expect(store.prompt("a")!.prompt).toBe("edited while unreadable");
  });

  it("keeps preferences.json's list when the store cannot be written, through the preferences' own saves, and takes it at the next start", () => {
    const dir = root();
    seed(dir);
    quietly();
    block(dir, SAVED_PROMPTS_FILE);
    expect(migrateSavedPrompts(dir, new SavedPromptStore(dir))).toBe(false);
    expect(existsSync(join(dir, SAVED_PROMPTS_FILE))).toBe(false);
    // the server runs on: a theme change saves preferences.json, which keeps the list
    const preferences = new PreferenceStore(dir);
    expect((preferences.get().settings as Record<string, unknown>)["savedPrompts"]).toEqual(legacy);
    preferences.set({ settings: { theme: "light" } });
    expect(held(dir).settings).toEqual({ theme: "light", savedPrompts: legacy });
    mock.restore();
    spyOn(console, "log").mockImplementation(() => undefined);
    expect(start(dir).store.list()).toEqual(legacy);
    expect(held(dir).settings).toEqual({ theme: "light", savedPrompts: legacy });
  });

  it("brings back neither an edit nor a delete made here when the copy in preferences.json fell behind", () => {
    const dir = root();
    seed(dir);
    spyOn(console, "log").mockImplementation(() => undefined);
    const store = new SavedPromptStore(dir);
    expect(migrateSavedPrompts(dir, store)).toBe(true);
    // changes the copy did not follow (the server stopped before it was written)
    store.put({ id: "a", title: "Review", prompt: "edited" }, 1);
    store.remove("b", 1);
    expect(held(dir).settings.savedPrompts).toEqual(legacy);
    const next = start(dir).store;
    expect(next.list()).toEqual([{ id: "a", title: "Review", prompt: "edited" }, legacy[2]!]);
    expect(held(dir).settings.savedPrompts).toEqual(next.list());
  });

  it("keeps both versions of a prompt changed here and edited by the release rolled back to while the copy in preferences.json fell behind (#123)", () => {
    const dir = root();
    seed(dir);
    spyOn(console, "log").mockImplementation(() => undefined);
    const store = new SavedPromptStore(dir);
    expect(migrateSavedPrompts(dir, store)).toBe(true);
    // an edit the copy did not follow, then the rolled-back release edits the same prompt and the unchanged one
    store.put({ id: "a", title: "Review", prompt: "edited here" }, 1);
    const previous = previousRelease(dir);
    previous.save([{ ...legacy[0]!, prompt: "edited there" }, { ...legacy[1]!, title: "Notes (rolled back)" }, legacy[2]!]);
    const next = start(dir).store;
    const [kept, added, ...rest] = next.list();
    expect(kept).toEqual({ id: "a", title: "Review", prompt: "edited here" });
    expect(added).toMatchObject({ title: "Review", prompt: "edited there" });
    expect(added!.id).not.toBe("a");
    expect(rest).toEqual([{ ...legacy[1]!, title: "Notes (rolled back)" }, legacy[2]!]);
    expect(previous.read()).toEqual(next.list());
    // a start after that adds nothing twice
    const revision = next.manifest().revision;
    expect(start(dir).store.manifest().revision).toBe(revision);
  });

  it("keeps a prompt changed here that the release rolled back to deleted while the copy in preferences.json fell behind (#123)", () => {
    const dir = root();
    seed(dir);
    spyOn(console, "log").mockImplementation(() => undefined);
    const store = new SavedPromptStore(dir);
    expect(migrateSavedPrompts(dir, store)).toBe(true);
    store.put({ id: "a", title: "Review", prompt: "edited here" }, 1);
    previousRelease(dir).save([legacy[2]!]);
    expect(start(dir).store.list()).toEqual([{ id: "a", title: "Review", prompt: "edited here" }, legacy[2]!]);
  });

  it("takes what the release rolled back to changed after a start that found preferences.json damaged (#123)", () => {
    const dir = root();
    seed(dir);
    spyOn(console, "log").mockImplementation(() => undefined);
    quietly();
    start(dir);
    writeFileSync(join(dir, "preferences.json"), "{ not json");
    const { store } = start(dir);
    expect(existsSync(join(dir, "preferences.json.bad"))).toBe(true);
    expect(store.list()).toEqual(legacy);
    store.put({ id: "a", title: "Review", prompt: "edited after the damage" }, store.prompt("a")!.revision);
    // rolled back: that release reads the list written over the damaged document, and edits and deletes in it
    const previous = previousRelease(dir);
    expect(previous.read()).toEqual(store.list());
    previous.save([previous.read()[0]!, { ...legacy[1]!, prompt: "edited there" }]);
    expect(start(dir).store.list()).toEqual([{ id: "a", title: "Review", prompt: "edited after the damage" }, { ...legacy[1]!, prompt: "edited there" }]);
  });

  it("refuses a page of a release before #119 that sends the list to /api/preferences, and saves nothing of that send", async () => {
    const dir = root();
    seed(dir);
    spyOn(console, "log").mockImplementation(() => undefined);
    const { store, preferences } = start(dir);
    const send = (settings: Record<string, unknown>) => handlePreferencesRequest(new Request("http://x/api/preferences", { method: "PUT", body: JSON.stringify({ settings, expected_revision: preferences.get().revision }) }), preferences);
    const refused = await send({ theme: "light", savedPrompts: [{ id: "a", title: "Old tab", prompt: "x" }] });
    expect(refused.status).toBe(400);
    expect((await refused.json()).error.code).toBe("saved_prompts_moved");
    expect(store.prompt("a")!.title).toBe("Review");
    expect(held(dir).settings).toEqual({ theme: "dark", savedPrompts: legacy });
    expect((await send({ theme: "light" })).status).toBe(200);
    expect(held(dir).settings).toEqual({ theme: "light", savedPrompts: legacy });
  });
});
