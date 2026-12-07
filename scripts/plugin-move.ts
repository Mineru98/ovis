/**
 * An install under an old plugin id, moved to this one. herdr does not replace the old entry when the repository's
 * manifest id changes: both stay listed with their own startup hooks, and the old server keeps the port.
 */
import { dirname, join } from "node:path";
import { LEGACY_PLUGIN_IDS, PLUGIN_ID } from "../shared/plugin-id.ts";

/** longer than the old `stop` waits for its own turn (60 s) and its server (15 s) */
const STOP_TIMEOUT_MS = 120_000;

interface OldPlugin { id: string; root: string; stop: string[] | null }

function oldPlugins(herdr: string, env: Record<string, string | undefined>): OldPlugin[] {
  const listed = Bun.spawnSync([herdr, "plugin", "list", "--json"], { env, stdin: "ignore", stdout: "pipe", stderr: "pipe", timeout: 10_000 });
  if (listed.exitCode !== 0) throw new Error(listed.stderr.toString().trim() || `herdr plugin list exited with ${listed.exitCode}`);
  const { result } = JSON.parse(listed.stdout.toString()) as { result: { plugins: { plugin_id: string; plugin_root: string; actions?: { id: string; command: string[] }[] }[] } };
  return LEGACY_PLUGIN_IDS.flatMap((id) => result.plugins.filter((plugin) => plugin.plugin_id === id)
    .map((plugin) => ({ id, root: plugin.plugin_root, stop: plugin.actions?.find((action) => action.id === "stop")?.command ?? null })));
}

/** The old plugin's own `stop` action, run as herdr runs it, and waited for. */
function stopped(plugin: OldPlugin, env: Record<string, string | undefined>): boolean {
  if (plugin.stop === null) return false;
  try {
    return Bun.spawnSync(plugin.stop, { cwd: plugin.root, env, stdin: "ignore", stdout: "inherit", stderr: "inherit", timeout: STOP_TIMEOUT_MS }).exitCode === 0;
  } catch {
    return false;
  }
}

/**
 * Stops and uninstalls every old id herdr lists, newest first. One whose server does not stop stays installed, so it
 * can still be stopped. The caller has copied its settings by now (scripts/plugin.ts adoptLegacyConfig), and herdr
 * keeps the old config dir. A run cut off anywhere is finished by the next one: the old `stop` says nothing runs, and
 * an uninstalled plugin is no longer listed.
 */
export function moveOldPlugins({ env, stateDir, configDir }: { env: Record<string, string | undefined>; stateDir: string; configDir: string }): void {
  const herdr = env["HERDR_BIN_PATH"] || "herdr";
  let found: OldPlugin[];
  try {
    found = oldPlugins(herdr, env);
  } catch (error) {
    process.stderr.write(`Ovis: could not ask herdr for plugins under an old id: ${(error as Error).message}\n`);
    return;
  }
  for (const plugin of found) {
    // what herdr hands that plugin's commands; OVIS_PLUGIN_CHECKOUT is this plugin's, from scripts/plugin-launch.ts
    const own = {
      ...env, OVIS_PLUGIN_CHECKOUT: undefined, HERDR_PLUGIN_ID: plugin.id, HERDR_PLUGIN_ACTION_ID: "stop", HERDR_PLUGIN_ROOT: plugin.root,
      HERDR_PLUGIN_STATE_DIR: join(dirname(stateDir), plugin.id), HERDR_PLUGIN_CONFIG_DIR: join(dirname(configDir), plugin.id),
    };
    if (!stopped(plugin, own)) {
      process.stderr.write(`Ovis: could not stop the server of the old plugin ${plugin.id}, so it stays installed. Stop it (herdr plugin action invoke ${plugin.id}.stop, or restart this PC), then run: herdr plugin action invoke ${PLUGIN_ID}.start\n`);
      continue;
    }
    const removed = Bun.spawnSync([herdr, "plugin", "uninstall", plugin.id], { env, stdin: "ignore", stdout: "ignore", stderr: "pipe", timeout: 30_000 });
    if (removed.exitCode === 0) process.stdout.write(`Ovis: moved from the old plugin id ${plugin.id} to ${PLUGIN_ID}\n`);
    else process.stderr.write(`Ovis: could not remove the old plugin ${plugin.id} (${removed.stderr.toString().trim()}). Run: herdr plugin uninstall ${plugin.id}\n`);
  }
}
