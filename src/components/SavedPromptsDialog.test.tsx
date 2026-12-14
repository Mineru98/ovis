import { afterEach, beforeEach, describe, expect, it, jest } from "bun:test";
import { act, createElement } from "react";

import { openPage, type Page } from "../lib/page.fixture.ts";
import { SAVED_PROMPTS_STORAGE_KEY, savedPrompts } from "../lib/savedPrompts.ts";
import { SettingsProvider } from "../lib/settings.ts";
import { nativeTransport, setTransport } from "../lib/transport.ts";
import { SAVED_PROMPT_HOLD_MS, SavedPromptsDialog } from "./SavedPromptsDialog.tsx";

const seedSavedPrompts = (storage: Storage, list: readonly { id: string; title: string; prompt: string }[]) => {
  storage.setItem(SAVED_PROMPTS_STORAGE_KEY, JSON.stringify({ version: 1, revision: 1, order_revision: 0, order: list.map((entry) => entry.id), known: Object.fromEntries(list.map((entry) => [entry.id, { title: entry.title, prompt: entry.prompt, revision: 1 }])), outbox: {}, order_op: null }));
  savedPrompts.reload();
};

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
    savedPrompts.stop();
    setTransport(nativeTransport);
    jest.useRealTimers();
    await page.close();
    for (const [key, descriptor] of savedGlobals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  });

  const prompts = [{ id: "a", title: "Review", prompt: "Review the diff." }];
  const draw = async (list = prompts) => {
    page.window.localStorage.setItem("ovis:settings", JSON.stringify({ language: "en" }));
    seedSavedPrompts(page.window.localStorage as unknown as Storage, list);
    await page.render(createElement(SettingsProvider, { children: createElement(SavedPromptsDialog, { onInsert: (text: string) => { inserted.push(text); }, onClose: () => { closed += 1; } }) }));
  };
  const doc = () => page.window.document as unknown as Document;
  const button = (label: string) => [...doc().querySelectorAll<HTMLButtonElement>("button")].find((item) => item.textContent === label || item.getAttribute("aria-label") === label);
  const row = () => doc().querySelector<HTMLButtonElement>(".saved-prompt-use")!;
  const saved = () => savedPrompts.view().prompts;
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

  /** A server holding `held`, which answers each prompt write with `answer` */
  const serve = (held: { id: string; title: string; prompt: string; revision: number }[], answer: (body: { id: string; prompt: string }) => [number, unknown]) => {
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    setTransport({ ...nativeTransport, fetch: async (input, init) => {
      const url = new URL(String(input), "https://ovis.example/");
      if (url.pathname === "/api/saved-prompts") return json({ revision: 1, order_revision: 0, tombstones: [], prompts: held.map((entry) => ({ id: entry.id, revision: entry.revision, size: entry.prompt.length })) });
      if (url.pathname === "/api/saved-prompts/prompt" && (init?.method ?? "GET") === "GET") return json({ ...held.find((entry) => entry.id === url.searchParams.get("id")), updated_at: "t" });
      const [status, body] = answer(JSON.parse(String(init?.body)));
      const taken = (body as { prompt?: { id: string; title: string; prompt: string; revision: number } }).prompt;
      if (status === 200 && taken) held = held.map((entry) => entry.id === taken.id ? taken : entry);
      return json(body, status);
    } });
  };
  const settle = () => act(async () => { jest.advanceTimersByTime(400); await savedPrompts.run(); });
  const editTo = async (text: string) => {
    await act(async () => button("Edit “Review”")!.click());
    await page.type(doc().querySelector<HTMLTextAreaElement>('textarea[aria-label="Prompt"]')!, text);
    await act(async () => button("Save prompt")!.click());
  };

  it("says beside the prompt that the server refused it as too large, keeps it for a reload, and offers Retry (#119)", async () => {
    serve([{ ...prompts[0]!, revision: 1 }], () => [413, { error: { code: "too_large", message: "A saved prompt is at most 256 KB" } }]);
    await draw();
    await act(async () => { savedPrompts.start(); await savedPrompts.run(); });
    await editTo("Review the diff, all of it.");
    await settle();
    const alert = doc().querySelector(".saved-prompt .saved-prompt-problem");
    expect(alert?.getAttribute("role")).toBe("alert");
    expect(alert?.textContent).toContain("“Review” is larger than 256 KB and was not saved.");
    expect(button("Retry")).toBeDefined();
    expect(JSON.parse(page.window.localStorage.getItem(SAVED_PROMPTS_STORAGE_KEY)!).outbox.a).toMatchObject({ kind: "put", prompt: "Review the diff, all of it." });
    // Discard: the server's copy stands
    await act(async () => button("Discard")!.click());
    expect(saved()).toEqual(prompts);
    expect(doc().querySelector(".saved-prompt-problem")).toBeNull();
  });

  it("lets the user keep this device's edit or take the other one when another device changed the prompt first (#119)", async () => {
    const theirs = { id: "a", title: "Review", prompt: "Their text.", revision: 2, updated_at: "t" };
    let sent = 0;
    serve([{ ...prompts[0]!, revision: 1 }], (body) => (++sent === 1 ? [409, { error: { code: "revision_conflict", message: "changed" }, current: theirs }] : [200, { prompt: { ...theirs, prompt: body.prompt, revision: 3 }, revision: 3 }]));
    await draw();
    await act(async () => { savedPrompts.start(); await savedPrompts.run(); });
    await editTo("My text.");
    await settle();
    expect(doc().querySelector(".saved-prompt-problem")?.textContent).toContain("“Review” was changed on another device.");
    await act(async () => button("Keep mine")!.click());
    await settle();
    expect(sent).toBe(2);
    expect(saved()).toEqual([{ id: "a", title: "Review", prompt: "My text." }]);
    expect(doc().querySelector(".saved-prompt-problem")).toBeNull();
  });
});
