import { describe, expect, it } from "bun:test";

import { DEFAULT_PROMPT_BUTTON_SPOT, sanitizePromptButtonSpot, spotOfPromptButton } from "./promptButtonSpot.ts";
import { DEFAULT_SETTINGS, sanitizeSettings } from "./settings.ts";

describe("saved prompts button spot (#20)", () => {
  const room = { left: 100, top: 50, width: 400, height: 300 };

  it("starts in the top right corner", () => {
    expect(DEFAULT_PROMPT_BUTTON_SPOT).toEqual({ x: 1, y: 0 });
    expect(DEFAULT_SETTINGS.terminalPromptButton).toEqual({ x: 1, y: 0 });
  });

  it("stores a drop as fractions of the room left beside the button", () => {
    expect(spotOfPromptButton(100, 50, room, 40)).toEqual({ x: 0, y: 0 });
    expect(spotOfPromptButton(460, 310, room, 40)).toEqual({ x: 1, y: 1 });
    expect(spotOfPromptButton(280, 180, room, 40)).toEqual({ x: 0.5, y: 0.5 });
  });

  it("keeps a drop past the grid's edges inside it", () => {
    expect(spotOfPromptButton(-500, 9000, room, 40)).toEqual({ x: 0, y: 1 });
    expect(spotOfPromptButton(9000, -20, room, 40)).toEqual({ x: 1, y: 0 });
  });

  it("puts the button at the start of an axis with no room for it", () => {
    expect(spotOfPromptButton(300, 200, { left: 0, top: 0, width: 30, height: 300 }, 40)).toEqual({ x: 0, y: 200 / 260 });
  });

  it("restores a stored spot, clamped, and falls back to the default for anything else", () => {
    expect(sanitizePromptButtonSpot({ x: 0.25, y: 0.75 })).toEqual({ x: 0.25, y: 0.75 });
    expect(sanitizePromptButtonSpot({ x: -1, y: 4 })).toEqual({ x: 0, y: 1 });
    for (const raw of [null, undefined, "top", 3, { x: "1", y: 0 }, { x: 1 }, { x: Number.NaN, y: 0 }, { x: Infinity, y: 0 }]) {
      expect(sanitizePromptButtonSpot(raw)).toEqual(DEFAULT_PROMPT_BUTTON_SPOT);
    }
  });

  it("sanitizeSettings keeps a valid spot and drops a broken one", () => {
    expect(sanitizeSettings({ terminalPromptButton: { x: 0.1, y: 0.9 } }).terminalPromptButton).toEqual({ x: 0.1, y: 0.9 });
    expect(sanitizeSettings({ terminalPromptButton: "left" }).terminalPromptButton).toEqual(DEFAULT_PROMPT_BUTTON_SPOT);
  });
});
