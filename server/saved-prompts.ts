/**
 * The saved prompts (shared/saved-prompts.ts), kept in saved-prompts.json beside preferences.json: one record per
 * prompt in the list's order, each with the store's revision when it was last written, and the prompts deleted
 * lately. Apart from preferences.json, as muted-panes.json and tab-labels.json are: a prompt is held to its own limit
 * (MAX_SAVED_PROMPT_BYTES), not to the preferences' 64 KB, and a release before this one, which rewrites
 * preferences.json whole, never erases it.
 *
 * A document this release does not know (a `version` above STORE_VERSION) is read and never written over; a document
 * that is not one is set aside as `.bad` by the next write, as preferences.json is.
 *
 * The list is also kept where a release before this one reads it, preferences.json's `settings.savedPrompts`, so a
 * rollback to it still shows the prompts, and what that release changes there is taken in at the next start (#121).
 */
import { createHash } from "node:crypto";
import { join } from "node:path";
import {
  MAX_SAVED_PROMPT_BYTES, MAX_SAVED_PROMPT_TOMBSTONES, MAX_SAVED_PROMPTS, parseSavedPromptRecord, sanitizeSavedPrompts, savedPromptBytes,
  savedPromptConflict, savedPromptId, savedPromptOrderBody, savedPromptOrderConflict, savedPromptProblem, savedPromptPutBody,
  type SavedPrompt, type SavedPromptRecord, type SavedPromptsManifest, type SavedPromptTombstone,
} from "../shared/saved-prompts.ts";
import { badRequest, isJsonObject, jsonResponse } from "./http.ts";
import { damagedCopy, readStateDocument, writeStateDocument } from "./state-document.ts";

export const SAVED_PROMPTS_FILE = "saved-prompts.json";
const STORE_VERSION = 1;
/** a prompt at its limit, its title and the JSON around them */
const MAX_BODY_BYTES = MAX_SAVED_PROMPT_BYTES + 16 * 1024;

export interface SavedPromptsDocument {
  version: number;
  revision: number;
  order_revision: number;
  prompts: SavedPromptRecord[];
  tombstones: SavedPromptTombstone[];
  /**
   * The list as it stood in preferences.json (`settings.savedPrompts`) when this store last wrote it there or read it,
   * each prompt by its legacyPrint: one that differs there now was changed by a release before this one. Absent until
   * the list was first taken in (takeLegacy).
   */
  legacy?: Record<string, string>;
}

const legacyPrint = (entry: SavedPrompt): string => createHash("sha256").update(`${entry.title}\0${entry.prompt}`).digest("hex").slice(0, 16);

const EMPTY: SavedPromptsDocument = { version: STORE_VERSION, revision: 0, order_revision: 0, prompts: [], tombstones: [] };

export type SavedPromptsRead = { kind: "missing" } | { kind: "ok"; doc: SavedPromptsDocument } | { kind: "damaged" } | { kind: "too_new"; version: number };

/** saved-prompts.json in `dir` as it is on disk; a read that fails otherwise (permissions) throws */
export function readSavedPrompts(dir: string): SavedPromptsRead {
  const read = readStateDocument(join(dir, SAVED_PROMPTS_FILE));
  if (read.kind === "missing") return { kind: "missing" };
  if (read.kind === "malformed" || !isJsonObject(read.value)) return { kind: "damaged" };
  const raw = read.value;
  const version = raw["version"];
  if (typeof version === "number" && Number.isSafeInteger(version) && version > STORE_VERSION) return { kind: "too_new", version };
  const revision = raw["revision"];
  const orderRevision = raw["order_revision"];
  if (version !== STORE_VERSION || !Number.isSafeInteger(revision) || !Number.isSafeInteger(orderRevision) || !Array.isArray(raw["prompts"]) || !Array.isArray(raw["tombstones"])) return { kind: "damaged" };
  const prompts: SavedPromptRecord[] = [];
  for (const row of raw["prompts"]) {
    const record = parseSavedPromptRecord(row);
    if (record === null || prompts.some((other) => other.id === record.id)) return { kind: "damaged" };
    prompts.push(record);
  }
  const tombstones: SavedPromptTombstone[] = [];
  for (const row of raw["tombstones"]) {
    if (!isJsonObject(row) || !savedPromptId(row["id"]) || !Number.isSafeInteger(row["revision"]) || typeof row["deleted_at"] !== "string") return { kind: "damaged" };
    tombstones.push({ id: row["id"], revision: row["revision"] as number, deleted_at: row["deleted_at"] });
  }
  // one that is not a list of prints is passed over: the next start then takes in only prompts this store lacks
  const legacy = raw["legacy"];
  const prints = isJsonObject(legacy) && Object.values(legacy).every((print) => typeof print === "string") ? legacy as Record<string, string> : undefined;
  return { kind: "ok", doc: { version, revision: revision as number, order_revision: orderRevision as number, prompts, tombstones, ...(prints === undefined ? {} : { legacy: prints }) } };
}

export function writeSavedPrompts(dir: string, doc: SavedPromptsDocument, keepDamaged = false): void {
  writeStateDocument(join(dir, SAVED_PROMPTS_FILE), `${JSON.stringify(doc, null, 2)}\n`, keepDamaged);
}

export function savedPromptsManifest(doc: SavedPromptsDocument): SavedPromptsManifest {
  return {
    revision: doc.revision,
    order_revision: doc.order_revision,
    prompts: doc.prompts.map((record) => ({ id: record.id, revision: record.revision, size: savedPromptBytes(record) })),
    tombstones: doc.tombstones,
  };
}

export class SavedPromptConflictError extends Error {
  constructor(readonly current: SavedPromptRecord | null) { super("The saved prompt changed since it was read"); }
}
export class SavedPromptOrderConflictError extends Error {
  constructor(readonly current: SavedPromptsManifest) { super("The saved prompts' order changed since it was read"); }
}
export class SavedPromptRefused extends Error {
  constructor(readonly code: "blank" | "title_too_long" | "too_large" | "too_many", message: string) { super(message); }
}
/** the document on disk is one this release cannot read or keep: nothing is written over it */
export class SavedPromptsUnwritable extends Error {}

const withoutTombstone = (tombstones: SavedPromptTombstone[], id: string): SavedPromptTombstone[] => tombstones.filter((entry) => entry.id !== id);
const capTombstones = (tombstones: SavedPromptTombstone[]): SavedPromptTombstone[] => tombstones.slice(-MAX_SAVED_PROMPT_TOMBSTONES);

export class SavedPromptStore {
  private doc: SavedPromptsDocument = EMPTY;
  private readonly dir: string;
  private readonly now: () => Date;
  /** set aside as `.bad` by the next write */
  private damaged = false;
  /** why nothing may be written (a document too new, or one that could not be read) */
  private refusal: string | null = null;
  private readonly listeners = new Set<(revision: number) => void>();

  constructor(stateDir: string, now: () => Date = () => new Date()) {
    this.dir = stateDir;
    this.now = now;
    const path = join(stateDir, SAVED_PROMPTS_FILE);
    try {
      const read = readSavedPrompts(stateDir);
      if (read.kind === "ok") this.doc = read.doc;
      else if (read.kind === "damaged") {
        this.damaged = true;
        console.error(`${path} is not a saved prompts document; the saved prompts start empty, and the next change keeps it as ${damagedCopy(path)}`);
      } else if (read.kind === "too_new") {
        this.refusal = `${path} is version ${read.version}, newer than this release reads; it is not written over`;
        console.error(this.refusal);
      }
    } catch (error) {
      this.refusal = `Cannot read ${path} (${(error as NodeJS.ErrnoException).code ?? "error"}); the saved prompts are not saved until it can be read`;
      console.error(this.refusal);
    }
  }

  manifest(): SavedPromptsManifest { return savedPromptsManifest(this.doc); }
  /** why the store can be neither read nor written (a document too new, one that could not be read); null when it can */
  get unavailable(): string | null { return this.refusal; }
  /** the list here is the one on disk: not one too new, unreadable or set aside as damaged */
  get held(): boolean { return this.refusal === null && !this.damaged; }
  get revision(): number { return this.doc.revision; }
  prompt(id: string): SavedPromptRecord | null { return this.doc.prompts.find((record) => record.id === id) ?? null; }
  /** the list as a release before this one kept it (state-merge.ts, tests) */
  list(): SavedPrompt[] { return this.doc.prompts.map(({ id, title, prompt }) => ({ id, title, prompt })); }

  subscribe(listener: (revision: number) => void): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  private commit(next: SavedPromptsDocument): void {
    if (this.refusal !== null) throw new SavedPromptsUnwritable(this.refusal);
    writeSavedPrompts(this.dir, next, this.damaged);
    this.damaged = false;
    this.doc = next;
    for (const listener of [...this.listeners]) {
      try { listener(next.revision); } catch (error) { console.error(`A saved prompts listener failed: ${error instanceof Error ? error.message : String(error)}`); }
    }
  }

  put(entry: SavedPrompt, expectedRevision: number): SavedPromptRecord {
    const problem = savedPromptProblem(entry);
    if (problem === "blank") throw new SavedPromptRefused("blank", "A saved prompt needs a title and a prompt");
    if (problem === "title_too_long") throw new SavedPromptRefused("title_too_long", "The title is too long");
    if (problem === "too_large") throw new SavedPromptRefused("too_large", `A saved prompt is at most ${MAX_SAVED_PROMPT_BYTES / 1024} KB`);
    const held = this.prompt(entry.id);
    if ((held?.revision ?? 0) !== expectedRevision) throw new SavedPromptConflictError(held);
    if (held === null && this.doc.prompts.length >= MAX_SAVED_PROMPTS) throw new SavedPromptRefused("too_many", `At most ${MAX_SAVED_PROMPTS} prompts can be saved`);
    const revision = this.doc.revision + 1;
    const record: SavedPromptRecord = { id: entry.id, title: entry.title, prompt: entry.prompt, revision, updated_at: this.now().toISOString() };
    const prompts = held === null ? [...this.doc.prompts, record] : this.doc.prompts.map((other) => other.id === entry.id ? record : other);
    this.commit({ ...this.doc, revision, prompts, tombstones: withoutTombstone(this.doc.tombstones, entry.id) });
    return record;
  }

  remove(id: string, expectedRevision: number): number {
    const held = this.prompt(id);
    if (held === null) {
      // already gone: a delete sent again after its answer was lost is done
      if (this.doc.tombstones.some((entry) => entry.id === id)) return this.doc.revision;
      throw new SavedPromptConflictError(null);
    }
    if (held.revision !== expectedRevision) throw new SavedPromptConflictError(held);
    const revision = this.doc.revision + 1;
    this.commit({
      ...this.doc, revision, prompts: this.doc.prompts.filter((record) => record.id !== id),
      tombstones: capTombstones([...withoutTombstone(this.doc.tombstones, id), { id, revision, deleted_at: this.now().toISOString() }]),
    });
    return revision;
  }

  /** The prompts named, in that order, then any not named in theirs; an id not held is passed over */
  reorder(order: readonly string[], expectedRevision: number): SavedPromptsManifest {
    if (expectedRevision !== this.doc.order_revision) throw new SavedPromptOrderConflictError(this.manifest());
    const held = new Map(this.doc.prompts.map((record) => [record.id, record]));
    const named = order.flatMap((id) => held.get(id) ?? []);
    const prompts = [...named, ...this.doc.prompts.filter((record) => !order.includes(record.id))];
    if (prompts.every((record, index) => record === this.doc.prompts[index])) return this.manifest();
    const revision = this.doc.revision + 1;
    this.commit({ ...this.doc, revision, order_revision: revision, prompts });
    return this.manifest();
  }

  /**
   * Takes in the list a release before this one keeps in preferences.json (#121). The first time (no `legacy` yet), only
   * a prompt this store neither holds nor deleted lately is taken, so a move run again after one that failed halfway
   * undoes nothing. After that the list is compared with `legacy`, the list as this store last left it there: a prompt
   * changed or added there since was changed by that release (rolled back to) and is taken over the copy here, and one
   * that left the list was deleted there and is deleted here, but only while the copy here is still the one `legacy`
   * notes. One changed here too since (the list there fell behind: dropped to fit, or a write that failed) keeps its
   * copy here: an edit there is added beside it as a prompt of its own, and a delete there deletes nothing (#123).
   * Every prompt is taken as it is, a title or a count past this store's limits too, so none is lost. Returns how many
   * prompts changed.
   */
  takeLegacy(list: readonly SavedPrompt[]): number {
    const seen = this.doc.legacy;
    const revision = this.doc.revision + 1;
    const at = this.now().toISOString();
    let { prompts, tombstones } = this.doc;
    let changed = 0;
    for (const entry of list) {
      const held = prompts.find((record) => record.id === entry.id);
      const skip = seen === undefined
        ? held !== undefined || tombstones.some((gone) => gone.id === entry.id)
        : seen[entry.id] === legacyPrint(entry) || (held !== undefined && held.title === entry.title && held.prompt === entry.prompt);
      if (skip) continue;
      if (seen !== undefined && held !== undefined && legacyPrint(held) !== seen[entry.id]) {
        // changed here and there: both are kept, the one from there under an id of its own, made from what it holds so a
        // start that takes it again (the list there not yet brought up to date) adds it once
        const id = createHash("sha256").update(`${entry.id}\0${legacyPrint(entry)}`).digest("hex").slice(0, 32);
        if (prompts.some((record) => record.id === id) || tombstones.some((gone) => gone.id === id)) continue;
        const index = prompts.indexOf(held);
        prompts = [...prompts.slice(0, index + 1), { id, title: entry.title, prompt: entry.prompt, revision, updated_at: at }, ...prompts.slice(index + 1)];
        console.log(`Saved prompt "${held.title}" was changed both here and by a release before #119 since its copy in preferences.json was written; both versions are kept`);
        changed += 1;
        continue;
      }
      const record: SavedPromptRecord = { id: entry.id, title: entry.title, prompt: entry.prompt, revision, updated_at: at };
      prompts = held === undefined ? [...prompts, record] : prompts.map((other) => other.id === entry.id ? record : other);
      tombstones = withoutTombstone(tombstones, entry.id);
      changed += 1;
    }
    const listed = new Set(list.map((entry) => entry.id));
    for (const [id, print] of Object.entries(seen ?? {})) {
      const held = prompts.find((record) => record.id === id);
      // a prompt changed here since the list there was noted is kept: its delete there was of an older copy
      if (listed.has(id) || held === undefined || legacyPrint(held) !== print) continue;
      prompts = prompts.filter((record) => record.id !== id);
      tombstones = capTombstones([...withoutTombstone(tombstones, id), { id, revision, deleted_at: at }]);
      changed += 1;
    }
    if (changed > 0) this.commit({ ...this.doc, revision, prompts, tombstones });
    return changed;
  }

  /** Notes `list` as the one now in preferences.json (takeLegacy): no revision, nothing to tell */
  noteLegacy(list: readonly SavedPrompt[]): void {
    if (!this.held || (this.doc.legacy === undefined && this.doc.revision === 0 && list.length === 0)) return;
    const legacy = Object.fromEntries(list.map((entry) => [entry.id, legacyPrint(entry)]));
    if (JSON.stringify(legacy) === JSON.stringify(this.doc.legacy)) return;
    const next = { ...this.doc, legacy };
    writeSavedPrompts(this.dir, next);
    this.doc = next;
  }
}

/**
 * Takes into the store what a release before #119 changed in the list it keeps in preferences.json
 * (`settings.savedPrompts`) since this store last left it there (takeLegacy, #121), and notes that list as the one
 * there now. Run before the PreferenceStore is made; the store's list is then written there by
 * PreferenceStore.writeLegacyPrompts (server/index.ts), which measures it as that release does. Returns false when
 * what is there could not be taken in: it is taken at the next start.
 */
export function migrateSavedPrompts(stateDir: string, store: SavedPromptStore): boolean {
  const path = join(stateDir, "preferences.json");
  let read: ReturnType<typeof readStateDocument>;
  try { read = readStateDocument(path); }
  catch (error) {
    console.error(`Cannot read ${path} (${(error as NodeJS.ErrnoException).code ?? "error"}); its saved prompts are not taken in`);
    return false;
  }
  const settings = read.kind === "json" && isJsonObject(read.value) && isJsonObject(read.value["settings"]) ? read.value["settings"] : null;
  // a preferences.json that is not one is set aside by the PreferenceStore's next save; nothing is taken from it
  if (read.kind !== "missing" && settings === null) return true;
  const listed = settings !== null && Object.hasOwn(settings, "savedPrompts") ? sanitizeSavedPrompts(settings["savedPrompts"]) : null;
  try {
    if (listed !== null) {
      const taken = store.takeLegacy(listed);
      if (taken > 0) console.log(`Took ${taken} saved prompt change(s) from ${path} into ${join(stateDir, SAVED_PROMPTS_FILE)}`);
    }
    store.noteLegacy(listed ?? []);
  } catch (error) {
    console.error(`Cannot take the saved prompts in ${path} into ${join(stateDir, SAVED_PROMPTS_FILE)}: ${error instanceof Error ? error.message : String(error)}; they are taken at the next start`);
    return false;
  }
  return true;
}

interface LegacyPrompts { writeLegacyPrompts(list: readonly SavedPrompt[]): boolean; legacyPrompts(): SavedPrompt[] | null }

/**
 * Writes the store's list into preferences.json for a release before #119 (#121), then notes the list that is there
 * now, whether it fit or not: what is noted is always what that release would read, so the next start takes in only
 * what it changed (a copy dropped to fit is noted as none, and an empty list written there deletes nothing).
 */
export function keepLegacyPrompts(store: SavedPromptStore, preferences: LegacyPrompts): void {
  if (!store.held) return;
  try {
    if (!preferences.writeLegacyPrompts(store.list())) console.error("The saved prompts do not fit in preferences.json beside the shared settings; a release before #119 rolled back to shows them as they were last written there");
  }
  catch (error) { console.error(`Cannot write the saved prompts into preferences.json for a release before #119: ${error instanceof Error ? error.message : String(error)}; the copy there is brought up to date at the next start`); }
  noteLegacyPrompts(store, preferences);
}

/** Notes the list preferences.json holds now for a release before #119 (after any save of it, server/index.ts) */
export function noteLegacyPrompts(store: SavedPromptStore, preferences: LegacyPrompts): void {
  const list = preferences.legacyPrompts();
  if (list === null) return;
  try { store.noteLegacy(list); }
  catch (error) { console.error(`Cannot note the saved prompts in preferences.json: ${error instanceof Error ? error.message : String(error)}; they are noted at the next start`); }
}

function idOf(url: URL): string | null {
  const id = url.searchParams.get("id");
  return savedPromptId(id) ? id : null;
}

/** /api/saved-prompts and below. A watching device's writes are refused before this (dispatch.ts). */
export async function handleSavedPromptsRequest(request: Request, url: URL, store: SavedPromptStore): Promise<Response> {
  const reply = (body: unknown, status = 200) => jsonResponse(body, status, { "cache-control": "no-store" });
  const failed = (error: unknown): Response => {
    if (error instanceof SavedPromptConflictError) return reply(savedPromptConflict(error.current), 409);
    if (error instanceof SavedPromptOrderConflictError) return reply(savedPromptOrderConflict(error.current), 409);
    if (error instanceof SavedPromptRefused) return reply({ error: { code: error.code, message: error.message } }, error.code === "too_large" ? 413 : error.code === "too_many" ? 409 : 400);
    return reply({ error: { code: "saved_prompts_unwritable", message: error instanceof Error ? error.message : String(error) } }, 500);
  };
  const body = async (): Promise<unknown | Response> => {
    const tooLarge = () => reply({ error: { code: "too_large", message: `A saved prompt is at most ${MAX_SAVED_PROMPT_BYTES / 1024} KB` } }, 413);
    const announced = Number(request.headers.get("content-length"));
    if (Number.isFinite(announced) && announced > MAX_BODY_BYTES) return tooLarge();
    const text = await request.text();
    if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) return tooLarge();
    try { return JSON.parse(text); } catch { return badRequest("invalid_json", "The body is not JSON"); }
  };
  // what cannot be read is not answered as nothing: a device would drop every prompt it holds
  if (store.unavailable !== null) return reply({ error: { code: "saved_prompts_unavailable", message: store.unavailable } }, 503);
  if (url.pathname === "/api/saved-prompts") {
    if (request.method !== "GET") return reply({ error: { code: "method_not_allowed", message: "Use GET /api/saved-prompts" } }, 405);
    return reply(store.manifest());
  }
  if (url.pathname === "/api/saved-prompts/order") {
    if (request.method !== "PUT") return reply({ error: { code: "method_not_allowed", message: "Use PUT /api/saved-prompts/order" } }, 405);
    const raw = await body();
    if (raw instanceof Response) return raw;
    const order = savedPromptOrderBody(raw);
    if (order === null) return badRequest("invalid_body", "Send { order: string[], expected_revision: non-negative safe integer }");
    try { return reply(store.reorder(order.order, order.expected_revision)); } catch (error) { return failed(error); }
  }
  if (url.pathname !== "/api/saved-prompts/prompt") return reply({ error: { code: "not_found", message: "not found" } }, 404);
  if (request.method === "GET") {
    const id = idOf(url);
    if (id === null) return badRequest("invalid_id", "Send ?id=<saved prompt id>");
    const record = store.prompt(id);
    return record === null ? reply({ error: { code: "not_found", message: "No saved prompt has this id" } }, 404) : reply(record);
  }
  if (request.method === "PUT") {
    const raw = await body();
    if (raw instanceof Response) return raw;
    const put = savedPromptPutBody(raw);
    if (put === null) return badRequest("invalid_body", "Send { id, title, prompt, expected_revision: non-negative safe integer (0 for a new prompt) }");
    try {
      const record = store.put({ id: put.id, title: put.title, prompt: put.prompt }, put.expected_revision);
      return reply({ prompt: record, revision: store.revision });
    } catch (error) { return failed(error); }
  }
  if (request.method === "DELETE") {
    const id = idOf(url);
    const expected = Number(url.searchParams.get("expected_revision") ?? Number.NaN);
    if (id === null || !Number.isSafeInteger(expected) || expected < 0) return badRequest("invalid_query", "Send ?id=<saved prompt id>&expected_revision=<revision>");
    try { return reply({ revision: store.remove(id, expected) }); } catch (error) { return failed(error); }
  }
  return reply({ error: { code: "method_not_allowed", message: "Use GET, PUT or DELETE /api/saved-prompts/prompt" } }, 405);
}
