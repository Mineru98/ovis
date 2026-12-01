import { afterEach, beforeEach, expect, it, spyOn } from "bun:test";
import { act, createElement } from "react";
import { openPage, type Page } from "../lib/page.fixture.ts";

import type { Machine } from "../../shared/machines.ts";
import type { PaneInfo, SessionSnapshot, WorkspaceInfo } from "../../shared/protocol.ts";
import type { AppActions } from "../lib/actions.ts";
import { SettingsProvider, useSettings, type Settings } from "../lib/settings.ts";
import { MachineSidebar } from "./MachineSidebar.tsx";

const actions = new Proxy({}, { get: () => () => {} }) as AppActions;
const activity = { seqs: () => new Map<string, number>(), status: (_machineId: string, pane: { agent_status?: PaneInfo["agent_status"] }) => pane.agent_status };
const workspace = (id: string): WorkspaceInfo =>
  ({ workspace_id: id, label: id, active_tab_id: `${id}:t1`, number: 1, tab_count: 1, pane_count: 1, focused: false, agent_status: "idle", worktree: null });
const pane = (id: string, workspaceId: string, extra: Partial<PaneInfo> = {}): PaneInfo =>
  ({ pane_id: id, workspace_id: workspaceId, tab_id: `${workspaceId}:t1`, terminal_id: `${id}:term`, revision: 1, focused: false, agent_status: "idle", ...extra });
const snapshot: SessionSnapshot = {
  protocol: 22, version: "test", layouts: [], agents: [],
  workspaces: [workspace("api")],
  tabs: [{ tab_id: "api:t1", workspace_id: "api", label: "1", number: 1, pane_count: 1, focused: false, agent_status: "idle" }],
  panes: [pane("api:claude", "api", { agent: "claude", title: "fix login", agent_status: "working" })],
};
const desk = { id: "local", kind: "local", name: "Desk", enabled: true, state: "connected", snapshot, error: null, action_required: null, remote_ovis: null } as unknown as Machine;

let page: Page;
let fetched: { mockRestore(): void };
const descriptors = new Map<string, PropertyDescriptor | undefined>();
let update: (change: Partial<Settings>) => void = () => {};

beforeEach(() => {
  page = openPage();
  Object.defineProperty(page.window.navigator, "platform", { configurable: true, value: "Linux" });
  Object.defineProperty(page.window.navigator, "userAgent", { configurable: true, value: "test" });
  Object.defineProperty(page.window, "innerWidth", { configurable: true, value: 1280 });
  Object.defineProperty(page.window, "innerHeight", { configurable: true, value: 800 });
  Object.defineProperty(page.window, "requestAnimationFrame", { configurable: true, value: (run: FrameRequestCallback) => { run(0); return 1; } });
  Object.defineProperty(page.window, "cancelAnimationFrame", { configurable: true, value: () => {} });
  for (const [key, value] of Object.entries({ localStorage: page.window.localStorage, HTMLElement: page.window.HTMLElement })) {
    descriptors.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, value });
  }
  fetched = spyOn(globalThis, "fetch").mockImplementation(Object.assign(async () => Response.json({ error: "not a repository" }, { status: 404 }), { preconnect: globalThis.fetch.preconnect }));
});

afterEach(async () => {
  fetched.mockRestore();
  await page.close();
  for (const [key, descriptor] of descriptors) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
  descriptors.clear();
});

const Grab = () => { update = useSettings().update; return null; };
const mount = async () => {
  await page.render(createElement(SettingsProvider, null, createElement(Grab), createElement(MachineSidebar, {
    machines: [desk], selectedMachineId: "local", selectedPaneId: null, activity, actions,
    onSelect: () => {}, onNew: () => {}, onSetup: () => {}, onUsageLogin: () => {},
  })));
};
const shell = () => page.one(".sidebar-shell");
const drawn = () => ({ agents: page.container.querySelectorAll(".agents-sidebar").length, split: page.container.querySelectorAll(".sidebar-split").length });

it("draws the Agents list and its divider by default", async () => {
  await mount();
  expect(drawn()).toEqual({ agents: 1, split: 1 });
  expect(shell().classList.contains("is-agents-hidden")).toBe(false);
});

it("draws neither the Agents list nor its divider while Show the Agents list is off, grouped by state or not", async () => {
  page.window.localStorage.setItem("ovis:sidebar-agents", "false");
  await mount();
  expect(drawn()).toEqual({ agents: 0, split: 0 });
  expect(shell().classList.contains("is-agents-hidden")).toBe(true);
  await page.render(null);
  page.window.localStorage.setItem("ovis:agent-groups", "true");
  await mount();
  expect(drawn()).toEqual({ agents: 0, split: 0 });
  expect(shell().classList.contains("is-agents-first")).toBe(false);
});

it("leaves no divider position on the sidebar when the switch is turned off while one is set", async () => {
  await mount();
  // what the divider keeps on the shell once its position is set (SidebarSplit.tsx)
  shell().classList.add("has-split");
  shell().style.setProperty("--split-top", "120px");
  shell().style.setProperty("--split-pcs-min", "40px");
  await act(async () => update({ sidebarAgents: false }));
  expect(drawn()).toEqual({ agents: 0, split: 0 });
  expect(shell().classList.contains("has-split")).toBe(false);
  expect(shell().style.getPropertyValue("--split-top")).toBe("");
  expect(shell().style.getPropertyValue("--split-pcs-min")).toBe("");
});
