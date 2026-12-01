import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { act, createElement } from "react";

import { CUSTOM_COMMANDS_MAX } from "../../shared/custom-commands.ts";
import { openPage, type Page } from "../lib/page.fixture.ts";
import { SettingsProvider } from "../lib/settings.ts";
import { CustomCommandsPage } from "./SettingsCustomCommandsPage.tsx";
import { SettingsQuery } from "./SettingsControls.tsx";

describe("Settings > Custom commands", () => {
  let page: Page;
  const descriptors = new Map<string, PropertyDescriptor | undefined>();
  beforeEach(() => {
    page = openPage("https://ovis.example/");
    Object.defineProperty(page.window.navigator, "languages", { configurable: true, value: ["en"] });
    for (const [key, value] of Object.entries({ HTMLElement: page.window.HTMLElement, ResizeObserver: page.window.ResizeObserver })) {
      descriptors.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
      Object.defineProperty(globalThis, key, { configurable: true, value });
    }
  });
  afterEach(async () => {
    await page.close();
    for (const [key, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    descriptors.clear();
  });

  const render = () => page.render(createElement(SettingsProvider, { children: createElement(CustomCommandsPage) }));
  const saved = () => JSON.parse(page.window.localStorage.getItem("ovis:settings") ?? "{}").customCommands as { id: string; label: string; command: string }[] | undefined;
  const button = (label: string) => [...page.container.querySelectorAll<HTMLButtonElement>("button")].find((item) => item.textContent === label || item.getAttribute("aria-label") === label);
  const input = (label: string) => page.one<HTMLInputElement>(`input[aria-label="${label}"]`);

  it("adds a command row, saves its name and command line under an id the request may name, and removes it", async () => {
    await render();
    expect(page.container.querySelectorAll(".quick-replies-list li")).toHaveLength(0);
    await act(async () => button("Add command")!.click());
    await page.type(input("Command name 1"), "My Claude");
    await page.type(input("Command line 1"), "claude --model opus");
    const [entry, ...others] = saved() ?? [];
    expect(others).toHaveLength(0);
    expect(entry).toEqual({ id: expect.stringMatching(/^[a-z0-9-]{1,64}$/), label: "My Claude", command: "claude --model opus" });
    await act(async () => button("Remove command 1")!.click());
    expect(page.container.querySelectorAll(".quick-replies-list li")).toHaveLength(0);
    expect(saved()).toEqual([]);
  });

  it("shows the saved list and stops offering Add command at the limit", async () => {
    const list = Array.from({ length: CUSTOM_COMMANDS_MAX }, (_, index) => ({ id: `c-${index}`, label: `Command ${index}`, command: `run-${index}` }));
    page.window.localStorage.setItem("ovis:settings", JSON.stringify({ customCommands: list }));
    await render();
    expect(page.container.querySelectorAll(".quick-replies-list li")).toHaveLength(CUSTOM_COMMANDS_MAX);
    expect(input("Command name 2").value).toBe("Command 1");
    expect(button("Add command")!.disabled).toBe(true);
  });

  it("is found by the dialog's search for its name, with no heading of its own on the page", async () => {
    await page.render(createElement(SettingsProvider, { children: createElement(SettingsQuery.Provider, { value: ["custom", "commands"], children: createElement(CustomCommandsPage) }) }));
    expect(page.one('[data-section="custom-commands"]').hasAttribute("data-found")).toBe(true);
    expect(page.container.querySelectorAll("h3")).toHaveLength(0);
  });
});
