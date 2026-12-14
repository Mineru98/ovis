import { describe, expect, it } from "bun:test";
import type { SavedPrompt, SavedPromptRecord, SavedPromptsManifest } from "../../shared/saved-prompts.ts";
import { ApiError, SavedPromptConflictError } from "./api.ts";
import { SAVED_PROMPTS_STORAGE_KEY, SavedPromptsSync, type SavedPromptsApi } from "./savedPrompts.ts";

/** A server as server/saved-prompts.ts keeps the prompts, in memory, counting what each device asks */
class Server {
  revision = 0;
  orderRevision = 0;
  prompts: SavedPromptRecord[] = [];
  /** ids deleted lately, as the manifest's tombstones tell them */
  gone: string[] = [];
  down = false;
  refuse: ((entry: SavedPrompt) => ApiError | null) | null = null;
  manifest(): SavedPromptsManifest {
    return { revision: this.revision, order_revision: this.orderRevision, tombstones: this.gone.map((id) => ({ id, revision: 1, deleted_at: "t" })), prompts: this.prompts.map((record) => ({ id: record.id, revision: record.revision, size: record.prompt.length })) };
  }
  write(entry: SavedPrompt, expected: number): SavedPromptRecord {
    const held = this.prompts.find((record) => record.id === entry.id) ?? null;
    if ((held?.revision ?? 0) !== expected) throw new SavedPromptConflictError("/api/saved-prompts/prompt", { error: { code: "revision_conflict", message: "changed" }, current: held });
    this.revision += 1;
    const record = { ...entry, revision: this.revision, updated_at: "t" };
    this.prompts = held === null ? [...this.prompts, record] : this.prompts.map((other) => other.id === entry.id ? record : other);
    return record;
  }
  device(log: string[] = []): SavedPromptsApi {
    const reach = () => { if (this.down) throw new TypeError("Failed to fetch"); };
    return {
      manifest: async () => { reach(); log.push("manifest"); return this.manifest(); },
      prompt: async (id) => { reach(); log.push(`prompt ${id}`); return this.prompts.find((record) => record.id === id) ?? null; },
      put: async (entry, expected) => {
        reach();
        log.push(`put ${entry.id}`);
        const refused = this.refuse?.(entry);
        if (refused) throw refused;
        return this.write(entry, expected);
      },
      remove: async (id, expected) => {
        reach();
        const held = this.prompts.find((record) => record.id === id) ?? null;
        if (held?.revision !== expected) throw new SavedPromptConflictError("/api/saved-prompts/prompt", { error: { code: "revision_conflict", message: "changed" }, current: held });
        this.revision += 1;
        this.prompts = this.prompts.filter((record) => record.id !== id);
      },
      order: async (order) => {
        reach();
        this.revision += 1;
        this.orderRevision = this.revision;
        this.prompts = order.flatMap((id) => this.prompts.find((record) => record.id === id) ?? []);
        return this.manifest();
      },
    };
  }
}

/** One browser's localStorage, kept across a reload */
const browser = (): Storage => {
  const items = new Map<string, string>();
  return { getItem: (key) => items.get(key) ?? null, setItem: (key, value) => { items.set(key, value); }, removeItem: (key) => { items.delete(key); }, clear: () => items.clear(), key: () => null, get length() { return items.size; } };
};
const open = (server: Server, storage: Storage, log: string[] = []) => new SavedPromptsSync(server.device(log), () => storage);
const texts = (sync: SavedPromptsSync) => sync.view().prompts.map((entry) => `${entry.id}:${entry.prompt}`);

describe("saved prompts sync", () => {
  it("reads only the prompt edited elsewhere: the manifest and one read", async () => {
    const server = new Server();
    for (const id of ["a", "b", "c"]) server.write({ id, title: id, prompt: `${id}-1` }, 0);
    const log: string[] = [];
    const other = open(server, browser(), log);
    await other.run();
    expect(log).toEqual(["manifest", "prompt a", "prompt b", "prompt c"]);
    const one = open(server, browser());
    await one.run();
    one.save({ id: "b", title: "b", prompt: "b-2" });
    await one.run();
    log.length = 0;
    other.notice(server.revision);
    await other.run();
    expect(log).toEqual(["manifest", "prompt b"]);
    expect(texts(other)).toEqual(["a:a-1", "b:b-2", "c:c-1"]);
  });

  it("keeps prompts totalling 200 KB and shows them on a second device", async () => {
    const server = new Server();
    const one = open(server, browser());
    await one.run();
    for (const id of ["a", "b", "c", "d"]) one.save({ id, title: id, prompt: id.repeat(50_000) });
    await one.run();
    expect(server.prompts.map((record) => record.prompt.length)).toEqual([50_000, 50_000, 50_000, 50_000]);
    const two = open(server, browser());
    await two.run();
    expect(two.view().prompts.map((entry) => entry.prompt.length)).toEqual([50_000, 50_000, 50_000, 50_000]);
  });

  it("keeps an edit made while the server is away through a reload, and sends it once it is back", async () => {
    const server = new Server();
    server.write({ id: "a", title: "A", prompt: "old" }, 0);
    const storage = browser();
    const page = open(server, storage);
    await page.run();
    server.down = true;
    page.save({ id: "a", title: "A", prompt: "new" });
    await page.run();
    expect(page.view().failures).toMatchObject([{ id: "a", kind: "put", transient: true }]);
    page.stop();
    // a reload, or the app relaunched: the change is still there and still unsent
    expect(JSON.parse(storage.getItem(SAVED_PROMPTS_STORAGE_KEY)!).outbox.a).toMatchObject({ kind: "put", prompt: "new", base: 1 });
    const reloaded = open(server, storage);
    expect(texts(reloaded)).toEqual(["a:new"]);
    await reloaded.run();
    expect(server.prompts[0]?.prompt).toBe("old");
    server.down = false;
    await reloaded.run();
    expect(server.prompts[0]).toMatchObject({ prompt: "new", revision: 2 });
    expect(reloaded.view().unsent.size).toBe(0);
    expect(reloaded.view().failures).toEqual([]);
  });

  it("never takes a pulled prompt over one waiting in the outbox", async () => {
    const server = new Server();
    server.write({ id: "a", title: "A", prompt: "old" }, 0);
    const page = open(server, browser());
    await page.run();
    server.refuse = () => new ApiError("/api/saved-prompts/prompt", 500, "disk full", "saved_prompts_unwritable");
    page.save({ id: "a", title: "A", prompt: "mine" });
    await page.run();
    server.refuse = null;
    server.write({ id: "a", title: "A", prompt: "theirs" }, 1);
    page.notice(server.revision);
    await page.run();
    expect(texts(page)).toEqual(["a:mine"]);
  });

  it("keeps edits of different prompts from two devices, and lets the user settle one prompt edited on both", async () => {
    const server = new Server();
    for (const id of ["a", "b"]) server.write({ id, title: id, prompt: `${id}-1` }, 0);
    const one = open(server, browser());
    const two = open(server, browser());
    await Promise.all([one.run(), two.run()]);
    one.save({ id: "a", title: "a", prompt: "a-one" });
    two.save({ id: "b", title: "b", prompt: "b-two" });
    await Promise.all([one.run(), two.run()]);
    expect(server.prompts.map((record) => record.prompt)).toEqual(["a-one", "b-two"]);
    // both edit the same prompt, each on what it read
    one.save({ id: "a", title: "a", prompt: "a-one-2" });
    two.save({ id: "a", title: "a", prompt: "a-two" });
    await one.run();
    await two.run();
    expect(two.view().clashes).toMatchObject([{ id: "a", kind: "put", current: { prompt: "a-one-2" } }]);
    expect(server.prompts[0]?.prompt).toBe("a-one-2");
    two.settle("a", "mine");
    await two.run();
    expect(server.prompts[0]?.prompt).toBe("a-two");
    one.save({ id: "a", title: "a", prompt: "a-one-again" });
    await one.run();
    one.settle("a", "theirs");
    await one.run();
    expect(texts(one)).toEqual(["a:a-two", "b:b-two"]);
    expect(server.prompts[0]?.prompt).toBe("a-two");
  });

  it("holds a prompt the server refuses as too large until the user retries or discards it", async () => {
    const server = new Server();
    server.write({ id: "a", title: "A", prompt: "short" }, 0);
    const log: string[] = [];
    const page = open(server, browser(), log);
    await page.run();
    server.refuse = () => new ApiError("/api/saved-prompts/prompt", 413, "too large", "too_large");
    page.save({ id: "a", title: "A", prompt: "x".repeat(10) });
    await page.run();
    expect(page.view().failures).toMatchObject([{ id: "a", transient: false }]);
    log.length = 0;
    page.notice(server.revision + 1);
    await page.run();
    expect(log.filter((entry) => entry.startsWith("put"))).toEqual([]);
    page.discard("a");
    expect(texts(page)).toEqual(["a:short"]);
    expect(page.view().failures).toEqual([]);
  });

  it("holds an edit the server refuses with 403 and keeps it through a reload (#119 review)", async () => {
    const server = new Server();
    server.write({ id: "a", title: "A", prompt: "old" }, 0);
    const storage = browser();
    const page = open(server, storage);
    await page.run();
    server.refuse = () => new ApiError("/api/saved-prompts/prompt", 403, "this device can only watch", "read_only");
    page.save({ id: "a", title: "A", prompt: "mine" });
    await page.run();
    expect(page.view().failures).toMatchObject([{ id: "a", transient: false }]);
    expect(texts(open(server, storage))).toEqual(["a:mine"]);
    server.refuse = null;
    page.retry();
    await page.run();
    expect(server.prompts[0]?.prompt).toBe("mine");
  });

  it("drops a prompt deleted elsewhere, and sends a delete and a new order", async () => {
    const server = new Server();
    for (const id of ["a", "b", "c"]) server.write({ id, title: id, prompt: id }, 0);
    const page = open(server, browser());
    await page.run();
    page.reorder(["c", "a", "b"]);
    page.remove("b");
    await page.run();
    expect(server.prompts.map((record) => record.id)).toEqual(["c", "a"]);
    server.prompts = server.prompts.filter((record) => record.id !== "c");
    server.revision += 1;
    page.notice(server.revision);
    await page.run();
    expect(texts(page)).toEqual(["a:a"]);
  });

  it("sends what a page of a release before #119 left unsent, through a reload, and only what differs from the server's (#121)", async () => {
    const server = new Server();
    server.write({ id: "a", title: "A", prompt: "a" }, 0);
    server.write({ id: "b", title: "B", prompt: "b" }, 0);
    server.gone = ["x"];
    const storage = browser();
    const page = open(server, storage);
    page.adoptUnsent([
      { id: "a", title: "A", prompt: "a edited on the old page" },
      { id: "b", title: "B", prompt: "b" },
      { id: "x", title: "X", prompt: "deleted elsewhere since" },
      { id: "n", title: "N", prompt: "new on the old page" },
    ]);
    // reloaded again before it was read: the list waits in localStorage
    const log: string[] = [];
    const reloaded = open(server, storage, log);
    await reloaded.run();
    expect(log.filter((line) => line.startsWith("put"))).toEqual(["put a", "put n"]);
    // the new one is taken; the one the server holds is not written over unasked: that page may have carried it stale
    expect(server.prompts.map((record) => `${record.id}:${record.prompt}`)).toEqual(["a:a", "b:b", "n:new on the old page"]);
    expect(reloaded.view().clashes).toMatchObject([{ id: "a", kind: "put", current: { prompt: "a" } }]);
    reloaded.settle("a", "mine");
    await reloaded.run();
    expect(server.prompts[0]).toMatchObject({ id: "a", prompt: "a edited on the old page" });
    expect(reloaded.view().unsent.size).toBe(0);
    expect(JSON.parse(storage.getItem(SAVED_PROMPTS_STORAGE_KEY)!)).not.toHaveProperty("carried");
  });
});
