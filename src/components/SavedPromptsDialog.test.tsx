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

  const three = [
    { id: "a", title: "A", prompt: "a" },
    { id: "b", title: "B", prompt: "b" },
    { id: "c", title: "C", prompt: "c" },
  ];
  const grip = (title: string) => button(`Reorder “${title}”`)!;
  const shown = () => [...doc().querySelectorAll(".saved-prompt-title")].map((item) => item.textContent);
  const press = (target: Element, key: string) => act(async () => {
    target.dispatchEvent(new window.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  });
  const drag = (target: Element, type: string, clientY: number) => act(async () => {
    target.dispatchEvent(new window.PointerEvent(type, { pointerId: 1, isPrimary: true, button: 0, clientY, bubbles: true, cancelable: true }));
  });
  /** the test DOM has no layout: rows 40 px tall, one under another */
  const layOut = () => doc().querySelectorAll(".saved-prompt").forEach((item, index) => {
    item.getBoundingClientRect = () => ({ top: index * 40, bottom: index * 40 + 40, height: 40 }) as DOMRect;
  });

  it("Up and Down on a handle move its prompt, save the order and keep the focus there", async () => {
    await draw(three);
    grip("C").focus();
    await press(grip("C"), "ArrowUp");
    await press(grip("C"), "ArrowUp");
    // already first: stays
    await press(grip("C"), "ArrowUp");
    expect(saved()?.map((entry) => entry.id)).toEqual(["c", "a", "b"]);
    expect(shown()).toEqual(["C", "A", "B"]);
    expect(doc().activeElement).toBe(grip("C"));
    expect(doc().querySelector("[aria-live]")?.textContent).toBe("Moved “C” to 1 of 3");
    await press(grip("C"), "ArrowDown");
    expect(saved()?.map((entry) => entry.id)).toEqual(["a", "c", "b"]);
    expect(doc().activeElement).toBe(grip("C"));
  });

  it("dragging a handle moves its prompt on the lift", async () => {
    await draw(three);
    layOut();
    await drag(grip("A"), "pointerdown", 20);
    await drag(grip("A"), "pointermove", 110);
    expect(shown()).toEqual(["A", "B", "C"]);
    await drag(grip("A"), "pointerup", 110);
    expect(saved()?.map((entry) => entry.id)).toEqual(["b", "c", "a"]);
    expect(shown()).toEqual(["B", "C", "A"]);
    expect(inserted).toEqual([]);
  });

  it("a drag cancelled by the browser or by Escape changes nothing, and the Escape leaves the dialog open", async () => {
    await draw(three);
    layOut();
    for (const cancel of [() => drag(grip("A"), "pointercancel", 110), () => press(grip("A"), "Escape")]) {
      await drag(grip("A"), "pointerdown", 20);
      await drag(grip("A"), "pointermove", 110);
      await cancel();
      await drag(grip("A"), "pointerup", 110);
    }
    expect(saved()?.map((entry) => entry.id)).toEqual(["a", "b", "c"]);
    expect(closed).toBe(0);
  });

  it("scrolls a moved prompt back into view, by key and by drag", async () => {
    await draw(three);
    layOut();
    const scrolled: (string | null | undefined)[] = [];
    (window.HTMLElement.prototype as unknown as { scrollIntoView: () => void }).scrollIntoView = function (this: HTMLElement) {
      scrolled.push(this.querySelector(".saved-prompt-title")?.textContent);
    };
    await press(grip("A"), "ArrowDown");
    expect(scrolled).toEqual(["A"]);
    layOut();
    await drag(grip("B"), "pointerdown", 20);
    await drag(grip("B"), "pointerup", 110);
    expect(scrolled).toEqual(["A", "B"]);
  });

  it("shows no handle for a single prompt", async () => {
    await draw();
    expect(doc().querySelector(".saved-prompt-grip")).toBeNull();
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
