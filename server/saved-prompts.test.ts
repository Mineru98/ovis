import { afterEach, describe, expect, it, mock, spyOn } from "bun:test";
import * as fs from "node:fs";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MAX_PREFERENCES_BYTES } from "../shared/preferences.ts";
import { MAX_SAVED_PROMPT_BYTES } from "../shared/saved-prompts.ts";
import { subscribeMachineEvents } from "./machine-events.ts";
import { PreferenceStore } from "./preferences.ts";
import { handleSavedPromptsRequest, LEGACY_PREFERENCES_COPY, migrateSavedPrompts, SAVED_PROMPTS_FILE, SavedPromptStore } from "./saved-prompts.ts";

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

describe("moving the saved prompts out of preferences.json", () => {
  const legacy = [
    { id: "a", title: "Review", prompt: big(24_000) },
    { id: "b", title: "Notes", prompt: big(19_000) },
    { id: "c", title: "Plan", prompt: "Plan it." },
  ];
  const seed = (dir: string) => writeFileSync(join(dir, "preferences.json"), `${JSON.stringify({ revision: 7, settings: { theme: "dark", savedPrompts: legacy } }, null, 2)}\n`);
  const held = (dir: string) => JSON.parse(readFileSync(join(dir, "preferences.json"), "utf8"));

  it("moves ids, titles, prompts and order unchanged, then drops them from preferences.json", () => {
    const dir = root();
    seed(dir);
    const store = new SavedPromptStore(dir);
    spyOn(console, "log").mockImplementation(() => undefined);
    expect(migrateSavedPrompts(dir, store)).toBe(true);
    expect(store.list()).toEqual(legacy);
    expect(held(dir)).toEqual({ revision: 7, settings: { theme: "dark" } });
    expect(new SavedPromptStore(dir).list()).toEqual(legacy);
    // a second start moves nothing twice
    expect(migrateSavedPrompts(dir, new SavedPromptStore(dir))).toBe(true);
    expect(new SavedPromptStore(dir).manifest().revision).toBe(1);
  });

  it("moves every prompt, a title or a count past the store's limits too, and keeps preferences.json as it was beside it", () => {
    const dir = root();
    const many = Array.from({ length: 230 }, (_, index) => ({ id: `p${index}`, title: index === 0 ? "t".repeat(400) : `P${index}`, prompt: `prompt ${index}` }));
    writeFileSync(join(dir, "preferences.json"), `${JSON.stringify({ revision: 2, settings: { savedPrompts: many } })}\n`);
    spyOn(console, "log").mockImplementation(() => undefined);
    const store = new SavedPromptStore(dir);
    expect(migrateSavedPrompts(dir, store)).toBe(true);
    expect(store.list()).toEqual(many);
    expect(JSON.parse(readFileSync(join(dir, LEGACY_PREFERENCES_COPY), "utf8")).settings.savedPrompts).toEqual(many);
    expect(held(dir).settings).toEqual({});
  });

  it("keeps preferences.json's copy when the store cannot be written, through the preferences' own saves, and moves it at the next start", () => {
    const dir = root();
    seed(dir);
    quietly();
    block(dir, SAVED_PROMPTS_FILE);
    expect(migrateSavedPrompts(dir, new SavedPromptStore(dir))).toBe(false);
    expect(existsSync(join(dir, SAVED_PROMPTS_FILE))).toBe(false);
    // the server runs on: a theme change saves preferences.json, which keeps the list
    const preferences = new PreferenceStore(dir);
    expect(preferences.get().settings).not.toHaveProperty("savedPrompts");
    preferences.set({ settings: { theme: "light" } });
    expect(held(dir).settings).toEqual({ theme: "light", savedPrompts: legacy });
    mock.restore();
    const store = new SavedPromptStore(dir);
    spyOn(console, "log").mockImplementation(() => undefined);
    expect(migrateSavedPrompts(dir, store)).toBe(true);
    expect(store.list()).toEqual(legacy);
    expect(held(dir).settings).toEqual({ theme: "light" });
  });

  it("keeps both copies when preferences.json cannot be rewritten, and takes nothing twice at the next start", () => {
    const dir = root();
    seed(dir);
    quietly();
    spyOn(console, "log").mockImplementation(() => undefined);
    const store = new SavedPromptStore(dir);
    block(dir, "preferences.json");
    expect(migrateSavedPrompts(dir, store)).toBe(false);
    expect(store.list()).toEqual(legacy);
    expect(held(dir).settings.savedPrompts).toEqual(legacy);
    mock.restore();
    // an edit and a delete since: the copy left in preferences.json brings neither back
    store.put({ id: "a", title: "Review", prompt: "edited" }, 1);
    store.remove("b", 1);
    const next = new SavedPromptStore(dir);
    spyOn(console, "log").mockImplementation(() => undefined);
    expect(migrateSavedPrompts(dir, next)).toBe(true);
    expect(next.list()).toEqual([{ id: "a", title: "Review", prompt: "edited" }, legacy[2]!]);
    expect(held(dir).settings).toEqual({ theme: "dark" });
  });
});
