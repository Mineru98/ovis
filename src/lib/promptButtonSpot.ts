/**
 * Where the terminal lens's Saved prompts button sits over the grid (#20): a spot stored as fractions of the room the
 * button has to move in (the grid, less a margin, less the button itself), so any spot read back, from this device's
 * storage or after the grid was resized or turned, draws inside the grid (SavedPromptsButton.css places it by them).
 * `{ x: 1, y: 0 }` is the top right corner, the default.
 */
export interface PromptButtonSpot { x: number; y: number }
export interface MoveRoom { left: number; top: number; width: number; height: number }

export const DEFAULT_PROMPT_BUTTON_SPOT: PromptButtonSpot = { x: 1, y: 0 };

const fraction = (value: number): number => Math.min(1, Math.max(0, value));

/** a stored spot, or the default when it is not one: each fraction clamped into 0..1 */
export function sanitizePromptButtonSpot(raw: unknown): PromptButtonSpot {
  if (typeof raw !== "object" || raw === null) return DEFAULT_PROMPT_BUTTON_SPOT;
  const { x, y } = raw as Record<string, unknown>;
  if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y)) return DEFAULT_PROMPT_BUTTON_SPOT;
  return { x: fraction(x), y: fraction(y) };
}

/** the spot of a `size` button whose top left corner a drag holds at `left`, `top`, kept inside `room`; an axis with no
 *  room (a grid narrower than the button) keeps the button at its start */
export function spotOfPromptButton(left: number, top: number, room: MoveRoom, size: number): PromptButtonSpot {
  const free = (span: number) => span - size;
  return {
    x: free(room.width) > 0 ? fraction((left - room.left) / free(room.width)) : 0,
    y: free(room.height) > 0 ? fraction((top - room.top) / free(room.height)) : 0,
  };
}
