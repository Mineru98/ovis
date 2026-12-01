import { Plus, X } from "lucide-react";

import { CUSTOM_COMMANDS_MAX, CUSTOM_COMMAND_LABEL_MAX, CUSTOM_COMMAND_MAX, type CustomCommand } from "../../shared/custom-commands.ts";
import { useSettings } from "../lib/settings.ts";
import { useT } from "../lib/i18n.ts";
import { SettingsBare, SettingsGroup } from "./SettingsControls.tsx";

/** Settings → Custom commands: the command lines the New workspace and New tab dialogs offer after the agents (shared/custom-commands.ts) */
export function CustomCommandsPage() {
  const { settings, update } = useSettings();
  const t = useT();
  const editCommand = (id: string, change: Partial<CustomCommand>): void => update({ customCommands: settings.customCommands.map((entry) => entry.id === id ? { ...entry, ...change } : entry) });
  return (
    <SettingsBare.Provider value={true}>
      {/* titled for the dialog's search alone: on its own page the menu names it, so no heading shows */}
      <SettingsGroup title={t("Custom commands")} section="custom-commands">
        <div className="settings-item">
          <p className="settings-description">{t("Command lines the New workspace and New tab dialogs offer beside the agents, on every device. Choosing one opens a shell on the PC the dialog is for and types the command into it, as you would: for an agent started through a wrapper, an alias or an environment of your own.")}</p>
          <ol className="quick-replies-list">
            {settings.customCommands.map((entry, index) => (
              <li key={entry.id}>
                <input
                  className="input custom-command-label"
                  value={entry.label}
                  maxLength={CUSTOM_COMMAND_LABEL_MAX}
                  placeholder={t("Name")}
                  aria-label={t("Command name {number}", { number: index + 1 })}
                  onChange={(event) => editCommand(entry.id, { label: event.target.value })}
                />
                <input
                  className="input custom-command-line"
                  value={entry.command}
                  maxLength={CUSTOM_COMMAND_MAX}
                  placeholder={t("Command line")}
                  aria-label={t("Command line {number}", { number: index + 1 })}
                  spellCheck={false}
                  autoCapitalize="off"
                  autoCorrect="off"
                  onChange={(event) => editCommand(entry.id, { command: event.target.value })}
                />
                <button type="button" className="icon-button" aria-label={t("Remove command {number}", { number: index + 1 })} title={t("Remove command {number}", { number: index + 1 })} onClick={() => update({ customCommands: settings.customCommands.filter((other) => other.id !== entry.id) })}>
                  <X aria-hidden="true" />
                </button>
              </li>
            ))}
          </ol>
          <div className="settings-actions">
            <button type="button" className="btn" disabled={settings.customCommands.length >= CUSTOM_COMMANDS_MAX} onClick={() => update({ customCommands: [...settings.customCommands, { id: crypto.randomUUID(), label: "", command: "" }] })}><Plus aria-hidden="true" />{t("Add command")}</button>
          </div>
        </div>
      </SettingsGroup>
    </SettingsBare.Provider>
  );
}
