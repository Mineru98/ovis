/**
 * The terminal lens's way to the saved prompts (#20): a round button floating over the grid, in the layer that holds
 * Jump to bottom (TerminalViewportTools), that opens the composer's SavedPromptsDialog. Held for
 * PROMPT_BUTTON_HOLD_MS it can be dragged anywhere over the grid, and stays there on this device
 * (the setting `terminalPromptButton`, lib/promptButtonSpot.ts). A drag is never also a tap.
 */
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { Archive } from "lucide-react";

import "./SavedPromptsButton.css";

import { useT } from "../lib/i18n.ts";
import { spotOfPromptButton, type PromptButtonSpot } from "../lib/promptButtonSpot.ts";
import { useSettings } from "../lib/settings.ts";
import { SAVED_PROMPT_HOLD_MS, SavedPromptsDialog } from "./SavedPromptsDialog.tsx";

/** holding the button this long starts moving it: the dialog's own hold time */
export const PROMPT_BUTTON_HOLD_MS = SAVED_PROMPT_HOLD_MS;
/** a pointer that moves farther than this before the hold is not holding, and not a tap either */
const HOLD_SLOP = 8;

/** the grid the button moves over, in the layer's coordinates */
export interface PromptButtonGrid { left: number; top: number; width: number; height: number }

interface Props {
  grid: PromptButtonGrid;
  /** a prompt picked in the dialog: never sent, the pane decides where it goes */
  onPick: (prompt: string) => void;
}

interface Press { pointer: number; x: number; y: number; grabX: number; grabY: number; timer: number; moving: boolean }

export function SavedPromptsButton({ grid, onPick }: Props) {
  const t = useT();
  const { settings, update } = useSettings();
  const [open, setOpen] = useState(false);
  const [dragged, setDragged] = useState<PromptButtonSpot | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const press = useRef<Press | null>(null);
  const dragSpot = useRef<PromptButtonSpot | null>(null);
  // the click a pointer still sends after a hold or a drag is the gesture's, not a tap
  const swallowClick = useRef(false);
  useEffect(() => () => { if (press.current) window.clearTimeout(press.current.timer); }, []);

  const spot = dragged ?? settings.terminalPromptButton;
  const endPress = (): Press | null => {
    const ended = press.current;
    if (ended) window.clearTimeout(ended.timer);
    press.current = null;
    return ended;
  };

  const down = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    // a second finger while one holds the button is not a new press
    if (press.current && press.current.pointer !== event.pointerId) return;
    endPress();
    swallowClick.current = false;
    if (!event.isPrimary || event.button !== 0) return;
    // the terminal keeps the keyboard focus, and a mouse held here selects no text
    event.preventDefault();
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* a pointer already gone */ }
    const rect = event.currentTarget.getBoundingClientRect();
    const held: Press = { pointer: event.pointerId, x: event.clientX, y: event.clientY, grabX: event.clientX - rect.left, grabY: event.clientY - rect.top, timer: 0, moving: false };
    press.current = held;
    held.timer = window.setTimeout(() => {
      if (press.current !== held) return;
      held.moving = true;
      swallowClick.current = true;
      dragSpot.current = settings.terminalPromptButton;
      setDragged(settings.terminalPromptButton);
    }, PROMPT_BUTTON_HOLD_MS);
  };

  const move = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    const held = press.current;
    if (!held || held.pointer !== event.pointerId) return;
    if (!held.moving) {
      if (Math.hypot(event.clientX - held.x, event.clientY - held.y) > HOLD_SLOP) { endPress(); swallowClick.current = true; }
      return;
    }
    event.preventDefault();
    const room = button.current?.parentElement?.getBoundingClientRect();
    if (!room) return;
    const next = spotOfPromptButton(event.clientX - held.grabX, event.clientY - held.grabY, room, event.currentTarget.offsetWidth);
    dragSpot.current = next;
    setDragged(next);
  };

  const up = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    if (press.current && press.current.pointer !== event.pointerId) return;
    const held = endPress();
    if (held?.moving && dragSpot.current) update({ terminalPromptButton: dragSpot.current });
    dragSpot.current = null;
    setDragged(null);
  };

  const cancel = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    if (press.current && press.current.pointer !== event.pointerId) return;
    endPress();
    dragSpot.current = null;
    setDragged(null);
  };

  return <>
    <div className="saved-prompts-fab-room" style={{
      // the grid less a margin all round: the button moves inside it
      left: `calc(${grid.left}px + var(--space-2))`, top: `calc(${grid.top}px + var(--space-2))`,
      width: `calc(${grid.width}px - 2 * var(--space-2))`, height: `calc(${grid.height}px - 2 * var(--space-2))`,
    }}>
      <button ref={button} type="button" className="btn saved-prompts-fab" data-moving={dragged !== null ? "" : undefined}
        aria-label={t("Saved prompts")} title={t("Saved prompts. Hold to move it.")}
        style={{ "--fab-x": spot.x, "--fab-y": spot.y } as CSSProperties}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel}
        onContextMenu={(event) => event.preventDefault()}
        onClick={(event) => {
          // a key's click (detail 0) always opens
          if (swallowClick.current && event.detail !== 0) { swallowClick.current = false; return; }
          swallowClick.current = false;
          setOpen(true);
        }}><Archive aria-hidden="true" /></button>
    </div>
    {open && <SavedPromptsDialog onInsert={onPick} onClose={() => setOpen(false)} />}
  </>;
}
