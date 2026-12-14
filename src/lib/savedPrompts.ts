/**
 * The saved prompts on this device (shared/saved-prompts.ts), synced with the server prompt by prompt, apart from the
 * shared preferences (#119). What the server held when last read and what was changed here but not sent yet (the
 * outbox) are kept in localStorage (`ovis:saved-prompts`), so a reload or a relaunched app keeps an unsent change and
 * sends it once the server takes it; nothing read from the server writes over a prompt that is in the outbox.
 *
 * A pull reads the manifest and only the prompts whose revision differs from the copy here, on start, on each
 * `saved-prompts` notice (the stream sends one as it opens, so a reconnect pulls too) and after a send. A write goes
 * over the revision it was made on: a prompt changed elsewhere since answers 409, kept as a conflict the dialog lets
 * the user settle (keep theirs or this device's). A refusal (too large, too many) waits for the user; a failure to
 * reach the server is retried.
 */
import { useSyncExternalStore } from "react";
import { rebasePreferenceList } from "../../shared/preferences-list.ts";
import { sanitizeSavedPrompts, type SavedPrompt, type SavedPromptRecord, type SavedPromptsManifest } from "../../shared/saved-prompts.ts";
import {
  ApiError, deleteSavedPrompt, fetchSavedPrompt, fetchSavedPromptsManifest, saveSavedPrompt, saveSavedPromptOrder,
  SavedPromptConflictError, SavedPromptOrderConflictError,
} from "./api.ts";

export const SAVED_PROMPTS_STORAGE_KEY = "ovis:saved-prompts";
const RETRY_MS = 5_000;
const RETRY_MAX_MS = 60_000;
const SEND_AFTER_MS = 300;
const MAX_ORDER_CONFLICTS = 3;

interface Known { title: string; prompt: string; revision: number }
type Op = { kind: "put"; title: string; prompt: string; base: number } | { kind: "delete"; base: number };
interface OrderOp { order: string[]; base: number; reference: string[] }

/** What is kept in localStorage */
export interface SavedPromptsRecord {
  version: 1;
  /** the manifest's revision when it was last read; -1 before the first read */
  revision: number;
  order_revision: number;
  order: string[];
  known: Record<string, Known>;
  outbox: Record<string, Op>;
  order_op: OrderOp | null;
  /**
   * The list a page of a release before #119 had not sent when it went (preferencesSync.ts), waiting for the next read:
   * each prompt in it that differs from the server's then goes to the outbox (#121)
   */
  carried?: SavedPrompt[];
}

const EMPTY: SavedPromptsRecord = { version: 1, revision: -1, order_revision: 0, order: [], known: {}, outbox: {}, order_op: null };

export interface SavedPromptsApi {
  manifest(): Promise<SavedPromptsManifest | null>;
  prompt(id: string): Promise<SavedPromptRecord | null>;
  put(entry: SavedPrompt, expectedRevision: number): Promise<SavedPromptRecord>;
  remove(id: string, expectedRevision: number): Promise<void>;
  order(order: string[], expectedRevision: number): Promise<SavedPromptsManifest>;
}

const httpApi: SavedPromptsApi = {
  manifest: fetchSavedPromptsManifest,
  prompt: fetchSavedPrompt,
  put: (entry, expected) => saveSavedPrompt({ ...entry, expected_revision: expected }),
  remove: deleteSavedPrompt,
  order: (order, expected) => saveSavedPromptOrder({ order, expected_revision: expected }),
};

/** Why a change here is not on the server: the dialog says it beside the prompt, with Retry */
export interface SavedPromptFailure {
  id: string;
  kind: "put" | "delete" | "order";
  error: unknown;
  /** the server could not be reached: tried again on its own, and the failure goes once it is sent */
  transient: boolean;
}
/** A prompt changed (`current`) or deleted (null) on another device since the change here was made on it */
export interface SavedPromptClash { id: string; kind: "put" | "delete"; current: SavedPromptRecord | null }

export interface SavedPromptsView {
  prompts: readonly SavedPrompt[];
  /** prompts changed here and not on the server yet */
  unsent: ReadonlySet<string>;
  failures: readonly SavedPromptFailure[];
  clashes: readonly SavedPromptClash[];
  /** a send or a read is under way */
  busy: boolean;
  /** the server keeps no saved prompts of its own (an older one): what is saved here stays here */
  unsupported: boolean;
}

function readRecord(storage: Storage | null): SavedPromptsRecord {
  try {
    const raw = storage?.getItem(SAVED_PROMPTS_STORAGE_KEY);
    if (!raw) return EMPTY;
    const value = JSON.parse(raw) as Partial<SavedPromptsRecord>;
    if (value.version !== 1 || typeof value.known !== "object" || typeof value.outbox !== "object" || !Array.isArray(value.order)) return EMPTY;
    return { ...EMPTY, ...value } as SavedPromptsRecord;
  } catch {
    return EMPTY;
  }
}

export class SavedPromptsSync {
  private record: SavedPromptsRecord;
  private readonly listeners = new Set<() => void>();
  private failures = new Map<string, SavedPromptFailure>();
  private clashes = new Map<string, SavedPromptClash>();
  private busy = false;
  private unsupported = false;
  private running: Promise<void> | null = null;
  private again = false;
  private pullWanted = true;
  private started = false;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private sendTimer: ReturnType<typeof setTimeout> | undefined;
  private retryWait = RETRY_MS;
  private snapshot: SavedPromptsView | null = null;

  constructor(private readonly api: SavedPromptsApi = httpApi, private readonly storage: () => Storage | null = () => {
    try { return window.localStorage; } catch { return null; }
  }) {
    this.record = readRecord(this.storage());
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  view = (): SavedPromptsView => {
    if (this.snapshot !== null) return this.snapshot;
    const { record } = this;
    const order = record.order_op?.order ?? record.order;
    const ids = [...order, ...Object.keys(record.outbox).filter((id) => !order.includes(id))];
    const prompts: SavedPrompt[] = [];
    for (const id of new Set(ids)) {
      const op = record.outbox[id];
      if (op?.kind === "delete") continue;
      const entry = op?.kind === "put" ? op : record.known[id];
      if (entry) prompts.push({ id, title: entry.title, prompt: entry.prompt });
    }
    this.snapshot = {
      prompts,
      unsent: new Set(Object.keys(record.outbox)),
      failures: [...this.failures.values()],
      clashes: [...this.clashes.values()],
      busy: this.busy,
      unsupported: this.unsupported,
    };
    return this.snapshot;
  };

  private changed(persist: boolean): void {
    this.snapshot = null;
    if (persist) {
      try { this.storage()?.setItem(SAVED_PROMPTS_STORAGE_KEY, JSON.stringify(this.record)); } catch {}
    }
    for (const listener of [...this.listeners]) listener();
  }

  /** Another tab of this browser wrote the record */
  reload(): void {
    this.record = readRecord(this.storage());
    this.changed(false);
  }

  start(): void {
    if (this.started) return;
    this.started = true;
    this.pullWanted = true;
    void this.run();
  }

  stop(): void {
    this.started = false;
    clearTimeout(this.retryTimer);
    clearTimeout(this.sendTimer);
  }

  /** A `saved-prompts` notice: the store is at `revision` */
  notice(revision: number): void {
    if (revision === this.record.revision && Object.keys(this.record.outbox).length === 0 && this.record.order_op === null) return;
    this.pullWanted = true;
    void this.run();
  }

  /** Saves a prompt here, new (no id) or edited, and sends it */
  save(entry: { id: string | null; title: string; prompt: string }): string {
    const id = entry.id ?? crypto.randomUUID();
    const held = this.record.outbox[id];
    const base = held?.base ?? this.record.known[id]?.revision ?? 0;
    this.record = { ...this.record, outbox: { ...this.record.outbox, [id]: { kind: "put", title: entry.title, prompt: entry.prompt, base } } };
    this.failures.delete(id);
    this.changed(true);
    this.soon();
    return id;
  }

  remove(id: string): void {
    const { [id]: held, ...rest } = this.record.outbox;
    const known = this.record.known[id];
    // a prompt made here and never sent goes with nothing to tell
    const outbox = known === undefined && (held === undefined || held.base === 0) ? rest : { ...rest, [id]: { kind: "delete" as const, base: held?.base ?? known!.revision } };
    this.record = { ...this.record, outbox };
    this.failures.delete(id);
    this.clashes.delete(id);
    this.changed(true);
    this.soon();
  }

  /** The saved prompts a page of a release before #119 had not sent (`settings.savedPrompts`), taken in at the next read */
  adoptUnsent(list: unknown): void {
    const carried = sanitizeSavedPrompts(list);
    if (carried.length === 0) return;
    this.record = { ...this.record, carried };
    this.changed(true);
    this.pullWanted = true;
    this.soon();
  }

  reorder(order: string[]): void {
    const op = this.record.order_op;
    this.record = { ...this.record, order_op: { order, base: op?.base ?? this.record.order_revision, reference: op?.reference ?? this.record.order } };
    this.failures.delete("order");
    this.changed(true);
    this.soon();
  }

  /** Retry what failed, now */
  retry(): void {
    this.failures.clear();
    this.retryWait = RETRY_MS;
    clearTimeout(this.retryTimer);
    this.pullWanted = true;
    this.changed(false);
    void this.run();
  }

  /** Drops the unsent change to `id` ("order" for the order): the server's copy stands */
  discard(id: string): void {
    if (id === "order") this.record = { ...this.record, order_op: null };
    else {
      const { [id]: _dropped, ...outbox } = this.record.outbox;
      this.record = { ...this.record, outbox };
    }
    this.failures.delete(id);
    this.clashes.delete(id);
    this.changed(true);
  }

  /** Settles a clash: this device's change goes over the other one, or the other one is taken */
  settle(id: string, keep: "mine" | "theirs"): void {
    const clash = this.clashes.get(id);
    if (!clash) return;
    this.clashes.delete(id);
    const op = this.record.outbox[id];
    if (keep === "theirs" || op === undefined) {
      const { [id]: _dropped, ...outbox } = this.record.outbox;
      const { [id]: _was, ...known } = this.record.known;
      const current = clash.current;
      this.record = { ...this.record, outbox, known: current === null ? known : { ...known, [id]: { title: current.title, prompt: current.prompt, revision: current.revision } } };
    } else if (op.kind === "delete" && clash.current === null) {
      const { [id]: _dropped, ...outbox } = this.record.outbox;
      const { [id]: _was, ...known } = this.record.known;
      this.record = { ...this.record, outbox, known };
    } else {
      this.record = { ...this.record, outbox: { ...this.record.outbox, [id]: { ...op, base: clash.current?.revision ?? 0 } } };
    }
    this.changed(true);
    void this.run();
  }

  private soon(): void {
    clearTimeout(this.sendTimer);
    // before the app is in (or in a test of the dialog alone) a change waits in the outbox
    if (!this.started) return;
    this.sendTimer = setTimeout(() => { void this.run(); }, SEND_AFTER_MS);
  }

  private later(): void {
    clearTimeout(this.retryTimer);
    if (!this.started) return;
    this.retryTimer = setTimeout(() => { this.pullWanted = true; void this.run(); }, this.retryWait);
    this.retryWait = Math.min(this.retryWait * 2, RETRY_MAX_MS);
  }

  /** One pass after another while something asks for one; resolves when none is left */
  run(): Promise<void> {
    if (this.running) { this.again = true; return this.running; }
    this.running = (async () => {
      this.busy = true;
      this.changed(false);
      try {
        do {
          this.again = false;
          const ok = await this.pass();
          if (!ok) { this.later(); break; }
        } while (this.again);
      } finally {
        this.running = null;
        this.busy = false;
        this.changed(false);
      }
    })();
    return this.running;
  }

  /** false when the server could not be reached: the pass is tried again later */
  private async pass(): Promise<boolean> {
    if (this.pullWanted) {
      const pulled = await this.pull();
      if (pulled === "unsupported") return true;
      if (pulled !== "ok") {
        // what waits to be sent says why it is not sent yet
        for (const id of Object.keys(this.record.outbox)) if (!this.failures.has(id)) this.failures.set(id, { id, kind: this.record.outbox[id]!.kind, error: pulled.error, transient: true });
        if (this.record.order_op !== null && !this.failures.has("order")) this.failures.set("order", { id: "order", kind: "order", error: pulled.error, transient: true });
        this.changed(false);
        return false;
      }
      this.pullWanted = false;
    }
    if (this.unsupported) return true;
    const sent = await this.flush();
    for (const failure of [...this.failures.values()]) {
      const waiting = failure.id === "order" ? this.record.order_op !== null : this.record.outbox[failure.id] !== undefined;
      if (!waiting) this.failures.delete(failure.id);
    }
    if (sent === "unreachable") return false;
    if (sent === "sent") {
      this.pullWanted = true;
      this.again = true;
    }
    this.retryWait = RETRY_MS;
    return true;
  }

  private async pull(): Promise<"ok" | "unsupported" | { error: unknown }> {
    let manifest: SavedPromptsManifest | null;
    try { manifest = await this.api.manifest(); }
    catch (error) { return { error }; }
    if (manifest === null) {
      this.unsupported = true;
      this.changed(false);
      return "unsupported";
    }
    this.unsupported = false;
    const ids = manifest.prompts.map((entry) => entry.id);
    const known: Record<string, Known> = {};
    for (const entry of manifest.prompts) {
      const held = this.record.known[entry.id];
      if (held?.revision === entry.revision) { known[entry.id] = held; continue; }
      if (this.record.outbox[entry.id] !== undefined && held !== undefined) {
        // changed elsewhere while a change here waits: the copy read before stays its base, and the send meets the 409
        known[entry.id] = held;
        continue;
      }
      let record: SavedPromptRecord | null;
      try { record = await this.api.prompt(entry.id); }
      catch (error) { return { error }; }
      if (record !== null) known[entry.id] = { title: record.title, prompt: record.prompt, revision: record.revision };
    }
    const op = this.record.order_op;
    const orderOp = op === null || op.base === manifest.order_revision ? op
      : { order: rebasePreferenceList(op.reference, op.order, ids), base: manifest.order_revision, reference: ids };
    this.record = { ...this.record, revision: manifest.revision, order_revision: manifest.order_revision, order: ids, known, order_op: orderOp };
    if (this.record.carried !== undefined) {
      // only what differs from the server's copy: a prompt deleted there since is not brought back, and nothing is deleted.
      // That page carried its whole list, edited or not, and on no revision this page knows: a prompt the server holds is
      // sent over revision 0, so its 409 lets the user keep it or take the server's instead of writing over a newer edit
      const { carried, ...rest } = this.record;
      const outbox = { ...rest.outbox };
      for (const entry of Array.isArray(carried) ? carried : []) {
        const held = known[entry.id];
        if (outbox[entry.id] !== undefined || manifest.tombstones.some((gone) => gone.id === entry.id) || (held !== undefined && held.title === entry.title && held.prompt === entry.prompt)) continue;
        outbox[entry.id] = { kind: "put", title: entry.title, prompt: entry.prompt, base: 0 };
      }
      this.record = { ...rest, outbox };
    }
    this.changed(true);
    return "ok";
  }

  /** Sends the outbox, a prompt at a time, then the order */
  private async flush(): Promise<"idle" | "sent" | "unreachable"> {
    let sent = false;
    for (const id of Object.keys(this.record.outbox)) {
      if (this.clashes.has(id) || this.failures.get(id)?.transient === false) continue;
      const op = this.record.outbox[id]!;
      try {
        if (op.kind === "put") {
          const record = await this.api.put({ id, title: op.title, prompt: op.prompt }, op.base);
          this.taken(id, op, { title: record.title, prompt: record.prompt, revision: record.revision });
        } else {
          await this.api.remove(id, op.base);
          this.taken(id, op, null);
        }
        sent = true;
      } catch (error) {
        const outcome = this.refused(id, op, error);
        if (outcome === "unreachable") return "unreachable";
        if (outcome === "taken") sent = true;
      }
    }
    for (let conflicts = 0; this.record.order_op !== null && this.failures.get("order")?.transient !== false && conflicts <= MAX_ORDER_CONFLICTS;) {
      const op = this.record.order_op;
      try {
        const manifest = await this.api.order(op.order, op.base);
        const still = this.record.order_op === op;
        this.failures.delete("order");
        this.record = { ...this.record, order: manifest.prompts.map((entry) => entry.id), order_revision: manifest.order_revision, order_op: still ? null : { ...this.record.order_op!, base: manifest.order_revision, reference: manifest.prompts.map((entry) => entry.id) } };
        this.changed(true);
        sent = true;
        if (still) break;
      } catch (error) {
        if (error instanceof SavedPromptOrderConflictError) {
          conflicts += 1;
          const ids = error.current.prompts.map((entry) => entry.id);
          const now = this.record.order_op!;
          this.record = { ...this.record, order_op: { order: rebasePreferenceList(now.reference, now.order, ids), base: error.current.order_revision, reference: ids } };
          this.changed(true);
          continue;
        }
        if (this.unreachable(error)) {
          this.failures.set("order", { id: "order", kind: "order", error, transient: true });
          this.changed(false);
          return "unreachable";
        }
        if (this.forbidden(error)) return "idle";
        this.failures.set("order", { id: "order", kind: "order", error, transient: false });
        this.changed(false);
      }
    }
    return sent ? "sent" : "idle";
  }

  /** The server took `op`: the outbox drops it, unless the prompt was changed again meanwhile, which then goes over what was taken */
  private taken(id: string, op: Op, record: Known | null): void {
    const { [id]: _was, ...known } = this.record.known;
    const now = this.record.outbox[id];
    const { [id]: _sent, ...outbox } = this.record.outbox;
    this.record = {
      ...this.record,
      known: record === null ? known : { ...known, [id]: record },
      outbox: now === op || now === undefined ? outbox : { ...outbox, [id]: now.kind === "put" ? { ...now, base: record?.revision ?? 0 } : { ...now, base: record?.revision ?? now.base } },
    };
    this.failures.delete(id);
    this.changed(true);
  }

  private unreachable(error: unknown): boolean {
    return !(error instanceof ApiError) || error.status >= 500 || error.status === 408 || error.status === 429;
  }

  /** An older server (404): what is saved here stays here. A refusal (403, a watching device among others) is held like any other, never dropped */
  private forbidden(error: unknown): boolean {
    if (!(error instanceof ApiError) || error.status !== 404) return false;
    this.unsupported = true;
    this.changed(false);
    return true;
  }

  private refused(id: string, op: Op, error: unknown): "unreachable" | "taken" | "held" {
    if (error instanceof SavedPromptConflictError) {
      const current = error.current;
      // a send of this same change whose answer was lost, or another tab of this browser that sent it first
      if (op.kind === "put" && current !== null && current.title === op.title && current.prompt === op.prompt) {
        this.taken(id, op, { title: current.title, prompt: current.prompt, revision: current.revision });
        return "taken";
      }
      if (op.kind === "delete" && current === null) {
        this.taken(id, op, null);
        return "taken";
      }
      this.clashes.set(id, { id, kind: op.kind, current });
      this.changed(false);
      return "held";
    }
    if (this.unreachable(error)) {
      this.failures.set(id, { id, kind: op.kind, error, transient: true });
      this.changed(false);
      return "unreachable";
    }
    if (this.forbidden(error)) return "held";
    this.failures.set(id, { id, kind: op.kind, error, transient: false });
    this.changed(false);
    return "held";
  }
}

export const savedPrompts = new SavedPromptsSync();

if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => { if (event.key === SAVED_PROMPTS_STORAGE_KEY) savedPrompts.reload(); });
  window.addEventListener("online", () => savedPrompts.retry());
}

export function useSavedPrompts(sync: SavedPromptsSync = savedPrompts): SavedPromptsView {
  return useSyncExternalStore(sync.subscribe, sync.view, sync.view);
}
