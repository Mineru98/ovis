import { afterEach, beforeEach, describe, expect, it, jest } from "bun:test";
import { act, createElement } from "react";

import { openPage, type Page } from "../lib/page.fixture.ts";
import { SettingsProvider } from "../lib/settings.ts";
import { SAVED_PROMPT_HOLD_MS, SavedPromptsDialog } from "./SavedPromptsDialog.tsx";

describe("saved prompts dialog (#12)", () => {
  let page: Page;
  const browserGlobals = ["HTMLElement", "Element", "Node", "Event", "CustomEvent", "localStorage", "requestAnimationFrame", "cancelAnimationFrame"] as const;
  const savedGlobals = new Map(browserGlobals.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  let inserted: string[];
  let closed: number;
  let copied: string[];

  beforeEach(() => {
    page = openPage("https://ovis.example/");
    inserted = [];
    closed = 0;
    copied = [];
    const media = { matches: false, addEventListener() {}, removeEventListener() {} };
    Object.defineProperties(page.window, {
      matchMedia: { configurable: true, writable: true, value: () => media },
      requestAnimationFrame: { configurable: true, value: () => 1 },
      cancelAnimationFrame: { configurable: true, value: () => {} },
    });
    Object.defineProperty(page.window.navigator, "languages", { configurable: true, value: ["en"] });
    Object.defineProperty(page.window.navigator, "clipboard", { configurable: true, value: { writeText: async (text: string) => { copied.push(text); } } });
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

  const prompts = [{ id: "a", title: "Review", prompt: "Review the diff." }];
  const draw = async (list = prompts) => {
    page.window.localStorage.setItem("ovis:settings", JSON.stringify({ language: "en", savedPrompts: list }));
    await page.render(createElement(SettingsProvider, { children: createElement(SavedPromptsDialog, { onInsert: (text: string) => { inserted.push(text); }, onClose: () => { closed += 1; } }) }));
  };
  const doc = () => page.window.document as unknown as Document;
  const button = (label: string) => [...doc().querySelectorAll<HTMLButtonElement>("button")].find((item) => item.textContent === label || item.getAttribute("aria-label") === label);
  const row = () => doc().querySelector<HTMLButtonElement>(".saved-prompt-use")!;
  const saved = () => JSON.parse(page.window.localStorage.getItem("ovis:settings") ?? "{}").savedPrompts as { id: string; title: string; prompt: string }[] | undefined;
  const pointer = (type: string) => act(async () => {
    row().dispatchEvent(new window.PointerEvent(type, { pointerType: "touch", isPrimary: true, button: 0, bubbles: true, cancelable: true }));
  });
  const click = (detail = 1) => act(async () => { row().dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true, detail })); });
  const wait = (ms: number) => act(async () => { jest.advanceTimersByTime(ms); });

  it("a tap puts the prompt into the composer and closes, without copying", async () => {
    await draw();
    await pointer("pointerdown");
    await wait(100);
    await pointer("pointerup");
    await click();
    expect(inserted).toEqual(["Review the diff."]);
    expect(closed).toBe(1);
    expect(copied).toEqual([]);
  });

  it("holding the title for 0.6 s copies the prompt on the lift and says so, and the lift puts nothing in", async () => {
    expect(SAVED_PROMPT_HOLD_MS).toBe(600);
    await draw();
    await pointer("pointerdown");
    await wait(SAVED_PROMPT_HOLD_MS - 1);
    expect(copied).toEqual([]);
    await wait(1);
    // drawn held, and the copy waits for the lift, inside the gesture a browser asks of a clipboard write
    expect(row().hasAttribute("data-held")).toBe(true);
    expect(copied).toEqual([]);
    await pointer("pointerup");
    expect(copied).toEqual(["Review the diff."]);
    expect(doc().querySelector(".saved-prompts-note")?.textContent).toBe("Prompt copied");
    expect(row().hasAttribute("data-held")).toBe(false);
    await click();
    expect(inserted).toEqual([]);
    expect(closed).toBe(0);
  });

  it("adds a prompt only with both a title and a prompt, of any length, and deletes it after asking", async () => {
    await draw([]);
    await act(async () => button("New prompt")!.click());
    const save = () => button("Save prompt")!;
    expect(save().disabled).toBe(true);
    const long = "line\n".repeat(20_000);
    await page.type(doc().querySelector<HTMLInputElement>('input[aria-label="Title"]')!, "Long one");
    expect(save().disabled).toBe(true);
    await page.type(doc().querySelector<HTMLTextAreaElement>('textarea[aria-label="Prompt"]')!, long);
    expect(save().disabled).toBe(false);
    await act(async () => save().click());
    expect(saved()).toEqual([{ id: expect.stringMatching(/^[a-z0-9-]{1,64}$/), title: "Long one", prompt: long }]);

    await act(async () => button("Edit “Long one”")!.click());
    await page.type(doc().querySelector<HTMLInputElement>('input[aria-label="Title"]')!, "Renamed");
    await act(async () => save().click());
    expect(saved()?.map((entry) => entry.title)).toEqual(["Renamed"]);

    await act(async () => button("Delete “Renamed”")!.click());
    await act(async () => [...doc().querySelectorAll<HTMLButtonElement>(".confirm-dialog button")].find((item) => item.textContent === "Delete")!.click());
    expect(saved()).toEqual([]);
  });
});
