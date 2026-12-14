import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { MAX_PREFERENCES_BYTES, nextTabLabels, normalizeThemeChange, preferencesConflict, preferencesPutBody, sharedPreferencesBody, type PreferencesChange, type SharedPreferences } from "../shared/preferences.ts";
import { badRequest, isJsonObject, jsonResponse } from "./http.ts";
import { damagedCopy, readStateDocument, writeStateDocument } from "./state-document.ts";
import { harnessToolSetting, parseHarnessSetting } from "../shared/harness-tool.ts";
import { AgentToolPolicyFile } from "./agent-tools/policy-file.ts";
import { sanitizeSavedPrompts, type SavedPrompt } from "../shared/saved-prompts.ts";

export const STATE_ID_FILE = "preferences-id.json";
const STATE_ID = /^[0-9a-f]{32}$/;

export function readStateId(dir: string): string | null | undefined {
  const read = readStateDocument(join(dir, STATE_ID_FILE));
  if (read.kind === "missing") return undefined;
  const id = read.kind === "json" && isJsonObject(read.value) ? read.value["state_id"] : undefined;
  return typeof id === "string" && STATE_ID.test(id) ? id : null;
}

export function writeStateId(dir: string, id: string): void {
  writeStateDocument(join(dir, STATE_ID_FILE), `${JSON.stringify({ state_id: id }, null, 2)}\n`, false);
}
const byteLength = (text: string): number => new TextEncoder().encode(text).length;
/** the setting a release before #119 kept the saved prompts in, still written for it (#121) */
const LEGACY_PROMPTS = "savedPrompts";
/** Whether a release before #119 saves `doc`: it refuses every save past 64 KB, dropping only its tab labels to fit */
const legacyFits = ({ tab_labels: _dropped, ...doc }: SharedPreferences): boolean => byteLength(JSON.stringify(doc)) <= MAX_PREFERENCES_BYTES;

export class PreferencesTooLarge extends Error {
  constructor() { super(`Shared preferences are at most ${MAX_PREFERENCES_BYTES / 1024} KB`); }
}

class PreferencesRevisionConflict extends Error {}

/**
 * The muted panes are always in the document, empty while nothing is muted: a server with none
 * stored reads as none muted, without a write or a new revision, so a browser tells a server that
 * keeps the list from an older one by the list being there. They are stored in a document of their
 * own, muted-panes.json, not in preferences.json: a release from before them rewrites
 * preferences.json whole on its next save (a rollback, a downgrade), and would erase a list kept
 * there. preferences.json keeps the shape every release reads and writes. The tab labels
 * (`tab_labels`) are kept apart in tab-labels.json for the same reason; they are only ever added
 * (mergeTabLabels), and are absent from the document while none is kept. The state folder's id
 * (`state_id`) is made at the first save and kept in preferences-id.json, apart for the same reason:
 * a browser tells a folder that started over by it. A damaged one is left as it is and no id is sent
 * (browsers then go by the revision): a new one would tell them the folder started over when it did not.
 */
export class PreferenceStore {
  private current: SharedPreferences = { revision: 0, settings: {}, muted_panes: [] };
  private readonly path: string;
  private readonly mutesPath: string;
  private readonly labelsPath: string;
  private readonly stateDir: string;
  private stateId: string | null | undefined;
  private readonly agentPolicy: AgentToolPolicyFile;
  private readonly listeners = new Set<(preferences: SharedPreferences) => void>();
  private unsettled = true;
  private mutesUnsettled = true;
  private labelsUnsettled = true;
  /** preferences.json was read or written: until then the saved prompts it holds are not known (legacyPrompts) */
  private read = false;
  constructor(stateDir: string) {
    this.path = join(stateDir, "preferences.json");
    this.mutesPath = join(stateDir, "muted-panes.json");
    this.labelsPath = join(stateDir, "tab-labels.json");
    this.stateDir = stateDir;
    this.agentPolicy = new AgentToolPolicyFile(stateDir);
    try {
      this.stateId = readStateId(stateDir);
      if (this.stateId === null) console.error(`${join(stateDir, STATE_ID_FILE)} is not a state folder id; none is sent until it is repaired or removed and the server restarts`);
    } catch (error) {
      this.stateId = null;
      console.error(`Cannot read ${join(stateDir, STATE_ID_FILE)} (${(error as NodeJS.ErrnoException).code ?? "error"}); no state folder id is sent`);
    }
    try {
      const held = this.readDisk();
      if (held) this.current = held;
      this.read = held !== null;
    } catch (error) {
      console.error(`Cannot read ${this.path} (${(error as NodeJS.ErrnoException).code ?? "error"}); shared preferences start empty and are not saved until it can be read`);
    }
    if (typeof this.stateId === "string") this.current = { ...this.current, state_id: this.stateId };
    const policy = this.agentPolicy.read(this.current.settings.agentHarnessTool);
    if (policy !== undefined) this.current.settings.agentHarnessTool = policy;
    try {
      this.current = { ...this.current, muted_panes: this.readMutes() ?? [] };
    } catch (error) {
      console.error(`Cannot read ${this.mutesPath} (${(error as NodeJS.ErrnoException).code ?? "error"}); no pane starts muted and the list is not saved until it can be read`);
    }
    try {
      const labels = this.current.settings.autoTabNames === false ? null : this.readLabels();
      if (labels !== null && Object.keys(labels).length > 0) this.current = { ...this.current, tab_labels: labels };
    } catch (error) {
      console.error(`Cannot read ${this.labelsPath} (${(error as NodeJS.ErrnoException).code ?? "error"}); no tab starts with a label from its first message and none is saved until it can be read`);
    }
  }

  private readLabels(): Record<string, string> | null {
    const read = readStateDocument(this.labelsPath);
    if (read.kind === "missing") return {};
    const labels = read.kind === "json" && isJsonObject(read.value) ? sharedPreferencesBody({ settings: {}, tab_labels: read.value["tab_labels"] ?? {} })?.tab_labels : undefined;
    if (labels === undefined) {
      console.error(`${this.labelsPath} is not a tab labels document; no tab has a label from it, and the next one keeps it as ${damagedCopy(this.labelsPath)}`);
      return null;
    }
    return labels;
  }

  private readMutes(): string[] | null {
    const read = readStateDocument(this.mutesPath);
    if (read.kind === "missing") return [];
    const list = read.kind === "json" && isJsonObject(read.value) ? sharedPreferencesBody({ settings: {}, muted_panes: read.value["muted_panes"] })?.muted_panes : undefined;
    if (list === undefined) {
      console.error(`${this.mutesPath} is not a muted panes list; no pane is muted, and the next mute keeps it as ${damagedCopy(this.mutesPath)}`);
      return null;
    }
    return list;
  }

  private readDisk(): SharedPreferences | null | undefined {
    const read = readStateDocument(this.path);
    if (read.kind === "missing") return undefined;
    const parsed = read.kind === "json" ? read.value : undefined;
    const body = sharedPreferencesBody(parsed);
    if (body === null) {
      console.error(`${this.path} is ${read.kind === "malformed" ? "not JSON" : "not a preferences document"}; the next change keeps it as ${damagedCopy(this.path)}`);
      return null;
    }
    const revision = isJsonObject(parsed) && Number.isSafeInteger(parsed["revision"]) ? parsed["revision"] as number : 0;
    const stored = isJsonObject(parsed) && isJsonObject(parsed["settings"]) ? parsed["settings"] : {};
    // the saved prompts as a release before #119 reads them (writeLegacyPrompts): kept in the document and sent with it, so
    // a page of that release still open takes the list as it is now, and every save writes it back (#121)
    const settings = Object.hasOwn(stored, "savedPrompts") ? { ...body.settings, [LEGACY_PROMPTS]: stored["savedPrompts"] } : body.settings;
    const labels = this.current.tab_labels;
    return { revision: Math.max(0, revision), ...(typeof this.stateId === "string" ? { state_id: this.stateId } : {}), settings, ...(body.pins === undefined ? {} : { pins: body.pins }), muted_panes: this.current.muted_panes, ...(labels === undefined ? {} : { tab_labels: labels }) };
  }

  get(): SharedPreferences { return this.current; }
  get paneRunEpoch(): string | null { return this.agentPolicy.paneRunEpoch; }

  /**
   * Saves the saved prompts into the document as a release before #119 kept them, for that release to read after a
   * rollback (#121): a save with a revision, sent to every listener, so a page of that release still open takes the
   * list. False, with nothing saved, when the document would then pass the 64 KB that release holds it to (it would
   * refuse every save of the shared settings); true when the document now holds `list`.
   */
  writeLegacyPrompts(list: readonly SavedPrompt[]): boolean {
    const held = (this.current.settings as Record<string, unknown>)[LEGACY_PROMPTS];
    if (JSON.stringify(held ?? []) === JSON.stringify(list)) return true;
    if (!legacyFits({ ...this.current, revision: this.current.revision + 1, settings: { ...this.current.settings, [LEGACY_PROMPTS]: list } as SharedPreferences["settings"] })) return false;
    // a save of its own, with a revision: a page of that release still open takes the new list instead of keeping one
    // from before, which it would write back over this one after a rollback
    this.set({ settings: { [LEGACY_PROMPTS]: list } as PreferencesChange["settings"] });
    return JSON.stringify(this.legacyPrompts()) === JSON.stringify(list);
  }

  /**
   * The saved prompts the document holds for a release before #119 now (none once a save dropped them to fit); null
   * while preferences.json could not be read and nothing was written over it yet, when what it holds is not known
   */
  legacyPrompts(): SavedPrompt[] | null { return this.read ? sanitizeSavedPrompts((this.current.settings as Record<string, unknown>)[LEGACY_PROMPTS]) : null; }

  set(change: PreferencesChange, expectedRevision?: number): SharedPreferences {
    const changingPolicy = Object.hasOwn(change.settings, "agentHarnessTool");
    const policy = changingPolicy ? parseHarnessSetting(change.settings.agentHarnessTool) : undefined;
    if (policy === null) throw new Error("Invalid agent harness policy.");
    let base = this.current;
    let keepDamaged = false;
    if (this.unsettled) {
      const held = this.readDisk();
      if (held) base = held;
      keepDamaged = held === null;
    }
    if (expectedRevision !== undefined && expectedRevision !== base.revision) {
      if (base.revision !== this.current.revision) {
        const policy = this.current.settings.agentHarnessTool;
        this.current = { ...base, settings: { ...base.settings, ...(policy === undefined ? {} : { agentHarnessTool: policy }) } };
      }
      throw new PreferencesRevisionConflict();
    }
    let labelsUnreadable = false;
    const wasOff = base.settings.autoTabNames === false;
    if (this.labelsUnsettled && (wasOff || change.tab_labels !== undefined || change.tab_labels_removed !== undefined || change.settings.autoTabNames === false)) {
      try {
        const held = this.readLabels();
        if (held !== null && Object.keys(held).length > 0 && !wasOff) base = { ...base, tab_labels: held };
      } catch (error) {
        console.error(`Cannot read ${this.labelsPath} (${(error as NodeJS.ErrnoException).code ?? "error"}); the change is saved without the tab labels`);
        labelsUnreadable = true;
      }
    }
    if (labelsUnreadable) {
      const { tab_labels: _added, tab_labels_removed: _removed, ...rest } = change;
      change = rest;
      const { tab_labels: _held, ...without } = base;
      base = without;
    }
    if (this.stateId === undefined) {
      // the folder's first save names it, before anything else is written: a save whose id cannot be
      // kept fails, so no document goes out that a browser could take for a folder's without one. An id
      // another server on this folder wrote since this one started is taken, never written over
      this.stateId = readStateId(this.stateDir);
      if (this.stateId === undefined) {
        const id = randomUUID().replaceAll("-", "");
        writeStateId(this.stateDir, id);
        this.stateId = id;
      }
    }
    const stateId = this.stateId ?? undefined;
    change = normalizeThemeChange(base.settings, change);
    const pins = change.pins ?? base.pins;
    const muted = change.muted_panes ?? base.muted_panes ?? [];
    const settings = { ...base.settings, ...change.settings };
    if (policy) settings.agentHarnessTool = policy;
    else if (this.current.settings.agentHarnessTool !== undefined) settings.agentHarnessTool = this.current.settings.agentHarnessTool;
    const labels = labelsUnreadable ? undefined : nextTabLabels(base.tab_labels, change, settings);
    let kept = labels !== undefined && Object.keys(labels).length > 0 ? labels : undefined;
    const document = (): SharedPreferences => ({ revision: base.revision + 1, ...(stateId === undefined ? {} : { state_id: stateId }), settings, ...(pins === undefined ? {} : { pins }), muted_panes: muted, ...(kept === undefined ? {} : { tab_labels: kept }) });
    const labelsHeld = base.tab_labels;
    // the saved prompts' copy goes where it would push the document past what a release before #119 saves (#121)
    if (LEGACY_PROMPTS in settings && !legacyFits(document())) {
      delete (settings as Record<string, unknown>)[LEGACY_PROMPTS];
      console.error(`The saved prompts no longer fit in ${this.path} beside the shared settings; a release before #119 rolled back to shows none`);
    }
    let labelsFit = true;
    if (kept !== undefined) {
      const bare = { ...document() };
      delete bare.tab_labels;
      if (byteLength(JSON.stringify(bare)) > MAX_PREFERENCES_BYTES) throw new PreferencesTooLarge();
      if (byteLength(JSON.stringify(document())) > MAX_PREFERENCES_BYTES) { kept = undefined; labelsFit = false; }
    } else if (byteLength(JSON.stringify(document())) > MAX_PREFERENCES_BYTES) throw new PreferencesTooLarge();
    const labelsChanged = !labelsUnreadable && labelsFit && (JSON.stringify(kept ?? {}) !== JSON.stringify(labelsHeld ?? {}) || (wasOff && this.labelsUnsettled));
    const keepDamagedMutes = change.muted_panes !== undefined && this.mutesUnsettled && this.readMutes() === null;
    const { muted_panes: _stored, tab_labels: _labels, state_id: _id, ...shared } = document();
    const { agentHarnessTool: _policy, ...general } = shared.settings;
    writeStateDocument(this.path, `${JSON.stringify({ ...shared, settings: general }, null, 2)}\n`, keepDamaged);
    // the labels before the mutes, and never in their way: mutes saved before a failed save of the labels
    // would otherwise silence panes though the browser was told they were not.
    let labelsWritten = false;
    if (labelsChanged) {
      try {
        const keepDamagedLabels = this.labelsUnsettled && this.readLabels() === null;
        writeStateDocument(this.labelsPath, `${JSON.stringify({ tab_labels: kept ?? {} }, null, 2)}\n`, keepDamagedLabels);
        this.labelsUnsettled = false;
        labelsWritten = true;
      } catch (error) {
        console.error(`Cannot save ${this.labelsPath} (${(error as NodeJS.ErrnoException).code ?? "error"}); the change is saved without the tab labels`);
        kept = undefined;
        this.labelsUnsettled = true;
      }
    }
    if (!labelsFit) this.labelsUnsettled = true;
    if (labelsUnreadable || !labelsFit || (labelsChanged && !labelsWritten)) {
      const { tab_labels: _dropped, ...rest } = this.current;
      this.current = rest;
    }
    const next = document();
    if (change.muted_panes !== undefined) {
      try {
        writeStateDocument(this.mutesPath, `${JSON.stringify({ muted_panes: muted }, null, 2)}\n`, keepDamagedMutes);
      } catch (error) {
        if (labelsWritten) {
          const { tab_labels: _was, ...rest } = this.current;
          this.current = { ...rest, ...(kept === undefined ? {} : { tab_labels: kept }) };
        }
        const { muted_panes: _held, tab_labels: _heldLabels, state_id: _heldId, ...before } = base;
        try { writeStateDocument(this.path, `${JSON.stringify(before, null, 2)}\n`, false); }
        catch (restore) { console.error(`Cannot put ${this.path} back after a failed save of ${this.mutesPath}: ${restore instanceof Error ? restore.message : String(restore)}`); }
        throw error;
      }
      this.mutesUnsettled = false;
    }
    this.unsettled = false;
    this.read = true;
    if (policy) this.agentPolicy.save(policy, harnessToolSetting(this.current.settings.agentHarnessTool).level);
    this.current = next;
    // every listener hears of the saved change; the first one that fails then fails the save's caller, so a
    // change that could not be followed through (a Hub account's hide not saved, #3428) is not taken as done
    let failure: { error: unknown } | null = null;
    for (const listener of [...this.listeners]) {
      try { listener(this.current); } catch (error) { failure ??= { error }; }
    }
    if (failure !== null) throw failure.error;
    return this.current;
  }

  subscribe(listener: (preferences: SharedPreferences) => void): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }
}

/** Tell clients the effective policy without storing it as an explicit choice. */
export const preferencesForClient = (doc: SharedPreferences): SharedPreferences =>
  ({ ...doc, settings: { ...doc.settings, agentHarnessTool: harnessToolSetting(doc.settings.agentHarnessTool) } });

/** /api/preferences: GET the shared document, PUT a change to it. A watching device's PUT is refused before this (index.ts). */
export async function handlePreferencesRequest(request: Request, store: PreferenceStore): Promise<Response> {
  const reply = (body: unknown, status = 200) => jsonResponse(body, status, { "cache-control": "no-store" });
  const tooLarge = () => reply({ error: { code: "too_large", message: new PreferencesTooLarge().message } }, 413);
  if (request.method === "GET") return reply(preferencesForClient(store.get()));
  if (request.method !== "PUT") return reply({ error: { code: "method_not_allowed", message: "Use GET or PUT /api/preferences" } }, 405);
  // a body announced over the limit is refused unread; one that lies about its length is measured
  const announced = Number(request.headers.get("content-length"));
  if (Number.isFinite(announced) && announced > MAX_PREFERENCES_BYTES) return tooLarge();
  const text = await request.text();
  if (byteLength(text) > MAX_PREFERENCES_BYTES) return tooLarge();
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return badRequest("invalid_json", "The body is not JSON"); }
  // a page of a release before #119 still sends the saved prompts here, where they would be dropped unsaved (#121)
  if (isJsonObject(raw) && isJsonObject(raw["settings"]) && Object.hasOwn(raw["settings"], "savedPrompts")) return badRequest("saved_prompts_moved", "Saved prompts are saved apart now: reload this page to keep editing them");
  const body = preferencesPutBody(raw);
  if (body === null) return badRequest("invalid_body", "Send { settings: object, pins?: string[], muted_panes?: string[], tab_labels?: { [pane|terminal]: string }, tab_labels_removed?: string[], expected_revision?: non-negative safe integer }");
  if (Object.hasOwn(body.settings, "agentHarnessTool") && !parseHarnessSetting(body.settings.agentHarnessTool)) return badRequest("invalid_policy", "Invalid agent harness policy.");
  const { expected_revision: expectedRevision, ...change } = body;
  try { return reply(preferencesForClient(store.set(change, expectedRevision))); }
  catch (error) {
    if (error instanceof PreferencesRevisionConflict) return reply(preferencesConflict(preferencesForClient(store.get())), 409);
    if (error instanceof PreferencesTooLarge) return tooLarge();
    return reply({ error: { code: "preferences_unwritable", message: error instanceof Error ? error.message : String(error) } }, 500);
  }
}
