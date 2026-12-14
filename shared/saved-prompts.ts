/**
 * The prompts a user saves beside the composer (the library button left of Send): a title and the prompt's text,
 * which a tap puts into the composer and a held title copies. Every device of this server sees the same list.
 *
 * They are kept apart from the shared preferences (shared/preferences.ts), one record per prompt with a revision of
 * its own (server/saved-prompts.ts, saved-prompts.json), so a prompt of tens of KB is not held to the preferences'
 * 64 KB and a change to one prompt sends only that prompt:
 * - GET /api/saved-prompts: the manifest, each prompt's id, revision and size in the list's order, and the prompts
 *   deleted lately.
 * - GET /api/saved-prompts/prompt?id=: one prompt.
 * - PUT /api/saved-prompts/prompt: one prompt written over the revision the device last read (`expected_revision`,
 *   0 for a new one); a prompt changed since answers 409 with the one held now.
 * - DELETE /api/saved-prompts/prompt?id=&expected_revision=: as the PUT.
 * - PUT /api/saved-prompts/order: the list's order, over the order the device last read.
 * A change reaches the other browsers as a `saved-prompts` event carrying the new revision, never the prompts.
 *
 * Its own file: the browser and the server import it, as shared/custom-commands.ts.
 */

export interface SavedPrompt {
  /** stays when the title or the prompt is edited, so two devices' edits of different prompts both stay */
  id: string;
  title: string;
  prompt: string;
}

/** A prompt as the server keeps it: the revision of the store when it was last written */
export interface SavedPromptRecord extends SavedPrompt {
  revision: number;
  updated_at: string;
}

/** A manifest row: what a device compares with its own copy before it reads the prompt */
export interface SavedPromptEntry {
  id: string;
  revision: number;
  /** UTF-8 bytes of the title and the prompt */
  size: number;
}

export interface SavedPromptTombstone {
  id: string;
  /** the store's revision the delete made */
  revision: number;
  deleted_at: string;
}

export interface SavedPromptsManifest {
  /** each change to the store adds one */
  revision: number;
  /** the revision of the last reorder: a reorder is sent over it */
  order_revision: number;
  /** in the list's order */
  prompts: SavedPromptEntry[];
  /** the prompts deleted lately, newest last (at most MAX_SAVED_PROMPT_TOMBSTONES) */
  tombstones: SavedPromptTombstone[];
}

export interface SavedPromptPut extends SavedPrompt {
  /** the prompt's revision this change was made over; 0 for a prompt the device made */
  expected_revision: number;
}

export interface SavedPromptOrderPut {
  order: string[];
  expected_revision: number;
}

/** 409 to a prompt's write: the prompt as held now, null once it was deleted */
export interface SavedPromptConflict {
  error: { code: "revision_conflict"; message: string };
  current: SavedPromptRecord | null;
}

/** 409 to a reorder: the manifest as held now */
export interface SavedPromptOrderConflict {
  error: { code: "revision_conflict"; message: string };
  current: SavedPromptsManifest;
}

/** The `saved-prompts` event on /api/machines/events: the store changed, or the stream opened */
export interface SavedPromptsNotice { type: "saved-prompts"; revision: number }

export const MAX_SAVED_PROMPTS = 200;
export const MAX_SAVED_PROMPT_BYTES = 256 * 1024;
export const MAX_SAVED_PROMPT_TITLE = 200;
export const MAX_SAVED_PROMPT_TOMBSTONES = 200;

const ID_PATTERN = /^[a-z0-9-]{1,64}$/;
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isRevision = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

export const savedPromptId = (value: unknown): value is string => typeof value === "string" && ID_PATTERN.test(value);
export const savedPromptBytes = (entry: Pick<SavedPrompt, "title" | "prompt">): number => new TextEncoder().encode(entry.title + entry.prompt).length;

/** Why a prompt cannot be kept: a blank field, a title over MAX_SAVED_PROMPT_TITLE, a prompt over MAX_SAVED_PROMPT_BYTES */
export function savedPromptProblem(entry: Pick<SavedPrompt, "title" | "prompt">): "blank" | "title_too_long" | "too_large" | null {
  if (entry.title.trim() === "" || entry.prompt.trim() === "") return "blank";
  if (entry.title.length > MAX_SAVED_PROMPT_TITLE) return "title_too_long";
  if (new TextEncoder().encode(entry.prompt).length > MAX_SAVED_PROMPT_BYTES) return "too_large";
  return null;
}

/** The list as saved: entries with an id, a title and a prompt, neither blank; the first of a repeated id wins. */
export function sanitizeSavedPrompts(value: unknown): SavedPrompt[] {
  if (!Array.isArray(value)) return [];
  const kept: SavedPrompt[] = [];
  for (const entry of value) {
    if (typeof entry !== "object" || entry === null) continue;
    const { id, title, prompt } = entry as Record<string, unknown>;
    if (!savedPromptId(id) || typeof title !== "string" || typeof prompt !== "string") continue;
    if (title.trim() === "" || prompt.trim() === "" || kept.some((other) => other.id === id)) continue;
    kept.push({ id, title, prompt });
  }
  return kept;
}

export function parseSavedPromptRecord(raw: unknown): SavedPromptRecord | null {
  if (!isObject(raw)) return null;
  const { id, title, prompt, revision, updated_at: updatedAt } = raw;
  if (!savedPromptId(id) || typeof title !== "string" || typeof prompt !== "string" || !isRevision(revision) || typeof updatedAt !== "string") return null;
  return { id, title, prompt, revision, updated_at: updatedAt };
}

export function parseSavedPromptsManifest(raw: unknown): SavedPromptsManifest | null {
  if (!isObject(raw) || !isRevision(raw["revision"]) || !isRevision(raw["order_revision"]) || !Array.isArray(raw["prompts"]) || !Array.isArray(raw["tombstones"])) return null;
  const prompts: SavedPromptEntry[] = [];
  for (const row of raw["prompts"]) {
    if (!isObject(row) || !savedPromptId(row["id"]) || !isRevision(row["revision"]) || !isRevision(row["size"])) return null;
    prompts.push({ id: row["id"], revision: row["revision"], size: row["size"] });
  }
  const tombstones: SavedPromptTombstone[] = [];
  for (const row of raw["tombstones"]) {
    if (!isObject(row) || !savedPromptId(row["id"]) || !isRevision(row["revision"]) || typeof row["deleted_at"] !== "string") return null;
    tombstones.push({ id: row["id"], revision: row["revision"], deleted_at: row["deleted_at"] });
  }
  return { revision: raw["revision"], order_revision: raw["order_revision"], prompts, tombstones };
}

export function savedPromptPutBody(raw: unknown): SavedPromptPut | null {
  if (!isObject(raw)) return null;
  const { id, title, prompt, expected_revision: expected } = raw;
  if (!savedPromptId(id) || typeof title !== "string" || typeof prompt !== "string" || !isRevision(expected)) return null;
  return { id, title, prompt, expected_revision: expected };
}

export function savedPromptOrderBody(raw: unknown): SavedPromptOrderPut | null {
  if (!isObject(raw) || !Array.isArray(raw["order"]) || !isRevision(raw["expected_revision"])) return null;
  const order = raw["order"];
  if (order.length > MAX_SAVED_PROMPTS * 2 || !order.every(savedPromptId)) return null;
  return { order: [...new Set(order as string[])], expected_revision: raw["expected_revision"] };
}

export function savedPromptConflict(current: SavedPromptRecord | null): SavedPromptConflict {
  return { error: { code: "revision_conflict", message: "The saved prompt changed since it was read" }, current };
}

export function savedPromptOrderConflict(current: SavedPromptsManifest): SavedPromptOrderConflict {
  return { error: { code: "revision_conflict", message: "The saved prompts' order changed since it was read" }, current };
}

export function parseSavedPromptConflict(raw: unknown): SavedPromptConflict | null {
  if (!isObject(raw) || !isObject(raw["error"]) || raw["error"]["code"] !== "revision_conflict" || !("current" in raw)) return null;
  const current = raw["current"] === null ? null : parseSavedPromptRecord(raw["current"]);
  if (raw["current"] !== null && current === null) return null;
  return { error: { code: "revision_conflict", message: String(raw["error"]["message"] ?? "") }, current };
}

export function parseSavedPromptOrderConflict(raw: unknown): SavedPromptOrderConflict | null {
  if (!isObject(raw) || !isObject(raw["error"]) || raw["error"]["code"] !== "revision_conflict") return null;
  const current = parseSavedPromptsManifest(raw["current"]);
  return current === null ? null : { error: { code: "revision_conflict", message: String(raw["error"]["message"] ?? "") }, current };
}
