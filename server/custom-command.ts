/**
 * A custom command (shared/custom-commands.ts) the user picked for a new workspace or tab: typed into the new pane's
 * shell and run by the Enter key, as the user would. The line is read here from the saved preferences by the id the
 * request names, never taken from the request, and a command is typed only on the PC that runs Ovis, whose
 * preferences it is: another machine of the core has other programs.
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
