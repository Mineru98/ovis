/** The id herdr knows this plugin by (herdr-plugin.toml `id`). */
export const PLUGIN_ID = "mineru98.ovis";
/** Ids earlier installs have, newest first. install.sh and its launcher name the same list. */
export const LEGACY_PLUGIN_IDS = ["devswha.ovis", "devswha.herdr-web-ui"] as const;
export const PLUGIN_IDS = [PLUGIN_ID, ...LEGACY_PLUGIN_IDS] as const;
