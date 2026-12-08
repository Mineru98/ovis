import { realpathSync } from "node:fs";
import { resolve } from "node:path";
import { LEGACY_PLUGIN_IDS } from "../shared/plugin-id.ts";
import type { UpdateStatus } from "../shared/update.ts";
import { COMPILED } from "./entries.ts";
import { pluginList, type InstalledPluginInfo } from "./herdr/client.ts";

const STATUS_LIST_TIMEOUT_MS = 2_000;

type LegacyPlugin = NonNullable<UpdateStatus["legacy_plugin"]>;

const real = (path: string): string => { try { return realpathSync(path); } catch { return resolve(path); } };

export function legacyPluginReader({
  env = process.env as Record<string, string | undefined>,
  compiled = COMPILED,
  platform = process.platform as NodeJS.Platform,
  list = (): Promise<InstalledPluginInfo[]> => pluginList(undefined, STATUS_LIST_TIMEOUT_MS),
} = {}): () => Promise<LegacyPlugin | null> {
  const checkout = env["OVIS_PLUGIN_CHECKOUT"] || env["OVIS_SOURCE_ROOT"];
  if (platform === "win32" || !checkout) return async () => null;
  let answer: Promise<LegacyPlugin | null> | null = null;
  return () => answer ??= list().then((plugins) => {
    const root = real(checkout);
    const id = LEGACY_PLUGIN_IDS.find((old) => plugins.some((plugin) => plugin.plugin_id === old && real(plugin.plugin_root) === root));
    return id === undefined ? null : { id, from_source: !compiled };
  }).catch(() => {
    answer = null;
    return null;
  });
}
