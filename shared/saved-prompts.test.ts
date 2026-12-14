import { describe, expect, it } from "bun:test";

import {
  MAX_SAVED_PROMPT_BYTES, parseSavedPromptConflict, parseSavedPromptRecord, parseSavedPromptsManifest, sanitizeSavedPrompts, savedPromptConflict,
  savedPromptOrderBody, savedPromptProblem, savedPromptPutBody,
} from "./saved-prompts.ts";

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

  it("reads the manifest, a record, a write and a reorder, and refuses what is none", () => {
    expect(parseSavedPromptsManifest({ revision: 3, order_revision: 1, prompts: [{ id: "a", revision: 2, size: 10 }], tombstones: [{ id: "b", revision: 3, deleted_at: "t" }] }))
      .toEqual({ revision: 3, order_revision: 1, prompts: [{ id: "a", revision: 2, size: 10 }], tombstones: [{ id: "b", revision: 3, deleted_at: "t" }] });
    expect(parseSavedPromptsManifest({ revision: 3, order_revision: 1, prompts: [{ id: "A!", revision: 2, size: 10 }], tombstones: [] })).toBeNull();
    expect(parseSavedPromptRecord({ id: "a", title: "A", prompt: "p", revision: 1, updated_at: "t" })).toEqual({ id: "a", title: "A", prompt: "p", revision: 1, updated_at: "t" });
    expect(parseSavedPromptRecord({ id: "a", title: "A", prompt: "p", revision: -1, updated_at: "t" })).toBeNull();
    expect(savedPromptPutBody({ id: "a", title: "A", prompt: "p", expected_revision: 0, extra: 1 })).toEqual({ id: "a", title: "A", prompt: "p", expected_revision: 0 });
    expect(savedPromptPutBody({ id: "a", title: "A", prompt: "p" })).toBeNull();
    expect(savedPromptOrderBody({ order: ["a", "b", "a"], expected_revision: 2 })).toEqual({ order: ["a", "b"], expected_revision: 2 });
    expect(savedPromptOrderBody({ order: ["a", 1], expected_revision: 2 })).toBeNull();
  });

  it("holds a prompt to its own limit, not the shared preferences' 64 KB", () => {
    expect(savedPromptProblem({ title: "A", prompt: "x".repeat(200_000) })).toBeNull();
    expect(savedPromptProblem({ title: "A", prompt: "x".repeat(MAX_SAVED_PROMPT_BYTES + 1) })).toBe("too_large");
    expect(savedPromptProblem({ title: " ", prompt: "p" })).toBe("blank");
    expect(savedPromptProblem({ title: "t".repeat(201), prompt: "p" })).toBe("title_too_long");
  });

  it("reads a conflict with the prompt held now, or none once it was deleted", () => {
    const record = { id: "a", title: "A", prompt: "p", revision: 4, updated_at: "t" };
    expect(parseSavedPromptConflict(savedPromptConflict(record))?.current).toEqual(record);
    expect(parseSavedPromptConflict(savedPromptConflict(null))?.current).toBeNull();
    expect(parseSavedPromptConflict({ error: { code: "too_large" }, current: null })).toBeNull();
  });
});
