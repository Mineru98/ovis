import { afterEach, beforeEach, describe, expect, it, jest } from "bun:test";
import { act, createElement } from "react";

import { openPage, type Page } from "../lib/page.fixture.ts";
import { SettingsProvider, TERMINAL_PROMPT_BUTTON_STORAGE_KEY } from "../lib/settings.ts";
import { SAVED_PROMPTS_STORAGE_KEY, savedPrompts } from "../lib/savedPrompts.ts";
import { PROMPT_BUTTON_HOLD_MS, SavedPromptsButton } from "./SavedPromptsButton.tsx";

describe("terminal saved prompts button (#20)", () => {
  let page: Page;
  const browserGlobals = ["HTMLElement", "Element", "Node", "Event", "CustomEvent", "localStorage", "requestAnimationFrame", "cancelAnimationFrame"] as const;
  const savedGlobals = new Map(browserGlobals.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  let picked: string[];

  beforeEach(() => {
    page = openPage("https://ovis.example/");
    picked = [];
    const media = { matches: false, addEventListener() {}, removeEventListener() {} };
    Object.defineProperties(page.window, {
      matchMedia: { configurable: true, writable: true, value: () => media },
      requestAnimationFrame: { configurable: true, value: () => 1 },
      cancelAnimationFrame: { configurable: true, value: () => {} },
    });
    Object.defineProperty(page.window.navigator, "languages", { configurable: true, value: ["en"] });
    for (const key of browserGlobals) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: page.window[key] });
    jest.useFakeTimers();
  });

  afterEach(async () => {
    jest.useRealTimers();
    await page.close();
    for (const [key, descriptor] of savedGlobals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  });

  // the room the button moves in, 400x300 at (0, 0), and a 40 px button drawn at its stored spot
  const SIZE = 40;
  const ROOM = { left: 0, top: 0, width: 400, height: 300 };
  const draw = async (spot?: unknown) => {
    page.window.localStorage.setItem("ovis:settings", JSON.stringify({ language: "en" }));
    page.window.localStorage.setItem(SAVED_PROMPTS_STORAGE_KEY, JSON.stringify({ version: 1, revision: 1, order_revision: 0, order: ["a"], known: { a: { title: "Review", prompt: "Review the diff.", revision: 1 } }, outbox: {}, order_op: null }));
    savedPrompts.reload();
    if (spot !== undefined) page.window.localStorage.setItem(TERMINAL_PROMPT_BUTTON_STORAGE_KEY, JSON.stringify(spot));
    await page.render(createElement(SettingsProvider, { children: createElement(SavedPromptsButton, { grid: ROOM, onPick: (prompt: string) => { picked.push(prompt); } }) }));
    const element = fab();
    const rect = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON() {} });
    element.parentElement!.getBoundingClientRect = () => rect(ROOM.left, ROOM.top, ROOM.width, ROOM.height) as DOMRect;
    element.getBoundingClientRect = () => {
      const spot = shownSpot();
      return rect(spot.x * (ROOM.width - SIZE), spot.y * (ROOM.height - SIZE), SIZE, SIZE) as DOMRect;
    };
    Object.defineProperty(element, "offsetWidth", { configurable: true, get: () => SIZE });
    element.setPointerCapture = () => {};
  };
  const doc = () => page.window.document as unknown as Document;
  const fab = () => doc().querySelector<HTMLButtonElement>(".saved-prompts-fab")!;
  const dialog = () => doc().querySelector(".saved-prompts-dialog");
  const shownSpot = () => ({ x: Number(fab().style.getPropertyValue("--fab-x")), y: Number(fab().style.getPropertyValue("--fab-y")) });
  const stored = () => JSON.parse(page.window.localStorage.getItem(TERMINAL_PROMPT_BUTTON_STORAGE_KEY) ?? "null");
  const pointer = (type: string, x: number, y: number, pointerType = "touch", pointerId = 1) => act(async () => {
    const event = new window.PointerEvent(type, { pointerType, pointerId, isPrimary: pointerId === 1, button: 0, clientX: x, clientY: y, bubbles: true, cancelable: true });
    fab().dispatchEvent(event);
  });
  const click = (detail = 1) => act(async () => { fab().dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true, detail })); });
  const wait = (ms: number) => act(async () => { jest.advanceTimersByTime(ms); });

  it("sits in the top right corner until moved", async () => {
    await draw();
    expect(shownSpot()).toEqual({ x: 1, y: 0 });
    expect(fab().getAttribute("aria-label")).toBe("Saved prompts");
  });

  it("a tap opens the saved prompts, and a pick goes to the pane without being sent", async () => {
    await draw();
    await pointer("pointerdown", 370, 20);
    await wait(100);
    await pointer("pointerup", 370, 20);
    await click();
    expect(dialog()).not.toBeNull();
    await act(async () => { doc().querySelector<HTMLButtonElement>(".saved-prompt-use")!.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 })); });
    expect(picked).toEqual(["Review the diff."]);
    expect(dialog()).toBeNull();
  });

  for (const pointerType of ["touch", "mouse"]) {
    it(`held, a ${pointerType} drags it over the grid, keeps it there and sends no click`, async () => {
      await draw();
      // grabbed 10 px into the button at the top right corner (360, 0)
      await pointer("pointerdown", 370, 10, pointerType);
      await wait(PROMPT_BUTTON_HOLD_MS);
      expect(fab().hasAttribute("data-moving")).toBe(true);
      await pointer("pointermove", 190, 140, pointerType);
      expect(shownSpot()).toEqual({ x: 0.5, y: 0.5 });
      await pointer("pointerup", 190, 140, pointerType);
      await click();
      expect(dialog()).toBeNull();
      expect(fab().hasAttribute("data-moving")).toBe(false);
      expect(stored()).toEqual({ x: 0.5, y: 0.5 });
      expect(shownSpot()).toEqual({ x: 0.5, y: 0.5 });
    });
  }

  it("a second finger during a drag neither ends it nor lets a click through", async () => {
    await draw();
    await pointer("pointerdown", 370, 10);
    await wait(PROMPT_BUTTON_HOLD_MS);
    await pointer("pointerdown", 300, 100, "touch", 2);
    await pointer("pointerup", 300, 100, "touch", 2);
    expect(fab().hasAttribute("data-moving")).toBe(true);
    await pointer("pointermove", 190, 140);
    await pointer("pointerup", 190, 140);
    await click();
    expect(dialog()).toBeNull();
    expect(stored()).toEqual({ x: 0.5, y: 0.5 });
  });

  it("a drag past the grid's edge stops at the edge", async () => {
    await draw();
    await pointer("pointerdown", 370, 10);
    await wait(PROMPT_BUTTON_HOLD_MS);
    await pointer("pointermove", -500, 9000);
    await pointer("pointerup", -500, 9000);
    expect(stored()).toEqual({ x: 0, y: 1 });
  });

  it("a hold let go where it was is not a tap either", async () => {
    await draw();
    await pointer("pointerdown", 370, 10);
    await wait(PROMPT_BUTTON_HOLD_MS);
    await pointer("pointerup", 370, 10);
    await click();
    expect(dialog()).toBeNull();
    // the next tap opens it
    await pointer("pointerdown", 370, 10);
    await pointer("pointerup", 370, 10);
    await click();
    expect(dialog()).not.toBeNull();
  });

  it("a finger that moves before the hold neither moves the button nor opens the prompts", async () => {
    await draw();
    await pointer("pointerdown", 370, 10);
    await pointer("pointermove", 300, 60);
    await wait(PROMPT_BUTTON_HOLD_MS);
    expect(fab().hasAttribute("data-moving")).toBe(false);
    await pointer("pointerup", 300, 60);
    await click();
    expect(dialog()).toBeNull();
    expect(shownSpot()).toEqual({ x: 1, y: 0 });
  });

  it("keeps the browser's menu, the page's scroll and a selection out of the gesture", async () => {
    await draw();
    const menu = new window.MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    await act(async () => { fab().dispatchEvent(menu); });
    expect(menu.defaultPrevented).toBe(true);
    const down = new window.PointerEvent("pointerdown", { pointerType: "mouse", isPrimary: true, button: 0, clientX: 370, clientY: 10, bubbles: true, cancelable: true });
    await act(async () => { fab().dispatchEvent(down); });
    expect(down.defaultPrevented).toBe(true);
    await wait(PROMPT_BUTTON_HOLD_MS);
    const drag = new window.PointerEvent("pointermove", { pointerType: "mouse", isPrimary: true, clientX: 200, clientY: 100, bubbles: true, cancelable: true });
    await act(async () => { fab().dispatchEvent(drag); });
    expect(drag.defaultPrevented).toBe(true);
  });

  it("a key's click opens the prompts even right after a drag", async () => {
    await draw();
    await pointer("pointerdown", 370, 10);
    await wait(PROMPT_BUTTON_HOLD_MS);
    await pointer("pointermove", 190, 140);
    await pointer("pointerup", 190, 140);
    await click(0);
    expect(dialog()).not.toBeNull();
  });

  it("comes back where it was left", async () => {
    await draw({ x: 0.25, y: 0.75 });
    expect(shownSpot()).toEqual({ x: 0.25, y: 0.75 });
  });

  it("comes back inside the grid whatever was stored", async () => {
    await draw({ x: 7, y: -3 });
    expect(shownSpot()).toEqual({ x: 1, y: 0 });
  });
});
