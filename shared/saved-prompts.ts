/**
 * The prompts a user saves beside the composer (the library button left of Send): a title and the prompt's text,
 * which a tap puts into the composer and a held title copies. A shared setting, so every device of this server
 * sees the same list; neither field has a length limit of its own, only the shared document's (MAX_PREFERENCES_BYTES).
 *
 * Its own file: the browser and the server import it, as shared/custom-commands.ts.
 */

import { rebasePreferenceList } from "./preferences-list.ts";

export interface SavedPrompt {
  /** stays when the title or the prompt is edited, so two devices' edits of different prompts both stay */
  id: string;
  title: string;
  prompt: string;
}

const ID_PATTERN = /^[a-z0-9-]{1,64}$/;

/** The list as saved: entries with an id, a title and a prompt, neither blank; the first of a repeated id wins. */
export function sanitizeSavedPrompts(value: unknown): SavedPrompt[] {
  if (!Array.isArray(value)) return [];
  const kept: SavedPrompt[] = [];
  for (const entry of value) {
    if (typeof entry !== "object" || entry === null) continue;
    const { id, title, prompt } = entry as Record<string, unknown>;
    if (typeof id !== "string" || !ID_PATTERN.test(id) || typeof title !== "string" || typeof prompt !== "string") continue;
    if (title.trim() === "" || prompt.trim() === "" || kept.some((other) => other.id === id)) continue;
    kept.push({ id, title, prompt });
  }
  return kept;
}

/**
 * Another device's saved list laid under this device's unsent edits, by id: what was added here is kept, what was
 * deleted here stays deleted, a prompt edited here keeps this device's text, and everything else is the other
 * device's. The list's order is the other device's too, unless the prompts were reordered here
 * (shared/preferences-list.ts). `reference` is the list this device last agreed on with the server.
 */
export function rebaseSavedPrompts(reference: readonly SavedPrompt[], mine: readonly SavedPrompt[], remote: readonly SavedPrompt[]): SavedPrompt[] {
  const was = new Map(reference.map((entry) => [entry.id, entry]));
  const here = new Map(mine.map((entry) => [entry.id, entry]));
  const there = new Map(remote.map((entry) => [entry.id, entry]));
  const ids = (list: readonly SavedPrompt[]): string[] => list.map((entry) => entry.id);
  return sanitizeSavedPrompts(rebasePreferenceList(ids(reference), ids(mine), ids(remote)).map((id) => {
    const edited = here.get(id);
    const before = was.get(id);
    const untouched = edited === undefined || (before !== undefined && edited.title === before.title && edited.prompt === before.prompt);
    return untouched ? there.get(id) : edited;
  }));
}
