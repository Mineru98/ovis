/**
 * The commands a user defines for the new workspace and tab dialogs (Settings → Terminal → Custom commands): a name and
 * one command line, which the PC types into the new pane's shell, as a user would, for an agent started through a
 * wrapper, an alias or an environment of their own. A shared setting: the browser keeps the list, the server reads
 * the command from the saved preferences by id, so a create request carries an id and never a command line.
 *
 * Its own file: the browser and the server import it, and shared/protocol.ts reads `process.env` as it loads.
 */
import { hasNoControlCharacters } from "./launch-rules.ts";

export interface CustomCommand {
  /** what the create request names it by; stays when the name or the command is edited */
  id: string;
  label: string;
  command: string;
}

export const CUSTOM_COMMANDS_MAX = 20;
export const CUSTOM_COMMAND_LABEL_MAX = 40;
export const CUSTOM_COMMAND_MAX = 2000;
const ID_PATTERN = /^[a-z0-9-]{1,64}$/;

/** The agent picker's value for a custom command, which no herdr agent kind starts with. */
const KIND_PREFIX = "custom:";

export const customCommandKind = (id: string): string => `${KIND_PREFIX}${id}`;

/** The id of the command a picker value names; null for a shell or an agent kind. */
export function customCommandId(kind: string): string | null {
  return kind.startsWith(KIND_PREFIX) && ID_PATTERN.test(kind.slice(KIND_PREFIX.length)) ? kind.slice(KIND_PREFIX.length) : null;
}

/** Whether `id` is one a request may name. */
export const isCustomCommandId = (id: unknown): id is string => typeof id === "string" && ID_PATTERN.test(id);

/**
 * The list as saved: its shape, lengths and ids, so a half-typed row (no name or no command yet) is kept for the
 * editor. What is offered and run is `usableCustomCommands`.
 */
export function sanitizeCustomCommands(value: unknown): CustomCommand[] {
  if (!Array.isArray(value)) return [];
  const kept: CustomCommand[] = [];
  for (const entry of value) {
    if (kept.length >= CUSTOM_COMMANDS_MAX) break;
    if (typeof entry !== "object" || entry === null) continue;
    const { id, label, command } = entry as Record<string, unknown>;
    if (!isCustomCommandId(id) || typeof label !== "string" || typeof command !== "string" || kept.some((other) => other.id === id)) continue;
    // a name may be cut, a command line may not: a cut line is another command, so one past the limit is dropped
    if (command.length > CUSTOM_COMMAND_MAX) continue;
    kept.push({ id, label: label.slice(0, CUSTOM_COMMAND_LABEL_MAX), command });
  }
  return kept;
}

/**
 * Another device's saved list laid under this device's unsent edits, by id: what was added here is kept, what was
 * deleted here stays deleted, a command edited here keeps this device's text, and everything else is the other
 * device's, in its order. `reference` is the list this device last agreed on with the server.
 */
export function rebaseCustomCommands(reference: readonly CustomCommand[], mine: readonly CustomCommand[], remote: readonly CustomCommand[]): CustomCommand[] {
  const was = new Map(reference.map((entry) => [entry.id, entry]));
  const here = new Map(mine.map((entry) => [entry.id, entry]));
  const kept = remote.flatMap((entry) => {
    const edited = here.get(entry.id);
    if (edited === undefined) return was.has(entry.id) ? [] : [entry];
    const before = was.get(entry.id);
    return [before !== undefined && edited.label === before.label && edited.command === before.command ? entry : edited];
  });
  const added = mine.filter((entry) => !was.has(entry.id) && !remote.some((other) => other.id === entry.id));
  return sanitizeCustomCommands([...kept, ...added]);
}

/** The commands with a name and a one-line command: the ones the dialogs offer and the PC runs. */
export function usableCustomCommands(value: unknown): CustomCommand[] {
  return sanitizeCustomCommands(value).filter((entry) => entry.label.trim() !== "" && entry.command.trim() !== "" && hasNoControlCharacters(entry.command));
}
