import { afterEach, beforeEach, describe, expect, it, jest } from "bun:test";
import { act, createElement } from "react";
import { openPage, type Page } from "../lib/page.fixture.ts";

import type { PaneInfo, SessionSnapshot, WorkspaceInfo } from "../../shared/protocol.ts";
import { AppLayoutContext, appLayoutOf } from "../lib/machineContext.tsx";
import { SettingsProvider } from "../lib/settings.ts";
import { AGENT_TAB_HOLD_MS, LONG_PRESS_SLOP, TabStrip } from "./TabStrip.tsx";
import { paneDrag } from "../lib/paneDrag.ts";

const TUI = appLayoutOf({ version: "0.9.5", protocol: 22 });

const workspace: WorkspaceInfo = { workspace_id: "w1", label: "w1", active_tab_id: "w1:t1", number: 1, tab_count: 1, pane_count: 1, focused: false, agent_status: "idle", worktree: null };
const pane: PaneInfo = { pane_id: "w1:t1:p", workspace_id: "w1", tab_id: "w1:t1", terminal_id: "w1:t1:term", revision: 1, focused: false, agent_status: "idle" };
const snapshot: SessionSnapshot = {
  protocol: 22, version: "test", workspaces: [workspace], layouts: [], agents: [],
  tabs: [{ tab_id: "w1:t1", workspace_id: "w1", label: "", number: 1, pane_count: 1, focused: true, agent_status: "idle" }],
  panes: [pane],
};

describe("holding the tab strip's + (#10)", () => {
  let page: Page;
  const browserGlobals = ["HTMLElement", "Element", "Node", "Event", "CustomEvent", "CSS", "localStorage", "requestAnimationFrame", "cancelAnimationFrame"] as const;
  const savedBrowserGlobals = new Map(browserGlobals.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  let agentTabs: number;
  let shellTabs: number;

  beforeEach(() => {
    page = openPage();
    agentTabs = 0;
    shellTabs = 0;
    const media = { matches: false, addEventListener() {}, removeEventListener() {} };
    Object.defineProperties(page.window, {
      matchMedia: { configurable: true, writable: true, value: () => media },
      innerWidth: { configurable: true, value: 1280 },
      innerHeight: { configurable: true, value: 800 },
      requestAnimationFrame: { configurable: true, value: () => 1 },
      cancelAnimationFrame: { configurable: true, value: () => {} },
    });
    Object.defineProperty(page.window.navigator, "platform", { configurable: true, value: "Linux" });
    Object.defineProperty(page.window.document, "visibilityState", { configurable: true, value: "visible" });
    for (const key of browserGlobals) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: page.window[key] });
    jest.useFakeTimers();
  });

  afterEach(async () => {
    jest.useRealTimers();
    paneDrag.cancel();
    await page.close();
    for (const [key, descriptor] of savedBrowserGlobals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  });

  const draw = (closable = true) => page.render(createElement(SettingsProvider, null, createElement(AppLayoutContext.Provider, { value: TUI },
    createElement(TabStrip, { snapshot, workspace, selectedPane: pane, closable, onSelectPane: () => {}, onNewTab: () => { agentTabs += 1; }, onNewTerminal: async () => { shellTabs += 1; }, onMoveToWorkspace: async () => {} }))));
  const add = () => page.one<HTMLButtonElement>(".tab-strip-add");
  const pointer = (type: string, init: PointerEventInit = {}) => act(async () => {
    add().dispatchEvent(new window.PointerEvent(type, { pointerType: "mouse", isPrimary: true, button: 0, bubbles: true, cancelable: true, ...init }));
  });
  const click = () => act(async () => { add().dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 })); });
  const wait = (ms: number) => act(async () => { jest.advanceTimersByTime(ms); });

  for (const pointerType of ["mouse", "touch"] as const) {
    it(`a ${pointerType} held for the hold time opens the agent tab dialog, and its lift opens no shell tab`, async () => {
      await draw();
      await pointer("pointerdown", { pointerType });
      await wait(AGENT_TAB_HOLD_MS - 1);
      expect(agentTabs).toBe(0);
      await wait(1);
      expect(agentTabs).toBe(1);
      await pointer("pointerup", { pointerType });
      await click();
      expect(shellTabs).toBe(0);
      expect(agentTabs).toBe(1);
    });
  }

  it("a click under the hold time opens a shell tab, and no dialog follows", async () => {
    await draw();
    await pointer("pointerdown");
    await wait(AGENT_TAB_HOLD_MS / 2);
    await pointer("pointerup");
    await click();
    expect(shellTabs).toBe(1);
    await wait(AGENT_TAB_HOLD_MS);
    expect(agentTabs).toBe(0);
  });

  it("a keyboard's click after a hold opens a shell tab", async () => {
    await draw();
    await pointer("pointerdown");
    await wait(AGENT_TAB_HOLD_MS);
    await pointer("pointerup");
    await click();
    await act(async () => { add().dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true, detail: 0 })); });
    expect(agentTabs).toBe(1);
    expect(shellTabs).toBe(1);
  });

  it("a mouse lifted on the dialog's scrim leaves the next key's click a shell tab", async () => {
    await draw();
    await pointer("pointerdown");
    await wait(AGENT_TAB_HOLD_MS);
    await act(async () => { add().dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true, detail: 0 })); });
    expect(agentTabs).toBe(1);
    expect(shellTabs).toBe(1);
  });

  it("a PC turned view-only during the hold opens no dialog", async () => {
    await draw();
    await pointer("pointerdown");
    await wait(AGENT_TAB_HOLD_MS / 2);
    await draw(false);
    await wait(AGENT_TAB_HOLD_MS);
    expect(agentTabs).toBe(0);
  });

  it("moving past the slop, leaving the + or a cancelled press opens nothing", async () => {
    await draw();
    await pointer("pointerdown", { clientX: 10, clientY: 10 });
    await pointer("pointermove", { clientX: 10 + LONG_PRESS_SLOP / 2, clientY: 10 });
    await pointer("pointermove", { clientX: 10 + LONG_PRESS_SLOP + 1, clientY: 10 });
    await wait(AGENT_TAB_HOLD_MS);
    await pointer("pointerdown", { pointerType: "touch" });
    await pointer("pointercancel", { pointerType: "touch" });
    await wait(AGENT_TAB_HOLD_MS);
    await pointer("pointerdown");
    // React draws its leave from the pointerout into what lies outside
    await pointer("pointerout", { relatedTarget: document.body });
    await wait(AGENT_TAB_HOLD_MS);
    expect(agentTabs).toBe(0);
    expect(shellTabs).toBe(0);
  });

  it("a view-only + does nothing when held", async () => {
    await draw(false);
    expect(add().disabled).toBe(true);
    await pointer("pointerdown");
    await wait(AGENT_TAB_HOLD_MS);
    expect(agentTabs).toBe(0);
  });
});
