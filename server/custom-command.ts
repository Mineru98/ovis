/**
 * A custom command (shared/custom-commands.ts) the user picked for a new workspace or tab: typed into the new pane's
 * shell and run by the Enter key, as the user would. The line is read here from the saved preferences by the id the
 * request names, never taken from the request. For a pane of another PC this server reads it too and types it through
 * that PC's routes (runCustomCommandOn); a herdr-core machine this bridge is switched to is still refused.
 */
import { usableCustomCommands, type CustomCommand } from "../shared/custom-commands.ts";
import { paneSendKeys, paneSendText } from "./herdr/client.ts";
import { requestFault } from "./http.ts";

let read: () => unknown = () => undefined;

/** Where the saved `customCommands` setting is read from. */
export function readCustomCommandSetting(source: () => unknown): void {
  read = source;
}

/** The command `id` names, if the saved list still has it with a name and a one-line command. */
export function findCustomCommand(id: string): CustomCommand | null {
  return usableCustomCommands(read()).find((entry) => entry.id === id) ?? null;
}

/**
 * Types the command into `paneId`'s shell and presses Enter. The text and the key go separately: a line break in sent
 * text is a line break in PowerShell's editor, which waits at `>>` (server/shell-agent.ts).
 */
export async function runCustomCommand(paneId: string, command: CustomCommand): Promise<{ error?: { code: string; message: string } }> {
  try {
    await paneSendText(paneId, command.command);
    await paneSendKeys(paneId, ["Enter"]);
    return {};
  } catch (error) {
    return { error: requestFault(error, "command_failed") };
  }
}

/**
 * The same for a pane of another PC (server/machine-api.ts): this PC's command, typed through that PC's own input and
 * key routes, as a person typing there would, so that PC needs neither the list nor a version that knows it.
 */
export async function runCustomCommandOn(endpoint: { url: string; token: string }, paneId: string, command: CustomCommand, signal?: AbortSignal): Promise<{ error?: { code: string; message: string } }> {
  const send = async (path: string, body: Record<string, unknown>): Promise<void> => {
    const response = await fetch(`${endpoint.url}/api/${path}`, {
      method: "POST",
      headers: { authorization: `Bearer ${endpoint.token}`, "content-type": "application/json" },
      body: JSON.stringify({ pane_id: paneId, ...body }),
      redirect: "error",
      // that PC going away ends the typing with it, as it ends the proxy's own call
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(15_000)]) : AbortSignal.timeout(15_000),
    });
    if (!response.ok) {
      const answer = await response.json().catch(() => null) as { error?: { message?: unknown } } | null;
      throw new Error(typeof answer?.error?.message === "string" ? answer.error.message : `that PC answered ${response.status}`);
    }
  };
  try {
    await send("pane/input", { text: command.command });
    await send("pane/keys", { keys: ["Enter"] });
    return {};
  } catch (error) {
    return { error: { code: "command_failed", message: error instanceof Error ? error.message : String(error) } };
  }
}
