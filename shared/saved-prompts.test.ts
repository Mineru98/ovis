import { describe, expect, it } from "bun:test";

import { rebaseSavedPrompts, sanitizeSavedPrompts } from "./saved-prompts.ts";

describe("saved prompts", () => {
  it("keeps whole entries, with no length limit of their own, and drops what is no entry or has a blank field", () => {
    const long = "x".repeat(50_000);
    expect(sanitizeSavedPrompts("x")).toEqual([]);
    expect(sanitizeSavedPrompts([
      { id: "a", title: "A", prompt: long },
      { id: "a", title: "again", prompt: "p" },
      { id: "B!", title: "bad id", prompt: "p" },
      { id: "c", title: "", prompt: "p" },
      { id: "d", title: "D", prompt: "  " },
      { id: "e", title: 1, prompt: "p" },
      null,
      "text",
    ])).toEqual([{ id: "a", title: "A", prompt: long }]);
  });

  it("lays another device's list under the edits made here, by id, so neither device's new prompt is dropped", () => {
    const entry = (id: string, title = id.toUpperCase()) => ({ id, title, prompt: `${id} prompt` });
    const reference = [entry("a"), entry("b")];
    // added here stays, deleted here stays deleted, edited here keeps this device's text, the rest is the other device's
    expect(rebaseSavedPrompts(reference, [entry("a", "A2"), entry("c")], [entry("a"), entry("b"), entry("d")]))
      .toEqual([entry("a", "A2"), entry("d"), entry("c")]);
    // an untouched prompt takes the other device's edit
    expect(rebaseSavedPrompts(reference, reference, [entry("a", "A3"), entry("b")])).toEqual([entry("a", "A3"), entry("b")]);
  });

  it("keeps a reorder made here over another device's changes, and takes that device's order when none was", () => {
    const entry = (id: string, title = id.toUpperCase()) => ({ id, title, prompt: `${id} prompt` });
    const reference = [entry("a"), entry("b"), entry("c")];
    // the other device edited a, added d and deleted b while c was moved to the top here
    expect(rebaseSavedPrompts(reference, [entry("c"), entry("a"), entry("b")], [entry("a", "A2"), entry("c"), entry("d")]))
      .toEqual([entry("c"), entry("a", "A2"), entry("d")]);
    // only a text edit here: the other device's order stands
    expect(rebaseSavedPrompts(reference, [entry("a"), entry("b", "B2"), entry("c")], [entry("c"), entry("a"), entry("b")]))
      .toEqual([entry("c"), entry("a"), entry("b", "B2")]);
  });
});
